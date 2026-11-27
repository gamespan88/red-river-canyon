// plane.js — two low-poly aircraft built from three.js primitives with
// canvas-painted livery decals. Convention: nose points +X, origin at the
// fuselage centre, wings span Z, up is +Y. Prop parts are exposed through
// group.userData.parts { blade, disc, burner } for animation in main.js.

import * as THREE from 'three';

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function decalTexture(text, sub) {
  return canvasTexture(512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#f3e2c7';
    g.fillRect(0, 18, w, 8);
    g.fillRect(0, h - 26, w, 8);
    g.font = '800 62px ui-monospace, Menlo, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#f7ecd4';
    g.strokeStyle = 'rgba(60,10,8,0.85)';
    g.lineWidth = 7;
    g.strokeText(text, w / 2, h / 2 - 4);
    g.fillText(text, w / 2, h / 2 - 4);
    g.font = '600 25px ui-monospace, monospace';
    g.fillStyle = '#ffd98a';
    g.fillText(sub, w / 2, h - 22);
  });
}

function addDecals(grp, text, sub, zOff, len) {
  const tex = decalTexture(text, sub);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  for (const s of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(len, len * 0.25), mat);
    p.position.set(0.2, 0.12, s * zOff);
    if (s < 0) p.rotation.y = Math.PI;
    grp.add(p);
  }
}

function lam(hex, extra = {}) {
  return new THREE.MeshLambertMaterial({ color: hex, ...extra });
}

// ------------------------------------------------------------ MERAK-1

function buildMerak() {
  const grp = new THREE.Group();
  const red = lam(0xc1272d);
  const redDark = lam(0x9c1f24);
  const cream = lam(0xf3e2c7);
  const dark = lam(0x26262a);

  // Fuselage: tapered cylinder + rounded nose + tail cone.
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.55, 6.4, 12), red);
  fus.rotation.z = Math.PI / 2;
  grp.add(fus);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.84, 12, 10), redDark);
  nose.position.x = 3.2; nose.scale.x = 0.9;
  grp.add(nose);
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.8, 10), red);
  tailCone.rotation.z = Math.PI / 2;
  tailCone.position.x = -4.0;
  grp.add(tailCone);

  // Cockpit tub + headrest.
  const tub = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 0.95), dark);
  tub.position.set(-0.7, 0.72, 0);
  grp.add(tub);
  const rest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.5), cream);
  rest.position.set(-1.55, 0.78, 0);
  grp.add(rest);

  // Biplane wings + struts.
  const wingMat = red;
  const upper = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 11.0), wingMat);
  upper.position.set(0.5, 1.62, 0);
  grp.add(upper);
  const upperStripe = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.15, 1.1), cream);
  upperStripe.position.set(0.5, 1.62, 0);
  grp.add(upperStripe);
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.13, 9.4), wingMat);
  lower.position.set(0.45, -0.62, 0);
  grp.add(lower);
  const strutGeo = new THREE.BoxGeometry(0.09, 2.3, 0.09);
  for (const sx of [-0.25, 1.25]) for (const sz of [-4.3, -2.1, 2.1, 4.3]) {
    const st = new THREE.Mesh(strutGeo, dark);
    st.position.set(sx, 0.5, sz);
    st.rotation.x = sz > 0 ? 0.05 : -0.05;
    grp.add(st);
  }
  for (const sz of [-0.55, 0.55]) {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.08), dark);
    cab.position.set(0.6, 1.05, sz);
    cab.rotation.x = sz > 0 ? -0.3 : 0.3;
    grp.add(cab);
  }

  // Tail: stabiliser + fin with a white rudder stripe.
  const stab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.11, 4.4), red);
  stab.position.set(-4.35, 0.28, 0);
  grp.add(stab);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.6, 0.12), red);
  fin.position.set(-4.4, 0.95, 0);
  grp.add(fin);
  const finStripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.62, 0.13), cream);
  finStripe.position.set(-4.85, 0.95, 0);
  grp.add(finStripe);

  // Radial engine + prop (blade spins, disc fakes the blur).
  const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.7, 14), dark);
  engine.rotation.z = Math.PI / 2;
  engine.position.x = 3.85;
  grp.add(engine);
  for (let i = 0; i < 7; i++) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.5, 6), lam(0x3c3f45));
    const a = (i / 7) * Math.PI * 2;
    cyl.rotation.x = Math.PI / 2;
    cyl.position.set(4.05, Math.cos(a) * 0.62, Math.sin(a) * 0.62);
    cyl.rotation.z = 0;
    cyl.rotation.order = 'ZYX';
    cyl.rotation.y = -a;
    grp.add(cyl);
  }
  const blade = new THREE.Group();
  const bladeGeo = new THREE.BoxGeometry(0.07, 3.5, 0.3);
  const b1 = new THREE.Mesh(bladeGeo, lam(0x2e2019));
  blade.add(b1);
  const tipGeo = new THREE.BoxGeometry(0.075, 0.5, 0.31);
  for (const s of [-1, 1]) {
    const tip = new THREE.Mesh(tipGeo, cream);
    tip.position.y = s * 1.55;
    blade.add(tip);
  }
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), cream);
  blade.add(hub);
  blade.position.x = 4.35;
  grp.add(blade);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.85, 28),
    new THREE.MeshBasicMaterial({ color: 0xe8e2d4, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }),
  );
  disc.rotation.y = Math.PI / 2;
  disc.position.x = 4.32;
  grp.add(disc);

  // Fixed gear with spats + tail wheel.
  const legGeo = new THREE.BoxGeometry(0.12, 1.15, 0.12);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, dark);
    leg.position.set(1.7, -1.0, s * 0.95);
    leg.rotation.x = s * 0.25;
    grp.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.3, 12), dark);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(1.7, -1.55, s * 1.2);
    grp.add(wheel);
    const spat = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), red);
    spat.scale.set(1.15, 1.0, 0.42);
    spat.position.set(1.7, -1.42, s * 1.2);
    grp.add(spat);
  }
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 8), dark);
  tailWheel.rotation.x = Math.PI / 2;
  tailWheel.position.set(-4.3, -0.62, 0);
  grp.add(tailWheel);

  addDecals(grp, 'MERAK-1', 'RED RIVER STUNT TEAM', 0.86, 3.6);
  grp.userData.parts = { blade, disc, burner: null };
  return grp;
}

