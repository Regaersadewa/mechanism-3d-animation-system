// scripts/render.mjs
// GPU-first CDP Playwright + FFmpeg NVENC/H.264 9:16 (1080x1920) 24 fps renderer
// Usage:
//   npm run render -- --project=00-sandbox-test
//   npm run render -- --project=00-sandbox-test --fast
//   npm run render -- --project=00-sandbox-test --png --no-subtitles

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { ROOT, resolveProject, ensureBlueprintCompiled } from './resolve_project.mjs';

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
const noSubtitles = hasFlag('no-subtitles');
const forceCpu = hasFlag('cpu');
const reqEncoder = getArg('encoder', null);

const projDir = path.join(ROOT, 'projects', project);
const bpPath = path.join(projDir, 'blueprint.json');
const outDir = path.join(projDir, 'out');
fs.mkdirSync(outDir, { recursive: true });

if (!fs.existsSync(bpPath)) {
  console.error(`[render] Missing blueprint.json: ${bpPath}`);
  process.exit(1);
}

const blueprint = JSON.parse(fs.readFileSync(bpPath, 'utf-8'));
const fps = parseInt(getArg('fps', String(blueprint.fps || 24)), 10);
const duration = Number(blueprint.duration || 10.0);
const totalFrames = Math.max(1, Math.round(duration * fps));
const ssScale = parseFloat(getArg('ss', isFast ? '1.0' : String(blueprint.outline?.ssScale ?? 2.0)));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url, 'http://127.0.0.1');
      let pathname = decodeURIComponent(reqUrl.pathname);
      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (pathname === '/') pathname = '/index.html';
      const fullPath = path.resolve(ROOT, '.' + pathname);
      if (!fullPath.startsWith(ROOT) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function probeEncoder() {
  if (forceCpu) return 'libx264';
  if (reqEncoder) return reqEncoder;
  const res = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf-8' });
  const list = res.stdout || '';
  for (const cand of ['h264_nvenc', 'h264_amf', 'h264_qsv']) {
    if (!list.includes(cand)) continue;
    // Quick hardware probe
    const test = spawnSync(
      'ffmpeg',
      ['-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=0.1', '-c:v', cand, '-f', 'null', '-'],
      { stdio: 'pipe' }
    );
    if (test.status === 0) return cand;
  }
  return 'libx264';
}

async function run() {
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

  // 2. Choose H.264 encoder
  const encoder = probeEncoder();
  const outMp4 = path.join(outDir, `${project}${isFast ? '_preview' : ''}.mp4`);
  console.log(`[render] Target: 1080x1920 @ ${fps} fps (${totalFrames} frames) | ss=${ssScale} | encoder=${encoder}`);

  const { server, port } = await startStaticServer();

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

  const context = await browser.newContext({
    viewport: { width: 1080, height: 1920 },
    deviceScaleFactor: 1
  });
  const page = await context.newPage();

  const errors = [];
  page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`CONSOLE_ERROR: ${msg.text()}`);
  });

  const qs = `project=${encodeURIComponent(project)}&render=1&ss=${ssScale}${noSubtitles ? '&subtitles=0' : ''}`;
  await page.goto(`http://127.0.0.1:${port}/?${qs}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__APP_READY__ === true, { timeout: 30000 });

  const cdp = await context.newCDPSession(page);

  // 4. Spawn FFmpeg encoder reading image2pipe from stdin
  const vcodecArgs =
    encoder === 'h264_nvenc'
      ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '18', '-b:v', '0']
      : encoder === 'libx264'
      ? ['-c:v', 'libx264', '-preset', isFast ? 'veryfast' : 'slow', '-crf', '16']
      : ['-c:v', encoder, '-b:v', '12M'];

  const ffArgs = [
    '-y',
    '-f', 'image2pipe',
    '-framerate', String(fps),
    '-vcodec', usePng ? 'png' : 'mjpeg',
    '-i', '-',
    '-i', masterWav,
    '-vf', 'setsar=1',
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

  const t0 = Date.now();
  for (let f = 0; f < totalFrames; f++) {
    const t = f / fps;
    await page.evaluate((timeSec) => {
      window.renderAtTime(timeSec);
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

    if (f % fps === 0 || f === totalFrames - 1) {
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

  console.log(`OK: Final 9:16 video rendered -> ${outMp4}`);
  process.exit(0);
}

run().catch((err) => {
  console.error('[render] Fatal error:', err);
  process.exit(1);
});