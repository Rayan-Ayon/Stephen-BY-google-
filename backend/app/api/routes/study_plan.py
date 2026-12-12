import logging
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional
from urllib.parse import quote_plus

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field

from app.core.auth import AuthUser, get_current_user
from app.core.rate_limit import rate_limit_ai
from app.services.org_quota_service import (
    apply_workspace_filter,
    enforce_and_consume_org_ai_credit,
    resolve_workspace_scope,
)
from app.services.streak_service import (
    collect_user_activity_summary,
    get_local_today,
)
from app.services.supabase_service import get_supabase

logger = logging.getLogger(__name__)

router = APIRouter(tags=["study-plan"])

VALID_MODULES = {"listening", "reading", "writing", "speaking", "grammar"}
VALID_TASK_TYPES = {"lesson", "drill", "full_mock", "review"}
CANONICAL_ROUTES = {
    "/listening",
    "/reading",
    "/writing",
    "/ai-rewriter",
    "/ai-speaking-partner",
    "/speaking",
    "/part-practice",
    "/full-mock",
    "/spaced-repetition",
}
PLACEHOLDER_PATTERNS = re.compile(
    r"(\blorem\s+ipsum\b|\bplaceholder\b|\btbd\b|\btodo\b|\{\s*['\"]|\[\s*\{)",
    re.IGNORECASE,
)


class DiagnosticSubmission(BaseModel):
    current_band: float = Field(..., ge=1.0, le=9.0)
    target_band: float = Field(..., ge=1.0, le=9.0)
    exam_type: str = "academic"
    duration_weeks: int = Field(..., ge=1, le=24)
    daily_minutes: int = Field(..., ge=15, le=300)
    target_exam_date: Optional[str] = None
    weak_areas: List[str] = []
    tz_offset_minutes: Optional[int] = None
    org_id: Optional[str] = None
    workspace_scope: Literal["personal", "enterprise"] = "personal"


class TaskToggleRequest(BaseModel):
    is_completed: bool


class GeneratedStudyTask(BaseModel):
    day_offset: int
    module: str
    title: str
    subtitle: str
    duration_minutes: int
    xp_reward: int
    task_type: str
    notes_bangla: str
    video_title: str
    video_query: str
    action_route: str


class GeneratedStudyPlanPayload(BaseModel):
    phase_name: str
    tasks: List[GeneratedStudyTask]


def _clean_text(value: Any, fallback: str = "") -> str:
    if value is None:
        return fallback
    if isinstance(value, (dict, list)):
        return fallback
    text = str(value).strip()
    if not text:
        return fallback
    # Strip accidental markdown / fenced wrappers or raw JSON syntax
    text = re.sub(r"^```[a-zA-Z]*\s*", "", text).replace("```", "").strip()
    if (text.startswith("{") and text.endswith("}")) or (
        text.startswith("[") and text.endswith("]")
    ):
        return fallback
    if PLACEHOLDER_PATTERNS.search(text):
        return fallback
    return " ".join(text.split())


def _normalize_module(raw: Any, fallback: str = "reading") -> str:
    val = str(raw or "").strip().lower()
    if val in VALID_MODULES:
        return val
    if "listen" in val:
        return "listening"
    if "read" in val:
        return "reading"
    if "writ" in val or "essay" in val:
        return "writing"
    if "speak" in val:
        return "speaking"
    if "gram" in val or "vocab" in val or "lex" in val:
        return "grammar"
    return fallback


def _normalize_task_type(raw: Any) -> str:
    val = str(raw or "").strip().lower()
    if val in VALID_TASK_TYPES:
        return val
    if "mock" in val or "sim" in val or "test" in val:
        return "full_mock"
    if "review" in val or "vault" in val or "spaced" in val or "error" in val:
        return "review"
    if "drill" in val or "practice" in val or "timed" in val:
        return "drill"
    return "lesson"


def _normalize_action_route(raw_route: Any, module: str, task_type: str) -> str:
    val = str(raw_route or "").strip().lower()
    if val in CANONICAL_ROUTES:
        return val
    if task_type == "full_mock" or "full-mock" in val or "full_mock" in val:
        return "/full-mock"
    if task_type == "review" or "spaced" in val:
        return "/spaced-repetition"
    if "listening" in val:
        return "/listening"
    if "reading" in val:
        return "/reading"
    if "rewriter" in val:
        return "/ai-rewriter"
    if "writing" in val:
        return "/writing"
    if "speaking-partner" in val or "speaking_partner" in val or "partner" in val:
        return "/ai-speaking-partner"
    if "speaking" in val:
        return "/speaking"
    if "part" in val or "practice" in val:
        return "/part-practice"

    defaults_by_module = {
        "listening": "/listening",
        "reading": "/reading",
        "writing": "/writing",
        "speaking": "/ai-speaking-partner",
        "grammar": "/part-practice",
    }
    return defaults_by_module.get(module, "/part-practice")


