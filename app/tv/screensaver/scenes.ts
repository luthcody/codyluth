// The things that can happen on the TV while nobody is playing. Each scene is on its own:
// to add one, write it here and put it in `scenes` at the bottom.

import { galleryScenes } from './gallery';
import { Scene, Sprite, Stage, TAU, clamp, crowd, dress, ease, knock, pick, rand, resize, shuffle, some, spring, walls } from './stage';

const each = (stage: Stage, set: (sprite: Sprite, i: number) => void) => stage.sprites.forEach(set);

/** Faces drift about and bounce off the edges and each other. Hitting a corner is a big deal. */
const bounce: Scene = {
  name: 'bounce',
  seconds: 40,
  cast: (people) => crowd(people, clamp(people.length, 8, 14)),
  start(stage) {
    const { u } = stage;
    each(stage, (s) => {
      resize(s, rand(8, 12) * u);
      s.x = rand(s.size, stage.w - s.size);
      s.y = rand(s.size, stage.h - s.size);
      const direction = rand(0, TAU);
      const speed = rand(14, 22) * u;
      s.vx = Math.cos(direction) * speed;
      s.vy = Math.sin(direction) * speed;
      s.n = [rand(-40, 40), 0];
    });
    let quiet = 0;
    return (dt, t) => {
      if (quiet && t > quiet) {
        quiet = 0;
        stage.say('');
      }
      each(stage, (s) => {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.n[0] * dt;
        const hit = walls(s, stage, 1);
        if (hit) s.n[1] = 1;
        if (hit === 3) {
          stage.party();
          stage.say(`${s.person.name} hit the corner!`);
          quiet = t + 5;
        }
        s.n[1] = Math.max(0, s.n[1] - dt * 3);
        s.scale = 1 + 0.18 * s.n[1];
        // Knocks add and take away speed, so bring everyone back to a steady pace.
        const speed = Math.hypot(s.vx, s.vy) || 1;
        const steady = clamp(speed, 12 * u, 24 * u) / speed;
        s.vx *= steady;
        s.vy *= steady;
      });
      knock(stage.sprites, 1);
    };
  },
};

/** Everyone follows the leader round a looping path. */
const conga: Scene = {
  name: 'conga',
  seconds: 36,
  cast: (people) => crowd(people, clamp(people.length, 10, 18)),
  start(stage) {
    const { u, w, h } = stage;
    const loops = pick([
      [1, 2],
      [3, 2],
      [2, 3],
    ]);
    each(stage, (s, i) => {
      resize(s, 7 * u);
      s.z = 100 - i;
      if (i === 0) dress(s, 'hat');
    });
    stage.say('Conga line!');
    return (dt, t) => {
      each(stage, (s, i) => {
        const along = t * 0.34 - i * 0.2;
        const step = Math.sin(t * 8 - i * 0.9);
        s.x = w / 2 + 0.41 * w * Math.sin(loops[0] * along);
        s.y = h / 2 + 0.34 * h * Math.sin(loops[1] * along + 0.6) + step * 0.7 * u;
        s.rot = step * 11;
      });
    };
  },
};

const PILE_SECONDS = 34;

/** Faces drop in, pile up, and fall through the floor at the end. */
const pile: Scene = {
  name: 'pile',
  seconds: PILE_SECONDS,
  card: 'top',
  cast: (people) => crowd(people, clamp(people.length + 6, 14, 22)),
  start(stage) {
    const { u, w } = stage;
    const gravity = 70 * u;
    each(stage, (s, i) => {
      resize(s, rand(8.5, 11.5) * u);
      s.x = rand(0.1, 0.9) * w;
      s.y = -s.size;
      s.vx = rand(-6, 6) * u;
      s.vy = 0;
      s.n = [0.4 + i * 0.55];
    });
    return (dt, t) => {
      const floor = t < PILE_SECONDS - 4;
      each(stage, (s) => {
        if (t < s.n[0]) return;
        s.vy += gravity * dt;
        s.vx *= 1 - 0.6 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += (s.vx / s.size) * 57 * dt * 2;
      });
      const falling = stage.sprites.filter((s) => t >= s.n[0]);
      for (let pass = 0; pass < 3; pass++) {
        knock(falling, 0.2);
        falling.forEach((s) => walls(s, stage, 0.35, floor));
      }
    };
  },
};

