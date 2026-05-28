# Heya AI — Voice Analytics Platform
## Full Technical Documentation

**Course:** RMIT COSC2667 / COSC2777, Semester 4, 2026
**Project Location:** `D:\rmit\semester_4\project`
**API Version:** 2.0.0

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [System Architecture](#2-system-architecture)
3. [Tech Stack Reference](#3-tech-stack-reference)
4. [Repository Structure](#4-repository-structure)
5. [Environment Setup](#5-environment-setup)
6. [Database Schema](#6-database-schema)
7. [Audio Intelligence Pipeline](#7-audio-intelligence-pipeline)
8. [RAG Conversational Interface](#8-rag-conversational-interface)
9. [API Reference](#9-api-reference)
10. [Frontend Pages & Components](#10-frontend-pages--components)
11. [Security Model](#11-security-model)
12. [Quality Scoring System](#12-quality-scoring-system)
13. [Alert System](#13-alert-system)
14. [Export & Reports](#14-export--reports)
15. [Demo Clients & Accounts](#15-demo-clients--accounts)
16. [Running the Application](#16-running-the-application)
17. [Known Gotchas](#17-known-gotchas)
18. [Test Suite](#18-test-suite)

---

## 1. Project Overview

Heya AI is a **multi-tenant SaaS platform** that processes AI voice agent call recordings and surfaces call intelligence dashboards to clients. It is designed for businesses that use AI voice agents (such as Retell AI) to handle inbound/outbound phone calls.

### Core Capabilities

| Capability | Description |
|---|---|
| **Audio Intelligence Pipeline** | pyannote speaker diarisation + librosa acoustic features extract engagement scores, sentiment trajectory, silence ratios, interruption counts, and emotion detection from raw `.wav` files |
| **RAG Conversational Interface** | pgvector embeddings + Cerebras LLM (Qwen3 235B MoE) allow users to ask natural language questions over their call data |
| **Multi-Tenant Dashboard** | Per-client analytics dashboards with full data isolation via JWT + PostgreSQL Row Level Security |
| **Live Call Feed** | Webhook-based real-time ingestion from Retell AI, with 5-second polling dashboard updates |
| **Admin God View** | Cross-client oversight panel for the Heya AI team with portfolio-level insights and user management |

### What Makes It Different

- **Acoustic-first emotion detection** — emotion is inferred from vocal pitch and energy patterns, not transcript text. This detects emotional state even when words are neutral.
- **Zero-hallucination RAG** — all numerical answers come from verified SQL stats injected into the LLM context. The model formats; it does not invent.
- **Three-layer tenant isolation** — JWT claims + application-level checks + PostgreSQL RLS. Cross-tenant data leakage is structurally impossible.

---

## 2. System Architecture

```
┌─────────────────────────────────────────────────────────┐
│  Browser (React 19 + Vite 8)                            │
│  http://localhost:5173                                  │
└────────────────────┬────────────────────────────────────┘
                     │ HTTPS / JWT Bearer token
┌────────────────────▼────────────────────────────────────┐
│  FastAPI 0.135 (uvicorn)  — API version 2.0.0           │
│  http://localhost:8000                                  │
│                                                         │
│  main.py          — core endpoints                      │
│  admin_router.py  — /admin/* (heya_admin only)          │
│  export_router.py — /export/csv, /export/report         │
│  alert_router.py  — /alerts/*                           │
│  auth_router.py   — POST /auth/login                    │
└──────────┬───────────────────────────┬──────────────────┘
           │ SQLAlchemy 2.x ORM        │ psycopg2 (raw SQL)
┌──────────▼──────────┐   ┌───────────▼────────────────────┐
│  PostgreSQL 15      │   │  pgvector extension             │
│  port 5435          │   │  call_embeddings table          │
│  DB: voice_ai       │   │  768-dim nomic-embed-text       │
└─────────────────────┘   └─────────────────────────────────┘
                                        ▲
                               ┌────────┴────────┐
                               │  Ollama          │
                               │  nomic-embed-text│
                               │  localhost:11434  │
                               └─────────────────┘
                                        ▲
                               ┌────────┴────────┐
                               │  Cerebras API    │
                               │  Qwen3 235B MoE  │
                               │  (LLM answers)   │
                               └─────────────────┘

  Offline pipeline (heya_pipeline conda env — GPU):
  ┌──────────────────────────────────────────────┐
  │  pipeline.py          pyannote diarisation   │
  │  librosa              acoustic features      │
  │  emotion_processor.py emotion2vec model      │
  │  → writes to audio_insights table            │
  └──────────────────────────────────────────────┘

  Live ingestion:
  ┌──────────────────────────────────────────────┐
  │  POST /webhook/retell                        │
  │  HMAC-verified, background-queued            │
  │  → calls webhook_processor.py               │
  │  → fires heya_pipeline subprocess            │
  └──────────────────────────────────────────────┘
```

### Data Flow

1. **Call ends** → Retell AI POSTs to `/webhook/retell` (HMAC-verified)
2. **Phase 1 (fast)** → `webhook_processor.py` ingests metadata, transcript, and call summary into PostgreSQL
3. **Phase 2 (GPU)** → `run_single_pipeline.py` runs in `heya_pipeline` env; writes acoustic features to `audio_insights`
4. **Embeddings** → `rebuild_rag.py` runs Ollama's `nomic-embed-text` over call summaries; stores 768-dim vectors in `call_embeddings` via pgvector
5. **Dashboard** → React frontend polls `/feed`, `/stats`, `/insights` and renders analytics
6. **RAG query** → `/query` runs SQL stats + pgvector similarity search → Cerebras Qwen3 235B LLM → structured JSON answer

---

## 3. Tech Stack Reference

### Backend

| Component | Technology | Version / Notes |
|---|---|---|
| Web framework | FastAPI | 0.135 |
| ASGI server | uvicorn | 0.42 |
| Language | Python | 3.11 |
| ORM | SQLAlchemy | 2.x |
| Database | PostgreSQL | 15, port **5435** |
| Vector search | pgvector | 768-dim embeddings |
| Auth | python-jose JWT HS256 | direct bcrypt (no passlib) |
| HTTP client | httpx | for internal requests |

### AI / ML

| Component | Technology | Notes |
|---|---|---|
| Speaker diarisation | pyannote.audio 3.x | Hugging Face token required |
| Acoustic features | librosa | pitch (yin), RMS energy, speech rate |
| Emotion detection | emotion2vec (transformers) | per-utterance classification |
| ML framework | PyTorch (CUDA-enabled) | GPU-accelerated pipeline |
| Embeddings | Ollama — nomic-embed-text | local, free, 768-dim |
| LLM | Cerebras API — Qwen3 235B | via openai SDK, 60K TPM |

### Frontend

| Component | Technology | Version |
|---|---|---|
| UI framework | React | 19 |
| Build tool | Vite | 8 |
| Routing | react-router-dom | v7 |
| Charts | recharts | 3.x |
| Animation | framer-motion | 12.x |
| HTTP client | axios | 1.x |
| Test framework | Vitest + Testing Library | 4.x |

### Infrastructure

| Component | Details |
|---|---|
| Conda envs | `heya_audio` (web server) + `heya_pipeline` (GPU) — cannot merge |
| OS | Windows 11, miniconda at `C:\Users\Bhanu\miniconda3` |
| Ollama path | `C:\Users\Bhanu\AppData\Local\Programs\Ollama\ollama.exe` |
| Pipeline Python | `C:\Users\Bhanu\miniconda3\envs\heya_pipeline\python.exe` |

---

## 4. Repository Structure

```
project/
├── backend/
│   ├── main.py                # FastAPI app — all HTTP endpoints + folder watcher
│   ├── database.py            # SQLAlchemy models, session factory, CRUD helpers
│   ├── auth.py                # JWT encode/decode, bcrypt, CurrentUser dataclass
│   ├── auth_router.py         # POST /auth/login
│   ├── admin_router.py        # /admin/* (heya_admin only)
│   ├── alert_router.py        # /alerts/*
│   ├── export_router.py       # GET /export/csv/{id}, GET /export/report/{id}
│   ├── rag.py                 # RAG handler — SQL stats + pgvector + Cerebras LLM
│   ├── recommendations.py     # generate_recommendations() + generate_client_alerts()
│   ├── quality.py             # compute_quality_score() + quality_grade()
│   ├── pipeline.py            # pyannote → acoustic features (heya_pipeline env)
│   ├── emotion_processor.py   # emotion2vec inference (heya_pipeline env)
│   ├── topic_classifier.py    # keyword-based call topic classification
│   ├── webhook_processor.py   # Retell webhook → DB ingestion
│   ├── ingest_dataset.py      # bulk ingest from dataset/ folder
│   ├── run_pipeline.py        # batch audio pipeline runner
│   ├── run_single_pipeline.py # single-call pipeline (used by watcher + upload)
│   ├── seed_users.py          # create demo users
│   ├── migrate_db.py          # core schema migrations
│   ├── migrate_pgvector.py    # call_embeddings table
│   ├── migrate_rls.py         # PostgreSQL Row Level Security
│   ├── migrate_emotion.py     # emotion columns on audio_insights
│   ├── migrate_search.py      # full-text GIN indexes
│   ├── migrate_topics.py      # topic column on calls
│   └── .env                   # secrets (gitignored)
│
├── frontend/
│   └── src/
│       ├── main.jsx               # entry — all routes, ProtectedRoute, RootRedirect
│       ├── App.css                # SHARED stylesheet (imported by all pages)
│       ├── api/apiClient.js       # axios with auto Bearer token
│       ├── context/
│       │   ├── AuthContext.jsx    # JWT in localStorage, login(), logout(), ready
│       │   └── FilterContext.jsx  # global filter state (date, flow, direction, topic)
│       ├── hooks/useClientData.js # fetches /stats + /insights for all client pages
│       ├── components/
│       │   ├── Sidebar.jsx        # nav sidebar
│       │   ├── MotionDrawer.jsx   # sliding call detail panel
│       │   └── AudioPlayer.jsx    # in-drawer audio playback
│       └── pages/
│           ├── Login.jsx
│           ├── AdminApp.jsx       # heya_admin god view (4 tabs)
│           └── client/
│               ├── ClientLayout.jsx
│               ├── Home.jsx           # KPI cards + 5 charts + alerts + calls
│               ├── Calls.jsx          # filter bar + table; Analytics/Live toggle
│               ├── AudioInsights.jsx  # 9 analytics sections
│               ├── Trends.jsx         # time-series charts
│               ├── AskYourData.jsx    # RAG chat interface
│               ├── Feed.jsx           # live call feed
│               ├── Alerts.jsx         # alert log
│               └── Search.jsx         # full-text search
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
├── tests/                     # pytest suite (15 test files)
├── docs/                      # project proposal + SOW PDFs
├── CLAUDE.md                  # AI assistant instructions
├── requirements.txt
└── README.md
```

---

## 5. Environment Setup

### Environment Variables (`backend/.env`)

```env
# PostgreSQL — non-default port 5435
DATABASE_URL=postgresql://postgres:<password>@localhost:5435/voice_ai

# App-role connection (RLS enforced — limited heya_app role)
APP_DATABASE_URL=postgresql://heya_app:<password>@localhost:5435/voice_ai

# Cerebras LLM for RAG answers
CEREBRAS_API_KEY=<your-key>
# Optional fallback if 235B queue is long:
# CEREBRAS_MODEL=llama3.1-8b

# Hugging Face token — required for pyannote model download
HF_TOKEN=<your-token>

# JWT signing secret
JWT_SECRET_KEY=heya-ai-voice-analytics-secret-2026-rmit

# Path to GPU conda env Python (for subprocess calls)
PIPELINE_PYTHON=C:\Users\Bhanu\miniconda3\envs\heya_pipeline\python.exe
```

### Conda Environments

Two separate environments are required due to Windows GPU DLL conflicts:

**`heya_audio`** — web server + RAG
```bash
conda create -n heya_audio python=3.11
conda activate heya_audio
pip install fastapi uvicorn sqlalchemy psycopg2-binary python-jose bcrypt python-dotenv pydantic
pip install langchain-core langchain-community openai requests pgvector
```

**`heya_pipeline`** — GPU audio processing
```bash
conda create -n heya_pipeline python=3.11
conda activate heya_pipeline
conda install pytorch torchvision torchaudio pytorch-cuda=11.8 -c pytorch -c nvidia
pip install pyannote.audio librosa transformers funasr
```

### Ollama Setup (for RAG)

```bash
# Start Ollama server
C:\Users\Bhanu\AppData\Local\Programs\Ollama\ollama.exe serve

# Pull embedding model (one-time)
ollama pull nomic-embed-text
```

---

## 6. Database Schema

**Connection:** PostgreSQL 15, port **5435**, database `voice_ai`

> **Critical:** The column `start_timstamp` has a one-letter typo (one `t`) that was in the original Retell export. It has been in the production schema since ingestion. **Never rename it.**

### Core Tables

```sql
clients
  id           TEXT  PRIMARY KEY     -- e.g. 'client_heya_001'
  name         TEXT                  -- display name
  folder_name  TEXT                  -- matches dataset/ subfolder
  created_at   TIMESTAMP

agents
  id           TEXT  PRIMARY KEY     -- Retell agent ID
  client_id    TEXT  REFERENCES clients
  name         TEXT
  version      TEXT

calls
  id                   TEXT  PRIMARY KEY    -- Retell call ID
  client_id            TEXT  REFERENCES clients
  agent_id             TEXT  REFERENCES agents
  call_type            TEXT                 -- 'phone_call'
  call_status          TEXT                 -- 'ended'
  direction            TEXT                 -- 'inbound' | 'outbound'
  start_timstamp       BIGINT               -- epoch ms (typo — one 't')
  end_timestamp        BIGINT               -- epoch ms
  duration_ms          INTEGER
  processing_status    TEXT                 -- 'pending_audio' | 'completed' | 'processing'
  call_successful      BOOLEAN
  user_sentiment       TEXT                 -- 'Positive' | 'Negative' | 'Neutral'
  call_summary         TEXT
  transcript           TEXT
  topic                TEXT                 -- keyword-classified topic
  created_at           TIMESTAMP

audio_insights
  id                       SERIAL  PRIMARY KEY
  call_id                  TEXT    REFERENCES calls
  engagement_score         NUMERIC(5,2)   -- 0–100 composite acoustic score
  silence_ratio            NUMERIC(5,4)   -- 0.0–1.0
  interruption_count       INTEGER
  hesitation_count         INTEGER
  conversation_flow        TEXT           -- 'smooth' | 'moderate' | 'poor'
  sentiment_trajectory     TEXT           -- 'improving' | 'stable' | 'deteriorating'
  quality_score            NUMERIC(5,2)   -- 0–100
  quality_grade            TEXT           -- 'A' | 'B' | 'C' | 'D' | 'F'
  agent_talk_time_sec      NUMERIC(8,2)
  customer_talk_time_sec   NUMERIC(8,2)
  total_silence_sec        NUMERIC(8,2)
  avg_pitch_hz             NUMERIC(8,2)
  agent_avg_pitch_hz       NUMERIC(8,2)
  customer_avg_pitch_hz    NUMERIC(8,2)
  avg_energy               NUMERIC(10,6)
  dominant_emotion         TEXT
  user_sentiment           TEXT

transcript_utterances
  id               SERIAL  PRIMARY KEY
  call_id          TEXT    REFERENCES calls
  utterness_index  INTEGER
  role             TEXT    -- 'agent' | 'user'
  content          TEXT
  emotion          TEXT
  emotion_score    NUMERIC(5,4)

call_embeddings
  id          SERIAL  PRIMARY KEY
  call_id     TEXT    REFERENCES calls
  client_id   TEXT    REFERENCES clients
  embedding   vector(768)   -- nomic-embed-text via Ollama
  summary     TEXT

rag_query_history
  id               SERIAL  PRIMARY KEY
  client_id        TEXT
  user_id          TEXT
  query            TEXT
  response         TEXT
  sources          TEXT[]
  query_type       TEXT
  response_time_ms INTEGER
  created_at       TIMESTAMP
```

### Row Level Security

The `heya_app` PostgreSQL role has RLS policies on all client-scoped tables. `APP_DATABASE_URL` must connect as `heya_app`. The `postgres` superuser bypasses RLS and should only be used for migrations.

### Full-Text Search Indexes

GIN indexes on `transcript_utterances.content` and `calls.call_summary` support PostgreSQL `plainto_tsquery` searches. Created by `migrate_search.py`.

---

## 7. Audio Intelligence Pipeline

### What It Computes

The pipeline runs in the `heya_pipeline` conda environment using PyTorch/CUDA. Each `.wav` file is processed end-to-end by `pipeline.py`.

| Feature | Method | Output |
|---|---|---|
| Speaker segments | pyannote.audio 3.x diarisation | speaker labels per time segment |
| Engagement score | Composite: pitch variation + energy + speech rate | 0–100 numeric |
| Silence ratio | Total silence time / call duration | 0.0–1.0 |
| Interruption count | Speaker overlaps in diarisation output | integer |
| Hesitation count | Short within-speech pauses | integer |
| Agent / customer talk time | Sum of speaker-labelled segments | seconds |
| Average pitch (Hz) | librosa `yin` estimator per utterance | numeric |
| Agent avg pitch (Hz) | Same, filtered to agent segments | numeric |
| Customer avg pitch (Hz) | Same, filtered to customer segments | numeric |
| Average energy | RMS energy per frame | numeric |
| Conversation flow | Pause frequency + duration analysis | smooth / moderate / poor |
| Sentiment trajectory | Engagement trend across call thirds | improving / stable / deteriorating |
| Dominant emotion | emotion2vec model — per-utterance, aggregated | text label |

### Engagement Score Formula

The engagement score is a composite (0–100) of:
- **Pitch variation** — higher variation = more engaged speaker
- **RMS energy** — vocal intensity relative to silence floor
- **Speech rate** — words per minute, penalised at extremes
- **Pause frequency** — fewer unnatural pauses = higher score

### Emotion Detection

Emotion labels come from **acoustic features** (pitch, energy, temporal patterns), not transcript text. The `emotion2vec` model classifies each utterance independently. Labels: `happy`, `sad`, `angry`, `fearful`, `disgusted`, `surprised`, `neutral`.

The dominant emotion per call is the mode of all customer utterance emotions. This is stored in `audio_insights.dominant_emotion`.

### Running the Pipeline

```bash
# Batch — all calls with processing_status = 'pending_audio'
conda activate heya_pipeline
cd backend
python run_pipeline.py

# Single call
python run_single_pipeline.py --call-id <call_id> --audio path/to/audio.wav

# Emotion post-processor (if dominant_emotion is missing)
python emotion_processor.py --client client_heya_001
python emotion_processor.py --client client_heya_002
# Use --limit 50 --offset N for chunked processing (~3-4 hours GPU total)
```

---

## 8. RAG Conversational Interface

### Architecture

Every query passes through three layers in order:

| Layer | Route Name | What It Does |
|---|---|---|
| **SQL Fast-Path** | `EXACT_MATCH` | Direct SQL query — used for "last call", "most recent", exact counts. No LLM. |
| **VERIFIED** | `STATS` | SQL aggregates injected into LLM context as verified facts. LLM formats the answer. |
| **SEMANTIC** | `SEMANTIC` | pgvector similarity search retrieves relevant call summaries. LLM synthesises. |

### Zero-Hallucination Design

The LLM (Cerebras Qwen3 235B) receives pre-computed SQL statistics as an explicit context block:

```
[VERIFIED STATS — do not generate numbers outside this block]
Total calls: 371
Success rate: 77.4%
Avg engagement: 55.6 / 100.0
...
```

The system prompt instructs the model not to invent numbers. If the answer isn't in the stats block, it says so.

### pgvector Semantic Search

- **Model:** `nomic-embed-text` via Ollama — 768-dimensional dense vectors
- **Storage:** `call_embeddings` table in PostgreSQL
- **Query:** cosine similarity (`<=>` operator in pgvector)
- **Tenant isolation:** all queries include `WHERE client_id = :cid` at SQL level

### LLM Details

- **Primary model:** `qwen-3-235b-a22b-instruct-2507` (235B Mixture-of-Experts)
- **Fallback model:** `llama3.1-8b` — set `CEREBRAS_MODEL=llama3.1-8b` in `.env`
- **Rate limit:** 60,000 tokens/minute (vs Groq's 6,000 TPM that was previously used)
- **SDK:** `openai` Python package with `base_url="https://api.cerebras.ai/v1"`

> **Note:** Do NOT use LangChain LLM wrapper classes. A bug in `langchain-core 0.3.86` causes `AttributeError: module 'langchain' has no attribute 'verbose'` when any LangChain LLM is instantiated in `heya_audio`. Use `_call_llm(prompt)` in `rag.py` which calls Cerebras directly.

### Building the Vector Store

```bash
# Ollama must be running first
C:\Users\Bhanu\AppData\Local\Programs\Ollama\ollama.exe serve

# Build embeddings via API
POST /embed/client_heya_001
Authorization: Bearer <admin-token>

# Or direct script
conda activate heya_audio
cd backend
python rebuild_rag.py
```

---

## 9. API Reference

### Authentication

All endpoints except `POST /auth/login` require `Authorization: Bearer <jwt-token>`.
JWT payload: `{ sub: user_id, client_id, role, exp }` — HS256 signed, 24-hour expiry.

```
POST /auth/login
Body: { "email": "...", "password": "..." }
Returns: { "access_token": "eyJ...", "token_type": "bearer" }
```

### Client Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/insights/{client_id}` | client / admin | All call rows joined with audio insights |
| GET | `/stats/{client_id}` | client / admin | Aggregate KPIs, benchmark, hourly breakdown, topics |
| GET | `/call/{call_id}` | client / admin | Single call detail + full transcript with emotions |
| GET | `/audio/{call_id}` | client / admin | Stream the `.wav` audio file |
| GET | `/feed/{client_id}` | client / admin | 30–50 most recent calls (live feed), poll every 5s |
| GET | `/search?q=<term>` | client / admin | Full-text transcript search, highlighted snippets |
| GET | `/recommendations/{client_id}` | admin | Portfolio-level recommendations |
| GET | `/client-alerts/{client_id}` | client / admin | Call-level alert flags |
| GET | `/emotions/{client_id}` | client / admin | Emotion distribution + weekly trend |
| GET | `/topics/{client_id}` | client / admin | Topic breakdown with percentages |

### RAG Endpoints

| Method | Path | Description |
|---|---|---|
| POST | `/query` | Natural language query — `{ question, client_id, history: [] }` |
| POST | `/embed/{client_id}` | Build / refresh vector store |

**Query Response:**
```json
{
  "question": "Which calls had frustrated customers?",
  "answer": "Based on verified data...",
  "route": "SEMANTIC",
  "sources": ["call_abc123", "call_def456"],
  "confidence": "HIGH"
}
```

### Pipeline / Upload Endpoints

| Method | Path | Description |
|---|---|---|
| POST | `/process-call` | Run pipeline on existing audio file |
| POST | `/upload-call` | Upload a WAV file; runs pipeline in background |
| POST | `/webhook/retell` | Retell AI webhook — HMAC-verified, background-queued |

### Admin Endpoints (heya_admin only)

| Method | Path | Description |
|---|---|---|
| GET | `/admin/users` | List all platform users |
| POST | `/admin/users` | Create a user |
| DELETE | `/admin/users/{user_id}` | Delete a user |
| GET | `/admin/clients/overview` | All clients with KPIs, silence ratio, queue depth |
| GET | `/admin/feed` | Real-time calls across ALL clients |

### Export Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/export/csv/{client_id}` | Download all calls + insights as CSV |
| GET | `/export/report/{client_id}` | Printable HTML summary report |

### Health Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/` | API status, version, endpoint list |
| GET | `/health/db` | PostgreSQL connection check |
| GET | `/health/queue` | Processing queue status per client |

### `/stats/{client_id}` — Full Response Shape

```json
{
  "client_id": "client_heya_001",
  "total_calls": 371,
  "successful_calls": 287,
  "success_rate": 77.4,
  "avg_duration_sec": 94.2,
  "audio_processed": 371,
  "pending_audio": 0,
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
  "sentiment": { "Positive": 120, "Negative": 95, "Neutral": 156 }
}
```

---

## 10. Frontend Pages & Components

### State Architecture

Pages never call the API directly. All data flows through two shared mechanisms:

- **`useClientData` hook** (`hooks/useClientData.js`) — fetches `/stats` and `/insights` once; returns `{ stats, insights, loading, lastUpdated, refresh }`
- **`FilterContext`** — global filter state (date range, flow, direction, topic) persists across page navigation

### Client Pages

| Page | Route | What It Shows |
|---|---|---|
| **Home** | `/dashboard/home` | KPI story cards, 5 embedded charts, call alerts panel, recent calls table |
| **Calls** | `/dashboard/calls` | Filter bar, call table, Analytics/Live tab toggle, call detail drawer with audio player |
| **Audio Insights** | `/dashboard/audio-insights` | 9 analytics sections with charts and explanatory text |
| **Trends** | `/dashboard/trends` | Time-series charts over selectable date ranges |
| **Ask Your Data** | `/dashboard/ask` | RAG chat interface with multi-turn conversation history |
| **Feed** | `/dashboard/feed` | Real-time call stream, 5s auto-poll |
| **Alerts** | `/dashboard/alerts` | Alert log and alert configuration |
| **Search** | `/dashboard/search` | Full-text search with highlighted snippets and call detail drawer |

### Audio Insights — 9 Sections

1. **Emotion Detection** — pie/bar chart of customer emotion distribution; tooltip explains acoustic (not text) source
2. **Engagement Scoring** — histogram 0–100, mean line, benchmark overlay
3. **Talk Time Distribution** — agent vs customer % split per call
4. **Conversation Flow** — smooth / moderate / poor breakdown
5. **Silence Analysis** — silence ratio distribution + success correlation callout box
6. **Sentiment Trajectory** — horizontal bars (improving / stable / deteriorating) + volume chart + insight line
7. **Speaking Rate** — words per minute histogram
8. **Acoustic Stress** — elevated pitch counts, avg speaking rate, pitch delta (customer vs agent Hz gap); framed as coaching opportunities
9. **Quality Grades** — A–F distribution across all processed calls

### Admin App (4 Tabs)

Accessible only to `role = heya_admin` at `/admin`.

| Tab | What It Shows |
|---|---|
| **Overview** | Client matrix — all KPIs; click any row to open drill-down panel |
| **Feed** | Real-time call stream across ALL clients |
| **Users** | Create / delete platform users, assign to clients |
| **Alerts** | Alert config + history per client |

**Drill-down panel** (click any client row): 7 analytics bar metrics (Engagement avg, Dominant Emotion mode, Trajectory % improving, Silence Ratio, Avg Interrupts, Avg Hesitations, Agent Consistency Score), call table with Trajectory and Emotion columns, portfolio-level recommendations, cross-client insight callout.

### Key Components

| Component | File | Purpose |
|---|---|---|
| `MotionDrawer` | `components/MotionDrawer.jsx` | Framer-motion sliding panel for call detail |
| `AudioPlayer` | `components/AudioPlayer.jsx` | In-drawer audio playback via `GET /audio/{call_id}` |
| `Sidebar` | `components/Sidebar.jsx` | Navigation sidebar |
| `AuthContext` | `context/AuthContext.jsx` | JWT in localStorage, `login()`, `logout()`, `ready` flag |
| `FilterContext` | `context/FilterContext.jsx` | Global filter state |
| `apiClient` | `api/apiClient.js` | Axios instance, auto Bearer token, base URL `:8000` |

---

## 11. Security Model

### Authentication

- All endpoints (except `/auth/login`) require a `Bearer` JWT
- HS256-signed using `JWT_SECRET_KEY` from `.env`
- Token payload: `{ sub: user_id, client_id, role, exp }`
- 24-hour expiry
- Passwords bcrypt-hashed directly (no passlib — breaks with bcrypt 4.x)

### Multi-Tenant Isolation (Three Layers)

| Layer | Mechanism | Where |
|---|---|---|
| 1. JWT Claims | `client_id` embedded in signed token; cannot be forged | `auth.py` |
| 2. App-level check | `_require_client_access(user, client_id)` called manually at each endpoint | `main.py` |
| 3. PostgreSQL RLS | `heya_app` role has RLS policies; row access blocked at DB level | `migrate_rls.py` |

### Roles

| Role | Access |
|---|---|
| `heya_admin` | All clients, admin panel, user management, cross-client feed |
| `client` | Only their own `client_id` — enforced in JWT + application check + RLS |

### Rate Limiting

In-memory per-IP rate limiter (would use Redis in production):
- RAG `/query` endpoint: 25 requests per 60 seconds per user
- Rate limit store uses `threading.Lock()` for thread safety

### Webhook Security

Retell webhooks are verified using HMAC-SHA256 signature against `RETELL_API_KEY`. Requests with invalid signatures return 401.

### Cross-Tenant RAG Protection

All pgvector similarity searches include `WHERE client_id = :cid` at the SQL level. A secondary post-retrieval filter in `rag.py` discards any documents that don't match the requesting client. Double protection.

---

## 12. Quality Scoring System

Each processed call receives a quality score (0–100) and letter grade (A–F) from `quality.py`.

### Score Formula

| Signal | Weight | Details |
|---|---|---|
| Engagement score | 35% | Acoustic composite from pipeline |
| Conversation flow | 25% | smooth = 100, moderate = 60, poor = 20 |
| Call outcome | 25% | `call_successful = true` → 100, false → 0, null → 50 |
| Customer emotion | 15% | happy=100, surprised=75, neutral=60, fearful=35, sad=30, disgusted=20, angry=15 |

### Grade Thresholds

| Grade | Score Range |
|---|---|
| A | ≥ 80 |
| B | 65–79 |
| C | 50–64 |
| D | 35–49 |
| F | < 35 |

### Engagement Benchmark

The Voice AI industry baseline is fixed at **62.0**. The delta (e.g., "6.4 points below benchmark") appears on the Home page KPI cards and in exported reports.

---

## 13. Alert System

### Call-Level Alerts (`generate_client_alerts`)

Shown on the client Home page. Generated by `recommendations.py`.

| Alert Type | Trigger |
|---|---|
| Early Disconnect | `duration_ms < 20,000` ms |
| Very Poor Engagement | `engagement_score < 25` |
| Abusive / Escalatory Language | Transcript contains flagged keywords: profanity, "sue", "refund", "cancel", "manager", etc. |
| Extreme Silence | `silence_ratio > 0.65` |
| High Interruptions | `interruption_count >= 8` |

### Portfolio Recommendations (`generate_recommendations`)

Shown in admin drill-down panel. Benchmark thresholds:

| Benchmark | Threshold |
|---|---|
| Healthy engagement | 65.0 / 100 |
| Critical engagement | 45.0 / 100 |
| Target success rate | 80% |
| Elevated silence ratio | 15% |
| Critical silence ratio | 30% |
| High interruptions (avg) | 3.0 per call |
| Poor flow (warning) | 40% of calls |
| Poor flow (critical) | 65% of calls |
| Negative sentiment (high) | 25% of calls |

---

## 14. Export & Reports

### CSV Export

`GET /export/csv/{client_id}` — streams a `.csv` with one row per call. Includes all call metadata, audio insight metrics, quality score, and quality grade. Columns match the dashboard exactly.

### HTML Report

`GET /export/report/{client_id}` — printable HTML page with:

- Client name and generation timestamp
- KPI cards: total calls, success rate, avg engagement + industry benchmark label, avg duration, avg silence
- Delta label (above/below the 62.0 baseline)
- Conversation flow breakdown
- Emotion breakdown

To export as PDF: open in browser → File → Print → Save as PDF.

---

## 15. Demo Clients & Accounts

### Login Credentials

| Email | Password | Role | Access |
|---|---|---|---|
| `admin@heya.au` | `heya_admin_2026` | heya_admin | All clients — God View |
| `admin@artel.com` | `artel_2026` | client | Artel Apartments only |
| `admin@mvaallegal.com` | `mvaa_2026` | client | MVAA Legal only |

### Client Profiles

#### Artel Apartments (`client_heya_001`)

Property management company in Brunswick, Melbourne.

- **AI Agent:** Sasha — handles all inbound calls 24/7
- **Capabilities:** check-in instructions (access codes, key safes, parking), booking inquiries, property FAQs, amenity questions, guest identity verification, secure SMS forms, human escalation
- **Data:** ~385 calls, **fully processed** through the audio pipeline

#### MVAA Legal (`client_heya_002`)

Motor vehicle accident law firm in Melbourne.

| Agent | Direction | Role |
|---|---|---|
| **Justine** | Inbound | Front desk — inquiries, case updates, routing |
| **Sarah** | Outbound | Calls at-fault drivers to collect insurance details |
| **At Fault Driver** | Inbound | Handles return calls from at-fault drivers |
| **Julia** | Outbound | Checks whether clients have signed Welcome Pack |
| **Follow-up Emailer** | Inbound | Handles return calls from Welcome Pack follow-up |

- **Data:** ~433 calls, **partially processed**

---

## 16. Running the Application

### Terminal 1 — Backend

```powershell
conda activate heya_audio
cd D:\rmit\semester_4\project\backend
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

On startup: creates tables if missing, checks Ollama health, starts folder watcher daemon.

### Terminal 2 — Frontend

```powershell
cd D:\rmit\semester_4\project\frontend
npm run dev
# Opens at http://localhost:5173
```

### Terminal 3 — Ollama (for RAG only)

```powershell
C:\Users\Bhanu\AppData\Local\Programs\Ollama\ollama.exe serve
```

Required only for "Ask Your Data" queries and embedding rebuilds.

### Automated Ingestion (Folder Watcher)

The server watches two dataset directories. Drop a new `call_xxx/` folder (containing `metadata.json` + `audio.wav`) into either directory and it will automatically:

1. Ingest metadata + transcript (Phase 1, immediate)
2. Launch the GPU pipeline subprocess (Phase 2, background)

```
D:\rmit\semester_4\project\dataset\artel_apartments\recordings\
D:\rmit\semester_4\project\dataset\mvaa_legal\recordings\
```

---

## 17. Known Gotchas

These are non-obvious facts that have caused bugs. Read before making changes.

### Database

| Gotcha | Detail |
|---|---|
| **Port is 5435** | Not the default 5432. All connection strings must use 5435. |
| **`start_timstamp` has one `t`** | Typo from original Retell export. Aliased to `start_timestamp` in Python. Never rename. |
| **RLS uses `heya_app` role** | `APP_DATABASE_URL` connects as `heya_app`. The `postgres` superuser bypasses RLS. |

### Backend

| Gotcha | Detail |
|---|---|
| **`_require_client_access()` is not `Depends()`** | It's a plain function — must be called manually at each endpoint. |
| **No passlib** | `import bcrypt` directly. passlib breaks with bcrypt 4.x hash format. |
| **No LangChain LLM wrappers** | `langchain-core 0.3.86` bug causes crash on LLM instantiation in `heya_audio`. Use `openai` SDK directly. |
| **`safe_json_float()` for numerics** | Pipeline can produce `NaN`/`Inf`. Always use this helper before returning numeric values. |

### Frontend

| Gotcha | Detail |
|---|---|
| **No Redux** | State = `AuthContext` + `useClientData` hook. Pages don't call API directly. |
| **`App.jsx` was deleted** | Entry point is `main.jsx`. Do not recreate `App.jsx`. |
| **`App.css` is shared** | Imported by every page. CSS changes affect the entire application. |
| **`FilterContext` persists across pages** | Filters set on Calls page are active on Home, and vice versa. |

### Infrastructure

| Gotcha | Detail |
|---|---|
| **Two conda envs, never merged** | `heya_audio` (web) and `heya_pipeline` (GPU) have conflicting CUDA DLLs on Windows. |
| **Groq is replaced by Cerebras** | Any `GROQ_API_KEY` references in old code are stale. |
| **Ollama must be running for RAG** | Server prints a startup warning if unreachable. All other features work without it. |

---

## 18. Test Suite

**Location:** `tests/` directory, 15 test files
**Framework:** pytest
**Config:** `pytest.ini` at project root

```bash
conda activate heya_audio
cd D:\rmit\semester_4\project
pytest tests/ -v
```

| Test File | Coverage Area |
|---|---|
| `test_auth.py` | Login, token generation, invalid credentials |
| `test_health.py` | Health endpoints |
| `test_stats.py` | Stats endpoint, KPI fields |
| `test_insights.py` | Insights endpoint |
| `test_calls.py` | Call detail, transcript |
| `test_admin.py` | Admin endpoints, role enforcement |
| `test_alerts.py` | Alert detection logic |
| `test_recommendations.py` | Recommendation thresholds |
| `test_quality.py` | Quality scoring + grade assignment |
| `test_export.py` | CSV and HTML report endpoints |
| `test_search.py` | Full-text search |
| `test_security.py` | Tenant isolation, 403 enforcement |
| `test_database_helpers.py` | DB CRUD helpers, JSON serialisation |
| `conftest.py` | Shared fixtures, test DB setup |

---

*Documentation generated: 2026-05-26*
*RMIT COSC2667/COSC2777, Semester 4*
