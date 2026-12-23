// scripts/render_clip.mjs
// GPU-accelerated Three.js PBR Cinematic Clip Renderer -> projects/<SLUG>/clips/<id>.mp4
// Usage:
//   node scripts/render_clip.mjs --project=07-elevator-safety-brake
//   node scripts/render_clip.mjs --project=07-elevator-safety-brake --clip=hook_cable_snap

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { ROOT, resolveProject } from './resolve_project.mjs';
import { startStaticServer } from './clip_cache.mjs';

const args = process.argv.slice(2);
const getArg = (name, fallback = null) => {
  const found = args.find((a) => a.startsWith(`--${name}=`));
  return found ? found.slice(`--${name}=`.length) : fallback;
};

const project = resolveProject(args);
const onlyClip = getArg('clip', null);
const projDir = path.join(ROOT, 'projects', project);
const clipsJsPath = path.join(projDir, 'clips.js');
const outClipsDir = path.join(projDir, 'clips');

if (!fs.existsSync(clipsJsPath)) {
  console.error(`[render_clip] Missing clips.js: ${clipsJsPath}`);
  process.exit(1);
}
fs.mkdirSync(outClipsDir, { recursive: true });

// Discover clip IDs and dimensions from clips.js export metadata
const mod = await import(pathToFileURL(clipsJsPath).href);
const dummyDefs = mod.createClips({ THREE: null, pbr: null, metadataOnly: true });
const clipEntries = Object.entries(dummyDefs).filter(([id]) => !onlyClip || id === onlyClip);

if (clipEntries.length === 0) {
  console.error(`[render_clip] No matching clips found in ${clipsJsPath}`);
  process.exit(1);
}

async function run() {
  const { server, port } = await startStaticServer(ROOT, { defaultFile: null });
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

  try {
    for (const [clipId, meta] of clipEntries) {
      const width = meta.width || 960;
      const height = meta.height || 540;
      const fps = meta.fps || 24;
      const duration = meta.duration || 5.0;
      const totalFrames = Math.max(1, Math.round(duration * fps));
      const outFile = path.join(outClipsDir, meta.fileName || `${clipId}.mp4`);

      console.log(`[render_clip] Rendering "${clipId}" (${width}x${height} @ ${fps}fps, ${totalFrames} frames) -> ${path.relative(ROOT, outFile)}`);

      const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: 1
      });
      const page = await context.newPage();

      const errors = [];
      page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`CONSOLE_ERROR: ${msg.text()}`);
      });

      const url = `http://127.0.0.1:${port}/engine/clipStage.html?project=${encodeURIComponent(project)}&clip=${encodeURIComponent(clipId)}`;
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.__CLIP_READY__ === true || Boolean(window.__CLIP_ERROR__), { timeout: 30000 });

      const initErr = await page.evaluate(() => window.__CLIP_ERROR__ || null);
      if (initErr) throw new Error(`Clip "${clipId}" init failed: ${initErr}`);

      const cdp = await context.newCDPSession(page);
      const ff = spawn(
        'ffmpeg',
        [
          '-y', '-hide_banner', '-loglevel', 'error',
          '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', '-',
          '-c:v', 'libx264', '-preset', 'medium', '-crf', '16',
          '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
          outFile
        ],
        { stdio: ['pipe', 'ignore', 'pipe'] }
      );

      let ffErr = '';
      ff.stderr.on('data', (d) => { ffErr += d.toString(); });

      const t0 = Date.now();
      for (let f = 0; f < totalFrames; f++) {
        const t = f / fps;
        await page.evaluate(({ timeSec, frameIdx }) => {
          window.renderClipFrame(timeSec, frameIdx);
        }, { timeSec: t, frameIdx: f });

        const cap = await cdp.send('Page.captureScreenshot', {
          format: 'jpeg',
          quality: 96,
          fromSurface: true
        });
        const buf = Buffer.from(cap.data, 'base64');
        if (!ff.stdin.write(buf)) {
          await new Promise((r) => ff.stdin.once('drain', r));
        }

        if (f % fps === 0 || f === totalFrames - 1) {
          const pct = (((f + 1) / totalFrames) * 100).toFixed(0);
          const el = ((Date.now() - t0) / 1000).toFixed(1);
          process.stdout.write(`\r  [${clipId}] Frame ${f + 1}/${totalFrames} (${pct}%) | ${el}s`);
        }
      }
      process.stdout.write('\n');
      ff.stdin.end();
      const exitCode = await new Promise((r) => ff.on('close', r));
      await context.close();

      if (errors.length > 0) console.warn(`[render_clip] Browser warnings for "${clipId}":\n` + errors.join('\n'));
      if (exitCode !== 0) throw new Error(`FFmpeg failed for "${clipId}": ${ffErr}`);

      console.log(`  OK: ${outFile} (${(fs.statSync(outFile).size / 1024 / 1024).toFixed(2)} MB)`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error('[render_clip] Fatal:', err);
  process.exit(1);
});
