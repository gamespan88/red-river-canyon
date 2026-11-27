// world.js — RED RIVER CANYON: a high desert plateau split by a winding
// river canyon, with a mesa-top airstrip, gold stunt rings and PAPI lights.
// Everything is procedural and deterministic; heightAt is the single source
// of truth for terrain shape and is shared by the mesh, physics and props.

import * as THREE from 'three';

// ---------------------------------------------------------------- layout

export const RIVER_PATH = [
  [-900, -1600], [-300, -900], [250, -350], [-150, 250], [300, 900], [-250, 1600],
];

export const RUNWAY = { cx: 650, cz: 150, y: 124, len: 700, wid: 40 };
export const RIVER_Y = 22;
export const FLOOR_Y = 24;
export const PLATEAU_Y = 120;

const WORLD_HALF = 2400;

// ------------------------------------------------------------ path maths

const SEGS = [];
let PATH_LEN = 0;
for (let i = 0; i < RIVER_PATH.length - 1; i++) {
  const [ax, az] = RIVER_PATH[i];
  const [bx, bz] = RIVER_PATH[i + 1];
  const len = Math.hypot(bx - ax, bz - az);
  SEGS.push({ ax, az, bx, bz, len, start: PATH_LEN });
  PATH_LEN += len;
}

function segDist(px, pz, s) {
  const dx = s.bx - s.ax, dz = s.bz - s.az;
  const t = Math.max(0, Math.min(1, ((px - s.ax) * dx + (pz - s.az) * dz) / (s.len * s.len)));
  const qx = s.ax + dx * t, qz = s.az + dz * t;
  return Math.hypot(px - qx, pz - qz);
}

export function distToRiver(x, z) {
  let d = Infinity;
  for (const s of SEGS) d = Math.min(d, segDist(x, z, s));
  return d;
}

// Point at normalised distance u along the river, with the local course.
export function samplePath(u) {
  const target = Math.max(0, Math.min(1, u)) * PATH_LEN;
  for (const s of SEGS) {
    if (target <= s.start + s.len || s === SEGS[SEGS.length - 1]) {
      const t = s.len === 0 ? 0 : Math.max(0, Math.min(1, (target - s.start) / s.len));
      return {
        x: s.ax + (s.bx - s.ax) * t,
        z: s.az + (s.bz - s.az) * t,
        course: Math.atan2(s.bz - s.az, s.bx - s.ax),
      };
    }
  }
  const last = RIVER_PATH[RIVER_PATH.length - 1];
  return { x: last[0], z: last[1], course: 0 };
}

// ------------------------------------------------------------ height map

