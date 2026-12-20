// Ascent: a platform climber on the keyboard, the Game example (/examples/game/).
//
// Run flat out, bounce off the walls, jump: the faster the run, the higher the jump, by the square.
// Keep ahead of the screen as it rises faster. A demo climbs by itself (looking ahead, like a good
// player) until someone plays. What shortcutter does here:
// - running reads the held keys every frame (isPressed), on physical keys, so A and D work on AZERTY;
// - jumping happens while an arrow is held, so it watches the held keys with subscribe(): the
//   moment Space joins them, the climber jumps;
// - demo, playing, paused and game over are contexts, each with its own keys;
// - the instance listens on the game only, and lets go of every key when it loses focus.

import { createShortcutter, type Shortcutter } from 'shortcutter';
import { mac } from '../keycaps';
import type { AscentSound } from './ascent-sound';

/* ---------- The tower, in metres-ish units; y goes up ---------- */

const W = 30; // wall to wall: crossed in under a second at full speed
const VIEW = 30; // visible height
const GAP = 5; // between floors
const SIZE = 2; // the climber, a square

// Movement follows the genre's classic ratios (from 50 ticks a second and 80 px floors, in metres):
// a jump is twice as fast as the run, so full speed jumps four times as high as standing still, and
// nothing on the way (landing, walls) takes the speed away. Perfectly chained, it outclimbs the
// screen for ever.
const STEP = 1 / 60;
const TICK = 50; // the original's ticks per second, for its per-tick factors
const GRAVITY = 125;
const RUN_ACCEL = 47; // about 0.8 s from standing to full speed
const MAX_RUN = 38;
const STOP = 0.9; // no key held: speed × this every tick, stopping in about 0.2 s
const TURN = 0.7; // the other way held: speed × this every tick, a hard brake
const JUMP = 38; // the least a jump gets: 38² / (2 × 125) ≈ 5.8, just over a floor
const JUMP_PER_SPEED = 2; // a jump goes up twice as fast as the run: 4 floors and more at full speed
const BOUNCE = 0.9; // speed kept when bouncing off a wall
const WALL_JUMP = 0.8; // jumping while pushing into a wall kicks off it at this share of full speed
const WALL_GRACE = 0.12; // after a wall hit, the key still pointing at it is ignored this long
const BUFFER = 0.12; // a jump pressed this long before landing still jumps
const COYOTE = 0.08; // and one pressed this long after running off an edge
const SCROLL_FROM = 5; // the screen starts rising once this floor is reached
const SCROLL_START = 1.6; // its first speed, metres per second
const SCROLL_STEP = 3.1; // and how much faster every SCROLL_EVERY seconds
const SCROLL_EVERY = 30;
const SCROLL_MAX = 15.6;
const FOLLOW = 0.5; // the camera keeps the highest floor landed on this far up the view
const HEADROOM = 2; // and the climber at least this far below the top of the screen
const MARGIN = 2; // how far below the screen's edge the climber may drop before it ends
const COMBO_TIME = 2; // seconds to land the next combo jump
const SPIN_JUMP = 60; // a jump at least this fast (about 3 floors and up) spins
const SPIN_RATE = 2.4 * Math.PI; // radians per second while spinning
/** Every ZONE floors the tower changes look; the zones repeat after the last. */
const ZONE = 50;
type Tone = 'ink' | 'cobalt' | 'red' | 'yellow';
type Zone = {
  name: string;
  /** The floors' colour and texture. */
  bar: Tone;
  texture: 'solid' | 'stripes' | 'dots' | 'checker' | 'blocks' | 'outline';
  /** The pattern behind them, and its colour. */
  pattern: 'plain' | 'diagonals' | 'dots' | 'grid' | 'circles' | 'triangles';
  tint: Tone;
};
const ZONES: Zone[] = [
  { name: 'Ink', bar: 'ink', texture: 'solid', pattern: 'plain', tint: 'ink' },
  { name: 'Cobalt', bar: 'cobalt', texture: 'stripes', pattern: 'diagonals', tint: 'cobalt' },
  { name: 'Red', bar: 'red', texture: 'dots', pattern: 'dots', tint: 'red' },
  { name: 'Yellow', bar: 'yellow', texture: 'checker', pattern: 'grid', tint: 'yellow' },
  { name: 'Bauhaus', bar: 'red', texture: 'blocks', pattern: 'circles', tint: 'cobalt' },
  { name: 'Night', bar: 'ink', texture: 'outline', pattern: 'triangles', tint: 'yellow' },
];
const zoneOf = (floor: number) => ZONES[Math.floor(floor / ZONE) % ZONES.length]!;
const BAR = 1; // a floor's drawn thickness, enough to show its texture

