import { calm } from '../kit';

type Spark = { x: number; y: number; vx: number; vy: number; size: number; color: string; age: number; life: number; spin: number; angle: number; slip: boolean };

const running = new WeakMap<HTMLElement, { add: (sparks: Spark[]) => void }>();

/** Reads a CSS colour variable from the element, so sparks match the theme. */
const colorOf = (box: HTMLElement, name: string) => getComputedStyle(box).getPropertyValue(name).trim() || '#fff';

/**
 * Ink and paper flying from a point inside `box` (x and y from 0 to 1). The canvas lives
 * inside the box and is clipped by it, so one game on a shared TV never draws over another.
 */
export function sparks(box: HTMLElement | null, x: number, y: number, colors: string[], count = 18, force = 1) {
  if (!box || calm()) return;
  const { width, height } = box.getBoundingClientRect();
  if (!width || !height) return;
  const unit = width / 100;
  const made: Spark[] = Array.from({ length: count }, () => {
    const direction = Math.random() * Math.PI * 2;
    const speed = (0.3 + Math.random() * 0.7) * 34 * unit * force;
    return {
      x: x * width,
      y: y * height,
      vx: Math.cos(direction) * speed,
      vy: Math.sin(direction) * speed - 12 * unit * force,
      size: (0.5 + Math.random() * 0.9) * unit,
      color: colorOf(box, colors[Math.floor(Math.random() * colors.length)]),
      age: 0,
      life: 0.6 + Math.random() * 0.9,
      spin: (Math.random() - 0.5) * 12,
      angle: Math.random() * 6,
      slip: Math.random() < 0.4,
    };
  });

  const existing = running.get(box);
  if (existing) return existing.add(made);

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:9';
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  box.append(canvas);
  const context = canvas.getContext('2d')!;
  let all = made;
  let last = performance.now();
  running.set(box, { add: (more) => (all = [...all, ...more].slice(-300)) });

  const draw = (now: number) => {
    const step = Math.min(0.04, (now - last) / 1000);
    last = now;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    all = all.filter((s) => (s.age += step) < s.life);
    for (const s of all) {
      const drag = Math.exp(-2 * step);
      s.vx *= drag;
      s.vy = s.vy * drag + 70 * unit * step;
      s.x += s.vx * step;
      s.y += s.vy * step;
      s.angle += s.spin * step;
      context.globalAlpha = Math.min(1, (s.life - s.age) * 3);
      context.fillStyle = s.color;
      if (s.slip) {
        // A scrap of paper, tumbling.
        context.save();
        context.translate(s.x, s.y);
        context.rotate(s.angle);
        context.scale(1, Math.cos(s.angle * 1.6));
        context.fillRect(-s.size, -s.size * 0.45, s.size * 2, s.size * 0.9);
        context.restore();
      } else {
        context.beginPath();
        context.arc(s.x, s.y, s.size / 2, 0, Math.PI * 2);
        context.fill();
      }
    }
    if (all.length && canvas.isConnected) requestAnimationFrame(draw);
    else {
      canvas.remove();
      running.delete(box);
    }
  };
  requestAnimationFrame(draw);
}

/** Paper and ink thrown up from the bottom corners, for the end of the game. */
export function shower(box: HTMLElement | null, colors: string[]) {
  for (let i = 0; i < 5; i++) {
    setTimeout(() => {
      sparks(box, 0.08, 0.98, colors, 16, 2.4);
      sparks(box, 0.92, 0.98, colors, 16, 2.4);
    }, i * 380);
  }
}
