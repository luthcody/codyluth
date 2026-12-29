'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import games from '../games.module.scss';
import { showError } from '../guess-who/api';
import styles from './cropper.module.scss';
import { Area, cut, open } from './pictures';

const SHAPE = 4 / 5; // width over height, the same as the cartoons
const SMALLEST = 120; // the fewest pixels across that still make a recognizable face
const MAX_ZOOM = 12;

type Options = {
  /** What to call the picture if it can't be opened. */
  label: string;
  /** Lets one photo be cut into several people. */
  several?: boolean;
  /** How many more photos are waiting for their turn. */
  after?: number;
};
type Cropped = {
  pictures: Blob[];
  /** They'd rather not crop the photos still waiting. */
  restWhole: boolean;
};
type Job = Options & { url: string; image: HTMLImageElement; finish: (result: Cropped | null) => void };

/**
 * A full-screen step for cropping a photo to one person. Render the first value somewhere on the page, and
 * call the second with a picture. It gives back what was cut out, ready to upload, or null if they backed out.
 */
export function useCropper() {
  const [job, setJob] = useState<Job | null>(null);
  const crop = useCallback(async (picture: Blob, options: Options) => {
    const url = URL.createObjectURL(picture);
    try {
      const image = await open(url, options.label);
      return await new Promise<Cropped | null>((finish) => setJob({ ...options, url, image, finish }));
    } finally {
      setJob(null);
      URL.revokeObjectURL(url);
    }
  }, []);
  // Straight into the body, so it isn't styled by, or part of, the form it was opened from.
  return [job && createPortal(<Cropper key={job.url} {...job} />, document.body), crop] as const;
}

