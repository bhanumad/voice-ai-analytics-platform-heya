# Graph Report - backend  (2026-06-03)

## Corpus Check
- 30 files · ~39,015 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 478 nodes · 1393 edges · 19 communities (14 shown, 5 thin omitted)
- Extraction: 81% EXTRACTED · 19% INFERRED · 0% AMBIGUOUS · INFERRED: 263 edges (avg confidence: 0.5)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_Community 0|Community 0]]
- [[_COMMUNITY_Community 1|Community 1]]
- [[_COMMUNITY_Community 2|Community 2]]
- [[_COMMUNITY_Community 3|Community 3]]
- [[_COMMUNITY_Community 4|Community 4]]
- [[_COMMUNITY_Community 5|Community 5]]
- [[_COMMUNITY_Community 6|Community 6]]
- [[_COMMUNITY_Community 7|Community 7]]
- [[_COMMUNITY_Community 8|Community 8]]
- [[_COMMUNITY_Community 9|Community 9]]
- [[_COMMUNITY_Community 10|Community 10]]
- [[_COMMUNITY_Community 11|Community 11]]
- [[_COMMUNITY_Community 12|Community 12]]
- [[_COMMUNITY_Community 13|Community 13]]
- [[_COMMUNITY_Community 14|Community 14]]
- [[_COMMUNITY_Community 15|Community 15]]
- [[_COMMUNITY_Community 16|Community 16]]
- [[_COMMUNITY_Community 17|Community 17]]

## God Nodes (most connected - your core abstractions)
1. `get_db()` - 70 edges
2. `Call` - 63 edges
3. `AudioInsight` - 56 edges
4. `CurrentUser` - 44 edges
5. `TranscriptUtterance` - 38 edges
6. `Recording` - 30 edges
7. `RAGQueryHistory` - 30 edges
8. `str` - 28 edges
9. `Client` - 27 edges
10. `Agent` - 23 edges

## Surprising Connections (you probably didn't know these)
- `CurrentUser` --uses--> `CurrentUser`  [INFERRED]
  admin_router.py → auth.py
- `CurrentUser` --uses--> `Client`  [INFERRED]
  admin_router.py → database.py
- `CurrentUser` --uses--> `Call`  [INFERRED]
  admin_router.py → database.py
- `CurrentUser` --uses--> `AudioInsight`  [INFERRED]
  admin_router.py → database.py
- `CurrentUser` --uses--> `RAGQueryHistory`  [INFERRED]
  admin_router.py → database.py

## Communities (19 total, 5 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.08
Nodes (80): CurrentUser, Agent, AudioInsight, Base, Call, CallMetadata, Client, database.py  —  Heya AI Voice Analytics SQLAlchemy models + session factory + C (+72 more)

### Community 1 - "Community 1"
Cohesion: 0.07
Nodes (57): Takes the call_summary dict from your v6 pipeline and writes it     to the audi, Saves file paths to the recordings table.      Example:         save_recordin, Saves turn-level data from your pipeline into transcript_utterances.     turn_d, save_audio_insights(), save_recording(), save_utterances(), process_call_endpoint(), add_acoustic_features() (+49 more)

### Community 2 - "Community 2"
Cohesion: 0.09
Nodes (49): create_tables(), get_app_db(), RLS-enforced session — sets app.client_id before every query.      The heya_ap, Creates all tables if they don't exist.     Safe to run multiple times — won't, Quick check that the database is reachable.     Run this first before anything, test_connection(), _check_rate_limit(), _classify_topic_background() (+41 more)

### Community 3 - "Community 3"
Cohesion: 0.09
Nodes (45): CurrentUser, int, Request, str, bool, str, CreateUserRequest, agent_analyze() (+37 more)

### Community 4 - "Community 4"
Cohesion: 0.11
Nodes (44): BackgroundTasks, CurrentUser, int, str, bool, str, AlertConfigIn, delete_config() (+36 more)

### Community 5 - "Community 5"
Cohesion: 0.10
Nodes (43): _build_admin_stats_context(), _build_admin_system_prompt(), build_agent_documents(), build_documents_from_db(), _build_search_query(), build_stats_context(), _build_system_prompt(), build_vector_store() (+35 more)

