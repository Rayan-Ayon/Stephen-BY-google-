# `/org-space` Enterprise Workspace Diagnostic Audit

> **Audit Scope & Mode:** Strictly read-only inspection of `/org-space`, `/institution/login`, related `enterprise/org/*` and `enterprise/curriculum/*` components, `telemetryEgress.ts`, `useCoachingTelemetry.ts`, backend API routes, SQL migrations/RLS policies, and live Supabase table schemas/row counts. Zero code or database state was modified during this audit.

---

## Executive Summary

- **Overall Functional Readiness:** **~5–10% Live Working / ~90–95% Mock or Unwired**
- **Root Reality:** Almost every view inside `/org-space` (`OrgSpaceView.tsx` and its sub-modules) renders hardcoded Farmgate cohort fixtures (`students`, `CANONICAL_20_STUDENTS`, `INITIAL_MOCK_DATA`, `SEED_DISPUTED_ITEMS`).
- **Critical Route-Entry Bug:** In [App.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/App.tsx#L380-L387), `<OrgSpaceView>` is mounted with `initialSubView={isCoachingEval ? 'evaluations' : 'overview'}`, whereas [OrgSpaceView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/OrgSpaceView.tsx#L1243-L1246) only matches `'overview_main'` and `'evaluation_studio'`. Because `'overview'` and `'evaluations'` are non-empty strings, `currentSubView` never falls back to `'overview_main'` and lands on the generic fallback heading (`"Overview"` / `"Evaluations"`) above `<BatchForecastWidget />` until the user clicks a sidebar item.
- **Database Schema & RLS Disconnect:** `/org-space` code queries **6 Supabase tables that do not exist** in the live project (`handwritten_submissions`, `student_disputes`, `teacher_evaluations`, `speaking_sessions`, `student_notifications`, `students`), has **zero multi-tenant tables** (`organizations`, `batches`, `org_members`, `invitations`), has **zero `org_id` / `batch_id` columns** on student activity tables, and is blocked across users by strict `auth.uid() = user_id` Row Level Security (RLS) policies in [20261014_enforce_strict_multi_tenant_rls.sql](file:///e:/Ayonbhai-Backup/document/Stephen-google/supabase/migrations/20261014_enforce_strict_multi_tenant_rls.sql).

---

## 1. Honest Working % vs. Mock % Matrix

### Auth & Routing Entry

| Component / Route | Status | Evidence & Exact Behavior |
|---|---|---|
| `/institution/login` ([InstitutionLoginView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/auth/InstitutionLoginView.tsx)) | **`[PARTIAL / BROKEN]`** | Supports `supabase.auth.signInWithOAuth` (Google) and `signInWithPassword`, **but** prioritizes `validateTenantLogin()` from `localStorage` ([mockDb.ts](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/utils/mockDb.ts#L121-L149): hardcoded `admin@du.ac.bd` / `STPH-DHAKA-2026-X9`) and auto-grants sandbox access to *any* email containing `admin`, `institution`, or `.edu` without creating a real Supabase session (`stephen_active_tenant_session` in `localStorage` only). |
| `/org-space` & `/coaching/evaluations` Router ([App.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/App.tsx#L146-L154)) | **`[PARTIAL / BROKEN]`** | Checks `localStorage.getItem('stephen_active_tenant_session')` without verifying backend role claims, and passes mismatched `initialSubView` keys (`'overview'` / `'evaluations'` instead of `'overview_main'` / `'evaluation_studio'`). |

### `/org-space` Navigation Tabs & Panels

| Sidebar Item / Panel (`currentSubView`) | Source Component | Status | What Actually Happens |
|---|---|---|---|
| **Workspace Overview** (`overview_main`) | [OrgSpaceView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/OrgSpaceView.tsx#L1575-L1865) | **`[PURE MOCK UI]`** | Renders hardcoded `submissionsList` (6 rows), `atRiskStudents` (3 rows), `telemetryLogs` (6 lines), KPI cards (`5 submissions`, `1m 45s`, `Band 6.5`, `48 / 50 Students`), and `Cohort Skill Accuracy`. Does not consume `telemetry` averages/submissions in the overview body. |
| **At-Risk Radar & Alerts** (`at_risk_radar`) | [AtRiskRadar.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/AtRiskRadar.tsx) | **`[PURE MOCK UI]`** | Hardcoded 3-candidate `CANDIDATES` array + `CANONICAL_20_STUDENTS` mock array; filter & assign actions only mutate local React state. |
| **Daily Engagements** (`daily_engagements`) | [OrgSpaceView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/OrgSpaceView.tsx#L1433-L1524) | **`[PURE MOCK UI]`** | Hardcoded 20-item `students` array (`Ayon`, `Farhan`, `Tanvir`, etc.) with static video/flashcard/quiz counters and fake `ReportModal` (`Download Official PDF`, `Send to WhatsApp / Parent`). |
| **Skill Performance & Gaps** (`performance_analytics`) + Forecast | [OrgSpaceView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/OrgSpaceView.tsx#L1867-L1928) | **`[PURE MOCK UI]`** | Hardcoded `riskProfiles`, `skillDomains`, and `BatchForecastWidget` computed from the static 20-student fixture. Note: `<BatchForecastWidget />` renders unconditionally outside subview conditionals on every tab. |
| **Misconception Log (AI)** (`misconception_log`) | [MisconceptionLog.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/MisconceptionLog.tsx) | **`[PURE MOCK UI]`** | Static `INITIAL_MOCK_DATA`; pinning a directive saves only to `localStorage` (`stephen_active_pinned_directive`). |
| **Evaluation Studio** (`evaluation_studio`) | [UnifiedEvaluationStudio.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/UnifiedEvaluationStudio.tsx) + [useCoachingTelemetry.ts](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/hooks/useCoachingTelemetry.ts) | **`[PARTIAL / BROKEN]`** | Reads real rows from `speaking_submissions` (40 rows) and `exam_attempts` (2 rows) when authenticated as the same user ID, and listens to Supabase Realtime. **Broken:** (1) queries missing tables `handwritten_submissions`, `student_disputes`, `teacher_evaluations`, `speaking_sessions`, and `student_notifications`; (2) never reads `writing_submissions` (39 rows); (3) falls back to `SEED_DISPUTED_ITEMS` + `localStorage` (`all_student_disputes`, `student_teacher_review_notifications`); (4) cross-user RLS blocks teachers from seeing student rows. |
| **Study Plan & Mission Builder** (`mission_builder`) | [MissionBuilder.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/MissionBuilder.tsx) | **`[PURE MOCK UI]`** | Hardcoded Mon–Fri `initialMockData` grid and Cambridge prompts; writes only to `localStorage` (`stephen_active_pinned_directive`). Does not write to `study_plans` or `study_plan_tasks`. |
| **Cambridge Mock Deployment** (`mock_deployment`) | [MockDeployment.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/MockDeployment.tsx) | **`[PURE MOCK UI]`** | Hardcoded 3-item `tests` array and static KPI metrics (`8`, `1,240`, `6.2`); zero backend or Supabase writes. |
| **Institute Knowledge Base** (`vector_repos`) | [InstituteKnowledgeBase.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/curriculum/InstituteKnowledgeBase.tsx) | **`[PARTIAL / BROKEN]`** | Fetches live textbook rules from `GET /api/ielts/textbook-rules` ([ielts.py](file:///e:/Ayonbhai-Backup/document/Stephen-google/backend/app/api/routes/ielts.py#L678)). However, PDF drag-drop upload (`addMockBook`), vectorization progress bars, re-indexing, priority, and delete actions run purely on simulated `setTimeout` React state and do not persist uploaded PDFs. |
| **AI Co-Pilot Test Author** (`ai-test-author`) | [AICoPilotTestAuthor.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/curriculum/AICoPilotTestAuthor.tsx) | **`[PURE MOCK UI]`** | Zero API calls, zero database queries; hardcoded `INITIAL_QUESTIONS` and `COHORTS` (`EXEC-BATCH-A/B/C`). |
| **Batch & Candidate Roster** (`batch_roster`) | [BatchRoster.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/BatchRoster.tsx) + [Student360AuditModal.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/Student360AuditModal.tsx) | **`[PURE MOCK UI]`** | Renders static `CANONICAL_20_STUDENTS` (`20 / 20` seats). `"➕ Add Candidate"` has no `onClick` handler. Clicking a row opens `Student360AuditModal` with mocked `examHistory`/`weakPoints`; updating Target Band calls `supabase.from('students').update(...)` on a table that does not exist. |
| **License & AI Coin Allocation** (`license_seats`) | [OrgSpaceView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/OrgSpaceView.tsx#L1526-L1573) | **`[PURE MOCK UI]`** | Static display (`1,420 / 2,000 Seats`, `12 Active Teachers`, `$4,200 / Month`, hardcoded audit trail). |
| **Role & Access Manager** (`role_access_manager`) | [OrgSpaceView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/OrgSpaceView.tsx#L1037-L1237) | **`[PURE MOCK UI]`** | In-memory `useState(seedTeamMembers)` only; permission checkboxes, `"Send via Gmail"`, and `"Generate 24h Invite Token"` (`https://portal.farmgateielts.com/invite?token=exp_...`) do not call any API or write to any database. |
| **LMS & Portal Bridges** (`sso_gateways`) | [OrgSpaceView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/OrgSpaceView.tsx#L2019-L2043) | **`[PURE MOCK UI]`** | Static cards (`Google Workspace`, SAML token expiry strings). |
| **White-Label Branding** (`branding_settings`) | [BrandingSettings.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/BrandingSettings.tsx) | **`[PURE MOCK UI]`** | Local React state only; does not persist colors, logo, domain, or certificate settings. |
| **Custom AI Prompts & Rules** (`ai_prompt_rules`) | [AIPromptRules.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/AIPromptRules.tsx) | **`[PURE MOCK UI]`** | Local React state + fake `setTimeout` rubric sandbox simulator; does not affect backend Gemini prompts. |
| **Billing & Licenses** (`billing_licenses`) | [BillingLicenses.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/BillingLicenses.tsx) | **`[PURE MOCK UI]`** | Static pricing tiers (`$99`/`$249`/`$499`) and hardcoded `2024` invoices (`INV-2024-089`). |

**Summary Scorecard:**
- **`[PURE MOCK UI]` tabs:** 15 of 17 sidebar/overview views (88%)
- **`[PARTIAL / BROKEN]` tabs:** 2 of 17 (`Evaluation Studio`, `Institute Knowledge Base`)
- **`[LIVE SUPABASE DATA]` end-to-end multi-tenant views:** 0 of 17

---

## 2. Student Panel → Coaching Workspace Data Sync Check

### Does Student Panel activity currently flow into `/org-space`?
**No.** When a student completes essays, mock exams, part practice drills, speaking sessions, or study plans under their Google/Gmail account, that data **does not sync into any coaching workspace**, even if a teacher enters the student's email inside `/org-space`.

Three hard architectural blockers prevent sync:
1. **No Workspace/User Linkage:** Student tables (`exam_attempts`, `writing_submissions`, `speaking_submissions`, `part_practice_attempts`, `study_plans`) store `user_id` and `user_email`, but have **zero `org_id` or `batch_id` columns**, and there is **no membership table** mapping student emails/UIDs to an organization or batch.
2. **Per-User RLS Blocking Teachers:** Live RLS policies in [20261014_enforce_strict_multi_tenant_rls.sql](file:///e:/Ayonbhai-Backup/document/Stephen-google/supabase/migrations/20261014_enforce_strict_multi_tenant_rls.sql) restrict `SELECT`/`ALL` on `exam_attempts`, `writing_submissions`, and `speaking_submissions` strictly to `auth.uid() = user_id`. A teacher signed into `/org-space` receives `0` rows from other students via Supabase JS, and a faculty member signed in via `localStorage` mock auth has `auth.uid() = NULL`.
3. **Missing Backend Aggregation API:** `backend/app/api/routes/` has **zero `/api/org/*` or `/api/coaching/*` endpoints** using the Supabase service-role client to verify instructor membership and aggregate cohort submissions. Furthermore, `useCoachingTelemetry.ts` does not query `writing_submissions`, `part_practice_attempts`, or `study_plans` at all.

### Live Supabase Inventory (22 Public Tables Inspected)

| Category | Table / Column | Live Status | Key Details Verified |
|---|---|---|---|
| **Existing Student Tables** | `exam_attempts` (2 rows) | Exists | Has `user_id`, `user_email`, `module`, `band_score`, `answers_payload`, `ai_evaluation`. **Missing:** `org_id`, `batch_id`, `teacher_override_band`. |
| | `part_practice_attempts` (0 rows) | Exists | Has `user_id`, `user_email`, `module`, `band_score`, `detailed_results`. **Not queried** by `/org-space`. |
| | `writing_submissions` (39 rows) | Exists | Has `user_id`, `user_email`, `overall_band`, `evaluation`, `task1_response`, `task2_response`. **Not queried** by `/org-space` (`useCoachingTelemetry` queries non-existent `handwritten_submissions`). **Missing:** `teacher_override_band`, `teacher_feedback`, `status`, `reviewed_at`. |
| | `speaking_submissions` (40 rows) | Exists | Has `user_id`, `user_email`, `overall_band`, `fluency_score`, `lexical_score`, `grammar_score`, `pronunciation_score`, `transcript`, `raw_json_feedback`. **Missing columns expected by UI:** `teacher_override_band`, `teacher_feedback`, `status`, `reviewed_at`. |
| | `study_plans` (1 row), `study_plan_tasks` (28 rows) | Exists | Per-user only; no `assigned_by` / `org_id` / `batch_id`. |
| | `rewriter_history` (0 rows), `ielts_advisor_conversations` (0 rows) | Exists | Per-user AI tool logs. |
| **Existing Content / Legacy Auth Tables** | `exams` (120), `tests` (120), `sections` (417), `passages` (324), `question_groups` (706), `questions` (4610), `writing_questions` (234), `practice_questions` (18), `ai_evaluations` (0), `ai_results` (0), `user_submissions` (0), `recent_videos` (0), `users` (0), `auth_sessions` (0) | Exists | Cambridge bank + unused legacy schema; **0 rows** in `auth_sessions`/`users` (legacy SQLite `auth.py` routes separate from Supabase Auth). |
| **Missing Multi-Tenant Tables** | `organizations` | **MISSING** | Needed for institute/workspace metadata, slug, owner `user_id`, join code, branding/AI strictness config. |
| | `batches` (or `cohorts`) | **MISSING** | Needed for batch grouping (`org_id`, name, target band, exam date). |
| | `org_members` | **MISSING** | Needed to bind `org_id`, `user_id`, `user_email`, `batch_id`, `role` (`owner` / `teacher` / `student`), and `joined_at`. |
| | `invitations` | **MISSING** | Needed to store pending student/staff Gmail invites (`token`, `org_id`, `batch_id`, `invited_email`, `role`, `status`, `expires_at`). |
| | `teacher_evaluations` / `teacher_feedback` / `student_disputes` / `student_notifications` / `handwritten_submissions` / `speaking_sessions` / `students` | **MISSING** | Explicitly referenced in `/org-space` frontend (`useCoachingTelemetry.ts`, `telemetryEgress.ts`, `UnifiedEvaluationStudio.tsx`, `Student360AuditModal.tsx`, `teacherReviewNotifications.ts`) but absent from live Supabase. |

---

## 3. Teacher → Student Gmail Invite Flow Audit

### Current State
- **Zero working invite or email delivery system exists.**
- Inside `RoleAccessManager` ([OrgSpaceView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/OrgSpaceView.tsx#L1073-L1234)), the `"Invite Team Member // Gmail Dispatch"` modal only calls `Math.random()` to build a non-routed URL (`https://portal.farmgateielts.com/invite?token=exp_...`) and pushes a toast + local React array entry on `Send via Gmail`. No `/invite` route exists in [App.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/App.tsx).
- Inside [BatchRoster.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/BatchRoster.tsx#L90-L92), the `"➕ Add Candidate"` button has no click handler at all.
- **Backend / Email Provider Check:** Neither `resend`, `sendgrid`, `nodemailer`, nor `smtplib` / `SMTP_*` env vars are configured in `backend/requirements.txt`, `backend/.env`, or `frontend/package.json`.
- **Available Primitive Already Installed:** Live verification confirmed `supabase>=2.0.0` service-role Admin SDK supports `db.auth.admin.invite_user_by_email` and `db.auth.admin.generate_link` (`True`), and `httpx` is already in `backend/requirements.txt`. Note that `supabase.auth.admin.invite_user_by_email` creates the Auth user if new; for *existing* Student Panel users who already signed up with Google, `invitations` + transactional email (e.g., Resend REST via `httpx` or SMTP) or an in-app `"Accept Workspace Invite"` banner + shareable `/join?token=...` redirect after Google Sign-In is required because `inviteUserByEmail` throws `"already registered"` for existing accounts unless handled cleanly.

### Exactly What Is Missing for End-to-End Gmail Invite → History Sync
1. **Database Tables & Columns (Non-Destructive Migration):**
   - `organizations` (`id`, `name`, `slug`, `owner_user_id`, `created_at`)
   - `batches` (`id`, `org_id`, `name`, `target_band`, `created_at`)
   - `org_members` (`id`, `org_id`, `batch_id`, `user_id`, `email`, `role` [`owner`|`teacher`|`student`], `status`, `joined_at`, unique `(org_id, email)`)
   - `invitations` (`id`, `org_id`, `batch_id`, `invited_email`, `role`, `token`, `invited_by`, `status` [`pending`|`accepted`|`revoked`], `expires_at`, `created_at`)
   - `teacher_feedback` / review columns (`status`, `teacher_override_band`, `teacher_feedback`, `reviewed_at` on `writing_submissions` and `speaking_submissions`, plus `student_disputes` and `student_notifications` or unified `teacher_reviews`).
2. **Backend Endpoints (`/api/org/*` gated by `get_current_user` + `org_members` role check):**
   - `POST /api/org/invites`: Owner/teacher creates an `invitations` row for a student Gmail + batch, dispatches the email via Resend/SMTP (for existing Gmail users) or `supabase.auth.admin.invite_user_by_email` (for unregistered emails) with redirectTo `${FRONTEND_URL}/join-org?token=<token>`, and also returns a copyable invite URL fallback if SMTP/Resend isn't configured for offline/fest demos.
   - `POST /api/org/invites/accept`: Authenticated student opens `/join-org?token=...` (signing in with Google OAuth first if needed -> `localStorage`/`sessionStorage` preserves pending invite token across OAuth redirect!), backend verifies email/token, inserts active row in `org_members`, marks invitation `accepted`, and **automatically exposes all historical + future rows matching `user_id = member.user_id` or `lower(user_email) = lower(member.email)`** to that organization!
   - `GET /api/org/overview`, `GET /api/org/students`, `GET /api/org/submissions`, `POST /api/org/reviews`: Service-role endpoints (verifying caller is an `owner`/`teacher` in `org_members` for that `org_id`) returning **all** joined students' real `exam_attempts`, `part_practice_attempts`, `writing_submissions`, `speaking_submissions`, `study_plans` (both past history from before joining and new submissions after joining, with zero need to backfill existing tables if queried via `JOIN org_members` or backfilled `org_id`!).
   - `GET /api/student/workspace-feedback`: Allows students in the Student Panel to receive verified teacher band overrides and audio/text notes from Supabase instead of `localStorage`.
3. **Real Faculty Authentication:**
   - Replace `localStorage` mock bypass (`InstitutionLoginView.tsx` `.edu`/`admin` auto-grant & `mockDb.ts` static tenant) with real Supabase Auth check against `org_members WHERE user_id = auth.uid() AND role IN ('owner', 'teacher')`.

---

## 4. Clutter / Cut List (Recommended Cleanup for Clean Enterprise B2B Demo)

Cut or hide these redundant, dead, or corporate-LMS leftover elements from `/org-space` before adding live multi-tenant wiring:

1. **Legacy Non-IELTS File:**
   - [OrgManagerView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/OrgManagerView.tsx) — Unused corporate SaaS template (`"Machine Learning & AI"`, `"Data Engineering"`, `$4,200`, corporate LMS tabs). Remove or leave excluded from `/org-space`.
2. **Dead / Unreachable Inline Views & Broken Default Fallback in [OrgSpaceView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/OrgSpaceView.tsx):**
   - Unreachable `currentSubView` branches: `course_deployment` (lines 1929–2013), `node_settings` (lines 2045–2079), `evaluation_queue` (lines 2081–2093), `teacher_review_studio` (lines 2095–2102), `VoiceFeedbackRecorder` (lines 640–689), `SpeakingWaveform` (lines 691–740).
   - Unconditional `<BatchForecastWidget />` at line 1927 rendering fake forecast cards underneath every view regardless of active tab.
   - Fake `"👁️ View As..."` simulated role switcher (`rahim.instructor@gmail.com` / `karim.operator@gmail.com`) and `"IELTS AI NODE #04 ONLINE (12ms)"` telemetry log ticker.
   - Fake WhatsApp / Parent PDF modal buttons (`ReportModal`, lines 970–1006).
3. **Low-Value / Pure Mock Enterprise Bloat Tabs (`navGroups`):**
   - `License & AI Coin Allocation` (`license_seats` — fake `$4,200 / Month` & `1,420 / 2,000` seats)
   - `LMS & Portal Bridges` (`sso_gateways` — fake SAML token expiry cards)
   - `Billing & Licenses` (`BillingLicenses.tsx` — static 2024 Stripe-like invoices)
   - `White-Label Branding` (`BrandingSettings.tsx` — disconnected color/certificate form)
   - `Custom AI Prompts & Rules` (`AIPromptRules.tsx` — disconnected sandbox mock)
   - `⚡ AI Co-Pilot Test Author` (`AICoPilotTestAuthor.tsx` — hardcoded 2022/Cambridge Q&A table)
   - `Cambridge Mock Deployment` (`MockDeployment.tsx`) & `Study Plan & Mission Builder` (`MissionBuilder.tsx` — fake Mon–Fri calendar when students already generate diagnostic AI study plans in Student Panel)
   - Redundant duplicate telemetry views: `Daily Engagements` (video watched `572/601` & flashcards mock) vs `Skill Performance & Gaps` vs `At-Risk Radar` (consolidate into **1 Cohort Overview** + **Batch Roster & Invites** + **Evaluation Studio** + **Institute Knowledge Base**).
4. **Hardcoded Demo Seed Arrays to Remove Once Live Queries Are Wired:**
   - `CANONICAL_20_STUDENTS` in [telemetryEgress.ts](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/lib/telemetryEgress.ts)
   - `SEED_ATTEMPTS`, `SEED_ESSAYS`, `SEED_SPEAKING` in [useCoachingTelemetry.ts](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/hooks/useCoachingTelemetry.ts)
   - `SEED_DISPUTED_ITEMS` in [UnifiedEvaluationStudio.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/enterprise/org/UnifiedEvaluationStudio.tsx)
   - `SEED_TEACHER_REVIEW` in [teacherReviewNotifications.ts](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/lib/teacherReviewNotifications.ts)
   - Static student lists inside [OrgSpaceView.tsx](file:///e:/Ayonbhai-Backup/document/Stephen-google/frontend/components/OrgSpaceView.tsx) (`students`, `seedEvaluations`, `seedReviewSubmissions`, `seedTeamMembers`)

---

## Recommended Focused `/org-space` B2B Demo Architecture (4 Core Tabs)

1. **Cohort Overview:** Real KPIs, skill averages, and recent submissions aggregated across joined students in the teacher's `org_id`.
2. **Batch Roster & Gmail Invites:** Create/manage batches, invite students by Gmail, view Pending vs. Joined status, and inspect any joined student's unified Student Panel history (Listening, Reading, Writing, Speaking, Study Plan progress).
3. **Evaluation Studio:** Live split-screen teacher review & band override across `writing_submissions`, `speaking_submissions`, `exam_attempts`, and `student_disputes` synced back to the student's Student Panel.
4. **Institute Knowledge Base:** Live coaching textbook RAG rules (`GET /api/ielts/textbook-rules`) with persistent org-scoped textbook uploads.
