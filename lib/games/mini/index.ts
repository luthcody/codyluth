// Challenges and mini games: asking, answering, playing, and stepping away from them.

import { randomHex } from '../cloudflare';
import { attention as kitAttention } from '../kit/engine';
import { GameError, randomInt, seat as seatOf } from '../kit/store';
import { KitPlayer } from '../kit/types';
import { listPeople } from '../people';
import { attention as guessWhoAttention } from '../rooms';
import { Person } from '../types';
import boxes from './boxes';
import four from './four';
import { enterLounge } from './lounge';
import race from './race';
import rps from './rps';
import ttt from './ttt';
import { Duel, addDuel, changeDuel, listDuels, loadDuel, removeDuel, tallyOf } from './store';
import { Away, LOUNGE, MiniInfo, MiniKind, MiniRules, MiniView, Seat } from './types';

const RULES: Record<MiniKind, MiniRules> = { rps, ttt, four, boxes, race };
const isKind = (kind: unknown): kind is MiniKind => typeof kind === 'string' && Object.hasOwn(RULES, kind);

/** Who is in the family game, and who it needs right now. */
export type Attention = { players: Pick<KitPlayer, 'id' | 'name' | 'online'>[]; needed: string[]; playing?: string[] };

/** The people on the asking phone. Everything here starts by checking they're in the family game. */
async function enter(group: string, rawCode: string, token: string | null) {
  const code = rawCode.toUpperCase();
  if (code === LOUNGE) {
    const lounge = await enterLounge(group, token);
    if (!lounge.mine.length) throw new GameError("Pick who's on this phone first.", 403);
    return { ...lounge, group } as { group: string; code: string; mine: string[]; room: Attention };
  }
  const seat = await seatOf(code, token);
  if (!seat?.players.length) throw new GameError('Join the game first.', 403);
  if (seat.phase === 'ended') throw new GameError('This game has ended.');
  const room: Attention = await (seat.kind === 'guess-who' ? guessWhoAttention(code) : kitAttention(code));
  return { group, code, mine: seat.players, room };
}

type Entered = Awaited<ReturnType<typeof enter>>;

const seatsOn = (info: MiniInfo, mine: string[]) => ([0, 1] as Seat[]).filter((seat) => mine.includes(info.players[seat]));

function requireSeat(info: MiniInfo, mine: string[]) {
  if (!seatsOn(info, mine).length) throw new GameError("That's someone else's mini game.", 403);
}

async function view({ code, mine, room }: Entered, duel: Duel): Promise<MiniView> {
  const { info, game } = duel;
  const away: Record<string, Away> = {};
  for (const id of info.players) {
    const player = room.players.find((p) => p.id === id);
    if (!player?.online && !mine.includes(id)) away[id] = room.playing?.includes(id) ? 'playing' : 'offline';
    // Someone may also choose to play on while they're needed.
    else if (info.closed.includes(id)) away[id] = room.needed.includes(id) ? 'needed' : 'closed';
  }
  return {
    info,
    game: game && RULES[info.kind].view(game, seatsOn(info, mine)),
    away,
    needed: mine.some((id) => room.needed.includes(id)),
    tally: info.stage === 'over' ? await tallyOf(code, info.players) : null,
  };
}

/** Keeps whose move it is, and the result, up to date with the mini game's own rules. */
function settle({ info, game }: Duel) {
  const rules = RULES[info.kind];
  const winner = rules.winner(game);
  info.waiting = winner === null ? rules.waitingOn(game).map((seat) => info.players[seat]) : [];
  if (winner === null) return;
  info.stage = 'over';
  info.winner = winner === 'tie' ? 'tie' : info.players[winner];
}

function begin(duel: Duel, people: Person[], mine: string[]) {
  duel.game = RULES[duel.info.kind].start(randomInt(2) as Seat, people);
  duel.info.stage = 'playing';
  // Until their phones say they have it open.
  duel.info.closed = duel.info.players.filter((id) => !mine.includes(id));
  settle(duel);
}

const peopleFor = (group: string, kind: MiniKind) => (kind === 'race' ? listPeople(group) : Promise.resolve([]));

/** Refuses when either player is in the middle of another mini game. */
function requireFree(duels: MiniInfo[], { mine, room }: Entered, players: string[]) {
  for (const id of players) {
    if (!duels.some((duel) => duel.stage === 'playing' && duel.players.includes(id))) continue;
    const name = room.players.find((p) => p.id === id)?.name || 'They';
    throw new GameError(mine.includes(id) ? `${name}, finish the mini game you're in first.` : `${name} is in another mini game. Try again in a bit.`);
  }
}

