import { describe, expect, it, vi } from 'vitest';
import { addPeople, call, database, env, jpeg, setUpDatabase } from './helpers';

setUpDatabase();

const list = async () => (await (await call('/people')).json()).people;
const add = (name: string, body: BodyInit = jpeg()) => call(`/people?name=${encodeURIComponent(name)}`, { method: 'POST', body });
const edit = (id: string, json: unknown) => call(`/people/${id}`, { method: 'PATCH', json });

describe('adding people', () => {
  it('keeps the photo exactly as it was sent, and lists people in the order added', async () => {
    const { person } = await (await add('Ann', jpeg(0, 1, 127, 128, 255))).json();
    await add('Ben');
    expect((await list()).map((p: any) => p.name)).toEqual(['Ann', 'Ben']);

    const photo = await call(`/people/${person.id}/photo`);
    expect(photo.headers.get('content-type')).toBe('image/jpeg');
    expect(photo.headers.get('cache-control')).toContain('private');
    expect([...new Uint8Array(await photo.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 0, 1, 127, 128, 255]);
  });

  it('tidies names', async () => {
    expect((await (await add('  Aunt \n  Sue ')).json()).person.name).toBe('Aunt Sue');
    expect((await (await add('x'.repeat(50))).json()).person.name).toBe('x'.repeat(24));
    expect((await (await add('')).json()).person.name).toBe('New person');
  });

  it('refuses files that are not JPEGs or are over 950 KB', async () => {
    expect((await add('Ann', 'hello')).status).toBe(400);
    const big = new Uint8Array(950 * 1000 + 1);
    big.set(jpeg());
    expect((await add('Ann', big)).status).toBe(413);
    expect(await list()).toEqual([]);
  });

  it('accepts a photo of exactly 950 KB', async () => {
    const largest = new Uint8Array(950 * 1000);
    largest.set(jpeg());
    expect((await add('Ann', largest)).status).toBe(201);
  });

  it('stops at 200 people', async () => {
    await database.batch(
      Array.from({ length: 199 }, (_, i) =>
        database.prepare("INSERT INTO people (id, name, focus, photo) VALUES (?, 'A', '{}', x'00')").bind(`p${i}`)
      )
    );
    expect((await add('Last one')).status).toBe(201);
    expect((await add('One too many')).status).toBe(409);
  });
});

describe('editing people', () => {
  it('changes the name and the crop separately', async () => {
    await addPeople(1);
    const [{ id }] = await list();
    await edit(id, { name: 'Grandma' });
    await edit(id, { focus: { x: 10, y: 20, zoom: 2 } });
    expect(await list()).toMatchObject([{ id, name: 'Grandma', focus: { x: 10, y: 20, zoom: 2 } }]);
  });

  it('keeps the crop inside the photo, and ignores a blank name', async () => {
    await addPeople(1);
    const [{ id }] = await list();
    await edit(id, { name: '  ', focus: { x: -5, y: 500, zoom: 'big' } });
    expect(await list()).toMatchObject([{ id, name: 'Person 1', focus: { x: 0, y: 100, zoom: 1 } }]);
  });

  it('removes a person and their photo', async () => {
    await addPeople(2);
    const [{ id }] = await list();
    expect((await call(`/people/${id}`, { method: 'DELETE' })).status).toBe(200);
    expect(await list()).toHaveLength(1);
    expect((await call(`/people/${id}/photo`)).status).toBe(404);
    expect((await call(`/people/${id}`, { method: 'DELETE' })).status).toBe(404);
    expect((await edit(id, { name: 'Ghost' })).status).toBe(404);
  });
});

// These never reach OpenAI: fetch is replaced with a stand-in.
describe('cartoons', () => {
  const draw = (id: string) => call(`/people/${id}/cartoon`, { method: 'POST' });
  const picture = async (id: string) => [...new Uint8Array(await (await call(`/people/${id}/photo`)).arrayBuffer())];
  const answer = (body: unknown, status = 200) =>
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(body, { status }));
  const drawing = { data: [{ b64_json: Buffer.from(jpeg(9)).toString('base64') }], usage: { input_tokens: 1000, output_tokens: 2000 } };
  const spent = () => database.prepare('SELECT count, cost FROM openai_usage').first<{ count: number; cost: number }>();

  async function onePerson() {
    env.OPENAI_API_KEY = 'made-up';
    await addPeople(1);
    return (await list())[0].id as string;
  }

  it('replaces the photo, records the real price, and can go back', async () => {
    const id = await onePerson();
    const openAi = answer(drawing);
    expect((await (await draw(id)).json()).person).toMatchObject({ cartoon: 'done', hasOriginal: true, version: 2 });
    expect(openAi).toHaveBeenCalledTimes(1);
    expect(await picture(id)).toEqual([...jpeg(9)]);
    expect(await spent()).toEqual({ count: 1, cost: 1000 * 8 + 2000 * 30 });
    expect((await call(`/people/${id}/cartoon`, { method: 'DELETE' })).status).toBe(200);
    expect(await picture(id)).toEqual([...jpeg(1)]);
  });

  it('keeps the photo and charges nothing when OpenAI refuses', async () => {
    const id = await onePerson();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answer({ error: { code: 'moderation_blocked' } }, 400);
    expect((await draw(id)).status).toBe(422);
    expect((await list())[0].cartoon).toBe('failed');
    expect(await picture(id)).toEqual([...jpeg(1)]);
    expect(await spent()).toEqual({ count: 0, cost: 0 });
  });

  it('stops asking OpenAI once the day or month limit is reached', async () => {
    const id = await onePerson();
    const openAi = answer(drawing);
    const today = new Date().toISOString().slice(0, 10);
    const use = (count: number, cost: number) =>
      database.prepare('INSERT OR REPLACE INTO openai_usage VALUES (?, ?, ?, ?)').bind(today, 'cartoon', count, cost).run();
    await use(50, 0);
    expect((await draw(id)).status).toBe(503);
    await use(1, 19_950_000);
    expect((await draw(id)).status).toBe(503);
    expect(openAi).not.toHaveBeenCalled();
  });

  it('tells every screen while a picture is being drawn, and when it has changed', async () => {
    const id = await onePerson();
    const changes = async () => (await (await call('/people/changes')).json()).people;
    expect(await changes()).toEqual([[id, 1, true]]); // waiting its turn
    let duringDrawing;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      duringDrawing = await changes();
      return Response.json(drawing);
    });
    await draw(id);
    expect(duringDrawing).toEqual([[id, 1, true]]);
    expect(await changes()).toEqual([[id, 2, false]]);
    await call(`/people/${id}/cartoon`, { method: 'DELETE' });
    expect(await changes()).toEqual([[id, 3, false]]);
    expect((await call('/people/changes', { cookie: null })).status).toBe(401);
  });

  it("doesn't say a photo is being drawn when drawing is off or has failed", async () => {
    const id = await onePerson();
    const drawingNow = async () => (await (await call('/people/changes')).json()).people[0][2];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answer({ error: { code: 'insufficient_quota' } }, 429);
    await draw(id);
    expect(await drawingNow()).toBe(false);
    answer({ error: { code: 'moderation_blocked' } }, 400);
    await draw(id);
    expect(await drawingNow()).toBe(false);
    delete env.OPENAI_API_KEY;
    await addPeople(1);
    expect((await (await call('/people/changes')).json()).people.map((p: any) => p[2])).toEqual([false, false]);
  });

  it('only lets a picture be stored for long under its current version', async () => {
    const id = await onePerson();
    const stored = async (query: string) => (await call(`/people/${id}/photo${query}`)).headers.get('cache-control');
    expect(await stored('?v=1')).toContain('immutable');
    expect(await stored('?v=2')).toContain('no-cache');
    expect(await stored('')).toContain('no-cache');
  });

  it('needs a key', async () => {
    const id = await onePerson();
    delete env.OPENAI_API_KEY;
    expect((await draw(id)).status).toBe(503);
  });
});

describe('adding by link', () => {
  const add = (url: unknown) => call('/people/link', { method: 'POST', json: { url } });

  it('refuses addresses that are not ordinary websites, without visiting them', async () => {
    const visit = vi.spyOn(globalThis, 'fetch');
    for (const url of ['http://127.0.0.1/a.jpg', 'http://0x7f.1/', 'http://[::1]/', 'http://localhost/', 'ftp://example.com/', 'https://a.internal/', 'https://example.com:8080/']) {
      expect((await add(url)).status, url).toBe(422);
    }
    expect((await add('')).status).toBe(400);
    expect(visit).not.toHaveBeenCalled();
  });

  it('refuses a website name that leads to a private address', async () => {
    const visit = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ Answer: [{ type: 1, data: '10.0.0.5' }] }));
    expect((await add('https://example.com/a.jpg')).status).toBe(422);
    expect(visit.mock.calls.every(([url]) => String(url).startsWith('https://dns.google/'))).toBe(true);
  });
});
