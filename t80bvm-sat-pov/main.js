// T-80BVM press pass, 3D. Shot A (0–5.25 s): a low tracking shot as the column drives past the press line.
// Shot B (5.25–10 s): first person, through a photographer's viewfinder at the rope line as the next tanks pass.
// render(t) is a pure function of t.
import * as THREE from 'three';
import { buildTank } from './tank.js';
import { makePost } from '/core/three/post.js';

const W = 1920, H = 1080, DUR = 10, CUT = 5.45, POP0 = 4.5, LOCK = 4.05;
const Q = new URLSearchParams(location.search);
const LOOK = Q.get('look');   // 'photo' | 'side' | 'top' : a model check, no scene
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ss = t => t * t * (3 - 2 * t);
function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }
function hash2(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(lerp(hash2(xi, zi), hash2(xi + 1, zi), u), lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), v);
}

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('stage').appendChild(renderer.domElement);
const ov = document.getElementById('ov'), ctx = ov.getContext('2d');

const scene = new THREE.Scene();
const SKY = new THREE.Color('#c9cfd0'), HAZE = new THREE.Color('#cdbfa4');
scene.background = SKY;
scene.fog = new THREE.Fog(HAZE, 60, 320);
const camera = new THREE.PerspectiveCamera(35, W / H, .1, 800);
const post = Q.has('nopost') ? null : makePost(renderer, scene, camera, W, H, { ssaa: 1, ao: true, aoRadius: .6, aoThickness: 1.2, aoScale: 1.6, aoAmt: .7 });

// light: a hazy autumn sun from the front left, soft sky fill
const sun = new THREE.DirectionalLight('#fff1dc', 3.0);
sun.position.set(30, 42, 26); sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 180 });
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight('#dfe6ea', '#9a7a55', 1.25));

// ---------------------------------------------------------------- ground: churned sand, berms, the tank lane
function groundH(x, z) {
  const lane = Math.exp(-Math.pow(z / 16, 4));                    // the lane is graded flat
  const press = Math.exp(-Math.pow((z - 10.5) / 4, 2));             // and so is the press area
  const berm = Math.pow(vnoise(x * .045 + 3, z * .06), 2) * 5 + vnoise(x * .2, z * .2) * .5 + vnoise(x * .9, z * .9) * .08;
  const far = Math.max(0, Math.abs(z) - 18) * .05;
  return (berm + far) * (1 - lane) * (1 - press * .9) + vnoise(x * 1.3, z * 1.3) * .06;
}
function sandTex() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); const r = rng(9);
  g.fillStyle = '#b8966f'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 14000; i++) { const a = r() * .12; g.fillStyle = r() < .5 ? `rgba(120,82,50,${a})` : `rgba(215,180,135,${a})`; g.beginPath(); g.ellipse(r() * 1024, r() * 1024, 1 + r() * 10, 1 + r() * 4, r() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(90,62,40,${r() * .25})`; g.fillRect(r() * 1024, r() * 1024, 2, 2); }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(110,120,70,${.15 + r() * .2})`; g.beginPath(); g.ellipse(r() * 1024, r() * 1024, 4 + r() * 20, 2 + r() * 8, r() * 3, 0, 7); g.fill(); }   // tufts of grass
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.repeat.set(40, 40);
  return t;
}
{
  const S = 420, N = 260;
  const g = new THREE.PlaneGeometry(S, S, N, N); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i); p.setY(i, groundH(x, z));
    // track ruts along the lane, darker and wetter; lighter dry crests on the berms
    const rut = Math.max(Math.exp(-Math.pow((Math.abs(z) - 1.42) / .45, 2)), 0) * Math.exp(-Math.pow(z / 3, 2) * .2);
    const k = 1 - .28 * rut + .1 * clamp(groundH(x, z) / 4) - .08 * vnoise(x * .1, z * .1);
    col[i * 3] = k; col[i * 3 + 1] = k * .97; col[i * 3 + 2] = k * .94;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: sandTex(), vertexColors: true, roughness: .95 }));
  m.receiveShadow = true; scene.add(m);
}
// tree line on the horizon (birch/pine forest around the range)
{
  const r = rng(4), geo = new THREE.IcosahedronGeometry(.5, 1), mat = new THREE.MeshStandardMaterial({ color: '#2c3626', roughness: 1, flatShading: true });
  const n = 2200, inst = new THREE.InstancedMesh(geo, mat, n), m4 = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = 120 + r() * 70, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 9 + r() * 9, w = 3.5 + r() * 3;
    m4.compose(new THREE.Vector3(x, groundH(x, z) + h / 2 - 1, z), new THREE.Quaternion(), new THREE.Vector3(w, h, w)); inst.setMatrixAt(i, m4);
  }
  scene.add(inst);
}

