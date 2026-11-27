// main.js — RED RIVER CANYON: game state machine, arcade flight model,
// camera work, ring/landing scoring and the staged screenshot scenes.
//
// Modes: menu → fly → results / crashed (+ paused veil over fly).
// URL params: ?shot=title|rings|cockpit|complete freezes physics and stages
// a deterministic scene for the dossier screenshots; &seed is accepted and
// ignored (the world is already deterministic).

import * as THREE from 'three';
import { buildWorld, buildGates, updatePAPI, heightAt, RUNWAY, RIVER_PATH, samplePath } from './world.js';
import { AIRCRAFT, buildAircraft } from './plane.js';
import { drawChaseHud, drawCockpitHud } from './hud.js';
import { drawMenu, drawResults, drawCrashed, drawPaused, menuHitboxes } from './screens.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

// ------------------------------------------------------------ setup

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const ctx = hudCanvas.getContext('2d');
const input = createInput(hudCanvas);
const audio = createAudio();

const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 9000);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const UP = new THREE.Vector3(0, 1, 0);
const KT = 1.944; // m/s → knots

// ------------------------------------------------------------ sorties

function ringData(us, heights, offsets) {
  return us.map((u, i) => {
    const p = samplePath(u);
    const px = -Math.sin(p.course), pz = Math.cos(p.course);
    return {
      u,
      x: p.x + px * (offsets[i] || 0),
      y: heights[i],
      z: p.z + pz * (offsets[i] || 0),
      course: p.course,
    };
  });
}

const PATH_LEN = RIVER_PATH.reduce((acc, p, i) => {
  if (i === 0) return 0;
  const q = RIVER_PATH[i - 1];
  return acc + Math.hypot(p[0] - q[0], p[1] - q[1]);
}, 0);

const SORTIES = [
  {
    name: 'Canyon Dawn', sub: 'Six rings down the river · land RWY 09',
    lighting: 'dawn', lightingName: 'Dawn Gold', windKt: 6, windDir: 0.6,
    startFuel: 1.0, landCourse: 0,
    rings: ringData([0.14, 0.28, 0.42, 0.56, 0.70, 0.84], [78, 64, 96, 70, 108, 84], [0, 24, -18, 12, -26, 0]),
  },
  {
    name: 'River Slalom', sub: 'Eight low, tight rings · land RWY 09',
    lighting: 'noon', lightingName: 'High Noon', windKt: 12, windDir: -0.9,
    startFuel: 1.0, landCourse: 0,
    rings: ringData(
      [0.10, 0.21, 0.32, 0.43, 0.54, 0.65, 0.76, 0.87],
      [62, 78, 56, 84, 60, 88, 66, 80],
      [28, -32, 24, -28, 34, -24, 30, 0],
    ),
  },
  {
    name: 'Mesa Dusk', sub: 'Five rings at dusk, half fuel · land RWY 27',
    lighting: 'dusk', lightingName: 'Mesa Dusk', windKt: 9, windDir: 2.2,
    startFuel: 0.5, landCourse: Math.PI,
    rings: ringData([0.18, 0.36, 0.54, 0.72, 0.88], [88, 70, 112, 78, 96], [-14, 20, 0, -22, 10]),
  },
];

// ------------------------------------------------------------ state

let mode = 'menu';
let paused = false;
let view = 'chase';
const sel = { aircraft: 0, sortie: 0 };
let world = null;
let planeGroup = null;
let shadowDisc = null;
let P = null;
let gateIdx = 0, gatesPassed = 0, score = 0, ringPts = 0;
let combo = 0, maxCombo = 0, elapsed = 0, phase = 'rings';
let banner = null, res = null, crashReason = '', crashDetail = '';
let camPos = new THREE.Vector3(-500, 200, 400);
let clockT = 0;

const sortie = () => SORTIES[sel.sortie];
const aircraft = () => AIRCRAFT[sel.aircraft];

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function fmtTime(s) {
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

// ------------------------------------------------------------ scene build

function buildScene() {
  if (world) { scene.remove(world.group); }
  if (planeGroup) { scene.remove(planeGroup); }
  world = buildWorld(scene, sortie().lighting);
  buildGates(world, sortie().rings);
  planeGroup = buildAircraft(aircraft().id);
  scene.add(planeGroup);
  if (!shadowDisc) {
    shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(6.5, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }),
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    scene.add(shadowDisc);
  }
}

