import { ComponentType } from 'react';
import { GameView, KitPlayer } from '../../../lib/games/kit/types';

export type TvSize = 'full' | 'half' | 'quarter';

/** What a game's phone screen is given. The kit only shows it while playing and when the game is over. */
export type PhoneProps<View = any, Settings = any> = {
  /** What your `view` rule returned for this device. */
  view: View;
  room: GameView<View, Settings>;
  /** Who is holding the phone right now. The kit shows a switcher when several people share it. */
  me: KitPlayer;
  /** Everyone on this device. */
  mine: KitPlayer[];
  isMaster: boolean;
  /** Sends a move to your `act` rule, from `me` unless `as` names someone else on this device. Shows errors itself. */
  send(action: Record<string, unknown>, as?: string): Promise<boolean>;
  /** Sends a game master action to your `master` rule. Refused unless this device is the game master's. */
  master?(action: Record<string, unknown>): Promise<boolean>;
  /** True while a move is on its way. */
  busy: boolean;
  /** Hands the phone to someone else on this device, as if their name had been tapped in the switcher. */
  hold?(playerId: string): void;
};

/** What a game's TV screen is given. Nothing secret reaches it: its viewers list is empty. */
export type TvProps<View = any, Settings = any> = {
  view: View;
  room: GameView<View, Settings>;
  /** full: the whole TV. half: one of two side by side (tall). quarter: one of four. */
  size: TvSize;
};

export type SettingsProps<Settings = any> = {
  settings: Settings;
  /** Null for everyone but the game master, who is the only one allowed to change them. */
  set: ((settings: Settings) => void) | null;
};

/** A game's entry in the browser registry (app/games/registry.tsx). */
export type GameEntry = {
  kind: string;
  name: string;
  /** One line for the games page. */
  blurb: string;
  /** A CSS colour for this game's highlights, such as 'var(--hot)'. */
  accent?: string;
  Phone: ComponentType<PhoneProps>;
  Tv: ComponentType<TvProps>;
  /** Lobby options, if the game has any. */
  Settings?: ComponentType<SettingsProps>;
  /** A small moving picture for the games page and the lobby. It fills its box. */
  Art?: ComponentType;
  /** Extra buttons for the game master, sent to your `master` rule. */
  masterActions?: { type: string; label: string }[];
};
