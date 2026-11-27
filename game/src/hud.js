// hud.js — the in-flight instruments, drawn on the 2D overlay canvas.
// Visual language: warm amber and bronze on near-black, cream numerals —
// a sun-baked desert cockpit, not a glass airliner.
//
// The state object `st` is built by main.js:
//   st.plane { knots, feet, courseDeg, pitchDeg, roll, fuel, throttle,
//              airframe, gearDown, flaps, stall }
//   st.sortieName, st.sortieSub, st.ringsDone, st.ringsTotal, st.nextDist
//   st.score, st.combo, st.windKt, st.phase ('rings' | 'final')
//   st.banner { title, sub } | null, st.locDev, st.glideDev
//   st.lead { x, y, visible } | null
//   st.map { path, rings: [{x, z, state}], plane: {x, z, course} }

export const COL = {
  panel: 'rgba(24,16,8,0.88)',
  panelSoft: 'rgba(24,16,8,0.66)',
  edge: 'rgba(255,179,64,0.55)',
  edgeDim: 'rgba(255,179,64,0.28)',
  amber: '#ffb340',
  cream: '#f7e8c9',
  dim: '#c9a86a',
  faint: '#8a744c',
  red: '#ff6a4a',
  green: '#7de08a',
  dark: '#140d05',
};

const TAU = Math.PI * 2;

export function panel(ctx, x, y, w, h, r = 10) {
  ctx.fillStyle = COL.panel;
  ctx.strokeStyle = COL.edge;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill(); ctx.stroke();
}

export function label(ctx, x, y, text, size = 12, colour = COL.dim, align = 'left', weight = 600) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

