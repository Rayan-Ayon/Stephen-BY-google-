"""Shared local-timezone activity & streak aggregator across all student tables."""

from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

logger = logging.getLogger(__name__)


def resolve_tz_offset_minutes(tz_offset_minutes: Optional[int]) -> int:
    """Resolve JS-style getTimezoneOffset() minutes (UTC - local).

    Example: UTC+6 (Asia/Dhaka) -> -360. Defaults to the host's local offset
    when omitted by the caller, clamped to [-840, 840].
    """
    if tz_offset_minutes is None:
        local_offset = datetime.now().astimezone().utcoffset()
        if local_offset is not None:
            tz_offset_minutes = -int(local_offset.total_seconds() // 60)
        else:
            tz_offset_minutes = 0
    return max(-840, min(840, int(tz_offset_minutes)))


def get_local_today(tz_offset_minutes: Optional[int] = None) -> date:
    """Return today's calendar date in the user's local timezone."""
    offset_min = resolve_tz_offset_minutes(tz_offset_minutes)
    utc_now = datetime.now(timezone.utc)
    return (utc_now - timedelta(minutes=offset_min)).date()


def parse_timestamp_local_date(
    ts_str: Optional[str],
    tz_offset_minutes: Optional[int] = None,
) -> Optional[date]:
    """Convert an ISO timestamp or YYYY-MM-DD string into the user's local date."""
    if not ts_str or not isinstance(ts_str, str):
        return None
    raw = ts_str.strip()
    if not raw:
        return None

    # Plain calendar dates (e.g. study_plan_tasks.scheduled_date) already represent
    # the user's local calendar date and must not be timezone-shifted.
    if len(raw) == 10 and raw[4] == "-" and raw[7] == "-":
        try:
            return date.fromisoformat(raw)
        except ValueError:
            return None

    offset_min = resolve_tz_offset_minutes(tz_offset_minutes)
    try:
        normalized = raw.replace("Z", "+00:00")
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        utc_dt = dt.astimezone(timezone.utc)
        return (utc_dt - timedelta(minutes=offset_min)).date()
    except Exception:
        try:
            return date.fromisoformat(raw[:10])
        except Exception:
            return None


def compute_streaks_from_dates(
    activity_dates: Iterable[date],
    today: date,
) -> Tuple[int, int]:
    """Compute (current_streak, best_streak) from a set/iterable of local dates."""
    date_set: Set[date] = set(activity_dates)
    if not date_set:
        return 0, 0

    current_streak = 0
    cursor: Optional[date] = None
    if today in date_set:
        cursor = today
    elif (today - timedelta(days=1)) in date_set:
        cursor = today - timedelta(days=1)

    if cursor is not None:
        while cursor in date_set:
            current_streak += 1
            cursor -= timedelta(days=1)

    sorted_dates = sorted(date_set)
    best_streak = 1
    run = 1
    for idx in range(1, len(sorted_dates)):
        if sorted_dates[idx] == sorted_dates[idx - 1] + timedelta(days=1):
            run += 1
            if run > best_streak:
                best_streak = run
        else:
            run = 1

    return current_streak, max(best_streak, current_streak)


from app.services.org_quota_service import apply_workspace_filter, resolve_workspace_scope


def _fetch_user_rows(
    db: Any,
    table: str,
    columns: str,
    user_id: str,
    order_col: Optional[str] = "created_at",
    limit: int = 200,
    scope: str = "personal",
    org_id: Optional[str] = None,
    skip_scope_filter: bool = False,
) -> List[Dict[str, Any]]:
    try:
        query = db.table(table).select(columns).eq("user_id", user_id)
        if not skip_scope_filter:
            query = apply_workspace_filter(query, scope, org_id)
        if order_col:
            query = query.order(order_col, desc=True)
        if limit > 0:
            query = query.limit(limit)
        res = query.execute()
        return res.data or []
    except Exception as exc:
        logger.warning(f"[STREAK] Error querying {table}: {exc}")
        return []


def collect_user_activity_summary(
    db: Any,
    user_id: str,
    tz_offset_minutes: Optional[int] = None,
    workspace_scope: Optional[str] = None,
    org_id: Optional[str] = None,
    user_email: Optional[str] = None,
) -> Dict[str, Any]:
    """Aggregate student rows and local activity dates across all live tables."""
    offset_min = resolve_tz_offset_minutes(tz_offset_minutes)
    today = get_local_today(offset_min)
    scope, resolved_org_id = resolve_workspace_scope(
        db,
        user_id=user_id,
        user_email=user_email,
        workspace_scope=workspace_scope,
        org_id=org_id,
    )

    mocks = _fetch_user_rows(
        db,
        "exam_attempts",
        "module, band_score, correct_count, total_questions, time_spent_seconds, created_at",
        user_id,
        limit=200,
        scope=scope,
        org_id=resolved_org_id,
    )
    drills = _fetch_user_rows(
        db,
        "part_practice_attempts",
        "module, band_score, time_spent_seconds, created_at",
        user_id,
        limit=200,
        scope=scope,
        org_id=resolved_org_id,
    )
    writings = _fetch_user_rows(
        db,
        "writing_submissions",
        "overall_band, created_at",
        user_id,
        limit=200,
        scope=scope,
        org_id=resolved_org_id,
    )
    speakings = _fetch_user_rows(
        db,
        "speaking_submissions",
        "overall_band, teacher_override_band, created_at",
        user_id,
        limit=200,
        scope=scope,
        org_id=resolved_org_id,
    )
    scoped_plans = _fetch_user_rows(
        db,
        "study_plans",
        "id",
        user_id,
        limit=25,
        scope=scope,
        org_id=resolved_org_id,
    )
    scoped_plan_ids = [p["id"] for p in scoped_plans if p.get("id")]
    tasks: List[Dict[str, Any]] = []
    if scoped_plan_ids:
        try:
            t_res = (
                db.table("study_plan_tasks")
                .select("*")
                .eq("user_id", user_id)
                .in_("plan_id", scoped_plan_ids)
                .order("scheduled_date", desc=True)
                .limit(500)
                .execute()
            )
            tasks = t_res.data or []
        except Exception as exc:
            logger.warning(f"[STREAK] Error querying study_plan_tasks: {exc}")
            tasks = []
    # Sort ascending by scheduled_date to preserve chronological task display order
    tasks.sort(key=lambda t: str(t.get("scheduled_date") or ""))

    rewriters = _fetch_user_rows(
        db,
        "rewriter_history",
        "created_at",
        user_id,
        limit=200,
        scope=scope,
        org_id=resolved_org_id,
    )

    activity_dates: Set[date] = set()
    for row in (*mocks, *drills, *writings, *speakings, *rewriters):
        dt = parse_timestamp_local_date(row.get("created_at"), offset_min)
        if dt:
            activity_dates.add(dt)

    for task in tasks:
        if task.get("is_completed"):
            comp_dt = parse_timestamp_local_date(task.get("completed_at"), offset_min)
            if not comp_dt:
                comp_dt = parse_timestamp_local_date(task.get("scheduled_date"), offset_min)
            if comp_dt:
                activity_dates.add(comp_dt)

    current_streak, best_streak = compute_streaks_from_dates(activity_dates, today)

    return {
        "today": today,
        "tz_offset_minutes": offset_min,
        "mocks": mocks,
        "drills": drills,
        "writings": writings,
        "speakings": speakings,
        "tasks": tasks,
        "rewriters": rewriters,
        "activity_dates": activity_dates,
        "current_streak": current_streak,
        "best_streak": best_streak,
    }
