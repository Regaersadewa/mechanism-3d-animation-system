// scripts/scaffold.mjs
// Generates a compact, timing-synced starter director.json from .build/blueprint.auto.json
// so authoring a new episode only requires filling in mechanism choreography & camera framing.
//
// Usage:
//   npm run scaffold -- 03
//   npm run scaffold -- 07 --dry-run
//   npm run scaffold -- 03 --force --theme=workshop_slate

import fs from 'node:fs';
import path from 'node:path';
import { resolveProject, getProjectPaths } from './resolve_project.mjs';
import { THEME_PRESETS } from '../engine/themes.js';

const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(`--${name}`);
const getArg = (name, fallback = null) => {
  const found = args.find((a) => a.startsWith(`--${name}=`));
  return found ? found.slice(`--${name}=`.length) : fallback;
};

const isDryRun = hasFlag('dry-run');
const isForce = hasFlag('force');
const reqTheme = getArg('theme', 'drafting_paper');

if (!(reqTheme in THEME_PRESETS)) {
  console.error(`[scaffold] Tema tidak dikenal: "${reqTheme}". Pilihan: ${Object.keys(THEME_PRESETS).join(', ')}`);
  process.exit(1);
}

const project = resolveProject(args);
const p = getProjectPaths(project);

if (!fs.existsSync(p.blueprintAuto)) {
  console.error(`[scaffold] Missing .build/blueprint.auto.json untuk ${project}. Jalankan "npm run prep" dulu.`);
  process.exit(1);
}

if (fs.existsSync(p.director) && !isForce && !isDryRun) {
  console.error(`[scaffold] ${project}/director.json sudah ada. Pakai --dry-run untuk preview atau --force untuk menimpa.`);
  process.exit(1);
}

const bpAuto = JSON.parse(fs.readFileSync(p.blueprintAuto, 'utf-8'));
const duration = Number(bpAuto.duration || 30.0);
const subs = Array.isArray(bpAuto.subtitles) ? bpAuto.subtitles : [];
const r2 = (n) => Number(Number(n).toFixed(2));

// Parse detected pauses from timeline.txt if available
const pauses = [];
if (fs.existsSync(p.timeline)) {
  const tl = fs.readFileSync(p.timeline, 'utf-8');
  const re = /^\s*([\d.]+)s\s*->\s*([\d.]+)s\s*\(([\d.]+)s gap\)/gm;
  let m;
  while ((m = re.exec(tl)) !== null) {
    pauses.push({ start: Number(m[1]), end: Number(m[2]), gap: Number(m[3]) });
  }
}

// Pick natural opening hook end from early pause (2.0..6.0s)
const earlyPause = pauses.find((ps) => ps.gap >= 0.35 && ps.end >= 2.0 && ps.end <= 6.0);
const hookEnd = r2(earlyPause ? earlyPause.end : Math.min(3.5, duration * 0.08));
const diveDur = 0.55;
const diveEnd = r2(Math.min(duration - 2.0, hookEnd + diveDur));
const loopClose = r2(Math.max(diveEnd + 1.0, duration - 1.8));

// Merge adjacent ASKER subtitle chunks into clean non-overlapping peek_in segments
const askerRaw = subs.filter((c) => String(c.speaker || '').toLowerCase() === 'asker');
const askerSegs = [];
for (const ch of askerRaw) {
  const s = Math.max(0, Number(ch.start) - 0.08);
  const e = Math.min(duration - 0.15, Number(ch.end) + 0.08);
  if (e <= s + 0.25) continue;
  const prev = askerSegs[askerSegs.length - 1];
  if (prev && s <= prev.end + 0.85) {
    prev.end = r2(Math.max(prev.end, e));
  } else {
    askerSegs.push({
      start: r2(s),
      end: r2(e),
      mode: 'peek_in',
      corner: 'top_right',
      pose: 'confused'
    });
  }
}
// Clamp against overlap after rounding
for (let i = 1; i < askerSegs.length; i++) {
  if (askerSegs[i].start < askerSegs[i - 1].end) {
    askerSegs[i].start = r2(askerSegs[i - 1].end + 0.05);
  }
}

// Pick largest pause in the second half for a starter silenceDrop before climax
const latePauses = pauses.filter((ps) => ps.gap >= 0.45 && ps.start >= duration * 0.45 && ps.end < duration - 2.0);
latePauses.sort((a, b) => b.gap - a.gap);
const silenceDrops = latePauses.length > 0
  ? [{ start: r2(latePauses[0].start), end: r2(latePauses[0].end), floorDb: -38 }]
  : [];

const climaxStart = silenceDrops.length > 0 ? silenceDrops[0].end : r2(duration * 0.72);
const speedPreset = duration > 59.0 ? 'shorts' : 'none';
const topicTitle = project.replace(/^\d+-/, '').replace(/[-_]+/g, ' ').toUpperCase();
const gridAuditTimes = Array.from({ length: 9 }, (_, i) =>
  r2(0.25 + (duration - 0.5) * (i / 8))
);