// ---------------------------------------------------------------- the press line: rope on posts, photographers
const PRESS_Z = 10.4;
{
  const postM = new THREE.MeshStandardMaterial({ color: '#d8d4c8', roughness: .7 });
  const tc = document.createElement('canvas'); tc.width = 64; tc.height = 4; const tg = tc.getContext('2d');
  for (let i = 0; i < 4; i++) { tg.fillStyle = i % 2 ? '#f2f0ea' : '#c8302a'; tg.fillRect(i * 16, 0, 16, 4); }
  const tt = new THREE.CanvasTexture(tc); tt.wrapS = THREE.RepeatWrapping; tt.colorSpace = THREE.SRGBColorSpace;
  for (let x = -36; x <= 36; x += 3) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.04, .05, 1.1, 8), postM); p.position.set(x, .55, 8.2); p.castShadow = true; scene.add(p);
    if (x < 36) {   // tape between posts, sagging
      const pts = []; for (let k = 0; k <= 8; k++) { const u = k / 8; pts.push(new THREE.Vector3(x + 3 * u, 1.02 - Math.sin(Math.PI * u) * .12, 8.2)); }
      const tm = tt.clone(); tm.needsUpdate = true; tm.repeat.set(3, 1);
      const tape = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, .018, 4), new THREE.MeshStandardMaterial({ map: tm, roughness: .6 }));
      scene.add(tape);
    }
  }
}
const SKIN = ['#e0b896', '#c99a78', '#edc7a8', '#b58466'], COATS = ['#2d3440', '#57503f', '#1f2326', '#6b2f2a', '#3c4a3a', '#7a7a74', '#28384f', '#4a3a2e'];
function person(seed, { cam = true, yaw = 0, lean = 0 } = {}) {
  const r = rng(seed), g = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: COATS[Math.floor(r() * COATS.length)], roughness: .9 });
  const pants = new THREE.MeshStandardMaterial({ color: r() < .5 ? '#22252a' : '#3a3d42', roughness: .9 });
  const skin = new THREE.MeshStandardMaterial({ color: SKIN[Math.floor(r() * SKIN.length)], roughness: .7 });
  const hairc = new THREE.MeshStandardMaterial({ color: r() < .5 ? '#2a211b' : '#5a4632', roughness: .9 });
  const black = new THREE.MeshStandardMaterial({ color: '#141516', roughness: .45, metalness: .3 });
  const h = .95 + r() * .1;
  const add = (geo, mat, pos, rot = [0, 0, 0]) => { const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.set(...rot); m.castShadow = true; g.add(m); return m; };
  for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(.075, .75, 4, 8), pants, [0, .45, s * .11]);
  add(new THREE.CapsuleGeometry(.2, .52, 4, 10), coat, [0, 1.17, 0], [0, 0, lean]).scale.set(.85, 1, 1.15);
  add(new THREE.SphereGeometry(.115, 14, 10), skin, [-.02, 1.62, 0]);
  add(new THREE.SphereGeometry(.12, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), r() < .4 ? coat : hairc, [-.035, 1.64, 0]);
  if (cam) {
    // arms up, camera at the eye, lens pointing at the lane (-z in world: the group is turned with yaw)
    for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(.055, .42, 4, 8), coat, [.05, 1.4, s * .2], [s * .9, 0, .9]);
    add(new THREE.BoxGeometry(.11, .1, .14), black, [.14, 1.6, 0]);
    add(new THREE.CylinderGeometry(.045, .05, .22, 12), black, [.3, 1.6, 0], [0, 0, Math.PI / 2]);
  } else {
    for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(.055, .5, 4, 8), coat, [0, 1.05, s * .25]);
  }
  g.scale.setScalar(h);
  g.rotation.y = yaw;
  return g;
}
// facing the lane: the person's +X looks towards -Z in world when yaw = +90°
const PEOPLE = [];
{
  const r = rng(21);
  const spots = [-13.5, -11.2, -9.8, -7.1, -5.6, -3.3, -1.9, -.6, 1.8, 3.4, 5.2, 7.9, 9.4, 11.6, 13.9, 16.5, -16.2];
  spots.filter(x => Math.abs(x - .45) > 2.4).forEach((x, i) => {
    const p = person(100 + i, { cam: r() < .8, yaw: Math.PI / 2 + (r() - .5) * .5, lean: (r() - .5) * .1 });
    const z = PRESS_Z + (r() - .5) * 1.4 + (i % 3 === 0 ? 1.2 : 0);
    p.position.set(x, groundH(x, z), z); scene.add(p); PEOPLE.push(p);
  });
}
// the neighbour at our left shoulder in the POV shot
const NB = person(77, { cam: true, yaw: Math.PI / 2 + .25 }); NB.position.set(-1.5, 0, 10.15); scene.add(NB);

