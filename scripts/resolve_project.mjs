// scripts/resolve_project.mjs
// Shared project slug resolver & auto-compile helper for all workflow scripts.
// Supports:
//   --project=01-click-pen-cam  (also tolerates accidental --project==01-click-pen-cam)
//   --project 01-click-pen-cam
//   positional 01-click-pen-cam or short prefix like 01
//   fallback to .active-project, then latest non-00-* project, then 00-sandbox-test.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const PROJECTS_DIR = path.join(ROOT, 'projects');
export const ACTIVE_FILE = path.join(ROOT, '.active-project');

export function listProjects() {
  if (!fs.existsSync(PROJECTS_DIR)) return [];
  return fs
    .readdirSync(PROJECTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

export function isSandboxProject(slug) {
  return slug.startsWith('00-');
}

function cleanRawSlug(raw) {
  if (!raw) return '';
  let s = String(raw).trim();
  // Strip accidental leading '=' (e.g. --project==01-click-pen-cam) or 'projects/' prefix
  s = s.replace(/^=+/, '').replace(/^projects[\\/]+/i, '').replace(/[\\/]+$/, '');
  return s;
}

export function matchProjectSlug(rawInput) {
  const projs = listProjects();
  const cleaned = cleanRawSlug(rawInput);
  if (!cleaned) return { slug: null, error: null };

  // 1. Exact match
  if (projs.includes(cleaned)) return { slug: cleaned, error: null };

  // 2. Case-insensitive exact match
  const low = cleaned.toLowerCase();
  const ciExact = projs.find((p) => p.toLowerCase() === low);
  if (ciExact) return { slug: ciExact, error: null };

  // 3. Unique prefix match (e.g. "01" -> "01-click-pen-cam", "01-click" -> "01-click-pen-cam")
  const prefixMatches = projs.filter(
    (p) => p.toLowerCase().startsWith(low + '-') || p.toLowerCase().startsWith(low)
  );
  if (prefixMatches.length === 1) {
    return { slug: prefixMatches[0], error: null };
  }
  if (prefixMatches.length > 1) {
    return {
      slug: null,
      error: `Prefix "${cleaned}" cocok dengan beberapa proyek: ${prefixMatches.join(', ')}`
    };
  }

  return {
    slug: null,
    error: `Folder proyek tidak ditemukan: "${cleaned}". Proyek tersedia: ${projs.join(', ') || '(kosong)'}`
  };
}

export function extractRawProjectArg(args) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--project=')) {
      return a.slice('--project='.length);
    }
    if (a === '--project' && i + 1 < args.length && !args[i + 1].startsWith('--')) {
      return args[i + 1];
    }
  }
  // Fallback: first positional arg that isn't a flag or value of another space-separated flag
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) continue;
    const prev = i > 0 ? args[i - 1] : '';
    if (prev.startsWith('--') && !prev.includes('=')) continue;
    return a;
  }
  return null;
}

export function resolveProject(args = process.argv.slice(2)) {
  const raw = extractRawProjectArg(args);
  if (raw) {
    const res = matchProjectSlug(raw);
    if (res.slug) return res.slug;
    console.error(`[project] ${res.error}`);
    process.exit(1);
  }

  if (fs.existsSync(ACTIVE_FILE)) {
    const val = cleanRawSlug(fs.readFileSync(ACTIVE_FILE, 'utf-8'));
    if (val && fs.existsSync(path.join(PROJECTS_DIR, val))) {
      return val;
    }
  }

  const projs = listProjects();
  const prod = projs.filter((p) => !isSandboxProject(p));
  if (prod.length > 0) return prod[prod.length - 1];
  if (projs.includes('00-sandbox-test')) return '00-sandbox-test';
  return projs[0] || '00-sandbox-test';
}

function pickExisting(preferred, fallback) {
  if (fs.existsSync(preferred)) return preferred;
  if (fallback && fs.existsSync(fallback)) return fallback;
  return preferred;
}

