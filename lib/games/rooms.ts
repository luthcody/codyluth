import { randomHex } from './cloudflare';
import {
  AWAY_MS as SKIP_AFTER_MS,
  GameError,
  ONLINE_MS,
  RoomColumns,
  Seen,
  changeRoom as changeStored,
  createRoom as createStored,
  listRunning,
  loadRoom as loadStored,
  loadSeen,
  markOpen,
  markSeen,
  masterAway,
  randomItem,
  seenWithin,
  shuffle,
} from './kit/store';
import { summarize } from './mini/store';
import { cleanName, getPerson, listPeople } from './people';
import { recordResults } from './kit/scores';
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

export { GameError };

const KIND = 'guess-who';

/** People who share a device have the same token. */
type Player = { id: string; token: string; name: string; team: Team; person?: Person | null };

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
  /** The device of the game master: whoever started the game, unless someone took over. */
  master: string | null;
  paused: boolean;
  /** Set when the game master closes the game for good. */
  ended: boolean;
};

const MAX_PLAYERS = 40;

const nothingPending = (): Pick<Room, 'suggestions' | 'proposal' | 'refused'> => ({ suggestions: [], proposal: null, refused: null });

const isTeam = (value: unknown): value is Team => value === 'blue' || value === 'red';

/** Starts a game. Whoever does is its game master, and gets the token that proves it. */
export function createRoom(group: string) {
  return createStored(group, KIND, (code, master): Room => ({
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
    master,
    paused: false,
    ended: false,
  }));
}

/** The newest Guess Who in play. Only TVs that still have the old page open ask for this. */
export async function currentRoom(group: string) {
  const games = (await listRunning(group)).filter((game) => game.kind === KIND);
  return games.length ? games[games.length - 1].code : null;
}

/** Games saved before there were captains or a game master don't have those fields. */
function complete(saved: Partial<Room>): Room {
  const room = { captains: { blue: null, red: null }, ...nothingPending(), master: null, paused: false, ended: false, ...saved } as Room;
  fillCaptains(room);
  return room;
}

async function loadRoom(code: string) {
  const { room, version, kind, group } = await loadStored<Room>(code);
  if (kind !== KIND) throw new GameError("There's no game with that code.", 404);
  return { room: complete(room), version, group };
}

const columns = (room: Room): RoomColumns => ({
  phase: room.ended ? 'ended' : room.phase === 'lobby' || room.phase === 'over' ? room.phase : 'playing',
  paused: room.paused,
});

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

function changeRoom(code: string, change: (room: Room) => void) {
  return changeStored<Room>(
    code,
    KIND,
    (room) => {
      change(room);
      fillCaptains(room);
    },
    columns,
    complete,
  );
}

const playersOn = (room: Room, token: string | null) => (token ? room.players.filter((p) => p.token === token) : []);

/** Who a device plays as when it doesn't say: the captain if they're on it, or whoever joined on it first. */
const leadOf = (room: Room, players: Player[]): Player | undefined =>
  players.find((p) => p.team === room.turn && p.id === room.captains[p.team]) || players[0];

export async function viewRoom(code: string, token: string | null) {
  const { room, version } = await loadRoom(code);
  return view(room, version, token);
}

/**
 * Who has something to do right now: the captain asking or flipping, the teammates who
 * haven't agreed to a guess yet, or the whole team being asked. Everyone else is waiting.
 */
function needs(room: Room): string[] {
  if (room.paused || room.ended) return [];
  const captain = room.captains[room.turn];
  if (room.phase === 'answer') return membersOf(room, otherTeam(room.turn)).map((p) => p.id);
  if (room.phase === 'ask' && room.proposal) {
    const { agreed } = room.proposal;
    return membersOf(room, room.turn).flatMap((p) => (p.id === captain || agreed.includes(p.id) ? [] : [p.id]));
  }
  return (room.phase === 'ask' || room.phase === 'flip') && captain ? [captain] : [];
}

/** Who is in the game and who it needs, for the mini games. */
export async function attention(code: string) {
  const { room } = await loadRoom(code);
  const online = seenWithin(await loadSeen(room.code), ONLINE_MS);
  return { players: room.players.map(({ id, name }) => ({ id, name, online: online(id) })), needed: needs(room) };
}

async function view(room: Room, version: number, token: string | null): Promise<RoomView> {
  const mine = playersOn(room, token);
  const me = leadOf(room, mine);
  const now = Date.now();
  const seen = await loadSeen(room.code);
  if (mine.length) await markSeen(room.code, mine.map((p) => p.id), seen);
  else if (token && token === room.master) await markOpen(room.code);
  const myTurn = !!me && room.turn === me.team;
  return {
    code: room.code,
    version,
    phase: room.phase,
    wrongGuess: room.wrongGuess,
    turn: room.turn,
    winner: room.winner,
    players: room.players.map(({ id, name, team, person }) => ({
      id,
      name,
      team,
      person: person ?? null,
      online: now - (seen.get(id) || 0) < ONLINE_MS,
    })),
    mine: mine.map(({ id, name, team, person }) => ({ id, name, team, person: person ?? null })),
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
    paused: room.paused,
    ended: room.ended,
    masterName: room.players.find((p) => p.token === room.master)?.name ?? null,
    isMaster: !!token && token === room.master,
    masterAway: masterAway(room, seen),
    minis: await summarize(room.code, mine.map((p) => p.id), room.players, needs(room)),
  };
}

