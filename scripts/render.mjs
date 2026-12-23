// scripts/render.mjs
// GPU-first CDP Playwright + FFmpeg NVENC/H.264 9:16 (1080x1920) 24 fps renderer
// Usage:
//   npm run render -- --project=00-sandbox-test
//   npm run render -- --project=00-sandbox-test --fast
//   npm run render -- --project=00-sandbox-test --png --no-subtitles

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { ROOT, resolveProject, ensureBlueprintCompiled, getProjectPaths } from './resolve_project.mjs';
import { prepareRealClipCaches, startStaticServer } from './clip_cache.mjs';
import { resolveSpeedConfig, buildAtempoChain, probeEncoder, syncProjectSubtitlesForVideo } from './speedup.mjs';
import { generateYoutubeMetadata } from './youtube_meta.mjs';

const args = process.argv.slice(2);
const getArg = (name, fallback = null) => {
  const found = args.find((a) => a.startsWith(`--${name}=`));
  return found ? found.slice(`--${name}=`.length) : fallback;
};
const hasFlag = (name) => args.includes(`--${name}`);

const project = resolveProject(args);
if (!ensureBlueprintCompiled(project)) process.exit(1);
const isFast = hasFlag('fast') || hasFlag('preview');
const usePng = hasFlag('png');
const useHq = hasFlag('hq');
const noSubtitles = hasFlag('no-subtitles');
const forceCpu = hasFlag('cpu');
const reqEncoder = getArg('encoder', null);
const noSpeedup = hasFlag('no-speedup');
const cliSpeedPreset = getArg('preset', null);
const cliSpeedVal = getArg('speed', null) ? parseFloat(getArg('speed')) : null;
const cliTargetSec = getArg('target-sec', null) ? parseFloat(getArg('target-sec')) : null;
const cliReplace = hasFlag('replace');

const p = getProjectPaths(project);
const projDir = p.dir;
const bpPath = p.blueprint;
const outDir = p.outDir;
fs.mkdirSync(outDir, { recursive: true });

if (!fs.existsSync(bpPath)) {
  console.error(`[render] Missing blueprint.json: ${bpPath}`);
  process.exit(1);
}

const blueprint = JSON.parse(fs.readFileSync(bpPath, 'utf-8'));
const cliFps = getArg('fps', null);
const pp = blueprint.postProcess || {};
const baseFps = parseInt(cliFps || String(blueprint.fps || 24), 10);
const outFps = cliFps
  ? baseFps
  : typeof pp.fps === 'number' && pp.fps > 0
  ? Math.round(pp.fps)
  : baseFps;
const duration = Number(blueprint.duration || 10.0);
const ssScale = parseFloat(getArg('ss', isFast ? '1.0' : String(blueprint.outline?.ssScale ?? 2.0)));

// Resolve selected speed BEFORE rendering so we render ONLY the chosen speed in one single pass
// (no redundant 1.0x default video and no second FFmpeg re-encode pass).
const effPreset = cliSpeedPreset ?? (!cliSpeedVal && !cliTargetSec ? pp.speedPreset ?? null : null);
const effSpeed = cliSpeedVal ?? (typeof pp.speed === 'number' ? pp.speed : null);
const effTargetSec = cliTargetSec ?? (typeof pp.targetSec === 'number' ? pp.targetSec : null);
const effReplace = cliReplace || Boolean(pp.replace);
const speedCfg =
  !noSpeedup && (effPreset || effSpeed || effTargetSec)
    ? resolveSpeedConfig({ preset: effPreset, speed: effSpeed, targetSec: effTargetSec, durationSec: duration })
    : null;
const renderSpeed = speedCfg && Math.abs(speedCfg.speed - 1.0) >= 0.005 ? speedCfg.speed : 1.0;
const isSpedUp = renderSpeed !== 1.0;
const outDuration = duration / renderSpeed;
const totalFrames = Math.max(1, Math.round(outDuration * outFps));
const cliWorkers = getArg('workers', null);
const requestedWorkers = cliWorkers ? parseInt(cliWorkers, 10) : (isFast || totalFrames < 120 ? 1 : 2);
const maxSensibleWorkers = Math.max(1, Math.min(4, Math.floor(totalFrames / 48)));
const workerCount = Math.max(1, Math.min(maxSensibleWorkers, Number.isFinite(requestedWorkers) ? requestedWorkers : 1));

