import { PAL } from "@/game/palette";
import {
  CHEW_TIME,
  DOWN,
  T,
  TILE,
  type Enemy,
  type GameState,
  getTile,
  updateCamera,
} from "@/game/engine";

export interface Sprites {
  cat: HTMLImageElement | null;
  heckler: HTMLImageElement | null;
  potato: HTMLImageElement | null;
  spider: HTMLImageElement | null;
  sun: HTMLImageElement | null;
  cement: HTMLImageElement | null;
  rebar: HTMLImageElement | null;
  hatch: HTMLImageElement | null;
}

export interface ViewInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export function emptySprites(): Sprites {
  return {
    cat: null,
    heckler: null,
    potato: null,
    spider: null,
    sun: null,
    cement: null,
    rebar: null,
    hatch: null,
  };
}

function hash(n: number) {
  n |= 0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

function fillRound(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.fill();
}

function sheetFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cols: number,
  rows: number,
  col: number,
  row: number,
  dx: number,
  dy: number,
  size: number,
) {
  const sw = img.width / cols;
  const sh = img.height / rows;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    img,
    Math.floor(col) * sw,
    Math.floor(row) * sh,
    sw,
    sh,
    Math.round(dx - size / 2),
    Math.round(dy - size / 2),
    size,
    size,
  );
}

