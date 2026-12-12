# Enterprise Gap & Codebase Diagnostic Report

**Audit Scope:** Strictly read-only end-to-end inspection of Frontend (`frontend/`), Backend (`backend/`), AI pipelines, Supabase project `hucadzqsqsfqgmwnpipp`, and all 3 tiers (Student Panel, `/org-space`, `/superadmin`).  
**Verification Baseline at Time of Audit:**
- `cd frontend; npx tsc --noEmit` → exit `0`
- `cd frontend; npm run build` → exit `0` (`dist/assets/index-BP0r4WWk.js`: `5,616.59 kB` / gzip `1,147.78 kB`)
- `cd backend; .\.venv\Scripts\python.exe -c "from app.main import app"` → exit `0` (`OK 19` routers)
- `GET http://127.0.0.1:8000/api/health` → `200 {"status":"ok"}`
- `GET http://127.0.0.1:8000/api/superadmin/overview` (unauthenticated) → `401`

---

## 1. Full Architecture Snapshot

### 1.1 Directory Map & Runtime Stack
| Layer | Stack & Config | Entry / Key Directories |
| :--- | :--- | :--- |
| **Frontend SPA** | React `19.2.0`, TypeScript `~5.8.2`, Vite `6.2.0`, `@supabase/supabase-js ^2.108.2`, `framer-motion`, `lucide-react`, `sonner` | `frontend/App.tsx`, `frontend/authContext.tsx`, `frontend/workspaceContext.tsx`, `frontend/src/config/api.ts`, `frontend/vercel.json` |
| **Backend API & WS** | FastAPI + Uvicorn (`0.0.0.0:8000`), `google-genai`, `pyjwt[crypto]`, `supabase>=2.0.0`, SQLAlchemy `asyncio` + `aiosqlite` | `backend/app/main.py`, `backend/app/core/auth.py`, `backend/app/core/config.py`, `backend/app/api/routes/*.py`, `backend/app/services/*.py` |
| **Primary Data Store** | Managed Supabase PostgreSQL + Auth + Storage (`hucadzqsqsfqgmwnpipp`) | 31 tables in `public` schema accessed via Supabase JS SDK (frontend) & service-role client (backend) |
| **Secondary Local DB** | SQLite (`DATABASE_URL=sqlite+aiosqlite:///./stephen.db` default) | `backend/app/db/models.py`, `backend/app/db/session.py` (`ai_results`, `recent_videos`, legacy `users`/`auth_sessions`, `ielts_advisor_conversations`) |

### 1.2 Active Route Surface (Verified via `App.tsx` & FastAPI `/openapi.json`)
- **Public / Auth Routes (Frontend):** `/` (`LandingPage`), `/login`, `/signup`, `/institution/login`, `/request-workspace` (3-step wizard), `/join-org?token=...`, `/auth/callback`, `/pricing`.
- **Tier 1 — Super Admin (`/superadmin`):** 6 live tabs (`Platform Overview`, `Workspace Requests`, `Organizations & Quotas`, `Global Student Directory`, `Platform Admins`, `Audit Logs`) backed by `/api/superadmin/*` (12 endpoints) + `/api/public/workspace-requests*` (2 endpoints).
- **Tier 2 — Coaching Workspace (`/org-space`):** 4 core tabs + Team tab (`overview_main`, `batch_roster`, `evaluation_studio`, `vector_repos`, `team_partners`) + Super Admin `?org_id=` inspection mode backed by `/api/org/*` (23 endpoints).
- **Tier 3 — Student Panel (`Dashboard.tsx` + `Sidebar.tsx`):** Overview, Study Plan, Full Cambridge Mock, Listening, Reading, Writing, Speaking Studio, Part Practice, AI Speaking Partner, AI Rewriter, AI IELTS Tutor (`chatbot`), My Reports (`IELTSEvaluationHub` / `IELTSDashboard`), Streaks, Content Library, Leaderboard, Spaced Repetition, Student Portal, Community, Support, Profile.
- **Total FastAPI Endpoints Registered:** 75 OpenAPI HTTP paths (`/api/auth/*`, `/api/chatbot/*`, `/api/ielts/*`, `/api/org/*`, `/api/overview/*`, `/api/public/*`, `/api/study-plan/*`, `/study-plan/*`, `/api/superadmin/*`, `/api/user/*`, `/api/video/*`, `/api/transcript`, `/api/chapters`, `/api/health`) plus WebSocket `/api/ielts/ws/speaking-session`.

