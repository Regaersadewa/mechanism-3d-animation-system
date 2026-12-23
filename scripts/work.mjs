// scripts/work.mjs
// Unified workflow runner: active project switcher, dashboard status,
// auto-validated check/preview/render, and unattended batch rendering.
//
// Usage:
//   npm run status
//   npm run use 01-gas-pump-nozzle
//   npm run check
//   npm run preview
//   npm run render-one [-- --fast]
//   npm run render-batch [-- --fast --force]

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  ROOT,
  PROJECTS_DIR,
  ACTIVE_FILE,
  listProjects,
  isSandboxProject,
  matchProjectSlug,
  extractRawProjectArg,
  resolveProject,
  getProjectPaths
} from './resolve_project.mjs';
import { resolveSpeedConfig } from './speedup.mjs';

const AUDIO_EXTS = ['.wav', '.mp3', '.m4a', '.flac', '.ogg', '.aac'];

const [cmd, ...rest] = process.argv.slice(2);
const hasFlag = (name) => rest.includes(`--${name}`);
const getFlagVal = (name, fallback = null) => {
  const found = rest.find((a) => a.startsWith(`--${name}=`));
  return found ? found.slice(`--${name}=`.length) : fallback;
};

function resolveExpectedOutputMp4(slug, isFast = false, useCliSpeed = true) {
  const p = getProjectPaths(slug);
  const outDir = p.outDir;
  const baseName = `${slug}${isFast ? '_preview' : ''}`;

  let pp = {};
  let durationSec = null;
  for (const cfgPath of [p.director, p.blueprint]) {
    if (!fs.existsSync(cfgPath)) continue;
    try {
      const data = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      if (data.postProcess && Object.keys(pp).length === 0) pp = data.postProcess;
      if (typeof data.duration === 'number' && durationSec === null) durationSec = data.duration;
    } catch {}
  }
  if (durationSec === null && fs.existsSync(p.blueprintAuto)) {
    try {
      const data = JSON.parse(fs.readFileSync(p.blueprintAuto, 'utf-8'));
      if (typeof data.duration === 'number') durationSec = data.duration;
    } catch {}
  }

  const noSpeedup = useCliSpeed && hasFlag('no-speedup');
  const cliPreset = useCliSpeed ? getFlagVal('preset', null) : null;
  const cliSpeed = useCliSpeed && getFlagVal('speed', null) ? parseFloat(getFlagVal('speed')) : null;
  const cliTarget = useCliSpeed && getFlagVal('target-sec', null) ? parseFloat(getFlagVal('target-sec')) : null;
  const effReplace = (useCliSpeed && hasFlag('replace')) || Boolean(pp.replace);

  const effPreset = cliPreset ?? (!cliSpeed && !cliTarget ? pp.speedPreset ?? null : null);
  const effSpeed = cliSpeed ?? (typeof pp.speed === 'number' ? pp.speed : null);
  const effTargetSec = cliTarget ?? (typeof pp.targetSec === 'number' ? pp.targetSec : null);

  let speedCfg = null;
  if (!noSpeedup && (effPreset || effSpeed || effTargetSec)) {
    try {
      speedCfg = resolveSpeedConfig({ preset: effPreset, speed: effSpeed, targetSec: effTargetSec, durationSec });
    } catch {}
  }

  const isSpedUp = Boolean(speedCfg && Math.abs(speedCfg.speed - 1.0) >= 0.005);
  const fileName = isSpedUp && !effReplace ? `${baseName}_${speedCfg.tag}.mp4` : `${baseName}.mp4`;
  return path.join(outDir, fileName);
}

function readActiveProject() {
  return resolveProject(rest);
}

function isNonVoAudioFilename(filename) {
  const stem = path.parse(filename.toLowerCase()).name;
  return (
    stem === 'bgm' ||
    stem.startsWith('bgm_') ||
    stem.startsWith('bgm-') ||
    stem.startsWith('custom_bgm') ||
    stem === 'sfx' ||
    stem.startsWith('sfx_') ||
    stem.startsWith('sfx-') ||
    stem.startsWith('custom_sfx')
  );
}

