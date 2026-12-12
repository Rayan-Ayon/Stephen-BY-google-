"""Shared helpers for organization quotas, AI credit metering, and audit logging."""

from __future__ import annotations

import logging
import secrets
from typing import Any, Dict, Optional

from fastapi import HTTPException
from app.services.supabase_service import get_supabase

logger = logging.getLogger(__name__)


def enforce_and_consume_org_ai_credit(
    db: Any,
    user_id: str,
    user_email: Optional[str] = None,
    workspace_scope: Optional[str] = None,
    org_id: Optional[str] = None,
    submission_table: Optional[str] = None,
    submission_id: Optional[str] = None,
    amount: int = 1,
) -> tuple[str, Optional[str]]:
    """Verify enterprise workspace is active, atomically consume monthly AI credits via RPC,
    and raise HTTP 403 (ORG_SUSPENDED) or 402 (AI_CREDITS_EXHAUSTED) when blocked.
    Returns resolved `(scope, resolved_org_id)`.
    """
    scope, resolved_org_id = resolve_workspace_scope(
        db,
        user_id=user_id,
        user_email=user_email,
        workspace_scope=workspace_scope,
        org_id=org_id,
    )

    if not resolved_org_id and submission_table and submission_id:
        try:
            sub_res = (
                db.table(submission_table)
                .select("org_id, workspace_scope")
                .eq("id", submission_id)
                .limit(1)
                .execute()
            )
            if sub_res.data:
                row = sub_res.data[0]
                if row.get("org_id") and (row.get("workspace_scope") or "personal") == "enterprise":
                    resolved_org_id = str(row["org_id"])
                    scope = "enterprise"
        except Exception:
            pass

    if scope != "enterprise" or not resolved_org_id:
        return ("personal", None)

    try:
        rpc_res = db.rpc(
            "consume_org_ai_credit",
            {"target_org_id": resolved_org_id, "amount": max(1, int(amount))},
        ).execute()
        row = (
            rpc_res.data[0]
            if isinstance(rpc_res.data, list) and len(rpc_res.data) > 0
            else (rpc_res.data if isinstance(rpc_res.data, dict) else None)
        )
    except Exception as exc:
        logger.warning(f"[QUOTA] consume_org_ai_credit RPC error for {resolved_org_id}: {exc}")
        row = None

    if row:
        org_status = str(row.get("org_status") or "").lower()
        allowed = bool(row.get("allowed"))
        used = int(row.get("used_credits") or 0)
        limit = int(row.get("monthly_limit") or 0)

        if org_status == "suspended":
            raise HTTPException(
                status_code=403,
                detail={
                    "code": "ORG_SUSPENDED",
                    "detail": "This coaching workspace is currently suspended. Contact your coaching admin or Super Admin.",
                },
            )
        if not allowed:
            raise HTTPException(
                status_code=402,
                detail={
                    "code": "AI_CREDITS_EXHAUSTED",
                    "detail": f"Monthly AI credit limit reached ({used}/{limit}). Contact your coaching admin or Super Admin.",
                    "used_credits": used,
                    "monthly_limit": limit,
                },
            )
        return ("enterprise", resolved_org_id)

    # Fallback deterministic check if RPC unavailable
    org_res = (
        db.table("organizations")
        .select("id, status, used_ai_credits, monthly_ai_credits")
        .eq("id", resolved_org_id)
        .limit(1)
        .execute()
    )
    if org_res.data:
        org = org_res.data[0]
        if str(org.get("status") or "active").lower() == "suspended":
            raise HTTPException(
                status_code=403,
                detail={
                    "code": "ORG_SUSPENDED",
                    "detail": "This coaching workspace is currently suspended. Contact your coaching admin or Super Admin.",
                },
            )
        used = int(org.get("used_ai_credits") or 0)
        limit = int(org.get("monthly_ai_credits") or 0)
        if used + max(1, int(amount)) > limit:
            raise HTTPException(
                status_code=402,
                detail={
                    "code": "AI_CREDITS_EXHAUSTED",
                    "detail": f"Monthly AI credit limit reached ({used}/{limit}). Contact your coaching admin or Super Admin.",
                    "used_credits": used,
                    "monthly_limit": limit,
                },
            )
        db.table("organizations").update({"used_ai_credits": used + max(1, int(amount))}).eq(
            "id", resolved_org_id
        ).execute()

    return ("enterprise", resolved_org_id)