### 1.3 Live Supabase Table Inventory (`public` Schema — Verified via `supabase_mcp`)
| Category | Tables (Row Count at Audit) | RLS Enabled |
| :--- | :--- | :--- |
| **Multi-Tenant Enterprise** | `organizations` (2), `batches` (2), `org_members` (3), `invitations` (2), `org_join_requests` (0), `student_notifications` (0) | All `true` |
| **Tier-1 Super Admin** | `platform_admins` (1), `org_provisioning_requests` (1), `platform_audit_logs` (2) | All `true` |
| **Student Attempts & AI** | `exam_attempts` (2), `part_practice_attempts` (0), `writing_submissions` (1), `speaking_submissions` (2), `rewriter_history` (0), `study_plans` (0), `study_plan_tasks` (0), `ai_evaluations` (0), `user_submissions` (0) | All `true` |
| **Cambridge Exam Bank** | `exams` (0), `tests` (0), `passages` (0), `sections` (0), `question_groups` (0), `questions` (0), `writing_questions` (0), `practice_questions` (0) | All `true` (`practice_questions` has `0` policies) |
| **Legacy / Unprotected** | `users` (0), `auth_sessions` (0), `ai_results` (0), `recent_videos` (0), `ielts_advisor_conversations` (0) | **`false` (CRITICAL)** |

### 1.4 AI Service Pipelines
1. **Live Speaking Partner (Gemini Live WebSocket):** `frontend/src/components/ai-speaking-partner/AISpeakingPartnerView.tsx` → inline Blob AudioWorklet PCM capture (`pcmAudioCapture.ts`) → `WS /api/ielts/ws/speaking-session` → Gemini Live model cascade (`speaking.py`) → audio playback + live transcripts → post-call `POST /api/ielts/evaluate-speaking` (Gemini JSON rubric + deterministic fallback) → `speaking_submissions` (now workspace-scoped).
2. **Writing Evaluation & Textbook Citation Matching:** `IELTSWritingExam.tsx` / `PaperEssayScanner.tsx` → `POST /api/ielts/evaluate` → Gemini JSON evaluation (`ielts.py`) + deterministic JSON/regex textbook rule matcher (`rag_service.py`: `TEXTBOOK_RULES` across Pauline Cullen, Cambridge Grammar, Academic Writing for IELTS) → `writing_submissions` & `ai_evaluations`.
3. **AI Rewriter & Multimodal OCR:** `AIRewriterView.tsx` / `PaperEssayScanner.tsx` → `POST /api/ielts/writing/ocr-transcribe` (`gemini` Vision), `/diagnostic`, `/generate-model` (`writing_studio.py`) → `rewriter_history` (now workspace-scoped).
4. **AI Diagnostic Study Plan:** `StudyPlanOnboardingWizard.tsx` → `POST /api/study-plan/generate` (`study_plan.py`) → `google-genai` JSON curriculum + structured fallback → `study_plans` + `study_plan_tasks` (scoped per workspace).
5. **AI IELTS Advisor Chatbot:** `RayanChatContext.tsx` + `chatbotService.ts` → `/api/chatbot/*` (`chatbot_service.py`) → pulls scoped student memory from Supabase + generates reply via Gemini (`google-genai`) / OpenRouter fallback → stores conversations in **local SQLite** (`IELTSAdvisorConversation`).

---

## 2. Remaining Mock / Static / Unwired Surface Area

Every component below was verified in source code to still use hardcoded arrays, mock helpers, `"Coming Soon"` stubs, or `localStorage`-only state:

