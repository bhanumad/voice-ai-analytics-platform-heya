# Heya Intelligence — Data Export

Export of call data for two clients from the Heya Intelligence platform. Includes call logs, transcripts, audio recordings, and agent metadata.

## Privacy Notice

All personally identifiable information (PII) — including names, phone numbers, addresses, and other sensitive details — has been redacted from the exported data to protect the privacy of the clients' customers.

## Clients

| Client | Folder |
|--------|--------|
| ARTEL APARTMENTS | `artel_apartments/` |
| MVAA Legal | `mvaa_legal/` |

## Folder Structure

```
{client}/
├── client_info.json          Client metadata (id, name, timestamps)
├── agents.csv                AI agents configured for this client
├── calls.csv                 Call logs with transcripts, costs, and sentiment
└── recordings/
    └── {call_id}/
        ├── audio.wav         Call audio recording
        ├── transcript.json   Word-level transcript with timestamps
        └── metadata.json     Full call metadata from Retell (see below)
```

## File Descriptions

### client_info.json
Basic client record: `id`, `name`, `created_at`, `updated_at`.

### agents.csv
Each row is an AI voice agent. Columns: `id`, `name`, `version`, `partner_id`, `context_path`, `created_at`, `updated_at`.

### calls.csv
One row per call. Key columns:

| Column | Description |
|--------|-------------|
| `id` | Unique call identifier |
| `agent_id` | Which agent handled the call (FK to agents.csv) |
| `call_type` | e.g. `phone_call` |
| `call_status` | e.g. `ended` |
| `direction` | `inbound` or `outbound` |
| `from_number` / `to_number` | Phone numbers involved |
| `start_timestamp` / `end_timestamp` | Unix timestamps (ms) |
| `duration_ms` | Call duration in milliseconds |
| `transcript` | Full text transcript of the call |
| `call_summary` | AI-generated summary |
| `user_sentiment` | Detected caller sentiment |
| `call_successful` | Whether the call achieved its goal |
| `total_cost` / `llm_cost` / `stt_cost` / `tts_cost` | Cost breakdown |
| `processing_status` | Pipeline processing state |

### recordings/{call_id}/transcript.json
Array of utterances, each with `role` (`agent` or `user`), `content` (text), and `words` (array of `{word, start, end}` with timestamps in seconds).

### recordings/{call_id}/metadata.json
Full Retell call object including latency stats, token usage, tool calls made during the conversation, disconnection reason, and call analysis scores.

## Agents

### ARTEL APARTMENTS

| Agent | Description |
|-------|-------------|
| **Sasha** | AI concierge for Artel Apartments (Brunswick, Melbourne). Handles inbound calls from guests and prospective tenants. Assists with check-in instructions (access codes, key safes, parking), booking inquiries, property FAQs, amenities, and general building questions. Can verify guest identity against booking records, send secure forms/links via SMS, and escalate to human reception when needed. Operates 24/7 with after-hours logic for urgent issues (lockouts, emergencies). |

### MVAA Legal

MVAA Legal is a motor vehicle accident law firm in Melbourne. The agents handle the intake and follow-up workflow for accident claims.

| Agent | Description |
|-------|-------------|
| **Justine** | AI receptionist for MVAA Legal. Handles all inbound calls — answers general inquiries about the firm's services, helps callers with case updates, and routes callers to the appropriate team member. Acts as the front door for the practice. |
| **(Outbound) At Fault Driver Caller** | Called **Sarah** on the phone. Makes outbound courtesy calls to at-fault drivers after a motor vehicle collision. Goal is to collect their insurance details (insurer name, claim/policy number) and get their account of the accident, in a warm non-confrontational tone. Tracks whether a claim has been lodged and the driver's perception of fault. |
| **(Inbound) At Fault Driver Caller** | Handles return calls from at-fault drivers who missed or are following up on the outbound call above. Same objective — collect insurance details and accident account. |
| **(Outbound) Follow-up Emailer** | Called **Julia** on the phone. Makes outbound follow-up calls to MVAA's own clients to check whether they have signed the Welcome Pack (engagement documents) that was emailed after their initial consultation. Walks clients through finding/signing the pack, offers to resend via email or physical mail, and handles objections or technology difficulties. |
| **(Inbound) Follow-up Emailer** | Handles return calls from clients who missed or are following up on the outbound Welcome Pack call above. Same objective — confirm Welcome Pack signature status and assist if needed. |

## Data Relationships

```
Client (1) ──→ (many) Agents
Client (1) ──→ (many) Calls
Agent  (1) ──→ (many) Calls
Call   (1) ──→ (1)    Recording (audio.wav + transcript.json + metadata.json)
```

## Volume

- **ARTEL APARTMENTS**: 385 calls
- **MVAA Legal**: 433 calls
- **Total recordings with audio**: ~790
