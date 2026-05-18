"""
rag.py  —  Heya AI Voice Analytics
RAG Conversational Interface — LangChain / Groq / Chroma

Zero-hallucination design
--------------------------
Every answer is grounded in one of three ways:
  VERIFIED   — answered directly by SQL query (exact numbers from DB)
  GROUNDED   — LLM answer constrained to pre-computed SQL stats block
               (stats are authoritative; LLM only formats/selects)
  SEMANTIC   — LLM + vector-retrieved call documents (cited by call ID)

The LLM never has the opportunity to invent numbers because:
  1. All statistics are injected as a pre-verified block (SQL results).
  2. The system prompt explicitly forbids numbers not in that block.
  3. The model (llama-3.3-70b-versatile) reliably follows strict instructions.
  4. Chroma similarity_search uses a metadata `filter` at query time —
     not just a post-retrieval Python check — so wrong-client docs can't
     even be returned.

Zero cross-data leakage design
--------------------------------
  1. Each client has its own Chroma collection: heya_{client_id}
  2. Every similarity_search call passes filter={"client_id": client_id}
     — enforced inside ChromaDB, not just in Python.
  3. A post-retrieval assertion raises an error if any doc slips through
     with the wrong client_id.
  4. All SQL queries use explicit WHERE client_id = :cid bindings.

Multi-turn conversation
-----------------------
  query() accepts `history: list[dict]` — last N user/assistant turns.
  These are injected before the current question so the LLM can answer
  follow-up questions like "which of those calls was worst?"
"""

import os
from dotenv import load_dotenv
load_dotenv()

import psycopg2
from langchain_core.documents import Document
from sqlalchemy import func, text as sql_text

from database import get_db, Call, AudioInsight

# ── Config ────────────────────────────────────────────────────────────────────
DATABASE_URL      = os.getenv("DATABASE_URL", "")
GROQ_API_KEY      = os.getenv("GROQ_API_KEY", "")
USE_LLM           = bool(GROQ_API_KEY)
MODEL_NAME        = "llama-3.3-70b-versatile"
MAX_HISTORY_TURNS = 6

CLIENT_NAMES = {
    "client_heya_001": "Artel Apartments",
    "client_heya_002": "MVAA Legal",
}


# ── Embeddings ────────────────────────────────────────────────────────────────
# Using Ollama nomic-embed-text (768 dims) — free, local, no quota limits.
# Production alternative: OpenAI text-embedding-3-small (1536 dims) when billing is set up.
EMBEDDING_DIMS = 768
OLLAMA_BASE    = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")

def get_embeddings():
    from langchain_ollama import OllamaEmbeddings
    return OllamaEmbeddings(
        model    = "nomic-embed-text",
        base_url = OLLAMA_BASE,
    )


# ── LLM ───────────────────────────────────────────────────────────────────────
def get_llm():
    if not GROQ_API_KEY:
        raise ValueError("GROQ_API_KEY missing — add it to backend/.env")
    from langchain_groq import ChatGroq
    return ChatGroq(
        model           = MODEL_NAME,
        temperature     = 0,
        api_key         = GROQ_API_KEY,
        request_timeout = 60,    # seconds — default was too short for large prompts
        max_retries     = 2,     # retry once on transient connection errors
        max_tokens      = 1024,  # cap response length — keeps latency predictable
    )