| File | Feature / Element | Current Status |
| :--- | :--- | :--- |
| `frontend/components/LeaderboardView.tsx` | `BAND_MOCK_USERS`, `STREAK_GLOBAL_USERS`, `WEEKLY_XP_USERS`, `CURRENT_STREAK_USER` (lines 46–100) | **[PURE MOCK + LOCAL USER]** Competitor rows are static fixtures; only current user's streak/band/XP comes from `streakService.ts`. |
| `frontend/components/enterprise/srs/SpacedRepetitionEngine.tsx` | `BASE_CARDS`, `EXTRA_CARDS`, `HEATMAP` (lines 100–133) | **[PURE MOCK UI]** Flashcards and 30-day review heatmap are hardcoded constants; review ratings are session-local React state (not persisted to Supabase). |
| `frontend/components/enterprise/portal/StudentPortal.tsx` | `PROFILE` (`"Ayon (Farmgate Executive Batch A)"`, line 96), hardcoded `AssignedTask`, `BatchNotice`, `QaThread` | **[PURE MOCK UI]** Hardcoded student profile, mock audio voice notes, and Farmgate mock tasks instead of live org assignments. |
| `frontend/components/ProfileWorkspace.tsx` | `mockTests` array (lines 70–88), hardcoded showcase items | **[MOCK / STATIC DATA]** Displays static Cambridge mock records (`2026-06...`–`2026-08...`) instead of reading live user attempts. |
| `frontend/components/Overview.tsx` | `features` upvote widget (lines 74–78, `handleToggleUpvote`, `handleAddFeature`) | **[LOCAL STATE ONLY]** Roadmap upvotes & submitted feature suggestions live only in component memory and reset on reload. |
| `frontend/components/SubscriptionsView.tsx` | `PRICING_TIERS` (`bKash` / `cards` checkout, line 93, Farmgate feature copy line 69) | **[UI STUB / NO BILLING]** Tier prices and checkout buttons are simulated without Stripe/SSLCommerz/bKash webhook or entitlement syncing. |
| `frontend/components/FreeContentLibraryView.tsx` | Notes panel (`"Notes coming soon"`, line 1555–1558) | **[PARTIAL / COMING SOON]** Curated YouTube video library works; study notes tab renders placeholder text. |
| `frontend/components/Dashboard.tsx` | `create_space`, `chrome_extension` (lines 538–540), `spaces` (`utils/mockDb.ts`) | **[COMING SOON / MOCKDB]** Two sidebar routes render `"Coming Soon"` text; custom Spaces & History depend on `utils/mockDb.ts` (`localStorage`). |
| `frontend/components/QAView.tsx` | `dummyAnswers` (line 17) | **[MOCK DATA]** Uses hardcoded fallback answers. |
| `frontend/components/ResearchLabView.tsx` | `MOCK_LABS`, `MOCK_APPLICATIONS` (lines 35, 77) | **[PURE MOCK UI]** Research Lab sidebar view is static mock cards. |
| `frontend/components/TutorPanel.tsx` / `Workspace.tsx` | `MOCK_QUIZZES`, `MOCK_FLASHCARDS`, `MOCK_SUMMARY`, `MOCK_CHAPTERS` | **[MOCK FALLBACKS]** Legacy YouTube workspace falls back to mock quizzes/chapters if backend transcript fails. |
| `frontend/components/enterprise/ielts/IELTSReadingExam.tsx` | `MOCK_DICTIONARY` (lines 29–35) | **[STATIC SUBSET]** Built-in dictionary lookup contains only a tiny hardcoded word map (~few sample entries). |
| **Unused / Legacy Dead Files on Disk** | `MisconceptionLog.tsx` (`INITIAL_MOCK_DATA`), `OrgManagerView.tsx` (`stephen_mock_library`), `EnterpriseView.tsx`, `ActivationView.tsx`, `OrgAuthModal.tsx`, `utils/mockDb.ts`, `hooks/useCoachingTelemetry.ts` (`SEED_*`), `teacherReviewNotification` (`SEED_TEACHER_REVIEW`) + empty 0-byte backend stubs (`ai.py`, `courses.py`, `hawking.py`, `healt.py`, `security.py`, `modules.py`, `course.py`, `course_service.py`, `grading_service.py`) | **[DEAD CODE BLOAT]** Unused legacy files/empty stubs remain in repo, inflating surface area and confusion. |

---

## 3. Enterprise-Grade Gap Scoring (1–10 per Pillar)

