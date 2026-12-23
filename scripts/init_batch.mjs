// scripts/init_batch.mjs
// 1x Copy batch scripts from Gemini -> auto-create projects/<slug>/out + clean TTS-ready script.txt
// Usage:
//   npm run init-batch                  (reads directly from Windows clipboard)
//   npm run init-batch -- --dry-run     (preview parsed projects without writing files)
//   npm run init-batch -- --force       (overwrite existing script.txt)
//   npm run init-batch -- --file=x.txt  (read from a local text file instead of clipboard)

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getProjectPaths } from './resolve_project.mjs';
import { generateYoutubeMetadata } from './youtube_meta.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PROJECTS_DIR = path.join(ROOT, 'projects');

const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(`--${name}`);
const getArg = (name, fallback = null) => {
  const found = args.find((a) => a.startsWith(`--${name}=`));
  return found ? found.slice(`--${name}=`.length) : fallback;
};

const isDryRun = hasFlag('dry-run');
const isForce = hasFlag('force');
const fileArg = getArg('file', null);

function readWindowsClipboard() {
  const res = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-Clipboard -Raw'
    ],
    { encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 }
  );
  if (res.status !== 0) {
    console.error('[init-batch] Gagal membaca clipboard Windows:', res.stderr || 'Unknown error');
    process.exit(1);
  }
  return res.stdout || '';
}

