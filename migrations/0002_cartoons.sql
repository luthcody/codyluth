-- Everyone already here was added as a finished cartoon, so that's the default.
ALTER TABLE people ADD COLUMN cartoon TEXT NOT NULL DEFAULT 'done';
ALTER TABLE people ADD COLUMN cartoon_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE people ADD COLUMN version INTEGER NOT NULL DEFAULT 1;

-- The photo each cartoon was drawn from. It's kept apart because a D1 row can't be over 2 MB.
CREATE TABLE IF NOT EXISTS person_originals (
  person_id TEXT PRIMARY KEY,
  photo BLOB NOT NULL
);

-- What the games have asked OpenAI for each day, and its cost in millionths of a dollar.
CREATE TABLE IF NOT EXISTS openai_usage (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL,
  cost INTEGER NOT NULL,
  PRIMARY KEY (day, kind)
) WITHOUT ROWID;