/** One of you is the sun, and the rest go round. */
const orbit: Scene = {
  name: 'orbit',
  seconds: 34,
  cast: (people) => (people.length > 3 ? some(people, 9) : crowd(people, 6)),
  start(stage) {
    const { u, w, h } = stage;
    const tilt = rand(-0.25, 0.25);
    each(stage, (s, i) => {
      resize(s, i ? rand(6, 8) * u : 15 * u);
      s.n = [rand(0, TAU), 13 * u + (i - 1) * 4.4 * u];
      if (!i) dress(s, 'sun');
    });
    stage.say(`Everything revolves around ${stage.sprites[0].person.name}`);
    return (dt, t) => {
      each(stage, (s, i) => {
        if (!i) {
          s.x = w / 2;
          s.y = h / 2;
          s.z = 50;
          s.scale = 1 + 0.04 * Math.sin(t * 2);
          s.rot = Math.sin(t * 0.7) * 6;
          return;
        }
        const radius = s.n[1];
        const angle = s.n[0] + (t * 9 * u) / radius ** 1.5 * Math.sqrt(13 * u) * 1.6;
        const flatX = Math.cos(angle) * radius;
        const depth = Math.sin(angle);
        const flatY = depth * radius * 0.42;
        s.x = w / 2 + flatX * Math.cos(tilt) - flatY * Math.sin(tilt);
        s.y = h / 2 + flatX * Math.sin(tilt) + flatY * Math.cos(tilt);
        s.scale = 0.95 + 0.25 * depth;
        s.z = depth > 0 ? 60 + i : 40 - i;
        s.rot = -angle * 20;
      });
    };
  },
};

/** A stadium wave across rows of faces. */
const wave: Scene = {
  name: 'wave',
  seconds: 30,
  cast: (people) => crowd(people, 24),
  start(stage) {
    const { u, w, h } = stage;
    const columns = 8;
    each(stage, (s) => resize(s, 9 * u));
    stage.say('Do the wave!');
    return (dt, t) => {
      each(stage, (s, i) => {
        const column = i % columns;
        const row = Math.floor(i / columns);
        const up = Math.max(0, Math.sin(t * 2.6 - column * 0.55 - row * 0.3)) ** 2;
        s.x = w / 2 + (column - (columns - 1) / 2) * 11.4 * u;
        s.y = h / 2 + (row - 1) * 14 * u - up * 5 * u + 2 * u;
        s.scale = 1 + up * 0.28;
        s.rot = up * (column % 2 ? 9 : -9);
        s.z = Math.round(up * 10) + row;
      });
    };
  },
};

const AWARDS = [
  'Employee of the minute',
  'Reigning nap champion',
  'Probably knows where the remote is',
  'Most likely to want snacks',
  'World-class hugger',
  'Suspiciously good at games',
  'Dance floor legend',
  'Chief of the snack table',
  'Tells the best stories',
  'Laughs the loudest',
  'Undefeated at hide and seek',
  'Best face in the family (this minute)',
  'Ready to play. Are you?',
  'Official snack tester',
  'Has the winning smile',
  'Certified good sport',
  'Master of the dad joke',
  'Could win this whole thing',
  'Pancake flipping champion',
  'Always up for one more round',
];

const STAR_SECONDS = 6.5;

/** One face at a time gets the whole screen, and an award. */
const spotlight: Scene = {
  name: 'spotlight',
  seconds: (cast) => cast * STAR_SECONDS,
  card: 'top',
  words: 'under',
  cast: (people) => some(people, 5),
  start(stage) {
    const { u, w, h } = stage;
    const awards = shuffle(AWARDS);
    each(stage, (s) => {
      resize(s, 25 * u);
      s.alpha = 0;
      s.n = [0];
    });
    return (dt, t) => {
      each(stage, (s, i) => {
        const at = t - i * STAR_SECONDS;
        if (at < 0 || at > STAR_SECONDS) return void (s.alpha = 0);
        s.alpha = 1;
        const gone = ease((at - (STAR_SECONDS - 0.9)) / 0.8);
        s.x = w + s.size - (w / 2 + s.size) * spring(at / 0.9) - (w / 2 + s.size) * gone * gone;
        s.y = h * 0.42 + Math.sin(t * 2) * u;
        s.rot = Math.sin(t * 1.6) * 4 + (1 - spring(at / 0.9)) * 30;
        if (at > 0.7 && !s.n[0]) {
          s.n[0] = 1;
          stage.say(`${s.person.name}\n${awards[i % awards.length]}`);
          stage.pop(w / 2, h * 0.42, 40);
        }
        if (at > STAR_SECONDS - 1 && s.n[0] === 1) {
          s.n[0] = 2;
          stage.say('');
        }
      });
    };
  },
};

/** Faces float up as balloons. Now and then one pops. */
const balloons: Scene = {
  name: 'balloons',
  seconds: 38,
  cast: (people) => crowd(people, clamp(people.length, 10, 16)),
  start(stage) {
    const { u, w, h } = stage;
    const launch = (s: Sprite, below: number) => {
      s.n = [rand(0.08, 0.92) * w, rand(5, 9) * u, rand(0.6, 1.3), rand(0, TAU)];
      s.y = h + s.size + below;
    };
    each(stage, (s) => {
      resize(s, rand(8.5, 12) * u);
      dress(s, 'balloon');
      launch(s, rand(0, h * 1.2));
    });
    let nextPop = 5;
    return (dt, t) => {
      each(stage, (s) => {
        s.y -= s.n[1] * dt;
        const sway = t * s.n[2] + s.n[3];
        s.x = s.n[0] + Math.sin(sway) * 2.2 * u;
        s.rot = Math.cos(sway) * 7;
        if (s.y < -s.size * 2) launch(s, 0);
      });
      if (t < nextPop) return;
      nextPop = t + rand(3, 6);
      const inView = stage.sprites.filter((s) => s.y > s.size && s.y < h * 0.7);
      if (!inView.length) return;
      const popped = pick(inView);
      stage.pop(popped.x, popped.y, 34);
      launch(popped, rand(0, 10 * u));
    };
  },
};

