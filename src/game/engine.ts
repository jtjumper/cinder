export const TILE = 40;
export const COLS = 24;
export const ROWS = 16;

export const T = {
  FLOOR: 0,
  CEMENT: 1,
  REBAR: 2,
  HATCH: 3,
  SUN: 4,
} as const;

export const DOWN = 0;
export const LEFT = 1;
export const RIGHT = 2;
export const UP = 3;

export const CHEW_TIME = 0.36;
const PLAYER_R = 9;
const PLAYER_SPEED = 136;
const HEAL = 12;

const HECKLES = [
  "CEMENT??",
  "GROSS",
  "GET A JOB",
  "THAT'S A WALL",
  "WEIRD CAT",
  "STOP CHEWING",
  "LANDLORD!",
  "NOT FOOD",
  "BAD KITTY",
  "SPIT IT OUT",
];

const DEATHS: Record<string, string> = {
  heckler: "A heckler got in your head.",
  sun: "The sunlight cooked you.",
  potato: "A potato mashed you.",
  spider: "A spider made a meal of you.",
};

export type SfxName =
  | "chew"
  | "eat"
  | "hurt"
  | "clink"
  | "taunt"
  | "hatch"
  | "die"
  | "bounce"
  | "sizzle"
  | "lunge";

export type Kind = "heckler" | "potato" | "spider" | "sun";

export interface Input {
  x: number;
  y: number;
}

export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  facing: number;
  anim: number;
  hp: number;
  maxHp: number;
  iframe: number;
  flash: number;
  spawnGrace: number;
  slow: number;
  chewing: boolean;
  chewX: number;
  chewY: number;
  chewT: number;
  chewSfx: number;
  knockT: number;
  knockX: number;
  knockY: number;
  sunTick: number;
  hintCool: number;
}

export interface Enemy {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  anim: number;
  cool: number;
  stuck: number;
  mode: "patrol" | "lunge" | "return";
  homeX: number;
  homeY: number;
  lungeT: number;
  shout: string;
  shoutT: number;
  sfx: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  kind: "crumb" | "spark";
}

export interface Floater {
  x: number;
  y: number;
  text: string;
  life: number;
  max: number;
  tone: "heal" | "hurt" | "info";
}

export interface GameState {
  seed: number;
  floor: number;
  cols: number;
  rows: number;
  tiles: Uint8Array;
  quota: number;
  eaten: number;
  score: number;
  player: Player;
  enemies: Enemy[];
  particles: Particle[];
  floats: Floater[];
  events: SfxName[];
  shake: number;
  hitStop: number;
  time: number;
  intro: number;
  status: "play" | "dead" | "clear";
  death: string;
  floorBonus: number;
  camX: number;
  camY: number;
  camReady: boolean;
  clinkCool: number;
}

interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

export function deathLine(code: string) {
  return DEATHS[code] ?? "The basement won.";
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tileSolid(tile: number) {
  return tile === T.CEMENT || tile === T.REBAR;
}

export function getTile(state: GameState, tx: number, ty: number) {
  if (tx < 0 || ty < 0 || tx >= state.cols || ty >= state.rows) return T.REBAR;
  return state.tiles[ty * state.cols + tx];
}

function setTile(tiles: Uint8Array, tx: number, ty: number, tile: number) {
  if (tx <= 0 || ty <= 0 || tx >= COLS - 1 || ty >= ROWS - 1) return;
  tiles[ty * COLS + tx] = tile;
}

function circleRect(cx: number, cy: number, r: number, rx: number, ry: number, rw: number, rh: number) {
  const nx = Math.max(rx, Math.min(cx, rx + rw));
  const ny = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r - 0.01;
}

function overlaps(state: GameState, x: number, y: number, r: number) {
  const minX = Math.floor((x - r) / TILE);
  const maxX = Math.floor((x + r) / TILE);
  const minY = Math.floor((y - r) / TILE);
  const maxY = Math.floor((y + r) / TILE);
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      if (!tileSolid(getTile(state, tx, ty))) continue;
      if (circleRect(x, y, r, tx * TILE, ty * TILE, TILE, TILE)) return true;
    }
  }
  return false;
}

