// Runs any game in the registry: joining, the game master, pausing, the clock,
// and calling the game's own rules at the right moments. See README.md here.

import { randomHex } from '../cloudflare';
import { cleanName, getPerson, listPeople } from '../people';
import { summarize } from '../mini/store';
import { definitionOf } from '../registry';
import { Person } from '../types';
import {
  GameError,
  ONLINE_MS,
  RoomColumns,
  Seen,
  changeRoom,
  createRoom,
  loadRoom,
  loadSeen,
  markOpen,
  markSeen,
  masterAway,
  seat,
  seenWithin,
} from './store';
import { Result, recordResults } from './scores';
import { Ctx, GameDefinition, GameView, KitPlayer, Phase } from './types';

export { GameError, listRunning, seat } from './store';

type Player = { id: string; token: string; name: string; person?: Person | null };

type Room = {
  code: string;
  kind: string;
  phase: Phase;
  players: Player[];
  master: string | null;
  /** The game clock is the real time minus `behind`, and stands still at `pausedAt` while paused. */
  clock: { behind: number; pausedAt: number | null };
  settings: any;
  /** The game's own state. Only its `view` rule decides what leaves the server. */
  game: any;
};

const MAX_PLAYERS = 40;

const columns = (room: Room): RoomColumns => ({ phase: room.phase, paused: room.clock.pausedAt !== null });
const gameNow = (room: Room) => (room.clock.pausedAt ?? Date.now()) - room.clock.behind;
const playersOn = (room: Room, token: string | null) => (token ? room.players.filter((p) => p.token === token) : []);

function rulesOf(kind: string): GameDefinition {
  const rules = definitionOf(kind);
  if (!rules) throw new GameError("This site doesn't have that game.", 404);
  return rules;
}

function context(room: Room, seen: Seen, people: Person[] = []): Ctx {
  const online = seenWithin(seen, ONLINE_MS);
  return {
    now: gameNow(room),
    players: room.players.map(({ id, name, person }): KitPlayer => ({ id, name, online: online(id), person: person ?? null })),
    settings: room.settings,
    people,
  };
}

export async function createGame(group: string, kind: string) {
  const rules = rulesOf(kind);
  return createRoom(group, kind, (code, master): Room => ({
    code,
    kind,
    phase: 'lobby',
    players: [],
    master,
    clock: { behind: 0, pausedAt: null },
    settings: rules.defaultSettings ?? {},
    game: null,
  }));
}

/** When the game next moves on by itself, or null if it's waiting for someone. */
const dueAt = (room: Room, rules: GameDefinition) =>
  room.phase === 'playing' && room.clock.pausedAt === null && rules.tick ? (rules.due?.(room.game) ?? null) : null;

const isDue = (room: Room, rules: GameDefinition) => {
  const due = dueAt(room, rules);
  return due !== null && due <= gameNow(room);
};

/** Lets the game move on by itself once its deadline has passed. Returns the results if that finished it. */
function tick(room: Room, rules: GameDefinition, ctx: Ctx): Result[] | null {
  const due = dueAt(room, rules);
  if (due === null || due > ctx.now || !rules.tick) return null;
  rules.tick(room.game, ctx);
  return finishIfOver(room, rules, ctx);
}

/** Moves a game that has reached its end to "over", and returns how everyone did, for the leaderboard. */
function finishIfOver(room: Room, rules: GameDefinition, ctx: Ctx): Result[] | null {
  if (room.phase !== 'playing' || !rules.isOver?.(room.game)) return null;
  room.phase = 'over';
  return rules.results?.(room.game, ctx) ?? [];
}

export async function viewGame(code: string, token: string | null): Promise<GameView> {
  let { room, version } = await loadRoom<Room>(code);
  const rules = rulesOf(room.kind);
  const seen = await loadSeen(room.code);
  const here = playersOn(room, token).map((p) => p.id);
  if (here.length) await markSeen(room.code, here, seen);
  else if (token && token === room.master) await markOpen(room.code);

  if (isDue(room, rules)) {
    let results: Result[] | null = null;
    ({ room, version } = await changeRoom<Room>(
      room.code,
      null,
      (latest) => {
        results = null; // this runs again if someone else's change got in first
        // Every screen asks at about the same moment. Only the first moves the game on.
        if (!isDue(latest, rules)) return false;
        results = tick(latest, rules, context(latest, seen));
      },
      columns,
    ));
    if (results) await recordResults(room.kind, room.players, results);
  }
  return view(room, version, token, seen, rules);
}

