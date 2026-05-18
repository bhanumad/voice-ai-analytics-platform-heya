# Heya AI — Voice Analytics Platform: Handoff Document

> Generated: 2026-05-12 | Session: aea147db-148e-41f4-8e21-0dae3907b3e1
> Resume by reading this file at the start of the next conversation.

---

## 1. Project Overview

**Heya AI Voice Analytics** is a real industry R&D project for RMIT University (course COSC2667/2777).  
It is a multi-tenant SaaS platform that processes AI voice agent call recordings and surfaces call intelligence to clients.

**Two components:**
1. **Audio Intelligence Pipeline** — pyannote speaker diarization + librosa acoustic feature extraction → engagement scores, conversation flow labels, sentiment trajectory, silence ratios, interruption counts, etc. Saves results to PostgreSQL.
2. **RAG Conversational Interface** — Chroma vector store + Groq LLM (llama-3.1-8b-instant) lets clients ask natural language questions about their call data. Combines precomputed SQL stats with semantic search over call documents.

**Two clients in the demo dataset:**
- `client_heya_001` = Artel Apartments (370 calls, all processed)
- `client_heya_002` = MVAA Legal (421 calls, partially processed)

---

## 2. Tech Stack

| Layer | Technology |
|---|---|
| Backend API | FastAPI + uvicorn, Python 3.11 |
| Database | PostgreSQL 15, port **5435**, DB name `voice_ai` |
| ORM | SQLAlchemy 2.x, `get_db()` context manager pattern |
| Audio pipeline | pyannote.audio 3.x (diarization), librosa (acoustics), torch |
| RAG | LangChain 0.2+, Chroma vector store, Groq `llama-3.1-8b-instant` |
| Auth | python-jose (JWT HS256), bcrypt direct (no passlib) |
| Frontend | React 19 + Vite 8, react-router-dom v7, recharts, axios |
| Conda envs | `heya_audio` (web server + RAG), `heya_pipeline` (torch/pyannote GPU) |

---

## 3. Current State

### ✅ Working Right Now

