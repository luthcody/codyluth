import { db, keepGoing } from '../cloudflare';
import { actGame } from '../kit/engine';
import { GameError, loadRoom } from '../kit/store';
import { askText } from '../openai';
import { inPlay, shortage } from './index';
import { DECKS } from './cards';
import { BLANK, Dealt, Rating, State } from './types';

/*
 * Keeps the cards fresh. The rules can't see the database, so once a round a phone asks this to
 * write down what has been dealt and to top up the piles. Cards the group has never held come
 * first, at random. Long before those run out, a small, cheap language model writes more, through the
 * shared helper that keeps spending under its limit. Only if that fails do old cards return: the ones
 * longest out of sight first, so none is back within two days unless there is truly nothing else.
 *
 * Which cards come up is left to chance: single words, short phrases and long specific jokes all go in
 * together. The one exception is a subject the group has had a lot of lately, which waits its turn.
 *
 * The cards are shared by every group, but each group has its own record of what it has seen.
 * The two ratings are separate all the way through: their cards, their records and their writers.
 */

type Kind = Dealt['kind'];
const KINDS: Kind[] = ['answer', 'prompt'];

/** Once dealt, a card stays away at least this long if there is anything else at all. */
const REST_MS = 48 * 60 * 60 * 1000;
/** A word in this many of the cards dealt in that time is worn out, and so are other cards with it. */
const WORN = 4;
/** Write more once fewer new cards than this are left for a group: about a long game with everyone playing. */
const LOW: Record<Kind, number> = { answer: 350, prompt: 70 };
/** Well below that, this many batches are written at once. */
const HURRY = 3;
const BATCH: Record<Kind, number> = { answer: 45, prompt: 25 };
const EXAMPLES: Record<Kind, number> = { answer: 120, prompt: 40 };

type Row = { key: string; text: string; dealt_at: number | null; played_at: number | null };
type Card = { text: string; /** When this group last had it, or null if it never has. */ seenAt: number | null };

const keyOf = (rating: Rating, kind: Kind, text: string) => `${rating}:${kind}:${text.toLowerCase()}`;

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Every card there is of one kind. The built-in ones are only in the table once dealt. */
async function allCards(group: string, rating: Rating, kind: Kind) {
  const { results } = await db()
    .prepare(
      `SELECT c.key, c.text, s.dealt_at, s.played_at FROM blank_cards c
       LEFT JOIN seen_texts s ON s.group_id = ? AND s.deck = 'blanks' AND s.key = c.key
       WHERE c.rating = ? AND c.kind = ?`
    )
    .bind(group, rating, kind)
    .all<Row>();
  const known = new Map(results.map((row) => [row.key, row]));
  for (const text of DECKS[rating][kind]) {
    const key = keyOf(rating, kind, text);
    if (!known.has(key)) known.set(key, { key, text, dealt_at: null, played_at: null });
  }
  return [...known.values()].map(({ text, dealt_at, played_at }): Card => ({ text, seenAt: dealt_at === null ? null : Math.max(dealt_at, played_at ?? 0) }));
}

/** Writes down which cards a group has been dealt and played. Doing it twice changes nothing. */
export async function record(group: string, rating: Rating, dealt: Dealt[], now = Date.now()) {
  if (!dealt.length) return;
  const rows = dealt.map(({ kind, text, played }) => ({ key: keyOf(rating, kind, text), kind, text, played: played ? now : null }));
  await db().batch([
    db()
      .prepare(
        `INSERT OR IGNORE INTO blank_cards (key, rating, kind, text, source)
         SELECT json_extract(value, '$.key'), ?1, json_extract(value, '$.kind'), json_extract(value, '$.text'), 'built-in' FROM json_each(?2)`
      )
      .bind(rating, JSON.stringify(rows)),
    db()
      .prepare(
        `INSERT INTO seen_texts (group_id, deck, key, dealt_at, played_at)
         SELECT ?1, 'blanks', json_extract(value, '$.key'), ?2, json_extract(value, '$.played') FROM json_each(?3) WHERE true
         ON CONFLICT (group_id, deck, key) DO UPDATE SET dealt_at = excluded.dealt_at, played_at = COALESCE(excluded.played_at, played_at)`
      )
      .bind(group, now, JSON.stringify(rows)),
  ]);
}

