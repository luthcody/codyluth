import { KitPlayer } from '../../../lib/games/kit/types';
import { Seat } from '../../../lib/games/mini/types';

/** What each mini game's screen is given. */
export type MiniProps<View> = {
  /** Names this mini game. */
  id: string;
  view: View;
  players: [KitPlayer, KitPlayer];
  /** The seats of the people on this phone: usually one, or both when two people share it. */
  seats: Seat[];
  /** Who can move now, among the people on this phone. */
  turn: Seat[];
  /** False while the family game needs this phone or the mini game is put away. Anything timed must stand still. */
  running: boolean;
  busy: boolean;
  move(seat: Seat, move: Record<string, unknown>): Promise<boolean>;
};
