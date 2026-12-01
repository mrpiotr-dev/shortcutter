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
const RUN_ACCEL = 70;
const AIR_ACCEL = 45;
const FRICTION = 55;
const MAX_RUN = 26;
const JUMP = 28; // standing jump: 28² / (2 × 70) ≈ 5.6, just over one floor
const SPEED_JUMP = 0.6; // extra jump speed per unit of run speed: a full-speed jump clears floors
const CUT = 0.45; // letting go of jump while rising keeps this much of the speed
const BOUNCE = 0.85; // speed kept when bouncing off a wall
const BUFFER = 0.12; // a jump pressed this long before landing still jumps
const COYOTE = 0.08; // and one pressed this long after running off an edge
const SCROLL_FROM = 5; // the screen starts rising once this floor is reached
const COMBO_TIME = 2.5; // seconds on the ground before a combo ends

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

  /* ---------- Floors: generated as the camera climbs ---------- */

  function floorAt(n: number): Floor {
    while (floors.length <= n) {
      const k = floors.length;
      // Every 25th floor spans the tower; the others narrow as you climb.
      const width = k % 25 === 0 ? W : clamp(16 - k * 0.04 + rand(-2, 2), 7, 18);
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
    best = 0;
    bonus = 0;
    combo = { jumps: 0, floors: 0 };
    comboLeft = 0;
    jumpQueued = -1;
    rising = false;
    over = 0;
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
    me.vy = JUMP + Math.abs(me.vx) * SPEED_JUMP;
    jumpFrom = me.ground?.n ?? jumpFrom;
    me.ground = undefined;
    sinceGround = COYOTE; // no second jump from coyote time
    jumpQueued = -1;
    rising = true;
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
    } else if (climbed !== 0) {
      endCombo();
    }
    if (floor.n > best) best = floor.n;
  }

  /** A combo of two jumps or more banks its floors, squared. */
  function endCombo(): void {
    if (combo.jumps >= 2) bonus += combo.floors * combo.floors;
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

    // Running: accelerate toward the held direction; on the ground, slow down without input.
    const accel = me.ground ? RUN_ACCEL : AIR_ACCEL;

    if (dir) me.vx = clamp(me.vx + dir * accel * dt, -MAX_RUN, MAX_RUN);
    else if (me.ground) me.vx -= Math.sign(me.vx) * Math.min(Math.abs(me.vx), FRICTION * dt);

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
      me.vx = -me.vx * BOUNCE;
    }

    // Off the edge of a floor: falling.
    if (me.ground && (me.x + SIZE < me.ground.x0 || me.x > me.ground.x1)) me.ground = undefined;

    if (!me.ground) {
      const before = me.y;

      me.vy -= GRAVITY * dt;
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

    // The camera follows upward; from floor SCROLL_FROM on, it also rises by itself, faster as
    // the climb goes on.
    const follow = me.y - VIEW * 0.5;

    if (follow > camera) camera += (follow - camera) * Math.min(1, dt * 4);
    if (best >= SCROLL_FROM) {
      scroll = Math.min(9, 2 + best * 0.04);
      camera += scroll * dt;
    }
    floorAt(Math.ceil((camera + VIEW) / GAP) + 1);

    // Off the bottom of the screen: the end.
    if (me.y + SIZE < camera - 0.5) {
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
    ctx.setTransform(ratio * scale, 0, 0, -ratio * scale, 0, (VIEW + camera) * scale * ratio);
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

    // The climber: a red square, a yellow eye looking where it runs.
    ctx.fillStyle = c.red;
    ctx.fillRect(me.x, me.y, SIZE, SIZE);
    ctx.fillStyle = c.yellow;
    const look = me.vx > 1 ? 0.9 : me.vx < -1 ? 0.3 : 0.6;

    ctx.fillRect(me.x + look, me.y + 0.9, 0.4, 0.4);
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
