// Living contribution city: a year of GitHub contributions as a night city,
// with a tiny voxel me running, swinging and climbing across it, filmed
// shot by shot. Merged PRs are rescues (someone falls, I catch them and
// merge them into that day's building), closed issues are bugs I fight off a
// rooftop, and reviews are a scan of the building. Deterministic: frame i
// always renders the same image.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const WIDTH = 960, HEIGHT = 540, FPS = 24;
const CELL = 1, FOOT = 0.74, AVENUE = 0.7;
const GREENS = [null, '#0e6b35', '#19a347', '#34d058', '#7dffa0'];
const MERGED = '#a371f7', BUG = '#ff2448', SCAN = '#4ee6ff';
const ME_H = 0.22;
const MIN_SCREEN = 0.1;    // smallest I may look, as a share of frame height
const MAX_CHEAT = 11;      // ...but never more than 11x true scale

// ---------------------------------------------------------------- helpers
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = t => Math.min(1, Math.max(0, t));
const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const flat = v => v.clone().setY(0);

function windowTexture(seed, litShare, warm) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  const r = rng(seed);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    if (r() > litShare) continue;
    const b = 150 + r() * 105;
    g.fillStyle = warm && r() < 0.35 ? `rgb(${b},${b * 0.82},${b * 0.55})` : `rgb(${b},${b},${b})`;
    g.fillRect(x * 32 + 7, y * 32 + 6, 18, 20);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// a box whose side UVs repeat with its size, so windows keep their scale
function buildingGeometry(w, h, d, density) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  const uv = g.attributes.uv;
  for (let face = 0; face < 6; face++) {
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      let u = uv.getX(i), v = uv.getY(i);
      if (face === 2 || face === 3) { u = 0; v = 0; }
      else { u *= (face < 2 ? d : w) * density / 8; v *= h * density / 8; }
      uv.setXY(i, u, v);
    }
  }
  return g;
}

const glow = (color, opacity) => new THREE.MeshBasicMaterial({
  color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
});

// ---------------------------------------------------------------- the world
function buildCity(scene, weeks) {
  const nonzero = weeks.flat().filter(d => d && d.c > 0).map(d => d.c).sort((a, b) => a - b);
  const q = p => nonzero[Math.floor(p * (nonzero.length - 1))] || 1;
  const levelOf = c => (c === 0 ? 0 : c <= q(.25) ? 1 : c <= q(.5) ? 2 : c <= q(.75) ? 3 : 4);

  const roofMat = new THREE.MeshStandardMaterial({ color: '#0c1215', roughness: .95 });
  const darkWin = windowTexture(7, .22, true);
  const greenWin = [1, 2, 3, 4].map(l => windowTexture(100 + l, .45 + l * .12, false));
  const bodyMat = l => new THREE.MeshStandardMaterial({
    color: l ? '#14211c' : '#161d22', roughness: .75, metalness: .2,
    emissive: l ? GREENS[l] : '#ffd9a0', emissiveMap: l ? greenWin[l - 1] : darkWin,
    emissiveIntensity: l ? .32 + l * .2 : .22,
  });
  const mats = [0, 1, 2, 3, 4].map(bodyMat);

  const r = rng(42);
  const buildings = [];        // data buildings, for the journey and collisions
  let x = 0, lastMonth = null;
  const colX = [];
  weeks.forEach((week, wi) => {
    const first = week.find(Boolean);
    const m = first ? first.date.slice(0, 7) : lastMonth;
    if (lastMonth && m !== lastMonth) x += AVENUE;
    lastMonth = m;
    colX.push(x);
    week.forEach((day, di) => {
      if (!day) return;
      const lvl = levelOf(day.c);
      const h = day.c ? 0.75 + day.c * 0.11 : 0.22 + r() * 0.45;
      const w = FOOT * (day.c ? 1 : 0.86 + r() * .1), d = FOOT * (day.c ? 1 : 0.86 + r() * .1);
      const m_ = mats[lvl];
      const mesh = new THREE.Mesh(buildingGeometry(w, h, d, 6.5), [m_, m_, roofMat, roofMat, m_, m_]);
      mesh.position.set(x, 0, di * CELL);
      scene.add(mesh);
      let rim = null;
      // roof details on lit buildings: a parapet glow line and a rooftop box
      if (day.c) {
        rim = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, .001, d)),
          new THREE.LineBasicMaterial({ color: GREENS[lvl] }));
        rim.position.set(x, h + .002, di * CELL);
        scene.add(rim);
        const unit = new THREE.Mesh(new THREE.BoxGeometry(w * .3, .09, d * .25), roofMat);
        unit.position.set(x - w * .15, h + .045, di * CELL + d * .2);
        scene.add(unit);
      }
      buildings.push({ x, z: di * CELL, w, d, h, c: day.c, date: day.date, lvl, wi, di, rim, mesh });
    });
    x += CELL;
  });
  const extent = { x0: -0.5, x1: x - CELL + 0.5, z0: -0.5, z1: 6.5 };

  // the tallest day gets an antenna with a blinking light
  const peak = buildings.reduce((a, b) => (b.c > a.c ? b : a));
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(.012, .02, .9, 6), new THREE.MeshStandardMaterial({ color: '#9aa' }));
  ant.position.set(peak.x - peak.w * .32, peak.h + .45, peak.z - peak.d * .32);
  scene.add(ant);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 8), new THREE.MeshBasicMaterial({ color: '#ff3b3b' }));
  beacon.position.set(peak.x - peak.w * .32, peak.h + .92, peak.z - peak.d * .32);
  scene.add(beacon);

  // the city around the graph: instanced dark towers fading into fog
  const filler = [];
  const fr = rng(9);
  for (let gx = -26; gx < x + 26; gx += 1.15) {
    for (let gz = -22; gz < 29; gz += 1.15) {
      if (gx > extent.x0 - 1.6 && gx < extent.x1 + 1.6 && gz > extent.z0 - 1.6 && gz < extent.z1 + 1.6) continue;
      if (fr() < .12) continue;
      const far = Math.max(0, Math.hypot(gx - x / 2, (gz - 3) * 1.6) - 12);
      const h = .3 + fr() * 1.6 + (fr() < .08 ? 1.5 + fr() * 2.5 : 0) + far * .04;
      filler.push([gx, gz, .7 + fr() * .25, h, .7 + fr() * .25]);
    }
  }
  const fGeo = new THREE.BoxGeometry(1, 1, 1);
  fGeo.translate(0, .5, 0);
  const fTex = windowTexture(3, .18, true);
  fTex.repeat.set(2, 3);
  const fMat = new THREE.MeshStandardMaterial({ color: '#131a1f', roughness: .85, emissive: '#c9d6e3', emissiveMap: fTex, emissiveIntensity: .32 });
  const inst = new THREE.InstancedMesh(fGeo, fMat, filler.length);
  const mtx = new THREE.Matrix4();
  filler.forEach(([fx, fz, w, h, d], i) => {
    mtx.makeScale(w, h, d).setPosition(fx, 0, fz);
    inst.setMatrixAt(i, mtx);
  });
  scene.add(inst);

  // ground, streets with a faint glow, and the graph's plaza
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#081014', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  const sg = sc.getContext('2d');
  sg.fillStyle = '#0b1518'; sg.fillRect(0, 0, 128, 128);
  sg.fillStyle = '#1d3b3a'; sg.fillRect(0, 60, 128, 8); sg.fillRect(60, 0, 8, 128);
  sg.fillStyle = '#ffcf7a'; for (let k = 4; k < 128; k += 22) { sg.fillRect(k, 63, 3, 2); sg.fillRect(63, k, 2, 3); }
  const st = new THREE.CanvasTexture(sc);
  st.wrapS = st.wrapT = THREE.RepeatWrapping;
  st.repeat.set(160, 160);
  st.offset.set(.5, .5);
  const streets = new THREE.Mesh(new THREE.PlaneGeometry(160, 160),
    new THREE.MeshStandardMaterial({ color: '#0b1518', emissive: '#ffffff', emissiveMap: st, emissiveIntensity: .35, roughness: 1 }));
  streets.rotation.x = -Math.PI / 2;
  streets.position.set(.5, .002, .5);
  scene.add(streets);

  return { buildings, peak, beacon, extent, colX, filler };
}

