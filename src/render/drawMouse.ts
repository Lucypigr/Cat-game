import type { Mouse } from '../mouse/mouse';
import type { Palette } from './palette';

/**
 * Layered top-down mouse, drawn procedurally so the body can bend, stretch and breathe.
 * Order: shadow → tail → feet → body → ears → eyes/nose → whiskers.
 */

/** Half-width profile of the body (fraction of body length) from nose (s=0) to rump (s=1). */
const PROFILE: readonly [number, number][] = [
  [0.0, 0.0],
  [0.02, 0.022],
  [0.06, 0.045],
  [0.11, 0.07],
  [0.17, 0.094],
  [0.235, 0.112],
  [0.29, 0.118],
  [0.345, 0.115],
  [0.43, 0.145],
  [0.54, 0.18],
  [0.67, 0.198],
  [0.79, 0.194],
  [0.88, 0.168],
  [0.945, 0.12],
  [0.985, 0.058],
  [1.0, 0.0],
];
const NECK_S = 0.33;
const LIGHT = { x: -0.45, y: -0.75 }; // light from top-left of the screen

interface Pose {
  L: number;
  stretch: number;
  widthMul: number;
  bend: number;
  headYaw: number;
}

function spine(p: Pose, s: number): [number, number] {
  const L = p.L;
  const x = (0.5 - s) * L * p.stretch;
  const y = (p.bend * 1.3 * x * x) / L;
  if (s >= NECK_S) return [x, y];
  // Head rotates around the neck.
  const nx = (0.5 - NECK_S) * L * p.stretch;
  const ny = (p.bend * 1.3 * nx * nx) / L;
  const c = Math.cos(p.headYaw);
  const sn = Math.sin(p.headYaw);
  const dx = x - nx;
  const dy = y - ny;
  return [nx + dx * c - dy * sn, ny + dx * sn + dy * c];
}

function outline(p: Pose): { left: [number, number][]; right: [number, number][] } {
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i < PROFILE.length; i++) {
    const [s, hw0] = PROFILE[i];
    const [x, y] = spine(p, s);
    const [xa, ya] = spine(p, Math.max(0, s - 0.02));
    const [xb, yb] = spine(p, Math.min(1, s + 0.02));
    let tx = xa - xb;
    let ty = ya - yb;
    const n = Math.hypot(tx, ty) || 1;
    tx /= n;
    ty /= n;
    const hw = hw0 * p.L * p.widthMul;
    left.push([x - ty * hw, y + tx * hw]);
    right.push([x + ty * hw, y - tx * hw]);
  }
  return { left, right };
}

function bodyPath(ctx: CanvasRenderingContext2D, p: Pose) {
  const { left, right } = outline(p);
  // Closed loop: nose → left flank → rump → right flank → nose.
  const pts = [...left, ...right.slice(1, -1).reverse()];
  const n = pts.length;
  ctx.beginPath();
  const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[n - 1], pts[0]);
  ctx.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const m = mid(a, b);
    ctx.quadraticCurveTo(a[0], a[1], m[0], m[1]);
  }
  ctx.closePath();
}

function sideAt(p: Pose, s: number, side: 1 | -1, out = 1): [number, number] {
  const { left, right } = outline(p);
  // find nearest profile index
  let i = 0;
  while (i < PROFILE.length - 1 && PROFILE[i + 1][0] <= s) i++;
  const j = Math.min(PROFILE.length - 1, i + 1);
  const t = PROFILE[j][0] === PROFILE[i][0] ? 0 : (s - PROFILE[i][0]) / (PROFILE[j][0] - PROFILE[i][0]);
  const arr = side === 1 ? left : right;
  const [cx, cy] = spine(p, s);
  const ex = arr[i][0] + (arr[j][0] - arr[i][0]) * t;
  const ey = arr[i][1] + (arr[j][1] - arr[i][1]) * t;
  return [cx + (ex - cx) * out, cy + (ey - cy) * out];
}