async function challenge(entered: Entered, body: any) {
  const { code, mine, room } = entered;
  const { as, to, kind } = body;
  if (!mine.includes(as)) throw new GameError("That player isn't on this device.", 403);
  if (!isKind(kind)) throw new GameError("There's no mini game like that.", 400);
  if (as === to || !room.players.some((p) => p.id === to)) throw new GameError('Pick someone to challenge.');
  // Someone who has left the family game can't hold up whoever they were playing.
  const duels = (await listDuels(code)).filter((duel) => duel.players.every((id) => room.players.some((p) => p.id === id)));
  requireFree(duels, entered, [as, to]);

  // They had the same idea: that's a yes.
  const same = duels.find((duel) => duel.stage === 'asked' && duel.kind === kind && duel.players[0] === to && duel.players[1] === as);
  if (same) return accept(entered, same.id);

  // One challenge at a time, so asking someone else takes back the last one.
  for (const old of duels) if (old.players[0] === as && (old.stage === 'asked' || old.stage === 'declined')) await removeDuel(code, old);
  const duel: Duel = {
    info: { id: randomHex(8), kind, players: [as, to], stage: 'asked', version: 1, waiting: [to], closed: [], dismissed: [], winner: null, quitBy: null },
    game: null,
  };
  // Two people sharing a phone don't need to ask each other through it.
  if (mine.includes(to)) begin(duel, await peopleFor(entered.group, kind), mine);
  await addDuel(code, duel);
  return duel;
}

async function accept(entered: Entered, id: unknown) {
  const { code, mine } = entered;
  const { info } = await loadDuel(code, id);
  requireFree(await listDuels(code), entered, info.players);
  const people = await peopleFor(entered.group, info.kind);
  return changeDuel(code, id, (duel) => {
    if (duel.info.stage !== 'asked') throw new GameError('That challenge is no longer open.');
    if (!mine.includes(duel.info.players[1])) throw new GameError("That challenge isn't for you.", 403);
    begin(duel, people, mine);
  });
}

export async function viewMini(group: string, rawCode: string, token: string | null, id: string | null) {
  const entered = await enter(group, rawCode, token);
  const duel = await loadDuel(entered.code, id);
  requireSeat(duel.info, entered.mine);
  return view(entered, duel);
}

export async function actMini(group: string, rawCode: string, token: string | null, body: any): Promise<MiniView | null> {
  const entered = await enter(group, rawCode, token);
  const { code, mine } = entered;
  const id = body?.id;
  const change = async (edit: (duel: Duel) => void | false) =>
    view(
      entered,
      await changeDuel(code, id, (duel) => {
        requireSeat(duel.info, mine);
        return edit(duel);
      }),
    );
  /** Adds this phone's players to one of the lists, or takes them out. False when that changes nothing. */
  const mark = (info: MiniInfo, list: 'closed' | 'dismissed', on: boolean) => {
    const own = info.players.filter((player) => mine.includes(player));
    if (own.every((player) => info[list].includes(player) === on)) return false;
    info[list] = [...info[list].filter((player) => !own.includes(player)), ...(on ? own : [])];
  };

  switch (body?.type) {
    case 'challenge':
      return view(entered, await challenge(entered, body));
    case 'accept':
      return view(entered, await accept(entered, id));

    case 'decline':
      return change(({ info }) => {
        if (info.stage !== 'asked' || !mine.includes(info.players[1])) return false;
        info.stage = 'declined';
        info.waiting = [];
      });

    case 'play':
      return change((duel) => {
        const { info } = duel;
        if (info.stage !== 'playing') throw new GameError('That mini game is over.');
        const seat = seatsOn(info, mine).find((one) => info.players[one] === body.as);
        if (seat === undefined) throw new GameError("That player isn't on this device.", 403);
        RULES[info.kind].play(duel.game, seat, body.move);
        settle(duel);
      });

    // This phone has it on the screen, or has put it away for the family game.
    case 'open':
    case 'close':
      return change(({ info }) => (info.stage === 'playing' ? mark(info, 'closed', body.type === 'close') : false));

    case 'quit':
      return change(({ info }) => {
        if (info.stage !== 'playing') return false;
        info.stage = 'over';
        info.waiting = [];
        info.quitBy = info.players.find((player) => mine.includes(player)) || null;
        mark(info, 'dismissed', true);
        if (info.dismissed.length === 2) info.stage = 'done';
      });

    // Puts away a result or a "not now", or takes back a challenge.
    case 'dismiss': {
      const { info } = await loadDuel(code, id);
      requireSeat(info, mine);
      if (info.stage === 'asked' || info.stage === 'declined') {
        if (mine.includes(info.players[0])) await removeDuel(code, info);
        return null;
      }
      return change((duel) => {
        if (duel.info.stage !== 'over' || mark(duel.info, 'dismissed', true) === false) return false;
        if (duel.info.dismissed.length === 2) duel.info.stage = 'done';
      });
    }

    default:
      throw new GameError('Unknown action.', 400);
  }
}
