import logging
from typing import List, Optional, Tuple
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status

from app.core.auth import AuthUser, get_current_user
from app.core.rate_limit import rate_limit_ai
from app.schemas.chatbot import (
    ChatRequest,
    ChatResponse,
    ConversationSummary,
    ConversationDetail,
)
from app.services.chatbot_service import (
    process_chat,
    get_user_conversations,
    get_conversation_details,
    delete_conversation,
    clear_all_conversations,
    STANDARD_REFUSAL,
)
from app.services.org_quota_service import enforce_and_consume_org_ai_credit, resolve_workspace_scope
from app.services.supabase_service import get_supabase

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/chatbot", tags=["chatbot"])


def _resolve_user_email(user: AuthUser) -> str:
    return (user.email or user.user_id).strip()


def _resolve_chatbot_workspace(
    user: AuthUser,
    workspace_scope: Optional[str],
    org_id: Optional[str],
    x_workspace_scope: Optional[str],
    x_org_id: Optional[str],
) -> Tuple[str, Optional[str]]:
    return resolve_workspace_scope(
        get_supabase(),
        user_id=user.user_id,
        user_email=user.email,
        workspace_scope=workspace_scope or x_workspace_scope,
        org_id=org_id or x_org_id,
    )


@router.post("/chat", response_model=ChatResponse, dependencies=[Depends(rate_limit_ai("chatbot_chat", limit=30, window_seconds=60))])
async def chat_endpoint(
    req: ChatRequest,
    user: AuthUser = Depends(get_current_user),
    x_workspace_scope: Optional[str] = Header(default=None),
    x_org_id: Optional[str] = Header(default=None),
):
    """
    Handle a user message with the Official IELTS & Study Abroad AI Advisor.
    Enforces strict topic guardrails and tracks conversation history in Supabase.
    """
    if not req.message or not req.message.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Message cannot be empty",
        )

    user_email = _resolve_user_email(user)
    db = get_supabase()
    scope, resolved_org_id = enforce_and_consume_org_ai_credit(
        db,
        user_id=user.user_id,
        user_email=user.email,
        workspace_scope=req.workspace_scope or x_workspace_scope,
        org_id=req.org_id or x_org_id,
        amount=1,
    )

    try:
        response_text, conv_id, title, timestamp = await process_chat(
            message=req.message,
            conversation_id=req.conversation_id,
            history=req.history,
            user_email=user_email,
            user_id=user.user_id,
            workspace_scope=scope,
            org_id=resolved_org_id,
        )

        is_off_topic = STANDARD_REFUSAL in response_text

        return ChatResponse(
            response=response_text,
            conversation_id=conv_id,
            title=title,
            timestamp=timestamp,
            is_off_topic=is_off_topic,
        )
    except HTTPException:
        raise
    except PermissionError:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to access this conversation",
        )
    except Exception as e:
        logger.error(f"Chatbot endpoint error: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "AI_SERVICE_UNAVAILABLE",
                "detail": "AI Advisor is temporarily unavailable. Please retry.",
            },
        )


@router.get("/conversations", response_model=List[ConversationSummary])
async def list_conversations(
    user: AuthUser = Depends(get_current_user),
    workspace_scope: Optional[str] = Query(default=None),
    org_id: Optional[str] = Query(default=None),
    x_workspace_scope: Optional[str] = Header(default=None),
    x_org_id: Optional[str] = Header(default=None),
):
    """List all saved conversations for the authenticated user in active workspace."""
    user_email = _resolve_user_email(user)
    scope, resolved_org_id = _resolve_chatbot_workspace(
        user, workspace_scope, org_id, x_workspace_scope, x_org_id
    )
    try:
        return await get_user_conversations(
            user_id=user.user_id,
            user_email=user_email,
            workspace_scope=scope,
            org_id=resolved_org_id,
        )
    except Exception as e:
        logger.error(f"Error listing conversations: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to retrieve conversations",
        )


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
async def get_conversation(
    conversation_id: str,
    user: AuthUser = Depends(get_current_user),
    workspace_scope: Optional[str] = Query(default=None),
    org_id: Optional[str] = Query(default=None),
    x_workspace_scope: Optional[str] = Header(default=None),
    x_org_id: Optional[str] = Header(default=None),
):
    """Retrieve full messages history for an owned conversation in active workspace."""
    user_email = _resolve_user_email(user)
    scope, resolved_org_id = _resolve_chatbot_workspace(
        user, workspace_scope, org_id, x_workspace_scope, x_org_id
    )
    detail = await get_conversation_details(
        conversation_id=conversation_id,
        user_id=user.user_id,
        user_email=user_email,
        workspace_scope=scope,
        org_id=resolved_org_id,
    )
    if not detail:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )
    return detail


@router.delete("/conversations/{conversation_id}")
async def delete_conversation_endpoint(
    conversation_id: str,
    user: AuthUser = Depends(get_current_user),
    workspace_scope: Optional[str] = Query(default=None),
    org_id: Optional[str] = Query(default=None),
    x_workspace_scope: Optional[str] = Header(default=None),
    x_org_id: Optional[str] = Header(default=None),
):
    """Delete a specific conversation owned by the authenticated user in active workspace."""
    user_email = _resolve_user_email(user)
    scope, resolved_org_id = _resolve_chatbot_workspace(
        user, workspace_scope, org_id, x_workspace_scope, x_org_id
    )
    success = await delete_conversation(
        conversation_id=conversation_id,
        user_id=user.user_id,
        user_email=user_email,
        workspace_scope=scope,
        org_id=resolved_org_id,
    )
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )
    return {"status": "success", "message": "Conversation deleted"}


@router.post("/conversations/clear")
async def clear_conversations_endpoint(
    user: AuthUser = Depends(get_current_user),
    workspace_scope: Optional[str] = Query(default=None),
    org_id: Optional[str] = Query(default=None),
    x_workspace_scope: Optional[str] = Header(default=None),
    x_org_id: Optional[str] = Header(default=None),
):
    """Delete all conversations for the authenticated user in active workspace."""
    user_email = _resolve_user_email(user)
    scope, resolved_org_id = _resolve_chatbot_workspace(
        user, workspace_scope, org_id, x_workspace_scope, x_org_id
    )
    count = await clear_all_conversations(
        user_id=user.user_id,
        user_email=user_email,
        workspace_scope=scope,
        org_id=resolved_org_id,
    )
    return {"status": "success", "deleted_count": count}
