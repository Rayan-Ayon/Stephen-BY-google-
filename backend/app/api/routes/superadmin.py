"""Tier-1 Enterprise Orchestration (/api/superadmin/*) and Public Workspace Provisioning (/api/public/*)."""

from __future__ import annotations

import logging
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.core.auth import AuthUser, get_current_user
from app.core.rate_limit import rate_limit_public
from app.services.email_service import (
    send_provisioning_approved_email,
    send_provisioning_declined_email,
    send_sub_admin_added_email,
)
from app.services.org_quota_service import generate_join_code, log_platform_audit
from app.services.supabase_service import get_supabase

logger = logging.getLogger(__name__)

router = APIRouter(tags=["superadmin"])
public_router = APIRouter(tags=["public"])

EMAIL_REGEX = re.compile(r"^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$")


def _norm_email(email: Optional[str]) -> str:
    return (email or "").strip().lower()


def _is_valid_email(email: Optional[str]) -> bool:
    return bool(EMAIL_REGEX.match(_norm_email(email)))


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", (name or "").strip().lower()).strip("-") or "coaching-center"
    return f"{base[:40]}-{secrets.token_hex(3)}"


def _safe_float(value: Any) -> Optional[float]:
    if value is None or isinstance(value, bool):
        return None
    try:
        n = float(value)
        return n if n == n else None
    except (TypeError, ValueError):
        return None


def _get_env_admin_emails() -> Tuple[Optional[str], List[str]]:
    root = _norm_email(os.getenv("ROOT_SUPER_ADMIN_EMAIL"))
    extra_raw = os.getenv("SUPER_ADMIN_EMAILS") or ""
    extras = [_norm_email(e) for e in extra_raw.split(",") if _is_valid_email(e)]
    return (root if _is_valid_email(root) else None), extras


def _sync_env_admins(db: Any) -> None:
    root_email, extra_emails = _get_env_admin_emails()
    if root_email:
        try:
            existing = db.table("platform_admins").select("id, role, status").ilike("email", root_email).limit(1).execute()
            if not existing.data:
                db.table("platform_admins").insert({
                    "email": root_email,
                    "display_name": root_email.split("@")[0],
                    "role": "root_admin",
                    "status": "active",
                    "added_by_email": "system_env",
                }).execute()
            elif existing.data[0].get("role") != "root_admin" or existing.data[0].get("status") != "active":
                db.table("platform_admins").update({"role": "root_admin", "status": "active"}).eq(
                    "id", existing.data[0]["id"]
                ).execute()
        except Exception as exc:
            logger.warning(f"[SUPERADMIN] Failed syncing ROOT_SUPER_ADMIN_EMAIL: {exc}")

    for em in extra_emails:
        if root_email and em == root_email:
            continue
        try:
            existing = db.table("platform_admins").select("id").ilike("email", em).limit(1).execute()
            if not existing.data:
                db.table("platform_admins").insert({
                    "email": em,
                    "display_name": em.split("@")[0],
                    "role": "sub_admin",
                    "status": "active",
                    "added_by_email": "system_env",
                }).execute()
        except Exception:
            pass


def is_authorized_super_admin_email(db: Any, email: Optional[str]) -> Optional[Dict[str, Any]]:
    clean = _norm_email(email)
    if not _is_valid_email(clean):
        return None
    _sync_env_admins(db)
    res = (
        db.table("platform_admins")
        .select("*")
        .ilike("email", clean)
        .eq("status", "active")
        .limit(1)
        .execute()
    )
    if res.data:
        return res.data[0]
    root_email, _ = _get_env_admin_emails()
    if root_email and clean == root_email:
        return {"email": clean, "role": "root_admin", "status": "active", "display_name": clean.split("@")[0]}
    return None


def _require_super_admin(user: AuthUser = Depends(get_current_user)) -> Tuple[AuthUser, Dict[str, Any]]:
    db = get_supabase()
    clean_email = _norm_email(user.email)
    admin_row = is_authorized_super_admin_email(db, clean_email)
    if not admin_row:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access Denied — {user.email or 'this account'} is not an authorized Platform Admin.",
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    if admin_row.get("id"):
        try:
            db.table("platform_admins").update({
                "user_id": user.user_id,
                "last_login_at": now_iso,
            }).eq("id", admin_row["id"]).execute()
            admin_row["user_id"] = user.user_id
            admin_row["last_login_at"] = now_iso
        except Exception:
            pass
    return user, admin_row


def _require_root_admin(ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin)) -> Tuple[AuthUser, Dict[str, Any]]:
    user, admin_row = ctx
    root_email, _ = _get_env_admin_emails()
    is_root = admin_row.get("role") == "root_admin" or (root_email and _norm_email(user.email) == root_email)
    if not is_root:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the Main Root Super Admin can manage platform administrator accounts.",
        )
    return user, admin_row


# ─── Schemas ────────────────────────────────────────────────────────────────


class PublicWorkspaceRequestBody(BaseModel):
    institute_name: str = Field(..., min_length=2, max_length=120)
    city_branch: Optional[str] = Field(default=None, max_length=120)
    owner_name: str = Field(..., min_length=2, max_length=120)
    owner_email: str = Field(..., min_length=5, max_length=180)
    contact_phone: Optional[str] = Field(default=None, max_length=40)
    requested_seats: int = Field(default=50, ge=5, le=10000)
    requested_plan: Literal["starter", "growth", "enterprise"] = "growth"
    partner_emails: List[str] = Field(default_factory=list)
    request_note: str = Field(default="", max_length=2000)


class RequestDecisionBody(BaseModel):
    decision: Literal["approve", "decline"]
    max_students: int = Field(default=50, ge=5, le=10000)
    max_staff: int = Field(default=5, ge=1, le=500)
    monthly_ai_credits: int = Field(default=1000, ge=50, le=1000000)
    plan_tier: Literal["starter", "growth", "enterprise"] = "growth"
    initial_batch_name: str = Field(default="Batch A", min_length=1, max_length=80)
    reviewer_note: str = Field(default="", max_length=1000)