def _sanitize_task_for_response(task: Dict[str, Any]) -> Dict[str, Any]:
    mod = _normalize_module(task.get("module"))
    t_type = _normalize_task_type(task.get("task_type"))
    title = _clean_text(task.get("title"), f"Focused {mod.capitalize()} Practice")
    subtitle = _clean_text(task.get("subtitle"), f"Targeted Band Calibration · {mod.capitalize()}")
    notes = _clean_text(
        task.get("notes_bangla"),
        f"আজকের সেশনে {mod.capitalize()} অংশের ভুলগুলো চিহ্নিত করে সময়ের মধ্যে উত্তর করার অভ্যাস করুন।",
    )
    video_title = _clean_text(task.get("video_title"), f"IELTS {mod.capitalize()} Strategy Guide")
    raw_url = str(task.get("video_url") or "").strip()
    if not raw_url.startswith("http"):
        raw_url = f"https://www.youtube.com/results?search_query={quote_plus(video_title)}"

    return {
        **task,
        "module": mod,
        "task_type": t_type,
        "title": title,
        "subtitle": subtitle,
        "notes_bangla": notes,
        "video_title": video_title,
        "video_url": raw_url,
        "action_route": _normalize_action_route(task.get("action_route"), mod, t_type),
    }


def _build_personalized_fallback_tasks(
    current_band: float,
    target_band: float,
    exam_type: str,
    daily_minutes: int,
    days_to_generate: int,
    weak_areas: List[str],
) -> List[Dict[str, Any]]:
    is_gt = "general" in (exam_type or "").lower()
    task1_focus = (
        "GT Letter Writing (Formal & Semi-Formal Tone)"
        if is_gt
        else "Academic Task 1 Trends, Comparisons & Overview"
    )
    reading_focus = (
        "GT Workplace & Everyday Text Matching Headings"
        if is_gt
        else "Academic Passage 3 Inferencing & Yes/No/Not Given"
    )

    library_by_module: Dict[str, List[tuple[str, str, str, str, str, str]]] = {
        "reading": [
            (
                "Skimming, Scanning & Keyword Anchor Mapping",
                f"Band {target_band} Passage 1–2 Speed Drill",
                "drill",
                "/reading",
                "IELTS Reading Skimming Scanning Anchor Technique",
                f"প্যাসেজ পুরোটা না পড়ে মূল কীওয়ার্ড ও সমার্থক শব্দ (paraphrase) খুঁজে দ্রুত উত্তর বের করুন।",
            ),
            (
                "True / False / Not Given Logic Dissection",
                f"Eliminating Inference Traps (Target {target_band})",
                "drill",
                "/part-practice",
                "IELTS Reading True False Not Given Strategy",
                "False ও Not Given-এর পার্থক্য বুঝতে বাক্যের দাবি ও মূল প্যাসেজের তথ্য পাশাপাশি যাচাই করুন।",
            ),
            (
                reading_focus,
                "Timed 20-Minute Section Precision",
                "lesson",
                "/reading",
                "IELTS Reading Matching Headings Band 8",
                "প্রতিটি অনুচ্ছেদের প্রথম ও শেষ বাক্য পড়ে মূল ভাব নির্ধারণ করুন এবং অপশন বাদ দিন।",
            ),
        ],
        "listening": [
            (
                "Section 1 & 2 Distractor & Correction Recognition",
                "Numbers, Postcodes & Self-Correction Traps",
                "drill",
                "/listening",
                "IELTS Listening Distractors Common Traps",
                "বক্তা প্রথমে একটি তথ্য বলে পরে সংশোধন করলে দ্বিতীয় তথ্যটিই সাধারণত সঠিক উত্তর হয়।",
            ),
            (
                "Map Labeling & Multiple-Choice Navigation",
                "Spatial Prepositions & Synonymous Options",
                "drill",
                "/part-practice",
                "IELTS Listening Map Labelling Tips",
                "অডিও শুরুর আগের ৩০ সেকেন্ডে কম্পাসের দিক ও ল্যান্ডমার্কগুলো চিহ্নিত করে রাখুন।",
            ),
            (
                "Section 3–4 Academic Lecture Note Completion",
                "Signposting Words & Word-Limit Discipline",
                "lesson",
                "/listening",
                "IELTS Listening Section 4 Note Completion",
                "One word and/or a number নির্দেশনা মেনে বানান ও বহুবচন ('s) সঠিকভাবে লিখুন।",
            ),
        ],
        "writing": [
            (
                "Task 2 Thesis Architecture & Topic Sentences",
                f"40-Min 250-Word Argument Structure (Band {target_band})",
                "lesson",
                "/writing",
                "IELTS Writing Task 2 Essay Structure Band 8",
                "প্রতিটি বডি প্যারাগ্রাফে একটি স্পষ্ট মূল ধারণা, ব্যাখ্যা ও বাস্তব উদাহরণ যোগ করুন।",
            ),
            (
                task1_focus,
                "20-Min 150-Word Key Feature Grouping",
                "drill",
                "/writing",
                "IELTS Writing Task 1 Overview Paragraph",
                "Overview অনুচ্ছেদে সংখ্যা না দিয়ে মূল প্রবণতা ও সর্বোচ্চ-সর্বনিম্ন তুলনা তুলে ধরুন।",
            ),
            (
                "Lexical Upgrade & AI Cohesion Rewrite Lab",
                "Replacing Repetitive Band 6 Vocabulary",
                "drill",
                "/ai-rewriter",
                "IELTS Writing Lexical Resource Band 8 Upgrade",
                "AI Rewriter ব্যবহার করে সাধারণ বাক্যগুলোকে একাডেমিক Collocation ও জটিল বাক্যে রূপান্তর করুন।",
            ),
        ],
        "speaking": [
            (
                "Part 1 Extended Natural Answers & Follow-Up Fluency",
                "Direct Answer + Reason + Specific Example Drill",
                "drill",
                "/ai-speaking-partner",
                "IELTS Speaking Part 1 Fluency Natural Answers",
                "ছোট হ্যাঁ/না উত্তর না দিয়ে প্রতিটি প্রশ্নে ২-৩টি সাবলীল বাক্য ও স্বাভাবিক সংযোগকারী ব্যবহার করুন।",
            ),
            (
                "Part 2 Cue Card 1-Minute Note Structuring",
                "Sustaining a Coherent 2-Minute Storytelling Arc",
                "lesson",
                "/speaking",
                "IELTS Speaking Part 2 Cue Card One Minute Strategy",
                "১ মিনিটে বুলেট পয়েন্ট অনুযায়ী মূল ঘটনা, অনুভূতি ও ব্যাকরণগত বৈচিত্র্য সাজিয়ে নিন।",
            ),
            (
                "Part 3 Abstract Opinion & Balanced Counter-Arguments",
                "Spontaneous Complex Reasoning With AI Partner",
                "drill",
                "/ai-speaking-partner",
                "IELTS Speaking Part 3 Abstract Discussion Band 8",
                "বিমূর্ত প্রশ্নে কারণ-প্রভাব ও ভবিষ্যৎ সম্ভাবনা ব্যাখ্যা করতে 'On balance', 'Whereas' ব্যবহার করুন।",
            ),
        ],
        "grammar": [
            (
                "Complex Clauses, Relative Pronouns & Participles",
                f"Grammatical Range Upgrade (Current {current_band} → {target_band})",
                "lesson",
                "/part-practice",
                "Complex Sentences for IELTS Band 8",
                "প্রতিটি রচনা ও স্পিকিং উত্তরে কমপক্ষে ২-৩টি জটিল ও শর্তসাপেক্ষ (Conditional) বাক্য ব্যবহার করুন।",
            ),
            (
                "Error Log Consolidation & Spaced Mistake Repair",
                "Weakness Vault Retrieval & Accuracy Check",
                "review",
                "/spaced-repetition",
                "IELTS Common Grammar Mistakes Band 7",
                "আগের পরীক্ষায় যে গ্রামার ও স্পেলিং ভুল হয়েছে সেগুলো রিভিশন দিয়ে স্থায়ীভাবে ঠিক করুন।",
            ),
        ],
    }

    normalized_weak = []
    for area in weak_areas:
        m = _normalize_module(area, fallback="")
        if m in library_by_module and m not in normalized_weak:
            normalized_weak.append(m)

    all_modules = ["listening", "reading", "writing", "speaking", "grammar"]
    # Weight weak modules heavily (~2x) before rotating through other skills
    rotation_pool: List[str] = []
    for w in normalized_weak:
        rotation_pool.extend([w, w])
    for m in all_modules:
        if m not in normalized_weak:
            rotation_pool.append(m)
    if not rotation_pool:
        rotation_pool = ["reading", "writing", "listening", "speaking", "grammar"]

    mod_cursors: Dict[str, int] = {m: 0 for m in library_by_module}
    tasks: List[Dict[str, Any]] = []

    for day_idx in range(days_to_generate):
        if day_idx > 0 and (day_idx + 1) % 7 == 0:
            tasks.append({
                "day_offset": day_idx,
                "module": "reading" if is_gt else "listening",
                "title": f"Week {(day_idx + 1) // 7} Timed Cambridge Full Simulation",
                "subtitle": f"Diagnostic Benchmark Check (Goal: Band {target_band})",
                "duration_minutes": max(daily_minutes, 60),
                "xp_reward": 35,
                "task_type": "full_mock",
                "notes_bangla": "সময়সীমা মেনে পূর্ণাঙ্গ মক টেস্ট দিন এবং পরীক্ষার পর দুর্বল অংশগুলো চিহ্নিত করুন।",
                "video_title": "IELTS Exam Day Time Management Tips",
                "video_url": "https://www.youtube.com/results?search_query=IELTS+exam+time+management+tips",
                "action_route": "/full-mock",
            })
            continue

        if day_idx > 4 and day_idx % 6 == 5:
            tasks.append({
                "day_offset": day_idx,
                "module": "grammar",
                "title": "Weakness Vault Error Consolidation Review",
                "subtitle": "Spaced Repetition & Band-Trap Eliminator",
                "duration_minutes": max(20, min(daily_minutes, 45)),
                "xp_reward": 25,
                "task_type": "review",
                "notes_bangla": "গত কয়েকদিনের ভুল প্রশ্ন ও ভোকাবুলারি পুনরায় অনুশীলন করে দখল নিশ্চিত করুন।",
                "video_title": "IELTS Error Log Review Method",
                "video_url": "https://www.youtube.com/results?search_query=IELTS+error+log+study+method",
                "action_route": "/spaced-repetition",
            })
            continue

        mod = rotation_pool[day_idx % len(rotation_pool)]
        bank = library_by_module[mod]
        idx = mod_cursors[mod] % len(bank)
        mod_cursors[mod] += 1
        title, subtitle, task_type, route, vid_title, bangla = bank[idx]

        tasks.append({
            "day_offset": day_idx,
            "module": mod,
            "title": title,
            "subtitle": subtitle,
            "duration_minutes": daily_minutes,
            "xp_reward": 25 if task_type == "drill" else 20,
            "task_type": task_type,
            "notes_bangla": bangla,
            "video_title": vid_title,
            "video_url": f"https://www.youtube.com/results?search_query={quote_plus(vid_title)}",
            "action_route": route,
        })

    return tasks


