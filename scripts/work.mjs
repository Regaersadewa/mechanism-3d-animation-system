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
  resolveProject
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
  const dir = path.join(PROJECTS_DIR, slug);
  const outDir = path.join(dir, 'out');
  const baseName = `${slug}${isFast ? '_preview' : ''}`;

  let pp = {};
  let durationSec = null;
  for (const cfgName of ['director.json', 'blueprint.json']) {
    const p = path.join(dir, cfgName);
    if (!fs.existsSync(p)) continue;
    try {
      const data = JSON.parse(fs.readFileSync(p, 'utf-8'));
      if (data.postProcess && Object.keys(pp).length === 0) pp = data.postProcess;
      if (typeof data.duration === 'number' && durationSec === null) durationSec = data.duration;
    } catch {}
  }
  if (durationSec === null) {
    const autoP = path.join(dir, 'blueprint.auto.json');
    if (fs.existsSync(autoP)) {
      try {
        const data = JSON.parse(fs.readFileSync(autoP, 'utf-8'));
        if (typeof data.duration === 'number') durationSec = data.duration;
      } catch {}
    }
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

function isBgmFilename(filename) {
  const stem = path.parse(filename.toLowerCase()).name;
  return stem === 'bgm' || stem.startsWith('bgm_') || stem.startsWith('bgm-') || stem.startsWith('custom_bgm');
}

function hasAnyAudio(projDir) {
  const files = fs.readdirSync(projDir);
  return files.some((f) => {
    const low = f.toLowerCase();
    if (isBgmFilename(low)) return false;
    return AUDIO_EXTS.some((ext) => low.endsWith(ext));
  });
}

function getProjectFlags(slug) {
  const dir = path.join(PROJECTS_DIR, slug);
  const hasScript = fs.existsSync(path.join(dir, 'script.txt'));
  const hasAudio = hasAnyAudio(dir);
  const hasPrep =
    fs.existsSync(path.join(dir, 'blueprint.auto.json')) &&
    fs.existsSync(path.join(dir, 'timeline.txt')) &&
    fs.existsSync(path.join(dir, 'vo_envelope.json'));
  const hasScene = fs.existsSync(path.join(dir, 'scene.js'));
  const hasDirector = fs.existsSync(path.join(dir, 'director.json'));
  const hasLegacyBp = fs.existsSync(path.join(dir, 'blueprint.json'));
  const hasGrid = fs.existsSync(path.join(dir, 'out', 'contact-sheet.png'));
  const expectedMp4 = resolveExpectedOutputMp4(slug, false, false);
  const defaultMp4 = path.join(dir, 'out', `${slug}.mp4`);
  const mp4Path = fs.existsSync(expectedMp4) ? expectedMp4 : defaultMp4;
  const hasMp4 = fs.existsSync(mp4Path);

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
    mp4Path
  };
}

function runNodeScript(scriptRelPath, scriptArgs = []) {
  const full = path.join(ROOT, scriptRelPath);
  const res = spawnSync(process.execPath, [full, ...scriptArgs], { stdio: 'inherit' });
  return res.status === 0;
}

function collectRenderPassthroughFlags() {
  const allowed = ['--fast', '--preview', '--png', '--no-subtitles', '--cpu', '--replace', '--no-speedup'];
  const out = [];
  for (const a of rest) {
    if (
      allowed.includes(a) ||
      a.startsWith('--fps=') ||
      a.startsWith('--ss=') ||
      a.startsWith('--encoder=') ||
      a.startsWith('--preset=') ||
      a.startsWith('--speed=') ||
      a.startsWith('--target-sec=')
    ) {
      out.push(a);
    }
  }
  return out;
}