function moveCircle(state: GameState, x: number, y: number, r: number, dx: number, dy: number) {
  let nx = x + dx;
  let hitX = false;
  if (dx !== 0 && overlaps(state, nx, y, r)) {
    hitX = true;
    nx = x;
  }
  let ny = y + dy;
  let hitY = false;
  if (dy !== 0 && overlaps(state, nx, ny, r)) {
    hitY = true;
    ny = y;
  }
  return { x: nx, y: ny, hitX, hitY };
}

function lineOfSight(state: GameState, x0: number, y0: number, x1: number, y1: number) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / (TILE * 0.45)));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    if (tileSolid(getTile(state, Math.floor(x / TILE), Math.floor(y / TILE)))) return false;
  }
  return true;
}

function nearSolid(state: GameState, x: number, y: number) {
  const tx = Math.floor(x / TILE);
  const ty = Math.floor(y / TILE);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (tileSolid(getTile(state, tx + dx, ty + dy))) return true;
    }
  }
  return false;
}

function pushFloat(state: GameState, x: number, y: number, text: string, tone: Floater["tone"]) {
  if (state.floats.length > 10) state.floats.shift();
  state.floats.push({ x, y, text, life: 0.9, max: 0.9, tone });
}

function burst(state: GameState, x: number, y: number, n: number, kind: Particle["kind"]) {
  for (let i = 0; i < n; i++) {
    if (state.particles.length > 140) state.particles.shift();
    const a = Math.random() * Math.PI * 2;
    const sp = kind === "crumb" ? 30 + Math.random() * 70 : 50 + Math.random() * 90;
    const life = 0.28 + Math.random() * 0.28;
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 20,
      life,
      max: life,
      kind,
    });
  }
}

function hurt(state: GameState, amount: number, reason: string, useIframe: boolean) {
  const p = state.player;
  if (state.status !== "play" || p.hp <= 0 || p.spawnGrace > 0) return;
  if (useIframe && p.iframe > 0) return;
  p.hp = Math.max(0, p.hp - amount);
  p.chewing = false;
  p.chewT = 0;
  if (useIframe) p.iframe = 0.85;
  p.flash = 0.14;
  state.shake = Math.min(1, state.shake + (useIframe ? 0.62 : 0.18));
  if (useIframe) state.hitStop = 0.045;
  state.events.push(useIframe ? "hurt" : "sizzle");
  if (useIframe) pushFloat(state, p.x, p.y - 16, `-${amount}`, "hurt");
  burst(state, p.x, p.y, useIframe ? 8 : 3, "spark");
  if (p.hp <= 0) {
    p.hp = 0;
    state.status = "dead";
    state.death = reason;
    state.events.push("die");
  }
}

function eat(state: GameState, tx: number, ty: number) {
  const id = ty * state.cols + tx;
  if (state.tiles[id] !== T.CEMENT) return;
  state.tiles[id] = T.FLOOR;
  state.eaten += 1;
  const p = state.player;
  const healed = Math.min(HEAL, p.maxHp - p.hp);
  p.hp += healed;
  state.score += 10 + state.floor + (healed === 0 ? 8 : 0);
  p.chewing = false;
  p.chewT = 0;
  const cx = (tx + 0.5) * TILE;
  const cy = (ty + 0.5) * TILE;
  burst(state, cx, cy, 12, "crumb");
  state.events.push("eat");
  pushFloat(state, cx, cy - 8, healed > 0 ? `+${healed}` : "FULL", "heal");
}

function axis(rawX: number, rawY: number) {
  if (rawX !== 0 && Math.abs(rawX) >= Math.abs(rawY)) return { x: Math.sign(rawX), y: 0 };
  if (rawY !== 0) return { x: 0, y: Math.sign(rawY) };
  return { x: 0, y: 0 };
}

