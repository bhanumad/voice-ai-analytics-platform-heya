CREATE INDEX idx_agents_client_id ON agents(client_id);

CREATE INDEX idx_calls_client_id ON calls(client_id);
CREATE INDEX idx_calls_agent_id ON calls(agent_id);
CREATE INDEX idx_calls_status ON calls(call_status);
CREATE INDEX idx_calls_direction ON calls(direction);
CREATE INDEX idx_calls_sentiment ON calls(user_sentiment);
CREATE INDEX idx_calls_successful ON calls(call_successful);

CREATE INDEX idx_utterances_call_id ON transcript_utterances(call_id);
CREATE INDEX idx_words_utterance_id ON transcript_words(utterance_id);

CREATE INDEX idx_metadata_call_id ON call_metadata(call_id);

CREATE INDEX idx_audio_insights_call_id ON audio_insights(call_id);

CREATE INDEX idx_call_metadata_raw_jsonb ON call_metadata USING GIN(raw_metadata);