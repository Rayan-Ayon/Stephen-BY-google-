"""Multi-tenant B2B Coaching Workspace routes (/api/org/*)."""

from __future__ import annotations

import logging
import re
import secrets
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional, Tuple

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from pydantic import BaseModel, Field

from app.core.auth import AuthUser, get_current_user
from app.services.email_service import (
    build_invite_url,
    send_provisioning_approved_email,
    send_workspace_invite_email,
)
from app.services.org_quota_service import generate_join_code
from app.services.supabase_service import get_supabase

logger = logging.getLogger(__name__)

_inspect_ctx_var: ContextVar[Dict[str, Any]] = ContextVar("org_inspect_ctx", default={})


async def _capture_org_inspect_context(request: Request):
    raw_inspect = (
        request.headers.get("x-superadmin-inspect")
        or request.query_params.get("inspect")
        or ""
    ).strip().lower()
    raw_ro = (request.headers.get("x-inspect-read-only") or "").strip().lower()
    token = _inspect_ctx_var.set({
        "inspect_requested": raw_inspect in ("true", "1", "yes"),
        "read_only": raw_ro in ("true", "1", "yes"),
        "method": request.method.upper(),
        "path": request.url.path,
    })
    try:
        yield
    finally:
        _inspect_ctx_var.reset(token)


router = APIRouter(tags=["org"], dependencies=[Depends(_capture_org_inspect_context)])

EMAIL_REGEX = re.compile(r"^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$")
STAFF_ROLES = ("owner", "teacher")


# ─── Request Schemas ────────────────────────────────────────────────────────


class BootstrapOrgRequest(BaseModel):
    name: str = Field(default="Farmgate Executive Batch", min_length=2, max_length=120)
    default_batch_name: str = Field(default="Batch A", min_length=1, max_length=80)
    target_band: float = Field(default=7.0, ge=4.0, le=9.0)


class CreateBatchRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    target_band: float = Field(default=7.0, ge=4.0, le=9.0)


class CreateInviteRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=180)
    batch_id: Optional[str] = None
    role: Literal["student", "teacher"] = "student"


class AcceptInviteRequest(BaseModel):
    token: str = Field(..., min_length=8, max_length=256)


class CreateJoinRequestBody(BaseModel):
    code: str = Field(..., min_length=3, max_length=64)
    note: str = Field(default="", max_length=1000)


class JoinRequestDecisionBody(BaseModel):
    decision: Literal["accept", "decline"]
    batch_id: Optional[str] = None
    reviewer_note: str = Field(default="", max_length=1000)


class MarkNotificationsReadBody(BaseModel):
    notification_id: Optional[str] = None
    mark_all: bool = False


class SubmitReviewRequest(BaseModel):
    submission_table: Literal["writing_submissions", "speaking_submissions", "exam_attempts"]
    submission_id: str = Field(..., min_length=4, max_length=120)
    teacher_override_band: float = Field(..., ge=0.0, le=9.0)
    teacher_feedback: str = Field(default="", max_length=4000)


class InviteTeamMemberRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=180)
    role: Literal["owner", "teacher"] = "teacher"


class UpdateTeamMemberRequest(BaseModel):
    role: Literal["owner", "teacher"]


# ─── Helpers ────────────────────────────────────────────────────────────────


def _norm_email(email: Optional[str]) -> str:
    return (email or "").strip().lower()


def _is_valid_email(email: Optional[str]) -> bool:
    return bool(EMAIL_REGEX.match(_norm_email(email)))


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", (name or "").strip().lower()).strip("-") or "coaching-center"
    return f"{base[:40]}-{secrets.token_hex(3)}"


def _generate_join_code() -> str:
    return f"STPH-{secrets.token_hex(3).upper()}-2026"


def _create_student_notification(
    db: Any,
    *,
    user_id: Optional[str],
    user_email: str,
    org_id: Optional[str],
    notif_type: str,
    title: str,
    message: str,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    clean_email = _norm_email(user_email)
    if not user_id and not clean_email:
        return
    payload: Dict[str, Any] = {
        "user_id": user_id,
        "user_email": clean_email or f"{user_id}@student.local",
        "org_id": org_id,
        "type": notif_type,
        "title": title,
        "message": message,
        "is_read": False,
        "metadata": metadata or {},
    }
    try:
        db.table("student_notifications").insert(payload).execute()
    except Exception as exc:
        logger.warning(f"[ORG] Failed inserting student notification ({notif_type}): {exc}")


def _parse_iso_dt(value: Any) -> Optional[datetime]:
    if not value or not isinstance(value, str):
        return None
    try:
        dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _safe_float(value: Any) -> Optional[float]:
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
        return num if num == num else None
    except (TypeError, ValueError):
        return None


def _effective_band(row: Dict[str, Any], primary_col: str) -> Optional[float]:
    override = _safe_float(row.get("teacher_override_band"))
    if override is not None and override > 0:
        return override
    base = _safe_float(row.get(primary_col))
    if base is not None and base > 0:
        return base
    return None


def _submission_module(table: str, row: Dict[str, Any]) -> str:
    if table == "writing_submissions":
        return "writing"
    if table == "speaking_submissions":
        return "speaking"
    mod = str(row.get("module") or "reading").strip().lower()
    if mod in ("listening", "reading", "writing", "speaking"):
        return mod
    return "reading"


def _submission_title(table: str, row: Dict[str, Any]) -> str:
    if table == "writing_submissions":
        if row.get("task2_prompt"):
            return str(row["task2_prompt"])[:120]
        if row.get("task1_prompt"):
            return str(row["task1_prompt"])[:120]
        book = row.get("book_or_set_number")
        test = row.get("test_number")
        if book and test:
            return f"Cambridge {book} Test {test} Writing"
        return "IELTS Writing Submission"
    if table == "speaking_submissions":
        return str(row.get("question_prompt") or "IELTS Speaking Session")[:120]
    return str(row.get("title") or row.get("test_id") or f"Cambridge {row.get('module', 'IELTS').capitalize()} Exam")[:120]


def _submission_preview(table: str, row: Dict[str, Any]) -> str:
    if table == "writing_submissions":
        text = row.get("task2_response") or row.get("task1_response") or row.get("task_2_response") or row.get("task_1_response") or ""
        return str(text).strip()[:400]
    if table == "speaking_submissions":
        return str(row.get("transcript") or "").strip()[:400]
    correct = row.get("correct_count")
    total = row.get("total_questions")
    if correct is not None and total:
        return f"Score: {correct}/{total} ({row.get('category') or 'academic'})"
    return f"Module: {_submission_module(table, row).capitalize()}"


def _get_staff_memberships_and_orgs(
    db: Any,
    user: AuthUser,
) -> Tuple[List[Dict[str, Any]], Dict[str, Dict[str, Any]]]:
    rows_by_id: Dict[str, Dict[str, Any]] = {}
    r_uid = (
        db.table("org_members")
        .select("*")
        .eq("user_id", user.user_id)
        .in_("role", list(STAFF_ROLES))
        .eq("status", "active")
        .order("joined_at", desc=False)
        .execute()
    )
    for m in (r_uid.data or []):
        rows_by_id[str(m["id"])] = m

    if _is_valid_email(user.email):
        r_em = (
            db.table("org_members")
            .select("*")
            .ilike("email", _norm_email(user.email))
            .in_("role", list(STAFF_ROLES))
            .eq("status", "active")
            .order("joined_at", desc=False)
            .execute()
        )
        for m in (r_em.data or []):
            rows_by_id[str(m["id"])] = m
            if not m.get("user_id"):
                try:
                    db.table("org_members").update({"user_id": user.user_id}).eq("id", m["id"]).execute()
                    m["user_id"] = user.user_id
                except Exception:
                    pass

    memberships = list(rows_by_id.values())
    org_ids_set = {str(m["org_id"]) for m in memberships if m.get("org_id")}

    # Also honor direct `organizations.owner_email` ownership for owners whose org_members row is absent/mis-tagged
    if _is_valid_email(user.email):
        try:
            owned_res = (
                db.table("organizations")
                .select("*")
                .ilike("owner_email", _norm_email(user.email))
                .execute()
            )
            for org_row in (owned_res.data or []):
                oid = str(org_row["id"])
                if oid not in org_ids_set:
                    org_ids_set.add(oid)
                    memberships.append({
                        "id": f"owner-{oid}",
                        "org_id": oid,
                        "user_id": user.user_id,
                        "email": _norm_email(user.email),
                        "role": "owner",
                        "status": "active",
                    })
        except Exception:
            pass

    org_ids = sorted(org_ids_set)
    orgs_map: Dict[str, Dict[str, Any]] = {}
    if org_ids:
        orgs_res = db.table("organizations").select("*").in_("id", org_ids).execute()
        orgs_map = {str(o["id"]): o for o in (orgs_res.data or [])}
    return memberships, orgs_map


def _require_staff_org(
    db: Any,
    user: AuthUser,
    org_id: Optional[str] = None,
    x_org_id: Optional[str] = None,
    allow_suspended: bool = False,
    owner_only: bool = False,
) -> Tuple[Dict[str, Any], Dict[str, Any], List[Dict[str, Any]]]:
    """Verify the authenticated user is an active owner/teacher (or explicitly inspecting verified Super Admin)."""
    requested_oid = (org_id or x_org_id or "").strip() or None
    ctx = _inspect_ctx_var.get()
    inspect_requested = bool(ctx.get("inspect_requested"))
    read_only_requested = bool(ctx.get("read_only"))
    req_method = str(ctx.get("method") or "GET").upper()
    req_path = str(ctx.get("path") or "")

    memberships, orgs_map = _get_staff_memberships_and_orgs(db, user)

    selected_member: Optional[Dict[str, Any]] = None
    selected_org: Optional[Dict[str, Any]] = None
    is_superadmin_inspection = False

    if inspect_requested:
        # Strict security check: NEVER trust X-Superadmin-Inspect unless verified in platform_admins/root env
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
        is_superadmin_inspection = True

        if read_only_requested and req_method in ("POST", "PUT", "PATCH", "DELETE") and not req_path.endswith("/bootstrap"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "INSPECT_READ_ONLY",
                    "detail": "Read-Only Inspection Mode is active — switch to Admin Override to modify tenant data.",
                },
            )

        selected_member = {
            "id": f"superadmin-{user.user_id}",
            "org_id": selected_org["id"],
            "user_id": user.user_id,
            "email": _norm_email(user.email),
            "role": "owner",
            "status": "active",
            "is_superadmin_inspection": True,
            "read_only": read_only_requested,
        }
        all_orgs_res = db.table("organizations").select("*").order("created_at", desc=True).execute()
        for ao in (all_orgs_res.data or []):
            orgs_map[str(ao["id"])] = ao
    else:
        if memberships and requested_oid:
            for m in memberships:
                if str(m["org_id"]) == requested_oid:
                    selected_member = m
                    selected_org = orgs_map.get(requested_oid)
                    break
        elif memberships and not requested_oid:
            active_pair = next(
                (
                    (m, orgs_map.get(str(m["org_id"])))
                    for m in memberships
                    if (orgs_map.get(str(m["org_id"]), {}).get("status") or "active") == "active"
                ),
                None,
            )
            if active_pair:
                selected_member, selected_org = active_pair
            else:
                selected_member = memberships[0]
                selected_org = orgs_map.get(str(selected_member["org_id"]))

    if not selected_member or not selected_org:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "NO_ORG_ACCESS",
                "detail": "No active coaching workspace assigned to this Gmail.",
            },
        )

    if not is_superadmin_inspection and not allow_suspended and (selected_org.get("status") or "active") == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "ORG_SUSPENDED",
                "detail": "This coaching workspace has been suspended.",
                "reason": selected_org.get("suspended_reason") or "Suspended by Platform Super Admin.",
                "organization_name": selected_org.get("name"),
            },
        )

    if owner_only and selected_member.get("role") != "owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an Institute Owner / Business Partner can perform this action.",
        )

    staff_workspaces = [
        {
            "org_id": str(o["id"]),
            "org_name": o.get("name") or "Workspace",
            "status": o.get("status") or "active",
            "role": next((m.get("role") for m in memberships if str(m["org_id"]) == str(o["id"])), "owner"),
        }
        for o in orgs_map.values()
    ]
    selected_member["is_superadmin_inspection"] = is_superadmin_inspection
    return selected_member, selected_org, staff_workspaces


