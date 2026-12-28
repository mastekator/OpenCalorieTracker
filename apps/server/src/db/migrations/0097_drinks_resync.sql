-- The next sync sends every own drink once more, now with `updatedAt` (ADR-0062 §3a). Each drink gets
-- its own rev: a page of sync ends between two revs, equal ones could be cut off.
UPDATE drinks SET rev = n.rev
FROM (
  SELECT d.id, u.sync_rev + row_number() OVER (PARTITION BY d.user_id ORDER BY d.id) AS rev
  FROM drinks d JOIN users u ON u.id = d.user_id
  WHERE d.deleted = 0
) n
WHERE drinks.id = n.id;
UPDATE users SET sync_rev = sync_rev + (
  SELECT count(*) FROM drinks WHERE drinks.user_id = users.id AND drinks.deleted = 0
);