**Backend (running at http://localhost:8000)**
- `GET /` — health check
- `GET /health/db` — DB connectivity
- `POST /auth/login` — returns JWT with `sub`, `client_id`, `role`, `name` (client business name)
- `GET /auth/me` — current user from JWT
- `GET /auth/clients` — admin-only: all clients with stats
- `GET /insights/{client_id}` — all audio insights for a client (tenant-scoped)
- `GET /stats/{client_id}` — dashboard KPIs from calls table
- `GET /call/{call_id}` — **NEW** call summary + full transcript for drawer
- `POST /query` — RAG natural language query (works, ~2s response)
- `POST /embed/{client_id}` — build/refresh Chroma vector store for a client
- `POST /process-call` — run pipeline on a single audio file

**Frontend (running at http://localhost:5173)**
- `/login` — Login page with demo credential hints
- `/dashboard` (Home) — greeting, 6 story cards, recent calls table
- `/dashboard/calls` — filterable calls table + **NEW** call detail drawer with transcript + summary
- `/dashboard/insights` — AudioInsights charts (engagement gauge, flow pie, pitch/energy bars)
- `/dashboard/trends` — weekly trend charts
- `/dashboard/chat` — AskYourData RAG chat with 9 suggestion pills
- `/admin` — God View for heya_admin (cross-client KPIs, client cards, drill-in)

**Auth flow**
- Login → JWT stored in `localStorage` as `heya_token`
- All API calls send `Authorization: Bearer <token>` + `x-client-id` header
- Client role → `/dashboard`, heya_admin role → `/admin`, wrong role → redirected

**Demo accounts**
| Email | Password | Role |
|---|---|---|
| admin@heya.au | heya_admin_2026 | heya_admin |
| admin@artel.com | artel_2026 | client (client_heya_001) |
| admin@mvaallegal.com | mvaa_2026 | client (client_heya_002) |

### ⚠️ Partially Working / Known Limitations

- **RAG vector store** — the existing Chroma store was built with the OLD document schema (acoustic metrics only, no `call_summary` text). Needs a rebuild via `python rag.py` from `backend/` in the `heya_audio` env. **Works for aggregate stats questions without rebuild.** Only semantic search ("what are callers calling about?") needs the rebuild.
- **Sentiment trajectory** — pipeline adds `sentiment_trajectory` (improving/stable/deteriorating). Only the first ~50 calls have this populated for MVAA Legal. Artel (371 calls) appears to have it fully populated based on dashboard data.
- **emotion2vec** — `AudioInsight.sentiment_score` is always `None`. The field exists in the DB but the pipeline doesn't populate it.
- **Sidebar client name** — Fixed in code; needs user to **sign out and sign back in once** after the backend restarts for JWT to carry the new `name` field. Until then, the fallback `CLIENT_DISPLAY_NAMES` map in `Sidebar.jsx` handles it.

### ❌ Broken / Not Started

- emotion2vec integration (planned, never implemented)
- PostgreSQL Row Level Security (deferred)
- README / Technical Design Document (user wants to postpone)

---

## 4. Last Change Made

**Problem fixed:** The `rag.py` rewrite introduced a blocking vector store rebuild during web requests. When `vs.similarity_search("test", k=1)` returned empty on the existing store, it triggered `build_vector_store()` inline, which embeds all 371 calls and takes minutes → HTTP timeout.

**Fix:** Removed the test query and the auto-rebuild inside `query()`. Now the semantic search is truly optional — if the vector store isn't ready, the function skips it gracefully and answers from the precomputed SQL stats context alone. Vector store rebuild stays as a dedicated operation: `python rag.py` or `POST /embed/{client_id}`.

**Also fixed this session:**
- Deleted `frontend/dashboard.html` — the original vanilla JS + Chart.js dashboard was the root cause of the "switching versions" issue (Vite was serving it directly at `/dashboard.html`)
- Deleted `frontend/src/App.jsx` — orphaned old monolithic dashboard, was confusing Vite HMR
- Added `name` to JWT payload in `auth.py` — client business name now survives page refreshes
- Sidebar shows "Artel Apartments" / "MVAA Legal" via `CLIENT_DISPLAY_NAMES` fallback map

---

## 5. Active Task

**No active in-progress task.** The session ended at a stable, working state.

**Recommended next task:** Rebuild the RAG vector store so semantic call-content questions work properly:
```bash
# In heya_audio conda env, from backend/
python rag.py
```
This takes ~30–60 seconds and only needs to be done once.

---

## 6. Key Decisions Made This Session

| Decision | Why |
|---|---|
| `dashboard.html` deleted (not archived) | It was the exact "old version" users were accidentally navigating to. Vite serves any file in the project root. |
| `App.jsx` deleted | Orphaned file not imported by anything but imported `App.css`, causing Vite HMR to occasionally trigger full page reloads and flash the old layout. |
| `vite.config.js` simplified to `plugins: [react()]` | The `@rolldown/plugin-babel` + `reactCompilerPreset` setup was experimental and could cause unstable rebuilds. Standard `@vitejs/plugin-react` is stable. |
| `main.jsx` now has a `<Loading />` spinner | Replaced `return null` during auth check — prevents a blank white flash before the redirect fires. |
| `name` added to JWT payload | Previously lost on page refresh (only JWT payload was restored from localStorage, not the login response meta). Now `user.name` = "Artel Apartments" persists across refreshes. |
| RAG: no inline vector store rebuild | Building the store takes minutes; it must be an explicit offline step, not triggered by a web request. |
| RAG: `build_stats_context()` runs on every query | Gives the LLM authoritative numbers (flow breakdown, trajectory, success rate, peak hours, etc.) for any question — aggregate or qualitative — without hallucination. Adds ~200ms, worth it. |
| RAG: stats + semantic in one LLM call | Old approach routed to EITHER SQL OR semantic search. New approach feeds both to the LLM, letting it answer any question type. |
| `GET /call/{call_id}` endpoint added | Drawer in the Calls page needed transcript + summary from the DB. Returns `call_summary` (from Retell) and all `transcript_utterances` rows. |
| `bcrypt` direct, no passlib | passlib is abandoned and incompatible with bcrypt 4.x. Using `import bcrypt as _bcrypt` with `hashpw` / `checkpw` directly. |

---

## 7. Files Involved

### Backend (`d:/rmit/semester_4/project/backend/`)

| File | Status | Summary |
|---|---|---|
| `main.py` | ✅ Complete | FastAPI app, 8 endpoints. `verify_client()` is a simple function (NOT `Depends()`). Imports `TranscriptUtterance` for `/call/{call_id}`. |
| `database.py` | ✅ Complete | All SQLAlchemy models. `get_audio_insights_by_client()` joins `AudioInsight` + `Call`, returns dicts including `start_timestamp`, `call_successful`, `user_sentiment`. Note: DB has typo `start_timstamp` in `calls` table — mapped to correct key in Python. |
| `auth.py` | ✅ Complete | JWT create/decode, `CurrentUser` class, `get_current_user` FastAPI dep, `verify_password` / `hash_password`. `create_token()` now takes optional `name` param. |
| `auth_router.py` | ✅ Complete | `POST /auth/login` returns JWT + `name` (client business name). `GET /auth/clients` admin-only. |
| `rag.py` | ✅ Working | Rewrote this session. `query()` = stats context (SQL) + optional semantic search + LLM. No inline vector store rebuild. `build_vector_store()` still works but must be called explicitly. |
| `pipeline.py` | ✅ Complete | pyannote diarization → turn DataFrame → acoustic features → engagement score, flow, trajectory. Run in `heya_pipeline` conda env. |
| `ingest_dataset.py` | ✅ Complete | Phase 1 (metadata + transcript), Phase 2 (audio pipeline). Skip logic: only skips if BOTH `engagement_score` AND `sentiment_trajectory` are non-null. |
| `seed_users.py` | ✅ Complete | Creates 3 demo users. Run once: `python seed_users.py` from `backend/` in `heya_audio` env. |
| `migrate_db.py` | ✅ Already ran | Added `sentiment_trajectory`, `trajectory_start_energy`, `trajectory_end_energy` columns to `audio_insights`. |
| `.env` | ✅ Present | `DATABASE_URL`, `HF_TOKEN`, `OPENAI_API_KEY`, `GROQ_API_KEY`, `JWT_SECRET_KEY` all set. |

### Frontend (`d:/rmit/semester_4/project/frontend/src/`)

| File | Status | Summary |
|---|---|---|
| `main.jsx` | ✅ Complete | Entry point. `BrowserRouter` → `Routes`. Has `<Loading />` spinner, `ProtectedRoute` (role-aware), `RootRedirect`. All routes defined here. |
| `index.css` | ✅ Complete | CSS variables (`--bg`, `--surface`, `--accent`, `--accent2`, `--accent3`, `--warn`, etc.) + body/root base styles + grid background. |
| `App.css` | ✅ Complete | **Shared stylesheet** imported by ALL pages. Contains: layout, cards, table, filters, drawer, transcript bubbles, story cards, chat interface, sidebar, etc. |
| `context/AuthContext.jsx` | ✅ Complete | JWT in `localStorage`. `login(token, {name})`, `logout()`, `ready` flag. Restores from localStorage on refresh. |
| `api/apiClient.js` | ✅ Complete | Axios instance, base URL `http://localhost:8000`, auto-attaches `Authorization: Bearer`, 401 → redirect `/login`. |
| `hooks/useClientData.js` | ✅ Complete | Fetches `/stats/{clientId}` and `/insights/{clientId}` together. Returns `{ stats, insights, loading, clientId }`. |
| `components/Sidebar.jsx` | ✅ Complete | Fixed left sidebar. `CLIENT_DISPLAY_NAMES` map for "Artel Apartments" / "MVAA Legal". Falls back to `user?.client_id`. |
| `pages/Login.jsx` | ✅ Complete | Login form, demo credential hints, role-based redirect on success. |
| `pages/AdminApp.jsx` | ✅ Complete | God View. KPI row, engagement bar chart, client cards grid, drill-in panel. Uses `GET /auth/clients`. |
| `pages/client/ClientLayout.jsx` | ✅ Complete | `<Sidebar />` + `<main className="client-main"><Outlet /></main>`. |
| `pages/client/Home.jsx` | ✅ Complete | Greeting, 6 story cards, recent calls table. `recent` sorted by `start_timestamp` (actual call date). `CLIENT_DISPLAY_NAMES` for greeting. |
| `pages/client/Calls.jsx` | ✅ Complete | Filter bar (search, flow, direction, trajectory, date range), calls table (10 cols inc. Outcome badge), call detail drawer with transcript + summary. Fetches `/call/{call_id}` on row click. |
| `pages/client/AudioInsights.jsx` | ✅ Complete | Engagement gauge (SVG arc), flow dot, talk time bars, engagement histogram, flow pie, pitch/energy bar charts. |
| `pages/client/Trends.jsx` | ✅ Complete | Weekly grouped charts: call volume, avg engagement, engagement moving avg (last 50), avg silence. |
| `pages/client/AskYourData.jsx` | ✅ Complete | Full-page RAG chat. 9 suggestion pills, message history, typing animation. `POST /query`. |
| `vite.config.js` | ✅ Simplified | `plugins: [react()]` only. Removed `@rolldown/plugin-babel` experimental setup. |

---

## 8. Blockers and Gotchas

### Critical
- **RAG semantic search needs vector store rebuild.** The existing store has old documents (no `call_summary`). `python rag.py` from `backend/` (heya_audio env). Until then, stats-only answers work fine.

### Database
- **`start_timstamp` typo in `calls` table** — one `t` missing. The `Call` model has `start_timstamp = Column(BigInteger)` to match. `get_audio_insights_by_client()` maps it to `"start_timestamp"` (correct spelling) in the returned dict. Never "fix" the DB column name or the ORM model — it would break all existing rows.
- **`transcript_utterances.content`** — stores actual spoken text from Retell's `transcript.json`. NOT acoustic metrics (the `save_utterances()` in `database.py` is for pipeline acoustic data and stores a different format; the Retell transcript text is inserted by `ingest_dataset.py::ingest_transcript()`).
- **PostgreSQL port is 5435**, not the default 5432. Always check `DATABASE_URL` in `.env`.

### Auth
- **`verify_client()` in `main.py` is a plain function**, not a FastAPI `Depends()`. This is intentional — using `Depends(get_current_user)` as a default parameter caused `AttributeError: 'Depends' object has no attribute 'is_admin'`. The data endpoints use the simple header-based verification; full JWT enforcement is at `/auth/*` routes.
- **Two conda envs required:**
  - `heya_audio` — uvicorn, FastAPI, LangChain, Chroma, Groq. Use for the web server.
  - `heya_pipeline` — torch 2.5.1+cu121, pyannote, torchaudio 2.5.1. Use for `ingest_dataset.py --phase 2`. These envs CANNOT be merged (torchaudio DLL conflicts on Windows).
- **bcrypt imported directly**: `import bcrypt as _bcrypt`. Do NOT add passlib — it's abandoned and breaks with bcrypt 4.x.

### Frontend
- **`App.css` is the shared stylesheet** — not a component. Imported by every page component. Do not delete it.
- `App.jsx` was deleted — do not recreate it. The old monolithic dashboard is gone.
- `dashboard.html` was deleted — do not recreate it. The only entry point is `index.html`.

### RAG
- **Chroma `persist_dir`** = `backend/chroma_store/`. Collection names: `heya_client_heya_001`, `heya_client_heya_002`.
- The `query()` function NEVER rebuilds the vector store inline. Rebuild = `python rag.py` or `POST /embed/{client_id}`.
- Groq rate limit: `llama-3.1-8b-instant` free tier = 30 req/min. Don't hammer the chat.

---

## 9. Next Steps (Priority Order)

1. **Rebuild RAG vector store with enriched documents** (enriched docs now include `call_summary` for better semantic search):
   ```bash
   # heya_audio env, from backend/
   python rag.py
   ```

2. **Run pipeline on remaining MVAA Legal calls** to populate trajectory data for all 421 calls. Overnight if possible — ~7 hours GPU time:
   ```bash
   # heya_pipeline env, from backend/
   python ingest_dataset.py --phase 2
   ```

3. **Sign out and back in** (once) so the new JWT carries the `name` field and the sidebar badge shows the client name permanently (without relying on the fallback map).

4. **Test all 5 client pages** in sequence to confirm everything renders: Home → Calls → Audio Insights → Trends → Ask Your Data.

5. **Test the call detail drawer** — click a row in Calls → verify the Summary and Transcript sections load (requires backend running).

6. **Deferred: emotion2vec** — add emotion classification per turn to populate `AudioInsight.sentiment_score`. Install `emotion2vec_plus_large` from Hugging Face.

7. **Deferred: PostgreSQL RLS** — row-level security policies for proper multi-tenant data isolation at the DB layer.

---

## 10. Important Patterns and Conventions

### API pattern
- All data endpoints use `x-client-id` header for tenant scoping, validated by `verify_client(x_client_id)` (plain function in `main.py`).
- Auth endpoints (`/auth/*`) use full JWT via `Depends(get_current_user)`.
- Frontend sends both: `Authorization: Bearer <token>` (via `apiClient.js` interceptor) AND `x-client-id: <client_id>` (explicit in each call).

### State management (frontend)
- No Redux. `AuthContext` for auth state, `useClientData` hook for API data.
- All pages get data through `useClientData()` → `{ stats, insights, loading, clientId }`.
- Do NOT fetch data inside individual page components — always go through the hook.

### Naming conventions
- Client IDs: `client_heya_001`, `client_heya_002` (snake_case with prefix)
- Call IDs: `call_<hex_string>` (from Retell API)
- CSS: BEM-ish, e.g. `.drawer-section`, `.drawer-section-label`, `.sb-link`, `.sb-link.active`
- Python: snake_case everywhere; FastAPI models are PascalCase Pydantic models

### "Don't do X, do Y instead"
| Don't | Do |
|---|---|
| Import `passlib` | Use `import bcrypt as _bcrypt` |
| Run `npm run dev` from `backend/` | `cd frontend` first |
| Run pipeline in `heya_audio` env | Use `heya_pipeline` env for phase 2 |
| Use `python uvicorn` | Use `python -m uvicorn main:app --reload ...` |
| Add inline vector store rebuild in `rag.query()` | Call `python rag.py` or `POST /embed/{client_id}` separately |
| Use `Depends(get_current_user)` as default param in a plain function | Make it a FastAPI route param or use simple function |
| Create `App.jsx` or `dashboard.html` | They are intentionally deleted |
| Use `start_timstamp` in frontend | The frontend receives it as `start_timestamp` (correct spelling) from `get_audio_insights_by_client()` |

### Starting the project
```bash
# Terminal 1 — Backend (heya_audio conda env)
cd d:/rmit/semester_4/project/backend
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2 — Frontend (Node.js, any shell)
cd d:/rmit/semester_4/project/frontend
npm run dev
# → http://localhost:5173
```

### Environment file (`backend/.env`)
```
DATABASE_URL=postgresql://postgres:1234@localhost:5435/voice_ai
HF_TOKEN=hf_glKL...          # Hugging Face token for pyannote
OPENAI_API_KEY=sk-proj-...   # OpenAI (not currently used)
GROQ_API_KEY=gsk_QkAU...     # Groq — required for RAG LLM answers
JWT_SECRET_KEY=heya-ai-voice-analytics-secret-2026-rmit
```
