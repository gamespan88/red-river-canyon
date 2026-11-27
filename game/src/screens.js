// screens.js — menu, results, crashed and paused screens, drawn on the HUD
// canvas over the live 3D scene. Same amber-on-near-black language as hud.js.
// Layout constants are shared between the drawing code and menuHitboxes(),
// so what you see is exactly what you can click.

import { COL, panel, label, num, pad } from './hud.js';

const MENU = {
  panelX: 36, panelY: 48, panelW: 470, panelH: 624,
  acY: 196, acH: 96, acGap: 12,
  soY: 452, soH: 58, soGap: 10,
  manualX: 880, manualY: 48, manualW: 364, manualH: 216,
  flyX: 850, flyY: 606, flyW: 394, flyH: 56,
};

export function menuHitboxes() {
  const boxes = [];
  for (let i = 0; i < 2; i++) {
    boxes.push({ x: MENU.panelX + 18, y: MENU.acY + i * (MENU.acH + MENU.acGap), w: MENU.panelW - 36, h: MENU.acH, type: 'aircraft', idx: i });
  }
  for (let i = 0; i < 3; i++) {
    boxes.push({ x: MENU.panelX + 18, y: MENU.soY + i * (MENU.soH + MENU.soGap), w: MENU.panelW - 36, h: MENU.soH, type: 'sortie', idx: i });
  }
  boxes.push({ x: MENU.flyX, y: MENU.flyY, w: MENU.flyW, h: MENU.flyH, type: 'fly', idx: 0 });
  return boxes;
}

function card(ctx, x, y, w, h, selected) {
  ctx.fillStyle = selected ? 'rgba(255,179,64,0.14)' : 'rgba(247,232,201,0.045)';
  ctx.strokeStyle = selected ? COL.amber : COL.edgeDim;
  ctx.lineWidth = selected ? 1.8 : 1.1;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.fill(); ctx.stroke();
  ctx.lineWidth = 1.2;
}

export function drawMenu(ctx, st) {
  ctx.clearRect(0, 0, 1280, 720);
  ctx.fillStyle = 'rgba(12,7,2,0.30)';
  ctx.fillRect(0, 0, 1280, 720);

  panel(ctx, MENU.panelX, MENU.panelY, MENU.panelW, MENU.panelH, 14);
  label(ctx, 62, 96, 'RED RIVER CANYON', 30, COL.amber, 'left', 800);
  label(ctx, 62, 122, 'Golden-Hour Canyon Stunt Flying', 12.5, COL.cream);
  label(ctx, 62, 148, 'Thread the river rings. Land on the mesa.', 11.5, COL.dim);

  label(ctx, 62, 182, 'AIRCRAFT', 10.5, COL.amber, 'left', 700);
  st.aircraftList.forEach((ac, i) => {
    const y = MENU.acY + i * (MENU.acH + MENU.acGap);
    card(ctx, MENU.panelX + 18, y, MENU.panelW - 36, MENU.acH, st.sel.aircraft === i);
    label(ctx, MENU.panelX + 38, y + 34, ac.name, 19, COL.cream, 'left', 800);
    label(ctx, MENU.panelX + 38, y + 56, ac.kind, 11, COL.dim);
    label(ctx, MENU.panelX + 38, y + 78, ac.desc, 10.5, COL.faint);
    label(ctx, MENU.panelX + MENU.panelW - 38, y + 34, `MAX ${Math.round(ac.maxSpeed * 1.944)} KT`, 11.5, COL.amber, 'right', 700);
    label(ctx, MENU.panelX + MENU.panelW - 38, y + 56, `STALL ${Math.round(ac.stall * 1.944)} KT`, 10.5, COL.dim, 'right', 600);
  });

  label(ctx, 62, 438, 'SORTIES', 10.5, COL.amber, 'left', 700);
  st.sortieList.forEach((so, i) => {
    const y = MENU.soY + i * (MENU.soH + MENU.soGap);
    card(ctx, MENU.panelX + 18, y, MENU.panelW - 36, MENU.soH, st.sel.sortie === i);
    label(ctx, MENU.panelX + 38, y + 25, `${i + 1}. ${so.name}`, 14.5, COL.cream, 'left', 700);
    label(ctx, MENU.panelX + 38, y + 45, so.sub, 10.5, COL.dim);
    label(ctx, MENU.panelX + MENU.panelW - 38, y + 25, `${so.ringCount} RINGS`, 11, COL.amber, 'right', 700);
    label(ctx, MENU.panelX + MENU.panelW - 38, y + 45, so.lightingName, 10, COL.dim, 'right', 600);
  });

  // Flight manual card.
  panel(ctx, MENU.manualX, MENU.manualY, MENU.manualW, MENU.manualH, 12);
  label(ctx, MENU.manualX + 22, MENU.manualY + 32, 'FLIGHT MANUAL', 12, COL.amber, 'left', 800);
  const lines = [
    'W/S throttle · ↑↓ pitch · ←→ bank',
    'A/D rudder · G gear · F flaps · C cam',
    'Fly the gold ring, then land on MESA STRIP:',
    '2 white 2 red PAPI = on glide. Gear down!',
  ];
  lines.forEach((ln, i) => label(ctx, MENU.manualX + 22, MENU.manualY + 66 + i * 26, ln, 11.5, i < 2 ? COL.cream : COL.dim));
  label(ctx, MENU.manualX + 22, MENU.manualY + 66 + 4 * 26, 'Rings pay more in a combo streak.', 11.5, COL.amber);

  // Sortie lighting chip + FLY button.
  const so = st.sortieList[st.sel.sortie];
  label(ctx, MENU.flyX, MENU.flyY - 34, 'SKY LIGHTING', 10.5, COL.amber, 'left', 700);
  ctx.fillStyle = 'rgba(255,179,64,0.16)';
  ctx.strokeStyle = COL.amber;
  ctx.beginPath(); ctx.roundRect(MENU.flyX, MENU.flyY - 26, 150, 30, 7); ctx.fill(); ctx.stroke();
  label(ctx, MENU.flyX + 75, MENU.flyY - 6, so.lightingName.toUpperCase(), 11.5, COL.amber, 'center', 700);

  ctx.fillStyle = COL.amber;
  ctx.beginPath(); ctx.roundRect(MENU.flyX, MENU.flyY, MENU.flyW, MENU.flyH, 10); ctx.fill();
  label(ctx, MENU.flyX + MENU.flyW / 2, MENU.flyY + 37, 'FLY  ▸  ENTER', 19, COL.dark, 'center', 800);
}

