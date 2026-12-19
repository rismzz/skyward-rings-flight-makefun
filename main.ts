// Skyward Rings: Island Courier — entry program for make.fun's
// "Make the best flight game" bounty (Node 22, standard library only).
//
// The game itself is the static site under game/: plain canvas code
// with no library and no network request, playable offline in a
// desktop browser. This program hands it in: it copies game/ and
// screenshots/ from beside this file into /output and writes
// /output/dossier.json with buildDossier from the vendored make.fun
// library, exactly the summary the judge reads.
//
// Run it locally with MAKEFUN_OUTPUT_DIR standing in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it locally with any static server, e.g.:
//   python3 -m http.server --directory game 8080

import { cpSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty. Only text_max_bytes shapes the
// dossier bytes; the rest make this program refuse locally anything
// the scorer would refuse (too many screenshots, an oversized game
// tree, an over-long path), so a clean local run means a clean grade.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function handIn(): void {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  }
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
}

try {
  handIn();
  const dossierBytes = statSync(join(out, 'dossier.json')).size;
  console.log(
    `Skyward Rings handed in: game/, screenshots/ and dossier.json ` +
    `(${dossierBytes} bytes) written to ${out}`,
  );
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: buildDossier refuses this entry: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