function freshPlane() {
  return {
    x: 0, y: 0, z: 0, course: 0, pitch: 0, roll: 0,
    speed: 0, vy: 0, throttle: 0, fuel: 1, airframe: 1,
    gearDown: true, flaps: 0, onGround: true, stall: false, prevS: 0,
    warnedFuel: false,
  };
}

function parkPlane() {
  P = freshPlane();
  P.x = RUNWAY.cx - RUNWAY.len / 2 + 60;
  P.y = RUNWAY.y + 2.2;
  P.z = RUNWAY.cz;
  P.course = 0.3;
  P.fuel = 0.9;
  syncPlaneMesh();
}

function ringForward(ring) {
  const c = ring.userData.course || 0;
  return new THREE.Vector3(Math.cos(c), 0, Math.sin(c));
}

function ringS(ring) {
  const rf = ringForward(ring);
  return (P.x - ring.position.x) * rf.x + (P.z - ring.position.z) * rf.z;
}

function resetFlight() {
  const so = sortie();
  P = freshPlane();
  P.course = so.landCourse;
  P.x = RUNWAY.cx + (so.landCourse === 0 ? -RUNWAY.len / 2 + 50 : RUNWAY.len / 2 - 50);
  P.y = RUNWAY.y + 2.2;
  P.z = RUNWAY.cz;
  P.fuel = so.startFuel;
  gateIdx = 0; gatesPassed = 0; score = 0; ringPts = 0;
  combo = 0; maxCombo = 0; elapsed = 0; phase = 'rings';
  res = null; paused = false; view = 'chase';
  banner = { title: so.name.toUpperCase(), sub: so.sub, until: clockT + 3.5 };
  if (world.gates.length) P.prevS = ringS(world.gates[0]);
  syncPlaneMesh();
}

// ------------------------------------------------------------ plane mesh

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up0 = new THREE.Vector3();
const _r2 = new THREE.Vector3();
const _u2 = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

function forwardVec(out) {
  const cp = Math.cos(P.pitch);
  return out.set(Math.cos(P.course) * cp, Math.sin(P.pitch), Math.sin(P.course) * cp);
}

function syncPlaneMesh() {
  if (!planeGroup || !P) return;
  planeGroup.position.set(P.x, P.y, P.z);
  forwardVec(_fwd);
  _right.crossVectors(_fwd, UP).normalize();
  _up0.crossVectors(_right, _fwd).normalize();
  const cr = Math.cos(P.roll), sr = Math.sin(P.roll);
  _r2.copy(_right).multiplyScalar(cr).addScaledVector(_up0, -sr);
  _u2.copy(_right).multiplyScalar(sr).addScaledVector(_up0, cr);
  _z.crossVectors(_fwd, _u2);
  _m.makeBasis(_fwd, _u2, _z);
  planeGroup.quaternion.setFromRotationMatrix(_m);

  const gh = heightAt(P.x, P.z);
  if (shadowDisc) {
    shadowDisc.position.set(P.x, Math.max(gh, 0) + 0.35, P.z);
    const alt = Math.max(0, P.y - gh);
    shadowDisc.material.opacity = 0.3 * Math.max(0, 1 - alt / 300);
    const s = 1 + alt / 90;
    shadowDisc.scale.set(s, s, s);
  }
}

// ------------------------------------------------------------ flight model

function crash(reason, detail) {
  crashReason = reason;
  crashDetail = detail;
  mode = 'crashed';
  audio.crash();
}

function passRing() {
  const ring = world.gates[gateIdx];
  ring.userData.setState('passed');
  combo += 1;
  maxCombo = Math.max(maxCombo, combo);
  const pts = 150 + (combo - 1) * 25;
  score += pts; ringPts += pts;
  gatesPassed += 1;
  gateIdx += 1;
  audio.chime();
  if (gateIdx >= world.gates.length) {
    phase = 'final';
    banner = { title: 'FINAL — MESA STRIP', sub: 'Gear down · follow the PAPI', until: clockT + 4 };
  } else {
    world.gates[gateIdx].userData.setState('next');
    P.prevS = ringS(world.gates[gateIdx]);
  }
}

