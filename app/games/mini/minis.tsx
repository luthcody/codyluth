'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { KitPlayer } from '../../../lib/games/kit/types';
import { MiniInfo, MiniKind, MiniSummary, MiniView } from '../../../lib/games/mini/types';
import games from '../games.module.scss';
import { api, sendJson, showError } from '../guess-who/api';
import { PlayerFace } from '../kit/faces';
import { useLive } from '../kit/live';
import { MINIS, miniOf } from './list';
import styles from './mini.module.scss';
import { Table } from './table';

type Props = {
  code: string;
  /** The family game's name and colour. It always comes first. Null on the games page, where there isn't one. */
  name: string | null;
  accent?: string;
  phase: string;
  players: KitPlayer[];
  /** Ids of the players on this phone. */
  mine: string[];
  summary: MiniSummary | null;
  token(): string | null;
  /** Fetches the family game again, right away. */
  refresh(): void;
  /** On the games page: who has gone off to a family game, and a button in the page that opens this. */
  playing?: string[];
  banner?(open: () => void): React.ReactNode;
};

/** A tap meant for the family game shouldn't land on a challenge that pops up under it. */
const SETTLE_MS = 900;
const KEEP_FRESH_MS = 45 * 1000;
const NOTICE_MS = 5000;

/**
 * Mini games for players who are waiting. This sits beside a family game and never gets in its
 * way: as soon as the family game needs someone on this phone, whatever is open here closes.
 */