// ---------------------------------------------------------------- city life
// traffic with headlights, street lamps, neon signs, aircraft and a helicopter
function addLife(scene, city) {
  const { extent, colX, filler } = city;
  const r = rng(77);
  const updates = [];

  // lanes: the gaps between the graph's rows, boulevards around it, and the month avenues
  const lanes = [];
  const xa = extent.x0 - 1.4, xb = extent.x1 + 1.4;
  for (let z = -.5; z <= 6.5; z += 1) lanes.push({ axis: 'x', c: z, a: xa, b: xb, two: false });
  lanes.push({ axis: 'x', c: -1.15, a: xa, b: xb, two: true }, { axis: 'x', c: 7.15, a: xa, b: xb, two: true });
  for (let w = 1; w < colX.length; w++) {
    if (colX[w] - colX[w - 1] > CELL + .01) lanes.push({ axis: 'z', c: (colX[w] + colX[w - 1]) / 2, a: -1.6, b: 7.6, two: true });
  }
  lanes.push({ axis: 'z', c: extent.x0 - .9, a: -1.6, b: 7.6, two: true }, { axis: 'z', c: extent.x1 + .9, a: -1.6, b: 7.6, two: true });

  const cars = [];
  lanes.forEach((ln, li) => {
    const len = ln.b - ln.a;
    const n = Math.max(1, Math.floor(len / (ln.axis === 'x' ? 2.6 : 2.0)));
    for (let k = 0; k < n; k++) {
      const sign = ln.two ? (k % 2 ? 1 : -1) : (li % 2 ? 1 : -1);
      cars.push({ ln, off: r() * len, speed: (.7 + r() * .7) * sign, lane: ln.two ? sign * .07 : 0 });
    }
  });
  const body = mergeGeometries([
    new THREE.BoxGeometry(.24, .05, .11).translate(0, .04, 0),
    new THREE.BoxGeometry(.12, .04, .09).translate(-.015, .085, 0),
  ]);
  const lamps = mergeGeometries([
    new THREE.BoxGeometry(.012, .014, .022).translate(.121, .045, .035),
    new THREE.BoxGeometry(.012, .014, .022).translate(.121, .045, -.035),
  ]);
  const tails = mergeGeometries([
    new THREE.BoxGeometry(.01, .012, .025).translate(-.121, .05, .035),
    new THREE.BoxGeometry(.01, .012, .025).translate(-.121, .05, -.035),
  ]);
  const pool = new THREE.PlaneGeometry(.5, .16).rotateX(-Math.PI / 2).translate(.37, .006, 0);
  const carMat = new THREE.MeshStandardMaterial({ roughness: .35, metalness: .6 });
  const iBody = new THREE.InstancedMesh(body, carMat, cars.length);
  const iLamp = new THREE.InstancedMesh(lamps, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff1c9').multiplyScalar(2.2) }), cars.length);
  const iTail = new THREE.InstancedMesh(tails, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a2a').multiplyScalar(1.6) }), cars.length);
  const iPool = new THREE.InstancedMesh(pool, glow('#ffd98a', .16), cars.length);
  const paints = ['#1b2430', '#c9c3b8', '#3a4a5a', '#6b1f24', '#d8b04a', '#20343a', '#2b2b33', '#d8b04a'];
  cars.forEach((c, i) => iBody.setColorAt(i, new THREE.Color(paints[Math.floor(r() * paints.length)])));
  scene.add(iBody, iLamp, iTail, iPool);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = v3(1, 1, 1), Y = v3(0, 1, 0);
  updates.push(t => {
    cars.forEach((c, i) => {
      const len = c.ln.b - c.ln.a;
      const s = (((c.off + c.speed * t) % len) + len) % len;
      const along = c.speed > 0 ? c.ln.a + s : c.ln.b - s;
      const p = c.ln.axis === 'x' ? v3(along, 0, c.ln.c + c.lane) : v3(c.ln.c + c.lane, 0, along);
      const heading = c.ln.axis === 'x' ? (c.speed > 0 ? 0 : Math.PI) : (c.speed > 0 ? -Math.PI / 2 : Math.PI / 2);
      q.setFromAxisAngle(Y, heading);
      m.compose(p, q, one);
      iBody.setMatrixAt(i, m); iLamp.setMatrixAt(i, m); iTail.setMatrixAt(i, m); iPool.setMatrixAt(i, m);
    });
    [iBody, iLamp, iTail, iPool].forEach(x => { x.instanceMatrix.needsUpdate = true; });
  });

  // street lamps along the boulevards
  const lampPts = [];
  for (let x = xa; x <= xb; x += 1.1) lampPts.push([x, -1.65], [x, 7.65]);
  for (let z = -1.6; z <= 7.6; z += 1.1) lampPts.push([extent.x0 - 1.4, z], [extent.x1 + 1.4, z]);
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(.006, .009, .34, 5).translate(0, .17, 0),
    new THREE.MeshStandardMaterial({ color: '#2a3338' }), lampPts.length);
  const bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(.02, 8, 6).translate(0, .35, 0),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc977').multiplyScalar(2) }), lampPts.length);
  const spot = new THREE.InstancedMesh(new THREE.CircleGeometry(.26, 20).rotateX(-Math.PI / 2).translate(0, .005, 0),
    glow('#ffb75e', .13), lampPts.length);
  lampPts.forEach(([x, z], i) => {
    m.makeTranslation(x, 0, z);
    pole.setMatrixAt(i, m); bulb.setMatrixAt(i, m); spot.setMatrixAt(i, m);
  });
  scene.add(pole, bulb, spot);

  // neon signs on the towers facing the graph
  const nc = document.createElement('canvas');
  nc.width = 128; nc.height = 48;
  const ng = nc.getContext('2d');
  ng.strokeStyle = '#fff'; ng.lineWidth = 4; ng.strokeRect(4, 4, 120, 40);
  ng.fillStyle = '#fff';
  [[14, 14, 34], [54, 14, 22], [82, 14, 30], [14, 28, 50], [70, 28, 42]].forEach(([x, y, w]) => ng.fillRect(x, y, w, 6));
  const neonTex = new THREE.CanvasTexture(nc);
  const neonCols = ['#ff2e88', '#00e5ff', '#ffe14d', '#8b5cf6', '#ff6a3d', '#5dffb0'];
  const signs = [];
  filler.forEach(([gx, gz, w, h, d]) => {
    const dx = gx < extent.x0 ? extent.x0 - gx : gx > extent.x1 ? gx - extent.x1 : 0;
    const dz = gz < extent.z0 ? extent.z0 - gz : gz > extent.z1 ? gz - extent.z1 : 0;
    const dist = Math.hypot(dx, dz);
    if (dist > 7 || h < .9 || r() > .42 || signs.length > 90) return;
    const vertical = r() < .4;
    const col = new THREE.Color(neonCols[Math.floor(r() * neonCols.length)]).multiplyScalar(1.7);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(vertical ? .12 : .34, vertical ? .4 : .13),
      new THREE.MeshBasicMaterial({ map: neonTex, color: col, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    if (vertical) mesh.rotation.z = Math.PI / 2;
    const y = h * (.45 + r() * .4);
    if (dz >= dx) {
      const face = gz < extent.z0 ? 1 : -1;
      mesh.position.set(gx + (r() - .5) * w * .4, y, gz + face * (d / 2 + .012));
      if (face < 0) mesh.rotation.y = Math.PI;
    } else {
      const face = gx < extent.x0 ? 1 : -1;
      mesh.position.set(gx + face * (w / 2 + .012), y, gz + (r() - .5) * d * .4);
      mesh.rotation.y = face * Math.PI / 2;
    }
    scene.add(mesh);
    signs.push({ mesh, flicker: r() < .18, seed: r() * 100 });
  });
  updates.push(t => signs.forEach(s => {
    if (s.flicker) s.mesh.visible = hash(Math.floor(t * 14) + s.seed) > .22;
  }));

  // aircraft crossing high above, blinking
  const planes = [0, 1, 2].map(k => {
    const g = new THREE.Group();
    const red = new THREE.Mesh(new THREE.SphereGeometry(.07, 6, 6), new THREE.MeshBasicMaterial({ color: '#ff3030', fog: false }));
    const white = new THREE.Mesh(new THREE.SphereGeometry(.06, 6, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }));
    white.position.x = .5;
    g.add(red, white);
    scene.add(g);
    return { g, red, white, y: 13 + k * 2.5, z: -14 + k * 13, speed: (k % 2 ? -1 : 1) * (2.2 + k * .5), off: k * 37 };
  });
  updates.push(t => planes.forEach((p, k) => {
    const len = extent.x1 + 90;
    const s = (((p.off + p.speed * t) % len) + len) % len - 45;
    p.g.position.set(s, p.y, p.z);
    p.red.visible = Math.floor(t * 1.4 + k) % 2 === 0;
    p.white.visible = ((t + k * .37) % 1.3) < .09;
  }));

  // a helicopter circling the city with a searchlight
  const heli = new THREE.Group();
  const hMat = new THREE.MeshStandardMaterial({ color: '#1d2329', roughness: .5, metalness: .5 });
  heli.add(new THREE.Mesh(new THREE.BoxGeometry(.34, .14, .16), hMat));
  heli.add(new THREE.Mesh(new THREE.BoxGeometry(.36, .03, .03).translate(-.32, .03, 0), hMat));
  const rotor = new THREE.Mesh(new THREE.BoxGeometry(.7, .006, .03), hMat);
  rotor.position.y = .1;
  heli.add(rotor);
  const hBlink = new THREE.Mesh(new THREE.SphereGeometry(.03, 6, 6), new THREE.MeshBasicMaterial({ color: '#ff3030' }));
  hBlink.position.set(-.5, .05, 0);
  heli.add(hBlink);
  scene.add(heli);
  const beamGeo = new THREE.ConeGeometry(.75, 6, 24, 1, true).translate(0, -3, 0);
  const beam = new THREE.Mesh(beamGeo, glow('#cfe6ff', .07));
  scene.add(beam);
  const pool2 = new THREE.Mesh(new THREE.CircleGeometry(.85, 32).rotateX(-Math.PI / 2), glow('#dcebff', .2));
  scene.add(pool2);
  const cx = (extent.x0 + extent.x1) / 2;
  updates.push(t => {
    const a = t * .16 + 1.2;
    heli.position.set(cx + Math.cos(a) * Math.min(22, cx + 4), 6.2, 3 + Math.sin(a) * 9);
    heli.rotation.y = -a - Math.PI / 2;
    rotor.rotation.y = t * 40;
    hBlink.visible = Math.floor(t * 2.2) % 2 === 0;
    const aim = v3(cx + Math.cos(a * 1.7) * 6, 0, 3 + Math.sin(a * 1.3) * 3);
    const dir = aim.clone().sub(heli.position).normalize();
    beam.position.copy(heli.position);
    beam.quaternion.setFromUnitVectors(v3(0, -1, 0), dir);
    beam.scale.set(1, heli.position.distanceTo(aim) / 6, 1);
    pool2.position.copy(aim).setY(.01);
  });

  return t => updates.forEach(u => u(t));
}

// ---------------------------------------------------------------- people
function makePerson(look) {
  const u = ME_H / 18;
  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: .7 });
  const SKIN = mat(look.skin), HAIR = mat(look.hair), TEE = mat(look.tee), JEANS = mat(look.jeans);
  if (look.teeGlow) { TEE.emissive = new THREE.Color(look.tee); TEE.emissiveIntensity = look.teeGlow; }
  const SHOE = new THREE.MeshStandardMaterial({ color: '#f4f1ea', emissive: '#f4f1ea', emissiveIntensity: .25 });
  const box = (w, h, d, m, x, y, z) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w * u, h * u, d * u), m);
    b.position.set(x * u, y * u, z * u);
    return b;
  };
  const me = new THREE.Group();
  const body = new THREE.Group();          // pivot at the hips
  body.position.y = 7 * u;
  me.add(body);
  body.add(box(5, 6, 3, TEE, 0, 3, 0));
  const head = new THREE.Group();
  head.position.y = 6 * u;
  body.add(head);
  head.add(box(4, 4, 4, SKIN, 0, 2.2, 0));
  head.add(box(4.6, 1.8, 4.6, HAIR, 0, 4.6, -.1));
  if (look.curls) {
    [[-1.6, 5.6, 1.2], [.2, 5.8, -1], [1.7, 5.5, .8], [-.6, 5.5, 1.9], [1.1, 5.7, -1.9], [-1.9, 5.3, -1.4]]
      .forEach(([x, y, z]) => head.add(box(1.5, 1.4, 1.5, HAIR, x, y, z)));
  } else {
    head.add(box(4.6, 3, 1.2, HAIR, 0, 3, -2));      // hair down the back
  }
  if (look.beard) head.add(box(4.2, 1.5, 1.2, mat('#2a1f22'), 0, .9, 1.6));
  if (look.glasses) {
    const GLASS = new THREE.MeshStandardMaterial({ color: '#dff6ff', emissive: '#bfefff', emissiveIntensity: .9 });
    head.add(box(1.3, .9, .3, GLASS, -.95, 2.6, 2.1));
    head.add(box(1.3, .9, .3, GLASS, .95, 2.6, 2.1));
  } else {
    const EYE = mat('#111');
    head.add(box(.7, .7, .3, EYE, -.9, 2.5, 2.05), box(.7, .7, .3, EYE, .9, 2.5, 2.05));
  }
  const limb = (x, y, parts) => {
    const g = new THREE.Group();
    g.position.set(x * u, y * u, 0);
    parts.forEach(p => g.add(p));
    return g;
  };
  const armL = limb(-3.2, 5.6, [box(1.8, 2.2, 1.8, TEE, 0, -1, 0), box(1.5, 4, 1.5, SKIN, 0, -3.8, 0)]);
  const armR = limb(3.2, 5.6, [box(1.8, 2.2, 1.8, TEE, 0, -1, 0), box(1.5, 4, 1.5, SKIN, 0, -3.8, 0)]);
  body.add(armL, armR);
  const legL = limb(-1.2, 0, [box(2, 6.2, 2, JEANS, 0, -3.1, 0), box(2.2, 1, 3, SHOE, 0, -6.6, .4)]);
  const legR = limb(1.2, 0, [box(2, 6.2, 2, JEANS, 0, -3.1, 0), box(2.2, 1, 3, SHOE, 0, -6.6, .4)]);
  body.add(legL, legR);
  me.userData = { body, head, armL, armR, legL, legR, u };
  return me;
}
const makeMe = () => makePerson({ skin: '#a8714f', hair: '#141018', tee: '#1d1b26', jeans: '#3d4f7a', curls: true, beard: true, glasses: true });
// the person I save: an orange hoodie so they read against the night
const makeCitizen = () => makePerson({ skin: '#c98f6b', hair: '#3b2418', tee: '#ff8a3d', teeGlow: .35, jeans: '#2f3a4f' });

