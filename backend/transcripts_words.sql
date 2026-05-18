CREATE TABLE trnascript_words (
    id BIGSERIAL PRIMARY KEY,
    utterness_id BIGINT NOT NULL,
    word_index INT NOT NULL,
    word TEXT NOT NULL,
    start_time_sec NUMERIC(10.3)
    end_time_sec NUMERIC(10,3)

    CONSTRAINT fk_words_utterance
        FOREIGN KEY (utterance_id)
        REFERENCES transcript_utterness(id)
        ON DELETE CASCADE
);