function missRing() {
  const ring = world.gates[gateIdx];
  ring.userData.setState('missed');
  combo = 0;
  gateIdx += 1;
  audio.missed();
  if (gateIdx >= world.gates.length) {
    phase = 'final';
    banner = { title: 'FINAL — MESA STRIP', sub: 'Gear down · follow the PAPI', until: clockT + 4 };
  } else {
    world.gates[gateIdx].userData.setState('next');
    P.prevS = ringS(world.gates[gateIdx]);
  }
}

function land() {
  const sinkFpm = Math.round(P.vy * 196.85);
  const centerlineM = Math.round(Math.abs(P.z - RUNWAY.cz));
  const grade = sinkFpm > -300 ? 'SMOOTH' : sinkFpm > -550 ? 'FIRM' : 'ROUGH';
  const landPts = grade === 'SMOOTH' ? 420 : grade === 'FIRM' ? 220 : 60;
  const fuelPts = Math.round(P.fuel * 200);
  const timePts = Math.max(0, Math.round((300 - elapsed) * 0.4));
  const total = ringPts + landPts + fuelPts + timePts;
  const letter = gatesPassed === world.gates.length && grade === 'SMOOTH' ? 'S'
    : gatesPassed >= world.gates.length - 1 && grade !== 'ROUGH' ? 'A'
    : gatesPassed >= Math.ceil(world.gates.length / 2) ? 'B' : 'C';
  res = {
    sortieName: sortie().name, timeText: fmtTime(elapsed),
    ringsPassed: gatesPassed, ringsTotal: world.gates.length, maxCombo,
    landingGrade: grade, sinkFpm, centerlineM, fuelLeft: P.fuel,
    ringPts, landPts, fuelPts, timePts, total, grade: letter,
  };
  score = total;
  mode = 'results';
  audio.thud();
}

