# Heya AI — Voice Analytics Platform

A multi-tenant SaaS platform that processes AI voice agent call recordings and surfaces call intelligence to business clients through an interactive dashboard and a conversational RAG interface.

Built as a semester research project at RMIT University (COSC2667/COSC2777).

---

## Overview

Heya AI ingests raw call recordings, runs a diarization and acoustic feature extraction pipeline, and stores structured analytics per call. Clients can explore their data through a React dashboard or ask natural-language questions via an LLM-powered chat interface backed by pgvector semantic search.

### Key Capabilities

- **Speaker diarization** — identifies and separates speakers per call using pyannote.audio
- **Acoustic analytics** — engagement scores, silence ratios, interruption counts, speech flow labels
- **Sentiment trajectory** — per-turn sentiment scored across the call arc
- **Dominant emotion detection** — emotion2vec classification per call
- **RAG conversational interface** — ask questions like *"Which calls had the lowest engagement last week?"* using Groq LLM + pgvector embeddings
- **Multi-tenant isolation** — row-level security (RLS) ensures clients only see their own data
- **Role-based access** — `heya_admin` sees all clients; `client` role is scoped to one tenant
- **In-app audio playback** — play call recordings directly from any call detail drawer

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend API | FastAPI + uvicorn, Python 3.11 |
| Database | PostgreSQL 15 (port **5435**), pgvector extension |
| ORM | SQLAlchemy 2.x |
| Audio Pipeline | pyannote.audio 3.x, librosa, PyTorch |
| Emotion Detection | emotion2vec |
| RAG / Embeddings | LangChain 0.2+, pgvector, Ollama (local embeddings) |
| LLM | Groq — llama-3.1-8b-instant |
| Auth | JWT HS256 (python-jose), bcrypt |
| Frontend | React 19, Vite 8, react-router-dom v7, recharts, Framer Motion 12, axios |

---

## Architecture

```
recordings/
  ├── client_heya_001/      ← Artel Apartments
  └── client_heya_002/      ← MVAA Legal

Pipeline (heya_pipeline env — GPU):
  raw audio → pyannote diarization → librosa features → emotion2vec → PostgreSQL

Web server (heya_audio env — CPU):
  FastAPI → SQLAlchemy → PostgreSQL
           ↘ LangChain + pgvector + Groq → RAG chat

Frontend:
  React + Vite → axios → FastAPI (localhost:8000)
```

Two separate conda environments are required because PyTorch/pyannote and the web server have irreconcilable DLL conflicts on Windows.

---

## Project Structure

```
project/
├── backend/
│   ├── main.py              # FastAPI app — all API endpoints
│   ├── database.py          # SQLAlchemy models (note: start_timstamp typo — intentional, do not fix)
│   ├── auth.py              # JWT + bcrypt helpers
│   ├── auth_router.py       # /login endpoint
│   ├── rag.py               # RAG query logic (stats SQL + pgvector + LLM)
│   ├── rebuild_rag.py       # Offline script to rebuild pgvector embeddings
│   ├── pipeline.py          # Audio diarization + acoustic feature extraction
│   ├── emotion_processor.py # emotion2vec classification (run separately in heya_pipeline)
│   ├── ingest_dataset.py    # Phase 1 (metadata) + Phase 2 (audio pipeline)
│   └── .env                 # DB credentials, JWT secret, API keys (not committed)
└── frontend/
    └── src/
        ├── main.jsx                        # Entry point, routes, ProtectedRoute
        ├── App.css                         # Shared stylesheet — imported by ALL pages, do not delete
        ├── index.css                       # Global tokens (CSS vars), body, grid background
        ├── api/apiClient.js                # Axios instance with auto Bearer token
        ├── context/
        │   ├── AuthContext.jsx             # JWT stored in localStorage, login/logout, ready flag
        │   └── FilterContext.jsx           # Global date/flow/sentiment filter state
        ├── hooks/
        │   └── useClientData.js            # Fetches /stats + /insights + /emotions + /topics
        ├── components/
        │   ├── Sidebar.jsx                 # Client navigation sidebar
        │   ├── MotionDrawer.jsx            # Reusable spring-animated side drawer
        │   └── AudioPlayer.jsx             # Shared audio player — fetch-with-auth blob player,
        │                                   # animated progress bar, live waveform when playing
        └── pages/
            ├── Login.jsx / Login.css
            ├── AdminApp.jsx / AdminApp.css  # Heya admin God View (see below)
            └── client/
                ├── ClientLayout.jsx        # Sidebar shell, outlet for nested routes
                ├── Home.jsx                # Storytelling KPI cards + summary view
                ├── Calls.jsx               # Full call log with filters + detail drawer
                ├── AudioInsights.jsx       # Acoustic analytics charts + call records table
                ├── Trends.jsx              # Weekly trend charts
                ├── AskYourData.jsx         # RAG conversational interface
                ├── Alerts.jsx              # Configurable threshold alerts
                ├── Search.jsx              # Semantic full-text call search
                └── Feed.jsx                # Chronological call activity feed
```

