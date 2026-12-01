// Ascent: a platform climber on the keyboard, the Game example (/examples/game/).
//
// Run with momentum, jump from floor to floor, bounce off the walls, and keep ahead of the screen
// once it starts to rise. A demo climbs by itself until someone plays. What shortcutter does here:
// - running reads the held keys every frame (isPressed), on physical keys, so A and D work on AZERTY;
// - jumping happens while an arrow is held, so it watches the held keys with subscribe(): Space
//   down jumps, Space up early cuts the jump short;
// - demo, playing, paused and game over are contexts, each with its own keys;
// - the instance listens on the game only, and lets go of every key when it loses focus.

import { createShortcutter, type Shortcutter } from 'shortcutter';
import { mac } from '../keycaps';

/* ---------- The tower, in metres-ish units; y goes up ---------- */

const W = 40; // wall to wall
const VIEW = 30; // visible height
const GAP = 5; // between floors
const SIZE = 1.6; // the climber, a square

const STEP = 1 / 60;
const GRAVITY = 70;
const LIFT = 0.4; // while rising, speed weakens gravity by up to this much, at MAX_SPEED
const RUN_ACCEL = 70;
const AIR_ACCEL = 45;
const FRICTION = 55;
const MAX_RUN = 26;
const MAX_SPEED = 32; // wall kicks carry past running speed, up to this
const OVERSPEED_DECAY = 6; // on the ground, speed above running speed fades this slowly
const JUMP = 32; // standing jump: 32² / (2 × 70) ≈ 7.3, about one and a half floors
const SPEED_JUMP = 0.6; // extra jump speed per unit of run speed: a full-speed jump clears floors
const CUT = 0.45; // letting go of jump while rising keeps this much of the speed
const BOUNCE = 0.95; // speed kept when bouncing off a wall
const WALL_GRACE = 0.25; // after a wall hit, the key still pointing at it is ignored this long
const KICK_SPEED = 1.1; // a wall kick adds this much to the speed
const BUFFER = 0.12; // a jump pressed this long before landing still jumps
const COYOTE = 0.08; // and one pressed this long after running off an edge
const SCROLL_FROM = 5; // the screen starts rising once this floor is reached
const SCROLL_START = 1; // its first speed, units per second
const SCROLL_STEP = 0.5; // and how much faster every SCROLL_EVERY seconds
const SCROLL_EVERY = 30;
const SCROLL_MAX = 7;
const FOLLOW = 0.4; // the camera keeps the climber this far up the view
const MARGIN = 2; // how far below the screen's edge the climber may drop before it ends
const COMBO_TIME = 2.5; // seconds on the ground before a combo ends
const WALL_WINDOW = 0.15; // a jump this close to hitting a wall is a wall kick
const WALL_KICK = 10; // the wall kick's extra upward speed
const SPIN_SPEED = 18; // a jump this fast (or any combo jump) spins
const SPIN_RATE = 2.2 * Math.PI; // radians per second while spinning

/** Stardust: small squares in the site's colours, fading as they fall. */
type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: number;
  size: number;
};
/** Text rising from where something happened: "+3 floors", "Combo ×4". */
type Popup = { text: string; x: number; y: number; life: number; big: boolean };

type Floor = { n: number; y: number; x0: number; x1: number };

export type Mode = 'demo' | 'playing' | 'paused' | 'game-over';

export type HudState = {
  mode: Mode;
  floor: number;
  score: number;
  /** Jumps in the current combo (each over two floors or more) and the floors they covered. */
  combo: { jumps: number; floors: number };
};

