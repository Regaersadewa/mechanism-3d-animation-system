// scripts/validate.mjs
// Compiles blueprint.auto.json + director.json -> blueprint.json
// and runs a <1s headless Three.js spatial & contract audit against scene.js + assets/.
// Usage:
//   npm run validate -- --project=00-sandbox-test
//   npm run validate -- --project=01-topik

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import * as gears from '../engine/gears.js';
import * as vfx from '../engine/vfx.js';
import { THEME_PRESETS, PATTERN_TYPES, resolveTheme } from '../engine/themes.js';
import { STAGING_PRESETS } from '../engine/staging.js';
import { ROOT, resolveProject, getProjectPaths } from './resolve_project.mjs';
import { VIDEO_EXTS, IMAGE_EXTS, resolveClipPath } from './clip_cache.mjs';
import { SPEED_PRESETS } from './speedup.mjs';
import { checkBgmCreditMismatch } from './youtube_meta.mjs';

const args = process.argv.slice(2);
const project = resolveProject(args);

const p = getProjectPaths(project);
const projDir = p.dir;
if (!fs.existsSync(projDir)) {
  console.error(`[validate] Project folder not found: ${projDir}`);
  process.exit(1);
}

const autoPath = p.blueprintAuto;
const dirPath = p.director;
const bpPath = p.blueprint;
const bpWritePath = p.blueprintWrite;
const scenePath = p.scene;