### Community 6 - "Community 6"
Cohesion: 0.12
Nodes (34): CurrentUser, int, str, admin_agents(), admin_calls(), clients_overview(), create_user(), delete_user() (+26 more)

### Community 7 - "Community 7"
Cohesion: 0.24
Nodes (21): _alert_abusive_language(), _alert_disconnects(), _alert_extreme_silence(), _alert_high_interruptions(), _alert_very_poor_engagement(), _detect_engagement(), _detect_flow(), _detect_healthy() (+13 more)

### Community 8 - "Community 8"
Cohesion: 0.18
Nodes (19): int, str, analyze(), _call_llm_agent(), _client_agent_options(), _execute_tool(), agent.py  —  Heya AI Voice Analytics ReAct-style Agentic Analysis Engine  Archit, Per-agent performance metrics using agents × calls × audio_insights join. (+11 more)

### Community 9 - "Community 9"
Cohesion: 0.20
Nodes (18): answer(), _build_generation_prompt(), _call_llm(), _enforce_client_id(), _execute(), _extract_sql(), _format_answer(), text_to_sql.py  —  Heya AI Voice Analytics LLM-powered Text-to-SQL engine for st (+10 more)

### Community 10 - "Community 10"
Cohesion: 0.26
Nodes (12): get_audio_insights_by_client(), Convert float to JSON-safe value — replaces None/NaN/Inf with default., Fetch all audio insights for a specific client.     Used by the RAG system + da, safe_json_float(), _check_access(), export_csv(), export_report(), export_router.py  —  Heya AI Voice Analytics Data export: CSV download + printab (+4 more)

### Community 11 - "Community 11"
Cohesion: 0.36
Nodes (8): classify_call(), classify_topic(), process_client(), topic_classifier.py  —  Heya AI Voice Analytics Keyword-based topic classificati, Classify the dominant topic of a transcript.     Returns (topic_name, confidence, Classify a single call and write topic + topic_confidence to DB.     Returns Tru, bool, str

### Community 12 - "Community 12"
Cohesion: 0.36
Nodes (7): _join_using(), _policy_sql(), migrate_rls.py  —  Heya AI Voice Analytics PostgreSQL Row Level Security setup., Build an EXISTS sub-select for tables that reach client_id via calls.     transc, Generate DROP + CREATE for both isolation and bypass policies., run(), str

## Knowledge Gaps
- **4 isolated node(s):** `float`, `bool`, `int`, `bool`
  These have ≤1 connection - possible missing edges or undocumented components.
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `get_db()` connect `Community 6` to `Community 0`, `Community 1`, `Community 2`, `Community 3`, `Community 4`, `Community 5`, `Community 7`, `Community 8`, `Community 9`, `Community 10`, `Community 11`?**
  _High betweenness centrality (0.325) - this node is a cross-community bridge._
- **Why does `process_call()` connect `Community 1` to `Community 0`, `Community 2`?**
  _High betweenness centrality (0.128) - this node is a cross-community bridge._
- **Why does `Call` connect `Community 0` to `Community 1`, `Community 2`, `Community 3`, `Community 4`, `Community 5`, `Community 6`, `Community 7`, `Community 8`, `Community 10`, `Community 11`?**
  _High betweenness centrality (0.094) - this node is a cross-community bridge._
- **Are the 44 inferred relationships involving `Call` (e.g. with `CurrentUser` and `CreateUserRequest`) actually correct?**
  _`Call` has 44 INFERRED edges - model-reasoned connections that need verification._
- **Are the 41 inferred relationships involving `AudioInsight` (e.g. with `CurrentUser` and `CreateUserRequest`) actually correct?**
  _`AudioInsight` has 41 INFERRED edges - model-reasoned connections that need verification._
- **Are the 32 inferred relationships involving `CurrentUser` (e.g. with `CurrentUser` and `CreateUserRequest`) actually correct?**
  _`CurrentUser` has 32 INFERRED edges - model-reasoned connections that need verification._
- **Are the 26 inferred relationships involving `TranscriptUtterance` (e.g. with `str` and `ndarray`) actually correct?**
  _`TranscriptUtterance` has 26 INFERRED edges - model-reasoned connections that need verification._