// ph: a running phase in cycles; u: progress through the current segment
function pose(me, mode, ph, u = 0, extra = 0) {
  const { body, armL, armR, legL, legR, head } = me.userData;
  [armL, armR, legL, legR, body, head].forEach(p => p.rotation.set(0, 0, 0));
  body.position.y = 7 * me.userData.u;
  const s = Math.sin(ph * Math.PI * 2);
  switch (mode) {
    case 'run':
      legL.rotation.x = s * .9; legR.rotation.x = -s * .9;
      armL.rotation.x = -s * .8; armR.rotation.x = s * .8;
      body.rotation.x = .25; break;
    case 'walk':
      legL.rotation.x = s * .5; legR.rotation.x = -s * .5;
      armL.rotation.x = -s * .4; armR.rotation.x = s * .4; break;
    case 'jump': case 'fly':
      legL.rotation.x = -1.1; legR.rotation.x = .3;
      armL.rotation.z = -1.3; armR.rotation.x = -2.6;
      body.rotation.x = mode === 'fly' ? .5 : .2; break;
    case 'swing': case 'carry':
      armR.rotation.x = -3.1;                       // holding the line overhead
      if (mode === 'carry') { armL.rotation.x = -.5; armL.rotation.z = .5; }
      else { armL.rotation.z = -1.0; armL.rotation.x = -.4; }
      legL.rotation.x = -.7 + s * .25; legR.rotation.x = .1 - s * .25; break;
    case 'land':
      body.position.y = 4.2 * me.userData.u;
      body.rotation.x = .6;
      legL.rotation.x = -1.5; legR.rotation.x = -.6;
      armR.rotation.x = -1.2; armL.rotation.z = -.9;
      head.rotation.x = -.4; break;
    case 'climb':
      armL.rotation.x = -2.6 + s * .5; armR.rotation.x = -2.6 - s * .5;
      legL.rotation.x = -.8 - s * .5; legR.rotation.x = -.8 + s * .5; break;
    case 'hero': case 'stand':
      armL.rotation.z = -.18; armR.rotation.z = .18;
      head.rotation.x = -.12; break;
    case 'fight': {
      if (u < .45) {                                   // dash in
        legL.rotation.x = s * 1.0; legR.rotation.x = -s * 1.0;
        armL.rotation.x = -1.2; armR.rotation.x = -1.2; body.rotation.x = .35;
      } else if (u < .75) {                            // strike: punch or kick
        const k = ease((u - .45) / .12);
        if (extra % 2 === 0) { armR.rotation.x = lerp(-1.2, -1.65, k); body.rotation.y = lerp(0, -.5, k); armL.rotation.x = -1.4; }
        else { legR.rotation.x = lerp(0, -1.7, k); body.rotation.x = lerp(0, -.25, k); armL.rotation.z = -1.1; armR.rotation.z = 1.1; }
      } else {                                         // guard
        armL.rotation.x = -1.6; armR.rotation.x = -1.3; legL.rotation.x = -.3; legR.rotation.x = .25;
      }
      break;
    }
    case 'victory':
      armR.rotation.x = -3.0; armR.rotation.z = -.15; armL.rotation.z = -.25;
      head.rotation.x = -.25; break;
    case 'merge':
      armL.rotation.x = -1.3; armL.rotation.z = -.2;   // showing them the way in
      head.rotation.x = .1; break;
    case 'scan':
      armR.rotation.x = -2.5; armR.rotation.z = .35; head.rotation.x = -.15; break;
    case 'wave':
      armL.rotation.z = -2.7 + s * .35; armR.rotation.z = 2.7 - s * .35; break;
    case 'fall':
      armL.rotation.z = -2.4 + s * .6; armR.rotation.z = 2.4 + s * .6;
      legL.rotation.x = -.6 + s * .5; legR.rotation.x = .3 - s * .5; body.rotation.x = -.3; break;
    case 'carried':
      armR.rotation.x = -2.8; armR.rotation.z = -.5;   // holding on to me
      legL.rotation.x = -.5 + s * .15; legR.rotation.x = -.2 - s * .15; break;
  }
}

