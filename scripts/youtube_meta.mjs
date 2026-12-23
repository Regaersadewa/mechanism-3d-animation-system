// scripts/youtube_meta.mjs
// Generates ready-to-paste YouTube Studio metadata (projects/<SLUG>/youtube-metadata.txt),
// checks BGM vs song-credit.txt/song_credit.txt mismatches (Unicode-safe),
// and optionally syncs subtitles (.srt) to match the rendered/sped-up MP4.
//
// Usage:
//   npm run yt-meta -- --project=04-torque-wrench-click
//   npm run yt-meta -- 04-torque-wrench-click --sync-srt --force
//   npm run yt-meta -- --all

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import {
  ROOT,
  PROJECTS_DIR,
  listProjects,
  isSandboxProject,
  resolveProject,
  getProjectPaths
} from './resolve_project.mjs';
import {
  probeMediaDuration,
  resolveSpeedConfig,
  syncProjectSubtitlesForVideo
} from './speedup.mjs';

const CREDIT_STOPWORDS = new Set([
  'song', 'music', 'provided', 'ncs', 'release', 'nocopyrightsounds',
  'instrumental', 'official', 'original', 'mix', 'remix', 'edit',
  'version', 'audio', 'video', 'free', 'download', 'stream', 'feat',
  'ft', 'and', 'the', 'for', 'with', 'from', 'http', 'https', 'com'
]);

const BGM_AUTO_NAMES = [
  'bgm.wav', 'bgm.mp3', 'bgm.m4a', 'bgm.flac', 'bgm.ogg',
  'custom_bgm.wav', 'custom_bgm.mp3', 'custom_bgm.m4a', 'custom_bgm.flac', 'custom_bgm.ogg'
];

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function hasNonEmptyFile(filePath) {
  try {
    return Boolean(filePath) && fs.existsSync(filePath) && fs.statSync(filePath).size > 0;
  } catch {
    return false;
  }
}

function tokenizeUnicode(text) {
  const matches = String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return Array.from(
    new Set(matches.filter((tok) => tok.length >= 3 && !CREDIT_STOPWORDS.has(tok)))
  );
}

