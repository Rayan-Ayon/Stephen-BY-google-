import logging
from datetime import date, timedelta
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, Header, Query
from app.core.auth import AuthUser, get_current_user
from app.services.org_quota_service import resolve_workspace_scope
from app.services.streak_service import (
    collect_user_activity_summary,
    compute_streaks_from_dates,
    get_local_today,
    parse_timestamp_local_date,
    resolve_tz_offset_minutes,
)
from app.services.supabase_service import get_supabase

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/overview", tags=["overview"])


def parse_timestamp_date(ts_str: Optional[str], tz_offset_minutes: Optional[int] = None) -> Optional[date]:
    return parse_timestamp_local_date(ts_str, tz_offset_minutes)


@router.get("/metrics")
async def get_overview_metrics(
    user: AuthUser = Depends(get_current_user),
    tz_offset_minutes: Optional[int] = Query(default=None),
    workspace_scope: Optional[str] = Query(default=None),
    org_id: Optional[str] = Query(default=None),
    x_workspace_scope: Optional[str] = Header(default=None),
    x_org_id: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    db = get_supabase()
    uid = user.user_id
    eff_scope = workspace_scope or x_workspace_scope
    eff_org_id = org_id or x_org_id
    summary = collect_user_activity_summary(
        db,
        uid,
        tz_offset_minutes,
        workspace_scope=eff_scope,
        org_id=eff_org_id,
        user_email=user.email,
    )
    today: date = summary["today"]
    offset_min: int = summary["tz_offset_minutes"]
    seven_days_ago = today - timedelta(days=7)
    fourteen_days_ago = today - timedelta(days=13)

    mocks = summary["mocks"]
    drills = summary["drills"]
    writings = summary["writings"]
    speakings = summary["speakings"]
    all_tasks = summary["tasks"]
    activity_dates = summary["activity_dates"]

    # 3. Calculate Modular Band Scores (Latest per module)
    latest_scores: Dict[str, Optional[float]] = {
        "reading": None,
        "listening": None,
        "writing": None,
        "speaking": None,
    }

    # Extract from full mock exam attempts first
    for m in mocks:
        mod = (m.get("module") or "").lower()
        if mod in latest_scores and latest_scores[mod] is None and m.get("band_score") is not None:
            try:
                latest_scores[mod] = float(m["band_score"])
            except (ValueError, TypeError):
                pass

    # Extract from part practice drills if still None
    for d in drills:
        mod = (d.get("module") or "").lower()
        if mod in latest_scores and latest_scores[mod] is None and d.get("band_score") is not None:
            try:
                latest_scores[mod] = float(d["band_score"])
            except (ValueError, TypeError):
                pass

    # Extract latest writing score
    if latest_scores["writing"] is None and writings and writings[0].get("overall_band"):
        try:
            latest_scores["writing"] = float(writings[0]["overall_band"])
        except (ValueError, TypeError):
            pass

    # Extract latest speaking score
    if latest_scores["speaking"] is None and speakings:
        sp_score = speakings[0].get("teacher_override_band") or speakings[0].get("overall_band")
        if sp_score is not None:
            try:
                latest_scores["speaking"] = float(sp_score)
            except (ValueError, TypeError):
                pass

    valid_bands = [b for b in latest_scores.values() if b is not None]
    overall_band = round(sum(valid_bands) / len(valid_bands), 1) if valid_bands else None

    # 4. Calculate Practice Time (Last 7 Days & Total) in user's local timezone
    total_seconds = 0
    seven_day_seconds = 0

    for m in mocks:
        dur = m.get("time_spent_seconds") or 0
        total_seconds += dur
        dt = parse_timestamp_local_date(m.get("created_at"), offset_min)
        if dt and dt >= seven_days_ago:
            seven_day_seconds += dur

    for d in drills:
        dur = d.get("time_spent_seconds") or 0
        total_seconds += dur
        dt = parse_timestamp_local_date(d.get("created_at"), offset_min)
        if dt and dt >= seven_days_ago:
            seven_day_seconds += dur

    # 5. Today's Tasks & Total XP from Study Plan
    todays_tasks = [t for t in all_tasks if t.get("scheduled_date") == today.isoformat()]
    completed_tasks = [t for t in all_tasks if t.get("is_completed")]

    # Calculate XP: 20 XP per task completed + 30 XP per exam taken + 15 XP per drill
    total_xp = (len(completed_tasks) * 20) + (len(mocks) * 30) + (len(drills) * 15)

    # 6. Calculate Questions Answered & Accuracy
    total_questions = sum(m.get("total_questions") or 0 for m in mocks)
    total_correct = sum(m.get("correct_count") or 0 for m in mocks)
    accuracy_rate = round((total_correct / total_questions * 100), 1) if total_questions > 0 else None

    # 7. Local-timezone Day Streak Calculation (aggregated across all tables)
    streak = summary["current_streak"]
    best_streak = summary["best_streak"]

    # 8. 14-Day Consistency Heatmap Grid
    consistency_days = []
    for i in range(14):
        d = fourteen_days_ago + timedelta(days=i)
        is_today = (d == today)
        has_act = (d in activity_dates)

        status = "no_activity"
        if has_act:
            status = "completed"
        elif d < today:
            status = "missed"

        consistency_days.append({
            "day_number": d.day,
            "date": d.isoformat(),
            "is_today": is_today,
            "status": status,
        })

    # 9. Dynamic Mihu AI Insight
    lowest_mod = None
    if valid_bands:
        lowest_mod = min((k for k, v in latest_scores.items() if v is not None), key=lambda k: latest_scores[k] or 0)

    if lowest_mod:
        mihu_headline = f"Focus priority: Boost your {lowest_mod.capitalize()} band score"
        mihu_body = f"Your recent diagnostic trends indicate {lowest_mod.capitalize()} is lagging behind your target. Complete targeted drills to bring it in balance."
    else:
        mihu_headline = "Keep practicing consistently across all four skills"
        mihu_body = "Complete your diagnostic test or first mock test to unlock personalized AI recommendations."

    return {
        "user_email": user.email,
        "overall_band": overall_band,
        "skills": latest_scores,
        "day_streak": streak,
        "best_streak": best_streak,
        "activity_dates": sorted(d.isoformat() for d in activity_dates),
        "practice_time_7d_min": round(seven_day_seconds / 60),
        "practice_time_total_min": round(total_seconds / 60),
        "total_xp": total_xp,
        "questions_answered": total_questions,
        "accuracy_rate": accuracy_rate,
        "todays_tasks": todays_tasks,
        "consistency": consistency_days,
        "mihu_guidance": {
            "headline": mihu_headline,
            "body": mihu_body,
            "weak_module": lowest_mod or "speaking",
        },
    }


def _safe_display_name(display_name: Optional[str], email: Optional[str], user_id: str, is_self: bool, is_enterprise: bool) -> str:
    if is_self:
        base = (display_name or (email.split("@")[0] if email and "@" in email else "") or "You").strip()
        return f"{base} (You)"
    if is_enterprise:
        if display_name and display_name.strip():
            return display_name.strip()
        if email and "@" in email:
            return email.split("@")[0].replace(".", " ").title()
        return f"Learner {user_id[:6]}"
    # Anonymized display name in Personal Sandbox global leaderboard
    raw = (display_name or (email.split("@")[0] if email and "@" in email else "")).strip()
    if raw:
        parts = [p for p in raw.replace(".", " ").replace("_", " ").split() if p]
        if len(parts) >= 2:
            return f"{parts[0][:10].title()} {parts[1][0].upper()}."
        return f"{parts[0][:10].title()}"
    return f"Scholar #{user_id[:4].upper()}"


@router.get("/leaderboard")
async def get_workspace_leaderboard(
    user: AuthUser = Depends(get_current_user),
    tz_offset_minutes: Optional[int] = Query(default=None),
    workspace_scope: Optional[str] = Query(default=None),
    org_id: Optional[str] = Query(default=None),
    x_workspace_scope: Optional[str] = Header(default=None),
    x_org_id: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    """Live workspace-scoped Leaderboard computed strictly from real learner telemetry."""
    db = get_supabase()
    eff_scope = workspace_scope or x_workspace_scope
    eff_org_id = org_id or x_org_id
    scope, resolved_org_id = resolve_workspace_scope(
        db,
        user_id=user.user_id,
        user_email=user.email,
        workspace_scope=eff_scope,
        org_id=eff_org_id,
    )
    offset_min = resolve_tz_offset_minutes(tz_offset_minutes)
    today = get_local_today(offset_min)

    org_name: Optional[str] = None
    buckets: Dict[str, Dict[str, Any]] = {}

    def _ensure_bucket(uid: str, email: Optional[str] = None, name: Optional[str] = None) -> Dict[str, Any]:
        key = str(uid)
        if key not in buckets:
            buckets[key] = {
                "user_id": key,
                "email": (email or "").strip().lower(),
                "display_name": name or "",
                "bands": [],
                "total_attempts": 0,
                "xp": 0,
                "dates": set(),
            }
        elif not buckets[key]["display_name"] and name:
            buckets[key]["display_name"] = name
        return buckets[key]

    # Always ensure caller has an entry
    _ensure_bucket(user.user_id, user.email)

    def _scoped(q):
        if scope == "enterprise" and resolved_org_id:
            return q.eq("org_id", resolved_org_id).eq("workspace_scope", "enterprise")
        return q.is_("org_id", "null")

    if scope == "enterprise" and resolved_org_id:
        try:
            org_res = db.table("organizations").select("name").eq("id", resolved_org_id).limit(1).execute()
            if org_res.data:
                org_name = org_res.data[0].get("name")
            mem_res = (
                db.table("org_members")
                .select("user_id, email, display_name, role, status")
                .eq("org_id", resolved_org_id)
                .eq("status", "active")
                .execute()
            )
            for m in (mem_res.data or []):
                if m.get("user_id") and (m.get("role") == "student" or str(m.get("user_id")) == user.user_id):
                    _ensure_bucket(str(m["user_id"]), m.get("email"), m.get("display_name"))
        except Exception as exc:
            logger.warning(f"[LEADERBOARD] Failed loading org members: {exc}")

    try:
        exams = _scoped(db.table("exam_attempts").select("user_id, user_email, student_name, band_score, created_at")).limit(500).execute().data or []
    except Exception:
        exams = []
    try:
        drills = _scoped(db.table("part_practice_attempts").select("user_id, user_email, band_score, created_at")).limit(500).execute().data or []
    except Exception:
        drills = []
    try:
        writings = _scoped(db.table("writing_submissions").select("user_id, user_email, overall_band, teacher_override_band, created_at")).limit(500).execute().data or []
    except Exception:
        writings = []
    try:
        speakings = _scoped(db.table("speaking_submissions").select("user_id, user_email, overall_band, teacher_override_band, created_at")).limit(500).execute().data or []
    except Exception:
        speakings = []

    allowed_ids = set(buckets.keys()) if (scope == "enterprise" and resolved_org_id) else None

    for row in exams:
        uid = row.get("user_id")
        if not uid or (allowed_ids is not None and str(uid) not in allowed_ids):
            continue
        b = _ensure_bucket(str(uid), row.get("user_email"), row.get("student_name"))
        b["total_attempts"] += 1
        b["xp"] += 30
        if row.get("band_score") is not None:
            try:
                val = float(row["band_score"])
                if val > 0:
                    b["bands"].append(val)
            except (ValueError, TypeError):
                pass
        dt = parse_timestamp_local_date(row.get("created_at"), offset_min)
        if dt:
            b["dates"].add(dt)

    for row in drills:
        uid = row.get("user_id")
        if not uid or (allowed_ids is not None and str(uid) not in allowed_ids):
            continue
        b = _ensure_bucket(str(uid), row.get("user_email"))
        b["total_attempts"] += 1
        b["xp"] += 15
        if row.get("band_score") is not None:
            try:
                val = float(row["band_score"])
                if val > 0:
                    b["bands"].append(val)
            except (ValueError, TypeError):
                pass
        dt = parse_timestamp_local_date(row.get("created_at"), offset_min)
        if dt:
            b["dates"].add(dt)

    for row in writings:
        uid = row.get("user_id")
        if not uid or (allowed_ids is not None and str(uid) not in allowed_ids):
            continue
        b = _ensure_bucket(str(uid), row.get("user_email"))
        b["total_attempts"] += 1
        b["xp"] += 25
        sc = row.get("teacher_override_band") or row.get("overall_band")
        if sc is not None:
            try:
                val = float(sc)
                if val > 0:
                    b["bands"].append(val)
            except (ValueError, TypeError):
                pass
        dt = parse_timestamp_local_date(row.get("created_at"), offset_min)
        if dt:
            b["dates"].add(dt)

    for row in speakings:
        uid = row.get("user_id")
        if not uid or (allowed_ids is not None and str(uid) not in allowed_ids):
            continue
        b = _ensure_bucket(str(uid), row.get("user_email"))
        b["total_attempts"] += 1
        b["xp"] += 25
        sc = row.get("teacher_override_band") or row.get("overall_band")
        if sc is not None:
            try:
                val = float(sc)
                if val > 0:
                    b["bands"].append(val)
            except (ValueError, TypeError):
                pass
        dt = parse_timestamp_local_date(row.get("created_at"), offset_min)
        if dt:
            b["dates"].add(dt)

    entries = []
    for uid, b in buckets.items():
        # In enterprise/global views, include learners who have activity or are the current user
        if b["total_attempts"] == 0 and uid != user.user_id:
            continue
        avg_band = round(sum(b["bands"]) / len(b["bands"]), 1) if b["bands"] else 0.0
        cur_streak, best_streak = compute_streaks_from_dates(b["dates"], today)
        is_self = uid == user.user_id
        display = _safe_display_name(
            b.get("display_name"),
            b.get("email"),
            uid,
            is_self=is_self,
            is_enterprise=(scope == "enterprise"),
        )
        initials = "".join(part[0] for part in display.replace("(You)", "").split() if part)[:2].upper() or "ST"
        entries.append({
            "user_id": uid,
            "name": display,
            "initials": initials,
            "avg_band": avg_band,
            "total_attempts": b["total_attempts"],
            "xp": b["xp"],
            "streak": cur_streak,
            "best_streak": best_streak,
            "is_current_user": is_self,
        })

    entries.sort(key=lambda e: (e["avg_band"], e["xp"], e["streak"], e["total_attempts"]), reverse=True)
    for idx, entry in enumerate(entries, start=1):
        entry["rank"] = idx

    active_learners = sum(1 for e in entries if e["total_attempts"] > 0)
    current_user_entry = next((e for e in entries if e["is_current_user"]), None)

    return {
        "workspace_scope": scope,
        "org_id": resolved_org_id,
        "org_name": org_name,
        "learner_count": len(entries),
        "active_learner_count": active_learners,
        "entries": entries,
        "current_user": current_user_entry,
    }
