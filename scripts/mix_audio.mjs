// scripts/mix_audio.mjs
// Broadcast-grade audio stem generator, custom/procedural BGM remixer,
// dynamic loudness leveling (LUFS pre-norm + vocal EQ carve + VO/SFX sidechain ducking
// + silenceDrops automation), and final -14.0 LUFS mastering (TP <= -1.0 dB).
//
// Usage:
//   npm run mix -- --project=02-gas-pump-nozzle
//   npm run mix -- --project=02-gas-pump-nozzle --bgm=my_track.mp3
//   npm run mix -- --project=02-gas-pump-nozzle --bgm=my_track.mp3 --bgm-mode=blend --bgm-db=-2

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, resolveProject, ensureBlueprintCompiled, getProjectPaths } from './resolve_project.mjs';

const args = process.argv.slice(2);
const project = resolveProject(args);
if (!ensureBlueprintCompiled(project)) process.exit(1);

function getArgValue(prefix) {
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : null;
}

const cliBgmFile = getArgValue('--bgm=');
const cliBgmMode = getArgValue('--bgm-mode=');
const cliBgmDb = getArgValue('--bgm-db=');
const cliSfxFile = getArgValue('--sfx=');
const cliSfxMode = getArgValue('--sfx-mode=');
const cliSfxDb = getArgValue('--sfx-db=');
const forceMix = args.includes('--force');

const p = getProjectPaths(project);
const projDir = p.dir;
const bpPath = p.blueprint;
const outDir = p.outDir;
const stemsDir = p.stemsDir;
fs.mkdirSync(stemsDir, { recursive: true });

if (!fs.existsSync(bpPath)) {
  console.error(`[mix_audio] Missing blueprint.json: ${bpPath}`);
  process.exit(1);
}

const bp = JSON.parse(fs.readFileSync(bpPath, 'utf-8'));
const duration = Math.max(0.5, Number(bp.duration || 10.0));