/** The words that keep turning up in some cards, most often first. */
function worn(cards: Card[], times: number) {
  const counts = new Map<string, number>();
  for (const card of cards) for (const word of gist(card.text)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts].filter(([, count]) => count >= times).sort((a, b) => b[1] - a[1]).map(([word]) => word);
}

/** The next `count` cards for a group's game, leaving out the ones it already has, and how many good new ones remain. */
export async function pickCards(group: string, rating: Rating, kind: Kind, count: number, not: Set<string> = new Set(), now = Date.now()) {
  const all = await allCards(group, rating, kind);
  const recent = all.filter((card) => card.seenAt !== null && card.seenAt > now - REST_MS);
  const tired = new Set(kind === 'answer' ? worn(recent, WORN) : []);
  const unseen = shuffle(all.filter((card) => card.seenAt === null && !not.has(card.text)));
  const isTired = (card: Card) => [...gist(card.text)].some((word) => tired.has(word));
  const fresh = unseen.filter((card) => !isTired(card));
  const old = all.filter((card) => card.seenAt !== null && !not.has(card.text)).sort((a, b) => a.seenAt! - b.seenAt!);
  return {
    cards: [...fresh, ...unseen.filter(isTired), ...old].slice(0, count).map((card) => card.text),
    freshLeft: Math.max(0, fresh.length - count),
  };
}

// ---- writing more

const GRAMMAR: Record<Kind, string> = {
  answer: `Each card is something that can fill the blank in a sentence like "I opened the door and found ___." or "Nothing ruins a party like ___.":
- a noun phrase or something somebody does, as a verb ending in -ing, never a whole sentence
- starting in lower case unless it starts with a name or I, with no full stop
Make it a real jumble, as if ten different people wrote them, in no particular order and in roughly equal parts:
- single words, plain and blunt ("gravy", "elbows", "chaos")
- two or three words, faintly embarrassing or oddly specific ("a mullet", "bad breath", "my left foot")
- things people do ("clapping when the airplane lands", "yodeling")
- everyday situations and small disasters ("the last slice of pizza", "a nap that got out of hand")
- longer ones, up to 11 words, with a twist at the end
Most should be things from real life. Have only a few creatures behaving like people or objects wearing clothes, because the game has plenty of those.`,
  prompt: `Each card is a sentence with a blank, written as ${BLANK}, or a short question ending in a question mark:
- the blank must work with ANY noun phrase or -ing phrase, because players fill it from cards they already hold, so never write "to ${BLANK}", "a ${BLANK}" or "the ${BLANK}"
- most have exactly one blank; about one in six have two
- about a third are very short and plain, under 6 words ("I blame ___.")
- the rest are under 16 words, set up like a joke that is waiting for its punchline, and ending in punctuation`,
};

const TONE: Record<Rating, string> = {
  g: `It is played by small children and grandparents in the same room. Be silly and a little absurd: food, everyday life, household mishaps, animals, embarrassing but harmless moments. Nothing about romance, bodies beyond a burp or a fart, alcohol, drugs, weapons, crime, illness, death, politics or religion, and nothing that mocks a kind of person. No brands, no real people, no film, book or game characters.`,
  adult: `It is played only by adults who asked for the rude version. Be bawdy, sweary and shameless about sex, dating, drinking, hangovers, bodies, work and bad decisions. Any card can end up beside any other, so these are never allowed: children, teenagers, school or anyone's relatives; sex without consent; animals and sex; jokes aimed at a race, religion, nationality, disability, sexuality or gender; real people; first names; suicide, massacres or other real tragedies. Crude, never cruel.`,
};

