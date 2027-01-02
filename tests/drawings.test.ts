import { beforeEach, describe, expect, it } from 'vitest';
import { forgetDrawings, nextForEasel, noteArrivals } from '../app/tv/screensaver/gallery';
import { scenes } from '../app/tv/screensaver/scenes';
import { MAX_DRAWINGS, MAX_NUMBERS, cleanStrokes } from '../lib/games/drawings';
import { addPeople, call, setUpDatabase } from './helpers';

setUpDatabase();

const line = [1, 1, 10, 10, 500, 500];
const send = (body: Record<string, unknown>, options = {}) => call('/drawings', { method: 'POST', json: { strokes: [line], ...body }, ...options });
const list = async () => (await (await call('/drawings')).json()).drawings;
const firstPerson = async () => (await (await call('/people')).json()).people[0];

describe('drawings for the TV', () => {
  it('is for the family only', async () => {
    expect((await call('/drawings', { cookie: null })).status).toBe(401);
    expect((await send({ name: 'Nobody' }, { cookie: null })).status).toBe(401);
    expect((await call('/drawings/abc', { cookie: null })).status).toBe(401);
    expect((await call('/drawings/abc', { method: 'DELETE', cookie: null })).status).toBe(401);
  });

  it('keeps a drawing with the face of whoever drew it', async () => {
    await addPeople(2);
    const person = await firstPerson();
    const response = await send({ personId: person.id, title: '  A   very good dog ' });
    expect(response.status).toBe(201);
    const { drawing } = await response.json();
    expect(drawing).toMatchObject({ name: person.name, title: 'A very good dog', by: { id: person.id } });

    expect(await list()).toEqual([drawing]);
    const lines = await call(`/drawings/${drawing.id}`);
    expect(await lines.json()).toEqual({ strokes: [line] });
    expect(lines.headers.get('cache-control')).toContain('immutable');
  });

  it('takes a guest by name, and nobody without one', async () => {
    const { drawing } = await (await send({ name: ' Aunt  Jo ' })).json();
    expect(drawing).toMatchObject({ name: 'Aunt Jo', by: null });
    expect((await send({})).status).toBe(400);
    expect((await send({ personId: 'gone' })).status).toBe(400);
  });

  it('follows a change of name, and outlives someone leaving the family photos', async () => {
    await addPeople(1);
    const person = await firstPerson();
    await send({ personId: person.id });
    await call(`/people/${person.id}`, { method: 'PATCH', json: { name: 'Renamed' } });
    expect((await list())[0]).toMatchObject({ name: 'Renamed', by: { name: 'Renamed' } });
    await call(`/people/${person.id}`, { method: 'DELETE' });
    expect((await list())[0]).toMatchObject({ name: 'Person 1', by: null });
  });

  it('refuses anything that is not a drawing', async () => {
    for (const strokes of [undefined, [], 'lines', [[1, 1, 5]], [[1, 1, 5, 5, 5]], [[6, 1, 5, 5]], [[1, 4, 5, 5]], [[1, 1, 5, 1001]], [[1, 1, 5.5, 5]], [[1, 1, -1, 5]]]) {
      expect((await send({ name: 'Jo', strokes })).status, JSON.stringify(strokes)).toBe(400);
    }
    expect(cleanStrokes([[0, 0, 0, 0]])).toBe('[[0,0,0,0]]');
    expect(cleanStrokes([[0x1ff8800, 3, 0, 0]])).toBe('[[33523712,3,0,0]]');
    const huge = [1, 1, ...Array.from({ length: MAX_NUMBERS }, () => 7)];
    expect(cleanStrokes([huge])).toBeNull();
    expect(cleanStrokes(Array.from({ length: 401 }, () => line))).toBeNull();
    expect(await list()).toEqual([]);
  });

  it('can be taken down by anyone in the family', async () => {
    const { drawing } = await (await send({ name: 'Jo' })).json();
    expect((await call(`/drawings/${drawing.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await call(`/drawings/${drawing.id}`)).status).toBe(404);
    expect((await call(`/drawings/${drawing.id}`, { method: 'DELETE' })).status).toBe(404);
    expect(await list()).toEqual([]);
  });

  it('keeps only the newest, and lists them newest first', async () => {
    const { addDrawing } = await import('../lib/games/drawings');
    for (let i = 0; i < MAX_DRAWINGS + 3; i++) await addDrawing('family', { name: `Artist ${i}` }, '', '[[1,1,1,1]]', 1000 + i);
    const all = await list();
    expect(all).toHaveLength(MAX_DRAWINGS);
    expect(all[0].name).toBe(`Artist ${MAX_DRAWINGS + 2}`);
    expect(all[all.length - 1].name).toBe('Artist 3');
  });
});

describe('drawings on the screensaver', () => {
  const art = (id: string) => ({ id, name: 'Jo', title: '', at: 1, by: null, strokes: [line] });
  const easel = scenes.find((scene) => scene.name === 'easel')!;
  beforeEach(forgetDrawings);

  it('shows a drawing that has just arrived before anything else, once', () => {
    const before = ['a', 'b'].map(art);
    noteArrivals(before);
    // What was there when the TV was switched on isn't news.
    expect(easel.breaking!({ champions: [], drawings: before })).toBe(false);

    const after = ['d', 'c', 'a', 'b'].map(art); // newest first, as the list comes
    noteArrivals(after);
    const extras = { champions: [], drawings: after };
    expect(easel.breaking!(extras)).toBe(true);
    expect(easel.due!([], extras, 0)).toBe(true);
    expect(nextForEasel(after)).toMatchObject({ work: { id: 'c' }, isNew: true });
    expect(nextForEasel(after)).toMatchObject({ work: { id: 'd' }, isNew: true });
    expect(easel.breaking!(extras)).toBe(false);
    expect(nextForEasel(after)!.isNew).toBe(false);
  });

  it('gives every drawing a turn before any has a second', () => {
    const works = ['a', 'b', 'c', 'd'].map(art);
    noteArrivals(works);
    const shown = Array.from({ length: 8 }, () => nextForEasel(works)!.work.id);
    expect(new Set(shown.slice(0, 4)).size).toBe(4);
    expect(new Set(shown.slice(4)).size).toBe(4);
  });

  it('forgets a new drawing that was taken down before it was shown', () => {
    noteArrivals([art('a')]);
    noteArrivals([art('b'), art('a')]);
    noteArrivals([art('a')]);
    expect(easel.breaking!({ champions: [], drawings: [art('a')] })).toBe(false);
    expect(nextForEasel([])).toBeNull();
  });

  it('comes round more often the more drawings there are, and plays without faces for guests', () => {
    const one = { champions: [], drawings: [art('a')] };
    const many = { champions: [], drawings: ['a', 'b', 'c', 'd', 'e'].map(art) };
    expect(easel.ready!([], { champions: [], drawings: [] })).toBe(false);
    expect(easel.due!([], one, 5)).toBe(false);
    expect(easel.due!([], one, 6)).toBe(true);
    expect(easel.due!([], many, 2)).toBe(false);
    expect(easel.due!([], many, 3)).toBe(true);
    expect(easel.cast([], one)).toEqual([]);
    const wall = scenes.find((scene) => scene.name === 'gallery')!;
    expect(wall.ready!([], one)).toBe(false);
    expect(wall.ready!([], many)).toBe(true);
  });
});