// ---------------------------------------------------------------- the column
const V = 6.0, GAP = 30;   // m/s (about 22 km/h), spacing
const TANKS = [0, 1, 2].map(i => { const tk = buildTank(i + 1); scene.add(tk.group); return tk; });
const tankX = (i, t) => -14 - GAP * i + V * t;
function placeTanks(t) {
  TANKS.forEach((tk, i) => {
    const x = tankX(i, t), z = Math.sin(x * .05 + i) * .25;
    tk.group.position.set(x, groundH(x, z) + .0, z);
    tk.group.rotation.set(Math.sin(t * 7.3 + i) * .006, Math.cos(x * .05 + i) * .0125, Math.sin(t * 5.1 + i * 2) * .008 - .004);
    tk.turret.rotation.y = Math.sin(t * .3 + i) * .03;
    tk.update(x + 14 + GAP * i);
  });
}

// ---------------------------------------------------------------- dust: particles thrown up behind the tracks (pure function of t)
const DUST_RATE = 26, DUST_LIFE = 3.2, NMAX = 3 * 2 * Math.ceil(DUST_RATE * DUST_LIFE) + 8;
const dGeo = new THREE.BufferGeometry();
const dPos = new Float32Array(NMAX * 3), dSize = new Float32Array(NMAX), dAlpha = new Float32Array(NMAX);
dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3)); dGeo.setAttribute('size', new THREE.BufferAttribute(dSize, 1)); dGeo.setAttribute('alpha', new THREE.BufferAttribute(dAlpha, 1));
const dMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: true,
  uniforms: { uScale: { value: H / (2 * Math.tan(THREE.MathUtils.degToRad(35) / 2)) }, uColor: { value: new THREE.Color('#c2a07a') }, fogColor: { value: HAZE }, fogNear: { value: 60 }, fogFar: { value: 320 } },
  vertexShader: `attribute float size; attribute float alpha; varying float vA; varying float vD; uniform float uScale;
    void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vA = alpha; vD = -mv.z; gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying float vA; varying float vD; uniform vec3 uColor; uniform vec3 fogColor; uniform float fogNear, fogFar;
    void main(){ vec2 q = gl_PointCoord - .5; float r = dot(q, q) * 4.; float a = vA * smoothstep(1., .15, r);
      float f = smoothstep(fogNear, fogFar, vD); gl_FragColor = vec4(mix(uColor, fogColor, f), a); }`,
});
const dust = new THREE.Points(dGeo, dMat); dust.frustumCulled = false; scene.add(dust);
function updateDust(t) {
  let n = 0;
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const k1 = Math.floor(t * DUST_RATE), k0 = Math.max(0, Math.ceil((t - DUST_LIFE) * DUST_RATE));
    for (let k = k0; k <= k1 && n < NMAX; k++) {
      const te = k / DUST_RATE, a = t - te; if (a < 0) continue;
      const h1 = hash2(k * 1.7 + i * 31, s * 13), h2 = hash2(k * 3.1, i * 7 + s), h3 = hash2(k * .37 + s, i * 2.9);
      const ex = tankX(i, te) - 3.1 + h1 * .6, ez = s * 1.45 + Math.sin(ex * .05 + i) * .25;
      const x = ex + (h2 - .5) * 1.2 * a - .4 * a, y = .25 + (.5 + h3 * .7) * a - .08 * a * a, z = ez + s * (.35 + h1 * .5) * a + .7 * a;   // breeze towards the press
      dPos[n * 3] = x; dPos[n * 3 + 1] = Math.max(.1, y); dPos[n * 3 + 2] = z;
      dSize[n] = .8 + 3.4 * Math.sqrt(a / DUST_LIFE) + h2;
      dAlpha[n] = .30 * Math.min(1, a / .15) * Math.pow(1 - a / DUST_LIFE, 1.5);
      n++;
    }
  }
  for (let j = n; j < NMAX; j++) dAlpha[j] = 0;
  dGeo.attributes.position.needsUpdate = dGeo.attributes.size.needsUpdate = dGeo.attributes.alpha.needsUpdate = true;
  dGeo.setDrawRange(0, NMAX);
}