function deal(room: Room, family: Person[], seen: Seen) {
  for (const team of TEAMS) {
    if (!room.players.some((p) => p.team === team)) throw new GameError('Both teams need at least one player.');
  }
  const people = shuffle(family).slice(0, BOARD_SIZE);
  if (people.length < MIN_PEOPLE) throw new GameError(`Add at least ${MIN_PEOPLE} photos first.`);

  room.board = people;
  room.secrets = { blue: randomItem(people).id, red: randomItem(people).id };
  room.down = { blue: [], red: [] };
  room.log = [];
  room.winner = null;
  startTurn(room, room.firstTurn, seen);
  room.firstTurn = otherTeam(room.firstTurn); // take turns going first in rematches
}

/** The person someone is joining as, when they picked themselves in the photos instead of typing a name. */
async function personFor(code: string, personId: unknown) {
  if (!personId) return null;
  const person = await getPerson((await loadRoom(code)).group, personId);
  if (!person) throw new GameError("That person isn't in the photos any more.", 404);
  return person;
}

function requireNew(room: Room, person: Person | null) {
  if (person && room.players.some((p) => p.person?.id === person.id)) throw new GameError(`${person.name} is already in this game.`);
}

/**
 * Adds a player and returns the private token their device uses from then on.
 * The device that started the game already has one, and keeps it.
 */
export async function joinRoom(code: string, token: string | null, rawName: unknown, team: unknown, personId?: unknown) {
  const person = await personFor(code, personId);
  const name = person ? person.name : cleanName(rawName, 20);
  if (!name) throw new GameError('Type your name first.', 400);
  if (!isTeam(team)) throw new GameError('Pick a team.', 400);
  const player: Player = { id: randomHex(6), token: randomHex(24), name, team, person };
  const { room, version } = await changeRoom(code, (current) => {
    if (current.ended) throw new GameError('This game has ended.');
    if (current.players.length >= MAX_PLAYERS) throw new GameError('This game is full.');
    requireNew(current, person);
    if (token && token === current.master && !playersOn(current, token).length) player.token = token;
    current.players.push(player);
  });
  return { room: await view(room, version, player.token), token: player.token };
}

export async function act(code: string, token: string | null, action: any) {
  const family = action?.type === 'start' ? await listPeople((await loadRoom(code)).group) : [];
  const person = action?.type === 'addPlayer' ? await personFor(code, action.personId) : null;
  const seen = await loadSeen(code);
  let finished = false;
  const { room, version } = await changeRoom(code, (current) => {
    const before = current.phase;
    applyAction(current, token, action, family, seen, person);
    finished = before !== 'over' && current.phase === 'over';
  });
  // For the leaderboard: everyone plays a game, and the winning team each get a win.
  if (finished) {
    const results = room.players.map((p) => ({ playerId: p.id, points: p.team === room.winner ? 1 : 0, won: p.team === room.winner }));
    await recordResults(KIND, room.players, results);
  }
  return { room: await view(room, version, token), token };
}

function applyAction(room: Room, token: string | null, action: any, family: Person[], seen: Seen, person: Person | null) {
  if (room.ended) throw new GameError('This game has ended.');
  const mine = playersOn(room, token);
  const around = seenWithin(seen, SKIP_AFTER_MS);

  /** Takes people out of the game, handing on anything that was theirs to do. */
  const remove = (leaving: Player[]) => {
    for (const player of leaving) {
      if (room.captains[player.team] === player.id) {
        rotateCaptain(room, player.team, around);
        if (room.turn === player.team) room.proposal = null;
      }
      room.suggestions = room.suggestions.filter((s) => s.by !== player.id);
      if (room.proposal) room.proposal.agreed = room.proposal.agreed.filter((id) => id !== player.id);
      room.players = room.players.filter((p) => p !== player);
    }
  };

  // The game master helps the game along: none of this touches the board, the answers or the guesses.
  const masterActions = ['pause', 'resume', 'end', 'remove', 'skipCaptain'];
  if (masterActions.includes(action?.type)) {
    if (!token || token !== room.master) throw new GameError('Only the game master can do that.', 403);
    switch (action.type) {
      case 'pause':
        room.paused = true;
        break;
      case 'resume':
        room.paused = false;
        break;
      case 'end':
        room.ended = true;
        room.paused = false;
        break;
      case 'remove':
        remove(room.players.filter((p) => p.id === action.playerId));
        break;
      // For a captain who has wandered off: the next player on the team asks instead.
      case 'skipCaptain':
        if (room.phase !== 'ask' && room.phase !== 'flip') throw new GameError('The game has already moved on.');
        rotateCaptain(room, room.turn);
        room.suggestions = room.suggestions.filter((s) => s.by !== room.captains[room.turn]);
        room.proposal = null;
        break;
    }
    return;
  }

  if (!mine.length) throw new GameError('Join the game first.', 403);
  if (action?.type === 'claimMaster') {
    if (!masterAway(room, seen)) throw new GameError('The game master is back.');
    room.master = token;
    return;
  }
  if (room.paused && !['leave', 'addPlayer'].includes(action?.type)) throw new GameError('The game is paused.');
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
      const name = person ? person.name : cleanName(action.name, 20);
      if (!name) throw new GameError('Type their name first.', 400);
      if (room.players.length >= MAX_PLAYERS) throw new GameError('This game is full.');
      requireNew(room, person);
      room.players.push({ id: randomHex(6), token: me.token, name, team: me.team, person });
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
      remove(action.as ? [me] : mine);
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
