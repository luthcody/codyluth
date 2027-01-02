import { createContext, useContext } from 'react';
import type { Group } from '../../../lib/games/groups';

export type { Group };

/** The group this device is in. Each has its own people, games and leaderboards. Null outside a FamilyGate. */
export const GroupContext = createContext<Group | null>(null);
export const useGroup = () => useContext(GroupContext);
