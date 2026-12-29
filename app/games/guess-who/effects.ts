// Short-lived visual effects for the game: particles drawn above the page, and helpers
// for animating cards. Nothing here holds game state, so any of it can be skipped.

export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Tells the site's background dots about a moment in the game. Does nothing if nobody listens. */
export const tellDots = (detail: Record<string, unknown>) => window.dispatchEvent(new CustomEvent('dots', { detail }));

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  shape: 'dot' | 'card';
  angle: number;
  spin: number;
  age: number;
  life: number;
  gravity: number;
};

const MAX_PARTICLES = 500;
let particles: Particle[] = [];
let canvas: HTMLCanvasElement | null = null;
let last = 0;

/** Reads a CSS colour variable, so effects match the dark and light themes. */
const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#fff';

function add(made: Particle[]) {
  if (calm()) return;
  particles = [...particles, ...made].slice(-MAX_PARTICLES);
  if (canvas) return;
  // The canvas only exists while something is moving.
  canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:60';
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = window.innerWidth * ratio;
  canvas.height = window.innerHeight * ratio;
  document.body.append(canvas);
  const context = canvas.getContext('2d')!;
  last = performance.now();

  const draw = (now: number) => {
    const step = Math.min(0.04, (now - last) / 1000);
    last = now;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, canvas!.width, canvas!.height);
    particles = particles.filter((p) => (p.age += step) < p.life && p.y < window.innerHeight + 40);
    for (const p of particles) {
      const drag = Math.exp(-1.6 * step);
      p.vx *= drag;
      p.vy = p.vy * drag + p.gravity * step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.angle += p.spin * step;
      context.globalAlpha = Math.max(0, Math.min(1, (p.life - p.age) * 2.5));
      context.fillStyle = p.color;
      if (p.shape === 'dot') {
        context.beginPath();
        context.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2);
        context.fill();
      } else {
        // A tiny game card tumbling through the air.
        context.save();
        context.translate(p.x, p.y);
        context.rotate(p.angle);
        context.scale(1, Math.cos(p.angle * 1.7));
        context.fillRect(-p.size / 2, -p.size * 0.65, p.size, p.size * 1.3);
        context.restore();
      }
    }
    if (particles.length) requestAnimationFrame(draw);
    else {
      canvas!.remove();
      canvas = null;
    }
  };
  requestAnimationFrame(draw);
}

const between = (low: number, high: number) => low + Math.random() * (high - low);
const oneOf = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)];

/** A pop of dots from a point on the screen. */
export function burst(x: number, y: number, names: string[], count = 14, force = 260) {
  const colors = names.map(color);
  add(
    Array.from({ length: count }, () => {
      const direction = between(0, Math.PI * 2);
      const speed = between(0.3, 1) * force;
      return {
        x,
        y,
        vx: Math.cos(direction) * speed,
        vy: Math.sin(direction) * speed - force * 0.35,
        size: between(4, 10),
        color: oneOf(colors),
        shape: 'dot' as const,
        angle: 0,
        spin: 0,
        age: 0,
        life: between(0.45, 0.95),
        gravity: 620,
      };
    }),
  );
}

/** Fires tiny cards and dots up from both bottom corners. */
export function confetti(names: string[], count = 60) {
  const colors = names.map(color);
  const { innerWidth: width, innerHeight: height } = window;
  const force = Math.min(1500, height * 1.9);
  add(
    Array.from({ length: count }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      const speed = between(0.5, 1) * force;
      const lean = between(0.08, 0.6);
      return {
        x: side < 0 ? 0 : width,
        y: height * 0.95,
        vx: -side * Math.sin(lean) * speed * Math.min(1.2, width / 700 + 0.3),
        vy: -Math.cos(lean) * speed,
        size: between(7, 15),
        color: oneOf(colors),
        shape: oneOf<'dot' | 'card'>(['dot', 'card', 'card']),
        angle: between(0, 6),
        spin: between(-7, 7),
        age: 0,
        life: between(2.4, 4),
        gravity: 560,
      };
    }),
  );
}

// ---- cards. These use the Web Animations API, so they never fight with the flip styles.

const SPRING = 'cubic-bezier(0.3, 1.5, 0.5, 1)';

function each(board: HTMLElement | null, animate: (card: HTMLElement, index: number) => void) {
  if (!board || calm()) return;
  Array.from(board.children).forEach((card, i) => animate(card as HTMLElement, i));
}

/** Deals every card from the bottom of the screen to its place. */
export function dealCards(board: HTMLElement | null) {
  each(board, (card, i) => {
    const box = card.getBoundingClientRect();
    const fromX = window.innerWidth / 2 - box.left - box.width / 2;
    const fromY = window.innerHeight - box.top;
    const spin = (i % 2 ? 1 : -1) * (40 + ((i * 37) % 60));
    card.animate(
      [
        { transform: `translate(${fromX}px, ${fromY}px) rotate(${spin}deg) scale(0.5)`, opacity: 0 },
        { opacity: 1, offset: 0.25 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 520, delay: i * 45, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.08)', fill: 'backwards' },
    );
  });
}

/** A hop that runs across the board from one corner. */
export function waveCards(board: HTMLElement | null, height = 12) {
  if (!board) return;
  const columns = getComputedStyle(board).gridTemplateColumns.split(' ').length;
  each(board, (card, i) => {
    card.animate([{ transform: 'none' }, { transform: `translateY(-${height}px) rotate(-1.5deg)` }, { transform: 'none' }], {
      duration: 420,
      delay: ((i % columns) + Math.floor(i / columns)) * 45,
      easing: SPRING,
    });
  });
}

/** The whole board slumps, for the team that lost. */
export function slumpCards(board: HTMLElement | null) {
  each(board, (card, i) => {
    const lean = (i % 2 ? 1 : -1) * (4 + ((i * 13) % 7));
    card.animate(
      [
        { transform: 'none' },
        { transform: `translateY(10px) rotate(${lean}deg)`, offset: 0.25 },
        { transform: `translateY(8px) rotate(${lean * 0.7}deg)`, offset: 0.8 },
        { transform: 'none' },
      ],
      { duration: 2400, delay: i * 30, easing: 'ease-in-out' },
    );
  });
}
