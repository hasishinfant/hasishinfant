// Living contribution city: a year of GitHub contributions as a night city,
// with a tiny voxel me running, swinging and climbing across it, filmed
// shot by shot. Deterministic: frame i always renders the same image.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const WIDTH = 640, HEIGHT = 360, FPS = 12;
const CELL = 1, FOOT = 0.74, AVENUE = 0.7;
const GREENS = [null, '#0e6b35', '#19a347', '#34d058', '#7dffa0'];
const ME_H = 0.22;
const MIN_SCREEN = 0.1;    // smallest I may look, as a share of frame height
const MAX_CHEAT = 11;      // ...but never more than 11x true scale

// ---------------------------------------------------------------- helpers
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t)));
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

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
  t.anisotropy = 4;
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
      // roof details on lit buildings: a parapet glow line and a rooftop box
      if (day.c) {
        const rim = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, .001, d)),
          new THREE.LineBasicMaterial({ color: GREENS[lvl] }));
        rim.position.set(x, h + .002, di * CELL);
        scene.add(rim);
        const unit = new THREE.Mesh(new THREE.BoxGeometry(w * .3, .09, d * .25), roofMat);
        unit.position.set(x - w * .15, h + .045, di * CELL + d * .2);
        scene.add(unit);
      }
      buildings.push({ x, z: di * CELL, w, d, h, c: day.c, date: day.date, lvl, wi, di });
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

  return { buildings, peak, beacon, extent, colX };
}

// ---------------------------------------------------------------- tiny me
function makeMe() {
  const u = ME_H / 18;
  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: .7 });
  const SKIN = mat('#a8714f'), HAIR = mat('#141018'), TEE = mat('#1d1b26'), JEANS = mat('#3d4f7a');
  const SHOE = new THREE.MeshStandardMaterial({ color: '#f4f1ea', emissive: '#f4f1ea', emissiveIntensity: .25 });
  const GLASS = new THREE.MeshStandardMaterial({ color: '#dff6ff', emissive: '#bfefff', emissiveIntensity: .9 });
  const BEARD = mat('#2a1f22');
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
  [[-1.6, 5.6, 1.2], [.2, 5.8, -1], [1.7, 5.5, .8], [-.6, 5.5, 1.9], [1.1, 5.7, -1.9], [-1.9, 5.3, -1.4]]
    .forEach(([x, y, z]) => head.add(box(1.5, 1.4, 1.5, HAIR, x, y, z)));
  head.add(box(4.2, 1.5, 1.2, BEARD, 0, .9, 1.6));
  head.add(box(1.3, .9, .3, GLASS, -.95, 2.6, 2.1));
  head.add(box(1.3, .9, .3, GLASS, .95, 2.6, 2.1));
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

function pose(me, mode, ph) {
  const { body, armL, armR, legL, legR, head } = me.userData;
  [armL, armR, legL, legR, body, head].forEach(p => p.rotation.set(0, 0, 0));
  body.position.y = 7 * me.userData.u;
  const s = Math.sin(ph * Math.PI * 2);
  if (mode === 'run') {
    legL.rotation.x = s * .9; legR.rotation.x = -s * .9;
    armL.rotation.x = -s * .8; armR.rotation.x = s * .8;
    body.rotation.x = .25;
  } else if (mode === 'jump' || mode === 'fly') {
    legL.rotation.x = -1.1; legR.rotation.x = .3;
    armL.rotation.z = -1.3; armR.rotation.x = -2.6;
    body.rotation.x = mode === 'fly' ? .5 : .2;
  } else if (mode === 'swing') {
    armR.rotation.x = -3.1;                       // holding the line overhead
    armL.rotation.z = -1.0; armL.rotation.x = -.4;
    legL.rotation.x = -.7 + s * .25; legR.rotation.x = .1 - s * .25;
  } else if (mode === 'land') {
    body.position.y = 4.2 * me.userData.u;
    body.rotation.x = .6;
    legL.rotation.x = -1.5; legR.rotation.x = -.6;
    armR.rotation.x = -1.2; armL.rotation.z = -.9;
    head.rotation.x = -.4;
  } else if (mode === 'climb') {
    armL.rotation.x = -2.6 + s * .5; armR.rotation.x = -2.6 - s * .5;
    legL.rotation.x = -.8 - s * .5; legR.rotation.x = -.8 + s * .5;
  } else if (mode === 'hero') {
    armL.rotation.z = -.18; armR.rotation.z = .18;
    head.rotation.x = -.12;
  }
}

