'use client';

import React, { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { GameShell } from '../kit/shell';

/** Where every game made with the kit is played: /games/play?room=CODE. */
export default function Play() {
  const router = useRouter();
  const code = useSearchParams()?.get('room')?.toUpperCase();
  useEffect(() => {
    if (!code) router.replace('/games');
  }, [code, router]);
  return code ? <GameShell key={code} code={code} /> : null;
}