class CreateOrgManualBody(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    city_branch: Optional[str] = Field(default=None, max_length=120)
    owner_email: str = Field(..., min_length=5, max_length=180)
    owner_name: Optional[str] = Field(default=None, max_length=120)
    contact_phone: Optional[str] = Field(default=None, max_length=40)
    partner_emails: List[str] = Field(default_factory=list)
    plan_tier: Literal["starter", "growth", "enterprise"] = "growth"
    max_students: int = Field(default=50, ge=5, le=10000)
    max_staff: int = Field(default=5, ge=1, le=500)
    monthly_ai_credits: int = Field(default=1000, ge=50, le=1000000)
    initial_batch_name: str = Field(default="Batch A", min_length=1, max_length=80)


class UpdateOrgBody(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    city_branch: Optional[str] = Field(default=None, max_length=120)
    plan_tier: Optional[Literal["starter", "growth", "enterprise"]] = None
    max_students: Optional[int] = Field(default=None, ge=5, le=10000)
    max_staff: Optional[int] = Field(default=None, ge=1, le=500)
    monthly_ai_credits: Optional[int] = Field(default=None, ge=50, le=1000000)
    reset_ai_credits: bool = False
    status: Optional[Literal["active", "suspended"]] = None
    suspended_reason: Optional[str] = Field(default=None, max_length=500)
    regenerate_join_code: bool = False


class ManageOrgStaffBody(BaseModel):
    action: Literal["add", "revoke"]
    email: Optional[str] = None
    role: Literal["owner", "teacher"] = "teacher"
    member_id: Optional[str] = None


class AssignStudentOrgBody(BaseModel):
    email: str = Field(..., min_length=5, max_length=180)
    org_id: str
    batch_id: Optional[str] = None
    action: Literal["assign", "remove"] = "assign"


class AddSubAdminBody(BaseModel):
    email: str = Field(..., min_length=5, max_length=180)
    display_name: Optional[str] = Field(default=None, max_length=120)


class UpdateSubAdminBody(BaseModel):
    status: Literal["active", "revoked"]


class InspectStartBody(BaseModel):
    mode: Literal["read_only", "admin_override"] = "read_only"


# ─── Provisioning Core Helper ───────────────────────────────────────────────


async def _provision_organization_core(
    db: Any,
    *,
    institute_name: str,
    city_branch: Optional[str],
    owner_email: str,
    owner_name: Optional[str],
    contact_phone: Optional[str],
    partner_emails: List[str],
    plan_tier: str,
    max_students: int,
    max_staff: int,
    monthly_ai_credits: int,
    initial_batch_name: str,
    actor_email: str,
    actor_role: str,
) -> Dict[str, Any]:
    clean_owner = _norm_email(owner_email)
    join_code = generate_join_code()

    org_res = db.table("organizations").insert({
        "name": institute_name.strip(),
        "slug": _slugify(institute_name),
        "join_code": join_code,
        "owner_email": clean_owner,
        "status": "active",
        "plan_tier": plan_tier,
        "max_students": max_students,
        "max_staff": max_staff,
        "monthly_ai_credits": monthly_ai_credits,
        "used_ai_credits": 0,
        "city_branch": (city_branch or "").strip() or None,
        "contact_phone": (contact_phone or "").strip() or None,
        "provisioned_by_email": _norm_email(actor_email),
    }).execute()
    if not org_res.data:
        raise HTTPException(status_code=500, detail="Failed to create organization record.")
    org = org_res.data[0]
    oid = org["id"]

    batch_res = db.table("batches").insert({
        "org_id": oid,
        "name": (initial_batch_name or "Batch A").strip(),
        "target_band": 7.0,
    }).execute()
    batches = batch_res.data or []

    now_iso = datetime.now(timezone.utc).isoformat()
    db.table("org_members").upsert(
        {
            "org_id": oid,
            "batch_id": None,
            "email": clean_owner,
            "display_name": (owner_name or clean_owner.split("@")[0]).strip(),
            "role": "owner",
            "status": "active",
            "target_band": 7.0,
            "joined_at": now_iso,
        },
        on_conflict="org_id,email",
    ).execute()

    clean_partners: List[str] = []
    for raw_p in partner_emails:
        pe = _norm_email(raw_p)
        if _is_valid_email(pe) and pe != clean_owner and pe not in clean_partners:
            clean_partners.append(pe)

    for pe in clean_partners[: max(0, max_staff - 1)]:
        db.table("org_members").upsert(
            {
                "org_id": oid,
                "batch_id": None,
                "email": pe,
                "display_name": pe.split("@")[0],
                "role": "owner",
                "status": "active",
                "target_band": 7.0,
                "joined_at": now_iso,
            },
            on_conflict="org_id,email",
        ).execute()

    email_results: List[Dict[str, Any]] = []
    owner_mail = await send_provisioning_approved_email(
        recipient_email=clean_owner,
        org_name=org["name"],
        recipient_name=owner_name or clean_owner,
        role_label="Primary Institute Owner",
        join_code=join_code,
        max_students=max_students,
        max_staff=max_staff,
        monthly_ai_credits=monthly_ai_credits,
    )
    email_results.append({"email": clean_owner, **owner_mail})

    for pe in clean_partners[: max(0, max_staff - 1)]:
        p_mail = await send_provisioning_approved_email(
            recipient_email=pe,
            org_name=org["name"],
            recipient_name=pe.split("@")[0],
            role_label="Co-Owner / Business Partner",
            join_code=join_code,
            max_students=max_students,
            max_staff=max_staff,
            monthly_ai_credits=monthly_ai_credits,
        )
        email_results.append({"email": pe, **p_mail})

    log_platform_audit(
        db,
        actor_email=actor_email,
        actor_role=actor_role,
        action="org_provisioned",
        target_type="organization",
        target_id=oid,
        summary=f"Provisioned '{org['name']}' for {clean_owner} ({max_students} students, {max_staff} staff, {monthly_ai_credits} AI credits/mo).",
        metadata={"join_code": join_code, "plan_tier": plan_tier, "partners": clean_partners},
    )

    return {
        "organization": org,
        "batches": batches,
        "email_results": email_results,
    }


# ─── Public Provisioning Request Routes ─────────────────────────────────────


@public_router.post("/workspace-requests", dependencies=[Depends(rate_limit_public("public_workspace_request", limit=5, window_seconds=3600))])
async def submit_public_workspace_request(req: PublicWorkspaceRequestBody):
    clean_owner = _norm_email(req.owner_email)
    if not _is_valid_email(clean_owner):
        raise HTTPException(status_code=400, detail="Please enter a valid Owner Gmail address.")

    clean_partners: List[str] = []
    for raw in req.partner_emails:
        pe = _norm_email(raw)
        if not pe:
            continue
        if not _is_valid_email(pe):
            raise HTTPException(status_code=400, detail=f"Invalid partner email: {raw}")
        if pe != clean_owner and pe not in clean_partners:
            clean_partners.append(pe)

    db = get_supabase()
    clean_inst = req.institute_name.strip()

    existing_pending = (
        db.table("org_provisioning_requests")
        .select("id, institute_name")
        .ilike("owner_email", clean_owner)
        .eq("status", "pending")
        .execute()
    )
    for row in (existing_pending.data or []):
        if str(row.get("institute_name") or "").strip().lower() == clean_inst.lower():
            raise HTTPException(
                status_code=409,
                detail=f"A pending workspace request for '{clean_inst}' from {clean_owner} already exists.",
            )

    ins = (
        db.table("org_provisioning_requests")
        .insert({
            "institute_name": clean_inst,
            "city_branch": (req.city_branch or "").strip() or None,
            "owner_name": req.owner_name.strip(),
            "owner_email": clean_owner,
            "contact_phone": (req.contact_phone or "").strip() or None,
            "requested_seats": req.requested_seats,
            "requested_plan": req.requested_plan,
            "partner_emails": clean_partners,
            "request_note": req.request_note.strip(),
            "status": "pending",
        })
        .execute()
    )
    if not ins.data:
        raise HTTPException(status_code=500, detail="Failed to submit workspace request.")
    created = ins.data[0]

    return {
        "status": "pending",
        "reference_id": created["id"],
        "request": created,
        "message": "Your request has been sent to Platform Super Admin. Once approved, your Gmail will receive activation access to /org-space.",
    }


@public_router.get("/workspace-requests/status")
async def get_public_workspace_request_status(email: str = Query(..., min_length=5)):
    clean = _norm_email(email)
    if not _is_valid_email(clean):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")
    db = get_supabase()
    res = (
        db.table("org_provisioning_requests")
        .select("id, institute_name, city_branch, owner_email, requested_seats, requested_plan, status, reviewer_note, reviewed_at, created_at")
        .ilike("owner_email", clean)
        .order("created_at", desc=True)
        .limit(10)
        .execute()
    )
    return {"requests": res.data or []}


# ─── Super Admin Orchestration Routes ───────────────────────────────────────


@router.get("/me")
async def get_superadmin_me(ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin)):
    user, admin_row = ctx
    root_email, _ = _get_env_admin_emails()
    role = "root_admin" if (admin_row.get("role") == "root_admin" or (root_email and _norm_email(user.email) == root_email)) else "sub_admin"
    return {
        "email": _norm_email(user.email),
        "user_id": user.user_id,
        "display_name": admin_row.get("display_name") or _norm_email(user.email).split("@")[0],
        "role": role,
        "is_root_admin": role == "root_admin",
    }


@router.get("/overview")
async def get_superadmin_overview(ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin)):
    db = get_supabase()
    orgs = (db.table("organizations").select("*").execute().data) or []
    reqs = (db.table("org_provisioning_requests").select("id, status").execute().data) or []
    members = (db.table("org_members").select("id, org_id, user_id, email, role, status").eq("status", "active").execute().data) or []
    audits = (db.table("platform_audit_logs").select("*").order("created_at", desc=True).limit(10).execute().data) or []

    writing_cnt = (db.table("writing_submissions").select("id", count="exact").limit(1).execute().count) or 0
    speaking_cnt = (db.table("speaking_submissions").select("id", count="exact").limit(1).execute().count) or 0
    exam_cnt = (db.table("exam_attempts").select("id", count="exact").limit(1).execute().count) or 0
    part_cnt = (db.table("part_practice_attempts").select("id", count="exact").limit(1).execute().count) or 0

    active_orgs = sum(1 for o in orgs if (o.get("status") or "active") == "active")
    suspended_orgs = sum(1 for o in orgs if o.get("status") == "suspended")
    pending_requests = sum(1 for r in reqs if r.get("status") == "pending")

    total_allocated_seats = sum(int(o.get("max_students") or 0) for o in orgs)
    used_student_seats = sum(1 for m in members if m.get("role") == "student")
    distinct_emails = {_norm_email(m.get("email")) for m in members if m.get("email") and m.get("role") == "student"}

    total_allocated_credits = sum(int(o.get("monthly_ai_credits") or 0) for o in orgs)
    total_used_credits = sum(int(o.get("used_ai_credits") or 0) for o in orgs)

    return {
        "total_organizations": len(orgs),
        "active_organizations": active_orgs,
        "suspended_organizations": suspended_orgs,
        "pending_requests": pending_requests,
        "used_student_seats": used_student_seats,
        "total_allocated_seats": total_allocated_seats,
        "total_students_in_orgs": len(distinct_emails),
        "total_submissions": writing_cnt + speaking_cnt + exam_cnt + part_cnt,
        "breakdown_submissions": {
            "writing": writing_cnt,
            "speaking": speaking_cnt,
            "exams": exam_cnt,
            "part_practice": part_cnt,
        },
        "used_ai_credits": total_used_credits,
        "total_allocated_ai_credits": total_allocated_credits,
        "recent_audit_logs": audits,
    }


