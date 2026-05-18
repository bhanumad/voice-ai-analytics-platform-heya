CREATE TABLE tool_calls(
    id BIGSERIAL PRIMARY KEY,
    call_id VARCHAR(100) NOT NULL,
    tool_name VARCHAR(255),
    tool_input JSONB,
    tool_output JSONB,
    called_at TIMESTAMP,

    CONSTRAINT fk_tool_calls_call
        FOREIGN KEY (call_id)
        REFERENCES calls(id)
        ON DELETE CASCADE
)