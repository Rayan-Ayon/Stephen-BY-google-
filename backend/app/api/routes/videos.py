from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import List
from app.core.auth import AuthUser, get_current_user
from app.core.rate_limit import rate_limit_ai
from app.services.video_service import get_youtube_transcript, generate_chapters

router = APIRouter()

class TranscriptItem(BaseModel):
    text: str
    start: float
    duration: float

class ChapterRequest(BaseModel):
    transcript: List[TranscriptItem]

@router.get("/transcript", dependencies=[Depends(rate_limit_ai("videos_transcript", limit=30, window_seconds=60))])
async def get_transcript(videoId: str, user: AuthUser = Depends(get_current_user)):
    if not videoId:
        raise HTTPException(status_code=400, detail="videoId is required")
    try:
        transcript = await get_youtube_transcript(videoId)
        return {"transcript": transcript}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/chapters", dependencies=[Depends(rate_limit_ai("videos_chapters", limit=30, window_seconds=60))])
async def create_chapters(request: ChapterRequest, user: AuthUser = Depends(get_current_user)):
    try:
        chapters = await generate_chapters([t.dict() for t in request.transcript])
        return {"chapters": chapters}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
