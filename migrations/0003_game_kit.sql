-- Every kind of game shares the rooms table. These columns let the TV and the
-- "four games at once" limit look at games without reading each one's whole state.
ALTER TABLE rooms ADD COLUMN kind TEXT NOT NULL DEFAULT 'guess-who';
ALTER TABLE rooms ADD COLUMN phase TEXT NOT NULL DEFAULT 'lobby'; -- lobby, playing, over or ended
ALTER TABLE rooms ADD COLUMN paused INTEGER NOT NULL DEFAULT 0;
ALTER TABLE rooms ADD COLUMN active_at INTEGER NOT NULL DEFAULT 0; -- when a player's device last had the game open

-- Which players are on which device, for checks that must be quick (see seat() in lib/games/kit/store.ts).
CREATE TABLE IF NOT EXISTS seats (
  code TEXT NOT NULL,
  token TEXT NOT NULL,
  players TEXT NOT NULL, -- a JSON list of player ids
  is_master INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (code, token)
) WITHOUT ROWID;
