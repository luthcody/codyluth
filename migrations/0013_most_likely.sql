-- The questions Who's Most Likely To has asked this family, so games don't repeat them, and
-- the extra ones written for it by OpenAI. "key" is the question in lower case.
CREATE TABLE IF NOT EXISTS most_likely_questions (
  key TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  source TEXT NOT NULL, -- built-in or ai
  asked_at INTEGER -- null until a game has used it
) WITHOUT ROWID;
