-- Drawings people make on their phones for the TV screensaver. "strokes" is a JSON list of
-- lines, each [ink, size, x, y, x, y, ...]. "person_id" is empty for a guest, and "name" is
-- kept as it was, so a drawing still has an artist after someone leaves the family photos.
CREATE TABLE IF NOT EXISTS drawings (
  id TEXT PRIMARY KEY,
  person_id TEXT,
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  strokes TEXT NOT NULL,
  at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS drawings_at ON drawings (at);
