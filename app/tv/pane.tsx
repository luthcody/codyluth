import { createContext } from 'react';

/**
 * What a game is told about its part of the TV. `element` is the pane itself: anything
 * drawn with position: fixed inside it stays inside it. `solo` is true when it has the whole TV.
 */
export const PaneContext = createContext<{ element: HTMLElement | null; solo: boolean }>({ element: null, solo: true });
