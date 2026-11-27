// main.ts — RED RIVER CANYON delivery program.
// Copies game/ and screenshots/ into /output, validates the handover caps,
// then writes /output/dossier.json with the kit's own buildDossier, so the
// dossier the scorer recomputes is byte-identical to the one handed in.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = '/output';

const MAX_SHOTS = 4;
const MAX_SHOT_BYTES = 262144;
const MAX_GAME_FILES = 993;
const MAX_GAME_BYTES = 50331648;

function treeStats(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      const sub = treeStats(p);
      files += sub.files;
      bytes += sub.bytes;
    } else {
      files += 1;
      bytes += st.size;
    }
  }
  return { files, bytes };
}

// --- screenshots: 3 or 4 images, each within the byte cap -----------------
const shotsDir = join(here, 'screenshots');
const shotNames = existsSync(shotsDir)
  ? readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort()
  : [];
if (shotNames.length < 3 || shotNames.length > MAX_SHOTS) {
  throw new Error(`screenshots/ must hold 3 or 4 images, found ${shotNames.length}`);
}
for (const name of shotNames) {
  const size = statSync(join(shotsDir, name)).size;
  if (size > MAX_SHOT_BYTES) {
    throw new Error(`screenshot ${name} is ${size} bytes, over the ${MAX_SHOT_BYTES} cap`);
  }
}

// --- game tree caps --------------------------------------------------------
const gameStats = treeStats(join(here, 'game'));
if (gameStats.files > MAX_GAME_FILES) {
  throw new Error(`game/ holds ${gameStats.files} files, over the ${MAX_GAME_FILES} cap`);
}
if (gameStats.bytes > MAX_GAME_BYTES) {
  throw new Error(`game/ is ${gameStats.bytes} bytes, over the ${MAX_GAME_BYTES} cap`);
}

// --- hand over -------------------------------------------------------------
// Clear the output directory's CONTENTS only: the grader mounts /output as
// a writable volume but the process may not delete the mount point itself
// (removing it needs write access to its parent, which fails with EACCES).
for (const name of readdirSync(out)) {
  rmSync(join(out, name), { recursive: true, force: true });
}
mkdirSync(join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);

console.log(`handed in: ${gameStats.files} game files, ${shotNames.length} screenshots, dossier ${dossier.length} bytes`);