/** A few of these go with each request, so that a small model doesn't keep writing the same jokes. */
const THEMES: Record<Rating, string[]> = {
  g: 'the kitchen,farm animals,sea creatures,birds,insects,pirates,wizards,outer space,robots,dinosaurs,sports day,camping,snow,the beach,birthday parties,the dentist,the supermarket,musical instruments,hats and socks,breakfast,desserts,vegetables,the garden,road trips,airplanes,knights and castles,ghosts,monsters under the bed,bath time,bedtime,neighbors,pets behaving badly,inventions that go wrong,dancing,furniture,weather,the circus,museums,libraries,superheroes,lost property,cardboard boxes,trains,mysteries,laundry'.split(','),
  adult: 'first dates,dating apps,exes,hangovers,cocktails,wine,the office,video calls,weddings,divorce,hotels,airports,road trips,the gym,yoga,massages,doctors,hair removal,underwear,bad tattoos,karaoke,Las Vegas,house parties,roommates,neighbors,landlords,online shopping,late-night food,bathrooms,aging bodies,midlife crises,money,taxes,therapy,strip clubs,bedroom gadgets,awkward foreplay,noises,smells,camping,cruises,funerals,small talk,text messages,lies,middle-aged friends'.split(','),
};

const SCHEMA = {
  type: 'object',
  properties: { cards: { type: 'array', items: { type: 'string' } } },
  required: ['cards'],
  additionalProperties: false,
};

/** Words that don't belong on a card, whatever the model was told. */
const UNWELCOME: Record<Rating, RegExp> = {
  g: /\b(sex\w*|kiss\w*|naked|nude|boobs?|penis|butt|ass|damn|hell|crap|drunk|beer|wine|vodka|whiskey|booze|drugs?|smok\w+|vap\w+|die[sd]?|dying|dead|death|kill\w*|murder\w*|blood\w*|jail|prison|fat|ugly|stupid|dumb|idiot|hate|divorce|god|jesus|church|trump|biden|guns?|knife|weapons?|bombs?)\b/i,
  adult:
    /\b(kids?|child\w*|bab(y|ies)|toddlers?|infants?|teen\w*|minors?|underage|school\w*|students?|pupils?|kindergarten|daycare|boys?|girls?|sons?|daughters?|brothers?|sisters?|siblings?|step\w+|moms?|mum|mommy|mothers?|dads?|daddy|fathers?|uncles?|aunts?|cousins?|nieces?|nephews?|grand\w+|rap(e|ed|es|ist|ing)|molest\w*|incest\w*|roofie\w*|bestiality|nazis?|hitler|holocaust|slaves?|slavery|lynch\w*|suicid\w*|shooting|terroris\w+|retard\w*|jews?|jewish|muslims?|blacks|asians?|mexicans?|gays?|trans\w*|trump|biden)\b/i,
};

export const welcome = (rating: Rating, text: string) => !UNWELCOME[rating].test(text);

const SMALL = new Set('a an the of in on at to for with and or but my your his her its their our who that is was are be it from by as this i you we no not very one'.split(' '));