/** Who the game is waiting for, or wants watching. Nobody while it's paused or not being played. */
const neededIn = (room: Room, rules: GameDefinition, ctx: Ctx) =>
  room.phase === 'playing' && room.clock.pausedAt === null ? (rules.needs?.(room.game, ctx) ?? []) : [];

/** When there'll be something new to see even if nobody does anything. */
function nextChange(room: Room, rules: GameDefinition, now: number) {
  if (room.phase !== 'playing' || room.clock.pausedAt !== null) return null;
  const times = [dueAt(room, rules), rules.needsUntil?.(room.game) ?? null].filter((at): at is number => at !== null && at > now);
  return times.length ? Math.min(...times) : null;
}

/** Who is in the game and who it needs, for the mini games. */
export async function attention(code: string) {
  const { room } = await loadRoom<Room>(code);
  const ctx = context(room, await loadSeen(room.code));
  return { players: ctx.players, needed: neededIn(room, rulesOf(room.kind), ctx) };
}

async function view(room: Room, version: number, token: string | null, seen: Seen, rules: GameDefinition): Promise<GameView> {
  const ctx = context(room, seen);
  const mine = playersOn(room, token).map((p) => p.id);
  return {
    code: room.code,
    kind: room.kind,
    version,
    phase: room.phase,
    paused: room.clock.pausedAt !== null,
    now: ctx.now,
    next: nextChange(room, rules, ctx.now),
    players: ctx.players,
    mine,
    masterName: room.players.find((p) => p.token === room.master)?.name ?? null,
    isMaster: !!token && token === room.master,
    masterAway: masterAway(room, seen),
    settings: room.settings,
    minPlayers: rules.minPlayers,
    game: room.game && (room.phase === 'playing' || room.phase === 'over') ? rules.view(room.game, mine, ctx) : null,
    minis: await summarize(room.code, mine, room.players, neededIn(room, rules, ctx)),
  };
}

export async function actGame(code: string, givenToken: string | null, body: any) {
  // The first person to join on a device gives it its token. The device that made the game already has one.
  const token = givenToken || (body?.type === 'join' ? randomHex(24) : null);
  const wantsPeople = body?.type === 'start' || (body?.type === 'join' && body.personId);
  const group = wantsPeople ? (await loadRoom<Room>(code)).group : '';
  const people = body?.type === 'start' ? await listPeople(group) : [];
  // Someone joining as themselves, rather than as a guest with a typed name.
  const joiner = body?.type === 'join' && body.personId ? await getPerson(group, body.personId) : null;
  if (body?.type === 'join' && body.personId && !joiner) throw new GameError("That person isn't in the photos any more.", 404);
  const seen = await loadSeen(code);
  // Whoever sent this is here, even if their last check-in was a while ago.
  const sender = givenToken ? await seat(code, givenToken) : null;
  if (sender) await markSeen(code.toUpperCase(), sender.players, seen);
  let rules: GameDefinition | undefined;
  let results: Result[] | null = null;
  const { room, version } = await changeRoom<Room>(
    code,
    null,
    (current) => {
      rules = rulesOf(current.kind);
      const ctx = context(current, seen, people);
      results = apply(current, rules, token, body, ctx, seen, joiner) || finishIfOver(current, rules, context(current, seen));
    },
    columns,
  );
  if (results) await recordResults(room.kind, room.players, results);
  return { room: await view(room, version, token, seen, rules!), token };
}

