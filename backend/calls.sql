CREATE TABLE calls ( 
    id VARCHAR(100) PRIMARY KEY,
    client_id VARCHAR(100) NOT NULL,
    agent_id VARCHAR(100),
    call_type VARCHAR(100),
    call_status VARCHAR(100),
    direction varchar(100),
    from_number VARCHAR(30),
    to_number VARCHAR(100),
    start_timstamp BIGINT,
    end_timestamp BIGINT,
    duration_ms BIGINT,
    transcript TEXT,
    call_summary TEXT,
    user_sentiment VARCHAR(50),
    call_successful BOOLEAN,
    processing_status VARCHAR(50),
    total_cost NUMERIC(12,4),
    llm_cost NUMERIC(12,4),
    stt_cost NUMERIC(12,4),
    tts_cost NUMERIC(12,4),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_class_client
        FOREIGN KEY (client_id)
        REFERENCES clients(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_class_agent
        FOREIGN KEY (agent_id)
        REFERENCES agents(id)
        ON DELETE SET NULL
);