function updateChew(state: GameState, rawX: number, rawY: number, dt: number) {
  const p = state.player;
  if (p.knockT > 0) {
    p.chewing = false;
    p.chewT = 0;
    return false;
  }
  const dir = axis(rawX, rawY);
  if (dir.x === 0 && dir.y === 0) {
    p.chewing = false;
    p.chewT = 0;
    return false;
  }
  const tx = Math.floor((p.x + dir.x * (p.r + 4)) / TILE);
  const ty = Math.floor((p.y + dir.y * (p.r + 4)) / TILE);
  if (getTile(state, tx, ty) !== T.CEMENT) {
    p.chewing = false;
    p.chewT = 0;
    return false;
  }
  const tcx = (tx + 0.5) * TILE;
  const tcy = (ty + 0.5) * TILE;
  if (Math.hypot(p.x - tcx, p.y - tcy) > TILE * 1.2) {
    p.chewing = false;
    p.chewT = 0;
    return false;
  }
  if (!(p.chewing && p.chewX === tx && p.chewY === ty)) {
    p.chewing = true;
    p.chewX = tx;
    p.chewY = ty;
    p.chewT = 0;
    p.chewSfx = 0;
  }
  p.chewT += dt;
  p.chewSfx -= dt;
  if (p.chewSfx <= 0) {
    state.events.push("chew");
    p.chewSfx = 0.12;
    burst(state, tcx, tcy, 2, "crumb");
  }
  if (p.chewT >= CHEW_TIME) eat(state, tx, ty);
  return state.player.chewing;
}

function tickBits(state: GameState, dt: number) {
  let w = 0;
  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === "crumb") p.vy += 90 * dt;
    state.particles[w++] = p;
  }
  state.particles.length = w;
  w = 0;
  for (let i = 0; i < state.floats.length; i++) {
    const f = state.floats[i];
    f.life -= dt;
    if (f.life <= 0) continue;
    f.y -= 22 * dt;
    state.floats[w++] = f;
  }
  state.floats.length = w;
}

function updateHeckler(state: GameState, e: Enemy, dt: number) {
  e.anim += dt * 6;
  e.cool = Math.max(0, e.cool - dt);
  e.shoutT = Math.max(0, e.shoutT - dt);
  const p = state.player;
  let sx = p.x - e.x;
  let sy = p.y - e.y;
  const dist = Math.hypot(sx, sy) || 1;
  sx /= dist;
  sy /= dist;
  for (const other of state.enemies) {
    if (other === e || other.kind !== "heckler") continue;
    const ox = e.x - other.x;
    const oy = e.y - other.y;
    const od = Math.hypot(ox, oy);
    if (od > 0 && od < 34) {
      sx += (ox / od) * 0.9;
      sy += (oy / od) * 0.9;
    }
  }
  const sl = Math.hypot(sx, sy) || 1;
  const speed = Math.min(72, 40 + state.floor * 4);
  const moved = moveCircle(state, e.x, e.y, e.r, (sx / sl) * speed * dt, (sy / sl) * speed * dt);
  e.x = moved.x;
  e.y = moved.y;
  if (dist < p.r + e.r + 6 && e.cool <= 0) {
    e.cool = 1.7;
    e.shout = HECKLES[(Math.random() * HECKLES.length) | 0];
    e.shoutT = 1.15;
    p.slow = Math.max(p.slow, 0.65);
    state.events.push("taunt");
    hurt(state, 6, "heckler", true);
  }
}

