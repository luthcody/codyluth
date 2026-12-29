// Short-lived effects for Who's Most Likely To: sparks, confetti and votes that fly across
// the screen. Each layer draws inside the element it's given, so a TV showing four games
// keeps every game's effects in its own box. Nothing here holds game state.

import { calm } from '../kit';

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  shape: 'dot' | 'slip' | 'ring';
  angle: number;
  spin: number;
  age: number;
  life: number;
  gravity: number;
};

const MAX_PARTICLES = 420;
const between = (low: number, high: number) => low + Math.random() * (high - low);
const oneOf = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)];

export type Layer = ReturnType<typeof createLayer>;

/**
 * An effects layer over `host`, which must be positioned. Sizes are in `unit`s: pass the
 * pixel size of one step of the layout, so effects scale with the box they're in.
 */
export function createLayer(host: HTMLElement, unit: () => number = () => 10) {
  let particles: Particle[] = [];
  let canvas: HTMLCanvasElement | null = null;
  let frame = 0;
  let last = 0;
  let gone = false;

  /** Reads a CSS colour variable where the game is, so effects match the dark and light themes. */
  const color = (name: string) => (name.startsWith('--') ? getComputedStyle(host).getPropertyValue(name).trim() || '#fff' : name);

  function add(made: Particle[]) {
    if (gone || calm()) return;
    particles = [...particles, ...made].slice(-MAX_PARTICLES);
    if (canvas) return;
    // The canvas only exists while something is moving.
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:40';
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const { width, height } = size();
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    host.append(canvas);
    const context = canvas.getContext('2d')!;
    last = performance.now();

    const draw = (now: number) => {
      if (!canvas) return;
      const step = Math.min(0.04, (now - last) / 1000);
      last = now;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      particles = particles.filter((p) => (p.age += step) < p.life && p.y < height + 40);
      for (const p of particles) {
        const drag = Math.exp(-1.6 * step);
        p.vx *= drag;
        p.vy = p.vy * drag + p.gravity * step;
        p.x += p.vx * step;
        p.y += p.vy * step;
        p.angle += p.spin * step;
        context.globalAlpha = Math.max(0, Math.min(1, (p.life - p.age) * 2.5));
        context.fillStyle = context.strokeStyle = p.color;
        if (p.shape === 'dot') {
          context.beginPath();
          context.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2);
          context.fill();
        } else if (p.shape === 'ring') {
          context.lineWidth = Math.max(1.5, p.size / 5);
          context.beginPath();
          context.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2);
          context.stroke();
        } else {
          // A folded ballot slip tumbling through the air.
          context.save();
          context.translate(p.x, p.y);
          context.rotate(p.angle);
          context.scale(1, Math.cos(p.angle * 1.7));
          context.fillRect(-p.size * 0.7, -p.size * 0.4, p.size * 1.4, p.size * 0.8);
          context.restore();
        }
      }
      if (particles.length) frame = requestAnimationFrame(draw);
      else {
        canvas.remove();
        canvas = null;
      }
    };
    frame = requestAnimationFrame(draw);
  }

  /** The layer's size as it was laid out. On a TV showing several games the box is drawn smaller than that. */
  const size = () => ({ width: host.offsetWidth, height: host.offsetHeight });
  const shrink = () => host.getBoundingClientRect().width / (host.offsetWidth || 1) || 1;

  /** Where the middle of an element is, measured from the layer's corner. */
  function centre(element: Element) {
    const box = element.getBoundingClientRect();
    const home = host.getBoundingClientRect();
    const by = shrink();
    return { x: (box.left - home.left + box.width / 2) / by, y: (box.top - home.top + box.height / 2) / by, size: box.width / by };
  }

  return {
    centre,

    /** A pop of sparks from a point, or from the middle of an element. */
    burst(at: Element | { x: number; y: number }, names: string[], count = 14, force = 26) {
      const { x, y } = at instanceof Element ? centre(at) : at;
      const colors = names.map(color);
      const u = unit();
      add(
        Array.from({ length: count }, () => {
          const direction = between(0, Math.PI * 2);
          const speed = between(0.3, 1) * force * u;
          return {
            x,
            y,
            vx: Math.cos(direction) * speed,
            vy: Math.sin(direction) * speed - force * u * 0.3,
            size: between(0.4, 1) * u,
            color: oneOf(colors),
            shape: oneOf<Particle['shape']>(['dot', 'dot', 'ring']),
            angle: 0,
            spin: 0,
            age: 0,
            life: between(0.45, 1),
            gravity: 60 * u,
          };
        }),
      );
    },

    /** Ballot slips and dots thrown up from both bottom corners. */
    confetti(names: string[], count = 70) {
      const colors = names.map(color);
      const { width, height } = size();
      const u = unit();
      const force = Math.min(1500, height * 1.9);
      add(
        Array.from({ length: count }, (_, i) => {
          const side = i % 2 ? 1 : -1;
          const speed = between(0.5, 1) * force;
          const lean = between(0.08, 0.6);
          return {
            x: side < 0 ? 0 : width,
            y: height * 0.96,
            vx: -side * Math.sin(lean) * speed * Math.min(1.2, width / 700 + 0.3),
            vy: -Math.cos(lean) * speed,
            size: between(0.7, 1.5) * u,
            color: oneOf(colors),
            shape: oneOf<Particle['shape']>(['dot', 'slip', 'slip']),
            angle: between(0, 6),
            spin: between(-7, 7),
            age: 0,
            life: between(2.4, 4),
            gravity: height * 0.75,
          };
        }),
      );
    },

    /**
     * Sends one glowing dot from one element to another along a curve. Resolves when it
     * lands, straight away if motion is turned down.
     */
    fly(from: Element, to: Element, name: string, { delay = 0, duration = 620, size = 1.4 } = {}) {
      if (gone || calm()) return Promise.resolve();
      const a = centre(from);
      const b = centre(to);
      const px = size * unit();
      const dot = document.createElement('i');
      dot.setAttribute('aria-hidden', 'true');
      dot.style.cssText = `position:absolute;left:0;top:0;width:${px}px;height:${px}px;margin:${-px / 2}px;border-radius:50%;pointer-events:none;z-index:41;background:${color(name)};box-shadow:0 0 ${px}px ${color(name)}`;
      host.append(dot);
      // Bend the path up and to one side, so a group of them fans out.
      const lift = Math.max(unit() * 6, Math.hypot(b.x - a.x, b.y - a.y) * 0.35);
      const mid = { x: (a.x + b.x) / 2 + between(-0.4, 0.4) * lift, y: Math.min(a.y, b.y) - lift * between(0.5, 1) };
      const point = (t: number) => ({
        x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mid.x + t * t * b.x,
        y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * mid.y + t * t * b.y,
      });
      const steps = 12;
      const frames = Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps;
        const { x, y } = point(t);
        return { transform: `translate(${x}px, ${y}px) scale(${1 + Math.sin(t * Math.PI) * 0.8})`, opacity: i === 0 ? 0 : 1, offset: t };
      });
      const flight = dot.animate(frames, { duration, delay, easing: 'cubic-bezier(0.5, 0, 0.3, 1)', fill: 'both' });
      return flight.finished.then(
        () => dot.remove(),
        () => dot.remove(),
      );
    },

    destroy() {
      gone = true;
      cancelAnimationFrame(frame);
      canvas?.remove();
      canvas = null;
      particles = [];
      host.querySelectorAll(':scope > i[aria-hidden]').forEach((dot) => dot.remove());
    },
  };
}
