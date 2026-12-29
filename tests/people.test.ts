import { describe, expect, it } from 'vitest';
import { addPeople, call, database, jpeg, setUpDatabase } from './helpers';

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

  it('refuses files that are not JPEGs or are over 1.5 MB', async () => {
    expect((await add('Ann', 'hello')).status).toBe(400);
    const big = new Uint8Array(1.5 * 1024 * 1024 + 1);
    big.set(jpeg());
    expect((await add('Ann', big)).status).toBe(413);
    expect(await list()).toEqual([]);
  });

  it('accepts a photo of exactly 1.5 MB', async () => {
    const largest = new Uint8Array(1.5 * 1024 * 1024);
    largest.set(jpeg());
    expect((await add('Ann', largest)).status).toBe(201);
  });

  it('stops at 60 people', async () => {
    await database.batch(
      Array.from({ length: 59 }, (_, i) =>
        database.prepare("INSERT INTO people (id, name, focus, photo) VALUES (?, 'A', '{}', x'00')").bind(`p${i}`)
      )
    );
    expect((await add('Sixtieth')).status).toBe(201);
    expect((await add('One too many')).status).toBe(409);
  });
});

describe('editing people', () => {
  it('changes the name and the crop separately', async () => {
    await addPeople(1);
    const [{ id }] = await list();
    await edit(id, { name: 'Grandma' });
    await edit(id, { focus: { x: 10, y: 20, zoom: 2 } });
    expect(await list()).toEqual([{ id, name: 'Grandma', focus: { x: 10, y: 20, zoom: 2 } }]);
  });

  it('keeps the crop inside the photo, and ignores a blank name', async () => {
    await addPeople(1);
    const [{ id }] = await list();
    await edit(id, { name: '  ', focus: { x: -5, y: 500, zoom: 'big' } });
    expect(await list()).toEqual([{ id, name: 'Person 1', focus: { x: 0, y: 100, zoom: 1 } }]);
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