@router.get("/requests")
async def list_provisioning_requests(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin),
):
    db = get_supabase()
    q = db.table("org_provisioning_requests").select("*").order("created_at", desc=True)
    if status_filter and status_filter in ("pending", "approved", "declined"):
        q = q.eq("status", status_filter)
    res = q.execute()
    rows = res.data or []
    rows.sort(key=lambda r: (0 if r.get("status") == "pending" else 1, -datetime.fromisoformat(str(r.get("created_at") or "1970-01-01T00:00:00+00:00").replace("Z", "+00:00")).timestamp()))
    return {"requests": rows}


@router.post("/requests/{request_id}/decision")
async def decide_provisioning_request(
    request_id: str,
    req: RequestDecisionBody,
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin),
):
    user, admin_row = ctx
    db = get_supabase()

    r_res = (
        db.table("org_provisioning_requests")
        .select("*")
        .eq("id", request_id)
        .limit(1)
        .execute()
    )
    if not r_res.data:
        raise HTTPException(status_code=404, detail="Provisioning request not found.")
    req_row = r_res.data[0]
    if req_row.get("status") != "pending":
        raise HTTPException(status_code=400, detail=f"Request is already {req_row.get('status')}.")

    now_iso = datetime.now(timezone.utc).isoformat()
    actor_email = _norm_email(user.email)
    actor_role = admin_row.get("role") or "sub_admin"

    if req.decision == "approve":
        partner_list = req_row.get("partner_emails") if isinstance(req_row.get("partner_emails"), list) else []
        provisioned = await _provision_organization_core(
            db,
            institute_name=req_row["institute_name"],
            city_branch=req_row.get("city_branch"),
            owner_email=req_row["owner_email"],
            owner_name=req_row.get("owner_name"),
            contact_phone=req_row.get("contact_phone"),
            partner_emails=[str(x) for x in partner_list],
            plan_tier=req.plan_tier,
            max_students=req.max_students,
            max_staff=req.max_staff,
            monthly_ai_credits=req.monthly_ai_credits,
            initial_batch_name=req.initial_batch_name,
            actor_email=actor_email,
            actor_role=actor_role,
        )
        org = provisioned["organization"]

        upd = (
            db.table("org_provisioning_requests")
            .update({
                "status": "approved",
                "provisioned_org_id": org["id"],
                "reviewed_by_email": actor_email,
                "reviewer_note": req.reviewer_note.strip() or None,
                "reviewed_at": now_iso,
            })
            .eq("id", request_id)
            .execute()
        )
        log_platform_audit(
            db,
            actor_email=actor_email,
            actor_role=actor_role,
            action="request_approved",
            target_type="request",
            target_id=request_id,
            summary=f"Approved workspace request '{req_row['institute_name']}' for {req_row['owner_email']}.",
            metadata={"org_id": org["id"], "max_students": req.max_students, "monthly_ai_credits": req.monthly_ai_credits},
        )
        return {
            "status": "approved",
            "request": upd.data[0] if upd.data else {**req_row, "status": "approved"},
            "organization": org,
            "email_results": provisioned["email_results"],
        }

    # Decline path
    upd = (
        db.table("org_provisioning_requests")
        .update({
            "status": "declined",
            "reviewed_by_email": actor_email,
            "reviewer_note": req.reviewer_note.strip() or None,
            "reviewed_at": now_iso,
        })
        .eq("id", request_id)
        .execute()
    )
    email_res = await send_provisioning_declined_email(
        recipient_email=req_row["owner_email"],
        institute_name=req_row["institute_name"],
        reviewer_note=req.reviewer_note.strip() or None,
    )
    log_platform_audit(
        db,
        actor_email=actor_email,
        actor_role=actor_role,
        action="request_declined",
        target_type="request",
        target_id=request_id,
        summary=f"Declined workspace request '{req_row['institute_name']}' ({req_row['owner_email']}).",
        metadata={"reviewer_note": req.reviewer_note.strip()},
    )
    return {
        "status": "declined",
        "request": upd.data[0] if upd.data else {**req_row, "status": "declined"},
        "email_result": email_res,
    }