// ---------------------------------------------------------------- shots
const POV = new THREE.Vector3(.45, 1.62, 10.6);
const BURST = [6.62, 6.74, 6.86, 6.98, 7.1, 7.22, 7.34, 7.46, 8.4, 8.52, 8.64];   // shutter, continuous mode
const camB = new THREE.PerspectiveCamera(30, W / H, .1, 800);
const FOG = scene.fog;
const satCX = t => lerp(-12, 5, ss(seg(t, 0, CUT)) * .7 + seg(t, 0, CUT) * .3);
function shotSat(t, cam) {
  // straight down from high up with a long lens: a near-orthographic, satellite-like view; north (−z) is up
  cam.fov = lerp(6.4, 3.6, ss(seg(t, 0, CUT)));
  cam.near = 400; cam.far = 900; cam.up.set(0, 0, -1);
  const cx = satCX(t), cz = 4.2;
  cam.position.set(cx + 22, 650, cz + 30);   // a few degrees off nadir, like a real pass
  cam.lookAt(cx, 0, cz);
  sun.target.position.set(cx, 0, 4); sun.position.set(cx + 28, 42, 26);
}
function handheld(t, amt) {
  return [amt * (Math.sin(t * 1.7) * .6 + Math.sin(t * 4.3 + 1) * .25 + Math.sin(t * 11.1) * .06), amt * (Math.sin(t * 1.3 + 2) * .5 + Math.sin(t * 5.7) * .2)];
}
function shotB(t, camera) {
  const tk = tankX(1, t), lag = tankX(1, t - .35);
  camera.fov = 30; camera.near = .1; camera.far = 800; camera.up.set(0, 1, 0);
  camera.position.copy(POV).add(new THREE.Vector3(0, Math.sin(t * 1.1) * .01, 0));
  const aim = new THREE.Vector3(lerp(lag, tk, .4) + 1.2, 1.25, 0);
  camera.lookAt(aim);
  const [hx, hy] = handheld(t, .011);
  camera.rotateY(hx); camera.rotateX(hy);
  // a jolt of the shutter in burst
  let j = 0; for (const b of BURST) if (t >= b && t < b + .05) j = 1;
  camera.rotateX(j * .0015);
  sun.target.position.set(tk, 0, 4); sun.position.set(tk + 28, 42, 26);
}