function stepFlight(dt) {
  const ac = aircraft();
  const so = sortie();
  elapsed += dt;

  // Throttle (W/S), pitch (arrows), bank (arrows), rudder (A/D).
  P.throttle = Math.max(0, Math.min(1, P.throttle + ((input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0)) * dt * 0.55));
  if (P.fuel <= 0) P.throttle = 0;
  const pitchIn = (input.down('ArrowDown') ? 1 : 0) - (input.down('ArrowUp') ? 1 : 0);
  if (!P.onGround || P.speed > ac.stall) P.pitch += pitchIn * dt * 0.85;
  P.pitch = Math.max(-0.62, Math.min(0.55, P.pitch));
  if (!pitchIn) P.pitch *= (1 - dt * 0.12);
  const targetRoll = ((input.down('ArrowRight') ? 1 : 0) - (input.down('ArrowLeft') ? 1 : 0)) * 1.05;
  P.roll += (targetRoll - P.roll) * Math.min(1, dt * 4.5);
  P.course += input.axis('KeyA', 'KeyD') * dt * 0.38;
  P.course += Math.sin(P.roll) * (30 / Math.max(P.speed, 16)) * dt;

  // Speed: throttle target, pitch exchange, flap drag.
  const stallEff = ac.stall * (1 - P.flaps * 0.008);
  const target = P.throttle * ac.maxSpeed;
  P.speed += (target - P.speed) * Math.min(1, dt * 0.5);
  P.speed -= Math.sin(P.pitch) * 26 * dt;
  P.speed -= P.flaps * 0.05 * dt;
  if (P.onGround) P.speed -= P.speed * dt * 0.25;
  P.speed = Math.max(0, Math.min(ac.maxSpeed * 1.3, P.speed));

  // Stall behaviour.
  P.stall = !P.onGround && P.speed < stallEff;
  if (P.stall) {
    P.pitch -= dt * 0.30;
    P.roll += Math.sin(clockT * 41) * dt * 0.35;
  }

  // Fuel burn.
  P.fuel = Math.max(0, P.fuel - P.throttle * dt * (ac.id === 'cakra' ? 0.0095 : 0.0055));

  // Integrate.
  const oldY = P.y;
  forwardVec(_fwd);
  P.x += _fwd.x * P.speed * dt + Math.sin(so.windDir) * so.windKt * 0.283 * dt;
  P.z += _fwd.z * P.speed * dt + Math.cos(so.windDir) * so.windKt * 0.283 * dt;
  if (P.onGround) {
    P.y = RUNWAY.y + 2.2;
    P.vy = 0;
    if (P.speed > stallEff * 1.08 && P.pitch > 0.045) P.onGround = false;
  } else {
    P.y += _fwd.y * P.speed * dt - (P.stall ? 3.2 * dt : 0);
    P.vy = dt > 0 ? (P.y - oldY) / dt : 0;
  }

  // Ring crossing.
  if (phase === 'rings' && world.gates.length) {
    const ring = world.gates[gateIdx];
    const s = ringS(ring);
    if (P.prevS < 0 && s >= 0) {
      const rf = ringForward(ring);
      const rx = P.x - ring.position.x - rf.x * s;
      const ry = P.y - ring.position.y;
      const rz = P.z - ring.position.z - rf.z * s;
      if (Math.hypot(rx, ry, rz) <= 26) passRing(); else missRing();
    }
    if (phase === 'rings') P.prevS = ringS(world.gates[gateIdx]);
  }

  // PAPI while on final.
  if (phase === 'final') {
    const key = so.landCourse === 0 ? '09' : '27';
    const dist = so.landCourse === 0
      ? (RUNWAY.cx - RUNWAY.len / 2) - P.x
      : P.x - (RUNWAY.cx + RUNWAY.len / 2);
    if (dist > -50) {
      const dev = (P.y - (RUNWAY.y + Math.max(0, dist) * 0.0524)) / 60;
      updatePAPI(world, key, dev);
    }
  }

  // Context warnings — the gear one re-arms every frame while it applies,
  // so it stays on screen until the wheels actually come down.
  if (phase === 'final' && !P.gearDown && !P.onGround) {
    const dist = so.landCourse === 0
      ? (RUNWAY.cx - RUNWAY.len / 2) - P.x
      : P.x - (RUNWAY.cx + RUNWAY.len / 2);
    if (dist > 0 && dist < 750) {
      banner = { title: '⚠ GEAR UP', sub: 'Press G — lower the gear before the strip!', until: clockT + 0.25 };
    }
  } else if (!P.warnedFuel && P.fuel > 0 && P.fuel < 0.18) {
    P.warnedFuel = true;
    banner = { title: 'LOW FUEL', sub: 'Make this landing count.', until: clockT + 3 };
  }

  // Ground contact.
  const gh = heightAt(P.x, P.z);
  if (!P.onGround && P.y <= gh + 2.2) {
    const onStrip = Math.abs(P.x - RUNWAY.cx) <= RUNWAY.len / 2 + 2
      && Math.abs(P.z - RUNWAY.cz) <= RUNWAY.wid / 2 + 2;
    if (onStrip) {
      const aligned = Math.abs(angleDiff(P.course, so.landCourse)) < 0.32;
      if (!P.gearDown) crash('GEAR-UP LANDING', 'The strip is unforgiving without wheels.');
      else if (!aligned) crash('OFF HEADING', 'You must land along the strip, not across it.');
      else if (P.vy < -8.5) crash('HARD IMPACT', 'The gear folded on touchdown.');
      else if (P.speed > ac.stall * 2.6) crash('OVERSHOT', 'Far too fast — the mesa ends quickly.');
      else land();
    } else if (P.y <= 23 && gh < 22) {
      crash('DITCHED IN THE RIVER', 'The red biplane sleeps with the fishes now.');
    } else {
      crash('TERRAIN IMPACT', 'The canyon wall collects another tribute.');
    }
  }
  if (P.y > gh + 3.4) P.onGround = false;

  syncPlaneMesh();
}

// ------------------------------------------------------------ camera