@router.get("/organizations")
async def list_all_organizations(ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin)):
    db = get_supabase()
    orgs = (db.table("organizations").select("*").order("created_at", desc=True).execute().data) or []
    members = (db.table("org_members").select("id, org_id, role, status").eq("status", "active").execute().data) or []
    batches = (db.table("batches").select("id, org_id").execute().data) or []

    # Aggregate enterprise submission counts per org
    sub_counts: Dict[str, int] = {}
    for tbl in ("writing_submissions", "speaking_submissions", "exam_attempts", "part_practice_attempts"):
        try:
            rows = (
                db.table(tbl)
                .select("org_id")
                .eq("workspace_scope", "enterprise")
                .not_.is_("org_id", "null")
                .execute()
                .data
            ) or []
            for r in rows:
                oid = str(r.get("org_id") or "")
                if oid:
                    sub_counts[oid] = sub_counts.get(oid, 0) + 1
        except Exception:
            pass

    students_per_org: Dict[str, int] = {}
    staff_per_org: Dict[str, int] = {}
    for m in members:
        oid = str(m.get("org_id") or "")
        if not oid:
            continue
        if m.get("role") in ("owner", "teacher"):
            staff_per_org[oid] = staff_per_org.get(oid, 0) + 1
        elif m.get("role") == "student":
            students_per_org[oid] = students_per_org.get(oid, 0) + 1

    batches_per_org: Dict[str, int] = {}
    for b in batches:
        oid = str(b.get("org_id") or "")
        if oid:
            batches_per_org[oid] = batches_per_org.get(oid, 0) + 1

    enriched = []
    for o in orgs:
        oid = str(o["id"])
        enriched.append({
            **o,
            "student_count": students_per_org.get(oid, 0),
            "staff_count": staff_per_org.get(oid, 0),
            "batch_count": batches_per_org.get(oid, 0),
            "submission_count": sub_counts.get(oid, 0),
        })

    return {"organizations": enriched}


@router.post("/organizations")
async def create_organization_manual(
    req: CreateOrgManualBody,
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin),
):
    user, admin_row = ctx
    if not _is_valid_email(req.owner_email):
        raise HTTPException(status_code=400, detail="Enter a valid Owner Gmail address.")
    for pe in req.partner_emails:
        if pe.strip() and not _is_valid_email(pe):
            raise HTTPException(status_code=400, detail=f"Invalid partner email: {pe}")

    db = get_supabase()
    provisioned = await _provision_organization_core(
        db,
        institute_name=req.name,
        city_branch=req.city_branch,
        owner_email=req.owner_email,
        owner_name=req.owner_name,
        contact_phone=req.contact_phone,
        partner_emails=req.partner_emails,
        plan_tier=req.plan_tier,
        max_students=req.max_students,
        max_staff=req.max_staff,
        monthly_ai_credits=req.monthly_ai_credits,
        initial_batch_name=req.initial_batch_name,
        actor_email=_norm_email(user.email),
        actor_role=admin_row.get("role") or "sub_admin",
    )
    return {"status": "created", **provisioned}


