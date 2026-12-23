// scripts/clip_cache.mjs
// Deterministic FFmpeg frame-cache extractor for blueprint.realClips[] video files
// + shared MIME table with HTTP Range support for dev/grid/render servers.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.mkv', '.m4v', '.avi']);
export const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export const SHARED_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

export function isPathInsideRoot(ROOT, fullPath) {
  const rel = path.relative(ROOT, fullPath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function resolveClipPath(ROOT, projDir, relFile) {
  if (!relFile || typeof relFile !== 'string') return null;
  const cleaned = relFile.replace(/\\/g, '/').replace(/^\/+/, '');
  const cand1 = path.resolve(projDir, cleaned);
  if (isPathInsideRoot(ROOT, cand1) && fs.existsSync(cand1)) return cand1;
  const cand2 = path.resolve(ROOT, cleaned);
  if (isPathInsideRoot(ROOT, cand2) && fs.existsSync(cand2)) return cand2;
  return null;
}

export function getClipCacheKey(relFile, fallbackId = 'clip') {
  if (relFile && typeof relFile === 'string') {
    const stem = path.parse(relFile.replace(/\\/g, '/')).name;
    const clean = stem.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    if (clean) return clean;
  }
  return String(fallbackId || 'clip').replace(/[^a-zA-Z0-9_-]+/g, '_');
}

export function prepareRealClipCaches(ROOT, project, blueprint) {
  const clips = Array.isArray(blueprint?.realClips) ? blueprint.realClips : [];
  if (clips.length === 0) return { prepared: 0, skipped: 0 };

  const projDir = path.join(ROOT, 'projects', project);
  const cacheRoot = path.join(projDir, 'out', '.clip_cache');
  const fps = Math.max(12, Math.min(60, Number(blueprint?.fps || 24)));

  let prepared = 0;
  let skipped = 0;

  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    const id = c.id || `clip_${i + 1}`;
    if (!c.file) continue;

    const ext = path.extname(String(c.file)).toLowerCase();
    if (!VIDEO_EXTS.has(ext)) continue;

    const srcPath = resolveClipPath(ROOT, projDir, c.file);
    if (!srcPath) {
      console.warn(`[clip-cache] Missing video file for realClips[${i}] ("${id}"): ${c.file} (will render placeholder).`);
      continue;
    }

    const stat = fs.statSync(srcPath);
    const cacheKey = getClipCacheKey(c.file, id);
    const clipDir = path.join(cacheRoot, cacheKey);
    const manifestPath = path.join(clipDir, 'manifest.json');

    let upToDate = false;
    if (fs.existsSync(manifestPath)) {
      try {
        const old = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
        if (
          old.sourceSize === stat.size &&
          Math.abs((old.sourceMtimeMs || 0) - stat.mtimeMs) < 5 &&
          old.fps === fps &&
          old.frameCount > 0 &&
          fs.existsSync(path.join(clipDir, `f_00001.${old.ext || 'jpg'}`))
        ) {
          upToDate = true;
        }
      } catch {
        upToDate = false;
      }
    }

    if (upToDate) {
      skipped++;
      continue;
    }

    fs.rmSync(clipDir, { recursive: true, force: true });
    fs.mkdirSync(clipDir, { recursive: true });

    // Extract frame-accurate 24fps high-quality JPEGs scaled to max 1080px wide
    const outPattern = path.join(clipDir, 'f_%05d.jpg');
    const vf = `fps=${fps},scale='min(1080,iw)':-2:flags=lanczos`;
    const res = spawnSync(
      'ffmpeg',
      ['-y', '-hide_banner', '-loglevel', 'error', '-i', srcPath, '-an', '-vf', vf, '-q:v', '2', outPattern],
      { encoding: 'utf-8' }
    );

    if (res.status !== 0) {
      console.warn(`[clip-cache] FFmpeg extraction failed for "${id}" (${c.file}): ${res.stderr || 'unknown error'}`);
      continue;
    }

    const frames = fs
      .readdirSync(clipDir)
      .filter((f) => /^f_\d+\.jpg$/i.test(f))
      .sort();

    if (frames.length === 0) {
      console.warn(`[clip-cache] No frames extracted for "${id}" (${c.file}).`);
      continue;
    }

    const manifest = {
      id: cacheKey,
      file: c.file,
      fps,
      ext: 'jpg',
      frameCount: frames.length,
      sourceSize: stat.size,
      sourceMtimeMs: stat.mtimeMs
    };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');
    console.log(`[clip-cache] Cached ${frames.length} frames @ ${fps}fps for "${cacheKey}" (${c.file})`);
    prepared++;
  }

  if (skipped > 0 && prepared === 0) {
    console.log(`[clip-cache] Up-to-date (${skipped} cached clip(s) skipped)`);
  }

  return { prepared, skipped };
}

export function serveFileWithRange(req, res, fullPath) {
  let stat;
  try {
    stat = fs.statSync(fullPath);
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
  } catch {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  const contentType = SHARED_MIME[ext] || 'application/octet-stream';
  const total = stat.size;

  if (req.method === 'HEAD') {
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': total,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store'
    });
    res.end();
    return;
  }

  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m) {
      const start = m[1] ? parseInt(m[1], 10) : 0;
      const end = m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
      if (start >= 0 && start <= end && end < total) {
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': contentType,
          'Cache-Control': 'no-store'
        });
        fs.createReadStream(fullPath, { start, end }).pipe(res);
        return;
      }
    }
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': total,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(fullPath).pipe(res);
}

export function startStaticServer(ROOT, { defaultFile = '/index.html' } = {}) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url, 'http://127.0.0.1');
      let pathname = decodeURIComponent(reqUrl.pathname);
      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (defaultFile && (pathname === '/' || pathname === '')) {
        pathname = defaultFile;
      }
      const fullPath = path.resolve(ROOT, '.' + pathname);
      if (!isPathInsideRoot(ROOT, fullPath)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      serveFileWithRange(req, res, fullPath);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}
