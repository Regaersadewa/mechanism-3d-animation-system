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

export function ensureBlueprintCompiled(slug) {
  const projDir = path.join(PROJECTS_DIR, slug);
  const autoPath = path.join(projDir, 'blueprint.auto.json');
  const dirPath = path.join(projDir, 'director.json');
  const bpPath = path.join(projDir, 'blueprint.json');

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