@router.patch("/organizations/{org_id}")
async def update_organization_admin(
    org_id: str,
    req: UpdateOrgBody,
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin),
):
    user, admin_row = ctx
    db = get_supabase()
    actor_email = _norm_email(user.email)
    actor_role = admin_row.get("role") or "sub_admin"

    cur_res = db.table("organizations").select("*").eq("id", org_id).limit(1).execute()
    if not cur_res.data:
        raise HTTPException(status_code=404, detail="Organization not found.")
    current = cur_res.data[0]

    updates: Dict[str, Any] = {}
    if req.name is not None:
        updates["name"] = req.name.strip()
    if req.city_branch is not None:
        updates["city_branch"] = req.city_branch.strip() or None
    if req.plan_tier is not None:
        updates["plan_tier"] = req.plan_tier
    if req.max_students is not None:
        updates["max_students"] = req.max_students
    if req.max_staff is not None:
        updates["max_staff"] = req.max_staff
    if req.monthly_ai_credits is not None:
        updates["monthly_ai_credits"] = req.monthly_ai_credits
    if req.reset_ai_credits:
        updates["used_ai_credits"] = 0
    if req.regenerate_join_code:
        updates["join_code"] = generate_join_code()
    if req.status is not None:
        updates["status"] = req.status
        if req.status == "suspended":
            updates["suspended_reason"] = (req.suspended_reason or "Suspended by Platform Super Admin").strip()
        else:
            updates["suspended_reason"] = None
    elif req.suspended_reason is not None:
        updates["suspended_reason"] = req.suspended_reason.strip() or None

    if not updates:
        return {"organization": current}

    upd = db.table("organizations").update(updates).eq("id", org_id).execute()
    updated_org = upd.data[0] if upd.data else {**current, **updates}

    if req.status == "suspended" and current.get("status") != "suspended":
        action = "org_suspended"
        summary = f"Suspended organization '{updated_org['name']}'. Reason: {updated_org.get('suspended_reason')}"
    elif req.status == "active" and current.get("status") == "suspended":
        action = "org_reactivated"
        summary = f"Reactivated organization '{updated_org['name']}'."
    else:
        action = "org_quota_updated"
        summary = f"Updated settings/quotas for '{updated_org['name']}'."

    log_platform_audit(
        db,
        actor_email=actor_email,
        actor_role=actor_role,
        action=action,
        target_type="organization",
        target_id=org_id,
        summary=summary,
        metadata={"updates": updates},
    )
    return {"organization": updated_org}


@router.get("/organizations/{org_id}/details")
async def get_organization_details_admin(
    org_id: str,
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin),
):
    db = get_supabase()
    org_res = db.table("organizations").select("*").eq("id", org_id).limit(1).execute()
    if not org_res.data:
        raise HTTPException(status_code=404, detail="Organization not found.")
    org = org_res.data[0]

    batches = (db.table("batches").select("*").eq("org_id", org_id).order("created_at", desc=False).execute().data) or []
    members = (db.table("org_members").select("*").eq("org_id", org_id).order("joined_at", desc=True).execute().data) or []
    invites = (db.table("invitations").select("*").eq("org_id", org_id).eq("status", "pending").order("created_at", desc=True).execute().data) or []

    batches_map = {b["id"]: b["name"] for b in batches}
    staff = [m for m in members if m.get("role") in ("owner", "teacher") and m.get("status") == "active"]
    students = [
        {**m, "batch_name": batches_map.get(m.get("batch_id") or "", "Unassigned")}
        for m in members
        if m.get("role") == "student" and m.get("status") == "active"
    ]

    recent_subs: List[Dict[str, Any]] = []
    for tbl, band_col, mod_default in (
        ("writing_submissions", "overall_band", "writing"),
        ("speaking_submissions", "overall_band", "speaking"),
        ("exam_attempts", "band_score", "reading"),
    ):
        try:
            rows = (
                db.table(tbl)
                .select("*")
                .eq("org_id", org_id)
                .eq("workspace_scope", "enterprise")
                .order("created_at", desc=True)
                .limit(15)
                .execute()
                .data
            ) or []
            for r in rows:
                recent_subs.append({
                    "id": str(r["id"]),
                    "table": tbl,
                    "module": r.get("module") or mod_default,
                    "user_email": r.get("user_email") or "",
                    "band": _safe_float(r.get("teacher_override_band")) or _safe_float(r.get(band_col)),
                    "created_at": r.get("created_at"),
                })
        except Exception:
            pass
    recent_subs.sort(key=lambda x: str(x.get("created_at") or ""), reverse=True)

    return {
        "organization": org,
        "batches": batches,
        "staff": staff,
        "students": students,
        "pending_invitations": invites,
        "recent_submissions": recent_subs[:20],
    }


def _parse_dt(value: Any) -> Optional[datetime]:
    if not value:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except Exception:
        return None


@router.post("/organizations/{org_id}/inspect-start")
async def log_superadmin_inspect_start(
    org_id: str,
    req: Optional[InspectStartBody] = None,
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin),
):
    user, admin_row = ctx
    db = get_supabase()
    org_res = db.table("organizations").select("id, name, slug, status, plan_tier").eq("id", org_id).limit(1).execute()
    if not org_res.data:
        raise HTTPException(status_code=404, detail="Organization not found.")
    org = org_res.data[0]
    mode = req.mode if req else "read_only"

    log_platform_audit(
        db,
        actor_email=user.email or admin_row.get("email") or "superadmin",
        actor_role=admin_row.get("role") or "sub_admin",
        action="superadmin_inspect_org",
        target_type="organization",
        target_id=org_id,
        summary=f"Started Super Admin inspection of '{org.get('name')}' ({mode})",
        metadata={"org_id": org_id, "org_name": org.get("name"), "mode": mode},
    )
    return {
        "status": "logged",
        "org_id": org_id,
        "org_name": org.get("name"),
        "mode": mode,
    }