function updateBouncer(state: GameState, e: Enemy, dt: number, kind: "potato" | "sun") {
  e.anim += dt * (kind === "potato" ? 8 : 3);
  e.cool = Math.max(0, e.cool - dt);
  e.sfx = Math.max(0, e.sfx - dt);
  const beforeX = e.x;
  const beforeY = e.y;
  let nx = e.x + e.vx * dt;
  if (overlaps(state, nx, e.y, e.r)) {
    e.vx *= -1;
    nx = e.x;
    if (e.sfx <= 0 && kind === "potato") {
      state.events.push("bounce");
      e.sfx = 0.18;
    }
  }
  e.x = nx;
  let ny = e.y + e.vy * dt;
  if (overlaps(state, e.x, ny, e.r)) {
    e.vy *= -1;
    ny = e.y;
    if (e.sfx <= 0 && kind === "potato") {
      state.events.push("bounce");
      e.sfx = 0.18;
    }
  }
  e.y = ny;
  if (Math.hypot(e.x - beforeX, e.y - beforeY) < 8 * dt) {
    e.stuck += dt;
    if (e.stuck > 0.4) {
      const sp = Math.max(40, Math.hypot(e.vx, e.vy));
      const dirs = [
        [sp, 0],
        [-sp, 0],
        [0, sp],
        [0, -sp],
      ];
      const pick = dirs[(Math.random() * 4) | 0];
      e.vx = pick[0];
      e.vy = pick[1];
      e.stuck = 0;
    }
  } else e.stuck = 0;

  if (kind !== "potato") return;
  const p = state.player;
  const dist = Math.hypot(p.x - e.x, p.y - e.y);
  if (dist < p.r + e.r && e.cool <= 0) {
    e.cool = 0.85;
    const nd = dist || 1;
    const sp = Math.max(90, Math.hypot(e.vx, e.vy));
    e.vx = ((e.x - p.x) / nd) * sp;
    e.vy = ((e.y - p.y) / nd) * sp;
    p.knockT = 0.14;
    p.knockX = ((p.x - e.x) / nd) * 250;
    p.knockY = ((p.y - e.y) / nd) * 250;
    p.chewing = false;
    hurt(state, 10, "potato", true);
  }
}

function patrolSpider(state: GameState, e: Enemy, dt: number) {
  const nextX = e.x + e.vx * dt;
  const nextY = e.y + e.vy * dt;
  if (overlaps(state, nextX, nextY, e.r) || !nearSolid(state, nextX, nextY)) {
    e.vx *= -1;
    e.vy *= -1;
    return;
  }
  e.x = nextX;
  e.y = nextY;
}

function updateSpider(state: GameState, e: Enemy, dt: number) {
  e.anim += dt * 8;
  e.cool = Math.max(0, e.cool - dt);
  const p = state.player;
  const dist = Math.hypot(p.x - e.x, p.y - e.y);
  if (e.mode === "patrol") {
    if (e.cool <= 0 && dist < 120 && lineOfSight(state, e.x, e.y, p.x, p.y)) {
      e.mode = "lunge";
      e.lungeT = 0.46;
      const nd = dist || 1;
      e.vx = ((p.x - e.x) / nd) * 190;
      e.vy = ((p.y - e.y) / nd) * 190;
      state.events.push("lunge");
    } else {
      patrolSpider(state, e, dt);
    }
  } else if (e.mode === "lunge") {
    e.lungeT -= dt;
    const moved = moveCircle(state, e.x, e.y, e.r, e.vx * dt, e.vy * dt);
    e.x = moved.x;
    e.y = moved.y;
    if (moved.hitX) e.vx *= -0.3;
    if (moved.hitY) e.vy *= -0.3;
    if (e.lungeT <= 0) e.mode = "return";
  } else {
    const dx = e.homeX - e.x;
    const dy = e.homeY - e.y;
    const d = Math.hypot(dx, dy);
    if (d < 8) {
      e.x = e.homeX;
      e.y = e.homeY;
      e.mode = "patrol";
      e.cool = 0.85;
      const sp = 54;
      if (Math.abs(e.vx) < Math.abs(e.vy)) {
        e.vx = 0;
        e.vy = Math.sign(e.vy) || sp;
        e.vy = e.vy > 0 ? sp : -sp;
      } else {
        e.vy = 0;
        e.vx = e.vx >= 0 ? sp : -sp;
      }
    } else {
      const moved = moveCircle(state, e.x, e.y, e.r, (dx / d) * 110 * dt, (dy / d) * 110 * dt);
      e.x = moved.x;
      e.y = moved.y;
    }
  }
  if (e.mode !== "return" && dist < p.r + e.r + 2 && e.cool <= 0) {
    e.cool = 0.72;
    hurt(state, 12, "spider", true);
  }
}