function hasAnyAudio(projDir) {
  const p = getProjectPaths(projDir);
  for (const searchDir of p.inputSearchDirs) {
    if (!fs.existsSync(searchDir)) continue;
    const files = fs.readdirSync(searchDir);
    if (
      files.some((f) => {
        const low = f.toLowerCase();
        if (isNonVoAudioFilename(low)) return false;
        return AUDIO_EXTS.some((ext) => low.endsWith(ext));
      })
    ) {
      return true;
    }
  }
  return false;
}

function getProjectFlags(slug) {
  const p = getProjectPaths(slug);
  const dir = p.dir;
  const hasScript = fs.existsSync(p.script);
  const hasAudio = hasAnyAudio(dir);
  const hasPrep =
    fs.existsSync(p.blueprintAuto) &&
    fs.existsSync(p.timeline) &&
    fs.existsSync(p.voEnvelope);
  const hasScene = fs.existsSync(p.scene);
  const hasDirector = fs.existsSync(p.director);
  const hasLegacyBp = fs.existsSync(p.blueprint);
  const hasGrid = fs.existsSync(path.join(p.outDir, 'contact-sheet.png'));
  const expectedMp4 = resolveExpectedOutputMp4(slug, false, false);
  const defaultMp4 = path.join(p.outDir, `${slug}.mp4`);
  const mp4Path = fs.existsSync(expectedMp4) ? expectedMp4 : defaultMp4;
  const hasMp4 = fs.existsSync(mp4Path);
  const mp4Stale = hasMp4 && !isRenderUpToDate(slug, false);

  let durationSec = null;
  let hasSpeedPreset = false;
  for (const cfgPath of [p.director, p.blueprint, p.blueprintAuto]) {
    if (!fs.existsSync(cfgPath)) continue;
    try {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      if (durationSec === null && typeof cfg.duration === 'number') durationSec = cfg.duration;
      const pp = cfg.postProcess;
      if (pp && (pp.speedPreset && pp.speedPreset !== 'none' || typeof pp.speed === 'number' || typeof pp.targetSec === 'number')) {
        hasSpeedPreset = true;
      }
    } catch {}
  }

  let clipsState = '-';
  if (fs.existsSync(p.clipsJs)) {
    const clipsDir = path.join(dir, 'clips');
    const mp4s = fs.existsSync(clipsDir)
      ? fs.readdirSync(clipsDir).filter((f) => f.toLowerCase().endsWith('.mp4'))
      : [];
    if (mp4s.length === 0) {
      clipsState = 'STALE';
    } else {
      const oldestMp4 = Math.min(...mp4s.map((f) => fs.statSync(path.join(clipsDir, f)).mtimeMs));
      clipsState = fs.statSync(p.clipsJs).mtimeMs > oldestMp4 + 1000 ? 'STALE' : 'OK';
    }
  }

  let metaState = '-';
  if (fs.existsSync(p.youtubeMeta)) {
    try {
      const txt = fs.readFileSync(p.youtubeMeta, 'utf-8');
      metaState = txt.includes('# STATUS: AUTO-DRAFT') ? 'DRAFT' : 'READY';
    } catch {}
  }

  return {
    dir,
    hasScript,
    hasAudio,
    hasPrep,
    hasScene,
    hasDirector,
    hasLegacyBp,
    hasGrid,
    hasMp4,
    mp4Stale,
    mp4Path,
    durationSec,
    hasSpeedPreset,
    clipsState,
    metaState
  };
}

function runNodeScript(scriptRelPath, scriptArgs = []) {
  const full = path.join(ROOT, scriptRelPath);
  const res = spawnSync(process.execPath, [full, ...scriptArgs], { stdio: 'inherit' });
  return res.status === 0;
}

function collectRenderPassthroughFlags() {
  const allowed = ['--fast', '--preview', '--png', '--hq', '--no-subtitles', '--cpu', '--replace', '--no-speedup'];
  const out = [];
  for (const a of rest) {
    if (
      allowed.includes(a) ||
      a.startsWith('--fps=') ||
      a.startsWith('--ss=') ||
      a.startsWith('--encoder=') ||
      a.startsWith('--preset=') ||
      a.startsWith('--speed=') ||
      a.startsWith('--target-sec=') ||
      a.startsWith('--workers=')
    ) {
      out.push(a);
    }
  }
  return out;
}

