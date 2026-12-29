// The family's drawings on the TV. People draw on their phones at /games/draw, and two
// scenes show the results: one drawing made again line by line, with whoever drew it
// holding the pen, and a wall of them going by like a gallery.

import { api } from '../../games/guess-who/api';
import { Drawing, Stroke, loadStrokes, paint, pointsIn } from '../../games/draw/drawings';
import { createInk } from '../../games/sketch/ink';
import styles from './gallery.module.scss';
import { Scene, Sprite, clamp, ease, pick, resize, shuffle, spring } from './stage';

/** A drawing together with its lines, ready to show. */
export type Artwork = Drawing & { strokes: Stroke[] };

/** Drawings this TV has heard of. Null until it has asked once, so that old ones aren't news. */
let known: Set<string> | null = null;
/** Drawings that arrived while the TV was on, and haven't been shown yet. */
let fresh: string[] = [];
/** How many times each has been on the easel, so they all get a turn. */
const turns = new Map<string, number>();

/** Asked for every few seconds. Lines are only fetched for drawings the TV hasn't seen before. */
export async function loadArtworks(): Promise<Artwork[]> {
  const { drawings } = await api<{ drawings: Drawing[] }>('/drawings');
  const works: Artwork[] = [];
  // A few at a time, so a TV that has just been switched on doesn't ask for sixty things at once.
  for (let i = 0; i < drawings.length; i += 6) {
    const batch = await Promise.all(
      drawings.slice(i, i + 6).map((drawing) =>
        loadStrokes(drawing.id).then(
          (strokes) => ({ ...drawing, strokes }),
          () => null, // taken down a moment ago
        ),
      ),
    );
    works.push(...batch.filter((work): work is Artwork => !!work && work.strokes.length > 0));
  }
  noteArrivals(works);
  return works;
}

/** Works out which drawings are new since the last look. */
export function noteArrivals(works: { id: string }[]) {
  const ids = new Set(works.map((work) => work.id));
  // Oldest first, so several that arrive together are shown in the order they were sent.
  if (known) for (const work of works.slice().reverse()) if (!known.has(work.id) && !fresh.includes(work.id)) fresh.push(work.id);
  fresh = fresh.filter((id) => ids.has(id));
  known = ids;
}

const waiting = (works: Artwork[]) => works.some((work) => fresh.includes(work.id));

/** The next drawing for the easel: one that has just arrived, or else whichever has been shown least. */
export function nextForEasel(works: Artwork[]): { work: Artwork; isNew: boolean } | null {
  if (!works.length) return null;
  const arrived = works.find((work) => work.id === fresh.find((id) => works.some((one) => one.id === id)));
  const least = Math.min(...works.map((work) => turns.get(work.id) || 0));
  const work = arrived || pick(works.filter((one) => (turns.get(one.id) || 0) === least));
  fresh = fresh.filter((id) => id !== work.id);
  turns.set(work.id, (turns.get(work.id) || 0) + 1);
  return { work, isNew: !!arrived };
}

/** For the tests: forget everything. */
export function forgetDrawings() {
  known = null;
  fresh = [];
  turns.clear();
}

const make = (className: string, parent: HTMLElement, text = '') => {
  const el = document.createElement('div');
  el.className = className;
  if (text) el.textContent = text;
  parent.appendChild(el);
  return el;
};

/** The little sign under a picture: what it is, and who drew it. */
function plaque(parent: HTMLElement, work: Artwork) {
  const el = make(styles.plaque, parent);
  if (work.title) make(styles.title, el, work.title);
  make(styles.by, el, work.title ? `by ${work.name}` : work.name);
  return el;
}

const FRESH_WORDS = ['Fresh off the easel!', 'Hot off the press!', 'New art just in!', 'Breaking news: art!'];
const OLD_WORDS = ['From the family gallery', 'A family masterpiece', 'Art break', 'Remember this one?', 'Museum quality'];
const DONE_WORDS = ['Ta-da!', 'Nailed it', 'A masterpiece', 'Frame it!', 'Bravo!', 'Take a bow'];

let onEasel: { work: Artwork; isNew: boolean } | null = null;

