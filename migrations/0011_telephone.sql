-- Drawing Telephone: each finished drawing, kept whole. "sheet" is a random name the game
-- hands to the artist's phone for one step; "data" is the list of strokes as JSON.
CREATE TABLE IF NOT EXISTS telephone_drawings (
  sheet TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  data TEXT NOT NULL,
  at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS telephone_drawings_at ON telephone_drawings (at);