function isRenderUpToDate(slug, isFast) {
  const p = getProjectPaths(slug);
  const dir = p.dir;
  const outMp4 = resolveExpectedOutputMp4(slug, isFast, true);
  if (!fs.existsSync(outMp4)) return false;

  const mp4Time = fs.statSync(outMp4).mtimeMs;
  const sources = [p.scene, p.clipsJs, p.director, p.blueprintAuto, p.blueprint];
  for (const srcPath of sources) {
    if (fs.existsSync(srcPath) && fs.statSync(srcPath).mtimeMs > mp4Time) {
      return false;
    }
  }

  // Watch all VO and BGM audio files in input/, project root, and projects/<slug>/assets/bgm/
  const audioDirs = [p.inputDir, dir, path.join(dir, 'assets', 'bgm')];
  for (const ad of audioDirs) {
    if (!fs.existsSync(ad)) continue;
    for (const f of fs.readdirSync(ad)) {
      const low = f.toLowerCase();
      if (!AUDIO_EXTS.some((ext) => low.endsWith(ext))) continue;
      const full = path.join(ad, f);
      if (fs.statSync(full).mtimeMs > mp4Time) {
        return false;
      }
    }
  }

  // Watch real-life footage clips under projects/<slug>/clips/ and assets/clips/
  const clipDirs = [path.join(dir, 'clips'), path.join(dir, 'assets', 'clips')];
  for (const cd of clipDirs) {
    if (!fs.existsSync(cd)) continue;
    for (const f of fs.readdirSync(cd)) {
      const full = path.join(cd, f);
      if (fs.statSync(full).isFile() && fs.statSync(full).mtimeMs > mp4Time) {
        return false;
      }
    }
  }

  // Watch explicit bgm.file configured in director.json / blueprint.json (including shared assets/bgm/)
  for (const cfgPath of [p.director, p.blueprint]) {
    if (!fs.existsSync(cfgPath)) continue;
    try {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      const rawFile = typeof cfg.bgm === 'string' ? cfg.bgm : cfg.bgm?.file;
      if (rawFile) {
        const cands = [
          path.isAbsolute(rawFile) ? rawFile : null,
          path.join(p.inputDir, rawFile),
          path.join(dir, rawFile),
          path.join(dir, 'assets', rawFile),
          path.join(dir, 'assets', 'bgm', rawFile),
          path.join(ROOT, 'assets', 'bgm', rawFile),
          path.join(ROOT, rawFile)
        ].filter(Boolean);
        for (const cand of cands) {
          if (fs.existsSync(cand) && fs.statSync(cand).mtimeMs > mp4Time) {
            return false;
          }
        }
      }
    } catch {
      // Ignore malformed JSON here; validate.mjs will report it
    }
  }

  return true;
}

function cmdUse() {
  const rawTarget = extractRawProjectArg(rest);
  if (!rawTarget) {
    console.log(`[work] Proyek aktif saat ini: ${readActiveProject()}`);
    console.log('Gunakan: npm run use <nama-folder-proyek-atau-prefix>');
    return;
  }
  const matched = matchProjectSlug(rawTarget);
  if (!matched.slug) {
    console.error(`[work] ${matched.error}`);
    process.exit(1);
  }
  const target = matched.slug;
  fs.writeFileSync(ACTIVE_FILE, target + '\n', 'utf-8');
  const f = getProjectFlags(target);
  console.log(`[work] Proyek aktif dikunci -> ${target}`);
  console.log(
    `       Status: script=${f.hasScript ? 'OK' : '-'} | audio=${f.hasAudio ? 'OK' : '-'} | ` +
      `prep=${f.hasPrep ? 'OK' : '-'} | scene+director=${f.hasScene && f.hasDirector ? 'OK' : '-'} | ` +
      `grid=${f.hasGrid ? 'OK' : '-'} | mp4=${f.hasMp4 ? 'OK' : '-'}`
  );
}

