-- May active calories go to this provider in the report and the weekly explanation (ADR-0079 §5):
-- NULL — not asked yet, 0 — refused, 1 — allowed. NULL for every existing consent.
ALTER TABLE ai_consents ADD COLUMN activity INTEGER;
