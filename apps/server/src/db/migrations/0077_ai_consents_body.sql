-- May body composition go to this provider in the goal chat (ADR-0071 §2): NULL — not asked yet,
-- 0 — refused, 1 — allowed. NULL for every existing consent: nothing new goes out silently.
ALTER TABLE ai_consents ADD COLUMN body INTEGER;
