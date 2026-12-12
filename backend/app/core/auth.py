import os
import logging
from pathlib import Path
from typing import Optional
import jwt
from jwt import PyJWKClient
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel

_backend_env = Path(__file__).resolve().parent.parent.parent / ".env"
if _backend_env.is_file():
    load_dotenv(_backend_env)
load_dotenv()

logger = logging.getLogger(__name__)

security = HTTPBearer(auto_error=False)

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")
JWKS_URL = f"{SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json" if SUPABASE_URL else None

jwks_client = PyJWKClient(JWKS_URL) if JWKS_URL else None

if not SUPABASE_URL and not SUPABASE_JWT_SECRET:
    logger.error(
        "[AUTH] Neither SUPABASE_URL nor SUPABASE_JWT_SECRET is set. "
        "Protected endpoints will reject tokens until configured."
    )


class AuthUser(BaseModel):
    user_id: str
    email: str = ""


def _get_jwks_client() -> Optional[PyJWKClient]:
    global jwks_client, SUPABASE_URL, JWKS_URL
    if jwks_client is None:
        url = os.getenv("SUPABASE_URL", "").strip()
        if url:
            SUPABASE_URL = url
            JWKS_URL = f"{url.rstrip('/')}/auth/v1/.well-known/jwks.json"
            jwks_client = PyJWKClient(JWKS_URL)
    return jwks_client


def decode_supabase_jwt(token: str) -> AuthUser:
    if not token or not token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # 🛑 ALL HARDCODED BYPASSES PURGED: dev, test, anonymous are rejected

    try:
        unverified_header = jwt.get_unverified_header(token)
        alg = unverified_header.get("alg", "HS256")
        active_jwks = _get_jwks_client()
        jwt_secret = os.getenv("SUPABASE_JWT_SECRET", "") or SUPABASE_JWT_SECRET

        if alg == "ES256" and active_jwks:
            signing_key = active_jwks.get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                signing_key.key,
                algorithms=["ES256"],
                audience="authenticated",
                options={"verify_signature": True, "verify_exp": True, "verify_aud": True},
            )
        elif jwt_secret:
            payload = jwt.decode(
                token,
                jwt_secret,
                algorithms=["HS256"],
                audience="authenticated",
                options={"verify_signature": True, "verify_exp": True, "verify_aud": True},
            )
        else:
            logger.error(
                "[AUTH] Cannot verify JWT (alg=%s): missing SUPABASE_URL (JWKS) and SUPABASE_JWT_SECRET",
                alg,
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication verification unavailable: missing Supabase JWT config",
                headers={"WWW-Authenticate": "Bearer"},
            )

        user_id = payload.get("sub")
        email = payload.get("email", "")
        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token: missing sub (user ID) claim",
                headers={"WWW-Authenticate": "Bearer"},
            )

        return AuthUser(user_id=str(user_id), email=str(email or ""))

    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.InvalidTokenError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token: {str(e)}",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Authentication failed: {str(e)}",
            headers={"WWW-Authenticate": "Bearer"},
        )


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> AuthUser:
    """
    FastAPI dependency that cryptographically verifies the Supabase JWT.
    Rejects missing or invalid credentials with HTTP 401.
    """
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return decode_supabase_jwt(credentials.credentials)


async def get_current_user_optional(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Optional[AuthUser]:
    """
    Optional auth dependency — returns None if no token or invalid.
    """
    if not credentials:
        return None
    try:
        return decode_supabase_jwt(credentials.credentials)
    except HTTPException:
        return None