export function num(ctx, x, y, text, size = 30, colour = COL.cream, align = 'left') {
  ctx.fillStyle = colour;
  ctx.font = `800 ${size}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

export function pad(n, w) {
  return String(Math.max(0, Math.floor(n))).padStart(w, '0');
}

function bar(ctx, x, y, w, frac, colour) {
  ctx.fillStyle = 'rgba(255,179,64,0.16)';
  ctx.fillRect(x, y, w, 7);
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), 7);
}

function chip(ctx, x, y, w, text, on, colour = COL.green) {
  ctx.fillStyle = on ? 'rgba(125,224,138,0.16)' : 'rgba(255,106,74,0.14)';
  ctx.strokeStyle = on ? colour : COL.red;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x, y, w, 24, 6); ctx.fill(); ctx.stroke();
  label(ctx, x + w / 2, y + 16, text, 10.5, on ? colour : COL.red, 'center', 700);
}

// ------------------------------------------------------------ compass

function compass(ctx, cx, y, courseDeg, w = 300) {
  panel(ctx, cx - w / 2, y, w, 46, 8);
  const x0 = cx - w / 2 + 14, x1 = cx + w / 2 - 14;
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y, x1 - x0, 46); ctx.clip();
  const pxPerDeg = 2.6;
  for (let d = -60; d <= 60; d += 5) {
    const hdg = ((Math.round(courseDeg / 5) * 5 + d) % 360 + 360) % 360;
    const x = cx + (hdg - courseDeg + (Math.abs(hdg - courseDeg) > 180 ? (hdg > courseDeg ? -360 : 360) : 0)) * pxPerDeg;
    if (x < x0 || x > x1) continue;
    const major = hdg % 30 === 0;
    ctx.strokeStyle = major ? COL.amber : COL.edgeDim;
    ctx.beginPath(); ctx.moveTo(x, y + 30); ctx.lineTo(x, y + (major ? 16 : 23)); ctx.stroke();
    if (major) {
      const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      label(ctx, x, y + 13, names[hdg] || pad(hdg / 10, 2), 10, COL.cream, 'center', 700);
    }
  }
  ctx.restore();
  ctx.fillStyle = COL.amber;
  ctx.beginPath();
  ctx.moveTo(cx - 6, y + 46); ctx.lineTo(cx + 6, y + 46); ctx.lineTo(cx, y + 39);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = COL.panel;
  ctx.strokeStyle = COL.edgeDim;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(cx - 37, y + 50, 74, 19, 5); ctx.fill(); ctx.stroke();
  label(ctx, cx, y + 63, `HDG ${pad(courseDeg, 3)}°`, 12, COL.amber, 'center', 700);
}

// ------------------------------------------------------------ dials

function dial(ctx, cx, cy, r, frac, maxLabel, valueText, unitText, warn) {
  ctx.fillStyle = COL.panel;
  ctx.strokeStyle = COL.edge;
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill(); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const c = Math.cos(a), s = Math.sin(a);
    ctx.strokeStyle = i % 5 === 0 ? COL.amber : COL.edgeDim;
    ctx.beginPath();
    ctx.moveTo(cx + c * (r - 9), cy + s * (r - 9));
    ctx.lineTo(cx + c * (r - 3), cy + s * (r - 3));
    ctx.stroke();
    if (i % 5 === 0 && i !== 10) label(ctx, cx + c * (r - 20), cy + s * (r - 20) + 4, String(i * maxLabel / 10), 9.5, COL.dim, 'center', 700);
  }
  const a = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5;
  ctx.strokeStyle = warn ? COL.red : COL.cream;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * 8, cy - Math.sin(a) * 8);
  ctx.lineTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14));
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.fillStyle = COL.amber;
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, TAU); ctx.fill();
  num(ctx, cx, cy + r * 0.52, valueText, 21, warn ? COL.red : COL.cream, 'center');
  label(ctx, cx, cy + r * 0.78, unitText, 9, COL.faint, 'center', 700);
}

// ------------------------------------------------------------ minimap

const MAP_WORLD = 2450;
export function drawMinimap(ctx, x, y, w, h, map, title) {
  panel(ctx, x, y, w, h);
  label(ctx, x + 14, y + 22, title, 10.5, COL.amber, 'left', 700);
  const mx = x + 12, my = y + 30, mw = w - 24, mh = h - 40;
  const sx = (wx) => mx + (wx + MAP_WORLD) / (MAP_WORLD * 2) * mw;
  const sz = (wz) => my + (wz + MAP_WORLD) / (MAP_WORLD * 2) * mh;
  ctx.strokeStyle = 'rgba(255,179,64,0.2)';
  ctx.strokeRect(mx, my, mw, mh);
  // river
  ctx.strokeStyle = '#4fa8b8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  map.path.forEach(([wx, wz], i) => { if (i === 0) ctx.moveTo(sx(wx), sz(wz)); else ctx.lineTo(sx(wx), sz(wz)); });
  ctx.stroke();
  ctx.lineWidth = 1;
  // runway
  ctx.strokeStyle = COL.cream;
  ctx.beginPath();
  ctx.moveTo(sx(map.runway.cx - map.runway.len / 2), sz(map.runway.cz));
  ctx.lineTo(sx(map.runway.cx + map.runway.len / 2), sz(map.runway.cz));
  ctx.stroke();
  // rings
  for (const r of map.rings) {
    ctx.fillStyle = r.state === 'passed' ? COL.green : r.state === 'missed' ? COL.red : r.state === 'next' ? COL.amber : COL.faint;
    ctx.beginPath(); ctx.arc(sx(r.x), sz(r.z), r.state === 'next' ? 4 : 2.6, 0, TAU); ctx.fill();
  }
  // plane
  const px = sx(map.plane.x), py = sz(map.plane.z);
  ctx.fillStyle = COL.amber;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(Math.atan2(Math.sin(map.plane.course), Math.cos(map.plane.course)) + Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(0, -6); ctx.lineTo(4, 5); ctx.lineTo(-4, 5);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------ banner

function drawBanner(ctx, banner) {
  const w = 430;
  panel(ctx, 640 - w / 2, 96, w, 58, 9);
  label(ctx, 640, 122, banner.title, 19, COL.amber, 'center', 800);
  label(ctx, 640, 143, banner.sub, 11.5, COL.cream, 'center', 600);
}

// ------------------------------------------------------------ chase HUD

export function drawChaseHud(ctx, st) {
  ctx.clearRect(0, 0, 1280, 720);
  const p = st.plane;

  compass(ctx, 640, 16, p.courseDeg);

  // Sortie / rings card, top-left.
  panel(ctx, 24, 16, 302, 92);
  label(ctx, 40, 40, st.sortieName.toUpperCase(), 15, COL.cream, 'left', 800);
  label(ctx, 40, 59, st.sortieSub, 10.5, COL.dim);
  if (st.phase === 'final') {
    label(ctx, 40, 84, 'ALL RINGS FLOWN — LAND', 12, COL.amber, 'left', 700);
    label(ctx, 40, 100, 'MESA STRIP · follow the PAPI', 10.5, COL.dim);
  } else {
    label(ctx, 40, 84, `RINGS ${pad(st.ringsDone, 2)} / ${pad(st.ringsTotal, 2)}`, 13, COL.amber, 'left', 700);
    label(ctx, 190, 84, st.nextDist != null ? `NEXT ${Math.round(st.nextDist)} M` : '', 11.5, COL.cream, 'left', 600);
    label(ctx, 40, 100, 'Thread the gold ring', 10.5, COL.dim);
  }
  label(ctx, 40, 128, p.gearDown ? '● GEAR DOWN' : '○ GEAR UP', 10.5, p.gearDown ? COL.green : COL.red, 'left', 700);
  label(ctx, 150, 128, 'LIVE', 10.5, COL.red, 'left', 700);

  // Score card, top-right.
  panel(ctx, 954, 16, 302, 92);
  label(ctx, 970, 40, 'SCORE', 10.5, COL.dim, 'left', 700);
  num(ctx, 1240, 44, pad(st.score, 5), 24, COL.amber, 'right');
  label(ctx, 970, 68, `COMBO ×${st.combo}`, 12.5, st.combo > 1 ? COL.amber : COL.dim, 'left', 700);
  label(ctx, 970, 88, `WIND ${pad(st.windKt, 2)} KT`, 11, COL.cream, 'left', 600);
  label(ctx, 1080, 88, st.phase === 'final' ? 'FINAL' : 'STUNT RUN', 11, COL.dim, 'left', 600);

  // Dials.
  dial(ctx, 108, 320, 66, p.knots / 320, 320, pad(p.knots, 3), 'KNOTS', p.stall);
  dial(ctx, 1172, 320, 66, p.feet / 6000, 6000, pad(p.feet, 4), 'FEET MSL', false);

  // Centre reticle + lead marker.
  ctx.strokeStyle = 'rgba(247,232,201,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(640, 318, 15, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(640, 292); ctx.lineTo(640, 304); ctx.moveTo(640, 332); ctx.lineTo(640, 344);
  ctx.moveTo(614, 318); ctx.lineTo(626, 318); ctx.moveTo(654, 318); ctx.lineTo(666, 318);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  if (st.lead && st.lead.visible) {
    const { x, y } = st.lead;
    ctx.strokeStyle = COL.amber;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(Math.PI / 4);
    ctx.strokeRect(-8, -8, 16, 16);
    ctx.restore();
  }
  if (p.stall) label(ctx, 640, 380, '— STALL —', 17, COL.red, 'center', 800);

  if (st.banner) drawBanner(ctx, st.banner);

  // Instruments, bottom-left.
  panel(ctx, 24, 512, 302, 184);
  label(ctx, 40, 536, 'FLIGHT INSTRUMENTS', 10.5, COL.amber, 'left', 700);
  attitudeBall(ctx, 92, 606, 46, p.pitchDeg, -p.roll);
  label(ctx, 40, 684, `${p.vsFpm >= 0 ? '+' : '−'}${pad(Math.abs(p.vsFpm), 4)} FPM`, 10.5, COL.dim, 'left', 600);
  const bx = 160, bw = 148;
  label(ctx, bx, 566, 'FUEL', 10, COL.dim); label(ctx, bx + bw, 566, `${Math.round(p.fuel * 100)}%`, 10, COL.cream, 'right');
  bar(ctx, bx, 574, bw, p.fuel, p.fuel < 0.25 ? COL.red : COL.amber);
  label(ctx, bx, 606, 'THROTTLE', 10, COL.dim); label(ctx, bx + bw, 606, `${Math.round(p.throttle * 100)}%`, 10, COL.cream, 'right');
  bar(ctx, bx, 614, bw, p.throttle, COL.amber);
  label(ctx, bx, 646, 'AIRFRAME', 10, COL.dim); label(ctx, bx + bw, 646, `${Math.round(p.airframe * 100)}%`, 10, COL.cream, 'right');
  bar(ctx, bx, 654, bw, p.airframe, COL.green);

  // Bottom-centre chips.
  chip(ctx, 452, 678, 108, p.gearDown ? 'GEAR DOWN' : 'GEAR UP', p.gearDown);
  chip(ctx, 572, 678, 96, `FLAPS ${p.flaps}°`, p.flaps > 0, COL.amber);
  chip(ctx, 680, 678, 108, `WIND ${pad(st.windKt, 2)} KT`, true, COL.amber);

  drawMinimap(ctx, 954, 500, 302, 196, st.map, 'CANYON SECTOR');

  label(ctx, 640, 712, 'W/S THROTTLE · ARROWS FLY · A/D RUDDER · C CAMERA · G GEAR · F FLAPS · P PAUSE', 9.5, 'rgba(201,168,106,0.6)', 'center', 600);
}

// ------------------------------------------------------------ attitude

export function attitudeBall(ctx, cx, cy, r, pitchDeg, roll) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(roll);
  const po = Math.max(-r, Math.min(r, pitchDeg * 1.6));
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-r - 4, po, (r + 4) * 2, r * 2 + 8);
  ctx.fillStyle = '#8fb6c9';
  ctx.fillRect(-r - 4, po - r * 2 - 8, (r + 4) * 2, r * 2 + 8);
  ctx.strokeStyle = 'rgba(247,232,201,0.9)';
  ctx.beginPath(); ctx.moveTo(-r - 4, po); ctx.lineTo(r + 4, po); ctx.stroke();
  ctx.strokeStyle = 'rgba(247,232,201,0.55)';
  for (const off of [-16, 16]) {
    ctx.beginPath(); ctx.moveTo(-13, po + off); ctx.lineTo(13, po + off); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = COL.edge;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
  ctx.strokeStyle = COL.amber;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - 6, cy); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx + 6, cy); ctx.lineTo(cx + r * 0.55, cy);
  ctx.stroke();
  ctx.lineWidth = 1.2;
}

// ------------------------------------------------------------ cockpit HUD

export function drawCockpitHud(ctx, st, proj) {
  ctx.clearRect(0, 0, 1280, 720);
  const p = st.plane;

  // Slim cockpit pillars + header bar (the airframe around the glass).
  ctx.fillStyle = '#171008';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(104, 0); ctx.lineTo(142, 300); ctx.lineTo(128, 470); ctx.lineTo(0, 500); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(1280, 0); ctx.lineTo(1176, 0); ctx.lineTo(1138, 300); ctx.lineTo(1152, 470); ctx.lineTo(1280, 500); ctx.closePath(); ctx.fill();
  ctx.fillRect(104, 0, 1072, 24);

  label(ctx, 24, 44, `${st.sortieName.toUpperCase()} · COCKPIT`, 11, COL.cream, 'left', 700);
  label(ctx, 1256, 44, `CAM: COCKPIT · PTS ${pad(st.score, 5)}`, 11, COL.cream, 'right', 700);
  compass(ctx, 640, 34, p.courseDeg, 260);

  // HUD ladder on the glass.
  ctx.save();
  ctx.beginPath(); ctx.roundRect(430, 110, 420, 270, 16); ctx.clip();
  ctx.translate(640, 248);
  ctx.rotate(-p.roll * 0.6);
  ctx.strokeStyle = 'rgba(125,224,138,0.55)';
  ctx.lineWidth = 1.4;
  for (const d of [-20, -10, 0, 10, 20]) {
    const yy = -p.pitchDeg * 3 + d * 3;
    if (Math.abs(yy) > 120) continue;
    ctx.setLineDash(d < 0 ? [6, 6] : []);
    ctx.beginPath(); ctx.moveTo(-92, yy); ctx.lineTo(92, yy); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
  ctx.strokeStyle = 'rgba(125,224,138,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(640, 248, 33, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(640, 200); ctx.lineTo(640, 221); ctx.moveTo(640, 275); ctx.lineTo(640, 296);
  ctx.moveTo(592, 248); ctx.lineTo(613, 248); ctx.moveTo(667, 248); ctx.lineTo(688, 248);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  if (st.phase === 'final') {
    ctx.fillStyle = COL.green;
    const lx = 640 + Math.max(-1, Math.min(1, st.locDev || 0)) * 118;
    const gy = 248 + Math.max(-1, Math.min(1, st.glideDev || 0)) * 78;
    ctx.save(); ctx.translate(lx, 336); ctx.rotate(Math.PI / 4); ctx.fillRect(-5, -5, 10, 10); ctx.restore();
    ctx.save(); ctx.translate(738, gy); ctx.rotate(Math.PI / 4); ctx.fillRect(-5, -5, 10, 10); ctx.restore();
  }
  if (p.stall) label(ctx, 640, 420, '— STALL —', 16, COL.red, 'center', 800);
  if (st.banner) {
    panel(ctx, 640 - 215, 400, 430, 58, 9);
    label(ctx, 640, 426, st.banner.title, 19, COL.amber, 'center', 800);
    label(ctx, 640, 447, st.banner.sub, 11.5, COL.cream, 'center', 600);
  }

  // Dashboard band.
  ctx.fillStyle = '#0f0a05';
  ctx.fillRect(0, 470, 1280, 250);
  ctx.fillStyle = '#241708';
  ctx.fillRect(0, 470, 1280, 7);

  drawMinimap(ctx, 36, 492, 300, 196, st.map, 'CANYON PATH / NAV');

  panel(ctx, 356, 492, 330, 196);
  label(ctx, 372, 516, `HDG ${pad(p.courseDeg, 3)}°`, 11, COL.amber, 'left', 700);
  attitudeBall(ctx, 521, 600, 60, p.pitchDeg, -p.roll);
  ctx.fillStyle = COL.panel;
  num(ctx, 413, 612, pad(p.knots, 3), 19, COL.cream, 'center');
  label(ctx, 413, 632, 'KNOTS', 9, COL.faint, 'center', 700);
  num(ctx, 629, 612, pad(p.feet, 4), 19, COL.cream, 'center');
  label(ctx, 629, 632, 'FEET', 9, COL.faint, 'center', 700);

  panel(ctx, 706, 492, 300, 196);
  label(ctx, 722, 516, 'ENGINE / FUEL', 11, COL.amber, 'left', 700);
  const fx = 782, fy = 584;
  ctx.strokeStyle = COL.edgeDim; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(fx, fy, 33, Math.PI * 0.8, Math.PI * 2.2); ctx.stroke();
  ctx.strokeStyle = p.fuel < 0.25 ? COL.red : COL.amber;
  ctx.beginPath(); ctx.arc(fx, fy, 33, Math.PI * 0.8, Math.PI * 0.8 + Math.PI * 1.4 * p.fuel); ctx.stroke();
  ctx.lineWidth = 1.2;
  num(ctx, fx, fy + 7, `${Math.round(p.fuel * 100)}%`, 15, COL.cream, 'center');
  label(ctx, fx, fy + 52, 'FUEL QTY', 8.5, COL.faint, 'center', 700);
  const rows = [
    ['THROTTLE', `${Math.round(p.throttle * 100)}%`],
    ['AIRFRAME', `${Math.round(p.airframe * 100)}%`],
    ['WIND', `${pad(st.windKt, 2)} KT`],
  ];
  rows.forEach(([k, v], i) => {
    label(ctx, 852, 552 + i * 26, k, 10.5, COL.dim);
    label(ctx, 990, 552 + i * 26, v, 12, COL.cream, 'right', 700);
  });
  chip(ctx, 722, 648, 84, p.gearDown ? 'GEAR ON' : 'GEAR OFF', p.gearDown);
  chip(ctx, 816, 648, 84, `FLAPS ${p.flaps}°`, p.flaps > 0, COL.amber);
  chip(ctx, 910, 648, 80, 'BRK OFF', true, COL.amber);
}