function updateCamera(dt) {
  if (mode === 'menu' || mode === 'results') {
    const cx = P ? P.x : 0, cy = P ? P.y : RUNWAY.y, cz = P ? P.z : RUNWAY.cz;
    let ang, r, h, look = { x: 10, y: 5, z: 0 };
    if (SHOT === 'title') { ang = TITLE_ANG; r = TITLE_R; h = TITLE_H; look = TITLE_LOOK; }
    else if (SHOT === 'complete') { ang = 0.9; r = 108; h = 32; }
    else if (mode === 'menu') { ang = clockT * 0.05; r = 64; h = 13; }
    else { ang = clockT * 0.04 + 0.9; r = 120; h = 26; }
    camera.position.set(cx + Math.cos(ang) * r, cy + h, cz + Math.sin(ang) * r);
    camera.lookAt(cx + look.x, cy + look.y, cz + look.z);
    camera.fov = 55; camera.updateProjectionMatrix();
    return;
  }
  forwardVec(_fwd);
  if (view === 'cockpit') {
    camera.up.copy(UP);
    camera.position.set(P.x + _fwd.x * 2.6, P.y + 1.55, P.z + _fwd.z * 2.6);
    camera.lookAt(P.x + _fwd.x * 100, P.y + 1.55 + _fwd.y * 100, P.z + _fwd.z * 100);
    camera.rotateZ(-P.roll * 0.9);
    camera.fov = 66; camera.updateProjectionMatrix();
    return;
  }
  const dist = SHOT === 'rings' ? RINGS_CAM_DIST : aircraft().id === 'cakra' ? 23 : 19.5;
  const desired = new THREE.Vector3(
    P.x - _fwd.x * dist, P.y - _fwd.y * dist + 4.2, P.z - _fwd.z * dist,
  );
  if (SHOT) camPos.copy(desired);
  else camPos.lerp(desired, 1 - Math.exp(-dt * 3.4));
  camera.up.copy(UP);
  camera.position.copy(camPos);
  camera.lookAt(P.x + _fwd.x * 34, P.y + 2.6, P.z + _fwd.z * 34);
  camera.rotateZ(-P.roll * 0.3);
  // A whisper of extra FOV at speed — the jet should feel fast.
  camera.fov = 62 + (P.speed / aircraft().maxSpeed) * 4; camera.updateProjectionMatrix();
}

// ------------------------------------------------------------ HUD state

const _v = new THREE.Vector3();
function hudState() {
  const so = sortie();
  let nextDist = null, lead = null;
  if (phase === 'rings' && world.gates.length && gateIdx < world.gates.length) {
    const ring = world.gates[gateIdx];
    nextDist = Math.hypot(P.x - ring.position.x, P.y - ring.position.y, P.z - ring.position.z);
    _v.copy(ring.position).project(camera);
    lead = {
      x: (_v.x * 0.5 + 0.5) * 1280,
      y: (-_v.y * 0.5 + 0.5) * 720,
      visible: _v.z < 1 && Math.abs(_v.x) < 1.15 && Math.abs(_v.y) < 1.15,
    };
  }
  let locDev = 0, glideDev = 0;
  if (phase === 'final') {
    locDev = Math.max(-1, Math.min(1, (P.z - RUNWAY.cz) / 60));
    const dist = so.landCourse === 0
      ? (RUNWAY.cx - RUNWAY.len / 2) - P.x
      : P.x - (RUNWAY.cx + RUNWAY.len / 2);
    glideDev = Math.max(-1, Math.min(1, ((P.y - (RUNWAY.y + Math.max(0, dist) * 0.0524)) / 60) / 0.5));
  }
  return {
    plane: {
      knots: Math.round(P.speed * KT),
      feet: Math.round(4800 + (P.y - 24) * 3.281),
      courseDeg: ((P.course * 180 / Math.PI) % 360 + 360) % 360,
      pitchDeg: P.pitch * 180 / Math.PI,
      roll: P.roll, fuel: P.fuel, throttle: P.throttle, airframe: P.airframe,
      gearDown: P.gearDown, flaps: P.flaps, stall: P.stall,
      vsFpm: Math.round(P.vy * 196.85),
    },
    sortieName: so.name, sortieSub: so.sub,
    ringsDone: gatesPassed, ringsTotal: world.gates.length, nextDist,
    score, combo, windKt: so.windKt, phase,
    banner: banner && clockT < banner.until ? banner : null,
    locDev, glideDev, lead,
    map: {
      path: RIVER_PATH,
      rings: world.gates.map((g) => ({ x: g.position.x, z: g.position.z, state: g.userData.ring.state })),
      plane: { x: P.x, z: P.z, course: P.course },
      runway: RUNWAY,
    },
  };
}

