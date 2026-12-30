// Every game the site can run. To add one, import its rules and put them in the list.
// (Guess Who is older than this and runs on its own code in rooms.ts.)

import bingo from './bingo';
import blanks from './blanks';
import { demoMode } from './cloudflare';
import demo from './demo';
import fibs from './fibs';
import { GameDefinition } from './kit/types';
import mostLikely from './most-likely';
import sketch from './sketch';
import telephone from './telephone';

const games: GameDefinition[] = [mostLikely, fibs, sketch, bingo, telephone, blanks];

/** A tiny game for trying the kit out. Only there when GAMES_DEMO is set, so never on the real site. */
const all = () => (demoMode() ? [...games, demo] : games);

export const definitionOf = (kind: string) => all().find((game) => game.kind === kind);
export const kinds = () => ['guess-who', ...all().map((game) => game.kind)];