// ------------------------------------------------------------ results

export function drawResults(ctx, st) {
  ctx.clearRect(0, 0, 1280, 720);
  ctx.fillStyle = 'rgba(12,7,2,0.45)';
  ctx.fillRect(0, 0, 1280, 720);
  const r = st.res;
  panel(ctx, 330, 56, 620, 608, 14);
  label(ctx, 640, 92, 'SORTIE COMPLETE', 12, COL.amber, 'center', 700);
  label(ctx, 640, 124, r.sortieName, 25, COL.cream, 'center', 800);

  ctx.strokeStyle = COL.amber;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(640, 196, 50, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 1.2;
  label(ctx, 640, 218, r.grade, 54, COL.amber, 'center', 800);
  label(ctx, 640, 268, '★ ★ ★', 13, COL.amber, 'center', 700);

  const rows = [
    ['TIME', r.timeText],
    ['RINGS', `${r.ringsPassed} / ${r.ringsTotal}`],
    ['MAX COMBO', `×${r.maxCombo}`],
    ['LANDING', r.landingGrade],
    ['SINK RATE', `${r.sinkFpm} FPM`],
    ['CENTERLINE', `${r.centerlineM} M`],
    ['FUEL REMAINING', `${Math.round(r.fuelLeft * 100)}%`],
  ];
  rows.forEach(([k, v], i) => {
    const y = 302 + i * 25;
    label(ctx, 372, y, k, 12, COL.dim, 'left', 600);
    label(ctx, 908, y, v, 13, COL.cream, 'right', 700);
    ctx.strokeStyle = 'rgba(255,179,64,0.14)';
    ctx.beginPath(); ctx.moveTo(372, y + 7); ctx.lineTo(908, y + 7); ctx.stroke();
  });

  const pts = [
    ['RING POINTS', r.ringPts],
    ['LANDING BONUS', r.landPts],
    ['FUEL BONUS', r.fuelPts],
    ['TIME BONUS', r.timePts],
  ];
  pts.forEach(([k, v], i) => {
    const y = 492 + i * 23;
    label(ctx, 372, y, k, 11.5, COL.dim, 'left', 600);
    num(ctx, 908, y + 4, pad(v, 5), 14, COL.cream, 'right');
  });
  label(ctx, 372, 606, 'TOTAL', 15, COL.amber, 'left', 800);
  num(ctx, 908, 610, pad(r.total, 5), 26, COL.amber, 'right');
  label(ctx, 640, 640, 'ENTER — NEXT SORTIE · R — FLY AGAIN · M — HANGAR', 10.5, COL.faint, 'center', 600);
}

// ------------------------------------------------------------ crashed / paused

export function drawCrashed(ctx, st) {
  ctx.clearRect(0, 0, 1280, 720);
  ctx.fillStyle = 'rgba(20,4,2,0.5)';
  ctx.fillRect(0, 0, 1280, 720);
  panel(ctx, 390, 238, 500, 224, 14);
  label(ctx, 640, 292, 'AIRCRAFT DOWN', 26, COL.red, 'center', 800);
  label(ctx, 640, 330, st.crashReason || 'TERRAIN IMPACT', 15, COL.cream, 'center', 700);
  label(ctx, 640, 358, st.crashDetail || '', 11.5, COL.dim, 'center', 600);
  label(ctx, 640, 402, `RINGS FLOWN ${st.ringsDone} / ${st.ringsTotal} · SCORE ${pad(st.score, 5)}`, 12, COL.amber, 'center', 700);
  label(ctx, 640, 436, 'R — FLY AGAIN · M — HANGAR', 10.5, COL.faint, 'center', 600);
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8,5,2,0.5)';
  ctx.fillRect(0, 0, 1280, 720);
  label(ctx, 640, 340, 'PAUSED', 34, COL.amber, 'center', 800);
  label(ctx, 640, 378, 'P / ESC — RESUME · M — HANGAR', 12, COL.cream, 'center', 600);
}
