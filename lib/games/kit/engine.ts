// Runs any game in the registry: joining, the game master, pausing, the clock,
// and calling the game's own rules at the right moments. See README.md here.

import { randomHex } from '../cloudflare';
import { cleanName, listPeople } from '../people';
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
  markSeen,
  masterAway,
  seat,
  seenWithin,
} from './store';
import { Ctx, GameDefinition, GameView, KitPlayer, Phase } from './types';

export { GameError, listRunning, seat } from './store';

type Player = { id: string; token: string; name: string };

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
    players: room.players.map(({ id, name }): KitPlayer => ({ id, name, online: online(id) })),
    settings: room.settings,
    people,
  };
}

export async function createGame(kind: string) {
  const rules = rulesOf(kind);
  return createRoom(kind, (code, master): Room => ({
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

/** Lets the game move on by itself once its deadline has passed. */
function tick(room: Room, rules: GameDefinition, ctx: Ctx) {
  if (room.phase !== 'playing' || room.clock.pausedAt !== null || !rules.tick) return false;
  const due = rules.due?.(room.game);
  if (due == null || due > ctx.now) return false;
  rules.tick(room.game, ctx);
  finishIfOver(room, rules);
  return true;
}

function finishIfOver(room: Room, rules: GameDefinition) {
  if (room.phase === 'playing' && rules.isOver?.(room.game)) room.phase = 'over';
}

export async function viewGame(code: string, token: string | null): Promise<GameView> {
  let { room, version } = await loadRoom<Room>(code);
  const rules = rulesOf(room.kind);
  const seen = await loadSeen(room.code);
  await markSeen(room.code, playersOn(room, token).map((p) => p.id), seen);

  const due = room.phase === 'playing' && room.clock.pausedAt === null && rules.tick ? rules.due?.(room.game) : null;
  if (due != null && due <= gameNow(room)) {
    ({ room, version } = await changeRoom<Room>(room.code, null, (latest) => tick(latest, rules, context(latest, seen)), columns));
  }
  return view(room, version, token, seen, rules);
}

function view(room: Room, version: number, token: string | null, seen: Seen, rules: GameDefinition): GameView {
  const ctx = context(room, seen);
  const mine = playersOn(room, token).map((p) => p.id);
  return {
    code: room.code,
    kind: room.kind,
    version,
    phase: room.phase,
    paused: room.clock.pausedAt !== null,
    now: ctx.now,
    players: ctx.players,
    mine,
    masterName: room.players.find((p) => p.token === room.master)?.name ?? null,
    isMaster: !!token && token === room.master,
    masterAway: masterAway(room, seen),
    settings: room.settings,
    minPlayers: rules.minPlayers,
    game: room.game && (room.phase === 'playing' || room.phase === 'over') ? rules.view(room.game, mine, ctx) : null,
  };
}

export async function actGame(code: string, givenToken: string | null, body: any) {
  // The first person to join on a device gives it its token. The device that made the game already has one.
  const token = givenToken || (body?.type === 'join' ? randomHex(24) : null);
  const people = body?.type === 'start' ? await listPeople() : [];
  const seen = await loadSeen(code);
  // Whoever sent this is here, even if their last check-in was a while ago.
  const sender = givenToken ? await seat(code, givenToken) : null;
  if (sender) await markSeen(code.toUpperCase(), sender.players, seen);
  let rules: GameDefinition | undefined;
  const { room, version } = await changeRoom<Room>(
    code,
    null,
    (current) => {
      rules = rulesOf(current.kind);
      apply(current, rules, token, body, context(current, seen, people), seen);
      finishIfOver(current, rules);
    },
    columns,
  );
  return { room: view(room, version, token, seen, rules!), token };
}

function apply(room: Room, rules: GameDefinition, token: string | null, body: any, ctx: Ctx, seen: Seen) {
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
      const name = cleanName(body.name, 20);
      if (!name) throw new GameError('Type a name first.', 400);
      if (room.players.length >= Math.min(MAX_PLAYERS, rules.maxPlayers ?? MAX_PLAYERS)) throw new GameError('This game is full.');
      room.players.push({ id: randomHex(6), token: token!, name });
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
      room.game = rules.start({ ...ctx, now: gameNow(room) });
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
      tick(room, rules, ctx);
      if (room.phase === 'playing') rules.master(room.game, body.action, ctx);
      return;

    case 'act': {
      requirePhase('playing');
      if (paused) throw new GameError('The game is paused.');
      const me = body.as ? mine.find((p) => p.id === body.as) : mine[0];
      if (!me) throw new GameError(mine.length ? "That player isn't on this device." : 'Join the game first.', 403);
      tick(room, rules, ctx);
      // The game may have just ended on its own deadline.
      if ((room.phase as Phase) !== 'playing') return;
      rules.act(room.game, me.id, body.action, ctx);
      return;
    }

    default:
      throw new GameError('Unknown action.', 400);
  }
}
