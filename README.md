# Heya AI — Voice Analytics Platform

A multi-tenant SaaS platform that processes AI voice agent call recordings and surfaces call intelligence dashboards to clients. Built as part of RMIT COSC2667/2777, Semester 4.

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Project Structure](#project-structure)
- [Environment Setup](#environment-setup)
- [Database Setup](#database-setup)
- [Data Ingestion](#data-ingestion)
- [Audio Pipeline](#audio-pipeline)
- [RAG Setup](#rag-setup)
- [Running the Application](#running-the-application)
- [Demo Accounts](#demo-accounts)
- [API Reference](#api-reference)
- [Frontend Pages](#frontend-pages)
- [Security Model](#security-model)
- [Quality Scoring](#quality-scoring)
- [Alert System](#alert-system)
- [Export & Reports](#export--reports)
- [Known Gotchas](#known-gotchas)
- [Dataset](#dataset)

---

## Overview

Heya AI is a multi-tenant voice analytics platform designed for businesses that use AI voice agents for phone calls. It ingests call recordings from platforms like Retell AI, runs an audio intelligence pipeline to extract acoustic features, and presents the results through an analytics dashboard.

Two core capabilities:

1. **Audio Intelligence Pipeline** — pyannote speaker diarisation + librosa acoustic features extract engagement scores, sentiment trajectory, silence ratios, interruption counts, and emotion detection from raw `.wav` files.

2. **RAG Conversational Interface** — pgvector embeddings + Cerebras LLM (Qwen3 235B) let users ask natural language questions over their call data ("what were the top complaints last week?", "which calls had frustrated customers?").

The platform serves two demo clients:
- **Artel Apartments** — Melbourne property management (~385 calls, fully processed)
- **MVAA Legal** — Melbourne motor vehicle accident law firm (~433 calls, partially processed)

---

## Features

### Client Dashboard
- KPI summary cards with engagement, success rate, silence ratio, call volume, and duration metrics
- Engagement benchmark comparison against Voice AI industry baseline (62.0)
- 5 embedded charts: engagement distribution, sentiment trajectory, calls over time, call flow breakdown, outcome vs trajectory
- Call-level alert detection (early disconnects, poor engagement, abusive language, extreme silence, high interruptions)
- Filterable call table with full-text search
- Live call feed that auto-polls every 5 seconds
- Full-text transcript search with highlighted snippet previews
- Natural language "Ask Your Data" RAG interface with multi-turn conversation

### Audio Insights (9 sections)
- Emotion detection from vocal pitch/energy patterns (not transcript text)
- Engagement scoring (0–100 composite acoustic score)
- Agent/customer talk time distribution
- Conversation flow classification (smooth / moderate / poor)
- Silence ratio analysis with success correlation
- Sentiment trajectory (improving / stable / deteriorating)
- Speaking rate analysis
- Acoustic stress detection with coaching-focused framing

### Admin (Heya Admin) View
- God View: all clients in one overview matrix
- Per-client KPIs, drill-down panel with 7 analytics metrics
- Real-time cross-client call feed
- Dynamic cross-client insight callout (e.g., silence ratio comparison)
- User management (create/delete users, assign to clients)
- Alert configuration per client

### Export
- CSV download of all call data + audio insights
- Printable HTML report with KPI cards, engagement benchmark label, and summary stats

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│  Browser (React 19 + Vite)                              │
│  localhost:5173                                         │
└────────────────────┬────────────────────────────────────┘
                     │ HTTP / JWT Bearer
┌────────────────────▼────────────────────────────────────┐
│  FastAPI (uvicorn)                                      │
│  localhost:8000                                         │
│                                                         │
│  main.py → auth, insights, stats, search, RAG, feed    │
│  admin_router.py → /admin/* (heya_admin only)           │
│  export_router.py → /export/csv, /export/report        │
│  alert_router.py  → /alerts/*                          │
└──────────┬──────────────────────────┬───────────────────┘
           │ SQLAlchemy 2.x           │ psycopg2 (raw)
┌──────────▼──────────┐   ┌──────────▼──────────────────┐
│  PostgreSQL 15      │   │  pgvector extension          │
│  port 5435          │   │  call_embeddings table       │
│  DB: voice_ai       │   │  768-dim nomic-embed-text    │
└─────────────────────┘   └─────────────────────────────┘
                                       ▲
                              ┌────────┴────────┐
                              │  Ollama          │
                              │  nomic-embed-text│
                              │  localhost:11434 │
                              └─────────────────┘
                                       ▲
                              ┌────────┴────────┐
                              │  Cerebras API    │
                              │  Qwen3 235B      │
                              │  (LLM answers)   │
                              └─────────────────┘

  Offline pipeline (heya_pipeline conda env):
  ┌──────────────────────────────────────────┐
  │  pipeline.py                             │
  │  pyannote (speaker diarisation)          │
  │  librosa (acoustic features)             │
  │  emotion_processor.py (emotion2vec)      │
  │  → writes to audio_insights table        │
  └──────────────────────────────────────────┘
```

---

## Tech Stack

| Layer | Technology | Version |
|---|---|---|
| Backend | FastAPI + uvicorn | FastAPI 0.135, uvicorn 0.42 |
| Language | Python | 3.11 |
| Database | PostgreSQL | 15, port **5435** |
| ORM | SQLAlchemy | 2.x |
| Vector search | pgvector | 768-dim embeddings |
| Audio pipeline | pyannote.audio | 3.x |
| Acoustic features | librosa | latest |
| Emotion detection | emotion2vec | via transformers |
| ML framework | PyTorch | CUDA-enabled |
| Embeddings | Ollama (nomic-embed-text) | local |
| LLM | Cerebras API — Qwen3 235B | via openai SDK |
| Auth | python-jose JWT HS256 + bcrypt | direct (no passlib) |
| Frontend | React | 19 |
| Build tool | Vite | 8 |
| Routing | react-router-dom | v7 |
| Charts | recharts | 3.x |
| Animation | framer-motion | 12.x |
| HTTP client | axios | 1.x |

---

## Prerequisites

### Required Software

| Tool | Version | Notes |
|---|---|---|
| Python | 3.11 | via Miniconda/Anaconda |
| Node.js | 18+ | for frontend |
| PostgreSQL | 15 | on port **5435** (not 5432) |
| Ollama | latest | for RAG embeddings |
| CUDA toolkit | 11.8+ | optional, for faster pipeline |

### Required Accounts / API Keys

| Service | Purpose | Where to get |
|---|---|---|
| Cerebras API | LLM for RAG answers | [cloud.cerebras.ai](https://cloud.cerebras.ai) |
| Hugging Face | pyannote model download | [huggingface.co](https://huggingface.co) — must accept pyannote terms |

### Conda Environments

Two separate conda environments are required. They **cannot be merged** due to GPU library DLL conflicts:

| Environment | Purpose |
|---|---|
| `heya_audio` | Web server, FastAPI, RAG, embeddings |
| `heya_pipeline` | Audio pipeline — pyannote, librosa, torch (GPU) |

---

## Project Structure

```
project/
├── backend/
│   ├── main.py                # FastAPI app entry point — all HTTP endpoints
│   ├── database.py            # SQLAlchemy models + session factory + CRUD helpers
│   ├── auth.py                # JWT encode/decode, bcrypt hashing, CurrentUser
│   ├── auth_router.py         # POST /auth/login
│   ├── admin_router.py        # /admin/* endpoints (heya_admin role only)
│   ├── alert_router.py        # /alerts/* endpoints
│   ├── export_router.py       # GET /export/csv/{id} and /export/report/{id}
│   ├── rag.py                 # RAG query handler — SQL stats + pgvector + LLM
│   ├── recommendations.py     # generate_recommendations() + generate_client_alerts()
│   ├── quality.py             # compute_quality_score() + quality_grade()
│   ├── pipeline.py            # pyannote → acoustic features (run in heya_pipeline)
│   ├── emotion_processor.py   # emotion2vec inference (run in heya_pipeline)
│   ├── topic_classifier.py    # call topic classification
│   ├── ingest_dataset.py      # bulk ingest from dataset/ folder
│   ├── run_pipeline.py        # run audio pipeline on ingested calls
│   ├── seed_users.py          # create demo users in the database
│   ├── migrate_db.py          # schema migrations
│   ├── migrate_pgvector.py    # add pgvector extension + call_embeddings table
│   ├── migrate_rls.py         # PostgreSQL Row Level Security setup
│   ├── migrate_emotion.py     # add emotion columns to audio_insights
│   ├── migrate_search.py      # add full-text search indexes
│   ├── migrate_topics.py      # add topic columns
│   ├── webhook_processor.py   # Retell webhook handler for live call ingestion
│   └── .env                   # secrets (not in git)
│
├── frontend/
│   ├── index.html
│   ├── vite.config.js
│   ├── package.json
│   └── src/
│       ├── main.jsx               # entry — all routes, ProtectedRoute, RootRedirect
│       ├── App.css                # shared stylesheet — imported by all pages
│       ├── api/
│       │   └── apiClient.js       # axios — base URL :8000, auto Bearer token header
│       ├── context/
│       │   ├── AuthContext.jsx    # JWT in localStorage, login(), logout(), ready flag
│       │   └── FilterContext.jsx  # global filter state (date, flow, direction, topic)
│       ├── hooks/
│       │   └── useClientData.js   # fetches /stats + /insights for every client page
│       ├── components/
│       │   ├── Sidebar.jsx        # nav: Home, Calls, Audio Insights, Trends, Ask, Search
│       │   ├── MotionDrawer.jsx   # sliding detail panel (framer-motion)
│       │   └── AudioPlayer.jsx    # in-drawer audio playback
│       └── pages/
│           ├── Login.jsx
│           ├── AdminApp.jsx       # heya_admin god view
│           └── client/
│               ├── Home.jsx           # KPI cards + charts + alerts + recent calls
│               ├── Calls.jsx          # filter bar + table; Analytics | Live toggle
│               ├── AudioInsights.jsx  # 9 analytics sections
│               ├── Trends.jsx         # trend charts over time
│               ├── AskYourData.jsx    # RAG chat interface
│               └── Search.jsx         # full-text transcript search
│
├── dataset/
│   ├── artel_apartments/
│   │   ├── client_info.json
│   │   ├── agents.csv
│   │   └── calls.csv
│   └── mvaa_legal/
│       ├── agents.csv
│       └── calls.csv
│
├── docs/
│   ├── Project_Proposal_April05.pdf
│   └── SOW_VoiceAI_Analytics.pdf
│
├── CLAUDE.md                  # AI assistant instructions for this codebase
├── requirements.txt           # Python dependencies (heya_audio env)
├── .gitignore
└── README.md                  # this file
```

---

## Environment Setup

### 1. Clone the Repository

```bash
git clone <repo-url>
cd project
```

### 2. Create the heya_audio Conda Environment

This environment runs the web server:

```bash
conda create -n heya_audio python=3.11
conda activate heya_audio
pip install fastapi uvicorn sqlalchemy psycopg2-binary python-jose bcrypt python-dotenv pydantic
pip install langchain-core langchain-community openai requests
pip install pgvector
```

### 3. Create the heya_pipeline Conda Environment

This environment runs the GPU audio pipeline. Do NOT install these into `heya_audio`:

```bash
conda create -n heya_pipeline python=3.11
conda activate heya_pipeline
conda install pytorch torchvision torchaudio pytorch-cuda=11.8 -c pytorch -c nvidia
pip install pyannote.audio librosa transformers
```

### 4. Install Ollama

Ollama is required for local embedding generation (used by RAG):

- Download from [ollama.com](https://ollama.com)
- Start the server: `ollama serve`
- Pull the embedding model: `ollama pull nomic-embed-text`

Ollama must be running at `http://localhost:11434` before using any RAG endpoints. The web API starts fine without it — only `/rag` and `/embed` calls will fail if Ollama is offline.

### 5. Install Frontend Dependencies

```bash
cd frontend
npm install
```

---

## Environment Variables

Create `backend/.env` with the following content. **This file is in `.gitignore` and must never be committed to git.**

```env
# PostgreSQL — note port 5435, not 5432
DATABASE_URL=postgresql://postgres:<password>@localhost:5435/voice_ai

# App-role connection (Row Level Security enforced)
# Falls back to DATABASE_URL if not set (fine for local dev before RLS is configured)
APP_DATABASE_URL=postgresql://heya_app:<password>@localhost:5435/voice_ai

# Cerebras LLM (for RAG answers)
CEREBRAS_API_KEY=<your-cerebras-api-key>

# Optional: switch to smaller model if 235B has a queue
# CEREBRAS_MODEL=llama3.1-8b

# Hugging Face token (needed by pyannote for speaker diarisation model download)
HF_TOKEN=<your-huggingface-token>

# JWT signing secret — change this to something random in production
JWT_SECRET_KEY=heya-ai-voice-analytics-secret-2026-rmit
```

---

## Database Setup

### 1. Create the Database

Connect to PostgreSQL as a superuser and run:

```sql
CREATE DATABASE voice_ai;
\c voice_ai
CREATE EXTENSION IF NOT EXISTS vector;
```

### 2. Run Schema Migrations

Run these from the `backend/` directory with `heya_audio` activated, in order:

```bash
cd backend
conda activate heya_audio

python migrate_db.py         # core schema: clients, agents, calls, audio_insights, etc.
python migrate_pgvector.py   # call_embeddings table for RAG
python migrate_emotion.py    # emotion columns on audio_insights
python migrate_search.py     # full-text search indexes on transcripts
python migrate_topics.py     # topic column on calls
python migrate_rls.py        # Row Level Security (optional, recommended for production)
```

### 3. Seed Demo Users

```bash
python seed_users.py
```

### Key Schema Notes

```sql
clients          — id (PK), name, folder_name, created_at
agents           — id (PK), client_id (FK), name, version
calls            — id (PK), client_id, agent_id, direction,
                   start_timstamp,   ← one 't' — DB typo, never rename
                   duration_ms, processing_status, call_successful, topic
audio_insights   — call_id (PK/FK), engagement_score, silence_ratio,
                   interruption_count, hesitation_count, conversation_flow,
                   sentiment_trajectory, quality_score, quality_grade,
                   user_sentiment, dominant_emotion, agent_talk_time_sec,
                   customer_talk_time_sec, total_silence_sec, avg_pitch_hz,
                   agent_avg_pitch_hz, customer_avg_pitch_hz, avg_energy
transcript_utterances — id, call_id (FK), role (agent|user),
                        content, emotion, emotion_score
call_embeddings  — call_id, client_id, embedding (vector(768)), summary
```

> **Important:** The column `start_timstamp` has a one-letter typo that exists in the production database. It is aliased to `start_timestamp` in Python models and SQL aliases. Never rename this column.

---

## Data Ingestion

`ingest_dataset.py` loads call metadata and transcripts from the `dataset/` folder into PostgreSQL. It runs in two phases so the slow GPU pipeline can be done separately.

### Phase 1 — Metadata & Transcripts (Fast, no GPU)

Reads `calls.csv`, `agents.csv`, and `client_info.json`. Inserts into: `clients`, `agents`, `calls`, `call_metadata`, `tool_calls`, `transcript_utterances`, `transcript_words`.

```bash
conda activate heya_audio
cd backend

# Ingest all calls for both clients
python ingest_dataset.py --phase 1

# Test on first 5 calls only
python ingest_dataset.py --phase 1 --limit 5

# Check row counts after ingestion
python ingest_dataset.py --summary
```

### Phase 2 — Audio Pipeline (Slow, GPU)

Runs the pyannote + librosa pipeline on `.wav` files and inserts results into `audio_insights`. See [Audio Pipeline](#audio-pipeline) below.

```bash
conda activate heya_pipeline
python ingest_dataset.py --phase 2
```

### Webhook Ingestion (Live / Real-time)

For live Retell AI integration, point the Retell webhook at `POST /webhook/retell`. Calls are auto-ingested and queued for pipeline processing as soon as the call ends.

---

## Audio Pipeline

The pipeline runs in the `heya_pipeline` conda environment using pyannote for speaker diarisation and librosa for acoustic feature extraction.

### What It Computes

| Feature | Method |
|---|---|
| Speaker segments | pyannote.audio 3.x diarisation |
| Engagement score (0–100) | Composite: pitch variation, energy, speech rate |
| Silence ratio | Total silence / call duration |
| Interruption count | Speaker overlaps detected via diarisation |
| Hesitation count | Short within-speech pauses |
| Agent / customer talk time | Sum of speaker-labelled segments |
| Average pitch (Hz) | librosa `yin` estimator per utterance |
| Average energy | RMS energy per frame |
| Conversation flow | smooth / moderate / poor (pause analysis) |
| Sentiment trajectory | improving / stable / deteriorating |
| Dominant emotion | emotion2vec model inference |

### Running the Pipeline

```bash
conda activate heya_pipeline
cd backend

# Process all calls currently sitting at processing_status = 'pending_audio'
python run_pipeline.py

# Process a single audio file directly
python -c "
from pipeline import load_pipeline, process_call
pipe = load_pipeline()
turns, summary = process_call('path/to/audio.wav', pipe, 16000)
print(summary)
"
```

### pyannote Authentication

The pyannote diarisation model requires Hugging Face authentication:

1. Create an account at [huggingface.co](https://huggingface.co)
2. Accept the terms for `pyannote/speaker-diarization-3.0`
3. Generate an access token and add `HF_TOKEN=<token>` to `backend/.env`

---

## RAG Setup

The RAG system combines pgvector semantic search with direct SQL statistics to answer natural language questions about call data with zero hallucination.

### How It Works

Every query passes through three layers in order:

| Layer | What it does |
|---|---|
| **VERIFIED** | Direct SQL — exact numbers from the database, never generated by LLM |
| **GROUNDED** | LLM formats/selects from a pre-computed SQL stats block injected into context |
| **SEMANTIC** | pgvector similarity search retrieves relevant call document chunks |

The LLM (Cerebras Qwen3 235B) receives verified SQL statistics as context and is explicitly instructed not to invent numbers outside that block. All pgvector searches include `WHERE client_id = :cid` at the SQL level — cross-tenant data leakage is structurally impossible.

### Building the Vector Store

Ollama must be running before building embeddings.

```bash
# Option 1: via API (server must be running)
curl -X POST http://localhost:8000/embed/client_heya_001 \
  -H "Authorization: Bearer <admin-token>"

# Option 2: direct script
conda activate heya_audio
cd backend
python rebuild_rag.py
```

### Embedding Model

- **Model:** `nomic-embed-text` via Ollama — local, free, no quota
- **Dimensions:** 768
- **Storage:** `call_embeddings` table in PostgreSQL via pgvector

### Cerebras LLM

- **Primary model:** `qwen-3-235b-a22b-instruct-2507`
- **Fallback model:** `llama3.1-8b` — set `CEREBRAS_MODEL=llama3.1-8b` in `.env` if the primary has a queue
- **Rate limit:** 60,000 tokens/minute
- **SDK:** `openai` Python package with `base_url="https://api.cerebras.ai/v1"`

> **Warning:** Do NOT use LangChain LLM wrapper classes in `heya_audio`. A bug in `langchain-core 0.3.86` causes a crash when instantiating LangChain LLM objects in this environment. The `_call_llm(prompt)` function in `rag.py` calls Cerebras directly via the openai SDK instead.

---

## Running the Application

### Terminal 1 — Backend

```bash
conda activate heya_audio
cd backend
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

On startup, the server checks whether Ollama is reachable and prints a warning if not. The entire dashboard works without Ollama — only `/rag` and `/embed` require it.

### Terminal 2 — Frontend

```bash
cd frontend
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

### Terminal 3 — Ollama (for RAG only)

```bash
ollama serve
```

Required only when using "Ask Your Data" or rebuilding vector store embeddings.

---

## Demo Accounts

| Email | Password | Role | Access |
|---|---|---|---|
| `admin@heya.au` | `heya_admin_2026` | heya_admin | All clients — God View |
| `admin@artel.com` | `artel_2026` | client | Artel Apartments only |
| `admin@mvaallegal.com` | `mvaa_2026` | client | MVAA Legal only |

### Demo Clients

| Client ID | Name | Calls | Pipeline Status |
|---|---|---|---|
| `client_heya_001` | Artel Apartments | ~370 | Fully processed |
| `client_heya_002` | MVAA Legal | ~421 | Partially processed |

---

## API Reference

All endpoints except `POST /auth/login` require:
```
Authorization: Bearer <jwt-token>
```

### Authentication

| Method | Path | Description |
|---|---|---|
| POST | `/auth/login` | Login — returns a signed JWT |

**Request:**
```json
{ "email": "admin@artel.com", "password": "artel_2026" }
```

**Response:**
```json
{ "access_token": "eyJ...", "token_type": "bearer" }
```

### Client Data

| Method | Path | Description |
|---|---|---|
| GET | `/insights/{client_id}` | All call rows joined with audio insights |
| GET | `/stats/{client_id}` | Aggregate KPIs, benchmark, hourly breakdown, topics |
| GET | `/call/{call_id}` | Single call detail + full transcript |
| GET | `/feed/{client_id}` | 50 most recent calls (live feed) |
| GET | `/search` | Full-text transcript search (`?q=<term>&limit=20`) |
| GET | `/recommendations/{client_id}` | Portfolio-level recommendations (admin drill-down) |
| GET | `/client-alerts/{client_id}` | Call-level alerts for Home page |

### `/stats/{client_id}` — Response Shape

```json
{
  "total_calls": 371,
  "processed_calls": 371,
  "successful_calls": 287,
  "success_rate": 77.4,
  "avg_engagement": 55.6,
  "avg_duration_ms": 94200,
  "avg_silence_ratio": 0.41,
  "engagement_benchmark": {
    "client_score": 55.6,
    "benchmark_score": 62.0,
    "benchmark_label": "Voice AI industry baseline",
    "delta": -6.4,
    "label": "6.4 points below benchmark"
  },
  "silence_success_correlation": {
    "high_silence_success_rate": 79.5,
    "low_silence_success_rate": 73.5,
    "insight": "Calls with high silence have 1.08x higher success rates..."
  },
  "calls_by_hour": [
    { "hour": 9, "count": 18, "avg_engagement": 57.2 }
  ],
  "top_topics": [],
  "flow_breakdown": { "smooth": 45, "moderate": 180, "poor": 146 },
  "emotion_breakdown": { "neutral": 120, "happy": 45 },
  "sentiment_breakdown": { "improving": 89, "stable": 150, "deteriorating": 132 }
}
```

### RAG

| Method | Path | Description |
|---|---|---|
| POST | `/rag/{client_id}` | Natural language query over call data |
| POST | `/embed/{client_id}` | Build / refresh vector store for a client |

**RAG Request:**
```json
{
  "query": "which calls had frustrated customers?",
  "history": [
    { "role": "user", "content": "How many calls last week?" },
    { "role": "assistant", "content": "There were 47 calls last week." }
  ]
}
```

### Export

| Method | Path | Description |
|---|---|---|
| GET | `/export/csv/{client_id}` | Download all calls + insights as CSV |
| GET | `/export/report/{client_id}` | HTML summary report (printable as PDF) |

### Admin (heya_admin role only)

| Method | Path | Description |
|---|---|---|
| GET | `/admin/users` | List all platform users |
| POST | `/admin/users` | Create a new user |
| DELETE | `/admin/users/{user_id}` | Delete a user |
| GET | `/admin/clients/overview` | All clients with KPIs, silence ratio, queue depth |
| GET | `/admin/feed` | Recent calls across ALL clients (limit=1–100) |

### Health

| Method | Path | Description |
|---|---|---|
| GET | `/` | API health check |
| GET | `/health/db` | Database connection check |
| GET | `/health/queue` | Processing queue status |

---

## Frontend Pages

### State Management

All client pages share state through two mechanisms — pages never call the API directly:

- **`useClientData` hook** — fetches `/stats` and `/insights` once, returns `{ stats, insights, loading, lastUpdated, refresh }`
- **`FilterContext`** — global filter state (date range, flow type, direction, topic) persists across pages

### Client Pages

| Page | Route | What It Shows |
|---|---|---|
| **Home** | `/dashboard/home` | KPI story cards, 5 charts, call alerts panel, recent calls table |
| **Calls** | `/dashboard/calls` | Filter bar, call table, Analytics/Live toggle, call detail drawer |
| **Audio Insights** | `/dashboard/audio-insights` | 9 analytics sections with charts and summaries |
| **Trends** | `/dashboard/trends` | Time-series charts over selectable date ranges |
| **Ask Your Data** | `/dashboard/ask` | RAG chat interface with multi-turn conversation history |
| **Search** | `/dashboard/search` | Full-text search with snippet highlights and call detail drawer |

#### Calls Page — Live Mode

The Live tab polls `GET /feed/{client_id}` every 5 seconds and displays a pulsing green dot indicator. Switching back to Analytics tab stops polling.

#### Audio Insights — 9 Sections

1. **Emotion Detection** — from vocal pitch/energy (not transcript text); includes tooltip explaining the acoustic source
2. **Engagement Scoring** — 0–100 composite score distribution
3. **Talk Time** — agent vs customer split
4. **Conversation Flow** — smooth / moderate / poor breakdown
5. **Silence Analysis** — ratio distribution with success correlation callout
6. **Sentiment Trajectory** — improving / stable / deteriorating over time
7. **Speaking Rate** — words per minute analysis
8. **Acoustic Stress** — framed as coaching opportunities, not alarms
9. **Quality Grades** — A–F distribution across all processed calls

### Admin Pages

Accessible only to `role = heya_admin`. Single-page application with four tabs:

| Tab | What It Shows |
|---|---|
| **Overview** | Client matrix with all KPIs; click any row to open drill-down panel |
| **Feed** | Real-time call stream across all clients with quality scores |
| **Users** | Create / delete platform users, assign to clients |
| **Alerts** | Alert configuration and history per client |

The drill-down panel (click any client row) shows 7 analytics bar metrics, a call table with trajectory and emotion columns, portfolio-level recommendations, and a dynamic cross-client insight callout.

---

## Security Model

### Authentication

- All endpoints (except `/auth/login`) require a `Bearer` JWT
- Tokens are HS256-signed using `JWT_SECRET_KEY` from `.env`
- Token payload: `{ sub: user_id, client_id, role, exp }`
- Tokens expire after 24 hours
- Passwords are bcrypt-hashed directly — passlib is not used because it breaks with bcrypt 4.x

### Tenant Isolation

Multi-tenancy is enforced at three independent levels:

1. **JWT claims** — `client_id` is embedded in the signed token; a client user cannot forge a different `client_id`
2. **`_require_client_access(user, client_id)` check** — called at the top of every client-scoped endpoint; heya_admin passes any client, client role is restricted to their own `client_id`
3. **PostgreSQL Row Level Security** — `APP_DATABASE_URL` connects as the limited `heya_app` role; RLS policies block cross-tenant row access at the database level

### Roles

| Role | Access |
|---|---|
| `heya_admin` | All clients, admin panel, user management |
| `client` | Only their own `client_id` — enforced in JWT and RLS |

### Cross-Tenant RAG Protection

All pgvector similarity searches include `WHERE client_id = :cid` at the SQL level. A secondary post-retrieval check in `rag.py` filters any results that don't match the requesting client's ID.

---

## Quality Scoring

Each processed call receives a quality score (0–100) and letter grade (A–F) from `quality.py`:

| Signal | Weight | Details |
|---|---|---|
| Engagement score | 35% | Acoustic composite: pitch variation, energy, speech rate |
| Conversation flow | 25% | smooth = 100, moderate = 60, poor = 20 |
| Call outcome | 25% | call_successful: true = 100, false = 0, null = 50 |
| Customer emotion | 15% | happy = 100, surprised = 75, neutral = 60, fearful = 35, sad = 30, disgusted = 20, angry = 15 |

**Grade thresholds:** A ≥ 80, B ≥ 65, C ≥ 50, D ≥ 35, F < 35

**Engagement benchmark:** The Voice AI industry baseline is fixed at 62.0. Clients see their delta (e.g., "6.4 points below benchmark") on the Home page and in exported reports.

---

## Alert System

### Call-Level Alerts (Client Home View)

Generated by `recommendations.py → generate_client_alerts()`:

| Alert Type | Trigger Condition |
|---|---|
| Early Disconnect | `duration_ms < 20,000` — call ended in under 20 seconds |
| Very Poor Engagement | `engagement_score < 25` |
| Abusive / Escalatory Language | Transcript contains flagged words: profanity, "sue", "refund", "cancel", etc. |
| Extreme Silence | `silence_ratio > 0.65` — over 65% of call was silence |
| High Interruptions | `interruption_count >= 8` |

### Portfolio Recommendations (Admin Drill-Down)

Generated by `recommendations.py → generate_recommendations()`. Benchmark constants used:

| Benchmark | Threshold |
|---|---|
| Healthy engagement | 65.0 / 100 |
| Critical engagement | 45.0 / 100 |
| Target success rate | 80% |
| Elevated silence ratio | 15% |
| Critical silence ratio | 30% |
| High interruptions (average) | 3.0 per call |
| Poor flow (warning) | 40% of calls |
| Poor flow (critical) | 65% of calls |
| Negative sentiment (high) | 25% of calls |

---

## Export & Reports

### CSV Export

`GET /export/csv/{client_id}` — streams a `.csv` file with one row per call. Includes all call metadata, audio insight metrics, quality score, and quality grade. Columns match the dashboard display exactly.

### HTML Report

`GET /export/report/{client_id}` — generates a printable HTML page with:

- Client name and generation timestamp
- KPI cards: total calls, success rate, avg engagement with industry benchmark label, avg duration, avg silence
- Delta label showing performance above/below the 62.0 Voice AI industry baseline
- Conversation flow breakdown
- Emotion breakdown

To save as PDF: open in browser → File → Print → Save as PDF.

---

## Known Gotchas

These are non-obvious facts that have caused bugs before. Read before making changes.

### Database
- **Port 5435, not 5432.** PostgreSQL runs on a non-default port. All connection strings must use 5435.
- **`start_timstamp` has one 't'.** This is a typo in the original Retell API export that made it into the database schema. The Python model aliases it to `start_timestamp` but the physical column is `start_timstamp`. Never rename the column.
- **RLS uses a separate role.** `APP_DATABASE_URL` must connect as `heya_app`, not `postgres`. The `heya_app` role has RLS policies that prevent access to other tenants' rows. The superuser `postgres` bypasses RLS — use it only for migrations.

### Backend
- **`_require_client_access()` is a plain function, not `Depends()`.** It must be called manually at the top of each endpoint. This is intentional for explicit control over where the check happens.
- **No passlib.** bcrypt is called directly via `import bcrypt`. passlib breaks with bcrypt 4.x due to a hash format incompatibility.
- **No LangChain LLM wrappers.** `langchain-core 0.3.86` has a bug that causes an unhandled exception when instantiating LangChain LLM classes in `heya_audio`. Use the `openai` SDK with Cerebras `base_url` directly.
- **`safe_json_float()` for all numerics.** The audio pipeline can produce `NaN` and `Inf` values that are not JSON-serializable. Always pass numeric fields through `safe_json_float()` from `database.py` before returning them in API responses.

### Frontend
- **No Redux.** State comes from `AuthContext` + `useClientData` hook. Pages do not call the API directly. Do not add direct API calls to page components.
- **`App.jsx` and `dashboard.html` were deleted.** Do not recreate them. The entry point is `main.jsx`.
- **`App.css` is shared.** It is imported by every page component. CSS changes affect the entire application.
- **FilterContext persists across pages.** Filters set on the Calls page are active when navigating to Home, and vice versa.

### Infrastructure
- **Two conda environments, never merged.** `heya_audio` (web server) and `heya_pipeline` (GPU audio) have conflicting CUDA DLL requirements on Windows. They must remain separate.
- **Groq was replaced by Cerebras.** Any `GROQ_API_KEY` references in old code are stale. Use `CEREBRAS_API_KEY`.
- **Ollama must be running for RAG.** The server prints a startup warning if it is unreachable. All other features work without it.

---

## Dataset

The `dataset/` folder contains exported call data from two production clients. All PII (names, phone numbers, addresses) has been redacted.

### Artel Apartments (`client_heya_001`)

Property management company in Brunswick, Melbourne.

- **AI Agent: Sasha** — handles all inbound calls 24/7. Assists with check-in instructions (access codes, key safes, parking), booking inquiries, property FAQs, amenity questions, and guest identity verification. Can send secure forms via SMS and escalate to human reception when needed.
- ~385 calls, **fully processed** through the audio pipeline

### MVAA Legal (`client_heya_002`)

Motor vehicle accident law firm in Melbourne.

| Agent | Direction | Description |
|---|---|---|
| **Justine** | Inbound | Front desk — general inquiries, case updates, call routing |
| **Sarah** (At Fault Driver) | Outbound | Calls at-fault drivers to collect insurance details and accident account |
| **At Fault Driver Inbound** | Inbound | Handles return calls from at-fault drivers |
| **Julia** (Follow-up Emailer) | Outbound | Checks whether clients have signed their Welcome Pack |
| **Follow-up Emailer Inbound** | Inbound | Handles return calls from Welcome Pack follow-up |

- ~433 calls, **partially processed**

### Dataset Folder Structure

```
dataset/{client}/
├── client_info.json         Client metadata (id, name, timestamps)
├── agents.csv               AI agents configured for this client
├── calls.csv                Call logs with transcripts, costs, sentiment
└── recordings/
    └── {call_id}/
        ├── audio.wav        Call recording (16kHz WAV)
        ├── transcript.json  Word-level transcript with timestamps
        └── metadata.json    Full Retell call object (latency, costs, tool calls)
```

---

## Running Verification Checks

```bash
conda activate heya_audio
cd backend

# Check 1: database helpers serialize without ValueError
python -c "
from database import get_audio_insights_by_client
import json
data = get_audio_insights_by_client('client_heya_001')
json.dumps(data)
print('OK —', len(data), 'records serialized cleanly')
"

# Check 2: start server and verify stats endpoint includes new fields
python -m uvicorn main:app --port 8000 &
sleep 3

TOKEN=$(curl -s -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@artel.com","password":"artel_2026"}' \
  | python -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

curl -s http://localhost:8000/stats/client_heya_001 \
  -H "Authorization: Bearer $TOKEN" \
  | python -m json.tool | grep -E "engagement_benchmark|silence_success_correlation|calls_by_hour"

# Check 3: tenant isolation — artel user cannot access MVAA data (must return 403)
curl -s -o /dev/null -w "%{http_code}" \
  http://localhost:8000/stats/client_heya_002 \
  -H "Authorization: Bearer $TOKEN"
# Expected: 403

# Check 4: export endpoints work
curl -s -o /dev/null -w "%{http_code}" \
  http://localhost:8000/export/csv/client_heya_001 \
  -H "Authorization: Bearer $TOKEN"
# Expected: 200
```

---

*Built for RMIT COSC2667/2777, Semester 4, 2026.*
