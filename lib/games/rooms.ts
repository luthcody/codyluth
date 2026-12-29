import { db, randomHex } from './cloudflare';
import { cleanName, listPeople } from './people';
import { BOARD_SIZE, LogEntry, MIN_PEOPLE, Person, RoomView, Team, WrongGuessRule, otherTeam } from './types';

type Player = { id: string; token: string; name: string; team: Team };

type Room = {
  code: string;
  phase: RoomView['phase'];
  wrongGuess: WrongGuessRule;
  turn: Team;
  firstTurn: Team;
  winner: Team | null;
  players: Player[];
  board: Person[];
  secrets: Record<Team, string | null>;
  down: Record<Team, string[]>;
  log: LogEntry[];
};

/** A problem to show to the player, as opposed to a bug. */
export class GameError extends Error {
  constructor(message: string, public status = 409) {
    super(message);
  }
}

const ROOM_LIFETIME_MS = 24 * 60 * 60 * 1000;
const SEEN_EVERY_MS = 20 * 1000; // how often to note that a player is still here
const ONLINE_MS = 45 * 1000;
const CURRENT_MS = 2 * 60 * 60 * 1000; // how long after its last move a game can still go on the TV
const MAX_RETRIES = 10;
const MAX_ROOMS = 200;
const MAX_PLAYERS = 40;
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O: they look like numbers

const isTeam = (value: unknown): value is Team => value === 'blue' || value === 'red';

const randomInt = (max: number) => crypto.getRandomValues(new Uint32Array(1))[0] % max;
const randomItem = <T,>(items: ArrayLike<T>) => items[randomInt(items.length)];

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export async function createRoom() {
  const now = Date.now();
  const expired = now - ROOM_LIFETIME_MS;
  const [, , open] = await db().batch([
    db().prepare('DELETE FROM presence WHERE code IN (SELECT code FROM rooms WHERE updated_at < ?)').bind(expired),
    db().prepare('DELETE FROM rooms WHERE updated_at < ?').bind(expired),
    db().prepare('SELECT COUNT(*) AS count FROM rooms'),
  ]);
  if (open.results[0].count >= MAX_ROOMS) throw new GameError('Too many games are open right now. Try again later.', 503);

  for (;;) {
    const code = Array.from({ length: 4 }, () => randomItem(CODE_LETTERS)).join('');
    const room: Room = {
      code,
      phase: 'lobby',
      wrongGuess: 'turn',
      turn: 'blue',
      firstTurn: randomItem<Team>(['blue', 'red']),
      winner: null,
      players: [],
      board: [],
      secrets: { blue: null, red: null },
      down: { blue: [], red: [] },
      log: [],
    };
    const { meta } = await db()
      .prepare('INSERT INTO rooms (code, version, updated_at, state) VALUES (?, 1, ?, ?) ON CONFLICT DO NOTHING')
      .bind(code, now, JSON.stringify(room))
      .run();
    if (meta.changes) return code;
  }
}

/** The newest game in use, for the TV. A game nobody has joined yet can't take the TV from one with players. */
export async function currentRoom() {
  const row = await db()
    .prepare(
      `SELECT code FROM rooms WHERE updated_at > ?
       ORDER BY json_array_length(state, '$.players') > 0 DESC, rowid DESC LIMIT 1`
    )
    .bind(Date.now() - CURRENT_MS)
    .first<{ code: string }>();
  return row ? row.code : null;
}

async function loadRoom(code: string) {
  const row = await db()
    .prepare('SELECT version, state FROM rooms WHERE code = ?')
    .bind(code.toUpperCase())
    .first<{ version: number; state: string }>();
  if (!row) throw new GameError("There's no game with that code.", 404);
  return { room: JSON.parse(row.state) as Room, version: row.version };
}

/**
 * Applies a change to the latest copy of a game. If someone else's change was saved
 * in the meantime, it starts again from theirs, so neither is lost.
 */
async function changeRoom(code: string, change: (room: Room) => void) {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const { room, version } = await loadRoom(code);
    change(room);
    const { meta } = await db()
      .prepare('UPDATE rooms SET state = ?, version = version + 1, updated_at = ? WHERE code = ? AND version = ?')
      .bind(JSON.stringify(room), Date.now(), room.code, version)
      .run();
    if (meta.changes) return { room, version: version + 1 };
    await new Promise((resolve) => setTimeout(resolve, randomInt(40 * (attempt + 1))));
  }
  throw new GameError('Everyone tapped at once. Try that again.', 503);
}

const findPlayer = (room: Room, token: string | null) =>
  token ? room.players.find((p) => p.token === token) : undefined;

export async function viewRoom(code: string, token: string | null) {
  const { room, version } = await loadRoom(code);
  return view(room, version, token);
}

async function view(room: Room, version: number, token: string | null): Promise<RoomView> {
  const me = findPlayer(room, token);
  const now = Date.now();
  const { results } = await db()
    .prepare('SELECT player_id, seen_at FROM presence WHERE code = ?')
    .bind(room.code)
    .all<{ player_id: string; seen_at: number }>();
  const seen = new Map(results.map((row) => [row.player_id, row.seen_at]));
  if (me && now - (seen.get(me.id) || 0) > SEEN_EVERY_MS) {
    await db()
      .prepare('INSERT OR REPLACE INTO presence (code, player_id, seen_at) VALUES (?, ?, ?)')
      .bind(room.code, me.id, now)
      .run();
    seen.set(me.id, now);
  }
  return {
    code: room.code,
    version,
    phase: room.phase,
    wrongGuess: room.wrongGuess,
    turn: room.turn,
    winner: room.winner,
    players: room.players.map(({ id, name, team }) => ({
      id,
      name,
      team,
      online: now - (seen.get(id) || 0) < ONLINE_MS,
    })),
    me: me ? { id: me.id, name: me.name, team: me.team } : null,
    board: room.board,
    down: me ? room.down[me.team] : [],
    left: {
      blue: room.board.length - room.down.blue.length,
      red: room.board.length - room.down.red.length,
    },
    opponentUp: me ? room.board.length - room.down[otherTeam(me.team)].length : room.board.length,
    mySecret: me ? room.secrets[me.team] : null,
    theirSecret: me && room.phase === 'over' ? room.secrets[otherTeam(me.team)] : null,
    reveal: room.phase === 'over' ? room.secrets : null,
    log: room.log,
  };
}

