CREATE TABLE audio_insights(
    id SERIAL PRIMARY KEY,
    call_id VARCHAR(100) NOT NULL UNIQUE,
    silence_ratio NUMERIC(8,4),
    speaking_rate NUMERIC(10,2),
    agent_talk_ratio NUMERIC(8,4),
    user_talk_ratio NUMERIC(8,4),
    interruption_count INT,
    average_response_delay_sec NUMERIC(8,4),
    sentiment_score numeric(8,4),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_audio_insights_call
        FOREIGN KEY (call_id)
        REFERENCES calls(id)
        ON DELETE CASCADE
);

