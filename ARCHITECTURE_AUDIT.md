# Stephen-Google Full-Stack Technical Architecture Audit

> **Audit Mode:** Read-only repository inspection (excluding `node_modules`, `.git`, `.next`, `dist`, `build`, `__pycache__`, `.venv`).  
> **Security Note:** Only environment variable **names** are listed; no secret values are printed.

---

## 1. Tech Stack & Folder Map

### Frontend Stack
- **Framework & Build Tool:** React `^19.2.0` + TypeScript `~5.8.2` + Vite `^6.2.0` (`frontend/package.json`).
  - *Note:* Legacy Next.js-style stub files exist under `frontend/app/` and `frontend/pages/`, but Next.js is **not** installed and Vite mounts `frontend/index.html` → `frontend/index.tsx` → `frontend/App.tsx`.
- **UI & Styling:** Tailwind CSS loaded via CDN (`https://cdn.tailwindcss.com` in `frontend/index.html` with inline `tailwind.config`), `framer-motion` (`^11.3.12`), `lucide-react` (`^1.48.0`), `sonner` (`^2.0.7`), `react-markdown` (`^10.1.0`), `remark-gfm` (`^4.0.1`), `react-player` (`^3.4.0`).
- **State Management & Routing:** React Contexts (`AuthProvider` in `frontend/authContext.tsx`, `WorkspaceProvider` in `frontend/workspaceContext.tsx`, `RayanChatProvider` in `frontend/context/RayanChatContext.tsx`), local component state, `localStorage` / `sessionStorage`, and manual `window.location.pathname` + `window.history.pushState` routing inside `frontend/App.tsx` (no `react-router-dom`).
- **Dev / Build Commands (`frontend/package.json`):**
  - Dev server: `npm run dev` (`vite` on `0.0.0.0:3000`, defined in `frontend/vite.config.ts`)
  - Build: `npm run build` (`vite build`)
  - Preview: `npm run preview` (`vite preview`)
