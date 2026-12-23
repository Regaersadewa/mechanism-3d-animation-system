// scripts/dev.mjs
// Zero-dependency local preview server for D:\animation-mechanism
// Usage: npm run dev -- --project=00-sandbox-test

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, resolveProject, ensureBlueprintCompiled } from './resolve_project.mjs';
import { prepareRealClipCaches, serveFileWithRange } from './clip_cache.mjs';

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

function createServer() {
    return http.createServer((req, res) => {
        const reqUrl = new URL(req.url, 'http://localhost');
        let pathname = decodeURIComponent(reqUrl.pathname);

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
        if (!fullPath.startsWith(ROOT)) {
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