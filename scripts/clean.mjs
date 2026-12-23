// scripts/clean.mjs
// Removes regenerable intermediate files to reclaim disk space:
//   - out/stems/*.wav
//   - out/.clip_cache/     (unless --keep-cache)
//   - out/*_preview.mp4 & out/*_preview.srt
//
// Usage:
//   npm run clean -- 08
//   npm run clean -- --all --dry-run
//   npm run clean -- --all

import fs from 'node:fs';
import path from 'node:path';
import { ROOT, listProjects, resolveProject, getProjectPaths } from './resolve_project.mjs';

const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(`--${name}`);
const isAll = hasFlag('all');
const isDryRun = hasFlag('dry-run');
const keepCache = hasFlag('keep-cache');

function getSizeBytes(targetPath) {
  if (!fs.existsSync(targetPath)) return 0;
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) return stat.size;
  if (!stat.isDirectory()) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    total += getSizeBytes(path.join(targetPath, entry.name));
  }
  return total;
}

function fmtMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function collectTargets(slug) {
  const p = getProjectPaths(slug);
  const items = [];

  if (fs.existsSync(p.stemsDir)) {
    for (const f of fs.readdirSync(p.stemsDir)) {
      if (f.toLowerCase().endsWith('.wav')) {
        const full = path.join(p.stemsDir, f);
        items.push({ path: full, label: `out/stems/${f}`, bytes: getSizeBytes(full), isDir: false });
      }
    }
  }

  if (!keepCache) {
    const cacheDir = path.join(p.outDir, '.clip_cache');
    if (fs.existsSync(cacheDir)) {
      items.push({ path: cacheDir, label: 'out/.clip_cache/', bytes: getSizeBytes(cacheDir), isDir: true });
    }
  }

  if (fs.existsSync(p.outDir)) {
    for (const f of fs.readdirSync(p.outDir)) {
      const low = f.toLowerCase();
      if (low.includes('_preview') && (low.endsWith('.mp4') || low.endsWith('.srt'))) {
        const full = path.join(p.outDir, f);
        items.push({ path: full, label: `out/${f}`, bytes: getSizeBytes(full), isDir: false });
      }
    }
  }

  return items;
}

const targets = isAll ? listProjects() : [resolveProject(args)];
console.log(`[clean] Mode: ${isDryRun ? 'DRY-RUN (belum menghapus file)' : 'DELETE'} | Target: ${targets.length} proyek\n`);

let grandBytes = 0;
let grandCount = 0;

for (const slug of targets) {
  const items = collectTargets(slug);
  if (items.length === 0) continue;

  let projBytes = 0;
  for (const it of items) projBytes += it.bytes;
  grandBytes += projBytes;
  grandCount += items.length;

  console.log(`  [${slug}] ${items.length} item (${fmtMb(projBytes)})`);
  for (const it of items) {
    const action = isDryRun ? 'PLAN' : 'DEL ';
    console.log(`    [${action}] ${it.label.padEnd(36)} ${fmtMb(it.bytes).padStart(10)}`);
    if (!isDryRun) {
      fs.rmSync(it.path, { recursive: it.isDir, force: true });
    }
  }
}

console.log(`\n[clean] Total: ${grandCount} item, ${fmtMb(grandBytes)} ${isDryRun ? 'akan dibebaskan' : 'dibebaskan'}.`);
if (grandCount === 0) {
  console.log('[clean] Semua folder sudah bersih.');
}