// ---------------------------------------------------------------- the journey
function planJourney(city) {
  const { buildings, peak } = city;
  // stops: the biggest days, spread across the year, in date order, ending on the peak
  const lit = buildings.filter(b => b.c > 0).sort((a, b) => b.c - a.c);
  const stops = [];
  for (const b of lit) {
    if (stops.every(s => Math.abs(s.wi - b.wi) >= 5)) stops.push(b);
    if (stops.length === 5) break;
  }
  if (!stops.includes(peak)) stops.push(peak);
  stops.sort((a, b) => a.date.localeCompare(b.date));
  while (stops[stops.length - 1] !== peak) stops.pop();

  const heightAt = (x, z) => {
    let h = 0;
    for (const b of buildings) if (Math.abs(b.x - x) < b.w / 2 + .05 && Math.abs(b.z - z) < b.d / 2 + .05) h = Math.max(h, b.h);
    return h;
  };
  const segs = [];      // {t0, t1, mode, pos(t)->Vector3, anchor?, stop?}
  let t = 0;
  const add = (dur, mode, fn, extra = {}) => { segs.push({ t0: t, t1: t + dur, mode, fn, ...extra }); t += dur; };
  const roofPt = b => v3(b.x, b.h, b.z);

  add(5.2, 'stand', () => roofPt(stops[0]), { stop: stops[0], phase: 'intro' });
  for (let i = 1; i < stops.length; i++) {
    const A = stops[i - 1], B = stops[i];
    const dir = v3(B.x - A.x, 0, B.z - A.z).normalize();
    const edge = v3(A.x + dir.x * A.w * .45, A.h, A.z + dir.z * A.d * .45);
    const from = roofPt(A).add(dir.clone().multiplyScalar(-A.w * .3));
    add(.7, 'run', u => from.clone().lerp(edge, u), { phase: 'run', hop: i });
    // swings along the way, each hanging from the tallest building near its middle
    const target = roofPt(B);
    const dist = Math.hypot(B.x - edge.x, B.z - edge.z);
    const n = Math.max(1, Math.min(2, Math.round(dist / 4)));
    let cur = edge.clone();
    for (let k = 0; k < n; k++) {
      const frac0 = k / n, frac1 = (k + 1) / n;
      const end = v3(lerp(edge.x, B.x - dir.x * B.w * .55, frac1), 0, lerp(edge.z, B.z - dir.z * B.d * .55, frac1));
      const mid = cur.clone().lerp(end, .5);
      const near = buildings.filter(b => Math.hypot(b.x - mid.x, b.z - mid.z) < 1.6).sort((a, b) => b.h - a.h)[0];
      const top = Math.max(A.h, B.h) + 1.0;
      const anchor = near && near.h > top - .6 ? v3(near.x, near.h, near.z) : v3(mid.x, top + 1.2, mid.z);
      const low = Math.max(.55, Math.min(cur.y, B.h) - .9);
      const endY = k === n - 1 ? Math.max(B.h + .45, low + .6) : Math.max(cur.y, low + .8);
      end.y = endY;
      const start = cur.clone();
      const hand = h => h.clone().add(v3(0, ME_H * .95, 0));
      add(.35, 'jump', u => start.clone().lerp(start.clone().lerp(end, .12), u).add(v3(0, Math.sin(u * Math.PI) * .12, 0)),
        { phase: k === 0 ? 'jump' : 'swing', hop: i });
      const s0 = segs[segs.length - 1].fn(1);
      add(1.4, 'swing', u => {
        const e = ease(u);
        const p = s0.clone().lerp(end, e);
        p.y = lerp(s0.y, end.y, e) - (Math.min(s0.y, end.y) - low) * Math.sin(Math.PI * e) * 1.0;
        return p;
      }, { anchor, phase: 'swing', hop: i, k, hand });
      cur = end.clone();
    }
    // release at the apex, then land on B, or catch its wall and climb if it is too tall
    if (B.h > cur.y + .35) {
      const wall = v3(B.x - dir.x * B.w * .52, cur.y, B.z - dir.z * B.d * .52);
      const c0 = cur.clone();
      add(.55, 'fly', u => c0.clone().lerp(wall, u).add(v3(0, Math.sin(u * Math.PI) * .25, 0)), { phase: 'release', hop: i });
      const climbH = B.h - cur.y;
      add(Math.max(1.2, climbH / 1.6), 'climb', u => wall.clone().add(v3(0, climbH * u, 0)), { phase: 'climb', hop: i, wallDir: dir });
      const top = v3(wall.x, B.h, wall.z);
      add(.4, 'jump', u => top.clone().lerp(roofPt(B), u).add(v3(0, Math.sin(u * Math.PI) * .12, 0)), { phase: 'land', hop: i });
    } else {
      const c0 = cur.clone();
      add(.75, 'fly', u => {
        const p = c0.clone().lerp(target, u);
        p.y = lerp(c0.y, target.y, u) + Math.sin(u * Math.PI) * .55;
        return p;
      }, { phase: 'release', hop: i });
    }
    add(.7, 'land', () => roofPt(B), { phase: 'land', hop: i, stop: B });
  }
  add(6.0, 'hero', () => roofPt(peak), { phase: 'finale', stop: peak });
  return { segs, duration: t, stops, heightAt };
}

