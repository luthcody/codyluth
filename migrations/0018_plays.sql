-- One row for each time a game was really played: from the moment it starts until it is over,
-- ended or sent back to the lobby. A game that never gets past its lobby leaves nothing here.
-- Rooms are deleted after a day, and this is what stays, for the owner's stats. It holds no names.
CREATE TABLE IF NOT EXISTS plays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  group_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  players INTEGER NOT NULL, -- the most there were
  started_at INTEGER NOT NULL,
  ended_at INTEGER, -- null while it's going
  finished INTEGER NOT NULL DEFAULT 0 -- 1 if it was played to its end
);
CREATE INDEX IF NOT EXISTS plays_started ON plays (started_at);
CREATE UNIQUE INDEX IF NOT EXISTS plays_open ON plays (code) WHERE ended_at IS NULL;
