CREATE TABLE call_metadata(
    id SERIAL PRIMARY KEY,
    call_id VARCHAR(100) NOT NULL UNIQUE,

    disconnectio_rason VARCHAR(255),
    latency_ms NUMERIC(10,2),
    total_tokens INT,
    prompt_tokens INT,
    completion_tokens INT,
    tool_call_count INT,

    raw_metadata JSONB,

    imported_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_metadata_call 
        FOREIGN key (call_id)
        REFERENCES calls(id)
        ON DELETE CASCADE
);