def _count_active_students(db: Any, oid: str) -> int:
    res = (
        db.table("org_members")
        .select("id", count="exact")
        .eq("org_id", oid)
        .eq("role", "student")
        .eq("status", "active")
        .limit(1)
        .execute()
    )
    return int(res.count or 0)


def _count_active_staff(db: Any, oid: str) -> int:
    res = (
        db.table("org_members")
        .select("id", count="exact")
        .eq("org_id", oid)
        .in_("role", list(STAFF_ROLES))
        .eq("status", "active")
        .limit(1)
        .execute()
    )
    return int(res.count or 0)


def _check_student_seat_quota(db: Any, org: Dict[str, Any]) -> None:
    max_students = int(org.get("max_students") or 50)
    used = _count_active_students(db, org["id"])
    if used >= max_students:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Student seat limit reached ({used}/{max_students}). Request a capacity upgrade from Super Admin.",
        )


def _check_staff_seat_quota(db: Any, org: Dict[str, Any]) -> None:
    max_staff = int(org.get("max_staff") or 5)
    used = _count_active_staff(db, org["id"])
    if used >= max_staff:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Staff seat limit reached ({used}/{max_staff}). Request a capacity upgrade from Super Admin.",
        )


def _ensure_org_not_suspended(org: Dict[str, Any]) -> None:
    if (org.get("status") or "active") == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "ORG_SUSPENDED",
                "detail": "This coaching workspace is currently suspended.",
                "reason": org.get("suspended_reason") or "Suspended by Platform Super Admin.",
            },
        )


def _get_org_batches_map(db: Any, org_id: str) -> Tuple[List[Dict[str, Any]], Dict[str, Dict[str, Any]]]:
    res = db.table("batches").select("*").eq("org_id", org_id).order("created_at", desc=False).execute()
    batches = res.data or []
    return batches, {b["id"]: b for b in batches}


def _get_org_students(db: Any, org_id: str) -> List[Dict[str, Any]]:
    res = (
        db.table("org_members")
        .select("*")
        .eq("org_id", org_id)
        .eq("role", "student")
        .eq("status", "active")
        .order("joined_at", desc=True)
        .execute()
    )
    return res.data or []


def _fetch_rows_for_students(
    db: Any,
    table: str,
    columns: str,
    students: List[Dict[str, Any]],
    has_email_col: bool = True,
    order_col: str = "created_at",
    limit: int = 500,
    org_id: Optional[str] = None,
    enterprise_only: bool = False,
) -> List[Dict[str, Any]]:
    """Fetch student rows matching user_id OR lower(user_email).

    When `enterprise_only=True` and `org_id` is provided, strictly restrict to rows
    tagged with `org_id` and `workspace_scope='enterprise'` so Personal Sandbox
    attempts never leak into coaching center workspaces.
    """
    if not students:
        return []
    if enterprise_only and not org_id:
        return []

    uids = sorted({str(s["user_id"]) for s in students if s.get("user_id")})
    emails = sorted({_norm_email(s.get("email")) for s in students if _is_valid_email(s.get("email"))})

    by_id: Dict[str, Dict[str, Any]] = {}
    if uids:
        try:
            q1 = db.table(table).select(columns).in_("user_id", uids)
            if enterprise_only and org_id:
                q1 = q1.eq("org_id", org_id).eq("workspace_scope", "enterprise")
            r1 = q1.order(order_col, desc=True).limit(limit).execute()
            for row in (r1.data or []):
                by_id[str(row["id"])] = row
        except Exception as exc:
            logger.warning(f"[ORG] Error querying {table} by user_id: {exc}")

    if has_email_col and emails:
        try:
            email_filter = ",".join(f"user_email.ilike.{e}" for e in emails)
            q2 = db.table(table).select(columns).or_(email_filter)
            if enterprise_only and org_id:
                q2 = q2.eq("org_id", org_id).eq("workspace_scope", "enterprise")
            r2 = q2.order(order_col, desc=True).limit(limit).execute()
            for row in (r2.data or []):
                by_id[str(row["id"])] = row
        except Exception as exc:
            logger.warning(f"[ORG] Error querying {table} by user_email: {exc}")

    merged = list(by_id.values())
    if enterprise_only and org_id:
        merged = [
            r for r in merged
            if str(r.get("org_id") or "") == str(org_id)
            and str(r.get("workspace_scope") or "personal") == "enterprise"
        ]
    merged.sort(key=lambda r: str(r.get(order_col) or ""), reverse=True)
    return merged