function smooth01(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

function rollingNoise(x, z) {
  return 6.0 * Math.sin(x * 0.004 + 1.7) * Math.cos(z * 0.0035 - 0.6)
       + 3.5 * Math.sin(x * 0.011 + 0.4) * Math.sin(z * 0.009 + 2.1)
       + 1.6 * Math.sin(x * 0.023 - 1.2) * Math.cos(z * 0.019 + 0.8);
}

function inPad(x, z, grow) {
  return Math.abs(x - RUNWAY.cx) <= RUNWAY.len / 2 + grow
      && Math.abs(z - RUNWAY.cz) <= RUNWAY.wid / 2 + grow;
}

export function heightAt(x, z) {
  const d = distToRiver(x, z);

  // Canyon cross-section: flat floor, smoothstep walls over ~134 m,
  // a shallow water channel dipped into the middle of the floor.
  // Plateau noise is damped inside the canyon band so the walls read as
  // smooth strata instead of jagged facets.
  const t = smooth01((d - 26) / 134);
  const plateau = PLATEAU_Y + rollingNoise(x, z) * (0.25 + 0.75 * t);
  let h = FLOOR_Y + (plateau - FLOOR_Y) * t;
  h -= 5.5 * Math.exp(-(d * d) / (2 * 14 * 14)); // water channel

  // Airstrip pad: dead flat inside, blended skirt outside.
  if (inPad(x, z, 30)) return RUNWAY.y;
  const dxOut = Math.max(0, Math.abs(x - RUNWAY.cx) - (RUNWAY.len / 2 + 30));
  const dzOut = Math.max(0, Math.abs(z - RUNWAY.cz) - (RUNWAY.wid / 2 + 30));
  const dOut = Math.hypot(dxOut, dzOut);
  if (dOut < 34) {
    const k = smooth01(dOut / 34);
    h = RUNWAY.y + (h - RUNWAY.y) * k;
  }

  // 3-degree glide corridor along the strip line, both directions: cap
  // terrain so the approach is never blocked by a noise bump.
  if (Math.abs(z - RUNWAY.cz) < 95 && !inPad(x, z, 30)) {
    const beyond = Math.max(0, Math.abs(x - RUNWAY.cx) - RUNWAY.len / 2);
    const cap = RUNWAY.y + beyond * 0.055 + 1.5;
    if (h > cap) h = cap;
  }
  return h;
}

// ------------------------------------------------------------ rng helper

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------ lightings

const LIGHTINGS = {
  dawn: {
    sun: 0xffb36b, sunI: 2.6, sunPos: [1900, 520, 350],
    sky: 0xffd9a0, ground: 0x6b4a2f, hemiI: 0.55,
    fog: 0xe8a56b, fogNear: 900, fogFar: 4300, bg: 0xf0ac72,
  },
  noon: {
    sun: 0xfff3e0, sunI: 3.0, sunPos: [900, 2100, 450],
    sky: 0xbdd9ff, ground: 0x77684f, hemiI: 0.75,
    fog: 0xcfe0ec, fogNear: 1300, fogFar: 5400, bg: 0xa9c9e8,
  },
  dusk: {
    sun: 0xff7e47, sunI: 2.2, sunPos: [-1700, 400, -550],
    sky: 0x9a76c4, ground: 0x4a3040, hemiI: 0.5,
    fog: 0xc97a5a, fogNear: 850, fogFar: 4000, bg: 0x8a5570,
  },
};

// ------------------------------------------------------------ textures

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function runwayTexture() {
  return canvasTexture(1024, 96, (g, w, h) => {
    g.fillStyle = '#2e2e33'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3a3a40';
    for (let i = 0; i < 260; i++) g.fillRect(Math.random() * w, Math.random() * h, 3, 2);
    g.fillStyle = '#e8e4da';
    g.fillRect(0, 5, w, 3); g.fillRect(0, h - 8, w, 3); // edge lines
    for (let x = 90; x < w - 80; x += 64) g.fillRect(x, h / 2 - 2, 34, 4); // centreline
    for (const endX of [18, w - 34]) for (let i = 0; i < 4; i++) g.fillRect(endX, 14 + i * 19, 16, 10);
    g.font = '700 40px ui-monospace, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(120, h / 2); g.rotate(Math.PI / 2); g.fillText('09', 0, 0); g.restore();
    g.save(); g.translate(w - 120, h / 2); g.rotate(-Math.PI / 2); g.fillText('27', 0, 0); g.restore();
  });
}

function glowTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.28)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  });
}
let glowTex = null; // built lazily on first ring
function getGlowTex() {
  if (!glowTex) glowTex = glowTexture();
  return glowTex;
}

// ------------------------------------------------------------ terrain

const BAND = {
  sand: new THREE.Color(0xc8a06a),
  rust: new THREE.Color(0xa5502f),
  deep: new THREE.Color(0x8a3b26),
  cream: new THREE.Color(0xd9b380),
  sage: new THREE.Color(0x7d8f57),
};

function vertexColour(x, z, h, out) {
  if (h < 23.5) out.copy(BAND.sand);
  else if (h < 55) out.copy(BAND.rust);
  else if (h < 95) out.copy(BAND.deep);
  else if (h < 116) out.copy(BAND.cream);
  else {
    const patch = 0.5 + 0.5 * Math.sin(x * 0.006 + 2.0) * Math.sin(z * 0.005 - 1.1);
    out.copy(BAND.cream).lerp(BAND.sage, patch > 0.62 ? 0.65 : 0.12);
  }
  return out;
}

