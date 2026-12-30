import { GameDefinition } from '../kit/types';
import {
  FibsSettings,
  FibsState,
  FibsView,
  MIN_PLAYERS,
  applyFibs,
  cleanFibsSettings,
  fibsDue,
  fibsNeeds,
  fibsResults,
  fibsPlayersChanged,
  masterFibs,
  startFibs,
  tickFibs,
  viewFibs,
} from './game';

/** Family Fibs, as the shared games base sees it. The rules themselves are in game.ts. */
const fibs: GameDefinition<FibsState, FibsView, FibsSettings> = {
  kind: 'fibs',
  minPlayers: MIN_PLAYERS,
  defaultSettings: { rounds: null },
  cleanSettings: cleanFibsSettings,
  start: startFibs,
  act: applyFibs,
  due: fibsDue,
  tick: tickFibs,
  master: masterFibs,
  playersChanged: fibsPlayersChanged,
  isOver: (state) => state.phase === 'over',
  results: fibsResults,
  needs: fibsNeeds,
  view: (state, viewers) => viewFibs(state, viewers),
};

export default fibs;
