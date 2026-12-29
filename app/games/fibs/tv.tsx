'use client';

import React from 'react';
import { FibsView } from '../../../lib/games/fibs/game';
import { TvProps } from '../kit';
import Stage from './stage';

/** Family Fibs on the TV. It only watches, so it is never sent anything secret. */
export default function Tv({ view, room, size }: TvProps<FibsView>) {
  return <Stage view={view} room={room} size={size} />;
}
