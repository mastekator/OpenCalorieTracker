-- Offers with nothing to take back: their meal was recognized again and is the whole (ADR-0093 §7).
ALTER TABLE splits ADD COLUMN whole_at INTEGER;
-- Offers of meals recognized again before. The next sync sends them once more. Each gets its own
-- rev: a page of sync ends between two revs, equal ones could be cut off.
UPDATE splits SET whole_at = unixepoch() * 1000, rev = n.rev
FROM (
  SELECT s.id, u.sync_rev + row_number() OVER (PARTITION BY s.from_user ORDER BY s.id) AS rev
  FROM splits s
  JOIN users u ON u.id = s.from_user
  JOIN meals m ON m.user_id = s.from_user AND m.client_id = s.meal_client_id
  WHERE m.split = 0 AND s.status <> 'accepted' AND s.restored_at IS NULL AND s.hidden_at IS NULL
) n
WHERE splits.id = n.id;
UPDATE users SET sync_rev = sync_rev + (
  SELECT count(*) FROM splits WHERE splits.from_user = users.id AND splits.whole_at IS NOT NULL
);