async function run() {
  // 0. Prepare deterministic FFmpeg frame caches for realClips[] if present
  prepareRealClipCaches(ROOT, project, blueprint);

  // 1. Build & master -14.0 LUFS audio first
  console.log(`[render] Mixing audio for ${project}...`);
  const mixRes = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'mix_audio.mjs'), `--project=${project}`], {
    stdio: 'inherit'
  });
  if (mixRes.status !== 0) {
    console.error('[render] Audio mix failed');
    process.exit(1);
  }
  const masterWav = path.join(outDir, 'master.wav');

  // 2. Choose H.264 encoder & target filename for the selected speed only
  const encoder = probeEncoder({ forceCpu, reqEncoder });
  const baseName = `${project}${isFast ? '_preview' : ''}`;
  const outName = isSpedUp && !effReplace ? `${baseName}_${speedCfg.tag}.mp4` : `${baseName}.mp4`;
  const outMp4 = path.join(outDir, outName);
  const speedInfo = isSpedUp
    ? ` | speed=${speedCfg.label} (${duration.toFixed(2)}s -> ${outDuration.toFixed(2)}s, direct single-pass)`
    : ' | speed=1.00x';
  console.log(`[render] Target: 1080x1920 @ ${outFps} fps (${totalFrames} frames) | ss=${ssScale} | encoder=${encoder} | workers=${workerCount}${speedInfo}`);

  const { server, port } = await startStaticServer(ROOT);

  // 3. Launch Playwright Chromium with GPU ANGLE
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--no-sandbox'
    ]
  });

  const vcodecArgs =
    encoder === 'h264_nvenc'
      ? useHq
        ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '18', '-b:v', '0']
        : ['-c:v', 'h264_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', '21', '-b:v', '0', '-maxrate', '8M', '-bufsize', '16M', '-spatial-aq', '1']
      : encoder === 'libx264'
      ? useHq
        ? ['-c:v', 'libx264', '-preset', isFast ? 'veryfast' : 'slow', '-crf', '16']
        : ['-c:v', 'libx264', '-preset', isFast ? 'veryfast' : 'medium', '-crf', '18', '-maxrate', '8M', '-bufsize', '16M']
      : ['-c:v', encoder, '-b:v', useHq ? '12M' : '8M'];

  const audioFilterArgs = isSpedUp ? ['-af', buildAtempoChain(renderSpeed)] : [];
  const qs = `project=${encodeURIComponent(project)}&render=1&ss=${ssScale}${noSubtitles ? '&subtitles=0' : ''}`;
  const errors = [];
  const t0 = Date.now();

  if (workerCount === 1) {
    const context = await browser.newContext({
      viewport: { width: 1080, height: 1920 },
      deviceScaleFactor: 1
    });
    const page = await context.newPage();

    page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`CONSOLE_ERROR: ${msg.text()}`);
    });

    await page.goto(`http://127.0.0.1:${port}/?${qs}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__APP_READY__ === true, { timeout: 30000 });

    const cdp = await context.newCDPSession(page);

    const ffArgs = [
      '-y',
      '-f', 'image2pipe',
      '-framerate', String(outFps),
      '-vcodec', usePng ? 'png' : 'mjpeg',
      '-i', '-',
      '-i', masterWav,
      '-vf', 'setsar=1',
      ...audioFilterArgs,
      '-aspect', '9:16',
      '-pix_fmt', 'yuv420p',
      ...vcodecArgs,
      '-c:a', 'aac',
      '-b:a', '192k',
      '-ar', '48000',
      '-shortest',
      '-movflags', '+faststart',
      outMp4
    ];

    const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
    let ffStderr = '';
    ff.stderr.on('data', (chunk) => {
      ffStderr += chunk.toString();
    });

    for (let f = 0; f < totalFrames; f++) {
      const t = Math.min(duration, (f / outFps) * renderSpeed);
      await page.evaluate(async (timeSec) => {
        if (typeof window.renderAtTimeAsync === 'function') {
          await window.renderAtTimeAsync(timeSec);
        } else {
          window.renderAtTime(timeSec);
        }
      }, t);

      const cap = await cdp.send('Page.captureScreenshot', {
        format: usePng ? 'png' : 'jpeg',
        ...(usePng ? {} : { quality: 95, optimizeForSpeed: true }),
        fromSurface: true
      });

      const buf = Buffer.from(cap.data, 'base64');
      if (!ff.stdin.write(buf)) {
        await new Promise((res) => ff.stdin.once('drain', res));
      }

      if (f % outFps === 0 || f === totalFrames - 1) {
        const pct = (((f + 1) / totalFrames) * 100).toFixed(0);
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        process.stdout.write(`\r[render] Frame ${f + 1}/${totalFrames} (${pct}%) | ${elapsed}s elapsed`);
      }
    }
    process.stdout.write('\n');
    ff.stdin.end();

    const exitCode = await new Promise((res) => ff.on('close', res));
    await browser.close();
    server.close();

    if (errors.length > 0) {
      console.warn('[render] Browser errors:\n' + errors.join('\n'));
    }
    if (exitCode !== 0) {
      console.error('[render] FFmpeg failed:\n', ffStderr);
      process.exit(1);
    }
  } else {
    const chunkDir = path.join(outDir, `.__render_chunks_${Date.now()}`);
    fs.mkdirSync(chunkDir, { recursive: true });
    let completedFrames = 0;
    let lastLogAt = 0;

    try {
      const ranges = [];
      const base = Math.floor(totalFrames / workerCount);
      const rem = totalFrames % workerCount;
      let cursor = 0;
      for (let w = 0; w < workerCount; w++) {
        const count = base + (w < rem ? 1 : 0);
        ranges.push({ w, startF: cursor, endF: cursor + count, chunkPath: path.join(chunkDir, `chunk_${w}.mp4`) });
        cursor += count;
      }

      await Promise.all(
        ranges.map(async ({ w, startF, endF, chunkPath }) => {
          const context = await browser.newContext({
            viewport: { width: 1080, height: 1920 },
            deviceScaleFactor: 1
          });
          const page = await context.newPage();
          page.on('pageerror', (e) => errors.push(`[W${w}] PAGEERROR: ${e.message}`));
          page.on('console', (msg) => {
            if (msg.type() === 'error') errors.push(`[W${w}] CONSOLE_ERROR: ${msg.text()}`);
          });

          await page.goto(`http://127.0.0.1:${port}/?${qs}`, { waitUntil: 'networkidle' });
          await page.waitForFunction(() => window.__APP_READY__ === true, { timeout: 30000 });
          const cdp = await context.newCDPSession(page);

          const chunkArgs = [
            '-y',
            '-f', 'image2pipe',
            '-framerate', String(outFps),
            '-vcodec', usePng ? 'png' : 'mjpeg',
            '-i', '-',
            '-vf', 'setsar=1',
            '-aspect', '9:16',
            '-pix_fmt', 'yuv420p',
            ...vcodecArgs,
            '-an',
            chunkPath
          ];
          const ff = spawn('ffmpeg', chunkArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
          let ffStderr = '';
          ff.stderr.on('data', (chunk) => {
            ffStderr += chunk.toString();
          });

          for (let f = startF; f < endF; f++) {
            const t = Math.min(duration, (f / outFps) * renderSpeed);
            await page.evaluate(async (timeSec) => {
              if (typeof window.renderAtTimeAsync === 'function') {
                await window.renderAtTimeAsync(timeSec);
              } else {
                window.renderAtTime(timeSec);
              }
            }, t);

            const cap = await cdp.send('Page.captureScreenshot', {
              format: usePng ? 'png' : 'jpeg',
              ...(usePng ? {} : { quality: 95, optimizeForSpeed: true }),
              fromSurface: true
            });
            const buf = Buffer.from(cap.data, 'base64');
            if (!ff.stdin.write(buf)) {
              await new Promise((res) => ff.stdin.once('drain', res));
            }
            completedFrames++;
            const now = Date.now();
            if (now - lastLogAt >= 400 || completedFrames === totalFrames) {
              lastLogAt = now;
              const pct = ((completedFrames / totalFrames) * 100).toFixed(0);
              const elapsed = ((now - t0) / 1000).toFixed(1);
              process.stdout.write(`\r[render] Frame ${completedFrames}/${totalFrames} (${pct}%) | ${elapsed}s elapsed | workers=${workerCount}`);
            }
          }

          ff.stdin.end();
          const exitCode = await new Promise((res) => ff.on('close', res));
          await context.close();
          if (exitCode !== 0) {
            throw new Error(`Worker ${w} FFmpeg failed:\n${ffStderr}`);
          }
        })
      );
      process.stdout.write('\n');

      const concatListPath = path.join(chunkDir, 'concat_list.txt');
      const concatBody = ranges
        .map((r) => `file '${path.basename(r.chunkPath).replace(/'/g, "'\\''")}'`)
        .join('\n');
      fs.writeFileSync(concatListPath, concatBody + '\n', 'utf-8');

      const muxArgs = [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'concat', '-safe', '0', '-i', concatListPath,
        '-i', masterWav,
        '-c:v', 'copy',
        ...audioFilterArgs,
        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
        '-shortest', '-movflags', '+faststart',
        outMp4
      ];
      const muxRes = spawnSync('ffmpeg', muxArgs, { encoding: 'utf-8' });
      if (muxRes.status !== 0) {
        throw new Error(`FFmpeg concat mux failed:\n${muxRes.stderr || 'unknown error'}`);
      }
    } finally {
      await browser.close();
      server.close();
      fs.rmSync(chunkDir, { recursive: true, force: true });
    }

    if (errors.length > 0) {
      console.warn('[render] Browser errors:\n' + errors.join('\n'));
    }
  }

  console.log(`OK: Final 9:16 video rendered (${isSpedUp ? speedCfg.label : '1.00x'}) -> ${outMp4}`);
  const synced = syncProjectSubtitlesForVideo(projDir, outMp4, {
    speed: renderSpeed,
    maxDurationSec: outDuration,
    updateDefaultSrt: !isFast
  });
  if (synced?.srtPath) {
    console.log(`OK: Synced subtitles -> ${synced.srtPath}`);
  }
  if (!isFast) {
    try {
      generateYoutubeMetadata(projDir, { force: false, syncSrt: false });
    } catch (metaErr) {
      console.warn(`[render] WARN: Failed to update youtube-metadata.txt: ${metaErr.message}`);
    }
  }
  process.exit(0);
}

run().catch((err) => {
  console.error('[render] Fatal error:', err);
  process.exit(1);
});