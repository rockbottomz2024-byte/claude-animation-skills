// T-80BVM column, press pass — Satellite Briefing, 10 s.
// Ground: Copernicus Sentinel-2 L2A, 17 Aug 2023, Patriot Park (Kubinka). The column and the press line are
// analyst marks (an illustrative track), never drawn as if photographed. render(t) is a pure function of t.
import { clamp, lerp, seg, ss, eio, eo, back } from '/core/lib.js';
import { Engine, makeCamera, project } from './engine.js';
import { C, text, hair, brackets, tick, readout, beginTexts, endTexts } from './overlay.js';

const W = 1920, H = 1080, DUR = 10;
const DBG = new URLSearchParams(location.search).has('dbg');
const gl = new Engine(document.getElementById('gl'));
const cv = document.getElementById('ov'), ctx = cv.getContext('2d');
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('image ' + src)); i.src = src; });

// ------------------------------------------------------------------ the ground: road, press line, column
const KM_LAT = 111.32, KM_LON = 111.32 * Math.cos(55.563 * Math.PI / 180);
const PX = (x, y) => [36.756 + x * 0.12 / 1400, 55.599 - y * 0.068 / 1403];   // detail-plate pixel -> lon/lat
const ROAD = [PX(370, 740), PX(450, 750), PX(550, 766), PX(650, 781), PX(750, 791), PX(830, 800)];            // the avenue, traced on the 10 m plate
const SEGS = []; { let acc = 0; for (let i = 0; i < ROAD.length - 1; i++) { const a = ROAD[i], b = ROAD[i + 1];
  const L = Math.hypot((b[0] - a[0]) * KM_LON, (b[1] - a[1]) * KM_LAT) * 1000; SEGS.push({ a, b, L, s0: acc }); acc += L; } }
function at(s, n = 0) {   // [lon, lat] at s m along the road, n m to its left (north side)
  let g = SEGS[0]; for (const q of SEGS) if (s >= q.s0) g = q;
  const u = (s - g.s0) / g.L, ex = (g.b[0] - g.a[0]) * KM_LON * 1000 / g.L, ey = (g.b[1] - g.a[1]) * KM_LAT * 1000 / g.L;   // unit along, metres
  return [g.a[0] + (g.b[0] - g.a[0]) * u + (-ey * n) / (KM_LON * 1000), g.a[1] + (g.b[1] - g.a[1]) * u + (ex * n) / (KM_LAT * 1000)];
}
const SP = SEGS[3].s0;                       // press line centre, m along the road
const PRESS = [-48, -30, -14, 4, 22, 40].map((o, i) => ({ s: SP + o, n: 34 + (i % 2) * 7 }));
const N_TANKS = 6, GAP = 45, V = 83.3;           // m, m/s on screen (30 km/h at ×10)
const T_COL = 2.35, S0 = SP - 262;               // lead tank position at T_COL
const tankS = (i, t) => S0 - i * GAP + V * Math.max(0, t - T_COL);
const passT = i => T_COL + (SP - (S0 - i * GAP)) / V;   // when tank i crosses the press line centre