export function drawMouse(ctx: CanvasRenderingContext2D, m: Mouse, L: number, pal: Palette, time: number, detail: boolean) {
  if (!m.visible || m.alpha <= 0.01) return;
  const sn = Math.min(1.3, m.speedNorm);
  const gait = m.gait * Math.PI * 2;
  const running = sn > 0.45;

  // Caught: brief settle, then a gentle roll onto its side (no struggle, no injury).
  let roll = 0;
  let squash = 1;
  if (m.state === 'CAUGHT') {
    const t = m.caughtT;
    squash = t < 0.18 ? 1 - 0.07 * Math.sin((t / 0.18) * Math.PI) : 1;
    const k = Math.min(1, Math.max(0, (t - 0.16) / 0.38));
    roll = (1 - Math.cos(k * Math.PI)) * 0.5 * 1.75; // 0 → ~100°, eased
  }
  const side = Math.sin(roll); // 0 = upright, 1 = lying on its side
  const breathe = m.state === 'IDLE' || m.hidden ? 0.018 * Math.sin(time * Math.PI * 2 * 2.4 + m.id) : 0;
  const pose: Pose = {
    L,
    stretch: (1 + 0.045 * sn + (running ? 0.06 * sn * Math.sin(gait * 2) : 0)) * squash,
    widthMul: (1 - 0.06 * sn - (running ? 0.04 * sn * Math.sin(gait * 2) : 0) + breathe) * (1 - 0.3 * side),
    bend: m.bend,
    headYaw: m.headYaw,
  };

  // Running bounds: the body lifts a little each stride (seen from above: shadow drifts, body grows).
  const bob = running ? Math.max(0, Math.sin(gait * 2)) * Math.min(1, sn) : 0;

  ctx.save();
  ctx.globalAlpha = m.alpha;

  // ── shadow (world-space offset, soft ellipse) ──
  const shx = L * 0.045 * (1 + bob * 0.7);
  const shy = L * 0.07 * (1 + bob * 0.7);
  drawSoftEllipse(ctx, m.x + shx, m.y + shy, L * 0.62, L * 0.27, m.heading, pal.shadow, 0.28 * (1 - bob * 0.3));
  drawSoftEllipse(ctx, m.x + shx * 0.3, m.y + shy * 0.3, L * 0.48, L * 0.17, m.heading, pal.shadow, 0.24 * (1 - bob * 0.5));

  // ── tail (world space) ──
  drawTail(ctx, m, L, pal, time, shx, shy);

  ctx.translate(m.x, m.y);
  ctx.rotate(m.heading);
  if (bob > 0) ctx.scale(1 + bob * 0.035, 1 + bob * 0.035);

  // ── feet (peek out from under the body) ──
  if (side < 0.3) drawFeet(ctx, pose, pal, gait, sn, running, Math.abs(m.speed) > 0.5);

  // ── body ──
  bodyPath(ctx, pose);
  const g = ctx.createLinearGradient(0, -L * 0.22, 0, L * 0.22);
  // Rolling shifts the dark back toward one flank and reveals the pale belly on the other.
  const dorsalAt = 0.5 - 0.32 * side;
  g.addColorStop(0, pal.furFlank);
  g.addColorStop(dorsalAt, pal.furDorsal);
  if (side > 0.05) {
    g.addColorStop(Math.min(0.97, dorsalAt + 0.35), pal.furFlank);
    g.addColorStop(1, mix(pal.furFlank, pal.belly, side));
  } else {
    g.addColorStop(1, pal.furFlank);
  }
  ctx.fillStyle = g;
  ctx.fill();
  // Silhouette edge: faint always, strong when fur and floor are close in brightness.
  ctx.save();
  ctx.globalAlpha *= pal.rimAlpha;
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = Math.max(1, L * 0.022);
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();

  // Soft highlight from the room light (fixed in screen space).
  if (detail) {
    const c = Math.cos(-m.heading);
    const s = Math.sin(-m.heading);
    const lx = (LIGHT.x * c - LIGHT.y * s) * L * 0.12;
    const ly = (LIGHT.x * s + LIGHT.y * c) * L * 0.12;
    const hl = ctx.createRadialGradient(lx - L * 0.05, ly, 0, lx - L * 0.05, ly, L * 0.42);
    hl.addColorStop(0, 'rgba(255,255,255,0.16)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hl;
    ctx.fill();
  }

  if (side > 0.3) drawFeetSide(ctx, pose, pal, side);
  drawEars(ctx, pose, pal, m.earTwitch, m.state === 'FREEZE', side);
  drawFace(ctx, pose, pal, m, detail);
  ctx.restore();
}

function drawSoftEllipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot: number,
  rgbaPrefix: string,
  alpha: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `${rgbaPrefix}${alpha})`);
  g.addColorStop(0.6, `${rgbaPrefix}${alpha * 0.55})`);
  g.addColorStop(1, `${rgbaPrefix}0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function tailPoints(m: Mouse, L: number, time: number): [number, number][] {
  const t = m.tail;
  const n = t.length;
  const moving = Math.abs(m.speed) > 0.5;
  const amp = moving ? L * 0.028 * (1 + Math.min(1.2, m.speedNorm)) : L * 0.05;
  const w = moving ? 9 : 2.2;
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = t[Math.max(0, i - 1)];
    const b = t[Math.min(n - 1, i + 1)];
    let nx = -(b.y - a.y);
    let ny = b.x - a.x;
    const d = Math.hypot(nx, ny) || 1;
    nx /= d;
    ny /= d;
    const k = (i / (n - 1)) ** 1.3;
    const off = m.state === 'CAUGHT' ? 0 : Math.sin(i * 0.55 - time * w + m.id * 1.7) * amp * k;
    out.push([t[i].x + nx * off, t[i].y + ny * off]);
  }
  return out;
}

function drawTail(ctx: CanvasRenderingContext2D, m: Mouse, L: number, pal: Palette, time: number, shx: number, shy: number) {
  const pts = tailPoints(m, L, time);
  const n = pts.length;
  const w0 = L * 0.072;
  const w1 = L * 0.013;
  const strip = (dx: number, dy: number) => {
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      let nx = -(b[1] - a[1]);
      let ny = b[0] - a[0];
      const d = Math.hypot(nx, ny) || 1;
      nx /= d;
      ny /= d;
      const w = (w0 + (w1 - w0) * (i / (n - 1))) / 2;
      left.push([pts[i][0] + nx * w + dx, pts[i][1] + ny * w + dy]);
      right.push([pts[i][0] - nx * w + dx, pts[i][1] - ny * w + dy]);
    }
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i < n; i++) ctx.lineTo(left[i][0], left[i][1]);
    const tip = pts[n - 1];
    ctx.quadraticCurveTo(tip[0] + dx + (tip[0] - pts[n - 2][0]) * 0.4, tip[1] + dy + (tip[1] - pts[n - 2][1]) * 0.4, right[n - 1][0], right[n - 1][1]);
    for (let i = n - 2; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
  };
  strip(shx * 0.6, shy * 0.6);
  ctx.fillStyle = `${pal.shadow}0.16)`;
  ctx.fill();
  strip(0, 0);
  ctx.fillStyle = pal.skinDark;
  ctx.fill();
  if (pal.rimAlpha > 0.5) {
    ctx.save();
    ctx.globalAlpha *= pal.rimAlpha * 0.6;
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = Math.max(1, L * 0.012);
    ctx.stroke();
    ctx.restore();
  }
}

function drawFeet(ctx: CanvasRenderingContext2D, p: Pose, pal: Palette, gait: number, sn: number, running: boolean, moving: boolean) {
  const L = p.L;
  const amp = moving ? L * (0.035 + 0.04 * Math.min(1, sn)) : 0;
  ctx.fillStyle = pal.skin;
  const foot = (s: number, side: 1 | -1, phase: number, r: number) => {
    const [x, y] = sideAt(p, s, side, 1.02);
    const off = Math.sin(gait + phase) * amp;
    ctx.beginPath();
    ctx.ellipse(x + off, y + side * L * 0.012, r * 1.35, r, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  // Walk: diagonal pairs alternate. Run: bound (fronts together, hinds together).
  const fl = 0;
  const fr = running ? 0.35 : Math.PI;
  const hl = running ? Math.PI : Math.PI;
  const hr = running ? Math.PI + 0.35 : 0;
  foot(0.34, 1, fl, L * 0.026);
  foot(0.34, -1, fr, L * 0.026);
  foot(0.8, 1, hl, L * 0.034);
  foot(0.8, -1, hr, L * 0.034);
}

function drawFeetSide(ctx: CanvasRenderingContext2D, p: Pose, pal: Palette, side: number) {
  const L = p.L;
  ctx.save();
  ctx.fillStyle = pal.skin;
  ctx.globalAlpha *= Math.min(1, (side - 0.3) / 0.4);
  for (const [s, r, lean] of [
    [0.36, 0.026, 0.02],
    [0.42, 0.024, -0.01],
    [0.74, 0.032, 0.02],
    [0.82, 0.03, -0.015],
  ] as const) {
    const [x, y] = sideAt(p, s, 1, 1.08);
    ctx.beginPath();
    ctx.ellipse(x + lean * L, y + L * 0.02, L * r * 1.3, L * r, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawEars(ctx: CanvasRenderingContext2D, p: Pose, pal: Palette, twitch: number, alert: boolean, roll: number) {
  const L = p.L;
  // Seen from above, mouse ears stand up behind the eyes and cup forward:
  // a thin rounded oval across the head, pale pink visible on the front face.
  for (const sd of [1, -1] as const) {
    const squeeze = sd === 1 ? 1 - 0.55 * roll : 1;
    const [x, y] = sideAt(p, 0.285, sd, 0.78);
    const rot = p.headYaw + sd * ((alert ? -0.2 : 0.05) + twitch * 0.22 * (sd === 1 ? 1 : 0.5));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.translate(0, sd * L * 0.06 * squeeze);
    ctx.beginPath();
    ctx.ellipse(0, 0, L * 0.056, L * 0.088 * squeeze, 0, 0, Math.PI * 2);
    ctx.fillStyle = pal.furFlank;
    ctx.fill();
    ctx.save();
    ctx.globalAlpha *= pal.rimAlpha;
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = Math.max(0.8, L * 0.016);
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(L * 0.014, sd * L * 0.008, L * 0.03, L * 0.064 * squeeze, 0, 0, Math.PI * 2);
    ctx.fillStyle = pal.earInner;
    ctx.fill();
    ctx.restore();
  }
}

function drawFace(ctx: CanvasRenderingContext2D, p: Pose, pal: Palette, m: Mouse, detail: boolean) {
  const L = p.L;
  const sniff = Math.sin(m.sniff) * m.sniffAmt;
  // Eyes: small, glossy, bulging slightly from the sides of the head.
  for (const side of [1, -1] as const) {
    const [x, y] = sideAt(p, 0.15, side, 0.86);
    ctx.beginPath();
    ctx.ellipse(x, y, L * 0.03, L * 0.022, p.headYaw, 0, Math.PI * 2);
    ctx.fillStyle = pal.eye;
    ctx.fill();
    if (detail) {
      ctx.beginPath();
      ctx.arc(x + L * 0.008, y - L * 0.006, L * 0.008, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fill();
    }
  }
  // Nose twitches back and forth while sniffing.
  const [nx, ny] = spine(p, 0.008);
  const c = Math.cos(p.headYaw);
  const s = Math.sin(p.headYaw);
  const nOff = sniff * L * 0.012;
  ctx.beginPath();
  ctx.ellipse(nx + c * nOff, ny + s * nOff, L * 0.024, L * 0.02, p.headYaw, 0, Math.PI * 2);
  ctx.fillStyle = pal.skin;
  ctx.fill();

  // Whiskers.
  ctx.strokeStyle = pal.whisker;
  ctx.lineWidth = Math.max(0.6, L * 0.007);
  ctx.lineCap = 'round';
  const [wx, wy] = spine(p, 0.06);
  ctx.beginPath();
  for (const side of [1, -1] as const) {
    for (let i = 0; i < (detail ? 3 : 2); i++) {
      const base = p.headYaw + side * (1.25 + i * 0.32) + side * sniff * 0.12;
      const len = L * (0.3 - i * 0.04);
      const ex = wx + Math.cos(base) * len;
      const ey = wy + Math.sin(base) * len;
      const cx = wx + Math.cos(base - side * 0.25) * len * 0.5;
      const cy = wy + Math.sin(base - side * 0.25) * len * 0.5;
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
    }
  }
  ctx.stroke();
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh: number) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
