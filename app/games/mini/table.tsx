import dynamic from 'next/dynamic';
import React, { ComponentType, useCallback, useEffect, useRef, useState } from 'react';
import { KitPlayer } from '../../../lib/games/kit/types';
import { MiniInfo, MiniKind, MiniView, Seat } from '../../../lib/games/mini/types';
import games from '../games.module.scss';
import { ApiError, showError } from '../guess-who/api';
import { calm, confetti } from '../guess-who/effects';
import { PlayerFace } from '../kit/faces';
import { useLive } from '../kit/live';
import { ConfirmButton } from '../kit/master';
import { get } from '../kit/use-game';
import { miniOf } from './list';
import styles from './mini.module.scss';
import { MiniProps } from './props';

const SCREENS: Record<MiniKind, ComponentType<MiniProps<any>>> = {
  rps: dynamic(() => import('./rps')),
  ttt: dynamic(() => import('./ttt')),
  four: dynamic(() => import('./four')),
  boxes: dynamic(() => import('./boxes')),
  race: dynamic(() => import('./race')),
};

const POLL_MS = 1000;
const LIVE_POLL_MS = 5000; // while live news is coming in
/** How long the last move gets to play out before the result covers it. */
const LAST_MOVE_MS: Record<MiniKind, number> = { rps: 2100, ttt: 1300, four: 1500, boxes: 900, race: 700 };

type Props = {
  code: string;
  info: MiniInfo;
  /** The family game around this, or null when it's just a mini game. */
  mainGame: string | null;
  players: KitPlayer[];
  mine: string[];
  /** The family game needs this phone. */
  needed: boolean;
  token(): string | null;
  post(body: Record<string, unknown>): Promise<MiniView | null>;
  onNeeded(): void;
  onChanged(): void;
  onAgain(): void;
  onDone(): void;
};