function blankEnemy(kind: Kind, x: number, y: number, r: number): Enemy {
  return {
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    r,
    anim: Math.random() * 4,
    cool: 0.4,
    stuck: 0,
    mode: "patrol",
    homeX: x,
    homeY: y,
    lungeT: 0,
    shout: "",
    shoutT: 0,
    sfx: 0,
  };
}

function roomsOverlap(a: Room, b: Room, pad: number) {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

function carveRoom(tiles: Uint8Array, room: Room) {
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) setTile(tiles, x, y, T.FLOOR);
  }
}

function carveCorridor(tiles: Uint8Array, x0: number, y0: number, x1: number, y1: number) {
  const step = (a: number, b: number) => (a < b ? 1 : a > b ? -1 : 0);
  const stamp = (x: number, y: number) => {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) setTile(tiles, x + dx, y + dy, T.FLOOR);
    }
  };
  let x = x0;
  let y = y0;
  stamp(x, y);
  const sx = step(x0, x1);
  while (x !== x1) {
    x += sx;
    stamp(x, y);
  }
  const sy = step(y0, y1);
  while (y !== y1) {
    y += sy;
    stamp(x, y);
  }
}

function shuffle<T>(list: T[], rng: () => number) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
}

function buildLevel(state: GameState) {
  const rng = mulberry32((state.seed + state.floor * 9973) >>> 0);
  const tiles = new Uint8Array(COLS * ROWS);
  tiles.fill(T.CEMENT);
  for (let x = 0; x < COLS; x++) {
    tiles[x] = T.REBAR;
    tiles[(ROWS - 1) * COLS + x] = T.REBAR;
  }
  for (let y = 0; y < ROWS; y++) {
    tiles[y * COLS] = T.REBAR;
    tiles[y * COLS + COLS - 1] = T.REBAR;
  }

  const rooms: Room[] = [{ x: 2, y: 2, w: 8, h: 7, cx: 6, cy: 5 }];
  const want = 4 + Math.min(2, Math.floor(state.floor / 2));
  let guard = 0;
  while (rooms.length < want && guard++ < 80) {
    const w = 5 + Math.floor(rng() * 3);
    const h = 5 + Math.floor(rng() * 2);
    const x = 1 + Math.floor(rng() * (COLS - w - 2));
    const y = 1 + Math.floor(rng() * (ROWS - h - 2));
    const room: Room = { x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) };
    if (rooms.some((other) => roomsOverlap(room, other, 2))) continue;
    rooms.push(room);
  }
  if (rooms.length < 2) rooms.push({ x: 15, y: 8, w: 7, h: 6, cx: 18, cy: 11 });

  const start = rooms[0];
  const rest = rooms.slice(1).sort((a, b) => a.cx - b.cx || a.cy - b.cy);
  const ordered = [start, ...rest];
  for (const room of ordered) carveRoom(tiles, room);
  for (let i = 0; i < ordered.length - 1; i++) {
    carveCorridor(tiles, ordered[i].cx, ordered[i].cy, ordered[i + 1].cx, ordered[i + 1].cy);
  }

  for (const room of ordered.slice(1)) {
    if (rng() < 0.75) {
      const tx = room.x + 1 + Math.floor(rng() * Math.max(1, room.w - 2));
      const ty = room.y + 1 + Math.floor(rng() * Math.max(1, room.h - 2));
      if (tiles[ty * COLS + tx] === T.FLOOR && (tx !== room.cx || ty !== room.cy)) {
        tiles[ty * COLS + tx] = T.CEMENT;
      }
    }
  }

  const ribs = 6 + Math.min(6, state.floor);
  for (let i = 0; i < ribs; i++) {
    let x = 2 + Math.floor(rng() * (COLS - 4));
    let y = 2 + Math.floor(rng() * (ROWS - 4));
    const horiz = rng() < 0.5;
    const len = 4 + Math.floor(rng() * 4);
    for (let k = 0; k < len; k++) {
      const tx = x + (horiz ? k : 0);
      const ty = y + (horiz ? 0 : k);
      if (tx <= 0 || ty <= 0 || tx >= COLS - 1 || ty >= ROWS - 1) break;
      if (tiles[ty * COLS + tx] === T.CEMENT) tiles[ty * COLS + tx] = T.REBAR;
    }
  }

  const end = ordered[ordered.length - 1];
  const sunCount = 1 + Math.min(4, Math.floor(state.floor / 2));
  let placed = 0;
  let tries = 0;
  while (placed < sunCount && tries++ < 80) {
    const tx = 2 + Math.floor(rng() * (COLS - 4));
    const ty = 2 + Math.floor(rng() * (ROWS - 4));
    if (tiles[ty * COLS + tx] !== T.FLOOR) continue;
    if (Math.hypot(tx - start.cx, ty - start.cy) < 7) continue;
    tiles[ty * COLS + tx] = T.SUN;
    placed++;
  }
  tiles[end.cy * COLS + end.cx] = T.HATCH;
  tiles[(start.cy + 2) * COLS + (start.x + 2)] = T.CEMENT;
  tiles[(start.cy - 1) * COLS + (start.x + start.w - 3)] = T.CEMENT;

  state.tiles = tiles;
  state.cols = COLS;
  state.rows = ROWS;
  state.quota = 6 + state.floor * 2;
  state.eaten = 0;
  state.player.x = (start.cx + 0.5) * TILE;
  state.player.y = (start.cy + 0.5) * TILE;
  state.player.vx = 0;
  state.player.vy = 0;
  state.player.facing = DOWN;
  state.player.anim = 0;
  state.player.chewing = false;
  state.player.chewT = 0;
  state.player.knockT = 0;
  state.player.slow = 0;
  state.player.iframe = 0;
  state.player.flash = 0;
  state.player.spawnGrace = 1.6;
  state.player.sunTick = 0.2;

  const roomy: { tx: number; ty: number }[] = [];
  const spiderSpots: { tx: number; ty: number }[] = [];
  const hatchX = end.cx;
  const hatchY = end.cy;
  for (let ty = 1; ty < ROWS - 1; ty++) {
    for (let tx = 1; tx < COLS - 1; tx++) {
      const tile = tiles[ty * COLS + tx];
      if (tile !== T.FLOOR && tile !== T.SUN) continue;
      if (tx === hatchX && ty === hatchY) continue;
      if (Math.hypot(tx - start.cx, ty - start.cy) < 7) continue;
      let ortho = 0;
      const n4 = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dx, dy] of n4) {
        if (tileSolid(tiles[(ty + dy) * COLS + (tx + dx)])) ortho++;
      }
      if (ortho === 0) roomy.push({ tx, ty });
      if (ortho > 0) spiderSpots.push({ tx, ty });
    }
  }
  shuffle(roomy, rng);
  shuffle(spiderSpots, rng);

  const enemies: Enemy[] = [];
  let cursor = 0;
  const takeRoomy = () => roomy[cursor++] ?? spiderSpots[cursor % Math.max(1, spiderSpots.length)];

  const nPotato = Math.min(1 + state.floor, 5);
  const nHeckler = Math.min(state.floor, 4);
  const nSpider = Math.min(state.floor, 4);
  const nSun = Math.min(1 + Math.floor((state.floor - 1) / 2), 3);
  const speed = 96 + Math.min(50, state.floor * 6);

  for (let i = 0; i < nPotato; i++) {
    const spot = takeRoomy();
    if (!spot) break;
    const e = blankEnemy("potato", (spot.tx + 0.5) * TILE, (spot.ty + 0.5) * TILE, 22);
    const dirs = [
      [speed, 0],
      [-speed, 0],
      [0, speed],
      [0, -speed],
    ];
    const d = dirs[(rng() * 4) | 0];
    e.vx = d[0];
    e.vy = d[1];
    enemies.push(e);
  }
  for (let i = 0; i < nHeckler; i++) {
    const spot = spiderSpots[i] ?? roomy[i];
    if (!spot) break;
    enemies.push(blankEnemy("heckler", (spot.tx + 0.5) * TILE, (spot.ty + 0.5) * TILE, 10));
  }
  for (let i = 0; i < nSpider; i++) {
    const spot = spiderSpots[spiderSpots.length - 1 - i];
    if (!spot) break;
    const e = blankEnemy("spider", (spot.tx + 0.5) * TILE, (spot.ty + 0.5) * TILE, 9);
    const north = tileSolid(tiles[(spot.ty - 1) * COLS + spot.tx]);
    const south = tileSolid(tiles[(spot.ty + 1) * COLS + spot.tx]);
    const sp = 54;
    if (north || south) e.vx = rng() < 0.5 ? -sp : sp;
    else e.vy = rng() < 0.5 ? -sp : sp;
    enemies.push(e);
  }
  for (let i = 0; i < nSun; i++) {
    const spot = roomy[roomy.length - 1 - i];
    if (!spot) break;
    const e = blankEnemy("sun", (spot.tx + 0.5) * TILE, (spot.ty + 0.5) * TILE, 22);
    const ang = rng() * Math.PI * 2;
    const sp = 32 + state.floor * 2;
    e.vx = Math.cos(ang) * sp;
    e.vy = Math.sin(ang) * sp;
    enemies.push(e);
  }

  state.enemies = enemies;
  state.particles = [];
  state.floats = [];
  state.camReady = false;
  state.intro = 1.5;
  state.status = "play";
  state.death = "";
  state.floorBonus = 0;
}

