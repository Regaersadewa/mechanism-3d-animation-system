// scripts/dev.mjs
// Zero-dependency local preview server for D:\animation-mechanism
// Usage: npm run dev -- --project=00-sandbox-test

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, resolveProject, ensureBlueprintCompiled } from './resolve_project.mjs';
import { prepareRealClipCaches, serveFileWithRange, isPathInsideRoot } from './clip_cache.mjs';
import { SPEED_PRESETS } from './speedup.mjs';

const args = process.argv.slice(2);
const project = resolveProject(args);
const portArg = args.find((a) => a.startsWith('--port='));
const basePort = portArg ? parseInt(portArg.split('=')[1], 10) : 4173;

ensureBlueprintCompiled(project);

const bpPath = path.join(ROOT, 'projects', project, 'blueprint.json');
if (fs.existsSync(bpPath)) {
    try {
        const bp = JSON.parse(fs.readFileSync(bpPath, 'utf-8'));
        prepareRealClipCaches(ROOT, project, bp);
    } catch {}
}

function handleSaveSpeedPreset(req, res) {
    let body = '';
    req.on('data', (chunk) => {
        body += chunk.toString();
        if (body.length > 32768) req.destroy();
    });
    req.on('end', () => {
        try {
            const payload = JSON.parse(body || '{}');
            const targetSlug = String(payload.project || project).trim();
            const speedPreset = String(payload.speedPreset || 'none').trim().toLowerCase();

            if (!/^[a-zA-Z0-9_-]+$/.test(targetSlug)) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Invalid project slug' }));
                return;
            }
            if (!(speedPreset in SPEED_PRESETS)) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: `Unknown preset: ${speedPreset}` }));
                return;
            }

            const dirPath = path.join(ROOT, 'projects', targetSlug, 'director.json');
            if (!fs.existsSync(dirPath)) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'director.json not found' }));
                return;
            }

            const dirJson = JSON.parse(fs.readFileSync(dirPath, 'utf-8'));
            dirJson.postProcess = {
                ...(dirJson.postProcess && typeof dirJson.postProcess === 'object' ? dirJson.postProcess : {}),
                speedPreset
            };
            fs.writeFileSync(dirPath, JSON.stringify(dirJson, null, 2) + '\n', 'utf-8');

            // Recompile blueprint.json silently so reload & render-one immediately pick up the preset
            spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'validate.mjs'), `--project=${targetSlug}`], {
                stdio: 'pipe'
            });

            console.log(`[dev.mjs] Saved speedPreset="${speedPreset}" -> projects/${targetSlug}/director.json`);
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ ok: true, project: targetSlug, speedPreset }));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: err.message }));
        }
    });
}

function createServer() {
    return http.createServer((req, res) => {
        const reqUrl = new URL(req.url, 'http://localhost');
        let pathname = decodeURIComponent(reqUrl.pathname);

        if (req.method === 'POST' && pathname === '/__api/save-speed-preset') {
            handleSaveSpeedPreset(req, res);
            return;
        }

        if (pathname === '/favicon.ico') {
            res.writeHead(204);
            res.end();
            return;
        }

        if (pathname === '/' || pathname === '') {
            pathname = '/index.html';
        }

        const fullPath = path.resolve(ROOT, '.' + pathname);
        // Prevent directory traversal outside ROOT
        if (!isPathInsideRoot(ROOT, fullPath)) {
            res.writeHead(403);
            res.end('Forbidden');
            return;
        }

        serveFileWithRange(req, res, fullPath);
    });
}

function listenWithFallback(port, attemptsLeft = 10) {
    const server = createServer();
    server.on('error', (err) => {
        if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
            listenWithFallback(port + 1, attemptsLeft - 1);
        } else {
            console.error('[dev.mjs] Server error:', err.message);
            process.exit(1);
        }
    });
    server.listen(port, '127.0.0.1', () => {
        const url = `http://127.0.0.1:${port}/?project=${encodeURIComponent(project)}`;
        console.log(`\n[dev.mjs] Preview server ready`);
        console.log(`  Project : ${project}`);
        console.log(`  URL     : ${url}`);
        console.log(`  Controls: Space = Play/Pause | M = Mark Beat\n`);
    });
}

listenWithFallback(basePort);