// Kickabout: a five-a-side match on the keyboard, the Game example (/examples/game/).
//
// A demo match plays itself until someone clicks the pitch and presses a key; then the red team is
// theirs, against the computer. What shortcutter does here:
// - movement reads the held keys every frame (isPressed), on physical keys, so WASD works on AZERTY;
// - the kick is one listener for two phases: `down` starts the charge, `up` kicks with its power;
// - demo, match, paused and full time are contexts, each with its own keys;
// - the instance listens on the pitch only, and lets go of every key when the pitch loses focus.

import { createShortcutter, type Shortcutter } from 'shortcutter';
import { mac } from '../keycaps';

/* ---------- Pitch, in metres-ish units ---------- */

const W = 100;
const H = 60;
const GOAL_TOP = 23;
const GOAL_BOTTOM = 37;
const GOAL_DEPTH = 3;
const CROSSBAR = 2.6;
const BOX_DEPTH = 15;
const BOX_TOP = 14;
const BOX_BOTTOM = 46;

const STEP = 1 / 60;
const MATCH_SECONDS = 120;
const IDLE_SECONDS = 30;

const RUN = 19;
const DRIBBLE = 16.5;
const CPU_PACE = 0.93;
const KEEPER_RUN = 14;
const KEEPER_REACTION = 0.15; // seconds before a keeper moves for a shot
const BODY = 1.3; // a shot this close to the keeper is always stopped
const DIVE = 2.6; // further than this, the keeper cannot reach it
const CONTROL = 1.6; // how close a player must be to take the ball
const TAP = 0.18; // shorter than this, Space passes; longer, it shoots
const CHARGE = 0.7; // seconds from no power to full power
const TURN = (200 * Math.PI) / 180; // how fast the player you control turns, per second
const AIM = (40 * Math.PI) / 180; // how far a kick can be aimed either side of the run
const AIM_RATE = (160 * Math.PI) / 180; // how fast the aim moves while J or K is held
const SLIDE = 0.35; // seconds of a slide tackle
const LONG_PASS = 0.6; // seconds of holding J for the longest, lofted pass

type Vec = { x: number; y: number };
type Team = 0 | 1;
type Role = 'gk' | 'df' | 'fw';

type Player = {
  team: Team;
  role: Role;
  home: Vec;
  x: number;
  y: number;
  vx: number;
  vy: number;
  face: Vec;
  /** Seconds before this player can touch the ball again (after kicking or losing it). */
  wait: number;
  /** Seconds before the computer decides again. */
  think: number;
  /** Slide tackle: seconds left sliding, or below zero while getting up. */
  slide: number;
  target: Vec;
};

type Ball = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  owner: Player | undefined;
  last: Player | undefined;
  /** Seconds since the last kick. */
  since: number;
  /** Rolled once per kick: a dive stops the ball if this is above its chance to get past. */
  roll: number;
};

export type Mode = 'demo' | 'kickoff' | 'match' | 'paused' | 'goal' | 'full-time';

export type HudState = {
  mode: Mode;
  score: [number, number];
  clock: number;
  /** 0 to 1 while J or K is held for a pass or a shot. */
  charge: number;
  scorer: Team | undefined;
};

const len = (x: number, y: number) => Math.hypot(x, y);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** The 2-2 formation of the red team, attacking to the right; blue is the mirror image. */
const FORMATION: [Role, number, number][] = [
  ['gk', 3, 30],
  ['df', 24, 18],
  ['df', 24, 42],
  ['fw', 42, 22],
  ['fw', 42, 38],
];

/* ---------- The game ---------- */

export type KickaboutOptions = {
  /** Space or Enter on the demo: the page opens the game's dialog, then calls start(). */
  onPlay: () => void;
  /** Escape during a match: the page closes the dialog, then calls toDemo(). */
  onQuit: () => void;
};

