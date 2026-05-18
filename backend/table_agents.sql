CREATE TABLE agents(
    id VARCHAR(100) PRIMARY KEY,
    client_id VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    version VARCHAR(100),
    partner_id VARCHAR(100),
    context_path TEXT,
    created_at TIMESTAMP,
    updated_at TIMESTAMP,
    CONSTRAINT fk_agents_clients FOREIGN KEY (client_id) REFERENCES clientS(id) ON DELETE CASCADE

);
