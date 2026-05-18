CREATE TABLE transcript_utterances(
    id BIGSERIAL PRIMARY KEY,
    call_id VARCHAR(100) NOT NULL,
    utterness_index INT NOT NULL,
    role VARCHAR(20) NOT NULL CHECK ( role IN ('agent', 'user')),
    content TEXT,

    CONSTRAINT fk_utterness_call
        FOREIGN KEY (call_id)
        REFERENCES calls(id)
        ON DELETE CASCADE
);