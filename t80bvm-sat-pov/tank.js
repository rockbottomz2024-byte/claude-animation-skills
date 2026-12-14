// T-80BVM, built in code from primitives (reference: the user's photo). Metres; +X forward, +Y up, +Z right.
// buildTank() returns { group, update(dist) }: update turns the wheels and scrolls the tracks for a distance driven.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function noiseTex(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }

// olive paint with dust and mud splashes (stronger low down: the texture is mapped by world height in the shader below)
function paintTex(seed) {
  const r = rng(seed);
  return noiseTex(512, 512, (g, w, h) => {
    g.fillStyle = '#5a6648'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) { const a = r() * .08; g.fillStyle = r() < .5 ? `rgba(30,40,22,${a})` : `rgba(140,150,110,${a})`; g.fillRect(r() * w, r() * h, 2 + r() * 14, 2 + r() * 14); }
    for (let i = 0; i < 40; i++) {   // mud splashes, clustered
      const x = r() * w, y = r() * h, n = 4 + r() * 10;
      for (let k = 0; k < n; k++) { g.fillStyle = `rgba(${140 + r() * 25},${110 + r() * 20},${80 + r() * 15},${.15 + r() * .35})`; g.beginPath(); g.ellipse(x + (r() - .5) * 30, y + (r() - .5) * 20, 1 + r() * 6, 1 + r() * 4, r() * 3, 0, 7); g.fill(); }
    }
  });
}
function trackTex() {   // track links run along u (the track's length); scrolled with offset.x
  return noiseTex(256, 64, (g, w, h) => {
    g.fillStyle = '#2b2a26'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = '#4a4438'; g.fillRect(x, 0, 9, h); g.fillStyle = '#1a1916'; g.fillRect(x + 9, 0, 2, h); g.fillStyle = '#6b5d45'; g.fillRect(x + 2, h * .45, 5, h * .1); }
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(170,130,85,${Math.random() * .5})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
  });
}
export function buildTank(seed = 1) {
  const group = new THREE.Group();
  const paint = paintTex(seed);
  const M = {
    hull: new THREE.MeshStandardMaterial({ map: paint, roughness: .78, metalness: .12 }),
    era: new THREE.MeshStandardMaterial({ color: '#5c6c44', map: paint, roughness: .7, metalness: .15 }),
    dark: new THREE.MeshStandardMaterial({ color: '#2a3024', roughness: .6, metalness: .2 }),
    rubber: new THREE.MeshStandardMaterial({ color: '#2a302b', roughness: .4, metalness: .05 }),
    skirt: new THREE.MeshStandardMaterial({ color: '#6b7660', map: paint, roughness: .75, metalness: .1 }),
    cover: new THREE.MeshStandardMaterial({ color: '#8d9483', roughness: .95, metalness: 0 }),
    glass: new THREE.MeshStandardMaterial({ color: '#101820', roughness: .1, metalness: .6, envMapIntensity: 1.5 }),
    white: new THREE.MeshStandardMaterial({ color: '#e8e6df', roughness: .6 }),
    steel: new THREE.MeshStandardMaterial({ color: '#3d3d38', roughness: .5, metalness: .7 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#cfd6d8', roughness: .15, metalness: .8 }),
  };
  const parts = {};   // material name -> geometries (merged at the end)
  const put = (mat, geo, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'YXZ')), new THREE.Vector3(...scl));
    const g = geo.clone().applyMatrix4(m); if (g.index) { /* keep */ }
    (parts[mat] ||= []).push(g.toNonIndexed());
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (r1, r2, h, s = 16) => new THREE.CylinderGeometry(r1, r2, h, s);

  // ---------------------------------------------------------------- hull: side profile extruded across the width
  const prof = new THREE.Shape([[-3.30, .52], [-3.42, 1.22], [-3.20, 1.42], [2.30, 1.42], [3.48, .98], [3.50, .66], [3.05, .48], [-2.95, .48]].map(p => new THREE.Vector2(...p)));
  const hullG = new THREE.ExtrudeGeometry(prof, { depth: 2.3, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 1 });
  hullG.translate(0, 0, -1.15);
  put('hull', hullG);
  // fenders over the tracks
  for (const s of [-1, 1]) {
    put('hull', box(6.7, .05, .62), [-.05, 1.25, s * 1.46]);
    // front fender flap: the dark rubber mudguard that curls down at the front corner
    put('rubber', box(.06, .55, .62), [3.32, .98, s * 1.46], [0, 0, .45]);
  }
  // glacis ERA tiles (Relikt), on the sloped front plate
  const gl = Math.atan2(1.42 - .98, 3.48 - 2.30);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 6; j++) {
    const u = .22 + i * .52, x = 2.30 + Math.cos(gl) * u, y = 1.42 - Math.sin(gl) * u + .05;
    put('era', box(.48, .08, .34), [x, y, -.95 + j * .38], [0, 0, -gl]);
  }
  // hull roof details: engine deck grilles (gas turbine), hatches, a towing cable
  for (let k = 0; k < 4; k++) put('dark', box(.42, .04, 1.9), [-1.7 - k * .45, 1.45, 0]);
  put('hull', cyl(.32, .32, .08, 20), [1.85, 1.46, 0]);                    // driver's hatch
  put('steel', cyl(.035, .035, 5.6, 6), [-.3, 1.48, 1.08], [0, 0, Math.PI / 2]);
  put('steel', cyl(.035, .035, 5.6, 6), [-.3, 1.48, -1.08], [0, 0, Math.PI / 2]);
  // headlights on the glacis
  for (const s of [-1, 1]) put('lamp', cyl(.08, .08, .1, 12), [3.2, 1.2, s * 1.0], [0, 0, Math.PI / 2 - gl]);
  // rear: exhaust grille of the GTD-1250 turbine and a slat cage
  put('dark', box(.06, .45, 1.6), [-3.40, .95, 0]);
  put('cover', cyl(.15, .15, 3.1, 14), [-3.25, 1.58, 0], [Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) put('dark', box(.3, .3, .06), [-3.3, 1.55, s * 1.55]);
  for (let k = 0; k < 14; k++) put('steel', box(.04, .9, .03), [-3.62, .95, -1.6 + k * .245]);
  for (const y of [.55, 1.35]) put('steel', box(.05, .05, 3.3), [-3.62, y, 0]);

  // ---------------------------------------------------------------- side skirts: ERA panels in front, slat cage behind
  for (const s of [-1, 1]) {
    const z = s * 1.78;
    for (let k = 0; k < 5; k++) {
      const x = 2.75 - k * .62;
      put('skirt', box(.6, .44, .1), [x, 1.0, z]);                         // armoured panel
      put('rubber', box(.6, .32, .05), [x, .62, z - s * .02]);              // rubber lower skirt
    }
    put('dark', box(3.1, .03, .11), [1.5, 1.23, z]);                       // skirt top rail
    // slat armour: vertical bars + rails, from mid hull to the rear
    for (let k = 0; k < 22; k++) put('steel', box(.035, .72, .03), [-.05 - k * .145, .9, z + s * .02]);
    for (const y of [.56, .9, 1.24]) put('steel', box(3.2, .035, .035), [-1.6, y, z + s * .02]);
  }

  // ---------------------------------------------------------------- turret
  const tz = new THREE.Group(); tz.position.set(.1, 1.42, 0); group.add(tz);
  const tparts = {};
  const tput = (mat, geo, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'YXZ')), new THREE.Vector3(...scl));
    (tparts[mat] ||= []).push(geo.clone().applyMatrix4(m).toNonIndexed());
  };
  // body: a low, rounded dome (four-view drawing): a near-round plan, slightly longer at the front, strong taper
  const plan = new THREE.Shape(Array.from({ length: 36 }, (_, i) => {
    const a = i / 36 * Math.PI * 2, c = Math.cos(a);
    const r = c > 0 ? 1.45 + .12 * c : 1.48 - .08 * c;
    return new THREE.Vector2(Math.cos(a) * r * (c > 0 ? 1.0 : .95), Math.sin(a) * r * .98);
  }));
  const tb = new THREE.ExtrudeGeometry(plan, { depth: .42, bevelEnabled: true, bevelSize: .18, bevelThickness: .14, bevelSegments: 4, curveSegments: 4 });
  tb.rotateX(-Math.PI / 2); tb.translate(0, .14, 0);   // y .0 .. .7 with the bevels
  { const p = tb.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 - .3 * THREE.MathUtils.clamp((y - .05) / .65, 0, 1) ** 1.6; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } tb.computeVertexNormals(); }
  tput('hull', tb);
  put('dark', cyl(1.5, 1.55, .12, 32), [.1, 1.48, 0]);   // turret ring
  // Relikt "horseshoe": two rings of ERA tiles round the front arc of the turret (top view), sloping outward
  for (let i = -5; i <= 5; i++) {
    if (Math.abs(i) < 1) continue;                        // the gun's slot
    const a = i * .27;                                    // about ±78°
    for (const [rad, y, tilt, w] of [[1.42, .38, .62, .44], [1.06, .66, .18, .36]]) {
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      // rotation: face outwards (yaw), tilt down the dome slope
      tput('era', box(.3, .09, w), [x, y, z], [0, -a, -tilt]);
    }
  }
  // a third, short row on the cheeks next to the mantlet
  for (const s of [-1, 1]) tput('era', box(.5, .3, .32), [1.35, .36, s * .5], [0, -s * .25, -.35]);
  // mantlet with its canvas cover
  tput('cover', new THREE.SphereGeometry(.42, 16, 10), [1.6, .42, 0], [0, 0, 0], [.9, .72, .8]);
  // gun: 125 mm, thermal sleeve sections, muzzle reference collar, white muzzle cap (photo)
  const gun = new THREE.Group(); gun.position.set(1.6, .44, 0); gun.rotation.z = .02; tz.add(gun);
  const gparts = {};
  const gput = (mat, geo, x, r, len) => { const g = geo(r, len).rotateZ(-Math.PI / 2).translate(x + len / 2, 0, 0); (gparts[mat] ||= []).push(g.toNonIndexed()); };
  gput('hull', (r, l) => cyl(r, r * .97, l, 18), 0, .19, 1.4);
  gput('era', (r, l) => cyl(r, r, l, 18), 1.4, .145, 1.9);
  gput('era', (r, l) => cyl(r, r, l, 18), 3.35, .135, 1.7);
  gput('steel', (r, l) => cyl(r, r, l, 14), 5.05, .095, .9);
  gput('dark', (r, l) => cyl(r, r, l, 14), 4.95, .16, .1);
  gput('white', (r, l) => cyl(r, r, l, 18), 5.95, .15, .25);
  for (const [mat, gs] of Object.entries(gparts)) { const m = new THREE.Mesh(mergeGeometries(gs), M[mat]); m.castShadow = true; gun.add(m); }
  // commander's station (right rear of the roof): cupola, sight head, a remote machine gun on top
  tput('hull', cyl(.4, .44, .16, 20), [-.35, .74, .55]);
  tput('hull', box(.5, .42, .45), [-.3, 1.0, .55]);
  tput('glass', box(.05, .2, .32), [-.04, 1.06, .55]);
  tput('dark', box(.38, .14, .3), [-.32, 1.28, .55]);
  tput('steel', cyl(.03, .03, 1.15, 8), [.2, 1.3, .55], [0, 0, Math.PI / 2]);
  tput('dark', box(.3, .16, .14), [-.3, 1.3, .38]);       // ammunition box
  // gunner's sight (Sosna-U) box, front left of the roof
  tput('hull', box(.4, .36, .38), [.45, .86, -.62]);
  tput('glass', box(.05, .2, .28), [.66, .9, -.62]);
  // IR searchlight / laser warning lamps either side of the gun
  for (const s of [-1, 1]) tput('lamp', cyl(.09, .09, .12, 12), [1.25, .74, s * .55], [0, 0, Math.PI / 2]);
  // smoke grenade launchers on the sides
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) tput('dark', cyl(.05, .05, .32, 8), [-.2 - k * .18, .55, s * 1.4], [0, 0, Math.PI / 2 - .5]);
  // antenna, snorkel tube, and the wide stowage basket round the turret rear
  tput('steel', cyl(.012, .02, 2.6, 6), [-.9, 1.95, .95]);
  tput('hull', cyl(.13, .13, 1.5, 12), [-1.1, .5, -1.25], [0, .55, Math.PI / 2]);
  for (let k = 0; k <= 16; k++) { const a = Math.PI * .62 + k / 16 * Math.PI * .76, R = 1.78; tput('steel', box(.03, .42, .03), [Math.cos(a) * R, .42, Math.sin(a) * R]); }
  for (const y of [.22, .62]) for (let k = 0; k < 16; k++) { const a0 = Math.PI * .62 + k / 16 * Math.PI * .76, a1 = a0 + Math.PI * .76 / 16, R = 1.78;
    const x0 = Math.cos(a0) * R, z0 = Math.sin(a0) * R, x1 = Math.cos(a1) * R, z1 = Math.sin(a1) * R;
    tput('steel', box(Math.hypot(x1 - x0, z1 - z0) + .02, .03, .03), [(x0 + x1) / 2, y, (z0 + z1) / 2], [0, -Math.atan2(z1 - z0, x1 - x0), 0]); }
  tput('cover', box(.5, .28, 1.6), [-1.55, .36, 0]);     // tarpaulin roll in the basket
  for (const [mat, gs] of Object.entries(tparts)) { const m = new THREE.Mesh(mergeGeometries(gs), M[mat]); m.castShadow = m.receiveShadow = true; tz.add(m); }

  // ---------------------------------------------------------------- running gear: 6 road wheels, idler, sprocket, tracks
  const wheels = [];
  const wheelGeo = cyl(.33, .33, .22, 22).rotateX(Math.PI / 2);
  const hubGeo = cyl(.12, .12, .25, 10).rotateX(Math.PI / 2);
  const spokeGeo = box(.5, .05, .24);
  const wg = mergeGeometries([wheelGeo, hubGeo, spokeGeo.toNonIndexed ? spokeGeo : spokeGeo].map(g => g.toNonIndexed()));
  const trackMat = new THREE.MeshStandardMaterial({ map: trackTex(), roughness: .85, metalness: .3 });
  const tracks = [];
  for (const s of [-1, 1]) {
    const z = s * 1.42;
    const xs = [2.3, 1.42, .55, -.33, -1.2, -2.08];
    for (const x of xs) { const w = new THREE.Mesh(wg, M.dark); w.position.set(x, .36, z); w.castShadow = true; group.add(w); wheels.push({ m: w, r: .33 }); }
    const idl = new THREE.Mesh(wg, M.dark); idl.position.set(3.05, .55, z); idl.scale.setScalar(.85); group.add(idl); wheels.push({ m: idl, r: .28 });
    const spr = new THREE.Mesh(wg, M.steel); spr.position.set(-2.95, .6, z); spr.scale.setScalar(.9); group.add(spr); wheels.push({ m: spr, r: .3 });
    // tracks: bottom run, top run, front and rear slopes (texture scrolls)
    const runs = [[[-2.95, .04], [3.05, .04]], [[-2.95, .92], [3.05, .86]], [[3.05, .04], [3.35, .55]], [[3.35, .55], [3.05, .86]], [[-2.95, .04], [-3.27, .6]], [[-3.27, .6], [-2.95, .92]]];
    for (const [[x0, y0], [x1, y1]] of runs) {
      const L = Math.hypot(x1 - x0, y1 - y0);
      const g = new THREE.BoxGeometry(L, .08, .6);
      const m = new THREE.Mesh(g, trackMat.clone()); m.material.map = trackMat.map.clone(); m.material.map.needsUpdate = true;
      m.material.map.repeat.set(L / 1.0, 1);
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z); m.rotation.z = Math.atan2(y1 - y0, x1 - x0);
      m.castShadow = m.receiveShadow = true; group.add(m); tracks.push({ m, L, dir: y0 === .04 && y1 === .04 ? -1 : 1 });
    }
  }

  for (const [mat, gs] of Object.entries(parts)) { const m = new THREE.Mesh(mergeGeometries(gs), M[mat]); m.castShadow = m.receiveShadow = true; group.add(m); }

  return {
    group, turret: tz, gun,
    update(dist) {
      for (const w of wheels) w.m.rotation.z = -dist / w.r;
      for (const t of tracks) t.m.material.map.offset.x = (dist / 1.0) * t.dir;
    },
  };
}