- **Frontend Environment Variable Names Found:**
  - `frontend/.env`: `VITE_GEMINI_API_KEY`
  - `frontend/.env.local`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET` *(server secret placed in frontend env file; not prefixed with `VITE_`, so not bundled by Vite)*, `GEMINI_API_KEY`, `FASTAPI_URL`
  - Referenced in code (`vite.config.ts`, `AISpeakingPartnerView.tsx`, etc.): `VITE_API_URL`, `NEXT_PUBLIC_API_URL`

### Backend Stack
- **Framework & Runtime:** Python 3.13 + FastAPI + Uvicorn (`backend/requirements.txt`, `backend/app/main.py`).
- **Database / Vector / AI Libraries:** SQLAlchemy (`sqlalchemy[asyncio]` + `aiosqlite` + `asyncpg`), `supabase>=2.0.0`, `pyjwt[crypto]`, `python-jose[cryptography]`, `google-genai`, `google-generativeai` (legacy SDK still used in `study_plan.py`), `openai` (used for OpenRouter / SiliconFlow compatible client), `chromadb`, `httpx`, `websockets`, `youtube-transcript-api`.
- **Port Config & Start Commands:**
  - No `railway.json`, `render.yaml`, `Procfile`, or `next.config.*` exists in the repo.
  - `backend/Dockerfile` exists but is **empty (0 bytes)**.
  - `backend/app/main.py` has no `if __name__ == "__main__"` runner; started via Uvicorn CLI (e.g., `uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload` locally, or `--port $PORT` in cloud).
- **Backend Environment Variable Names Found (`backend/.env` + `backend/app/core/config.py`):**
  - `backend/.env`: `OPENROUTER_API_KEY`, `SILICONFLOW_API_KEY`, `CHROMA_API_KEY`, `CHROMA_TENANT`, `CHROMA_DATABASE`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `SILICONFLOW_EMBEDDING_MODEL`, `DATABASE_URL`, `SUPABASE_JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`
  - Also referenced in backend code: `GOOGLE_API_KEY` (`config.py`, `speaking.py`, `study_plan.py`), `GEMINI_LIVE_MODEL` (`config.py`)

### Repository Directory Tree

```text
Stephen-google/
├── .gitignore                        # Ignores node_modules, dist, .env*, *.log, *.db
├── AGENTS.md                         # Workspace instructions referencing graphify knowledge graph
├── vercel.json                       # Root Vercel SPA + /api/* HTTPS rewrite to Render backend
├── test_connection.py                # Root Python connection test script
├── *_audit_report.md / *_REPORT.md   # Existing audit & architecture markdown reports
├── .agents/rules/                    # Workspace rules (VISION.md, code-structure.md, ARCHITECTURE.md [empty])
│
├── backend/
│   ├── .env                          # Backend environment variables (gitignored)
│   ├── Dockerfile                    # EMPTY (0 bytes) — breaks Docker-based deploys
│   ├── requirements.txt              # Python dependencies (FastAPI, Uvicorn, Gemini, Chroma, Supabase, SQLAlchemy)
│   ├── stephen.db                    # Local SQLite database file (users, sessions, AI results, advisor chats)
│   ├── data/                         # Static JSON manifests (`listening_audio_manifest.json`, `listening_tapescripts.json`)
│   ├── scripts/                      # One-off data ingestion/backfill/seeding scripts for Cambridge exams & audio
│   └── app/
│       ├── main.py                   # FastAPI entrypoint, CORS middleware, lifespan DB init, router mounting
│       ├── api/routes/
│       │   ├── ai_features.py        # YouTube video summary, flashcards, quiz, notes, RAG query & Chroma indexing
│       │   ├── auth.py               # Legacy SQLite email/password signup/login/session endpoints (unused by frontend)
│       │   ├── chatbot.py            # Unauthenticated IELTS Advisor ("Rayan") chat & conversation history endpoints
│       │   ├── ielts.py              # Writing evaluation (`POST /api/ielts/evaluate`) & user diagnostic summary
│       │   ├── overview.py           # User dashboard telemetry aggregator (`GET /api/overview/metrics`)
│       │   ├── recent_videos.py      # CRUD for user's recent YouTube study videos in SQLAlchemy DB
│       │   ├── speaking.py           # Gemini Live WebSocket (`WS /api/ielts/ws/speaking-session`) & audio grading (`POST /api/ielts/evaluate-speaking`)
│       │   ├── study_plan.py         # AI study plan generation, active plan fetch, task toggle & deletion
│       │   ├── videos.py             # YouTube transcript & hardcoded chapter fetcher
│       │   ├── writing_studio.py     # AI Rewriter diagnostics, Band-9 model generator, history & Gemini Vision OCR
│       │   └── ai.py / courses.py / hawking.py / healt.py  # EMPTY (0 bytes), unregistered route stubs
│       ├── core/
│       │   ├── auth.py               # Supabase JWT verification (ES256 JWKS + HS256 secret + insecure fallback)
│       │   ├── config.py             # Loads .env candidates and exports AI/DB/Chroma env config
│       │   └── security.py           # EMPTY (0 bytes)
│       ├── db/
│       │   ├── models.py             # SQLAlchemy models (`User`, `AuthSession`, `AIResult`, `RecentVideo`, `IELTSAdvisorConversation`)
│       │   ├── session.py            # Async SQLAlchemy engine/sessionmaker + `init_db` & `backfill_user_email`
│       │   └── modules.py            # EMPTY (0 bytes)
│       ├── prompts/ai_prompts.py     # Prompt templates for YouTube summary, flashcards, quiz, notes
│       ├── schemas/                  # Pydantic request/response schemas (`course.py` is 0 bytes)
│       └── services/
│           ├── ai_client.py          # OpenRouter async HTTP client (`openai/gpt-oss-120b:free` default)
│           ├── ai_feature_service.py # Video summary/flashcard/quiz/notes orchestrator with mock fallback
│           ├── auth_service.py       # Legacy PBKDF2 local auth service
│           ├── chatbot_service.py    # Rayan AI advisor (Gemini + OpenRouter fallback + Supabase telemetry memory)
│           ├── db_service.py         # ChromaDB Cloud client (`chromadb.CloudClient`) for video transcript chunks
│           ├── embedding_service.py  # SiliconFlow embedding client (`Qwen/Qwen3-Embedding-8B`)
│           ├── llm_service.py        # Unified `google-genai` async wrapper (`generate`, `generate_json`)
│           ├── rag_agent_service.py  # Transcript chunking & Chroma indexing/retrieval for YouTube videos
│           ├── recent_video_service.py # SQLAlchemy persistence for recent videos
│           ├── supabase_service.py   # Singleton Supabase `service_role` client
│           ├── video_service.py      # YouTube transcript extractor & static chapter stub
│           └── course_service.py / grading_service.py / rag_service.py  # EMPTY (0 bytes)
│
├── frontend/
│   ├── .env / .env.local             # Frontend env vars (gitignored)
│   ├── index.html                    # Vite HTML shell loading Tailwind CDN, Google Fonts, and importmap
│   ├── index.tsx                     # React 19 root mount (`App.tsx`)
│   ├── App.tsx                       # Pathname router, auth/org/super-admin gates, Context providers
│   ├── authContext.tsx               # Supabase Auth session/user provider & localStorage cleanup on signOut
│   ├── workspaceContext.tsx          # Personal vs Farmgate institutional workspace state (`localStorage` only)
│   ├── supabaseClient.ts             # Canonical Supabase browser client singleton + `getAuthErrorMessage`
│   ├── vite.config.ts                # Vite port 3000, `/api` + `/api/ielts/ws` proxy to `localhost:8000`
│   ├── vercel.json                   # Duplicate of root `vercel.json` (`/api/*` HTTPS rewrite to Render)
│   ├── app/ & pages/                 # Unused Next.js-style login/signup/pricing stubs (dead files)
│   ├── components/                   # Active UI views, Sidebar, Dashboard, Hubs, Exams, Community, OrgSpace
│   ├── src/components/               # Canonical implementations of `AISpeakingPartnerView`, `SpeakingHubView`, `SpeakingExamWorkspace`, `MaraAvatar`, `cambridgeSpeakingBankData` (re-exported by `components/`)
│   ├── context/RayanChatContext.tsx  # Global IELTS Advisor chat state + Supabase `chat_sessions` / `chat_messages` sync
│   ├── data/                         # Static JSON/TS manifests (`listening_audio_manifest.json`, `writingPrompts.ts`)
│   ├── hooks/                        # `useExamData.ts`, `useWritingEvaluation.ts`, `useCoachingTelemetry.ts`
│   ├── lib/                          # `supabaseClient.ts` (re-export), `telemetryEgress.ts`, `teacherReviewNotifications.ts`, `speakingSessionStorage.ts`
│   ├── public/worklets/              # `pcm-processor.js` AudioWorklet for live microphone PCM streaming
│   ├── services/                     # `chatbotService.ts`, `writingEvaluationService.ts`, `speakingAudioService.ts`, `speakingEvaluationService.ts`, `partPracticeHistoryService.ts`
│   ├── types/                        # TypeScript definitions (`supabase.ts`, `speaking.ts`, `community.ts`)
│   └── utils/                        # `mockDb.ts` (localStorage tenant/space DB) & `examDataDispatcher.ts`
│
├── supabase/
│   ├── functions/evaluate-essay/index.ts  # Prompt-only stub (no `Deno.serve` HTTP handler)
│   └── migrations/                   # SQL migrations (telemetry, listening, GT reading, speaking bank, strict RLS, part practice, rewriter history, study plans)
└── docs/                             # Additional SQL schemas, seeds, and `supabase-rls-policies.sql.md`
```

---

## 2. Database & Authentication (Supabase / Google OAuth)

### Files Touching Supabase Client, Auth, or Queries
- **Frontend Singleton & Wrappers:**
  - `frontend/supabaseClient.ts` — Creates the single `supabase` client (`createClient<Database>(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)` with `persistSession: true, autoRefreshToken: true, detectSessionInUrl: true`).
  - `frontend/lib/supabaseClient.ts` — Re-exports `{ supabase }` from `../supabaseClient` (no duplicate runtime client).
  - `frontend/types/supabase.ts` — Only defines types for `writing_questions`, `writing_submissions`, `ai_evaluations`; all other queries cast `(supabase as any)`.
- **Frontend Auth UI & Context:**
  - `frontend/authContext.tsx` (`AuthProvider`, `useAuth`) — Calls `supabase.auth.getSession()` and `supabase.auth.onAuthStateChange`; clears `stephen_*`, `exam_attempts_*`, `reading_results_*`, `listening_attempt_*`, `writing_attempts_*` from `localStorage` on `signOut()`.
  - `frontend/components/auth/StudentAuthCanvas.tsx` — Mounted at `/login` and `/signup`; handles `signInWithPassword`, `signUp`, `signInWithOAuth({ provider: 'google' })`, `resetPasswordForEmail`.
  - `frontend/components/auth/InstitutionLoginView.tsx` — Mounted at `/institution/login`; checks `mockDb.ts` (`localStorage` tenants), then `supabase.auth.signInWithPassword`, plus Google OAuth.
  - `frontend/components/auth/ForgotPasswordModal.tsx` — Calls `supabase.auth.resetPasswordForEmail`.
  - `frontend/components/auth/ResetPasswordForm.tsx` — Calls `supabase.auth.updateUser({ password })`, but is **orphaned / never imported anywhere**.
  - `frontend/components/auth/StudentLoginModal.tsx` — Redirects to `/login` or `/signup` via `pushState`.
  - `frontend/components/AuthGateway.tsx`, `frontend/components/AuthOverlay.tsx`, `frontend/app/*`, `frontend/pages/*` — Unused legacy auth files.
- **Backend Auth & Supabase Clients:**
  - `backend/app/services/supabase_service.py` — Initializes backend `supabase` singleton with `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (bypasses RLS).
  - `backend/app/core/auth.py` — `decode_supabase_jwt` / `get_current_user` / `get_current_user_optional` verifying Bearer JWTs via `PyJWKClient` (`ES256`) or `SUPABASE_JWT_SECRET` (`HS256`).
  - `backend/app/api/routes/auth.py` + `backend/app/services/auth_service.py` — Legacy SQLite-based local auth (`/api/auth/*`), unused by frontend and incompatible with Supabase JWTs.
- **Frontend Components/Services Querying Supabase Directly:**
  - Exam runners & hubs: `IELTSListeningExam.tsx`, `IELTSReadingExam.tsx`, `IELTSWritingExam.tsx`, `SpeakingExamWorkspace.tsx`, `AISpeakingPartnerView.tsx`, `DynamicRightPanel.tsx`, `useExamData.ts`, `examDataDispatcher.ts`.
  - Analytics, history & telemetry: `telemetryEgress.ts` (`lib/` & `services/telemetry/`), `writingEvaluationService.ts`, `partPracticeHistoryService.ts`, `teacherReviewNotifications.ts`, `useCoachingTelemetry.ts`, `IELTSAnalysisView.tsx`, `ListeningAnalysisModal.tsx`, `ListeningHistoryMatrix.tsx`, `ReadingHistoryMatrix.tsx`, `WritingHistoryMatrix.tsx`, `SpeakingHistoryMatrix.tsx`, `PartPracticeHistoryMatrix.tsx`, `ModuleHistorySection.tsx`, `UnifiedEvaluationStudio.tsx`, `Student360AuditModal.tsx`.
  - Chatbot & Community: `RayanChatContext.tsx`, `AIIELTSChatbotView.tsx`, `CohortCommunityPage.tsx`, `AcademicQAForum.tsx`, `CohortBatchChat.tsx`, `CohortTopHeader.tsx`, `GlobalUserDiscoveryBar.tsx`, `LiveActivityTicker.tsx`, `MessagesWorkspaceView.tsx`.
- **Backend Routes/Services Querying Supabase:**
  - `ielts.py`, `speaking.py`, `writing_studio.py`, `study_plan.py`, `overview.py`, `chatbot_service.py`.

### Supabase Tables, Storage Buckets & RPCs Referenced in Code
- **Tables defined in `supabase/migrations/` or `docs/*.sql`:**
  - `exam_attempts`, `part_practice_attempts`, `writing_submissions`, `writing_questions`, `speaking_submissions`, `speaking_questions`, `speaking_sessions`, `ai_evaluations`, `rewriter_history`, `study_plans`, `study_plan_tasks`, `handwritten_submissions`, `teacher_evaluations`, `cohorts`, `cohort_members`, `cohort_recordings`, `cohort_benchmarks`, `cohort_posts`, `cohort_replies`, `cohort_activities`, `conversations`, `conversation_participants`, `chat_messages`.
  - Seeded/altered in `docs/` & `scripts/` (missing base `CREATE TABLE` in `supabase/migrations/`): `exams`, `tests`, `passages`, `sections`, `question_groups`, `questions`.
- **Tables queried in code with NO schema/migration found in repo (or mismatched names):**
  - `student_disputes` (`telemetryEgress.ts`, `useCoachingTelemetry.ts`, `UnifiedEvaluationStudio.tsx`)
  - `student_notifications` (`teacherReviewNotifications.ts`)
  - `user_profiles` (`backend/app/api/routes/speaking.py:1030`)
  - `profiles` (`CohortTopHeader.tsx`, `GlobalUserDiscoveryBar.tsx` — only `ALTER TABLE` exists in migrations)
  - `students` (`Student360AuditModal.tsx`)
  - `writing_attempts` (`writingEvaluationService.ts`, `WritingHistoryMatrix.tsx`)
  - `chat_sessions` (`RayanChatContext.tsx`)
  - `cohort_post_replies` (`AcademicQAForum.tsx` — typo for `cohort_replies`)
  - `exam_passages`, `reading_passages`, `exam_questions`, `reading_questions`, `question_explanations` (`useExamData.ts`)
- **Storage Buckets:**
  - `handwritten_essays` (defined in `20261001_telemetry_pipeline.sql`)
  - `speaking_audio` (defined in `20261001_telemetry_pipeline.sql`)
  - `listening-audio` (defined in `20261005_add_listening_audio_url.sql`)
  - `chat-audio` (`CohortBatchChat.tsx` — **NOT defined in any SQL migration**; upload fails and falls back to ephemeral blob URL)
- **RPCs:**
  - `increment_post_upvote` (`AcademicQAForum.tsx:145`) — **NOT defined in any SQL file**.

### Google OAuth & Auth Security / Bug Findings
- **Env Variable Names Used for Auth:**
  - Frontend: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (plus unused `SUPABASE_JWT_SECRET` in `frontend/.env.local`).
  - Backend: `SUPABASE_URL`, `SUPABASE_JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`.
- **OAuth Redirect URLs & Callback Handling:**
  - `StudentAuthCanvas.tsx:70`: `redirectTo: `${window.location.origin}/``
  - `InstitutionLoginView.tsx:74`: `redirectTo: window.location.origin + '/org-space'`
  - `AuthOverlay.tsx:89` (unused): `redirectTo: window.location.origin`
  - **No explicit `/auth/callback` route or `exchangeCodeForSession()` handler exists;** the app relies purely on `detectSessionInUrl: true` + `authContext.tsx` listeners. Any Supabase Dashboard mismatch on `Site URL` or `Redirect URLs` (e.g., `http://localhost:3000/**` vs `http://localhost:5173/**` vs deployed Vercel domain) or OAuth error query params (`?error=`) is never surfaced by a callback handler.
- **Critical Auth & RLS Mismatches / Bugs:**
  1. **Broken Password Recovery:** `ForgotPasswordModal.tsx` and `StudentAuthCanvas.tsx` send `redirectTo: `${window.location.origin}/login?recovery=true`` (with hardcoded fallback `'https://stephen-ai.com/login?recovery=true'`), **but** `App.tsx` and `StudentAuthCanvas.tsx` ignore `?recovery=true` and `PASSWORD_RECOVERY` events, and `ResetPasswordForm.tsx` is never mounted anywhere.
  2. **Insecure Institution Demo Backdoor (`InstitutionLoginView.tsx:153-172`):** If Supabase login fails, **any** email containing `'admin'`, `'institution'`, or `'.edu'` with **any arbitrary password** is granted `org_manager` access (`stephen_active_tenant_session` in `localStorage`). Moreover, `/org-space` and `/super-admin` in `App.tsx` do not verify Supabase authentication or roles at all.
  3. **Institution OAuth Misrouting:** `InstitutionLoginView.tsx` Google OAuth redirects to `/org-space`, which sets `isOrgManager = true` without creating `stephen_active_tenant_session` or checking faculty/org role.
  4. **JWT Signature Bypass Fallback (`backend/app/core/auth.py:57-64`):** If `SUPABASE_URL` and `SUPABASE_JWT_SECRET` are missing at import time (note `auth.py` does NOT call `load_dotenv()`), `decode_supabase_jwt` falls back to `verify_signature: False`, accepting forged JWTs.
  5. **Strict RLS vs Frontend/Backend Schema Mismatches:**
     - `20261014_enforce_strict_multi_tenant_rls.sql` requires `auth.uid() = user_id` on `exam_attempts`, `writing_submissions`, `speaking_submissions`, `part_practice_attempts`, etc. Unauthenticated writes (`user_id: null` in `IELTSWritingExam.tsx`, `SpeakingExamWorkspace.tsx`, `IELTSListeningExam.tsx`) and cross-student teacher browser reads (`useCoachingTelemetry.ts:173`) fail under RLS.
     - `IELTSWritingExam.tsx:526-538` inserts nonexistent columns (`overall_band`, `time_spent`, `details`) into `exam_attempts`.
     - `overview.py:47` queries nonexistent `duration_seconds` (actual column: `time_spent_seconds`) on `part_practice_attempts`, silently failing and returning `drills = []`.
     - `chatbot_service.py:109,157,190` queries nonexistent `user_email` on `exam_attempts` / `speaking_submissions` and `essay_text` on `writing_submissions`.
     - `AcademicQAForum.tsx`, `CohortBatchChat.tsx`, `MessagesWorkspaceView.tsx`, and `LiveActivityTicker.tsx` insert non-UUID IDs (`'current-user-id'`), omit `NOT NULL` `author_id`/`user_id`, and reference nonexistent columns (`sender_name`, `is_pinned`, `cohort_post_replies`).

---

## 3. Backend API & AI Features Inventory

### Complete Backend Route Inventory & Frontend Callers

| Method & Endpoint | Backend Source | Auth | Frontend Caller(s) |
|---|---|---|---|
| `GET /api/health` | `backend/app/main.py:62` | None | None |
| `GET /api/transcript` | `backend/app/api/routes/videos.py:16` | None | `Workspace.tsx:322` |
| `POST /api/chapters` | `backend/app/api/routes/videos.py:26` | None | None (returns 6 hardcoded labels in `video_service.py`) |
| `POST /api/video/summary` | `backend/app/api/routes/ai_features.py:12` | `get_current_user` | `TutorPanel.tsx:921` (**BROKEN: omits Bearer token → 401**) |
| `POST /api/video/flashcards` | `backend/app/api/routes/ai_features.py:30` | `get_current_user` | `TutorPanel.tsx:792` (**BROKEN: omits Bearer token → 401**) |
| `POST /api/video/quiz` | `backend/app/api/routes/ai_features.py:51` | `get_current_user` | `TutorPanel.tsx:308` (**BROKEN: omits Bearer token → 401**) |
| `POST /api/video/notes` | `backend/app/api/routes/ai_features.py:69` | `get_current_user` | None |
| `POST /api/video/rag-query` | `backend/app/api/routes/ai_features.py:87` | `get_current_user` | None |
| `POST /api/video/index-transcript` | `backend/app/api/routes/ai_features.py:115` | `get_current_user` | `TutorPanel.tsx:733` (**BROKEN: omits Bearer token → 401**) |
| `GET /api/video/index-status` | `backend/app/api/routes/ai_features.py:136` | `get_current_user` | `TutorPanel.tsx:520` (**BROKEN: omits Bearer token → 401 + `NameError` at line 149 (`video_id`)**) |
| `GET /api/video/features` | `backend/app/api/routes/ai_features.py:165` | `get_current_user` | `TutorPanel.tsx:580,680` (**BROKEN: omits Bearer token → 401**) |
| `POST /api/user/recent-video` | `backend/app/api/routes/recent_videos.py:12` | `get_current_user` | `Dashboard.tsx:294` (**BROKEN: omits Bearer token → 401**) |
| `GET /api/user/recent-videos` | `backend/app/api/routes/recent_videos.py:21` | `get_current_user` | `Dashboard.tsx:178` (**BROKEN: omits Bearer token → 401**) |
| `DELETE /api/user/recent-videos/{record_id}` | `backend/app/api/routes/recent_videos.py:29` | `get_current_user` | None |
| `POST /api/auth/signup`, `/login`, `/logout`, `GET /session` | `backend/app/api/routes/auth.py` | Local SQLite session | None (legacy unused routes) |
| `POST /api/ielts/evaluate` | `backend/app/api/routes/ielts.py:298` | `get_current_user` | `IELTSWritingExam.tsx:356` (sends JWT) |
| `GET /api/user/diagnostic-summary`, `/api/ielts/user/diagnostic-summary` | `backend/app/api/routes/ielts.py:570-571` | `get_current_user` | None |
| `WS /api/ielts/ws/speaking-session` | `backend/app/api/routes/speaking.py:258` | `?token=` JWT | `AISpeakingPartnerView.tsx:1176`, `LexiSpeakStudio.tsx:447` |
| `POST /api/ielts/evaluate-speaking` | `backend/app/api/routes/speaking.py:1098` | `get_current_user` | `AISpeakingPartnerView.tsx:1686` (JWT), `SpeakingExamWorkspace.tsx:624,823` (JWT), `LexiSpeakStudio.tsx:555` (**NO JWT → 401**), `NewSpeakingExamRunner.tsx:315` (**NO JWT → 401**) |
| `POST /api/chatbot/chat` | `backend/app/api/routes/chatbot.py:27` | **NONE (IDOR)** | `chatbotService.ts:41` (`IELTSAdvisorDrawer.tsx`, `RayanChatContext.tsx` / `AIIELTSChatbotView.tsx`) |
| `GET /api/chatbot/conversations*`, `DELETE .../conversations/{id}`, `POST .../clear` | `backend/app/api/routes/chatbot.py:68,84,99,114` | **NONE (IDOR)** | `chatbotService.ts:69,81,93,101` |
| `POST /api/ielts/writing/diagnostic` | `backend/app/api/routes/writing_studio.py:107` | `get_current_user` | `AIRewriterView.tsx:262` (sends JWT) |
| `POST /api/ielts/writing/generate-model` | `backend/app/api/routes/writing_studio.py:228` | `get_current_user` | `AIRewriterView.tsx:362` (sends JWT) |
| `GET /api/ielts/writing/history` | `backend/app/api/routes/writing_studio.py:366` | `get_current_user` | `AIRewriterHistoryModal.tsx:54` (sends JWT) |
| `POST /api/ielts/writing/ocr-transcribe` | `backend/app/api/routes/writing_studio.py:378` | `get_current_user_optional` | `AIRewriterView.tsx:504` (sends JWT) |
| `GET /api/study-plan/active`, `POST /generate`, `PATCH /tasks/{id}/toggle`, `DELETE /active` *(also `/study-plan/*`)* | `backend/app/api/routes/study_plan.py:73,129,294,319` | `get_current_user` | `StudyPlanView.tsx:167,322`, `StudyPlanOnboardingWizard.tsx:51` (sends JWT) |
| `GET /api/overview/metrics` | `backend/app/api/routes/overview.py:27` | `get_current_user` | `Overview.tsx:80` (sends JWT) |

*Note:* `RayanChatContext.tsx:216` falls back to `POST /api/chat/message`, which does **not** exist on the backend. `AddContentView.tsx`, `DebateView.tsx`, and `TutorPanel.tsx` also call `@google/genai` directly in the browser using `VITE_GEMINI_API_KEY`. `supabase/functions/evaluate-essay/index.ts` is an unwired prompt-only stub.

### AI Features Status Matrix

1. **Writing Grading / OCR / Custom Prompt**
   - **Essay Grading (`IELTSWritingExam.tsx` → `POST /api/ielts/evaluate`):** **`[WORKING REAL AI]`**  
     Calls Gemini `generate_json` (`ielts.py:368`) with deterministic `<35 words` Band-1.5 gating and writes to Supabase `ai_evaluations` and `writing_submissions`.  
     *Bug:* `ielts.py` returns criterion keys `criteria.ta.score`, `cc`, `lr`, `gra`, whereas `IELTSWritingExam.tsx:393-398` reads `criteria.taskAchievement`, `coherenceCohesion`, `lexicalResource`, `grammaticalRange` — silently defaulting all 4 criterion scores to `6.5` in local state.
   - **OCR Transcription (`AIRewriterView.tsx` → `POST /api/ielts/writing/ocr-transcribe`):** **`[WORKING REAL AI]`**  
     Uses Gemini Vision (`types.Part.from_bytes` + `llm_service.generate()`) in `writing_studio.py:378-415`. Silently falls back to `SAMPLE_ESSAYS[taskType].text` on non-200 HTTP responses (`AIRewriterView.tsx:521-525`).
   - **Handwritten Scanner (`PaperEssayScanner.tsx`):** **`[HARDCODED / MOCK DATA]`**  
     Unmounted/unused component; ignores uploaded files, injects `MOCK_SAMPLES[0].transcription` after a 1.5s timeout, hardcodes `aiBandScore: 6.5`, and never calls `/api/ielts/writing/ocr-transcribe` or `/api/ielts/evaluate`.
   - **Evaluation Viewer (`WritingEvaluationCanvas.tsx`):** **`[HARDCODED / MOCK DATA]`** *(fallback)*  
     Reads Supabase `writing_attempts` / `writing_submissions` via `writingEvaluationService.ts`, but synthesizes deterministic mock rubrics (`buildSynthesizedEvaluation`) and static Band-9 essays when fields are missing.
   - **Custom Prompt (`CustomPromptModal` in `modals.tsx`, `grading_service.py`, `supabase/functions/evaluate-essay/index.ts`):** **`[BROKEN / UNWIRED]`**  
     `CustomPromptModal` is unused (`onCtaClick={onClose}`), `grading_service.py` is 0 bytes, and the Edge Function has no HTTP handler.

2. **Textbook-Grounded Error Inspector (RAG)**
   - **Classification:** **`[HARDCODED / MOCK DATA]`** (UI) / **`[BROKEN / UNWIRED]`** (Backend)
   - `frontend/components/enterprise/curriculum/InstituteKnowledgeBase.tsx` (re-exported by `CurriculumAssetsView.tsx` and rendered in `OrgSpaceView.tsx`) uses hardcoded `INITIAL_BOOKS`, a `setInterval` mock vectorization progress bar, hardcoded `SimulationPreview` diagnostics, and fake save/sync toasts with **zero** API calls.
   - `backend/app/services/rag_service.py` is **empty (0 bytes)**.
   - The only working RAG stack (`rag_agent_service.py` + `db_service.py` ChromaDB Cloud + `embedding_service.py` SiliconFlow `Qwen/Qwen3-Embedding-8B` + `ai_client.py` OpenRouter) is scoped exclusively to YouTube transcripts in `ai_features.py` (`/api/video/*`) — and is currently broken from the frontend because `TutorPanel.tsx` omits Bearer auth headers (401) and `/api/video/index-status` has a `NameError` (`video_id` vs `videoId`).

3. **AI Speaking Partner**
   - **Live Voice Partner (`AISpeakingPartnerView.tsx` → `WS /api/ielts/ws/speaking-session` & `POST /api/ielts/evaluate-speaking`):** **`[WORKING REAL AI]`** *(on localhost with valid login)* / **`[BROKEN / UNWIRED]`** *(on Vercel production)*
     - Backend (`speaking.py:258`) streams bidirectional audio with Gemini Live (`FALLBACK_LIVE_MODELS`: `gemini-2.5-flash-native-audio-preview-12-2025`, `gemini-2.5-flash-native-audio-latest`, `gemini-2.5-flash-native-audio-preview-09-2025`). *Bug:* `_build_examiner_system_instruction` hardcodes `"Farhan Tanvir Ayon"` / `"Dhaka, Bangladesh"` instead of using `candidate_name`.
     - Multi-question evaluation (`speaking.py:932-950`) tries only `eval_models[0]` without retrying and silently falls back to `build_fallback_question_evaluation()` (hardcoded `"I would like to elaborate on..."` and `6.5`/`7.0` scores) on error.
     - Frontend `AISpeakingPartnerView.tsx:12` defaults `API_BASE` to `'http://localhost:8000'` when `VITE_API_URL` is unset (and falls back to `token = 'dev'` at line 1166, which backend rejects with WS 1008). On production failure, it falls back to client-side `buildInstantTranscriptEvaluation()`.
   - **Speaking Exam Workspace (`SpeakingExamWorkspace.tsx`):** **`[WORKING REAL AI]`** *(post-exam)*  
     Examiner voice is browser `window.speechSynthesis` (not Gemini Live), while evaluation calls `POST /api/ielts/evaluate-speaking` with JWT.
   - **Legacy Speaking Runners (`LexiSpeakStudio.tsx` / `NewSpeakingExamRunner.tsx`):** **`[BROKEN / UNWIRED]`**  
     Both call `POST /api/ielts/evaluate-speaking` without `Authorization` headers (401), and `LexiSpeakStudio.tsx` opens `wss://${window.location.host}/api/ielts/ws/speaking-session` which fails through Vercel HTTP rewrites.

4. **Study Plan / Schedule AI**
   - **Classification:** **`[WORKING REAL AI]`** *(with silent hardcoded fallback)*
   - `StudyPlanOnboardingWizard.tsx` → `POST /api/study-plan/generate` and `StudyPlanView.tsx` → `GET /api/study-plan/active` & `PATCH /api/study-plan/tasks/{id}/toggle` send valid JWTs.
   - `study_plan.py` invokes `llm_service.generate_json`, falls back to legacy `google.generativeai` (`gemini-2.5-flash`), and persists to Supabase `study_plans` & `study_plan_tasks`. If both LLM calls fail, it silently inserts a hardcoded 10-item `sample_curriculum`.

5. **AI Rewriter / IELTS Chatbot**
   - **AI Rewriter (`AIRewriterView.tsx` + `AIRewriterHistoryModal.tsx` → `writing_studio.py`):** **`[WORKING REAL AI]`** *(with silent static fallback)*  
     Calls `/api/ielts/writing/diagnostic`, `/generate-model`, `/ocr-transcribe`, and `/history` with JWT, running Gemini and saving to Supabase `rewriter_history`. Both backend and frontend fall back to static diagnostics/essays on failure.
   - **IELTS Chatbot (`AIIELTSChatbotView.tsx` / `IELTSAdvisorDrawer.tsx` / `RayanChatContext.tsx` → `chatbotService.ts` → `chatbot.py` + `chatbot_service.py`):** **`[WORKING REAL AI]`** *(with security/DB gaps)*  
     Uses Gemini (with OpenRouter fallback) and SQLAlchemy `ielts_advisor_conversations`. However, `chatbot.py` has **no authentication** (accepts arbitrary `user_email` — IDOR), and `_fetch_student_memory` queries nonexistent `user_email` / `essay_text` columns in Supabase.

---

## 4. Deployment & Connection Diagnostic

### Frontend → Backend Connection Pattern
- **Relative `/api/...` calls** (`Overview.tsx`, `StudyPlanView.tsx`, `AIRewriterView.tsx`, `chatbotService.ts`, `IELTSWritingExam.tsx`, `SpeakingExamWorkspace.tsx`, `Dashboard.tsx`, `TutorPanel.tsx`, `LexiSpeakStudio.tsx`):
  - **Local dev (`vite.config.ts`):** Proxied to `http://localhost:8000` (and `/api/ielts/ws` → `ws://localhost:8000`).
  - **Vercel prod (`vercel.json` & `frontend/vercel.json`):** HTTP `/api/:match*` rewritten to `https://stephen-by-google.onrender.com/api/:match*`. **WebSockets (`wss://`) are NOT proxied by Vercel rewrites**, breaking `LexiSpeakStudio.tsx`.
- **Hardcoded `localhost:8000` fallback (`AISpeakingPartnerView.tsx:12`):**
  - `const API_BASE = import.meta.env?.VITE_API_URL || process.env?.NEXT_PUBLIC_API_URL || 'http://localhost:8000';`
  - Neither `frontend/.env` nor `frontend/.env.local` defines `VITE_API_URL` (`FASTAPI_URL` is set in `.env.local` instead, which Vite ignores). Production Vercel builds without `VITE_API_URL` send Live Speaking HTTP/WS requests directly to `http://localhost:8000` / `ws://localhost:8000` in the user's browser and fail.
- **Client-side Gemini Key Exposure:**
  - `frontend/vite.config.ts:25-26` embeds `GEMINI_API_KEY` into `process.env.API_KEY` / `process.env.GEMINI_API_KEY`, and `AddContentView.tsx`, `DebateView.tsx`, `TutorPanel.tsx` use `import.meta.env.VITE_GEMINI_API_KEY` directly in browser SDK calls.

### Backend CORS Configuration (`backend/app/main.py:40-47`)
```python
allow_origin_regex=r"https://.*\.vercel\.app",
allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
allow_credentials=True,
allow_methods=["*"],
allow_headers=["*"],
```
- **Gaps:** Does not include `http://localhost:5173` / `http://127.0.0.1:5173` (default Vite port if `vite.config.ts` changes or runs elsewhere) or custom production domains (e.g., `stephen-ai.com`).

### Cloud Deployment Crash & Failure Risks (Railway / Render / Vercel)
1. **Empty `backend/Dockerfile` (0 bytes) & missing `railway.json` / `render.yaml` / `Procfile`:** Docker deployments fail immediately; native Python builds require manual start command (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`).
2. **Import-Time Startup Crash (`main.py`, `db_service.py`, `embedding_service.py`):**
   - `main.py:8` imports route modules (`ai_features` → `rag_agent_service` → `db_service` & `embedding_service`) **before** `load_dotenv()` runs at `main.py:11`.
   - `db_service.py:15-31` and `embedding_service.py:14-18` `raise ValueError(...)` at import time if `CHROMA_API_KEY`, `CHROMA_TENANT`, `CHROMA_DATABASE`, or `SILICONFLOW_API_KEY` are unset. Missing any of those 4 keys crashes the entire backend on boot.
3. **Auth Import Order Risk (`backend/app/core/auth.py:14-16`):**
   - Reads `SUPABASE_URL` and `SUPABASE_JWT_SECRET` at import time without `load_dotenv()`. If imported before `load_dotenv()` (e.g., via `main.py:8` before `main.py:11`), `jwks_client` is `None` and `decode_supabase_jwt` falls back to `verify_signature: False`.
4. **Ephemeral SQLite & Postgres Transaction Bug (`session.py`, `config.py`):**
   - If `DATABASE_URL` is omitted in cloud env vars, `config.py:17` defaults to `sqlite+aiosqlite:///./stephen.db`, wiping `ielts_advisor_conversations`, `recent_videos`, and `ai_results` on every redeploy.
   - `session.py:50-66` (`backfill_user_email`) executes `ALTER TABLE ... ADD COLUMN` inside a transaction that aborts on Postgres when the column already exists (`InFailedSQLTransactionError`), and hardcodes `BACKFILL_TARGET = "ayonburg@gmail.com"`.
5. **Concurrent Disk Write (`speaking.py:343`):**
   - Writes `debug_gemini_audio.wav` to CWD on every WebSocket connection, causing race conditions under concurrent users.
6. **Non-Standard Gemini Model IDs (`speaking.py:949,1187`, `chatbot_service.py:264`):**
   - Hardcoded fallback lists include invalid/non-standard model strings (`gemini-3.8-flash`, `gemini-3.5-flash`, `gemini-3.1-flash-lite`) and `TutorPanel.tsx` references `gemini-3-flash-preview` / `gemini-3-pro-preview`.

---

## 5. Sidebar & Module Status

### Active Sidebar Navigation (`frontend/components/Sidebar.tsx` → `frontend/components/Dashboard.tsx`)
*(With `DORMANT_NAV_ENABLED = true` in `frontend/components/dormantNav.ts`, 8 legacy keys—`add_courses`, `competitions`, `consult_professors`, `edgram`, `discover`, `learning_methods`, `tracker`, `research_lab`—are hidden and redirect to `AddContentView`.)*

| Section / Label | Key | Rendered Component in `Dashboard.tsx` | Status / Backing |
|---|---|---|---|
| **Overview** | `sandbox` | `Overview` (`components/Overview.tsx`) | Live `GET /api/overview/metrics` + static feature-voting state |
| **Study Plan** | `study_plan` | `StudyPlanView` | Live Supabase-backed AI (`study_plan.py`) |
| **Mock Tests → Full Cambridge Mock** | `full_cambridge_mock` | `FullMockTestHub` → `IELTSSimulationRunner` | Built (runs L→R→W→S; completion counts `0/4 done` hardcoded) |
| **Mock Tests → Speaking Studio** | `speaking_studio` | `SpeakingHubView` (`src/components/...`) | Built (Supabase `speaking_questions` + `SpeakingExamWorkspace`) |
| **Mock Tests → Listening** | `listening_engine` | `ListeningHubView` | Built (Supabase `listening-audio` + Cambridge 7 Test 1 fallback) |
| **Mock Tests → Reading** | `reading_hub` | `ReadingHubView` | Built (Supabase passages + static Cambridge 7–9 fallback) |
| **Mock Tests → Writing Class** | `writing_lab` | `WritingHubView` | Built (Supabase `writing_questions` + `/api/ielts/evaluate`) |
| **Part Practice** | `part_practice` | `PartPracticeHub` | Parts tab built; **Question Type tab broken** (defaults all drills to Book 7 Test 1 Part 1) |
| **AI Speaking Partner** | `ai_speaking_partner` | `AISpeakingPartnerView` (`src/components/...`) | Real-time Gemini Live WS (works locally; broken on Vercel without `VITE_API_URL`) |
| **AI Rewriter** | `ai_rewriter` | `AIRewriterView` | Live AI diagnostic, Band-9 model, history, and Vision OCR |
| **AI IELTS Chatbot** | `ai_ielts_chatbot` | `AIIELTSChatbotView` | Live AI advisor (`chatbot.py` unauthenticated + Supabase/SQLite) |
| **Free Content Library** | `free_content_library` | `FreeContentLibraryView` | Static YouTube curriculum data |
| **My Reports** | `my_reports` | `IELTSEvaluationHub` (`initialView="dashboard"`) | Gated behind `farmgate` workspace; reads `localStorage` (`readAttempts()`) + static subskills |
| **Leaderboard** | `leaderboard` | `LeaderboardView` | Hardcoded mock leaderboard arrays |
| **Streaks** | `streaks` | `StreaksView` | Hardcoded constants (`0` streak, static calendar) |
| **Test Repetition** | `spaced_repetition` | `SpacedRepetitionEngine` | Hardcoded demo SRS cards/decks/heatmap |
| **Student Portal** | `student_portal` | `StudentPortal` | Hardcoded demo student portal data |
| **Cohort Community** | `community` | `CohortCommunityPage` | Hybrid mock seed + partial Supabase queries (broken schema/UUIDs in chat & Q&A) |
| **Add Content** | `add_content` | `AddContentView` (or institutional view) | YouTube study workspace (direct browser Gemini + unauthenticated `/api/video/*` calls) |
| **Project** | `projects` | `ProjectsView` | Static seed projects |
| **Speak UI Restore** | `speak_ui_restore` | `SpeakUIRestore` → `IELTSSpeakingExam` → `LexiSpeakStudio` | Legacy Gemini Live WS runner (**401 on evaluation**, broken WS on Vercel) |
| **Learning Method** | `learning_methods_1` | `LearningMethods1View` | Static methodology showcase |
| **Spaces** (Personal) | `space_<id>` | `SpaceView` | `localStorage` (`utils/mockDb.ts`) |
| **Help & Tools** | `support`, `feedback`, `quick_guide`, `chrome_extension`, `invite_earn` | `SupportView`, Modals, `"Coming Soon"` div, `InviteEarnView` | Static / placeholder (`chrome_extension` is `"Chrome Extension Coming Soon"`) |
| **Profile Menu** | `profile_workspace`, `settings`, `pricing`, `history`, `landing` | `ProfileWorkspace`, `SettingsModal`, `PricingView`, `HistoryView`, `LandingPage` | Local state / modals |

### IELTS Modules Built vs. Placeholder Summary
- **Built & Functional (with local fallback):**
  - **Listening:** `ListeningHubView` + `ExamLauncherFlow` + `IELTSListeningExam` + `ListeningAnalysisModal` + `ListeningHistoryMatrix`. (`Custom AI` button is a beta toast.)
  - **Reading:** `ReadingHubView` + `ExamLauncherFlow` + `IELTSReadingExam` + `ReadingExamResultsView` / `IELTSAnalysisView` + `ReadingHistoryMatrix`. (Dictionary uses `MOCK_DICTIONARY`; `Custom AI` is a beta toast.)
  - **Writing:** `WritingHubView` + `IELTSWritingExam` + `AIRewriterView` (including live Gemini Vision OCR). (Criterion key mismatch causes `IELTSWritingExam` local criteria to default to `6.5`; `PaperEssayScanner.tsx` is orphaned/mocked.)
  - **Speaking:** `SpeakingHubView` + `SpeakingExamWorkspace` + `SpeakingAnalysisView` / `SpeakingEvaluationCanvas` AND `AISpeakingPartnerView` (Gemini Live WebSocket). (`LexiSpeakStudio.tsx` & `NewSpeakingExamRunner.tsx` fail auth on evaluate; `AISpeakingPartnerView` hardcodes `localhost:8000` without `VITE_API_URL`.)
  - **Full Mock:** `FullMockTestHub` + `IELTSSimulationRunner` chaining Listening → Reading → Writing → Speaking.
  - **Part Practice:** `PartPracticeHub` **Parts** tab works for L/R/W/S via `mode="part-practice"`. **Question Type** tab is a placeholder/stub that always launches Book 7 Test 1 Part 1.
- **Placeholder / Mock-Only / Unwired:**
  - **Textbook-Grounded Error Inspector (RAG):** `InstituteKnowledgeBase.tsx` is pure frontend mock data; `rag_service.py` is 0 bytes.
  - **Spaced Repetition (`SpacedRepetitionEngine.tsx`), Leaderboard (`LeaderboardView.tsx`), Streaks (`StreaksView.tsx`), Student Portal (`StudentPortal.tsx`), Custom Prompt (`CustomPromptModal`):** Static mock UIs without backend persistence.