function cmdStatus() {
  const active = readActiveProject();
  const projs = listProjects();
  if (projs.length === 0) {
    console.log('[work] Belum ada proyek di folder projects/.');
    return;
  }

  console.log('\n=== STATUS PIPELINE PROYEK (D:\\animation-mechanism\\projects) ===\n');
  console.log('  PROYEK                       DUR     PREP  BUILD  CLIPS  GRID  MP4    META   TAHAP BERIKUTNYA');
  console.log('  ---------------------------  ------  ----  -----  -----  ----  -----  -----  ---------------------------');

  for (const slug of projs) {
    const f = getProjectFlags(slug);
    const mark = slug === active ? '*' : ' ';
    const built = f.hasScene && (f.hasDirector || f.hasLegacyBp);
    const durLabel =
      f.durationSec !== null
        ? `${f.durationSec.toFixed(1)}s${f.durationSec > 60 && !f.hasSpeedPreset ? '!' : ''}`
        : '-';
    const mp4Label = f.hasMp4 ? (f.mp4Stale ? 'STALE' : 'OK') : '-';

    let nextStep = 'Selesai';
    if (!f.hasScript && !isSandboxProject(slug)) nextStep = 'Isi script.txt (init-batch)';
    else if (!f.hasAudio && !isSandboxProject(slug)) nextStep = 'Generate audio di App TTS';
    else if (!f.hasPrep && !isSandboxProject(slug)) nextStep = 'Jalankan: npm run prep';
    else if (!built) nextStep = 'Bangun scene.js + director.json';
    else if (f.clipsState === 'STALE') nextStep = 'Render ulang clips.js';
    else if (!f.hasGrid) nextStep = 'Jalankan: npm run check';
    else if (!f.hasMp4) nextStep = 'Audit grid -> render-one/batch';
    else if (f.mp4Stale) nextStep = 'Render ulang (MP4 stale)';

    const row =
      `${mark} ${slug.padEnd(27)}  ` +
      `${durLabel.padEnd(6)}  ` +
      `${(f.hasPrep ? 'OK' : '-').padEnd(4)}  ` +
      `${(built ? 'OK' : '-').padEnd(5)}  ` +
      `${f.clipsState.padEnd(5)}  ` +
      `${(f.hasGrid ? 'OK' : '-').padEnd(4)}  ` +
      `${mp4Label.padEnd(5)}  ` +
      `${f.metaState.padEnd(5)}  ` +
      nextStep;
    console.log(row);
  }
  console.log(`\n  (* = proyek aktif: ${active} | ! = durasi >60s tanpa speedPreset)\n`);
}

function ensureClipsRendered(slug, { allowAuto = true } = {}) {
  const dir = path.join(PROJECTS_DIR, slug);
  const clipsJs = path.join(dir, 'clips.js');
  if (!fs.existsSync(clipsJs)) return true;
  const clipsJsTime = fs.statSync(clipsJs).mtimeMs;
  const clipsDir = path.join(dir, 'clips');
  const mp4s = fs.existsSync(clipsDir)
    ? fs.readdirSync(clipsDir).filter((f) => f.toLowerCase().endsWith('.mp4'))
    : [];
  const isMissing = mp4s.length === 0;
  const oldestMp4 = isMissing ? 0 : Math.min(...mp4s.map((f) => fs.statSync(path.join(clipsDir, f)).mtimeMs));
  const isStale = isMissing || clipsJsTime > oldestMp4 + 1000;
  if (!isStale) return true;

  if (allowAuto && !hasFlag('no-clips')) {
    console.log(`[work] ${slug}/clips.js ${isMissing ? 'belum dirender' : 'lebih baru dari clips/*.mp4'} — auto-rendering klip PBR 3D...`);
    return runNodeScript('scripts/render_clip.mjs', [`--project=${slug}`]);
  }
  console.warn(`[work] WARN: ${slug}/clips.js ${isMissing ? 'ada tetapi clips/*.mp4 masih kosong' : 'lebih baru dari clips/*.mp4'} — jalankan "npm run render-clip -- --project=${slug}".`);
  return true;
}

function cmdCheck() {
  const slug = readActiveProject();
  console.log(`[work] CHECK (validate -> grid) untuk proyek: ${slug}`);
  if (!ensureClipsRendered(slug)) process.exit(1);
  if (!runNodeScript('scripts/validate.mjs', [`--project=${slug}`])) {
    console.error('\n[work] Validasi GAGAL. Perbaiki error di atas dulu sebelum mencetak contact-sheet.png.');
    process.exit(1);
  }
  if (!runNodeScript('scripts/preview-grid.mjs', [`--project=${slug}`])) {
    process.exit(1);
  }
  console.log(`\n[work] Contact sheet siap diaudit: projects\\${slug}\\out\\contact-sheet.png`);
}