function stateAt(j, t) {
  const seg = j.segs.find(s => t >= s.t0 && t < s.t1) || j.segs[j.segs.length - 1];
  const u = (t - seg.t0) / (seg.t1 - seg.t0);
  const p = seg.fn(Math.min(1, Math.max(0, u)));
  const p2 = seg.fn(Math.min(1, u + .05));
  return { seg, u, p, vel: p2.clone().sub(p) };
}

// ---------------------------------------------------------------- the director
// One shot per phase; each phase type cycles through storyboard angles.
const SHOTS = {
  run: ['side', 'rear'],
  jump: ['midair', 'front-low'],
  swing: ['street-up', 'side-track', 'rear-chase', 'top-down', 'front-low', 'wide'],
  release: ['apex', 'wide', 'side-track'],
  climb: ['profile'],
  land: ['land-close', 'land-low'],
};

function makeDirector(j, city) {
  const counters = {};
  const shots = [];
  // intro: establishing aerial, descent, character introduction
  const intro = j.segs[0];
  shots.push({ t0: 0, t1: 2.4, kind: 'establish' }, { t0: 2.4, t1: 4.0, kind: 'descend' }, { t0: 4.0, t1: intro.t1, kind: 'intro' });
  let last = null;
  for (const s of j.segs.slice(1)) {
    if (s.phase === 'finale') {
      const a = s.t0;
      shots.push({ t0: a, t1: a + 1.8, kind: 'pullback' }, { t0: a + 1.8, t1: a + 4.3, kind: 'orbit' }, { t0: a + 4.3, t1: s.t1, kind: 'hero' });
      continue;
    }
    const key = s.phase;
    // merge consecutive segments of the same phase into one shot
    if (last && last.phase === key && last.hop === s.hop && key !== 'swing') { last.t1 = s.t1; continue; }
    if (key === 'swing' && s.mode === 'jump') { if (last) last.t1 = s.t1; continue; }
    const list = SHOTS[key] || ['side'];
    counters[key] = (counters[key] || 0) + 1;
    last = { t0: s.t0, t1: s.t1, kind: list[(counters[key] - 1) % list.length], phase: key, hop: s.hop };
    shots.push(last);
  }
  return shots;
}