function buildTerrain(group) {
  const SEG = 256;
  const geo = new THREE.PlaneGeometry(WORLD_HALF * 2, WORLD_HALF * 2, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colours = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const slope = Math.abs(heightAt(x + 9, z) - h) + Math.abs(heightAt(x, z + 9) - h);
    vertexColour(x, z, h, c);
    const shade = Math.max(0.62, 1 - slope * 0.055);
    colours[i * 3] = c.r * shade;
    colours[i * 3 + 1] = c.g * shade;
    colours[i * 3 + 2] = c.b * shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrain';
  group.add(mesh);
}

// A ribbon following the river: width w at height y, in n steps.
function riverRibbon(width, y, colour, opacity) {
  const STEPS = 110;
  const verts = [];
  const idx = [];
  for (let i = 0; i <= STEPS; i++) {
    const p = samplePath(i / STEPS);
    const px = -Math.sin(p.course), pz = Math.cos(p.course);
    verts.push(p.x - px * width / 2, y, p.z - pz * width / 2, p.x + px * width / 2, y, p.z + pz * width / 2);
    if (i < STEPS) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ color: colour, transparent: opacity < 1, opacity });
  return new THREE.Mesh(geo, mat);
}

// ------------------------------------------------------------ airstrip

function buildStrip(group, world) {
  const { cx, cz, y, len, wid } = RUNWAY;
  const g = new THREE.Group();

  const slab = new THREE.Mesh(
    new THREE.PlaneGeometry(len + 26, wid + 18),
    new THREE.MeshLambertMaterial({ color: 0x9a8a72 }),
  );
  slab.rotation.x = -Math.PI / 2;
  slab.position.set(cx, y + 0.06, cz);
  g.add(slab);

  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(len, wid),
    new THREE.MeshLambertMaterial({ map: runwayTexture() }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(cx, y + 0.14, cz);
  g.add(strip);

  // Edge lights.
  const lightGeo = new THREE.BoxGeometry(0.7, 0.5, 0.7);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  for (let x = cx - len / 2; x <= cx + len / 2 + 1; x += 70) {
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(lightGeo, lightMat);
      m.position.set(x, y + 0.35, cz + side * (wid / 2 + 2.5));
      g.add(m);
    }
  }

  // PAPI units: 4 in a row beside each threshold. Lenses get own materials.
  world.papi = { '09': [], '27': [] };
  const housing = new THREE.MeshLambertMaterial({ color: 0x2a2c30 });
  for (const key of ['09', '27']) {
    const sgn = key === '09' ? 1 : -1;
    // '09' lands heading +X, so its threshold is the WEST end (and mirrored
    // for '27'). Units sit just inside the threshold, on the pilot's left.
    const tx = cx - sgn * (len / 2 - 10);
    for (let i = 0; i < 4; i++) {
      const unit = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.7, 0.9), housing);
      unit.add(box);
      const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), lensMat);
      lens.position.set(-sgn * 0.55, 0.05, 0);
      unit.add(lens);
      unit.position.set(tx, y + 0.55, cz - sgn * (wid / 2 + 8) + (i - 1.5) * 5.5);
      g.add(unit);
      world.papi[key].push(lensMat);
    }
  }

  // Hangar, windsock, crates.
  const hangar = new THREE.Group();
  const wallMat = new THREE.MeshLambertMaterial({ color: 0x7a4a30 });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x494f55 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(15, 6, 20), wallMat);
  base.position.y = 3; hangar.add(base);
  for (const s of [-1, 1]) {
    const slabRoof = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.35, 21.4), roofMat);
    slabRoof.position.set(s * 3.6, 7.1, 0);
    slabRoof.rotation.z = -s * 0.42;
    hangar.add(slabRoof);
  }
  const hx = cx - 60, hz = cz + 118;
  hangar.position.set(hx, heightAt(hx, hz), hz);
  g.add(hangar);

  const sock = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.16, 7.5, 6),
    new THREE.MeshLambertMaterial({ color: 0xd8d3c8 }),
  );
  pole.position.y = 3.75; sock.add(pole);
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.85, 3.4, 8),
    new THREE.MeshLambertMaterial({ color: 0xe8641e }),
  );
  cone.rotation.z = Math.PI / 2;
  cone.position.set(1.8, 7.1, 0);
  sock.add(cone);
  const sx = cx - len / 2 + 26, sz = cz + 52;
  sock.position.set(sx, heightAt(sx, sz), sz);
  g.add(sock);
  world.windsock = sock;

  const crateMat = new THREE.MeshLambertMaterial({ color: 0x8a6a42 });
  [[14, 0], [16.2, 1.2], [15, -2.4]].forEach(([ox, oz], i) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), crateMat);
    const px = hx + ox, pz = hz + oz;
    crate.position.set(px, heightAt(px, pz) + 0.85 + (i === 2 ? 1.7 : 0), pz);
    crate.rotation.y = i * 0.5;
    g.add(crate);
  });

  group.add(g);
}