@router.get("/active")
async def get_active_study_plan(
    user: AuthUser = Depends(get_current_user),
    tz_offset_minutes: Optional[int] = Query(default=None),
    workspace_scope: Optional[str] = Query(default=None),
    org_id: Optional[str] = Query(default=None),
    x_workspace_scope: Optional[str] = Header(default=None),
    x_org_id: Optional[str] = Header(default=None),
):
    db = get_supabase()
    eff_scope = workspace_scope or x_workspace_scope
    eff_org_id = org_id or x_org_id
    scope, resolved_org_id = resolve_workspace_scope(
        db, user_id=user.user_id, user_email=user.email, workspace_scope=eff_scope, org_id=eff_org_id
    )

    try:
        q = (
            db.table("study_plans")
            .select("*")
            .eq("user_id", user.user_id)
            .eq("is_active", True)
        )
        q = apply_workspace_filter(q, scope, resolved_org_id)
        plan_res = q.order("created_at", desc=True).limit(1).execute()
    except Exception as e:
        logger.warning(f"[STUDY_PLAN] Could not query study_plans table: {e}")
        return {
            "has_plan": False,
            "plan": None,
            "tasks": [],
            "metrics": {
                "completed_tasks": 0,
                "total_tasks": 0,
                "progress_percentage": 0,
                "day_streak": 0,
            },
        }

    if not plan_res.data:
        return {
            "has_plan": False,
            "plan": None,
            "tasks": [],
            "metrics": {
                "completed_tasks": 0,
                "total_tasks": 0,
                "progress_percentage": 0,
                "day_streak": 0,
            },
        }

    plan = plan_res.data[0]

    try:
        tasks_res = (
            db.table("study_plan_tasks")
            .select("*")
            .eq("plan_id", plan["id"])
            .order("scheduled_date", desc=False)
            .execute()
        )
        raw_tasks = tasks_res.data or []
    except Exception as e:
        logger.warning(f"[STUDY_PLAN] Could not query study_plan_tasks table: {e}")
        raw_tasks = []

    tasks = [_sanitize_task_for_response(t) for t in raw_tasks]
    completed_count = sum(1 for t in tasks if t.get("is_completed"))
    total_count = len(tasks)

    # Aggregate local-timezone streak across ALL live student activity tables in active workspace
    activity_summary = collect_user_activity_summary(
        db,
        user.user_id,
        tz_offset_minutes,
        workspace_scope=scope,
        org_id=resolved_org_id,
        user_email=user.email,
    )

    return {
        "has_plan": True,
        "plan": {
            **plan,
            "phase_name": _clean_text(plan.get("phase_name"), f"Roadmap to Band {plan.get('target_band', 7.5)}"),
        },
        "tasks": tasks,
        "metrics": {
            "completed_tasks": completed_count,
            "total_tasks": total_count,
            "progress_percentage": round((completed_count / total_count * 100), 1)
            if total_count > 0
            else 0,
            "day_streak": activity_summary["current_streak"],
            "best_streak": activity_summary["best_streak"],
        },
    }


