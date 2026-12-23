// scripts/speedup.mjs
// Fast post-render FFmpeg video + pitch-preserved audio speedup presets (9:16 H.264 NVENC/x264)
//
// Usage:
//   npm run speedup -- 07 --preset=reels
//   npm run speedup -- 07 --preset=shorts
//   npm run speedup -- 07 --speed=1.18
//   npm run speedup -- 07 --target-sec=55
//   npm run speedup -- 07 --preset=reels --replace
//   npm run speedup -- --list

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT, resolveProject } from './resolve_project.mjs';

export const SPEED_PRESETS = {
  none: {
    mode: 'fixed',
    speed: 1.0,
    tag: '1x',
    description: 'Kecepatan asli 1.00x (tanpa percepatan)'
  },
  snappy: {
    mode: 'fixed',
    speed: 1.08,
    tag: 'snappy',
    description: '1.08x — sedikit lebih rapat, suara sangat natural'
  },
  reels: {
    mode: 'fixed',
    speed: 1.15,
    tag: 'reels',
    description: '1.15x — ritme cepat & punchy ala YouTube Shorts / Reels'
  },
  fast: {
    mode: 'fixed',
    speed: 1.20,
    tag: 'fast',
    description: '1.20x — ritme cepat dan padat'
  },
  turbo: {
    mode: 'fixed',
    speed: 1.25,
    tag: 'turbo',
    description: '1.25x — ekstra cepat & energetik'
  },
  shorts: {
    mode: 'target_sec',
    targetSec: 58.5,
    minSpeed: 1.0,
    maxSpeed: 1.35,
    tag: 'shorts',
    description: 'Auto-fit <= 58.5s agar aman di bawah batas 60s YouTube Shorts'
  }
};

export function probeMediaDuration(filePath) {
  const res = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf-8' }
  );
  if (res.status === 0) {
    const val = parseFloat((res.stdout || '').trim());
    if (Number.isFinite(val) && val > 0) return val;
  }
  return null;
}

export function probeVideoFps(filePath) {
  const res = spawnSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf-8' }
  );
  if (res.status === 0) {
    const raw = (res.stdout || '').trim();
    if (raw.includes('/')) {
      const [num, den] = raw.split('/').map(Number);
      if (num > 0 && den > 0) return Math.round(num / den);
    } else {
      const n = Number(raw);
      if (Number.isFinite(n) && n > 0) return Math.round(n);
    }
  }
  return 24;
}

export function probeEncoder({ forceCpu = false, reqEncoder = null } = {}) {
  if (forceCpu) return 'libx264';
  if (reqEncoder) return reqEncoder;
  const res = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf-8' });
  const list = res.stdout || '';
  for (const cand of ['h264_nvenc', 'h264_amf', 'h264_qsv']) {
    if (!list.includes(cand)) continue;
    const test = spawnSync(
      'ffmpeg',
      ['-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=0.1', '-c:v', cand, '-f', 'null', '-'],
      { stdio: 'pipe' }
    );
    if (test.status === 0) return cand;
  }
  return 'libx264';
}

// Safely chain FFmpeg atempo filters (each stage supports 0.5..2.0 while preserving natural voice pitch)
export function buildAtempoChain(speed) {
  const stages = [];
  let rem = speed;
  while (rem > 2.0) {
    stages.push('atempo=2.0');
    rem /= 2.0;
  }
  while (rem < 0.5) {
    stages.push('atempo=0.5');
    rem /= 0.5;
  }
  stages.push(`atempo=${rem.toFixed(5)}`);
  return stages.join(',');
}

export function resolveSpeedConfig({ preset = null, speed = null, targetSec = null, durationSec = null } = {}) {
  if (Number.isFinite(speed) && speed > 0) {
    const clamped = Math.max(0.5, Math.min(2.5, speed));
    return {
      speed: clamped,
      tag: `${clamped.toFixed(2).replace(/\.?0+$/, '')}x`,
      label: `custom ${clamped.toFixed(2)}x`
    };
  }

  if (Number.isFinite(targetSec) && targetSec > 0) {
    const srcDur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : targetSec;
    const computed = srcDur > targetSec ? Math.min(2.0, srcDur / targetSec) : 1.0;
    return {
      speed: computed,
      tag: `${Math.round(targetSec)}s`,
      label: `target ${targetSec.toFixed(1)}s (${computed.toFixed(3)}x)`
    };
  }

  if (preset) {
    const key = String(preset).trim().toLowerCase();
    const spec = SPEED_PRESETS[key];
    if (!spec) {
      throw new Error(`Preset speedup tidak dikenal: "${preset}". Preset tersedia: ${Object.keys(SPEED_PRESETS).join(', ')}`);
    }
    if (spec.mode === 'target_sec') {
      const srcDur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : spec.targetSec;
      const raw = srcDur > spec.targetSec ? srcDur / spec.targetSec : 1.0;
      const clamped = Math.max(spec.minSpeed ?? 1.0, Math.min(spec.maxSpeed ?? 1.35, raw));
      return {
        speed: clamped,
        tag: spec.tag,
        label: `preset "${key}" -> ${clamped.toFixed(3)}x (target <= ${spec.targetSec}s)`
      };
    }
    return {
      speed: spec.speed,
      tag: spec.tag,
      label: `preset "${key}" (${spec.speed.toFixed(2)}x)`
    };
  }

  return null;
}

