CREATE TABLE recordings(
    id  SERIAL PRIMARY KEY,
    call_id VARCHAR(100) NOT NULL UNIQUE,
    audio_path TEXT,
    transcript_json_path TEXT,
    metadata_json_path TEXT,
    imported_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_recording_call
        FOREIGN KEY (call_id)
        REFERENCES calls(id)
        ON DELETE CASCADE
); 