/** Faces peek in from the edges of the screen. */
const peekaboo: Scene = {
  name: 'peekaboo',
  seconds: 32,
  cast: (people) => crowd(people, clamp(people.length, 6, 9)),
  start(stage) {
    const { u, w, h } = stage;
    // n: edge (0 bottom, 1 left, 2 top, 3 right), place along it, when it starts, how long it takes
    const hide = (s: Sprite, t: number, wait: number) => {
      const edge = Math.floor(rand(0, 4));
      s.n = [edge, rand(0.12, 0.88), t + wait, rand(3, 4.5)];
    };
    each(stage, (s, i) => {
      resize(s, rand(13, 18) * u);
      hide(s, 0, i * 0.7);
      s.alpha = 0;
    });
    stage.say('Peekaboo!');
    return (dt, t) => {
      each(stage, (s) => {
        const [edge, place, from, takes] = s.n;
        const p = (t - from) / takes;
        if (p >= 1) return hide(s, t, rand(0.3, 2.5));
        if (p < 0) return;
        s.alpha = 1;
        const out = p < 0.2 ? spring(p / 0.2) : p < 0.75 ? 1 : 1 - ease((p - 0.75) / 0.2);
        const reach = out * s.size * 0.62 - s.size * 0.55;
        const wiggle = p > 0.2 && p < 0.75 ? Math.sin(t * 7) * 6 : 0;
        if (edge === 0) [s.x, s.y, s.rot] = [place * w, h - reach, wiggle];
        else if (edge === 1) [s.x, s.y, s.rot] = [reach, place * h, 90 + wiggle];
        else if (edge === 2) [s.x, s.y, s.rot] = [place * w, reach, 180 + wiggle];
        else [s.x, s.y, s.rot] = [w - reach, place * h, -90 + wiggle];
      });
    };
  },
};

const REELS = 3;
const ON_A_REEL = 5;
const SPIN_SECONDS = 9;

/** A slot machine with three reels of faces. Three the same is a jackpot. */
const slots: Scene = {
  name: 'slots',
  seconds: SPIN_SECONDS * 4,
  cast(people) {
    const five = crowd(people, ON_A_REEL);
    return [...five, ...shuffle(five), ...shuffle(five)];
  },
  start(stage) {
    const { u, w, h } = stage;
    const cell = 19 * u;
    const length = cell * ON_A_REEL;
    const fast = 130 * u;
    const reels = [0, 1, 2].map((r) => stage.sprites.slice(r * ON_A_REEL, (r + 1) * ON_A_REEL));
    const offset = [0, 0, 0];
    let round = -1;
    let target = [0, 0, 0];
    let stops = [0, 0, 0];
    let told = false;
    let winner: Sprite[] = [];
    each(stage, (s) => resize(s, 16 * u));

    // How far a reel still has to turn when it stops in `left` seconds: full speed, then slowing over the last second.
    const toGo = (left: number) => (left <= 0 ? 0 : left < 1 ? (fast * left * left) / 2 : fast * (left - 0.5));
    const wrap = (value: number) => ((value % length) + length) % length;

    const spin = (t: number) => {
      told = false;
      winner = [];
      const jackpot = Math.random() < 0.4;
      const star = pick(reels[0]).person.id;
      const landing = reels.map((reel, r) => {
        if (jackpot) return reel.findIndex((s) => s.person.id === star);
        const index = Math.floor(rand(0, ON_A_REEL));
        // Without a jackpot, the last reel must not match the first two.
        return r === 2 && reel[index].person.id === star ? (index + 1) % ON_A_REEL : index;
      });
      if (!jackpot) landing[0] = reels[0].findIndex((s) => s.person.id === star);
      target = landing.map((index) => wrap(-index * cell));
      // Each reel turns a little longer than planned, so it carries on smoothly from where it was.
      stops = target.map((to, r) => {
        const planned = 2.6 + r * 1.3;
        return t + planned + wrap(offset[r] - to - toGo(planned)) / fast;
      });
      stage.say('');
    };

    return (dt, t) => {
      if (Math.floor(t / SPIN_SECONDS) !== round) {
        round = Math.floor(t / SPIN_SECONDS);
        spin(t);
      }
      reels.forEach((reel, r) => {
        offset[r] = wrap(target[r] + toGo(stops[r] - t));
        const settle = clamp(t - stops[r], 0, 0.5);
        const bump = Math.sin(settle * TAU) * (0.5 - settle) * 3 * u;
        reel.forEach((s, i) => {
          const along = wrap(i * cell + offset[r] + length / 2) - length / 2;
          s.x = w / 2 + (r - (REELS - 1) / 2) * 24 * u;
          s.y = h / 2 + along + bump;
          s.scale = Math.abs(along) < cell / 2 && t > stops[r] ? 1.12 : 0.92;
          s.alpha = Math.abs(along) > length / 2 - cell * 0.6 ? 0 : 1;
          s.rot = 0;
        });
      });
      if (!told && t > stops[2] + 0.3) {
        told = true;
        const middle = reels.map((reel, r) => reel[Math.round(wrap(-target[r]) / cell) % ON_A_REEL]);
        if (middle.every((s) => s.person.id === middle[0].person.id)) {
          winner = middle;
          stage.say(`JACKPOT! Three ${middle[0].person.name}s!`);
          stage.party();
        } else {
          stage.say(pick(['So close...', 'Spin again!', 'Nearly!', 'Not this time']));
        }
      }
      winner.forEach((s) => {
        s.rot = Math.sin(t * 12) * 10;
        s.scale = 1.2 + Math.sin(t * 6) * 0.08;
      });
    };
  },
};