function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = "rgba(22, 17, 14, 0.38)";
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function draw(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  dpr: number,
  sim: GameState | null,
  sprites: Sprites,
  time: number,
  dt: number,
  insets: ViewInsets,
  reduce: boolean,
  mode: string,
) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PAL.ink;
  ctx.fillRect(0, 0, cssW, cssH);
  if (!sim || mode === "menu") {
    drawBackdrop(ctx, cssW, cssH, time, sprites);
    return;
  }

  sim.shake = Math.max(0, sim.shake - dt * 1.8);
  const availW = Math.max(1, cssW - insets.left - insets.right);
  const availH = Math.max(1, cssH - insets.top - insets.bottom);
  const tilesX = cssW < 820 ? 8 : 14;
  const tilesY = cssW < 820 ? 10 : 9;
  const zoom = Math.max(
    0.65,
    Math.min(2.5, Math.min(availW / (tilesX * TILE), availH / (tilesY * TILE))),
  );
  const viewW = availW / zoom;
  const viewH = availH / zoom;
  updateCamera(sim, viewW, viewH, dt);
  const mag = reduce ? 0 : sim.shake * 8;
  const ox = Math.sin(time * 48) * mag;
  const oy = Math.cos(time * 37) * mag;
  const wx = (x: number) => insets.left + (x - (sim.camX - viewW / 2)) * zoom + ox;
  const wy = (y: number) => insets.top + (y - (sim.camY - viewH / 2)) * zoom + oy;
  const s = TILE * zoom;

  const x0 = Math.max(0, Math.floor((sim.camX - viewW / 2) / TILE) - 1);
  const y0 = Math.max(0, Math.floor((sim.camY - viewH / 2) / TILE) - 1);
  const x1 = Math.min(sim.cols - 1, Math.ceil((sim.camX + viewW / 2) / TILE) + 1);
  const y1 = Math.min(sim.rows - 1, Math.ceil((sim.camY + viewH / 2) / TILE) + 1);

  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const tile = getTile(sim, tx, ty);
      const x = wx(tx * TILE);
      const y = wy(ty * TILE);
      if (tile === T.REBAR) drawRebar(ctx, sprites, x, y, s, tx, ty);
      else if (tile === T.CEMENT) drawCement(ctx, sprites, x, y, s, tx, ty);
      else {
        drawFloor(ctx, x, y, s, tx, ty);
        if (tile === T.SUN) drawSunTile(ctx, x, y, s, time);
        if (tile === T.HATCH) drawHatch(ctx, sprites, x, y, s, sim.eaten >= sim.quota, time);
      }
    }
  }

  if (sim.player.chewing) {
    const cx = wx((sim.player.chewX + 0.5) * TILE);
    const cy = wy((sim.player.chewY + 0.5) * TILE);
    const p = Math.max(0, Math.min(1, sim.player.chewT / CHEW_TIME));
    ctx.strokeStyle = PAL.orange;
    ctx.lineWidth = Math.max(2, 3 * zoom);
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.28, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.stroke();
  }

  for (const particle of sim.particles) {
    const alpha = Math.max(0, particle.life / particle.max);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = particle.kind === "crumb" ? PAL.cement : PAL.rust;
    const px = wx(particle.x);
    const py = wy(particle.y);
    ctx.fillRect(px, py, Math.max(2, 3 * zoom * alpha), Math.max(2, 3 * zoom * alpha));
  }
  ctx.globalAlpha = 1;

  for (const enemy of sim.enemies) {
    drawEnemy(ctx, sprites, enemy, wx(enemy.x), wy(enemy.y), zoom, time);
  }

  drawCat(ctx, sprites, sim, wx(sim.player.x), wy(sim.player.y), zoom, time);

  ctx.font = "700 12px Outfit, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const enemy of sim.enemies) {
    if (enemy.kind !== "heckler" || enemy.shoutT <= 0 || !enemy.shout) continue;
    const x = wx(enemy.x);
    const y = wy(enemy.y) - 28 * zoom;
    const width = ctx.measureText(enemy.shout).width;
    ctx.fillStyle = PAL.cream;
    fillRound(ctx, x - width / 2 - 7, y - 10, width + 14, 20, 6);
    ctx.fillStyle = PAL.ink;
    ctx.fillText(enemy.shout, x, y);
  }

  for (const floater of sim.floats) {
    const alpha = Math.max(0, floater.life / floater.max);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = floater.tone === "hurt" ? PAL.rust : floater.tone === "heal" ? PAL.orange : PAL.cream;
    ctx.font = "700 15px Outfit, sans-serif";
    ctx.fillText(floater.text, wx(floater.x), wy(floater.y));
  }
  ctx.globalAlpha = 1;

  if (sim.intro > 0) {
    ctx.globalAlpha = Math.min(1, sim.intro);
    ctx.fillStyle = PAL.cream;
    ctx.font = "560 28px Fraunces, Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(`FLOOR ${sim.floor}`, cssW / 2, insets.top + 28);
    ctx.globalAlpha = 1;
  }

  const vignette = ctx.createRadialGradient(
    cssW / 2,
    cssH / 2,
    Math.min(cssW, cssH) * 0.35,
    cssW / 2,
    cssH / 2,
    Math.max(cssW, cssH) * 0.72,
  );
  vignette.addColorStop(0, "rgba(22, 17, 14, 0)");
  vignette.addColorStop(1, "rgba(22, 17, 14, 0.45)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, cssW, cssH);
}

function drawFloor(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, tx: number, ty: number) {
  ctx.fillStyle = hash(tx * 13 + ty * 47) > 0.82 ? PAL.floorAlt : PAL.floor;
  ctx.fillRect(x, y, s + 0.5, s + 0.5);
  ctx.fillStyle = "rgba(243, 234, 223, 0.05)";
  for (let i = 0; i < 3; i++) {
    const n = hash(tx * 100 + ty * 17 + i * 9);
    ctx.fillRect(x + n * s, y + hash(tx + ty * 3 + i) * s, 1.5, 1.5);
  }
}

function drawCement(
  ctx: CanvasRenderingContext2D,
  sprites: Sprites,
  x: number,
  y: number,
  s: number,
  tx: number,
  ty: number,
) {
  if (sprites.cement) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(sprites.cement, x, y, s + 0.5, s + 0.5);
    return;
  }
  ctx.fillStyle = PAL.cementDark;
  ctx.fillRect(x, y, s, s);
  ctx.fillStyle = PAL.cement;
  ctx.fillRect(x + s * 0.08, y + s * 0.08, s * 0.84, s * 0.72);
  const n = hash(tx * 3 + ty * 11);
  ctx.strokeStyle = "rgba(22,17,14,0.35)";
  ctx.beginPath();
  ctx.moveTo(x + s * 0.2, y + s * (0.3 + n * 0.2));
  ctx.lineTo(x + s * 0.75, y + s * (0.45 + n * 0.15));
  ctx.stroke();
}