// ---------------------------------------------------------------- viewfinder overlay (shot B)
const FONT = '"PM", "IBM Plex Mono", monospace';
function viewfinder(t) {
  ctx.clearRect(0, 0, W, H);
  if (t < CUT) { satHUD(t); return; }
  // the viewfinder: a dark surround, the frame, AF points, the info strip
  const fx = 150, fy = 80, fw = W - 300, fh = H - 240;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.92)';
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.roundRect(fx, fy, fw, fh, 18); ctx.fill('evenodd');
  ctx.restore();
  const g = ctx.createRadialGradient(W / 2, fy + fh / 2, fh * .35, W / 2, fy + fh / 2, fw * .62);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = g; ctx.fillRect(fx, fy, fw, fh);
  // AF area and the tracking box, which follows the tank's turret on screen
  ctx.strokeStyle = 'rgba(235,240,235,.55)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { const x = W / 2 - 480 + i * 120, y = fy + fh / 2 - 240 + j * 120; ctx.strokeRect(x - 7, y - 5, 14, 10); }
  const p = new THREE.Vector3(tankX(1, t) - .3, 2.0, 0).project(camera);
  const px = (p.x * .5 + .5) * W, py = (-p.y * .5 + .5) * H;
  if (px > fx + 40 && px < fx + fw - 40) {
    ctx.strokeStyle = '#8fe07a'; ctx.lineWidth = 2.5; const bw = 150, bh = 110, L = 26;
    ctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const cx = px + sx * bw / 2, cy = py + sy * bh / 2; ctx.moveTo(cx, cy - sy * L); ctx.lineTo(cx, cy); ctx.lineTo(cx - sx * L, cy); }
    ctx.stroke();
  }
  // info strip under the frame
  let shots = 0; for (const b of BURST) if (t >= b) shots++;
  const y = H - 100;
  ctx.font = `500 34px ${FONT}`; ctx.fillStyle = '#e8ece6';
  ctx.fillText('1/1600', fx + 20, y); ctx.fillText('F5.6', fx + 200, y); ctx.fillText('ISO 400', fx + 330, y);
  ctx.fillText('[+0.3]', fx + 520, y);
  ctx.fillStyle = '#8fe07a'; ctx.fillText('AF-C ●', fx + 720, y);
  ctx.fillStyle = '#e8ece6'; ctx.textAlign = 'right'; ctx.fillText(`[${String(1284 - shots).padStart(4, '0')}]`, fx + fw - 20, y); ctx.textAlign = 'left';
  ctx.font = `400 22px ${FONT}`; ctx.fillStyle = 'rgba(232,236,230,.6)'; ctx.fillText('PRESS · RANGE DAY', fx + 20, y + 40);
  // shutter: the mirror/curtain blacks out the finder for a moment
  for (const b of BURST) { const u = (t - b) / .042; if (u >= 0 && u < 1) { ctx.fillStyle = `rgba(0,0,0,${.55 * (1 - u)})`; ctx.fillRect(fx, fy, fw, fh); } }
  // the cut: a blink in
}

// ---------------------------------------------------------------- satellite HUD (shot 1)
const GRAIN = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); const im = g.createImageData(256, 256); const r = rng(5);
  for (let i = 0; i < im.data.length; i += 4) { const v = 128 + (r() - .5) * 120; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); return c; })();
