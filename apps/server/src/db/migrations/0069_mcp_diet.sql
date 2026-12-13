-- MCP also shares diet restrictions and active calories (ADR-0062 §1).
ALTER TABLE users ADD COLUMN mcp_diet INTEGER NOT NULL DEFAULT 0;