function drawRebar(
  ctx: CanvasRenderingContext2D,
  sprites: Sprites,
  x: number,
  y: number,
  s: number,
  tx: number,
  ty: number,
) {
  if (sprites.rebar) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(sprites.rebar, x, y, s + 0.5, s + 0.5);
    return;
  }
  ctx.fillStyle = PAL.rebar;
  ctx.fillRect(x, y, s, s);
  ctx.strokeStyle = PAL.rust;
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.beginPath();
  ctx.moveTo(x + s * 0.2, y);
  ctx.lineTo(x + s * 0.2, y + s);
  ctx.moveTo(x + s * 0.7, y);
  ctx.lineTo(x + s * 0.7, y + s);
  ctx.moveTo(x, y + s * 0.35);
  ctx.lineTo(x + s, y + s * 0.35);
  ctx.moveTo(x, y + s * 0.75);
  ctx.lineTo(x + s, y + s * 0.75);
  ctx.stroke();
  void tx;
  void ty;
}

function drawSunTile(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, time: number) {
  const alpha = 0.38 + Math.sin(time * 3 + x) * 0.08;
  const g = ctx.createRadialGradient(x + s / 2, y + s / 2, s * 0.05, x + s / 2, y + s / 2, s * 0.7);
  g.addColorStop(0, `rgba(240, 193, 74, ${alpha + 0.25})`);
  g.addColorStop(1, `rgba(240, 193, 74, ${alpha * 0.2})`);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, s, s);
}

function drawHatch(
  ctx: CanvasRenderingContext2D,
  sprites: Sprites,
  x: number,
  y: number,
  s: number,
  open: boolean,
  time: number,
) {
  if (sprites.hatch) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(sprites.hatch, x, y, s + 0.5, s + 0.5);
  } else {
    ctx.fillStyle = PAL.floorAlt;
    ctx.fillRect(x, y, s, s);
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(x + s * 0.22, y + s * 0.22, s * 0.56, s * 0.56);
    ctx.strokeStyle = PAL.orange;
    ctx.strokeRect(x + s * 0.16, y + s * 0.16, s * 0.68, s * 0.68);
  }
  if (open) {
    ctx.globalAlpha = 0.35 + Math.sin(time * 5) * 0.2;
    ctx.strokeStyle = PAL.orange;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 2, y + 2, s - 4, s - 4);
    ctx.globalAlpha = 1;
  } else {
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(x, y + s * 0.42, s, s * 0.16);
    ctx.globalAlpha = 1;
  }
}

