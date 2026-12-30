-- Mini games two players play while they wait for their turn in a family game. "info" is who is
-- playing and how it stands; "game" is the mini game's own state, which only its rules may read out.
CREATE TABLE IF NOT EXISTS duels (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  stage TEXT NOT NULL, -- asked, declined, playing, over or done
  version INTEGER NOT NULL,
  info TEXT NOT NULL,
  game TEXT, -- null until the challenge is accepted
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS duels_code ON duels (code, stage);
