// The drawing surface for Sketch and Guess. A drawing here isn't a line of paint: loose dots
// drift over the pad, and wherever the pen goes they fly in and thread themselves onto the
// line like beads. The same code draws on the artist's phone and replays on every other screen.
//
// Positions are whole numbers from 0 to 1000 across the pad, so a drawing looks the same on
// a phone and on a TV. Plain 2D canvas, no libraries, nothing newer than old TV browsers have.

import { INKS, SIZES, hexOf, seenOn } from '../../../lib/games/ink';
import type { View } from './view';

export { INKS, SIZES };

/**
 * One change to the drawing, small enough to send often:
 *   ['s', stroke, ink, size, x, y, x, y, ...]  add points to a stroke (starting it if new)
 *   ['u', stroke]                              take a stroke away
 *   ['c']                                      wipe the pad
 */
export type Op = (string | number)[];

export const UNITS = 1000;

export type Ink = {
  /** Applies a change now. With `fly` the dots fly in; without, they are simply there. */
  draw(op: Op, fly?: boolean): void;
  /** Plays changes that took `ms` to draw, at the speed they were drawn. */
  feed(ms: number, ops: Op[]): void;
  /** Empties the pad without any show. */
  reset(): void;
  /** Gathers dots into a word over the faded drawing, or lets them go again with null. */
  spell(text: string | null, ink?: number): void;
  /** A burst of sparks in an ink colour. */
  celebrate(ink: number): void;
  strokes(): number;
  /** Zooms in on part of the pad, for the person drawing. */
  look(view: View): void;
  destroy(): void;
};

type Bead = { x: number; y: number; on: boolean };
type Stroke = { id: number; ink: number; size: number; points: number[]; beads: Bead[]; carry: number };
type Loose = { x: number; y: number; vx: number; vy: number; r: number; alpha: number; shown: number; seed: number; ink: number };
type Flyer = { fromX: number; fromY: number; bendX: number; bendY: number; stroke: Stroke; bead: Bead; age: number; life: number };
type Letter = { x: number; y: number; toX: number; toY: number; wait: number; r: number };
type Spark = { x: number; y: number; vx: number; vy: number; r: number; age: number; life: number; color: string };
type Event = { at: number; op: Op };

const TAU = Math.PI * 2;
const rand = (low: number, high: number) => low + Math.random() * (high - low);
const FONT = "Unbounded, 'Arial Black', Arial, sans-serif";

const calm = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Finds the CSS colour for an ink number on `element`, which depends on dark or light. */
export function inkColors(element: Element) {
  const style = getComputedStyle(element);
  const read = (name: string, otherwise: string) => style.getPropertyValue(name).trim() || otherwise;
  const quick = Array.from({ length: INKS }, (_, i) => read(`--ink${i}`, '#fff'));
  const named = read('--pad', '');
  const pad = /^#[0-9a-f]{6}$/i.test(named) ? named : '#050507';
  const others = new Map<number, string>();
  return (ink: number) => {
    const hex = hexOf(ink);
    if (!hex) return quick[Math.abs(ink | 0) % INKS];
    let color = others.get(ink);
    if (!color) others.set(ink, (color = seenOn(hex, pad)));
    return color;
  };
}