/** Faces fly across the screen head first, with flames behind. */
const rockets: Scene = {
  name: 'rockets',
  seconds: 32,
  cast: (people) => crowd(people, clamp(people.length, 5, 8)),
  start(stage) {
    const { u, w, h } = stage;
    // n: when it sets off, wobble speed, wobble offset
    const launch = (s: Sprite, t: number, wait: number) => {
      const fromLeft = Math.random() < 0.5;
      const speed = rand(28, 46) * u;
      const climb = rand(-0.45, 0.45);
      s.x = fromLeft ? -s.size * 2 : w + s.size * 2;
      s.y = rand(0.15, 0.85) * h - (Math.sin(climb) * w) / 2;
      s.y = clamp(s.y, 0.1 * h, 0.9 * h);
      s.vx = Math.cos(climb) * speed * (fromLeft ? 1 : -1);
      s.vy = Math.sin(climb) * speed * rand(0.2, 0.5) * (s.y > h / 2 ? -1 : 1);
      s.n = [t + wait, rand(3, 6), rand(0, TAU)];
    };
    each(stage, (s, i) => {
      resize(s, rand(8, 12) * u);
      dress(s, 'rocket');
      launch(s, 0, i * 1.1);
    });
    stage.say('Blast off!');
    return (dt, t) => {
      each(stage, (s) => {
        if (t < s.n[0]) return;
        const wobble = Math.sin(t * s.n[1] + s.n[2]) * 5 * u;
        s.x += s.vx * dt;
        s.y += (s.vy + wobble) * dt;
        // The top of the head leads the way.
        s.rot = (Math.atan2(s.vy + wobble, s.vx) * 360) / TAU + 90;
        if (s.x < -s.size * 3 || s.x > w + s.size * 3) launch(s, t, rand(0.2, 2.5));
      });
    };
  },
};

/** Two of you bat a third one back and forth. */
const pong: Scene = {
  name: 'pong',
  seconds: 40,
  cast: (people) => crowd(people, 3),
  start(stage) {
    const { u, w, h } = stage;
    const [left, right, ball] = stage.sprites;
    const score = [0, 0];
    const reach = 8 * u;
    const edge = 8 * u;
    let aim = [0, 0];
    resize(left, 12 * u);
    resize(right, 12 * u);
    resize(ball, 6 * u);
    dress(left, 'paddle-left');
    dress(right, 'paddle-right');
    left.x = edge;
    right.x = w - edge;
    left.y = right.y = h / 2;
    const tell = () => stage.say(`${left.person.name} ${score[0]} : ${score[1]} ${right.person.name}`);
    const serve = (towards: number) => {
      const angle = rand(-0.5, 0.5);
      ball.x = w / 2;
      ball.y = h / 2;
      ball.vx = Math.cos(angle) * 40 * u * towards;
      ball.vy = Math.sin(angle) * 40 * u;
      aim = [rand(-1, 1), rand(-1, 1)];
    };
    serve(Math.random() < 0.5 ? 1 : -1);
    tell();
    return (dt, t) => {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.rot += 300 * dt * Math.sign(ball.vx);
      if (ball.y < ball.size / 2 || ball.y > h - ball.size / 2) {
        ball.y = clamp(ball.y, ball.size / 2, h - ball.size / 2);
        ball.vy = -ball.vy;
      }
      [left, right].forEach((paddle, side) => {
        const coming = side ? ball.vx > 0 : ball.vx < 0;
        // Each player aims a little off, and only so fast, so now and then they miss.
        const wanted = coming ? ball.y + aim[side] * reach * 1.15 : h / 2 + Math.sin(t + side) * 6 * u;
        const most = 30 * u * dt;
        paddle.y = clamp(paddle.y + clamp(wanted - paddle.y, -most, most), paddle.size / 2, h - paddle.size / 2);
        paddle.rot = Math.sin(t * 3 + side) * 5;
        paddle.scale = Math.max(1, paddle.scale - dt);
        const face = side ? right.x - 7.5 * u : left.x + 7.5 * u;
        const passed = side ? ball.x >= face : ball.x <= face;
        if (!coming || !passed || Math.abs(ball.x - face) > 3 * u) return;
        const off = (ball.y - paddle.y) / reach;
        if (Math.abs(off) > 1) return;
        const speed = Math.min(62 * u, Math.hypot(ball.vx, ball.vy) * 1.05);
        ball.vx = Math.cos(off * 0.9) * speed * (side ? -1 : 1);
        ball.vy = Math.sin(off * 0.9) * speed;
        ball.x = face;
        paddle.scale = 1.2;
        aim[side] = rand(-1, 1);
        stage.pop(ball.x, ball.y, 8);
      });
      if (ball.x > -ball.size && ball.x < w + ball.size) return;
      const scorer = ball.x < 0 ? 1 : 0;
      score[scorer]++;
      stage.pop(clamp(ball.x, 0, w), ball.y, 40);
      tell();
      serve(scorer ? -1 : 1);
    };
  },
};

