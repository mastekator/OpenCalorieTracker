-- Adaptive norm (ADR-0045 §2): the manual norm's "applied from expenditure" day, the suggestion switch and "Not now".
ALTER TABLE profiles ADD COLUMN norm_adaptive_at TEXT; -- 'YYYY-MM-DD'; NULL = set by hand or no manual norm
ALTER TABLE users ADD COLUMN norm_suggest_enabled INTEGER; -- NULL = on
ALTER TABLE users ADD COLUMN norm_snoozed_until TEXT; -- 'YYYY-MM-DD'
