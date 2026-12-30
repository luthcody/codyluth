// Every game's screens. To add a game, add one entry to `entries`.
// The games page, the lobby, the QR codes and the TV all come from this list.

import dynamic from 'next/dynamic';
import { GameEntry } from './kit/types';

const entries: GameEntry[] = [
  {
    kind: 'most-likely',
    name: "Who's Most Likely To",
    blurb: 'The TV asks, everyone votes in secret, and somebody gets crowned.',
    accent: '#ffcf3d',
    Phone: dynamic(() => import('./most-likely/phone')),
    Tv: dynamic(() => import('./most-likely/tv')),
    Settings: dynamic(() => import('./most-likely/settings')),
    Art: dynamic(() => import('./most-likely/art')),
    masterActions: [
      { type: 'count', label: 'Count the votes now' },
      { type: 'next', label: 'Next question' },
      { type: 'skip', label: 'Skip this question' },
    ],
  },
  {
    kind: 'fibs',
    name: 'Family Fibs',
    blurb: 'Everyone invents an answer about one of you. Spot the real one.',
    accent: 'var(--hot)',
    Phone: dynamic(() => import('./fibs/phone')),
    Tv: dynamic(() => import('./fibs/tv')),
    Settings: dynamic(() => import('./fibs/settings')),
    Art: dynamic(() => import('./fibs/art')),
    masterActions: [{ type: 'skip', label: 'Stop waiting and move on' }],
  },
  {
    kind: 'sketch',
    name: 'Sketch and Guess',
    blurb: 'One of you draws with dots on a phone and the rest shout out what it is. Two teams, or everyone for themselves.',
    accent: 'var(--team-blue)',
    Phone: dynamic(() => import('./sketch/phone')),
    Tv: dynamic(() => import('./sketch/tv')),
    Settings: dynamic(() => import('./sketch/settings')),
    Art: dynamic(() => import('./sketch/art'), { ssr: false }),
    masterActions: [
      { type: 'skip', label: 'Skip this turn' },
      { type: 'shuffle', label: 'Shuffle teams' },
    ],
  },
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
  {
    kind: 'telephone',
    name: 'Drawing Telephone',
    blurb: 'Everyone draws at once. Pass it on, guess it, draw it again, then watch how wrong it went.',
    accent: '#ffb02e',
    Phone: dynamic(() => import('./telephone/phone')),
    Tv: dynamic(() => import('./telephone/tv')),
    Settings: dynamic(() => import('./telephone/settings')),
    Art: dynamic(() => import('./telephone/art'), { ssr: false }),
    masterActions: [{ type: 'skip', label: 'Stop waiting and move on' }],
  },
  {
    kind: 'blanks',
    name: 'Dot Dot Dot',
    blurb: 'Fill in the blank with the funniest card in your hand. One deck for everyone, one for adults only.',
    accent: 'var(--violet)',
    Phone: dynamic(() => import('./blanks/phone')),
    Tv: dynamic(() => import('./blanks/tv')),
    Settings: dynamic(() => import('./blanks/settings')),
    Art: dynamic(() => import('./blanks/art')),
    masterActions: [
      { type: 'skip', label: 'Stop waiting and move on' },
      { type: 'reprompt', label: 'Swap the question card' },
    ],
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
