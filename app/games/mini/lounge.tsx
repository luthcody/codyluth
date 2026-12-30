'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GUEST, LOUNGE, LoungeView } from '../../../lib/games/mini/types';
import draw from '../draw/draw.module.scss';
import { KeepUp, keepUp } from '../kit/keep-up';
import { get } from '../kit/use-game';
import { useWho } from '../kit/who';
import { MINIS } from './list';
import styles from './mini.module.scss';
import { Minis } from './minis';

/** Mini games on the games page, for whenever two people feel like one. No family game needed. */
export function Lounge() {
  const [who] = useWho();
  const [lounge, setLounge] = useState<LoungeView | null>(null);
  const ids = (who || []).map((one) => encodeURIComponent('person' in one ? one.person.id : GUEST + one.guest)).join(',');
  const keeper = useRef<KeepUp | null>(null);

  useEffect(() => {
    if (!ids) return;
    let stopped = false;
    const made = keepUp(LOUNGE, async () => {
      const { lounge: next } = await get(`/mini/${LOUNGE}`, { 'x-player': ids });
      if (stopped) return 'stop';
      setLounge(next);
      return true;
    });
    keeper.current = made;
    return () => {
      stopped = true;
      made.stop();
    };
  }, [ids]);

  const refresh = useCallback(() => keeper.current?.now(), []);
  if (!lounge) return null;

  const around = lounge.players.filter((p) => p.online && !lounge.mine.includes(p.id));
  return (
    <Minis
      key={ids}
      code={LOUNGE}
      name={null}
      phase="playing"
      players={lounge.players}
      mine={lounge.mine}
      summary={lounge.minis}
      playing={lounge.playing}
      token={() => ids}
      refresh={refresh}
      banner={(open) => (
        <button className={`${draw.banner} ${styles.banner}`} onClick={open}>
          <span className={styles.bannerIcons} aria-hidden="true">
            {MINIS.slice(0, 4).map((mini) => (
              <span key={mini.kind} className={styles.icon}>
                <mini.Icon />
              </span>
            ))}
          </span>
          <span>
            <strong>Mini games</strong>
            <small>{around.length ? `Quick ones for two. Here now: ${around.map((p) => p.name).join(', ')}.` : 'Quick ones for two. Challenge anyone, any time.'}</small>
          </span>
          <em>Play</em>
        </button>
      )}
    />
  );
}