function getNextProjectNumber() {
  if (!fs.existsSync(PROJECTS_DIR)) return 1;
  let maxNum = 0;
  for (const entry of fs.readdirSync(PROJECTS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const m = entry.name.match(/^(\d+)-/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return maxNum + 1;
}

function sanitizeSlug(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-')
    .replace(/[^a-z0-9-]+/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

function cleanScriptBody(rawBody) {
  let text = String(rawBody || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Remove accidental markdown code fences if user copied whole Gemini code block
  const lines = text.split('\n').filter((line) => !/^\s*```[a-zA-Z0-9_-]*\s*$/.test(line));

  // Normalize stray leading spaces on dialogue lines while preserving blank lines
  const normalized = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return '';
    return trimmed;
  });

  // Collapse 3+ consecutive blank lines into at most 1 blank line
  const collapsed = normalized.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return collapsed ? collapsed + '\n' : '';
}

function parseBatch(rawText) {
  const text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const headerRe = /^\s*={3,}\s*PROJECT\s*:\s*([^\n=]+?)\s*={0,}\s*$/gim;

  const matches = [];
  let m;
  while ((m = headerRe.exec(text)) !== null) {
    matches.push({
      rawName: m[1].trim(),
      headerStart: m.index,
      bodyStart: headerRe.lastIndex
    });
  }

  if (matches.length === 0) return [];

  const items = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].headerStart : text.length;
    const rawBody = text.slice(cur.bodyStart, nextStart);
    items.push({
      rawName: cur.rawName,
      body: cleanScriptBody(rawBody)
    });
  }
  return items;
}

function analyzeTtsScript(scriptText) {
  const lines = scriptText.split('\n');
  const speakers = new Set();
  const warnings = [];
  let speakerTurns = 0;
  let totalPauseSec = 0;
  let spokenWords = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // 1. Pause directive: [pause 0.5s] or [pause 1.2]
    const pauseMatch = line.match(/^\[pause\s+([\d.]+)\s*s?\]$/i);
    if (pauseMatch) {
      totalPauseSec += parseFloat(pauseMatch[1]) || 0;
      continue;
    }

    // 2. Speaker header with direction: [LEO | curious workshop friend, crisp pace]
    const spkMatch = line.match(/^\[([^\]|]+?)\s*\|\s*([^\]]+?)\]$/);
    if (spkMatch) {
      const spkName = spkMatch[1].trim().toUpperCase();
      speakers.add(spkName);
      speakerTurns++;
      continue;
    }

    // 3. Catch bare bracket tag like [LEO] without "| arahan suara"
    const bareBracket = line.match(/^\[([^\]]+)\]$/);
    if (bareBracket) {
      warnings.push(`Baris ${i + 1}: Tag "${line}" tidak memiliki format "| arahan suara" atau "[pause Xs]".`);
      continue;
    }

    // 4. Dialogue line: strip inline <tags> (e.g. <yawn>) and inline [pause ...] before counting words
    let spoken = line.replace(/<[^>]+>/g, ' ');
    spoken = spoken.replace(/\[pause\s+([\d.]+)\s*s?\]/gi, (_, sec) => {
      totalPauseSec += parseFloat(sec) || 0;
      return ' ';
    });
    const words = spoken.trim().split(/\s+/).filter(Boolean);
    spokenWords += words.length;
  }

  if (speakerTurns === 0) {
    warnings.push('Tidak ditemukan header pembicara berformat [NAMA | arahan suara].');
  }

  // Natural Shorts voiceover pace ~135 WPM actual TTS pace (2.25 words/sec) + explicit pauses
  const estSec = Math.round((spokenWords / 2.25 + totalPauseSec) * 10) / 10;
  if (spokenWords > 0 && estSec > 55) {
    warnings.push(`Estimasi durasi cukup panjang (~${estSec}s). Pertimbangkan pangkas agar masuk 45–55s untuk Shorts.`);
  } else if (spokenWords > 0 && estSec < 25) {
    warnings.push(`Estimasi durasi sangat pendek (~${estSec}s).`);
  }

  return {
    speakers: Array.from(speakers),
    speakerTurns,
    spokenWords,
    totalPauseSec: Math.round(totalPauseSec * 10) / 10,
    estSec,
    warnings
  };
}

function main() {
  let rawInput = '';
  if (fileArg) {
    const filePath = path.resolve(process.cwd(), fileArg);
    if (!fs.existsSync(filePath)) {
      console.error(`[init-batch] File tidak ditemukan: ${filePath}`);
      process.exit(1);
    }
    rawInput = fs.readFileSync(filePath, 'utf-8');
    console.log(`[init-batch] Membaca sumber dari file: ${filePath}`);
  } else {
    rawInput = readWindowsClipboard();
    console.log('[init-batch] Membaca sumber dari Windows Clipboard...');
  }

  if (!rawInput.trim()) {
    console.error('[init-batch] Input kosong. Copy dulu output batch dari Gemini, lalu jalankan ulang.');
    process.exit(1);
  }

  const parsed = parseBatch(rawInput);
  if (parsed.length === 0) {
    console.error('[init-batch] Tidak ditemukan pemisah "=== PROJECT: <nama-topik> ===" di dalam input.');
    console.error('Contoh format wajib:\n  === PROJECT: 01-gas-pump ===\n  [LEO | warm curious pace]\n  Ever notice...');
    process.exit(1);
  }

  fs.mkdirSync(PROJECTS_DIR, { recursive: true });
  let nextNum = getNextProjectNumber();
  const usedSlugs = new Set();

  let createdCount = 0;
  let overwrittenCount = 0;
  let skippedCount = 0;

  console.log(`\nDitemukan ${parsed.length} proyek${isDryRun ? ' (DRY-RUN, belum menulis file)' : ''}:\n`);

  for (const item of parsed) {
    let slug = sanitizeSlug(item.rawName);
    if (!slug) {
      console.warn(`  [SKIP] Nama proyek tidak valid: "${item.rawName}"`);
      skippedCount++;
      continue;
    }

    // Auto-prefix 01-, 02-, ... if Gemini omitted numeric prefix
    if (!/^\d{2,}-/.test(slug)) {
      slug = `${String(nextNum).padStart(2, '0')}-${slug}`;
      nextNum++;
    }

    if (usedSlugs.has(slug)) {
      console.warn(`  [SKIP] Duplikat slug dalam batch yang sama: ${slug}`);
      skippedCount++;
      continue;
    }
    usedSlugs.add(slug);

    const projDir = path.join(PROJECTS_DIR, slug);
    const p = getProjectPaths(projDir);
    const inputDir = p.inputDir;
    const outDir = p.outDir;
    const scriptPath = p.scriptWrite;
    const exists = fs.existsSync(p.script);

    const stats = analyzeTtsScript(item.body);
    let statusLabel = 'DRY-RUN';

    if (!isDryRun) {
      if (exists && !isForce) {
        statusLabel = 'SKIPPED (sudah ada, pakai --force untuk timpa)';
        skippedCount++;
      } else {
        fs.mkdirSync(inputDir, { recursive: true });
        fs.mkdirSync(outDir, { recursive: true });
        fs.writeFileSync(scriptPath, item.body, 'utf-8');
        if (exists) {
          statusLabel = 'OVERWRITTEN';
          overwrittenCount++;
        } else {
          statusLabel = 'CREATED';
          createdCount++;
        }
        try {
          generateYoutubeMetadata(projDir, { force: false, quiet: true });
        } catch (metaErr) {
          console.warn(`      [WARN] Gagal membuat youtube-metadata.txt: ${metaErr.message}`);
        }
      }
    }

    const spkList = stats.speakers.length > 0 ? stats.speakers.join(', ') : '-';
    console.log(`  [${statusLabel}] projects\\${slug}\\input\\script.txt`);
    if (!isDryRun && (statusLabel === 'CREATED' || statusLabel === 'OVERWRITTEN')) {
      console.log(`      + out\\youtube-metadata.txt (draft otomatis dibuat)`);
    }
    console.log(
      `      Speakers: ${spkList} (${stats.speakerTurns} blok) | Kata: ${stats.spokenWords} | Pause: ${stats.totalPauseSec}s | Est: ~${stats.estSec}s`
    );
    for (const w of stats.warnings) {
      console.warn(`      [WARN] ${w}`);
    }
  }

  console.log('\n------------------------------------------------------------');
  if (isDryRun) {
    console.log('Selesai (DRY-RUN). Jalankan tanpa --dry-run untuk membuat folder & script.txt.');
  } else {
    console.log(`Ringkasan: ${createdCount} dibuat, ${overwrittenCount} ditimpa, ${skippedCount} dilewati.`);
    console.log('Langkah berikutnya: Buka tiap projects\\<slug>\\input\\script.txt di app TTS-mu lalu simpan audionya ke folder input\\ proyek tersebut.');
  }
}

main();