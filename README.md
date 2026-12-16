# TaskFlow — Smart Personal Productivity & Task Management Platform

TaskFlow is a full-stack personal productivity platform combining task management, project tracking, a dedicated study planner, Pomodoro focus timer, habit tracker, deduplicated notifications, natural-language Quick Add, and real-time analytics backed by PostgreSQL.

## Technology Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide React, Recharts, `date-fns`
- **Backend:** Node.js + Express (`server.ts`, `src/server/routes.ts`)
- **Database & ORM:** PostgreSQL (Cloud SQL) with Drizzle ORM (`src/db/schema.ts`)
- **Authentication:** Firebase Authentication (Google Sign-In) + secure `scrypt` email/password authentication with HMAC-SHA256 signed `HttpOnly` sessions
- **AI Productivity Assistant (TaskFlow 2.0):** Server-side Gemini Interactions API (`src/server/ai/`) with SSE streaming chat, natural-language task management, AI daily planner, task prioritization, project breakdown, study assistant (GATE CS + custom subjects), factual productivity analytics, workload balancing, AI memory preferences, and approval-first action execution.

## Relational Database Schema (`src/db/schema.ts`)

19 PostgreSQL tables with strict foreign keys, indexes, unique constraints, and per-user data isolation:

- `users` — Account identity, Firebase UID, email, `scrypt` password hash
- `user_settings` — Theme, default priority, Pomodoro intervals, week start day, notification flags
- `categories` — 8 predefined categories + custom user categories
- `projects` — Project metadata, dates, color, status
- `tasks` — Full task lifecycle, priority, status, recurrence, reminders, notes, attachments
- `subtasks` — Ordered checklists linked to tasks
- `tags` & `task_tags` — Many-to-many user tags
- `habits` & `habit_logs` — Daily/weekly habits and unique date completion logs for streak tracking
- `focus_sessions` — Persisted Pomodoro focus and break logs linked to tasks
- `study_subjects`, `study_topics`, `study_logs` — Syllabus subjects, chapters, exam dates, revision dates, and daily study hours
- `notifications` — Deduplicated alerts (`unique(user_id, dedupe_key)`) for deadlines, overdue items, daily digest, and study revisions
- `ai_conversations` & `ai_messages` — Persisted AI chat threads, message history, structured metadata, and approval status
- `ai_user_preferences` — User-editable AI memory (working hours, study duration, daily goals, organization style, favorite categories, custom instructions)
- `ai_action_logs` — Privacy-safe usage metadata audit log (feature, action type, status, item count, latency)

## TaskFlow 2.0 AI API Endpoints (`/api/ai/*`)

All endpoints require authentication (`requireAuth`), enforce per-user database isolation, validate inputs with Zod, and rate-limit AI inference requests:

- `GET/POST /api/ai/conversations`, `GET /api/ai/conversations/:id/messages`, `POST /api/ai/conversations/:id/clear`, `DELETE /api/ai/conversations/:id`
- `POST /api/ai/chat/stream` — Live Server-Sent Events streaming assistant with structured action extraction
- `POST /api/ai/daily-plan` — Generates time-blocked schedules strictly within user-provided availability
- `POST /api/ai/prioritize` — Ranks pending tasks with explanations and confirmable priority updates
- `POST /api/ai/project-breakdown` — Decomposes objectives into phases, dependencies, effort estimates, and confirmable tasks
- `POST /api/ai/study-assist` — Concept explanations, study plans, practice questions, syllabus analysis, and revision schedules
- `POST /api/ai/analytics-report` — Factual weekly/monthly productivity reports grounded strictly in PostgreSQL stats
- `POST /api/ai/workload-analyze` — Detects overloaded days, deadline risks, and study conflicts with confirmable rescheduling suggestions
- `GET /api/ai/dashboard-briefing` — Powers the Dashboard AI Productivity Briefing widget
- `POST /api/ai/actions/execute` & `POST /api/ai/actions/cancel` — Executes only user-approved actions with inline edits
- `GET/PUT/DELETE /api/ai/preferences` & `GET /api/ai/usage-logs` — Manage AI memory preferences and inspect usage metadata

## Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and populate your PostgreSQL (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`) and `GEMINI_API_KEY` values.

3. **Push database schema:**
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```

4. **Start full-stack development server (port 3000):**
   ```bash
   npm run dev
   ```

## Production Build & Deployment

### Single-Service Deployment (Google Cloud Run / Render / Railway)
1. Build the frontend bundle:
   ```bash
   npm run build
   ```
2. Set `NODE_ENV=production` along with your PostgreSQL and `GEMINI_API_KEY` secrets.
3. Start the Express server serving both `/api/*` and the compiled `dist/` frontend:
   ```bash
   npm start
   ```

### Split Deployment (Vercel Frontend + Node/Express Backend)
1. Deploy `server.ts` on Render, Railway, or Cloud Run with PostgreSQL environment variables configured.
2. Deploy the Vite frontend (`npm run build`, output directory `dist`) on Vercel and add a `vercel.json` rewrite forwarding `/api/:path*` to your hosted backend URL.