/** A slowly turning, breathing spiral of faces. */
const spiral: Scene = {
  name: 'spiral',
  seconds: 30,
  cast: (people) => crowd(people, 24),
  start(stage) {
    const { u, w, h } = stage;
    const turn = Math.random() < 0.5 ? 1 : -1;
    each(stage, (s) => resize(s, 6.2 * u));
    return (dt, t) => {
      const breathe = 1 + 0.16 * Math.sin(t * 0.9);
      const arrive = ease(t / 2.5);
      each(stage, (s, i) => {
        const radius = 5.3 * u * Math.sqrt(i + 0.6) * breathe * arrive;
        const angle = i * 2.39996 + t * 0.45 * turn;
        s.x = w / 2 + Math.cos(angle) * radius * 1.55;
        s.y = h / 2 + Math.sin(angle) * radius;
        s.scale = 1 + 0.22 * Math.sin(t * 2.6 - i * 0.32);
        s.rot = -t * 40 * turn;
        s.z = Math.round(s.scale * 20);
      });
    };
  },
};

/** Faces shoot up from the bottom like a fountain. */
const fountain: Scene = {
  name: 'fountain',
  seconds: 30,
  card: 'top',
  cast: (people) => crowd(people, clamp(people.length + 4, 12, 18)),
  start(stage) {
    const { u, w, h } = stage;
    const gravity = 62 * u;
    const launch = (s: Sprite, t: number, wait: number) => {
      s.n = [t + wait, rand(-200, 200)];
      s.x = w / 2 + rand(-3, 3) * u;
      s.y = h + s.size;
      s.vx = rand(-22, 22) * u;
      s.vy = -rand(64, 80) * u;
    };
    each(stage, (s, i) => {
      resize(s, rand(7, 9.5) * u);
      launch(s, 0, i * 0.22);
    });
    return (dt, t) => {
      each(stage, (s) => {
        if (t < s.n[0]) return;
        s.vy += gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.n[1] * dt;
        s.scale = clamp(1.25 - s.y / h / 2, 0.75, 1.25);
        if (s.y > h + s.size * 1.5 && s.vy > 0) launch(s, t, rand(0, 0.6));
      });
    };
  },
};

/** A row of dancers keeping time under a disco ball. */
const disco: Scene = {
  name: 'disco',
  seconds: 34,
  card: 'top',
  cast: (people) => crowd(people, clamp(people.length, 6, 9)),
  start(stage) {
    const { u, w, h } = stage;
    const count = stage.sprites.length;
    each(stage, (s, i) => {
      resize(s, 8.2 * u);
      dress(s, i % 2 ? 'dancer-b' : 'dancer');
      s.n = [i];
    });
    stage.say('Dance break!');
    let lastBar = 0;
    return (dt, t) => {
      const beat = t * 2; // 120 a minute
      const bar = Math.floor(beat / 8);
      if (bar !== lastBar) {
        lastBar = bar;
        // Two neighbours swap places every other bar.
        const at = Math.floor(rand(0, count - 1));
        const a = stage.sprites.find((s) => Math.round(s.n[0]) === at);
        const b = stage.sprites.find((s) => Math.round(s.n[0]) === at + 1);
        if (a && b) [a.n[0], b.n[0], a.n[1], b.n[1], a.n[2], b.n[2]] = [at + 1, at, at, at + 1, t, t];
      }
      each(stage, (s, i) => {
        const swap = s.n[2] ? ease((t - s.n[2]) / 0.8) : 1;
        const place = s.n[2] ? s.n[1] + (s.n[0] - s.n[1]) * swap : s.n[0];
        const hop = Math.abs(Math.sin((beat * TAU) / 2));
        const jump = beat % 8 > 7 ? Math.sin((beat % 1) * Math.PI) * 4 * u : 0;
        s.x = w / 2 + (place - (count - 1) / 2) * 10 * u + Math.sin((beat * TAU) / 4) * 1.6 * u;
        s.y = h * 0.56 - hop * 2.2 * u - jump - Math.sin(swap * Math.PI) * 5 * u * (i % 2 ? 1 : -0.4);
        s.rot = Math.sin((beat * TAU) / 2) * 12 * (i % 2 ? 1 : -1);
        s.z = 10 + Math.round(Math.sin(swap * Math.PI) * 5);
      });
    };
  },
};