const themePreset = THEME_PRESETS[reqTheme];
const draft = {
  hookBeat: {
    enabled: true,
    start: 0.0,
    end: hookEnd,
    headline: `${topicTitle} — HOW?`,
    accentWords: ['HOW'],
    mode: 'in_media_res_failure'
  },
  hookSfx: {
    enabled: true,
    time: 0.0,
    type: 'heavy_clunk',
    durationSec: 0.42,
    gain: 0.85
  },
  audioTheme: 'workshop_perc',
  audioStates: [
    { start: 0.0, end: hookEnd, state: 'fault' },
    { start: hookEnd, end: climaxStart, state: 'neutral' },
    { start: climaxStart, end: duration, state: 'solved' }
  ],
  silenceDrops,
  ending: {
    mode: 'seamless_loop',
    loopMatchPose: true,
    loopPhaseCycles: 6,
    loopCloseStartSec: loopClose,
    loopTailFoldSec: 0.08
  },
  postProcess: {
    speedPreset
  },
  theme: reqTheme,
  staging: {
    enabled: true,
    preset: 'auto',
    props: true
  },
  background: {
    style: themePreset.background.style,
    frame: true
  },
  systems: {
    energy: 'Primary Input',
    transmission: 'Moving Mechanism',
    control: 'Trigger / Regulation',
    accent: 'Critical Point'
  },
  masterClock: [
    { t: 0.0, speed: 1.0 },
    { t: hookEnd, speed: 0.6 },
    { t: climaxStart, speed: 1.0 },
    { t: duration, speed: 1.0 }
  ],
  cameraKeys: [
    { t: 0.0, pos: [0.0, 2.5, 11.5], target: [0.0, 2.0, 0.0], ease: 'punch_in' },
    { t: diveEnd, pos: [1.4, 2.8, 9.2], target: [0.0, 2.2, 0.0], ease: 'smooth' },
    { t: loopClose, pos: [0.0, 2.5, 11.5], target: [0.0, 2.0, 0.0], ease: 'smooth' },
    { t: duration, pos: [0.0, 2.5, 11.5], target: [0.0, 2.0, 0.0] }
  ],
  cameraShakes: [
    { t: 0.0, duration: 0.28, intensity: 0.07, freq: 38 },
    { t: climaxStart, duration: 0.34, intensity: 0.08, freq: 40 }
  ],
  sectionCuts: [
    {
      start: hookEnd,
      end: loopClose,
      rampSec: 0.55,
      mode: 'plane',
      normal: [0, 0, 1],
      offsetOpen: 0.05,
      offsetClosed: 3.5
    }
  ],
  dyeEvents: [
    {
      system: 'transmission',
      origin: [0.0, 2.0, 0.0],
      start: r2(diveEnd + 0.3),
      duration: 1.2,
      maxRadius: 8.0,
      end: loopClose
    }
  ],
  characters: {
    askerId: 'asker_base',
    leo: [
      {
        start: 0.0,
        end: hookEnd,
        mode: 'normal',
        anchor: 'floor_left',
        pose: 'explaining',
        eye: 'neutral',
        facing: 'right',
        worldHeight: 1.75
      },
      {
        start: hookEnd,
        end: diveEnd,
        mode: 'dive_in',
        fromAnchor: 'floor_left',
        toAnchor: 'cutaway_rim',
        pose: 'hop',
        eye: 'wide',
        facing: 'right',
        hopArcHeight: 0.9,
        fromWorldHeight: 1.75,
        toScreenHeightPct: 0.18
      },
      {
        start: diveEnd,
        end: loopClose,
        mode: 'miniature',
        anchor: 'cutaway_rim',
        pose: 'pointing',
        eye: 'neutral',
        facing: 'right',
        screenHeightPct: 0.18
      },
      {
        start: loopClose,
        end: duration,
        mode: 'normal',
        anchor: 'floor_left',
        pose: 'nerdy_hype',
        eye: 'neutral',
        facing: 'right',
        worldHeight: 1.75
      }
    ],
    asker: askerSegs
  },
  figHeaders: [
    { start: hookEnd, end: loopClose, text: `FIG. 1 · INSIDE THE ${topicTitle}` }
  ],
  labels: [],
  gauges: [],
  titleBlock: {
    title: topicTitle,
    subtitle: 'HOW IT WORKS INSIDE',
    rows: []
  },
  emphasisWords: [],
  sfx: [
    { t: hookEnd, type: 'cut_swish', durationSec: 0.44, gain: 0.72 },
    { t: r2(hookEnd + 0.14), type: 'pop_shrink', durationSec: 0.32, pan: -0.2, gain: 0.76 },
    { t: climaxStart, type: 'solved_chime', durationSec: 0.85, gain: 0.8 }
  ],
  gridAuditTimes
};

console.log(`[scaffold] Proyek      : ${project}`);
console.log(`[scaffold] Durasi      : ${duration.toFixed(2)}s -> speedPreset="${speedPreset}"`);
console.log(`[scaffold] Theme       : ${reqTheme} (${themePreset.background.style})`);
console.log(`[scaffold] Hook end    : ${hookEnd.toFixed(2)}s | Dive end: ${diveEnd.toFixed(2)}s | Loop close: ${loopClose.toFixed(2)}s`);
console.log(`[scaffold] Asker cues  : ${askerSegs.length} segmen peek_in otomatis (${askerSegs.map((s) => `${s.start}-${s.end}s`).join(', ') || 'none'})`);
console.log(`[scaffold] SilenceDrop : ${silenceDrops.length ? `${silenceDrops[0].start}-${silenceDrops[0].end}s` : 'none'}`);
console.log(`[scaffold] gridAudit   : ${JSON.stringify(gridAuditTimes)}`);

if (isDryRun) {
  console.log('\n[scaffold] DRY-RUN selesai — tidak ada file yang ditulis.');
} else {
  fs.writeFileSync(p.director, JSON.stringify(draft, null, 2) + '\n', 'utf-8');
  console.log(`\n[scaffold] OK -> ${path.relative(process.cwd(), p.director)}`);
}