---

## Frontend Features

### Client Dashboard

All client pages share:
- Framer Motion scroll-triggered entrance animations on all cards and chart rows
- `useClientData` hook for shared data — no per-page fetching
- Global filter context (date range, flow, sentiment) applied across all views

**Home** — Storytelling KPI cards highlighting weekly changes, top insight callouts, and navigation shortcuts.

**Calls** — Filterable call log table (date, flow, sentiment, search). Click any row to open the animated `MotionDrawer` containing:
- Audio playback (loads recording via authenticated fetch, animated progress bar with scrubbing, live waveform visualization when playing)
- Engagement score bar, talk-time split bars, acoustic signals, quality signals, call summary, full per-turn transcript with emotion badges

**Audio Insights** — Aggregate acoustic analytics (engagement gauge, flow pie, pitch/energy bars, engagement histogram, emotion distribution, sentiment analysis, weekly emotion trend, call quality grade distribution). Includes a sortable **Call Records table** at the bottom listing every processed call — click any row to open the same drawer with AudioPlayer + full call metrics.

**Ask Your Data** — Conversational RAG interface. Hybrid routing: the backend selects SQL aggregation or pgvector semantic search depending on the query type. Results include route badges (SQL / Semantic) and cited metric values.

**Trends** — Weekly engagement, flow, and sentiment trend charts across time.

**Search** — Semantic full-text search across call transcripts. Returns ranked results with highlighted matching snippets.

**Alerts** — Configurable threshold alerts (engagement drops, silence spikes, sentiment deterioration). Toggle active/inactive, set thresholds, test delivery.

### Admin God View (`/admin`)

Role-gated to `heya_admin`. Three tabs:

**Overview**
- Platform KPI grid (6 cards) — Syne font at 32px, staggered Framer Motion entrance
- Client matrix table — health dots, processing progress bars, success rates, last active; click any client to drill down
- Cross-client comparison charts (success vs engagement, processing efficiency)
- Drill-down panel — animates in/out with `AnimatePresence`; shows 4 client KPIs + insight table; click any insight row to open call detail drawer with AudioPlayer

**Live Feed**
- Auto-refreshes every 5 seconds; highlights new rows with green flash + `+N new` badge
- Full pipeline status per call (INGESTED → PROCESSING → COMPLETE / FAILED)
- Click any row to open call detail drawer with AudioPlayer

**Users**
- Provision new users with structured form (email, password, role, client assignment)
- User list with role badges and one-click revoke

---

## Setup

### Prerequisites