export function createGame(seed: number): GameState {
  const state: GameState = {
    seed,
    floor: 1,
    cols: COLS,
    rows: ROWS,
    tiles: new Uint8Array(COLS * ROWS),
    quota: 8,
    eaten: 0,
    score: 0,
    player: {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      r: PLAYER_R,
      facing: DOWN,
      anim: 0,
      hp: 70,
      maxHp: 100,
      iframe: 0,
      flash: 0,
      spawnGrace: 0,
      slow: 0,
      chewing: false,
      chewX: 0,
      chewY: 0,
      chewT: 0,
      chewSfx: 0,
      knockT: 0,
      knockX: 0,
      knockY: 0,
      sunTick: 0,
      hintCool: 0,
    },
    enemies: [],
    particles: [],
    floats: [],
    events: [],
    shake: 0,
    hitStop: 0,
    time: 0,
    intro: 0,
    status: "play",
    death: "",
    floorBonus: 0,
    camX: 0,
    camY: 0,
    camReady: false,
    clinkCool: 0,
  };
  buildLevel(state);
  return state;
}

export function advance(state: GameState) {
  state.floor += 1;
  buildLevel(state);
}

export function updateCamera(state: GameState, viewW: number, viewH: number, dt: number) {
  const mapW = state.cols * TILE;
  const mapH = state.rows * TILE;
  const targetX = mapW <= viewW ? mapW / 2 : clamp(state.player.x, viewW / 2, mapW - viewW / 2);
  const targetY = mapH <= viewH ? mapH / 2 : clamp(state.player.y, viewH / 2, mapH - viewH / 2);
  if (!state.camReady) {
    state.camX = targetX;
    state.camY = targetY;
    state.camReady = true;
    return;
  }
  const k = 1 - Math.exp(-10 * dt);
  state.camX += (targetX - state.camX) * k;
  state.camY += (targetY - state.camY) * k;
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

export function step(state: GameState, input: Input, dt: number) {
  state.events.length = 0;
  state.time += dt;
  if (state.intro > 0) state.intro -= dt;
  const p = state.player;
  if (p.iframe > 0) p.iframe -= dt;
  if (p.flash > 0) p.flash -= dt;
  if (p.spawnGrace > 0) p.spawnGrace -= dt;
  if (p.slow > 0) p.slow -= dt;
  if (p.knockT > 0) p.knockT -= dt;
  if (p.hintCool > 0) p.hintCool -= dt;
  if (state.clinkCool > 0) state.clinkCool -= dt;
  tickBits(state, dt);
  if (state.status !== "play") {
    p.vx = 0;
    p.vy = 0;
    return;
  }

  const rawX = Math.sign(input.x);
  const rawY = Math.sign(input.y);
  const face = axis(rawX, rawY);
  if (face.x < 0) p.facing = LEFT;
  else if (face.x > 0) p.facing = RIGHT;
  else if (face.y < 0) p.facing = UP;
  else if (face.y > 0) p.facing = DOWN;

  const chewing = updateChew(state, rawX, rawY, dt);
  let ix = input.x;
  let iy = input.y;
  const len = Math.hypot(ix, iy);
  if (len > 0) {
    ix /= len;
    iy /= len;
  }
  let speed = PLAYER_SPEED * (p.slow > 0 ? 0.55 : 1);
  if (chewing) speed = 0;
  let dx = ix * speed * dt;
  let dy = iy * speed * dt;
  if (p.knockT > 0) {
    dx = p.knockX * dt;
    dy = p.knockY * dt;
  }
  const ox = p.x;
  const oy = p.y;
  const moved = moveCircle(state, p.x, p.y, p.r, dx, dy);
  p.x = moved.x;
  p.y = moved.y;
  p.vx = (p.x - ox) / dt;
  p.vy = (p.y - oy) / dt;
  if (!chewing && Math.hypot(p.vx, p.vy) > 10) p.anim += dt * 9;

  if (!chewing && p.knockT <= 0 && (moved.hitX || moved.hitY) && state.clinkCool <= 0 && (face.x || face.y)) {
    const tx = Math.floor((p.x + face.x * (p.r + 4)) / TILE);
    const ty = Math.floor((p.y + face.y * (p.r + 4)) / TILE);
    if (getTile(state, tx, ty) === T.REBAR) {
      state.events.push("clink");
      state.clinkCool = 0.28;
      state.shake = Math.min(1, state.shake + 0.12);
    }
  }

  for (const enemy of state.enemies) {
    if (state.status !== "play") break;
    if (enemy.kind === "heckler") updateHeckler(state, enemy, dt);
    else if (enemy.kind === "potato") updateBouncer(state, enemy, dt, "potato");
    else if (enemy.kind === "sun") updateBouncer(state, enemy, dt, "sun");
    else updateSpider(state, enemy, dt);
  }

  if (state.status !== "play") return;

  const tx = Math.floor(p.x / TILE);
  const ty = Math.floor(p.y / TILE);
  let burn = getTile(state, tx, ty) === T.SUN;
  if (!burn) {
    for (const enemy of state.enemies) {
      if (enemy.kind !== "sun") continue;
      if (Math.hypot(enemy.x - p.x, enemy.y - p.y) < p.r + enemy.r) {
        burn = true;
        break;
      }
    }
  }
  if (burn) {
    p.sunTick -= dt;
    if (p.sunTick <= 0) {
      hurt(state, 4, "sun", false);
      p.sunTick = 0.42;
    }
  } else p.sunTick = Math.min(p.sunTick, 0.15);

  if (state.status !== "play") return;
  if (getTile(state, tx, ty) === T.HATCH) {
    if (state.eaten >= state.quota) {
      state.floorBonus = 40 * state.floor;
      state.score += state.floorBonus;
      state.status = "clear";
      state.events.push("hatch");
    } else if (p.hintCool <= 0) {
      pushFloat(state, p.x, p.y - 20, `${state.quota - state.eaten} MORE`, "info");
      p.hintCool = 1.15;
    }
  }
}
