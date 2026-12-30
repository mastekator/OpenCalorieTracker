-- Who an accepted meal came from (ADR-0094). `received` stays when the sender's account is deleted.
ALTER TABLE meals ADD COLUMN received INTEGER NOT NULL DEFAULT 0;
ALTER TABLE meals ADD COLUMN from_user INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE meals ADD COLUMN from_name TEXT; -- when accepted; cleared with the account
CREATE INDEX meals_from_user ON meals(from_user);
-- Meals accepted before: the current name, the old one was never kept.
UPDATE meals SET received = 1, from_user = s.from_user, from_name = u.name
FROM splits s JOIN users u ON u.id = s.from_user
WHERE s.id = (
  SELECT MAX(l.id) FROM splits l
  WHERE l.to_user = meals.user_id AND l.client_id = meals.client_id AND l.status = 'accepted'
);
-- The next sync sends them once more. Each gets its own rev: a page of sync ends between two revs,
-- equal ones could be cut off.
UPDATE meals SET rev = n.rev
FROM (
  SELECT m.id, u.sync_rev + row_number() OVER (PARTITION BY m.user_id ORDER BY m.id) AS rev
  FROM meals m JOIN users u ON u.id = m.user_id
  WHERE m.received = 1
) n
WHERE meals.id = n.id;
UPDATE users SET sync_rev = sync_rev + (
  SELECT count(*) FROM meals WHERE meals.user_id = users.id AND meals.received = 1
);
