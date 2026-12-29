'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Person } from '../../../lib/games/types';
import { api } from '../../games/guess-who/api';
import { burst, calm, confetti } from '../../games/guess-who/effects';
import Face from '../../games/guess-who/face';
import { JoinQr } from '../../games/kit/qr';
import { cards } from '../../games/registry';
import { loadArtworks } from './gallery';
import { scenes } from './scenes';
import styles from './screensaver.module.scss';
import { Actor, Champions, Extras, MAX_CAST, Scene, Sprite, Stage, dealer } from './stage';

const PEOPLE_EVERY_MS = 5 * 60 * 1000;
const CHAMPIONS_EVERY_MS = 30 * 60 * 1000;
// Someone who has just sent a drawing is looking up at the TV, so this is asked often.
const DRAWINGS_EVERY_MS = 12 * 1000;
const LEAVE_MS = 700;
const COLORS = ['--accent', '--hot', '--strong'];
const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

type Show = { run: number; scene: Scene; actors: Actor[]; corner: string };

/** Asks again every so often, because a TV can be left on for days. Skips a turn while the page is hidden. */
function useEvery<T>(everyMs: number, load: () => Promise<T>, start: T) {
  const [value, setValue] = useState(start);
  const loader = useRef(load);
  useEffect(() => {
    let stopped = false;
    const look = () => {
      if (document.hidden) return;
      loader.current().then(
        (next) => stopped || setValue(next),
        () => undefined, // keep what we have
      );
    };
    look();
    const timer = setInterval(look, everyMs);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [everyMs]);
  return value;
}

const loadPeople = () => api<{ people: Person[] }>('/people').then((result) => result.people);

/** Every game's best three players, for the podium. Games nobody has finished are left out. */
const loadChampions = async () => {
  const boards = await Promise.all(
    cards.map(async (card): Promise<Champions> => {
      const { rows } = await api(`/leaderboard?kind=${encodeURIComponent(card.kind)}`).catch(() => ({ rows: [] }));
      return { game: card.name, rows: (rows || []).filter((row: { wins: number }) => row.wins > 0).slice(0, 3) };
    }),
  );
  return boards.filter((board) => board.rows.length);
};

const NO_CHAMPIONS: Champions[] = [];
const NO_DRAWINGS: Extras['drawings'] = [];

/**
 * What the TV does while no game is running: the family's faces, in one short scene after
 * another, picked at random. The way to start a game stays on the screen throughout, and
 * changes corner with every scene so that nothing sits in one place for hours.
 * `children` is shown instead until there are faces, and to anyone who has asked for less motion.
 */
export default function Screensaver({ site, children }: { site: string; children: React.ReactNode }) {
  const people = useEvery<Person[] | null>(PEOPLE_EVERY_MS, loadPeople, null);
  const champions = useEvery(CHAMPIONS_EVERY_MS, loadChampions, NO_CHAMPIONS);
  const drawings = useEvery(DRAWINGS_EVERY_MS, loadArtworks, NO_DRAWINGS);
  const [still] = useState(calm);
  const [show, setShow] = useState<Show | null>(null);
  const layer = useRef<HTMLDivElement | null>(null);
  const caption = useRef<HTMLParagraphElement | null>(null);
  const latest = useRef<{ people: Person[]; extras: Extras }>({ people: [], extras: { champions: [], drawings: [] } });
  const [deal] = useState(() => dealer(scenes));
  /** How many scenes have played since each one last did. */
  const since = useRef(new Map<Scene, number>());
  const cutShort = useRef(() => undefined as void);
  const any = !!people?.length;

  useEffect(() => {
    latest.current = { people: people || [], extras: { champions, drawings } };
    // A drawing that has just arrived doesn't wait for the scene that is playing to finish.
    if (scenes.some((scene) => scene.breaking?.(latest.current.extras))) cutShort.current();
  }, [people, champions, drawings]);

  const next = useRef(() => undefined as void);
  useEffect(() => {
    next.current = () => {
      const { people: pool, extras } = latest.current;
      // /tv?scene=pong plays one scene over and over, for trying it out.
      const asked = new URLSearchParams(window.location.search).get('scene');
      const ready = (s: Scene) => (!s.ready || s.ready(pool, extras)) && (!asked || s.name === asked);
      const waited = (s: Scene) => since.current.get(s) ?? 99;
      const pressing = scenes.find((s) => ready(s) && s.due?.(pool, extras, waited(s)));
      const scene = pool.length ? pressing || deal(ready) || deal((s) => !s.ready || s.ready(pool, extras)) : undefined;
      if (!scene) return setShow(null);
      scenes.forEach((s) => since.current.set(s, s === scene ? 0 : waited(s) + 1));
      setShow((before) => {
        const side = scene.card || (Math.random() < 0.5 ? 'top' : 'bottom');
        const corners = CORNERS.filter((corner) => corner.startsWith(side) && corner !== before?.corner);
        return {
          run: (before?.run || 0) + 1,
          scene,
          actors: scene.cast(pool, extras).slice(0, MAX_CAST),
          corner: corners[Math.floor(Math.random() * corners.length)],
        };
      });
    };
  }, [deal]);

  // The first scene, once the faces are known. After that each scene calls for the next.
  useEffect(() => {
    if (any && !still) next.current();
  }, [any, still]);

  useLayoutEffect(() => {
    const root = layer.current;
    if (!root || !show) return;
    const w = root.clientWidth;
    const h = root.clientHeight;
    const u = Math.min(w / 100, h / 56.25);
    const sprites = Array.from(root.children).map(
      (el, i): Sprite => ({
        el: el as HTMLElement,
        person: show.actors[i].person,
        x: -9999,
        y: -9999,
        rot: 0,
        scale: 1,
        alpha: 1,
        z: 0,
        size: 9 * u,
        vx: 0,
        vy: 0,
        n: [],
      }),
    );
    const words = caption.current;
    const tidying: (() => void)[] = [];
    const stage: Stage = {
      w,
      h,
      u,
      sprites,
      root,
      after: (tidy) => void tidying.push(tidy),
      say(text) {
        if (!words || words.textContent === text) return;
        words.textContent = text;
        // Plays the pop again for the new words.
        words.style.animation = 'none';
        void words.offsetWidth;
        words.style.animation = '';
      },
      pop: (x, y, count = 20) => burst(x, y, COLORS, count, 26 * u),
      party: () => confetti(COLORS, 70),
    };

    let frame = 0;
    let leaving: ReturnType<typeof setTimeout> | undefined;
    let last = performance.now();
    let t = 0;
    const leave = () => {
      if (leaving) return;
      root.dataset.leaving = 'yes';
      stage.say('');
      leaving = setTimeout(() => next.current(), LEAVE_MS);
    };

    const tidy = () => {
      for (const one of tidying.splice(0)) {
        try {
          one();
        } catch {
          // Whatever a scene left behind goes with its faces anyway.
        }
      }
    };

    const drawn: { alpha: number; z: number }[] = sprites.map(() => ({ alpha: -1, z: -1 }));
    let step: (dt: number, t: number) => void;
    try {
      step = show.scene.start(stage, latest.current.extras);
    } catch {
      leave();
      return () => {
        clearTimeout(leaving);
        tidy();
      };
    }
    // A scene with news of its own is never cut short by more of it.
    cutShort.current = show.scene.breaking ? () => undefined : leave;
    const seconds = typeof show.scene.seconds === 'number' ? show.scene.seconds : show.scene.seconds(sprites.length);

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      // A TV that drops frames must not make faces jump, so a frame never counts for more than a twentieth of a second.
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (document.hidden) return;
      t += dt;
      try {
        step(dt, t);
      } catch {
        // A scene that goes wrong is skipped, so the screen can never freeze.
        cancelAnimationFrame(frame);
        return leave();
      }
      sprites.forEach((s, i) => {
        const half = s.size / 2;
        s.el.style.transform = `translate3d(${(s.x - half).toFixed(1)}px,${(s.y - half).toFixed(1)}px,0) rotate(${s.rot.toFixed(1)}deg) scale(${s.scale.toFixed(3)})`;
        if (drawn[i].alpha !== s.alpha) s.el.style.opacity = String((drawn[i].alpha = s.alpha));
        if (drawn[i].z !== s.z) s.el.style.zIndex = String((drawn[i].z = s.z));
      });
      if (t >= seconds) leave();
    };
    frame = requestAnimationFrame(tick);
    // Sizes are worked out once per scene, so a resized window moves on to a fresh one.
    window.addEventListener('resize', leave);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(leaving);
      window.removeEventListener('resize', leave);
      cutShort.current = () => undefined;
      stage.say('');
      tidy();
    };
  }, [show]);

  if (!show) return <>{people ? children : null}</>;

  return (
    <div className={styles.saver} data-scene={show.scene.name} data-corner={show.corner} data-words={show.scene.words}>
      <div key={show.run} ref={layer} className={styles.layer} aria-hidden="true">
        {show.actors.map((actor, i) => (
          <div key={i} className={styles.sprite}>
            <i className={styles.deco} />
            <span className={styles.pic}>
              <Face person={actor.person} />
            </span>
            <b className={styles.name}>{actor.label || actor.person.name}</b>
          </div>
        ))}
      </div>
      <p ref={caption} className={styles.caption} aria-hidden="true" />
      <div className={styles.card}>
        <JoinQr code={null} className={styles.qr} />
        <div>
          <h2>Scan to play</h2>
          <p>
            or open <strong>{site}/games</strong>
          </p>
        </div>
      </div>
    </div>
  );
}