@router.post("/generate", dependencies=[Depends(rate_limit_ai("study_plan_generate", limit=15, window_seconds=60))])
async def generate_study_plan(
    data: DiagnosticSubmission,
    user: AuthUser = Depends(get_current_user),
    x_workspace_scope: Optional[str] = Header(default=None),
    x_org_id: Optional[str] = Header(default=None),
):
    db = get_supabase()
    resolved_scope, resolved_org_id = enforce_and_consume_org_ai_credit(
        db,
        user_id=user.user_id,
        user_email=user.email,
        workspace_scope=data.workspace_scope or x_workspace_scope or ("enterprise" if (data.org_id or x_org_id) else "personal"),
        org_id=data.org_id or x_org_id,
        amount=1,
    )
    start_date = get_local_today(data.tz_offset_minutes)

    parsed_exam_date: Optional[str] = None
    days_until_exam: Optional[int] = None
    if data.target_exam_date and str(data.target_exam_date).strip():
        try:
            exam_dt = date.fromisoformat(str(data.target_exam_date).strip()[:10])
            parsed_exam_date = exam_dt.isoformat()
            days_until_exam = max(1, (exam_dt - start_date).days)
        except ValueError:
            parsed_exam_date = None

    total_days = data.duration_weeks * 7
    if days_until_exam is not None and 3 <= days_until_exam < total_days:
        planning_days = days_until_exam
    else:
        planning_days = total_days
    days_to_generate = min(max(planning_days, 7), 28)

    band_gap = round(data.target_band - data.current_band, 1)
    daily_hours = round(data.daily_minutes / 60.0, 2)
    track_label = (
        "General Training (Letters, Everyday & Workplace Reading)"
        if "general" in (data.exam_type or "").lower()
        else "Academic (Charts/Graphs Task 1 & Research Passages)"
    )

    # Deactivate existing plans ONLY within the active workspace scope
    try:
        deact_q = db.table("study_plans").update({"is_active": False}).eq("user_id", user.user_id)
        deact_q = apply_workspace_filter(deact_q, resolved_scope, resolved_org_id)
        deact_q.execute()
    except Exception as e:
        logger.warning(f"[STUDY_PLAN] Failed deactivating old plans: {e}")

    default_phase = f"Phase 1: Band {data.current_band} → {data.target_band} Diagnostic Roadmap"
    new_plan_payload = {
        "user_id": user.user_id,
        "current_band": data.current_band,
        "target_band": data.target_band,
        "exam_type": data.exam_type,
        "duration_weeks": data.duration_weeks,
        "daily_minutes": data.daily_minutes,
        "exam_date": parsed_exam_date,
        "weak_areas": data.weak_areas,
        "phase_name": default_phase,
        "is_active": True,
        "org_id": resolved_org_id,
        "workspace_scope": resolved_scope,
    }

    try:
        created_plan = db.table("study_plans").insert(new_plan_payload).execute()
        if not created_plan.data:
            raise HTTPException(status_code=500, detail="Failed to initialize study plan record")
        plan_id = created_plan.data[0]["id"]
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[STUDY_PLAN] Failed inserting study plan: {e}")
        raise HTTPException(status_code=500, detail=f"Database error initializing plan: {str(e)}")

    exam_date_line = (
        f"- Target Exam Date: {parsed_exam_date} ({days_until_exam} days remaining)"
        if parsed_exam_date and days_until_exam is not None
        else f"- Planning Horizon: {data.duration_weeks} weeks ({planning_days} days)"
    )
    weak_list = ", ".join(data.weak_areas) if data.weak_areas else "Balanced across all 4 skills"

    prompt = f"""
You are the Academic Director at an enterprise Cambridge IELTS Diagnostic Academy.
Design an actionable, non-generic, day-by-day study curriculum tailored strictly to this student's profile:

STUDENT DIAGNOSTIC PROFILE:
- Current Overall Band: {data.current_band}
- Target Overall Band: {data.target_band} (Required improvement gap: {band_gap:+.1f})
- Exam Track: {track_label}
{exam_date_line}
- Daily Study Budget: {data.daily_minutes} minutes/day (~{daily_hours} hours/day)
- Priority Weak Modules: {weak_list}
- Schedule Window: Generate EXACTLY {days_to_generate} sequential tasks covering day_offset 0 through {days_to_generate - 1} starting {start_date.isoformat()}.

CURRICULUM ARCHITECTURE RULES:
1. If Priority Weak Modules are specified, allocate at least 55% of Week 1–2 tasks to repairing those weak skills while still rotating Listening, Reading, Writing, and Speaking so the candidate retains overall balance.
2. Sequence pedagogy in clear progressive phases:
   - Week 1 (days 0–6): Core mechanics & targeted weak-skill elimination.
   - Week 2 (days 7–13): Specific IELTS question types (e.g., TFNG, Matching Headings, Map Labeling, Task 1 Overview / GT Letters, Part 2 Cue Cards) & timed accuracy drills.
   - Week 3+ (days 14+): High-band precision, AI essay rewrites, and timed full simulations.
   - Include at least 1 `full_mock` every 7th day (days 6, 13, 20, 27 if in range) and `review` error-log days to consolidate mistakes.
3. Respect Exam Track: For Academic Writing focus on charts/graphs/maps/processes + discursive essays; for General Training Writing focus on formal/semi-formal/informal letters + everyday reading sections.
4. Calibrate durations realistically around {data.daily_minutes} minutes (`full_mock` days can use {max(data.daily_minutes, 60)}).
5. Map EVERY `action_route` ONLY to real modules inside this platform:
   - Listening practice -> "/listening"
   - Reading practice -> "/reading"
   - Writing essay/letter/chart lab -> "/writing"
   - Sentence upgrade / Band 8 lexical rewriting -> "/ai-rewriter"
   - Interactive conversational speaking drill -> "/ai-speaking-partner"
   - Full 3-part recorded speaking exam -> "/speaking"
   - Question-type drills & grammar precision -> "/part-practice"
   - Timed Cambridge simulation -> "/full-mock"
   - Mistake review / spaced repetition -> "/spaced-repetition"
6. Every field must be clean, concise, human-readable prose with ZERO placeholder text, ZERO raw JSON snippets, and ZERO Markdown fences:
   - `title`: Specific IELTS skill + concrete deliverable (e.g., "Passage 2 Matching Headings & Distractor Elimination").
   - `subtitle`: Timing/band benchmark (e.g., "20-Min Section Drill · Target Band {data.target_band}").
   - `notes_bangla`: Helpful 1-sentence tactical coaching tip written naturally in Bengali.
   - `video_title`: Descriptive YouTube topic title (e.g., "IELTS Advantage - Matching Headings Step-by-Step").
   - `video_query`: Clean YouTube search phrase matching `video_title`.
   - `module`: Strictly one of ["listening", "reading", "writing", "speaking", "grammar"].
   - `task_type`: Strictly one of ["lesson", "drill", "full_mock", "review"].
   - `xp_reward`: Integer 15 to 40.
"""

    ai_phase_name: Optional[str] = None
    raw_tasks: Optional[List[Dict[str, Any]]] = None
    planner_source = "fallback"

    # Tier 1: Official google-genai structured JSON schema
    try:
        from app.services.llm_service import generate_json

        ai_res = await generate_json(
            prompt=prompt,
            response_schema=GeneratedStudyPlanPayload,
            timeout_seconds=35.0,
        )
        raw_data = ai_res.get("data")
        if isinstance(raw_data, dict):
            ai_phase_name = _clean_text(raw_data.get("phase_name"), default_phase)
            if isinstance(raw_data.get("tasks"), list) and len(raw_data["tasks"]) > 0:
                raw_tasks = raw_data["tasks"]
                planner_source = f"gemini:{ai_res.get('model')}"
        elif isinstance(raw_data, list) and len(raw_data) > 0:
            raw_tasks = raw_data
            planner_source = f"gemini:{ai_res.get('model')}"
    except Exception as e:
        logger.warning(f"[STUDY_PLAN] google-genai structured planning failed: {e}")

    # Tier 2: OpenRouter JSON fallback if Gemini failed or returned empty
    if not raw_tasks:
        try:
            from app.services.ai_client import get_ai_response_json

            or_data = await get_ai_response_json(
                messages=[{"role": "user", "content": prompt + "\nReturn JSON object {\"phase_name\": str, \"tasks\": [...]}"}],
                temperature=0.4,
                max_tokens=4000,
            )
            if isinstance(or_data, dict):
                ai_phase_name = _clean_text(or_data.get("phase_name"), default_phase)
                if isinstance(or_data.get("tasks"), list) and len(or_data["tasks"]) > 0:
                    raw_tasks = or_data["tasks"]
                    planner_source = "openrouter"
            elif isinstance(or_data, list) and len(or_data) > 0:
                raw_tasks = or_data
                planner_source = "openrouter"
        except Exception as or_err:
            logger.warning(f"[STUDY_PLAN] OpenRouter fallback failed: {or_err}")

    # Update phase_name if AI returned a clean customized phase title
    if ai_phase_name and ai_phase_name != default_phase:
        try:
            db.table("study_plans").update({"phase_name": ai_phase_name}).eq("id", plan_id).execute()
        except Exception:
            pass

    # Merge & normalize AI tasks across exact day_offset 0..days_to_generate-1,
    # topping up any skipped days with personalized deterministic tasks.
    personalized_bank = _build_personalized_fallback_tasks(
        current_band=data.current_band,
        target_band=data.target_band,
        exam_type=data.exam_type,
        daily_minutes=data.daily_minutes,
        days_to_generate=days_to_generate,
        weak_areas=data.weak_areas,
    )
    fallback_by_day = {item["day_offset"]: item for item in personalized_bank}

    normalized_by_day: Dict[int, Dict[str, Any]] = {}
    if raw_tasks and isinstance(raw_tasks, list):
        for idx, item in enumerate(raw_tasks):
            if not isinstance(item, dict):
                continue
            try:
                day_off = int(item.get("day_offset", idx))
            except (TypeError, ValueError):
                day_off = idx
            if day_off < 0 or day_off >= days_to_generate or day_off in normalized_by_day:
                continue

            fb = fallback_by_day[day_off]
            mod = _normalize_module(item.get("module"), fallback=fb["module"])
            t_type = _normalize_task_type(item.get("task_type"))
            title = _clean_text(item.get("title"), fb["title"])
            subtitle = _clean_text(item.get("subtitle"), fb["subtitle"])
            notes_bangla = _clean_text(item.get("notes_bangla"), fb["notes_bangla"])
            video_title = _clean_text(item.get("video_title"), fb["video_title"])
            video_query = _clean_text(item.get("video_query"), video_title)

            try:
                dur = max(15, min(300, int(item.get("duration_minutes", data.daily_minutes))))
            except (TypeError, ValueError):
                dur = data.daily_minutes
            try:
                xp = max(15, min(50, int(item.get("xp_reward", 20))))
            except (TypeError, ValueError):
                xp = 20

            normalized_by_day[day_off] = {
                "day_offset": day_off,
                "module": mod,
                "title": title,
                "subtitle": subtitle,
                "duration_minutes": dur,
                "xp_reward": xp,
                "task_type": t_type,
                "notes_bangla": notes_bangla,
                "video_title": video_title,
                "video_url": f"https://www.youtube.com/results?search_query={quote_plus(video_query)}",
                "action_route": _normalize_action_route(item.get("action_route"), mod, t_type),
            }

    task_records: List[Dict[str, Any]] = []
    for day_off in range(days_to_generate):
        chosen = normalized_by_day.get(day_off, fallback_by_day[day_off])
        task_date = start_date + timedelta(days=day_off)
        task_records.append({
            "plan_id": plan_id,
            "user_id": user.user_id,
            "scheduled_date": task_date.isoformat(),
            "module": chosen["module"],
            "title": chosen["title"],
            "subtitle": chosen["subtitle"],
            "duration_minutes": chosen["duration_minutes"],
            "xp_reward": chosen["xp_reward"],
            "task_type": chosen["task_type"],
            "notes_bangla": chosen["notes_bangla"],
            "video_title": chosen["video_title"],
            "video_url": chosen["video_url"],
            "action_route": chosen["action_route"],
            "is_completed": False,
        })

    try:
        db.table("study_plan_tasks").insert(task_records).execute()
    except Exception as e:
        logger.error(f"[STUDY_PLAN] Error batch inserting tasks: {e}")
        raise HTTPException(status_code=500, detail=f"Database error inserting tasks: {str(e)}")

    return {
        "status": "success",
        "plan_id": plan_id,
        "tasks_created": len(task_records),
        "planner_source": planner_source,
    }


