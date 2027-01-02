-- Groups of people who play together. Each has its own photos, leaderboards, drawings, running
-- games and sessions, and can't see another's. Everything from before there were groups belongs
-- to the first one, which is also why "family" is the default below: the release before this one
-- doesn't know about groups, and keeps working while this is applied.
CREATE TABLE IF NOT EXISTS game_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
INSERT OR IGNORE INTO game_groups (id, name, created_at) VALUES ('family', 'Family', 0);

-- Someone in two groups is there twice, so each group has its own name, picture and scores for
-- them. "same_as" is then the id they were first copied from. Scores go by person, so they
-- need no group of their own.
ALTER TABLE people ADD COLUMN group_id TEXT NOT NULL DEFAULT 'family';
ALTER TABLE people ADD COLUMN same_as TEXT;
CREATE INDEX IF NOT EXISTS people_group ON people (group_id, seq);
CREATE INDEX IF NOT EXISTS people_group_changes ON people (group_id, cartoon_at, id, version, cartoon);
DROP INDEX IF EXISTS people_changes;

ALTER TABLE rooms ADD COLUMN group_id TEXT NOT NULL DEFAULT 'family';
ALTER TABLE drawings ADD COLUMN group_id TEXT NOT NULL DEFAULT 'family';
CREATE INDEX IF NOT EXISTS drawings_group ON drawings (group_id, at);
DROP INDEX IF EXISTS drawings_at;

-- One session at a time in each group, instead of one in all.
ALTER TABLE game_sessions ADD COLUMN group_id TEXT NOT NULL DEFAULT 'family';
DROP INDEX IF EXISTS one_open_session;
CREATE UNIQUE INDEX IF NOT EXISTS one_open_session_each ON game_sessions (group_id) WHERE closed_at IS NULL;

-- Which group the owner let a TV in to.
ALTER TABLE tv_links ADD COLUMN group_id TEXT;

-- Which questions, ideas and cards each group has had. Their texts are shared by all groups, so
-- one that was paid for once is new to everybody. This takes over from asked_at, dealt_at and
-- played_at in those tables, which are no longer used.
CREATE TABLE IF NOT EXISTS seen_texts (
  group_id TEXT NOT NULL,
  deck TEXT NOT NULL, -- most-likely, telephone or blanks
  key TEXT NOT NULL,
  dealt_at INTEGER NOT NULL,
  played_at INTEGER, -- blanks only: null until everyone has seen it on the table
  PRIMARY KEY (group_id, deck, key)
) WITHOUT ROWID;
INSERT OR IGNORE INTO seen_texts (group_id, deck, key, dealt_at)
  SELECT 'family', 'most-likely', key, asked_at FROM most_likely_questions WHERE asked_at IS NOT NULL;
INSERT OR IGNORE INTO seen_texts (group_id, deck, key, dealt_at)
  SELECT 'family', 'telephone', key, dealt_at FROM telephone_ideas WHERE dealt_at IS NOT NULL;
INSERT OR IGNORE INTO seen_texts (group_id, deck, key, dealt_at, played_at)
  SELECT 'family', 'blanks', key, dealt_at, played_at FROM blank_cards WHERE dealt_at IS NOT NULL;
