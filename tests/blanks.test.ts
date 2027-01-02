import { afterEach, describe, expect, it, vi } from 'vitest';
import game, { inPlay, shortage } from '../lib/games/blanks';
import { DECKS } from '../lib/games/blanks/cards';
import { pickCards, record, usable, welcome, writeMore } from '../lib/games/blanks/fresh';
import { HAND, Rating, State, allFlippedAt, blanksIn, sentence } from '../lib/games/blanks/types';
import type { Ctx } from '../lib/games/kit/types';
import { call, database, env, setUpDatabase } from './helpers';

const RATINGS: Rating[] = ['g', 'adult'];

/** A table of people and a clock, for playing the rules directly. */
function table(names = ['ann', 'bob', 'cy', 'dee'], settings = {}) {
  const ctx: Ctx = {
    now: 1000,
    players: names.map((id) => ({ id, name: id.toUpperCase(), online: true })),
    settings: { ...game.defaultSettings, ...settings },
    people: [],
  };
  const state = game.start(ctx);
  const wait = (ms: number) => {
    ctx.now += ms;
    if (state.deadline !== null && ctx.now >= state.deadline) game.tick!(state, ctx);
  };
  wait(5000);
  const act = (id: string, action: unknown) => game.act(state, id, action, ctx);
  const playCard = (id: string) => act(id, { type: 'play', cards: state.hands[id].slice(0, blanksIn(state.prompt!)) });
  const others = () => ctx.players.map((p) => p.id).filter((id) => id !== state.judge);
  /** Everyone plays, and the judge picks `winner`'s card, or anyone's. */
  const round = (winner?: string) => {
    others().forEach(playCard);
    wait(allFlippedAt(state.entries.length));
    act(state.judge!, { type: 'pick', entry: (state.entries.find((e) => e.by === winner) || state.entries[0]).id });
  };
  const see = (...ids: string[]) => game.view(state, ids, ctx);
  return { ctx, state, wait, act, playCard, others, round, see };
}

describe('the cards', () => {
  it.each(RATINGS)('%s: every card is different, fits, and suits its rating', (rating) => {
    const { prompt, answer } = DECKS[rating];
    expect(prompt.length).toBeGreaterThan(90);
    expect(answer.length).toBeGreaterThan(250);
    for (const deck of [prompt, answer]) expect(new Set(deck.map((text) => text.toLowerCase())).size).toBe(deck.length);
    for (const text of prompt) expect(text, text).toMatch(/___|\?$/);
    for (const text of answer) expect(text, text).not.toMatch(/___|\.$|^\s|\s$/);
    expect(answer.filter((text) => text.length > 65)).toEqual([]);
    // Every length is well represented: a word or two, a phrase, and a longer joke.
    const words = answer.map((text) => text.split(' ').length);
    for (const [from, to] of [[1, 1], [2, 3], [4, 6], [7, 11]]) expect(words.filter((n) => n >= from && n <= to).length, `${from} to ${to} words`).toBeGreaterThan(35);
    expect([...prompt, ...answer].filter((text) => rating === 'adult' && !welcome(rating, text))).toEqual([]);
  });

  it('the decks share nothing', () => {
    const g = new Set([...DECKS.g.prompt, ...DECKS.g.answer]);
    expect([...DECKS.adult.prompt, ...DECKS.adult.answer].filter((text) => g.has(text))).toEqual([]);
  });

  it('fills blanks in as sentences', () => {
    expect(sentence('Beware of ___.', ['a goose'])).toBe('Beware of a goose.');
    expect(sentence("What's that smell?", ['a goose'])).toBe("What's that smell? A goose");
    expect(sentence('Step one: ___. Step two: ___.', ['a goose', 'gravy'])).toBe('Step one: a goose. Step two: gravy.');
    expect(blanksIn('I traded ___ for ___.')).toBe(2);
  });
});