function cameraFor(shot, t, j, city) {
  const st = stateAt(j, t);
  const avg = v3(0, 0, 0);
  for (let k = -3; k <= 3; k++) avg.add(stateAt(j, Math.max(0, t + k * .06)).p);
  avg.multiplyScalar(1 / 7);
  const p = avg, look = p.clone().add(v3(0, ME_H * .6, 0));
  let fwd = st.vel.clone().setY(0);
  if (fwd.lengthSq() < 1e-6) fwd = v3(1, 0, 0.0001);
  fwd.normalize();
  const side = v3(-fwd.z, 0, fwd.x);
  const u = (t - shot.t0) / Math.max(.001, shot.t1 - shot.t0);
  const cx = (city.extent.x0 + city.extent.x1) / 2, cz = 3;
  let pos, target = look, fov = 50, up = v3(0, 1, 0);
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
    case 'intro': pos = look.clone().add(v3(.7, .02, .55)); fov = 40; break;
    case 'side': pos = p.clone().add(side.clone().multiplyScalar(.9)).add(v3(0, .2, 0)); fov = 45; break;
    case 'rear': pos = p.clone().sub(fwd.clone().multiplyScalar(.9)).add(v3(0, .35, 0)); target = p.clone().add(fwd.clone().multiplyScalar(2)); break;
    case 'midair': pos = p.clone().add(side.clone().multiplyScalar(-.95)).add(v3(0, -.25, 0)); fov = 48; break;
    case 'front-low': pos = p.clone().add(fwd.clone().multiplyScalar(1.0)).add(v3(0, -.35, 0)); fov = 52; break;
    case 'street-up': {
      pos = p.clone().add(side.clone().multiplyScalar(.55)).add(fwd.clone().multiplyScalar(.5)).add(v3(0, -1.1, 0)); fov = 62; break;
    }
    case 'side-track': pos = p.clone().add(side.clone().multiplyScalar(1.5)).add(v3(0, .15, 0)); fov = 46; break;
    case 'rear-chase': pos = p.clone().sub(fwd.clone().multiplyScalar(.75)).add(side.clone().multiplyScalar(.25)).add(v3(0, .35, 0));
      target = p.clone().add(fwd.clone().multiplyScalar(2.5)).add(v3(0, -.2, 0)); fov = 58; break;
    case 'top-down': pos = p.clone().add(v3(0, 1.9, 0)); up = fwd.clone(); fov = 55; break;
    case 'wide': pos = p.clone().sub(fwd.clone().multiplyScalar(3.2)).add(side.clone().multiplyScalar(2.6)).add(v3(0, 1.4, 0)); fov = 38; break;
    case 'apex': pos = p.clone().add(side.clone().multiplyScalar(1.0)).add(v3(0, -.45, 0)); fov = 50; break;
    case 'profile': {
      const wd = j.segs.find(s => s.t0 <= t && t < s.t1)?.wallDir || fwd;
      const wside = v3(-wd.z, 0, wd.x);
      pos = p.clone().add(wside.multiplyScalar(1.0)).sub(wd.clone().multiplyScalar(.55)).add(v3(0, .1, 0)); fov = 50; break;
    }
    case 'land-close': pos = look.clone().add(fwd.clone().multiplyScalar(.6)).add(side.clone().multiplyScalar(.25)).add(v3(0, .0, 0)); fov = 45; break;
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
  // keep the lens out of buildings (except the street shot, which lives on a street)
  if (shot.kind !== 'street-up') {
    const h = j.heightAt(pos.x, pos.z);
    if (pos.y < h + .12) pos.y = h + .12;
  }
  return { pos, target, fov, up };
}