export function Minis({ code, name, accent, phase, players, mine, summary, token, refresh, playing: elsewhere = [], banner }: Props) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  // An open mini game checks more often than the family game, so it can be first to hear that
  // someone is needed. That counts until the family game's own next update.
  const [calledIn, setCalledIn] = useState<MiniSummary | null>(null);

  const nameOf = (id: string) => players.find((p) => p.id === id)?.name || 'Someone';
  const duels = summary?.duels || [];
  const wanted = mine.filter((id) => summary?.needed.includes(id));
  const needed = wanted.length > 0 || (!!summary && calledIn === summary);
  const invites = duels.filter((duel) => duel.stage === 'asked' && mine.includes(duel.players[1]));
  const asking = duels.filter((duel) => duel.stage === 'asked' && mine.includes(duel.players[0]));
  const refused = duels.filter((duel) => duel.stage === 'declined');
  const going = duels.filter((duel) => duel.stage === 'playing');
  const finished = duels.filter((duel) => duel.stage === 'over');
  const free = useSettled(!needed, SETTLE_MS);

  const post = useCallback(
    async (body: Record<string, unknown>): Promise<MiniView | null> => {
      const key = token();
      const { mini } = await api(`/mini/${encodeURIComponent(code)}`, sendJson('POST', body, key ? { 'x-player': key } : {}));
      return mini;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `token` reads whatever the device holds at the time
    [code],
  );

  // A challenge, or an answer to one, shows up here at once. The family game's own news is heard where it's kept up to date.
  useLive(code, (news) => {
    if (news.topic === 'mini' && news.players.some((id) => mine.includes(id))) refresh();
  });

  const ask = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const mini = await post(body);
      refresh();
      return mini;
    } catch (error) {
      showError(error);
      refresh();
      return null;
    } finally {
      setBusy(false);
    }
  };

  const show = (id: string | null) => {
    setChosen(id);
    setOpen(true);
    setNotice('');
    refresh();
  };

  // The family game wants this phone: put the mini game away and say why.
  const playing = going.find((duel) => duel.id === chosen);
  const was = useRef({ needed, phase, going: [] as string[] });
  useEffect(() => {
    const before = was.current;
    const started = going.find((duel) => mine.includes(duel.players[0]) && before.going.includes(`asked:${duel.id}`));
    was.current = { needed, phase, going: duels.map((duel) => `${duel.stage}:${duel.id}`) };
    const moved = phase !== before.phase;
    if ((needed && !before.needed) || moved) {
      if (!open) return;
      setOpen(false);
      window.scrollTo(0, 0);
      const who = mine.length > 1 && wanted.length ? `${wanted.map(nameOf).join(' and ')}, you're up. ` : '';
      const why = !moved ? `${name} needs you.` : phase === 'over' ? `${name} is over. Here's the result.` : phase === 'lobby' ? `${name} is back in the lobby.` : `${name} is starting.`;
      setNotice(`${who}${why}${playing ? ` ${miniOf(playing.kind).name} is paused.` : ''}`);
      return;
    }
    // Someone said yes to a challenge from this phone.
    if (started && !needed) show(started.id);
  });

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // The family game checks less often once it goes quiet. Not while someone is in here, or waiting for an answer.
  const lively = open || asking.length > 0;
  const refreshNow = useRef(refresh);
  useEffect(() => {
    refreshNow.current = refresh;
  });
  useEffect(() => {
    if (!lively) return;
    const timer = setInterval(() => refreshNow.current(), KEEP_FRESH_MS);
    return () => clearInterval(timer);
  }, [lively]);

  if (!summary || players.length < 2) return null;

  const current = duels.find((duel) => duel.id === chosen && (duel.stage === 'playing' || duel.stage === 'over'));
  const waiting = going.find((duel) => duel.waiting.some((id) => mine.includes(id))) || going[0];
  const accept = async (duel: MiniInfo) => {
    const mini = await ask({ type: 'accept', id: duel.id });
    if (mini) show(mini.info.id);
  };
  const decline = (duel: MiniInfo) => ask({ type: 'decline', id: duel.id });
  const challenge = async (as: string, to: string, kind: MiniKind) => {
    const mini = await ask({ type: 'challenge', as, to, kind });
    if (mini?.info.stage === 'playing') show(mini.info.id);
    else if (mini) setChosen(null);
  };

  const popup = !needed && free && !open ? invites[0] : undefined;
  const reply = !needed && free && !open ? refused[0] : undefined;
  const yourMove = !!waiting?.waiting.some((id) => mine.includes(id));

  const colour = accent ? ({ '--game': accent } as React.CSSProperties) : undefined;
  // The games page has its own way in, so there the button is only for a mini game that's going.
  const launcher = (!banner || !!waiting || invites.length > 0) && (
    <button className={`${styles.launcher} ${needed ? styles.quiet : yourMove ? styles.yours : ''}`} onClick={() => show(waiting?.id ?? null)}>
      <span className={styles.launcherIcon} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      {!needed && waiting ? <Carry duel={waiting} mine={mine} nameOf={nameOf} /> : <span>Mini games</span>}
      {invites.length > 0 && <b>{invites.length}</b>}
    </button>
  );

  return (
    <>
      {/* While the family game needs someone here, the button waits at the end of the page, where it can't cover anything. */}
      <div className={`${styles.layer} ${banner ? styles.inPage : styles.room}`} style={colour}>
        {needed && !open && launcher}
        {banner?.(() => show(waiting?.id ?? null))}
      </div>
      {createPortal(
        <div className={`${games.page} ${styles.layer}`} style={colour}>
          {notice && !open && (
            <button className={styles.notice} role="status" onClick={() => setNotice('')}>
              {notice}
            </button>
          )}

          {!open && !needed && launcher}

          {popup && <Invite key={popup.id} alone={!name} duel={popup} players={players} mine={mine} busy={busy} onYes={() => accept(popup)} onNo={() => decline(popup)} />}
          {reply && !popup && (
            <div className={styles.popup} role="alertdialog" aria-label="Challenge turned down">
              <strong>{nameOf(reply.players[1])} said not now.</strong>
              <div className={styles.buttons}>
                <button className={games.secondary} disabled={busy} onClick={() => ask({ type: 'dismiss', id: reply.id })}>
                  OK
                </button>
                <button
                  className={games.primary}
                  disabled={busy}
                  onClick={async () => {
                    await ask({ type: 'dismiss', id: reply.id });
                    show(null);
                  }}
                >
                  Ask someone else
                </button>
              </div>
            </div>
          )}

          {open && (
            <Sheet name={name} needed={needed} onClose={() => setOpen(false)}>
              {invites.map((duel) => (
                <Invite key={duel.id} inline alone={!name} duel={duel} players={players} mine={mine} busy={busy} onYes={() => accept(duel)} onNo={() => decline(duel)} />
              ))}
              {current ? (
                <Table
                  key={current.id}
                  code={code}
                  info={current}
                  mainGame={name}
                  players={players}
                  mine={mine}
                  needed={needed}
                  token={token}
                  post={post}
                  onNeeded={() => {
                    setCalledIn(summary);
                    refresh();
                  }}
                  onChanged={refresh}
                  onAgain={() => {
                    // Whoever is on this phone asks; the other one gets the usual yes or no.
                    const [a, b] = current.players;
                    const [as, to] = mine.includes(a) ? [a, b] : [b, a];
                    ask({ type: 'dismiss', id: current.id }).then(() => challenge(as, to, current.kind));
                  }}
                  onDone={async () => {
                    await ask({ type: 'dismiss', id: current.id });
                    setChosen(null);
                  }}
                />
              ) : (
                <Menu alone={!name} elsewhere={elsewhere} players={players} mine={mine} summary={summary} going={going} finished={finished} asking={asking} refused={refused} busy={busy} nameOf={nameOf} onOpen={show} onAsk={challenge} onDismiss={(id) => ask({ type: 'dismiss', id })} />
              )}
            </Sheet>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}

/** True once `on` has stayed true for a moment. */
function useSettled(on: boolean, ms: number) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setSettled(true), ms);
    return () => {
      clearTimeout(timer);
      setSettled(false);
    };
  }, [on, ms]);
  return settled;
}

