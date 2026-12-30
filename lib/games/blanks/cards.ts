import { ANSWERS_ADULT, PROMPTS_ADULT } from './cards-adult';
import { ANSWERS_G, PROMPTS_G } from './cards-g';
import { Rating } from './types';

/** The cards that come with the game. More are written as the family gets through them (fresh.ts). */
export const DECKS: Record<Rating, { prompt: string[]; answer: string[] }> = {
  g: { prompt: PROMPTS_G, answer: ANSWERS_G },
  adult: { prompt: PROMPTS_ADULT, answer: ANSWERS_ADULT },
};
