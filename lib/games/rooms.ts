import { db, randomHex } from './cloudflare';
import { cleanName, listPeople } from './people';
import {
  BOARD_SIZE,
  LogEntry,
  MIN_PEOPLE,
  Person,
  Proposal,
  RoomView,
  Suggestion,
  TEAMS,
  Team,
  WrongGuessRule,
  otherTeam,
} from './types';

/** People who share a device have the same token. */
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
  captains: Record<Team, string | null>;
  // These three belong to the team whose turn it is.
  suggestions: Suggestion[];
  proposal: Proposal | null;
  refused: RoomView['refused'];
};

/** When each player was last seen. */
type Seen = Map<string, number>;

/** A problem to show to the player, as opposed to a bug. */
export class GameError extends Error {
  constructor(message: string, public status = 409) {
    super(message);
  }
}

const ROOM_LIFETIME_MS = 24 * 60 * 60 * 1000;
const SEEN_EVERY_MS = 20 * 1000; // how often to note that a player is still here
const ONLINE_MS = 45 * 1000;
const SKIP_AFTER_MS = 3 * 60 * 1000; // a phone locked for a moment shouldn't cost anyone their go as captain
const CURRENT_MS = 2 * 60 * 60 * 1000; // how long after its last move a game can still go on the TV
const MAX_RETRIES = 10;
const MAX_ROOMS = 200;
const MAX_PLAYERS = 40;
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O: they look like numbers

const nothingPending = (): Pick<Room, 'suggestions' | 'proposal' | 'refused'> => ({ suggestions: [], proposal: null, refused: null });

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
      captains: { blue: null, red: null },
      ...nothingPending(),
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
  // Games saved before there were captains don't have these fields.
  const room: Room = { captains: { blue: null, red: null }, ...nothingPending(), ...JSON.parse(row.state) };
  fillCaptains(room);
  return { room, version: row.version };
}

const membersOf = (room: Room, team: Team) => room.players.filter((p) => p.team === team);

/** Gives a team its first captain, or a new one if theirs is no longer on it. */
function fillCaptains(room: Room) {
  for (const team of TEAMS) {
    const members = membersOf(room, team);
    if (!members.some((p) => p.id === room.captains[team])) room.captains[team] = members[0]?.id ?? null;
  }
}

/** Passes the captain's role to the next player on the team, or the next one who `suits`, if anyone does. */
function rotateCaptain(room: Room, team: Team, suits: (id: string) => boolean = () => true) {
  const ids = membersOf(room, team).map((p) => p.id);
  const at = ids.indexOf(room.captains[team] || '');
  const order = [...ids.slice(at + 1), ...ids.slice(0, at + 1)];
  room.captains[team] = order.find(suits) ?? room.captains[team];
}

const seenWithin = (seen: Seen, ms: number) => (id: string) => Date.now() - (seen.get(id) || 0) < ms;

function startTurn(room: Room, team: Team, seen: Seen) {
  room.turn = team;
  room.phase = 'ask';
  Object.assign(room, nothingPending());
  const around = seenWithin(seen, SKIP_AFTER_MS);
  if (!around(room.captains[team] || '')) rotateCaptain(room, team, around);
}

function endTurn(room: Room, seen: Seen) {
  rotateCaptain(room, room.turn);
  startTurn(room, otherTeam(room.turn), seen);
}

async function loadSeen(code: string): Promise<Seen> {
  const { results } = await db()
    .prepare('SELECT player_id, seen_at FROM presence WHERE code = ?')
    .bind(code.toUpperCase())
    .all<{ player_id: string; seen_at: number }>();
  return new Map(results.map((row) => [row.player_id, row.seen_at]));
}

/**
 * Applies a change to the latest copy of a game. If someone else's change was saved
 * in the meantime, it starts again from theirs, so neither is lost.
 */
async function changeRoom(code: string, change: (room: Room) => void) {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const { room, version } = await loadRoom(code);
    change(room);
    fillCaptains(room);
    const { meta } = await db()
      .prepare('UPDATE rooms SET state = ?, version = version + 1, updated_at = ? WHERE code = ? AND version = ?')
      .bind(JSON.stringify(room), Date.now(), room.code, version)
      .run();
    if (meta.changes) return { room, version: version + 1 };
    await new Promise((resolve) => setTimeout(resolve, randomInt(40 * (attempt + 1))));
  }
  throw new GameError('Everyone tapped at once. Try that again.', 503);
}

const playersOn = (room: Room, token: string | null) => (token ? room.players.filter((p) => p.token === token) : []);

/** Who a device plays as when it doesn't say: the captain if they're on it, or whoever joined on it first. */
const leadOf = (room: Room, players: Player[]): Player | undefined =>
  players.find((p) => p.team === room.turn && p.id === room.captains[p.team]) || players[0];