const errors = [];
const warnings = [];

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function deepMerge(base, override) {
  const out = { ...base };
  for (const [k, v] of Object.entries(override || {})) {
    if (k === '$schema_note') continue;
    if (isPlainObject(v) && isPlainObject(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function readJsonStrict(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (err) {
    errors.push(`JSON parse error in ${label}: ${err.message}`);
    return null;
  }
}

function applyEmphasisWords(bp, emphasisWords) {
  if (!Array.isArray(emphasisWords) || emphasisWords.length === 0) return;
  const targets = new Set(
    emphasisWords
      .map((w) => String(w).toLowerCase().replace(/[^a-z0-9%]+/g, ''))
      .filter(Boolean)
  );
  for (const chunk of bp.subtitles || []) {
    for (const item of chunk.words || []) {
      const clean = String(item.w || '').toLowerCase().replace(/[^a-z0-9%]+/g, '');
      if (targets.has(clean)) {
        item.emphasis = true;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Load & Compile Blueprint (Split mode vs. Legacy fallback)
// ---------------------------------------------------------------------------
let blueprint = null;
const hasAuto = fs.existsSync(autoPath);
const hasDir = fs.existsSync(dirPath);

if (hasAuto && hasDir) {
  const autoJson = readJsonStrict(autoPath, 'blueprint.auto.json');
  const dirJson = readJsonStrict(dirPath, 'director.json');
  if (autoJson && dirJson) {
    // Protect auto-managed mechanical fields from accidental overwrite
    // (subtitlesStyle is intentionally allowed in director.json for partial overrides like bottomPct)
    const protectedFields = ['subtitles', 'duration', 'fps', 'width', 'height', 'outline'];
    for (const pf of protectedFields) {
      if (pf in dirJson) {
        warnings.push(`director.json contains auto-managed field "${pf}" — ignored (kept from blueprint.auto.json).`);
        delete dirJson[pf];
      }
    }
    const emphasisWords = dirJson.emphasisWords;
    delete dirJson.emphasisWords;

    // Apply theme preset palette/background/subtitle defaults over blueprint.auto.json
    // BEFORE merging director.json so explicit overrides in director.json always win.
    let baseAuto = autoJson;
    if (typeof dirJson.theme === 'string' && dirJson.theme in THEME_PRESETS) {
      const preset = THEME_PRESETS[dirJson.theme];
      baseAuto = deepMerge(autoJson, {
        palette: preset.palette,
        background: preset.background,
        subtitlesStyle: preset.subtitlesDefaults
      });
    }

    blueprint = deepMerge(baseAuto, dirJson);
    applyEmphasisWords(blueprint, emphasisWords);

    fs.mkdirSync(p.buildDir, { recursive: true });
    fs.writeFileSync(bpWritePath, JSON.stringify(blueprint, null, 2), 'utf-8');
    console.log(`[validate] Compiled ${path.relative(projDir, autoPath).replace(/\\/g, '/')} + director.json -> .build/blueprint.json`);
  }
} else if (hasDir && !hasAuto) {
  errors.push(`Found director.json without blueprint.auto.json. Run prep script first or provide blueprint.auto.json.`);
} else if (fs.existsSync(bpPath)) {
  warnings.push(`Split files not found; validating existing blueprint.json directly (legacy mode).`);
  blueprint = readJsonStrict(bpPath, 'blueprint.json');
} else {
  errors.push(`Missing blueprint.auto.json + director.json (and no fallback blueprint.json) in ${projDir}`);
}

if (!blueprint) {
  printReportAndExit();
}

// ---------------------------------------------------------------------------
// 2. Static Blueprint, Palette, Timing & PNG Asset Checks
// ---------------------------------------------------------------------------
const duration = Number(blueprint.duration);
if (!Number.isFinite(duration) || duration <= 0) {
  errors.push(`Invalid blueprint.duration: ${blueprint.duration}`);
}
if (blueprint.width !== 1080 || blueprint.height !== 1920) {
  errors.push(`Canvas dimensions must be 1080x1920 (got ${blueprint.width}x${blueprint.height}).`);
}
if (blueprint.fps !== 24) {
  warnings.push(`Expected fps=24, got ${blueprint.fps}.`);
}

// Check forbidden pure black/white hex colors in palette
function scanPaletteHex(obj, prefix = 'palette') {
  for (const [k, v] of Object.entries(obj || {})) {
    const keyPath = `${prefix}.${k}`;
    if (typeof v === 'string') {
      const low = v.trim().toLowerCase();
      if (low === '#000000' || low === '#000' || low === '#ffffff' || low === '#fff') {
        errors.push(`Forbidden pure black/white color at ${keyPath}: ${v} (use >= #343942 and <= #F1EFEA).`);
      }
    } else if (isPlainObject(v)) {
      scanPaletteHex(v, keyPath);
    }
  }
}
scanPaletteHex(blueprint.palette);

// Check optional theme & background config
if (blueprint.theme !== undefined && !(blueprint.theme in THEME_PRESETS)) {
  errors.push(
    `Unknown theme "${blueprint.theme}". Valid themes: ${Object.keys(THEME_PRESETS).join(', ')}.`
  );
}
if (blueprint.background !== undefined) {
  if (!isPlainObject(blueprint.background)) {
    errors.push(`background must be an object.`);
  } else {
    if (blueprint.background.style !== undefined && !(blueprint.background.style in PATTERN_TYPES)) {
      errors.push(
        `Unknown background.style "${blueprint.background.style}". Valid styles: ${Object.keys(PATTERN_TYPES).join(', ')}.`
      );
    }
    scanPaletteHex(blueprint.background, 'background');
  }
}

// Check optional staging config
const VALID_STAGING = new Set(['auto', 'none', ...STAGING_PRESETS]);
if (blueprint.staging !== undefined && blueprint.staging !== false) {
  if (!isPlainObject(blueprint.staging)) {
    errors.push(`staging must be an object (or false).`);
  } else if (blueprint.staging.preset !== undefined && !VALID_STAGING.has(blueprint.staging.preset)) {
    errors.push(
      `Unknown staging.preset "${blueprint.staging.preset}". Valid: ${Array.from(VALID_STAGING).join(', ')}.`
    );
  }
}

const VALID_AUDIO_THEMES = new Set(['default_marimba', 'playful_pluck', 'workshop_perc', 'blueprint_pulse']);
if (blueprint.audioTheme !== undefined && !VALID_AUDIO_THEMES.has(blueprint.audioTheme)) {
  errors.push(
    `Unknown audioTheme "${blueprint.audioTheme}". Valid: ${Array.from(VALID_AUDIO_THEMES).join(', ')}.`
  );
}

const VALID_BGM_MODES = new Set(['auto', 'custom', 'procedural', 'blend']);
if (blueprint.bgm !== undefined && blueprint.bgm !== null) {
  if (typeof blueprint.bgm !== 'string' && !isPlainObject(blueprint.bgm)) {
    errors.push(`bgm must be a file path string or an object.`);
  } else {
    const bgmObj = typeof blueprint.bgm === 'string' ? { file: blueprint.bgm } : blueprint.bgm;
    if (bgmObj.mode !== undefined && !VALID_BGM_MODES.has(String(bgmObj.mode).toLowerCase())) {
      errors.push(`Unknown bgm.mode "${bgmObj.mode}". Valid: ${Array.from(VALID_BGM_MODES).join(', ')}.`);
    }
    if (bgmObj.file) {
      const f = String(bgmObj.file);
      const cands = [
        path.isAbsolute(f) ? f : null,
        path.join(p.inputDir, f),
        path.join(projDir, f),
        path.join(projDir, 'assets', f),
        path.join(projDir, 'assets', 'bgm', f),
        path.join(ROOT, 'assets', 'bgm', f),
        path.join(ROOT, f)
      ].filter(Boolean);
      if (!cands.some((p) => fs.existsSync(p))) {
        warnings.push(`bgm.file "${f}" not found; mix_audio will fall back to procedural score.`);
      }
    }
    if (bgmObj.targetLufs !== undefined && (typeof bgmObj.targetLufs !== 'number' || bgmObj.targetLufs < -36 || bgmObj.targetLufs > -12)) {
      warnings.push(`bgm.targetLufs (${bgmObj.targetLufs}) outside recommended -36 to -12 LUFS range.`);
    }
    if (bgmObj.volumeDb !== undefined && (typeof bgmObj.volumeDb !== 'number' || bgmObj.volumeDb < -24 || bgmObj.volumeDb > 12)) {
      warnings.push(`bgm.volumeDb (${bgmObj.volumeDb}) outside recommended -24 to +12 dB range.`);
    }
    if (bgmObj.sfxGain !== undefined && (typeof bgmObj.sfxGain !== 'number' || bgmObj.sfxGain < 0.1 || bgmObj.sfxGain > 2.0)) {
      warnings.push(`bgm.sfxGain (${bgmObj.sfxGain}) outside recommended 0.1 to 2.0 range.`);
    }
  }
}

const creditCheck = checkBgmCreditMismatch(projDir, blueprint);
if (!creditCheck.ok) {
  warnings.push(creditCheck.message);
}

const KNOWN_SYNTH_SFX = new Set([
  'elevator_ding', 'bell_ding', 'cable_snap', 'elevator_ding_snap',
  'freefall_rush', 'whoosh_drop', 'metal_screech', 'rail_grind',
  'brake_roar', 'heat_sizzle', 'pressure_creak', 'nitrogen_blast', 'tv_off_zap',
  'alarm_beep', 'governor_whir', 'leak_hiss_snap', 'hook_snap',
  'jam_click', 'click_snap', 'ratchet_slide', 'spring_twang',
  'air_hiss', 'heavy_clunk', 'cut_swish', 'pop_shrink',
  'lock_chime', 'solved_chime', 'dye_ping', 'card_pop',
  'card_stamp', 'card_legend', 'step_tick', 'tick'
]);

if (blueprint.hookSfx && blueprint.hookSfx.enabled !== false && !blueprint.hookSfx.file && blueprint.hookSfx.type) {
  if (!KNOWN_SYNTH_SFX.has(blueprint.hookSfx.type)) {
    warnings.push(`hookSfx.type "${blueprint.hookSfx.type}" is not a built-in synth (will fall back to metallic tick unless custom WAV exists).`);
  }
}

for (let i = 0; i < (blueprint.sfx || []).length; i++) {
  const s = blueprint.sfx[i];
  if (s.file) {
    const p0 = path.join(p.inputDir, s.file);
    const p1 = path.join(projDir, s.file);
    const p2 = path.join(projDir, 'assets', 'sfx', s.file);
    if (!fs.existsSync(p0) && !fs.existsSync(p1) && !fs.existsSync(p2)) {
      warnings.push(`sfx[${i}].file "${s.file}" not found in project folder; will fall back to procedural synth.`);
    }
  } else if (s.type && !KNOWN_SYNTH_SFX.has(s.type)) {
    const customProj = path.join(projDir, 'assets', 'sfx', `${s.type}.wav`);
    const customGlobal = path.join(ROOT, 'assets', 'sfx_custom', `${s.type}.wav`);
    if (!fs.existsSync(customProj) && !fs.existsSync(customGlobal)) {
      warnings.push(`sfx[${i}].type "${s.type}" is not a built-in synth (will fall back to metallic tick).`);
    }
  }
}

// Check gridAuditTimes
const gridTimes = blueprint.gridAuditTimes;
if (!Array.isArray(gridTimes) || gridTimes.length < 3) {
  errors.push(`gridAuditTimes must be an array of timestamps (recommended 9 points).`);
} else {
  for (const gt of gridTimes) {
    if (typeof gt !== 'number' || !Number.isFinite(gt) || gt < 0 || gt > duration + 0.001) {
      errors.push(`gridAuditTimes value out of [0, ${duration}]: ${gt}`);
    }
  }
}

// Check cameraKeys & optional cameraShakes
const VALID_CAMERA_EASES = new Set(['smooth', 'linear', 'punch_in', 'punch_out', 'snap', 'cut', 'hold']);
const camKeys = blueprint.cameraKeys || [];
if (camKeys.length === 0) {
  errors.push(`cameraKeys is empty.`);
} else {
  for (let i = 0; i < camKeys.length; i++) {
    const k = camKeys[i];
    if (i > 0 && k.t < camKeys[i - 1].t) {
      errors.push(`cameraKeys[${i}].t (${k.t}) is earlier than previous key (${camKeys[i - 1].t}).`);
    }
    if (k.ease !== undefined && !VALID_CAMERA_EASES.has(k.ease)) {
      errors.push(`cameraKeys[${i}].ease "${k.ease}" is invalid. Valid: ${Array.from(VALID_CAMERA_EASES).join(', ')}.`);
    }
    if (!Array.isArray(k.pos) || k.pos.length !== 3 || !Array.isArray(k.target) || k.target.length !== 3) {
      errors.push(`cameraKeys[${i}] must have 3-element pos and target arrays.`);
      continue;
    }
    const dist = Math.hypot(k.pos[0] - k.target[0], k.pos[1] - k.target[1], k.pos[2] - k.target[2]);
    if (dist < 0.05) {
      errors.push(`cameraKeys[${i}] pos and target are identical (zero camera distance).`);
    }
  }
}

if (blueprint.cameraShakes !== undefined) {
  if (!Array.isArray(blueprint.cameraShakes)) {
    errors.push(`cameraShakes must be an array.`);
  } else {
    for (let i = 0; i < blueprint.cameraShakes.length; i++) {
      const sh = blueprint.cameraShakes[i];
      if (typeof sh.t !== 'number' || !Number.isFinite(sh.t) || sh.t < 0 || sh.t > duration + 0.05) {
        errors.push(`cameraShakes[${i}].t (${sh.t}) out of [0, ${duration}].`);
      }
    }
  }
}

// Collect required anchors & verify PNG files for Leo and Asker
const requiredAnchors = new Set();
for (const k of camKeys) {
  if (k.followAnchor) requiredAnchors.add(k.followAnchor);
}

function checkPng(relPath, contextLabel) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    errors.push(`Missing asset PNG for ${contextLabel}: ${relPath}`);
  }
}

function checkTimelineOverlap(entries, charName) {
  const sorted = [...entries].sort((a, b) => a.start - b.start);
  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur.end <= cur.start) {
      errors.push(`characters.${charName}[${i}] has end (${cur.end}) <= start (${cur.start}).`);
    }
    if (cur.end > duration + 0.05) {
      warnings.push(`characters.${charName}[${i}] end (${cur.end}) exceeds duration (${duration}).`);
    }
    if (i > 0 && sorted[i - 1].end > cur.start + 0.001) {
      errors.push(`characters.${charName} overlap between [${sorted[i - 1].start}-${sorted[i - 1].end}] and [${cur.start}-${cur.end}].`);
    }
  }
}

const VALID_LEO_MODES = new Set(['normal', 'miniature', 'dive_in', 'drop_in', 'peek_out']);
const VALID_ASKER_MODES = new Set(['normal', 'miniature', 'drop_in', 'peek_out', 'peek_in']);

const leoList = blueprint.characters?.leo || [];
checkTimelineOverlap(leoList, 'leo');
for (let i = 0; i < leoList.length; i++) {
  const c = leoList[i];
  if (c.mode !== undefined && !VALID_LEO_MODES.has(c.mode)) {
    errors.push(`characters.leo[${i}].mode "${c.mode}" is invalid. Valid: ${Array.from(VALID_LEO_MODES).join(', ')}.`);
  }
  const pose = c.pose || 'idle';
  const eye = c.eye || 'neutral';
  checkPng(`assets/leo/body/${pose}.png`, `leo[${i}].pose="${pose}"`);
  checkPng(`assets/leo/eyes/${eye}.png`, `leo[${i}].eye="${eye}"`);

  if (c.mode === 'dive_in') {
    if (c.fromAnchor) requiredAnchors.add(c.fromAnchor);
    else errors.push(`characters.leo[${i}] (dive_in) missing fromAnchor.`);
    if (c.toAnchor) requiredAnchors.add(c.toAnchor);
    else errors.push(`characters.leo[${i}] (dive_in) missing toAnchor.`);
  } else {
    if (c.anchor) requiredAnchors.add(c.anchor);
    else errors.push(`characters.leo[${i}] missing anchor.`);
  }

  if (c.mode === 'miniature') {
    const pct = c.screenHeightPct;
    if (typeof pct !== 'number' || pct < 0.15 || pct > 0.22) {
      warnings.push(`characters.leo[${i}] miniature screenHeightPct=${pct} outside recommended 0.15–0.22 range.`);
    }
  }
}

const rawAskerId = blueprint.characters?.askerId;
let askerId = 'asker_base';
if (rawAskerId !== undefined) {
  if (typeof rawAskerId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(rawAskerId)) {
    errors.push(`characters.askerId ("${rawAskerId}") must be a valid folder name (letters, numbers, "_" or "-").`);
  } else {
    askerId = rawAskerId;
  }
}

const askerList = blueprint.characters?.asker || [];
if (rawAskerId !== undefined || askerList.length > 0) {
  const askerDirFull = path.join(ROOT, 'assets', askerId);
  if (!fs.existsSync(askerDirFull)) {
    const assetsRoot = path.join(ROOT, 'assets');
    const available = fs.existsSync(assetsRoot)
      ? fs.readdirSync(assetsRoot, { withFileTypes: true })
          .filter((d) => d.isDirectory() && d.name.startsWith('asker'))
          .map((d) => d.name)
      : [];
    errors.push(
      `characters.askerId "${askerId}" folder not found: assets/${askerId}. Available: ${available.join(', ') || 'none'}.`
    );
  }
}

checkTimelineOverlap(askerList, 'asker');
for (let i = 0; i < askerList.length; i++) {
  const c = askerList[i];
  if (c.mode !== undefined && !VALID_ASKER_MODES.has(c.mode)) {
    errors.push(`characters.asker[${i}].mode "${c.mode}" is invalid. Valid: ${Array.from(VALID_ASKER_MODES).join(', ')}.`);
  }
  const pose = c.pose || 'confused';
  checkPng(`assets/${askerId}/body/${pose}.png`, `asker[${i}].pose="${pose}" (askerId="${askerId}")`);
  if (c.mode !== 'peek_in') {
    if (c.anchor) requiredAnchors.add(c.anchor);
    else errors.push(`characters.asker[${i}] (${c.mode}) missing anchor.`);
  }
}

for (let i = 0; i < (blueprint.labels || []).length; i++) {
  const lb = blueprint.labels[i];
  if (lb.anchor) requiredAnchors.add(lb.anchor);
  else errors.push(`labels[${i}] ("${lb.id || i}") missing anchor.`);
  const titleLen = String(lb.title || '').trim().length;
  if (titleLen > 18) {
    warnings.push(`labels[${i}] ("${lb.title}") title is ${titleLen} chars (>18) — may wrap onto 2 lines; consider shortening.`);
  }
  if (Array.isArray(lb.pinPos) && lb.pinPos.length >= 2) {
    const px = Number(lb.pinPos[0]);
    const py = Number(lb.pinPos[1]);
    const rightEdge = lb.align === 'right' ? px : lb.align === 'left' ? px + 0.29 : px + 0.145;
    if (rightEdge > 0.835 && py > 0.46) {
      warnings.push(
        `labels[${i}] ("${lb.title || lb.id || i}") pinPos [${lb.pinPos[0]}, ${lb.pinPos[1]}] (est. right edge ${(rightEdge * 100).toFixed(0)}%) enters YouTube Shorts right-side UI button zone (x>83.5%, y>46%).`
      );
    }
  }
}

const VALID_GAUGE_TYPES = new Set(['dial', 'bar', 'counter']);
const VALID_GAUGE_CORNERS = new Set(['top_right', 'top_left', 'bottom_right', 'bottom_left']);
if (blueprint.gauges !== undefined) {
  if (!Array.isArray(blueprint.gauges)) {
    errors.push(`gauges must be an array.`);
  } else {
    for (let i = 0; i < blueprint.gauges.length; i++) {
      const g = blueprint.gauges[i];
      if (!g.metricKey || typeof g.metricKey !== 'string') {
        errors.push(`gauges[${i}] missing string metricKey.`);
      }
      if (g.type !== undefined && !VALID_GAUGE_TYPES.has(g.type)) {
        errors.push(`gauges[${i}].type "${g.type}" is invalid. Valid: ${Array.from(VALID_GAUGE_TYPES).join(', ')}.`);
      }
      if (g.corner !== undefined && !VALID_GAUGE_CORNERS.has(g.corner)) {
        errors.push(`gauges[${i}].corner "${g.corner}" is invalid. Valid: ${Array.from(VALID_GAUGE_CORNERS).join(', ')}.`);
      }
    }
  }
}

const VALID_TOP_CARD_VARIANTS = new Set(['question', 'fact', 'legend', 'steps']);
if (blueprint.topCards !== undefined) {
  if (!Array.isArray(blueprint.topCards)) {
    errors.push(`topCards must be an array.`);
  } else {
    for (let i = 0; i < blueprint.topCards.length; i++) {
      const tc = blueprint.topCards[i];
      if (typeof tc.start !== 'number' || typeof tc.end !== 'number' || tc.end <= tc.start) {
        errors.push(`topCards[${i}] has invalid start/end (${tc.start} -> ${tc.end}).`);
      }
      if (tc.variant !== undefined && !VALID_TOP_CARD_VARIANTS.has(tc.variant)) {
        errors.push(`topCards[${i}].variant "${tc.variant}" is invalid. Valid: ${Array.from(VALID_TOP_CARD_VARIANTS).join(', ')}.`);
      }
      if (tc.sfx !== undefined && tc.sfx !== false && typeof tc.sfx !== 'string') {
        errors.push(`topCards[${i}].sfx must be a synth name string or false.`);
      }
      if (tc.sfxGain !== undefined && (typeof tc.sfxGain !== 'number' || tc.sfxGain < 0 || tc.sfxGain > 2.0)) {
        warnings.push(`topCards[${i}].sfxGain (${tc.sfxGain}) outside recommended 0.0–2.0 range.`);
      }
    }
  }
}

const VALID_CLIP_LAYOUTS = new Set(['card', 'split_top']);
const VALID_CLIP_FITS = new Set(['cover', 'contain']);
const VALID_CLIP_TONES = new Set(['fault', 'neutral', 'solved']);
const VALID_CLIP_EXIT_STYLES = new Set(['default', 'tv_off']);
if (blueprint.realClips !== undefined) {
  if (!Array.isArray(blueprint.realClips)) {
    errors.push(`realClips must be an array.`);
  } else {
    const clipWindows = [];
    for (let i = 0; i < blueprint.realClips.length; i++) {
      const rc = blueprint.realClips[i];
      const layout = rc.layout ?? 'card';
      if (!VALID_CLIP_LAYOUTS.has(layout)) {
        errors.push(`realClips[${i}].layout "${layout}" is invalid. Valid: ${Array.from(VALID_CLIP_LAYOUTS).join(', ')}.`);
      }
      if (typeof rc.start !== 'number' || typeof rc.end !== 'number' || rc.end <= rc.start) {
        errors.push(`realClips[${i}] has invalid start/end (${rc.start} -> ${rc.end}).`);
      } else {
        if (rc.end > duration + 0.05) {
          warnings.push(`realClips[${i}] end (${rc.end}) exceeds duration (${duration}).`);
        }
        clipWindows.push({ i, start: rc.start, end: rc.end });
      }
      if (rc.fit !== undefined && !VALID_CLIP_FITS.has(rc.fit)) {
        errors.push(`realClips[${i}].fit "${rc.fit}" is invalid. Valid: cover, contain.`);
      }
      if (rc.tone !== undefined && !VALID_CLIP_TONES.has(rc.tone)) {
        errors.push(`realClips[${i}].tone "${rc.tone}" is invalid. Valid: fault, neutral, solved.`);
      }
      if (rc.exitStyle !== undefined && !VALID_CLIP_EXIT_STYLES.has(rc.exitStyle)) {
        errors.push(`realClips[${i}].exitStyle "${rc.exitStyle}" is invalid. Valid: ${Array.from(VALID_CLIP_EXIT_STYLES).join(', ')}.`);
      }
      if (rc.file) {
        const ext = path.extname(String(rc.file)).toLowerCase();
        if (!VIDEO_EXTS.has(ext) && !IMAGE_EXTS.has(ext)) {
          warnings.push(`realClips[${i}].file "${rc.file}" has unrecognized media extension "${ext}".`);
        }
        if (!resolveClipPath(ROOT, projDir, rc.file)) {
          warnings.push(`realClips[${i}].file "${rc.file}" not found in projects/${project}/ — engine will display placeholder card.`);
        }
      }
    }
    clipWindows.sort((a, b) => a.start - b.start);
    for (let j = 1; j < clipWindows.length; j++) {
      if (clipWindows[j - 1].end > clipWindows[j].start + 0.01) {
        warnings.push(
          `realClips[${clipWindows[j - 1].i}] and realClips[${clipWindows[j].i}] overlap in time (${clipWindows[j - 1].start}-${clipWindows[j - 1].end} vs ${clipWindows[j].start}-${clipWindows[j].end}).`
        );
      }
    }
  }
}

if (blueprint.postProcess !== undefined && blueprint.postProcess !== null) {
  if (!isPlainObject(blueprint.postProcess)) {
    errors.push(`postProcess must be an object.`);
  } else {
    const pp = blueprint.postProcess;
    if (pp.speedPreset !== undefined && pp.speedPreset !== null) {
      const key = String(pp.speedPreset).toLowerCase();
      if (!(key in SPEED_PRESETS)) {
        errors.push(`postProcess.speedPreset "${pp.speedPreset}" is invalid. Valid: ${Object.keys(SPEED_PRESETS).join(', ')}.`);
      }
    }
    if (pp.speed !== undefined && pp.speed !== null && (typeof pp.speed !== 'number' || pp.speed < 0.5 || pp.speed > 2.5)) {
      errors.push(`postProcess.speed (${pp.speed}) must be a number in [0.5, 2.5].`);
    }
    if (pp.targetSec !== undefined && pp.targetSec !== null && (typeof pp.targetSec !== 'number' || pp.targetSec <= 1)) {
      errors.push(`postProcess.targetSec (${pp.targetSec}) must be a positive number > 1.`);
    }
    if (pp.fps !== undefined && pp.fps !== null && (typeof pp.fps !== 'number' || pp.fps < 12 || pp.fps > 60)) {
      errors.push(`postProcess.fps (${pp.fps}) must be a number in [12, 60].`);
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Headless Three.js Dry-Run of scene.js (Spatial & Contract Audit)
// ---------------------------------------------------------------------------
function makeMockCelMaterial(opts = {}) {
  const uniforms = {
    uBaseColor: { value: new THREE.Color(opts.baseHex || '#C2C7CE') },
    uTargetColor: { value: new THREE.Color(opts.targetHex || opts.baseHex || '#C2C7CE') },
    uNeutralColor: { value: new THREE.Color('#D6D2CA') },
    uInkColor: { value: new THREE.Color('#25282D') },
    uLightDir: { value: new THREE.Vector3(0.4, 0.8, 0.5).normalize() },
    uCutMode: { value: 0 },
    uCutPlane: { value: new THREE.Vector4(0, 0, 1, 100) },
    uCutAxisOrigin: { value: new THREE.Vector3(0, 0, 0) },
    uWedgeAngles: { value: new THREE.Vector2(0, 0) },
    uDyeOrigin: { value: new THREE.Vector3() },
    uDyeRadius: { value: 0 },
    uFocusNeutral: { value: 0 },
    uFlowEnabled: { value: opts.isFlow ? 1.0 : 0.0 },
    uFlowPhase: { value: 0 },
    uFlowFreq: { value: opts.flowFreq ?? 6.0 },
    uRimStrength: { value: opts.rimStrength ?? 0.0 }
  };
  const mat = new THREE.MeshBasicMaterial();
  mat.uniforms = uniforms;
  const ndMat = new THREE.MeshBasicMaterial();
  ndMat.uniforms = { uCutMode: uniforms.uCutMode, uCutPlane: uniforms.uCutPlane };
  return { mat, ndMat, isCuttable: Boolean(opts.isCuttable), system: opts.system || 'neutral' };
}

function evaluateMasterClock(clockKeys, t) {
  if (!clockKeys || clockKeys.length === 0) return t;
  let phase = 0;
  for (let i = 0; i < clockKeys.length - 1; i++) {
    const k0 = clockKeys[i];
    const k1 = clockKeys[i + 1];
    if (t <= k0.t) break;
    const segEnd = Math.min(t, k1.t);
    const dt = segEnd - k0.t;
    const span = Math.max(0.0001, k1.t - k0.t);
    const s0 = k0.speed;
    const s1 = k0.speed + (k1.speed - k0.speed) * (dt / span);
    phase += 0.5 * (s0 + s1) * dt;
    if (t <= k1.t) return phase;
  }
  const last = clockKeys[clockKeys.length - 1];
  if (t > last.t) phase += last.speed * (t - last.t);
  return phase;
}

function evaluateExplodes(t) {
  const out = {};
  for (const ex of blueprint.explodeLayers || []) {
    const active = t >= ex.start && t <= ex.end;
    const f = active ? 1.0 : 0.0;
    out[ex.layer] = {
      factor: f,
      offset: [(ex.offset?.[0] || 0) * f, (ex.offset?.[1] || 0) * f, (ex.offset?.[2] || 0) * f]
    };
  }
  return out;
}

async function auditScene() {
  if (!fs.existsSync(scenePath)) {
    errors.push(`Missing scene.js: ${scenePath}`);
    return;
  }

  let mod;
  try {
    mod = await import(pathToFileURL(scenePath).href);
  } catch (err) {
    errors.push(`Failed to import scene.js: ${err.message}`);
    return;
  }

  if (typeof mod.createScene !== 'function') {
    errors.push(`scene.js must export function createScene(ctx).`);
    return;
  }

  let mech;
  try {
    mech = mod.createScene({
      THREE,
      blueprint,
      theme: resolveTheme(blueprint),
      gears,
      vfx,
      math: {
        clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
        lerp: (a, b, u) => a + (b - a) * u,
        smoothstep: (e0, e1, x) => {
          if (Math.abs(e1 - e0) < 1e-4) return x >= e1 ? 1 : 0;
          const u = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
          return u * u * (3 - 2 * u);
        }
      },
      addMesh(parent, geom, pair, pos = null, rot = null, name = '') {
        const mat = pair && pair.mat ? pair.mat : pair;
        const m = new THREE.Mesh(geom, mat);
        if (pair && pair.ndMat) m.userData.ndMat = pair.ndMat;
        if (pos) m.position.set(pos[0], pos[1], pos[2]);
        if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
        if (name) m.name = name;
        if (parent) parent.add(m);
        return m;
      },
      createCelMaterial: makeMockCelMaterial
    });
  } catch (err) {
    errors.push(`createScene() threw runtime error: ${err.message}`);
    return;
  }

  if (!mech || !(mech.root instanceof THREE.Object3D)) {
    errors.push(`createScene() must return { root: THREE.Group/Object3D, ... }.`);
    return;
  }
  if (typeof mech.update !== 'function') {
    errors.push(`createScene() must return an update(t, clockPhase, state) function.`);
    return;
  }
  if (!mech.dynamicAnchors || typeof mech.dynamicAnchors !== 'object') {
    errors.push(`createScene() must return dynamicAnchors object.`);
    return;
  }

  // Test update() across t=0, gridAuditTimes, and t=duration
  const sampleTimes = Array.from(new Set([0, ...(Array.isArray(gridTimes) ? gridTimes : []), duration]));
  for (const t of sampleTimes) {
    const phase = evaluateMasterClock(blueprint.masterClock, t);
    try {
      mech.update(t, phase, { explode: evaluateExplodes(t), blueprint });
      mech.root.updateMatrixWorld(true);
    } catch (err) {
      errors.push(`scene.update(t=${t}) threw runtime error: ${err.message}`);
      return;
    }

    // Verify all required anchors exist and have finite coordinates
    for (const name of requiredAnchors) {
      const vec = mech.dynamicAnchors[name];
      if (!vec) {
        errors.push(`Anchor "${name}" referenced in blueprint/director is missing from scene.js dynamicAnchors.`);
      } else if (!Number.isFinite(vec.x) || !Number.isFinite(vec.y) || !Number.isFinite(vec.z)) {
        errors.push(`Anchor "${name}" has NaN/Infinite coordinates at t=${t}: (${vec.x}, ${vec.y}, ${vec.z}).`);
      }
    }
  }

  // Check optional live telemetry metrics for gauges[]
  if (Array.isArray(blueprint.gauges) && blueprint.gauges.length > 0) {
    const live = mech.metrics && mech.metrics.live;
    if (!live || typeof live !== 'object') {
      warnings.push(`blueprint defines gauges[], but scene.js metrics.live object is missing.`);
    } else {
      for (const g of blueprint.gauges) {
        if (g.metricKey && typeof live[g.metricKey] !== 'number') {
          warnings.push(`gauges metricKey "${g.metricKey}" is not populated as a number in scene.js metrics.live.`);
        }
      }
    }
  }

  // Re-evaluate at t=0 for base bounding box spatial checks
  mech.update(0, 0, { explode: evaluateExplodes(0), blueprint });
  mech.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mech.root);

  if (box.isEmpty()) {
    errors.push(`scene.js root has empty 3D bounding box (no visible mesh geometry).`);
    return;
  }

  const size = new THREE.Vector3();
  box.getSize(size);
  const center = new THREE.Vector3();
  box.getCenter(center);

  // Check sectionCuts vs cuttablePairs and Box3 bounds
  const cuts = blueprint.sectionCuts || [];
  if (cuts.length > 0) {
    if (!Array.isArray(mech.cuttablePairs) || mech.cuttablePairs.length === 0) {
      errors.push(`blueprint defines sectionCuts, but scene.js returned empty cuttablePairs.`);
    }
    const corners = [
      new THREE.Vector3(box.min.x, box.min.y, box.min.z),
      new THREE.Vector3(box.min.x, box.min.y, box.max.z),
      new THREE.Vector3(box.min.x, box.max.y, box.min.z),
      new THREE.Vector3(box.min.x, box.max.y, box.max.z),
      new THREE.Vector3(box.max.x, box.min.y, box.min.z),
      new THREE.Vector3(box.max.x, box.min.y, box.max.z),
      new THREE.Vector3(box.max.x, box.max.y, box.min.z),
      new THREE.Vector3(box.max.x, box.max.y, box.max.z)
    ];
    for (let i = 0; i < cuts.length; i++) {
      const c = cuts[i];
      if (c.mode === 'wedge') continue;
      const n = new THREE.Vector3(...(c.normal || [0, 0, 1])).normalize();
      const projs = corners.map((pt) => pt.dot(n));
      const minP = Math.min(...projs);
      const maxP = Math.max(...projs);
      const openOff = c.offsetOpen ?? 0.05;
      if (openOff < minP - 0.1 || openOff > maxP + 0.1) {
        warnings.push(
          `sectionCuts[${i}].offsetOpen (${openOff}) appears outside mechanism bounds along cut normal [${minP.toFixed(2)}, ${maxP.toFixed(2)}].`
        );
      }
    }
  }

  // Check dyeEvents origin proximity to mechanism Box3
  for (let i = 0; i < (blueprint.dyeEvents || []).length; i++) {
    const d = blueprint.dyeEvents[i];
    const orig = new THREE.Vector3(...(d.origin || [0, 0, 0]));
    const dist = box.distanceToPoint(orig);
    if (dist > 2.5) {
      warnings.push(`dyeEvents[${i}].origin [${orig.x}, ${orig.y}, ${orig.z}] is ${dist.toFixed(2)} units outside mechanism bounding box.`);
    }
  }

  console.log(
    `[validate] Scene Box3: size=(${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)}) ` +
      `center=(${center.x.toFixed(2)}, ${center.y.toFixed(2)}, ${center.z.toFixed(2)}) | ` +
      `anchors=${Object.keys(mech.dynamicAnchors).length} | cuttable=${(mech.cuttablePairs || []).length}`
  );
}

function printReportAndExit() {
  const uniqueErrors = Array.from(new Set(errors));
  const uniqueWarnings = Array.from(new Set(warnings));

  if (uniqueWarnings.length > 0) {
    console.warn('\nWARNINGS:');
    for (const w of uniqueWarnings) console.warn(`  [WARN] ${w}`);
  }
  if (uniqueErrors.length > 0) {
    console.error('\nERRORS:');
    for (const e of uniqueErrors) console.error(`  [FAIL] ${e}`);
    console.error(`\nRESULT: FAIL (${uniqueErrors.length} error(s), ${uniqueWarnings.length} warning(s))`);
    process.exit(1);
  }
  console.log(`\nRESULT: PASS (${uniqueWarnings.length} warning(s)) — Ready for: npm run grid -- --project=${project}`);
  process.exit(0);
}

await auditScene();
printReportAndExit();