export function createKickabout(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  options: KickaboutOptions,
) {
  const ctx = canvas.getContext('2d')!;
  const players: Player[] = [];
  const ball: Ball = {
    x: 50,
    y: 30,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    owner: undefined,
    last: undefined,
    since: 0,
    roll: 0,
  };
  const hudListeners = new Set<(state: HudState) => void>();

  let mode: Mode = 'demo';
  let resumeTo: Mode = 'match';
  let score: [number, number] = [0, 0];
  let clock = MATCH_SECONDS;
  let banner = 0; // seconds left on the goal or full-time screen
  let scorer: Team | undefined;
  let idle = 0;
  let controlled: Player | undefined;
  let kicker: Team = 0; // the team kicking off
  let kickoffWait = 0; // seconds since the kickoff was set up
  let chargeFrom: number | undefined; // time J or K went down, for the kick's power
  let charging: 'pass' | 'shoot' | undefined;
  let aim = 0; // the kick's angle while charging
  let aimFrom = 0; // the run's angle when the charge started
  let time = 0;

  for (const team of [0, 1] as Team[]) {
    for (const [role, x, y] of FORMATION) {
      const home = { x: team === 0 ? x : W - x, y };

      players.push({
        team,
        role,
        home,
        x: home.x,
        y: home.y,
        vx: 0,
        vy: 0,
        face: { x: team === 0 ? 1 : -1, y: 0 },
        wait: 0,
        think: 0,
        slide: 0,
        target: { ...home },
      });
    }
  }

  /* ---------- Keys: one instance on the pitch, a context per state ---------- */

  const keys: Shortcutter = createShortcutter({ target: stage, mac });

  // Two action keys, as in old football games: what they do depends on who has the ball.
  // J (or Z): pass, or switch player in defence. K (or X): shoot, or slide tackle in defence.
  // Not listen(): that matches whole combinations, and the player acts while running, with W or
  // an arrow held too. subscribe() reports every change of the held keys, whatever else is down.
  const ACTIONS = { pass: ['j', 'z'], shoot: ['k', 'x'] } as const;
  const actionDown = { pass: false, shoot: false };

  keys.subscribe((held, event) => {
    for (const action of ['pass', 'shoot'] as const) {
      const down = ACTIONS[action].some((key) => held.includes(key));

      if (down === actionDown[action]) continue;
      actionDown[action] = down;
      if (!keys.contexts.isActive('match')) continue;
      if (down) act(action);
      // A real keyup kicks; keys let go because the pitch lost focus only cancel the charge.
      else if (charging === action && event.type === 'keyup') humanKick(action, time - chargeFrom!);
      else if (charging === action) charging = chargeFrom = undefined;
    }
  });

  // Listed for the help screen and the controls next to the pitch; the actions are above.
  const listed = () => {};
  const passing = 'Pass (hold: longer); without the ball, switch player';
  const strike = 'Shoot (hold: harder); without the ball, tackle';

  keys.listen('J', listed, { context: 'match', description: passing });
  keys.listen('Z', listed, { context: 'match', description: passing });
  keys.listen('K', listed, { context: 'match', description: strike });
  keys.listen('X', listed, { context: 'match', description: strike });

  // Play and quit belong to the page: it opens the game's dialog first and closes it after.
  const play = () => options.onPlay();
  const quit = () => options.onQuit();
  const stay = { preventDefault: true } as const;

  keys.listen('Space', play, { ...stay, context: 'demo', description: 'Play' });
  keys.listen('Enter', play, { ...stay, context: 'demo', description: 'Play' });
  keys.listen('P', () => pause(), { context: 'match', description: 'Pause' });
  keys.listen('Escape', quit, { ...stay, context: 'match', description: 'Quit' });
  keys.listen('Space', () => resume(), { ...stay, context: 'paused', description: 'Play on' });
  keys.listen('P', () => resume(), { context: 'paused', description: 'Play on' });
  keys.listen('Escape', quit, { ...stay, context: 'paused', description: 'Quit' });
  keys.listen('Space', () => startMatch(), {
    ...stay,
    context: 'full-time',
    description: 'Play again',
  });
  keys.listen('Escape', quit, { ...stay, context: 'full-time', description: 'Quit' });

  // Movement is read every frame from the keys held right now (stick(), below). These listeners
  // keep the arrows from scrolling the page and list the controls in the help screen.
  const moving = () => (idle = 0);

  keys.listen('Arrow*', moving, {
    context: 'match',
    phases: ['down', 'press'],
    preventDefault: true,
    description: 'Run',
  });
  keys.listen('W', moving, { context: 'match', description: 'Run up (also A, S, D)' });

  const held = (
    a: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
    b: 'W' | 'S' | 'A' | 'D',
  ) => keys.isPressed(a) || keys.isPressed(b);

  /** The direction the arrows (or WASD) point to right now, or zero. */
  function stick(): Vec {
    const x = Number(held('ArrowRight', 'D')) - Number(held('ArrowLeft', 'A'));
    const y = Number(held('ArrowDown', 'S')) - Number(held('ArrowUp', 'W'));
    const l = len(x, y) || 1;

    return { x: x / l, y: y / l };
  }

  function setMode(next: Mode): void {
    mode = next;
    // A kickoff and a goal take the match's keys: the first move or key starts play.
    const context = next === 'goal' || next === 'kickoff' ? 'match' : next;

    keys.contexts.activate(context);
    emit();
  }

  /* ---------- Flow ---------- */

  function kickoff(team: Team): void {
    for (const p of players) {
      p.x = p.home.x;
      p.y = p.home.y;
      p.vx = p.vy = 0;
      p.wait = 0;
      p.slide = 0;
      p.face = { x: p.team === 0 ? 1 : -1, y: 0 };
    }
    Object.assign(ball, { x: 50, y: 30, z: 0, vx: 0, vy: 0, vz: 0, owner: undefined });
    // The team kicking off starts with a forward on the ball.
    const taker = players.find((p) => p.team === team && p.role === 'fw')!;

    taker.x = team === 0 ? 48.5 : 51.5;
    taker.y = 30;
    ball.owner = taker;
    ball.last = taker;
    kicker = team;
    kickoffWait = 0;

    // The other team starts outside the centre circle, and cannot tackle in the first moment.
    for (const p of players) {
      if (p.team === team || p.role === 'gk') continue;
      const dx = p.x - 50;
      const dy = p.y - 30;
      const d = len(dx, dy);

      if (d < 10) {
        p.x = 50 + (d ? (dx / d) * 10 : p.team === 0 ? -10 : 10);
        p.y = 30 + (d ? (dy / d) * 10 : 0);
      }
      p.wait = 0.8;
    }
    charging = chargeFrom = undefined;
  }

  function startMatch(): void {
    score = [0, 0];
    clock = MATCH_SECONDS;
    idle = 0;
    kickoff(0);
    setMode('kickoff');
  }

  function toDemo(): void {
    score = [0, 0];
    controlled = undefined;
    kickoff(Math.random() < 0.5 ? 0 : 1);
    setMode('demo');
  }

  function pause(): void {
    if (mode !== 'match' && mode !== 'goal' && mode !== 'kickoff') return;
    resumeTo = mode;
    charging = chargeFrom = undefined;
    setMode('paused');
  }

  function resume(): void {
    if (mode !== 'paused') return;
    idle = 0;
    setMode(resumeTo);
  }

  // Leaving the pitch (a click elsewhere, Tab, another window) pauses the match. shortcutter has
  // already let go of the held keys, so nobody keeps running.
  stage.addEventListener('blur', () => pause());

  /* ---------- Kicking ---------- */

  function release(p: Player, dir: Vec, speed: number, lift: number): void {
    ball.since = 0;
    ball.roll = Math.random();
    ball.owner = undefined;
    ball.last = p;
    ball.x = p.x + dir.x * 1.4;
    ball.y = p.y + dir.y * 1.4;
    ball.vx = dir.x * speed;
    ball.vy = dir.y * speed;
    ball.vz = lift;
    p.wait = 0.3;
  }

  /** The teammate best placed for a pass in direction `dir`, if any is roughly that way. */
  function receiver(p: Player, dir: Vec): Player | undefined {
    let best: Player | undefined;
    let bestScore = -Infinity;

    for (const q of players) {
      if (q === p || q.team !== p.team || q.role === 'gk') continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = len(dx, dy);
      const cos = (dx * dir.x + dy * dir.y) / (d || 1);

      if (cos < 0.5 || d > 45) continue;
      const value = cos * 2 - d / 40;

      if (value > bestScore) {
        bestScore = value;
        best = q;
      }
    }
    return best;
  }

  function pass(p: Player, to: Player): void {
    // Aim a little ahead of a running receiver.
    const tx = to.x + to.vx * 0.35;
    const ty = to.y + to.vy * 0.35;
    const d = len(tx - p.x, ty - p.y) || 1;

    release(
      p,
      { x: (tx - p.x) / d, y: (ty - p.y) / d },
      clamp(14 + d * 0.9, 18, 42),
      d > 28 ? 7 : 0,
    );
  }

  function shoot(p: Player, dir: Vec, power: number): void {
    release(p, dir, 28 + 42 * power, 3 + 9 * power * power);
  }

  /** J or K went down: with the ball, start aiming a pass or shot; without it, switch or tackle. */
  function act(action: 'pass' | 'shoot'): void {
    const p = controlled;

    if (!p) return;
    idle = 0;
    if (mode === 'kickoff') setMode('match');
    if (ball.owner === p) {
      if (charging) return;
      charging = action;
      chargeFrom = time;
      aim = aimFrom = Math.atan2(p.face.y, p.face.x);
    } else if (action === 'pass') {
      switchPlayer();
    } else if (p.slide === 0) {
      p.slide = SLIDE;
    }
  }

  /** J or K came up: the kick goes along the aim, with the power of the hold. */
  function humanKick(action: 'pass' | 'shoot', heldFor: number): void {
    charging = chargeFrom = undefined;
    const p = controlled;

    if (!p || ball.owner !== p) return;
    const dir = { x: Math.cos(aim), y: Math.sin(aim) };

    if (action === 'pass') {
      // A tap rolls it along the ground; held longer, it goes further and, at the end, in the air.
      const length = clamp(heldFor / LONG_PASS, 0, 1);

      release(p, dir, 30 + 16 * length, length > 0.6 ? 9 * length : 0);
    } else {
      shoot(p, dir, clamp((heldFor - TAP) / CHARGE, 0, 1));
    }
    idle = 0;
  }

  /** A slide tackle reaches the ball: it is ours, unless a keeper holds it. */
  function tackleCheck(p: Player): void {
    const own = ball.owner;

    if (own && own.team !== p.team && own.role !== 'gk' && len(own.x - p.x, own.y - p.y) < 2.4) {
      own.wait = 0.9;
      take(p);
      p.slide = -0.2;
    }
  }

  /** Space without the ball: the red player nearest the ball, or the next nearest if that is us. */
  function switchPlayer(): void {
    const outfield = players
      .filter((q) => q.team === 0 && q.role !== 'gk')
      .sort((a, b) => len(a.x - ball.x, a.y - ball.y) - len(b.x - ball.x, b.y - ball.y));

    controlled = outfield.find((q) => q !== controlled) ?? controlled;
    idle = 0;
  }

  /* ---------- The computer ---------- */

  function goalOf(team: Team): Vec {
    return { x: team === 0 ? W : 0, y: 30 };
  }

  function decide(p: Player): void {
    const own = ball.owner;
    const attacking = own?.team === p.team;
    const goal = goalOf(p.team);
    const sign = p.team === 0 ? 1 : -1;

    if (own === p) {
      const toGoal = len(goal.x - p.x, goal.y - p.y);
      const ahead = players.find(
        (q) => q.team !== p.team && len(q.x - p.x, q.y - p.y) < 7 && (q.x - p.x) * sign > 0,
      );

      // Close in: shoot more often than not; from further out, now and then.
      // Close in: always shoot; in range, more often than not; from further out, now and then.
      if (
        toGoal < 14 ||
        (toGoal < 24 && Math.random() < 0.4) ||
        (toGoal < 34 && Math.random() < 0.06)
      ) {
        // Aim for the corner further from the keeper.
        const keeper = players.find((q) => q.team !== p.team && q.role === 'gk')!;
        // Not every shot finds the corner.
        const y = (keeper.y < 30 ? rand(32, 36) : rand(24, 28)) + rand(-3, 3);
        const d = len(goal.x - p.x, y - p.y);

        shoot(p, { x: (goal.x - p.x) / d, y: (y - p.y) / d }, rand(0.4, 0.85));
        return;
      }
      if (ahead && Math.random() < 0.7) {
        const to =
          receiver(p, { x: sign, y: 0 }) ?? receiver(p, { x: 0, y: Math.sign(30 - p.y) || 1 });

        if (to) {
          pass(p, to);
          return;
        }
      }
      // Dribble toward goal, around whoever is in the way.
      const dodge = ahead ? (ahead.y > p.y ? -9 : 9) : 0;

      // Toward goal, never onto the goal line.
      p.target = {
        x: clamp(p.x + sign * 10, 12, W - 12),
        y: clamp(p.y + (30 - p.y) * 0.2 + dodge, 6, H - 6),
      };
      return;
    }

    // The nearest outfield player chases a loose ball or the opponent who has it.
    const chaser = nearest(p.team);

    // A keeper holding the ball is not pressed: everyone takes their place for the kick out.
    if (!attacking && chaser === p && own?.role !== 'gk') {
      p.target = { x: ball.x + ball.vx * 0.25, y: ball.y + ball.vy * 0.25 };
      return;
    }

    // Everyone else keeps their place in the formation, shifted toward the ball.
    const push = attacking ? (p.role === 'fw' ? 14 : 8) : -4;

    // Attackers wait at the edge of the box, not on the goal line.
    const front = p.team === 0 ? W - BOX_DEPTH - 2 : W - 8;
    const back = p.team === 0 ? 8 : BOX_DEPTH + 2;

    p.target = {
      x: clamp(p.home.x + (ball.x - 50) * 0.55 + sign * push, back, front),
      y: clamp(p.home.y + (ball.y - 30) * 0.35, 6, H - 6),
    };
  }

  function nearest(team: Team): Player {
    let best = players[team === 0 ? 1 : 6]!;
    let bestD = Infinity;

    for (const p of players) {
      if (p.team !== team || p.role === 'gk') continue;
      const d = len(p.x - ball.x, p.y - ball.y);

      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /**
   * The red player the keys move. A teammate who wins the ball takes over; otherwise the player
   * stays the same until Space switches (switchPlayer), so control never jumps on its own.
   */
  function chooseControlled(): void {
    if (mode === 'demo') controlled = undefined;
    else if (ball.owner?.team === 0 && ball.owner.role !== 'gk') controlled = ball.owner;
    else controlled ??= nearest(0);
  }

  /* ---------- One step of the simulation ---------- */

  function step(dt: number): void {
    time += dt;

    if (mode === 'paused') return;
    if (mode === 'goal' || mode === 'full-time') {
      banner -= dt;
      if (banner <= 0) {
        if (mode === 'full-time') toDemo();
        else {
          kickoff(scorer === 0 ? 1 : 0);
          setMode(resumeTo === 'demo' ? 'demo' : 'kickoff');
        }
      }
      return;
    }

    // Kickoff: the clock waits. The computer kicks off by itself after a moment; for the red team,
    // play starts with the player's first move (here) or key (act()).
    // Before the kickoff check: J or K at kickoff needs a player to act with.
    chooseControlled();

    if (mode === 'kickoff') {
      const move = stick();

      idle += dt;
      kickoffWait += dt;
      if (idle > IDLE_SECONDS) {
        toDemo();
        return;
      }
      if (kicker === 1 ? kickoffWait < 1.2 : !(move.x || move.y)) return;
      setMode('match');
    }

    if (mode === 'match') {
      clock -= dt;
      idle += dt;
      if (clock <= 0) {
        clock = 0;
        banner = 6;
        scorer = undefined;
        setMode('full-time');
        return;
      }
      // Nobody playing: back to the demo.
      if (idle > IDLE_SECONDS) {
        toDemo();
        return;
      }
    }

    const s = mode === 'match' ? stick() : { x: 0, y: 0 };

    if (s.x || s.y) idle = 0;

    for (const p of players) {
      p.wait = Math.max(0, p.wait - dt);
      let speed =
        (ball.owner === p ? DRIBBLE : RUN) * (p.team === 1 || mode === 'demo' ? CPU_PACE : 1);
      let dir: Vec;

      if (p.role === 'gk') {
        keeper(p, dt);
        continue;
      }
      if (p === controlled && p.slide > 0) {
        // Sliding: fast and straight, then a moment to get up.
        dir = p.face;
        speed = RUN * 1.7;
        p.slide = Math.max(0, p.slide - dt) || -0.45;
        tackleCheck(p);
      } else if (p === controlled && p.slide < 0) {
        p.slide = Math.min(0, p.slide + dt);
        dir = { x: 0, y: 0 };
      } else if (p === controlled && charging && ball.owner === p) {
        // Aiming: the player runs on straight while the arrows move the aim, up to AIM either way.
        if (s.x || s.y) {
          const toward = Math.atan2(s.y, s.x) - aim;
          const next =
            aim +
            clamp(Math.atan2(Math.sin(toward), Math.cos(toward)), -AIM_RATE * dt, AIM_RATE * dt);
          const off = next - aimFrom;

          aim = aimFrom + clamp(Math.atan2(Math.sin(off), Math.cos(off)), -AIM, AIM);
          dir = p.face;
        } else {
          dir = { x: 0, y: 0 };
        }
      } else if (p === controlled) {
        // Turning takes time, so any angle can be aimed: start the turn, let go when it points
        // where the kick should go. The player runs and kicks the way they face.
        if (s.x || s.y) {
          const angle = Math.atan2(p.face.y, p.face.x);
          const turn = Math.atan2(s.y, s.x) - angle;
          const shortest = Math.atan2(Math.sin(turn), Math.cos(turn));
          const next = angle + clamp(shortest, -TURN * dt, TURN * dt);

          dir = { x: Math.cos(next), y: Math.sin(next) };
        } else {
          dir = { x: 0, y: 0 };
        }
      } else {
        p.think -= dt;
        if (p.think <= 0) {
          p.think = rand(0.12, 0.25);
          decide(p);
        }
        const dx = p.target.x - p.x;
        const dy = p.target.y - p.y;
        const d = len(dx, dy);

        dir = d > 0.6 ? { x: dx / d, y: dy / d } : { x: 0, y: 0 };
        if (d < 4) speed *= d / 4;
      }
      // Quick to turn, a little slower to stop: enough weight to feel like running.
      const ax = dir.x * speed - p.vx;
      const ay = dir.y * speed - p.vy;

      p.vx += ax * Math.min(1, dt * 9);
      p.vy += ay * Math.min(1, dt * 9);
      p.x = clamp(p.x + p.vx * dt, 1, W - 1);
      p.y = clamp(p.y + p.vy * dt, 1, H - 1);
      if (dir.x || dir.y) p.face = dir;
    }

    separate();
    moveBall(dt);
  }

  function keeper(p: Player, dt: number): void {
    const line = p.team === 0 ? 2.5 : W - 2.5;
    const towards = p.team === 0 ? ball.x < 30 : ball.x > 70;
    // A loose ball heading for goal: go where it will cross the line. Otherwise, mirror the ball.
    // The keeper needs a moment to read a shot before moving for it.
    const incoming =
      !ball.owner && ball.since > KEEPER_REACTION && (p.team === 0 ? ball.vx < -8 : ball.vx > 8);
    const aim = incoming ? ball.y + ball.vy * ((line - ball.x) / ball.vx) : ball.y + ball.vy * 0.15;
    let y = clamp(aim, GOAL_TOP + 1, GOAL_BOTTOM - 1);
    let x = towards
      ? line + (p.team === 0 ? 1 : -1) * clamp(Math.abs(ball.x - line) * 0.15, 0, 4)
      : line;

    // An opponent dribbling in the box: come out and take the ball off them.
    const inBox =
      ball.owner &&
      ball.owner.team !== p.team &&
      ball.y > BOX_TOP &&
      ball.y < BOX_BOTTOM &&
      Math.abs(ball.x - line) < BOX_DEPTH - 3;

    if (inBox) {
      x = ball.x;
      y = ball.y;
    }
    const dx = x - p.x;
    const dy = y - p.y;
    const d = len(dx, dy);
    const v = d > 0.3 ? KEEPER_RUN : 0;

    p.vx = d ? (dx / d) * v : 0;
    p.vy = d ? (dy / d) * v : 0;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.wait = Math.max(0, p.wait - dt);

    // Holding the ball: a moment to look up, then a long ball to a teammate.
    if (ball.owner === p) {
      p.think -= dt;
      if (p.think <= 0) {
        const to = receiver(p, { x: p.team === 0 ? 1 : -1, y: 0 });

        if (to) pass(p, to);
        else release(p, { x: p.team === 0 ? 1 : -1, y: 0 }, 38, 9);
      }
    }
  }

  /** Players do not stand inside each other. */
  function separate(): void {
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i]!;
        const b = players[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = len(dx, dy);

        if (d > 0 && d < 1.8) {
          const push = (1.8 - d) / 2;

          a.x -= (dx / d) * push;
          a.y -= (dy / d) * push;
          b.x += (dx / d) * push;
          b.y += (dy / d) * push;
        }
      }
    }
  }

  function moveBall(dt: number): void {
    const own = ball.owner;

    if (own) {
      // Dribbling: the ball runs just in front of the player's feet.
      ball.x = own.x + own.face.x * 1.2;
      ball.y = own.y + own.face.y * 1.2;
      ball.z = 0;
      ball.vx = own.vx;
      ball.vy = own.vy;
      // A defender who reaches the ball takes it; a keeper holding it is left alone.
      for (const p of players) {
        if (own.role === 'gk') break;
        if (p.team === own.team || p.wait > 0) continue;
        const reach = p.role === 'gk' ? 2 : 1.3;

        if (
          len(p.x - ball.x, p.y - ball.y) < reach &&
          Math.random() < (p.role === 'gk' ? 1 : 0.18)
        ) {
          own.wait = 0.6;
          take(p);
          break;
        }
      }
      return;
    }

    ball.since += dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    if (ball.z > 0) {
      ball.vz -= 45 * dt;
    } else {
      ball.z = 0;
      ball.vz = ball.vz < -4 ? -ball.vz * 0.45 : 0;
      const friction = 1 - dt * 1.3;

      ball.vx *= friction;
      ball.vy *= friction;
    }

    // Boards along the sides: the ball stays in play.
    if (ball.y < 0.5 || ball.y > H - 0.5) {
      ball.y = clamp(ball.y, 0.5, H - 0.5);
      ball.vy *= -0.6;
    }
    // End lines: a goal between the posts and under the bar, the boards elsewhere.
    for (const side of [0, 1] as const) {
      const over = side === 0 ? ball.x < 0 : ball.x > W;

      if (!over) continue;
      if (ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM && ball.z < CROSSBAR) {
        goal(side === 0 ? 1 : 0);
        return;
      }
      ball.x = side === 0 ? 0 : W;
      ball.vx *= -0.6;
    }

    // Whoever reaches a ball at their feet takes it; a keeper also catches it in the air.
    for (const p of players) {
      if (p.wait > 0) continue;
      const d = len(p.x - ball.x, p.y - ball.y);

      if (p.role === 'gk') {
        // Straight at the keeper: stopped. Within a dive: the further from the body and the harder
        // the shot, the likelier it gets past, decided once per kick (ball.roll).
        const stretch = (d - BODY) / (DIVE - BODY); // 0 at the body, 1 at full stretch
        const past = clamp(0.1 + 0.65 * stretch + (len(ball.vx, ball.vy) - 40) / 120, 0.05, 0.9);

        if (ball.z < CROSSBAR + 0.3 && (d < BODY || (d < DIVE && ball.roll > past))) {
          take(p);
          break;
        }
      } else if (ball.z < 1.4 && d < CONTROL) {
        take(p);
        break;
      }
    }
  }

  function take(p: Player): void {
    ball.owner = p;
    ball.last = p;
    ball.vz = 0;
    ball.z = 0;
    if (p.role === 'gk') p.think = 0.8;
  }

  function goal(team: Team): void {
    score[team] += 1;
    scorer = team;
    banner = 2.5;
    resumeTo = mode === 'demo' ? 'demo' : 'match';
    charging = chargeFrom = undefined;
    setMode('goal');
  }

  /* ---------- Drawing: Bauhaus shapes on the site's colours ---------- */

  let colors = readColors();
  let scale = 1;

  function readColors() {
    const css = getComputedStyle(stage);
    const v = (name: string) => css.getPropertyValue(name).trim();

    return {
      pitch: v('--bg-2'),
      line: v('--line-soft'),
      ink: v('--fg'),
      bg: v('--bg'),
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

    scale = width / (W + GOAL_DEPTH * 2 + 4);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round((H + 4) * scale * ratio);
    canvas.style.height = `${(H + 4) * scale}px`;
    ctx.setTransform(
      ratio * scale,
      0,
      0,
      ratio * scale,
      (GOAL_DEPTH + 2) * scale * ratio,
      2 * scale * ratio,
    );
  }

  new ResizeObserver(resize).observe(canvas);

  function draw(): void {
    const c = colors;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    // Grass and lines.
    ctx.fillStyle = c.pitch;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 10; i += 2) {
      ctx.fillStyle = 'rgb(0 0 0 / 0.04)';
      ctx.fillRect(i * 10, 0, 10, H);
    }
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 0.35;
    ctx.strokeRect(0, 0, W, H);
    ctx.beginPath();
    ctx.moveTo(W / 2, 0);
    ctx.lineTo(W / 2, H);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeRect(0, BOX_TOP, BOX_DEPTH, BOX_BOTTOM - BOX_TOP);
    ctx.strokeRect(W - BOX_DEPTH, BOX_TOP, BOX_DEPTH, BOX_BOTTOM - BOX_TOP);

    // Goals: the post colour of the team defending them.
    for (const side of [0, 1] as const) {
      const x = side === 0 ? -GOAL_DEPTH : W;

      ctx.fillStyle = 'rgb(0 0 0 / 0.12)';
      ctx.fillRect(x, GOAL_TOP, GOAL_DEPTH, GOAL_BOTTOM - GOAL_TOP);
      ctx.strokeStyle = side === 0 ? c.red : c.cobalt;
      ctx.lineWidth = 0.6;
      ctx.strokeRect(x, GOAL_TOP, GOAL_DEPTH, GOAL_BOTTOM - GOAL_TOP);
    }

    // Shadows first, then players, then the ball above them.
    ctx.fillStyle = 'rgb(0 0 0 / 0.18)';
    for (const p of players) {
      ctx.beginPath();
      ctx.ellipse(p.x + 0.4, p.y + 0.6, 1.1, 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(ball.x + ball.z * 0.35, ball.y + ball.z * 0.5, 0.6, 0.4, 0, 0, Math.PI * 2);
    ctx.fill();

    for (const p of players) {
      const color = p.team === 0 ? c.red : c.cobalt;

      ctx.fillStyle = p.role === 'gk' ? c.ink : color;
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.5;
      // Red: squares; blue: circles.
      if (p.team === 0) {
        ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
        if (p.role === 'gk') ctx.strokeRect(p.x - 1, p.y - 1, 2, 2);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.1, 0, Math.PI * 2);
        ctx.fill();
        if (p.role === 'gk') ctx.stroke();
      }
    }

    // The player the keys move: a yellow triangle over their head, and the shot's power.
    if (controlled && (mode === 'match' || mode === 'paused')) {
      const p = controlled;

      ctx.fillStyle = c.yellow;
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 0.2;
      ctx.beginPath();
      ctx.moveTo(p.x - 0.9, p.y - 3.4);
      ctx.lineTo(p.x + 0.9, p.y - 3.4);
      ctx.lineTo(p.x, p.y - 2.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const charge = chargeLevel();

      // While Space is down: where the kick will go.
      if (charging && ball.owner === p) {
        const a = { x: Math.cos(aim), y: Math.sin(aim) };

        ctx.strokeStyle = c.yellow;
        ctx.lineWidth = 0.35;
        ctx.setLineDash([0.8, 0.6]);
        ctx.beginPath();
        ctx.moveTo(ball.x + a.x, ball.y + a.y);
        ctx.lineTo(ball.x + a.x * (6 + 8 * charge), ball.y + a.y * (6 + 8 * charge));
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (charge > 0) {
        ctx.fillStyle = c.ink;
        ctx.fillRect(p.x - 2.5, p.y + 1.8, 5, 0.8);
        ctx.fillStyle = c.yellow;
        ctx.fillRect(p.x - 2.4, p.y + 1.9, 4.8 * charge, 0.6);
      }
    }

    // The ball, higher in the air the further from its shadow.
    ctx.fillStyle = c.yellow;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.2;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y - ball.z * 0.6, 0.7 + ball.z * 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  function chargeLevel(): number {
    if (chargeFrom === undefined) return 0;
    const held = time - chargeFrom;

    return charging === 'pass' ? clamp(held / LONG_PASS, 0, 1) : clamp((held - TAP) / CHARGE, 0, 1);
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
    return { mode, score: [...score], clock: Math.ceil(clock), charge: chargeLevel(), scorer };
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
    start: startMatch,
    resume,
    toDemo,
  };
}