// PAPI: dev > 0 means above the glide path. More white = higher.
export function updatePAPI(world, key, dev) {
  if (!world || !world.papi || !world.papi[key]) return;
  const whites = dev > 0.5 ? 4 : dev > 0.18 ? 3 : dev > -0.18 ? 2 : dev > -0.5 ? 1 : 0;
  world.papi[key].forEach((mat, i) => {
    mat.color.setHex(i < whites ? 0xffffff : 0xff2a1a);
  });
}

// ------------------------------------------------------------ scenery

const MESA_SPOTS = [
  [-1500, -420, 34], [-1780, 720, 42], [-1180, 1520, 30], [1520, -1520, 46],
  [1780, 320, 36], [1420, 1420, 40], [-420, -2080, 30], [920, -1950, 38],
  [240, 2080, 33], [-1950, -1350, 44],
];

function buildMesas(group) {
  const strata = [0x8a3b26, 0xd9b380, 0xa5502f, 0x6e3125].map(
    (hex) => new THREE.MeshLambertMaterial({ color: hex, flatShading: true }),
  );
  for (const [mx, mz, top] of MESA_SPOTS) {
    const mesa = new THREE.Group();
    const baseY = heightAt(mx, mz);
    let y = baseY - 2;
    let r = top * 2.5;
    for (let layer = 0; layer < 3; layer++) {
      const hgt = 11 + layer * 3;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r, hgt, 9), strata[layer % strata.length]);
      cyl.position.y = y + hgt / 2;
      mesa.add(cyl);
      y += hgt;
      r *= 0.8;
    }
    mesa.position.set(mx, 0, mz);
    group.add(mesa);
  }
}

function buildScatter(group) {
  const rand = mulberry32(20261127);
  const rockGeo = new THREE.DodecahedronGeometry(1.6, 0);
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x8b8d90, flatShading: true });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 120);
  const dummy = new THREE.Object3D();
  let placed = 0, guard = 0;
  while (placed < 120 && guard++ < 3000) {
    const x = (rand() * 2 - 1) * 2300, z = (rand() * 2 - 1) * 2300;
    const h = heightAt(x, z);
    if (h < 25 || distToRiver(x, z) < 34 || inPad(x, z, 46)) continue;
    dummy.position.set(x, h + 0.4, z);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    const s = 0.5 + rand() * 1.5;
    dummy.scale.set(s, s * (0.6 + rand() * 0.5), s);
    dummy.updateMatrix();
    rocks.setMatrixAt(placed++, dummy.matrix);
  }
  rocks.count = placed;
  group.add(rocks);

  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.3, 1.6, 5);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5a4230 });
  const folGeo = new THREE.ConeGeometry(1.9, 5.2, 7);
  const folMat = new THREE.MeshLambertMaterial({ color: 0x39512e, flatShading: true });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 80);
  const fols = new THREE.InstancedMesh(folGeo, folMat, 80);
  placed = 0; guard = 0;
  while (placed < 80 && guard++ < 4000) {
    const x = (rand() * 2 - 1) * 2300, z = (rand() * 2 - 1) * 2300;
    const h = heightAt(x, z);
    if (h < 104 || distToRiver(x, z) < 235 || inPad(x, z, 60)) continue;
    const s = 0.8 + rand() * 0.9;
    dummy.rotation.set(0, rand() * 3, 0);
    dummy.position.set(x, h + 0.8 * s, z);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);
    dummy.position.y = h + (1.6 + 2.6) * s;
    dummy.updateMatrix();
    fols.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  trunks.count = fols.count = placed;
  group.add(trunks); group.add(fols);
}