// a bug: the villain each closed issue stands for
function makeBug() {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: '#1d0f22', roughness: .35, metalness: .6, emissive: '#5a0018', emissiveIntensity: .7 });
  const eye = new THREE.MeshBasicMaterial({ color: new THREE.Color(BUG).multiplyScalar(2.2) });
  const b = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
  g.add(b(.13, .065, .15, shell, 0, .075, 0));
  g.add(b(.09, .055, .06, shell, 0, .08, .095));
  g.add(b(.02, .016, .01, eye, -.024, .092, .127), b(.02, .016, .01, eye, .024, .092, .127));
  g.add(b(.006, .05, .006, shell, -.025, .13, .1), b(.006, .05, .006, shell, .025, .13, .1));
  const legs = [];
  [-1, 1].forEach(side => [-.045, 0, .045].forEach(z => {
    const leg = new THREE.Group();
    leg.position.set(side * .06, .07, z);
    const seg = b(.08, .012, .012, shell, side * .04, 0, 0);
    const foot = b(.012, .07, .012, shell, side * .08, -.035, 0);
    leg.add(seg, foot);
    leg.userData.side = side;
    g.add(leg);
    legs.push(leg);
  }));
  g.userData.legs = legs;
  return g;
}

// ---------------------------------------------------------------- the journey
function planJourney(city, events) {
  const { buildings, peak } = city;
  const byDate = new Map(buildings.map(b => [b.date, b]));
  const evAt = new Map();      // building -> its PRs, issues and reviews
  for (const e of events) {
    const b = byDate.get(e.date);
    if (!b || !['pr', 'issue', 'review'].includes(e.type)) continue;
    if (!evAt.has(b)) evAt.set(b, { pr: [], issue: [], review: [] });
    evAt.get(b)[e.type].push(e);
  }

  // stops: every day with a PR, issue or review, plus the biggest days, in date
  // order; the film always ends on the busiest day
  const stops = [...evAt.keys()].filter(b => b !== peak);
  const room = Math.max(2, 6 - stops.length);
  let added = 0;
  for (const b of buildings.filter(b => b.c > 0 && b !== peak).sort((a, b) => b.c - a.c)) {
    if (added >= room) break;
    if ([...stops, peak].every(s => Math.abs(s.wi - b.wi) >= 2)) { stops.push(b); added++; }
  }
  stops.sort((a, b) => a.date.localeCompare(b.date));
  if (!stops.length || evAt.has(stops[0])) {     // start on a quiet roof, not mid-story
    const first = stops[0] || peak;
    const start = buildings.find(b => b.wi === Math.max(0, first.wi - 3) && b.di === 3) || buildings[0];
    stops.unshift(start);
  }
  stops.push(peak);

  const heightAt = (x, z) => {
    let h = 0;
    for (const b of buildings) if (Math.abs(b.x - x) < b.w / 2 + .05 && Math.abs(b.z - z) < b.d / 2 + .05) h = Math.max(h, b.h);
    return h;
  };
  const segs = [];      // {t0, t1, mode, fn(u)->Vector3, ...}
  let t = 0;
  const add = (dur, mode, fn, extra = {}) => { segs.push({ t0: t, t1: t + dur, mode, fn, ...extra }); t += dur; return segs[segs.length - 1]; };
  const roofPt = b => v3(b.x, b.h, b.z);

  // a true pendulum: a fixed pivot above the middle, the rope's length easing
  // from start to end, fastest at the bottom of the arc, clear of the roofs below
  const makeSwing = (s0, end) => {
    const mid = s0.clone().lerp(end, .5);
    const h = flat(end.clone().sub(s0));
    const d = Math.max(.05, h.length() / 2);
    h.normalize();
    let clear = 0;
    for (let f = .15; f <= .85; f += .07) {
      const p = s0.clone().lerp(end, f);
      clear = Math.max(clear, heightAt(p.x, p.z));
    }
    const ys = Math.min(s0.y, end.y);
    let a = ys - Math.max(clear + .18, .5);
    if (a < .3) a = .3;
    const L = (d * d + a * a) / (2 * a);
    const A = v3(mid.x, Math.max(ys - a + L, Math.max(s0.y, end.y) + .7), mid.z);
    const polar = p => {
      const rel = p.clone().sub(A);
      return { th: Math.atan2(rel.dot(h), -rel.y), r: rel.length() };
    };
    const P0 = polar(s0), P1 = polar(end);
    const fn = u => {
      const e = ease(u);
      const th = lerp(P0.th, P1.th, e), rr = lerp(P0.r, P1.r, e);
      return A.clone().add(h.clone().multiplyScalar(Math.sin(th) * rr)).add(v3(0, -Math.cos(th) * rr, 0));
    };
    return { fn, anchor: A, dur: Math.min(1.9, 1.15 + Math.abs(P1.th - P0.th) * .32) };
  };

  const citizen = [];   // the people I save, one per merged-PR stop
  const bugs = [];      // the villains, one per closed issue (up to 3 a roof)
  const scans = [];     // review scans

  const intro = add(5.2, 'stand', () => roofPt(stops[0]), { stop: stops[0], phase: 'intro' });
  void intro;
  for (let i = 1; i < stops.length; i++) {
    const A = stops[i - 1], B = stops[i];
    const ev = evAt.get(B);
    const dir = flat(v3(B.x - A.x, 0, B.z - A.z)).normalize();
    const edge = v3(A.x + dir.x * A.w * .45, A.h, A.z + dir.z * A.d * .45);
    const from = roofPt(A).add(dir.clone().multiplyScalar(-A.w * .3));
    add(.75, 'run', u => from.clone().lerp(edge, u), { phase: 'run', hop: i });

    // a merged PR: someone slips off the tallest roof next to that day; the last swing catches them
    let save = null;
    if (ev && ev.pr.length) {
      const F = buildings.filter(b => Math.hypot(b.x - B.x, b.z - B.z) < 1.6).sort((a, b) => b.h - a.h)[0];
      const fd = flat(v3(F.x - edge.x, 0, F.z - edge.z)).normalize();
      const ledge = v3(F.x - fd.x * F.w * .44, F.h, F.z - fd.z * F.d * .44);
      const C = v3(F.x - fd.x * (F.w * .5 + .2), Math.max(.75, Math.min(F.h * .55, F.h - .9)), F.z - fd.z * (F.d * .5 + .2));
      save = { F, B, ledge, C, face: fd.clone().negate(), prs: ev.pr };
    }

    const goal = save ? save.C : roofPt(B);
    const dist = Math.hypot(goal.x - edge.x, goal.z - edge.z);
    const n = Math.max(1, Math.min(2, Math.round(dist / 4)));
    let cur = edge.clone();
    for (let k = 0; k < n; k++) {
      const last = k === n - 1;
      let end;
      if (last && save) end = save.C.clone();
      else {
        const tgt = v3(B.x - dir.x * B.w * .55, 0, B.z - dir.z * B.d * .55);
        end = v3(lerp(edge.x, tgt.x, (k + 1) / n), 0, lerp(edge.z, tgt.z, (k + 1) / n));
        end.y = last ? Math.min(B.h + .45, cur.y + 2.2) : Math.max(cur.y, 1.2);
        if (last && B.h + .45 < cur.y - 1.5) end.y = B.h + .45;
      }
      const start = cur.clone();
      const kick = start.clone().lerp(end, .1).add(v3(0, .08, 0));
      add(.3, 'jump', u => start.clone().lerp(kick, u).add(v3(0, Math.sin(u * Math.PI) * .1, 0)),
        { phase: k === 0 ? 'jump' : 'swing', hop: i });
      const sw = makeSwing(kick, end);
      const seg = add(sw.dur, 'swing', sw.fn, { anchor: sw.anchor, phase: last && save ? 'catch' : 'swing', hop: i, k });
      if (last && save) save.tCatch = seg.t1;
      cur = end.clone();
    }

    if (save) {
      // carry them up and over onto the PR's roof
      const onB = v3(B.x - dir.x * B.w * .1, B.h + .5, B.z - dir.z * B.d * .1);
      const sw = makeSwing(cur, onB);
      add(Math.max(1.1, sw.dur), 'carry', sw.fn, { anchor: sw.anchor, phase: 'carry', hop: i, stop: B, ev });
      cur = onB.clone();
    }

    // release, then land on B, or catch its wall and climb if it is too tall
    if (B.h > cur.y + .35) {
      const wall = v3(B.x - dir.x * B.w * .52, cur.y, B.z - dir.z * B.d * .52);
      const c0 = cur.clone();
      add(.5, 'fly', u => c0.clone().lerp(wall, u).add(v3(0, Math.sin(u * Math.PI) * .2, 0)), { phase: 'release', hop: i });
      const climbH = B.h - cur.y;
      add(Math.max(1.2, climbH / 1.8), 'climb', u => wall.clone().add(v3(0, climbH * u, 0)), { phase: 'climb', hop: i, wallDir: dir });
      const top = v3(wall.x, B.h, wall.z);
      add(.4, 'jump', u => top.clone().lerp(roofPt(B), u).add(v3(0, Math.sin(u * Math.PI) * .12, 0)), { phase: 'land', hop: i });
    } else {
      const c0 = cur.clone(), target = roofPt(B);
      add(save ? .5 : .7, 'fly', u => {
        const p = c0.clone().lerp(target, u);
        p.y = lerp(c0.y, target.y, u) + Math.sin(u * Math.PI) * (save ? .2 : .45);
        return p;
      }, { phase: save ? 'carry' : 'release', hop: i, stop: save ? B : undefined, ev: save ? ev : undefined });
    }
    add(.65, 'land', () => roofPt(B), { phase: 'land', hop: i, stop: B, ev });

    if (save) {
      const m = add(2.6, 'merge', () => roofPt(B), { phase: 'merge', hop: i, stop: B, ev, face: dir });
      save.tMerge = m.t0; save.tDone = m.t1;
      save.hatch = v3(B.x + B.w * .2, B.h, B.z - B.d * .2);
      citizen.push(save);
    }

    if (ev && ev.issue.length) {
      const nb = Math.min(3, ev.issue.length);
      let pos = roofPt(B);
      for (let b = 0; b < nb; b++) {
        const ang = Math.atan2(dir.z, dir.x) + (b - (nb - 1) / 2) * 1.5;
        const bp = v3(B.x + Math.cos(ang) * B.w * .3, B.h, B.z + Math.sin(ang) * B.d * .3);
        const p0 = pos.clone();
        const to = bp.clone().sub(p0).setY(0);
        const reach = p0.clone().add(to.clone().multiplyScalar(Math.max(0, (to.length() - .12) / Math.max(to.length(), 1e-6))));
        const seg = add(.95, 'fight', u => p0.clone().lerp(reach, ease(u / .45)),
          { phase: 'fight', hop: i, stop: B, ev, bug: bugs.length, n: b, face: to.clone().normalize() });
        bugs.push({ p: bp, B, hitT: seg.t0 + .95 * .55, away: to.clone().normalize() });
        pos = reach;
      }
      add(1.3, 'victory', () => pos.clone(), { phase: 'victory', hop: i, stop: B, ev });
    }

    if (ev && ev.review.length) {
      const s = add(2.6, 'scan', () => roofPt(B), { phase: 'scan', hop: i, stop: B, ev });
      scans.push({ B, t0: s.t0, t1: s.t1 });
    }
  }
  add(6.0, 'hero', () => roofPt(peak), { phase: 'finale', stop: peak });
  return { segs, duration: t, stops, heightAt, citizen, bugs, scans, evAt };
}