describe('a round', () => {
  it('deals everyone a full hand of different cards, and starts for everyone by default', () => {
    const { state } = table();
    expect(state.rating).toBe('g');
    const cards = Object.values(state.hands).flat();
    expect(cards).toHaveLength(4 * HAND);
    expect(new Set(cards).size).toBe(cards.length);
    expect(cards.every((text) => DECKS.g.answer.includes(text))).toBe(true);
    expect(table(undefined, { rating: 'adult' }).state.hands.ann.every((text) => DECKS.adult.answer.includes(text))).toBe(true);
  });

  it('keeps hands and whose card is whose secret until the judge has chosen', () => {
    const { state, see, others, playCard, wait, act } = table();
    expect(see().mine).toEqual([]);
    expect(see('ann').mine.map((m) => m.id)).toEqual(['ann']);
    expect(JSON.stringify(see('ann'))).not.toContain(state.hands.bob[0]);
    expect(JSON.stringify(see('ann'))).not.toContain(state.key);
    others().slice(0, 2).forEach(playCard);
    expect(see().entries).toEqual([]);
    playCard(others()[2]);
    expect(state.phase).toBe('judge');
    expect(see().entries).toHaveLength(3);
    expect(see().entries.every((entry) => entry.by === null)).toBe(true);
    expect(() => act(state.judge!, { type: 'pick', entry: state.entries[0].id })).toThrow(/turned over/);
    wait(allFlippedAt(3));
    expect(() => act(others()[0], { type: 'pick', entry: state.entries[0].id })).toThrow(/judge/);
    act(state.judge!, { type: 'pick', entry: state.entries[1].id });
    expect(see().entries.every((entry) => entry.by)).toBe(true);
    expect(state.scores[state.entries[1].by]).toBe(1);
  });

  it('refuses the judge, a second card, someone else’s card and the wrong number', () => {
    const { state, act, playCard, others } = table();
    const [a, b] = others();
    state.prompt = 'I like ___.';
    expect(() => playCard(state.judge!)).toThrow(/judging/);
    expect(() => act(a, { type: 'play', cards: [state.hands[b][0]] })).toThrow(/hand/);
    expect(() => act(a, { type: 'play', cards: state.hands[a].slice(0, 2) })).toThrow(/Pick/);
    playCard(a);
    expect(() => playCard(a)).toThrow(/already/);
    state.prompt = 'I like ___ and ___.';
    expect(() => act(b, { type: 'play', cards: [state.hands[b][0], state.hands[b][0]] })).toThrow(/Pick 2/);
    act(b, { type: 'play', cards: state.hands[b].slice(0, 2) });
  });

  it('lets each player write one card of their own a game', () => {
    const { state, act, others, see, wait } = table();
    const [a, b, c] = others();
    state.prompt = 'I like ___.';
    act(a, { type: 'play', own: '  my   own ___ joke ' });
    expect(state.entries[0].cards).toEqual(['my own _ joke']);
    expect(state.hands[a]).toHaveLength(HAND);
    expect(see(a).mine[0].canWrite).toBe(false);
    act(b, { type: 'play', cards: [state.hands[b][0]] });
    act(c, { type: 'play', cards: [state.hands[c][0]] });
    expect(state.log.some((dealt) => dealt.text === 'my own _ joke')).toBe(false);
    wait(200_000);
    state.prompt = 'I like ___.';
    if (state.judge === a) return;
    expect(() => act(a, { type: 'play', own: 'another' })).toThrow(/already used/);
  });

  it('lets everyone write every round, both blanks too, when the lobby says so', () => {
    const { state, act, others, see, wait } = table(undefined, { writeIns: 'every' });
    for (let i = 0; i < 3; i++) {
      state.prompt = 'I like ___.';
      for (const id of others()) act(id, { type: 'play', own: `joke ${id}` });
      expect(see('ann').mine[0].canWrite).toBe(true);
      wait(200_000);
      wait(200_000);
    }
    state.prompt = 'I like ___ and ___.';
    const [a] = others();
    expect(() => act(a, { type: 'play', own: ['gravy', ' '] })).toThrow(/Write 2/);
    act(a, { type: 'play', own: ['gravy', 'elbows'] });
    expect(state.entries[0].cards).toEqual(['gravy', 'elbows']);
    expect(state.hands[a]).toHaveLength(HAND);
  });

  it('hands out blank cards at random, each good for one answer', () => {
    const { state, ctx, act, others, see, wait } = table(undefined, { writeIns: 'random' });
    let handedOut = 0;
    let written = 0;
    for (let i = 0; i < 60; i++) {
      state.prompt = i % 2 ? 'I like ___.' : 'I like ___ and ___.';
      const own = i % 2 ? 'gravy' : ['gravy', 'elbows'];
      const [a, b] = others();
      handedOut += state.blanks.length;
      for (const id of [a, b]) {
        const holding = state.blanks.includes(id);
        expect(see(id).mine[0].canWrite).toBe(holding);
        if (!holding) {
          expect(() => act(id, { type: 'play', own })).toThrow(/blank card/);
          act(id, { type: 'play', cards: state.hands[id].slice(0, blanksIn(state.prompt!)) });
          continue;
        }
        act(id, { type: 'play', own });
        written++;
        expect(see(id).mine[0].canWrite).toBe(false);
        expect(state.hands[id]).toHaveLength(HAND);
        if (id === a) {
          // The round is called off: the blank card comes back, and nobody gets an extra one.
          const held = [...state.blanks, id].sort();
          game.master!(state, { type: 'reprompt' }, ctx);
          expect([...state.blanks].sort()).toEqual(held);
          break;
        }
      }
      if (!state.entries.length) act(others()[0], { type: 'play', cards: state.hands[others()[0]].slice(0, blanksIn(state.prompt!)) });
      wait(200_000);
      wait(200_000);
    }
    expect(handedOut).toBeGreaterThan(0);
    expect(written).toBeGreaterThan(0);
  });

  it('understands lobbies and games from before there were three choices', () => {
    const { state, act, others } = table();
    const old = (writeIns: unknown) => game.cleanSettings!({ writeIns }, { ...game.defaultSettings!, writeIns: writeIns as never }).writeIns;
    expect([old(true), old(false), old(undefined)]).toEqual(['every', 'once', 'once']);
    state.writeIns = true as never;
    state.prompt = 'I like ___.';
    state.wrote = [others()[0]];
    act(others()[0], { type: 'play', own: 'gravy' });
  });

  it('lets each player replace their whole hand once, if the lobby says so', () => {
    const off = table();
    expect(off.see('ann').mine[0].canSwap).toBe(false);
    expect(() => off.act(off.others()[0], { type: 'swap' })).toThrow(/doesn't allow/);
    const { state, act, others, see, playCard } = table(undefined, { swaps: true });
    const [a, b] = others();
    const before = state.hands[a];
    expect(() => act(state.judge!, { type: 'swap' })).toThrow(/judging/);
    act(a, { type: 'swap' });
    expect(new Set([...before, ...state.hands[a]]).size).toBe(HAND * 2);
    expect(see(a).mine[0].canSwap).toBe(false);
    expect(see(b).mine[0].canSwap).toBe(true);
    expect(() => act(a, { type: 'swap' })).toThrow(/already replaced/);
    playCard(b);
    expect(() => act(b, { type: 'swap' })).toThrow(/already down/);
  });

  it('keeps enough cards ready for everyone to replace their hand at once', () => {
    expect(shortage(table(undefined, { swaps: true }).state, 14).answer - shortage(table().state, 14).answer).toBe(14 * HAND);
  });

  it('gives a missed turn to judge back, and lets nobody judge twice before everyone has once', () => {
    const { state, ctx, wait, playCard, others } = table(['ann', 'bob', 'cy', 'dee', 'eve']);
    const next = () => {
      const was = state.round;
      playCard(others()[0]);
      while (state.round === was) wait(200_000);
      return state.judge!;
    };
    // Whoever is next has a sleeping phone, just as the round is dealt.
    const first = state.judge!;
    const ids = ctx.players.map((p) => p.id);
    const sleepy = ids[(ids.indexOf(first) + 1) % 5];
    const phone = ctx.players.find((p) => p.id === sleepy)!;
    phone.online = false;
    const second = next();
    expect(second).not.toBe(sleepy);
    phone.online = true;
    expect(next()).toBe(sleepy);
    expect(new Set([first, second, sleepy, next(), next()]).size).toBe(5);
    expect(next()).toBe(first);
  });

  it('passes the judge on, tops hands up, and ends at the target', () => {
    const { state, round, wait, ctx } = table(undefined, { target: 3 });
    const judges: string[] = [];
    while (state.phase !== 'over') {
      judges.push(state.judge!);
      expect(Object.values(state.hands).every((hand) => hand.length === HAND)).toBe(true);
      round(state.judge === 'ann' ? 'bob' : 'ann');
      wait(20_000);
    }
    expect(new Set(judges.slice(0, 4)).size).toBe(Math.min(4, judges.length));
    expect(state.scores.ann).toBe(3);
    expect(game.isOver!(state)).toBe(true);
    expect(game.results!(state, ctx).find((r) => r.playerId === 'ann')).toEqual({ playerId: 'ann', points: 3, won: true });
    expect(state.history).toHaveLength(state.round);
  });

  it('waits for a first card, then goes on without the slow ones', () => {
    const { state, wait, playCard, others } = table();
    wait(75_000);
    expect([state.phase, state.deadline]).toEqual(['play', null]);
    playCard(others()[0]);
    wait(25_000);
    expect(state.phase).toBe('judge');
    wait(200_000); // the judge has gone to make tea
    expect([state.phase, state.round, state.scores]).toEqual(['play', 2, {}]);
  });

  it('copes with people leaving, joining and going quiet', () => {
    const { state, ctx, playCard, others, wait } = table();
    const [a, b, c] = others();
    playCard(a);
    // The judge leaves: cards go back, and the round is dealt again without counting.
    ctx.players = ctx.players.filter((p) => p.id !== state.judge);
    game.playersChanged!(state, ctx);
    expect([state.phase, state.round, state.entries]).toEqual(['play', 1, []]);
    expect(state.hands[a]).toHaveLength(HAND);
    expect([a, b, c]).toContain(state.judge);
    ctx.players = [...ctx.players, { id: 'eve', name: 'EVE', online: true }];
    game.playersChanged!(state, ctx);
    expect(state.hands.eve).toHaveLength(HAND);
    ctx.players.find((p) => p.id === 'eve')!.online = false;
    others().filter((id) => id !== 'eve').forEach(playCard);
    expect(state.phase).toBe('judge');
    ctx.players = ctx.players.filter((p) => p.id === state.judge || p.id === 'eve');
    game.playersChanged!(state, ctx);
    expect(state.phase).toBe('play');
    wait(1);
  });

  it('gives the game master nothing that scores', () => {
    const { state, ctx, playCard, others, wait } = table();
    const judge = state.judge;
    const prompt = state.prompt;
    playCard(others()[0]);
    game.master!(state, { type: 'reprompt' }, ctx);
    expect([state.judge, state.round, state.entries]).toEqual([judge, 1, []]);
    expect(state.prompt).not.toBe(prompt);
    playCard(others()[0]);
    game.master!(state, { type: 'skip' }, ctx);
    expect(state.phase).toBe('judge');
    wait(1);
    game.master!(state, { type: 'skip' }, ctx);
    expect([state.phase, state.scores]).toEqual(['play', {}]);
  });

  it('only takes sensible settings', () => {
    const clean = (raw: unknown) => game.cleanSettings!(raw, game.defaultSettings!);
    expect(clean({ rating: 'adult', target: 7, seconds: 45, writeIns: 'every', swaps: true })).toEqual({ rating: 'adult', target: 7, seconds: 45, writeIns: 'every', swaps: true });
    expect(clean({ rating: 'x', target: 1000, seconds: 0, writeIns: 'sometimes' })).toEqual(game.defaultSettings);
    expect(clean(null)).toEqual(game.defaultSettings);
  });
});

describe('fresh cards', () => {
  setUpDatabase();
  afterEach(() => vi.restoreAllMocks());

  const reply = (cards: unknown) => ({
    status: 'completed',
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ cards }) }] }],
    usage: { input_tokens: 900, output_tokens: 400 },
  });

  const HOUR = 60 * 60 * 1000;
  const dealt = (texts: string[], played = false) => texts.map((text) => ({ kind: 'answer' as const, text, played }));

  it('deals cards a group has never had first, then the ones longest out of sight', async () => {
    const all = DECKS.g.answer.length;
    const now = 1000 * HOUR;
    const first = (await pickCards('family', 'g', 'answer', 40, new Set(), now)).cards;
    await record('family', 'g', dealt(first), now - 60 * HOUR);
    const { cards, freshLeft } = await pickCards('family', 'g', 'answer', all - 40, new Set(), now);
    expect(freshLeft).toBe(0);
    expect(cards.filter((text) => first.includes(text))).toEqual([]);
    // The rest have all been dealt an hour ago. What's two days old comes back, and nothing newer until that runs out.
    await record('family', 'g', dealt(cards, true), now - HOUR);
    await record('family', 'g', dealt(first.slice(0, 5)), now - 2 * HOUR);
    const again = (await pickCards('family', 'g', 'answer', 41, new Set(), now)).cards;
    expect(new Set(again.slice(0, 35))).toEqual(new Set(first.slice(5)));
    expect(new Set(again.slice(35, 40))).toEqual(new Set(first.slice(0, 5)));
    // There is still something to play with, and the other deck hasn't been touched.
    expect(again).toHaveLength(41);
    expect((await pickCards('family', 'adult', 'answer', 1)).freshLeft).toBe(DECKS.adult.answer.length - 1);
  });

  it('keeps a separate record for each group, of the same cards', async () => {
    await record('family', 'g', dealt(DECKS.g.answer, true));
    expect((await pickCards('family', 'g', 'answer', 1)).freshLeft).toBe(0);
    expect((await pickCards('friends', 'g', 'answer', 1)).freshLeft).toBe(DECKS.g.answer.length - 1);
  });

  it('holds back a subject the group has had a lot of lately', async () => {
    const add = (text: string) => database.prepare(`INSERT INTO blank_cards (key, rating, kind, text, source) VALUES (?, 'g', 'answer', ?, 'ai')`).bind(`g:answer:${text}`, text).run();
    for (const text of ['a quokka on a bus', 'a quokka with a plan', 'quokka soup', 'the last quokka', 'a quokka at the bank']) await add(text);
    await record('family', 'g', dealt(['a quokka on a bus', 'a quokka with a plan', 'quokka soup', 'the last quokka']));
    const { cards, freshLeft } = await pickCards('family', 'g', 'answer', DECKS.g.answer.length + 1);
    expect(cards.at(-1)).toBe('a quokka at the bank');
    expect(freshLeft).toBe(0);
    // Two days later it's as good as any other.
    expect((await pickCards('family', 'g', 'answer', 1, new Set(), Date.now() + 49 * HOUR)).freshLeft).toBe(DECKS.g.answer.length);
  });

  it('keeps only cards that fit, suit the rating and are not nearly the same as another', () => {
    const existing = ['a goose with a grudge', 'burnt popcorn'];
    expect(
      usable('g', 'answer', ['marmalade', 'A goose with a big grudge', 'burnt popcorn.', 'a tipsy llama drinking wine', 'a moth in a cardigan.', 'moths in cardigans', 'see ___', 7, 'http://x.test/<b>'], existing)
    ).toEqual(['marmalade', 'a moth in a cardigan']);
    expect(usable('adult', 'answer', ['a hangover in a hat', 'sexting a teenager', "my mom's vibrator"], existing)).toEqual(['a hangover in a hat']);
    expect(usable('g', 'prompt', ['The moon is made of _____.', 'I want to ___.', 'Look, a ___!', 'No blank here.', 'Who let the frogs in?', '___ and ___ and ___.'], [])).toEqual([
      'The moon is made of ___.',
      'Who let the frogs in?',
    ]);
    expect(usable('g', 'answer', 'nonsense', [])).toEqual([]);
  });

  it('has more written, for one rating only', async () => {
    expect(await writeMore('family', 'g', 'answer')).toBe(0); // no key: nothing is asked for
    env.OPENAI_API_KEY = 'made-up';
    const asked = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(reply(['a moth in a cardigan', 'burnt popcorn'])));
    expect(await writeMore('family', 'g', 'answer')).toBe(1);
    const sent = JSON.parse(String(asked.mock.calls[0][1]!.body));
    expect(sent.instructions).toContain('small children');
    expect(sent.input.length).toBeLessThan(6000);
    expect((await pickCards('family', 'g', 'answer', 1000)).cards).toContain('a moth in a cardigan');
    expect((await pickCards('family', 'adult', 'answer', 1000)).cards).not.toContain('a moth in a cardigan');
  });

  it('writes more once a group has few new cards left, and sooner when it is nearly out', async () => {
    env.OPENAI_API_KEY = 'made-up';
    const asked = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(reply([])));
    const { code, token } = await (await call('/play', { method: 'POST', json: { kind: 'blanks' } })).json();
    for (const name of ['Ann', 'Bob', 'Cy']) await call(`/play/${code}`, { method: 'POST', player: token, json: { type: 'join', name } });
    await call(`/play/${code}`, { method: 'POST', player: token, json: { type: 'start' } });
    const answers = () => asked.mock.calls.filter(([, init]) => String(init!.body).includes('new answer cards')).length;
    await record('friends', 'g', dealt(DECKS.g.answer));
    await call(`/blanks/${code}/cards`, { method: 'POST', player: token });
    expect(answers()).toBe(0); // it's another group that is running out
    await record('family', 'g', dealt(DECKS.g.answer));
    await database.prepare("UPDATE rooms SET state = json_set(state, '$.game.answers', json('[]')), version = version + 1 WHERE code = ?").bind(code).run();
    await call(`/blanks/${code}/cards`, { method: 'POST', player: token });
    await vi.waitFor(() => expect(answers()).toBe(3));
  });

  it("carries on when OpenAI can't be reached", async () => {
    env.OPENAI_API_KEY = 'made-up';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ error: 'no' }, { status: 500 }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await writeMore('family', 'adult', 'prompt')).toBe(0);
  });

  it('three games in a row never deal the same card twice', async () => {
    const send = async (code: string, token: string | null, json: Record<string, unknown>) => (await call(`/play/${code}`, { method: 'POST', player: token, json })).json();
    const stateOf = async (code: string) =>
      JSON.parse((await database.prepare('SELECT state FROM rooms WHERE code = ?').bind(code).first<{ state: string }>())!.state).game as State;
    const edit = (code: string, path: string, value: unknown) =>
      database.prepare(`UPDATE rooms SET state = json_set(state, '${path}', json(?)), version = version + 1 WHERE code = ?`).bind(JSON.stringify(value), code).run();
    const fetchCards = (code: string, token: string | null) => call(`/blanks/${code}/cards`, { method: 'POST', player: token });
    const seen: string[] = [];

    for (let g = 0; g < 3; g++) {
      const { code, token } = await (await call('/play', { method: 'POST', json: { kind: 'blanks' } })).json();
      for (const name of ['Ann', 'Bob', 'Cy']) await send(code, token, { type: 'join', name });
      await send(code, token, { type: 'start' });
      expect((await stateOf(code)).answers).toEqual([]);
      expect((await fetchCards(code, token)).status).toBe(200);
      const stocked = await stateOf(code);
      expect(stocked.answers.length).toBeGreaterThanOrEqual(3 * HAND);
      expect(stocked.prompts).toHaveLength(8);

      // Somebody else's phone, or a made-up key, gets nowhere.
      await fetchCards(code, 'someone-else');
      expect((await send(code, token, { type: 'act', action: { type: 'fetched', key: 'x', prompts: ['bad'], answers: [], logged: 0 } })).error).toBeTruthy();
      expect(await stateOf(code)).toEqual(stocked);

      await edit(code, '$.game.deadline', 0);
      const { room } = await (await call(`/play/${code}`, { player: token })).json();
      expect(room.game.phase).toBe('play');
      expect(JSON.stringify(room)).not.toContain(stocked.key);
      const playing = await stateOf(code);
      seen.push(playing.prompt!, ...Object.values(playing.hands).flat());
      await fetchCards(code, token);
      const after = await stateOf(code);
      expect(after.log).toEqual([]);
      expect(after.fetching).toBeNull();
      expect(inPlay(after).size).toBe(after.answers.length + after.prompts.length + 3 * HAND + 1);
      await send(code, token, { type: 'end' });
    }
    expect(seen).toHaveLength(3 * (3 * HAND + 1));
    expect(new Set(seen).size).toBe(seen.length);
  });
});
