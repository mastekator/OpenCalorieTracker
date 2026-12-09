-- The model for period reports (ADR-0059 §5): same provider and key as the photo model; NULL = the photo model.
ALTER TABLE ai_settings ADD COLUMN report_model TEXT;
ALTER TABLE user_ai_settings ADD COLUMN report_model TEXT;