// ------------------------------------------------------------ shot staging

const TITLE_ANG = -0.5;
const TITLE_R = 25;
const TITLE_H = 5;
const TITLE_LOOK = { x: 12, y: 5, z: 0 };
const RINGS_CAM_DIST = 25;

function stageShot() {
  if (!SHOT) return;
  if (SHOT === 'title') {
    sel.aircraft = 0; sel.sortie = 0;
    buildScene(); parkPlane();
    mode = 'menu';
  } else if (SHOT === 'rings') {
    sel.aircraft = 0; sel.sortie = 0;
    buildScene(); resetFlight();
    world.gates[0].userData.setState('passed');
    world.gates[1].userData.setState('passed');
    gatesPassed = 2; gateIdx = 2; score = 675; ringPts = 675; combo = 2; maxCombo = 2;
    const ring = world.gates[2];
    // Walk ~480 m back ALONG the river (not in a straight line — the canyon
    // bends, and a straight backtrack would bury the plane in the plateau).
    const back = samplePath(Math.max(0.02, sortie().rings[2].u - 480 / PATH_LEN));
    P.x = back.x;
    P.z = back.z;
    P.y = ring.position.y + 6;
    P.course = back.course;
    P.pitch = 0.03; P.roll = -0.35;
    P.speed = 47; P.throttle = 0.72; P.fuel = 0.58;
    P.onGround = false;
    elapsed = 96;
    P.prevS = ringS(ring);
    forwardVec(_fwd);
    camPos.set(P.x - _fwd.x * RINGS_CAM_DIST, P.y - _fwd.y * RINGS_CAM_DIST + 4.2, P.z - _fwd.z * RINGS_CAM_DIST);
    banner = null;
    mode = 'fly'; view = 'chase';
    syncPlaneMesh();
  } else if (SHOT === 'cockpit') {
    sel.aircraft = 0; sel.sortie = 0;
    buildScene(); resetFlight();
    for (const g of world.gates) g.userData.setState('passed');
    gatesPassed = world.gates.length; gateIdx = world.gates.length;
    phase = 'final';
    score = 1275; ringPts = 1275; combo = 6; maxCombo = 6;
    Object.assign(P, {
      x: RUNWAY.cx - RUNWAY.len / 2 - 340, y: RUNWAY.y + 26, z: RUNWAY.cz + 12,
      course: 0.02, pitch: -0.05, roll: 0.02, speed: 33, throttle: 0.34,
      fuel: 0.38, onGround: false, gearDown: true, flaps: 15,
    });
    elapsed = 158;
    const dev = (P.y - (RUNWAY.y + Math.max(0, (RUNWAY.cx - RUNWAY.len / 2) - P.x) * 0.0524)) / 60;
    updatePAPI(world, '09', dev);
    banner = { title: 'FINAL — MESA STRIP', sub: 'Follow the PAPI · two white, two red', until: Infinity };
    mode = 'fly'; view = 'cockpit';
    syncPlaneMesh();
  } else if (SHOT === 'complete') {
    sel.aircraft = 0; sel.sortie = 0;
    buildScene(); parkPlane();
    P.x = RUNWAY.cx + 150; P.course = 0;
    syncPlaneMesh();
    score = 1857;
    res = {
      sortieName: 'Canyon Dawn', timeText: '2:47', ringsPassed: 6, ringsTotal: 6,
      maxCombo: 6, landingGrade: 'SMOOTH', sinkFpm: -264, centerlineM: 5,
      fuelLeft: 0.41, ringPts: 1275, landPts: 420, fuelPts: 82, timePts: 80,
      total: 1857, grade: 'S',
    };
    mode = 'results';
  }
}

// ------------------------------------------------------------ input handling

function startFlight() {
  buildScene();
  resetFlight();
  mode = 'fly';
  audio.unlock();
  audio.click();
}

function toMenu() {
  buildScene();
  parkPlane();
  mode = 'menu';
  paused = false;
}