const rivalOf = (duel: MiniInfo, mine: string[]) => (mine.includes(duel.players[0]) ? duel.players[1] : duel.players[0]);

function Carry({ duel, mine, nameOf }: { duel: MiniInfo; mine: string[]; nameOf(id: string): string }) {
  return (
    <span className={styles.carry}>
      <strong>{duel.waiting.some((id) => mine.includes(id)) ? 'Your move' : 'Carry on'}</strong>
      <small>
        {miniOf(duel.kind).name} with {nameOf(rivalOf(duel, mine))}
      </small>
    </span>
  );
}

function Invite({ duel, players, mine, busy, inline, alone, onYes, onNo }: { duel: MiniInfo; alone: boolean; players: KitPlayer[]; mine: string[]; busy: boolean; inline?: boolean; onYes(): void; onNo(): void }) {
  const [from, to] = duel.players.map((id) => players.find((p) => p.id === id)!);
  const mini = miniOf(duel.kind);
  return (
    <div className={`${styles.popup} ${inline ? styles.inline : ''}`} role={inline ? 'group' : 'alertdialog'} aria-label={`${from.name} challenges ${mine.length > 1 ? to.name : 'you'} to ${mini.name}`}>
      <div className={styles.versus} aria-hidden="true">
        <PlayerFace player={from} />
        <span className={styles.icon}>
          <mini.Icon />
        </span>
        <PlayerFace player={to} />
      </div>
      <strong>
        {from.name} challenges {mine.length > 1 ? to.name : 'you'}!
      </strong>
      <span>
        {mini.name}. {alone ? mini.blurb : "It pauses by itself when it's your turn in the main game."}
      </span>
      <div className={styles.buttons}>
        <button className={games.secondary} disabled={busy} onClick={onNo}>
          Not now
        </button>
        <button className={`${games.primary} ${games.ready}`} disabled={busy} onClick={onYes}>
          Play
        </button>
      </div>
    </div>
  );
}

function Sheet({ name, needed, onClose, children }: { name: string | null; needed: boolean; onClose(): void; children: React.ReactNode }) {
  const back = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    back.current?.focus({ preventScroll: true });
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close.current();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <div className={styles.sheet} role="dialog" aria-modal="true" aria-label="Mini games">
      <header className={needed ? styles.calling : undefined}>
        <button ref={back} onClick={onClose}>
          <span aria-hidden="true">&larr;</span> Back to {name || 'the games'}
        </button>
        <span>{needed ? 'Needs you now' : 'Mini games'}</span>
      </header>
      <div className={styles.body}>{children}</div>
    </div>
  );
}