function stateAt(j, t) {
  const seg = j.segs.find(s => t >= s.t0 && t < s.t1) || j.segs[j.segs.length - 1];
  const u = (t - seg.t0) / (seg.t1 - seg.t0);
  const p = seg.fn(clamp01(u));
  const p2 = seg.fn(Math.min(1, u + .05));
  return { seg, u: clamp01(u), p, vel: p2.clone().sub(p) };
}

// where the person I save is, and what they are doing
function citizenAt(c, t) {
  const fall = .95;
  if (t < c.tCatch - fall) return { mode: 'wave', pos: c.ledge, face: c.face };
  if (t < c.tCatch) {
    const u = (t - (c.tCatch - fall)) / fall;
    const out = c.ledge.clone().add(c.face.clone().multiplyScalar(.18 * Math.min(1, u * 3)));
    const p = out.clone().lerp(c.C, u * u);
    p.y = lerp(c.ledge.y, c.C.y, u * u);
    return { mode: 'fall', pos: p, face: c.face };
  }
  if (t < c.tMerge) return { mode: 'carried' };
  if (t < c.tDone) {
    const u = (t - c.tMerge) / (c.tDone - c.tMerge);
    return { mode: u < .5 ? 'walk' : 'stand', u, merging: true };
  }
  return { mode: 'gone' };
}

// ---------------------------------------------------------------- the director
// One shot per phase; each phase type cycles through storyboard angles.
const SHOTS = {
  run: ['side', 'rear'],
  jump: ['midair', 'front-low'],
  swing: ['street-up', 'side-track', 'rear-chase', 'top-down', 'front-low', 'wide'],
  catch: ['catch'],
  carry: ['carry'],
  merge: ['merge'],
  release: ['apex', 'wide', 'side-track'],
  climb: ['profile'],
  land: ['land-close', 'land-low'],
  fight: ['fight-wide', 'fight-close', 'fight-over'],
  victory: ['victory'],
  scan: ['scan'],
};

function makeDirector(j) {
  const counters = {};
  const shots = [];
  // intro: establishing aerial, descent, character introduction
  const intro = j.segs[0];
  shots.push({ t0: 0, t1: 2.6, kind: 'establish' }, { t0: 2.6, t1: 4.2, kind: 'descend' }, { t0: 4.2, t1: intro.t1, kind: 'intro' });
  let last = null;
  for (const s of j.segs.slice(1)) {
    if (s.phase === 'finale') {
      const a = s.t0;
      shots.push({ t0: a, t1: a + 1.8, kind: 'pullback' }, { t0: a + 1.8, t1: a + 4.3, kind: 'orbit' }, { t0: a + 4.3, t1: s.t1, kind: 'hero' });
      continue;
    }
    const key = s.phase;
    // merge consecutive segments of the same phase into one shot
    if (last && last.phase === key && last.hop === s.hop && key !== 'swing' && key !== 'fight') { last.t1 = s.t1; continue; }
    if ((key === 'swing' || key === 'catch') && s.mode === 'jump') { if (last) last.t1 = s.t1; continue; }
    // the landing after a rescue stays on the carry shot
    if (key === 'land' && last && last.phase === 'carry') { last.t1 = s.t1; continue; }
    const list = SHOTS[key] || ['side'];
    counters[key] = (counters[key] || 0) + 1;
    last = { t0: s.t0, t1: s.t1, kind: list[(counters[key] - 1) % list.length], phase: key, hop: s.hop, stop: s.stop, bug: s.bug };
    shots.push(last);
  }
  return shots;
}