function buildClouds(group, world) {
  const rand = mulberry32(777);
  const mat = new THREE.MeshBasicMaterial({ color: 0xf3e2c7 });
  world.clouds = [];
  for (let i = 0; i < 14; i++) {
    const cloud = new THREE.Group();
    const puffs = 3 + (rand() * 3 | 0);
    for (let p = 0; p < puffs; p++) {
      const r = 16 + rand() * 22;
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
      s.position.set((rand() - 0.5) * 60, (rand() - 0.5) * 7, (rand() - 0.5) * 30);
      s.scale.y = 0.42;
      cloud.add(s);
    }
    cloud.position.set((rand() * 2 - 1) * 2200, 405 + rand() * 60, (rand() * 2 - 1) * 2200);
    group.add(cloud);
    world.clouds.push(cloud);
  }
}

// ------------------------------------------------------------ rings

export function makeRing(x, y, z, course) {
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.rotation.y = Math.PI / 2 - course;

  const torusMat = new THREE.MeshBasicMaterial({ color: 0xffc93c });
  const torus = new THREE.Mesh(new THREE.TorusGeometry(26, 1.7, 10, 42), torusMat);
  grp.add(torus);

  const spriteMat = new THREE.SpriteMaterial({
    map: getGlowTex(), color: 0xffc93c, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.setScalar(78);
  grp.add(sprite);

  const ring = { state: 'upcoming' };
  grp.userData.ring = ring;
  grp.userData.setState = (state) => {
    ring.state = state;
    if (state === 'next') { torusMat.color.setHex(0xffc93c); spriteMat.color.setHex(0xffc93c); spriteMat.opacity = 0.55; }
    else if (state === 'upcoming') { torusMat.color.setHex(0xcfa64f); spriteMat.color.setHex(0xcfa64f); spriteMat.opacity = 0.22; }
    else if (state === 'passed') { torusMat.color.setHex(0x57e389); spriteMat.color.setHex(0x57e389); spriteMat.opacity = 0.3; }
    else if (state === 'missed') { torusMat.color.setHex(0x8a4038); spriteMat.color.setHex(0x8a4038); spriteMat.opacity = 0.1; }
  };
  grp.userData.spriteMat = spriteMat;
  grp.userData.setState('upcoming');
  return grp;
}

export function buildGates(world, ringsData) {
  const gates = ringsData.map((r, i) => {
    const ring = makeRing(r.x, r.y, r.z, r.course);
    ring.userData.course = r.course;
    ring.userData.setState(i === 0 ? 'next' : 'upcoming');
    world.group.add(ring);
    return ring;
  });
  world.gates = gates;
  return gates;
}

// ------------------------------------------------------------ world build

export function buildWorld(scene, lightingKey) {
  const L = LIGHTINGS[lightingKey] || LIGHTINGS.dawn;
  const group = new THREE.Group();
  scene.add(group);
  scene.background = new THREE.Color(L.bg);
  scene.fog = new THREE.Fog(L.fog, L.fogNear, L.fogFar);

  const sun = new THREE.DirectionalLight(L.sun, L.sunI);
  sun.position.set(L.sunPos[0], L.sunPos[1], L.sunPos[2]);
  group.add(sun);
  const hemi = new THREE.HemisphereLight(L.sky, L.ground, L.hemiI);
  group.add(hemi);

  const world = {
    group,
    gates: [],
    papi: { '09': [], '27': [] },
    windsock: null,
    clouds: [],
    waterMat: null,
    time: 0,
    update(dt) {
      world.time += dt;
      if (world.windsock) world.windsock.rotation.y = Math.sin(world.time * 0.6) * 0.45 + 0.4;
      for (const c of world.clouds) {
        c.position.x += dt * 1.4;
        if (c.position.x > 2500) c.position.x = -2500;
      }
      if (world.waterMat) world.waterMat.opacity = 0.86 + Math.sin(world.time * 0.8) * 0.05;
      for (const gate of world.gates) {
        if (gate.userData.ring.state === 'next') {
          gate.userData.spriteMat.opacity = 0.45 + Math.sin(world.time * 3.2) * 0.16;
        }
      }
    },
  };

  buildTerrain(group);
  const sand = riverRibbon(56, RIVER_Y - 1.4, 0xc8a06a, 1);
  group.add(sand);
  const water = riverRibbon(34, RIVER_Y, 0x2e6f79, 0.9);
  world.waterMat = water.material;
  group.add(water);
  buildStrip(group, world);
  buildMesas(group);
  buildScatter(group);
  buildClouds(group, world);

  return world;
}