// ---------------------------------------------------------------- setup + render
let R;
window.__setup = (days, login) => {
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
  scene.fog = new THREE.FogExp2('#0c2026', 0.032);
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
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: '#cfe3ff', size: 1.4, sizeAttenuation: false, fog: false })));
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(5.5, 40), new THREE.MeshBasicMaterial({ color: '#aebfd6', fog: false }));
  moonDisc.position.set(-110, 120, -120);
  moonDisc.lookAt(0, 0, 0);
  scene.add(moonDisc);
  const city = buildCity(scene, weeks);
  const me = makeMe();
  scene.add(me);
  const key = new THREE.PointLight('#ffd9b5', 1.6, 2.2, 1.2);
  const rimL = new THREE.PointLight('#5cf2ff', 1.4, 2.0, 1.2);
  scene.add(key, rimL);
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, 1, 5),
    new THREE.MeshBasicMaterial({ color: '#8f9ea6' }));
  scene.add(rope);

  const camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, .03, 300);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(WIDTH, HEIGHT), .5, .35, .5));
  composer.addPass(new OutputPass());

  const j = planJourney(city);
  const shots = makeDirector(j, city);
  const total = days.reduce((a, d) => a + d.c, 0);
  document.getElementById('tag').textContent = `@${login} · ${total} contributions · 12 months`;
  R = { renderer, scene, camera, composer, city, me, rope, j, shots, key, rimL };
  return Math.ceil(j.duration * FPS);
};

const fmt = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

window.__frame = (i) => {
  const { camera, composer, me, rope, j, shots, city, key, rimL } = R;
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
  const dist = camera.position.distanceTo(st.p.clone().add(v3(0, ME_H * .5, 0)));
  const onScreen = ME_H / (2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
  const k = Math.min(MAX_CHEAT, Math.max(1, MIN_SCREEN / onScreen));
  me.scale.setScalar(k);
  const H = ME_H * k;

  // place and pose me
  let fwd = st.vel.clone().setY(0);
  if (fwd.lengthSq() < 1e-6) fwd = seg.mode === 'hero' ? v3(.6, 0, .8) : v3(1, 0, 0);
  fwd.normalize();
  me.position.copy(st.p);
  me.quaternion.identity();
  rope.visible = false;
  if (seg.mode === 'swing' && seg.anchor) {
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
  pose(me, seg.mode, t * 1.8);

  // blink the beacon on the tallest day
  city.beacon.visible = Math.floor(t * 2) % 2 === 0;

  // key and rim lights scale with me
  const centre = me.position.clone().add(v3(0, H * .55, 0));
  const toCam = camera.position.clone().sub(centre).setY(0).normalize();
  key.position.copy(centre).add(toCam.clone().multiplyScalar(.45 * k)).add(v3(0, .35 * k, 0));
  rimL.position.copy(centre).sub(toCam.clone().multiplyScalar(.4 * k)).add(v3(0, .2 * k, 0));
  key.distance = 2.2 * k;
  rimL.distance = 2.0 * k;
  key.intensity = 1.6 * Math.min(k, 4);
  rimL.intensity = 1.4 * Math.min(k, 4);
  composer.render();

  // caption: which day he is standing on
  const hud = document.getElementById('hud');
  const stop = seg.stop;
  if (stop && (seg.mode === 'land' || seg.mode === 'hero' || seg.phase === 'intro') && shot.kind !== 'establish') {
    hud.innerHTML = `${fmt(stop.date)}<small>${stop.c} contribution${stop.c === 1 ? '' : 's'}${stop === city.peak ? ' · busiest day of the year' : ''}</small>`;
    hud.style.opacity = 1;
  } else hud.style.opacity = 0;
  return shot.kind;
};
window.__ready = true;
