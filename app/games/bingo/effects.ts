// Ink splashes and confetti for bingo. Each effect is drawn on a canvas that covers one box
// (a card on a phone, or the game's pane on the TV) and removes itself when everything has
// landed, so several games can sit side by side on the TV without painting on each other.

import { calm } from '../kit';

type Bit = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  shape: 'dot' | 'star' | 'tile';
  angle: number;
  spin: number;
  age: number;
  life: number;
  gravity: number;
};

type Layer = { canvas: HTMLCanvasElement; bits: Bit[] };
const layers = new WeakMap<HTMLElement, Layer>();
const MAX_BITS = 320;

const between = (low: number, high: number) => low + Math.random() * (high - low);
const oneOf = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)];

/** Reads CSS colour variables from the box, so the colours follow dark and light. */
const colorsOf = (box: HTMLElement, names: string[]) =>
  names.map((name) => getComputedStyle(box).getPropertyValue(name).trim() || '#fff');

function star(context: CanvasRenderingContext2D, size: number) {
  context.beginPath();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 ? size * 0.22 : size * 0.5;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  context.closePath();
  context.fill();
}

function add(box: HTMLElement | null, bits: Bit[]) {
  if (!box || calm()) return;
  const running = layers.get(box);
  if (running) {
    running.bits = [...running.bits, ...bits].slice(-MAX_BITS);
    return;
  }

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:30';
  const { width, height } = box.getBoundingClientRect();
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  box.append(canvas);
  const layer: Layer = { canvas, bits };
  layers.set(box, layer);
  const context = canvas.getContext('2d')!;
  let last = performance.now();

  const draw = (now: number) => {
    const step = Math.min(0.04, (now - last) / 1000);
    last = now;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    layer.bits = layer.bits.filter((bit) => (bit.age += step) < bit.life && bit.y < height + 40);
    for (const bit of layer.bits) {
      const drag = Math.exp(-1.5 * step);
      bit.vx *= drag;
      bit.vy = bit.vy * drag + bit.gravity * step;
      bit.x += bit.vx * step;
      bit.y += bit.vy * step;
      bit.angle += bit.spin * step;
      context.globalAlpha = Math.max(0, Math.min(1, (bit.life - bit.age) * 2.5));
      context.fillStyle = bit.color;
      context.save();
      context.translate(bit.x, bit.y);
      context.rotate(bit.angle);
      if (bit.shape === 'dot') {
        context.beginPath();
        context.arc(0, 0, bit.size / 2, 0, Math.PI * 2);
        context.fill();
      } else if (bit.shape === 'star') {
        star(context, bit.size);
      } else {
        // A little bingo tile, tumbling.
        context.scale(1, Math.cos(bit.angle * 1.7));
        context.fillRect(-bit.size / 2, -bit.size / 2, bit.size, bit.size);
      }
      context.restore();
    }
    if (layer.bits.length && canvas.isConnected) requestAnimationFrame(draw);
    else {
      canvas.remove();
      layers.delete(box);
    }
  };
  requestAnimationFrame(draw);
}

/** Ink flying out from a stamp. x and y are measured from the box's top left corner. */
export function splash(box: HTMLElement | null, x: number, y: number, names: string[], count = 12, force = 240) {
  if (!box) return;
  const colors = colorsOf(box, names);
  add(
    box,
    Array.from({ length: count }, (_, i) => {
      const direction = between(0, Math.PI * 2);
      const speed = between(0.3, 1) * force;
      return {
        x,
        y,
        vx: Math.cos(direction) * speed,
        vy: Math.sin(direction) * speed - force * 0.3,
        size: i % 4 ? between(4, 9) : between(10, 16),
        color: oneOf(colors),
        shape: i % 4 ? ('dot' as const) : ('star' as const),
        angle: between(0, 6),
        spin: between(-6, 6),
        age: 0,
        life: between(0.4, 0.9),
        gravity: 640,
      };
    }),
  );
}

/** Tiles, stars and dots thrown up from the bottom corners of the box. */
export function confetti(box: HTMLElement | null, names: string[], count = 70) {
  if (!box) return;
  const colors = colorsOf(box, names);
  const { width, height } = box.getBoundingClientRect();
  const force = Math.min(1500, height * 1.9);
  const scale = Math.max(0.6, Math.min(1.6, width / 700));
  add(
    box,
    Array.from({ length: count }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      const speed = between(0.5, 1) * force;
      const lean = between(0.08, 0.6);
      return {
        x: side < 0 ? 0 : width,
        y: height * 0.96,
        vx: -side * Math.sin(lean) * speed * Math.min(1.2, width / 700 + 0.3),
        vy: -Math.cos(lean) * speed,
        size: between(7, 15) * scale,
        color: oneOf(colors),
        shape: oneOf<Bit['shape']>(['dot', 'star', 'tile', 'tile']),
        angle: between(0, 6),
        spin: between(-7, 7),
        age: 0,
        life: between(2.4, 4),
        gravity: 560,
      };
    }),
  );
}

/** Where the middle of an element is inside a box. */
export function middleOf(element: Element, box: HTMLElement) {
  const inner = element.getBoundingClientRect();
  const outer = box.getBoundingClientRect();
  return { x: inner.left + inner.width / 2 - outer.left, y: inner.top + inner.height / 2 - outer.top };
}

/** The same point on the whole screen, for nudging the site's background dots. */
export function screenMiddle(element: Element) {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}