export function createInk(canvas: HTMLCanvasElement): Ink {
  const context = canvas.getContext('2d')!;
  const baked = document.createElement('canvas');
  const bake = baked.getContext('2d')!;
  const still = calm();

  let width = 1; // CSS pixels
  let height = 1;
  let ratio = 1;
  let colorOf = inkColors(canvas);
  let view: View = { zoom: 1, x: 0, y: 0 };
  let bakedView = view; // what `baked` was last painted for
  let bakedAt = 0;
  let bakeCost = 0;
  let dotColor = '#888';
  let order: Stroke[] = [];
  let byId = new Map<number, Stroke>();
  let loose: Loose[] = [];
  let flyers: Flyer[] = [];
  let sparks: Spark[] = [];
  let letters: Letter[] | null = null;
  let letterInk = 1;
  let spelled = 0; // 0 to 1: how far the drawing has faded behind the word
  let pen: { x: number; y: number; ink: number; at: number } | null = null;
  let events: Event[] = [];
  let playhead = 0;
  let scheduled = 0;
  let last = performance.now();
  let frame = 0;
  let stopped = false;

  // Places on the pad, and lengths, in CSS pixels.
  const px = (units: number) => ((units - view.x) / UNITS) * width * view.zoom;
  const py = (units: number) => ((units - view.y) / UNITS) * height * view.zoom;
  const long = (units: number) => (units / UNITS) * width * view.zoom;
  const wanted = () => (still ? 0 : Math.round(Math.min(280, Math.max(70, (width * height) / 1500))));

  function readColors() {
    const style = getComputedStyle(canvas);
    colorOf = inkColors(canvas);
    dotColor = style.getPropertyValue('--dot').trim() || '#888';
  }

  function newLoose(anywhere = true): Loose {
    return {
      x: rand(0, width),
      y: rand(0, height),
      vx: rand(-9, 9),
      vy: rand(-9, 9),
      r: rand(1.1, 2.4) * Math.max(1, width / 520),
      alpha: rand(0.25, 0.75),
      shown: anywhere ? 1 : 0,
      seed: rand(0, TAU),
      ink: -1,
    };
  }

  // ---- the settled drawing

  // Mid-zoom the settled drawing is only stretched, and painted again a few times a second.
  // Whatever lands in between is picked up by that repaint.

  function softLine(stroke: Stroke, from: number) {
    if (bakedView !== view) return;
    const points = stroke.points;
    bake.strokeStyle = colorOf(stroke.ink);
    bake.fillStyle = colorOf(stroke.ink);
    bake.globalAlpha = 0.5;
    bake.lineWidth = long(stroke.size) * 0.8;
    bake.lineCap = 'round';
    bake.lineJoin = 'round';
    if (points.length === 2) {
      bake.beginPath();
      bake.arc(px(points[0]), py(points[1]), long(stroke.size) * 0.4, 0, TAU);
      bake.fill();
    } else if (points.length - from >= 2) {
      const start = Math.max(0, from - 2);
      bake.beginPath();
      bake.moveTo(px(points[start]), py(points[start + 1]));
      for (let i = start + 2; i < points.length; i += 2) bake.lineTo(px(points[i]), py(points[i + 1]));
      bake.stroke();
    }
    bake.globalAlpha = 1;
  }

  function stamp(stroke: Stroke, bead: Bead) {
    if (bakedView !== view) return;
    bake.fillStyle = colorOf(stroke.ink);
    bake.beginPath();
    bake.arc(px(bead.x), py(bead.y), Math.max(0.9, long(stroke.size) / 2), 0, TAU);
    bake.fill();
  }

  function rebake() {
    const began = performance.now();
    bakedView = view;
    bake.setTransform(ratio, 0, 0, ratio, 0, 0);
    bake.clearRect(0, 0, width, height);
    for (const stroke of order) {
      softLine(stroke, 0);
      for (const bead of stroke.beads) if (bead.on) stamp(stroke, bead);
    }
    bakedAt = performance.now();
    bakeCost = bakedAt - began;
  }

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const scale = box.width / width;
    width = box.width;
    height = box.height;
    ratio = Math.min(2, window.devicePixelRatio || 1);
    for (const target of [canvas, baked]) {
      target.width = Math.round(width * ratio);
      target.height = Math.round(height * ratio);
    }
    readColors();
    loose.forEach((dot) => ((dot.x *= scale), (dot.y *= scale)));
    while (loose.length < wanted()) loose.push(newLoose());
    rebake();
  }

  // ---- adding to the drawing

  /** Takes a loose dot from near a point and sends it to a bead's place. */
  function send(stroke: Stroke, bead: Bead) {
    const toX = px(bead.x);
    const toY = py(bead.y);
    let taken = -1;
    let nearest = Infinity;
    for (let tries = 0; tries < 7 && loose.length; tries++) {
      const i = (Math.random() * loose.length) | 0;
      const away = Math.hypot(loose[i].x - toX, loose[i].y - toY);
      if (loose[i].shown > 0.4 && away < nearest) [taken, nearest] = [i, away];
    }
    let fromX: number;
    let fromY: number;
    if (taken >= 0 && nearest < width * 0.45 && loose.length > wanted() * 0.35) {
      [fromX, fromY] = [loose[taken].x, loose[taken].y];
      loose[taken] = newLoose(false); // another drifts in to take its place
    } else {
      const angle = rand(0, TAU);
      const reach = rand(0.08, 0.2) * width;
      [fromX, fromY] = [toX + Math.cos(angle) * reach, toY + Math.sin(angle) * reach];
    }
    const far = Math.hypot(toX - fromX, toY - fromY);
    const swing = rand(-0.35, 0.35) * far;
    flyers.push({
      fromX,
      fromY,
      bendX: (fromX + toX) / 2 - ((toY - fromY) / (far || 1)) * swing,
      bendY: (fromY + toY) / 2 + ((toX - fromX) / (far || 1)) * swing,
      stroke,
      bead,
      age: 0,
      life: Math.min(0.5, 0.2 + far / 900) * rand(0.85, 1.2),
    });
  }

  function place(stroke: Stroke, x: number, y: number, fly: boolean) {
    const bead = { x, y, on: !fly || still };
    stroke.beads.push(bead);
    if (bead.on) stamp(stroke, bead);
    else send(stroke, bead);
  }

  function addPoints(id: number, ink: number, size: number, coords: number[], fly: boolean) {
    let stroke = byId.get(id);
    if (!stroke) {
      stroke = { id, ink, size: SIZES[size] || SIZES[1], points: [], beads: [], carry: 0 };
      byId.set(id, stroke);
      order.push(stroke);
    }
    const gap = Math.max(stroke.size * 1.25, 5);
    const from = stroke.points.length;
    for (let i = 0; i + 1 < coords.length; i += 2) {
      const x = coords[i];
      const y = coords[i + 1];
      const count = stroke.points.length;
      if (!count) place(stroke, x, y, fly);
      else {
        const lastX = stroke.points[count - 2];
        const lastY = stroke.points[count - 1];
        const length = Math.hypot(x - lastX, y - lastY);
        let along = gap - stroke.carry;
        for (; along <= length; along += gap) {
          place(stroke, lastX + ((x - lastX) * along) / length, lastY + ((y - lastY) * along) / length, fly);
        }
        stroke.carry = length - (along - gap);
      }
      stroke.points.push(x, y);
    }
    softLine(stroke, from);
    if (fly && stroke.points.length) {
      const count = stroke.points.length;
      pen = { x: px(stroke.points[count - 2]), y: py(stroke.points[count - 1]), ink: stroke.ink, at: performance.now() };
    }
  }

  /** Lets some of a stroke's beads float away as loose dots again. */
  function release(strokes: Stroke[], most: number) {
    if (still) return;
    const beads = strokes.flatMap((stroke) => stroke.beads.filter((bead) => bead.on).map((bead) => ({ bead, stroke })));
    const step = Math.max(1, beads.length / most);
    for (let i = 0; i < beads.length; i += step) {
      const { bead, stroke } = beads[Math.floor(i)];
      const angle = rand(0, TAU);
      const speed = rand(40, 190) * Math.max(1, width / 520);
      loose.push({ ...newLoose(), x: px(bead.x), y: py(bead.y), vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, alpha: 0.9, ink: stroke.ink });
    }
  }

  function draw(op: Op, fly = false) {
    if (op[0] === 's') addPoints(op[1] as number, op[2] as number, op[3] as number, op.slice(4) as number[], fly);
    else if (op[0] === 'u') {
      const stroke = byId.get(op[1] as number);
      if (!stroke) return;
      if (fly) release([stroke], 70);
      byId.delete(stroke.id);
      order = order.filter((other) => other !== stroke);
      flyers = flyers.filter((flyer) => flyer.stroke !== stroke);
      rebake();
    } else if (op[0] === 'c') {
      if (fly) release(order, 220);
      empty();
    }
  }

  function empty() {
    order = [];
    byId = new Map();
    flyers = [];
    pen = null;
    rebake();
  }

  // ---- playing back someone else's drawing

  function feed(ms: number, ops: Op[]) {
    const length = Math.max(0, Math.min(1500, ms));
    const start = Math.max(playhead, scheduled);
    const points = ops.reduce((sum, op) => sum + (op[0] === 's' ? (op.length - 4) / 2 : 0), 0) || 1;
    let done = 0;
    for (const op of ops) {
      if (op[0] !== 's') {
        events.push({ at: start + (done / points) * length, op });
        continue;
      }
      // One point at a time, so the line grows instead of jumping.
      for (let i = 4; i + 1 < op.length; i += 2) {
        events.push({ at: start + (done / points) * length, op: [op[0], op[1], op[2], op[3], op[i], op[i + 1]] });
        done += 1;
      }
    }
    scheduled = start + length;
  }

  function play(step: number) {
    if (!events.length) {
      playhead = scheduled;
      return;
    }
    // Fall behind and it hurries to catch up.
    const behind = scheduled - playhead;
    playhead += step * 1000 * Math.max(1, Math.min(8, behind / 600));
    let ready = 0;
    while (ready < events.length && events[ready].at <= playhead) ready += 1;
    for (const event of events.splice(0, ready)) draw(event.op, true);
  }

  // ---- the answer, spelled in dots

  function spell(text: string | null, ink = 1) {
    if (!text || still) {
      // The word's dots become loose dots and wander off.
      for (const letter of letters || []) {
        if (loose.length < wanted() * 1.6) loose.push({ ...newLoose(), x: letter.x, y: letter.y, vx: rand(-60, 60), vy: rand(-60, 60), ink: letterInk });
      }
      letters = null;
      return;
    }
    letterInk = ink;
    const words = text.toUpperCase().split(' ');
    const lines = text.length > 9 && words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [words.join(' ')];
    const scale = Math.min(1, 520 / width);
    const w = Math.max(2, Math.ceil(width * scale));
    const h = Math.max(2, Math.ceil(height * scale));
    const sheet = document.createElement('canvas');
    sheet.width = w;
    sheet.height = h;
    const g = sheet.getContext('2d');
    if (!g) return;
    g.font = `900 100px ${FONT}`;
    const widest = Math.max(...lines.map((line) => g.measureText(line).width));
    const size = Math.min(((0.86 * w) / widest) * 100, h * 0.24);
    g.font = `900 ${size}px ${FONT}`;
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    const top = (h - size * 0.72 - size * 0.95 * (lines.length - 1)) / 2;
    lines.forEach((line, i) => g.fillText(line, w / 2, top + size * 0.72 + i * size * 0.95));
    const pixels = g.getImageData(0, 0, w, h).data;
    const filled: number[] = [];
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 128) filled.push((i - 3) / 4);
    if (!filled.length) return;

    // Start from the loose dots and from the drawing itself, so the picture seems to turn into its name.
    const sources: { x: number; y: number }[] = loose.map((dot) => ({ x: dot.x, y: dot.y }));
    for (const stroke of order) for (const bead of stroke.beads) sources.push({ x: px(bead.x), y: py(bead.y) });
    // Evenly spread over the letters, so even a long word stays readable.
    const count = Math.min(2000, Math.max(900, Math.round(filled.length / 5)));
    const r = Math.max(1.1, (size / scale) * 0.03);
    letters = Array.from({ length: count }, (_, i) => {
      const pixel = filled[Math.floor(((i + Math.random()) * filled.length) / count)];
      const source = sources.length ? sources[(Math.random() * sources.length) | 0] : { x: rand(0, width), y: rand(0, height) };
      const toX = ((pixel % w) + Math.random()) / scale;
      return { x: source.x, y: source.y, toX, toY: (((pixel / w) | 0) + Math.random()) / scale, wait: (toX / width) * 0.45 + rand(0, 0.15), r: r * rand(0.8, 1.15) };
    });
    loose = loose.slice(0, Math.round(wanted() * 0.4));
  }

  function celebrate(ink: number) {
    if (still) return;
    const big = Math.max(1, width / 520);
    for (let i = 0; i < 110; i++) {
      const angle = rand(0, TAU);
      const speed = rand(120, 520) * big;
      sparks.push({
        x: width / 2 + Math.cos(angle) * width * 0.05,
        y: height / 2 + Math.sin(angle) * height * 0.05,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120 * big,
        r: rand(2, 5.5) * big,
        age: 0,
        life: rand(0.7, 1.5),
        color: i % 3 ? colorOf(ink) : colorOf(0),
      });
    }
  }

  // ---- every frame

  function tick(now: number) {
    if (stopped) return;
    frame = requestAnimationFrame(tick);
    const step = Math.min(0.05, (now - last) / 1000);
    last = now;
    play(step);

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    spelled += ((letters ? 1 : 0) - spelled) * Math.min(1, step * 5);
    context.globalAlpha = 1 - spelled * 0.82;
    if (bakedView !== view && now - bakedAt > Math.max(80, bakeCost * 4)) rebake();
    const stretch = view.zoom / bakedView.zoom;
    context.drawImage(baked, px(bakedView.x), py(bakedView.y), width * stretch, height * stretch);

    // Loose dots drift, lean toward a moving pen, and bounce softly off the edges.
    const pulling = pen && now - pen.at < 260 ? pen : null;
    const reach = width * 0.3;
    if (loose.length > wanted() * 1.2 && !letters) loose.splice(0, 1);
    while (loose.length < wanted() && !letters) loose.push(newLoose(false));
    for (const dot of loose) {
      if (pulling) {
        const dx = pulling.x - dot.x;
        const dy = pulling.y - dot.y;
        const away = Math.hypot(dx, dy);
        if (away < reach && away > 4) {
          const pull = (1 - away / reach) * 520 * step;
          dot.vx += (dx / away) * pull;
          dot.vy += (dy / away) * pull;
        }
      }
      dot.vx += Math.cos(dot.seed + now / 1700) * 5 * step;
      dot.vy += Math.sin(dot.seed * 1.7 + now / 2100) * 5 * step;
      const speed = Math.hypot(dot.vx, dot.vy);
      const drag = speed > 16 ? Math.exp(-2.4 * step) : 1;
      dot.vx *= drag;
      dot.vy *= drag;
      dot.x += dot.vx * step;
      dot.y += dot.vy * step;
      if ((dot.x < 0 && dot.vx < 0) || (dot.x > width && dot.vx > 0)) dot.vx *= -1;
      if ((dot.y < 0 && dot.vy < 0) || (dot.y > height && dot.vy > 0)) dot.vy *= -1;
      dot.shown = Math.min(1, dot.shown + step * 1.5);
      // A dot freed from a line keeps its colour for a moment.
      if (dot.ink >= 0 && speed < 30) dot.ink = -1;
      context.globalAlpha = dot.alpha * dot.shown * (0.75 + 0.25 * Math.sin(dot.seed + now / 600));
      context.fillStyle = dot.ink >= 0 ? colorOf(dot.ink) : dotColor;
      context.beginPath();
      context.arc(dot.x, dot.y, dot.r, 0, TAU);
      context.fill();
    }

    // Dots on their way to the line.
    for (const flyer of flyers) {
      flyer.age += step;
      const t = Math.min(1, flyer.age / flyer.life);
      const eased = 1 - (1 - t) * (1 - t) * (1 - t);
      const toX = px(flyer.bead.x);
      const toY = py(flyer.bead.y);
      const a = (1 - eased) * (1 - eased);
      const b = 2 * (1 - eased) * eased;
      const c = eased * eased;
      const x = a * flyer.fromX + b * flyer.bendX + c * toX;
      const y = a * flyer.fromY + b * flyer.bendY + c * toY;
      if (t >= 1) {
        flyer.bead.on = true;
        stamp(flyer.stroke, flyer.bead);
      }
      context.globalAlpha = 0.35 + 0.65 * t;
      context.fillStyle = colorOf(flyer.stroke.ink);
      context.beginPath();
      context.arc(x, y, Math.max(1, (long(flyer.stroke.size) / 2) * (0.5 + 0.5 * t)), 0, TAU);
      context.fill();
    }
    flyers = flyers.filter((flyer) => !flyer.bead.on);

    // A ring where the pen is, so people watching can follow it.
    if (pulling) {
      const fade = 1 - (now - pulling.at) / 260;
      context.globalAlpha = 0.5 * fade;
      context.strokeStyle = colorOf(pulling.ink);
      context.lineWidth = Math.max(1.5, width / 300);
      context.beginPath();
      context.arc(pulling.x, pulling.y, width * 0.022 * (1.6 - 0.6 * fade), 0, TAU);
      context.stroke();
    }

    if (letters) {
      context.fillStyle = colorOf(letterInk);
      for (const letter of letters) {
        if (letter.wait > 0) letter.wait -= step;
        else {
          const pull = Math.min(1, step * 7);
          letter.x += (letter.toX - letter.x) * pull;
          letter.y += (letter.toY - letter.y) * pull;
        }
        const jitter = Math.sin(now / 300 + letter.toX) * 0.4;
        context.globalAlpha = letter.wait > 0 ? 0.5 : 1;
        context.beginPath();
        context.arc(letter.x + jitter, letter.y + jitter, letter.r, 0, TAU);
        context.fill();
      }
    }

    if (sparks.length) {
      sparks = sparks.filter((spark) => (spark.age += step) < spark.life);
      for (const spark of sparks) {
        const drag = Math.exp(-1.8 * step);
        spark.vx *= drag;
        spark.vy = spark.vy * drag + 520 * step;
        spark.x += spark.vx * step;
        spark.y += spark.vy * step;
        context.globalAlpha = Math.min(1, (spark.life - spark.age) * 2.5);
        context.fillStyle = spark.color;
        context.beginPath();
        context.arc(spark.x, spark.y, spark.r, 0, TAU);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  const onResize = () => resize();
  const theme = window.matchMedia('(prefers-color-scheme: light)');
  const onTheme = () => {
    readColors();
    rebake();
  };
  const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize);
  watcher?.observe(canvas);
  window.addEventListener('resize', onResize);
  theme.addEventListener?.('change', onTheme);
  resize();
  frame = requestAnimationFrame(tick);

  return {
    draw,
    feed,
    reset() {
      events = [];
      scheduled = playhead;
      sparks = [];
      letters = null;
      empty();
    },
    spell,
    celebrate,
    strokes: () => order.length,
    look(next) {
      view = next;
    },
    destroy() {
      stopped = true;
      cancelAnimationFrame(frame);
      watcher?.disconnect();
      window.removeEventListener('resize', onResize);
      theme.removeEventListener?.('change', onTheme);
    },
  };
}