export function applySpeedup({
  inputPath,
  outputPath = null,
  preset = null,
  speed = null,
  targetSec = null,
  fps = null,
  replace = false,
  forceCpu = false,
  reqEncoder = null
}) {
  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error(`Input video tidak ditemukan: ${inputPath}`);
  }

  const srcDur = probeMediaDuration(inputPath);
  const cfg = resolveSpeedConfig({ preset, speed, targetSec, durationSec: srcDur });
  if (!cfg) {
    throw new Error('Tidak ada preset/speed/targetSec yang dipilih.');
  }

  if (Math.abs(cfg.speed - 1.0) < 0.005) {
    console.log(`[speedup] ${cfg.label} — durasi sudah sesuai (${srcDur ? srcDur.toFixed(2) + 's' : '1.0x'}), tidak perlu re-encode.`);
    return { skipped: true, outputPath: inputPath, speed: 1.0, inputDuration: srcDur, outputDuration: srcDur };
  }

  const parsed = path.parse(inputPath);
  const finalOut = replace
    ? inputPath
    : outputPath || path.join(parsed.dir, `${parsed.name}_${cfg.tag}${parsed.ext}`);
  const tempOut = replace
    ? path.join(parsed.dir, `${parsed.name}.__speedup_tmp${parsed.ext}`)
    : finalOut;

  const outFps = Number.isFinite(fps) && fps > 0 ? Math.round(fps) : probeVideoFps(inputPath);
  const encoder = probeEncoder({ forceCpu, reqEncoder });
  const vcodecArgs =
    encoder === 'h264_nvenc'
      ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '17', '-b:v', '0']
      : encoder === 'libx264'
      ? ['-c:v', 'libx264', '-preset', 'medium', '-crf', '16']
      : ['-c:v', encoder, '-b:v', '12M'];

  const vf = `setpts=PTS/${cfg.speed.toFixed(6)},fps=${outFps},setsar=1`;
  const af = buildAtempoChain(cfg.speed);

  const estDur = srcDur ? (srcDur / cfg.speed).toFixed(2) + 's' : '?';
  console.log(
    `[speedup] ${cfg.label} | ${srcDur ? srcDur.toFixed(2) + 's' : '?'} -> ~${estDur} | ${outFps}fps | encoder=${encoder}`
  );

  const ffArgs = [
    '-y',
    '-hide_banner',
    '-loglevel', 'error',
    '-i', inputPath,
    '-vf', vf,
    '-af', af,
    '-aspect', '9:16',
    '-pix_fmt', 'yuv420p',
    ...vcodecArgs,
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-movflags', '+faststart',
    tempOut
  ];

  const t0 = Date.now();
  const res = spawnSync('ffmpeg', ffArgs, { encoding: 'utf-8' });
  if (res.status !== 0) {
    if (replace && fs.existsSync(tempOut)) fs.rmSync(tempOut, { force: true });
    throw new Error(`FFmpeg speedup gagal:\n${res.stderr || 'unknown error'}`);
  }

  if (replace) {
    fs.renameSync(tempOut, finalOut);
  }

  const outDur = probeMediaDuration(finalOut);
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(
    `OK: Speedup selesai (${elapsed}s) -> ${finalOut} (${outDur ? outDur.toFixed(2) + 's' : estDur})`
  );

  return {
    skipped: false,
    outputPath: finalOut,
    speed: cfg.speed,
    inputDuration: srcDur,
    outputDuration: outDur
  };
}

function printPresets() {
  console.log('\n=== PRESET SPEEDUP VIDEO (Pitch-Preserved Audio) ===\n');
  for (const [k, v] of Object.entries(SPEED_PRESETS)) {
    console.log(`  ${k.padEnd(10)} ${v.description}`);
  }
  console.log('\nContoh pemakaian singkat (otomatis pakai proyek aktif dari npm run use):');
  console.log('  npm run speedup                  # pakai preset tersimpan di director.json (atau reels)');
  console.log('  npm run speedup -- reels         # langsung sebut nama preset');
  console.log('  npm run speedup -- shorts        # auto-fit <= 58.5s untuk proyek aktif');
  console.log('  npm run speedup -- 1.18          # langsung sebut angka kecepatan');
  console.log('  npm run speedup -- reels --replace');
  console.log('  npm run preview                  # coba preset live di web + tombol Save\n');
}