const EASEL_SECONDS = 34;
const EASEL_STARTS = 1.4;

/** One drawing is made again, line by line, with the artist's face riding the pen. */
const easel: Scene = {
  name: 'easel',
  seconds: EASEL_SECONDS,
  card: 'top',
  words: 'under',
  ready: (people, extras) => extras.drawings.length > 0,
  // With plenty of drawings they come up often; a single one isn't shown to death.
  due: (people, extras, since) => waiting(extras.drawings) || since >= clamp(7 - extras.drawings.length, 3, 6),
  breaking: (extras) => waiting(extras.drawings),
  cast(people, extras) {
    onEasel = nextForEasel(extras.drawings);
    const by = onEasel?.work.by;
    return by ? [{ person: by }] : [];
  },
  start(stage) {
    if (!onEasel) throw new Error('Nothing to show');
    const { work, isNew } = onEasel;
    const { w, h, u, root } = stage;
    const artist: Sprite | undefined = stage.sprites[0];
    // The picture goes on the far side from the "scan to play" card, and the artist ends up under the card.
    const cardOnLeft = (root.parentElement?.dataset.corner || '').endsWith('left');
    const side = Math.min(42 * u, h - 14 * u);
    const left = cardOnLeft ? w - side - 8 * u : 8 * u;
    const top = 3 * u;
    const restX = cardOnLeft ? Math.min(left - 12 * u, 22 * u) : Math.max(left + side + 12 * u, w - 22 * u);
    const restY = top + side * 0.52;
    const BIG = 17 * u;
    const SMALL = 7.5 * u;

    const frame = make(styles.easel, root);
    frame.style.cssText = `left:${left}px;top:${top}px;width:${side}px;height:${side}px`;
    const canvas = document.createElement('canvas');
    frame.appendChild(canvas);
    const ink = createInk(canvas);
    stage.after(() => ink.destroy());

    const sign = plaque(root, work);
    sign.classList.add(styles.sign);
    sign.style.cssText = `left:${restX - 17 * u}px;top:${restY + (artist ? BIG * 0.62 : -4 * u)}px;width:${34 * u}px`;

    if (artist) {
      resize(artist, BIG);
      artist.x = restX;
      artist.y = h + BIG;
      artist.z = 5;
    }
    stage.say(isNew ? pick(FRESH_WORDS) : pick(OLD_WORDS));

    // Every point is a step, and starting a new line takes a breath, so the pen moves like a hand.
    const steps = work.strokes.map((stroke) => (stroke.length - 2) / 2 + 8);
    const total = steps.reduce((sum, count) => sum + count, 0);
    const drawFor = clamp(pointsIn(work.strokes) / 45, 6, 16);
    let line = 0;
    let point = 0;
    let before = 0; // steps in the lines already finished
    let penX = left + side / 2;
    let penY = top + side / 2;
    let finished = 0;

    return (dt, t) => {
      const progress = clamp((t - EASEL_STARTS) / drawFor, 0, 1);
      const reached = progress * total;
      while (line < work.strokes.length) {
        const stroke = work.strokes[line];
        const points = (stroke.length - 2) / 2;
        const want = Math.min(points, Math.floor(reached - before));
        if (want > point) {
          ink.draw(['s', line + 1, stroke[0], stroke[1], ...stroke.slice(2 + point * 2, 2 + want * 2)], true);
          point = want;
          penX = left + (stroke[point * 2] / 1000) * side;
          penY = top + (stroke[point * 2 + 1] / 1000) * side;
        }
        if (reached - before < steps[line]) break;
        before += steps[line];
        line += 1;
        point = 0;
      }

      if (progress >= 1 && !finished) {
        finished = t;
        const last = work.strokes[work.strokes.length - 1];
        ink.celebrate(last ? last[0] : 1);
        stage.party();
        stage.pop(left + side / 2, top + side / 2, 30);
        frame.classList.add(styles.done);
        sign.classList.add(styles.shown);
        stage.say(pick(DONE_WORDS));
      }

      if (!artist) return;
      if (!finished) {
        // Riding the pen: just off the tip, so the line being drawn is never covered.
        const hop = ease(t / EASEL_STARTS);
        const toX = clamp(penX + SMALL * 0.62, SMALL / 2, w - SMALL / 2);
        const toY = clamp(penY - SMALL * 0.62, SMALL / 2, h - SMALL / 2);
        const pull = t < EASEL_STARTS ? 1 : Math.min(1, dt * 9);
        const beforeX = artist.x;
        artist.x += (toX - artist.x) * pull * (t < EASEL_STARTS ? hop : 1);
        artist.y += (toY - artist.y) * pull * (t < EASEL_STARTS ? hop : 1);
        artist.scale = SMALL / BIG;
        // Leans into the way it is going, and scribbles a little all the time.
        const lean = clamp(((artist.x - beforeX) / Math.max(dt, 0.001) / u) * 0.9, -24, 24);
        artist.rot += (lean + Math.sin(t * 17) * 5 - artist.rot) * Math.min(1, dt * 8);
      } else {
        // Steps back to admire it.
        const back = spring((t - finished) / 1.1);
        const settle = ease((t - finished) / 1.1);
        artist.x += (restX - artist.x) * Math.min(1, dt * 5 + settle * 0.05);
        artist.y += (restY + Math.sin(t * 2.2) * 0.8 * u - artist.y) * Math.min(1, dt * 5 + settle * 0.05);
        artist.scale = SMALL / BIG + (1 - SMALL / BIG) * back;
        artist.rot = Math.sin(t * 1.7) * 5 * settle;
      }
    };
  },
};