function cameraFor(shot, t, j, city) {
  const st = stateAt(j, t);
  const avg = v3(0, 0, 0);
  for (let k = -4; k <= 4; k++) avg.add(stateAt(j, Math.max(0, t + k * .045)).p);
  avg.multiplyScalar(1 / 9);
  const p = avg, look = p.clone().add(v3(0, ME_H * .6, 0));
  let fwd = st.seg.face ? st.seg.face.clone() : flat(st.vel);
  if (fwd.lengthSq() < 1e-6) fwd = v3(1, 0, 0.0001);
  fwd.normalize();
  const side = v3(-fwd.z, 0, fwd.x);
  const u = (t - shot.t0) / Math.max(.001, shot.t1 - shot.t0);
  const cx = (city.extent.x0 + city.extent.x1) / 2, cz = 3;
  let pos, target = look, fov = 50, up = v3(0, 1, 0);
  const roof = shot.stop ? v3(shot.stop.x, shot.stop.h, shot.stop.z) : p;
  switch (shot.kind) {
    case 'establish': {
      const a = -0.95 + u * .3;
      pos = v3(cx + Math.cos(a) * 24, 13 - u * 1.5, cz + Math.sin(a) * 24);
      target = v3(cx, 0, cz); fov = 42; break;
    }
    case 'descend': {
      const s0 = j.stops[0], e = ease(u);
      pos = v3(lerp(s0.x - 10, s0.x - 1.1, e), lerp(14, s0.h + .5, e), lerp(s0.z - 9, s0.z + 1.0, e));
      target = v3(lerp(s0.x, look.x, e), lerp(s0.h, look.y, e), lerp(s0.z, look.z, e)); fov = 48; break;
    }
    case 'intro': pos = look.clone().add(v3(.7 - u * .12, .02, .55 - u * .1)); fov = 40; break;
    case 'side': pos = p.clone().add(side.clone().multiplyScalar(.9)).add(v3(0, .2, 0)); fov = 45; break;
    case 'rear': pos = p.clone().sub(fwd.clone().multiplyScalar(.9)).add(v3(0, .35, 0)); target = p.clone().add(fwd.clone().multiplyScalar(2)); break;
    case 'midair': pos = p.clone().add(side.clone().multiplyScalar(-.95)).add(v3(0, -.25, 0)); fov = 48; break;
    case 'front-low': pos = p.clone().add(fwd.clone().multiplyScalar(1.0)).add(v3(0, -.35, 0)); fov = 52; break;
    case 'street-up': pos = p.clone().add(side.clone().multiplyScalar(.55)).add(fwd.clone().multiplyScalar(.5)).add(v3(0, -1.1, 0)); fov = 62; break;
    case 'side-track': pos = p.clone().add(side.clone().multiplyScalar(1.5)).add(v3(0, .15, 0)); fov = 46; break;
    case 'rear-chase': pos = p.clone().sub(fwd.clone().multiplyScalar(.75)).add(side.clone().multiplyScalar(.25)).add(v3(0, .35, 0));
      target = p.clone().add(fwd.clone().multiplyScalar(2.5)).add(v3(0, -.2, 0)); fov = 58; break;
    case 'top-down': pos = p.clone().add(v3(0, 1.9, 0)); up = fwd.clone(); fov = 55; break;
    case 'wide': pos = p.clone().sub(fwd.clone().multiplyScalar(3.2)).add(side.clone().multiplyScalar(2.6)).add(v3(0, 1.4, 0)); fov = 38; break;
    case 'apex': pos = p.clone().add(side.clone().multiplyScalar(1.0)).add(v3(0, -.45, 0)); fov = 50; break;
    case 'catch': {
      // hold both of us in frame: the person falling from the ledge and me swinging in
      const c = j.citizen.find(c => c.tCatch >= t - .1) || j.citizen[0];
      const ca = citizenAt(c, t);
      const them = (ca.pos || c.C).clone().add(v3(0, ME_H * .5, 0));
      const mid = look.clone().lerp(them, .5);
      const span = look.distanceTo(them);
      const cs = flat(c.face).normalize();
      const cside = v3(-cs.z, 0, cs.x);
      const back = span * .95 + 1.3;
      pos = mid.clone().add(cs.multiplyScalar(back * .75)).add(cside.multiplyScalar(back * .65)).add(v3(0, -.15, 0));
      target = mid; fov = 50; break;
    }
    case 'carry': pos = p.clone().add(side.clone().multiplyScalar(-1.1)).sub(fwd.clone().multiplyScalar(.5)).add(v3(0, .12, 0)); fov = 46; break;
    case 'merge': {
      const a = u * .9 + Math.atan2(fwd.z, fwd.x) + 1.2;
      pos = roof.clone().add(v3(Math.cos(a) * 1.25, .55, Math.sin(a) * 1.25));
      target = roof.clone().add(v3(0, .18 + u * .3, 0)); fov = 50; break;
    }
    case 'fight-wide': {
      const a = Math.atan2(fwd.z, fwd.x) + 2.0 + u * .35;
      pos = roof.clone().add(v3(Math.cos(a) * 1.35, .75, Math.sin(a) * 1.35));
      target = roof.clone().add(v3(0, .08, 0)); fov = 46; break;
    }
    case 'fight-close': pos = look.clone().add(side.clone().multiplyScalar(.55)).sub(fwd.clone().multiplyScalar(.25)).add(v3(0, .05, 0));
      target = look.clone().add(fwd.clone().multiplyScalar(.15)); fov = 50; break;
    case 'fight-over': {
      const bp = j.bugs[shot.bug]?.p || roof;
      const away = flat(bp.clone().sub(look)).normalize();
      pos = bp.clone().add(away.multiplyScalar(.4)).add(v3(0, .12, 0)).add(side.clone().multiplyScalar(.12));
      target = look.clone(); fov = 52; break;
    }
    case 'victory': pos = look.clone().add(fwd.clone().multiplyScalar(.55)).add(side.clone().multiplyScalar(.2)).add(v3(0, -.1, 0)); fov = 52;
      target = look.clone().add(v3(0, .06, 0)); break;
    case 'scan': {
      const a = .6 + u * .5;
      pos = v3(roof.x + Math.cos(a) * 2.6, roof.y * .6 + .9, roof.z + Math.sin(a) * 2.6);
      target = v3(roof.x, roof.y * .55, roof.z); fov = 48; break;
    }
    case 'profile': {
      const wd = j.segs.find(s => s.t0 <= t && t < s.t1)?.wallDir || fwd;
      const wside = v3(-wd.z, 0, wd.x);
      pos = p.clone().add(wside.multiplyScalar(1.0)).sub(wd.clone().multiplyScalar(.55)).add(v3(0, .1, 0)); fov = 50; break;
    }
    case 'land-close': pos = look.clone().add(fwd.clone().multiplyScalar(.6)).add(side.clone().multiplyScalar(.25)); fov = 45; break;
    case 'land-low': pos = look.clone().add(fwd.clone().multiplyScalar(.75)).add(v3(0, -.08, 0)); fov = 55; break;
    case 'pullback': {
      const e = ease(u);
      pos = look.clone().add(v3(lerp(.6, 9, e), lerp(.1, 6.5, e), lerp(.5, 8, e))); fov = lerp(45, 40, e); break;
    }
    case 'orbit': {
      const a = u * Math.PI * 1.1 + .4;
      pos = look.clone().add(v3(Math.cos(a) * 1.3, .45, Math.sin(a) * 1.3)); fov = 45; break;
    }
    case 'hero': {
      const e = ease(Math.min(1, u * 1.5));
      pos = look.clone().add(v3(.45, lerp(-.2, -.1, e), lerp(.85, .65, e))); fov = 50;
      target = look.clone().add(v3(0, .05, 0)); break;
    }
    default: pos = p.clone().add(v3(1, .4, 1));
  }
  // if a building sits between the lens and me, try the mirror angle on my other side
  const FREE = ['establish', 'descend', 'pullback', 'top-down', 'scan', 'merge', 'fight-wide'];
  if (!FREE.includes(shot.kind)) {
    const blocked = (a, b) => {
      if (a.y < .05) return true;
      if (j.heightAt(a.x, a.z) > a.y - .03 && shot.kind !== 'street-up') return true;
      for (let f = .12; f <= .9; f += .06) {
        const q = a.clone().lerp(b, f);
        if (j.heightAt(q.x, q.z) > q.y + .02) return true;
      }
      return false;
    };
    if (blocked(pos, target)) {
      const m = v3(2 * look.x - pos.x, pos.y, 2 * look.z - pos.z);
      const m2 = m.clone(); if (shot.kind === 'street-up') m2.y = Math.max(m2.y, .25);
      if (!blocked(m2, target)) pos = m2;
      else if (shot.kind === 'street-up') pos = p.clone().add(side.clone().multiplyScalar(-1.2)).add(v3(0, .3, 0));
    }
  }
  // keep the lens out of buildings and above the street
  const h = j.heightAt(pos.x, pos.z);
  if (pos.y < h + .12) pos.y = h + .12;
  return { pos, target, fov, up };
}