function handleMenuInput() {
  for (const c of input.clicks.splice(0)) {
    audio.unlock();
    for (const b of menuHitboxes()) {
      if (c.x >= b.x && c.x <= b.x + b.w && c.y >= b.y && c.y <= b.y + b.h) {
        if (b.type === 'aircraft' && sel.aircraft !== b.idx) { sel.aircraft = b.idx; buildScene(); parkPlane(); audio.click(); }
        if (b.type === 'sortie' && sel.sortie !== b.idx) { sel.sortie = b.idx; buildScene(); parkPlane(); audio.click(); }
        if (b.type === 'fly') startFlight();
      }
    }
  }
  if (input.take('ArrowDown')) { sel.sortie = (sel.sortie + 1) % SORTIES.length; buildScene(); parkPlane(); }
  if (input.take('ArrowUp')) { sel.sortie = (sel.sortie + SORTIES.length - 1) % SORTIES.length; buildScene(); parkPlane(); }
  if (input.take('ArrowRight')) { sel.aircraft = (sel.aircraft + 1) % AIRCRAFT.length; buildScene(); parkPlane(); }
  if (input.take('ArrowLeft')) { sel.aircraft = (sel.aircraft + AIRCRAFT.length - 1) % AIRCRAFT.length; buildScene(); parkPlane(); }
  if (input.take('Enter') || input.take('Space')) startFlight();
}

function handleFlyInput() {
  if (input.take('KeyP') || input.take('Escape')) paused = !paused;
  if (paused) {
    if (input.take('KeyM')) toMenu();
    return;
  }
  if (input.take('KeyC')) { view = view === 'chase' ? 'cockpit' : 'chase'; audio.click(); }
  if (input.take('KeyG')) { P.gearDown = !P.gearDown; audio.click(); }
  if (input.take('KeyF')) { P.flaps = P.flaps === 0 ? 15 : P.flaps === 15 ? 30 : 0; audio.click(); }
}

function handleEndInput(nextSortie) {
  if (input.take('Enter') && nextSortie) {
    sel.sortie = (sel.sortie + 1) % SORTIES.length;
    startFlight();
  }
  if (input.take('KeyR')) startFlight();
  if (input.take('KeyM')) toMenu();
}

// ------------------------------------------------------------ boot + loop

buildScene();
parkPlane();
stageShot();

const boot = document.getElementById('boot');
let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  const dt = SHOT ? 0.016 : rawDt;
  clockT += dt;

  if (mode === 'menu') handleMenuInput();
  else if (mode === 'fly') {
    handleFlyInput();
    if (!paused && !SHOT) stepFlight(dt);
  } else if (mode === 'results') handleEndInput(true);
  else if (mode === 'crashed') handleEndInput(false);

  // Prop + burner animation.
  if (planeGroup) {
    const parts = planeGroup.userData.parts || {};
    if (parts.blade) parts.blade.rotation.x += dt * (2 + (P ? P.throttle : 0) * 42);
    if (parts.disc) parts.disc.material.opacity = view === 'cockpit' ? 0.2 : 0.13;
    if (parts.burner) {
      const t = P ? P.throttle : 0;
      parts.burner.material.opacity = 0.25 + t * 0.65;
      parts.burner.scale.setScalar(0.7 + t * 0.9);
    }
    if (mode === 'fly' || mode === 'menu') syncPlaneMesh();
  }

  if (world) world.update(dt);
  updateCamera(rawDt);
  audio.setEngine(P ? P.throttle : 0, mode === 'fly' && !paused);

  if (mode === 'menu') {
    drawMenu(ctx, {
      sel,
      aircraftList: AIRCRAFT,
      sortieList: SORTIES.map((s) => ({
        name: s.name, sub: s.sub, ringCount: s.rings.length, lightingName: s.lightingName,
      })),
    });
  } else if (mode === 'fly') {
    const st = hudState();
    if (view === 'cockpit') drawCockpitHud(ctx, st, null);
    else drawChaseHud(ctx, st);
    if (paused) drawPaused(ctx);
  } else if (mode === 'results') {
    drawResults(ctx, { res });
  } else if (mode === 'crashed') {
    drawCrashed(ctx, { crashReason, crashDetail, ringsDone: gatesPassed, ringsTotal: world.gates.length, score });
  }

  renderer.render(scene, camera);
  if (boot) { boot.style.opacity = '0'; setTimeout(() => boot.remove(), 500); }
}
requestAnimationFrame(frame);