### 3.1 Authentication, Security, RBAC & Supabase RLS Coverage — **Score: 5 / 10**
- **What Works:** `backend/app/core/auth.py` validates Supabase ES256 JWKS / HS256 JWTs (`decode_supabase_jwt`), rejects missing/invalid tokens (`401`), and both `/api/org/*` and `/api/superadmin/*` enforce active `org_members` / `platform_admins` membership on the backend. `/api/ielts/ws/speaking-session` (`speaking.py:277`) verifies JWT on WebSocket handshake (`close code 1008`).
- **Verified Gaps:**
  1. **5 Public Tables With RLS Disabled (`supabase_mcp list_tables`):** `public.users`, `public.auth_sessions`, `public.ai_results`, `public.recent_videos`, and `public.ielts_advisor_conversations` have `rls_enabled = false`, exposing them to any caller holding the public `anon` key.
  2. **Public Permissive Policies on `writing_submissions` (`pg_policies`):** `writing_submissions` has `"Allow public read access"` (`qual = "true"`, roles `{public}`) and `"Allow public insert"` (`with_check = "true"`, roles `{public}`), allowing any unauthenticated or cross-tenant client via Supabase PostgREST to read ALL students' essays or insert arbitrary rows.
  3. **Student Direct-Write `org_id` Spoofing Risk:** Student frontend components (`telemetryEgress.ts`, `partPracticeHistoryService.ts`) insert directly to Supabase with `.insert({ user_id, org_id, workspace_scope })`. Existing RLS on `exam_attempts` / `part_practice_attempts` / `speaking_submissions` only checks `auth.uid() = user_id` — it does **not** verify that `user_id` is an active `org_members` member of `org_id` (nor that the org is `active` and under quota).
  4. **Unauthenticated Cost-Bearing Endpoints:** `POST /api/ielts/writing/ocr-transcribe` (`writing_studio.py:446`) uses `get_current_user_optional` (anyone can burn Gemini Vision quota unauthenticated); `GET /api/transcript` & `POST /api/chapters` (`videos.py:16-32`) have no auth dependency at all.
  5. **Zero Rate Limiting:** Search across `backend/` found zero rate-limiting middleware (`slowapi`, Redis bucket, or FastAPI limiter) on `/api/public/workspace-requests`, `/api/org/invites`, `/api/ielts/*`, or `/api/chatbot/*`.