// how much bigger to draw a figure so it still reads in a wide shot
function cheat(camera, fov, at, height, share, max) {
  const dist = camera.position.distanceTo(at);
  const onScreen = height / (2 * dist * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
  return Math.min(max, Math.max(1, share / onScreen));
}

// ---------------------------------------------------------------- setup + render
let R;
window.__setup = (days, login, events = []) => {
  // days: [{date:"YYYY-MM-DD", c:n}], oldest first; group into Sunday-start weeks like GitHub
  const weeks = [];
  days.forEach(d => {
    const wd = new Date(d.date + 'T00:00:00Z').getUTCDay();
    if (!weeks.length || wd === 0) weeks.push(new Array(7).fill(null));
    weeks[weeks.length - 1][wd] = d;
  });
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(WIDTH, HEIGHT);
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .95;
  document.getElementById('stage').prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#0c2026', 0.03);
  scene.add(new THREE.HemisphereLight('#6fa3b8', '#05090b', .55));
  const moon = new THREE.DirectionalLight('#b8d8ff', .9);
  moon.position.set(-20, 30, 12);
  scene.add(moon);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(220, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, fog: false, depthWrite: false,
    uniforms: { top: { value: new THREE.Color('#03070c') }, mid: { value: new THREE.Color('#0b2a33') }, bottom: { value: new THREE.Color('#0c2026') } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top, mid, bottom; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0. ? mix(mid, top, pow(h, .6)) : bottom; gl_FragColor = vec4(c, 1.); }',
  }));
  scene.add(sky);
  const stars = new THREE.BufferGeometry();
  const sr = rng(5), sp = [];
  for (let k = 0; k < 900; k++) {
    const a = sr() * Math.PI * 2, e = .12 + sr() * 1.3;
    sp.push(Math.cos(a) * Math.cos(e) * 200, Math.sin(e) * 200, Math.sin(a) * Math.cos(e) * 200);
  }
  stars.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: '#cfe3ff', size: 1.6, sizeAttenuation: false, fog: false })));
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(5.5, 48), new THREE.MeshBasicMaterial({ color: '#aebfd6', fog: false }));
  moonDisc.position.set(-110, 120, -120);
  moonDisc.lookAt(0, 0, 0);
  scene.add(moonDisc);
  const city = buildCity(scene, weeks);
  const life = addLife(scene, city);
  const me = makeMe();
  scene.add(me);
  const key = new THREE.PointLight('#ffd9b5', 1.6, 2.2, 1.2);
  const rimL = new THREE.PointLight('#5cf2ff', 1.4, 2.0, 1.2);
  scene.add(key, rimL);
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, 1, 6), new THREE.MeshBasicMaterial({ color: '#b9c6cc' }));
  scene.add(rope);

  const j = planJourney(city, events);

  // the people I save, with a hatch and a beam on the roof they merge into
  const saves = j.citizen.map(c => {
    const fig = makeCitizen();
    scene.add(fig);
    const hatch = new THREE.Mesh(new THREE.BoxGeometry(.12, .03, .12),
      new THREE.MeshStandardMaterial({ color: '#1a1226', emissive: MERGED, emissiveIntensity: .9 }));
    hatch.position.copy(c.hatch).add(v3(0, .015, 0));
    scene.add(hatch);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(.07, .1, 4, 16, 1, true).translate(0, 2, 0), glow(MERGED, 0));
    beam.position.copy(c.hatch);
    scene.add(beam);
    const light = new THREE.PointLight(MERGED, 0, 2.2, 1.4);
    light.position.copy(c.hatch).add(v3(0, .3, 0));
    scene.add(light);
    return { c, fig, beam, light };
  });

  // the bugs, their debris, and a red glow on the roofs they infest
  const cube = new THREE.BoxGeometry(.022, .022, .022);
  const debrisMats = [new THREE.MeshBasicMaterial({ color: new THREE.Color(BUG).multiplyScalar(1.8) }), new THREE.MeshBasicMaterial({ color: '#ffd6de' })];
  const villains = j.bugs.map((b, i) => {
    const fig = makeBug();
    fig.position.copy(b.p);
    scene.add(fig);
    const r = rng(300 + i);
    const debris = Array.from({ length: 14 }, (_, k) => {
      const m = new THREE.Mesh(cube, debrisMats[k % 2]);
      m.visible = false;
      scene.add(m);
      return { m, v: v3(r() - .5, r() * .9 + .2, r() - .5).normalize().multiplyScalar(.25 + r() * .3), spin: r() * 9 };
    });
    return { b, fig, debris };
  });
  const infested = [...new Set(j.bugs.map(b => b.B))].slice(0, 3).map(B => {
    const light = new THREE.PointLight(BUG, 1.2, 1.8, 1.5);
    light.position.set(B.x, B.h + .35, B.z);
    scene.add(light);
    return { B, light, clearT: Math.max(...j.bugs.filter(b => b.B === B).map(b => b.hitT)) + .6 };
  });

  // review scans: a wireframe and a sweeping ring around the building
  const scanners = j.scans.map(s => {
    const { B } = s;
    const wire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(B.w + .03, B.h, B.d + .03).translate(0, B.h / 2, 0)),
      new THREE.LineBasicMaterial({ color: new THREE.Color(SCAN).multiplyScalar(1.6), transparent: true }));
    wire.position.set(B.x, 0, B.z);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(B.w + .12, .02, B.d + .12), glow(SCAN, .55));
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(B.w + .1, B.d + .1).rotateX(-Math.PI / 2), glow(SCAN, .12));
    scene.add(wire, ring, plane);
    return { s, wire, ring, plane };
  });

  const camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, .03, 300);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(WIDTH, HEIGHT), .55, .4, .5));
  composer.addPass(new OutputPass());

  const shots = makeDirector(j);
  const total = days.reduce((a, d) => a + d.c, 0);
  const prs = events.filter(e => e.type === 'pr').length, issues = events.filter(e => e.type === 'issue').length;
  const reviews = events.filter(e => e.type === 'review').length;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  document.getElementById('tag').textContent = [`@${login}`, `${total} contributions`,
    prs && `${plural(prs, 'PR')} merged`, issues && `${plural(issues, 'issue')} closed`, reviews && plural(reviews, 'review')]
    .filter(Boolean).join(' · ');
  window.__plan = () => shots.map(s => `${(s.t0 * FPS) | 0}-${(s.t1 * FPS) | 0} ${s.kind}${s.stop ? ' ' + s.stop.date : ''}`).join('\n');
  R = { renderer, scene, camera, composer, city, me, rope, j, shots, key, rimL, life, saves, villains, infested, scanners };
  return Math.ceil(j.duration * FPS);
};

const fmt = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function caption(seg, city) {
  const stop = seg.stop, ev = seg.ev;
  const dot = c => `<i style="background:${c}"></i>`;
  if (ev && ev.pr.length && ['carry', 'merge', 'land'].includes(seg.phase)) {
    const p = ev.pr[0];
    return `${dot(MERGED)}PR #${p.number} merged<small>${p.repo} · ${fmt(p.date)}</small>`;
  }
  if (ev && ev.issue.length && ['fight', 'victory', 'land'].includes(seg.phase)) {
    const repos = [...new Set(ev.issue.map(e => e.repo))];
    const nums = ev.issue.map(e => `#${e.number}`).sort().join(', ');
    const head = ev.issue.length === 1 ? `Issue ${nums} closed` : `${ev.issue.length} issues closed`;
    return `${dot(BUG)}${head}<small>${repos.join(', ')}${ev.issue.length > 1 ? ` ${nums}` : ''} · ${fmt(ev.issue[0].date)}</small>`;
  }
  if (ev && ev.review.length && seg.phase === 'scan') {
    const r = ev.review[0];
    return `${dot(SCAN)}Reviewed PR #${r.number}<small>${r.repo} · ${fmt(r.date)}</small>`;
  }
  if (stop && (seg.mode === 'land' || seg.mode === 'hero' || seg.phase === 'intro')) {
    return `${fmt(stop.date)}<small>${stop.c} contribution${stop.c === 1 ? '' : 's'}${stop === city.peak ? ' · busiest day of the year' : ''}</small>`;
  }
  return null;
}