@router.get("/organizations/{org_id}/telemetry")
async def get_organization_telemetry_admin(
    org_id: str,
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin),
):
    """Super-Admin-only tenant telemetry (adoption, burn rate, est API cost, teacher grading SLA, audit feed)."""
    db = get_supabase()
    org_res = db.table("organizations").select("*").eq("id", org_id).limit(1).execute()
    if not org_res.data:
        raise HTTPException(status_code=404, detail="Organization not found.")
    org = org_res.data[0]

    members = (db.table("org_members").select("*").eq("org_id", org_id).execute().data) or []
    active_students = [m for m in members if m.get("role") == "student" and m.get("status") == "active"]
    active_staff = [m for m in members if m.get("role") in ("owner", "teacher") and m.get("status") == "active"]

    student_uids = {str(s["user_id"]) for s in active_students if s.get("user_id")}
    student_emails = {str(s["email"]).strip().lower() for s in active_students if s.get("email")}

    writings = (
        db.table("writing_submissions")
        .select("id, user_id, user_email, overall_band, teacher_override_band, review_status, reviewed_at, created_at")
        .eq("org_id", org_id)
        .eq("workspace_scope", "enterprise")
        .execute()
        .data
    ) or []
    speakings = (
        db.table("speaking_submissions")
        .select("id, user_id, user_email, overall_band, teacher_override_band, review_status, reviewed_at, created_at")
        .eq("org_id", org_id)
        .eq("workspace_scope", "enterprise")
        .execute()
        .data
    ) or []
    exams = (
        db.table("exam_attempts")
        .select("id, user_id, user_email, module, band_score, teacher_override_band, review_status, reviewed_at, created_at")
        .eq("org_id", org_id)
        .eq("workspace_scope", "enterprise")
        .execute()
        .data
    ) or []
    part_drills = (
        db.table("part_practice_attempts")
        .select("id, user_id, user_email, module, band_score, created_at")
        .eq("org_id", org_id)
        .eq("workspace_scope", "enterprise")
        .execute()
        .data
    ) or []

    now_utc = datetime.now(timezone.utc)
    seven_days_ago = now_utc - timedelta(days=7)

    active_student_keys_7d = set()
    credits_used_7d = 0
    turnaround_hours: List[float] = []
    pending_teacher_reviews = 0
    teacher_verified_count = 0

    module_counts: Dict[str, int] = {
        "writing": len(writings),
        "speaking": len(speakings),
        "reading": 0,
        "listening": 0,
    }

    def _track_student_activity(row: Dict[str, Any]) -> Optional[datetime]:
        dt = _parse_dt(row.get("created_at"))
        if dt and dt >= seven_days_ago:
            uid = str(row.get("user_id") or "").strip()
            em = str(row.get("user_email") or "").strip().lower()
            if uid and uid in student_uids:
                active_student_keys_7d.add(f"uid:{uid}")
            elif em and em in student_emails:
                active_student_keys_7d.add(f"em:{em}")
            elif uid:
                active_student_keys_7d.add(f"uid:{uid}")
            elif em:
                active_student_keys_7d.add(f"em:{em}")
        return dt

    def _track_sla(row: Dict[str, Any]) -> None:
        nonlocal pending_teacher_reviews, teacher_verified_count
        is_verified = (row.get("review_status") == "teacher_verified") or (row.get("teacher_override_band") is not None)
        if is_verified:
            teacher_verified_count += 1
            created_dt = _parse_dt(row.get("created_at"))
            reviewed_dt = _parse_dt(row.get("reviewed_at"))
            if created_dt and reviewed_dt and reviewed_dt >= created_dt:
                turnaround_hours.append((reviewed_dt - created_dt).total_seconds() / 3600.0)
        else:
            pending_teacher_reviews += 1

    for w in writings:
        dt = _track_student_activity(w)
        if dt and dt >= seven_days_ago:
            credits_used_7d += 1
        _track_sla(w)

    for sp in speakings:
        dt = _track_student_activity(sp)
        if dt and dt >= seven_days_ago:
            credits_used_7d += 1
        _track_sla(sp)

    for ex in exams:
        _track_student_activity(ex)
        _track_sla(ex)
        mod = str(ex.get("module") or "reading").strip().lower()
        if mod in module_counts:
            module_counts[mod] += 1

    for pd in part_drills:
        _track_student_activity(pd)
        mod = str(pd.get("module") or "reading").strip().lower()
        if mod in module_counts:
            module_counts[mod] += 1

    students_enrolled = len(active_students)
    max_students = int(org.get("max_students") or 50)
    staff_count = len(active_staff)
    max_staff = int(org.get("max_staff") or 5)
    student_utilization_pct = round((students_enrolled / max(1, max_students)) * 100, 1)
    active_7d_count = len(active_student_keys_7d)
    adoption_rate_pct = round((active_7d_count / students_enrolled) * 100, 1) if students_enrolled > 0 else 0.0

    ai_used = int(org.get("used_ai_credits") or 0)
    ai_limit = int(org.get("monthly_ai_credits") or 1000)
    credits_remaining = max(0, ai_limit - ai_used)

    avg_daily_burn = round(credits_used_7d / 7.0, 2)
    if avg_daily_burn == 0 and ai_used > 0:
        created_dt = _parse_dt(org.get("created_at"))
        days_alive = max(1, (now_utc - created_dt).days) if created_dt else 7
        avg_daily_burn = round(ai_used / days_alive, 2)

    projected_days_remaining = int(round(credits_remaining / avg_daily_burn)) if avg_daily_burn > 0 else None

    total_submissions = len(writings) + len(speakings) + len(exams) + len(part_drills)
    ai_sub_count = len(writings) + len(speakings)
    other_credits = max(0, ai_used - ai_sub_count)
    estimated_api_cost_usd = round((len(writings) * 0.012) + (len(speakings) * 0.025) + (other_credits * 0.008), 2)

    if (org.get("status") or "active") == "suspended":
        health_status = "suspended"
    elif ai_used >= ai_limit or (students_enrolled > 0 and total_submissions == 0):
        health_status = "at_risk"
    elif active_7d_count == 0:
        health_status = "low_usage"
    else:
        health_status = "healthy"

    avg_review_turnaround_hours = (
        round(sum(turnaround_hours) / len(turnaround_hours), 1)
        if turnaround_hours
        else None
    )

    all_audits = (
        db.table("platform_audit_logs")
        .select("*")
        .order("created_at", desc=True)
        .limit(80)
        .execute()
        .data
    ) or []
    org_audits = [
        a
        for a in all_audits
        if str(a.get("target_id") or "") == str(org_id)
        or str((a.get("metadata") or {}).get("org_id") or "") == str(org_id)
    ][:15]

    return {
        "organization": {
            "id": org.get("id"),
            "name": org.get("name"),
            "slug": org.get("slug"),
            "plan_tier": org.get("plan_tier") or "starter",
            "status": org.get("status") or "active",
            "join_code": org.get("join_code"),
            "created_at": org.get("created_at"),
            "owner_email": org.get("owner_email"),
            "suspension_reason": org.get("suspended_reason"),
            "city_branch": org.get("city_branch"),
        },
        "seat_adoption": {
            "students_enrolled": students_enrolled,
            "max_students": max_students,
            "student_utilization_pct": student_utilization_pct,
            "staff_count": staff_count,
            "max_staff": max_staff,
            "active_students_7d": active_7d_count,
            "adoption_rate_pct": adoption_rate_pct,
            "health_status": health_status,
        },
        "ai_credits": {
            "ai_credits_used": ai_used,
            "ai_credits_limit": ai_limit,
            "credits_remaining": credits_remaining,
            "credits_used_7d": credits_used_7d,
            "avg_daily_burn": avg_daily_burn,
            "projected_days_remaining": projected_days_remaining,
            "estimated_api_cost_usd": estimated_api_cost_usd,
            "cost_is_estimate": True,
            "module_breakdown": module_counts,
        },
        "grading_sla": {
            "total_submissions": total_submissions,
            "pending_teacher_reviews": pending_teacher_reviews,
            "teacher_verified_count": teacher_verified_count,
            "avg_review_turnaround_hours": avg_review_turnaround_hours,
        },
        "recent_audit_logs": org_audits,
    }