/** The point of the picture in the middle of the frame, in its own pixels, and how far it's zoomed in. */
type View = { x: number; y: number; zoom: number };

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function Cropper({ url, image, several, after = 0, finish }: Job) {
  const { naturalWidth, naturalHeight } = image;
  // The largest frame-shaped piece of the picture, which is what shows before zooming.
  const widest = Math.min(naturalWidth, naturalHeight * SHAPE);
  const maxZoom = clamp(widest / SMALLEST, 1, MAX_ZOOM);

  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const [frameWidth, setFrameWidth] = useState(0);
  const [view, setView] = useState<View>({ x: naturalWidth / 2, y: naturalHeight / 2, zoom: 1 });
  const [done, setDone] = useState<{ blob: Blob; url: string }[]>([]);
  const [busy, setBusy] = useState(false);

  const scale = (frameWidth / widest) * view.zoom; // screen pixels for each of the picture's

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.focus(); // not the first button
    const box = frame.current!;
    const measure = () => setFrameWidth(box.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => {
      observer.disconnect();
      element.close();
    };
  }, []);

  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((one) => URL.revokeObjectURL(one)), []);

  /** Keeps the frame filled, whatever they do. */
  const settle = useCallback(
    ({ x, y, zoom }: View): View => {
      const near = clamp(zoom, 1, maxZoom);
      const halfWidth = widest / near / 2;
      const halfHeight = halfWidth / SHAPE;
      return {
        x: clamp(x, halfWidth, naturalWidth - halfWidth),
        y: clamp(y, halfHeight, naturalHeight - halfHeight),
        zoom: near,
      };
    },
    [maxZoom, widest, naturalWidth, naturalHeight],
  );

  /** Zooms while keeping one spot on the screen still, then moves by some pixels. `at` counts from the frame's middle. */
  const move = useCallback(
    (by: number, at = { x: 0, y: 0 }, dx = 0, dy = 0) =>
      setView((now) => {
        const before = (frameWidth / widest) * now.zoom;
        const zoom = clamp(now.zoom * by, 1, maxZoom);
        const next = (frameWidth / widest) * zoom;
        return settle({
          x: now.x + at.x / before - (at.x + dx) / next,
          y: now.y + at.y / before - (at.y + dy) / next,
          zoom,
        });
      }),
    [frameWidth, widest, maxZoom, settle],
  );

  const fromMiddle = (x: number, y: number) => {
    const box = frame.current!.getBoundingClientRect();
    return { x: x - box.left - box.width / 2, y: y - box.top - box.height / 2 };
  };

  // React can't stop the page from scrolling on its own wheel events.
  useEffect(() => {
    const element = stage.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      move(Math.exp(-clamp(event.deltaY, -80, 80) * 0.004), fromMiddle(event.clientX, event.clientY));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [move]);

  const middleOf = (points: { x: number; y: number }[]) => ({
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
  });
  const spread = ([a, b]: { x: number; y: number }[]) => (b ? Math.hypot(a.x - b.x, a.y - b.y) : 0);

  const onPointerMove = (event: React.PointerEvent) => {
    if (!fingers.current.has(event.pointerId)) return;
    const before = Array.from(fingers.current.values()).slice(0, 2);
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const now = Array.from(fingers.current.values()).slice(0, 2);
    const from = middleOf(before);
    const to = middleOf(now);
    move(spread(before) && spread(now) ? spread(now) / spread(before) : 1, fromMiddle(from.x, from.y), to.x - from.x, to.y - from.y);
  };
  const lift = (event: React.PointerEvent) => fingers.current.delete(event.pointerId);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = 24;
    const moves: Record<string, () => void> = {
      ArrowLeft: () => move(1, undefined, step, 0),
      ArrowRight: () => move(1, undefined, -step, 0),
      ArrowUp: () => move(1, undefined, 0, step),
      ArrowDown: () => move(1, undefined, 0, -step),
      '+': () => move(1.15),
      '=': () => move(1.15),
      '-': () => move(1 / 1.15),
    };
    if (!moves[event.key]) return;
    event.preventDefault();
    moves[event.key]();
  };

  const framed = (): Area => {
    const width = widest / view.zoom;
    const height = width / SHAPE;
    return { x: view.x - width / 2, y: view.y - height / 2, width, height };
  };

  /** Runs one of the buttons, unless another is still working. */
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      showError(error);
    }
    setBusy(false);
  };
  const pictures = done.map((one) => one.blob);

  const use = () => run(async () => finish({ pictures: [...pictures, await cut(image, framed())], restWhole: false }));
  const another = () =>
    run(async () => {
      const blob = await cut(image, framed());
      const preview = URL.createObjectURL(blob);
      urls.current.push(preview);
      setDone([...done, { blob, url: preview }]);
    });
  const whole = (restWhole: boolean) =>
    run(async () =>
      finish({ pictures: [await cut(image, { x: 0, y: 0, width: naturalWidth, height: naturalHeight })], restWhole }),
    );

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      className={`${games.page} ${styles.cropper}`}
      aria-labelledby="crop-title"
      onCancel={(event) => {
        event.preventDefault();
        finish(null);
      }}
    >
      <header>
        <h2 id="crop-title">{done.length ? 'Who else?' : several ? 'Fit one person in the frame' : 'Fit your face in the frame'}</h2>
        <button type="button" className={games.textButton} onClick={() => finish(null)}>
          {after ? 'Skip photo' : 'Cancel'}
        </button>
      </header>

      <div
        ref={stage}
        className={styles.stage}
        role="group"
        aria-label="Photo. Use the arrow keys to move it, and plus and minus to zoom."
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        }}
        onPointerMove={onPointerMove}
        onPointerUp={lift}
        onPointerCancel={lift}
      >
        <div ref={frame} className={styles.frame}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture that only exists on this device so far */}
          <img
            src={url}
            alt=""
            draggable={false}
            style={{
              width: naturalWidth * scale,
              height: naturalHeight * scale,
              transform: `translate(${frameWidth / 2 - view.x * scale}px, ${frameWidth / SHAPE / 2 - view.y * scale}px)`,
            }}
          />
          <span key={done.length} className={`${styles.window} ${done.length ? styles.snip : ''}`} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
        </div>
      </div>

      <footer>
        {maxZoom > 1 && (
          <label className={styles.zoom}>
            <span>Zoom</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.005}
              value={Math.log(view.zoom) / Math.log(maxZoom)}
              onChange={(event) => {
                const zoom = maxZoom ** Number(event.target.value);
                setView((now) => settle({ ...now, zoom }));
              }}
            />
          </label>
        )}
        {done.length > 0 && (
          <div className={styles.tray} aria-label={`${done.length} cut out so far`} role="img">
            {done.map((one) => (
              // eslint-disable-next-line @next/next/no-img-element -- as above
              <img key={one.url} src={one.url} alt="" />
            ))}
          </div>
        )}
        <div className={styles.buttons}>
          <button type="button" className={games.primary} disabled={busy} onClick={use}>
            {done.length ? 'Use this one too' : 'Use this'}
          </button>
          {several && (
            <button type="button" className={games.secondary} disabled={busy} onClick={another}>
              {done.length ? 'And another' : 'Use this, then add someone else'}
            </button>
          )}
        </div>
        <div className={styles.extras}>
          {done.length > 0 ? (
            <button type="button" className={games.textButton} disabled={busy} onClick={() => finish({ pictures, restWhole: false })}>
              That&apos;s everyone
            </button>
          ) : (
            <>
              <button type="button" className={games.textButton} disabled={busy} onClick={() => whole(false)}>
                Use the whole photo
              </button>
              {after > 0 && (
                <button type="button" className={games.textButton} disabled={busy} onClick={() => whole(true)}>
                  Use all {after + 1} without cropping
                </button>
              )}
            </>
          )}
        </div>
      </footer>
    </dialog>
  );
}
