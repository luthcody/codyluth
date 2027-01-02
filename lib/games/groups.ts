// Groups of people who play together. A device is always in one group at a time: the one whose QR
// code it scanned last. Everything it asks for is looked up within that group.

import { db, randomHex } from './cloudflare';
import { GameError } from './kit/store';
import { cleanName } from './people';

export type Group = { id: string; name: string };

const MAX_GROUPS = 20;
export const MAX_GROUP_NAME = 24;

export async function listGroups() {
  return (await db().prepare('SELECT id, name FROM game_groups ORDER BY created_at, id').all<Group>()).results;
}

/** Adds a group, or renames the one with this id. */
export async function saveGroup(rawName: unknown, id: string | null = null) {
  const name = cleanName(rawName, MAX_GROUP_NAME);
  if (!name) throw new GameError('Type a name for the group first.', 400);
  const groups = await listGroups();
  if (groups.some((group) => group.id !== id && group.name.toLowerCase() === name.toLowerCase())) {
    throw new GameError(`There's already a group called ${name}.`);
  }
  if (id) {
    const { meta } = await db().prepare('UPDATE game_groups SET name = ? WHERE id = ?').bind(name, id).run();
    if (!meta.changes) throw new GameError("There's no group like that.", 404);
    return id;
  }
  if (groups.length >= MAX_GROUPS) throw new GameError(`You can have up to ${MAX_GROUPS} groups.`);
  const made = randomHex(6);
  await db().prepare('INSERT INTO game_groups (id, name, created_at) VALUES (?, ?, ?)').bind(made, name, Date.now()).run();
  return made;
}