function scr(cam, x, y, z) { const p = new THREE.Vector3(x, y, z).project(cam); return [(p.x * .5 + .5) * W, (-p.y * .5 + .5) * H]; }
function brk(x0, y0, x1, y1, L, col = 'rgba(245,247,248,.95)', w = 2) {
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = w + 2.5; path(); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w; path(); ctx.stroke();
  function path() { ctx.beginPath(); for (const [sx, sy, cx, cy] of [[1, 1, x0, y0], [-1, 1, x1, y0], [-1, -1, x1, y1], [1, -1, x0, y1]]) { ctx.moveTo(cx, cy + sy * L); ctx.lineTo(cx, cy); ctx.lineTo(cx + sx * L, cy); } }
}
function label(s, x, y, font, col = '#f2f5f6', align = 'left') { ctx.font = font; ctx.textAlign = align; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.strokeText(s, x, y); ctx.fillStyle = col; ctx.fillText(s, x, y); ctx.textAlign = 'left'; }
function satHUD(t) {
  const cam = camera, pop = t >= POP0 ? popRect(t) : null;
  // a satellite's look: a cool haze, grain, a soft vignette
  ctx.fillStyle = 'rgba(190,196,200,.10)'; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = .07; const ox = Math.floor(hash2(t * 24, 1) * 256), oy = Math.floor(hash2(t * 24, 2) * 256);
  for (let x = -ox; x < W; x += 256) for (let y = -oy; y < H; y += 256) ctx.drawImage(GRAIN, x, y);
  ctx.globalAlpha = 1;
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * .45, W / 2, H / 2, W * .65); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.35)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  const a = ss(seg(t, .3, .8)) * (1 - (pop ? pop.open : 0));
  ctx.save(); ctx.globalAlpha = a;
  // the column: a bracket on each tank, a label on the lead
  for (let i = 0; i < 3; i++) {
    const x = tankX(i, t), [cx, cy] = scr(cam, x, 1, 0), [ex] = scr(cam, x + 4.8, 1, 0), hw = (ex - cx), hh = hw * .52;
    if (cx < -200 || cx > W + 200) continue;
    brk(cx - hw, cy - hh, cx + hw, cy + hh, 16, i === 0 ? '#ffffff' : 'rgba(245,247,248,.8)', i === 0 ? 2.2 : 1.6);
    if (i === 0) {
      ctx.strokeStyle = 'rgba(245,247,248,.9)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, cy - hh - 6); ctx.lineTo(cx + 40, cy - hh - 70); ctx.lineTo(cx + 90, cy - hh - 70); ctx.stroke();
      label('T-80BVM COLUMN · 3', cx + 98, cy - hh - 62, '500 30px BC');
      label('6 m/s  ·  30 m spacing', cx + 98, cy - hh - 32, '400 21px PM', 'rgba(242,245,246,.85)');
    }
  }
  // the press line along the rope
  const [p0x, p0y] = scr(cam, -17, 0, 9.0), [p1x, p1y] = scr(cam, 17, 0, 12.6);
  const pa = ss(seg(t, 1.0, 1.4));
  ctx.globalAlpha = a * pa; brk(p0x, p0y, p1x, p1y, 22, 'rgba(255,190,85,.95)', 1.8);
  label('PRESS LINE', p0x + 6, p1y + 36, '500 30px BC', '#ffbe55');
  // lock-on: a reticle closes on one photographer, then the window pops out of it
  const [lx, ly] = scr(cam, POV.x, 0, POV.z);
  const lk = seg(t, LOCK, LOCK + .3);
  if (lk > 0) { const R = lerp(90, 22, back(lk, 1.4)); ctx.globalAlpha = a; brk(lx - R, ly - R, lx + R, ly + R, 10, '#ffbe55', 2.2); label('PRESS CAM 07', lx + R + 10, ly + 8, '500 24px PM', '#ffbe55'); }
  ctx.globalAlpha = a;
  // instruments
  label('SIMULATED SATELLITE VIEW', 64, 74, '500 28px PM'); label('GSD 0.30 m  ·  OFF-NADIR 4.1°  ·  3D RECONSTRUCTION', 64, 108, '400 21px PM', 'rgba(242,245,246,.8)');
  const clk = 8 * 3600 + 14 * 60 + 22 + t; label(`UTC ${String(Math.floor(clk / 3600)).padStart(2, '0')}:${String(Math.floor(clk / 60) % 60).padStart(2, '0')}:${String(Math.floor(clk) % 60).padStart(2, '0')}`, W - 64, 74, '500 28px PM', '#f2f5f6', 'right');
  label('PASS 2 / TRACKING', W - 64, 108, '400 21px PM', 'rgba(242,245,246,.8)', 'right');
  const m1 = scr(cam, 0, 0, 0)[0], m2 = scr(cam, 10, 0, 0)[0], L = (m2 - m1) * 2;   // 20 m bar
  ctx.strokeStyle = '#f2f5f6'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(64, 1000); ctx.lineTo(64 + L, 1000); ctx.moveTo(64, 990); ctx.lineTo(64, 1010); ctx.moveTo(64 + L, 990); ctx.lineTo(64 + L, 1010); ctx.stroke();
  label('20 m', 64, 980, '400 22px PM');
  label('SIMULATED — NOT REAL IMAGERY. Vehicles, people and terrain are a 3D scene.', W - 64, 1036, '400 20px PM', 'rgba(242,245,246,.8)', 'right');
  ctx.restore();
  // the pop-out window's frame and caption; the overlay is cleared inside it so the live view shows through
  if (pop && pop.w > 4) {
    ctx.clearRect(pop.x, pop.y, pop.w, pop.h);
    const fa = 1 - pop.open;
    ctx.save(); ctx.globalAlpha = fa;
    ctx.strokeStyle = '#ffbe55'; ctx.lineWidth = 3; ctx.strokeRect(pop.x - 1.5, pop.y - 1.5, pop.w + 3, pop.h + 3);
    ctx.strokeStyle = 'rgba(255,190,85,.7)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(pop.ax, pop.ay); ctx.lineTo(pop.x, pop.y + pop.h); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(8,10,12,.78)'; ctx.fillRect(pop.x, pop.y + pop.h - 40, pop.w, 40);
    label('● PRESS CAM 07 · LIVE', pop.x + 14, pop.y + pop.h - 13, '500 22px PM', '#ff6b5a');
    ctx.restore();
  }
}

