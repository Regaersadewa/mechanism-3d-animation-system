// scripts/migrate_layout.mjs
// Migrates legacy flat projects/<SLUG>/ folders to Option A semi-structured layout:
//   projects/<SLUG>/
//   ├── input/          # script.txt, segments.json, audio.*, bgm.*, sfx.*, song-credit.txt
//   ├── .build/         # blueprint.auto.json, blueprint.json, timestamps.json, vo_envelope.json, timeline.txt
//   ├── clips/          # hook_*.mp4, proof_*.mp4 (unchanged)
//   ├── out/            # <slug>_*.mp4, .srt, contact-sheet.png, master.wav, youtube-metadata.txt, stems/
//   ├── scene.js
//   ├── director.json
//   └── clips.js        # (optional, unchanged)
//
// Usage:
//   npm run migrate-layout -- --dry-run
//   npm run migrate-layout
//   npm run migrate-layout -- --project=04-torque-wrench-click

import fs from 'node:fs';
import path from 'node:path';
import { ROOT, PROJECTS_DIR, listProjects, matchProjectSlug } from './resolve_project.mjs';

const AUDIO_EXTS = new Set(['.wav', '.mp3', '.m4a', '.flac', '.ogg', '.aac']);
const INPUT_FILES = new Set(['script.txt', 'segments.json', 'song-credit.txt', 'song_credit.txt']);
const BUILD_FILES = new Set([
  'blueprint.auto.json',
  'blueprint.json',
  'timestamps.json',
  'vo_envelope.json',
  'timeline.txt'
]);
const OUT_FILES = new Set(['youtube-metadata.txt']);

const args = process.argv.slice(2);
const isDryRun = args.includes('--dry-run');
const getArg = (name) => {
  const found = args.find((a) => a.startsWith(`--${name}=`));
  return found ? found.slice(`--${name}=`.length) : null;
};

const reqProject = getArg('project');
let targets = [];
if (reqProject) {
  const m = matchProjectSlug(reqProject);
  if (!m.slug) {
    console.error(`[migrate] ${m.error}`);
    process.exit(1);
  }
  targets = [m.slug];
} else {
  targets = listProjects();
}

if (targets.length === 0) {
  console.log('[migrate] Tidak ada folder proyek di projects/.');
  process.exit(0);
}

console.log(`[migrate] Mode: ${isDryRun ? 'DRY-RUN (belum memindahkan file)' : 'APPLY'} | Target: ${targets.length} proyek\n`);

let totalMoved = 0;
let totalSkipped = 0;

for (const slug of targets) {
  const projDir = path.join(PROJECTS_DIR, slug);
  const entries = fs.readdirSync(projDir, { withFileTypes: true }).filter((d) => d.isFile());
  const moves = [];

  for (const entry of entries) {
    const name = entry.name;
    const low = name.toLowerCase();
    const ext = path.extname(low);
    const src = path.join(projDir, name);

    if (INPUT_FILES.has(low) || AUDIO_EXTS.has(ext)) {
      const destName = low === 'song_credit.txt' ? 'song-credit.txt' : name;
      moves.push({ src, dst: path.join(projDir, 'input', destName), bucket: 'input' });
    } else if (BUILD_FILES.has(low)) {
      moves.push({ src, dst: path.join(projDir, '.build', name), bucket: '.build' });
    } else if (OUT_FILES.has(low)) {
      moves.push({ src, dst: path.join(projDir, 'out', name), bucket: 'out' });
    }
  }

  if (moves.length === 0) {
    console.log(`  [OK] ${slug} — sudah rapi (0 file perlu dipindah)`);
    continue;
  }

  console.log(`  [${slug}] ${moves.length} file:`);
  for (const m of moves) {
    const relSrc = path.relative(projDir, m.src);
    const relDst = path.relative(projDir, m.dst).replace(/\\/g, '/');
    if (fs.existsSync(m.dst)) {
      console.warn(`    [SKIP] ${relSrc} -> ${relDst} (tujuan sudah ada)`);
      totalSkipped++;
      continue;
    }
    if (isDryRun) {
      console.log(`    [PLAN] ${relSrc} -> ${relDst}`);
      totalMoved++;
    } else {
      fs.mkdirSync(path.dirname(m.dst), { recursive: true });
      fs.renameSync(m.src, m.dst);
      console.log(`    [MOVE] ${relSrc} -> ${relDst}`);
      totalMoved++;
    }
  }
}

console.log(`\n[migrate] Ringkasan: ${totalMoved} ${isDryRun ? 'akan dipindah' : 'dipindah'}, ${totalSkipped} dilewati.`);
if (!isDryRun) {
  console.log(`[migrate] Proyek selesai dimigrasikan ke struktur Opsi A di ${path.relative(ROOT, PROJECTS_DIR) || 'projects'}/`);
}