/** One mini game: the two players, whose move it is, the game itself and how it ended. */
export function Table({ code, info: listed, mainGame, players, mine, needed, token, post, onNeeded, onChanged, onAgain, onDone }: Props) {
  const [mini, setMini] = useState<MiniView | null>(null);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const { id, kind } = listed;
  const visible = useVisible();

  // Updates can arrive out of order, so never step back to an older one.
  const receive = useCallback((next: MiniView) => setMini((now) => (now && next.info.version < now.info.version ? now : next)), []);

  const info = mini && mini.info.version >= listed.version ? mini.info : listed;
  const over = info.stage !== 'playing';
  const latest = useRef({ token, onNeeded, onChanged, needed });
  useEffect(() => {
    latest.current = { token, onNeeded, onChanged, needed };
  });

  const checkNow = useRef<() => void>(() => undefined);
  const version = info.version;
  const connected = useLive(code, (news) => {
    if (news.topic === 'back' || (news.topic === 'mini' && news.id === id && news.version > version)) checkNow.current();
  });
  const pace = connected ? LIVE_POLL_MS : POLL_MS;

  const loaded = !!mini && mini.info.version >= listed.version;
  useEffect(() => {
    if ((over && loaded) || !visible) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let asking = false;
    let askAgain = false;
    checkNow.current = () => {
      if (asking) askAgain = true;
      else poll();
    };
    const poll = async () => {
      clearTimeout(timer);
      asking = true;
      askAgain = false;
      try {
        const key = latest.current.token();
        const { mini: next } = await get(`/mini/${encodeURIComponent(code)}?id=${id}`, key ? { 'x-player': key } : {});
        if (stopped) return;
        receive(next);
        setOffline(false);
        if (next.needed && !latest.current.needed) latest.current.onNeeded();
      } catch (error) {
        if (stopped) return;
        if ((error as ApiError).status === 404) return latest.current.onChanged();
        setOffline(true);
      }
      asking = false;
      if (askAgain) return poll();
      timer = setTimeout(poll, pace);
    };
    poll();
    return () => {
      stopped = true;
      checkNow.current = () => undefined;
      clearTimeout(timer);
    };
  }, [code, id, over, loaded, visible, pace, receive]);

  // Tells the other player whether anyone is at this end of the table.
  // The family game closes this when it needs someone. Opening it again after that is up to them.
  const here = visible && !over;
  useEffect(() => {
    if (!here) return;
    post({ type: 'open', id }).then((next) => next && receive(next), () => undefined);
    return () => {
      post({ type: 'close', id }).catch(() => undefined);
    };
  }, [here, id, post, receive]);

  const send = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const next = await post({ ...body, id });
      if (next) receive(next);
      return true;
    } catch (error) {
      showError(error);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Let the last move land before showing who won. Not when it was already over on opening.
  const [ended, setEnded] = useState(over);
  useEffect(() => {
    if (!over || ended) return;
    const timer = setTimeout(() => setEnded(true), info.quitBy ? 0 : LAST_MOVE_MS[kind]);
    return () => clearTimeout(timer);
  }, [over, ended, info.quitBy, kind]);
  const won = !!info.winner && mine.includes(info.winner);
  useEffect(() => {
    if (ended && won && !calm()) confetti(['--team-blue', '--team-red', '--accent'], 50);
  }, [ended, won]);

  const pair = info.players.map((player) => players.find((p) => p.id === player)!) as [KitPlayer, KitPlayer];
  const seats = ([0, 1] as Seat[]).filter((seat) => mine.includes(info.players[seat]));
  const turn = over ? [] : seats.filter((seat) => info.waiting.includes(info.players[seat]));
  const shared = seats.length === 2;
  const rival = pair[seats[0] === 0 ? 1 : 0];
  const away = shared ? undefined : mini?.away[rival.id];
  const Screen = SCREENS[kind];

  let status: string;
  if (offline) status = 'Connection lost. Trying again...';
  else if (over) status = '';
  else if (away) {
    const why = {
      needed: `${rival.name} is taking a turn in ${mainGame}.`,
      offline: mainGame ? `${rival.name}'s phone is away.` : `${rival.name} isn't here right now.`,
      playing: `${rival.name} is in a family game.`,
      closed: mainGame ? `${rival.name} is back in ${mainGame}.` : `${rival.name} has put it away for now.`,
    }[away];
    status = `${why} ${turn.length ? 'You can still move.' : 'This waits for them.'}`;
  } else if (shared) status = turn.length === 1 ? `${pair[turn[0]].name}'s turn` : 'Take turns with the phone';
  else status = turn.length ? 'Your move' : `${rival.name} is thinking`;

  return (
    <div className={styles.table}>
      <div className={styles.seats}>
        {pair.map((player, seat) => (
          <div key={player.id} data-seat={seat} className={`${styles.seat} ${!over && info.waiting.includes(player.id) ? styles.up : ''} ${mini?.away[player.id] && !mine.includes(player.id) ? styles.gone : ''}`}>
            <PlayerFace player={player} />
            <span>{player.name}</span>
          </div>
        ))}
      </div>
      {ended ? (
        <div className={styles.result} role="status">
          <strong>{info.quitBy ? `${pair.find((p) => p.id === info.quitBy)?.name} stopped playing` : info.winner === 'tie' ? "It's a tie" : `${pair.find((p) => p.id === info.winner)?.name} wins!`}</strong>
          {mini?.tally && (
            <span>
              Mini games won: {pair[0].name} {mini.tally[pair[0].id] || 0}, {pair[1].name} {mini.tally[pair[1].id] || 0}
            </span>
          )}
          <div className={styles.buttons}>
            <button className={games.secondary} onClick={onDone}>
              Pick another
            </button>
            <button className={games.primary} onClick={onAgain}>
              Play again
            </button>
          </div>
        </div>
      ) : (
        <p className={styles.status} role="status">
          {status}
        </p>
      )}

      <div className={styles.stage}>
        {mini?.game ? <Screen id={id} view={mini.game} players={pair} seats={seats} turn={turn} running={here} busy={busy} move={(seat, move) => send({ type: 'play', as: info.players[seat], move })} /> : <p>Loading...</p>}
      </div>

      {!over && (
        <ConfirmButton
          className={games.textButton}
          disabled={busy}
          question={`Stop ${miniOf(kind).name} for good?`}
          yes="Stop it"
          onConfirm={async () => {
            if (await send({ type: 'quit' })) onChanged();
          }}
        >
          Stop this mini game
        </ConfirmButton>
      )}
    </div>
  );
}

function useVisible() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const check = () => setVisible(!document.hidden);
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);
  return visible;
}
