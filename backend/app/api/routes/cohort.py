"""Multi-tenant Cohort Community & Classroom routes (/api/cohort/*)."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional, Tuple

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.api.routes.org import (
    STAFF_ROLES,
    _capture_org_inspect_context,
    _inspect_ctx_var,
    _is_valid_email,
    _norm_email,
    _parse_iso_dt,
    _require_staff_org,
    _safe_float,
)
from app.core.auth import AuthUser, get_current_user
from app.services.supabase_service import get_supabase

logger = logging.getLogger(__name__)

router = APIRouter(tags=["cohort"], dependencies=[Depends(_capture_org_inspect_context)])

COHORT_LEVELS: List[Dict[str, Any]] = [
    {"level": 1, "title": "Candidate", "minPoints": 0, "unlockHint": "Joined cohort workspace"},
    {"level": 2, "title": "Active Drafter", "minPoints": 80, "unlockHint": "First essay & comment submitted"},
    {"level": 3, "title": "Band 6.5 Climber", "minPoints": 180, "unlockHint": "Consistent weekly practice"},
    {"level": 4, "title": "Band 7.0 Contender", "minPoints": 300, "unlockHint": "Completed 5+ scored drills"},
    {"level": 5, "title": "Structured Thinker", "minPoints": 450, "unlockHint": "Strong Task 2 cohesion checks"},
    {"level": 6, "title": "Band 7.5 Challenger", "minPoints": 640, "unlockHint": "Top 20% batch participation"},
    {"level": 7, "title": "Fluent Examiner", "minPoints": 860, "unlockHint": "Speaking + Writing consistency"},
    {"level": 8, "title": "Band 8.0 Scholar", "minPoints": 1120, "unlockHint": "Peer-helpful exemplar author"},
    {"level": 9, "title": "Band 8.5+ Fellow", "minPoints": 1450, "unlockHint": "Distinguished cohort benchmark"},
]


# ─── Request Schemas ────────────────────────────────────────────────────────


class CreatePostRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=240)
    body: str = Field(..., min_length=2, max_length=10000)
    category: str = Field(default="General Discussion", max_length=64)
    batch_id: Optional[str] = None
    audio_url: Optional[str] = Field(default=None, max_length=1000)
    attachment_url: Optional[str] = Field(default=None, max_length=1000)
    attachment_name: Optional[str] = Field(default=None, max_length=260)
    metadata: Optional[Dict[str, Any]] = None


class ManagePostRequest(CreatePostRequest):
    is_pinned: bool = False


class PinPostRequest(BaseModel):
    is_pinned: Optional[bool] = None


class VotePollRequest(BaseModel):
    option_id: str = Field(..., min_length=1, max_length=120)


class CreateCommentRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=4000)


class CreateCourseRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(default="", max_length=2000)
    category: str = Field(default="General", max_length=80)
    cover_gradient: str = Field(default="from-amber-500/20 to-stone-900", max_length=120)
    batch_id: Optional[str] = None
    sort_order: int = 0
    is_published: bool = True


class CreateLessonRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    content_md: str = Field(default="", max_length=20000)
    video_url: Optional[str] = Field(default=None, max_length=1000)
    resource_url: Optional[str] = Field(default=None, max_length=1000)
    duration_minutes: int = Field(default=15, ge=1, le=600)
    sort_order: int = 0


class PrepChecklistItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    label: str = Field(..., min_length=1, max_length=240)


class CreateEventRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)
    event_type: str = Field(default="live_class", max_length=64)
    starts_at: str = Field(..., min_length=8, max_length=64)
    ends_at: Optional[str] = Field(default=None, max_length=64)
    meeting_url: Optional[str] = Field(default=None, max_length=1000)
    batch_id: Optional[str] = None
    prep_checklist: List[PrepChecklistItem] = Field(default_factory=list)


class EventRsvpRequest(BaseModel):
    rsvp_status: Optional[Literal["going", "interested", "not_going"]] = None
    toggle_rsvp: bool = False
    prep_completed_ids: Optional[List[str]] = None
    toggle_prep_id: Optional[str] = None
    reminder_set: Optional[bool] = None
    toggle_reminder: bool = False


class SendMessageRequest(BaseModel):
    recipient_email: str = Field(..., min_length=3, max_length=200)
    recipient_id: Optional[str] = None
    body: str = Field(..., min_length=1, max_length=4000)


# ─── Helpers ────────────────────────────────────────────────────────────────


def _initials_for(name: Optional[str], email: Optional[str]) -> str:
    clean = (name or "").strip()
    if clean:
        parts = [p for p in clean.split() if p]
        if len(parts) >= 2:
            return (parts[0][0] + parts[1][0]).upper()
        return clean[:2].upper()
    em = (email or "ST").split("@")[0]
    return em[:2].upper() or "ST"


def _display_name_for(name: Optional[str], email: Optional[str]) -> str:
    if name and name.strip():
        return name.strip()
    local = (email or "Member").split("@")[0]
    return local.replace(".", " ").replace("_", " ").replace("-", " ").title() or "Member"


def _cohort_role(member_role: Optional[str]) -> str:
    r = (member_role or "student").strip().lower()
    if r in STAFF_ROLES or r in ("instructor", "admin", "mentor"):
        return "instructor"
    return "student"


def _level_for_points(points: int) -> Dict[str, Any]:
    current = COHORT_LEVELS[0]
    for lvl in COHORT_LEVELS:
        if points >= int(lvl["minPoints"]):
            current = lvl
    return current


def _format_relative(dt_str: Any) -> str:
    dt = _parse_iso_dt(dt_str)
    if not dt:
        return "Recently"
    diff = datetime.now(timezone.utc) - dt
    secs = max(0, int(diff.total_seconds()))
    if secs < 60:
        return "Just now"
    mins = secs // 60
    if mins < 60:
        return f"{mins}m ago"
    hrs = mins // 60
    if hrs < 24:
        return f"{hrs}h ago"
    days = hrs // 24
    if days == 1:
        return "Yesterday"
    return f"{days}d ago"


def _require_cohort_member_org(
    db: Any,
    user: AuthUser,
    org_id: Optional[str] = None,
    x_org_id: Optional[str] = None,
) -> Tuple[Dict[str, Any], Dict[str, Any], bool, bool]:
    """
    Verify user is an active member/owner of the requested org, or a verified
    Super Admin in inspection mode.
    Returns (member_row, org_row, is_superadmin_inspection, readonly_mode).
    """
    requested_oid = (org_id or x_org_id or "").strip() or None
    ctx = _inspect_ctx_var.get()
    inspect_requested = bool(ctx.get("inspect_requested"))
    read_only_requested = bool(ctx.get("read_only"))
    req_method = str(ctx.get("method") or "GET").upper()

    if inspect_requested:
        from app.api.routes.superadmin import is_authorized_super_admin_email

        sa_row = is_authorized_super_admin_email(db, user.email)
        if not sa_row:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "SUPERADMIN_REQUIRED",
                    "detail": "Super Admin privileges required for cross-tenant inspection.",
                },
            )
        q_org = db.table("organizations").select("*")
        if requested_oid:
            q_org = q_org.eq("id", requested_oid)
        o_res = q_org.order("created_at", desc=False).limit(1).execute()
        if not o_res.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Target organization not found for Super Admin inspection.",
            )
        selected_org = o_res.data[0]
        if read_only_requested and req_method in ("POST", "PUT", "PATCH", "DELETE"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "INSPECT_READ_ONLY",
                    "detail": "Read-Only Inspection Mode is active — switch to Admin Override to modify tenant data.",
                },
            )
        synthetic_member = {
            "id": f"superadmin-{user.user_id}",
            "org_id": selected_org["id"],
            "user_id": user.user_id,
            "email": _norm_email(user.email),
            "display_name": "Super Admin",
            "role": "owner",
            "status": "active",
            "batch_id": None,
        }
        return synthetic_member, selected_org, True, read_only_requested

    # Normal authenticated member or org owner
    memberships: List[Dict[str, Any]] = []
    r_uid = (
        db.table("org_members")
        .select("*")
        .eq("user_id", user.user_id)
        .eq("status", "active")
        .order("joined_at", desc=False)
        .execute()
    )
    memberships.extend(r_uid.data or [])

    if _is_valid_email(user.email):
        r_em = (
            db.table("org_members")
            .select("*")
            .ilike("email", _norm_email(user.email))
            .eq("status", "active")
            .order("joined_at", desc=False)
            .execute()
        )
        seen_ids = {str(m["id"]) for m in memberships}
        for m in (r_em.data or []):
            if str(m["id"]) not in seen_ids:
                memberships.append(m)
                seen_ids.add(str(m["id"]))
            if not m.get("user_id"):
                try:
                    db.table("org_members").update({"user_id": user.user_id}).eq("id", m["id"]).execute()
                    m["user_id"] = user.user_id
                except Exception:
                    pass

    # Also include organizations where user is owner_user_id or owner_email
    owned_orgs_by_id: Dict[str, Dict[str, Any]] = {}
    try:
        q_own_uid = db.table("organizations").select("*").eq("owner_user_id", user.user_id).execute()
        for o in (q_own_uid.data or []):
            owned_orgs_by_id[str(o["id"])] = o
        if _is_valid_email(user.email):
            q_own_em = db.table("organizations").select("*").ilike("owner_email", _norm_email(user.email)).execute()
            for o in (q_own_em.data or []):
                owned_orgs_by_id[str(o["id"])] = o
    except Exception:
        pass

    selected_member: Optional[Dict[str, Any]] = None
    selected_org: Optional[Dict[str, Any]] = None

    if requested_oid:
        for m in memberships:
            if str(m.get("org_id")) == requested_oid:
                selected_member = dict(m)
                break
        if requested_oid in owned_orgs_by_id:
            selected_org = owned_orgs_by_id[requested_oid]
            if selected_member:
                selected_member["role"] = "owner"
            else:
                selected_member = {
                    "id": f"owner-{requested_oid}",
                    "org_id": requested_oid,
                    "user_id": user.user_id,
                    "email": _norm_email(user.email),
                    "display_name": _display_name_for(None, user.email),
                    "role": "owner",
                    "status": "active",
                    "batch_id": None,
                }
        elif selected_member:
            o_res = db.table("organizations").select("*").eq("id", requested_oid).limit(1).execute()
            selected_org = o_res.data[0] if o_res.data else None
    else:
        if memberships:
            selected_member = dict(memberships[0])
            oid = str(selected_member["org_id"])
            if oid in owned_orgs_by_id:
                selected_org = owned_orgs_by_id[oid]
                selected_member["role"] = "owner"
            else:
                o_res = db.table("organizations").select("*").eq("id", oid).limit(1).execute()
                selected_org = o_res.data[0] if o_res.data else None
        elif owned_orgs_by_id:
            first_org = next(iter(owned_orgs_by_id.values()))
            selected_org = first_org
            selected_member = {
                "id": f"owner-{first_org['id']}",
                "org_id": first_org["id"],
                "user_id": user.user_id,
                "email": _norm_email(user.email),
                "display_name": _display_name_for(None, user.email),
                "role": "owner",
                "status": "active",
                "batch_id": None,
            }

    if not selected_member or not selected_org:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "NO_ORG_ACCESS",
                "detail": "Join a coaching center workspace to access this cohort.",
            },
        )

    if (selected_org.get("status") or "active") == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "ORG_SUSPENDED",
                "detail": "This coaching workspace has been suspended.",
                "reason": selected_org.get("suspended_reason") or "Suspended by Platform Super Admin.",
                "organization_name": selected_org.get("name"),
            },
        )

    return selected_member, selected_org, False, False


def _compute_org_member_points(
    db: Any,
    org_id: str,
) -> Tuple[List[Dict[str, Any]], Dict[str, Dict[str, int]]]:
    """
    Fetch active org members (plus owner if absent) and aggregate real activity points
    across 7d, 30d, and all_time windows from exam_attempts, writing_submissions,
    speaking_submissions, cohort_lesson_progress, cohort_posts, and cohort_post_comments.
    """
    members_res = (
        db.table("org_members")
        .select("*")
        .eq("org_id", org_id)
        .eq("status", "active")
        .order("joined_at", desc=False)
        .execute()
    )
    raw_members = list(members_res.data or [])

    org_res = db.table("organizations").select("id,owner_user_id,owner_email,city_branch").eq("id", org_id).limit(1).execute()
    org_row = org_res.data[0] if org_res.data else {}
    owner_email = _norm_email(org_row.get("owner_email"))
    owner_uid = str(org_row.get("owner_user_id") or "").strip() or None

    # Ensure owner appears as instructor/owner and upgrade role if owner_email matches
    owner_found = False
    for m in raw_members:
        m_email = _norm_email(m.get("email"))
        m_uid = str(m.get("user_id") or "").strip()
        if (owner_email and m_email == owner_email) or (owner_uid and m_uid == owner_uid):
            m["role"] = "owner"
            owner_found = True
    if not owner_found and (owner_email or owner_uid):
        raw_members.insert(
            0,
            {
                "id": f"owner-{org_id}",
                "org_id": org_id,
                "user_id": owner_uid,
                "email": owner_email or "owner@institute.local",
                "display_name": _display_name_for(None, owner_email),
                "role": "owner",
                "status": "active",
                "target_band": 8.5,
                "joined_at": None,
                "batch_id": None,
            },
        )

    batches_res = db.table("batches").select("id,name").eq("org_id", org_id).execute()
    batch_name_by_id = {str(b["id"]): b.get("name") or "Batch" for b in (batches_res.data or [])}

    now = datetime.now(timezone.utc)
    cut_7d = now - timedelta(days=7)
    cut_30d = now - timedelta(days=30)

    points_by_key: Dict[str, Dict[str, int]] = {}
    band_samples_by_key: Dict[str, List[float]] = {}

    def _bucket(uid: Optional[str], email: Optional[str]) -> str:
        if uid and str(uid).strip():
            return f"uid:{str(uid).strip()}"
        if email and _norm_email(email):
            return f"em:{_norm_email(email)}"
        return ""

    def _add_pts(uid: Optional[str], email: Optional[str], pts: int, created_at: Any, band: Optional[float] = None) -> None:
        dt = _parse_iso_dt(created_at)
        for key in filter(None, [
            f"uid:{str(uid).strip()}" if uid and str(uid).strip() else "",
            f"em:{_norm_email(email)}" if email and _norm_email(email) else "",
        ]):
            entry = points_by_key.setdefault(key, {"7d": 0, "30d": 0, "all": 0})
            entry["all"] += pts
            if dt and dt >= cut_30d:
                entry["30d"] += pts
            if dt and dt >= cut_7d:
                entry["7d"] += pts
            if band is not None and band > 0:
                band_samples_by_key.setdefault(key, []).append(band)

    try:
        ex_res = (
            db.table("exam_attempts")
            .select("user_id,user_email,band_score,teacher_override_band,created_at")
            .eq("org_id", org_id)
            .execute()
        )
        for r in (ex_res.data or []):
            b = _safe_float(r.get("teacher_override_band")) or _safe_float(r.get("band_score"))
            _add_pts(r.get("user_id"), r.get("user_email"), 40, r.get("created_at"), b)
    except Exception as exc:
        logger.debug(f"[COHORT] exam_attempts agg skipped: {exc}")

    try:
        wr_res = (
            db.table("writing_submissions")
            .select("user_id,user_email,overall_band,teacher_override_band,created_at")
            .eq("org_id", org_id)
            .execute()
        )
        for r in (wr_res.data or []):
            b = _safe_float(r.get("teacher_override_band")) or _safe_float(r.get("overall_band"))
            _add_pts(r.get("user_id"), r.get("user_email"), 35, r.get("created_at"), b)
    except Exception as exc:
        logger.debug(f"[COHORT] writing_submissions agg skipped: {exc}")

    try:
        sp_res = (
            db.table("speaking_submissions")
            .select("user_id,user_email,overall_band,teacher_override_band,created_at")
            .eq("org_id", org_id)
            .execute()
        )
        for r in (sp_res.data or []):
            b = _safe_float(r.get("teacher_override_band")) or _safe_float(r.get("overall_band"))
            _add_pts(r.get("user_id"), r.get("user_email"), 35, r.get("created_at"), b)
    except Exception as exc:
        logger.debug(f"[COHORT] speaking_submissions agg skipped: {exc}")

    try:
        les_res = db.table("cohort_lessons").select("id").eq("org_id", org_id).execute()
        org_lesson_ids = [str(l["id"]) for l in (les_res.data or [])]
        if org_lesson_ids:
            prog_res = (
                db.table("cohort_lesson_progress")
                .select("user_id,completed_at")
                .in_("lesson_id", org_lesson_ids)
                .execute()
            )
            for r in (prog_res.data or []):
                _add_pts(r.get("user_id"), None, 20, r.get("completed_at"))
    except Exception as exc:
        logger.debug(f"[COHORT] lesson_progress agg skipped: {exc}")

    try:
        p_res = db.table("cohort_posts").select("author_id,author_email,created_at").eq("org_id", org_id).execute()
        for r in (p_res.data or []):
            _add_pts(r.get("author_id"), r.get("author_email"), 15, r.get("created_at"))
    except Exception as exc:
        logger.debug(f"[COHORT] cohort_posts agg skipped: {exc}")

    try:
        c_res = db.table("cohort_post_comments").select("author_id,author_email,created_at").eq("org_id", org_id).execute()
        for r in (c_res.data or []):
            _add_pts(r.get("author_id"), r.get("author_email"), 5, r.get("created_at"))
    except Exception as exc:
        logger.debug(f"[COHORT] cohort_post_comments agg skipped: {exc}")

    enriched: List[Dict[str, Any]] = []
    for idx, m in enumerate(raw_members):
        uid = str(m.get("user_id") or "").strip() or None
        email = _norm_email(m.get("email"))
        uid_pts = points_by_key.get(f"uid:{uid}") if uid else None
        em_pts = points_by_key.get(f"em:{email}") if email else None

        # Merge without double-counting if uid & email belong to same event
        pts_src = uid_pts or em_pts or {"7d": 0, "30d": 0, "all": 0}
        if uid_pts and em_pts:
            pts_src = {
                "7d": max(uid_pts["7d"], em_pts["7d"]),
                "30d": max(uid_pts["30d"], em_pts["30d"]),
                "all": max(uid_pts["all"], em_pts["all"]),
            }

        bands = (band_samples_by_key.get(f"uid:{uid}") if uid else None) or (
            band_samples_by_key.get(f"em:{email}") if email else None
        ) or []
        avg_band = round(sum(bands) / len(bands) * 2) / 2 if bands else None

        lvl_def = _level_for_points(pts_src["all"])
        role_raw = (m.get("role") or "student").lower()
        cohort_role = "instructor" if role_raw == "teacher" else ("admin" if role_raw == "owner" else "student")
        name = _display_name_for(m.get("display_name"), email)
        target_band = _safe_float(m.get("target_band")) or 7.0
        batch_id = m.get("batch_id")
        batch_name = batch_name_by_id.get(str(batch_id), "General Batch") if batch_id else "Institute"

        joined_dt = _parse_iso_dt(m.get("joined_at"))
        joined_label = joined_dt.strftime("%b %Y") if joined_dt else "Active"

        enriched.append({
            "id": str(m.get("id")),
            "user_id": uid,
            "email": email,
            "name": name,
            "initials": _initials_for(name, email),
            "role": cohort_role,
            "raw_role": role_raw,
            "level": lvl_def["level"],
            "level_title": lvl_def["title"],
            "bandLabel": (
                f"Lead Instructor · Band {avg_band:.1f}"
                if cohort_role != "student" and avg_band
                else (
                    "Lead Instructor"
                    if cohort_role == "admin"
                    else ("Instructor" if cohort_role == "instructor" else (f"Band {avg_band:.1f}" if avg_band else f"Target {target_band:.1f}"))
                )
            ),
            "targetBand": target_band,
            "averageBand": avg_band,
            "isOnline": pts_src["7d"] > 0 or cohort_role != "student",
            "bio": (
                f"{batch_name} · Target Band {target_band:.1f}"
                if cohort_role == "student"
                else f"Faculty Mentor · {org_row.get('city_branch') or 'Coaching Center'}"
            ),
            "joinedLabel": joined_label,
            "joinedOrder": idx + 1,
            "pointsAllTime": pts_src["all"],
            "points30d": pts_src["30d"],
            "points7d": pts_src["7d"],
            "location": org_row.get("city_branch") or "Dhaka",
            "batch_id": str(batch_id) if batch_id else None,
            "batch_name": batch_name,
        })

    return enriched, points_by_key


def _hydrate_posts(
    db: Any,
    org_id: str,
    user: AuthUser,
    raw_posts: List[Dict[str, Any]],
    member_level_by_email: Optional[Dict[str, Tuple[int, str]]] = None,
) -> List[Dict[str, Any]]:
    if not raw_posts:
        return []
    post_ids = [str(p["id"]) for p in raw_posts]

    liked_set = set()
    try:
        likes_res = (
            db.table("cohort_post_likes")
            .select("post_id")
            .eq("user_id", user.user_id)
            .in_("post_id", post_ids)
            .execute()
        )
        liked_set = {str(r["post_id"]) for r in (likes_res.data or [])}
    except Exception:
        pass

    comments_by_post: Dict[str, List[Dict[str, Any]]] = {}
    try:
        c_res = (
            db.table("cohort_post_comments")
            .select("*")
            .eq("org_id", org_id)
            .in_("post_id", post_ids)
            .order("created_at", desc=False)
            .execute()
        )
        for c in (c_res.data or []):
            pid = str(c["post_id"])
            c_role = _cohort_role(c.get("author_role"))
            c_email = _norm_email(c.get("author_email"))
            c_name = _display_name_for(c.get("author_name"), c_email)
            lvl_num, lvl_title = (member_level_by_email or {}).get(c_email, (1, "Candidate"))
            comments_by_post.setdefault(pid, []).append({
                "id": str(c["id"]),
                "authorId": str(c.get("author_id") or c_email),
                "authorEmail": c_email,
                "authorName": c_name,
                "authorInitials": _initials_for(c_name, c_email),
                "role": c_role,
                "levelLabel": "Instructor" if c_role == "instructor" else f"Level {lvl_num} · {lvl_title}",
                "body": c.get("body") or "",
                "createdAtLabel": _format_relative(c.get("created_at")),
                "created_at": c.get("created_at"),
                "upvotes": 0,
            })
    except Exception:
        pass

    hydrated: List[Dict[str, Any]] = []
    for p in raw_posts:
        pid = str(p["id"])
        p_role = _cohort_role(p.get("author_role"))
        p_email = _norm_email(p.get("author_email"))
        p_name = _display_name_for(p.get("author_name"), p_email)
        lvl_num, lvl_title = (member_level_by_email or {}).get(p_email, (1, "Candidate"))
        p_comments = comments_by_post.get(pid, [])
        dt = _parse_iso_dt(p.get("created_at"))
        ts_ms = int(dt.timestamp() * 1000) if dt else 0

        inst_reply = next(
            (c for c in reversed(p_comments) if c["role"] == "instructor"),
            None,
        )

        meta = p.get("metadata") if isinstance(p.get("metadata"), dict) else {}
        attachment = None
        if meta.get("attachment") and isinstance(meta.get("attachment"), dict):
            attachment = dict(meta["attachment"])
            if attachment.get("type") == "poll" and isinstance(attachment.get("pollOptions"), list):
                votes_map = meta.get("poll_votes") if isinstance(meta.get("poll_votes"), dict) else {}
                counts: Dict[str, int] = {}
                for opt_id in votes_map.values():
                    counts[str(opt_id)] = counts.get(str(opt_id), 0) + 1
                attachment["pollOptions"] = [
                    {
                        "id": str(o.get("id")),
                        "label": str(o.get("label") or ""),
                        "votes": counts.get(str(o.get("id")), int(o.get("votes") or 0)),
                    }
                    for o in attachment["pollOptions"]
                ]
                attachment["votedOptionId"] = votes_map.get(user.user_id)
        elif p.get("audio_url"):
            attachment = {
                "type": "audio",
                "title": p.get("attachment_name") or "Instructor Voice Note",
                "durationLabel": meta.get("duration_label") or "1:45",
                "durationSeconds": int(meta.get("duration_seconds") or 105),
                "transcriptSnippet": meta.get("transcript_snippet"),
                "meta": p.get("attachment_url") or undefined_none(p.get("attachment_name")),
            }
        elif p.get("attachment_name") or p.get("attachment_url"):
            attachment = {
                "type": "pdf",
                "title": p.get("attachment_name") or "Cohort_Resource.pdf",
                "meta": meta.get("attachment_meta") or p.get("attachment_url") or "PDF Attachment",
                "url": p.get("attachment_url"),
            }

        rel = _format_relative(p.get("created_at"))
        created_label = f"Pinned · {rel}" if p.get("is_pinned") else rel

        hydrated.append({
            "id": pid,
            "org_id": str(p["org_id"]),
            "batch_id": str(p["batch_id"]) if p.get("batch_id") else None,
            "authorId": str(p.get("author_id") or p_email),
            "authorEmail": p_email,
            "authorName": p_name,
            "authorInitials": _initials_for(p_name, p_email),
            "role": p_role,
            "levelLabel": "Instructor" if p_role == "instructor" else f"Level {lvl_num} · {lvl_title}",
            "category": p.get("category") or "General Discussion",
            "title": p.get("title") or "",
            "body": p.get("body") or "",
            "createdAtLabel": created_label,
            "created_at": p.get("created_at"),
            "timestampMs": ts_ms,
            "isPinned": bool(p.get("is_pinned")),
            "likes": int(p.get("likes_count") or 0),
            "likedByMe": pid in liked_set,
            "comments_count": len(p_comments),
            "attachment": attachment,
            "instructorReplyPreview": (
                {
                    "instructorName": inst_reply["authorName"],
                    "excerpt": inst_reply["body"][:220],
                }
                if inst_reply
                else None
            ),
            "comments": p_comments,
        })

    return hydrated


def undefined_none(val: Any) -> Optional[str]:
    return str(val) if val else None


def _build_classroom_payload(
    db: Any,
    org_id: str,
    user: AuthUser,
    *,
    include_unpublished: bool = False,
) -> List[Dict[str, Any]]:
    q_courses = db.table("cohort_courses").select("*").eq("org_id", org_id)
    if not include_unpublished:
        q_courses = q_courses.eq("is_published", True)
    courses_res = q_courses.order("sort_order", desc=False).order("created_at", desc=False).execute()
    raw_courses = courses_res.data or []
    if not raw_courses:
        return []

    course_ids = [str(c["id"]) for c in raw_courses]
    lessons_res = (
        db.table("cohort_lessons")
        .select("*")
        .eq("org_id", org_id)
        .in_("course_id", course_ids)
        .order("sort_order", desc=False)
        .order("created_at", desc=False)
        .execute()
    )
    raw_lessons = lessons_res.data or []
    lesson_ids = [str(l["id"]) for l in raw_lessons]

    completed_ids = set()
    if lesson_ids:
        try:
            prog_res = (
                db.table("cohort_lesson_progress")
                .select("lesson_id")
                .eq("user_id", user.user_id)
                .in_("lesson_id", lesson_ids)
                .execute()
            )
            completed_ids = {str(r["lesson_id"]) for r in (prog_res.data or [])}
        except Exception:
            pass

    lessons_by_course: Dict[str, List[Dict[str, Any]]] = {}
    for l in raw_lessons:
        cid = str(l["course_id"])
        lid = str(l["id"])
        content_md = str(l.get("content_md") or "").strip()
        paragraphs = [para.strip() for para in content_md.split("\n\n") if para.strip()] or (
            [content_md] if content_md else ["Lesson materials are ready for review."]
        )
        has_video = bool(l.get("video_url"))
        has_resource = bool(l.get("resource_url"))
        ctype = "video" if has_video else ("pdf" if has_resource else "text")
        dur_mins = int(l.get("duration_minutes") or 15)
        attachments = []
        if has_resource:
            res_url = str(l.get("resource_url"))
            res_name = res_url.rstrip("/").split("/")[-1] or "Lesson_Handout.pdf"
            attachments.append({"name": res_name, "size": "PDF Resource", "url": res_url})

        lessons_by_course.setdefault(cid, []).append({
            "id": lid,
            "course_id": cid,
            "title": l.get("title") or "Untitled Lesson",
            "contentType": ctype,
            "durationLabel": f"{dur_mins} min",
            "duration_minutes": dur_mins,
            "completed": lid in completed_ids,
            "summary": paragraphs[0][:160],
            "content_md": content_md,
            "video_url": l.get("video_url"),
            "resource_url": l.get("resource_url"),
            "sort_order": int(l.get("sort_order") or 0),
            "bodyParagraphs": paragraphs,
            "attachments": attachments,
        })

    cover_variants = ["grid", "waves", "lines", "steps"]
    out: List[Dict[str, Any]] = []
    for idx, c in enumerate(raw_courses):
        cid = str(c["id"])
        c_lessons = lessons_by_course.get(cid, [])
        pdf_cnt = sum(1 for l in c_lessons if l.get("resource_url"))
        out.append({
            "id": cid,
            "org_id": str(c["org_id"]),
            "batch_id": str(c["batch_id"]) if c.get("batch_id") else None,
            "title": c.get("title") or "Untitled Course",
            "description": c.get("description") or "",
            "category": c.get("category") or "General",
            "cover_gradient": c.get("cover_gradient") or "from-amber-500/20 to-stone-900",
            "is_published": bool(c.get("is_published", True)),
            "sort_order": int(c.get("sort_order") or 0),
            "instructorName": c.get("category") or "Cohort Faculty",
            "coverVariant": cover_variants[idx % len(cover_variants)],
            "lessonCount": len(c_lessons),
            "pdfCount": pdf_cnt,
            "modules": [
                {
                    "id": f"mod-{cid}",
                    "title": f"{c.get('category') or 'Curriculum'} Modules",
                    "lessons": c_lessons,
                }
            ],
        })
    return out


def _map_event_category(raw_type: Optional[str]) -> str:
    t = (raw_type or "live_class").strip().lower()
    if t in ("mock_exam", "mock exam"):
        return "Mock Exam"
    if t in ("speaking_clinic", "speaking clinic"):
        return "Speaking Clinic"
    if t in ("deadline", "submission_deadline", "submission deadline"):
        return "Submission Deadline"
    return "Live Class"


def _build_events_payload(
    db: Any,
    org_id: str,
    user: AuthUser,
) -> List[Dict[str, Any]]:
    ev_res = (
        db.table("cohort_events")
        .select("*")
        .eq("org_id", org_id)
        .order("starts_at", desc=False)
        .execute()
    )
    raw_events = ev_res.data or []
    if not raw_events:
        return []

    ev_ids = [str(e["id"]) for e in raw_events]
    rsvp_by_event: Dict[str, Dict[str, Any]] = {}
    try:
        r_res = (
            db.table("cohort_event_rsvps")
            .select("*")
            .eq("user_id", user.user_id)
            .in_("event_id", ev_ids)
            .execute()
        )
        for r in (r_res.data or []):
            rsvp_by_event[str(r["event_id"])] = r
    except Exception:
        pass

    now = datetime.now(timezone.utc)
    out: List[Dict[str, Any]] = []
    for ev in raw_events:
        eid = str(ev["id"])
        rsvp = rsvp_by_event.get(eid) or {}
        prep_done_ids = {str(x) for x in (rsvp.get("prep_completed_ids") or [])}
        raw_checklist = ev.get("prep_checklist") if isinstance(ev.get("prep_checklist"), list) else []
        prep_tasks = [
            {
                "id": str(item.get("id") or f"prep-{idx}"),
                "label": str(item.get("label") or ""),
                "completed": str(item.get("id") or f"prep-{idx}") in prep_done_ids,
            }
            for idx, item in enumerate(raw_checklist)
            if isinstance(item, dict) and item.get("label")
        ]

        starts_dt = _parse_iso_dt(ev.get("starts_at")) or now
        date_iso = starts_dt.strftime("%Y-%m-%d")
        time_label = starts_dt.strftime("%I:%M %p UTC").lstrip("0")
        seconds_until = max(0, int((starts_dt - now).total_seconds()))
        rsvp_status = str(rsvp.get("rsvp_status") or "")
        is_rsvped = rsvp_status == "going"

        out.append({
            "id": eid,
            "org_id": str(ev["org_id"]),
            "batch_id": str(ev["batch_id"]) if ev.get("batch_id") else None,
            "title": ev.get("title") or "Live Cohort Session",
            "description": ev.get("description") or "",
            "event_type": ev.get("event_type") or "live_class",
            "category": _map_event_category(ev.get("event_type")),
            "starts_at": ev.get("starts_at"),
            "ends_at": ev.get("ends_at"),
            "dateIso": date_iso,
            "timeLabel": time_label,
            "dateTimeLabel": starts_dt.strftime("%b %d · %I:%M %p").replace(" 0", " "),
            "secondsUntilStart": seconds_until,
            "instructor": _display_name_for(None, ev.get("created_by_email") or "Faculty"),
            "meetingLink": ev.get("meeting_url") or "",
            "meeting_url": ev.get("meeting_url"),
            "prepTask": prep_tasks[0]["label"] if prep_tasks else "Review cohort handouts before joining.",
            "prep_checklist": prep_tasks,
            "prep_completed_ids": list(prep_done_ids),
            "rsvp_status": rsvp_status or "none",
            "rsvped": is_rsvped,
            "reminderSet": bool(rsvp.get("reminder_set", False)),
        })
    return out


def _build_dm_threads(
    db: Any,
    org_id: str,
    user: AuthUser,
    members: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    my_email = _norm_email(user.email)
    dm_res = (
        db.table("cohort_direct_messages")
        .select("*")
        .eq("org_id", org_id)
        .order("created_at", desc=False)
        .execute()
    )
    all_msgs = dm_res.data or []
    member_by_email = {_norm_email(m.get("email")): m for m in members if m.get("email")}

    threads_map: Dict[str, Dict[str, Any]] = {}
    for msg in all_msgs:
        s_email = _norm_email(msg.get("sender_email"))
        r_email = _norm_email(msg.get("recipient_email"))
        s_uid = str(msg.get("sender_id") or "")
        r_uid = str(msg.get("recipient_id") or "")

        is_me = s_uid == user.user_id or (my_email and s_email == my_email)
        is_for_me = r_uid == user.user_id or (my_email and r_email == my_email)
        if not is_me and not is_for_me:
            continue

        partner_email = r_email if is_me else s_email
        if not partner_email:
            continue

        partner_member = member_by_email.get(partner_email)
        partner_name = (
            partner_member["name"]
            if partner_member
            else _display_name_for(None if is_me else msg.get("sender_name"), partner_email)
        )
        partner_role = partner_member["role"] if partner_member else "student"

        thread = threads_map.setdefault(
            partner_email,
            {
                "id": f"dm-{partner_email}",
                "participantId": partner_member["id"] if partner_member else partner_email,
                "participantUserId": partner_member.get("user_id") if partner_member else (r_uid if is_me else s_uid),
                "participantEmail": partner_email,
                "participantName": partner_name,
                "participantInitials": _initials_for(partner_name, partner_email),
                "participantRole": partner_role,
                "participantSubtitle": (
                    "Cohort Instructor"
                    if partner_role in ("instructor", "admin")
                    else (partner_member["bandLabel"] if partner_member else "Cohort Member")
                ),
                "isOnline": bool(partner_member.get("isOnline")) if partner_member else False,
                "unreadCount": 0,
                "messages": [],
            },
        )

        if not is_me and not msg.get("read_at"):
            thread["unreadCount"] += 1

        sender_name = _display_name_for(msg.get("sender_name"), s_email)
        thread["messages"].append({
            "id": str(msg["id"]),
            "senderId": s_uid or s_email,
            "senderName": sender_name,
            "senderInitials": _initials_for(sender_name, s_email),
            "isMe": is_me,
            "body": msg.get("body") or "",
            "timestampLabel": _format_relative(msg.get("created_at")),
            "created_at": msg.get("created_at"),
        })

    threads = list(threads_map.values())
    threads.sort(
        key=lambda t: (t["messages"][-1]["created_at"] if t["messages"] else ""),
        reverse=True,
    )
    return threads


# ─── Member Routes ──────────────────────────────────────────────────────────


@router.get("/bootstrap")
def cohort_bootstrap(
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    member, org, is_sa_inspect, readonly_mode = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    members, _ = _compute_org_member_points(db, oid)
    member_level_by_email = {m["email"]: (m["level"], m["level_title"]) for m in members if m.get("email")}

    posts_res = (
        db.table("cohort_posts")
        .select("*")
        .eq("org_id", oid)
        .order("is_pinned", desc=True)
        .order("created_at", desc=True)
        .limit(80)
        .execute()
    )
    posts = _hydrate_posts(db, oid, user, posts_res.data or [], member_level_by_email)
    courses = _build_classroom_payload(db, oid, user, include_unpublished=False)
    events = _build_events_payload(db, oid, user)
    threads = _build_dm_threads(db, oid, user, members)

    me_entry = next(
        (m for m in members if (m.get("user_id") == user.user_id) or (m.get("email") == _norm_email(user.email))),
        None,
    )
    my_points = me_entry["pointsAllTime"] if me_entry else 0
    my_level = _level_for_points(my_points)

    all_lessons = [l for c in courses for mod in c["modules"] for l in mod["lessons"]]
    completed_lessons = sum(1 for l in all_lessons if l["completed"])

    band_vals = [m["averageBand"] for m in members if m.get("averageBand")]
    avg_band_str = f"{(sum(band_vals) / len(band_vals)):.1f}" if band_vals else "7.0"

    return {
        "organization": {
            "id": oid,
            "name": org.get("name") or "Coaching Cohort",
            "slug": org.get("slug"),
            "city_branch": org.get("city_branch") or "Active Coaching Center",
            "owner_email": org.get("owner_email"),
        },
        "my_role": member.get("role") or "student",
        "is_superadmin_inspection": is_sa_inspect,
        "readonly_mode": readonly_mode,
        "my_stats": {
            "points_all_time": my_points,
            "points_30d": me_entry["points30d"] if me_entry else 0,
            "points_7d": me_entry["points7d"] if me_entry else 0,
            "level": my_level["level"],
            "level_title": my_level["title"],
        },
        "levels": COHORT_LEVELS,
        "posts": posts,
        "courses": courses,
        "events": events,
        "members": members,
        "threads": threads,
        "unread_messages_count": sum(t["unreadCount"] for t in threads),
        "stats": {
            "memberCount": len(members),
            "onlineCount": sum(1 for m in members if m.get("isOnline")),
            "mentorCount": sum(1 for m in members if m.get("role") in ("instructor", "admin")),
            "cohortHoursThisWeek": f"{max(1.0, len(all_lessons) * 0.5):.1f}h",
            "batchStreakDays": max(1, min(30, len(posts) + completed_lessons)),
            "tasksDone": completed_lessons,
            "tasksTotal": len(all_lessons),
            "avgCohortBand": avg_band_str,
            "weeklyGoalPercent": round((completed_lessons / max(1, len(all_lessons))) * 100) if all_lessons else 0,
        },
    }


@router.get("/posts")
def list_cohort_posts(
    category: Optional[str] = Query(default=None),
    sort: Literal["default", "new", "top"] = Query(default="default"),
    search: Optional[str] = Query(default=None),
    batch_id: Optional[str] = Query(default=None),
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    q = db.table("cohort_posts").select("*").eq("org_id", oid)
    if batch_id:
        q = q.eq("batch_id", batch_id)
    if category and category.lower() != "all":
        q = q.eq("category", category)

    if sort == "top":
        q = q.order("is_pinned", desc=True).order("likes_count", desc=True).order("created_at", desc=True)
    else:
        q = q.order("is_pinned", desc=True).order("created_at", desc=True)

    res = q.limit(100).execute()
    rows = res.data or []
    if search and search.strip():
        needle = search.strip().lower()
        rows = [
            r for r in rows
            if needle in (r.get("title") or "").lower()
            or needle in (r.get("body") or "").lower()
            or needle in (r.get("author_name") or "").lower()
            or needle in (r.get("category") or "").lower()
        ]

    members, _ = _compute_org_member_points(db, oid)
    member_level_by_email = {m["email"]: (m["level"], m["level_title"]) for m in members if m.get("email")}
    return {"posts": _hydrate_posts(db, oid, user, rows, member_level_by_email)}


@router.post("/posts")
def create_cohort_post(
    body: CreatePostRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    member, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])
    role = (member.get("role") or "student").lower()

    payload = {
        "org_id": oid,
        "batch_id": body.batch_id or member.get("batch_id"),
        "author_id": user.user_id,
        "author_email": _norm_email(user.email) or f"{user.user_id}@member.local",
        "author_name": _display_name_for(member.get("display_name"), user.email),
        "author_role": role,
        "category": body.category.strip() or "General Discussion",
        "title": body.title.strip(),
        "body": body.body.strip(),
        "is_pinned": False,
        "audio_url": body.audio_url,
        "attachment_url": body.attachment_url,
        "attachment_name": body.attachment_name,
        "metadata": body.metadata or {},
    }
    res = db.table("cohort_posts").insert(payload).execute()
    created = (res.data or [None])[0]
    if not created:
        raise HTTPException(status_code=500, detail="Failed to create cohort post.")
    return {"post": _hydrate_posts(db, oid, user, [created])[0]}


@router.post("/posts/{post_id}/like")
def toggle_post_like(
    post_id: str,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    p_res = db.table("cohort_posts").select("id,org_id,likes_count").eq("id", post_id).eq("org_id", oid).limit(1).execute()
    if not p_res.data:
        raise HTTPException(status_code=404, detail="Post not found.")
    post_row = p_res.data[0]

    existing = (
        db.table("cohort_post_likes")
        .select("post_id")
        .eq("post_id", post_id)
        .eq("user_id", user.user_id)
        .limit(1)
        .execute()
    )
    if existing.data:
        db.table("cohort_post_likes").delete().eq("post_id", post_id).eq("user_id", user.user_id).execute()
        liked = False
    else:
        db.table("cohort_post_likes").insert({"post_id": post_id, "user_id": user.user_id}).execute()
        liked = True

    cnt_res = db.table("cohort_post_likes").select("post_id", count="exact").eq("post_id", post_id).execute()
    new_count = int(cnt_res.count or 0)
    db.table("cohort_posts").update({"likes_count": new_count, "updated_at": datetime.now(timezone.utc).isoformat()}).eq("id", post_id).execute()
    return {"post_id": post_id, "liked": liked, "likes_count": new_count}


@router.post("/posts/{post_id}/vote")
def vote_cohort_poll(
    post_id: str,
    body: VotePollRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    p_res = db.table("cohort_posts").select("*").eq("id", post_id).eq("org_id", oid).limit(1).execute()
    if not p_res.data:
        raise HTTPException(status_code=404, detail="Post not found.")
    post_row = p_res.data[0]
    meta = dict(post_row.get("metadata") or {})
    votes_map = dict(meta.get("poll_votes") or {})
    votes_map[user.user_id] = body.option_id
    meta["poll_votes"] = votes_map

    db.table("cohort_posts").update({"metadata": meta, "updated_at": datetime.now(timezone.utc).isoformat()}).eq("id", post_id).execute()
    post_row["metadata"] = meta
    return {"post": _hydrate_posts(db, oid, user, [post_row])[0]}


@router.get("/posts/{post_id}/comments")
def list_post_comments(
    post_id: str,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    p_res = db.table("cohort_posts").select("*").eq("id", post_id).eq("org_id", oid).limit(1).execute()
    if not p_res.data:
        raise HTTPException(status_code=404, detail="Post not found.")

    hydrated = _hydrate_posts(db, oid, user, p_res.data)
    return {"comments": hydrated[0]["comments"]}


@router.post("/posts/{post_id}/comments")
def add_post_comment(
    post_id: str,
    body: CreateCommentRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    member, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    p_res = db.table("cohort_posts").select("id,org_id").eq("id", post_id).eq("org_id", oid).limit(1).execute()
    if not p_res.data:
        raise HTTPException(status_code=404, detail="Post not found.")

    role = (member.get("role") or "student").lower()
    email = _norm_email(user.email) or f"{user.user_id}@member.local"
    name = _display_name_for(member.get("display_name"), email)

    ins = db.table("cohort_post_comments").insert({
        "post_id": post_id,
        "org_id": oid,
        "author_id": user.user_id,
        "author_email": email,
        "author_name": name,
        "author_role": role,
        "body": body.body.strip(),
    }).execute()
    created = (ins.data or [None])[0]
    if not created:
        raise HTTPException(status_code=500, detail="Failed to create comment.")

    cnt_res = db.table("cohort_post_comments").select("id", count="exact").eq("post_id", post_id).execute()
    new_count = int(cnt_res.count or 0)
    db.table("cohort_posts").update({"comments_count": new_count, "updated_at": datetime.now(timezone.utc).isoformat()}).eq("id", post_id).execute()

    c_role = _cohort_role(role)
    return {
        "comment": {
            "id": str(created["id"]),
            "authorId": user.user_id,
            "authorEmail": email,
            "authorName": name,
            "authorInitials": _initials_for(name, email),
            "role": c_role,
            "levelLabel": "Instructor" if c_role == "instructor" else "Cohort Member",
            "body": created.get("body") or "",
            "createdAtLabel": "Just now",
            "created_at": created.get("created_at"),
            "upvotes": 0,
        },
        "comments_count": new_count,
    }


@router.patch("/posts/{post_id}/pin")
def toggle_pin_post(
    post_id: str,
    body: Optional[PinPostRequest] = None,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    p_res = db.table("cohort_posts").select("id,is_pinned").eq("id", post_id).eq("org_id", oid).limit(1).execute()
    if not p_res.data:
        raise HTTPException(status_code=404, detail="Post not found.")
    current_pin = bool(p_res.data[0].get("is_pinned"))
    next_pin = (not current_pin) if (body is None or body.is_pinned is None) else bool(body.is_pinned)

    db.table("cohort_posts").update({
        "is_pinned": next_pin,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }).eq("id", post_id).eq("org_id", oid).execute()
    return {"post_id": post_id, "is_pinned": next_pin}


@router.delete("/posts/{post_id}")
def delete_cohort_post(
    post_id: str,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    member, org, is_sa_inspect, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    p_res = db.table("cohort_posts").select("id,author_id,author_email").eq("id", post_id).eq("org_id", oid).limit(1).execute()
    if not p_res.data:
        raise HTTPException(status_code=404, detail="Post not found.")
    post = p_res.data[0]

    is_staff = (member.get("role") or "").lower() in STAFF_ROLES or is_sa_inspect
    is_author = str(post.get("author_id") or "") == user.user_id or (
        _norm_email(post.get("author_email")) and _norm_email(post.get("author_email")) == _norm_email(user.email)
    )
    if not is_staff and not is_author:
        raise HTTPException(status_code=403, detail="Only post authors or institute staff can delete this post.")

    db.table("cohort_posts").delete().eq("id", post_id).eq("org_id", oid).execute()
    return {"deleted": True, "post_id": post_id}


@router.get("/classroom")
def get_cohort_classroom(
    include_unpublished: bool = Query(default=False),
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    member, org, is_sa_inspect, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])
    allow_unpub = include_unpublished and ((member.get("role") or "").lower() in STAFF_ROLES or is_sa_inspect)
    return {"courses": _build_classroom_payload(db, oid, user, include_unpublished=allow_unpub)}


@router.post("/lessons/{lesson_id}/toggle-complete")
def toggle_lesson_complete(
    lesson_id: str,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    l_res = db.table("cohort_lessons").select("id,org_id").eq("id", lesson_id).eq("org_id", oid).limit(1).execute()
    if not l_res.data:
        raise HTTPException(status_code=404, detail="Lesson not found in this workspace.")

    existing = (
        db.table("cohort_lesson_progress")
        .select("lesson_id")
        .eq("lesson_id", lesson_id)
        .eq("user_id", user.user_id)
        .limit(1)
        .execute()
    )
    if existing.data:
        db.table("cohort_lesson_progress").delete().eq("lesson_id", lesson_id).eq("user_id", user.user_id).execute()
        completed = False
    else:
        db.table("cohort_lesson_progress").insert({"lesson_id": lesson_id, "user_id": user.user_id}).execute()
        completed = True

    return {"lesson_id": lesson_id, "completed": completed}


@router.get("/calendar")
def get_cohort_calendar(
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])
    return {"events": _build_events_payload(db, oid, user)}


@router.post("/events/{event_id}/rsvp")
def rsvp_cohort_event(
    event_id: str,
    body: EventRsvpRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    ev_res = db.table("cohort_events").select("id,org_id").eq("id", event_id).eq("org_id", oid).limit(1).execute()
    if not ev_res.data:
        raise HTTPException(status_code=404, detail="Calendar event not found.")

    ex_res = (
        db.table("cohort_event_rsvps")
        .select("*")
        .eq("event_id", event_id)
        .eq("user_id", user.user_id)
        .limit(1)
        .execute()
    )
    existing = ex_res.data[0] if ex_res.data else None

    rsvp_status = str(existing.get("rsvp_status") if existing else "not_going")
    if body.rsvp_status is not None:
        rsvp_status = body.rsvp_status
    elif body.toggle_rsvp:
        rsvp_status = "not_going" if rsvp_status == "going" else "going"

    prep_ids = [str(x) for x in (existing.get("prep_completed_ids") if existing else []) or []]
    if body.prep_completed_ids is not None:
        prep_ids = [str(x) for x in body.prep_completed_ids]
    elif body.toggle_prep_id:
        pid = str(body.toggle_prep_id)
        if pid in prep_ids:
            prep_ids = [x for x in prep_ids if x != pid]
        else:
            prep_ids.append(pid)

    reminder_set = bool(existing.get("reminder_set", False)) if existing else False
    if body.reminder_set is not None:
        reminder_set = body.reminder_set
    elif body.toggle_reminder:
        reminder_set = not reminder_set

    payload = {
        "event_id": event_id,
        "user_id": user.user_id,
        "rsvp_status": rsvp_status,
        "prep_completed_ids": prep_ids,
        "reminder_set": reminder_set,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    db.table("cohort_event_rsvps").upsert(payload, on_conflict="event_id,user_id").execute()

    return {
        "event_id": event_id,
        "rsvp_status": rsvp_status,
        "rsvped": rsvp_status == "going",
        "prep_completed_ids": prep_ids,
        "reminder_set": reminder_set,
    }


@router.get("/members")
def get_cohort_members(
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])
    members, _ = _compute_org_member_points(db, oid)
    return {"members": members}


@router.get("/leaderboards")
def get_cohort_leaderboards(
    scope: Literal["batch", "institute"] = Query(default="batch"),
    batch_id: Optional[str] = Query(default=None),
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    member, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])
    members, _ = _compute_org_member_points(db, oid)

    target_batch_id = batch_id or member.get("batch_id")
    students = [m for m in members if m.get("role") == "student"]
    if scope == "batch" and target_batch_id:
        filtered = [m for m in students if m.get("batch_id") == str(target_batch_id)]
        if filtered:
            students = filtered

    rank_7d = sorted(students, key=lambda m: (m["points7d"], m["pointsAllTime"]), reverse=True)
    rank_30d = sorted(students, key=lambda m: (m["points30d"], m["pointsAllTime"]), reverse=True)
    rank_all = sorted(students, key=lambda m: m["pointsAllTime"], reverse=True)

    me_entry = next(
        (m for m in members if (m.get("user_id") == user.user_id) or (m.get("email") == _norm_email(user.email))),
        None,
    )
    my_pts = me_entry["pointsAllTime"] if me_entry else 0
    my_lvl = _level_for_points(my_pts)

    return {
        "scope": scope,
        "levels": COHORT_LEVELS,
        "rankings_7d": rank_7d,
        "rankings_30d": rank_30d,
        "rankings_all_time": rank_all,
        "my_stats": {
            "points_all_time": my_pts,
            "points_30d": me_entry["points30d"] if me_entry else 0,
            "points_7d": me_entry["points7d"] if me_entry else 0,
            "level": my_lvl["level"],
            "level_title": my_lvl["title"],
        },
    }


@router.get("/messages")
def get_cohort_messages(
    mark_read_email: Optional[str] = Query(default=None),
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _, readonly_mode = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    if mark_read_email and not readonly_mode:
        clean_partner = _norm_email(mark_read_email)
        my_email = _norm_email(user.email)
        try:
            q = (
                db.table("cohort_direct_messages")
                .update({"read_at": datetime.now(timezone.utc).isoformat()})
                .eq("org_id", oid)
                .ilike("sender_email", clean_partner)
                .is_("read_at", "null")
            )
            if my_email:
                q = q.ilike("recipient_email", my_email)
            else:
                q = q.eq("recipient_id", user.user_id)
            q.execute()
        except Exception as exc:
            logger.debug(f"[COHORT] mark_read skipped: {exc}")

    members, _ = _compute_org_member_points(db, oid)
    threads = _build_dm_threads(db, oid, user, members)
    return {
        "threads": threads,
        "unread_messages_count": sum(t["unreadCount"] for t in threads),
    }


@router.post("/messages")
def send_cohort_message(
    body: SendMessageRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    member, org, _, _ = _require_cohort_member_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    recip_email = _norm_email(body.recipient_email)
    recip_id = body.recipient_id
    if not recip_id:
        r_mem = (
            db.table("org_members")
            .select("user_id")
            .eq("org_id", oid)
            .ilike("email", recip_email)
            .limit(1)
            .execute()
        )
        if r_mem.data and r_mem.data[0].get("user_id"):
            recip_id = str(r_mem.data[0]["user_id"])
        elif _norm_email(org.get("owner_email")) == recip_email and org.get("owner_user_id"):
            recip_id = str(org["owner_user_id"])

    sender_email = _norm_email(user.email) or f"{user.user_id}@member.local"
    sender_name = _display_name_for(member.get("display_name"), sender_email)

    ins = db.table("cohort_direct_messages").insert({
        "org_id": oid,
        "sender_id": user.user_id,
        "sender_email": sender_email,
        "sender_name": sender_name,
        "recipient_id": recip_id,
        "recipient_email": recip_email,
        "body": body.body.strip(),
    }).execute()
    created = (ins.data or [None])[0]
    if not created:
        raise HTTPException(status_code=500, detail="Failed to send direct message.")

    return {
        "message": {
            "id": str(created["id"]),
            "senderId": user.user_id,
            "senderName": sender_name,
            "senderInitials": _initials_for(sender_name, sender_email),
            "isMe": True,
            "body": created.get("body") or "",
            "timestampLabel": "Just now",
            "created_at": created.get("created_at"),
        }
    }


@router.get("/discover")
def discover_communities(user: AuthUser = Depends(get_current_user)):
    """Public-within-auth directory of active coaching institutes for Personal Sandbox & Discover tab."""
    db = get_supabase()
    orgs_res = (
        db.table("organizations")
        .select("id,name,slug,city_branch,plan_tier,status,created_at")
        .eq("status", "active")
        .order("created_at", desc=True)
        .execute()
    )
    orgs = orgs_res.data or []
    if not orgs:
        return {"communities": []}

    org_ids = [str(o["id"]) for o in orgs]

    members_res = (
        db.table("org_members")
        .select("org_id,role,user_id,email")
        .in_("org_id", org_ids)
        .eq("status", "active")
        .execute()
    )
    member_counts: Dict[str, int] = {}
    mentor_counts: Dict[str, int] = {}
    joined_org_ids = set()
    my_email = _norm_email(user.email)
    for m in (members_res.data or []):
        oid = str(m["org_id"])
        member_counts[oid] = member_counts.get(oid, 0) + 1
        if (m.get("role") or "").lower() in STAFF_ROLES:
            mentor_counts[oid] = mentor_counts.get(oid, 0) + 1
        if str(m.get("user_id") or "") == user.user_id or (my_email and _norm_email(m.get("email")) == my_email):
            joined_org_ids.add(oid)

    pending_org_ids = set()
    try:
        jr_res = (
            db.table("org_join_requests")
            .select("org_id,status")
            .eq("user_id", user.user_id)
            .eq("status", "pending")
            .execute()
        )
        pending_org_ids = {str(r["org_id"]) for r in (jr_res.data or [])}
    except Exception:
        pass

    courses_res = db.table("cohort_courses").select("org_id").in_("org_id", org_ids).eq("is_published", True).execute()
    course_counts: Dict[str, int] = {}
    for c in (courses_res.data or []):
        oid = str(c["org_id"])
        course_counts[oid] = course_counts.get(oid, 0) + 1

    cover_variants = ["grid", "lines", "waves", "steps"]
    communities: List[Dict[str, Any]] = []
    for idx, o in enumerate(orgs):
        oid = str(o["id"])
        name = o.get("name") or "Coaching Center"
        branch = o.get("city_branch") or "Dhaka, Bangladesh"
        m_cnt = member_counts.get(oid, 1)
        st_cnt = max(1, mentor_counts.get(oid, 1))
        c_cnt = course_counts.get(oid, 0)
        communities.append({
            "id": oid,
            "name": name,
            "slug": o.get("slug"),
            "monogram": _initials_for(name, None),
            "category": "Dhaka Coaching Centers" if "dhaka" in branch.lower() or "khilgaon" in name.lower() or "uttara" in name.lower() else "Academic Writing",
            "pitch": f"Verified IELTS coaching cohort at {branch}. Structured classroom modules, live workshops, and instructor-calibrated feedback.",
            "memberCount": m_cnt,
            "instructorCount": st_cnt,
            "courseCount": c_cnt,
            "accessType": "Verified Institute",
            "branch": branch,
            "scheduleSummary": "Live Weekly Clinics & Cambridge Mocks",
            "highlights": [
                f"{c_cnt} published Classroom modules" if c_cnt > 0 else "Structured IELTS Curriculum & Handouts",
                "Instructor-verified Writing & Speaking band overrides",
                "Private batch feed, calendar & leaderboards",
            ],
            "coverVariant": cover_variants[idx % len(cover_variants)],
            "alreadyJoined": oid in joined_org_ids,
            "pendingRequest": oid in pending_org_ids,
        })

    return {"communities": communities}


# ─── Staff Management Routes (/api/cohort/manage/*) ─────────────────────────


@router.post("/manage/posts")
def staff_create_post(
    body: ManagePostRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    member, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    payload = {
        "org_id": oid,
        "batch_id": body.batch_id,
        "author_id": user.user_id,
        "author_email": _norm_email(user.email) or f"{user.user_id}@staff.local",
        "author_name": _display_name_for(member.get("display_name"), user.email),
        "author_role": member.get("role") or "teacher",
        "category": body.category.strip() or "Announcements",
        "title": body.title.strip(),
        "body": body.body.strip(),
        "is_pinned": bool(body.is_pinned),
        "audio_url": body.audio_url,
        "attachment_url": body.attachment_url,
        "attachment_name": body.attachment_name,
        "metadata": body.metadata or {},
    }
    res = db.table("cohort_posts").insert(payload).execute()
    created = (res.data or [None])[0]
    if not created:
        raise HTTPException(status_code=500, detail="Failed to publish cohort announcement.")
    return {"post": _hydrate_posts(db, oid, user, [created])[0]}


@router.post("/manage/courses")
def staff_create_course(
    body: CreateCourseRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    res = db.table("cohort_courses").insert({
        "org_id": oid,
        "batch_id": body.batch_id,
        "title": body.title.strip(),
        "description": body.description.strip(),
        "category": body.category.strip() or "General",
        "cover_gradient": body.cover_gradient.strip() or "from-amber-500/20 to-stone-900",
        "sort_order": body.sort_order,
        "is_published": body.is_published,
    }).execute()
    created = (res.data or [None])[0]
    if not created:
        raise HTTPException(status_code=500, detail="Failed to create classroom course.")
    return {"course": created}


@router.delete("/manage/courses/{course_id}")
def staff_delete_course(
    course_id: str,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    c_res = db.table("cohort_courses").select("id").eq("id", course_id).eq("org_id", oid).limit(1).execute()
    if not c_res.data:
        raise HTTPException(status_code=404, detail="Course not found.")
    db.table("cohort_courses").delete().eq("id", course_id).eq("org_id", oid).execute()
    return {"deleted": True, "course_id": course_id}


@router.post("/manage/courses/{course_id}/lessons")
def staff_create_lesson(
    course_id: str,
    body: CreateLessonRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    c_res = db.table("cohort_courses").select("id").eq("id", course_id).eq("org_id", oid).limit(1).execute()
    if not c_res.data:
        raise HTTPException(status_code=404, detail="Course not found.")

    res = db.table("cohort_lessons").insert({
        "course_id": course_id,
        "org_id": oid,
        "title": body.title.strip(),
        "content_md": body.content_md.strip(),
        "video_url": body.video_url,
        "resource_url": body.resource_url,
        "duration_minutes": body.duration_minutes,
        "sort_order": body.sort_order,
    }).execute()
    created = (res.data or [None])[0]
    if not created:
        raise HTTPException(status_code=500, detail="Failed to create lesson.")
    return {"lesson": created}


@router.delete("/manage/lessons/{lesson_id}")
def staff_delete_lesson(
    lesson_id: str,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    l_res = db.table("cohort_lessons").select("id").eq("id", lesson_id).eq("org_id", oid).limit(1).execute()
    if not l_res.data:
        raise HTTPException(status_code=404, detail="Lesson not found.")
    db.table("cohort_lessons").delete().eq("id", lesson_id).eq("org_id", oid).execute()
    return {"deleted": True, "lesson_id": lesson_id}


@router.post("/manage/events")
def staff_create_event(
    body: CreateEventRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    res = db.table("cohort_events").insert({
        "org_id": oid,
        "batch_id": body.batch_id,
        "title": body.title.strip(),
        "description": body.description.strip(),
        "event_type": body.event_type.strip() or "live_class",
        "starts_at": body.starts_at,
        "ends_at": body.ends_at,
        "meeting_url": body.meeting_url,
        "prep_checklist": [item.model_dump() for item in body.prep_checklist],
        "created_by_email": _norm_email(user.email),
    }).execute()
    created = (res.data or [None])[0]
    if not created:
        raise HTTPException(status_code=500, detail="Failed to create calendar event.")
    return {"event": created}


@router.delete("/manage/events/{event_id}")
def staff_delete_event(
    event_id: str,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None, alias="X-Org-Id"),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = str(org["id"])

    ev_res = db.table("cohort_events").select("id").eq("id", event_id).eq("org_id", oid).limit(1).execute()
    if not ev_res.data:
        raise HTTPException(status_code=404, detail="Calendar event not found.")
    db.table("cohort_events").delete().eq("id", event_id).eq("org_id", oid).execute()
    return {"deleted": True, "event_id": event_id}