- Python 3.11 via [Miniconda](https://docs.conda.io/en/latest/miniconda.html)
- Node.js 20+
- PostgreSQL 15 running on port **5435**
- [Ollama](https://ollama.com/) for local embedding generation
- Groq API key (free tier at [console.groq.com](https://console.groq.com))

### 1. Database

```sql
CREATE DATABASE voice_ai;
\c voice_ai
CREATE EXTENSION IF NOT EXISTS vector;
```

### 2. Conda Environments

```bash
# Web server + RAG (CPU)
conda create -n heya_audio python=3.11
conda activate heya_audio
pip install fastapi uvicorn sqlalchemy psycopg2-binary python-jose bcrypt \
            langchain langchain-community groq pgvector python-dotenv

# Audio pipeline (GPU — must stay separate from heya_audio)
conda create -n heya_pipeline python=3.11
conda activate heya_pipeline
pip install pyannote.audio librosa torch torchaudio emotion2vec
```

### 3. Environment Variables

Create `backend/.env`:

```env
DATABASE_URL=postgresql://postgres:<password>@localhost:5435/voice_ai
APP_DATABASE_URL=postgresql://heya_app:<password>@localhost:5435/voice_ai
SECRET_KEY=<your-jwt-secret>
GROQ_API_KEY=<your-groq-key>
```

### 4. Frontend

```bash
cd frontend
npm install
```

---

## Running the App

```bash
# Terminal 1 — Backend (heya_audio env)
conda activate heya_audio
cd backend
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2 — Frontend
cd frontend
npm run dev
# → http://localhost:5173

# Terminal 3 — Ollama (required for RAG)
ollama serve
# Windows path: C:\Users\<user>\AppData\Local\Programs\Ollama\ollama.exe serve
```

---

## Running the Pipeline

Audio processing must run in the `heya_pipeline` environment:

```bash
conda activate heya_pipeline
cd backend

# Phase 1: ingest metadata + transcripts
python ingest_dataset.py --phase 1 --client client_heya_001

# Phase 2: audio pipeline (diarization + acoustics)
python ingest_dataset.py --phase 2 --client client_heya_001

# Emotion detection (~3–4 hrs on GPU, supports chunking with --limit/--offset)
python emotion_processor.py --client client_heya_001 --limit 50 --offset 0
```

After ingestion, rebuild the RAG vector store:

```bash
conda activate heya_audio
cd backend
python rebuild_rag.py --client client_heya_001
# or trigger via API: POST /embed/{client_id}
```

---

## Demo Accounts

| Role | Email | Password | Scope |
|---|---|---|---|
| Platform admin | admin@heya.au | heya_admin_2026 | All clients |
| Client — Artel | admin@artel.com | artel_2026 | client_heya_001 |
| Client — MVAA | admin@mvaallegal.com | mvaa_2026 | client_heya_002 |

## Demo Clients

| Client | Tenant ID | Calls Processed |
|---|---|---|
| Artel Apartments | client_heya_001 | 371 |
| MVAA Legal | client_heya_002 | 419 (2 skipped — empty transcripts) |

---

## API Endpoints

| Method | Path | Description |
|---|---|---|
| `POST` | `/auth/login` | Returns JWT with role + name |
| `GET` | `/stats/{client_id}` | Aggregate call analytics |
| `GET` | `/insights/{client_id}` | Per-call insight records |
| `GET` | `/emotions/{client_id}` | Emotion distribution + weekly trend |
| `GET` | `/topics/{client_id}` | Call topic classification distribution |
| `GET` | `/call/{call_id}` | Single call detail (transcript + summary) |
| `GET` | `/audio/{call_id}` | Stream call recording (auth required) |
| `POST` | `/query/{client_id}` | RAG natural-language query |
| `POST` | `/embed/{client_id}` | Rebuild pgvector embeddings |
| `GET` | `/admin/clients/overview` | Platform-wide client metrics |
| `GET` | `/admin/feed` | Latest calls across all clients |
| `GET` | `/admin/users` | All platform users |
| `POST` | `/admin/users` | Create user |
| `DELETE` | `/admin/users/{user_id}` | Delete user |
| `GET` | `/export/csv/{client_id}` | Export calls as CSV |

---

## Important Gotchas

- PostgreSQL runs on port **5435**, not 5432
- The DB column is `start_timstamp` (one `t`) — mapped to `start_timestamp` in Python. **Never rename it.**
- `verify_client()` in `main.py` is a plain function, not a FastAPI `Depends()` — intentional
- `App.jsx` and `dashboard.html` were intentionally deleted — do not recreate
- Use `heya_audio` env for the web server; `heya_pipeline` for GPU processing. They cannot be merged (DLL conflicts)
- RAG vector store rebuild is an explicit offline step — never inline it
- Sign out and back in after a backend restart to refresh the `name` field in the JWT

---

## Known Limitations

- Groq free tier is rate-limited to 30 requests/minute — RAG queries may queue under load
- The audio pipeline requires a CUDA-capable GPU for reasonable throughput
- Two conda environments must stay separate due to PyTorch/uvicorn DLL conflicts on Windows
- 223 calls still missing `dominant_emotion` (93 Artel + 130 MVAA) — run `emotion_processor.py` to fill

---

## License

Built for academic purposes at RMIT University (COSC2667/COSC2777). Not licensed for commercial use.
