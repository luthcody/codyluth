-- The ready-made ideas Drawing Telephone has offered this family, so they don't come round
-- again from one game to the next, and the extra ones written for it by OpenAI.
-- "key" is the idea in lower case.
CREATE TABLE IF NOT EXISTS telephone_ideas (
  key TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  source TEXT NOT NULL, -- built-in or ai
  dealt_at INTEGER -- null until a phone has been offered it
) WITHOUT ROWID;