@router.post("/organizations/{org_id}/staff")
async def manage_org_staff_admin(
    org_id: str,
    req: ManageOrgStaffBody,
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin),
):
    user, admin_row = ctx
    db = get_supabase()
    actor_email = _norm_email(user.email)
    actor_role = admin_row.get("role") or "sub_admin"

    org_res = db.table("organizations").select("*").eq("id", org_id).limit(1).execute()
    if not org_res.data:
        raise HTTPException(status_code=404, detail="Organization not found.")
    org = org_res.data[0]

    if req.action == "add":
        clean = _norm_email(req.email)
        if not _is_valid_email(clean):
            raise HTTPException(status_code=400, detail="Enter a valid Gmail address.")
        now_iso = datetime.now(timezone.utc).isoformat()
        res = db.table("org_members").upsert(
            {
                "org_id": org_id,
                "batch_id": None,
                "email": clean,
                "display_name": clean.split("@")[0],
                "role": req.role,
                "status": "active",
                "joined_at": now_iso,
            },
            on_conflict="org_id,email",
        ).execute()
        log_platform_audit(
            db,
            actor_email=actor_email,
            actor_role=actor_role,
            action="partner_invited",
            target_type="org_member",
            target_id=org_id,
            summary=f"Super Admin added {clean} as {req.role} in '{org['name']}'.",
            metadata={"email": clean, "role": req.role, "org_id": org_id},
        )
        return {"status": "added", "member": res.data[0] if res.data else None}

    if not req.member_id:
        raise HTTPException(status_code=400, detail="member_id is required to revoke staff access.")
    m_res = db.table("org_members").select("*").eq("id", req.member_id).eq("org_id", org_id).limit(1).execute()
    if not m_res.data:
        raise HTTPException(status_code=404, detail="Staff member not found.")
    target = m_res.data[0]

    if target.get("role") == "owner":
        owners = (
            db.table("org_members")
            .select("id")
            .eq("org_id", org_id)
            .eq("role", "owner")
            .eq("status", "active")
            .execute()
            .data
        ) or []
        if len(owners) <= 1:
            raise HTTPException(status_code=400, detail="Cannot remove the last active Owner from an organization.")

    db.table("org_members").update({"status": "revoked"}).eq("id", req.member_id).execute()
    log_platform_audit(
        db,
        actor_email=actor_email,
        actor_role=actor_role,
        action="partner_revoked",
        target_type="org_member",
        target_id=req.member_id,
        summary=f"Super Admin revoked {target.get('email')} from '{org['name']}'.",
        metadata={"org_id": org_id, "email": target.get("email")},
    )
    return {"status": "revoked"}


@router.get("/students")
async def list_global_students(
    q: Optional[str] = Query(default=None),
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin),
):
    db = get_supabase()
    orgs = (db.table("organizations").select("id, name").execute().data) or []
    orgs_map = {o["id"]: o["name"] for o in orgs}
    batches = (db.table("batches").select("id, name").execute().data) or []
    batches_map = {b["id"]: b["name"] for b in batches}
    members = (db.table("org_members").select("*").eq("status", "active").execute().data) or []

    directory: Dict[str, Dict[str, Any]] = {}

    def _ensure_entry(email: Optional[str], uid: Optional[str] = None, name: Optional[str] = None) -> Optional[Dict[str, Any]]:
        em = _norm_email(email)
        if not em and not uid:
            return None
        key = em or str(uid)
        if key not in directory:
            directory[key] = {
                "email": em or f"{str(uid)[:8]}@student.local",
                "user_id": uid,
                "name": name or (em.split("@")[0] if em else "Student"),
                "workspaces": [],
                "attempt_count": 0,
                "bands": [],
                "last_active_at": None,
            }
        else:
            if uid and not directory[key].get("user_id"):
                directory[key]["user_id"] = uid
            if name and directory[key]["name"] == directory[key]["email"].split("@")[0]:
                directory[key]["name"] = name
        return directory[key]

    for m in members:
        if m.get("role") != "student":
            continue
        ent = _ensure_entry(m.get("email"), m.get("user_id"), m.get("display_name"))
        if ent:
            ent["workspaces"].append({
                "member_id": m["id"],
                "org_id": m["org_id"],
                "org_name": orgs_map.get(m["org_id"], "Workspace"),
                "batch_id": m.get("batch_id"),
                "batch_name": batches_map.get(m.get("batch_id") or "", "Unassigned"),
            })

    for tbl, band_col in (
        ("writing_submissions", "overall_band"),
        ("speaking_submissions", "overall_band"),
        ("exam_attempts", "band_score"),
        ("part_practice_attempts", "band_score"),
    ):
        try:
            cols = f"id, user_id, user_email, {band_col}, created_at"
            rows = db.table(tbl).select(cols).order("created_at", desc=True).limit(1000).execute().data or []
            for r in rows:
                ent = _ensure_entry(r.get("user_email"), r.get("user_id"))
                if not ent:
                    continue
                ent["attempt_count"] += 1
                b = _safe_float(r.get(band_col))
                if b and b > 0:
                    ent["bands"].append(b)
                ca = r.get("created_at")
                if ca and (not ent["last_active_at"] or str(ca) > str(ent["last_active_at"])):
                    ent["last_active_at"] = ca
        except Exception:
            pass

    results = []
    search = (q or "").strip().lower()
    for ent in directory.values():
        if search and search not in ent["email"].lower() and search not in ent["name"].lower():
            continue
        bands = ent.pop("bands")
        results.append({
            **ent,
            "average_band": round(sum(bands) / len(bands), 1) if bands else None,
        })

    results.sort(key=lambda r: (str(r.get("last_active_at") or ""), r["attempt_count"]), reverse=True)
    return {"students": results[:250]}