let onWall: Artwork[] = [];

/** Several drawings go by in frames, each with its artist peeking over the corner. */
const gallery: Scene = {
  name: 'gallery',
  seconds: 38,
  card: 'top',
  words: 'under',
  ready: (people, extras) => extras.drawings.length >= 3,
  cast(people, extras) {
    onWall = shuffle(extras.drawings).slice(0, 5);
    return onWall.flatMap((work) => (work.by ? [{ person: work.by }] : []));
  },
  start(stage) {
    const { w, h, u, root } = stage;
    const works = onWall;
    if (!works.length) throw new Error('Nothing to show');
    const side = Math.min(23 * u, h * 0.44);
    // Far enough apart that a picture is right off one edge before it comes back on at the other.
    const gap = Math.max(34 * u, (w + side * 1.6) / works.length);
    const loop = gap * works.length;
    const speed = 5.2 * u;
    // Below the "scan to play" card and above the words.
    const middle = h * 0.5 + 1.2 * u;
    const faces = stage.sprites.slice();

    const hung = works.map((work, i) => {
      const el = make(styles.frame, root);
      el.style.width = `${side}px`;
      el.dataset.tone = String(i % 3);
      const canvas = document.createElement('canvas');
      canvas.style.width = canvas.style.height = `${side - 2.4 * u}px`;
      el.appendChild(canvas);
      paint(canvas, work.strokes, 1.5, side - 2.4 * u);
      plaque(el, work);
      const face = work.by ? faces.shift() : undefined;
      if (face) {
        resize(face, 8.5 * u);
        face.z = 5;
      }
      return { el, face, sway: Math.random() * 6 };
    });
    stage.say('The family gallery');

    return (dt, t) => {
      hung.forEach(({ el, face, sway }, i) => {
        const along = (((w * 0.55 + i * gap - t * speed) % loop) + loop) % loop;
        const x = along - side * 0.8;
        const y = middle + Math.sin(t * 0.9 + sway) * 0.4 * u;
        const tilt = Math.sin(t * 1.1 + sway) * 1.6;
        el.style.transform = `translate3d(${(x - side / 2).toFixed(1)}px,${(y - side / 2).toFixed(1)}px,0) rotate(${tilt.toFixed(2)}deg)`;
        if (!face) return;
        // Bobbing at the picture's bottom corner, as if standing next to it.
        face.x = x + side * 0.46;
        face.y = y + side * 0.42 + Math.abs(Math.sin(t * 2.6 + sway)) * -0.9 * u;
        face.rot = Math.sin(t * 2.6 + sway) * 7;
      });
    };
  },
};

export const galleryScenes: Scene[] = [easel, gallery];
