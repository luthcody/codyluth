-- Each family member's totals for each kind of game. Guests aren't kept.
-- (Numbers 0004 to 0007 are set aside for the games' own tables.)
CREATE TABLE IF NOT EXISTS scores (
  kind TEXT NOT NULL,
  person_id TEXT NOT NULL,
  games INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (kind, person_id)
) WITHOUT ROWID;