function Menu({
  alone,
  elsewhere,
  players,
  mine,
  summary,
  going,
  finished,
  asking,
  refused,
  busy,
  nameOf,
  onOpen,
  onAsk,
  onDismiss,
}: {
  /** There's no family game around this. */
  alone: boolean;
  elsewhere: string[];
  players: KitPlayer[];
  mine: string[];
  summary: MiniSummary;
  going: MiniInfo[];
  finished: MiniInfo[];
  asking: MiniInfo[];
  refused: MiniInfo[];
  busy: boolean;
  nameOf(id: string): string;
  onOpen(id: string): void;
  onAsk(as: string, to: string, kind: MiniKind): void;
  onDismiss(id: string): void;
}) {
  const [as, setAs] = useState(mine[0]);
  const [rival, setRival] = useState<string | null>(null);
  const [kind, setKind] = useState<MiniKind>('rps');
  const me = mine.includes(as) ? as : mine[0];
  const here = (p: KitPlayer) => p.online || mine.includes(p.id);
  // Everyone in the family can be asked from the games page, but whoever is around comes first.
  const others = players
    .filter((p) => p.id !== me && (!alone || p.person || here(p)))
    .sort((a, b) => (alone ? Number(here(b)) - Number(here(a)) : 0));
  const to = others.find((p) => p.id === rival && !summary.busy.includes(p.id));
  const meBusy = summary.busy.includes(me);
  const state = (p: KitPlayer) =>
    summary.busy.includes(p.id) ? 'In a mini game' : !here(p) ? (elsewhere.includes(p.id) ? 'In a family game' : alone ? 'Not here now' : 'Phone is away') : summary.needed.includes(p.id) ? 'Taking a turn' : 'Free now';

  return (
    <div className={styles.menu}>
      {[...going, ...finished].map((duel) => (
        <button key={duel.id} className={styles.row} onClick={() => onOpen(duel.id)}>
          <span className={styles.icon}>{React.createElement(miniOf(duel.kind).Icon)}</span>
          <span>
            <strong>
              {miniOf(duel.kind).name} with {nameOf(rivalOf(duel, mine))}
            </strong>
            <small>{duel.stage === 'over' ? 'Finished. See the result' : duel.waiting.some((id) => mine.includes(id)) ? 'Your move' : 'Their move'}</small>
          </span>
        </button>
      ))}
      {asking.map((duel) => (
        <div key={duel.id} className={styles.row} role="status">
          <span className={`${styles.icon} ${styles.pulse}`}>{React.createElement(miniOf(duel.kind).Icon)}</span>
          <span>
            <strong>Waiting for {nameOf(duel.players[1])}</strong>
            <small>{alone && !players.some((p) => p.id === duel.players[1] && here(p)) ? `${miniOf(duel.kind).name}. It pops up when they're next on the games page.` : summary.needed.includes(duel.players[1]) ? 'Taking a turn now. Your challenge pops up on their next break.' : `${miniOf(duel.kind).name}. It's on their screen.`}</small>
          </span>
          <button className={games.textButton} disabled={busy} onClick={() => onDismiss(duel.id)}>
            Take back
          </button>
        </div>
      ))}
      {refused.map((duel) => (
        <div key={duel.id} className={styles.row} role="status">
          <span>
            <strong>{nameOf(duel.players[1])} said not now</strong>
          </span>
          <button className={games.textButton} disabled={busy} onClick={() => onDismiss(duel.id)}>
            OK
          </button>
        </div>
      ))}

      {mine.length > 1 && (
        <section>
          <h2>Who&apos;s asking?</h2>
          <div className={styles.people}>
            {players
              .filter((p) => mine.includes(p.id))
              .map((p) => (
                <button key={p.id} aria-pressed={p.id === me} onClick={() => setAs(p.id)}>
                  <PlayerFace player={p} />
                  <span>{p.name}</span>
                </button>
              ))}
          </div>
        </section>
      )}
      <section>
        <h2>Challenge someone</h2>
        <div className={styles.people}>
          {others.map((p) => (
            <button key={p.id} aria-pressed={p.id === to?.id} disabled={summary.busy.includes(p.id)} onClick={() => setRival(p.id)}>
              <PlayerFace player={p} />
              <span>
                {p.name}
                <small>{mine.includes(p.id) ? 'On this phone' : state(p)}</small>
              </span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <h2>Pick a mini game</h2>
        <div className={styles.kinds}>
          {MINIS.map((mini) => (
            <button key={mini.kind} aria-pressed={mini.kind === kind} onClick={() => setKind(mini.kind)}>
              <span className={styles.icon}>
                <mini.Icon />
              </span>
              <strong>{mini.name}</strong>
              <small>{mini.blurb}</small>
            </button>
          ))}
        </div>
      </section>
      <button className={`${games.primary} ${to && !meBusy ? games.ready : ''} ${styles.go}`} disabled={busy || !to || meBusy} onClick={() => to && onAsk(me, to.id, kind)}>
        {meBusy ? 'Finish the one you have going first' : !to ? 'Pick who to challenge' : mine.includes(to.id) ? `Play ${to.name}` : `Challenge ${to.name}`}
      </button>
    </div>
  );
}