/** The words that make a card what it is, roughly without their endings. */
const gist = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .replace(/['’]s\b/g, '')
      .split(/[^a-z0-9]+/)
      .filter((word) => word && !SMALL.has(word))
      .map((word) => (word.length > 4 ? word.replace(/(ing|es|ed|s)$/, '') : word))
  );

/** Whether two cards are near enough the same joke: most of the words of the shorter are in the other. */
export function alike(a: Set<string>, b: Set<string>) {
  const shorter = Math.min(a.size, b.size);
  if (!shorter) return false;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shorter === 1 ? shared === 1 && a.size === b.size : shared / shorter >= 0.7;
}

/** Tidies what the model wrote, and throws out anything odd, unwelcome or too like a card there already is. */
export function usable(rating: Rating, kind: Kind, written: unknown, existing: string[]) {
  const gists = existing.map(gist);
  const kept: string[] = [];
  for (const raw of Array.isArray(written) ? written : []) {
    if (typeof raw !== 'string') continue;
    let text = raw.replace(/\s+/g, ' ').replace(/_{2,}/g, BLANK).trim();
    if (kind === 'answer') text = text.replace(/\.+$/, '');
    if (!/^[\w"“'‘#$][\w "“”'‘’,.!?:;#$%&()-]*$/.test(text) || !welcome(rating, text)) continue;
    const words = text.split(' ').length;
    const blanks = text.split(BLANK).length - 1;
    if (kind === 'answer') {
      if (blanks || words > 11 || text.length < 2 || text.length > 65) continue;
    } else {
      if (blanks > 2 || (!blanks && !text.endsWith('?')) || words < 2 || words > 20 || text.length > 120) continue;
      if (/\b(a|an|to) ___/i.test(text) || !/[.?!"”]$/.test(text)) continue;
    }
    const mine = gist(text);
    if (!mine.size || gists.some((other) => alike(mine, other))) continue;
    gists.push(mine);
    kept.push(text);
  }
  return kept;
}

/** Has a batch of new cards written and kept for every group. Returns how many were added. */
export async function writeMore(group: string, rating: Rating, kind: Kind) {
  const existing = (await allCards(group, rating, kind)).map(({ text }) => text);
  const stale = worn(existing.map((text) => ({ text, seenAt: null })), Math.max(6, existing.length / 40))
    .filter((word) => word.length > 3)
    .slice(0, 40);
  const reply = await askText<{ cards: string[] }>({
    instructions: `You write cards for a party game in which players finish a sentence with the funniest card in their hand.\n\n${TONE[rating]}\n\nWrite ${BATCH[kind]} new ${kind} cards. ${GRAMMAR[kind]}\n\nWrite original jokes. Don't use cards from any published game. Make every card different in subject and wording from the others and from the examples.`,
    input: `Work in these subjects among others: ${shuffle(THEMES[rating]).slice(0, 8).join(', ')}.\n\n${kind === 'answer' && stale.length ? `The game has far too many cards with these words, so don't use them: ${stale.join(', ')}.\n\n` : ''}Some cards the game already has:\n${shuffle(existing)
      .slice(0, EXAMPLES[kind])
      .map((text) => `- ${text}`)
      .join('\n')}`,
    schema: SCHEMA,
    maxTokens: 1200,
  });
  const fresh = usable(rating, kind, reply?.cards, existing);
  if (!fresh.length) return 0;
  await db().batch(
    fresh.map((text) =>
      db().prepare(`INSERT OR IGNORE INTO blank_cards (key, rating, kind, text, source) VALUES (?, ?, ?, ?, 'ai')`).bind(keyOf(rating, kind, text), rating, kind, text)
    )
  );
  return fresh.length;
}

// ---- a game asking

type Room = { kind?: string; phase: string; players: { id: string; token: string }[]; game: State | null };

/**
 * Writes down what a game has dealt and tops up its piles. Any player's phone can ask, and only
 * one at a time gets anywhere. The cards themselves never go through the phone.
 */
export async function restock(code: string, token: string | null) {
  const { room, kind, group } = await loadRoom<Room>(code);
  const player = token ? room.players.find((p) => p.token === token) : null;
  if (kind !== 'blanks' || !player || !room.game) throw new GameError('Join the game first.', 403);
  if (room.phase === 'over') return record(group, room.game.rating, room.game.log);

  const { key } = room.game;
  const act = (action: Record<string, unknown>) => actGame(code, token, { type: 'act', as: player.id, action: { ...action, key } });
  await act({ type: 'fetching' }); // refused if there's nothing to do, or someone else is on it
  const { room: latest } = await loadRoom<Room>(code);
  const game = latest.game!;
  await record(group, game.rating, game.log);

  const short = shortage(game, latest.players.length);
  const used = inPlay(game);
  const low: Kind[] = [];
  const picked: Record<Kind, string[]> = { prompt: [], answer: [] };
  for (const kind of KINDS) {
    if (!short[kind]) continue;
    const { cards, freshLeft } = await pickCards(group, game.rating, kind, short[kind], used);
    picked[kind] = cards;
    if (freshLeft < LOW[kind]) low.push(...Array<Kind>(freshLeft < LOW[kind] / 2 ? HURRY : 1).fill(kind));
  }
  await act({ type: 'fetched', logged: game.log.length, prompts: picked.prompt, answers: picked.answer });
  // Writing takes a few seconds, so it's for later rounds and later games.
  for (const kind of low) void keepGoing(writeMore(group, game.rating, kind)).catch(() => undefined);
}
