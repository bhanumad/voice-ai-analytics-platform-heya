# Heya AI — Voice Analytics Platform
## Full Technical Documentation

**Handover document — Heya AI internal team**  
**Last updated:** 2026-05-31  
**API Version:** 2.0.0  
**Project location:** `D:\rmit\semester_4\project`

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
9. [Agent Analysis — ReAct Engine](#9-agent-analysis--react-engine)
10. [API Reference](#10-api-reference)
11. [Frontend Pages & Components](#11-frontend-pages--components)
12. [Security Model](#12-security-model)
13. [Quality Scoring System](#13-quality-scoring-system)
14. [Alert System](#14-alert-system)
15. [Export & Reports](#15-export--reports)
16. [Demo Clients & Accounts](#16-demo-clients--accounts)
17. [Running the Application](#17-running-the-application)
18. [Known Gotchas](#18-known-gotchas)
19. [Test Suite](#19-test-suite)

---

## 1. Project Overview

Heya AI is a **multi-tenant SaaS platform** that processes AI voice agent call recordings and surfaces call intelligence dashboards to clients. It is designed for businesses that use AI voice agents (such as Retell AI) to handle inbound/outbound phone calls.

### Core Capabilities

| Capability | Description |
|---|---|
| **Audio Intelligence Pipeline** | pyannote speaker diarisation + librosa acoustic features extract engagement scores, sentiment trajectory, silence ratios, interruption counts, and emotion detection from raw `.wav` files |
| **RAG Conversational Interface** | pgvector embeddings + Cerebras LLM (Qwen3 235B MoE) allow users to ask natural language questions over their call data |
| **ReAct Agent Analysis** | Multi-step reasoning agent with 4 tools — performs deep per-agent performance analysis with transparent reasoning chain |
| **Multi-Tenant Dashboard** | Per-client analytics dashboards with full data isolation via JWT + PostgreSQL Row Level Security |
| **Live Call Feed** | Webhook-based real-time ingestion from Retell AI, with 5-second polling dashboard updates |
| **Admin God View** | Cross-client oversight panel for the Heya AI team with portfolio-level insights, cross-client RAG, and user management |
| **Light / Dark Theme** | Full dark/light mode toggle persisted per user in localStorage |

### What Makes It Different

- **Acoustic-first emotion detection** — emotion is inferred from vocal pitch and energy patterns, not transcript text. Detects emotional state even when words are neutral.
- **Zero-hallucination RAG** — all numerical answers come from verified SQL stats injected into the LLM context. The model formats; it does not invent.
- **Three-layer tenant isolation** — JWT claims + application-level checks + PostgreSQL RLS. Cross-tenant data leakage is structurally impossible.
- **Client-scoped agent intelligence** — the ReAct agent's system prompt is dynamically built from the database; agents only know about their own client's persona names.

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
│  agent_router.py  — /agent/analyze/{id}, /agent/tools   │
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
  │  → webhook_processor.py                     │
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
7. **Agent query** → `/agent/analyze/{client_id}` runs ReAct loop with 4 DB tools → returns answer + reasoning chain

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
| LLM | Cerebras API — Qwen3 235B MoE | via openai SDK, 60K TPM |
| ReAct agent | LangChain ReAct | client-scoped, 4 tools |

### Frontend

| Component | Technology | Version |
|---|---|---|
| UI framework | React | 19 |
| Build tool | Vite | 8 |
| Routing | react-router-dom | v7 |
| Charts | recharts | 3.x |
| Animation | framer-motion | 12.x |
| HTTP client | axios | 1.x |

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
│   ├── admin_router.py        # /admin/* (heya_admin only) — overview, calls, agents, users, feed
│   ├── agent_router.py        # /agent/analyze/{id}, /agent/tools (ReAct engine)
│   ├── alert_router.py        # /alerts/*
│   ├── export_router.py       # GET /export/csv/{id}, GET /export/report/{id}
│   ├── rag.py                 # RAG handler — SQL stats + pgvector + Cerebras LLM
│   ├── agent.py               # ReAct engine — 4 tools, client-scoped system prompt
│   ├── recommendations.py     # generate_recommendations() + generate_client_alerts()
│   ├── quality.py             # compute_quality_score() + quality_grade()
│   ├── pipeline.py            # pyannote → acoustic features (heya_pipeline env)
│   ├── emotion_processor.py   # emotion2vec inference (heya_pipeline env)
│   ├── topic_classifier.py    # keyword-based call topic classification
│   ├── webhook_processor.py   # Retell webhook → DB ingestion
│   ├── ingest_dataset.py      # bulk ingest from dataset/ folder
│   ├── run_pipeline.py        # batch audio pipeline runner
│   ├── run_single_pipeline.py # single-call pipeline (watcher + upload)
│   ├── rebuild_rag.py         # rebuild pgvector embeddings for all clients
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
│       ├── index.css              # CSS variables for dark/light themes
│       ├── api/apiClient.js       # axios with auto Bearer token
│       ├── context/
│       │   ├── AuthContext.jsx    # JWT in localStorage, login(), logout(), ready flag
│       │   ├── FilterContext.jsx  # global filter state (date, flow, direction, topic, agent)
│       │   └── ThemeContext.jsx   # dark/light theme toggle, persists to localStorage
│       ├── hooks/useClientData.js # fetches /stats + /insights for all client pages
│       ├── components/
│       │   ├── Sidebar.jsx        # nav sidebar with theme toggle at bottom
│       │   ├── MotionDrawer.jsx   # sliding call detail panel (framer-motion)
│       │   └── AudioPlayer.jsx    # in-drawer audio playback
│       └── pages/
│           ├── Login.jsx
│           ├── AdminApp.jsx       # heya_admin god view — 4 tabs
│           └── client/
│               ├── ClientLayout.jsx
│               ├── Home.jsx           # KPI cards + 5 charts + alerts + calls
│               ├── Calls.jsx          # filter bar (incl. agent) + table + drawer
│               ├── AudioInsights.jsx  # 9 analytics sections
│               ├── Trends.jsx         # time-series charts
│               ├── AskYourData.jsx    # RAG chat + Agent Analysis section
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
├── tests/                     # pytest suite — 15 test files
├── docs/                      # this document + SOW + proposal PDFs
├── CLAUDE.md                  # AI assistant instructions for this codebase
├── requirements.txt           # Python dependencies (heya_audio env)
└── README.md                  # setup and handover guide
```

---

## 5. Environment Setup

### Environment Variables (`backend/.env`)

```env
# PostgreSQL — non-default port 5435
DATABASE_URL=postgresql://postgres:<password>@localhost:5435/voice_ai

# App-role connection (RLS enforced — limited heya_app role)
APP_DATABASE_URL=postgresql://heya_app:<password>@localhost:5435/voice_ai

# Cerebras LLM for RAG answers and agent analysis
CEREBRAS_API_KEY=<your-key>
# Optional fallback if 235B queue is long:
# CEREBRAS_MODEL=llama3.1-8b

# Hugging Face token — required for pyannote model download
HF_TOKEN=<your-token>

# JWT signing secret
JWT_SECRET_KEY=heya-ai-voice-analytics-secret-2026-rmit

# Path to GPU conda env Python (for subprocess calls from web server)
PIPELINE_PYTHON=C:\Users\Bhanu\miniconda3\envs\heya_pipeline\python.exe
```

### Conda Environments

Two separate environments are required due to Windows GPU DLL conflicts:

**`heya_audio`** — web server + RAG + agent analysis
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

```powershell
# Start Ollama server
C:\Users\Bhanu\AppData\Local\Programs\Ollama\ollama.exe serve

# Pull embedding model (one-time)
ollama pull nomic-embed-text
```

---

## 6. Database Schema

**Connection:** PostgreSQL 15, port **5435**, database `voice_ai`

> **Critical:** The column `start_timstamp` has a one-letter typo (one `t`) that was in the original Retell export. It has been in the production schema since ingestion. **Never rename it.**

> **Critical:** `user_sentiment` values in the database are **capitalised**: `'Positive'`, `'Negative'`, `'Neutral'`. Always `.toLowerCase()` in frontend code before comparing against CSS class maps or JavaScript objects.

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
  name         TEXT                  -- technical name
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
  processing_status    TEXT                 -- 'pending_audio' | 'completed' | 'processing' | 'skipped_empty'
  call_successful      BOOLEAN
  user_sentiment       TEXT                 -- 'Positive' | 'Negative' | 'Neutral' (capitalised)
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
  dominant_emotion         TEXT           -- mode of customer utterance emotions
  user_sentiment           TEXT

transcript_utterances
  id               SERIAL  PRIMARY KEY
  call_id          TEXT    REFERENCES calls
  utterness_index  INTEGER
  role             TEXT    -- 'agent' | 'user'
  content          TEXT
  emotion          TEXT    -- per-utterance emotion from emotion2vec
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
| Dominant emotion | emotion2vec model per-utterance, aggregated to call level | text label |

### Engagement Score Formula

The engagement score is a composite (0–100) of:
- **Pitch variation** — higher variation signals a more engaged speaker
- **RMS energy** — vocal intensity relative to silence floor
- **Speech rate** — words per minute, penalised at extremes
- **Pause frequency** — fewer unnatural pauses = higher score

### Emotion Detection

Emotion labels come from **acoustic features** (pitch, energy, temporal patterns), not transcript text. The `emotion2vec` model classifies each utterance independently via word-timing data from the transcript. Labels: `happy`, `sad`, `angry`, `fearful`, `disgusted`, `surprised`, `neutral`.

The dominant emotion per call is the mode of all customer utterance emotions and is stored in `audio_insights.dominant_emotion`. The per-utterance emotions are stored in `transcript_utterances.emotion` + `emotion_score`.

### Running the Pipeline

```powershell
# Always set this on Windows before running any pipeline script
$env:PYTHONIOENCODING = "utf-8"

# Batch — all calls with processing_status = 'pending_audio'
conda activate heya_pipeline
cd backend
python run_pipeline.py

# Single call
python run_single_pipeline.py --call-id <call_id> --audio path/to/audio.wav

# Emotion post-processor (fills missing dominant_emotion for processed calls)
C:\Users\Bhanu\miniconda3\envs\heya_pipeline\python.exe emotion_processor.py --client client_heya_001
C:\Users\Bhanu\miniconda3\envs\heya_pipeline\python.exe emotion_processor.py --client client_heya_002

# Chunked processing (use --limit / --offset for partial runs)
python emotion_processor.py --client client_heya_001 --limit 50 --offset 0
```

### pyannote Authentication

1. Create a Hugging Face account and accept the terms for `pyannote/speaker-diarization-3.0`
2. Generate an access token and set `HF_TOKEN=<token>` in `backend/.env`

### Automated Folder Watcher

The web server watches two directories. Drop a new `call_xxx/` folder containing `metadata.json` + `audio.wav` and it automatically runs Phase 1 ingestion then launches the GPU pipeline subprocess.

```
D:\rmit\semester_4\project\dataset\artel_apartments\recordings\
D:\rmit\semester_4\project\dataset\mvaa_legal\recordings\
```

---

## 8. RAG Conversational Interface

### Architecture

Every query passes through three layers in order:

| Layer | Route Name | What It Does |
|---|---|---|
| **SQL Fast-Path** | `EXACT_MATCH` | Direct SQL for exact lookups — no LLM involved |
| **VERIFIED** | `STATS` | SQL aggregates injected into LLM context as verified facts |
| **SEMANTIC** | `SEMANTIC` | pgvector cosine similarity retrieves relevant call summaries |

### Zero-Hallucination Design

The LLM (Cerebras Qwen3 235B) receives pre-computed SQL statistics as an explicit context block:

```
[VERIFIED STATS — do not generate numbers outside this block]
Total calls: 371
Success rate: 77.4%
Avg engagement: 55.6 / 100.0
...
```

The system prompt instructs the model not to invent numbers outside this block. If the answer is not in the stats, it says so.

### Admin Cross-Client Mode

When `client_id = "heya_admin"` is passed to the RAG endpoint, `rag.py` switches to platform-wide mode:

- `_build_admin_stats_context()` — aggregates totals + per-client breakdown + all agents across all clients
- `_build_admin_system_prompt()` — enables cross-client comparison questions
- `_secure_semantic_search()` — searches ALL clients' embeddings (no `client_id` filter)
- The query skips `text_to_sql` and `_direct_sql_answer` paths, using the `admin_platform` route label

The Admin Intelligence tab sends `client_id: "heya_admin"` when "Platform Overview (All Clients)" is selected from the dropdown. Answers are badged with a CROSS-CLIENT indicator.

### pgvector Semantic Search

- **Model:** `nomic-embed-text` via Ollama — 768-dimensional dense vectors
- **Storage:** `call_embeddings` table in PostgreSQL
- **Query:** cosine similarity (`<=>` operator in pgvector)
- **Tenant isolation:** all queries include `WHERE client_id = :cid` at SQL level; a secondary post-retrieval filter in `rag.py` discards any documents that don't match the requesting client

### LLM Details

- **Primary model:** `qwen-3-235b-a22b-instruct-2507` (235B Mixture-of-Experts)
- **Fallback model:** `llama3.1-8b` — set `CEREBRAS_MODEL=llama3.1-8b` in `.env`
- **Rate limit:** 60,000 tokens/minute
- **SDK:** `openai` Python package with `base_url="https://api.cerebras.ai/v1"`

> **Critical:** Do NOT use LangChain LLM wrapper classes in `heya_audio`. A bug in `langchain-core 0.3.86` causes `AttributeError: module 'langchain' has no attribute 'verbose'` when any LangChain LLM is instantiated. The `_call_llm(prompt)` function in `rag.py` calls Cerebras directly via the openai SDK.

### Building the Vector Store

This is an explicit offline step. Never inline it in the web server.

```bash
# Ollama must be running first
C:\Users\Bhanu\AppData\Local\Programs\Ollama\ollama.exe serve

# Build via API
POST /embed/client_heya_001
Authorization: Bearer <admin-token>

# Or direct script
conda activate heya_audio
cd backend
python rebuild_rag.py
```

---

## 9. Agent Analysis — ReAct Engine

### Overview

`agent.py` implements a LangChain ReAct (Reasoning + Acting) loop that performs deep per-agent performance analysis. It uses 4 database tools and returns a structured answer with a full reasoning chain exposed to the user.

The system prompt is **dynamically built** from the database for each request. `_client_agent_options(client_id)` queries which `persona_name` values belong to the requesting client — only those are listed in the prompt. This is a critical security constraint: hardcoding all agent names would allow cross-tenant information leakage.

### Tools (4)

| Tool | Description |
|---|---|
| `get_call_stats` | Aggregate statistics for a specific agent: volume, success rate, avg engagement, avg duration, top topic |
| `get_engagement_trend` | Engagement score trend over time (weekly buckets) |
| `get_sentiment_breakdown` | Sentiment distribution (Positive / Negative / Neutral counts and percentages) |
| `get_sample_calls` | Retrieve sample calls filtered by outcome or quality grade |

All tools include a `client_id` parameter enforced at the SQL level.

### Endpoints

```
POST /agent/analyze/{client_id}
Authorization: Bearer <jwt-token>
Body: {
  "query": "How is Sasha performing this month?",
  "agent_name": "Sasha"   // optional — scopes tools to this agent
}

Response: {
  "answer": "Based on analysis...",
  "tools_used": ["get_call_stats", "get_engagement_trend"],
  "steps": [
    { "thought": "...", "action": "get_call_stats", "observation": "..." }
  ],
  "confidence": "HIGH",
  "step_count": 3,
  "latency_ms": 4200
}

GET /agent/tools
Authorization: Bearer <jwt-token>
Response: { "tools": [{ "name": "...", "description": "..." }] }
```

### Frontend Integration

Agent Analysis is the second section in `AskYourData.jsx` (below the RAG chat):

- Client-scoped agent cards are rendered — Artel sees only Sasha; MVAA sees Justine, Sarah, Julia
- Preset analysis pills trigger canned prompts per selected agent
- Answers are rendered in the chat history with:
  - Confidence badge (HIGH / MEDIUM / LOW)
  - Tools used chips
  - Step count + latency
  - Collapsible reasoning chain (toggle to show/hide thought/action/observation steps)

---

## 10. API Reference

### Authentication

All endpoints except `POST /auth/login` require `Authorization: Bearer <jwt-token>`.

JWT payload: `{ sub: user_id, client_id, role, name, exp }` — HS256-signed, 24-hour expiry.

```
POST /auth/login
Body:    { "email": "...", "password": "..." }
Returns: { "access_token": "eyJ...", "token_type": "bearer" }
```

### Client Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/insights/{client_id}` | client / admin | All call rows joined with audio insights; includes `agent_id`, `agent_name` (persona_name) |
| GET | `/stats/{client_id}` | client / admin | Aggregate KPIs, benchmark, hourly breakdown, topics |
| GET | `/call/{call_id}` | client / admin | Single call detail + full transcript with per-utterance emotions |
| GET | `/audio/{call_id}` | client / admin | Stream the `.wav` audio file |
| GET | `/feed/{client_id}` | client / admin | 30–50 most recent calls (live feed, poll every 5s) |
| GET | `/search?q=<term>` | client / admin | Full-text transcript search, highlighted snippets |
| GET | `/client-alerts/{client_id}` | client / admin | Call-level alert flags for Home page |
| GET | `/emotions/{client_id}` | client / admin | Emotion distribution + weekly trend |
| GET | `/topics/{client_id}` | client / admin | Topic breakdown with percentages |
| GET | `/recommendations/{client_id}` | admin | Portfolio-level recommendations |

### `/stats/{client_id}` — Full Response Shape

```json
{
  "client_id": "client_heya_001",
  "total_calls": 314,
  "successful_calls": 243,
  "success_rate": 77.4,
  "avg_duration_sec": 94.2,
  "audio_processed": 314,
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
  "sentiment": { "Positive": 120, "Negative": 95, "Neutral": 99 },
  "flow_breakdown": { "smooth": 45, "moderate": 180, "poor": 89 },
  "emotion_breakdown": { "neutral": 120, "happy": 45 },
  "sentiment_breakdown": { "improving": 89, "stable": 150, "deteriorating": 75 }
}
```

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

**Cross-Client Admin Query:**
```json
{ "question": "Which client has better engagement?", "client_id": "heya_admin", "history": [] }
```

### Agent Analysis Endpoints

| Method | Path | Description |
|---|---|---|
| POST | `/agent/analyze/{client_id}` | ReAct agent analysis |
| GET | `/agent/tools` | List available tool names and descriptions |

### Admin Endpoints (heya_admin only)

| Method | Path | Description |
|---|---|---|
| GET | `/admin/users` | List all platform users |
| POST | `/admin/users` | Create a user |
| DELETE | `/admin/users/{user_id}` | Delete a user |
| GET | `/admin/clients/overview` | All clients with KPIs, silence ratio, queue depth |
| GET | `/admin/feed` | Real-time calls across ALL clients (limit=1–100) |
| GET | `/admin/calls` | All calls across all clients — full filter support, 24 fields |
| GET | `/admin/agents?client_id=<id>` | Agents for a specific client (for dropdown population) |

#### `/admin/calls` — Filter Parameters

| Param | Type | Default | Description |
|---|---|---|---|
| `client_id` | string | — | Filter by client |
| `agent_id` | string | — | Filter by agent |
| `date_from` | string | — | ISO date lower bound |
| `date_to` | string | — | ISO date upper bound |
| `direction` | string | — | `inbound` or `outbound` |
| `flow` | string | — | `smooth`, `moderate`, or `poor` |
| `trajectory` | string | — | `improving`, `stable`, or `deteriorating` |
| `sentiment` | string | — | `Positive`, `Negative`, or `Neutral` |
| `topic` | string | — | keyword topic label |
| `limit` | integer | 500 | max rows returned |

### Pipeline / Upload Endpoints

| Method | Path | Description |
|---|---|---|
| POST | `/process-call` | Run pipeline on existing audio file |
| POST | `/upload-call` | Upload a WAV file; runs pipeline in background |
| POST | `/webhook/retell` | Retell AI webhook — HMAC-SHA256 verified, background-queued |

### Export Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/export/csv/{client_id}` | Download all calls + insights as CSV (UTF-8 BOM) |
| GET | `/export/report/{client_id}` | Printable HTML summary report |

### Health Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/` | API status, version, endpoint list |
| GET | `/health/db` | PostgreSQL connection check |
| GET | `/health/queue` | Processing queue status per client |

---

## 11. Frontend Pages & Components

### State Architecture

Pages never call the API directly. All data flows through three shared mechanisms:

| Mechanism | File | Purpose |
|---|---|---|
| `useClientData` hook | `hooks/useClientData.js` | Fetches `/stats` + `/insights` once; returns `{ stats, insights, loading, lastUpdated, refresh }` |
| `FilterContext` | `context/FilterContext.jsx` | Global filter state: date range, flow, direction, topic, **agent**. Persists across page navigation. Includes `clearFilters()`, `hasActiveFilters`, `applyTo()`. |
| `ThemeContext` | `context/ThemeContext.jsx` | Dark/light theme. Provides `theme` / `toggleTheme`. Sets `data-theme` on `<html>`. Persists to `localStorage` as `heya_theme`. |

### Theme System

`index.css` defines two complete theme layers using CSS variables:

- `:root` — dark theme (default)
- `[data-theme="light"]` — light theme overrides

Key variables: `--bg`, `--surface`, `--surface2`, `--text`, `--border`, `--muted`, `--accent`, `--danger`, `--tooltip-bg`, `--track-bg`, `--hover-bg`, `--line-faint`, `--inset-bg`.

Never hardcode colour values in component CSS. Always use the variable tokens so both themes work.

Toggle buttons:
- Client sidebar: `☀ / 🌙` button at the bottom of `Sidebar.jsx`
- Admin: toggle button in the `AdminApp.jsx` header bar

### Client Pages

| Page | Route | What It Shows |
|---|---|---|
| **Home** | `/dashboard/home` | KPI story cards, 5 embedded charts, call alerts panel, recent calls table |
| **Calls** | `/dashboard/calls` | Filter bar (date, flow, direction, topic, agent), call table with agent column, Analytics/Live toggle, call detail drawer with audio player |
| **Audio Insights** | `/dashboard/audio-insights` | 9 analytics sections with charts |
| **Trends** | `/dashboard/trends` | Time-series charts over selectable date ranges |
| **Ask Your Data** | `/dashboard/ask` | RAG multi-turn chat + Agent Analysis section |
| **Feed** | `/dashboard/feed` | Real-time call stream, 5s auto-poll |
| **Alerts** | `/dashboard/alerts` | Alert log and configuration |
| **Search** | `/dashboard/search` | Full-text search with highlighted snippets and call detail drawer |

#### Calls Page — Agent Filter

`filterAgent` / `setFilterAgent` live in `FilterContext` with a default of `'all'`. The agent dropdown in `Calls.jsx` is built dynamically from `insights` data via `useMemo` — only agents present in the current client's calls are shown. Selecting an agent filters the call table. The Agent column shows `persona_name` as an indigo badge (`—` if no agent). `filterAgent` is included in `clearFilters()` and `hasActiveFilters`.

#### Audio Insights — 9 Sections

1. **Emotion Detection** — pie/bar chart of customer emotion distribution; tooltip explains acoustic (not text) source
2. **Engagement Scoring** — histogram 0–100, mean line, benchmark overlay
3. **Talk Time Distribution** — agent vs customer % split
4. **Conversation Flow** — smooth / moderate / poor breakdown
5. **Silence Analysis** — silence ratio distribution + success correlation callout
6. **Sentiment Trajectory** — horizontal bars + volume chart + insight line
7. **Speaking Rate** — words per minute histogram
8. **Acoustic Stress** — elevated pitch counts, avg speaking rate, pitch delta; framed as coaching opportunities
9. **Quality Grades** — A–F distribution

#### Ask Your Data — Two Sections

**Section 1 — RAG Chat:**
- Suggestion pills (general questions)
- Multi-turn conversation via `POST /query`
- Answers show confidence badge + source call IDs

**Section 2 — Agent Analysis:**
- Client-scoped agent cards (Artel: Sasha only; MVAA: Justine, Sarah, Julia)
- Preset analysis pills per selected agent
- Chat answers rendered with: confidence badge, tools_used chips, step count, latency, collapsible reasoning chain
- Calls `POST /agent/analyze/{clientId}`

### Admin App — 4 Tabs

Accessible only to `role = heya_admin` at `/admin`.

| Tab | What It Shows |
|---|---|
| **Overview** | Client matrix — all KPIs; click any row to open drill-down panel |
| **Feed** | Cross-client call feed — 18 columns, 9 filters, CSV export, 5s live refresh |
| **Intelligence** | RAG chat with "Platform Overview (All Clients)" dropdown → sends `client_id: "heya_admin"`. Cross-client suggestion pills. CROSS-CLIENT badge on answers. |
| **Users** | Create / delete platform users, assign to clients |

**Drill-down panel** (click any client row): 7 analytics bar metrics (Engagement avg, Dominant Emotion mode, Trajectory % improving, Silence Ratio, Avg Interrupts, Avg Hesitations, Agent Consistency Score), call table with Trajectory and Emotion columns, portfolio-level recommendations, cross-client insight callout.

#### Admin Feed — Live Refresh Pattern (`feedFiltersRef`)

The live refresh timer in `AdminApp.jsx` must always use the latest filter values, not stale state from the timer's closure. This is solved with a ref:

```jsx
const feedFiltersRef = useRef(feedFilters);
useEffect(() => { feedFiltersRef.current = feedFilters; }, [feedFilters]);

// Timer callback uses ref, not state:
const timer = setInterval(() => {
  fetchFeedData(feedFiltersRef.current);
}, 5000);
```

This ensures the 5-second timer always fires with the currently selected filters even without re-mounting.

#### Admin Feed — 18 Columns

| # | Column |
|---|---|
| 1 | Status indicator |
| 2 | Client |
| 3 | Call ID |
| 4 | Agent (persona_name) |
| 5 | Direction |
| 6 | Date / Time |
| 7 | Duration |
| 8 | Quality grade + score |
| 9 | Engagement mini-bar |
| 10 | Silence % |
| 11 | Interruptions |
| 12 | Flow chip |
| 13 | Trajectory ↑→↓ |
| 14 | Sentiment |
| 15 | Dominant Emotion |
| 16 | Topic badge |
| 17 | Outcome |
| 18 | Export row (CSV includes all 23 fields) |

### Key Components

| Component | File | Purpose |
|---|---|---|
| `MotionDrawer` | `components/MotionDrawer.jsx` | Framer-motion sliding panel for call detail |
| `AudioPlayer` | `components/AudioPlayer.jsx` | In-drawer audio playback via `GET /audio/{call_id}` |
| `Sidebar` | `components/Sidebar.jsx` | Navigation sidebar with theme toggle |
| `AuthContext` | `context/AuthContext.jsx` | JWT in localStorage, `login()`, `logout()`, `ready` flag |
| `FilterContext` | `context/FilterContext.jsx` | Global filter state including `filterAgent` |
| `ThemeContext` | `context/ThemeContext.jsx` | Theme state and toggle |
| `apiClient` | `api/apiClient.js` | Axios instance, auto Bearer token, base URL `:8000` |

---

## 12. Security Model

### Authentication

- All endpoints (except `/auth/login`) require a `Bearer` JWT
- HS256-signed using `JWT_SECRET_KEY` from `.env`
- Token payload: `{ sub: user_id, client_id, role, name, exp }`
- 24-hour expiry
- Passwords bcrypt-hashed directly (no passlib — breaks with bcrypt 4.x)

### Multi-Tenant Isolation (Three Layers)

| Layer | Mechanism | Where |
|---|---|---|
| 1. JWT Claims | `client_id` embedded in signed token; cannot be forged | `auth.py` |
| 2. App-level check | `_require_client_access(user, client_id)` plain function, called manually at each endpoint | `main.py` |
| 3. PostgreSQL RLS | `heya_app` role has RLS policies; row access blocked at DB level | `migrate_rls.py` |

### Roles

| Role | Access |
|---|---|
| `heya_admin` | All clients, admin panel, user management, cross-client feed, cross-client RAG |
| `client` | Only their own `client_id` — enforced in JWT, application check, and RLS |

### Agent Analysis Isolation

`agent.py` builds the system prompt dynamically using `_client_agent_options(client_id)`, which queries the `agents` table for `persona_name` values belonging to the requesting client. Only those names are listed in the prompt. A MVAA user cannot see Sasha's name in an agent response; an Artel user cannot see Justine, Sarah, or Julia.

### Rate Limiting

In-memory per-user rate limiter using `threading.Lock()`:
- RAG `/query` endpoint: 25 requests per 60 seconds per user
- (Would use Redis in production)

### Webhook Security

Retell webhooks are verified using HMAC-SHA256 signature against `RETELL_API_KEY`. Requests with invalid signatures return 401.

### Cross-Tenant RAG Protection

All pgvector similarity searches include `WHERE client_id = :cid` at the SQL level. A secondary post-retrieval filter in `rag.py` discards documents that don't match the requesting client. Double protection. Admin mode explicitly disables this filter and is gated behind `role = heya_admin`.

---

## 13. Quality Scoring System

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

## 14. Alert System

### Call-Level Alerts (`generate_client_alerts`)

Shown on the client Home page. Generated from `audio_insights` + `calls` data by `recommendations.py`.

| Alert Type | Trigger |
|---|---|
| Early Disconnect | `duration_ms < 20,000` |
| Very Poor Engagement | `engagement_score < 25` |
| Abusive / Escalatory Language | Transcript contains flagged keywords: profanity, "sue", "refund", "cancel", "manager", etc. |
| Extreme Silence | `silence_ratio > 0.65` |
| High Interruptions | `interruption_count >= 8` |

### Portfolio Recommendations (`generate_recommendations`)

Shown in the admin drill-down panel. Benchmark thresholds:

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

## 15. Export & Reports

### CSV Export

`GET /export/csv/{client_id}` — streams a `.csv` with one row per call. Includes all call metadata, audio insight metrics, quality score, and quality grade. UTF-8 BOM encoded so it opens correctly in Excel on Windows.

### HTML Report

`GET /export/report/{client_id}` — printable HTML page with:

- Client name and generation timestamp
- KPI cards: total calls, success rate, avg engagement + industry benchmark label, avg duration, avg silence
- Delta label (above/below the 62.0 baseline)
- Conversation flow breakdown
- Emotion breakdown

To export as PDF: open in browser → File → Print → Save as PDF.

---

## 16. Demo Clients & Accounts

### Login Credentials

| Email | Password | Role | Access |
|---|---|---|---|
| `admin@heya.au` | `heya_admin_2026` | heya_admin | All clients — God View |
| `admin@artel.com` | `artel_2026` | client | Artel Apartments only |
| `admin@mvaallegal.com` | `mvaa_2026` | client | MVAA Legal only |

### Client Profiles

#### Artel Apartments (`client_heya_001`)

Property management company in Brunswick, Melbourne.

- **AI Agent:** Sasha — all inbound calls 24/7
- **Capabilities:** check-in instructions (access codes, key safes, parking), booking inquiries, property FAQs, amenity questions, guest identity verification, secure SMS forms, human escalation
- **Data:** 314 calls, **fully processed** through audio pipeline + emotion labelling

#### MVAA Legal (`client_heya_002`)

Motor vehicle accident law firm in Melbourne.

| Agent | persona_name | Direction | Role |
|---|---|---|---|
| Sasha equivalent | Justine | Inbound | Front desk — inquiries, case updates, call routing |
| At-fault collector | Sarah | Outbound | Calls at-fault drivers to collect insurance details |
| At-fault return | Sarah | Inbound | Handles return calls from at-fault drivers |
| Welcome pack | Julia | Outbound | Checks whether clients have signed Welcome Pack |
| Welcome pack return | Julia | Inbound | Handles return calls from Welcome Pack follow-up |

- **Data:** ~421 calls, **fully processed** through audio pipeline + emotion labelling (419 pipeline-processed; 2 immediate hangups marked `skipped_empty`)

### Agent → Client Mapping

| persona_name | client_id | direction | role |
|---|---|---|---|
| Sasha | client_heya_001 | inbound | concierge |
| Justine | client_heya_002 | inbound | receptionist |
| Sarah | client_heya_002 | inbound + outbound | at_fault_collector |
| Julia | client_heya_002 | inbound + outbound | follow_up_emailer |

---

## 17. Running the Application

### Terminal 1 — Backend

```powershell
$env:PYTHONIOENCODING = "utf-8"
conda activate heya_audio
cd D:\rmit\semester_4\project\backend
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

On startup: creates tables if missing, checks Ollama health and prints a warning if unreachable, starts folder watcher daemon.

> Sign out and sign in once after any backend restart to refresh the JWT with the `name` field.

### Terminal 2 — Frontend

```powershell
cd D:\rmit\semester_4\project\frontend
npm run dev
# → http://localhost:5173
```

### Terminal 3 — Ollama (for RAG only)

```powershell
C:\Users\Bhanu\AppData\Local\Programs\Ollama\ollama.exe serve
```

Required only when using "Ask Your Data" or rebuilding vector store embeddings. All other dashboard features work without Ollama.

---

## 18. Known Gotchas

Read before making any changes. Every item here has caused a real bug.

### Database

| Gotcha | Detail |
|---|---|
| **Port is 5435** | Not the default 5432. All connection strings and pgvector calls must use 5435. |
| **`start_timstamp` has one `t`** | Typo from original Retell export. Aliased to `start_timestamp` in SQLAlchemy and SQL aliases. **Never rename the physical column.** |
| **RLS uses `heya_app` role** | `APP_DATABASE_URL` must connect as `heya_app`. The `postgres` superuser bypasses RLS — use only for migrations. |
| **`user_sentiment` is capitalised** | DB stores `'Positive'`, `'Negative'`, `'Neutral'`. Always `.toLowerCase()` before comparing in frontend JS/CSS lookups. |

### Backend

| Gotcha | Detail |
|---|---|
| **`_require_client_access()` is not `Depends()`** | Plain function — must be called manually at the top of each endpoint. Intentional for explicit control. |
| **No passlib** | `import bcrypt` directly. passlib breaks with bcrypt 4.x hash format. |
| **No LangChain LLM wrappers** | `langchain-core 0.3.86` crashes on LLM instantiation in `heya_audio`. Use `openai` SDK with Cerebras `base_url` directly in `_call_llm()`. |
| **`safe_json_float()` for all numerics** | Pipeline produces `NaN`/`Inf`. Always pass numeric fields through this helper before returning in API responses. |
| **`PYTHONIOENCODING=utf-8` on Windows** | Emoji in `database.py` causes `UnicodeEncodeError` with cp1252. Set this env var before starting uvicorn or any pipeline script. |
| **Agent prompt is dynamic** | `agent.py` builds `persona_name` options from DB. Never hardcode all agent names — that's a cross-tenant data leak. |
| **Rebuild RAG explicitly** | `python rebuild_rag.py` is an explicit offline step. Never inline vector store rebuilding in the web server or it'll block requests. |

### Frontend

| Gotcha | Detail |
|---|---|
| **No Redux** | State = `AuthContext` + `useClientData` hook + `FilterContext`. Pages do not call the API directly. |
| **`App.jsx` was deleted** | Entry point is `main.jsx`. Do not recreate `App.jsx`. |
| **`App.css` is shared** | Imported by every page component. CSS changes affect the entire application. |
| **`FilterContext` persists across pages** | Filters set on Calls page are active on Home and vice versa. `filterAgent` is included in `clearFilters()` and `hasActiveFilters`. |
| **`feedFiltersRef` in Admin Feed** | Timer callbacks capture filter values via a ref, not state, to avoid stale closure bugs. Update the ref in a `useEffect` whenever `feedFilters` changes. |
| **Theme via CSS variables only** | `index.css` defines `:root` (dark) + `[data-theme="light"]` overrides. Never hardcode colour values in component CSS — use `var(--token)` tokens. |
| **`AgentAnalysis.jsx` was deleted** | The standalone `/dashboard/agent` route no longer exists. Agent analysis is embedded in `AskYourData.jsx`. Do not recreate the standalone page. |

### Infrastructure

| Gotcha | Detail |
|---|---|
| **Two conda envs, never merged** | `heya_audio` (web) and `heya_pipeline` (GPU) have conflicting CUDA DLL requirements on Windows. Merging them breaks both. |
| **Groq was replaced by Cerebras** | Any `GROQ_API_KEY` references in old code are stale. Use `CEREBRAS_API_KEY`. |
| **Ollama must be running for RAG** | Server prints a startup warning if unreachable. All other features work without it. |

---

## 19. Test Suite

**Location:** `tests/` — 15 test files  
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
| `test_stats.py` | Stats endpoint, all KPI fields, benchmark shape |
| `test_insights.py` | Insights endpoint, agent_name field |
| `test_calls.py` | Call detail, full transcript, per-utterance emotions |
| `test_admin.py` | Admin endpoints, role enforcement, 403 for non-admin |
| `test_alerts.py` | Alert detection logic, all 5 trigger conditions |
| `test_recommendations.py` | Recommendation thresholds, benchmark constants |
| `test_quality.py` | Quality score formula, grade thresholds |
| `test_export.py` | CSV columns, HTML report fields |
| `test_search.py` | Full-text search, highlight snippets |
| `test_security.py` | Tenant isolation — cross-client 403 enforcement |
| `test_database_helpers.py` | CRUD helpers, `safe_json_float()`, NaN/Inf handling |
| `conftest.py` | Shared fixtures, test DB setup |

---

## 20. EC2 Production Deployment Notes

> These are planning notes for when the platform is deployed to Heya's AWS EC2 environment where the live call data is stored. No code changes have been made yet — this section documents what needs to happen.

### EC2 Instance Recommendation

- **Web server + RAG:** `t3.large` or `t3.xlarge` (CPU-bound, needs ~8–16 GB RAM for Ollama + Cerebras calls)
- **Audio pipeline:** `g4dn.xlarge` — GPU required (NVIDIA T4, 16 GB VRAM) for pyannote diarisation and emotion2vec
- **Simplest option:** one `g4dn.xlarge` running everything (~$0.53/hr on-demand)
- **OS:** Ubuntu 22.04 LTS — no Windows CUDA DLL conflict, no cp1252 encoding issue
- **Storage:** minimum 100 GB EBS — WAV files for 700+ calls are large

### Software to Install on EC2

- Python 3.11 via Miniconda (Linux installer, not the Windows `.exe`)
- PostgreSQL 15 with pgvector extension
- Node.js 18+ for frontend build
- Ollama via Linux install script (`curl -fsSL https://ollama.com/install.sh | sh`) — **not** `OllamaSetup.exe`
- CUDA 11.8 toolkit (GPU instance only — follow NVIDIA Ubuntu 22.04 guide)
- nginx to serve the frontend and proxy API requests
- Same two conda environments (`heya_audio`, `heya_pipeline`) with identical packages

### Code Changes Required Before Deploying

- **`frontend/src/api/apiClient.js`** — `baseURL` is currently hardcoded to `http://localhost:8000`. Must be changed to read from an environment variable (e.g. `import.meta.env.VITE_API_URL`) so the production build points at the EC2 server's public IP or domain.
- **`backend/.env`** — all paths must be updated to Linux paths. Specifically `PIPELINE_PYTHON` currently points to `C:\Users\Bhanu\miniconda3\envs\heya_pipeline\python.exe` — on EC2 this will be `/home/ubuntu/miniconda3/envs/heya_pipeline/bin/python`.
- **Hardcoded Windows paths** — grep the backend for any `D:\\rmit` or `C:\\Users\\Bhanu` references before deploying; these will break on Linux.
- **JWT secret** — `JWT_SECRET_KEY` should be changed to a strong random value for production (the current value is a dev placeholder).

### Deployment Steps in Order

1. Provision EC2 instance (Ubuntu 22.04 — open ports 22, 80, 443, 8000 in security group)
2. Install system packages: git, nginx, postgresql-15, nodejs, npm, Miniconda, CUDA
3. Install Ollama (Linux) and pull `nomic-embed-text`
4. Clone / upload the project to the EC2 instance
5. Transfer call data (`dataset/` folder with WAV files) via `scp` or S3 — **confirm with Heya where live recordings are stored**
6. Create both conda environments and install packages
7. Create `voice_ai` database, enable pgvector extension
8. Run migrations in order: `migrate_db.py` → `migrate_pgvector.py` → `migrate_emotion.py` → `migrate_search.py` → `migrate_topics.py` → `migrate_rls.py`
9. Seed demo users: `python seed_users.py`
10. Ingest dataset Phase 1 (metadata + transcripts): `python ingest_dataset.py --phase 1`
11. Run audio pipeline (heya_pipeline env): `python run_pipeline.py`
12. Run emotion processor for both clients
13. Build frontend with production API URL: `VITE_API_URL=http://<ec2-ip>:8000 npm run build`
14. Configure nginx — serve `frontend/dist/` as static files, proxy `/api` and `/auth` to `localhost:8000`
15. Start Ollama as a systemd service
16. Start FastAPI as a systemd service (heya_audio env, uvicorn, port 8000)
17. Rebuild RAG vector store: `python rebuild_rag.py`

### Key Open Question

**Where does the live call data live on EC2?** If Heya already stores WAV files and Retell metadata on that server, step 5 (data transfer) is replaced by pointing `ingest_dataset.py` at the existing file paths. If data lives in S3, a small sync script is needed to pull files down before ingestion.

### What Is NOT Needed on EC2

- `OllamaSetup.exe` — Windows-only installer, already moved to `nn/`
- `backend/venv/` — old Windows virtualenv, already moved to `nn/`
- `backend/chroma_store/` — old Chroma vector DB, replaced by pgvector, already moved to `nn/`
- `backend/heya_sample_calls/` — early test WAV files, not needed if real calls are in `dataset/`
- The `nn/` folder itself

---

*Last updated: 2026-05-31*  
*RMIT COSC2667/COSC2777, Semester 4*
