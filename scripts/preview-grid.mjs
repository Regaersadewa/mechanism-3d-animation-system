// scripts/preview-grid.mjs
// Fast 9-frame diagnostic contact sheet (3x3 portrait 9:16 tiles -> 1080x1920 contact-sheet.png)
// Usage: npm run grid -- --project=00-sandbox-test

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { ROOT, resolveProject, ensureBlueprintCompiled } from './resolve_project.mjs';

const args = process.argv.slice(2);
const project = resolveProject(args);
const ssArg = args.find((a) => a.startsWith('--ss='));
const ssScale = ssArg ? parseFloat(ssArg.split('=')[1]) : 1.0;

if (!ensureBlueprintCompiled(project)) process.exit(1);

const projDir = path.join(ROOT, 'projects', project);
const bpPath = path.join(projDir, 'blueprint.json');
const outDir = path.join(projDir, 'out');
fs.mkdirSync(outDir, { recursive: true });

if (!fs.existsSync(bpPath)) {
  console.error(`[preview-grid] Missing blueprint.json: ${bpPath}`);
  process.exit(1);
}

const blueprint = JSON.parse(fs.readFileSync(bpPath, 'utf-8'));
const duration = blueprint.duration || 10.0;

// Pick 9 diagnostic timestamps from blueprint.gridAuditTimes or smart defaults
function getAuditTimes(bp) {
  if (Array.isArray(bp.gridAuditTimes) && bp.gridAuditTimes.length === 9) {
    return bp.gridAuditTimes;
  }
  const d = bp.duration || 10.0;
  return [
    0.2,
    Math.min(d * 0.28, (bp.hookBeat?.end ?? 2.6) + 0.25),
    d * 0.36,
    d * 0.46,
    d * 0.56,
    d * 0.66,
    d * 0.76,
    d * 0.86,
    Math.max(0.1, d - 0.12)
  ].map((x) => Number(x.toFixed(2)));
}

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
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function run() {
  const times = getAuditTimes(blueprint);
  const { server, port } = await startStaticServer();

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

  const url = `http://127.0.0.1:${port}/?project=${encodeURIComponent(project)}&render=1&ss=${ssScale}`;
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__APP_READY__ === true, { timeout: 30000 });

  const cdp = await context.newCDPSession(page);
  const shots = [];

  for (let i = 0; i < times.length; i++) {
    const t = Math.min(duration, Math.max(0, times[i]));
    const meta = await page.evaluate((timeSec) => {
      window.renderAtTime(timeSec);
      return window.getAuditMeta ? window.getAuditMeta() : { leoScreenHeightPct: 0 };
    }, t);

    const cap = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 92,
      fromSurface: true
    });
    shots.push({
      t,
      leoPct: Math.round((meta.leoScreenHeightPct || 0) * 100),
      dataUrl: `data:image/jpeg;base64,${cap.data}`
    });
  }

  // Stitch 9 portrait tiles (360x640 each -> 1080x1920 3x3 grid) inside browser canvas (zero extra deps)
  const stitchPage = await context.newPage();
  const gridBase64 = await stitchPage.evaluate(async (tiles) => {
    const tileW = 360;
    const tileH = 640;
    const c = document.createElement('canvas');
    c.width = tileW * 3;
    c.height = tileH * 3;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#181A1E';
    ctx.fillRect(0, 0, c.width, c.height);

    for (let i = 0; i < tiles.length; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = col * tileW;
      const y = row * tileH;

      const img = await new Promise((res) => {
        const im = new Image();
        im.onload = () => res(im);
        im.src = tiles[i].dataUrl;
      });
      ctx.drawImage(img, x, y, tileW, tileH);

      // Subtle tile divider
      ctx.strokeStyle = 'rgba(24, 26, 30, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, tileW - 2, tileH - 2);

      // Diagnostic watermark badge
      const badge = `#${i + 1}  t=${tiles[i].t.toFixed(2)}s | Leo=${tiles[i].leoPct}%H`;
      ctx.fillStyle = 'rgba(24, 26, 30, 0.78)';
      ctx.fillRect(x + 8, y + 8, 224, 26);
      ctx.fillStyle = '#F3F0EA';
      ctx.font = 'bold 13px monospace';
      ctx.fillText(badge, x + 15, y + 25);
    }

    return c.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
  }, shots);

  const outPath = path.join(outDir, 'contact-sheet.png');
  fs.writeFileSync(outPath, Buffer.from(gridBase64, 'base64'));

  await browser.close();
  server.close();

  if (errors.length > 0) {
    console.warn('[preview-grid] Runtime warnings/errors:\n' + errors.join('\n'));
  }
  console.log(`OK: Saved 3x3 portrait contact sheet -> ${outPath}`);
  process.exit(0);
}

run().catch((err) => {
  console.error('[preview-grid] Failed:', err);
  process.exit(1);
});