export function getProjectPaths(slugOrDir) {
  const dir =
    slugOrDir && (path.isAbsolute(slugOrDir) || /[\\/]/.test(String(slugOrDir))) && fs.existsSync(slugOrDir)
      ? path.resolve(slugOrDir)
      : path.join(PROJECTS_DIR, String(slugOrDir));

  const inputDir = path.join(dir, 'input');
  const buildDir = path.join(dir, '.build');
  const clipsDir = path.join(dir, 'clips');
  const outDir = path.join(dir, 'out');
  const stemsDir = path.join(outDir, 'stems');

  const findSongCredit = () => {
    const candidates = [
      path.join(inputDir, 'song-credit.txt'),
      path.join(inputDir, 'song_credit.txt'),
      path.join(dir, 'song-credit.txt'),
      path.join(dir, 'song_credit.txt')
    ];
    return candidates.find((p) => fs.existsSync(p)) || null;
  };

  return {
    dir,
    inputDir,
    buildDir,
    clipsDir,
    outDir,
    stemsDir,
    inputSearchDirs: [inputDir, dir],

    // Root code & director files
    scene: path.join(dir, 'scene.js'),
    director: path.join(dir, 'director.json'),
    clipsJs: path.join(dir, 'clips.js'),

    // Canonical Option A write paths
    scriptWrite: path.join(inputDir, 'script.txt'),
    songCreditWrite: path.join(inputDir, 'song-credit.txt'),
    blueprintAutoWrite: path.join(buildDir, 'blueprint.auto.json'),
    blueprintWrite: path.join(buildDir, 'blueprint.json'),
    timestampsWrite: path.join(buildDir, 'timestamps.json'),
    voEnvelopeWrite: path.join(buildDir, 'vo_envelope.json'),
    timelineWrite: path.join(buildDir, 'timeline.txt'),
    youtubeMetaWrite: path.join(outDir, 'youtube-metadata.txt'),

    // Resolved read paths (Option A preferred, legacy root fallback)
    script: pickExisting(path.join(inputDir, 'script.txt'), path.join(dir, 'script.txt')),
    blueprintAuto: pickExisting(path.join(buildDir, 'blueprint.auto.json'), path.join(dir, 'blueprint.auto.json')),
    blueprint: pickExisting(path.join(buildDir, 'blueprint.json'), path.join(dir, 'blueprint.json')),
    timestamps: pickExisting(path.join(buildDir, 'timestamps.json'), path.join(dir, 'timestamps.json')),
    voEnvelope: pickExisting(path.join(buildDir, 'vo_envelope.json'), path.join(dir, 'vo_envelope.json')),
    timeline: pickExisting(path.join(buildDir, 'timeline.txt'), path.join(dir, 'timeline.txt')),
    youtubeMeta: pickExisting(path.join(outDir, 'youtube-metadata.txt'), path.join(dir, 'youtube-metadata.txt')),

    findSongCredit
  };
}

export function ensureBlueprintCompiled(slug) {
  const p = getProjectPaths(slug);
  const autoPath = p.blueprintAuto;
  const dirPath = p.director;
  const bpPath = p.blueprint;

  if (!fs.existsSync(autoPath) || !fs.existsSync(dirPath)) {
    return true; // Legacy mode or not yet authored
  }

  let needsCompile = !fs.existsSync(bpPath);
  if (!needsCompile) {
    const bpMtime = fs.statSync(bpPath).mtimeMs;
    if (fs.statSync(autoPath).mtimeMs > bpMtime || fs.statSync(dirPath).mtimeMs > bpMtime) {
      needsCompile = true;
    }
  }

  if (needsCompile) {
    console.log(`[workflow] Auto-compiling blueprint.json untuk ${slug}...`);
    const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'validate.mjs'), `--project=${slug}`], {
      stdio: 'inherit'
    });
    return res.status === 0;
  }
  return true;
}