@router.post("/students/assign-org")
async def assign_student_to_org(
    req: AssignStudentOrgBody,
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin),
):
    user, admin_row = ctx
    clean_email = _norm_email(req.email)
    if not _is_valid_email(clean_email):
        raise HTTPException(status_code=400, detail="Enter a valid student email address.")

    db = get_supabase()
    actor_email = _norm_email(user.email)
    actor_role = admin_row.get("role") or "sub_admin"

    org_res = db.table("organizations").select("*").eq("id", req.org_id).limit(1).execute()
    if not org_res.data:
        raise HTTPException(status_code=404, detail="Organization not found.")
    org = org_res.data[0]

    if req.action == "remove":
        db.table("org_members").update({"status": "revoked"}).eq("org_id", req.org_id).ilike("email", clean_email).eq("role", "student").execute()
        log_platform_audit(
            db,
            actor_email=actor_email,
            actor_role=actor_role,
            action="student_reassigned",
            target_type="student",
            target_id=clean_email,
            summary=f"Removed {clean_email} from '{org['name']}'.",
            metadata={"org_id": req.org_id, "action": "remove"},
        )
        return {"status": "removed"}

    if req.batch_id:
        b_res = db.table("batches").select("id").eq("id", req.batch_id).eq("org_id", req.org_id).limit(1).execute()
        if not b_res.data:
            raise HTTPException(status_code=404, detail="Selected batch does not belong to this organization.")

    now_iso = datetime.now(timezone.utc).isoformat()
    res = db.table("org_members").upsert(
        {
            "org_id": req.org_id,
            "batch_id": req.batch_id,
            "email": clean_email,
            "display_name": clean_email.split("@")[0],
            "role": "student",
            "status": "active",
            "joined_at": now_iso,
        },
        on_conflict="org_id,email",
    ).execute()

    log_platform_audit(
        db,
        actor_email=actor_email,
        actor_role=actor_role,
        action="student_reassigned",
        target_type="student",
        target_id=clean_email,
        summary=f"Assigned {clean_email} to '{org['name']}'.",
        metadata={"org_id": req.org_id, "batch_id": req.batch_id, "action": "assign"},
    )
    return {"status": "assigned", "member": res.data[0] if res.data else None}


@router.get("/admins")
async def list_platform_admins(ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin)):
    db = get_supabase()
    _sync_env_admins(db)
    rows = (db.table("platform_admins").select("*").order("created_at", desc=False).execute().data) or []
    rows.sort(key=lambda r: (0 if r.get("role") == "root_admin" else 1, str(r.get("created_at") or "")))
    return {"admins": rows}


@router.post("/admins")
async def add_sub_admin(
    req: AddSubAdminBody,
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_root_admin),
):
    user, admin_row = ctx
    clean_email = _norm_email(req.email)
    if not _is_valid_email(clean_email):
        raise HTTPException(status_code=400, detail="Enter a valid Gmail address.")

    db = get_supabase()
    actor_email = _norm_email(user.email)
    existing = db.table("platform_admins").select("*").ilike("email", clean_email).limit(1).execute()
    if existing.data and existing.data[0].get("role") == "root_admin":
        raise HTTPException(status_code=400, detail="This email is already the Root Admin.")

    display_name = (req.display_name or "").strip() or clean_email.split("@")[0]
    res = db.table("platform_admins").upsert(
        {
            "email": clean_email,
            "display_name": display_name,
            "role": "sub_admin",
            "status": "active",
            "added_by_email": actor_email,
        },
        on_conflict="email",
    ).execute()
    created = res.data[0] if res.data else None

    email_res = await send_sub_admin_added_email(
        recipient_email=clean_email,
        display_name=display_name,
        added_by_email=actor_email,
    )
    log_platform_audit(
        db,
        actor_email=actor_email,
        actor_role="root_admin",
        action="sub_admin_added",
        target_type="platform_admin",
        target_id=created["id"] if created else clean_email,
        summary=f"Granted Sub-Admin access to {clean_email}.",
        metadata={"email": clean_email},
    )
    return {"status": "added", "admin": created, "email_result": email_res}


@router.patch("/admins/{admin_id}")
async def update_sub_admin(
    admin_id: str,
    req: UpdateSubAdminBody,
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_root_admin),
):
    user, _ = ctx
    db = get_supabase()
    actor_email = _norm_email(user.email)

    target_res = db.table("platform_admins").select("*").eq("id", admin_id).limit(1).execute()
    if not target_res.data:
        raise HTTPException(status_code=404, detail="Admin record not found.")
    target = target_res.data[0]

    root_email, _ = _get_env_admin_emails()
    if target.get("role") == "root_admin" or (root_email and _norm_email(target.get("email")) == root_email):
        raise HTTPException(status_code=403, detail="Root Admin cannot be revoked or modified.")

    upd = db.table("platform_admins").update({"status": req.status}).eq("id", admin_id).execute()
    updated = upd.data[0] if upd.data else {**target, "status": req.status}

    log_platform_audit(
        db,
        actor_email=actor_email,
        actor_role="root_admin",
        action="sub_admin_revoked" if req.status == "revoked" else "sub_admin_added",
        target_type="platform_admin",
        target_id=admin_id,
        summary=f"Set Sub-Admin {target.get('email')} status to {req.status}.",
        metadata={"email": target.get("email"), "status": req.status},
    )
    return {"admin": updated}


@router.get("/audit-logs")
async def list_platform_audit_logs(
    action: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    ctx: Tuple[AuthUser, Dict[str, Any]] = Depends(_require_super_admin),
):
    db = get_supabase()
    query = db.table("platform_audit_logs").select("*").order("created_at", desc=True).limit(limit)
    if action and action != "all":
        query = query.eq("action", action)
    rows = (query.execute().data) or []
    if q and q.strip():
        needle = q.strip().lower()
        rows = [
            r for r in rows
            if needle in str(r.get("actor_email") or "").lower()
            or needle in str(r.get("summary") or "").lower()
            or needle in str(r.get("action") or "").lower()
        ]
    return {"audit_logs": rows}