### 3.2 Multi-Tenancy, Data Isolation & Quota Enforcement — **Score: 6 / 10**
- **What Works:** Clear tenant isolation schema (`organizations`, `batches`, `org_members`, `invitations`, `org_join_requests`, `org_provisioning_requests`), verified `resolve_workspace_scope` + `apply_workspace_filter` across Student and `/org-space` reads, strict personal-vs-enterprise `localStorage` key partitioning, and seat quota checks (`max_students`, `max_staff`) on `org.py` invite/accept/join-decision endpoints + org suspension lock (`status == 'suspended'`).
- **Verified Gaps:**
  1. **Monthly AI Credits Are Metered But NEVER Enforced (`org_quota_service.py:43-88`):** `increment_org_ai_credits()` increments `organizations.used_ai_credits`, but search across `backend/` shows zero checks rejecting evaluations when `used_ai_credits >= monthly_ai_credits` (and `writing_studio.py` + `study_plan.py` don't enforce credit caps before invoking Gemini).
  2. **Client-Side Writes Bypass Suspension & Quota Checks:** Because `exam_attempts`, `part_practice_attempts`, and `writing_submissions` inserts happen directly from the browser via Supabase JS instead of through a backend API, an organization suspended after a student loads the app cannot block direct DB writes at the database layer.
  3. **Non-Atomic Read-Then-Write Counters (`org_quota_service.py:83-86`, seat counts):** Credit increments and seat count checks read current counts then execute `update`/`insert` without PostgreSQL transactions, `SELECT ... FOR UPDATE`, or RPC atomic increments (`used_ai_credits = used_ai_credits + 1`), creating race conditions under concurrent submissions/invites.

### 3.3 AI Pipeline Reliability, Latency, Cost Controls & Error Handling — **Score: 5.5 / 10**
- **What Works:** `llm_service.py` enforces `asyncio.wait_for(..., timeout=30.0)` and falls back cleanly across Gemini models; `speaking.py` cascades across live audio models; `chatbot_service.py` includes OpenRouter fallback; `rag_service.py` never crashes at boot and delivers deterministic Cambridge textbook rules.
- **Verified Gaps:**
  1. **Silent Fake/Fallback Degradation on Production Errors (`writing_studio.py:225`, `speaking.py:1138, 1569`):** If Gemini fails or times out, endpoints swallow the exception and return synthesized fallback band scores/rewrites (e.g., `_fallback_diagnostic`, `_generate_heuristic_speaking_evaluation`) with HTTP `200`, making outages invisible to monitoring and misleading paying users with synthetic feedback.
  2. **Deterministic Rule Matcher vs. True Vector RAG (`rag_service.py`):** `rag_service.py` (`588` lines) uses a static Python list (`TEXTBOOK_RULES`) + regex/keyword scoring rather than pgvector/Chroma retrieval, while `InstituteKnowledgeBase` (`vector_repos`) cannot actually ingest coaching centers' custom PDFs yet.
  3. **Synchronous Blocking Calls Inside `async def` Routes:** Several FastAPI routes execute synchronous `supabase-py` HTTP queries directly inside `async def` handlers (`overview.py`, `org.py`, `superadmin.py`, `study_plan.py`, `streak_service.py`), blocking the Uvicorn asyncio event loop under load.
  4. **Single-Worker In-Memory Clients & Unbounded Cost:** No per-user token/cost cap, no prompt caching, and `youtube-transcript-api` + Gemini calls lack circuit breakers/backoff telemetry.

### 3.4 Database Integrity, Migrations, Foreign Keys & State Persistence — **Score: 5.5 / 10**
- **What Works:** Recent multi-tenant migrations (`organizations`, `batches`, `org_members`, `invitations`, `org_join_requests`, `student_notifications`, `platform_admins`, `org_provisioning_requests`, `platform_audit_logs`) include proper foreign keys and indexes, and FK links from `org_id` on attempt tables reference `organizations(id)`.
- **Verified Gaps:**
  1. **Split-Brain Dual Database (`SQLite` + `Supabase`):** `backend/app/core/config.py:17` defaults `DATABASE_URL` to local ephemeral file `sqlite+aiosqlite:///./stephen.db`. `chatbot_service.py` (`IELTSAdvisorConversation`), `recent_videos.py`, and `ai_features.py` persist state in local SQLite (`stephen.db`), whereas student memory & IELTS telemetry live in Supabase! Meanwhile Supabase ALSO has `public.ielts_advisor_conversations` (0 rows, RLS disabled) which the backend doesn't write to — so deploying on ephemeral containers (Render/Railway) wipes all chatbot & video history on every redeploy!
  2. **Schema Drift Between Local Legacy Auth & Supabase Auth:** `auth.py` maintains local SQLAlchemy signup/login alongside Supabase Auth (`users`, `auth_sessions` exist in Supabase too with `0` rows & RLS off).
  3. **Missing Foreign Keys on Attempt `user_id` & Mixed Primary Keys:** Direct client `localStorage` fallback records use string IDs like `ppa-...` or `local-att-...`, while Supabase rows expect UUIDs, causing occasional upsert/read mismatches (`telemetryEgress.ts:119`, `partPracticeHistoryService.ts:289`).

### 3.5 Scalability, Observability, Automated Testing & Production Readiness — **Score: 3 / 10**
- **What Works:** Backend starts fast (`from app.main import app` exits 0), CORS covers `localhost` + `*.vercel.app` (`main.py:48`), `vercel.json` proxies `/api/*` to Render (`https://stephen-by-google.onrender.com`), and `platform_audit_logs` records Super Admin mutations.
- **Verified Gaps:**
  1. **Zero Automated Test Suite / CI Gate (`package.json`, `backend/`):** `frontend/package.json` has zero test runner (`vitest`, `playwright`, `jest`) or `test` script; `backend/test_*.py` are manual root-level scripts with no `pytest` suite, fixtures, or CI workflow (`.github/workflows`).
  2. **Empty `backend/Dockerfile` (0 bytes):** Container-based deploy paths using `Dockerfile` are completely broken until authored.
  3. **5.62 MB Monolithic Frontend Bundle (`npm run build`):** `dist/assets/index-BP0r4WWk.js` is `5,616.59 kB` (`1.15 MB` gzip) with zero route-level `React.lazy()` code-splitting and giant inline data files (Cambridge passages/explanations/libraries bundled eagerly on initial load).
  4. **No Observability / Error Tracking / Structured Telemetry:** Only Python `logging.basicConfig` to stdout; zero Sentry/OpenTelemetry, zero request ID correlation, zero LLM latency/cost metrics dashboards, and silent client `catch {}` blocks.
  5. **Free Gmail SMTP Bottleneck (`email_service.py`):** Gmail SMTP app-password delivery caps at ~500 emails/day, lacks bounce/DKIM analytics, and drops silent delivery failures back to manual link copy.

---

## 4. Honest Current Level vs. True Enterprise SaaS (Top 10 Ranked Gaps)

**Current Maturity Assessment:** **Strong MVP / Fest & Pilot-Ready Multi-Tenant Prototype (~65% Enterprise-Ready)**. Core multi-tenancy, Google OAuth, Super Admin provisioning, Coaching Center review studio, Gmail invites, and Student workspace isolation genuinely work end-to-end against live Supabase & Gemini. However, database-layer security policies, credit enforcement, dual-DB persistence, and automated testing must be hardened before onboarding paying B2B coaching institutes.

| Rank | Severity | Engineering Gap | Evidence |
| :--- | :--- | :--- | :--- |
| **1** | **CRITICAL** | **5 public Supabase tables have RLS disabled & `writing_submissions` has `public` `true` policies** | `supabase_mcp list_tables` (`users`, `auth_sessions`, `ai_results`, `recent_videos`, `ielts_advisor_conversations` have `rls_enabled = false`; `writing_submissions` `SELECT`/`INSERT` policies use `qual = "true"` / `with_check = "true"`). |
| **2** | **CRITICAL** | **Student client writes (`exam_attempts`, `part_practice_attempts`, `writing_submissions`) do not verify `org_id` membership or org `active` status in RLS** | Any authenticated user calling Supabase JS directly could pass an arbitrary `org_id` into `insert()`, injecting fake submissions into another org's dashboard because RLS checks only `auth.uid() = user_id` (or `{public}`). |
| **3** | **CRITICAL** | **Split-brain SQLite (`stephen.db`) vs. Supabase deletes Chatbot & Video history on cloud restarts** | `backend/app/core/config.py:17`, `chatbot_service.py` write `IELTSAdvisorConversation` to SQLite (`stephen.db`) while `public.ielts_advisor_conversations` in Supabase sits unused (`0` rows). |
| **4** | **HIGH** | **Organization `monthly_ai_credits` & suspension are not enforced as hard gates before Gemini calls** | `org_quota_service.py` increments `used_ai_credits` post-call without checking `used_ai_credits >= monthly_ai_credits` or blocking student AI calls when an org is `suspended`. |
| **5** | **HIGH** | **Unauthenticated Gemini OCR & YouTube endpoints + zero API rate limiting** | `writing_studio.py:446` (`/ocr-transcribe` uses `get_current_user_optional`), `videos.py` (no auth), `/api/public/workspace-requests` has no rate limiter (`slowapi`/WAF). |
| **6** | **HIGH** | **Sync Supabase SDK calls inside `async def` FastAPI routes + non-atomic quota counters** | `org.py`, `superadmin.py`, `overview.py`, `streak_service.py` execute sync `supabase-py` requests inside async handlers, blocking the event loop; credit/seat counters lack atomic Postgres RPCs. |
| **7** | **HIGH** | **Silent AI error masking via HTTP `200` heuristic fallbacks + empty `backend/Dockerfile`** | `writing_studio.py` & `speaking.py` return fake/heuristic scores on LLM failure; `backend/Dockerfile` is 0 bytes. |
| **8** | **MEDIUM** | **Zero automated test suite (`pytest` / `vitest` / E2E Playwright) & no CI/CD pipeline** | `frontend/package.json` has no test script; multi-tenant isolation & RLS regressions are not automatically tested before deploy. |
| **9** | **MEDIUM** | **Remaining student & legacy mock modules dilute B2B credibility** | `LeaderboardView.tsx` (`BAND_MOCK_USERS`), `SpacedRepetitionEngine.tsx`, `StudentPortal.tsx` (`Farmgate Executive Batch A`), `ProfileWorkspace.tsx`, `SubscriptionsView.tsx`, plus unused `mockDb.ts` files. |
| **10** | **MEDIUM** | **5.62 MB unsplit frontend bundle & Gmail SMTP limits instead of transactional ESP (Resend/SES)** | `vite build` produces one `5,616.59 kB` JS bundle; Gmail SMTP lacks bounce tracking/high deliverability for paying coaching centers. |

---

### Note on Supabase RLS Remediation Advisory
Per Supabase security advisory for `public.users`, `public.auth_sessions`, `public.ai_results`, `public.recent_videos`, and `public.ielts_advisor_conversations`, enabling RLS without matching access policies blocks all client queries. Before running `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` on those 5 tables, verify backend `service_role` access or add explicit `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies scoped to `auth.uid()` / authenticated owners as appropriate.