// ---------------------------------------------------------------- events for the mix: distance and pan of each tank to the active camera
function prox(t) {
  placeTanks(t); shotB(t, camB); camB.aspect = W / H; camB.updateProjectionMatrix(); camB.updateMatrixWorld();
  const out = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Vector3(tankX(i, t), 1.2, 0);
    const d = p.distanceTo(camB.position), v = p.clone().project(camB);
    out.push([+d.toFixed(2), +clamp(v.x, -1.5, 1.5).toFixed(3), v.z < 1 ? 1 : 0]);
  }
  return out;
}

function popRect(t) {
  // the press camera's window: pops out of the press line with an overshoot, then opens to full frame
  shotSat(t, camA); camA.aspect = W / H; camA.updateProjectionMatrix(); camA.updateMatrixWorld();
  const p = new THREE.Vector3(POV.x, 0, POV.z).project(camA), ax = (p.x * .5 + .5) * W, ay = (-p.y * .5 + .5) * H;
  const w0 = 560, h0 = 315, x0 = clamp(ax + 60, 40, W - w0 - 40), y0 = clamp(ay - h0 - 90, 40, H - h0 - 40);
  const s = Math.max(0, back(seg(t, POP0, POP0 + .32), 1.9)), o = ss(seg(t, CUT - .42, CUT));
  const w = lerp(w0 * s, W, o), h = lerp(h0 * s, H, o);
  const cx = lerp(x0 + w0 / 2, W / 2, o), cy = lerp(y0 + h0 / 2, H / 2, o);
  return { x: cx - w / 2, y: cy - h / 2, w, h, ax, ay, open: o };
}
function back(x, k = 1.7) { x = clamp(x); return 1 + (k + 1) * Math.pow(x - 1, 3) + k * Math.pow(x - 1, 2); }
const camA = new THREE.PerspectiveCamera(4, W / H, 400, 900);
function setDust(cam, fog) {
  dMat.uniforms.uScale.value = H / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
  dMat.uniforms.fogNear.value = fog ? 60 : 5000; dMat.uniforms.fogFar.value = fog ? 320 : 6000;
}
function render(t, dry = false) {
  placeTanks(t);
  if (t < CUT) shotSat(t, camera); else shotB(t, camera);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  if (dry) return;
  updateDust(t);
  NB.visible = t >= POP0;
  const sat = t < CUT;
  scene.fog = sat ? null : FOG; setDust(camera, !sat);
  if (post) {
    const d = camera.position.distanceTo(new THREE.Vector3(tankX(sat ? 0 : 1, t), 1.2, 0));
    post.dof.focus = d; post.dof.aper = sat ? 0 : 22; post.dof.maxCoc = 10; post.composer.render();
  } else renderer.render(scene, camera);
  // the pop-out press view, rendered live into its window
  if (sat && t >= POP0) {
    const r = popRect(t);
    if (r.w > 4 && r.h > 4) {
      shotB(t, camB); camB.aspect = r.w / r.h; camB.updateProjectionMatrix(); camB.updateMatrixWorld();
      scene.fog = FOG; setDust(camB, true);
      renderer.setScissorTest(true); renderer.setScissor(r.x, H - r.y - r.h, r.w, r.h); renderer.setViewport(r.x, H - r.y - r.h, r.w, r.h);
      renderer.render(scene, camB);
      renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H);
    }
  }
  viewfinder(t);
}