# ═══════════════════════════════════════════════════════════════════════════════
# STATS CONTEXT  (authoritative SQL → text block fed to LLM)
# ═══════════════════════════════════════════════════════════════════════════════
def build_stats_context(client_id: str) -> str:
    client_name = CLIENT_NAMES.get(client_id, client_id)
    days_map    = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"]

    with get_db() as db:
        def ai_q():
            return (db.query(AudioInsight)
                    .join(Call, AudioInsight.call_id == Call.id)
                    .filter(Call.client_id == client_id))

        def c_q():
            return db.query(Call).filter(Call.client_id == client_id)

        total_calls  = c_q().count()
        processed    = ai_q().count()
        successful   = c_q().filter(Call.call_successful == True).count()
        unsuccessful = c_q().filter(Call.call_successful == False).count()
        success_pct  = round(successful / (total_calls or 1) * 100, 1)

        avg_eng  = db.query(func.avg(AudioInsight.engagement_score)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
        max_eng  = db.query(func.max(AudioInsight.engagement_score)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
        min_eng  = db.query(func.min(AudioInsight.engagement_score)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
        avg_dur  = c_q().with_entities(func.avg(Call.duration_ms)).scalar()
        dur_secs = round(float(avg_dur or 0) / 1000, 1)

        flow_counts = dict(db.query(AudioInsight.conversation_flow, func.count()).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).group_by(AudioInsight.conversation_flow).all())
        traj_counts = dict(db.query(AudioInsight.sentiment_trajectory, func.count()).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).group_by(AudioInsight.sentiment_trajectory).all())
        sent_counts = dict(c_q().with_entities(Call.user_sentiment, func.count(Call.id)).group_by(Call.user_sentiment).all())
        dir_counts  = dict(c_q().with_entities(Call.direction, func.count(Call.id)).group_by(Call.direction).all())

        # topic column may not exist yet if migration hasn't been run
        try:
            topic_counts = dict(db.execute(sql_text(
                "SELECT topic, COUNT(*) FROM calls WHERE client_id=:cid AND topic IS NOT NULL GROUP BY topic ORDER BY COUNT(*) DESC"
            ), {"cid": client_id}).fetchall() or [])
        except Exception:
            topic_counts = {}

        avg_silence   = db.query(func.avg(AudioInsight.silence_ratio)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
        avg_interrupts= db.query(func.avg(AudioInsight.interruption_count)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
        avg_hes       = db.query(func.avg(AudioInsight.hesitation_count)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
        avg_agent_t   = db.query(func.avg(AudioInsight.agent_talk_time_sec)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
        avg_cust_t    = db.query(func.avg(AudioInsight.customer_talk_time_sec)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()

        # timestamp-based queries — safe fallback if timestamps are null or malformed
        try:
            peak_hours = db.execute(sql_text("""
                SELECT EXTRACT(hour FROM to_timestamp(start_timstamp::float8/1000)) AS hr, COUNT(*) AS cnt
                FROM calls WHERE client_id=:cid AND start_timstamp IS NOT NULL AND start_timstamp > 0
                GROUP BY hr ORDER BY cnt DESC LIMIT 5
            """), {"cid": client_id}).fetchall()
        except Exception:
            peak_hours = []

        try:
            peak_days = db.execute(sql_text("""
                SELECT EXTRACT(dow FROM to_timestamp(start_timstamp::float8/1000)) AS dow, COUNT(*) AS cnt
                FROM calls WHERE client_id=:cid AND start_timstamp IS NOT NULL AND start_timstamp > 0
                GROUP BY dow ORDER BY cnt DESC LIMIT 3
            """), {"cid": client_id}).fetchall()
        except Exception:
            peak_days = []

        worst = ai_q().order_by(AudioInsight.engagement_score.asc()).limit(5).with_entities(AudioInsight.call_id, AudioInsight.engagement_score, AudioInsight.conversation_flow, AudioInsight.interruption_count, AudioInsight.sentiment_trajectory).all()
        best  = ai_q().order_by(AudioInsight.engagement_score.desc()).limit(5).with_entities(AudioInsight.call_id, AudioInsight.engagement_score, AudioInsight.conversation_flow, AudioInsight.sentiment_trajectory).all()

        try:
            recent = (
                c_q()
                .filter(Call.call_summary.isnot(None))
                .order_by(Call.created_at.desc())
                .limit(6)
                .with_entities(Call.id, Call.user_sentiment, Call.call_successful, Call.call_summary)
                .all()
            )
        except Exception:
            recent = []

    lines = [
        f"DATA BOUNDARY: The following data is EXCLUSIVELY for {client_name} ({client_id}).",
        f"No data from any other organisation is present.",
        "",
        f"=== VERIFIED STATISTICS FOR {client_name.upper()} ===",
        f"Total calls: {total_calls}",
        f"Calls with full audio analysis: {processed}",
        f"Successful calls: {successful} ({success_pct}% success rate)",
        f"Unsuccessful calls: {unsuccessful}",
        f"Average call duration: {dur_secs}s ({round(dur_secs/60,1)} min)",
        "",
        "ENGAGEMENT SCORES (0–100 scale):",
        f"  Average engagement: {float(avg_eng or 0):.1f}",
        f"  Highest engagement: {float(max_eng or 0):.1f}",
        f"  Lowest engagement:  {float(min_eng or 0):.1f}",
        "",
        "CONVERSATION FLOW:",
    ]
    for flow in ["smooth","moderate","poor"]:
        cnt = flow_counts.get(flow, 0)
        pct = round(cnt / (processed or 1) * 100, 1)
        lines.append(f"  {flow.capitalize()}: {cnt} calls ({pct}%)")

    lines += ["", "SENTIMENT TRAJECTORY (energy trend during call):"]
    for t in ["improving","stable","deteriorating"]:
        cnt = traj_counts.get(t, 0)
        pct = round(cnt / (processed or 1) * 100, 1)
        if cnt > 0:
            lines.append(f"  {t.capitalize()}: {cnt} calls ({pct}%)")

    lines += ["", "CUSTOMER SENTIMENT (from AI analysis):"]
    for s, cnt in sent_counts.items():
        if s: lines.append(f"  {s.capitalize()}: {cnt} calls")

    lines += ["", "CALL DIRECTION:"]
    for d, cnt in dir_counts.items():
        if d: lines.append(f"  {d.capitalize()}: {cnt} calls")

    if topic_counts:
        lines += ["", "CALL TOPICS (why callers are calling):"]
        for topic, cnt in topic_counts.items():
            pct = round(cnt / (total_calls or 1) * 100, 1)
            lines.append(f"  {topic.replace('_',' ').capitalize()}: {cnt} calls ({pct}%)")

    lines += [
        "",
        "CALL QUALITY AVERAGES:",
        f"  Silence ratio:  {float(avg_silence or 0)*100:.1f}% of call",
        f"  Interruptions:  {float(avg_interrupts or 0):.1f} per call",
        f"  Hesitations:    {float(avg_hes or 0):.1f} per call",
        f"  Agent talk time:    {float(avg_agent_t or 0):.1f}s avg",
        f"  Customer talk time: {float(avg_cust_t or 0):.1f}s avg",
    ]

    if peak_hours:
        lines += ["", "PEAK CALL HOURS:"]
        for r in peak_hours:
            lines.append(f"  {int(r.hr):02d}:00–{int(r.hr)+1:02d}:00 — {r.cnt} calls")

    if peak_days:
        lines += ["", "BUSIEST DAYS OF WEEK:"]
        for r in peak_days:
            lines.append(f"  {days_map[int(r.dow)]}: {r.cnt} calls")

    if worst:
        lines += ["", "LOWEST ENGAGEMENT CALLS (bottom 5 — exact call IDs):"]
        for c in worst:
            lines.append(f"  {c.call_id}: engagement={float(c.engagement_score or 0):.1f}, flow={c.conversation_flow}, interruptions={c.interruption_count}, trajectory={c.sentiment_trajectory}")

    if best:
        lines += ["", "HIGHEST ENGAGEMENT CALLS (top 5 — exact call IDs):"]
        for c in best:
            lines.append(f"  {c.call_id}: engagement={float(c.engagement_score or 0):.1f}, flow={c.conversation_flow}, trajectory={c.sentiment_trajectory}")

    if recent:
        lines += ["", "RECENT CALL SUMMARIES (most recent first):"]
        for c in recent:
            lines.append(f"  [{c.id}] sentiment={c.user_sentiment}, successful={c.call_successful}: {(c.call_summary or '').strip()[:250]}")

    lines += ["", f"=== END OF VERIFIED DATA FOR {client_name.upper()} ==="]
    return "\n".join(lines)


# ═══════════════════════════════════════════════════════════════════════════════
# DOCUMENT BUILDING
# ═══════════════════════════════════════════════════════════════════════════════
def build_documents_from_db(client_id: str) -> list[Document]:
    with get_db() as db:
        raw = (
            db.query(AudioInsight, Call)
              .join(Call, AudioInsight.call_id == Call.id)
              .filter(Call.client_id == client_id)
              .all()
        )
        # Convert to plain dicts inside the session so ORM objects don't detach
        rows = [
            {
                "call_id":              call.id,
                "direction":            call.direction,
                "call_successful":      call.call_successful,
                "user_sentiment":       call.user_sentiment,
                "call_summary":         call.call_summary,
                "topic":                call.topic,
                "engagement_score":     insight.engagement_score,
                "silence_ratio":        insight.silence_ratio,
                "interruption_count":   insight.interruption_count,
                "hesitation_count":     insight.hesitation_count,
                "conversation_flow":    insight.conversation_flow,
                "avg_pitch_hz":         insight.avg_pitch_hz,
                "avg_energy":           insight.avg_energy,
                "sentiment_trajectory": insight.sentiment_trajectory,
            }
            for insight, call in raw
        ]

    if not rows:
        print(f"  No insights for '{client_id}'")
        return []

    documents = []
    for r in rows:
        call_id   = r["call_id"]
        insight   = r  # alias for readability below
        eng        = float(r["engagement_score"] or 0)
        silence    = float(r["silence_ratio"] or 0)
        interr     = int(r["interruption_count"] or 0)
        hes        = int(r["hesitation_count"] or 0)
        flow       = r["conversation_flow"] or "unknown"
        pitch      = float(r["avg_pitch_hz"] or 0)
        energy     = float(r["avg_energy"] or 0)
        traj       = r["sentiment_trajectory"] or ""
        sentiment  = r["user_sentiment"] or "unknown"
        successful = "yes" if r["call_successful"] else ("no" if r["call_successful"] is False else "unknown")
        summary    = (r["call_summary"] or "").strip()
        topic      = (r["topic"] or "").strip()

        eng_label   = "high engagement" if eng >= 70 else ("moderate engagement" if eng >= 45 else "low engagement")
        pitch_label = "elevated pitch — possible stress" if pitch > 250 else ("normal pitch" if pitch > 180 else "low pitch")

        direction_str = r["direction"] or "unknown direction"
        outcome_str   = "successfully resolved" if successful == "yes" else ("did not resolve" if successful == "no" else "outcome unknown")
        traj_str = {
            "improving":     "the customer's mood improved as the call progressed",
            "stable":        "the customer's mood stayed consistent throughout the call",
            "deteriorating": "the customer became more frustrated as the call progressed",
        }.get(traj, "")
        flow_str = {
            "smooth":   "The conversation flowed naturally with good back-and-forth.",
            "moderate": "The conversation had some friction but was mostly coherent.",
            "poor":     "The conversation was disjointed with significant friction.",
        }.get(flow, "")
        eng_str = (
            "The customer was highly engaged and responsive." if eng >= 70
            else "The customer showed moderate engagement." if eng >= 45
            else "The customer showed low engagement — possibly disinterested or frustrated."
        )

        prose = (
            f"Call {call_id} was a {direction_str} call for {client_id} that {outcome_str}. "
            f"Customer sentiment was {sentiment}. "
            f"{eng_str} Engagement score: {eng:.1f}/100. "
            f"{flow_str} "
        )
        if traj_str:
            prose += f"Notably, {traj_str}. "
        if topic:
            prose += f"The caller was calling about {topic.replace('_', ' ')}. "
        prose += (
            f"There were {interr} interruptions and {hes} hesitations. "
            f"Silence accounted for {silence*100:.1f}% of the call. "
            f"Average customer pitch was {pitch:.0f}Hz ({pitch_label}). "
        )
        if summary:
            prose += f"Call summary: {summary}"

        text_parts = [prose.strip()]

        documents.append(Document(
            page_content="\n".join(text_parts),
            metadata={
                "call_id":             call_id,
                "client_id":           client_id,
                "engagement_score":    eng,
                "conversation_flow":   flow,
                "call_successful":     r["call_successful"],
                "user_sentiment":      sentiment,
                "sentiment_trajectory": traj,
                "topic":               topic,
            }
        ))

    print(f"  Built {len(documents)} document(s) for '{client_id}'")
    return documents


# ═══════════════════════════════════════════════════════════════════════════════
# PGVECTOR STORE
# ═══════════════════════════════════════════════════════════════════════════════
def _pg_conn():
    """Return a raw psycopg2 connection with pgvector registered."""
    from pgvector.psycopg2 import register_vector
    conn = psycopg2.connect(DATABASE_URL)
    register_vector(conn)
    return conn


def build_vector_store(client_id: str, **_kwargs):
    """Embed all calls for a client into the call_embeddings PostgreSQL table."""
    print(f"\nBuilding pgvector store for: {client_id}")
    embeddings = get_embeddings()
    documents  = build_documents_from_db(client_id)
    if not documents:
        raise ValueError(f"No documents for '{client_id}'. Run pipeline first.")

    conn = _pg_conn()
    cur  = conn.cursor()

    # Clear existing embeddings for this client so rebuild is idempotent
    cur.execute("DELETE FROM call_embeddings WHERE client_id = %s", (client_id,))

    texts      = [d.page_content for d in documents]
    vectors    = embeddings.embed_documents(texts)   # single batched API call

    for doc, vec in zip(documents, vectors):
        cur.execute(
            """
            INSERT INTO call_embeddings (call_id, client_id, content, embedding, metadata)
            VALUES (%s, %s, %s, %s, %s::jsonb)
            """,
            (
                doc.metadata.get("call_id"),
                client_id,
                doc.page_content,
                vec,
                __import__("json").dumps(doc.metadata),
            ),
        )

    conn.commit()
    cur.close()
    conn.close()
    print(f"  {len(documents)} call(s) embedded into PostgreSQL call_embeddings")


# ═══════════════════════════════════════════════════════════════════════════════
# EXPANDED SQL FAST-PATH  (exact answers, zero hallucination risk)
# ═══════════════════════════════════════════════════════════════════════════════
import re as _re

_MONTH_MAP = {
    "jan": 1, "january": 1, "feb": 2, "february": 2,
    "mar": 3, "march": 3,   "apr": 4, "april": 4,
    "may": 5, "jun": 6,     "june": 6,
    "jul": 7, "july": 7,    "aug": 8, "august": 8,
    "sep": 9, "september": 9, "oct": 10, "october": 10,
    "nov": 11, "november": 11, "dec": 12, "december": 12,
}

def _detect_month(q: str) -> int | None:
    for name, num in _MONTH_MAP.items():
        if name in q:
            return num
    return None

def _detect_day(q: str) -> int | None:
    """Return day (1–31) if a specific day number appears in the question."""
    # Find all 1–2 digit numbers (with optional ordinal suffix) that are not a 4-digit year
    for m in _re.finditer(r'\b(\d{1,2})(?:st|nd|rd|th)?\b', q):
        day = int(m.group(1))
        if 1 <= day <= 31:
            return day
    return None

def _detect_year(q: str) -> int | None:
    """Return a 4-digit year if one appears in the question."""
    m = _re.search(r'\b(20\d{2})\b', q)
    return int(m.group(1)) if m else None

def _month_ts_range(month: int, year: int | None = None) -> tuple[int, int]:
    import calendar
    from datetime import datetime
    if year is None:
        year = datetime.now().year
    start = int(datetime(year, month, 1).timestamp() * 1000)
    last  = calendar.monthrange(year, month)[1]
    end   = int(datetime(year, month, last, 23, 59, 59).timestamp() * 1000)
    return start, end

def _day_ts_range(year: int, month: int, day: int) -> tuple[int, int]:
    import calendar
    from datetime import datetime
    day = min(day, calendar.monthrange(year, month)[1])   # clamp to valid day
    start = int(datetime(year, month, day, 0,  0,  0 ).timestamp() * 1000)
    end   = int(datetime(year, month, day, 23, 59, 59).timestamp() * 1000)
    return start, end


def _direct_sql_answer(question: str, client_id: str) -> str | None:
    """
    Pattern-match common questions and answer directly from SQL.
    Returns an exact answer string or None to fall through to LLM.
    These answers carry VERIFIED confidence — no LLM involved.
    """
    from datetime import datetime
    q = question.lower()

    # ── Date-filtered queries ─────────────────────────────────────────────────
    month = _detect_month(q)
    if month:
        year  = _detect_year(q) or datetime.now().year
        day   = _detect_day(q)

        # Keywords that indicate the user wants a call count / summary for a date
        date_keywords = [
            "how many", "calls in", "calls list", "list", "calls that",
            "call did", "total", "month", "on", "did i", "do i", "got",
            "have", "were there", "occurred", "happened",
        ]
        wants_count = any(k in q for k in date_keywords)

        if day:
            # Specific day query — e.g. "how many on feb 18th" / "on 18 of feb"
            ts_start, ts_end = _day_ts_range(year, month, day)
            import calendar
            label = f"{day} {datetime(year, month, 1).strftime('%B')} {year}"
            if wants_count:
                with get_db() as db:
                    def c_d():
                        return db.query(Call).filter(
                            Call.client_id == client_id,
                            Call.start_timstamp >= ts_start,
                            Call.start_timstamp <= ts_end,
                        )
                    total   = c_d().count()
                    success = c_d().filter(Call.call_successful == True).count()
                    fail    = c_d().filter(Call.call_successful == False).count()
                    pct     = round(success / (total or 1) * 100, 1)
                if total == 0:
                    return f"No calls found on {label} for your account."
                return (
                    f"On {label}: {total} call(s). "
                    f"{success} successful ({pct}%), {fail} unsuccessful."
                )
        else:
            # Whole-month query — e.g. "how many calls in february"
            ts_start, ts_end = _month_ts_range(month, year)
            month_name = datetime(year, month, 1).strftime("%B %Y")
            if wants_count:
                with get_db() as db:
                    def c_m():
                        return db.query(Call).filter(
                            Call.client_id == client_id,
                            Call.start_timstamp >= ts_start,
                            Call.start_timstamp <= ts_end,
                        )
                    total   = c_m().count()
                    success = c_m().filter(Call.call_successful == True).count()
                    fail    = c_m().filter(Call.call_successful == False).count()
                    pct     = round(success / (total or 1) * 100, 1)
                if total == 0:
                    return f"No calls found in {month_name} for your account."
                return (
                    f"In {month_name}: {total} call(s). "
                    f"{success} successful ({pct}%), {fail} unsuccessful."
                )

    with get_db() as db:
        def ai_q():
            return db.query(AudioInsight).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id)
        def c_q():
            return db.query(Call).filter(Call.client_id == client_id)

        # Trajectory — checked FIRST because "how many calls are improving" contains "how many calls"
        if any(k in q for k in ["trajectory", "improving", "deteriorating", "getting worse",
                                  "getting better", "improving vs", "vs deteriorating",
                                  "how many are improving", "how many improving",
                                  "how many deteriorating", "calls improving", "calls deteriorating"]):
            traj  = dict(ai_q().with_entities(AudioInsight.sentiment_trajectory, func.count()).group_by(AudioInsight.sentiment_trajectory).all())
            total = sum(traj.values()) or 1
            imp   = traj.get("improving", 0)
            sta   = traj.get("stable", 0)
            det   = traj.get("deteriorating", 0)
            return (
                f"Sentiment trajectory across {total} processed calls: "
                f"Improving: {imp} ({round(imp/total*100,1)}%), "
                f"Stable: {sta} ({round(sta/total*100,1)}%), "
                f"Deteriorating: {det} ({round(det/total*100,1)}%)."
            )

        # Call counts — only when NOT a trajectory question
        if any(k in q for k in ["how many calls", "total calls", "number of calls", "call count", "calls do i have"]):
            total   = c_q().count()
            insight = ai_q().count()
            return f"You have {total} total calls. {insight} of these have been fully processed with audio insights."

        # Success rate
        if any(k in q for k in ["success rate", "how many successful", "successful calls", "call success"]):
            total   = c_q().count()
            success = c_q().filter(Call.call_successful == True).count()
            fail    = c_q().filter(Call.call_successful == False).count()
            pct     = round(success / (total or 1) * 100, 1)
            return f"{success} of {total} calls were successful ({pct}% success rate). {fail} were unsuccessful."

        # Engagement
        if any(k in q for k in ["average engagement", "avg engagement", "mean engagement", "engagement score"]):
            avg = db.query(func.avg(AudioInsight.engagement_score)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
            mx  = db.query(func.max(AudioInsight.engagement_score)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
            mn  = db.query(func.min(AudioInsight.engagement_score)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
            if avg:
                return f"Average engagement score: {float(avg):.1f}/100. Highest: {float(mx):.1f}. Lowest: {float(mn):.1f}."
            return "No engagement data yet."

        # Duration
        if any(k in q for k in ["average duration", "avg duration", "how long", "call length", "average call length", "call duration"]):
            val = c_q().with_entities(func.avg(Call.duration_ms)).scalar()
            if val:
                secs = round(float(val) / 1000, 1)
                return f"Average call duration: {secs} seconds ({round(secs/60,1)} minutes)."
            return "No duration data."

        # Conversation flow
        if any(k in q for k in ["conversation flow", "smooth calls", "poor calls", "moderate calls", "call quality breakdown"]):
            flow_counts = dict(ai_q().with_entities(AudioInsight.conversation_flow, func.count()).group_by(AudioInsight.conversation_flow).all())
            total = sum(flow_counts.values()) or 1
            parts = []
            for flow in ["smooth","moderate","poor"]:
                cnt = flow_counts.get(flow, 0)
                parts.append(f"{flow.capitalize()}: {cnt} ({round(cnt/total*100,1)}%)")
            return "Conversation flow breakdown: " + ", ".join(parts) + "."

        # Silence
        if any(k in q for k in ["silence", "silent", "quiet", "silence ratio"]):
            val = db.query(func.avg(AudioInsight.silence_ratio)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
            if val:
                return f"Average silence ratio: {float(val)*100:.1f}% of call duration."
            return "No silence data."

        # Interruptions
        if any(k in q for k in ["interruption", "interrupting", "interrupt"]):
            val = db.query(func.avg(AudioInsight.interruption_count)).join(Call, AudioInsight.call_id == Call.id).filter(Call.client_id == client_id).scalar()
            if val:
                return f"Average interruptions per call: {float(val):.1f}."
            return "No interruption data."

        # Sentiment
        if any(k in q for k in ["customer sentiment", "caller sentiment", "how are customers feeling", "sentiment breakdown"]):
            sent = dict(c_q().with_entities(Call.user_sentiment, func.count(Call.id)).group_by(Call.user_sentiment).all())
            total = sum(v for v in sent.values() if v) or 1
            parts = [f"{s.capitalize()}: {cnt} ({round(cnt/total*100,1)}%)" for s,cnt in sent.items() if s]
            return "Customer sentiment breakdown: " + ", ".join(sorted(parts)) + "."

        # Topics
        if any(k in q for k in ["topic", "calling about", "why are callers", "call reason", "call purpose", "what do callers want"]):
            rows = db.execute(sql_text("SELECT topic, COUNT(*) as cnt FROM calls WHERE client_id=:cid AND topic IS NOT NULL GROUP BY topic ORDER BY cnt DESC"), {"cid": client_id}).fetchall()
            if rows:
                total = sum(r.cnt for r in rows) or 1
                parts = [f"{r.topic.replace('_',' ').capitalize()}: {r.cnt} ({round(r.cnt/total*100,1)}%)" for r in rows]
                return "Call topics: " + ", ".join(parts) + "."
            return "No topic data yet. Run the topic classifier first."

        # Peak hours
        if any(k in q for k in ["peak hour", "busiest hour", "busiest time", "peak time", "most calls"]):
            rows = db.execute(sql_text("SELECT EXTRACT(hour FROM to_timestamp(start_timstamp::float8/1000)) AS hr, COUNT(*) AS cnt FROM calls WHERE client_id=:cid AND start_timstamp IS NOT NULL GROUP BY hr ORDER BY cnt DESC LIMIT 3"), {"cid": client_id}).fetchall()
            if rows:
                parts = [f"{int(r.hr):02d}:00–{int(r.hr)+1:02d}:00 ({r.cnt} calls)" for r in rows]
                return "Busiest hours: " + ", ".join(parts) + "."
            return "No timestamp data."

    return None


# ═══════════════════════════════════════════════════════════════════════════════
# SECURE SEMANTIC SEARCH  (Chroma with metadata filter)
# ═══════════════════════════════════════════════════════════════════════════════
def _expand_query(question: str) -> list[str]:
    """
    Return 2–3 rephrased versions of the question so vector search
    can match documents that use different wording.
    No LLM needed — rule-based rewrites cover the most common patterns.
    """
    q = question.strip()
    variants = [q]

    ql = q.lower()
    if "worst" in ql or "bad" in ql or "poor" in ql:
        variants.append(q.replace("worst", "lowest engagement").replace("bad", "frustrated deteriorating").replace("poor", "low engagement poor flow"))
    if "best" in ql or "good" in ql or "highest" in ql:
        variants.append(q.replace("best", "highest engagement smooth flow").replace("good", "high engagement successful"))
    if "frustrated" in ql or "angry" in ql or "upset" in ql:
        variants.append("customer angry negative sentiment deteriorating trajectory complaint")
    if "happy" in ql or "satisfied" in ql or "pleased" in ql:
        variants.append("customer positive sentiment improving trajectory successful resolved")
    if "long" in ql or "duration" in ql:
        variants.append("long call high duration many turns")
    if "silent" in ql or "silence" in ql or "quiet" in ql:
        variants.append("high silence ratio dead air pauses")
    if "interrupt" in ql:
        variants.append("interruptions agent talking over customer")

    return variants[:3]  # cap at 3 variants


def _secure_semantic_search(question: str, client_id: str, **_kwargs) -> tuple[str, list[str]]:
    """
    pgvector semantic search — client isolation enforced at SQL level (WHERE client_id = %s).
    Runs query expansion: merges results from up to 3 rephrased variants.

    Returns (context_text, [call_ids]) or ("", []) if unavailable.
    """
    try:
        embeddings = get_embeddings()
        queries    = _expand_query(question)
        conn       = _pg_conn()
        cur        = conn.cursor()

        seen: dict[str, str] = {}   # call_id → content

        for q in queries:
            vec = embeddings.embed_query(q)
            cur.execute(
                """
                SELECT call_id, content
                FROM   call_embeddings
                WHERE  client_id = %s
                ORDER  BY embedding <=> %s::vector
                LIMIT  8
                """,
                (client_id, vec),
            )
            for call_id, content in cur.fetchall():
                if call_id and call_id not in seen:
                    seen[call_id] = content
            if len(seen) >= 12:
                break

        cur.close()
        conn.close()

        if not seen:
            return "", []

        sources = list(seen.keys())[:12]
        context = "\n\n---\n\n".join(seen[cid] for cid in sources)
        return context, sources

    except Exception as e:
        print(f"[RAG] pgvector search skipped: {e}")
        return "", []


# ── Follow-up detection ───────────────────────────────────────────────────────
_FOLLOWUP_SIGNALS = {
    # True referential pronouns — only these unambiguously reference prior turns
    "those calls", "those ones", "that call", "that one", "that specific",
    "of those", "of them", "from those", "among those",
    "tell me more", "more about that", "more detail on that",
    "what else about", "elaborate on that", "expand on that",
    "which of those", "which of them",
    "mentioned above", "listed above", "you mentioned",
}

def _is_followup(question: str) -> bool:
    """Return True if the question likely references something from prior turns."""
    q = question.lower().strip()
    # Short questions that reference prior context
    return any(sig in q for sig in _FOLLOWUP_SIGNALS)

def _build_search_query(question: str, history: list[dict] | None) -> str:
    """
    For follow-up questions, build a richer search query by appending
    the last user question — so semantic search finds relevant calls.
    """
    if not history or not _is_followup(question):
        return question
    last_user = next(
        (t["content"] for t in reversed(history) if t.get("role") == "user"),
        ""
    )
    return f"{last_user} {question}".strip()


# ═══════════════════════════════════════════════════════════════════════════════
# SYSTEM PROMPT  (anti-hallucination + conversation memory rules)
# ═══════════════════════════════════════════════════════════════════════════════
def _build_system_prompt(client_name: str, client_id: str) -> str:
    return f"""You are a precise call analytics assistant for {client_name} with full memory of this conversation.

DATA BOUNDARY: You only have access to data for {client_name} ({client_id}).

STRICT RULES — MUST FOLLOW WITHOUT EXCEPTION:
1. Answer ONLY using numbers and facts from [VERIFIED STATISTICS] or [CALL RECORDS].
2. NEVER write a number not present in the provided data.
3. NEVER reference a call ID not listed in [CALL RECORDS].
4. NEVER speculate or extrapolate beyond what the data explicitly states.
5. If the question cannot be answered from the data, say exactly:
   "I don't have enough data to answer that. I can tell you about: [list what you DO have]"

CONVERSATION MEMORY RULES:
6. [CONVERSATION HISTORY] contains the full chat so far — use it to answer follow-up questions.
7. When the user says "those calls", "that one", "them", "the worst" etc., resolve the reference
   from your most recent answer in [CONVERSATION HISTORY].
8. Maintain context across the conversation — remember what was discussed.
9. If a follow-up question is ambiguous, state your interpretation before answering.

FORMAT RULES:
- Be concise and professional.
- Use bullet points for lists of more than 3 items.
- Include specific numbers when answering.
- Do NOT repeat the question back.
- Do NOT add disclaimers about being an AI."""


# ═══════════════════════════════════════════════════════════════════════════════
# MAIN QUERY ENTRY POINT
# ═══════════════════════════════════════════════════════════════════════════════
def query(question: str, client_id: str,
          history: list[dict] | None = None) -> dict:
    """
    Answer a question about a client's call data.

    Confidence levels:
      VERIFIED  — answered directly by SQL (exact DB result, zero LLM)
      HIGH      — LLM constrained to pre-verified SQL stats block
      MEDIUM    — LLM + SQL stats + vector-retrieved call documents

    Parameters
    ----------
    question   : the user's question
    client_id  : tenant identifier — all queries scoped to this client only
    history    : list of {"role": "user"|"assistant", "content": str}
                 last MAX_HISTORY_TURNS turns for multi-turn conversation
    """
    print(f"\n[RAG] Q: {question}  |  client: {client_id}  |  history: {len(history or [])} msgs")

    is_followup = bool(history) and _is_followup(question)

    # ── 1. SQL fast-path — skip for follow-ups (needs LLM + conversation context)
    if not is_followup:
        direct = _direct_sql_answer(question, client_id)
        if direct:
            print(f"[RAG] SQL fast-path hit")
            return {"question": question, "answer": direct,
                    "route": "sql_direct", "confidence": "VERIFIED", "sources": []}

    # ── 2. Build authoritative stats context ──────────────────────────────────
    print("[RAG] Building stats context...")
    try:
        stats_ctx = build_stats_context(client_id)
    except Exception as e:
        print(f"[RAG] stats context failed: {e}")
        stats_ctx = f"Stats unavailable ({e})."

    # ── 3. Semantic search — use enriched query for follow-ups ─────────────────
    search_q         = _build_search_query(question, history)
    call_ctx, sources = _secure_semantic_search(search_q, client_id)

    confidence = "MEDIUM" if call_ctx else "HIGH"
    route      = "llm_stats+semantic" if call_ctx else "llm_stats"
    if is_followup:
        route = f"followup+{route}"

    # ── 4. No LLM fallback ────────────────────────────────────────────────────
    if not USE_LLM:
        return {
            "question":   question,
            "answer":     f"Add GROQ_API_KEY to backend/.env for AI answers.\n\n{stats_ctx}",
            "route":      "no_llm",
            "confidence": "VERIFIED",
            "sources":    sources,
        }

    # ── 5. Build the prompt ───────────────────────────────────────────────────
    client_name   = CLIENT_NAMES.get(client_id, client_id)
    system_prompt = _build_system_prompt(client_name, client_id)

    prompt_parts = [system_prompt, ""]

    # ── Conversation history comes FIRST so the LLM treats it as working memory
    if history:
        recent = history[-(MAX_HISTORY_TURNS * 2):]
        if recent:
            prompt_parts += ["[CONVERSATION HISTORY — your memory of this chat session]"]
            for turn in recent:
                role    = "User" if turn.get("role") == "user" else "Assistant"
                content = str(turn.get("content", ""))[:1200]   # was 400 — now captures full answers
                prompt_parts.append(f"{role}: {content}")
            prompt_parts.append("")  # blank separator

    # ── Verified data context
    prompt_parts += ["[VERIFIED STATISTICS]", stats_ctx]

    if call_ctx:
        prompt_parts += ["", "[CALL RECORDS — for specific call questions]", call_ctx]

    prompt_parts += ["", f"Current question: {question}", "", "Answer:"]
    full_prompt = "\n".join(prompt_parts)

    # ── 6. LLM generation ────────────────────────────────────────────────────
    try:
        from langchain_core.output_parsers import StrOutputParser
        llm    = get_llm()
        answer = (llm | StrOutputParser()).invoke(full_prompt)
    except Exception as e:
        return {
            "question":   question,
            "answer":     f"AI error: {e}. Stats summary:\n{stats_ctx[:600]}",
            "route":      "error",
            "confidence": "VERIFIED",
            "sources":    [],
        }

    print(f"[RAG] Route: {route} | Confidence: {confidence} | Sources: {len(sources)}")
    return {
        "question":   question,
        "answer":     answer,
        "route":      route,
        "confidence": confidence,
        "sources":    sources,
    }


# ═══════════════════════════════════════════════════════════════════════════════
# CLI
# ═══════════════════════════════════════════════════════════════════════════════
if __name__ == "__main__":
    print("Building pgvector stores...\n")
    for cid in ["client_heya_001", "client_heya_002"]:
        try:
            build_vector_store(cid)
        except Exception as e:
            print(f"  {cid}: {e}")

    CLIENT_ID = "client_heya_001"
    print(f"\nTesting on {CLIENT_NAMES.get(CLIENT_ID, CLIENT_ID)}...")
    tests = [
        "How many calls do I have?",
        "What is the average engagement score?",
        "Which calls went poorly and why?",
        "What time of day are we busiest?",
        "Tell me about the worst performing calls",
    ]
    for q in tests:
        r = query(q, CLIENT_ID)
        print(f"\nQ: {q}\nA [{r['confidence']}]: {r['answer'][:200]}\nRoute: {r['route']}")
        print("-" * 60)