/** Returns the results if a deadline that had already passed finished the game. */
function apply(room: Room, rules: GameDefinition, token: string | null, body: any, ctx: Ctx, seen: Seen, joiner: Person | null): Result[] | null | void {
  if (room.phase === 'ended') throw new GameError('This game has ended.');
  const mine = playersOn(room, token);
  const isMaster = !!token && token === room.master;
  const paused = room.clock.pausedAt !== null;
  const requireMaster = () => {
    if (!isMaster) throw new GameError('Only the game master can do that.', 403);
  };
  const requirePhase = (...phases: Phase[]) => {
    if (!phases.includes(room.phase)) throw new GameError('The game has already moved on.');
  };
  /** Tells the game about a change to who is playing. */
  const playersChanged = () => {
    const now = context(room, seen);
    if (room.phase === 'playing') rules.playersChanged?.(room.game, now);
  };

  switch (body?.type) {
    // Also how someone without a phone is added to this one.
    case 'join': {
      const name = joiner ? joiner.name : cleanName(body.name, 20);
      if (!name) throw new GameError('Type a name first.', 400);
      if (joiner && room.players.some((p) => p.person?.id === joiner.id)) throw new GameError(`${joiner.name} is already in this game.`);
      if (room.players.length >= Math.min(MAX_PLAYERS, rules.maxPlayers ?? MAX_PLAYERS)) throw new GameError('This game is full.');
      room.players.push({ id: randomHex(6), token: token!, name, person: joiner });
      playersChanged();
      return;
    }

    // One person when `as` says who, or everyone on this device.
    case 'leave': {
      const leaving = body.as ? mine.filter((p) => p.id === body.as) : mine;
      room.players = room.players.filter((p) => !leaving.includes(p));
      playersChanged();
      return;
    }

    case 'claimMaster':
      if (!mine.length) throw new GameError('Join the game first.', 403);
      if (!masterAway(room, seen)) throw new GameError('The game master is back.');
      room.master = token;
      return;

    case 'settings':
      requireMaster();
      requirePhase('lobby');
      room.settings = rules.cleanSettings ? rules.cleanSettings(body.settings, room.settings) : room.settings;
      return;

    case 'start': {
      requireMaster();
      requirePhase('lobby', 'over');
      if (room.players.length < rules.minPlayers) {
        throw new GameError(`This game needs at least ${rules.minPlayers} players.`);
      }
      room.clock = { behind: 0, pausedAt: null };
      // Pictures and names may have changed since people joined, such as a selfie becoming a cartoon.
      for (const player of room.players) {
        if (!player.person) continue;
        const latest = ctx.people.find((p) => p.id === player.person!.id);
        // Someone removed from the family photos keeps playing under their name, as a guest.
        if (latest) Object.assign(player, { person: latest, name: latest.name });
        else player.person = null;
      }
      room.game = rules.start({ ...context(room, seen, ctx.people), now: gameNow(room) });
      room.phase = 'playing';
      return;
    }

    case 'toLobby':
      requireMaster();
      room.phase = 'lobby';
      room.game = null;
      room.clock = { behind: 0, pausedAt: null };
      return;

    case 'pause':
      requireMaster();
      requirePhase('playing');
      if (!paused) room.clock.pausedAt = Date.now();
      return;

    case 'resume':
      requireMaster();
      if (paused) room.clock = { behind: room.clock.behind + Date.now() - room.clock.pausedAt!, pausedAt: null };
      return;

    case 'end':
      requireMaster();
      room.phase = 'ended';
      room.game = null;
      return;

    case 'remove':
      requireMaster();
      room.players = room.players.filter((p) => p.id !== body.playerId);
      playersChanged();
      return;

    // A game's own game master buttons, such as skipping a round.
    case 'master':
      requireMaster();
      requirePhase('playing');
      if (paused) throw new GameError('The game is paused.');
      if (!rules.master) throw new GameError('Unknown action.', 400);
      const ended = tick(room, rules, ctx);
      if (ended) return ended;
      rules.master(room.game, body.action, ctx);
      return;

    case 'act': {
      requirePhase('playing');
      if (paused) throw new GameError('The game is paused.');
      const me = body.as ? mine.find((p) => p.id === body.as) : mine[0];
      if (!me) throw new GameError(mine.length ? "That player isn't on this device." : 'Join the game first.', 403);
      // The game may have just ended on its own deadline.
      const ended = tick(room, rules, ctx);
      if (ended) return ended;
      rules.act(room.game, me.id, body.action, ctx);
      return;
    }

    default:
      throw new GameError('Unknown action.', 400);
  }
}
