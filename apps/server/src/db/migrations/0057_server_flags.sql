-- One-off server jobs remember what they last ran for (OCT-856).
CREATE TABLE server_flags (key TEXT PRIMARY KEY, value TEXT NOT NULL);