def generate_join_code() -> str:
    return f"STPH-{secrets.token_hex(3).upper()}-2026"


def log_platform_audit(
    db: Any,
    *,
    actor_email: str,
    actor_role: str,
    action: str,
    target_type: str,
    target_id: Optional[str],
    summary: str,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    try:
        db.table("platform_audit_logs").insert({
            "actor_email": (actor_email or "system").strip().lower(),
            "actor_role": actor_role or "system",
            "action": action,
            "target_type": target_type,
            "target_id": str(target_id) if target_id else None,
            "summary": summary,
            "metadata": metadata or {},
        }).execute()
    except Exception as exc:
        logger.warning(f"[AUDIT] Failed logging platform audit event ({action}): {exc}")


def increment_org_ai_credits(
    org_id: Optional[str] = None,
    amount: int = 1,
    submission_table: Optional[str] = None,
    submission_id: Optional[str] = None,
) -> None:
    """Increment `organizations.used_ai_credits` when an enterprise evaluation runs."""
    try:
        db = get_supabase()
        resolved_org_id = org_id

        if not resolved_org_id and submission_table and submission_id:
            try:
                sub_res = (
                    db.table(submission_table)
                    .select("org_id, workspace_scope")
                    .eq("id", submission_id)
                    .limit(1)
                    .execute()
                )
                if sub_res.data:
                    row = sub_res.data[0]
                    if row.get("org_id") and (row.get("workspace_scope") or "personal") == "enterprise":
                        resolved_org_id = str(row["org_id"])
            except Exception:
                pass

        if not resolved_org_id:
            return

        org_res = (
            db.table("organizations")
            .select("id, used_ai_credits")
            .eq("id", resolved_org_id)
            .limit(1)
            .execute()
        )
        if not org_res.data:
            return

        current = int(org_res.data[0].get("used_ai_credits") or 0)
        db.table("organizations").update({"used_ai_credits": current + max(1, int(amount))}).eq(
            "id", resolved_org_id
        ).execute()
    except Exception as exc:
        logger.warning(f"[QUOTA] Failed incrementing AI credits (non-fatal): {exc}")


def resolve_workspace_scope(
    db: Any,
    user_id: str,
    user_email: Optional[str] = None,
    workspace_scope: Optional[str] = None,
    org_id: Optional[str] = None,
) -> tuple[str, Optional[str]]:
    """Verify and normalize workspace scope ('personal' vs 'enterprise').

    When 'enterprise' and org_id are requested, verify an active `org_members` row
    matching user_id or user_email; otherwise fall back safely to ('personal', None).
    """
    scope = (workspace_scope or "").strip().lower()
    clean_org_id = (org_id or "").strip()
    if scope != "enterprise" or not clean_org_id:
        return ("personal", None)

    try:
        m_res = (
            db.table("org_members")
            .select("id")
            .eq("org_id", clean_org_id)
            .eq("status", "active")
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        if m_res.data:
            return ("enterprise", clean_org_id)

        clean_email = (user_email or "").strip().lower()
        if clean_email:
            m_email_res = (
                db.table("org_members")
                .select("id")
                .eq("org_id", clean_org_id)
                .eq("status", "active")
                .ilike("email", clean_email)
                .limit(1)
                .execute()
            )
            if m_email_res.data:
                return ("enterprise", clean_org_id)
    except Exception as exc:
        logger.warning(f"[WORKSPACE_SCOPE] Failed verifying org membership for {clean_org_id}: {exc}")

    return ("personal", None)


def apply_workspace_filter(query: Any, scope: str, org_id: Optional[str]) -> Any:
    """Apply strict Supabase PostgREST filter separating Personal vs Enterprise rows."""
    if scope == "enterprise" and org_id:
        return query.eq("org_id", org_id).eq("workspace_scope", "enterprise")
    return query.is_("org_id", "null")
