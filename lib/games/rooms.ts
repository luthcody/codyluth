import crypto from 'crypto';
import fs from 'fs';
import { cleanName, listPeople } from './people';
import { dataPath, readJson, writeFileSafely } from './storage';
import { BOARD_SIZE, LogEntry, MIN_PEOPLE, Person, RoomView, Team, WrongGuessRule, otherTeam } from './types';

type Player = { id: string; token: string; name: string; team: Team };

type Room = {
  code: string;
  version: number;
  updatedAt: number;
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
const ONLINE_MS = 10 * 1000;
const MAX_ROOMS = 200;
const MAX_PLAYERS = 40;
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O: they look like numbers

// Next bundles each API route separately, so shared state has to hang off globalThis.
const globals = globalThis as unknown as {
  guessWho?: { rooms: Map<string, Room>; lastSeen: Map<string, number>; saving: Map<string, NodeJS.Timeout> };
};
const store = (globals.guessWho ??= { rooms: loadRooms(), lastSeen: new Map(), saving: new Map() });

const roomFile = (code: string) => dataPath('rooms', `${code}.json`);
const isTeam = (value: unknown): value is Team => value === 'blue' || value === 'red';

function loadRooms() {
  const rooms = new Map<string, Room>();
  let files: string[] = [];
  try {
    files = fs.readdirSync(dataPath('rooms')).filter((file) => file.endsWith('.json'));
  } catch {
    return rooms; // nothing saved yet
  }
  for (const file of files) {
    try {
      const room = readJson<Room>(dataPath('rooms', file));
      if (room) rooms.set(room.code, room);
    } catch (error) {
      console.error(`Skipping unreadable game ${file}`, error);
    }
  }
  return rooms;
}

/** Games run from memory; the saved copy only lets them survive a restart. */
function changed(room: Room) {
  room.version += 1;
  room.updatedAt = Date.now();
  if (store.saving.has(room.code)) return;
  store.saving.set(
    room.code,
    setTimeout(() => {
      store.saving.delete(room.code);
      try {
        if (store.rooms.has(room.code)) writeFileSafely(roomFile(room.code), JSON.stringify(room));
      } catch (error) {
        console.error('Could not save game', error);
      }
    }, 500)
  );
}

function removeExpired() {
  const now = Date.now();
  store.rooms.forEach((room, code) => {
    if (now - room.updatedAt < ROOM_LIFETIME_MS) return;
    store.rooms.delete(code);
    room.players.forEach((p) => store.lastSeen.delete(p.id));
    fs.rmSync(roomFile(code), { force: true });
  });
}

const randomItem = <T,>(items: ArrayLike<T>) => items[crypto.randomInt(items.length)];

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createRoom() {
  removeExpired();
  if (store.rooms.size >= MAX_ROOMS) throw new GameError('Too many games are open right now. Try again later.', 503);

  let code: string;
  do {
    code = Array.from({ length: 4 }, () => randomItem(CODE_LETTERS)).join('');
  } while (store.rooms.has(code));

  const room: Room = {
    code,
    version: 0,
    updatedAt: Date.now(),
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
  store.rooms.set(code, room);
  changed(room);
  return code;
}

function getRoom(code: string) {
  const room = store.rooms.get(code.toUpperCase());
  if (!room) throw new GameError("There's no game with that code.", 404);
  return room;
}

function findPlayer(room: Room, token: string | null) {
  const player = token ? room.players.find((p) => p.token === token) : undefined;
  if (player) store.lastSeen.set(player.id, Date.now());
  return player;
}

export function viewRoom(code: string, token: string | null): RoomView {
  const room = getRoom(code);
  const me = findPlayer(room, token);
  const now = Date.now();
  return {
    code: room.code,
    version: room.version,
    phase: room.phase,
    wrongGuess: room.wrongGuess,
    turn: room.turn,
    winner: room.winner,
    players: room.players.map(({ id, name, team }) => ({
      id,
      name,
      team,
      online: now - (store.lastSeen.get(id) || 0) < ONLINE_MS,
    })),
    me: me ? { id: me.id, name: me.name, team: me.team } : null,
    board: room.board,
    down: me ? room.down[me.team] : [],
    opponentUp: me ? room.board.length - room.down[otherTeam(me.team)].length : room.board.length,
    mySecret: me ? room.secrets[me.team] : null,
    theirSecret: me && room.phase === 'over' ? room.secrets[otherTeam(me.team)] : null,
    log: room.log,
  };
}

function deal(room: Room) {
  for (const team of ['blue', 'red'] as Team[]) {
    if (!room.players.some((p) => p.team === team)) throw new GameError('Both teams need at least one player.');
  }
  const people = shuffle(listPeople()).slice(0, BOARD_SIZE);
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
export function joinRoom(code: string, rawName: unknown, team: unknown) {
  const room = getRoom(code);
  const name = cleanName(rawName, 20);
  if (!name) throw new GameError('Type your name first.', 400);
  if (!isTeam(team)) throw new GameError('Pick a team.', 400);
  if (room.players.length >= MAX_PLAYERS) throw new GameError('This game is full.');
  const player: Player = {
    id: crypto.randomBytes(6).toString('hex'),
    token: crypto.randomBytes(24).toString('hex'),
    name,
    team,
  };
  room.players.push(player);
  store.lastSeen.set(player.id, Date.now());
  changed(room);
  return player.token;
}

export function act(code: string, token: string | null, action: any) {
  const room = getRoom(code);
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
      deal(room);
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
      store.lastSeen.delete(me.id);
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
  changed(room);
}