@router.patch("/tasks/{task_id}/toggle")
async def toggle_task_completion(
    task_id: str,
    req: TaskToggleRequest,
    user: AuthUser = Depends(get_current_user),
    tz_offset_minutes: Optional[int] = Query(default=None),
):
    db = get_supabase()
    now_ts = datetime.now(timezone.utc).isoformat() if req.is_completed else None
    try:
        res = (
            db.table("study_plan_tasks")
            .update({
                "is_completed": req.is_completed,
                "completed_at": now_ts,
            })
            .eq("id", task_id)
            .eq("user_id", user.user_id)
            .execute()
        )
    except Exception as e:
        logger.error(f"[STUDY_PLAN] Error toggling task {task_id}: {e}")
        raise HTTPException(status_code=500, detail=f"Database error toggling task: {str(e)}")

    if not res.data:
        raise HTTPException(status_code=404, detail="Task not found or access denied")

    plan_scope = "personal"
    plan_org_id: Optional[str] = None
    try:
        p_id = res.data[0].get("plan_id")
        if p_id:
            p_res = db.table("study_plans").select("org_id, workspace_scope").eq("id", p_id).limit(1).execute()
            if p_res.data:
                plan_org_id = p_res.data[0].get("org_id")
                plan_scope = p_res.data[0].get("workspace_scope") or ("enterprise" if plan_org_id else "personal")
    except Exception:
        pass

    activity_summary = collect_user_activity_summary(
        db,
        user.user_id,
        tz_offset_minutes,
        workspace_scope=plan_scope,
        org_id=plan_org_id,
        user_email=user.email,
    )

    return {
        "status": "updated",
        "task": _sanitize_task_for_response(res.data[0]),
        "day_streak": activity_summary["current_streak"],
        "best_streak": activity_summary["best_streak"],
    }


@router.delete("/active")
async def reset_active_study_plan(
    user: AuthUser = Depends(get_current_user),
    workspace_scope: Optional[str] = Query(default=None),
    org_id: Optional[str] = Query(default=None),
    x_workspace_scope: Optional[str] = Header(default=None),
    x_org_id: Optional[str] = Header(default=None),
):
    db = get_supabase()
    eff_scope = workspace_scope or x_workspace_scope
    eff_org_id = org_id or x_org_id
    scope, resolved_org_id = resolve_workspace_scope(
        db, user_id=user.user_id, user_email=user.email, workspace_scope=eff_scope, org_id=eff_org_id
    )
    try:
        q = db.table("study_plans").update({"is_active": False}).eq("user_id", user.user_id)
        q = apply_workspace_filter(q, scope, resolved_org_id)
        q.execute()
    except Exception as e:
        logger.error(f"[STUDY_PLAN] Error resetting active plan: {e}")
        raise HTTPException(status_code=500, detail=f"Database error resetting plan: {str(e)}")

    return {"status": "reset_successful"}