export async function viewRoom(code: string, token: string | null) {
  const { room, version } = await loadRoom(code);
  return view(room, version, token);
}

async function view(room: Room, version: number, token: string | null): Promise<RoomView> {
  const mine = playersOn(room, token);
  const me = leadOf(room, mine);
  const now = Date.now();
  const seen = await loadSeen(room.code);
  const unseen = mine.filter((p) => now - (seen.get(p.id) || 0) > SEEN_EVERY_MS);
  if (unseen.length) {
    const save = db().prepare('INSERT OR REPLACE INTO presence (code, player_id, seen_at) VALUES (?, ?, ?)');
    await db().batch(unseen.map((p) => save.bind(room.code, p.id, now)));
    unseen.forEach((p) => seen.set(p.id, now));
  }
  const myTurn = !!me && room.turn === me.team;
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
    mine: mine.map(({ id, name, team }) => ({ id, name, team })),
    me: me ? { id: me.id, name: me.name, team: me.team } : null,
    captains: room.captains,
    suggestions: myTurn ? room.suggestions : [],
    proposal: myTurn ? room.proposal : null,
    refused: myTurn ? room.refused : null,
    agreeing: !!room.proposal,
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

function deal(room: Room, family: Person[], seen: Seen) {
  for (const team of TEAMS) {
    if (!room.players.some((p) => p.team === team)) throw new GameError('Both teams need at least one player.');
  }
  const people = shuffle(family).slice(0, BOARD_SIZE);
  if (people.length < MIN_PEOPLE) throw new GameError(`Add at least ${MIN_PEOPLE} family photos first.`);

  room.board = people;
  room.secrets = { blue: randomItem(people).id, red: randomItem(people).id };
  room.down = { blue: [], red: [] };
  room.log = [];
  room.winner = null;
  startTurn(room, room.firstTurn, seen);
  room.firstTurn = otherTeam(room.firstTurn); // take turns going first in rematches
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
  const seen = await loadSeen(code);
  const { room, version } = await changeRoom(code, (current) => applyAction(current, token, action, family, seen));
  return { room: await view(room, version, token), token };
}

function applyAction(room: Room, token: string | null, action: any, family: Person[], seen: Seen) {
  const mine = playersOn(room, token);
  if (!mine.length) throw new GameError('Join the game first.', 403);
  // `as` says which of the people sharing a device this comes from.
  const me = action?.as ? mine.find((p) => p.id === action.as) : leadOf(room, mine);
  if (!me) throw new GameError("That player isn't on this device.", 403);

  const requirePhase = (...phases: Room['phase'][]) => {
    if (!phases.includes(room.phase)) throw new GameError('The game has already moved on.');
  };
  const requireTurn = (team: Team) => {
    if (room.turn !== team) throw new GameError("It's not your team's turn.");
  };
  const requireCaptain = () => {
    requireTurn(me.team);
    if (room.captains[me.team] !== me.id) throw new GameError("You're not the captain this turn.");
  };
  const online = seenWithin(seen, ONLINE_MS);

  /** Makes the proposed guess once every teammate who is around has agreed to it. */
  const guessIfAgreed = ({ personId, agreed }: Proposal) => {
    const captain = room.players.find((p) => p.id === room.captains[room.turn])!;
    // Whoever sent this is around, even if their last check-in was a while ago.
    const deciding = membersOf(room, room.turn).filter((p) => p !== captain && (mine.includes(p) || online(p.id)));
    if (!deciding.every((p) => agreed.includes(p.id))) return;

    const person = room.board.find((p) => p.id === personId)!;
    const correct = room.secrets[otherTeam(room.turn)] === personId;
    room.log.push({ kind: 'guess', team: room.turn, by: captain.name, personName: person.name, correct });
    if (correct || room.wrongGuess === 'game') {
      room.winner = correct ? room.turn : otherTeam(room.turn);
      room.phase = 'over';
      Object.assign(room, nothingPending());
      rotateCaptain(room, room.turn); // so a rematch starts with someone new
    } else {
      const down = room.down[room.turn];
      if (!down.includes(personId)) down.push(personId);
      endTurn(room, seen);
    }
  };

  const requirePerson = () => {
    const person = room.board.find((p) => p.id === action.personId);
    if (!person) throw new GameError("That person isn't on the board.", 400);
    return person;
  };

  switch (action?.type) {
    case 'switchTeam':
      requirePhase('lobby');
      for (const player of mine) player.team = otherTeam(player.team);
      break;

    // Someone without a phone joins on this one.
    case 'addPlayer': {
      const name = cleanName(action.name, 20);
      if (!name) throw new GameError('Type their name first.', 400);
      if (room.players.length >= MAX_PLAYERS) throw new GameError('This game is full.');
      room.players.push({ id: randomHex(6), token: me.token, name, team: me.team });
      break;
    }

    case 'setRule':
      requirePhase('lobby');
      if (action.wrongGuess !== 'turn' && action.wrongGuess !== 'game') throw new GameError('Unknown rule.', 400);
      room.wrongGuess = action.wrongGuess;
      break;

    case 'start':
      requirePhase('lobby', 'over');
      deal(room, family, seen);
      break;

    case 'toLobby':
      requirePhase('over');
      room.phase = 'lobby';
      room.board = [];
      room.secrets = { blue: null, red: null };
      room.down = { blue: [], red: [] };
      room.log = [];
      room.winner = null;
      Object.assign(room, nothingPending());
      break;

    // One person when `as` says who, or everyone on this device.
    case 'leave':
      for (const player of action.as ? [me] : mine) {
        if (room.captains[player.team] === player.id) {
          rotateCaptain(room, player.team, seenWithin(seen, SKIP_AFTER_MS));
          if (room.turn === player.team) room.proposal = null;
        }
        room.suggestions = room.suggestions.filter((s) => s.by !== player.id);
        room.players = room.players.filter((p) => p !== player);
      }
      break;

    case 'flip': {
      requirePhase('flip');
      requireCaptain();
      const { id } = requirePerson();
      const rest = room.down[me.team].filter((other) => other !== id);
      room.down[me.team] = action.down ? [...rest, id] : rest;
      // Suggestions the captain just followed are done with. The others stay, in case of a change of heart.
      room.suggestions = room.suggestions.filter((s) => s.personId !== id || s.down !== !!action.down);
      break;
    }

    // `down` is null to take a suggestion back.
    case 'suggest': {
      requirePhase('flip');
      requireTurn(me.team);
      if (room.captains[me.team] === me.id) throw new GameError("You're the captain, so just flip it.");
      const { id } = requirePerson();
      room.suggestions = room.suggestions.filter((s) => s.personId !== id || s.by !== me.id);
      if (typeof action.down === 'boolean') room.suggestions.push({ by: me.id, personId: id, down: action.down });
      break;
    }

    case 'lockIn':
      requirePhase('flip');
      requireCaptain();
      endTurn(room, seen);
      break;

    // For when the captain's phone has died or they've wandered off.
    case 'takeOver':
      requirePhase('ask', 'flip');
      requireTurn(me.team);
      if (online(room.captains[me.team] || '')) throw new GameError('Your captain is back.');
      room.captains[me.team] = me.id;
      room.suggestions = room.suggestions.filter((s) => s.by !== me.id);
      room.proposal = null;
      break;

    case 'ask':
      requirePhase('ask');
      requireCaptain();
      Object.assign(room, nothingPending());
      room.log.push({ kind: 'question', team: me.team, by: me.name, text: cleanName(action.text, 140), answer: null });
      room.phase = 'answer';
      break;

    case 'answer': {
      requirePhase('answer');
      requireTurn(otherTeam(me.team));
      const question = room.log[room.log.length - 1];
      if (question.kind !== 'question') throw new GameError('There is no question to answer.');
      question.answer = action.yes ? 'yes' : 'no';
      room.phase = 'flip';
      break;
    }

    // Undo a mis-tapped answer, until the other team locks in.
    case 'fixAnswer': {
      requirePhase('flip');
      requireTurn(otherTeam(me.team));
      const last = room.log[room.log.length - 1];
      if (last?.kind !== 'question') throw new GameError('There is no answer to change.');
      last.answer = action.yes ? 'yes' : 'no';
      room.suggestions = []; // they were about the wrong answer
      break;
    }

    // Sending the same person again keeps the answers so far, for when a teammate has gone away since.
    case 'guess': {
      requirePhase('ask');
      requireCaptain();
      const { id } = requirePerson();
      room.refused = null;
      if (room.proposal?.personId !== id) room.proposal = { personId: id, agreed: [] };
      guessIfAgreed(room.proposal);
      break;
    }

    case 'cancelGuess':
      requirePhase('ask');
      requireCaptain();
      room.proposal = null;
      break;

    case 'agree': {
      requirePhase('ask');
      requireTurn(me.team);
      const { id, name } = requirePerson();
      if (room.proposal?.personId !== id || room.captains[me.team] === me.id) {
        throw new GameError('The captain has changed their mind.');
      }
      if (!action.yes) {
        room.proposal = null;
        room.refused = { by: me.name, personName: name };
        break;
      }
      if (!room.proposal.agreed.includes(me.id)) room.proposal.agreed.push(me.id);
      guessIfAgreed(room.proposal);
      break;
    }

    default:
      throw new GameError('Unknown action.', 400);
  }
}