// Direct CLI entrypoint
const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const args = process.argv.slice(2);
  const getArg = (name, fallback = null) => {
    const found = args.find((a) => a.startsWith(`--${name}=`));
    return found ? found.slice(`--${name}=`.length) : fallback;
  };
  const hasFlag = (name) => args.includes(`--${name}`);

  if (hasFlag('list') || hasFlag('help') || hasFlag('h')) {
    printPresets();
    process.exit(0);
  }

  // Peel off positional preset names ("reels", "shorts") or numeric speeds ("1.18", "1.15x")
  // so resolveProject() cleanly falls back to .active-project (npm run use <slug>)!
  let posPreset = null;
  let posSpeed = null;
  const projectArgs = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      projectArgs.push(a);
      continue;
    }
    const prev = i > 0 ? args[i - 1] : '';
    if (prev.startsWith('--') && !prev.includes('=')) {
      projectArgs.push(a);
      continue;
    }
    const low = a.trim().toLowerCase();
    if (!posPreset && low in SPEED_PRESETS) {
      posPreset = low;
      continue;
    }
    const numMatch = /^(\d+(?:\.\d+)?)x?$/.exec(low);
    if (!posSpeed && numMatch) {
      const val = parseFloat(numMatch[1]);
      if (val >= 0.5 && val <= 2.5) {
        posSpeed = val;
        continue;
      }
    }
    projectArgs.push(a);
  }

  const project = resolveProject(projectArgs);
  const projDir = path.join(ROOT, 'projects', project);
  const outDir = path.join(projDir, 'out');
  const preferPreview = hasFlag('preview') || hasFlag('fast');
  const replace = hasFlag('replace');
  const forceCpu = hasFlag('cpu');
  const reqEncoder = getArg('encoder', null);
  const reqFps = getArg('fps', null) ? parseFloat(getArg('fps')) : null;
  let reqSpeed = getArg('speed', null) ? parseFloat(getArg('speed')) : posSpeed;
  let reqTarget = getArg('target-sec', null) ? parseFloat(getArg('target-sec')) : null;
  let reqPreset = getArg('preset', null) || posPreset;

  // If no CLI preset/speed was passed, check saved director.json/blueprint.json postProcess first
  if (!reqPreset && !reqSpeed && !reqTarget) {
    for (const cfgName of ['director.json', 'blueprint.json']) {
      const p = path.join(projDir, cfgName);
      if (!fs.existsSync(p)) continue;
      try {
        const cfg = JSON.parse(fs.readFileSync(p, 'utf-8'));
        const pp = cfg.postProcess || {};
        if (typeof pp.speed === 'number' && Number.isFinite(pp.speed)) {
          reqSpeed = pp.speed;
          break;
        }
        if (typeof pp.targetSec === 'number' && Number.isFinite(pp.targetSec)) {
          reqTarget = pp.targetSec;
          break;
        }
        if (pp.speedPreset && pp.speedPreset !== 'none') {
          reqPreset = pp.speedPreset;
          break;
        }
      } catch {}
    }
    if (!reqPreset && !reqSpeed && !reqTarget) reqPreset = 'reels';
  }

  const explicitIn = getArg('input', null);
  const mainMp4 = path.join(outDir, `${project}.mp4`);
  const prevMp4 = path.join(outDir, `${project}_preview.mp4`);

  let inputPath = explicitIn ? path.resolve(ROOT, explicitIn) : preferPreview ? prevMp4 : mainMp4;
  if (!explicitIn && !fs.existsSync(inputPath)) {
    const fallback = preferPreview ? mainMp4 : prevMp4;
    if (fs.existsSync(fallback)) {
      inputPath = fallback;
    }
  }

  if (!fs.existsSync(inputPath)) {
    console.error(`[speedup] Proyek aktif: ${project} — belum ada video hasil render di: ${outDir}`);
    console.error(`          Render dulu dengan: npm run render-one -- --fast`);
    process.exit(1);
  }

  console.log(`[speedup] Proyek aktif: ${project}`);
  try {
    applySpeedup({
      inputPath,
      preset: reqPreset,
      speed: reqSpeed,
      targetSec: reqTarget,
      fps: reqFps,
      replace,
      forceCpu,
      reqEncoder
    });
  } catch (err) {
    console.error(`[speedup] Error: ${err.message}`);
    process.exit(1);
  }
}