export type AscentOptions = {
  /** Space or Enter on the demo: the page opens the game's dialog, then calls start(). */
  onPlay: () => void;
  /** Escape: the page closes the dialog, then calls toDemo(). */
  onQuit: () => void;
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const rand = (min: number, max: number) => min + Math.random() * (max - min);

export function createAscent(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  options: AscentOptions,
) {
  const ctx = canvas.getContext('2d')!;
  const hudListeners = new Set<(state: HudState) => void>();

  let mode: Mode = 'demo';
  let floors: Floor[] = [];
  const me = { x: 0, y: 0, vx: 0, vy: 0, ground: undefined as Floor | undefined };
  let camera = 0; // world y at the bottom of the view
  let scroll = 0; // how fast the screen rises, units per second
  let climbing = 0; // seconds since the screen started rising
  let best = 0; // highest floor this run
  let bonus = 0; // combo points banked this run
  let combo = { jumps: 0, floors: 0 };
  let comboLeft = 0;
  let jumpFrom = 0; // floor a jump started from
  let jumpQueued = -1; // seconds left on a buffered jump, or below zero
  let sinceGround = 0; // seconds since standing on a floor, for coyote time
  let rising = false; // the jump key is still down from this jump
  let over = 0; // seconds since the game ended
  let time = 0;

  // Effects: they never change the game, only how it looks.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let particles: Particle[] = [];
  let popups: Popup[] = [];
  let wallTime = 0; // seconds left to turn a wall hit into a wall kick
  let wallGrace = 0; // seconds left of ignoring the key that still points at the wall
  let spin = 0; // the climber's angle
  let spinning = false;
  let squash = 0; // seconds left of the landing squash
  let shake = 0; // seconds left of the screen shake

  /* ---------- Floors: generated as the camera climbs ---------- */

  function floorAt(n: number): Floor {
    while (floors.length <= n) {
      const k = floors.length;
      // Every 25th floor spans the tower; the others narrow as you climb.
      const width = k % 25 === 0 ? W : clamp(26 - k * 0.05 + rand(-3, 3), 10, 30);
      const x0 = width === W ? 0 : rand(1, W - 1 - width);

      floors.push({ n: k, y: k * GAP, x0, x1: x0 + width });
    }
    return floors[n]!;
  }

  function reset(): void {
    floors = [];
    floorAt(0);
    Object.assign(me, { x: W / 2 - SIZE / 2, y: 0, vx: 0, vy: 0, ground: floors[0] });
    camera = -2;
    scroll = 0;
    climbing = 0;
    best = 0;
    bonus = 0;
    combo = { jumps: 0, floors: 0 };
    comboLeft = 0;
    jumpQueued = -1;
    rising = false;
    over = 0;
    particles = [];
    popups = [];
    spin = 0;
    spinning = false;
    wallTime = 0;
    wallGrace = 0;
  }

  /* ---------- Keys: one instance on the game, a context per state ---------- */

  const keys: Shortcutter = createShortcutter({ target: stage, mac });
  const play = () => options.onPlay();
  const quit = () => options.onQuit();
  const stay = { preventDefault: true } as const;

  keys.listen('Space', play, { ...stay, context: 'demo', description: 'Play' });
  keys.listen('Enter', play, { ...stay, context: 'demo', description: 'Play' });
  keys.listen('P', () => pause(), { context: 'playing', description: 'Pause' });
  keys.listen('Escape', quit, { ...stay, context: 'playing', description: 'Quit' });
  keys.listen('Space', () => resume(), { ...stay, context: 'paused', description: 'Play on' });
  keys.listen('P', () => resume(), { context: 'paused', description: 'Play on' });
  keys.listen('Escape', quit, { ...stay, context: 'paused', description: 'Quit' });
  keys.listen('Space', () => start(), { ...stay, context: 'game-over', description: 'Play again' });
  keys.listen('Escape', quit, { ...stay, context: 'game-over', description: 'Quit' });

  // Running is read every frame from the keys held right now (stick(), below). These listeners
  // keep the arrows and Space from scrolling the page and list the controls in the help screen.
  const listed = () => {};

  keys.listen('Arrow*', listed, {
    ...stay,
    context: 'playing',
    phases: ['down', 'press'],
    description: 'Run (← →), jump (↑)',
  });
  keys.listen('A', listed, { context: 'playing', description: 'Run (A D), jump (W)' });
  keys.listen('Space', listed, {
    ...stay,
    context: 'playing',
    phases: ['down', 'press'],
    description: 'Jump: hold for full height, faster runs jump higher',
  });

  // Jumping while running: listen() matches whole combinations, and → + Space is not Space. So the
  // jump watches the held keys with subscribe(), whatever else is down: down jumps, up cuts it short.
  const JUMP_KEYS = ['space', 'arrowup', 'w'];
  let jumpHeld = false;

  keys.subscribe((held) => {
    const down = JUMP_KEYS.some((key) => held.includes(key));

    if (down === jumpHeld) return;
    jumpHeld = down;
    if (mode !== 'playing') return;
    if (down) jumpQueued = BUFFER;
    else cutJump();
  });

  /** Left and right from the held keys: -1, 0 or 1. */
  function stick(): number {
    const right = keys.isPressed('ArrowRight') || keys.isPressed('D');
    const left = keys.isPressed('ArrowLeft') || keys.isPressed('A');

    return Number(right) - Number(left);
  }

  function setMode(next: Mode): void {
    mode = next;
    keys.contexts.activate(next);
    emit();
  }

  /* ---------- Flow ---------- */

  function start(): void {
    reset();
    setMode('playing');
  }

  function toDemo(): void {
    reset();
    setMode('demo');
  }

  function pause(): void {
    if (mode !== 'playing') return;
    setMode('paused');
  }

  function resume(): void {
    if (mode !== 'paused') return;
    setMode('playing');
  }

  // Leaving the game (a click elsewhere, Tab, another window) pauses it. shortcutter has already
  // let go of the held keys, so the climber does not run off a ledge on their own.
  stage.addEventListener('blur', () => pause());

  /* ---------- Jumping ---------- */

  function jump(): void {
    // Jumping as the climber hits a wall turns the run into height: a wall kick.
    const kick = wallTime > 0;

    if (kick) me.vx = clamp(me.vx * KICK_SPEED, -MAX_SPEED, MAX_SPEED);

    me.vy = JUMP + Math.abs(me.vx) * SPEED_JUMP + (kick ? WALL_KICK : 0);
    jumpFrom = me.ground?.n ?? jumpFrom;
    me.ground = undefined;
    sinceGround = COYOTE; // no second jump from coyote time
    jumpQueued = -1;
    rising = true;
    // Fast jumps and jumps inside a combo spin, in the direction of the run.
    spinning = kick || Math.abs(me.vx) > SPIN_SPEED || combo.jumps > 0;
    dust(me.x + SIZE / 2, me.y, 6, 4);
    if (kick) {
      wallTime = 0;
      const wall = me.x < W / 2 ? 0 : W;

      popup('Wall kick', wall + (wall ? -6 : 6), me.y + SIZE + 1, false);
      dust(wall, me.y + SIZE / 2, 16, 9);
    }
  }

  function cutJump(): void {
    if (rising && me.vy > 0) me.vy *= CUT;
    rising = false;
  }

  function land(floor: Floor): void {
    me.y = floor.y;
    me.vy = 0;
    me.ground = floor;
    sinceGround = 0;
    rising = false;

    const climbed = floor.n - jumpFrom;

    if (climbed >= 2) {
      combo = { jumps: combo.jumps + 1, floors: combo.floors + climbed };
      comboLeft = COMBO_TIME;
      popup(`+${climbed} floors`, me.x + SIZE / 2, me.y + SIZE + 1, false);
      dust(me.x + SIZE / 2, me.y, 14 + combo.jumps * 4, 10);
      if (climbed >= 3) shake = 0.15;
    } else if (climbed !== 0) {
      endCombo();
    }
    if (floor.n > best) {
      best = floor.n;
      // A milestone floor: a burst across it.
      if (floor.n % 25 === 0 && floor.n > 0) {
        for (let x = 2; x < W; x += 4) dust(x, floor.y, 3, 8);
        popup(`Floor ${floor.n}`, W / 2, floor.y + 3, true);
      }
    }
    spinning = false;
    spin = 0;
    squash = 0.12;
  }

  /** Sends up `count` specks of stardust from (x, y). */
  function dust(x: number, y: number, count: number, speed: number): void {
    for (let i = 0; i < (calm ? Math.ceil(count / 4) : count); i++) {
      const angle = rand(0.15, Math.PI - 0.15);
      const v = rand(0.3, 1) * speed;
      const life = rand(0.4, 0.9);

      particles.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        life,
        max: life,
        color: i % 3,
        size: rand(0.25, 0.55),
      });
    }
  }

  function popup(text: string, x: number, y: number, big: boolean): void {
    popups.push({ text, x: clamp(x, 4, W - 4), y, life: big ? 1.6 : 1, big });
  }

  /** Effects move on whether the game runs or ended, never while paused. */
  function updateEffects(dt: number): void {
    for (const p of particles) {
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    particles = particles.filter((p) => p.life > 0);
    for (const p of popups) {
      p.y += 3 * dt;
      p.life -= dt;
    }
    popups = popups.filter((p) => p.life > 0);
    if (spinning) {
      spin += SPIN_RATE * dt * (me.vx < 0 ? 1 : -1);
      // A trail of stardust behind a spinning jump.
      if (!calm && Math.random() < 0.7) dust(me.x + SIZE / 2, me.y + SIZE / 2, 1, 2);
    }
    squash = Math.max(0, squash - dt);
    shake = Math.max(0, shake - dt);
  }

  /** A combo of two jumps or more banks its floors, squared. */
  function endCombo(): void {
    if (combo.jumps >= 2) {
      const points = combo.floors * combo.floors;

      bonus += points;
      popup(`Combo ×${combo.jumps} · +${points}`, me.x + SIZE / 2, me.y + SIZE + 3, true);
      dust(me.x + SIZE / 2, me.y + SIZE, 24, 12);
    }
    combo = { jumps: 0, floors: 0 };
    comboLeft = 0;
  }

  /* ---------- The demo climber ---------- */

  /**
   * Where to run and when to jump for the next floor up. Under it: from the middle of the part both
   * floors share. Off to the side: a running jump from the edge, carrying the speed across.
   */
  function plan(): { dir: number; jump: boolean } {
    const here = me.ground;
    const target = floorAt((here?.n ?? jumpFrom) + 1);

    if (!here) {
      // In the air: steer for the middle of the floor ahead.
      const dx = (target.x0 + target.x1) / 2 - SIZE / 2 - me.x;

      return { dir: Math.abs(dx) > 0.8 ? Math.sign(dx) : 0, jump: false };
    }

    const left = Math.max(here.x0, target.x0);
    const right = Math.min(here.x1, target.x1);

    if (right - left > SIZE + 1) {
      const dx = (left + right) / 2 - SIZE / 2 - me.x;
      const dir = Math.abs(dx) > 0.8 ? Math.sign(dx) : 0;

      return { dir, jump: Math.abs(dx) < 2 };
    }

    const dir = Math.sign((target.x0 + target.x1) / 2 - (me.x + SIZE / 2)) || 1;
    const toEdge = dir > 0 ? here.x1 - (me.x + SIZE) : me.x - here.x0;

    return { dir, jump: toEdge < 1.2 };
  }

  /** The demo climber: the plan, missing a jump now and then, like anyone. */
  function demoInput(): { dir: number; jump: boolean } {
    const next = plan();

    return { dir: next.dir, jump: next.jump && Math.random() < 0.6 };
  }

  /* ---------- One step of the simulation ---------- */

  function step(dt: number): void {
    time += dt;

    if (mode === 'paused') return;
    updateEffects(dt);
    if (mode === 'game-over') {
      over += dt;
      return;
    }

    let dir: number;

    if (mode === 'demo') {
      const input = demoInput();

      dir = input.dir;
      if (input.jump) jumpQueued = BUFFER;
    } else {
      dir = stick();
    }

    // Just off a wall, the key still held toward it does not eat the speed bounced back with.
    wallGrace = Math.max(0, wallGrace - dt);
    if (wallGrace > 0 && dir && Math.sign(me.vx) === -dir) dir = 0;

    // Running: accelerate toward the held direction, up to running speed. Speed above running
    // speed (from wall kicks) fades slowly on the ground.
    const speed = Math.abs(me.vx);
    const accel = me.ground ? RUN_ACCEL : AIR_ACCEL;

    if (dir) {
      const limit = Math.max(MAX_RUN, speed);

      me.vx = clamp(me.vx + dir * accel * dt, -limit, limit);
    } else if (me.ground && wallGrace === 0) {
      me.vx -= Math.sign(me.vx) * Math.min(speed, FRICTION * dt);
    }
    if (me.ground && Math.abs(me.vx) > MAX_RUN) {
      me.vx -= Math.sign(me.vx) * Math.min(Math.abs(me.vx) - MAX_RUN, OVERSPEED_DECAY * dt);
    }

    // A buffered jump goes as soon as there is ground (or was, a moment ago).
    sinceGround = me.ground ? 0 : sinceGround + dt;
    if (jumpQueued >= 0) {
      if (me.ground || sinceGround < COYOTE) jump();
      else jumpQueued -= dt;
    }

    // Walls: bounce back with most of the speed.
    me.x += me.vx * dt;
    if (me.x < 0 || me.x > W - SIZE) {
      me.x = clamp(me.x, 0, W - SIZE);
      // A real hit, not a nudge, opens the wall kick window; a jump already pressed kicks now.
      if (Math.abs(me.vx) > 8) wallTime = WALL_WINDOW;
      me.vx = -me.vx * BOUNCE;
      wallGrace = WALL_GRACE;
      if (wallTime > 0 && jumpQueued >= 0 && (me.ground || sinceGround < COYOTE)) jump();
    }
    wallTime = Math.max(0, wallTime - dt);

    // Off the edge of a floor: falling.
    if (me.ground && (me.x + SIZE < me.ground.x0 || me.x > me.ground.x1)) me.ground = undefined;

    if (!me.ground) {
      const before = me.y;

      // Momentum fights gravity: rising fast across the tower, the climber is pulled down less,
      // so faster jumps go higher and hang longer. Falling always pulls fully, for clean landings.
      const lift = me.vy > 0 ? LIFT * Math.min(1, Math.abs(me.vx) / MAX_SPEED) : 0;

      me.vy -= GRAVITY * (1 - lift) * dt;
      me.y += me.vy * dt;
      // Floors are one-way: only landing from above counts.
      if (me.vy <= 0) {
        const n = Math.floor(before / GAP);
        const floor = n >= 0 ? floorAt(n) : undefined;

        if (
          floor &&
          before >= floor.y &&
          me.y <= floor.y &&
          me.x + SIZE > floor.x0 &&
          me.x < floor.x1
        ) {
          land(floor);
        }
      }
    } else if (combo.jumps) {
      comboLeft -= dt;
      if (comboLeft <= 0) endCombo();
    }

    // The camera follows upward. From floor SCROLL_FROM on it also rises by itself: slowly at
    // first, a little faster every SCROLL_EVERY seconds, so the pressure grows with time.
    const follow = me.y - VIEW * FOLLOW;

    if (follow > camera) camera += (follow - camera) * Math.min(1, dt * 4);
    if (best >= SCROLL_FROM) {
      climbing += dt;
      scroll = Math.min(
        SCROLL_MAX,
        SCROLL_START + Math.floor(climbing / SCROLL_EVERY) * SCROLL_STEP,
      );
      camera += scroll * dt;
    }
    floorAt(Math.ceil((camera + VIEW) / GAP) + 1);

    // Off the bottom of the screen: the end.
    if (me.y + SIZE < camera - MARGIN) {
      endCombo();
      if (mode === 'demo') {
        reset();
        return;
      }
      over = 0;
      setMode('game-over');
    }
  }

  /* ---------- Drawing: Bauhaus bars on the site's colours ---------- */

  let colors = readColors();
  let scale = 1;

  function readColors() {
    const css = getComputedStyle(stage);
    const v = (name: string) => css.getPropertyValue(name).trim();

    return {
      bg: v('--bg-2'),
      line: v('--line-soft'),
      ink: v('--fg'),
      red: v('--red'),
      cobalt: v('--cobalt'),
      yellow: v('--yellow'),
    };
  }

  new MutationObserver(() => (colors = readColors())).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });

  function resize(): void {
    const width = canvas.clientWidth;
    const ratio = devicePixelRatio || 1;

    scale = width / W;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(VIEW * scale * ratio);
    canvas.style.height = `${VIEW * scale}px`;
  }

  new ResizeObserver(resize).observe(canvas);

  function draw(): void {
    const c = colors;
    const ratio = devicePixelRatio || 1;

    // World to screen: y up, the camera at the bottom edge.
    const jolt = shake && !calm ? rand(-0.25, 0.25) : 0;

    ctx.setTransform(
      ratio * scale,
      0,
      0,
      -ratio * scale,
      jolt * scale * ratio,
      (VIEW + camera + jolt) * scale * ratio,
    );
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, camera, W, VIEW);

    // A faint line every floor's height, so climbing is felt even between floors.
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 0.08;
    for (let y = Math.floor(camera / GAP) * GAP; y < camera + VIEW; y += GAP) {
      ctx.beginPath();
      ctx.moveTo(0, y + GAP / 2);
      ctx.lineTo(W, y + GAP / 2);
      ctx.stroke();
    }

    const first = Math.max(0, Math.floor(camera / GAP));
    const last = Math.ceil((camera + VIEW) / GAP);

    for (let n = first; n <= last; n++) {
      const f = floorAt(n);
      const milestone = n % 25 === 0;

      ctx.fillStyle = milestone ? c.cobalt : c.ink;
      ctx.fillRect(f.x0, f.y - 0.6, f.x1 - f.x0, 0.6);
      if (milestone || n % 5 === 0) {
        // Floor numbers on the left wall, drawn upright.
        ctx.save();
        ctx.scale(1, -1);
        ctx.fillStyle = milestone ? c.cobalt : c.line;
        ctx.font = `600 1.2px ui-monospace, monospace`;
        ctx.fillText(String(n), 0.4, -(f.y + 0.5));
        ctx.restore();
      }
    }

    // Stardust behind the climber.
    const dustColors = [c.yellow, c.red, c.cobalt];

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = dustColors[p.color]!;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // The climber: a red square with a yellow eye looking where it runs; it spins on big jumps and
    // squashes a little on landing.
    const squashed = squash > 0 ? 1 - (squash / 0.12) * 0.25 : 1;

    ctx.save();
    ctx.translate(me.x + SIZE / 2, me.y + (SIZE * squashed) / 2);
    ctx.rotate(spin);
    ctx.scale(2 - squashed, squashed);
    ctx.fillStyle = c.red;
    ctx.fillRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE);
    ctx.fillStyle = c.yellow;
    const look = me.vx > 1 ? 0.1 : me.vx < -1 ? -0.5 : -0.2;

    ctx.fillRect(look, 0.1, 0.4, 0.4);
    ctx.restore();

    // Text rising from where it happened, drawn upright.
    ctx.save();
    ctx.scale(1, -1);
    ctx.textAlign = 'center';
    for (const p of popups) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.font = `700 ${p.big ? 2 : 1.3}px ui-sans-serif, system-ui, sans-serif`;
      ctx.lineWidth = 0.35;
      ctx.strokeStyle = c.bg;
      ctx.strokeText(p.text, p.x, -p.y);
      ctx.fillStyle = p.big ? c.red : c.ink;
      ctx.fillText(p.text, p.x, -p.y);
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // The combo meter: time left to keep the combo going, top left.
    if (combo.jumps > 0) {
      const top = camera + VIEW - 1.2;
      const width = 10 * (comboLeft / COMBO_TIME);

      ctx.fillStyle = c.ink;
      ctx.fillRect(1, top - 0.8, 10.2, 0.8);
      ctx.fillStyle = c.yellow;
      ctx.fillRect(1.1, top - 0.7, Math.max(0, width), 0.6);
    }
  }

  /* ---------- Loop: a fixed step, drawn every frame, only while on screen ---------- */

  let last = 0;
  let acc = 0;
  let frame = 0;
  let visible = false;
  let lastHud = '';

  function tick(now: number): void {
    const elapsed = last ? Math.min(0.1, (now - last) / 1000) : STEP;

    last = now;
    acc += elapsed;
    while (acc >= STEP) {
      step(STEP);
      acc -= STEP;
    }
    draw();
    emitIfChanged();
    frame = requestAnimationFrame(tick);
  }

  function run(on: boolean): void {
    if (on === visible) return;
    visible = on;
    if (on) {
      last = 0;
      frame = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(frame);
      pause();
    }
  }

  new IntersectionObserver(([entry]) => run(entry!.isIntersecting && !document.hidden)).observe(
    stage,
  );
  document.addEventListener('visibilitychange', () => run(!document.hidden && isOnScreen()));

  function isOnScreen(): boolean {
    const r = stage.getBoundingClientRect();

    return r.bottom > 0 && r.top < innerHeight;
  }

  /* ---------- HUD ---------- */

  function hud(): HudState {
    return { mode, floor: best, score: best * 10 + bonus, combo: { ...combo } };
  }

  function emit(): void {
    const state = hud();

    lastHud = JSON.stringify(state);
    hudListeners.forEach((listener) => listener(state));
  }

  function emitIfChanged(): void {
    const state = hud();
    const json = JSON.stringify(state);

    if (json !== lastHud) {
      lastHud = json;
      hudListeners.forEach((listener) => listener(state));
    }
  }

  toDemo();
  resize();

  return {
    keys,
    onHud(listener: (state: HudState) => void) {
      hudListeners.add(listener);
      listener(hud());
    },
    start,
    resume,
    toDemo,
  };
}
