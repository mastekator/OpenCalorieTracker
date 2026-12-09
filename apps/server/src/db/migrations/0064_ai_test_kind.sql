-- What a model test run checks (ADR-0059 §5): the test photos or the report cases; runs before it are photos.
ALTER TABLE ai_test_runs ADD COLUMN kind TEXT NOT NULL DEFAULT 'photos';
