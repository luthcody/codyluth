// The contract between the shared base ("the kit") and each family game.
// A game is a set of pure rules on the server (GameDefinition) plus two React
// components in the browser (see app/games/kit/types.ts). The kit does the rest:
// storage, players, the game master, pausing, the clock, the lobby and the TV frame.

import { MiniSummary } from '../mini/types';
import { Person } from '../types';

export type Phase = 'lobby' | 'playing' | 'over' | 'ended';

/**
 * One person in a game. Several people can share a device, and each is their own player.
 * `person` is the family member they picked when joining, or null for a guest who typed a name.
 */
export type KitPlayer = { id: string; name: string; online: boolean; person?: Person | null };

/** Handed to every rule function. */
export type Ctx<Settings = any> = {
  /**
   * The game clock, in milliseconds. It stops while the game is paused, so store
   * deadlines as `ctx.now + 45000` and compare them with `ctx.now`. Never use Date.now().
   */
  now: number;
  /** Everyone in the game right now, in the order they joined. */
  players: KitPlayer[];
  /** What the game master chose in the lobby (see `settings` below). */
  settings: Settings;
  /** The family photo pool. Only filled in for `start`: copy what you need into your state. */
  people: Person[];
};

/**
 * The rules of one game. `State` is plain JSON and never leaves the server:
 * only what `view` returns does.
 */
export type GameDefinition<State = any, View = any, Settings = any> = {
  /** Short and URL-safe, such as 'most-likely'. Also the name of the game's folders. */
  kind: string;
  /** Fewest players the game master can start with. */
  minPlayers: number;
  maxPlayers?: number;

  /** Lobby options. `cleanSettings` gets whatever the browser sent and must return something safe. */
  defaultSettings?: Settings;
  cleanSettings?(raw: unknown, current: Settings): Settings;

  /** Deals a new game. Also called for "Play again". Throw GameError to refuse (not enough photos, say). */
  start(ctx: Ctx<Settings>): State;

  /** A player's move. Change `state` in place. Throw GameError for anything not allowed. */
  act(state: State, playerId: string, action: any, ctx: Ctx<Settings>): void;

  /**
   * When the game next needs to move on by itself (game clock), or null. Once that time has
   * passed the kit calls `tick`, even if nobody has tapped anything. Not called while paused.
   */
  due?(state: State): number | null;
  tick?(state: State, ctx: Ctx<Settings>): void;

  /**
   * Things only the game master can do, such as { type: 'skip' }. These must help the game
   * along without deciding who wins. The buttons are listed in the browser registry.
   */
  master?(state: State, action: any, ctx: Ctx<Settings>): void;

  /** Someone joined late, left, or was removed. `ctx.players` is the new list. */
  playersChanged?(state: State, ctx: Ctx<Settings>): void;

  /** Return true once there's a final result. The kit then shows "Play again" to the game master. */
  isOver?(state: State): boolean;

  /**
   * How everyone did, for the leaderboard. The kit asks once, at the moment `isOver` first
   * turns true, and keeps each family member's games, wins and points. Guests are skipped,
   * and nothing is kept when the game master ends a game early.
   */
  results?(state: State, ctx: Ctx<Settings>): { playerId: string; points: number; won: boolean }[];

  /**
   * Ids of the players who have something to do right now, or something they shouldn't miss.
   * Players may play mini games while they wait; this is what pauses theirs and brings this
   * game back to the front. Asked on every read, but never while paused, in the lobby or over.
   * Everyone may learn who is on the list, so it mustn't give a secret away.
   */
  needs?(state: State, ctx: Ctx<Settings>): string[];
  /** If the answer to `needs` changes just by time passing, when that happens (game clock). Null otherwise. */
  needsUntil?(state: State): number | null;

  /**
   * What one device may see. `viewers` are the ids of the players on that device;
   * it is empty for a TV or anyone who hasn't joined, so give those nothing secret.
   */
  view(state: State, viewers: string[], ctx: Ctx<Settings>): View;
};

/** What the browser gets for a game: the kit's part, with the game's own view inside. */
export type GameView<View = any, Settings = any> = {
  code: string;
  kind: string;
  version: number;
  phase: Phase;
  paused: boolean;
  /** The game clock when this was sent. Use useClock() rather than reading it directly. */
  now: number;
  /** When there'll be something new even if nobody does anything (game clock), so screens know to ask again then. */
  next: number | null;
  players: KitPlayer[];
  /** Ids of the players on this device. Empty on a TV. */
  mine: string[];
  /** The game master's name, and whether this device is theirs. */
  masterName: string | null;
  isMaster: boolean;
  /** True when the game master's device has been away long enough for someone to take over. */
  masterAway: boolean;
  settings: Settings;
  /** Fewest players the game can start with. */
  minPlayers: number;
  /** Null in the lobby and after the game master has ended the game. */
  game: View | null;
  /** Mini games between players who are waiting. Null on a TV. */
  minis: MiniSummary | null;
};

/** One line of the list of running games, for the TV and the games page. */
export type RunningGame = {
  code: string;
  kind: string;
  phase: Phase;
  paused: boolean;
  players: number;
  /** No phone has had it open for a minute. It keeps its place, but the TV doesn't show it until someone is back. */
  away: boolean;
};

export const MAX_RUNNING_GAMES = 4;