// ------------------------------------------------------------------ timeline
const T = { dive: 0.0, land: 2.6, lock0: 1.75, lock1: 2.45, colIn: 2.35, end: DUR };
// flashes: every pass sets off a few cameras along the line, seeded
function rnd(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
const FLASH = [];
for (let i = 0; i < N_TANKS; i++) for (let k = 0; k < 4; k++) {
  const j = Math.floor(rnd(i * 10 + k) * PRESS.length);
  FLASH.push({ t: passT(i) - 0.35 + rnd(i * 10 + k + 5) * 0.7, p: PRESS[j], r: 0.8 + rnd(i * 7 + k) * 0.5 });
}
FLASH.sort((a, b) => a.t - b.t);

// events for the mix
window.EV = [
  { t: 0.05, type: 'scan' },
  { t: T.lock0 + 0.25, type: 'lock' },
  { t: T.colIn, type: 'turbine' },
  ...Array.from({ length: N_TANKS }, (_, i) => ({ t: passT(i), type: 'count', n: i + 1 })),
  ...FLASH.map(f => ({ t: f.t, type: 'shutter', pan: 0 })),
  { t: passT(N_TANKS - 1), type: 'land' },
];
window.DUR = DUR;

// ------------------------------------------------------------------ camera
const PC = at(SP, 0);
const KEYS = [
  { t: 0, ll: [PC[0] - 0.004, PC[1] - 0.012], d: 22, tilt: 38, hd: 40, sx: 0, sy: 40 },
  { t: T.land, ll: [PC[0] + 0.0006, PC[1] + 0.0004], d: 1.45, tilt: 0, hd: 6.5, sx: -260, sy: 30, e: 'dive' },
  { t: DUR, ll: [PC[0] + 0.0012, PC[1] + 0.0002], d: 1.18, tilt: 0, hd: 7.6, sx: -260, sy: 30, e: 'lin' },
];
const EASE = { dive: u => eio(u) * 0.75 + (1 - Math.pow(1 - u, 2)) * 0.25, lin: u => u };
function camAt(t) {
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const u = EASE[b.e](seg(t, a.t, b.t));
  const d = Math.exp(lerp(Math.log(a.d), Math.log(b.d), u));
  const k = b.e === 'dive' ? clamp((1 / d - 1 / a.d) / (1 / b.d - 1 / a.d)) : u;   // pan in step with the scale
  const tu = ss(seg(t, 0.4, T.land));
  return makeCamera({ lon: lerp(a.ll[0], b.ll[0], k), lat: lerp(a.ll[1], b.ll[1], k), d, tilt: lerp(a.tilt, b.tilt, b.e === 'dive' ? tu : u), heading: lerp(a.hd, b.hd, b.e === 'dive' ? tu : u), sx: lerp(a.sx, b.sx, k), sy: lerp(a.sy, b.sy, k), fov: 30 }, W, H);
}

// ------------------------------------------------------------------ drawing helpers
const P = (cam, ll) => project(cam, ll[1], ll[0]);
function mPerPx(cam) { return cam.alt * 1000 / cam.F; }

function tankMark(cam, s, t, a, lead) {
  const [x, y] = P(cam, at(s, 0));
  const r = 15 / 1;
  brackets(ctx, x - r - 4, y - r + 2, x + r + 4, y + r - 2, { len: 9, w: lead ? 1.8 : 1.4, alpha: a });
  // heading tick: a short line ahead of the bracket, along the road
  const [x2, y2] = P(cam, at(s + 14, 0));
  const dx = x2 - x, dy = y2 - y, L = Math.hypot(dx, dy) || 1;
  hair(ctx, () => { ctx.moveTo(x + dx / L * (r + 6), y + dy / L * (r + 6)); ctx.lineTo(x + dx / L * (r + 20), y + dy / L * (r + 20)); }, { w: 1.4, alpha: a });
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill(); ctx.restore();
  return [x, y];
}
function flash(cam, f, t) {
  const u = (t - f.t) / 0.22; if (u < 0 || u > 1) return;
  const [x, y] = P(cam, at(f.p.s, f.p.n));
  const a = Math.pow(1 - u, 1.6), R = 7 + 26 * f.r * eo(Math.min(1, u * 2.5));
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, R);
  g.addColorStop(0, `rgba(255,248,232,${0.95 * a})`); g.addColorStop(0.35, `rgba(255,190,85,${0.45 * a})`); g.addColorStop(1, 'rgba(255,190,85,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill();
  ctx.strokeStyle = `rgba(255,246,230,${0.8 * a})`; ctx.lineWidth = 1.2;
  for (let k = 0; k < 4; k++) { const an = k * Math.PI / 2 + Math.PI / 4; ctx.beginPath(); ctx.moveTo(x + Math.cos(an) * 4, y + Math.sin(an) * 4); ctx.lineTo(x + Math.cos(an) * R * 1.25, y + Math.sin(an) * R * 1.25); ctx.stroke(); }
  ctx.restore();
}
function clock(t) {   // ground time, ×10 from the moment the column enters
  const g = 47 + Math.max(0, t - T.colIn) * 10 + Math.min(t, T.colIn);
  const s = Math.floor(g), m = Math.floor(s / 60);
  return `10:${String(14 + m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// ------------------------------------------------------------------ frame
let READY_IMG = false;
window.render = t => {
  const cam = camAt(t);
  const detA = clamp(1 - (Math.log(cam.alt) - Math.log(5)) / (Math.log(9) - Math.log(5)));
  gl.draw({
    cam, slots: { regA: { tex: 'region', bbox: BB.region, a: 1 }, detA: { tex: 'detail', bbox: BB.detail, a: detA } },
    grey: ss(seg(t, 1.0, 2.5)), shade: 0, expo: 1.02, detail: lerp(0.6, 0.85, seg(t, 1.2, 2.6)), clarity: lerp(0.3, 0.45, seg(t, 1.2, 2.6)),
    contrast: 1.08, dim: 1 - ss(seg(t, 0, 0.35)) * (1 - 0.18 * ss(seg(t, 9.55, 10))),
  });
  ctx.clearRect(0, 0, W, H);
  if (DBG) { for (const p of ROAD) { const q = P(cam, p); ctx.fillStyle = 'red'; ctx.fillRect(q[0] - 3, q[1] - 3, 6, 6); } for (let s = 0; s < 2200; s += 20) { const q = P(cam, at(s)); ctx.fillStyle = 'red'; ctx.fillRect(q[0] - 1, q[1] - 1, 2, 2); } return; }
  beginTexts();
  const mk = ss(seg(t, 1.5, 2.3));                       // the analyst layer comes in as the dive lands

  // road centreline, dashed, drawn on
  if (mk > 0) hair(ctx, () => { const a = P(cam, at(SP - 700, 0)), b = P(cam, at(SP - 700 + 1400 * eio(seg(t, 1.5, 2.6)), 0)); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }, { w: 1.1, alpha: 0.45 * mk, dash: [10, 8] });

  // press line: ticks at each position, a bracket around them that snaps on with overshoot
  const pl = seg(t, T.lock0, T.lock1);
  if (pl > 0) {
    const p0 = P(cam, at(SP - 60, 62)), p1 = P(cam, at(SP + 52, 18));
    const cx = (p0[0] + p1[0]) / 2, cy = (p0[1] + p1[1]) / 2, hw = Math.abs(p1[0] - p0[0]) / 2 + 8, hh = Math.abs(p1[1] - p0[1]) / 2 + 8;
    const k = 1 + (1 - back(pl, 2.2)) * 1.6;
    brackets(ctx, cx - hw * k, cy - hh * k, cx + hw * k, cy + hh * k, { len: 14, w: 1.6, alpha: Math.min(1, pl * 3) });
    PRESS.forEach((p, i) => { const q = P(cam, at(p.s, p.n)); tick(ctx, q[0], q[1], 5, { alpha: ss(seg(t, T.lock0 + 0.25 + i * 0.05, T.lock0 + 0.45 + i * 0.05)) }); });
    // leader up to the label
    const la = ss(seg(t, T.lock1 - 0.1, T.lock1 + 0.3));
    const lx = cx + 40, ly = cy - hh - 96;
    hair(ctx, () => { ctx.moveTo(cx, cy - hh - 4); ctx.lineTo(cx, cy - hh - 4 - 60 * la); ctx.lineTo(cx + 40 * la, ly + 22); }, { w: 1.2, alpha: la });
    text(ctx, 'PRESS LINE', lx + 6, ly + 4, { font: '500 34px BC', track: 2, alpha: la, id: 'press' });
    text(ctx, 'camera positions · 6', lx + 6, ly + 36, { font: '400 24px PM', col: C.inkDim, alpha: la, id: 'press-n' });
  }

  // the column
  const colA = ss(seg(t, T.colIn - 0.1, T.colIn + 0.4));
  let leadXY = null;
  for (let i = 0; i < N_TANKS; i++) {
    const s = tankS(i, t);
    const a = colA * ss(seg(t, T.colIn + i * 0.07, T.colIn + 0.25 + i * 0.07));
    if (a <= 0) continue;
    const xy = tankMark(cam, s, t, a, i === 0);
    if (i === 0) leadXY = xy;
    // track trail: dashed history behind the last vehicle
    if (i === N_TANKS - 1) hair(ctx, () => { const b = P(cam, at(s - 18, 0)), e = P(cam, at(S0 - (N_TANKS - 1) * GAP - 120, 0)); ctx.moveTo(b[0], b[1]); ctx.lineTo(e[0], e[1]); }, { w: 1, alpha: a * 0.5, dash: [4, 6] });
  }
  if (leadXY && colA > 0) {
    const [x, y] = leadXY, la = ss(seg(t, T.colIn + 0.3, T.colIn + 0.7));
    hair(ctx, () => { ctx.moveTo(x + 6, y + 18); ctx.lineTo(x + 30, y + 70 * la); ctx.lineTo(x + 30 + 30 * la, y + 70 * la); }, { w: 1.2, alpha: la });
    text(ctx, 'T-80BVM COLUMN', x + 68, y + 79, { font: '500 32px BC', track: 1.5, alpha: la, id: 'col' });
    text(ctx, '6 vehicles · 45 m spacing', x + 68, y + 108, { font: '400 22px PM', col: C.inkDim, alpha: la, id: 'col-n' });
  }

  for (const f of FLASH) flash(cam, f, t);

  // the reading: vehicles past the press line
  const ra = ss(seg(t, 2.7, 3.2));
  let n = 0; for (let i = 0; i < N_TANKS; i++) if (t >= passT(i)) n = i + 1;
  const lastPop = n ? t - passT(n - 1) : 9;
  const pop = n ? 1 + 0.12 * Math.exp(-lastPop * 9) : 1;
  ctx.save(); const rx = 1340, ry = 560; ctx.translate(rx, ry); ctx.scale(pop, pop); ctx.translate(-rx, -ry);
  readout(ctx, rx, ry, { label: 'VEHICLES PAST PRESS LINE', value: String(n), unit: '/ 6', note: 'illustrative track · time ×10', alpha: ra, id: 'count', rep: '6', size: 130 });
  ctx.restore();
  // last beat: brackets close around the reading
  const eb = seg(t, passT(N_TANKS - 1) + 0.25, passT(N_TANKS - 1) + 0.7);
  if (eb > 0) { const k = 1 + (1 - back(eb, 2)) * 0.8; brackets(ctx, rx - 36 - 40 * (k - 1), ry - 160 - 30 * (k - 1), rx + 360 + 40 * (k - 1), ry + 84 + 30 * (k - 1), { len: 22, w: 1.6, alpha: Math.min(1, eb * 3), col: C.amber }); }

  // ---- instruments (screen space)
  const ia = ss(seg(t, 0.2, 0.7));
  const alt = cam.alt;
  text(ctx, `ALT ${alt >= 10 ? alt.toFixed(1) : alt.toFixed(2)} KM`, 64, 78, { font: '500 28px PM', alpha: ia, id: 'alt', rep: 'ALT 0.00 KM' });
  text(ctx, '55.563°N  36.824°E  ·  KUBINKA', 64, 114, { font: '400 22px PM', col: C.inkDim, alpha: ia, id: 'pos' });
  text(ctx, `17 AUG 2023  ${clock(t)}`, W - 64, 78, { font: '500 28px PM', align: 'right', alpha: ia, id: 'clock', rep: '17 AUG 2023  10:14:47' });
  text(ctx, t >= T.colIn ? 'TRACK TIME ×10' : 'TRACK TIME ×1', W - 64, 114, { font: '400 22px PM', col: t >= T.colIn ? C.amber : C.inkDim, align: 'right', alpha: ia, id: 'rate' });
  // scale bar: a round length that fits ~240 px
  const mpp = mPerPx(cam), cands = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];
  const L = cands.find(c => c / mpp > 160) || 10000, Lpx = L / mpp;
  hair(ctx, () => { ctx.moveTo(64, 1000); ctx.lineTo(64 + Lpx, 1000); ctx.moveTo(64, 992); ctx.lineTo(64, 1008); ctx.moveTo(64 + Lpx, 992); ctx.lineTo(64 + Lpx, 1008); }, { w: 1.4, alpha: ia });
  text(ctx, L >= 1000 ? `${L / 1000} km` : `${L} m`, 64, 982, { font: '400 22px PM', alpha: ia, id: 'scale', pass: true });
  text(ctx, 'ILLUSTRATIVE TRACK — VEHICLE POSITIONS NOT OBSERVED', W - 64, 1004, { font: '400 20px PM', col: C.inkDim, align: 'right', alpha: ia, id: 'disc' });
  text(ctx, 'Contains modified Copernicus Sentinel data 2023', W - 64, 1036, { font: '400 20px PM', col: C.inkDim, align: 'right', alpha: ia, id: 'credit' });
  const tx = endTexts();
  // scale label changes as it zooms: mark as pass
  window.__TX = tx.map(o => (o.id === 'scale' || o.id === 'alt' || o.id === 'clock') ? { ...o, pass: true } : o);
};
window.TEXTS = t => { window.render(t); return window.__TX; };

const BB = {};
(async () => {
  const meta = await fetch('assets/plates.json').then(r => r.json());
  const w = document.createElement('canvas'); w.width = w.height = 4; const wc = w.getContext('2d'); wc.fillStyle = '#0b100d'; wc.fillRect(0, 0, 4, 4);
  gl.upload('world', w, { mip: false });
  for (const k of ['region', 'detail']) { gl.upload(k, await load(`assets/${k}.jpg`)); BB[k] = meta[k].bbox; }
  await document.fonts.load('300 40px BC'); await document.fonts.load('400 40px BC'); await document.fonts.load('500 40px BC');
  await document.fonts.load('400 20px PM'); await document.fonts.load('500 20px PM');
  window.render(0);
  window.READY = true;
})();