function deal(room: Room, family: Person[]) {
  for (const team of ['blue', 'red'] as Team[]) {
    if (!room.players.some((p) => p.team === team)) throw new GameError('Both teams need at least one player.');
  }
  const people = shuffle(family).slice(0, BOARD_SIZE);
  if (people.length < MIN_PEOPLE) throw new GameError(`Add at least ${MIN_PEOPLE} family photos first.`);

  room.board = people;
  room.secrets = { blue: randomItem(people).id, red: randomItem(people).id };
  room.down = { blue: [], red: [] };
  room.log = [];
  room.winner = null;
  room.turn = room.firstTurn;
  room.firstTurn = otherTeam(room.firstTurn); // take turns going first in rematches
  room.phase = 'ask';
}

/** Adds a player and returns the private token their device uses from then on. */
export async function joinRoom(code: string, rawName: unknown, team: unknown) {
  const name = cleanName(rawName, 20);
  if (!name) throw new GameError('Type your name first.', 400);
  if (!isTeam(team)) throw new GameError('Pick a team.', 400);
  const player: Player = { id: randomHex(6), token: randomHex(24), name, team };
  const { room, version } = await changeRoom(code, (current) => {
    if (current.players.length >= MAX_PLAYERS) throw new GameError('This game is full.');
    current.players.push(player);
  });
  return { room: await view(room, version, player.token), token: player.token };
}

export async function act(code: string, token: string | null, action: any) {
  const family = action?.type === 'start' ? await listPeople() : [];
  const { room, version } = await changeRoom(code, (current) => applyAction(current, token, action, family));
  return { room: await view(room, version, token), token };
}

function applyAction(room: Room, token: string | null, action: any, family: Person[]) {
  const me = findPlayer(room, token);
  if (!me) throw new GameError('Join the game first.', 403);

  const requirePhase = (...phases: Room['phase'][]) => {
    if (!phases.includes(room.phase)) throw new GameError('The game has already moved on.');
  };
  const requireTurn = (team: Team) => {
    if (room.turn !== team) throw new GameError("It's not your team's turn.");
  };
  const requirePerson = () => {
    const person = room.board.find((p) => p.id === action.personId);
    if (!person) throw new GameError("That person isn't on the board.", 400);
    return person;
  };

  switch (action?.type) {
    case 'switchTeam':
      requirePhase('lobby');
      me.team = otherTeam(me.team);
      break;

    case 'setRule':
      requirePhase('lobby');
      if (action.wrongGuess !== 'turn' && action.wrongGuess !== 'game') throw new GameError('Unknown rule.', 400);
      room.wrongGuess = action.wrongGuess;
      break;

    case 'start':
      requirePhase('lobby', 'over');
      deal(room, family);
      break;

    case 'toLobby':
      requirePhase('over');
      room.phase = 'lobby';
      room.board = [];
      room.secrets = { blue: null, red: null };
      room.down = { blue: [], red: [] };
      room.log = [];
      room.winner = null;
      break;

    case 'leave':
      room.players = room.players.filter((p) => p !== me);
      break;

    case 'flip': {
      requirePhase('ask', 'answer');
      const { id } = requirePerson();
      const rest = room.down[me.team].filter((other) => other !== id);
      room.down[me.team] = action.down ? [...rest, id] : rest;
      break;
    }

    case 'ask':
      requirePhase('ask');
      requireTurn(me.team);
      room.log.push({ kind: 'question', team: me.team, by: me.name, text: cleanName(action.text, 140), answer: null });
      room.phase = 'answer';
      break;

    case 'answer': {
      requirePhase('answer');
      requireTurn(otherTeam(me.team));
      const question = room.log[room.log.length - 1];
      if (question.kind !== 'question') throw new GameError('There is no question to answer.');
      question.answer = action.yes ? 'yes' : 'no';
      room.turn = me.team;
      room.phase = 'ask';
      break;
    }

    // Undo a mis-tapped answer, as long as nothing else has happened since.
    case 'fixAnswer': {
      requirePhase('ask');
      requireTurn(me.team);
      const last = room.log[room.log.length - 1];
      if (last?.kind !== 'question') throw new GameError('There is no answer to change.');
      last.answer = action.yes ? 'yes' : 'no';
      break;
    }

    case 'guess': {
      requirePhase('ask');
      requireTurn(me.team);
      const person = requirePerson();
      const correct = room.secrets[otherTeam(me.team)] === person.id;
      room.log.push({ kind: 'guess', team: me.team, by: me.name, personName: person.name, correct });
      if (correct || room.wrongGuess === 'game') {
        room.winner = correct ? me.team : otherTeam(me.team);
        room.phase = 'over';
      } else {
        const down = room.down[me.team];
        if (!down.includes(person.id)) down.push(person.id);
        room.turn = otherTeam(me.team);
      }
      break;
    }

    default:
      throw new GameError('Unknown action.', 400);
  }
}
