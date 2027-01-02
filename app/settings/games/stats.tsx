import React, { useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import type { Play } from '../../../lib/games/plays';
import games from '../../games/games.module.scss';
import { api } from '../../games/guess-who/api';
import { cardOf } from '../../games/registry';
import { byDay, byKind, counted, duration, lengthOf, sinceDays, summarize } from './stats-math';
import styles from './stats.module.scss';

const RANGES = [
  { days: 7, label: 'Week' },
  { days: 30, label: 'Month' },
  { days: 90, label: '3 months' },
];
const RECENT = 12;

const nameOf = (kind: string) => cardOf(kind)?.name || kind;
const dayName = (time: number, long = false) =>
  new Date(time).toLocaleDateString(undefined, long ? { weekday: 'long', month: 'long', day: 'numeric' } : { month: 'short', day: 'numeric' });
const clock = (time: number) => new Date(time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** How often and how long the games are played. Only games that really started are counted. */
export default function Stats({ groups }: { groups: { id: string; name: string }[] }) {
  const { getToken } = useAuth();
  const [plays, setPlays] = useState<Play[] | null>(null);
  const [problem, setProblem] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [days, setDays] = useState(30);
  const [now, setNow] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        const result = await api<{ plays: Play[] }>('/owner/stats?days=90', { headers: { Authorization: `Bearer ${await getToken()}` } });
        setNow(Date.now());
        setPlays(result.plays);
      } catch (error: any) {
        setProblem(error.message);
      }
    })();
  }, [getToken]);

  if (!plays) return <p role="status">{problem || 'Loading...'}</p>;

  const shown = counted(plays, group, sinceDays(days, now), now);
  const total = summarize(shown, now);
  const kinds = byKind(shown, now);
  const daily = byDay(shown, days, now);
  const most = Math.max(1, ...kinds.map((kind) => kind.games));
  const busiest = Math.max(1, ...daily.map((day) => day.games));
  const best = daily.reduce((top, day) => (day.games > top.games ? day : top), daily[0]);
  const groupName = (id: string) => groups.find((one) => one.id === id)?.name || 'A deleted group';

  return (
    <div className={styles.stats}>
      <div className={styles.filters}>
        <div role="group" aria-label="Group">
          {[{ id: null as string | null, name: 'All groups' }, ...groups].map((one) => (
            <button key={one.id ?? 'all'} className={group === one.id ? styles.picked : undefined} aria-pressed={group === one.id} onClick={() => setGroup(one.id)}>
              {one.name}
            </button>
          ))}
        </div>
        <div role="group" aria-label="How far back">
          {RANGES.map((range) => (
            <button key={range.days} className={days === range.days ? styles.picked : undefined} aria-pressed={days === range.days} onClick={() => setDays(range.days)}>
              {range.label}
            </button>
          ))}
        </div>
      </div>

      {!shown.length ? (
        <p>No games were played in this time. Every game that starts from now on shows up here.</p>
      ) : (
        <>
          <dl className={styles.tiles}>
            <div>
              <dt>Games played</dt>
              <dd>{total.games}</dd>
              <small>{total.finished} played to the end</small>
            </div>
            <div>
              <dt>Time playing</dt>
              <dd>{duration(total.time)}</dd>
              <small>all games added up</small>
            </div>
            <div>
              <dt>A usual game</dt>
              <dd>{duration(total.typical)}</dd>
              <small>with {count(Math.round(total.players), 'player')}</small>
            </div>
            <div>
              <dt>Busiest day</dt>
              <dd>{dayName(best.day)}</dd>
              <small>{count(best.games, 'game')}</small>
            </div>
          </dl>

          <h3>By game</h3>
          <ul className={styles.bars}>
            {kinds.map((kind) => (
              <li key={kind.kind} title={`${nameOf(kind.kind)}: ${count(kind.games, 'game')}, ${duration(kind.time)} in all, ${kind.finished} played to the end`}>
                <span>{nameOf(kind.kind)}</span>
                <span className={styles.track}>
                  <i style={{ width: `${(kind.games / most) * 100}%` }} />
                </span>
                <b>{kind.games}</b>
                <small>
                  usually {duration(kind.typical)}, {count(Math.round(kind.players), 'player')}
                </small>
              </li>
            ))}
          </ul>

          <h3>By day</h3>
          <div className={styles.days} role="img" aria-label={`Games started each day. The most was ${count(best.games, 'game')}, on ${dayName(best.day, true)}.`}>
            {daily.map((day) => (
              <span key={day.day} title={`${dayName(day.day, true)}: ${day.games ? `${count(day.games, 'game')}, ${duration(day.time)}` : 'no games'}`}>
                <i style={{ height: `${(day.games / busiest) * 100}%` }} />
              </span>
            ))}
          </div>
          <p className={styles.axis}>
            <span>{dayName(daily[0].day)}</span>
            <span>most in a day: {best.games}</span>
            <span>today</span>
          </p>

          <h3>Latest games</h3>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>When</th>
                <th>Game</th>
                {!group && <th>Group</th>}
                <th>Length</th>
                <th>Players</th>
              </tr>
            </thead>
            <tbody>
              {shown
                .slice(-RECENT)
                .reverse()
                .map((play, i) => (
                  <tr key={i}>
                    <td>
                      {dayName(play.startedAt)}, {clock(play.startedAt)}
                    </td>
                    <td>{nameOf(play.kind)}</td>
                    {!group && <td>{groupName(play.group)}</td>}
                    <td>{play.endedAt === null ? 'Going now' : `${duration(lengthOf(play, now))}${play.finished ? '' : ', not finished'}`}</td>
                    <td>{play.players}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </>
      )}
      <p className={games.hint}>Games that were dropped within a minute of starting aren&apos;t counted, and neither are mini games. Counting began when this page was added.</p>
    </div>
  );
}