// ------------------------------------------------------------ CAKRA-9

function buildCakra() {
  const grp = new THREE.Group();
  const grey = lam(0x9aa1a8);
  const greyDark = lam(0x6d747c);
  const yellow = lam(0xf2b21b);
  const dark = lam(0x23272c);

  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.62, 7.6, 12), grey);
  fus.rotation.z = Math.PI / 2;
  grp.add(fus);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.78, 2.8, 12), greyDark);
  nose.rotation.z = -Math.PI / 2;
  nose.position.x = 5.2;
  grp.add(nose);
  const noseBand = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.5, 12), yellow);
  noseBand.rotation.z = Math.PI / 2;
  noseBand.position.x = 3.6;
  grp.add(noseBand);
  const tailPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.52, 0.8, 12), dark);
  tailPipe.rotation.z = Math.PI / 2;
  tailPipe.position.x = -4.1;
  grp.add(tailPipe);

  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 12, 10),
    new THREE.MeshPhongMaterial({ color: 0x1c2733, shininess: 90, specular: 0x8899aa }),
  );
  canopy.scale.set(2.1, 0.62, 0.85);
  canopy.position.set(1.15, 0.62, 0);
  grp.add(canopy);

  // Swept wing halves + yellow tips.
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.13, 4.9), grey);
    wing.position.set(-0.85, -0.3, s * 2.6);
    wing.rotation.y = s * 0.5;
    grp.add(wing);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 0.7), yellow);
    tip.position.set(-2.15, -0.3, s * 4.85);
    tip.rotation.y = s * 0.5;
    grp.add(tip);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 0.4), dark);
    intake.position.set(0.75, -0.25, s * 0.82);
    grp.add(intake);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.5, 0.11), greyDark);
    fin.position.set(-3.55, 0.85, s * 0.5);
    fin.rotation.x = s * 0.28;
    grp.add(fin);
    const stab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 2.1), grey);
    stab.position.set(-3.8, 0.05, s * 1.35);
    stab.rotation.y = s * 0.35;
    grp.add(stab);
  }

  // Afterburner glow disc.
  const burner = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 16),
    new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
  );
  burner.rotation.y = -Math.PI / 2;
  burner.position.x = -4.55;
  grp.add(burner);

  // Gear: nose + two mains, slim.
  const legGeo = new THREE.BoxGeometry(0.1, 1.0, 0.1);
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.22, 10);
  for (const [lx, lz] of [[2.6, 0], [-0.9, 1.0], [-0.9, -1.0]]) {
    const leg = new THREE.Mesh(legGeo, dark);
    leg.position.set(lx, -0.95, lz);
    grp.add(leg);
    const wheel = new THREE.Mesh(wheelGeo, dark);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(lx, -1.5, lz);
    grp.add(wheel);
  }

  addDecals(grp, 'CAKRA-9', 'JET TRAINER', 0.82, 3.2);
  grp.userData.parts = { blade: null, disc: null, burner };
  return grp;
}

// ------------------------------------------------------------ registry

export const AIRCRAFT = [
  {
    id: 'merak', name: 'MERAK-1', kind: 'Radial Biplane',
    desc: 'Slow, honest, glued to the canyon walls.',
    maxSpeed: 62, stall: 21, build: buildMerak,
  },
  {
    id: 'cakra', name: 'CAKRA-9', kind: 'Jet Trainer',
    desc: 'Fast and twitchy. The river bends; so must you.',
    maxSpeed: 165, stall: 44, build: buildCakra,
  },
];

export function buildAircraft(id) {
  const ac = AIRCRAFT.find((a) => a.id === id) || AIRCRAFT[0];
  return ac.build();
}
