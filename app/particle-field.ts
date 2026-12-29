// The homepage picture: a few thousand dots that pull themselves into a shape, scatter when
// stirred, and reform into the next shape on a tap. Plain WebGL, no libraries.

export const SHAPE_NAMES = ['Name', 'Planet', 'Helix', 'Knot', 'Galaxy'];

type Shape = {
  /** Fills out with x, y, z for each dot, in CSS pixels from the middle of the screen. */
  fill: (out: Float32Array, n: number, w: number, h: number) => void;
  spin: number; // turns about its own upright axis, radians per second
  tiltX: number;
  tiltZ: (w: number, h: number) => number;
};

/** Colours as #rrggbb: the ground, most dots, and the two colours dots heat up to when they move. */
export type Palette = { ground: string; dot: string; warm: string; hot: string };

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

export type Field = { goTo: (index: number) => void; setPalette: (palette: Palette) => void; destroy: () => void };

const FONT = "Unbounded, 'Arial Black', Arial, sans-serif";
const TAU = Math.PI * 2;
const rand = Math.random;
const gauss = () => (rand() + rand() + rand() + rand() - 2) / 2;

function fillName(out: Float32Array, n: number, w: number, h: number) {
  const scale = Math.min(1, 900 / Math.max(w, h));
  const cw = Math.max(2, Math.ceil(w * scale));
  const ch = Math.max(2, Math.ceil(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const lines = ['CODY', 'LUTH'];
  const filled: number[] = [];
  let size = 100;
  if (g) {
    g.font = `900 100px ${FONT}`;
    const widest = Math.max(...lines.map((line) => g.measureText(line).width));
    size = Math.min(((0.93 * cw) / widest) * 100, ch * 0.3);
    g.font = `900 ${size}px ${FONT}`;
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    const capHeight = size * 0.72;
    const lineGap = size * 0.9;
    const top = (ch - capHeight - lineGap) / 2;
    lines.forEach((line, i) => g.fillText(line, cw / 2, top + capHeight + i * lineGap));
    const pixels = g.getImageData(0, 0, cw, ch).data;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 128) filled.push((i - 3) / 4);
  }
  if (!filled.length) return fillPlanet(out, n, w, h);
  const depth = (size / scale) * 0.1;
  for (let i = 0; i < n; i++) {
    const pixel = filled[(rand() * filled.length) | 0];
    out[i * 3] = ((pixel % cw) + rand()) / scale - w / 2;
    out[i * 3 + 1] = (((pixel / cw) | 0) + rand()) / scale - h / 2;
    out[i * 3 + 2] = (rand() - 0.5) * depth;
  }
}

function fillPlanet(out: Float32Array, n: number, w: number, h: number) {
  const r = Math.min(w * 0.2, h * 0.24);
  const body = Math.floor(n * 0.6);
  for (let i = 0; i < n; i++) {
    let x: number, y: number, z: number;
    if (i < body) {
      // Evenly spread over a ball's surface.
      y = 1 - (2 * (i + 0.5)) / body;
      const ring = Math.sqrt(1 - y * y);
      const angle = i * 2.399963;
      x = Math.cos(angle) * ring * r;
      z = Math.sin(angle) * ring * r;
      y *= r;
    } else {
      // Rings, with a gap in them.
      let d = 1.45 + rand() * 0.7;
      if (d > 1.78 && d < 1.86) d += 0.1;
      const angle = rand() * TAU;
      x = Math.cos(angle) * d * r;
      z = Math.sin(angle) * d * r;
      y = gauss() * r * 0.012;
    }
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
}

function fillHelix(out: Float32Array, n: number, w: number, h: number) {
  const length = w > h ? Math.min(w * 0.74, h * 1.5) : h * 0.62;
  const r = Math.min(length * 0.11, Math.min(w, h) * 0.2);
  const turns = 3.5;
  const rungs = 26;
  for (let i = 0; i < n; i++) {
    const kind = rand();
    let t = rand();
    let across = 1;
    let jitter = r * 0.07;
    if (kind > 0.68) {
      // A rung between the two strands.
      t = (Math.floor(t * rungs) + 0.5) / rungs;
      across = rand() * 2 - 1;
      jitter = r * 0.025;
    } else if (kind > 0.34) across = -1;
    const angle = t * turns * TAU;
    out[i * 3] = Math.cos(angle) * r * across + gauss() * jitter;
    out[i * 3 + 1] = (t - 0.5) * length + gauss() * jitter;
    out[i * 3 + 2] = Math.sin(angle) * r * across + gauss() * jitter;
  }
}

function fillKnot(out: Float32Array, n: number, w: number, h: number) {
  const s = Math.min(w, h) * 0.12;
  for (let i = 0; i < n; i++) {
    const u = rand() * TAU;
    const ring = Math.cos(3 * u) + 2;
    const tube = s * 0.3 * Math.sqrt(rand());
    const a = rand() * TAU;
    const b = Math.acos(2 * rand() - 1);
    out[i * 3] = ring * Math.cos(2 * u) * s + tube * Math.sin(b) * Math.cos(a);
    out[i * 3 + 1] = ring * Math.sin(2 * u) * s + tube * Math.sin(b) * Math.sin(a);
    out[i * 3 + 2] = -Math.sin(3 * u) * s + tube * Math.cos(b);
  }
}

function fillGalaxy(out: Float32Array, n: number, w: number, h: number) {
  const r = Math.min(w * 0.44, h * 0.44);
  const arms = 3;
  for (let i = 0; i < n; i++) {
    let x: number, y: number, z: number;
    const pick = rand();
    if (pick < 0.16) {
      // The bright middle.
      x = gauss() * r * 0.12;
      y = gauss() * r * 0.09;
      z = gauss() * r * 0.12;
    } else {
      // Most stars follow an arm; the rest are dust between the arms.
      const d = Math.pow(rand(), 0.7);
      const spread = pick < 0.3 ? 1.6 : 0.5;
      const angle = (Math.floor(rand() * arms) / arms) * TAU + d * 3 + gauss() * spread * (1.2 - d * 0.6);
      x = Math.cos(angle) * d * r;
      z = Math.sin(angle) * d * r;
      y = gauss() * r * 0.035 * (1.2 - d);
    }
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
}

const SHAPES: Shape[] = [
  { fill: fillName, spin: 0, tiltX: 0, tiltZ: () => 0 },
  { fill: fillPlanet, spin: 0.22, tiltX: 0.32, tiltZ: () => 0.3 },
  { fill: fillHelix, spin: 0.5, tiltX: 0, tiltZ: (w, h) => (w > h ? 1.25 : 0.22) },
  { fill: fillKnot, spin: 0.3, tiltX: 0.45, tiltZ: () => 0 },
  { fill: fillGalaxy, spin: 0.1, tiltX: 1.02, tiltZ: () => 0.22 },
];

const VERTEX = `
attribute vec2 aPos;
attribute vec4 aLook; // size, tint, heat, alpha
uniform vec2 uRes;
uniform vec3 uDot;
uniform vec3 uWarm;
uniform vec3 uHot;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = aPos / uRes * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  gl_PointSize = aLook.x;
  vec3 base = aLook.y < 0.8 ? uDot : (aLook.y < 0.92 ? uWarm : uHot);
  vec3 c = mix(base, uWarm, smoothstep(0.0, 0.5, aLook.z));
  vColor = mix(c, uHot, smoothstep(0.45, 1.0, aLook.z));
  vAlpha = aLook.w;
}`;

const FRAGMENT = `
precision mediump float;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.36, d) * vAlpha;
  gl_FragColor = vec4(vColor * a, a);
}`;

/** Starts the picture on a canvas. Returns null if this device can't draw it. */
export function createField(
  canvas: HTMLCanvasElement,
  palette: Palette,
  onShape: (index: number, byTap: boolean) => void
): Field | null {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = Math.max(1, canvas.clientWidth);
  let h = Math.max(1, canvas.clientHeight);
  let dpr = 1;

  // Fewer dots on small screens and slower devices.
  const slow = (navigator.hardwareConcurrency || 4) <= 4;
  const n = Math.round(Math.min(32000, Math.max(7000, (w * h) / 42)) * (slow ? 0.75 : 1));

  const px = new Float32Array(n);
  const py = new Float32Array(n);
  const vx = new Float32Array(n);
  const vy = new Float32Array(n);
  const heat = new Float32Array(n);
  const dotSize = new Float32Array(n);
  const tint = new Float32Array(n);
  const pull = new Float32Array(n);
  const phase = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = rand() * w;
    py[i] = rand() * h;
    dotSize[i] = rand() < 0.05 ? 3.4 + rand() * 1.6 : 1.5 + rand() * 1.7;
    tint[i] = rand();
    pull[i] = 0.6 + rand() * 0.8;
    phase[i] = rand() * TAU;
  }

  const STRIDE = 6;
  const vertices = new Float32Array(n * STRIDE);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'aPos');
  const aLook = gl.getAttribLocation(program, 'aLook');
  gl.enableVertexAttribArray(aPos);
  gl.enableVertexAttribArray(aLook);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, STRIDE * 4, 0);
  gl.vertexAttribPointer(aLook, 4, gl.FLOAT, false, STRIDE * 4, 8);
  const uRes = gl.getUniformLocation(program, 'uRes');
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const paint = (colors: Palette) => {
    gl.uniform3f(gl.getUniformLocation(program, 'uDot'), ...rgb(colors.dot));
    gl.uniform3f(gl.getUniformLocation(program, 'uWarm'), ...rgb(colors.warm));
    gl.uniform3f(gl.getUniformLocation(program, 'uHot'), ...rgb(colors.hot));
    gl.clearColor(...rgb(colors.ground), 1);
  };
  paint(palette);

  let shape = 0;
  let targets = new Float32Array(n * 3);
  let stopped = false;
  let started = false;
  let frame = 0;
  let last = 0;
  let clock = 0;

  // Where the pointer is, how fast it's moving, and how far it leans the picture.
  const pointer = { x: 0, y: 0, vx: 0, vy: 0, on: false, leanX: 0, leanY: 0 };
  let press: { x: number; y: number; at: number; moved: boolean } | null = null;

  const resize = () => {
    w = Math.max(1, canvas.clientWidth);
    h = Math.max(1, canvas.clientHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uRes, w, h);
    SHAPES[shape].fill(targets, n, w, h);
    if (still) draw(0);
  };

  /** Moves every dot one step and paints them. */
  const draw = (dt: number) => {
    const k = dt * 60; // 1 at 60 frames a second
    clock += dt;
    const current = SHAPES[shape];
    pointer.leanX += ((pointer.on ? (pointer.x / w) * 2 - 1 : 0) - pointer.leanX) * Math.min(1, 0.05 * k);
    pointer.leanY += ((pointer.on ? (pointer.y / h) * 2 - 1 : 0) - pointer.leanY) * Math.min(1, 0.05 * k);

    // Turn the shape: about its own axis, then tipped toward the viewer, then rolled.
    const ay = still ? 0.5 : current.spin * clock + pointer.leanX * 0.5 + (current.spin ? 0 : Math.sin(clock * 0.6) * 0.14);
    const ax = current.tiltX - pointer.leanY * 0.35;
    const az = current.tiltZ(w, h);
    const cy = Math.cos(ay), sy = Math.sin(ay);
    const cx = Math.cos(ax), sx = Math.sin(ax);
    const cz = Math.cos(az), sz = Math.sin(az);
    const lens = Math.max(w, h) * 1.3;
    const midX = w / 2;
    const midY = h / 2 + 12;

    const reach = Math.min(170, Math.max(90, Math.min(w, h) * 0.2));
    const reach2 = reach * reach;
    const damping = Math.pow(0.9, k);
    const sizeScale = dpr * (w < 600 ? 1.05 : 1.15);

    for (let i = 0; i < n; i++) {
      const x0 = targets[i * 3], y0 = targets[i * 3 + 1], z0 = targets[i * 3 + 2];
      const x1 = x0 * cy + z0 * sy;
      const z1 = -x0 * sy + z0 * cy;
      const y2 = y0 * cx - z1 * sx;
      const z2 = y0 * sx + z1 * cx;
      const x3 = x1 * cz - y2 * sz;
      const y3 = x1 * sz + y2 * cz;
      const zoom = lens / (lens - z2);
      const tx = midX + x3 * zoom;
      const ty = midY + y3 * zoom;

      if (still) {
        px[i] = tx;
        py[i] = ty;
      } else {
        let fx = (tx - px[i]) * 0.014 * pull[i] + Math.sin(clock * 1.3 + phase[i]) * 0.035;
        let fy = (ty - py[i]) * 0.014 * pull[i] + Math.cos(clock * 1.1 + phase[i]) * 0.035;
        if (pointer.on) {
          const dx = px[i] - pointer.x;
          const dy = py[i] - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < reach2) {
            const d = Math.sqrt(d2) + 0.01;
            const near = (1 - d / reach) * (1 - d / reach);
            // Push away, swirl around, and get dragged along with the pointer.
            fx += ((dx / d) * 2.6 - (dy / d) * 1.5) * near + pointer.vx * near * 0.1;
            fy += ((dy / d) * 2.6 + (dx / d) * 1.5) * near + pointer.vy * near * 0.1;
          }
        }
        vx[i] = (vx[i] + fx * k) * damping;
        vy[i] = (vy[i] + fy * k) * damping;
        px[i] += vx[i] * k;
        py[i] += vy[i] * k;
        const speed = Math.min(1, Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]) / 13);
        heat[i] += (speed - heat[i]) * 0.2;
      }

      const o = i * STRIDE;
      vertices[o] = px[i];
      vertices[o + 1] = py[i];
      vertices[o + 2] = dotSize[i] * zoom * sizeScale;
      vertices[o + 3] = tint[i];
      vertices[o + 4] = heat[i];
      vertices[o + 5] = Math.min(1, Math.max(0.35, 0.72 + (z2 / Math.min(w, h)) * 1.1));
    }
    pointer.vx *= 0.8;
    pointer.vy *= 0.8;

    gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, n);
  };

  const loop = (now: number) => {
    if (stopped) return;
    draw(Math.min(0.034, (now - last) / 1000 || 0.016));
    last = now;
    frame = requestAnimationFrame(loop);
  };

  const run = () => {
    cancelAnimationFrame(frame);
    if (stopped || !started || still || document.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(loop);
  };

  /** Blows the dots outward from a point, then lets them fall into the given shape. */
  const morph = (index: number, fromX: number, fromY: number, byTap: boolean) => {
    shape = ((index % SHAPES.length) + SHAPES.length) % SHAPES.length;
    SHAPES[shape].fill(targets, n, w, h);
    for (let i = 0; i < n; i++) {
      const dx = px[i] - fromX;
      const dy = py[i] - fromY;
      const d = Math.sqrt(dx * dx + dy * dy) + 1;
      const kick = (16 / (1 + d / 220)) * (0.5 + rand());
      vx[i] += (dx / d) * kick + gauss() * 3;
      vy[i] += (dy / d) * kick + gauss() * 3;
    }
    onShape(shape, byTap);
    if (still) draw(0);
  };

  const place = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    if (pointer.on) {
      pointer.vx = x - pointer.x;
      pointer.vy = y - pointer.y;
    }
    pointer.x = x;
    pointer.y = y;
    pointer.on = true;
  };

  const onDown = (event: PointerEvent) => {
    pointer.on = false; // a new touch shouldn't count as a fast move from the last one
    place(event);
    press = { x: pointer.x, y: pointer.y, at: performance.now(), moved: false };
  };
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' && !press) return;
    place(event);
    if (press && Math.hypot(pointer.x - press.x, pointer.y - press.y) > 10) press.moved = true;
  };
  const onUp = (event: PointerEvent) => {
    if (press && !press.moved && performance.now() - press.at < 500) morph(shape + 1, press.x, press.y, true);
    press = null;
    if (event.pointerType !== 'mouse') pointer.on = false;
  };
  const onLeave = () => {
    pointer.on = false;
    press = null;
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onLeave);
  canvas.addEventListener('pointerleave', onLeave);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', run);

  // The name is drawn with the site's display font, so wait for it, but not for long.
  const fontReady = document.fonts?.load ? document.fonts.load(`900 100px Unbounded`) : Promise.resolve();
  Promise.race([fontReady, new Promise((done) => setTimeout(done, 1500))])
    .catch(() => undefined)
    .then(() => {
      if (stopped) return;
      started = true;
      resize();
      run();
    });

  return {
    goTo: (index) => morph(index, w / 2, h / 2, true),
    setPalette: (colors) => {
      paint(colors);
      if (still && started) draw(0);
    },
    destroy: () => {
      stopped = true;
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onLeave);
      canvas.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', run);
    },
  };
}
