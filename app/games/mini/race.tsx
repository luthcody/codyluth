import React, { useEffect, useRef, useState } from 'react';
import { FINDS, MISS_MS, RaceState } from '../../../lib/games/mini/race';
import { Seat } from '../../../lib/games/mini/types';
import games from '../games.module.scss';
import Face from '../guess-who/face';
import { burst } from '../guess-who/effects';
import styles from './mini.module.scss';
import { MiniProps } from './props';

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

/** Runs in progress. Being called back to the family game closes this screen, and the run has to be there after. */
type Progress = { found: number; misses: number; banked: number; since: number };
const runs = new Map<string, Progress>();
const runOf = (key: string) => {
  if (!runs.has(key)) runs.set(key, { found: 0, misses: 0, banked: 0, since: 0 });
  return runs.get(key)!;
};

export default function Race({ id, view, players, seats, turn, running, busy, move }: MiniProps<RaceState>) {
  const seat = turn[0];
  if (seat === undefined) return <Times view={view} players={players} seats={seats} />;
  return <Run key={seat} saved={runOf(`${id}:${seat}`)} view={view} seat={seat} name={seats.length > 1 ? players[seat].name : null} rival={players[seat === 0 ? 1 : 0].name} running={running} busy={busy} onDone={(run) => move(seat, run)} />;
}

function Times({ view, players, seats }: Pick<MiniProps<RaceState>, 'view' | 'players' | 'seats'>) {
  return (
    <div className={styles.times}>
      {([0, 1] as Seat[]).map((seat) => {
        const run = view.runs[seat];
        return (
          <div key={seat} data-seat={seat}>
            <span>{players[seat].name}</span>
            <strong>{run ? seconds(run.total) : '...'}</strong>
            <small>{run ? (run.misses ? `${run.misses} wrong, ${(run.misses * MISS_MS) / 1000}s added` : 'No mistakes') : seats.includes(seat) ? '' : 'Still to run'}</small>
          </div>
        );
      })}
    </div>
  );
}

type RunProps = { saved: Progress; view: RaceState; seat: Seat; name: string | null; rival: string; running: boolean; busy: boolean; onDone(run: { ms: number; misses: number }): Promise<boolean> };

/** One player's go. The clock is this phone's own, and stands still while the run is covered up. */
function Run({ saved, view, seat, name, rival, running, busy, onDone }: RunProps) {
  const [found, setFound] = useState(saved.found);
  const [misses, setMisses] = useState(saved.misses);
  const [wrong, setWrong] = useState<number | null>(null);
  const [going, setGoing] = useState(false);
  const [shown, setShown] = useState(saved.banked);
  const [total, setTotal] = useState(saved.banked);
  const clock = useRef(saved);
  const toBeat = view.runs[seat === 0 ? 1 : 0];
  const finished = found >= FINDS;

  // Called away, or the phone was put down: stop the clock until they tap to carry on.
  if (going && !running) setGoing(false);
  useEffect(() => {
    if (!going) return;
    const held = clock.current;
    held.since = performance.now();
    const timer = setInterval(() => setShown(held.banked + performance.now() - held.since), 100);
    return () => {
      clearInterval(timer);
      held.banked += performance.now() - held.since;
      held.since = 0;
    };
  }, [going]);

  const tap = (place: number, event: React.MouseEvent) => {
    if (!going || finished) return;
    if (place !== view.finds[found].target) {
      setMisses(misses + 1);
      clock.current.misses = misses + 1;
      setWrong(place);
      setTimeout(() => setWrong(null), 350);
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    burst(box.left + box.width / 2, box.top + box.height / 2, [seat === 0 ? '--team-blue' : '--team-red', '--accent'], 10);
    setWrong(null);
    setFound(found + 1);
    clock.current.found = found + 1;
    if (found + 1 < FINDS) return;
    const ms = clock.current.banked + event.timeStamp - clock.current.since;
    setShown(ms);
    setGoing(false);
    setTotal(ms);
    onDone({ ms, misses });
  };

  const find = view.finds[Math.min(found, FINDS - 1)];
  const target = view.people[find.target];
  const started = found > 0 || misses > 0 || shown > 0;
  return (
    <div className={styles.race}>
      <div className={styles.raceTop}>
        <span className={styles.find} key={found} aria-live="polite">
          {going ? (
            <>
              Find <strong>{target.name}</strong>
            </>
          ) : (
            <strong>{finished ? 'Done!' : name ? `${name}'s run` : 'Face Race'}</strong>
          )}
        </span>
        <span className={styles.clock}>{seconds(shown + misses * MISS_MS)}</span>
      </div>
      <div className={styles.track} aria-label={`${found} of ${FINDS} found`}>
        {Array.from({ length: FINDS }, (_, i) => (
          <i key={i} data-on={i < found || undefined} />
        ))}
      </div>
      <div className={styles.grid} data-covered={!going || undefined}>
        {find.order.map((place, i) => (
          <button key={`${found}:${i}`} className={wrong === place ? styles.wrong : undefined} style={{ '--i': i } as React.CSSProperties} disabled={!going} aria-label={going ? view.people[place].name : undefined} onClick={(event) => tap(place, event)}>
            <Face person={view.people[place]} />
          </button>
        ))}
      </div>
      {!going && !finished && (
        <div className={styles.cover}>
          <span>{started ? 'Your clock is stopped.' : `We say a name, you tap the face. ${FINDS} finds. A wrong tap adds ${MISS_MS / 1000} seconds.`}</span>
          {toBeat && <span>{rival}&apos;s time to beat: {seconds(toBeat.total)}</span>}
          <button className={games.primary} disabled={!running} onClick={() => setGoing(true)}>
            {started ? 'Carry on' : 'Go!'}
          </button>
        </div>
      )}
      {finished && !busy && (
        <button className={games.primary} onClick={() => onDone({ ms: total, misses })}>
          Send my time again
        </button>
      )}
    </div>
  );
}
