import logging
import os
from pathlib import Path
from contextlib import asynccontextmanager
from dotenv import load_dotenv

# Load environment variables before importing any app modules/services
_backend_env = Path(__file__).resolve().parent.parent / ".env"
if _backend_env.is_file():
    load_dotenv(_backend_env)
load_dotenv()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import videos, ai_features, recent_videos, auth, ielts, speaking, chatbot, writing_studio, study_plan, overview, org, superadmin, cohort
from app.db.session import init_db, backfill_user_email

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info(f"[STEPHEN][STARTUP] Live Speaking WebSocket model cascade: {speaking.FALLBACK_LIVE_MODELS}")
    logger.info("Initializing database...")
    await init_db()
    logger.info("Database initialized")

    logger.info("Backfilling orphan user_email rows...")
    try:
        await backfill_user_email()
        logger.info("Backfill complete")
    except Exception as e:
        logger.warning(f"Backfill skipped or failed (non-fatal): {e}")

    yield
    logger.info("Shutting down...")


app = FastAPI(title="Stephen API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(videos.router, prefix="/api")
app.include_router(ai_features.router, prefix="/api")
app.include_router(recent_videos.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(ielts.router, prefix="/api")
app.include_router(speaking.router, prefix="/api")
app.include_router(chatbot.router, prefix="/api")
app.include_router(writing_studio.router, prefix="/api")
app.include_router(study_plan.router, prefix="/api/study-plan")
app.include_router(study_plan.router, prefix="/study-plan")
app.include_router(overview.router)
app.include_router(org.router, prefix="/api/org")
app.include_router(cohort.router, prefix="/api/cohort")
app.include_router(superadmin.router, prefix="/api/superadmin")
app.include_router(superadmin.public_router, prefix="/api/public")


@app.get("/")
async def root_status():
    return {
        "status": "ok",
        "service": "Stephen IELTS API",
        "health": "/api/health",
        "docs": "/docs",
    }


@app.get("/api/health")
async def health_check():
    return {"status": "ok"}