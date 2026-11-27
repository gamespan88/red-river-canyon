[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/gamespan88/red-river-canyon/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/gamespan88/red-river-canyon/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

# RED RIVER CANYON — Golden-Hour Canyon Stunt Flying

A 3D stunt-flying game in a hand-built desert canyon. Take off from MESA
STRIP, a mesa-top airstrip, thread a line of gold rings down a winding
river canyon in a red radial biplane (or a jet trainer, if you are feeling
brave), then turn back and land on the strip — gear down, on the glide,
two white and two red on the PAPI.

The world is fully procedural: an analytic heightfield plateau carved by
a polyline river canyon with terraced rust-red walls, a sand-floored
channel with a ribbon river, ten strata mesas, pines and rocks scattered
by a seeded RNG, low-poly clouds, and three skies — dawn gold, high noon
and mesa dusk. The flight model is arcade-honest: throttle/pitch/bank
with a lift curve, a real stall that drops the nose and buffets the
wings, wind drift, flap and gear state, ring-plane crossing detection,
and a graded landing (sink rate, centreline, heading, speed).

## Controls

- **W / S** — throttle up / down
- **↑ / ↓** — pitch (↓ pulls the nose up)
- **← / →** — bank
- **A / D** — rudder
- **G** — landing gear · **F** — flaps (0° / 15° / 30°)
- **C** — chase / cockpit camera · **P / Esc** — pause · **M** — hangar

## Sorties

1. **Canyon Dawn** — six rings down the river at dawn, land RWY 09.
2. **River Slalom** — eight low, tight rings at noon in a 12 kt crosswind, land RWY 09.
3. **Mesa Dusk** — five rings at dusk on half a tank, land RWY 27 (opposite direction).

## Aircraft

- **MERAK-1** — radial biplane, 124 kt flat out, stalls at 41 kt. Slow and honest.
- **CAKRA-9** — jet trainer, 342 kt with the burner lit, stalls at 86 kt. The river bends; so must you.

## Architecture

- `game/index.html` — page shell: WebGL canvas + 1280×720 HUD overlay canvas + import map.
- `game/src/world.js` — heightfield, canyon carving, terrain colours, river ribbons, airstrip + PAPI, mesas/rocks/pines/clouds, gold rings, the three lightings.
- `game/src/plane.js` — both aircraft from three.js primitives with canvas-painted livery decals.
- `game/src/hud.js` — amber/bronze chase + cockpit instruments (compass, dials, attitude ball, sector minimap, PAPI diamonds).
- `game/src/screens.js` — hangar menu, results, crashed and paused screens + menu hitboxes.
- `game/src/main.js` — state machine, flight model, cameras, scoring, staged scenes.
- `game/src/input.js`, `game/src/audio.js` — keyboard/mouse, and a tiny WebAudio synth (engine hum, ring chime, thud, crash).
- `main.ts` — delivery program: copies `game/` + `screenshots/` to `/output` and writes the dossier via the kit's `buildDossier`.
- `serve.ts` — local static server for play-testing and screenshot capture.

The four screenshots are staged scenes, not gameplay luck: `main.js` reads
`?shot=title|rings|cockpit|complete` (see `shots.json`), freezes physics,
and composes a deterministic frame — hangar hero on the strip, a banked
run at the third canyon ring, a cockpit final with the PAPI lit 2-white /
2-red, and the S-grade results card.