const PLACES = [
  { x: 0, tall: 15, after: 2.6 },
  { x: -18, tall: 10, after: 1.5 },
  { x: 18, tall: 6.5, after: 0.4 },
];

let podiumGame = '';

/** The real leaderboard of one game, on a podium. */
const podium: Scene = {
  name: 'podium',
  seconds: 15,
  card: 'top',
  ready: (people, extras) => extras.champions.length > 0,
  cast(people, extras) {
    const { game, rows } = pick(extras.champions);
    podiumGame = game;
    return rows.slice(0, 3).map((row) => ({ person: row.person, label: `${row.person.name} · ${row.wins} ${row.wins === 1 ? 'win' : 'wins'}` }));
  },
  start(stage) {
    const { u, w, h } = stage;
    let cheered = false;
    each(stage, (s, i) => {
      resize(s, 13 * u);
      dress(s, `podium-${i + 1}`);
      s.el.style.setProperty('--tall', `${PLACES[i].tall * u + h}px`);
      s.z = 10 - i;
    });
    stage.say(`${podiumGame} champions`);
    return (dt, t) => {
      each(stage, (s, i) => {
        const place = PLACES[i];
        const up = spring((t - place.after) / 1.1);
        const stand = h - 7 * u - place.tall * u - s.size / 2;
        const leaving = ease((t - 13.8) / 1);
        s.x = w / 2 + place.x * u;
        s.y = h + s.size + (stand - h - s.size) * up * (1 - leaving);
        if (!i && t > 4) s.y -= Math.abs(Math.sin(t * 4)) * 1.4 * u * (1 - leaving);
        s.rot = 0;
      });
      if (!cheered && t > 3.6) {
        cheered = true;
        stage.party();
      }
    };
  },
};

type Shape = (i: number, count: number) => [number, number];

const heart: Shape = (i, count) => {
  const a = (i / count) * TAU;
  return [(16 * Math.sin(a) ** 3) / 16, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16 - 0.1];
};
const ring: Shape = (i, count) => [Math.cos((i / count) * TAU), Math.sin((i / count) * TAU)];
const star: Shape = (i, count) => {
  const along = (i / count) * 10;
  const corner = Math.floor(along);
  const point = (k: number): [number, number] => {
    const radius = k % 2 ? 0.45 : 1.05;
    const angle = (k / 10) * TAU - TAU / 4;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  };
  const [from, to] = [point(corner), point(corner + 1)];
  const part = along - corner;
  return [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part];
};
const smile: Shape = (i, count) => {
  if (i === 0) return [-0.4, -0.35];
  if (i === 1) return [0.4, -0.35];
  const mouth = Math.min(7, Math.floor(count / 3));
  if (i < 2 + mouth) {
    const a = TAU * (0.07 + (0.36 * (i - 2)) / (mouth - 1));
    return [Math.cos(a) * 0.6, Math.sin(a) * 0.6];
  }
  return ring(i - 2 - mouth, count - 2 - mouth);
};
const zigzag: Shape = (i, count) => [((i / (count - 1)) * 2 - 1) * 1.5, i % 2 ? 0.35 : -0.35];

/** Everyone gets together to make a shape, then another. */
const shapes: Scene = {
  name: 'shapes',
  seconds: 36,
  cast: (people) => crowd(people, 20),
  start(stage) {
    const { u, w, h } = stage;
    const order = shuffle([heart, smile, star, ring, zigzag]);
    const count = stage.sprites.length;
    each(stage, (s) => {
      resize(s, 6.4 * u);
      s.x = rand(0, w);
      s.y = rand(0, h);
    });
    return (dt, t) => {
      const shape = order[Math.floor(t / 7) % order.length];
      const pull = 1 - Math.exp(-dt * 3.2);
      each(stage, (s, i) => {
        const [x, y] = shape(i, count);
        const beat = Math.sin(t * 3 - i * 0.4);
        s.x += (w / 2 + x * 24 * u * (1 + 0.03 * beat) - s.x) * pull;
        s.y += (h / 2 + y * 21 * u * (1 + 0.03 * beat) - s.y) * pull;
        s.scale = 1 + 0.1 * beat;
        s.rot = beat * 6;
      });
    };
  },
};

/** Faces swing on strings of different lengths, drifting in and out of step. */
const pendulums: Scene = {
  name: 'pendulums',
  seconds: 36,
  card: 'bottom',
  cast: (people) => crowd(people, 12),
  start(stage) {
    const { u, w } = stage;
    const count = stage.sprites.length;
    each(stage, (s, i) => {
      resize(s, 6.6 * u);
      dress(s, 'pendulum');
      // Each one swings a little faster than the one before, so the pattern comes round every 36 seconds.
      const swings = 16 + i;
      const length = 44 * u * (16 / swings) ** 2;
      s.n = [length, (swings / 36) * TAU];
      s.el.style.setProperty('--string', `${length}px`);
      s.z = i;
    });
    return (dt, t) => {
      const start = ease(t / 3);
      each(stage, (s, i) => {
        const angle = 0.24 * start * Math.cos(s.n[1] * t);
        s.x = (w * (i + 1.5)) / (count + 2) + Math.sin(angle) * s.n[0];
        s.y = -2 * u + Math.cos(angle) * s.n[0];
        s.rot = (-angle * 360) / TAU;
      });
    };
  },
};