// model check views
function look(kind) {
  scene.fog = null;
  const tk = TANKS[0]; TANKS[1].group.visible = TANKS[2].group.visible = false;
  tk.group.position.set(0, groundH(0, 0), 0); tk.group.rotation.set(0, 0, 0); tk.update(0);
  PEOPLE.forEach(p => p.visible = false); NB.visible = false; dust.visible = false;
  const views = { photo: [[13, 3.6, 6.5], [0.6, 1.0, 0], 30], side: [[0, 1.4, -16], [0.5, 1.2, 0], 30], top: [[0.5, 24, 0.01], [0.5, 0, 0], 28], rear: [[-12, 3.5, 6], [0, 1.2, 0], 30], front: [[16, 1.6, 0.01], [0, 1.2, 0], 22] };
  const [p, l, f] = views[kind] || views.photo;
  camera.position.set(...p); camera.fov = f; camera.lookAt(...l); camera.updateProjectionMatrix();
  sun.target.position.set(0, 0, 0); sun.position.set(25, 40, -30);
  renderer.render(scene, camera); ctx.clearRect(0, 0, W, H);
}

const EV = [{ t: 0, type: 'start' }, { t: LOCK, type: 'lock' }, { t: POP0, type: 'pop' }, { t: CUT, type: 'cut' }, ...BURST.map(b => ({ t: b, type: 'shutter' }))];
if (!LOOK) for (let t = 0; t <= DUR + 1e-6; t += 1 / 20) EV.push({ t: +t.toFixed(3), type: 'prox', v: prox(t) });
window.DUR = DUR; window.EV = EV;
window.render = LOOK ? () => look(LOOK) : t => render(t);
await document.fonts.load('500 30px PM').catch(() => {}); await document.fonts.load('600 30px BC').catch(() => {});
window.render(0);
window.READY = true;
