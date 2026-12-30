-- Offers the sender has removed from the list (ADR-0093 §4). The next sync sends every offer once
-- more, now with `given` and `hidden`. Each gets its own rev: a page of sync ends between two revs,
-- equal ones could be cut off.
ALTER TABLE splits ADD COLUMN hidden_at INTEGER;
UPDATE splits SET rev = n.rev
FROM (
  SELECT s.id, u.sync_rev + row_number() OVER (PARTITION BY s.from_user ORDER BY s.id) AS rev
  FROM splits s JOIN users u ON u.id = s.from_user
) n
WHERE splits.id = n.id;
UPDATE users SET sync_rev = sync_rev + (
  SELECT count(*) FROM splits WHERE splits.from_user = users.id
);