const COLUMNS = 6;
const ROWS = 3;
const SHOTS = 3;

/** One of you at the bottom, shooting at rows of the others as they march down. Nobody shoots back. */
const blaster: Scene = {
  name: 'blaster',
  seconds: 45,
  card: 'top',
  cast(people) {
    const [hero] = some(people, 1);
    const others = people.filter((person) => person !== hero.person);
    return [hero, ...crowd(others.length ? others : people, COLUMNS * ROWS + SHOTS)];
  },
  start(stage) {
    const { u, w, h } = stage;
    const [hero, ...rest] = stage.sprites;
    const shots = rest.slice(0, SHOTS);
    const crowded = rest.slice(SHOTS);
    const across = 11 * u;
    const down = 9.5 * u;
    const room = w - (COLUMNS - 1) * across - 12 * u;
    let side = 0; // how far the rows have marched across
    let drop = -h; // and down
    let heading = 1;
    let target: Sprite | undefined;
    let reload = 1.5;
    let nextWave = 0;
    let quiet = 5;

    resize(hero, 9 * u);
    dress(hero, 'cannon');
    hero.x = w / 2;
    hero.y = h - 7 * u;
    hero.z = 5;
    shots.forEach((shot) => {
      resize(shot, 5 * u);
      dress(shot, 'shot');
      shot.alpha = 0;
      shot.z = 4;
    });
    // n: 1 while standing, and when it was hit
    crowded.forEach((s) => {
      resize(s, 7.4 * u);
      s.n = [1, 0];
    });
    stage.say(`${hero.person.name} against everyone!`);

    return (dt, t) => {
      if (quiet && t > quiet) {
        quiet = 0;
        stage.say('');
      }
      const standing = crowded.filter((s) => s.n[0]);

      // The rows march faster as they thin out, and step down at each edge.
      if (drop < 0) drop = Math.min(0, drop + 40 * u * dt);
      else {
        side += heading * (5 + (crowded.length - standing.length) * 0.9) * u * dt;
        if (side > room || side < 0) {
          side = clamp(side, 0, room);
          heading = -heading;
          drop += 2.2 * u;
        }
      }
      crowded.forEach((s, i) => {
        const column = i % COLUMNS;
        const row = Math.floor(i / COLUMNS);
        s.x = 6 * u + column * across + side;
        s.y = 9 * u + row * down + drop + Math.sin(t * 4 + column) * 0.6 * u;
        s.rot = Math.sin(t * 4 + i) * 8;
        const gone = s.n[0] ? 0 : clamp((t - s.n[1]) / 0.25, 0, 1);
        s.scale = 1 + gone * 0.6;
        s.alpha = 1 - gone;
      });

      // A new wave once they are all gone, or if they get too close.
      const lowest = Math.max(0, ...standing.map((s) => s.y));
      if (!nextWave && (!standing.length || lowest > h - 19 * u)) {
        nextWave = t + 2.5;
        quiet = t + 2.5;
        if (standing.length) stage.say('Too close! Again!');
        else {
          stage.say(`${hero.person.name} got them all!`);
          stage.party();
        }
      }
      if (nextWave && t > nextWave) {
        nextWave = 0;
        side = rand(0, room);
        drop = -h;
        crowded.forEach((s) => (s.n = [1, 0]));
      }

      // The hero slides under whoever they are aiming at, a little ahead of where that face is now.
      if (!target?.n[0]) target = standing.length ? pick(standing) : undefined;
      const lead = target && drop >= 0 ? (heading * 5 * u * (hero.y - target.y)) / (75 * u) : 0;
      const wanted = target ? target.x + lead : w / 2 + Math.sin(t) * 10 * u;
      const most = 34 * u * dt;
      hero.x = clamp(hero.x + clamp(wanted - hero.x, -most, most), 5 * u, w - 5 * u);
      hero.rot = clamp((wanted - hero.x) / u, -10, 10);
      hero.scale = Math.max(1, hero.scale - dt * 1.5);

      reload -= dt;
      const free = shots.find((shot) => !shot.alpha);
      if (free && target && drop >= 0 && reload <= 0 && Math.abs(wanted - hero.x) < 1.5 * u) {
        reload = rand(0.45, 0.9);
        free.alpha = 1;
        free.x = hero.x;
        free.y = hero.y - 6 * u;
        hero.scale = 1.15;
        target = undefined;
      }
      shots.forEach((shot) => {
        if (!shot.alpha) return;
        shot.y -= 75 * u * dt;
        const hit = standing.find((s) => s.n[0] && Math.hypot(s.x - shot.x, s.y - shot.y) < s.size / 2 + u);
        if (hit) {
          hit.n = [0, t];
          stage.pop(hit.x, hit.y, 16);
        }
        if (hit || shot.y < -shot.size) shot.alpha = 0;
      });
    };
  },
};