function isRenderUpToDate(slug, isFast) {
  const dir = path.join(PROJECTS_DIR, slug);
  const outMp4 = resolveExpectedOutputMp4(slug, isFast, true);
  if (!fs.existsSync(outMp4)) return false;

  const mp4Time = fs.statSync(outMp4).mtimeMs;
  const sources = [
    'scene.js',
    'clips.js',
    'director.json',
    'blueprint.auto.json',
    'blueprint.json'
  ];
  for (const s of sources) {
    const p = path.join(dir, s);
    if (fs.existsSync(p) && fs.statSync(p).mtimeMs > mp4Time) {
      return false;
    }
  }

  // Watch all VO and BGM audio files in project root and projects/<slug>/assets/bgm/
  const audioDirs = [dir, path.join(dir, 'assets', 'bgm')];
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
  for (const cfgName of ['director.json', 'blueprint.json']) {
    const cfgPath = path.join(dir, cfgName);
    if (!fs.existsSync(cfgPath)) continue;
    try {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      const rawFile = typeof cfg.bgm === 'string' ? cfg.bgm : cfg.bgm?.file;
      if (rawFile) {
        const cands = [
          path.isAbsolute(rawFile) ? rawFile : null,
          path.join(dir, rawFile),
          path.join(dir, 'assets', rawFile),
          path.join(dir, 'assets', 'bgm', rawFile),
          path.join(ROOT, 'assets', 'bgm', rawFile),
          path.join(ROOT, rawFile)
        ].filter(Boolean);
        for (const p of cands) {
          if (fs.existsSync(p) && fs.statSync(p).mtimeMs > mp4Time) {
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
  console.log('  PROYEK                       SCRIPT  AUDIO  PREP  BUILD  GRID  MP4   TAHAP BERIKUTNYA');
  console.log('  ---------------------------  ------  -----  ----  -----  ----  ----  ---------------------------');

  for (const slug of projs) {
    const f = getProjectFlags(slug);
    const mark = slug === active ? '*' : ' ';
    const built = f.hasScene && (f.hasDirector || f.hasLegacyBp);
    let nextStep = 'Selesai';
    if (!f.hasScript && !isSandboxProject(slug)) nextStep = 'Isi script.txt (init-batch)';
    else if (!f.hasAudio && !isSandboxProject(slug)) nextStep = 'Generate audio di App TTS';
    else if (!f.hasPrep && !isSandboxProject(slug)) nextStep = 'Jalankan: npm run prep';
    else if (!built) nextStep = 'Bangun scene.js + director.json';
    else if (!f.hasGrid) nextStep = 'Jalankan: npm run check';
    else if (!f.hasMp4) nextStep = 'Audit grid -> render-one/batch';

    const row =
      `${mark} ${slug.padEnd(27)}  ` +
      `${(f.hasScript ? 'OK' : '-').padEnd(6)}  ` +
      `${(f.hasAudio ? 'OK' : '-').padEnd(5)}  ` +
      `${(f.hasPrep ? 'OK' : '-').padEnd(4)}  ` +
      `${(built ? 'OK' : '-').padEnd(5)}  ` +
      `${(f.hasGrid ? 'OK' : '-').padEnd(4)}  ` +
      `${(f.hasMp4 ? 'OK' : '-').padEnd(4)}  ` +
      nextStep;
    console.log(row);
  }
  console.log(`\n  (* = proyek aktif saat ini: ${active})\n`);
}

function warnIfClipsJsStale(slug) {
  const dir = path.join(PROJECTS_DIR, slug);
  const clipsJs = path.join(dir, 'clips.js');
  if (!fs.existsSync(clipsJs)) return;
  const clipsJsTime = fs.statSync(clipsJs).mtimeMs;
  const clipsDir = path.join(dir, 'clips');
  const mp4s = fs.existsSync(clipsDir)
    ? fs.readdirSync(clipsDir).filter((f) => f.toLowerCase().endsWith('.mp4'))
    : [];
  if (mp4s.length === 0) {
    console.warn(`[work] WARN: ${slug}/clips.js ada, tetapi folder clips/*.mp4 masih kosong. Jalankan: npm run render-clip -- --project=${slug}`);
    return;
  }
  const oldestMp4 = Math.min(...mp4s.map((f) => fs.statSync(path.join(clipsDir, f)).mtimeMs));
  if (clipsJsTime > oldestMp4 + 1000) {
    console.warn(`[work] WARN: ${slug}/clips.js lebih baru dari clips/*.mp4 — jalankan "npm run render-clip -- --project=${slug}" bila ingin memperbarui video klip.`);
  }
}

function cmdCheck() {
  const slug = readActiveProject();
  console.log(`[work] CHECK (validate -> grid) untuk proyek: ${slug}`);
  warnIfClipsJsStale(slug);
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
  warnIfClipsJsStale(slug);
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