window.__frame = (i) => {
  const { camera, composer, me, rope, j, shots, city, key, rimL, life, saves, villains, infested, scanners } = R;
  const t = i / FPS;
  const st = stateAt(j, t);
  const seg = st.seg;

  // camera first: how big I look depends on how far away it is
  const shot = shots.find(s => t >= s.t0 && t < s.t1) || shots[shots.length - 1];
  const cam = cameraFor(shot, t, j, city);
  camera.position.copy(cam.pos);
  camera.up.copy(cam.up);
  camera.fov = cam.fov;
  camera.updateProjectionMatrix();
  camera.lookAt(cam.target);

  // never smaller than MIN_SCREEN of the frame height: close shots are true scale,
  // wide shots cheat me bigger so I still read as the hero
  const k = cheat(camera, cam.fov, st.p.clone().add(v3(0, ME_H * .5, 0)), ME_H, MIN_SCREEN, MAX_CHEAT);
  me.scale.setScalar(k);
  const H = ME_H * k;

  // place and pose me
  let fwd = seg.face ? seg.face.clone() : flat(st.vel);
  if (fwd.lengthSq() < 1e-6) fwd = seg.mode === 'hero' ? v3(.6, 0, .8) : v3(1, 0, 0);
  fwd.normalize();
  me.position.copy(st.p);
  me.quaternion.identity();
  rope.visible = false;
  if ((seg.mode === 'swing' || seg.mode === 'carry') && seg.anchor) {
    const hand = st.p.clone().add(v3(0, ME_H * .95, 0));
    const ropeDir = seg.anchor.clone().sub(hand).normalize();
    const Y = ropeDir, Z = fwd.clone().sub(Y.clone().multiplyScalar(fwd.dot(Y))).normalize(), X = Y.clone().cross(Z);
    me.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    me.position.copy(hand.clone().sub(Y.clone().multiplyScalar(H * .95)));
    const len = seg.anchor.distanceTo(hand);
    rope.visible = true;
    rope.scale.set(Math.min(k, 3), len, Math.min(k, 3));
    rope.position.copy(hand.clone().lerp(seg.anchor, .5));
    rope.quaternion.setFromUnitVectors(v3(0, 1, 0), ropeDir);
  } else if (seg.mode === 'climb' && seg.wallDir) {
    me.rotation.y = Math.atan2(seg.wallDir.x, seg.wallDir.z);
    me.position.sub(seg.wallDir.clone().multiplyScalar(.04 * (k - 1)));   // stay on the wall's face
  } else {
    me.rotation.y = Math.atan2(fwd.x, fwd.z);
  }
  pose(me, seg.mode, t * 1.8, st.u, seg.n || 0);

  // the people I save
  for (const s of saves) {
    const c = citizenAt(s.c, t);
    const fig = s.fig;
    fig.visible = c.mode !== 'gone';
    fig.scale.setScalar(1);
    if (c.mode === 'carried') {
      // hanging from my left arm, in my own frame so they scale with me
      if (fig.parent !== me) me.add(fig);
      const u = ME_H / 18;
      fig.position.set(-4.2 * u, -2.5 * u, 1.2 * u);
      fig.rotation.set(0, .5, 0);
    } else {
      if (fig.parent !== R.scene) R.scene.add(fig);
      fig.rotation.set(0, 0, 0);
      if (c.merging) {
        const startP = me.position.clone().add(v3(-fwd.z, 0, fwd.x).multiplyScalar(.1));
        const p = startP.clone().lerp(s.c.hatch, ease(c.u / .5));
        fig.position.copy(p);
        const to = s.c.hatch.clone().sub(startP);
        fig.rotation.y = Math.atan2(to.x, to.z);
        if (c.u > .5) fig.scale.setScalar(Math.max(.001, 1 - ease((c.u - .5) / .35)));
        fig.position.y += Math.max(0, c.u - .55) * .25;
      } else if (c.pos) {
        fig.position.copy(c.pos);
        fig.rotation.y = Math.atan2(c.face.x, c.face.z);
        fig.scale.setScalar(cheat(camera, cam.fov, c.pos, ME_H, MIN_SCREEN * .8, MAX_CHEAT));
      }
    }
    pose(fig, c.mode, t * (c.mode === 'fall' ? 3 : 1.6), c.u || 0);
    // the merge: a beam up from the hatch, then a calm afterglow
    const m = (t - s.c.tMerge) / (s.c.tDone - s.c.tMerge);
    const flash = m < .45 ? 0 : m < .75 ? ease((m - .45) / .3) : Math.max(.25, 1 - (m - .75) * 1.6);
    s.beam.material.opacity = m < 0 ? 0 : .5 * flash;
    s.light.intensity = m < 0 ? 0 : 2.5 * flash;
    const rim = s.c.B.rim;
    if (rim) rim.material.color.set(m > .6 ? MERGED : GREENS[s.c.B.lvl]);
  }

  // the bugs: scuttle, get hit, fly off, burst
  for (const v of villains) {
    const { b, fig, debris } = v;
    const tau = t - b.hitT;
    const toMe = me.position.clone().sub(b.p);
    if (tau < 0) {
      fig.visible = true;
      fig.position.copy(b.p).add(v3(0, Math.abs(Math.sin(t * 9 + b.p.x)) * .015, 0));
      fig.rotation.set(0, Math.atan2(toMe.x, toMe.z) + Math.sin(t * 5 + b.p.z) * .25, 0);
      fig.userData.legs.forEach((l, n) => { l.rotation.z = l.userData.side * Math.sin(t * 22 + n * 2) * .35; });
      const kb = cheat(camera, cam.fov, b.p, .07, MIN_SCREEN * .45, 5);
      fig.scale.setScalar(.55 * kb);
      debris.forEach(d => { d.m.visible = false; });
    } else if (tau < .4) {
      fig.visible = true;
      const s = tau;
      fig.position.copy(b.p).add(b.away.clone().multiplyScalar(s * 1.6)).add(v3(0, s * 1.4 - s * s * 2.2, 0));
      fig.rotation.set(s * 14, fig.rotation.y, s * 9);
      debris.forEach(d => { d.m.visible = false; });
    } else {
      fig.visible = false;
      const s = tau - .4, burst = b.p.clone().add(b.away.clone().multiplyScalar(.64)).add(v3(0, .21, 0));
      debris.forEach(d => {
        d.m.visible = s < .8;
        d.m.position.copy(burst).add(d.v.clone().multiplyScalar(s * 1.6)).add(v3(0, -s * s * .9, 0));
        d.m.rotation.set(s * d.spin, s * d.spin * .7, 0);
        d.m.scale.setScalar(Math.max(.001, 1 - s / .8));
      });
    }
  }
  for (const f of infested) {
    const alive = t < f.clearT;
    f.light.intensity = alive ? 1.0 + .5 * Math.sin(t * 7) : Math.max(0, 1 - (t - f.clearT) * 2);
    if (f.B.rim) f.B.rim.material.color.set(alive ? BUG : GREENS[f.B.lvl]);
  }

  // review scans
  for (const sc of scanners) {
    const on = t >= sc.s.t0 && t < sc.s.t1;
    const u = (t - sc.s.t0) / (sc.s.t1 - sc.s.t0);
    sc.wire.visible = sc.ring.visible = sc.plane.visible = on;
    if (on) {
      const y = sc.s.B.h * (1 - Math.abs(Math.sin(u * Math.PI * 1.5)));
      sc.ring.position.set(sc.s.B.x, y, sc.s.B.z);
      sc.plane.position.set(sc.s.B.x, y, sc.s.B.z);
      sc.wire.material.opacity = .4 + .5 * Math.sin(u * Math.PI);
    }
  }

  life(t);
  // blink the beacon on the tallest day
  city.beacon.visible = Math.floor(t * 2) % 2 === 0;

  // key and rim lights scale with me
  const centre = me.position.clone().add(v3(0, H * .55, 0));
  const toCam = flat(camera.position.clone().sub(centre)).normalize();
  key.position.copy(centre).add(toCam.clone().multiplyScalar(.45 * k)).add(v3(0, .35 * k, 0));
  rimL.position.copy(centre).sub(toCam.clone().multiplyScalar(.4 * k)).add(v3(0, .2 * k, 0));
  key.distance = 2.2 * k;
  rimL.distance = 2.0 * k;
  key.intensity = 1.6 * Math.min(k, 4);
  rimL.intensity = 1.4 * Math.min(k, 4);
  composer.render();

  const hud = document.getElementById('hud');
  const text = shot.kind === 'establish' ? null : caption(seg, city);
  if (text) { hud.innerHTML = text; hud.style.opacity = 1; } else hud.style.opacity = 0;
  return shot.kind;
};
window.__ready = true;
