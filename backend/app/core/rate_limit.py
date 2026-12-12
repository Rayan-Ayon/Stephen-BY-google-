"""Lightweight in-memory sliding-window rate limiter (zero external dependencies)."""

from __future__ import annotations

import hashlib
import math
import threading
import time
from collections import defaultdict, deque
from typing import Deque, Dict

from fastapi import HTTPException, Request, status

_LOCK = threading.Lock()
_BUCKETS: Dict[str, Deque[float]] = defaultdict(deque)


def _extract_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _extract_identity_key(request: Request, prefer_user: bool = True) -> str:
    if prefer_user:
        auth_header = request.headers.get("authorization", "").strip()
        if auth_header.lower().startswith("bearer "):
            token = auth_header[7:].strip()
            if token:
                digest = hashlib.sha256(token.encode("utf-8")).hexdigest()[:24]
                return f"tok:{digest}"
    return f"ip:{_extract_client_ip(request)}"


def enforce_rate_limit(key: str, limit: int, window_seconds: int) -> None:
    now = time.monotonic()
    cutoff = now - float(window_seconds)

    with _LOCK:
        bucket = _BUCKETS[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= limit:
            oldest = bucket[0]
            retry_after = max(1, int(math.ceil((oldest + window_seconds) - now)))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "RATE_LIMIT_EXCEEDED",
                    "detail": f"Too many requests. Please try again in {retry_after} seconds.",
                    "retry_after_seconds": retry_after,
                },
                headers={"Retry-After": str(retry_after)},
            )

        bucket.append(now)


def rate_limit_public(scope: str, limit: int = 5, window_seconds: int = 3600):
    """FastAPI dependency limiting anonymous endpoints by client IP."""

    async def _dependency(request: Request) -> None:
        key = f"{scope}:ip:{_extract_client_ip(request)}"
        enforce_rate_limit(key, limit=limit, window_seconds=window_seconds)

    return _dependency


def rate_limit_ai(scope: str, limit: int = 30, window_seconds: int = 60):
    """FastAPI dependency limiting AI/cost-bearing endpoints per user token (or IP)."""

    async def _dependency(request: Request) -> None:
        ident = _extract_identity_key(request, prefer_user=True)
        key = f"{scope}:{ident}"
        enforce_rate_limit(key, limit=limit, window_seconds=window_seconds)

    return _dependency