def _match_student(
    row: Dict[str, Any],
    by_uid: Dict[str, Dict[str, Any]],
    by_email: Dict[str, Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    uid = row.get("user_id")
    if uid and str(uid) in by_uid:
        return by_uid[str(uid)]
    em = _norm_email(row.get("user_email"))
    if em and em in by_email:
        return by_email[em]
    return None


def _build_unified_submission(
    table: str,
    row: Dict[str, Any],
    student: Optional[Dict[str, Any]],
    batches_map: Dict[str, Dict[str, Any]],
) -> Dict[str, Any]:
    primary_col = "band_score" if table == "exam_attempts" else "overall_band"
    ai_band = _safe_float(row.get(primary_col))
    override_band = _safe_float(row.get("teacher_override_band"))
    batch_id = student.get("batch_id") if student else None
    batch_name = batches_map.get(batch_id, {}).get("name") if batch_id else "Unassigned"
    student_email = (student or {}).get("email") or row.get("user_email") or ""
    student_name = (
        (student or {}).get("display_name")
        or row.get("student_name")
        or (row.get("raw_json_feedback") or {}).get("student_name")
        or (student_email.split("@")[0] if student_email else "Student")
    )

    return {
        "submission_table": table,
        "submission_id": str(row["id"]),
        "id": str(row["id"]),
        "student_member_id": (student or {}).get("id"),
        "student_name": student_name,
        "student_email": student_email,
        "batch_id": batch_id,
        "batch_name": batch_name,
        "module": _submission_module(table, row),
        "title": _submission_title(table, row),
        "content_preview": _submission_preview(table, row),
        "ai_band": ai_band,
        "teacher_override_band": override_band,
        "effective_band": override_band if (override_band is not None and override_band > 0) else ai_band,
        "teacher_feedback": row.get("teacher_feedback"),
        "reviewed_by_email": row.get("reviewed_by_email"),
        "reviewed_at": row.get("reviewed_at"),
        "review_status": row.get("review_status") or ("teacher_verified" if override_band else "ai_graded"),
        "created_at": row.get("created_at"),
        "details": {
            "task1_prompt": row.get("task1_prompt"),
            "task1_response": row.get("task1_response") or row.get("task_1_response"),
            "task2_prompt": row.get("task2_prompt"),
            "task2_response": row.get("task2_response") or row.get("task_2_response"),
            "evaluation": row.get("evaluation") or row.get("raw_json_feedback") or row.get("ai_evaluation"),
            "transcript": row.get("transcript"),
            "fluency_score": _safe_float(row.get("fluency_score")),
            "lexical_score": _safe_float(row.get("lexical_score")),
            "grammar_score": _safe_float(row.get("grammar_score")),
            "pronunciation_score": _safe_float(row.get("pronunciation_score")),
            "correct_count": row.get("correct_count"),
            "total_questions": row.get("total_questions"),
            "time_spent_seconds": row.get("time_spent_seconds"),
        },
    }


# ─── Endpoints ──────────────────────────────────────────────────────────────


@router.post("/bootstrap")
async def bootstrap_organization(
    req: Optional[BootstrapOrgRequest] = None,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    """Resolve the caller's provisioned enterprise workspace (public self-creation is disabled)."""
    db = get_supabase()
    member, org, staff_workspaces = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    if not org.get("join_code"):
        new_code = generate_join_code()
        upd = db.table("organizations").update({"join_code": new_code}).eq("id", org["id"]).execute()
        if upd.data:
            org = upd.data[0]
        else:
            org["join_code"] = new_code
    batches, _ = _get_org_batches_map(db, org["id"])
    return {
        "status": "existing",
        "already_existed": True,
        "is_superadmin_inspection": bool(member.get("is_superadmin_inspection")),
        "readonly_mode": bool(member.get("read_only")),
        "organization": org,
        "membership": member,
        "batches": batches,
        "staff_workspaces": staff_workspaces,
    }


@router.get("/overview")
async def get_org_overview(
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    member, org, staff_workspaces = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = org["id"]

    batches, batches_map = _get_org_batches_map(db, oid)
    students = _get_org_students(db, oid)
    by_uid = {str(s["user_id"]): s for s in students if s.get("user_id")}
    by_email = {_norm_email(s.get("email")): s for s in students if s.get("email")}

    now_utc = datetime.now(timezone.utc)
    inv_res = (
        db.table("invitations")
        .select("id, expires_at")
        .eq("org_id", oid)
        .eq("status", "pending")
        .execute()
    )
    pending_invites = sum(
        1
        for inv in (inv_res.data or [])
        if (dt := _parse_iso_dt(inv.get("expires_at"))) is None or dt > now_utc
    )

    writings = _fetch_rows_for_students(
        db,
        "writing_submissions",
        "id, user_id, user_email, org_id, workspace_scope, overall_band, teacher_override_band, teacher_feedback, reviewed_by_email, reviewed_at, review_status, book_or_set_number, test_number, task1_prompt, task2_prompt, task1_response, task2_response, task_1_response, task_2_response, evaluation, created_at",
        students,
        org_id=oid,
        enterprise_only=True,
    )
    speakings = _fetch_rows_for_students(
        db,
        "speaking_submissions",
        "id, user_id, user_email, org_id, workspace_scope, question_prompt, overall_band, fluency_score, lexical_score, grammar_score, pronunciation_score, transcript, raw_json_feedback, teacher_override_band, teacher_feedback, reviewed_by_email, reviewed_at, review_status, created_at",
        students,
        org_id=oid,
        enterprise_only=True,
    )
    exams = _fetch_rows_for_students(
        db,
        "exam_attempts",
        "id, user_id, user_email, org_id, workspace_scope, student_name, test_id, module, category, title, correct_count, total_questions, band_score, time_spent_seconds, ai_evaluation, teacher_override_band, teacher_feedback, reviewed_by_email, reviewed_at, review_status, created_at",
        students,
        org_id=oid,
        enterprise_only=True,
    )
    part_drills = _fetch_rows_for_students(
        db,
        "part_practice_attempts",
        "id, user_id, user_email, org_id, workspace_scope, module, band_score, created_at",
        students,
        org_id=oid,
        enterprise_only=True,
    )

    module_buckets: Dict[str, List[float]] = {
        "listening": [],
        "reading": [],
        "writing": [],
        "speaking": [],
    }
    student_bands: Dict[str, List[float]] = {s["id"]: [] for s in students}
    student_last_active: Dict[str, Optional[datetime]] = {s["id"]: None for s in students}
    student_sub_counts: Dict[str, int] = {s["id"]: 0 for s in students}
    unified_recent: List[Dict[str, Any]] = []

    def _record_activity(student_row: Optional[Dict[str, Any]], mod: str, band: Optional[float], created_at: Any) -> None:
        if not student_row:
            return
        sid = student_row["id"]
        student_sub_counts[sid] = student_sub_counts.get(sid, 0) + 1
        if band is not None and band > 0:
            student_bands.setdefault(sid, []).append(band)
        dt = _parse_iso_dt(created_at)
        if dt:
            prev_dt = student_last_active.get(sid)
            if prev_dt is None or dt > prev_dt:
                student_last_active[sid] = dt
        if mod in module_buckets and band is not None and band > 0:
            module_buckets[mod].append(band)

    for w in writings:
        st = _match_student(w, by_uid, by_email)
        band = _effective_band(w, "overall_band")
        _record_activity(st, "writing", band, w.get("created_at"))
        unified_recent.append(_build_unified_submission("writing_submissions", w, st, batches_map))

    for sp in speakings:
        st = _match_student(sp, by_uid, by_email)
        band = _effective_band(sp, "overall_band")
        _record_activity(st, "speaking", band, sp.get("created_at"))
        unified_recent.append(_build_unified_submission("speaking_submissions", sp, st, batches_map))

    for ex in exams:
        st = _match_student(ex, by_uid, by_email)
        mod = _submission_module("exam_attempts", ex)
        band = _effective_band(ex, "band_score")
        _record_activity(st, mod, band, ex.get("created_at"))
        unified_recent.append(_build_unified_submission("exam_attempts", ex, st, batches_map))

    for pd in part_drills:
        st = _match_student(pd, by_uid, by_email)
        mod = str(pd.get("module") or "reading").strip().lower()
        band = _safe_float(pd.get("band_score"))
        _record_activity(st, mod, band if (band and band > 0) else None, pd.get("created_at"))

    unified_recent.sort(key=lambda item: str(item.get("created_at") or ""), reverse=True)

    module_averages = {
        m: (round(sum(vals) / len(vals), 1) if vals else None)
        for m, vals in module_buckets.items()
    }
    all_band_vals = [b for vals in module_buckets.values() for b in vals]
    average_overall_band = round(sum(all_band_vals) / len(all_band_vals), 1) if all_band_vals else None

    seven_days_ago = now_utc - timedelta(days=7)
    at_risk_students: List[Dict[str, Any]] = []
    for s in students:
        sid = s["id"]
        bands = student_bands.get(sid, [])
        avg_band = round(sum(bands) / len(bands), 1) if bands else None
        last_dt = student_last_active.get(sid)
        reasons: List[str] = []
        if avg_band is not None and avg_band < 6.0:
            reasons.append(f"Average Band {avg_band:.1f} (< 6.0)")
        if last_dt is None:
            reasons.append("No recorded activity yet")
        elif last_dt < seven_days_ago:
            days_inactive = (now_utc - last_dt).days
            reasons.append(f"Inactive for {days_inactive} days")
        if reasons:
            batch_name = batches_map.get(s.get("batch_id") or "", {}).get("name") or "Unassigned"
            at_risk_students.append({
                "member_id": sid,
                "name": s.get("display_name") or s["email"].split("@")[0],
                "email": s["email"],
                "batch_name": batch_name,
                "target_band": _safe_float(s.get("target_band")) or 7.0,
                "average_band": avg_band,
                "submission_count": student_sub_counts.get(sid, 0),
                "last_active_at": last_dt.isoformat() if last_dt else None,
                "reasons": reasons,
            })

    total_submissions = len(writings) + len(speakings) + len(exams) + len(part_drills)
    staff_used = _count_active_staff(db, oid)

    return {
        "organization": org,
        "membership_role": member.get("role") or "teacher",
        "is_superadmin_inspection": bool(member.get("is_superadmin_inspection")),
        "readonly_mode": bool(member.get("read_only")),
        "staff_workspaces": staff_workspaces,
        "quotas": {
            "students_used": len(students),
            "max_students": int(org.get("max_students") or 50),
            "staff_used": staff_used,
            "max_staff": int(org.get("max_staff") or 5),
            "used_ai_credits": int(org.get("used_ai_credits") or 0),
            "monthly_ai_credits": int(org.get("monthly_ai_credits") or 1000),
        },
        "batches": batches,
        "total_joined_students": len(students),
        "pending_invites": pending_invites,
        "total_submissions": total_submissions,
        "average_overall_band": average_overall_band,
        "module_averages": module_averages,
        "at_risk_students": at_risk_students,
        "recent_submissions": unified_recent[:15],
    }


@router.get("/batches")
async def list_org_batches(
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    batches, _ = _get_org_batches_map(db, org["id"])
    students = _get_org_students(db, org["id"])

    counts: Dict[str, int] = {}
    for s in students:
        bid = s.get("batch_id")
        if bid:
            counts[bid] = counts.get(bid, 0) + 1

    enriched = [
        {**b, "student_count": counts.get(b["id"], 0)}
        for b in batches
    ]
    return {"organization": org, "batches": enriched}


@router.post("/batches")
async def create_org_batch(
    req: CreateBatchRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id, owner_only=True)

    res = db.table("batches").insert({
        "org_id": org["id"],
        "name": req.name.strip(),
        "target_band": req.target_band,
    }).execute()
    if not res.data:
        raise HTTPException(status_code=500, detail="Failed to create batch.")
    return {"batch": {**res.data[0], "student_count": 0}}


@router.get("/students")
async def list_org_students(
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = org["id"]

    _, batches_map = _get_org_batches_map(db, oid)
    students = _get_org_students(db, oid)
    by_uid = {str(s["user_id"]): s for s in students if s.get("user_id")}
    by_email = {_norm_email(s.get("email")): s for s in students if s.get("email")}

    writings = _fetch_rows_for_students(db, "writing_submissions", "id, user_id, user_email, org_id, workspace_scope, overall_band, teacher_override_band, created_at", students, org_id=oid, enterprise_only=True)
    speakings = _fetch_rows_for_students(db, "speaking_submissions", "id, user_id, user_email, org_id, workspace_scope, overall_band, teacher_override_band, created_at", students, org_id=oid, enterprise_only=True)
    exams = _fetch_rows_for_students(db, "exam_attempts", "id, user_id, user_email, org_id, workspace_scope, band_score, teacher_override_band, created_at", students, org_id=oid, enterprise_only=True)
    drills = _fetch_rows_for_students(db, "part_practice_attempts", "id, user_id, user_email, org_id, workspace_scope, band_score, created_at", students, org_id=oid, enterprise_only=True)

    stats: Dict[str, Dict[str, Any]] = {
        s["id"]: {"count": 0, "bands": [], "latest_band": None, "latest_dt": None}
        for s in students
    }

    all_timed_rows: List[Tuple[str, Dict[str, Any]]] = (
        [("writing_submissions", w) for w in writings]
        + [("speaking_submissions", sp) for sp in speakings]
        + [("exam_attempts", ex) for ex in exams]
        + [("part_practice_attempts", pd) for pd in drills]
    )
    all_timed_rows.sort(key=lambda pair: str(pair[1].get("created_at") or ""), reverse=True)

    for tbl, row in all_timed_rows:
        st = _match_student(row, by_uid, by_email)
        if not st:
            continue
        entry = stats[st["id"]]
        entry["count"] += 1
        primary = "band_score" if tbl in ("exam_attempts", "part_practice_attempts") else "overall_band"
        band = _effective_band(row, primary) if tbl != "part_practice_attempts" else _safe_float(row.get("band_score"))
        if band is not None and band > 0:
            entry["bands"].append(band)
            if entry["latest_band"] is None:
                entry["latest_band"] = band
        dt = _parse_iso_dt(row.get("created_at"))
        if dt and (entry["latest_dt"] is None or dt > entry["latest_dt"]):
            entry["latest_dt"] = dt

    enriched_students = []
    for s in students:
        st_stat = stats[s["id"]]
        bands = st_stat["bands"]
        batch_name = batches_map.get(s.get("batch_id") or "", {}).get("name") or "Unassigned"
        enriched_students.append({
            **s,
            "display_name": s.get("display_name") or s["email"].split("@")[0],
            "batch_name": batch_name,
            "attempt_count": st_stat["count"],
            "latest_band": st_stat["latest_band"],
            "average_band": round(sum(bands) / len(bands), 1) if bands else None,
            "last_active_at": st_stat["latest_dt"].isoformat() if st_stat["latest_dt"] else None,
        })

    now_utc = datetime.now(timezone.utc)
    inv_res = (
        db.table("invitations")
        .select("*")
        .eq("org_id", oid)
        .eq("status", "pending")
        .order("created_at", desc=True)
        .execute()
    )
    pending_invitations = []
    for inv in (inv_res.data or []):
        exp = _parse_iso_dt(inv.get("expires_at"))
        if exp and exp <= now_utc:
            continue
        batch_name = batches_map.get(inv.get("batch_id") or "", {}).get("name") or "Unassigned"
        pending_invitations.append({
            **inv,
            "batch_name": batch_name,
            "invite_url": build_invite_url(inv["token"]),
        })

    return {
        "organization": org,
        "students": enriched_students,
        "pending_invitations": pending_invitations,
    }


@router.get("/students/{member_id}/history")
async def get_org_student_history(
    member_id: str,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = org["id"]

    mem_res = (
        db.table("org_members")
        .select("*")
        .eq("id", member_id)
        .eq("org_id", oid)
        .limit(1)
        .execute()
    )
    if not mem_res.data:
        raise HTTPException(status_code=404, detail="Student member not found in this organization.")
    student = mem_res.data[0]
    _, batches_map = _get_org_batches_map(db, oid)

    target_list = [student]
    writings = _fetch_rows_for_students(db, "writing_submissions", "*", target_list, org_id=oid, enterprise_only=True)
    speakings = _fetch_rows_for_students(db, "speaking_submissions", "*", target_list, org_id=oid, enterprise_only=True)
    exams = _fetch_rows_for_students(db, "exam_attempts", "*", target_list, org_id=oid, enterprise_only=True)
    drills = _fetch_rows_for_students(db, "part_practice_attempts", "*", target_list, org_id=oid, enterprise_only=True)
    plans = _fetch_rows_for_students(db, "study_plans", "*", target_list, has_email_col=False, org_id=oid, enterprise_only=True)
    plan_ids = [p["id"] for p in plans if p.get("id")]
    tasks: List[Dict[str, Any]] = []
    if plan_ids:
        t_res = (
            db.table("study_plan_tasks")
            .select("id, plan_id, module, title, scheduled_date, is_completed, completed_at, duration_minutes")
            .in_("plan_id", plan_ids)
            .order("scheduled_date", desc=True)
            .execute()
        )
        tasks = t_res.data or []

    completed_tasks = sum(1 for t in tasks if t.get("is_completed"))
    total_tasks = len(tasks)
    study_plan_completion_pct = round((completed_tasks / total_tasks) * 100, 1) if total_tasks > 0 else 0.0

    unified_submissions = (
        [_build_unified_submission("writing_submissions", w, student, batches_map) for w in writings]
        + [_build_unified_submission("speaking_submissions", sp, student, batches_map) for sp in speakings]
        + [_build_unified_submission("exam_attempts", ex, student, batches_map) for ex in exams]
    )
    unified_submissions.sort(key=lambda x: str(x.get("created_at") or ""), reverse=True)

    return {
        "student": {
            **student,
            "batch_name": batches_map.get(student.get("batch_id") or "", {}).get("name") or "Unassigned",
        },
        "writing_submissions": writings,
        "speaking_submissions": speakings,
        "exam_attempts": exams,
        "part_practice_attempts": drills,
        "study_plans": plans,
        "study_plan_summary": {
            "completed_tasks": completed_tasks,
            "total_tasks": total_tasks,
            "completion_pct": study_plan_completion_pct,
        },
        "unified_submissions": unified_submissions,
    }


@router.post("/invites")
async def create_org_invite(
    req: CreateInviteRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = org["id"]
    if req.role == "student":
        _check_student_seat_quota(db, org)
    else:
        _check_staff_seat_quota(db, org)

    clean_email = _norm_email(req.email)
    if not _is_valid_email(clean_email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    batch_name: Optional[str] = None
    if req.batch_id:
        b_res = (
            db.table("batches")
            .select("id, name")
            .eq("id", req.batch_id)
            .eq("org_id", oid)
            .limit(1)
            .execute()
        )
        if not b_res.data:
            raise HTTPException(status_code=404, detail="Selected batch does not belong to this organization.")
        batch_name = b_res.data[0]["name"]

    token = secrets.token_urlsafe(24)
    expires_at = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()

    inv_res = db.table("invitations").insert({
        "org_id": oid,
        "batch_id": req.batch_id,
        "invited_email": clean_email,
        "role": req.role,
        "token": token,
        "invited_by_user_id": user.user_id,
        "invited_by_email": _norm_email(user.email),
        "status": "pending",
        "expires_at": expires_at,
    }).execute()
    if not inv_res.data:
        raise HTTPException(status_code=500, detail="Failed to create invitation.")
    inv = inv_res.data[0]

    invite_url = build_invite_url(token)
    email_res = await send_workspace_invite_email(
        recipient_email=clean_email,
        org_name=org["name"],
        invite_url=invite_url,
        role=req.role,
        batch_name=batch_name,
        invited_by_email=user.email,
    )

    _create_student_notification(
        db,
        user_id=None,
        user_email=clean_email,
        org_id=oid,
        notif_type="org_invite",
        title=f"Invitation to {org['name']}",
        message=f"You have been invited to join {org['name']}" + (f" ({batch_name})" if batch_name else "") + ".",
        metadata={"token": token, "batch_id": req.batch_id, "batch_name": batch_name},
    )

    return {
        "status": "created",
        "invitation": {**inv, "batch_name": batch_name},
        "invite_url": invite_url,
        "email_sent": email_res["email_sent"],
        "email_reason": email_res.get("reason"),
        "email_error": email_res.get("email_error"),
    }


@router.delete("/invites/{invite_id}")
async def revoke_org_invite(
    invite_id: str,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)

    res = (
        db.table("invitations")
        .update({"status": "revoked"})
        .eq("id", invite_id)
        .eq("org_id", org["id"])
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=404, detail="Invitation not found in this organization.")
    return {"status": "revoked", "invitation": res.data[0]}


@router.get("/invites/pending-for-me")
async def get_pending_invites_for_me(user: AuthUser = Depends(get_current_user)):
    if not _is_valid_email(user.email):
        return {"invitations": []}

    db = get_supabase()
    now_utc = datetime.now(timezone.utc)
    inv_res = (
        db.table("invitations")
        .select("*")
        .ilike("invited_email", _norm_email(user.email))
        .eq("status", "pending")
        .order("created_at", desc=True)
        .execute()
    )
    raw_invs = inv_res.data or []
    active_invs = [
        inv for inv in raw_invs
        if (exp := _parse_iso_dt(inv.get("expires_at"))) is None or exp > now_utc
    ]
    if not active_invs:
        return {"invitations": []}

    org_ids = sorted({inv["org_id"] for inv in active_invs if inv.get("org_id")})
    batch_ids = sorted({inv["batch_id"] for inv in active_invs if inv.get("batch_id")})

    orgs_map: Dict[str, Dict[str, Any]] = {}
    if org_ids:
        orgs_res = db.table("organizations").select("id, name, slug").in_("id", org_ids).execute()
        orgs_map = {o["id"]: o for o in (orgs_res.data or [])}

    batches_map: Dict[str, Dict[str, Any]] = {}
    if batch_ids:
        b_res = db.table("batches").select("id, name").in_("id", batch_ids).execute()
        batches_map = {b["id"]: b for b in (b_res.data or [])}

    enriched = [
        {
            **inv,
            "organization_name": orgs_map.get(inv["org_id"], {}).get("name") or "Coaching Workspace",
            "batch_name": batches_map.get(inv.get("batch_id") or "", {}).get("name"),
        }
        for inv in active_invs
    ]
    return {"invitations": enriched}


@router.post("/invites/accept")
async def accept_org_invite(
    req: AcceptInviteRequest,
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    inv_res = (
        db.table("invitations")
        .select("*")
        .eq("token", req.token.strip())
        .limit(1)
        .execute()
    )
    if not inv_res.data:
        raise HTTPException(status_code=404, detail="Invalid or unknown invitation token.")
    inv = inv_res.data[0]

    if inv.get("status") != "pending":
        raise HTTPException(status_code=400, detail=f"Invitation is already {inv.get('status')}.")

    exp = _parse_iso_dt(inv.get("expires_at"))
    if exp and exp <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="This invitation link has expired.")

    user_email = _norm_email(user.email)
    invited_email = _norm_email(inv.get("invited_email"))
    if invited_email and user_email and invited_email != user_email:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This invite was issued to {invited_email}. Please sign in with that Gmail account to join.",
        )

    final_email = user_email or invited_email
    if not final_email:
        raise HTTPException(status_code=400, detail="Authenticated email is required to accept an invite.")

    org_res = db.table("organizations").select("*").eq("id", inv["org_id"]).limit(1).execute()
    if not org_res.data:
        raise HTTPException(status_code=404, detail="Organization not found.")
    org = org_res.data[0]
    _ensure_org_not_suspended(org)

    role_to_assign = inv.get("role") or "student"
    if role_to_assign == "student":
        _check_student_seat_quota(db, org)
    else:
        _check_staff_seat_quota(db, org)

    display_name = final_email.split("@")[0]
    member_payload = {
        "org_id": inv["org_id"],
        "batch_id": inv.get("batch_id"),
        "user_id": user.user_id,
        "email": final_email,
        "display_name": display_name,
        "role": role_to_assign,
        "status": "active",
        "joined_at": datetime.now(timezone.utc).isoformat(),
    }

    mem_res = (
        db.table("org_members")
        .upsert(member_payload, on_conflict="org_id,email")
        .execute()
    )
    membership = mem_res.data[0] if mem_res.data else member_payload

    db.table("invitations").update({"status": "accepted"}).eq("id", inv["id"]).execute()

    batch = None
    if inv.get("batch_id"):
        b_res = db.table("batches").select("*").eq("id", inv["batch_id"]).limit(1).execute()
        batch = b_res.data[0] if b_res.data else None

    return {
        "status": "accepted",
        "organization": org,
        "batch": batch,
        "membership": membership,
    }


@router.get("/submissions")
async def list_org_submissions(
    module: Optional[str] = Query(default=None),
    review_status: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=300),
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = org["id"]

    _, batches_map = _get_org_batches_map(db, oid)
    students = _get_org_students(db, oid)
    by_uid = {str(s["user_id"]): s for s in students if s.get("user_id")}
    by_email = {_norm_email(s.get("email")): s for s in students if s.get("email")}

    mod_filter = (module or "").strip().lower()
    status_filter = (review_status or "").strip().lower()

    items: List[Dict[str, Any]] = []
    if not mod_filter or mod_filter in ("all", "writing"):
        writings = _fetch_rows_for_students(db, "writing_submissions", "*", students, limit=limit, org_id=oid, enterprise_only=True)
        for w in writings:
            items.append(_build_unified_submission("writing_submissions", w, _match_student(w, by_uid, by_email), batches_map))

    if not mod_filter or mod_filter in ("all", "speaking"):
        speakings = _fetch_rows_for_students(db, "speaking_submissions", "*", students, limit=limit, org_id=oid, enterprise_only=True)
        for sp in speakings:
            items.append(_build_unified_submission("speaking_submissions", sp, _match_student(sp, by_uid, by_email), batches_map))

    if not mod_filter or mod_filter in ("all", "listening", "reading", "writing", "speaking"):
        exams = _fetch_rows_for_students(db, "exam_attempts", "*", students, limit=limit, org_id=oid, enterprise_only=True)
        for ex in exams:
            ex_mod = _submission_module("exam_attempts", ex)
            if mod_filter and mod_filter != "all" and ex_mod != mod_filter:
                continue
            items.append(_build_unified_submission("exam_attempts", ex, _match_student(ex, by_uid, by_email), batches_map))

    if status_filter and status_filter != "all":
        items = [it for it in items if (it.get("review_status") or "ai_graded").lower() == status_filter]

    items.sort(key=lambda x: str(x.get("created_at") or ""), reverse=True)
    return {"submissions": items[:limit], "total": len(items)}


@router.post("/reviews")
async def submit_org_teacher_review(
    req: SubmitReviewRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = org["id"]

    students = _get_org_students(db, oid)
    by_uid = {str(s["user_id"]): s for s in students if s.get("user_id")}
    by_email = {_norm_email(s.get("email")): s for s in students if s.get("email")}

    row_res = (
        db.table(req.submission_table)
        .select("*")
        .eq("id", req.submission_id)
        .limit(1)
        .execute()
    )
    if not row_res.data:
        raise HTTPException(status_code=404, detail="Submission not found.")
    row = row_res.data[0]

    owner_student = _match_student(row, by_uid, by_email)
    if (
        not owner_student
        or str(row.get("org_id") or "") != str(oid)
        or str(row.get("workspace_scope") or "personal") != "enterprise"
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Submission does not belong to an enterprise submission in your organization.",
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    update_payload = {
        "teacher_override_band": round(float(req.teacher_override_band), 1),
        "teacher_feedback": req.teacher_feedback.strip(),
        "reviewed_by_email": _norm_email(user.email),
        "reviewed_at": now_iso,
        "review_status": "teacher_verified",
    }

    upd_res = (
        db.table(req.submission_table)
        .update(update_payload)
        .eq("id", req.submission_id)
        .execute()
    )
    updated_row = upd_res.data[0] if upd_res.data else {**row, **update_payload}

    _create_student_notification(
        db,
        user_id=owner_student.get("user_id") or row.get("user_id"),
        user_email=owner_student.get("email") or row.get("user_email") or "",
        org_id=oid,
        notif_type="teacher_review",
        title=f"Instructor Verified Band {round(float(req.teacher_override_band), 1):.1f}",
        message=(
            f"{org['name']} instructor reviewed '{_submission_title(req.submission_table, updated_row)}'"
            + (f": {req.teacher_feedback.strip()[:140]}" if req.teacher_feedback.strip() else ".")
        ),
        metadata={
            "submission_table": req.submission_table,
            "submission_id": req.submission_id,
            "teacher_override_band": round(float(req.teacher_override_band), 1),
        },
    )

    _, batches_map = _get_org_batches_map(db, oid)
    return {
        "status": "reviewed",
        "submission": _build_unified_submission(req.submission_table, updated_row, owner_student, batches_map),
    }


@router.get("/student-feedback")
async def get_my_verified_teacher_feedback(user: AuthUser = Depends(get_current_user)):
    """Return teacher-verified reviews & band overrides for the signed-in student."""
    db = get_supabase()
    student_stub = [{"id": "self", "user_id": user.user_id, "email": user.email}]

    feedback_items: List[Dict[str, Any]] = []
    for tbl, band_col in (
        ("writing_submissions", "overall_band"),
        ("speaking_submissions", "overall_band"),
        ("exam_attempts", "band_score"),
    ):
        rows = _fetch_rows_for_students(db, tbl, "*", student_stub, limit=100)
        for r in rows:
            is_verified = (
                r.get("review_status") == "teacher_verified"
                or r.get("teacher_override_band") is not None
                or bool(r.get("teacher_feedback"))
            )
            if not is_verified:
                continue
            feedback_items.append({
                "id": f"{tbl}:{r['id']}",
                "submission_table": tbl,
                "submission_id": str(r["id"]),
                "module": _submission_module(tbl, r),
                "test_title": _submission_title(tbl, r),
                "ai_band": _safe_float(r.get(band_col)),
                "teacher_override_band": _safe_float(r.get("teacher_override_band")),
                "teacher_feedback": r.get("teacher_feedback") or "",
                "reviewed_by_email": r.get("reviewed_by_email") or "",
                "reviewed_at": r.get("reviewed_at") or r.get("created_at"),
                "created_at": r.get("created_at"),
            })

    feedback_items.sort(key=lambda x: str(x.get("reviewed_at") or x.get("created_at") or ""), reverse=True)
    return {"feedback": feedback_items}


@router.get("/my-workspaces")
async def get_my_joined_workspaces(user: AuthUser = Depends(get_current_user)):
    """Return active organizations the authenticated student/user belongs to."""
    db = get_supabase()
    rows_by_id: Dict[str, Dict[str, Any]] = {}

    r_uid = (
        db.table("org_members")
        .select("*")
        .eq("user_id", user.user_id)
        .eq("status", "active")
        .order("joined_at", desc=True)
        .execute()
    )
    for m in (r_uid.data or []):
        rows_by_id[str(m["id"])] = m

    if _is_valid_email(user.email):
        r_em = (
            db.table("org_members")
            .select("*")
            .ilike("email", _norm_email(user.email))
            .eq("status", "active")
            .order("joined_at", desc=True)
            .execute()
        )
        for m in (r_em.data or []):
            rows_by_id[str(m["id"])] = m
            if not m.get("user_id"):
                try:
                    db.table("org_members").update({"user_id": user.user_id}).eq("id", m["id"]).execute()
                except Exception:
                    pass

    memberships = list(rows_by_id.values())
    if not memberships:
        return {"workspaces": []}

    org_ids = sorted({m["org_id"] for m in memberships if m.get("org_id")})
    batch_ids = sorted({m["batch_id"] for m in memberships if m.get("batch_id")})

    orgs_map: Dict[str, Dict[str, Any]] = {}
    if org_ids:
        orgs_res = db.table("organizations").select("id, name, slug").in_("id", org_ids).execute()
        orgs_map = {o["id"]: o for o in (orgs_res.data or [])}

    batches_map: Dict[str, Dict[str, Any]] = {}
    if batch_ids:
        b_res = db.table("batches").select("id, name").in_("id", batch_ids).execute()
        batches_map = {b["id"]: b for b in (b_res.data or [])}

    seen_org_ids: set[str] = set()
    workspaces: List[Dict[str, Any]] = []
    for m in memberships:
        oid = str(m["org_id"])
        if oid in seen_org_ids:
            continue
        seen_org_ids.add(oid)
        org_info = orgs_map.get(oid, {})
        workspaces.append({
            "org_id": oid,
            "org_name": org_info.get("name") or "Coaching Workspace",
            "org_slug": org_info.get("slug") or "",
            "batch_id": m.get("batch_id"),
            "batch_name": batches_map.get(m.get("batch_id") or "", {}).get("name"),
            "role": m.get("role") or "student",
            "joined_at": m.get("joined_at"),
        })

    return {"workspaces": workspaces}


@router.post("/join-code/regenerate")
async def regenerate_org_join_code(
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id, owner_only=True)
    new_code = generate_join_code()
    upd = (
        db.table("organizations")
        .update({"join_code": new_code})
        .eq("id", org["id"])
        .execute()
    )
    updated_org = upd.data[0] if upd.data else {**org, "join_code": new_code}
    return {"join_code": updated_org.get("join_code") or new_code, "organization": updated_org}


@router.post("/join-requests")
async def create_org_join_request(
    req: CreateJoinRequestBody,
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    clean_code = req.code.strip().upper()
    org_res = (
        db.table("organizations")
        .select("*")
        .ilike("join_code", clean_code)
        .limit(1)
        .execute()
    )
    if not org_res.data:
        raise HTTPException(status_code=404, detail="Invalid coaching join code. Please verify with your institute.")
    org = org_res.data[0]
    _ensure_org_not_suspended(org)
    _check_student_seat_quota(db, org)
    oid = org["id"]

    clean_email = _norm_email(user.email) or f"{user.user_id[:8]}@student.local"
    display_name = clean_email.split("@")[0]

    # Check if already an active member
    existing_mem = (
        db.table("org_members")
        .select("id, status")
        .eq("org_id", oid)
        .or_(f"user_id.eq.{user.user_id},email.ilike.{clean_email}")
        .eq("status", "active")
        .limit(1)
        .execute()
    )
    if existing_mem.data:
        raise HTTPException(status_code=409, detail=f"You are already a member of {org['name']}.")

    # Check if pending request already exists
    existing_req = (
        db.table("org_join_requests")
        .select("id")
        .eq("org_id", oid)
        .eq("user_id", user.user_id)
        .eq("status", "pending")
        .limit(1)
        .execute()
    )
    if existing_req.data:
        raise HTTPException(
            status_code=409,
            detail=f"You already have a pending join request for {org['name']}.",
        )

    ins = (
        db.table("org_join_requests")
        .insert({
            "org_id": oid,
            "user_id": user.user_id,
            "user_email": clean_email,
            "student_name": display_name,
            "code_used": clean_code,
            "student_note": req.note.strip(),
            "status": "pending",
        })
        .execute()
    )
    if not ins.data:
        raise HTTPException(status_code=500, detail="Failed to submit join request.")

    return {
        "status": "pending",
        "organization": {"id": oid, "name": org["name"]},
        "request": ins.data[0],
    }


@router.get("/join-requests")
async def list_org_join_requests(
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = org["id"]
    _, batches_map = _get_org_batches_map(db, oid)

    res = (
        db.table("org_join_requests")
        .select("*")
        .eq("org_id", oid)
        .order("created_at", desc=True)
        .execute()
    )
    rows = res.data or []
    rows.sort(key=lambda r: (0 if r.get("status") == "pending" else 1, -(_parse_iso_dt(r.get("created_at")) or datetime.min.replace(tzinfo=timezone.utc)).timestamp()))

    enriched = [
        {
            **r,
            "batch_name": batches_map.get(r.get("batch_id") or "", {}).get("name"),
        }
        for r in rows
    ]
    return {"requests": enriched}


@router.post("/join-requests/{request_id}/decision")
async def decide_org_join_request(
    request_id: str,
    req: JoinRequestDecisionBody,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = org["id"]
    if req.decision == "accept":
        _check_student_seat_quota(db, org)

    jr_res = (
        db.table("org_join_requests")
        .select("*")
        .eq("id", request_id)
        .eq("org_id", oid)
        .limit(1)
        .execute()
    )
    if not jr_res.data:
        raise HTTPException(status_code=404, detail="Join request not found in this organization.")
    jr = jr_res.data[0]
    if jr.get("status") != "pending":
        raise HTTPException(status_code=400, detail=f"Request is already {jr.get('status')}.")

    now_iso = datetime.now(timezone.utc).isoformat()
    reviewer_email = _norm_email(user.email)
    reviewer_note = req.reviewer_note.strip()

    if req.decision == "accept":
        batch_name: Optional[str] = None
        if req.batch_id:
            b_res = (
                db.table("batches")
                .select("id, name")
                .eq("id", req.batch_id)
                .eq("org_id", oid)
                .limit(1)
                .execute()
            )
            if not b_res.data:
                raise HTTPException(status_code=404, detail="Selected batch does not belong to this organization.")
            batch_name = b_res.data[0]["name"]

        clean_student_email = _norm_email(jr.get("user_email"))
        display_name = jr.get("student_name") or clean_student_email.split("@")[0]

        db.table("org_members").upsert(
            {
                "org_id": oid,
                "batch_id": req.batch_id,
                "user_id": jr.get("user_id"),
                "email": clean_student_email,
                "display_name": display_name,
                "role": "student",
                "status": "active",
                "joined_at": now_iso,
            },
            on_conflict="org_id,email",
        ).execute()

        upd = (
            db.table("org_join_requests")
            .update({
                "status": "accepted",
                "batch_id": req.batch_id,
                "reviewer_note": reviewer_note or None,
                "reviewed_by_email": reviewer_email,
                "reviewed_at": now_iso,
            })
            .eq("id", request_id)
            .execute()
        )
        updated_jr = upd.data[0] if upd.data else {**jr, "status": "accepted"}

        _create_student_notification(
            db,
            user_id=jr.get("user_id"),
            user_email=clean_student_email,
            org_id=oid,
            notif_type="join_request_accepted",
            title=f"Approved by {org['name']}",
            message=(
                f"Your join request for {org['name']}"
                + (f" ({batch_name})" if batch_name else "")
                + " was approved! Switch to this workspace in the sidebar to sync attempts."
            ),
            metadata={"org_id": oid, "org_name": org["name"], "batch_id": req.batch_id, "batch_name": batch_name},
        )
        return {"status": "accepted", "request": updated_jr}

    # Decline path
    upd = (
        db.table("org_join_requests")
        .update({
            "status": "declined",
            "reviewer_note": reviewer_note or None,
            "reviewed_by_email": reviewer_email,
            "reviewed_at": now_iso,
        })
        .eq("id", request_id)
        .execute()
    )
    updated_jr = upd.data[0] if upd.data else {**jr, "status": "declined"}

    _create_student_notification(
        db,
        user_id=jr.get("user_id"),
        user_email=_norm_email(jr.get("user_email")),
        org_id=oid,
        notif_type="join_request_declined",
        title=f"Request Declined by {org['name']}",
        message=(
            f"Your request to join {org['name']} was declined."
            + (f" Note: {reviewer_note}" if reviewer_note else "")
        ),
        metadata={"org_id": oid, "org_name": org["name"], "reviewer_note": reviewer_note},
    )
    return {"status": "declined", "request": updated_jr}


@router.get("/notifications")
async def get_student_notifications(user: AuthUser = Depends(get_current_user)):
    db = get_supabase()
    by_id: Dict[str, Dict[str, Any]] = {}

    r_uid = (
        db.table("student_notifications")
        .select("*")
        .eq("user_id", user.user_id)
        .order("created_at", desc=True)
        .limit(50)
        .execute()
    )
    for n in (r_uid.data or []):
        by_id[str(n["id"])] = n

    if _is_valid_email(user.email):
        r_em = (
            db.table("student_notifications")
            .select("*")
            .ilike("user_email", _norm_email(user.email))
            .order("created_at", desc=True)
            .limit(50)
            .execute()
        )
        for n in (r_em.data or []):
            by_id[str(n["id"])] = n
            if not n.get("user_id"):
                try:
                    db.table("student_notifications").update({"user_id": user.user_id}).eq("id", n["id"]).execute()
                    n["user_id"] = user.user_id
                except Exception:
                    pass

    items = list(by_id.values())
    items.sort(key=lambda x: str(x.get("created_at") or ""), reverse=True)
    unread_count = sum(1 for n in items if not n.get("is_read"))
    return {"notifications": items[:50], "unread_count": unread_count}


@router.post("/notifications/mark-read")
async def mark_student_notifications_read(
    req: MarkNotificationsReadBody,
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    if req.mark_all:
        db.table("student_notifications").update({"is_read": True}).eq("user_id", user.user_id).eq("is_read", False).execute()
        if _is_valid_email(user.email):
            db.table("student_notifications").update({"is_read": True}).ilike("user_email", _norm_email(user.email)).eq("is_read", False).execute()
        return {"status": "ok", "marked_all": True}

    if req.notification_id:
        db.table("student_notifications").update({"is_read": True}).eq("id", req.notification_id).eq("user_id", user.user_id).execute()
        if _is_valid_email(user.email):
            db.table("student_notifications").update({"is_read": True}).eq("id", req.notification_id).ilike("user_email", _norm_email(user.email)).execute()
        return {"status": "ok", "notification_id": req.notification_id}

    return {"status": "noop"}


@router.get("/my-provisioning-requests")
async def get_my_provisioning_requests(user: AuthUser = Depends(get_current_user)):
    clean = _norm_email(user.email)
    if not _is_valid_email(clean):
        return {"requests": []}
    db = get_supabase()
    res = (
        db.table("org_provisioning_requests")
        .select("*")
        .ilike("owner_email", clean)
        .order("created_at", desc=True)
        .limit(10)
        .execute()
    )
    return {"requests": res.data or []}


@router.get("/team")
async def list_org_team(
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    member, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id)
    oid = org["id"]

    members_res = (
        db.table("org_members")
        .select("*")
        .eq("org_id", oid)
        .in_("role", list(STAFF_ROLES))
        .eq("status", "active")
        .order("joined_at", desc=False)
        .execute()
    )
    staff_members = members_res.data or []

    now_utc = datetime.now(timezone.utc)
    inv_res = (
        db.table("invitations")
        .select("*")
        .eq("org_id", oid)
        .in_("role", list(STAFF_ROLES))
        .eq("status", "pending")
        .order("created_at", desc=True)
        .execute()
    )
    pending_staff_invites = [
        {**inv, "invite_url": build_invite_url(inv["token"])}
        for inv in (inv_res.data or [])
        if (exp := _parse_iso_dt(inv.get("expires_at"))) is None or exp > now_utc
    ]

    return {
        "organization": org,
        "membership_role": member.get("role") or "teacher",
        "staff": staff_members,
        "pending_invites": pending_staff_invites,
        "staff_used": len(staff_members),
        "max_staff": int(org.get("max_staff") or 5),
    }


@router.post("/team/invite")
async def invite_org_team_member(
    req: InviteTeamMemberRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id, owner_only=True)
    oid = org["id"]

    clean_email = _norm_email(req.email)
    if not _is_valid_email(clean_email):
        raise HTTPException(status_code=400, detail="Enter a valid Gmail address.")

    # Check if already active staff (allow role upgrade without blocking on quota)
    existing = (
        db.table("org_members")
        .select("*")
        .eq("org_id", oid)
        .ilike("email", clean_email)
        .limit(1)
        .execute()
    )
    already_active_staff = bool(
        existing.data
        and existing.data[0].get("status") == "active"
        and existing.data[0].get("role") in STAFF_ROLES
    )
    if not already_active_staff:
        _check_staff_seat_quota(db, org)

    now_iso = datetime.now(timezone.utc).isoformat()
    member_res = db.table("org_members").upsert(
        {
            "org_id": oid,
            "batch_id": None,
            "email": clean_email,
            "display_name": clean_email.split("@")[0],
            "role": req.role,
            "status": "active",
            "joined_at": now_iso,
        },
        on_conflict="org_id,email",
    ).execute()
    member_row = member_res.data[0] if member_res.data else None

    token = secrets.token_urlsafe(24)
    expires_at = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
    db.table("invitations").insert({
        "org_id": oid,
        "batch_id": None,
        "invited_email": clean_email,
        "role": req.role,
        "token": token,
        "invited_by_user_id": user.user_id,
        "invited_by_email": _norm_email(user.email),
        "status": "pending",
        "expires_at": expires_at,
    }).execute()

    role_label = "Business Partner / Co-Owner" if req.role == "owner" else "Teacher / Instructor"
    email_res = await send_provisioning_approved_email(
        recipient_email=clean_email,
        org_name=org["name"],
        recipient_name=clean_email.split("@")[0],
        role_label=role_label,
        join_code=org.get("join_code") or "",
        max_students=int(org.get("max_students") or 50),
        max_staff=int(org.get("max_staff") or 5),
        monthly_ai_credits=int(org.get("monthly_ai_credits") or 1000),
    )

    _create_student_notification(
        db,
        user_id=None,
        user_email=clean_email,
        org_id=oid,
        notif_type="org_invite",
        title=f"Added to {org['name']} ({role_label})",
        message=f"You have been granted {role_label} access to {org['name']}. Visit /org-space with this Gmail.",
        metadata={"org_id": oid, "role": req.role},
    )

    return {
        "status": "invited",
        "member": member_row,
        "invite_url": build_invite_url(token),
        "email_sent": email_res.get("email_sent", False),
        "email_error": email_res.get("email_error"),
    }


@router.patch("/team/{member_id}")
async def update_org_team_member(
    member_id: str,
    req: UpdateTeamMemberRequest,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id, owner_only=True)
    oid = org["id"]

    m_res = db.table("org_members").select("*").eq("id", member_id).eq("org_id", oid).limit(1).execute()
    if not m_res.data:
        raise HTTPException(status_code=404, detail="Team member not found.")
    target = m_res.data[0]

    if target.get("role") == "owner" and req.role != "owner":
        owners = (
            db.table("org_members")
            .select("id")
            .eq("org_id", oid)
            .eq("role", "owner")
            .eq("status", "active")
            .execute()
            .data
        ) or []
        if len(owners) <= 1:
            raise HTTPException(status_code=400, detail="Cannot demote the last active Owner.")

    upd = db.table("org_members").update({"role": req.role}).eq("id", member_id).execute()
    return {"member": upd.data[0] if upd.data else {**target, "role": req.role}}


@router.delete("/team/{member_id}")
async def revoke_org_team_member(
    member_id: str,
    org_id: Optional[str] = Query(default=None),
    x_org_id: Optional[str] = Header(default=None),
    user: AuthUser = Depends(get_current_user),
):
    db = get_supabase()
    _, org, _ = _require_staff_org(db, user, org_id=org_id, x_org_id=x_org_id, owner_only=True)
    oid = org["id"]

    m_res = db.table("org_members").select("*").eq("id", member_id).eq("org_id", oid).limit(1).execute()
    if not m_res.data:
        raise HTTPException(status_code=404, detail="Team member not found.")
    target = m_res.data[0]

    if target.get("role") == "owner":
        owners = (
            db.table("org_members")
            .select("id")
            .eq("org_id", oid)
            .eq("role", "owner")
            .eq("status", "active")
            .execute()
            .data
        ) or []
        if len(owners) <= 1:
            raise HTTPException(status_code=400, detail="Cannot remove the last active Owner.")

    db.table("org_members").update({"status": "revoked"}).eq("id", member_id).execute()
    return {"status": "revoked"}
