// Every game's screens. To add a game, add one entry to `entries`.
// The games page, the lobby, the QR codes and the TV all come from this list.

import dynamic from 'next/dynamic';
import { GameEntry } from './kit/types';

const entries: GameEntry[] = [
  {
    kind: 'bingo',
    name: 'Family Bingo',
    blurb: 'Stamp the family faces as the TV calls them. Easy enough for the little ones.',
    accent: 'var(--hot)',
    Phone: dynamic(() => import('./bingo/phone')),
    Tv: dynamic(() => import('./bingo/tv')),
    Settings: dynamic(() => import('./bingo/settings')),
    Art: dynamic(() => import('./bingo/art')),
    masterActions: [{ type: 'next', label: 'Next face now' }],
  },
  // An example to copy. The server only offers it when GAMES_DEMO is set, so it never shows on the real site.
  {
    kind: 'demo',
    name: 'Lone Number',
    blurb: 'Pick a number nobody else picks. A tiny example game.',
    accent: 'var(--hot)',
    Phone: dynamic(() => import('./demo/phone')),
    Tv: dynamic(() => import('./demo/tv')),
    Settings: dynamic(() => import('./demo/settings')),
    Art: dynamic(() => import('./demo/art')),
    masterActions: [{ type: 'skip', label: 'Skip ahead' }],
  },
];

export const entryOf = (kind: string) => entries.find((entry) => entry.kind === kind);

/** What the games page and the TV need to know about a game, including Guess Who, which is older than the kit. */
export type GameCard = Pick<GameEntry, 'kind' | 'name' | 'blurb' | 'accent' | 'Art'>;

export const cards: GameCard[] = [
  {
    kind: 'guess-who',
    name: 'Family Guess Who',
    blurb: 'Two teams, one mystery family member each.',
    accent: 'var(--team-blue)',
    Art: dynamic(() => import('./guess-who/art')),
  },
  ...entries,
];

export const cardOf = (kind: string) => cards.find((card) => card.kind === kind);
