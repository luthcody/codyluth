-- Sketch and Guess: the drawing for each turn, as small batches of pen movements.
-- "sheet" is a random name for one turn's drawing; "seq" counts its batches from 1.
CREATE TABLE IF NOT EXISTS sketch_strokes (
  sheet TEXT NOT NULL,
  seq INTEGER NOT NULL,
  ms INTEGER NOT NULL,
  data TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (sheet, seq)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS sketch_strokes_at ON sketch_strokes (at);
