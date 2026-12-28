import crypto from 'crypto';
import fs from 'fs';
import { dataPath, readJson, writeFileSafely } from './storage';
import { DEFAULT_FOCUS, Focus, Person } from './types';

export const MAX_PEOPLE = 60;
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

const listFile = () => dataPath('people.json');
const photoFile = (id: string) => dataPath('photos', `${id}.jpg`);
const isId = (id: string) => /^[0-9a-f]{16}$/.test(id);

export const listPeople = () => readJson<Person[]>(listFile()) || [];
const savePeople = (people: Person[]) => writeFileSafely(listFile(), JSON.stringify(people, null, 2));

export function cleanName(value: unknown, max = 24) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function cleanFocus(value: any): Focus {
  const clamp = (n: unknown, min: number, max: number, fallback: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  return {
    x: clamp(value?.x, 0, 100, DEFAULT_FOCUS.x),
    y: clamp(value?.y, 0, 100, DEFAULT_FOCUS.y),
    zoom: clamp(value?.zoom, 1, 4, DEFAULT_FOCUS.zoom),
  };
}

export const isJpeg = (photo: Buffer) => photo.length > 3 && photo[0] === 0xff && photo[1] === 0xd8 && photo[2] === 0xff;

// These are deliberately synchronous: with no awaits between reading and saving
// the list, simultaneous uploads can't overwrite each other.
export function addPerson(name: string, photo: Buffer) {
  const people = listPeople();
  if (people.length >= MAX_PEOPLE) return null;
  const person: Person = { id: crypto.randomBytes(8).toString('hex'), name, focus: DEFAULT_FOCUS };
  writeFileSafely(photoFile(person.id), photo);
  savePeople([...people, person]);
  return person;
}

export function updatePerson(id: string, changes: { name?: unknown; focus?: unknown }) {
  const people = listPeople();
  const person = people.find((p) => p.id === id);
  if (!person) return null;
  person.name = cleanName(changes.name) || person.name;
  if (changes.focus) person.focus = cleanFocus(changes.focus);
  savePeople(people);
  return person;
}

export function removePerson(id: string) {
  const people = listPeople();
  if (!people.some((p) => p.id === id)) return false;
  savePeople(people.filter((p) => p.id !== id));
  fs.rmSync(photoFile(id), { force: true });
  return true;
}

export async function readPhoto(id: string) {
  if (!isId(id)) return null;
  return fs.promises.readFile(photoFile(id)).catch(() => null);
}