function drawEnemy(
  ctx: CanvasRenderingContext2D,
  sprites: Sprites,
  enemy: Enemy,
  x: number,
  y: number,
  zoom: number,
  time: number,
) {
  const frame = Math.floor(enemy.anim) % 4;
  const col = frame % 2;
  const row = Math.floor(frame / 2);
  if (enemy.kind === "sun") {
    const size = 52 * zoom;
    const g = ctx.createRadialGradient(x, y, 2, x, y, size * 0.55);
    g.addColorStop(0, "rgba(240, 193, 74, 0.85)");
    g.addColorStop(1, "rgba(240, 193, 74, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.55, 0, Math.PI * 2);
    ctx.fill();
    if (sprites.sun) {
      ctx.globalCompositeOperation = "lighter";
      sheetFrame(ctx, sprites.sun, 2, 2, col, row, x, y, size);
      ctx.globalCompositeOperation = "source-over";
    }
    return;
  }
  const size = (enemy.kind === "potato" ? 40 : enemy.kind === "spider" ? 36 : 38) * zoom;
  shadow(ctx, x, y + size * 0.28, size * 0.28, size * 0.1);
  const img =
    enemy.kind === "potato" ? sprites.potato : enemy.kind === "spider" ? sprites.spider : sprites.heckler;
  if (img) {
    const bob = enemy.kind === "spider" && enemy.mode === "lunge" ? Math.sin(time * 30) * 2 : 0;
    sheetFrame(ctx, img, 2, 2, col, row, x, y + bob, size);
    return;
  }
  if (enemy.kind === "potato") {
    ctx.fillStyle = PAL.potato;
    ctx.beginPath();
    ctx.ellipse(x, y, size * 0.32, size * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(x - 6, y - 2, 3, 3);
    ctx.fillRect(x + 3, y - 2, 3, 3);
  } else if (enemy.kind === "spider") {
    ctx.strokeStyle = PAL.ink;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * size * 0.4, y + Math.sin(a) * size * 0.28);
    }
    ctx.stroke();
    ctx.fillStyle = PAL.ink;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.rust;
    ctx.fillRect(x - 2, y - 2, 4, 4);
  } else {
    ctx.fillStyle = PAL.rust;
    ctx.fillRect(x - size * 0.16, y - size * 0.22, size * 0.32, size * 0.28);
    ctx.fillStyle = PAL.cream;
    ctx.fillRect(x - size * 0.08, y - size * 0.08, size * 0.16, size * 0.12);
  }
}

function drawCat(
  ctx: CanvasRenderingContext2D,
  sprites: Sprites,
  sim: GameState,
  x: number,
  y: number,
  zoom: number,
  time: number,
) {
  const p = sim.player;
  if (p.flash > 0 && Math.floor(time * 24) % 2 === 0) return;
  const size = 38 * zoom;
  shadow(ctx, x, y + size * 0.32, size * 0.26, size * 0.09);
  const col = p.chewing ? (Math.floor(time * 14) % 2 === 0 ? 1 : 0) : Math.floor(p.anim) % 4;
  const row = p.facing;
  ctx.save();
  ctx.translate(x, y);
  if (p.chewing) {
    const sq = 1 + Math.sin(time * 28) * 0.07;
    ctx.scale(sq, 1 / sq);
  }
  if (sprites.cat) {
    sheetFrame(ctx, sprites.cat, 4, 4, col, row === DOWN ? 0 : row, 0, 0, size);
  } else {
    ctx.fillStyle = PAL.orange;
    ctx.beginPath();
    ctx.ellipse(0, 2, size * 0.22, size * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-size * 0.12, -size * 0.16, size * 0.08, 0, Math.PI * 2);
    ctx.arc(size * 0.12, -size * 0.16, size * 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.cream;
    ctx.beginPath();
    ctx.ellipse(0, 4, size * 0.1, size * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(-4, 0, 2, 2);
    ctx.fillRect(2, 0, 2, 2);
  }
  ctx.restore();
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  time: number,
  sprites: Sprites,
) {
  const s = 72;
  const shift = (time * 12) % s;
  for (let y = -s; y < cssH + s; y += s) {
    for (let x = -s; x < cssW + s; x += s) {
      if (sprites.cement && ((x / s + y / s) | 0) % 3 !== 0) {
        ctx.globalAlpha = 0.22;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(sprites.cement, x - shift, y, s, s);
      } else if (sprites.rebar) {
        ctx.globalAlpha = 0.28;
        ctx.drawImage(sprites.rebar, x - shift, y, s, s);
      }
    }
  }
  ctx.globalAlpha = 1;
  if (sprites.cat) {
    const bob = Math.sin(time * 2.2) * 8;
    sheetFrame(ctx, sprites.cat, 4, 4, Math.floor(time * 6) % 4, 0, cssW * 0.28, cssH * 0.62 + bob, 120);
  }
}