function hasNonEmptyFile(filePath) {
  try {
    return Boolean(filePath) && fs.existsSync(filePath) && fs.statSync(filePath).size > 0;
  } catch {
    return false;
  }
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function runFfmpeg(ffArgs, label) {
  const res = spawnSync('ffmpeg', ffArgs, { stdio: 'pipe', encoding: 'utf-8' });
  if (res.status !== 0) {
    console.error(`[mix_audio] FFmpeg ${label} failed:\n`, res.stderr);
    process.exit(1);
  }
  return res;
}

// 1. Discover custom SFX track, VO inputs, and BGM BEFORE running generate_audio.py
//    so unused stems are skipped and up-to-date master.wav returns instantly.
const sfxStemWav = path.join(stemsDir, 'sfx.wav');
const scoreWav = path.join(stemsDir, 'score.wav');
const masterWav = path.join(outDir, 'master.wav');

const rawSfxTrack = bp.sfxTrack;
const sfxTrackCfg = typeof rawSfxTrack === 'string'
  ? { file: rawSfxTrack }
  : (rawSfxTrack && typeof rawSfxTrack === 'object' ? { ...rawSfxTrack } : {});

if (cliSfxFile) sfxTrackCfg.file = cliSfxFile;
if (cliSfxMode) sfxTrackCfg.mode = cliSfxMode;
if (cliSfxDb !== null && Number.isFinite(Number(cliSfxDb))) sfxTrackCfg.volumeDb = Number(cliSfxDb);

const requestedSfxMode = String(sfxTrackCfg.mode || 'auto').trim().toLowerCase();

function resolveSfxTrackPath(explicitFile) {
  if (explicitFile) {
    const candidates = [
      path.isAbsolute(explicitFile) ? explicitFile : null,
      path.join(p.inputDir, explicitFile),
      path.join(projDir, explicitFile),
      path.join(projDir, 'assets', explicitFile),
      path.join(projDir, 'assets', 'sfx', explicitFile)
    ].filter(Boolean);
    const found = candidates.find((cand) => hasNonEmptyFile(cand));
    if (found) return found;
    console.warn(`[mix_audio] Specified SFX track not found ("${explicitFile}"); falling back to generated sfx stem.`);
    return null;
  }

  const autoNames = [
    'sfx.wav', 'sfx.mp3', 'sfx.m4a', 'sfx.flac', 'sfx.ogg',
    'custom_sfx.wav', 'custom_sfx.mp3', 'custom_sfx.m4a', 'custom_sfx.flac', 'custom_sfx.ogg'
  ];
  for (const name of autoNames) {
    for (const dir of p.inputSearchDirs) {
      const cand = path.join(dir, name);
      if (hasNonEmptyFile(cand)) return cand;
    }
  }
  return null;
}

const discoveredSfxTrack = requestedSfxMode === 'procedural' ? null : resolveSfxTrackPath(sfxTrackCfg.file || null);
let effectiveSfxMode = 'stem';
if (discoveredSfxTrack) {
  effectiveSfxMode = requestedSfxMode === 'blend' ? 'blend' : 'custom';
} else if (requestedSfxMode === 'custom') {
  console.warn('[mix_audio] sfxTrack.mode="custom" requested, but no sfx.wav found in project folder; using generated stem.');
}

// Discover VO files
const findInputFile = (names) => {
  for (const dir of p.inputSearchDirs) {
    for (const f of names) {
      const cand = path.join(dir, f);
      if (hasNonEmptyFile(cand)) return cand;
    }
  }
  return null;
};
const leoWav = findInputFile(['audio_leo.wav']);
const askerWav = findInputFile(['audio_asker.wav']);
const singleVo = findInputFile(['audio.wav', 'audio.mp3', 'audio.m4a', 'audio.flac', 'audio.ogg']);

// Discover BGM config & files
const rawBgm = bp.bgm;
const bgmCfg = typeof rawBgm === 'string'
  ? { file: rawBgm }
  : (rawBgm && typeof rawBgm === 'object' ? { ...rawBgm } : {});

if (cliBgmFile) bgmCfg.file = cliBgmFile;
if (cliBgmMode) bgmCfg.mode = cliBgmMode;
if (cliBgmDb !== null && Number.isFinite(Number(cliBgmDb))) bgmCfg.volumeDb = Number(cliBgmDb);

const requestedMode = String(bgmCfg.mode || 'auto').trim().toLowerCase();

function resolveBgmFilePath(explicitFile) {
  if (explicitFile) {
    const candidates = [
      path.isAbsolute(explicitFile) ? explicitFile : null,
      path.join(p.inputDir, explicitFile),
      path.join(projDir, explicitFile),
      path.join(projDir, 'assets', explicitFile),
      path.join(projDir, 'assets', 'bgm', explicitFile),
      path.join(ROOT, 'assets', 'bgm', explicitFile),
      path.join(ROOT, explicitFile)
    ].filter(Boolean);
    const found = candidates.find((cand) => hasNonEmptyFile(cand));
    if (found) return found;
    console.warn(`[mix_audio] Specified BGM file not found ("${explicitFile}"); falling back to procedural score.`);
    return null;
  }

  // Zero-config auto-discovery inside projects/<SLUG>/input/ (and legacy root / assets/bgm/)
  const autoNames = [
    'bgm.wav', 'bgm.mp3', 'bgm.m4a', 'bgm.flac', 'bgm.ogg',
    'custom_bgm.wav', 'custom_bgm.mp3', 'custom_bgm.m4a', 'custom_bgm.flac', 'custom_bgm.ogg'
  ];
  for (const name of autoNames) {
    for (const dir of p.inputSearchDirs) {
      const cand = path.join(dir, name);
      if (hasNonEmptyFile(cand)) return cand;
    }
    const p2 = path.join(projDir, 'assets', 'bgm', name);
    if (hasNonEmptyFile(p2)) return p2;
  }
  return null;
}

const discoveredBgm = requestedMode === 'procedural' ? null : resolveBgmFilePath(bgmCfg.file || null);
let effectiveMode = 'procedural';
if (discoveredBgm) {
  effectiveMode = requestedMode === 'blend' ? 'blend' : 'custom';
} else if (requestedMode === 'custom') {
  console.warn(`[mix_audio] bgm.mode="custom" requested, but no BGM audio file found; using procedural score.`);
}

// Fast mtime cache check: skip synth & mastering when master.wav is newer than all inputs
const hasCliOverride = Boolean(cliBgmFile || cliBgmMode || cliBgmDb || cliSfxFile || cliSfxMode || cliSfxDb);
if (!forceMix && !hasCliOverride && hasNonEmptyFile(masterWav)) {
  const watchFiles = [bpPath, leoWav, askerWav, singleVo, discoveredBgm, discoveredSfxTrack].filter(Boolean);
  let maxInputMtime = 0;
  for (const wf of watchFiles) {
    try {
      const mt = fs.statSync(wf).mtimeMs;
      if (mt > maxInputMtime) maxInputMtime = mt;
    } catch {}
  }
  if (effectiveSfxMode !== 'custom') {
    for (const sDir of [path.join(projDir, 'assets', 'sfx'), path.join(ROOT, 'assets', 'sfx_custom')]) {
      if (!fs.existsSync(sDir)) continue;
      for (const f of fs.readdirSync(sDir)) {
        if (!f.toLowerCase().endsWith('.wav')) continue;
        try {
          const mt = fs.statSync(path.join(sDir, f)).mtimeMs;
          if (mt > maxInputMtime) maxInputMtime = mt;
        } catch {}
      }
    }
  }
  if (fs.statSync(masterWav).mtimeMs >= maxInputMtime) {
    console.log(`[mix_audio] SKIP: out/master.wav sudah up-to-date (pakai --force untuk remix ulang).`);
    process.exit(0);
  }
}

// Run generate_audio.py ONLY for stems that are actually needed
const needSfxStem = effectiveSfxMode !== 'custom';
const needScoreStem = effectiveMode !== 'custom';
if (needSfxStem || needScoreStem) {
  const venvPy = path.join(ROOT, '.venv', 'Scripts', 'python.exe');
  const pyBin = fs.existsSync(venvPy) ? venvPy : 'python';
  const genArgs = [path.join(ROOT, 'scripts', 'generate_audio.py'), `--project=${project}`];
  if (!needSfxStem) genArgs.push('--skip-sfx');
  if (!needScoreStem) genArgs.push('--skip-score');

  const genRes = spawnSync(pyBin, genArgs, { stdio: 'inherit' });
  if (genRes.status !== 0) {
    console.error('[mix_audio] generate_audio.py failed');
    process.exit(1);
  }
} else {
  console.log('[mix_audio] Skipping generate_audio.py (custom BGM + custom SFX aktif).');
}

const sfxTrackTrimDb = clamp(Number(sfxTrackCfg.volumeDb ?? 0.0), -24.0, 12.0);
const sfxBlendStemGain = clamp(Number(sfxTrackCfg.blendStemGain ?? 0.55), 0.05, 1.0);
let sfxWav = sfxStemWav;

if (effectiveSfxMode === 'custom') {
  const customSfxPrepared = path.join(stemsDir, 'sfx_custom_prepared.wav');
  const trimFilter = Math.abs(sfxTrackTrimDb) > 0.05 ? `,volume=${sfxTrackTrimDb.toFixed(2)}dB` : '';
  runFfmpeg(
    [
      '-y',
      '-i', discoveredSfxTrack,
      '-af', `aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS${trimFilter}`,
      '-ar', '48000',
      '-ac', '2',
      customSfxPrepared
    ],
    'custom full-track SFX prep'
  );
  sfxWav = customSfxPrepared;
} else if (effectiveSfxMode === 'blend') {
  const blendSfxPrepared = path.join(stemsDir, 'sfx_blend_prepared.wav');
  const trimFilter = Math.abs(sfxTrackTrimDb) > 0.05 ? `,volume=${sfxTrackTrimDb.toFixed(2)}dB` : '';
  const fc = [
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS${trimFilter}[c_sfx]`,
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS,volume=${sfxBlendStemGain.toFixed(2)}[p_sfx]`,
    `[c_sfx][p_sfx]amix=inputs=2:duration=first:normalize=0[sfx_out]`
  ].join(';');
  runFfmpeg(
    ['-y', '-i', discoveredSfxTrack, '-i', sfxStemWav, '-filter_complex', fc, '-map', '[sfx_out]', '-ar', '48000', '-ac', '2', blendSfxPrepared],
    'blend custom SFX + generated stem'
  );
  sfxWav = blendSfxPrepared;
}

// 2. Combine VO dual-stem if present
let voInput = null;
if (leoWav && askerWav) {
  const combinedVo = path.join(stemsDir, 'vo_combined.wav');
  runFfmpeg(
    [
      '-y',
      '-i', leoWav,
      '-i', askerWav,
      '-filter_complex', `[0:a][1:a]amix=inputs=2:duration=longest:normalize=0,apad=whole_dur=${duration},atrim=0:${duration}[vo]`,
      '-map', '[vo]',
      '-ar', '48000',
      '-ac', '2',
      combinedVo
    ],
    'VO dual-stem combine'
  );
  voInput = combinedVo;
} else if (leoWav) {
  voInput = leoWav;
} else if (singleVo) {
  voInput = singleVo;
}

// Calibrated loudness & dynamic ducking defaults (VO-present vs VO-absent)
const hasVo = Boolean(voInput);
const targetBgmLufs = clamp(
  Number.isFinite(Number(bgmCfg.targetLufs)) ? Number(bgmCfg.targetLufs) : (hasVo ? -24.0 : -18.5),
  -36.0,
  -12.0
);
const bgmTrimDb = clamp(Number(bgmCfg.volumeDb ?? 0.0), -24.0, 12.0);
const voDuckDb = clamp(Number(bgmCfg.voDuckDb ?? -10.0), -24.0, 0.0);
const sfxVoDuckDb = clamp(Number(bgmCfg.sfxVoDuckDb ?? -6.5), -18.0, 0.0);
const sfxPresenceCarveDb = clamp(Number(bgmCfg.sfxPresenceCarveDb ?? (hasVo ? -3.5 : 0.0)), -10.0, 0.0);
const presenceCarveDb = clamp(Number(bgmCfg.presenceCarveDb ?? (hasVo ? -4.5 : 0.0)), -12.0, 0.0);
const startOffsetSec = Math.max(0.0, Number(bgmCfg.startOffsetSec ?? 0.0));
const shouldLoop = bgmCfg.loop !== false;
const isSeamlessLoop = bp.ending?.mode === 'seamless_loop';
const fadeInSec = clamp(Number(bgmCfg.fadeInSec ?? (bp.hookBeat?.enabled ? 0.12 : 0.35)), 0.0, 4.0);
const fadeOutSec = clamp(Number(bgmCfg.fadeOutSec ?? (isSeamlessLoop ? 0.12 : 0.90)), 0.0, 5.0);
const respectSilenceDrops = bgmCfg.respectSilenceDrops !== false;
const blendScoreGain = clamp(Number(bgmCfg.blendScoreGain ?? 0.30), 0.05, 1.0);

// Build FFmpeg piecewise volume expression for silenceDrops[] + subtle audioStates[] breathing
function buildDynamicEnvelopeExpr() {
  const terms = [];

  if (respectSilenceDrops && Array.isArray(bp.silenceDrops)) {
    for (const sd of bp.silenceDrops) {
      const s0 = Math.max(0, Number(sd.start ?? 0));
      const s1 = Math.min(duration, Number(sd.end ?? 0));
      if (s1 <= s0 + 0.02) continue;
      const floorDb = clamp(Number(sd.floorDb ?? -40), -60, -3);
      const floorLin = Math.pow(10, floorDb / 20);
      const ramp = Math.min(0.08, (s1 - s0) / 3);
      const rInEnd = s0 + ramp;
      const rOutStart = s1 - ramp;
      // Smooth ramp down -> hold floor -> ramp back up
      const expr =
        `if(between(t,${s0.toFixed(3)},${s1.toFixed(3)}),` +
        `if(lt(t,${rInEnd.toFixed(3)}),1-(1-${floorLin.toFixed(5)})*(t-${s0.toFixed(3)})/${ramp.toFixed(4)},` +
        `if(gt(t,${rOutStart.toFixed(3)}),${floorLin.toFixed(5)}+(1-${floorLin.toFixed(5)})*(t-${rOutStart.toFixed(3)})/${ramp.toFixed(4)},` +
        `${floorLin.toFixed(5)})),1)`;
      terms.push(expr);
    }
  }

  // Subtle musical dynamics across audioStates[] when using custom BGM (so payoff lifts gently)
  if (effectiveMode !== 'procedural' && Array.isArray(bp.audioStates) && bp.audioStates.length > 0) {
    const stateParts = [];
    for (const st of bp.audioStates) {
      const s0 = Math.max(0, Number(st.start ?? 0));
      const s1 = Math.min(duration, Number(st.end ?? duration));
      if (s1 <= s0) continue;
      const mult = st.state === 'solved' ? 1.14 : st.state === 'neutral' ? 0.90 : 1.0;
      if (Math.abs(mult - 1.0) > 0.001) {
        stateParts.push(`if(between(t,${s0.toFixed(3)},${s1.toFixed(3)}),${mult.toFixed(3)},1)`);
      }
    }
    if (stateParts.length > 0) {
      terms.push(stateParts.join('*'));
    }
  }

  return terms.length > 0 ? terms.join('*') : null;
}

// 4. Prepare loudness-leveled BGM bed stem (stems/bgm_prepared.wav)
// Pre-normalizing BGM to targetBgmLufs guarantees consistent volume whether the source is
// a loud -8 LUFS commercial MP3, a quiet -28 LUFS acoustic WAV, or procedural score.wav!
const bgmPreparedWav = path.join(stemsDir, 'bgm_prepared.wav');
const envExpr = buildDynamicEnvelopeExpr();

function buildBgmPostChain() {
  const filters = [
    'aresample=48000',
    'aformat=channel_layouts=stereo',
    `apad=whole_dur=${duration.toFixed(3)}`,
    `atrim=0:${duration.toFixed(3)}`,
    'asetpts=PTS-STARTPTS',
    // Clear sub-bass mud below 45 Hz so dialogue & low SFX punch stay clean
    'highpass=f=45',
    // Pre-level BGM bed to calibrated LUFS target (prevents loud custom MP3 from overpowering VO!)
    `loudnorm=I=${targetBgmLufs.toFixed(1)}:TP=-2.0:LRA=11`
  ];

  // Carve subtle vocal presence pocket (1.2-3.5 kHz) when VO is active
  if (hasVo && presenceCarveDb < -0.1) {
    filters.push(`equalizer=f=2200:t=q:w=1.1:g=${presenceCarveDb.toFixed(1)}`);
  }

  // Apply user fine volume trim (dB)
  if (Math.abs(bgmTrimDb) > 0.05) {
    filters.push(`volume=${bgmTrimDb.toFixed(2)}dB`);
  }

  // Apply silenceDrops & story state dynamics
  if (envExpr) {
    filters.push(`volume='${envExpr}':eval=frame`);
  }

  // Clean fade-in / fade-out
  if (fadeInSec > 0.01) {
    filters.push(`afade=t=in:st=0:d=${fadeInSec.toFixed(3)}:curve=qsin`);
  }
  if (fadeOutSec > 0.01 && duration > fadeOutSec + 0.1) {
    const foStart = Math.max(0, duration - fadeOutSec);
    filters.push(`afade=t=out:st=${foStart.toFixed(3)}:d=${fadeOutSec.toFixed(3)}:curve=qsin`);
  }

  return filters.join(',');
}

if (effectiveMode === 'custom') {
  const ffIn = ['-y'];
  if (shouldLoop) ffIn.push('-stream_loop', '-1');
  if (startOffsetSec > 0.001) ffIn.push('-ss', startOffsetSec.toFixed(3));
  ffIn.push('-i', discoveredBgm);
  ffIn.push('-af', buildBgmPostChain(), '-ar', '48000', '-ac', '2', bgmPreparedWav);
  runFfmpeg(ffIn, 'custom BGM prep & leveling');
} else if (effectiveMode === 'blend') {
  // Remix custom BGM + subtle procedural score layer, then level & shape as unified bed
  const ffIn = ['-y'];
  if (shouldLoop) ffIn.push('-stream_loop', '-1');
  if (startOffsetSec > 0.001) ffIn.push('-ss', startOffsetSec.toFixed(3));
  ffIn.push('-i', discoveredBgm, '-i', scoreWav);

  const customNorm =
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS,loudnorm=I=${targetBgmLufs.toFixed(1)}:TP=-2.0:LRA=11[c_bgm]`;
  const procNorm =
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS,loudnorm=I=${(targetBgmLufs - 4.0).toFixed(1)}:TP=-2.0:LRA=11,volume=${blendScoreGain.toFixed(2)}[p_bgm]`;
  const postChain = buildBgmPostChain();
  const fc = `${customNorm};${procNorm};[c_bgm][p_bgm]amix=inputs=2:duration=first:normalize=0,${postChain}[bgm_out]`;

  ffIn.push('-filter_complex', fc, '-map', '[bgm_out]', '-ar', '48000', '-ac', '2', bgmPreparedWav);
  runFfmpeg(ffIn, 'blend BGM + procedural score remix');
} else {
  // Default: procedural score.wav leveled & shaped cleanly
  runFfmpeg(
    ['-y', '-i', scoreWav, '-af', buildBgmPostChain(), '-ar', '48000', '-ac', '2', bgmPreparedWav],
    'procedural score leveling'
  );
}

// 5. Final Mix & Broadcast Mastering (-14.0 LUFS, TP <= -1.0 dB)
// Convert duck depths into sidechaincompress ratios with disciplined headroom
const duckRatio = clamp(1.0 + Math.abs(voDuckDb) * 0.65, 1.5, 14.0);
const sfxDuckRatio = clamp(1.0 + Math.abs(sfxVoDuckDb) * 0.55, 1.2, 9.0);
const sfxGain = clamp(Number(bgmCfg.sfxGain ?? (hasVo ? 0.90 : 0.96)), 0.1, 2.0);
// When VO is active, calibrate SFX base headroom (~-6.5 dB -> 0.47x) so full-scale synths never overpower -15.5 LUFS dialogue
const sfxBaseScale = hasVo ? 0.47 * sfxGain : sfxGain;
let ffArgs;

if (hasVo) {
  // Broadcast 3-tier VO-first hierarchy:
  //   1) VO: high-pass 75 Hz + subtle +1.5 dB clarity @ 2.8 kHz + -15.5 LUFS anchor -> always crystal clear on top
  //   2) SFX: calibrated headroom + -3.5 dB vocal-band EQ carve (keeps lows & crisp highs) + fast sidechain duck under VO
  //           so SFX punches full-volume in pauses & dips smoothly (~6-7 dB) the instant Leo/Asker speaks!
  //   3) BGM: leveled to targetBgmLufs (-24 LUFS) + vocal EQ carve + ducks smoothly under VO & SFX
  const sfxEq = sfxPresenceCarveDb < -0.1
    ? `,equalizer=f=2400:t=q:w=1.2:g=${sfxPresenceCarveDb.toFixed(1)}`
    : '';
  const filter = [
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)},highpass=f=75,equalizer=f=2800:t=q:w=1.4:g=1.5,loudnorm=I=-15.5:TP=-1.5:LRA=8,asplit=3[vo_mix][vo_sc_sfx][vo_sc_bgm]`,
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)},volume=${sfxBaseScale.toFixed(3)}${sfxEq},alimiter=limit=0.80:attack=3:release=40[sfx_pre]`,
    `[sfx_pre][vo_sc_sfx]sidechaincompress=threshold=0.028:ratio=${sfxDuckRatio.toFixed(2)}:attack=8:release=160:knee=4,asplit=2[sfx_duck][sfx_sc]`,
    `[vo_sc_bgm][sfx_sc]amix=inputs=2:duration=first:weights=1 0.25:normalize=0[duck_key]`,
    `[2:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)}[bgm_raw]`,
    `[bgm_raw][duck_key]sidechaincompress=threshold=0.024:ratio=${duckRatio.toFixed(2)}:attack=14:release=280:knee=4[bgm_duck]`,
    `[vo_mix][sfx_duck][bgm_duck]amix=inputs=3:duration=first:normalize=0,loudnorm=I=-14:TP=-1.0:LRA=11[out]`
  ].join(';');

  ffArgs = ['-y', '-i', voInput, '-i', sfxWav, '-i', bgmPreparedWav, '-filter_complex', filter, '-map', '[out]', '-ar', '48000', '-ac', '2', masterWav];
} else {
  // VO-absent hierarchy: SFX punches cleanly through BGM bed with light SFX sidechain ducking
  const filter = [
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)},volume=${sfxBaseScale.toFixed(3)},asplit=2[sfx_mix][sfx_sc]`,
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)}[bgm_raw]`,
    `[bgm_raw][sfx_sc]sidechaincompress=threshold=0.04:ratio=3.2:attack=12:release=220:knee=3[bgm_duck]`,
    `[sfx_mix][bgm_duck]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.0:LRA=11[out]`
  ].join(';');

  ffArgs = ['-y', '-i', sfxWav, '-i', bgmPreparedWav, '-filter_complex', filter, '-map', '[out]', '-ar', '48000', '-ac', '2', masterWav];
}

runFfmpeg(ffArgs, 'final mastering');

const bgmDesc =
  effectiveMode === 'custom'
    ? `CUSTOM (${path.basename(discoveredBgm)})`
    : effectiveMode === 'blend'
      ? `BLEND (${path.basename(discoveredBgm)} + ${bp.audioTheme || 'procedural'})`
      : `PROCEDURAL (${bp.audioTheme || 'default_marimba'})`;

const sfxDesc =
  effectiveSfxMode === 'custom'
    ? `CUSTOM (${path.basename(discoveredSfxTrack)})`
    : effectiveSfxMode === 'blend'
      ? `BLEND (${path.basename(discoveredSfxTrack)} + stem)`
      : 'STEM';

console.log(
  `OK: Mastered -14.0 LUFS (${hasVo ? 'VO + ' : ''}SFX:${sfxDesc} + BGM:${bgmDesc} | bed=${targetBgmLufs} LUFS, trim=${bgmTrimDb >= 0 ? '+' : ''}${bgmTrimDb} dB, bgmDuck=${voDuckDb} dB, sfxDuck=${sfxVoDuckDb} dB, carve=${presenceCarveDb} dB) -> ${masterWav}`
);
process.exit(0);
