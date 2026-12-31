-- When the games are unlocked. Turning them on makes a random code that only goes round inside
-- QR codes; turning them off wipes it, which signs out every phone and TV at once. The rows stay,
-- as a record of when the games were on. Photos, drawings and scores have nothing to do with this.
CREATE TABLE IF NOT EXISTS game_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT, -- null once it's over
  opened_at INTEGER NOT NULL,
  closed_at INTEGER
);
-- Only one at a time.
CREATE UNIQUE INDEX IF NOT EXISTS one_open_session ON game_sessions ((closed_at IS NULL)) WHERE closed_at IS NULL;

-- TVs waiting to be let in. "id" is in the QR code the TV shows; "secret" never leaves the TV.
CREATE TABLE IF NOT EXISTS tv_links (
  id TEXT PRIMARY KEY,
  secret TEXT NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
