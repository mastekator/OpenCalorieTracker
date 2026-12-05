-- An own key's transient failure goes once through the server's AI (ADR-0052 §2); on by default.

ALTER TABLE user_ai_settings ADD COLUMN server_fallback INTEGER NOT NULL DEFAULT 1;