function formatSecShort(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

function slugToTitle(slug) {
  const clean = String(slug || '').replace(/^\d+-/, '');
  return clean
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function toHashtag(str) {
  const clean = String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
  return clean ? `#${clean}` : '';
}

function titleCaseSentence(str) {
  const s = String(str || '').trim();
  if (!s) return '';
  return s
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/(^|[\s\-–—(\["])([a-z])/g, (_, pre, ch) => pre + ch.toUpperCase())
    .replace(/(^|\s)(A|An|And|As|At|But|By|For|In|Of|On|Or|The|To|With)(?=\s|$)/g, (m, pre, word, off) =>
      off === 0 ? m : pre + word.toLowerCase()
    );
}

function withIndefArticle(phrase) {
  const s = String(phrase || '').trim();
  if (!s) return s;
  const useAn = /^[aeiou]/i.test(s) && !/^(uni|use|eur|one|ubiq)/i.test(s);
  return `${useAn ? 'an' : 'a'} ${s}`;
}

function parseScriptLines(scriptText) {
  const lines = String(scriptText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  const spoken = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^={2,}/.test(line)) continue;
    if (/^\[[^\]]+\]$/.test(line)) continue;
    const cleaned = line
      .replace(/<[^>]+>/g, ' ')
      .replace(/\[pause\s+[\d.]+\s*s?\]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned) spoken.push(cleaned);
  }
  return spoken;
}

export function findSongCreditFile(projDir) {
  const p = getProjectPaths(projDir);
  const full = p.findSongCredit();
  if (full) {
    const text = fs.readFileSync(full, 'utf-8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    return { path: full, name: path.relative(p.dir, full).replace(/\\/g, '/'), text };
  }
  return null;
}

export function findProjectBgmFile(projDir, bp = null) {
  const p = getProjectPaths(projDir);
  const rawBgm = bp?.bgm;
  const explicitFile = typeof rawBgm === 'string' ? rawBgm : rawBgm?.file;
  const bgmMode = typeof rawBgm === 'object' ? String(rawBgm?.mode || 'auto').toLowerCase() : 'auto';
  if (bgmMode === 'procedural') return null;

  if (explicitFile) {
    const candidates = [
      path.isAbsolute(explicitFile) ? explicitFile : null,
      path.join(p.inputDir, explicitFile),
      path.join(p.dir, explicitFile),
      path.join(p.dir, 'assets', explicitFile),
      path.join(p.dir, 'assets', 'bgm', explicitFile),
      path.join(ROOT, 'assets', 'bgm', explicitFile),
      path.join(ROOT, explicitFile)
    ].filter(Boolean);
    const found = candidates.find((cand) => hasNonEmptyFile(cand));
    if (found) return found;
  }

  for (const name of BGM_AUTO_NAMES) {
    for (const dir of p.inputSearchDirs) {
      const cand = path.join(dir, name);
      if (hasNonEmptyFile(cand)) return cand;
    }
    const p2 = path.join(p.dir, 'assets', 'bgm', name);
    if (hasNonEmptyFile(p2)) return p2;
  }
  return null;
}

export function probeBgmMetadata(bgmPath) {
  if (!bgmPath || !fs.existsSync(bgmPath)) return null;
  const res = spawnSync(
    'ffprobe',
    ['-v', 'quiet', '-print_format', 'json', '-show_format', bgmPath],
    { encoding: 'utf-8' }
  );
  if (res.status !== 0 || !res.stdout) return null;

  try {
    const parsed = JSON.parse(res.stdout);
    const tags = parsed?.format?.tags || {};
    const lowerTags = {};
    for (const [k, v] of Object.entries(tags)) {
      lowerTags[k.toLowerCase()] = String(v ?? '').trim();
    }
    const title = lowerTags.title || '';
    const artist = lowerTags.artist || '';
    const comment = lowerTags['comment-eng'] || lowerTags.comment || '';
    let suggestedCredit = '';
    if (comment && (/song\s*:/i.test(comment) || /music provided by/i.test(comment))) {
      suggestedCredit = comment.replace(/\r\n/g, '\n').trim();
    } else if (artist && title) {
      suggestedCredit = title.toLowerCase().includes(artist.toLowerCase())
        ? `Song: ${title}`
        : `Song: ${artist} - ${title}`;
    } else if (title) {
      suggestedCredit = `Song: ${title}`;
    }
    return { title, artist, comment, suggestedCredit };
  } catch {
    return null;
  }
}

export function checkBgmCreditMismatch(projDir, bp = null) {
  const bgmFile = findProjectBgmFile(projDir, bp);
  if (!bgmFile) {
    return { ok: true, bgmFile: null, creditPath: null };
  }

  const credit = findSongCreditFile(projDir);
  const bgmMeta = probeBgmMetadata(bgmFile);
  const suggestedCredit = bgmMeta?.suggestedCredit || '';
  const bgmName = path.basename(bgmFile);

  if (!credit || !credit.text) {
    const hint = suggestedCredit ? ` Saran ID3: "${suggestedCredit.split('\n')[0]}"` : '';
    return {
      ok: false,
      severity: 'warn',
      reason: 'missing_credit',
      bgmFile,
      creditPath: credit?.path || null,
      suggestedCredit,
      message: `BGM "${bgmName}" ditemukan tetapi input/song-credit.txt kosong/belum ada (risiko klaim copyright).${hint}`
    };
  }

  if (bgmMeta && (bgmMeta.title || bgmMeta.artist)) {
    const refTokens = tokenizeUnicode(`${bgmMeta.title} ${bgmMeta.artist}`);
    if (refTokens.length > 0) {
      const creditTokens = new Set(tokenizeUnicode(credit.text));
      const overlap = refTokens.filter((tok) => creditTokens.has(tok));
      if (overlap.length === 0) {
        const expectedLabel = bgmMeta.title || `${bgmMeta.artist}`.trim();
        return {
          ok: false,
          severity: 'warn',
          reason: 'mismatch',
          bgmFile,
          bgmTitle: expectedLabel,
          creditPath: credit.path,
          suggestedCredit,
          message:
            `BGM credit MISMATCH: ${credit.name} tidak cocok dengan metadata "${bgmName}" ` +
            `(ID3: "${expectedLabel}"). Perbaiki sebelum upload agar terhindar dari klaim copyright!`
        };
      }
    }
  }

  return { ok: true, bgmFile, creditPath: credit.path, bgmMeta, credit };
}

function findBestRenderMp4(projDir, slug, bp = null) {
  const outDir = path.join(projDir, 'out');
  if (!fs.existsSync(outDir)) return null;

  const files = fs
    .readdirSync(outDir)
    .filter((f) => f.toLowerCase().endsWith('.mp4') && !f.toLowerCase().includes('_preview'));
  if (files.length === 0) return null;

  const candidates = files.map((name) => {
    const full = path.join(outDir, name);
    const stat = fs.statSync(full);
    const isVariant = /_(shorts|snappy|reels|fast|turbo|\d+(?:\.\d+)?x|\d+s)\.mp4$/i.test(name);
    const isExactSlug = name.toLowerCase() === `${slug.toLowerCase()}.mp4`;
    return { name, full, mtimeMs: stat.mtimeMs, isVariant, isExactSlug };
  });

  // Prefer explicit speed preset match if director.json specifies one
  const preset = bp?.postProcess?.speedPreset;
  if (preset && preset !== 'none') {
    const presetTag = String(preset).toLowerCase();
    const match = candidates.find((c) => c.name.toLowerCase().endsWith(`_${presetTag}.mp4`));
    if (match) return match.full;
  }

  // Otherwise prefer newest speed-variant MP4 under 60s, then newest MP4 overall
  candidates.sort((a, b) => {
    if (a.isVariant !== b.isVariant) return a.isVariant ? -1 : 1;
    return b.mtimeMs - a.mtimeMs;
  });
  return candidates[0].full;
}

function pickTitleCandidates({ slug, topicTitle, director }) {
  const titles = [];
  const add = (t) => {
    const s = String(t || '').trim().replace(/\s+/g, ' ');
    if (!s) return;
    if (titles.some((x) => x.toLowerCase() === s.toLowerCase())) return;
    titles.push(s.length > 60 ? s.slice(0, 57).trimEnd() + '...' : s);
  };

  const headline = director?.hookBeat?.headline;
  if (headline) {
    add(titleCaseSentence(headline.replace(/[—–]+/g, '-')));
  }
  const tbTitle = director?.titleBlock?.title;
  if (tbTitle) {
    const tcTitle = titleCaseSentence(tbTitle);
    add(`How ${withIndefArticle(tcTitle)} Actually Works`);
    add(`Inside ${withIndefArticle(tcTitle)}`);
  }
  add(`How ${topicTitle} Works`);
  add(`Inside ${topicTitle} (3D Cutaway)`);

  return titles.slice(0, 3);
}

function buildDescription({ topicTitle, scriptLines, director, bgmFile, creditCheck }) {
  const hookLine = scriptLines[0] || `Ever wondered how ${withIndefArticle(topicTitle.toLowerCase())} works inside?`;
  const systemsObj = director?.systems || {};
  const sysParts = Object.values(systemsObj).filter(Boolean).slice(0, 4);

  const summaryParts = [hookLine];
  if (sysParts.length > 0) {
    summaryParts.push(
      `This 3D cutaway breaks down the ${topicTitle.toLowerCase()} mechanism step by step: ${sysParts.join(', ')}.`
    );
  } else if (scriptLines.length > 2) {
    summaryParts.push(
      `Here's a quick 3D mechanical cutaway explaining the ${topicTitle.toLowerCase()} from the inside out.`
    );
  }

  let musicBlock = '';
  if (!bgmFile) {
    musicBlock = `Music:\nProcedural score & SFX (no external BGM attribution required).`;
  } else if (creditCheck.ok && creditCheck.credit?.text) {
    musicBlock = `Music:\n${creditCheck.credit.text}`;
  } else if (creditCheck.suggestedCredit) {
    musicBlock = `Music (VERIFY & UPDATE input/song-credit.txt):\n${creditCheck.suggestedCredit}`;
  } else {
    musicBlock = `Music:\n[TODO: Isi input/song-credit.txt sebelum upload ke YouTube]`;
  }

  const slugTag = toHashtag(topicTitle);
  const hashSet = ['#shorts', '#engineering', '#howitworks', '#mechanicalengineering'];
  if (slugTag && !hashSet.includes(slugTag)) hashSet.push(slugTag);

  return `${summaryParts.join(' ')}\n\n${musicBlock}\n\n${hashSet.slice(0, 5).join(' ')}`;
}

function buildTags({ topicTitle, director }) {
  const raw = [];
  const push = (val) => {
    const s = String(val || '').trim().toLowerCase();
    if (!s || s.length < 2) return;
    if (!raw.includes(s)) raw.push(s);
  };

  push(topicTitle);
  push(`how ${topicTitle} works`);
  push(`${topicTitle} explained`);
  push(`${topicTitle} animation`);
  for (const val of Object.values(director?.systems || {})) push(val);
  for (const lbl of director?.labels || []) push(lbl?.title);
  for (const ew of director?.emphasisWords || []) push(ew);
  push('mechanical engineering');
  push('3d cutaway');
  push('how it works');
  push('engineering animation');
  push('shorts');

  const out = [];
  let len = 0;
  for (const tag of raw) {
    const nextLen = len === 0 ? tag.length : len + 2 + tag.length;
    if (nextLen > 480) break;
    out.push(tag);
    len = nextLen;
  }
  return out.join(', ');
}

function buildThumbnailTimes({ director, speed = 1.0, outDur = null }) {
  const effSpeed = Number.isFinite(speed) && speed > 0 ? speed : 1.0;
  const hookEnd = director?.hookBeat?.enabled ? Number(director.hookBeat.end ?? 3.0) : 2.5;
  const recs = [];

  if (director?.hookBeat?.enabled) {
    const hs = Number(director.hookBeat.start ?? 0);
    const he = Number(director.hookBeat.end ?? 3.0);
    const hookT = Math.min(he, hs + Math.max(0.4, (he - hs) * 0.5)) / effSpeed;
    recs.push(`${formatSecShort(hookT)} (Hook headline: "${director.hookBeat.headline || 'Opening Hook'}")`);
  } else {
    recs.push(`0:01.0 (Opening visual hook)`);
  }

  let climaxT = null;
  if (Array.isArray(director?.cameraShakes) && director.cameraShakes.length > 0) {
    const postHookShakes = director.cameraShakes.filter((s) => {
      const st = Number(s?.t);
      return Number.isFinite(st) && st > hookEnd + 0.5 && (!outDur || st / effSpeed < outDur - 0.8);
    });
    if (postHookShakes.length > 0) {
      const strongest = postHookShakes.sort(
        (a, b) => (Number(b.intensity) || 0) - (Number(a.intensity) || 0)
      )[0];
      climaxT = Number(strongest.t) / effSpeed;
    }
  }
  if (climaxT === null && Array.isArray(director?.masterClock)) {
    const slowBeat = director.masterClock.find(
      (k) => Number(k.speed) < 0.7 && Number(k.t) > hookEnd + 1.0
    );
    if (slowBeat) climaxT = (Number(slowBeat.t) + 0.6) / effSpeed;
  }

  if (climaxT !== null && (!outDur || climaxT < outDur - 0.5)) {
    recs.push(`${formatSecShort(climaxT)} (Climax cutaway action frame)`);
  }

  return recs;
}

export function generateYoutubeMetadata(
  projDir,
  { force = false, syncSrt = false, quiet = false } = {}
) {
  const p = getProjectPaths(projDir);
  const slug = path.basename(p.dir);
  const outMetaPath = p.youtubeMetaWrite;

  const director = readJsonSafe(p.director);
  const blueprint = readJsonSafe(p.blueprint) || readJsonSafe(p.blueprintAuto);
  const mergedCfg = blueprint || director || {};

  const targetMp4 = findBestRenderMp4(p.dir, slug, mergedCfg);
  let syncedSrtPath = null;
  let outDur = null;
  let effSpeed = 1.0;

  if (targetMp4) {
    outDur = probeMediaDuration(targetMp4);
    const bpDur = Number(mergedCfg.duration);
    if (Number.isFinite(bpDur) && bpDur > 0 && Number.isFinite(outDur) && outDur > 0) {
      effSpeed = bpDur / outDur;
    }
    if (syncSrt) {
      const synced = syncProjectSubtitlesForVideo(projDir, targetMp4, {
        speed: effSpeed,
        maxDurationSec: outDur,
        updateDefaultSrt: true
      });
      syncedSrtPath = synced?.srtPath || null;
      if (syncedSrtPath && !quiet) {
        console.log(`[yt-meta] Synced SRT -> ${path.relative(ROOT, syncedSrtPath)}`);
      }
    } else {
      const candidateSrt = path.join(
        path.dirname(targetMp4),
        `${path.parse(targetMp4).name}.srt`
      );
      if (fs.existsSync(candidateSrt)) syncedSrtPath = candidateSrt;
    }
  } else {
    const pp = mergedCfg.postProcess || {};
    const bpDur = Number(mergedCfg.duration);
    if (Number.isFinite(bpDur) && bpDur > 0) {
      try {
        const cfg = resolveSpeedConfig({
          preset: pp.speedPreset,
          speed: pp.speed,
          targetSec: pp.targetSec,
          durationSec: bpDur
        });
        if (cfg) {
          effSpeed = cfg.speed;
          outDur = bpDur / cfg.speed;
        }
      } catch {}
    }
  }

  const creditCheck = checkBgmCreditMismatch(projDir, mergedCfg);
  if (!creditCheck.ok) {
    console.warn(`[yt-meta] [WARN] ${slug}: ${creditCheck.message}`);
  }

  const readMetaPath = p.youtubeMeta;
  if (fs.existsSync(readMetaPath) && !force) {
    const existing = fs.readFileSync(readMetaPath, 'utf-8');
    if (!existing.includes('# STATUS: AUTO-DRAFT')) {
      if (!quiet) {
        console.log(
          `[yt-meta] [SKIP] ${path.relative(PROJECTS_DIR, readMetaPath).replace(/\\/g, '/')} (bukan AUTO-DRAFT; pakai --force untuk menimpa)`
        );
      }
      return { skipped: true, path: readMetaPath, creditCheck, syncedSrtPath };
    }
  }

  const scriptPath = p.script;
  const scriptText = fs.existsSync(scriptPath) ? fs.readFileSync(scriptPath, 'utf-8') : '';
  const scriptLines = parseScriptLines(scriptText);
  const topicTitle = slugToTitle(slug);

  const titles = pickTitleCandidates({ slug, topicTitle, director: mergedCfg });
  const description = buildDescription({
    topicTitle,
    scriptLines,
    director: mergedCfg,
    bgmFile: creditCheck.bgmFile,
    creditCheck
  });
  const tags = buildTags({ topicTitle, director: mergedCfg });
  const thumbTimes = buildThumbnailTimes({ director: mergedCfg, speed: effSpeed, outDur });

  const mp4Label = targetMp4
    ? `out/${path.basename(targetMp4)} (${outDur ? outDur.toFixed(2) + 's' : '?'}${
        Math.abs(effSpeed - 1.0) >= 0.005 ? ` @ ${effSpeed.toFixed(3)}x` : ' @ 1.00x'
      })`
    : '(Belum dirender — jalankan render-one dulu)';

  const srtLabel = syncedSrtPath
    ? `out/${path.basename(syncedSrtPath)} (opsional — burn-in subtitle sudah ada di video)`
    : '(Belum ada — otomatis dibuat saat render / speedup / --sync-srt)';

  const creditStatusLine = !creditCheck.bgmFile
    ? 'OK — Procedural score/SFX (tidak butuh kredit eksternal)'
    : creditCheck.ok
    ? `OK — Terverifikasi cocok dengan ${path.basename(creditCheck.bgmFile)}`
    : `PERINGATAN — ${creditCheck.message}`;

  const pinnedComment =
    `Did you already know how ${withIndefArticle(topicTitle.toLowerCase())} works inside? ` +
    `What mechanism should we slice open next?`;

  const shortsWarn =
    outDur && outDur > 60.0
      ? `\n[WARN] Durasi ${outDur.toFixed(2)}s > 60s! Gunakan preset "shorts" agar masuk batas YouTube Shorts.`
      : '';

  const content = [
    `# STATUS: AUTO-DRAFT`,
    `# PROJECT: ${slug}`,
    `# NOTE: Ubah "# STATUS: AUTO-DRAFT" menjadi "# STATUS: READY" setelah diedit manual agar tidak tertimpa otomatis.`,
    ``,
    `=== UPLOAD FILE & CHECK ===`,
    `Video File    : ${mp4Label}${shortsWarn}`,
    `Subtitle File : ${srtLabel}`,
    `Music Credit  : ${creditStatusLine}`,
    ``,
    `=== TITLE OPTIONS (<= 60 chars, pilih salah satu) ===`,
    ...titles.map((t, idx) => `${idx + 1}. ${t}`),
    ``,
    `=== DESCRIPTION (siap copy-paste) ===`,
    description,
    ``,
    `=== TAGS (YouTube Studio > Show more > Tags) ===`,
    tags,
    ``,
    `=== PINNED COMMENT ===`,
    pinnedComment,
    ``,
    `=== SHORTS COVER / THUMBNAIL FRAME ===`,
    ...thumbTimes.map((r) => `- ${r}`),
    ``,
    `=== YOUTUBE STUDIO SETTINGS CHECKLIST ===`,
    `- Audience              : No, it's not made for kids`,
    `- Category              : Science & Technology (atau Education)`,
    `- Video Language        : English (United States)`,
    `- Altered / Synthetic   : No (stylized 3D educational cutaway animation)`,
    `- Playlist              : Masukkan ke playlist seri mekanisme`,
    `- Related Video         : Tautkan episode mekanisme lain bila sudah tayang`,
    `- Safe-Zone Check       : Upload sebagai Unlisted dulu dan cek di HP agar label sisi kanan tidak tertutup tombol UI`,
    ``
  ].join('\n');

  fs.mkdirSync(path.dirname(outMetaPath), { recursive: true });
  fs.writeFileSync(outMetaPath, content, 'utf-8');
  if (!quiet) {
    console.log(`[yt-meta] OK -> ${path.relative(ROOT, outMetaPath)}`);
  }
  return { skipped: false, path: outMetaPath, creditCheck, syncedSrtPath };
}

const isMain =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  const args = process.argv.slice(2);
  const hasFlag = (name) => args.includes(`--${name}`);
  const runAll = hasFlag('all');
  const force = hasFlag('force');
  const syncSrt = hasFlag('sync-srt');

  if (runAll) {
    const projs = listProjects().filter((slug) => !isSandboxProject(slug));
    console.log(`[yt-meta] Memproses ${projs.length} proyek...`);
    for (const slug of projs) {
      generateYoutubeMetadata(path.join(PROJECTS_DIR, slug), { force, syncSrt });
    }
    process.exit(0);
  }

  const project = resolveProject(args);
  const projDir = path.join(PROJECTS_DIR, project);
  generateYoutubeMetadata(projDir, { force, syncSrt });
}