/** Words for a finished combo, by the floors it covered. */
const PRAISE: [number, string][] = [
  [80, 'Out of this world'],
  [55, 'Legendary'],
  [35, 'Unreal'],
  [20, 'Superb'],
  [10, 'Smooth'],
  [4, 'Nice'],
];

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
  /** The zone of the highest floor reached. */
  zone: string;
  /** How fast the screen rises: 0 before it starts, 1 at its top speed (in tenths). */
  pace: number;
};

export type AscentOptions = {
  /** Space or Enter on the demo: the page opens the game's dialog, then calls start(). */
  onPlay: () => void;
  /** Escape: the page closes the dialog, then calls toDemo(). */
  onQuit: () => void;
  /** Sound effects; the demo stays silent, only a game being played makes sound. */
  sound?: AscentSound;
  /** M: the page turns the sound on or off and shows it. */
  onToggleSound?: () => void;
  /** N: the page turns the music on or off and shows it. */
  onToggleMusic?: () => void;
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
  let over = 0; // seconds since the game ended
  let time = 0;

  // Effects: they never change the game, only how it looks.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let particles: Particle[] = [];
  let popups: Popup[] = [];
  let wallGrace = 0; // seconds left of ignoring the key that still points at the wall
  let spin = 0; // the climber's angle
  let spinning = false;
  let squash = 0; // seconds left of the landing squash
  let runDir = 1; // the demo's running direction, reversed at each wall
  let shake = 0; // seconds left of the screen shake

  /* ---------- Floors: generated as the camera climbs ---------- */

  function floorAt(n: number): Floor {
    while (floors.length <= n) {
      const k = floors.length;
      // Every 50th floor spans the tower; the others narrow as you climb: 10–20 m for the first 50
      // floors, to learn on, then from 6–15 m down to 2–4 m.
      const most = k < 50 ? 20 : clamp(15 - k / 60, 4, 15);
      const least = k < 50 ? 10 : clamp(6 - k / 150, 2, 6);
      const width = k % ZONE === 0 ? W : rand(least, most);
      const x0 = width === W ? 0 : rand(0, W - width);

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
    over = 0;
    runDir = 1;
    particles = [];
    popups = [];
    spin = 0;
    spinning = false;
    wallGrace = 0;
  }

  /** Sound effects, only while a game is played (or just ended): the demo is silent. */
  const sfx = (play: (sound: AscentSound) => void) => {
    if (options.sound && (mode === 'playing' || mode === 'game-over')) play(options.sound);
  };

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
  for (const context of ['playing', 'paused', 'game-over']) {
    keys.listen('M', () => options.onToggleSound?.(), { context, description: 'Sound on or off' });
    keys.listen('N', () => options.onToggleMusic?.(), { context, description: 'Music on or off' });
  }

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
    description: 'Jump, the faster the run the higher; hold to jump on every landing',
  });

  // Jumping while running: listen() matches whole combinations, and → + Space is not Space. So the
  // jump watches the held keys with subscribe(), whatever else is down: Space going down jumps.
  const JUMP_KEYS = ['space', 'arrowup', 'w'];
  let jumpHeld = false;

  keys.subscribe((held) => {
    const down = JUMP_KEYS.some((key) => held.includes(key));

    if (down === jumpHeld) return;
    jumpHeld = down;
    if (mode !== 'playing') return;
    if (down) jumpQueued = BUFFER;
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
    sfx((sound) => sound.start());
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

  function jump(pushing = 0): void {
    // Pushing into a wall from the floor: kick off it, away from the wall and fast. Holding one
    // way and pressing jump bounces from wall to wall, so a first try already climbs.
    const atWall = pushing > 0 ? me.x >= W - SIZE - 0.05 : pushing < 0 && me.x <= 0.05;

    if (me.ground && atWall) {
      me.vx = -pushing * MAX_RUN * WALL_JUMP;
      runDir = -pushing;
      // The key still pushing at the wall waits a little, so the kick carries out over the floors.
      wallGrace = 0.3;
      dust(pushing > 0 ? W : 0, me.y + SIZE / 2, 14, 9);
      sfx((sound) => sound.bounce());
    }
    // Twice the run's speed, upward: the faster the run, the higher, by the square.
    me.vy = Math.max(JUMP, JUMP_PER_SPEED * Math.abs(me.vx));
    jumpFrom = me.ground?.n ?? jumpFrom;
    me.ground = undefined;
    sinceGround = COYOTE; // no second jump from coyote time
    jumpQueued = -1;
    // Big jumps and jumps inside a combo spin, in the direction of the run.
    spinning = me.vy >= SPIN_JUMP || combo.jumps > 0;
    dust(me.x + SIZE / 2, me.y, 6, 4);
    sfx((sound) => sound.jump((me.vy - JUMP) / (JUMP_PER_SPEED * MAX_RUN - JUMP)));
  }

  function land(floor: Floor): void {
    const fall = -me.vy;

    me.y = floor.y;
    me.vy = 0;
    me.ground = floor;
    sinceGround = 0;

    const climbed = floor.n - jumpFrom;

    if (climbed >= 2) {
      combo = { jumps: combo.jumps + 1, floors: combo.floors + climbed };
      comboLeft = COMBO_TIME;
      popup(`+${climbed} floors`, me.x + SIZE / 2, me.y + SIZE + 1, false);
      dust(me.x + SIZE / 2, me.y, 14 + combo.jumps * 4, 10);
      if (climbed >= 3) shake = 0.15;
      sfx((sound) => sound.comboStep(combo.jumps));
    } else if (climbed !== 0) {
      endCombo();
    }
    sfx((sound) => sound.land(fall / 90));
    if (floor.n > best) {
      // Into a new zone, even by jumping over its first floor: its name and a shower of stardust.
      const entered = Math.floor(floor.n / ZONE) > Math.floor(best / ZONE);

      best = floor.n;
      if (entered) {
        for (let x = 2; x < W; x += 4) dust(x, floor.y, 3, 8);
        popup(`Floor ${floor.n} · ${zoneOf(floor.n).name}`, W / 2, floor.y + 3, true);
        sfx((sound) => sound.milestone());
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
      const found = PRAISE.findIndex(([floors]) => combo.floors >= floors);
      const word = found >= 0 ? PRAISE[found]![1] : 'Combo';

      // Bigger combos, longer fanfares: tier 0 for "Combo", up to one per word in PRAISE.
      sfx((sound) => sound.praise(found >= 0 ? PRAISE.length - found : 0));

      popup(`${word}! ×${combo.jumps} · +${points}`, W / 2, me.y + SIZE + 4, true);
      dust(me.x + SIZE / 2, me.y + SIZE, 24 + combo.floors, 14);
      shake = Math.max(shake, combo.floors >= 20 ? 0.3 : 0);
    }
    combo = { jumps: 0, floors: 0 };
    comboLeft = 0;
  }

  /* ---------- The demo climber ---------- */

  /**
   * Where the climber comes down if `dir` is held from now on (turning at each wall, like a good
   * player), jumping first if `jumpNow`: the floor landed on, or -1 for off the bottom of the screen.
   * The same movement as step(), without its effects.
   */
  function landing(dir: number, jumpNow: boolean): number {
    if (me.ground && !jumpNow) return me.ground.n;
    let { x, y, vx, vy } = me;
    let held = dir;
    let bottom = camera;

    if (jumpNow) vy = Math.max(JUMP, JUMP_PER_SPEED * Math.abs(vx));
    for (let i = 0; i < 240; i++) {
      const ticks = STEP * TICK;
      const before = y;

      if (held && Math.sign(vx) === -held) vx *= TURN ** ticks;
      if (held) vx = clamp(vx + held * RUN_ACCEL * STEP, -MAX_RUN, MAX_RUN);
      else vx *= STOP ** ticks;
      x += vx * STEP;
      if (x < 0 || x > W - SIZE) {
        x = clamp(x, 0, W - SIZE);
        vx = -vx * BOUNCE;
        held = -held;
      }
      vy -= GRAVITY * STEP;
      y += vy * STEP;
      bottom += scroll * STEP;
      if (vy <= 0) {
        const n = Math.floor(before / GAP);
        const floor = n >= 0 ? floorAt(n) : undefined;

        if (floor && before >= floor.y && y <= floor.y && x + SIZE > floor.x0 && x < floor.x1) {
          return n;
        }
      }
      if (y + SIZE < bottom - MARGIN) return -1;
    }
    return -1;
  }

  /** The held direction, of left, right and none, whose fall ends highest; the run's way on ties. */
  function bestDir(jumpNow: boolean): { dir: number; floor: number } {
    let best = { dir: runDir, floor: landing(runDir, jumpNow) };

    for (const dir of [-runDir, 0]) {
      const floor = landing(dir, jumpNow);

      if (floor > best.floor) best = { dir, floor };
    }
    return best;
  }

  /**
   * The way a good player climbs: run flat out and turn at the walls, jump once it lands two floors
   * up or more (or the floor is running out), and in the air hold whichever way comes down highest.
   */
  function plan(): { dir: number; jump: boolean } {
    if (!me.ground) return { dir: bestDir(false).dir, jump: false };

    const here = me.ground.n;
    const leap = bestDir(true);
    const toEdge = runDir > 0 ? me.ground.x1 - (me.x + SIZE) : me.x - me.ground.x0;

    if (leap.floor >= here + 2 || (leap.floor > here && (Math.abs(me.vx) > 30 || toEdge < 1))) {
      return { dir: leap.dir, jump: true };
    }
    // Nothing good yet: keep building speed on this floor, turning back before its edge.
    if (toEdge < 1) runDir = -runDir;
    return { dir: runDir, jump: false };
  }

  /** The demo climber: the plan, missing a jump now and then, like anyone. */
  function demoInput(): { dir: number; jump: boolean } {
    const next = plan();

    return { dir: next.dir, jump: next.jump && Math.random() < 0.85 };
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
      // Space held: jump again the moment the feet touch a floor.
      if (jumpHeld && me.ground) jumpQueued = BUFFER;
    }

    // Just off a wall, the key still held toward it does not eat the speed bounced back with.
    wallGrace = Math.max(0, wallGrace - dt);
    if (wallGrace > 0 && dir && Math.sign(me.vx) === -dir) dir = 0;

    // Running, the same on the ground and in the air: the other way held brakes hard, a direction
    // speeds up toward full speed, no key stops quickly. Landing never takes speed away.
    const ticks = dt * TICK;

    if (dir && Math.sign(me.vx) === -dir) me.vx *= TURN ** ticks;
    if (dir) me.vx = clamp(me.vx + dir * RUN_ACCEL * dt, -MAX_RUN, MAX_RUN);
    else if (wallGrace === 0) me.vx *= STOP ** ticks;

    // A buffered jump goes as soon as there is ground (or was, a moment ago).
    sinceGround = me.ground ? 0 : sinceGround + dt;
    if (jumpQueued >= 0) {
      if (me.ground || sinceGround < COYOTE) jump(dir);
      else jumpQueued -= dt;
    }

    // Walls: bounce back with most of the speed. Turning the keys around right away keeps it all.
    me.x += me.vx * dt;
    if (me.x < 0 || me.x > W - SIZE) {
      me.x = clamp(me.x, 0, W - SIZE);
      me.vx = -me.vx * BOUNCE;
      wallGrace = WALL_GRACE;
      runDir = Math.sign(me.vx) || runDir;
      if (Math.abs(me.vx) > 20) dust(me.x < W / 2 ? 0 : W, me.y + SIZE / 2, 6, 6);
      if (Math.abs(me.vx) > 12) sfx((sound) => sound.bounce());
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

    // The camera follows upward. From floor SCROLL_FROM on it also rises by itself: slowly at
    // first, a little faster every SCROLL_EVERY seconds, so the pressure grows with time.
    // It follows the floors landed on, not the height of a jump: after a missed landing the floors
    // below are still on screen. It only moves for a jump to keep the climber in view.
    const follow = best * GAP - VIEW * FOLLOW;

    if (follow > camera) camera += (follow - camera) * Math.min(1, dt * 3);
    // A jump never leaves the top of the screen: there, the camera keeps up at once.
    camera = Math.max(camera, me.y + SIZE + HEADROOM - VIEW);
    if (best >= SCROLL_FROM) {
      const before = scroll;

      climbing += dt;
      scroll = Math.min(
        SCROLL_MAX,
        SCROLL_START + Math.floor(climbing / SCROLL_EVERY) * SCROLL_STEP,
      );
      camera += scroll * dt;
      // Every speed-up after the first gets a word: the screen is coming.
      if (before && scroll > before) {
        popup('Faster!', W / 2, camera + VIEW - 4, true);
        sfx((sound) => sound.faster());
      }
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
      sfx((sound) => sound.gameOver());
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

  /**
   * Each zone's pattern behind its floors, drawn a little slower than the floors (parallax), faint,
   * in the zone's colour. A screen can show two zones at once, each in its own band.
   */
  function background(bottom: number, top: number): void {
    const c = colors;

    // Below floor 0 (the camera starts a little under it) there is no zone: plain background.
    for (let z = Math.max(0, Math.floor(bottom / (ZONE * GAP))); z * ZONE * GAP < top; z++) {
      const zone = ZONES[z % ZONES.length]!;
      const from = Math.max(bottom, z * ZONE * GAP);
      const to = Math.min(top, (z + 1) * ZONE * GAP);

      if (zone.pattern === 'plain') {
        // A faint line every floor's height, so climbing is felt even between floors.
        ctx.strokeStyle = c.line;
        ctx.lineWidth = 0.08;
        for (let y = Math.floor(from / GAP) * GAP; y < to; y += GAP) {
          ctx.beginPath();
          ctx.moveTo(0, y + GAP / 2);
          ctx.lineTo(W, y + GAP / 2);
          ctx.stroke();
        }
        continue;
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, from, W, to - from);
      ctx.clip();
      ctx.globalAlpha = 0.14;
      ctx.strokeStyle = c[zone.tint];
      ctx.fillStyle = c[zone.tint];
      ctx.lineWidth = 0.25;

      // The pattern moves at 60% of the floors' speed.
      const drift = camera * 0.4;
      const cell = zone.pattern === 'circles' || zone.pattern === 'triangles' ? 10 : 3;
      const start = Math.floor((from - drift) / cell) * cell + drift - cell;

      for (let y = start; y < to + cell; y += cell) {
        for (let x = -cell; x < W + cell; x += cell) {
          const odd = Math.round((y - drift) / cell) % 2 !== 0;

          switch (zone.pattern) {
            case 'diagonals':
              ctx.beginPath();
              ctx.moveTo(x, y);
              ctx.lineTo(x + cell, y + cell);
              ctx.stroke();
              break;
            case 'dots':
              ctx.beginPath();
              ctx.arc(x + (odd ? cell / 2 : 0), y, 0.35, 0, Math.PI * 2);
              ctx.fill();
              break;
            case 'grid':
              ctx.strokeRect(x, y, cell, cell);
              break;
            case 'circles':
              ctx.beginPath();
              ctx.arc(x + (odd ? cell / 2 : 0), y, cell * 0.35, 0, Math.PI * 2);
              ctx.stroke();
              break;
            case 'triangles':
              ctx.beginPath();
              ctx.moveTo(x + (odd ? cell / 2 : 0), y);
              ctx.lineTo(x + (odd ? cell / 2 : 0) + cell * 0.4, y + cell * 0.6);
              ctx.lineTo(x + (odd ? cell / 2 : 0) - cell * 0.4, y + cell * 0.6);
              ctx.closePath();
              ctx.stroke();
              break;
          }
        }
      }
      ctx.restore();
    }
  }

  /** A floor in its zone's colour and texture; the bar's top is the floor's height. */
  function floorBar(f: Floor, zone: Zone): void {
    const c = colors;
    const width = f.x1 - f.x0;
    const y = f.y - BAR;

    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x0, y, width, BAR);
    ctx.clip();
    ctx.fillStyle = c[zone.bar];
    ctx.fillRect(f.x0, y, width, BAR);
    ctx.fillStyle = c.bg;
    ctx.strokeStyle = c.bg;
    ctx.lineWidth = 0.22;

    switch (zone.texture) {
      case 'stripes':
        for (let x = f.x0 - BAR; x < f.x1; x += 0.8) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + BAR, y + BAR);
          ctx.stroke();
        }
        break;
      case 'dots':
        for (let x = f.x0 + 0.5; x < f.x1; x += 1) {
          ctx.beginPath();
          ctx.arc(x, y + BAR / 2, 0.18, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      case 'checker':
        ctx.fillStyle = c.ink;
        for (let x = f.x0, i = 0; x < f.x1; x += BAR / 2, i++) {
          ctx.fillRect(x, y + (i % 2 ? 0 : BAR / 2), BAR / 2, BAR / 2);
        }
        break;
      case 'blocks': {
        // Red, cobalt and yellow segments, the Bauhaus three.
        const tones: Tone[] = ['red', 'cobalt', 'yellow'];

        for (let x = f.x0, i = 0; x < f.x1; x += 2, i++) {
          ctx.fillStyle = c[tones[i % 3]!];
          ctx.fillRect(x, y, 2, BAR);
        }
        break;
      }
      case 'outline':
        ctx.fillStyle = c.bg;
        ctx.fillRect(f.x0 + 0.25, y + 0.25, width - 0.5, BAR - 0.5);
        break;
    }
    ctx.restore();
  }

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
    background(camera, camera + VIEW);

    const first = Math.max(0, Math.floor(camera / GAP));
    const last = Math.ceil((camera + VIEW) / GAP);

    for (let n = first; n <= last; n++) {
      const f = floorAt(n);
      const zone = zoneOf(n);
      const milestone = n % ZONE === 0;

      floorBar(f, zone);
      if (milestone || n % 5 === 0) {
        // Floor numbers on the left wall, drawn upright.
        ctx.save();
        ctx.scale(1, -1);
        ctx.fillStyle = milestone ? c[zone.tint === 'ink' ? 'cobalt' : zone.tint] : c.line;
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
      ctx.font = `700 ${p.big ? 1.7 : 1.2}px ui-sans-serif, system-ui, sans-serif`;
      // Kept inside the walls, however long the words.
      const half = ctx.measureText(p.text).width / 2;
      const x = clamp(p.x, half + 0.5, W - half - 0.5);
      ctx.lineWidth = 0.35;
      ctx.strokeStyle = c.bg;
      ctx.strokeText(p.text, x, -p.y);
      ctx.fillStyle = p.big ? c.red : c.ink;
      ctx.fillText(p.text, x, -p.y);
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // The combo meter: time left to keep the combo going, top right, clear of the floor numbers.
    if (combo.jumps > 0) {
      const top = camera + VIEW - 1.2;
      const width = 10 * (comboLeft / COMBO_TIME);

      ctx.fillStyle = c.ink;
      ctx.fillRect(W - 11.2, top - 0.8, 10.2, 0.8);
      ctx.fillStyle = c.yellow;
      ctx.fillRect(W - 11.1, top - 0.7, Math.max(0, width), 0.6);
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
    return {
      mode,
      floor: best,
      score: best * 10 + bonus,
      combo: { ...combo },
      zone: zoneOf(best).name,
      pace: Math.round((scroll / SCROLL_MAX) * 10) / 10,
    };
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

  // DEBUG-PEEK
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