function cmdPreview() {
  const slug = readActiveProject();
  console.log(`[work] PREVIEW (validate -> mix -> dev) untuk proyek: ${slug}`);
  if (!runNodeScript('scripts/validate.mjs', [`--project=${slug}`])) process.exit(1);
  if (!runNodeScript('scripts/mix_audio.mjs', [`--project=${slug}`])) process.exit(1);
  runNodeScript('scripts/dev.mjs', [`--project=${slug}`]);
}

function cmdRenderOne() {
  const slug = readActiveProject();
  const extra = collectRenderPassthroughFlags();
  console.log(`[work] RENDER-ONE (validate -> render) untuk proyek: ${slug}`);
  if (!ensureClipsRendered(slug)) process.exit(1);
  if (!runNodeScript('scripts/validate.mjs', [`--project=${slug}`])) process.exit(1);
  if (!runNodeScript('scripts/render.mjs', [`--project=${slug}`, ...extra])) process.exit(1);
}

function cmdRenderBatch() {
  const isForce = hasFlag('force');
  const isFast = hasFlag('fast') || hasFlag('preview');
  const extra = collectRenderPassthroughFlags();

  const candidates = listProjects().filter((slug) => {
    if (isSandboxProject(slug)) return false;
    const f = getProjectFlags(slug);
    return f.hasScene && (f.hasDirector || f.hasLegacyBp);
  });

  if (candidates.length === 0) {
    console.log('[work] Belum ada proyek produksi yang siap dirender (butuh scene.js + director.json).');
    return;
  }

  console.log(`\n[work] RENDER-BATCH: memeriksa ${candidates.length} proyek siap bangun...`);
  const results = { rendered: [], skipped: [], failed: [] };

  for (const slug of candidates) {
    if (!isForce && isRenderUpToDate(slug, isFast)) {
      console.log(`  [SKIP] ${slug} (sudah up-to-date, pakai -- --force untuk render ulang)`);
      results.skipped.push(slug);
      continue;
    }

    console.log(`\n============================================================`);
    console.log(`[work] Memproses batch render: ${slug}`);
    console.log(`============================================================`);

    if (!ensureClipsRendered(slug)) {
      console.error(`[work] ${slug} GAGAL render clips.js — dilewati agar proyek lain tetap jalan.`);
      results.failed.push(`${slug} (clips fail)`);
      continue;
    }

    const valid = runNodeScript('scripts/validate.mjs', [`--project=${slug}`]);
    if (!valid) {
      console.error(`[work] ${slug} GAGAL validasi — dilewati agar proyek lain tetap jalan.`);
      results.failed.push(`${slug} (validate fail)`);
      continue;
    }

    const rendered = runNodeScript('scripts/render.mjs', [`--project=${slug}`, ...extra]);
    if (rendered) {
      results.rendered.push(slug);
    } else {
      results.failed.push(`${slug} (render fail)`);
    }
  }

  console.log('\n==================== RINGKASAN RENDER-BATCH ====================');
  console.log(`  Berhasil dirender : ${results.rendered.length} ${results.rendered.length ? '(' + results.rendered.join(', ') + ')' : ''}`);
  console.log(`  Dilewati (sudah)  : ${results.skipped.length} ${results.skipped.length ? '(' + results.skipped.join(', ') + ')' : ''}`);
  console.log(`  Gagal             : ${results.failed.length} ${results.failed.length ? '(' + results.failed.join(', ') + ')' : ''}`);
  if (results.failed.length > 0) process.exit(1);
}

switch (cmd) {
  case 'use':
    cmdUse();
    break;
  case 'status':
    cmdStatus();
    break;
  case 'check':
    cmdCheck();
    break;
  case 'preview':
    cmdPreview();
    break;
  case 'render-one':
    cmdRenderOne();
    break;
  case 'render-batch':
    cmdRenderBatch();
    break;
  default:
    console.log('Perintah tersedia: status | use <slug> | check | preview | render-one | render-batch');
    process.exit(1);
}