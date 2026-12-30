-- The cards of Dot Dot Dot this family has been dealt, so they don't come round again soon, and
-- the extra ones written for it by OpenAI. "key" is the rating, the kind and the card in lower case.
CREATE TABLE IF NOT EXISTS blank_cards (
  key TEXT PRIMARY KEY,
  rating TEXT NOT NULL, -- g or adult
  kind TEXT NOT NULL, -- prompt or answer
  text TEXT NOT NULL,
  source TEXT NOT NULL, -- built-in or ai
  dealt_at INTEGER, -- null until it has been in somebody's hand
  played_at INTEGER -- null until everyone has seen it on the table
) WITHOUT ROWID;