const ROLLERS = 4;
const COINS_EACH = 3;

/** A side-scroller: one of you runs along, hops over the others as they roll in, collects some and stomps on a few. */
const runner: Scene = {
  name: 'runner',
  seconds: 42,
  card: 'top',
  cast(people) {
    const [hero] = some(people, 1);
    const others = people.filter((person) => person !== hero.person);
    return [hero, ...crowd(others.length ? others : people, ROLLERS * (1 + COINS_EACH))];
  },
  start(stage) {
    const { u, w, h } = stage;
    const [hero, ...rest] = stage.sprites;
    const rollers = rest.slice(0, ROLLERS);
    const coins = rest.slice(ROLLERS);
    const ground = h - 8 * u; // matches the strip drawn in screensaver.module.scss
    const speed = 26 * u; // how fast the ground goes by, also in the stylesheet
    const gravity = 110 * u;
    const standing = ground - 12.2 * u; // where the hero's face is when their feet are on the ground
    let up = 0; // how high the hero is
    let rising = 0;
    let quiet = 4;

    resize(hero, 8 * u);
    dress(hero, 'dancer-run');
    hero.x = 26 * u;
    hero.z = 20;

    // n for a roller: 1 while rolling, 1 if it is one to stomp on, when it was squashed
    const send = (roller: Sprite, i: number, x: number) => {
      roller.x = x;
      roller.n = [1, Math.random() < 0.35 ? 1 : 0, 0];
      roller.alpha = 1;
      coins.slice(i * COINS_EACH, (i + 1) * COINS_EACH).forEach((coin) => (coin.n = [roller.n[1] ? 0 : 1]));
    };
    rollers.forEach((roller, i) => {
      resize(roller, 6.5 * u);
      roller.y = ground - roller.size / 2;
      send(roller, i, w + (10 + i * 38) * u);
    });
    coins.forEach((coin) => {
      resize(coin, 4.4 * u);
      dress(coin, 'coin');
      coin.z = 10;
    });
    stage.say(`Run, ${hero.person.name}, run!`);

    return (dt, t) => {
      if (quiet && t > quiet) {
        quiet = 0;
        stage.say('');
      }
      // The hero stays put while the world goes by.
      rising -= gravity * dt;
      up = Math.max(0, up + rising * dt);
      if (!up) rising = 0;
      hero.y = standing - up;
      hero.rot = up ? clamp(-rising / u / 4, -14, 14) : Math.sin(t * 20) * 3;
      hero.scale = Math.max(1, hero.scale - dt);

      rollers.forEach((roller, i) => {
        roller.x -= (speed + 6 * u) * dt;
        roller.rot -= 500 * dt;
        const away = roller.x - hero.x;
        if (!roller.n[0]) {
          const flat = clamp((t - roller.n[2]) / 0.2, 0, 1);
          roller.alpha = 1 - flat;
          roller.scale = 1 + flat * 0.5;
        } else {
          roller.scale = 1;
          // A hop that clears it, or a later one that comes down on top of it.
          if (!up && away > 0 && away < (roller.n[1] ? 12 : 16) * u) rising = (roller.n[1] ? 44 : 56) * u;
          const feet = hero.y + 12.2 * u;
          if (rising < 0 && Math.abs(away) < 6 * u && feet > roller.y - roller.size) {
            roller.n = [0, 0, t];
            rising = 40 * u;
            hero.scale = 1.2;
            stage.pop(roller.x, roller.y, 24);
          }
        }
        coins.slice(i * COINS_EACH, (i + 1) * COINS_EACH).forEach((coin, k) => {
          coin.x = roller.x + (k - 1) * 7 * u - 2 * u;
          coin.y = standing - (k === 1 ? 13 : 10) * u + Math.sin(t * 5 + k) * 0.5 * u;
          coin.scale = Math.abs(Math.cos(t * 4 + k)) * 0.8 + 0.2;
          if (coin.n[0] && Math.hypot(coin.x - hero.x, coin.y - hero.y) < 6 * u) {
            coin.n[0] = 0;
            stage.pop(coin.x, coin.y, 8);
          }
          coin.alpha = coin.n[0];
        });
        if (roller.x < -20 * u) {
          const last = Math.max(w, ...rollers.map((other) => other.x));
          send(roller, i, last + rand(34, 52) * u);
        }
      });
    };
  },
};

export const scenes: Scene[] = [
  runner,
  blaster,
  bounce,
  conga,
  pile,
  orbit,
  wave,
  spotlight,
  balloons,
  peekaboo,
  slots,
  rockets,
  pong,
  spiral,
  fountain,
  disco,
  podium,
  shapes,
  pendulums,
  ...galleryScenes,
];
