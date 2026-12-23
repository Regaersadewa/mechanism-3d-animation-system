// engine/realClips.js
// Deterministic Real-Life Footage Overlay Controller ("card" & "split_top" layouts)
// Supports FFmpeg-extracted frame caches (100% frame-exact, codec-proof in headless Chromium),
// direct images (.png/.jpg/.webp), direct <video> fallback, and styled editorial placeholders.

const STAGE_W = 1080;
const STAGE_H = 1920;

// Global default 1/2-screen centered card presets (auto-selected by orientation/media aspect)
const CARD_PRESETS = {
    horizontal: { heightPx: 540, sideMarginPx: 68 },  // 944x540 (16:9), centered at topPx=690
    vertical: {
        heightPx: 880,
        sideMarginPx: 205,
        maxWidthPx: 840,
        maxHeightPx: 940,
        minWidthPx: 460,
        minHeightPx: 540,
        defaultAspect: 670 / 960
    }
};

function parseAspectRatio(val) {
    if (val === undefined || val === null || val === '' || val === 'auto') return null;
    if (typeof val === 'number' && Number.isFinite(val) && val > 0.2 && val < 5.0) return val;
    if (typeof val === 'string') {
        const s = val.trim();
        const m = s.match(/^(\d+(?:\.\d+)?)\s*[:/xX]\s*(\d+(?:\.\d+)?)$/);
        if (m) {
            const w = parseFloat(m[1]);
            const h = parseFloat(m[2]);
            if (w > 0 && h > 0) {
                const r = w / h;
                return r > 0.2 && r < 5.0 ? r : null;
            }
        }
        const n = parseFloat(s);
        if (Number.isFinite(n) && n > 0.2 && n < 5.0) return n;
    }
    return null;
}

const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp'];
const VIDEO_EXTS = ['.mp4', '.webm', '.mov', '.mkv', '.m4v', '.avi'];

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(x) {
    const t = clamp(x, 0, 1);
    return 1 - Math.pow(1 - t, 3);
}

function easeInCubic(x) {
    const t = clamp(x, 0, 1);
    return t * t * t;
}

function easeOutBack(x) {
    const t = clamp(x, 0, 1);
    const c1 = 1.45;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function formatTimecode(sec) {
    const safe = Math.max(0, sec || 0);
    const mins = Math.floor(safe / 60);
    const secs = Math.floor(safe % 60);
    const frames = Math.floor((safe % 1) * 24);
    const pad2 = (n) => String(n).padStart(2, '0');
    return `${pad2(mins)}:${pad2(secs)}:${pad2(frames)}`;
}

function parseObjectPosition(posStr) {
    const parts = String(posStr || '50% 50%').trim().split(/\s+/);
    const parseAxis = (tok, fallback) => {
        if (!tok) return fallback;
        const low = tok.toLowerCase();
        if (low === 'left' || low === 'top') return 0;
        if (low === 'center') return 0.5;
        if (low === 'right' || low === 'bottom') return 1;
        if (low.endsWith('%')) {
            const n = parseFloat(low);
            return Number.isFinite(n) ? clamp(n / 100, 0, 1) : fallback;
        }
        return fallback;
    };
    return [parseAxis(parts[0], 0.5), parseAxis(parts[1], 0.5)];
}

function drawFittedMedia(ctx, media, srcW, srcH, dstW, dstH, fit = 'cover', objPos = [0.5, 0.5], zoom = 1.0) {
    if (!media || !srcW || !srcH) return;
    const srcAspect = srcW / srcH;
    const dstAspect = dstW / dstH;
    let drawW, drawH;

    if (fit === 'contain') {
        if (srcAspect > dstAspect) {
            drawW = dstW;
            drawH = dstW / srcAspect;
        } else {
            drawH = dstH;
            drawW = dstH * srcAspect;
        }
    } else {
        // cover
        if (srcAspect > dstAspect) {
            drawH = dstH;
            drawW = dstH * srcAspect;
        } else {
            drawW = dstW;
            drawH = dstW / srcAspect;
        }
    }

    drawW *= zoom;
    drawH *= zoom;

    const dx = (dstW - drawW) * objPos[0];
    const dy = (dstH - drawH) * objPos[1];
    ctx.drawImage(media, dx, dy, drawW, drawH);
}

function loadImage(url) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
            if (typeof img.decode === 'function') {
                img.decode().then(() => resolve(img)).catch(() => resolve(img));
            } else {
                resolve(img);
            }
        };
        img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
        img.src = url;
    });
}

function getClipCacheKey(relFile, fallbackId = 'clip') {
    if (relFile && typeof relFile === 'string') {
        const norm = relFile.replace(/\\/g, '/');
        const base = norm.slice(norm.lastIndexOf('/') + 1);
        const dot = base.lastIndexOf('.');
        const stem = dot > 0 ? base.slice(0, dot) : base;
        const clean = stem.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
        if (clean) return clean;
    }
    return String(fallbackId || 'clip').replace(/[^a-zA-Z0-9_-]+/g, '_');
}

async function fetchJsonSafe(url) {
    try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) return null;
        return await res.json();
    } catch {
        return null;
    }
}

export function createRealClips({ project, blueprint, theme }) {
    const container = document.getElementById('real-clips-layer');
    const clipsCfg = Array.isArray(blueprint.realClips) ? blueprint.realClips : [];
    const palette = (theme && theme.palette) || blueprint.palette || {};
    const ink = palette.ink || '#25282D';
    const ground = palette.ground || '#F3F0EA';
    const accent = palette.accent || '#E8472A';
    const transmission = palette.transmission || '#79B09F';
    const energy = palette.energy || '#E6B94F';

    const duration = blueprint.duration || 10.0;
    const isLoop = blueprint.ending?.mode === 'seamless_loop';
    const loopRetireAt = isLoop ? duration - 0.12 : duration + 10;

    if (container) {
        container.innerHTML = '';
    }

    function computeCardRect(raw, orient, centerY, mediaW = 0, mediaH = 0) {
        const isVert = orient === 'vertical';
        const preset = isVert ? CARD_PRESETS.vertical : CARD_PRESETS.horizontal;
        const hasExplicitHeight = raw.heightPx !== undefined;
        const hasExplicitWidth = raw.widthPx !== undefined || raw.sideMarginPx !== undefined;
        const explicitAspect = parseAspectRatio(raw.aspectRatio);
        const scale = clamp(Number(raw.scale ?? 1.0) || 1.0, 0.5, 1.35);
        const vOffset = Math.round(raw.verticalOffsetPx ?? 0);

        let widthPx;
        let heightPx;

        if (isVert) {
            const aspect = explicitAspect !== null
                ? explicitAspect
                : (mediaW > 0 && mediaH > 0)
                    ? clamp(mediaW / mediaH, 0.48, 0.95)
                    : preset.defaultAspect;
            const maxW = clamp(Math.round(raw.maxWidthPx ?? preset.maxWidthPx), 360, STAGE_W - 80);
            const maxH = clamp(Math.round(raw.maxHeightPx ?? preset.maxHeightPx), 420, STAGE_H - 360);
            const minW = Math.round(raw.minWidthPx ?? preset.minWidthPx);
            const minH = Math.round(raw.minHeightPx ?? preset.minHeightPx);

            if (hasExplicitHeight && hasExplicitWidth) {
                const baseW = raw.widthPx !== undefined
                    ? Number(raw.widthPx)
                    : (STAGE_W - Number(raw.sideMarginPx) * 2);
                widthPx = Math.round(baseW * scale);
                heightPx = Math.round(Number(raw.heightPx) * scale);
            } else if (hasExplicitHeight) {
                heightPx = Math.round(Number(raw.heightPx) * scale);
                widthPx = clamp(Math.round(heightPx * aspect), minW, maxW);
            } else if (hasExplicitWidth) {
                const baseW = raw.widthPx !== undefined
                    ? Number(raw.widthPx)
                    : (STAGE_W - Number(raw.sideMarginPx) * 2);
                widthPx = Math.round(baseW * scale);
                heightPx = clamp(Math.round(widthPx / aspect), minH, maxH);
            } else {
                // Pure auto-flexible: fit aspect cleanly inside maxW x maxH
                if (maxH * aspect <= maxW) {
                    heightPx = maxH;
                    widthPx = Math.round(maxH * aspect);
                } else {
                    widthPx = maxW;
                    heightPx = Math.round(maxW / aspect);
                }
                if (Math.abs(scale - 1.0) > 0.001) {
                    widthPx = clamp(Math.round(widthPx * scale), minW, maxW);
                    heightPx = clamp(Math.round(heightPx * scale), minH, maxH);
                }
            }
        } else {
            // Horizontal: preserve existing behavior unless widthPx/aspectRatio/scale/verticalOffsetPx are set
            const hasNewOpt = raw.widthPx !== undefined || explicitAspect !== null || Math.abs(scale - 1.0) > 0.001;
            if (!hasNewOpt) {
                heightPx = Math.round(raw.heightPx ?? preset.heightPx);
                const sm = Math.round(raw.sideMarginPx ?? preset.sideMarginPx);
                widthPx = STAGE_W - sm * 2;
            } else {
                const baseW = raw.widthPx !== undefined
                    ? Number(raw.widthPx)
                    : raw.sideMarginPx !== undefined
                        ? (STAGE_W - Number(raw.sideMarginPx) * 2)
                        : (STAGE_W - preset.sideMarginPx * 2);
                if (hasExplicitHeight && hasExplicitWidth) {
                    widthPx = Math.round(baseW * scale);
                    heightPx = Math.round(Number(raw.heightPx) * scale);
                } else if (explicitAspect !== null && hasExplicitWidth) {
                    widthPx = Math.round(baseW * scale);
                    heightPx = Math.round(widthPx / explicitAspect);
                } else if (explicitAspect !== null && hasExplicitHeight) {
                    heightPx = Math.round(Number(raw.heightPx) * scale);
                    widthPx = clamp(Math.round(heightPx * explicitAspect), 400, STAGE_W - 48);
                } else {
                    widthPx = clamp(Math.round(baseW * scale), 400, STAGE_W - 48);
                    heightPx = Math.round((raw.heightPx ?? preset.heightPx) * scale);
                }
            }
        }

        const sideMargin = raw.sideMarginPx !== undefined && raw.widthPx === undefined && Math.abs(scale - 1.0) < 0.001
            ? Math.round(raw.sideMarginPx)
            : Math.round((STAGE_W - widthPx) * 0.5);
        const defaultTop = centerY
            ? Math.round((STAGE_H - heightPx) * 0.5) + vOffset
            : 254 + vOffset;
        const topPx = raw.topPx !== undefined
            ? Math.round(raw.topPx)
            : clamp(defaultTop, 120, Math.max(120, STAGE_H - heightPx - 120));

        return { widthPx, heightPx, sideMargin, topPx };
    }

    function applyCardGeometry(entry, resolvedOrient, mediaW = 0, mediaH = 0) {
        if (entry.isSplit) return;
        const orient = resolvedOrient === 'vertical' ? 'vertical' : 'horizontal';
        const rect = computeCardRect(entry.cfg, orient, entry.centerY, mediaW, mediaH);

        entry.orientation = orient;
        entry.topPx = rect.topPx;
        entry.heightPx = rect.heightPx;
        entry.widthPx = rect.widthPx;
        entry.lastDrawnKey = '';

        entry.wrap.style.left = `${rect.sideMargin}px`;
        entry.wrap.style.top = `${rect.topPx}px`;
        entry.wrap.style.width = `${rect.widthPx}px`;
        entry.wrap.style.height = `${rect.heightPx}px`;
        if (entry.canvas.width !== rect.widthPx) entry.canvas.width = rect.widthPx;
        if (entry.canvas.height !== rect.heightPx) entry.canvas.height = rect.heightPx;
    }

    function maybeAutoOrient(entry, srcW, srcH) {
        if (entry.isSplit || !srcW || !srcH) return;
        if (entry.hasExplicitHeight && entry.hasExplicitWidth) return;
        const detected = (srcW / srcH) < 0.9 ? 'vertical' : 'horizontal';
        const targetOrient = entry.orientationMode === 'auto' ? detected : entry.orientationMode;
        if (targetOrient !== entry.orientation || targetOrient === 'vertical') {
            applyCardGeometry(entry, targetOrient, srcW, srcH);
        }
    }

    const entries = clipsCfg.map((raw, idx) => {
        const id = raw.id || `clip_${idx + 1}`;
        const layout = raw.layout === 'split_top' ? 'split_top' : 'card';
        const isSplit = layout === 'split_top';
        const orientationMode =
            raw.orientation === 'vertical' || raw.orientation === 'horizontal'
                ? raw.orientation
                : 'auto';
        const hasExplicitHeight = raw.heightPx !== undefined;
        const hasExplicitWidth = raw.widthPx !== undefined || raw.sideMarginPx !== undefined;
        const hasExplicitSize = hasExplicitHeight || hasExplicitWidth;
        const centerY = raw.centerY !== false; // Global default: vertically centered on screen
        const initialOrient = orientationMode === 'vertical' ? 'vertical' : 'horizontal';

        const initRect = isSplit
            ? { widthPx: STAGE_W, heightPx: Math.round(raw.heightPx ?? 748), sideMargin: 0, topPx: 0 }
            : computeCardRect(raw, initialOrient, centerY, 0, 0);
        const heightPx = initRect.heightPx;
        const topPx = initRect.topPx;
        const sideMargin = initRect.sideMargin;
        const widthPx = initRect.widthPx;
        const borderWidth = raw.borderWidth ?? (isSplit ? 5 : 4);
        const exitStyle = raw.exitStyle || 'default';

        const toneCol =
            raw.tone === 'solved'
                ? transmission
                : raw.tone === 'neutral'
                    ? energy
                    : accent;

        const wrap = document.createElement('div');
        wrap.className = `rc-panel rc-layout-${layout}`;
        wrap.style.left = `${sideMargin}px`;
        wrap.style.top = `${topPx}px`;
        wrap.style.width = `${widthPx}px`;
        wrap.style.height = `${heightPx}px`;
        wrap.style.setProperty('--rc-border-w', `${borderWidth}px`);
        wrap.style.setProperty('--rc-tone', toneCol);
        wrap.style.opacity = '0';

        const canvas = document.createElement('canvas');
        canvas.className = 'rc-canvas';
        canvas.width = widthPx;
        canvas.height = heightPx;
        wrap.appendChild(canvas);

        // Subtle scan/editorial corner ticks & HUD chrome inside clip
        const chrome = document.createElement('div');
        chrome.className = 'rc-chrome';

        const badgeText = raw.badge || (isSplit ? 'REAL PROOF' : 'REAL FOOTAGE');
        const showTc = raw.showTimecode !== false;
        const captionHtml = raw.caption
            ? `<div class="rc-caption">${escapeHtml(raw.caption)}</div>`
            : '';
        const tcHtml = showTc
            ? `<div class="rc-tc"><span class="rc-tc-dot"></span><span class="rc-tc-val">00:00:00</span></div>`
            : '';
        const seamHtml = isSplit
            ? `<div class="rc-seam-pill">${escapeHtml(raw.seamLabel || '3D CUTAWAY SYNC ↓')}</div>`
            : '';

        chrome.innerHTML = `
          <div class="rc-top-bar">
            <div class="rc-badge"><span class="rc-badge-dot"></span><span>${escapeHtml(badgeText)}</span></div>
            ${tcHtml}
          </div>
          ${captionHtml}
          ${seamHtml}
        `;
        wrap.appendChild(chrome);

        // Phosphor white-line & scanline flash overlay for CRT TV power-off exit
        const tvFlash = document.createElement('div');
        tvFlash.className = 'rc-tv-flash';
        tvFlash.style.cssText =
            'position:absolute;inset:0;pointer-events:none;opacity:0;z-index:5;' +
            'background:repeating-linear-gradient(0deg,rgba(255,255,255,0.08) 0px,rgba(255,255,255,0.08) 2px,rgba(16,20,28,0.10) 2px,rgba(16,20,28,0.10) 4px),' +
            'radial-gradient(ellipse at center,rgba(255,255,255,1) 0%,rgba(236,246,255,0.96) 54%,rgba(192,222,255,0.88) 100%);';
        wrap.appendChild(tvFlash);

        if (container) container.appendChild(wrap);

        return {
            cfg: raw,
            id,
            layout,
            isSplit,
            orientationMode,
            orientation: initialOrient,
            hasExplicitHeight,
            hasExplicitWidth,
            hasExplicitSize,
            centerY,
            exitStyle,
            topPx,
            heightPx,
            widthPx,
            toneCol,
            wrap,
            chrome,
            tvFlash,
            canvas,
            ctx: canvas.getContext('2d'),
            tcValEl: chrome.querySelector('.rc-tc-val'),
            objPos: parseObjectPosition(raw.objectPosition || '50% 50%'),
            mode: 'placeholder', // 'frames' | 'image' | 'video' | 'placeholder'
            manifest: null,
            frameCache: new Map(), // frameIdx -> HTMLImageElement
            frameOrder: [],
            maxCachedFrames: 64,
            stillImg: null,
            videoEl: null,
            lastDrawnKey: ''
        };
    });

    async function initEntry(entry) {
        const file = entry.cfg.file ? String(entry.cfg.file).replace(/\\/g, '/') : '';
        if (!file) {
            entry.mode = 'placeholder';
            return;
        }

        const lower = file.toLowerCase();
        const ext = lower.slice(lower.lastIndexOf('.'));
        const encodedRel = file
            .split('/')
            .map((seg) => encodeURIComponent(seg))
            .join('/');
        const fileUrl = file.startsWith('/') ? file : `/projects/${encodeURIComponent(project)}/${encodedRel}`;

        // 1. Always check FFmpeg pre-extracted frame cache first for video clips (stem key preferred, legacy id fallback)
        if (VIDEO_EXTS.includes(ext)) {
            const stemKey = getClipCacheKey(file, entry.id);
            const candidateKeys = stemKey !== entry.id ? [stemKey, entry.id] : [entry.id];
            let manifest = null;
            let matchedBaseUrl = null;
            for (const key of candidateKeys) {
                const baseUrl = `/projects/${encodeURIComponent(project)}/out/.clip_cache/${encodeURIComponent(key)}`;
                const m = await fetchJsonSafe(`${baseUrl}/manifest.json`);
                if (m && m.frameCount > 0) {
                    manifest = m;
                    matchedBaseUrl = baseUrl;
                    break;
                }
            }
            if (manifest && matchedBaseUrl) {
                entry.mode = 'frames';
                entry.manifest = manifest;
                entry.cacheBaseUrl = matchedBaseUrl;
                // Preload frame 1 immediately; if broken, reset and fall through to <video>/placeholder fallback
                try {
                    const firstFrame = await getCachedFrame(entry, 1);
                    maybeAutoOrient(entry, firstFrame.naturalWidth, firstFrame.naturalHeight);
                    return;
                } catch (err) {
                    console.warn(`[realClips] Frame cache corrupt for "${entry.id}", falling back:`, err.message);
                    entry.mode = 'placeholder';
                    entry.manifest = null;
                    entry.cacheBaseUrl = null;
                }
            }

            // 2. Direct <video> fallback (works for WebM / supported MP4 in live dev)
            try {
                const video = document.createElement('video');
                video.muted = true;
                video.playsInline = true;
                video.preload = 'auto';
                video.crossOrigin = 'anonymous';
                video.src = fileUrl;

                await new Promise((resolve, reject) => {
                    const onReady = () => {
                        cleanup();
                        resolve();
                    };
                    const onErr = () => {
                        cleanup();
                        reject(new Error(`Video decode error: ${fileUrl}`));
                    };
                    const cleanup = () => {
                        video.removeEventListener('loadeddata', onReady);
                        video.removeEventListener('error', onErr);
                    };
                    video.addEventListener('loadeddata', onReady);
                    video.addEventListener('error', onErr);
                    setTimeout(() => {
                        cleanup();
                        reject(new Error(`Video load timeout: ${fileUrl}`));
                    }, 6000);
                });

                entry.mode = 'video';
                entry.videoEl = video;
                maybeAutoOrient(entry, video.videoWidth, video.videoHeight);
                return;
            } catch (err) {
                console.warn(`[realClips] Video fallback failed for "${entry.id}" (${file}):`, err.message);
                entry.mode = 'placeholder';
                return;
            }
        }

        // 3. Static image clip (.png / .jpg / .webp)
        if (IMAGE_EXTS.includes(ext)) {
            try {
                entry.stillImg = await loadImage(fileUrl);
                entry.mode = 'image';
                maybeAutoOrient(entry, entry.stillImg.naturalWidth, entry.stillImg.naturalHeight);
                return;
            } catch (err) {
                console.warn(`[realClips] Image load failed for "${entry.id}" (${file}):`, err.message);
                entry.mode = 'placeholder';
            }
        }
    }

    async function getCachedFrame(entry, frameNum) {
        const clampedNum = clamp(frameNum, 1, entry.manifest.frameCount);
        if (entry.frameCache.has(clampedNum)) {
            return entry.frameCache.get(clampedNum);
        }
        const fname = `f_${String(clampedNum).padStart(5, '0')}.${entry.manifest.ext || 'jpg'}`;
        const img = await loadImage(`${entry.cacheBaseUrl}/${fname}`);
        entry.frameCache.set(clampedNum, img);
        entry.frameOrder.push(clampedNum);
        while (entry.frameOrder.length > entry.maxCachedFrames) {
            const oldest = entry.frameOrder.shift();
            entry.frameCache.delete(oldest);
        }
        return img;
    }

    function computeLocalClipTime(entry, t) {
        const c = entry.cfg;
        const rate = c.playbackRate ?? 1.0;
        const offset = c.clipStart ?? 0.0;
        const rel = Math.max(0, t - (c.start ?? 0));
        return offset + rel * rate;
    }

    function drawPlaceholder(entry, localT) {
        const { ctx, widthPx: w, heightPx: h, cfg } = entry;
        ctx.save();
        ctx.fillStyle = '#2B3038';
        ctx.fillRect(0, 0, w, h);

        // Subtle diagonal studio hatch
        ctx.strokeStyle = 'rgba(243, 240, 234, 0.06)';
        ctx.lineWidth = 2;
        const step = 36;
        for (let x = -h; x < w + h; x += step) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x + h, h);
            ctx.stroke();
        }

        // Editorial crosshair & frame guides
        ctx.strokeStyle = 'rgba(243, 240, 234, 0.16)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(26, 26, w - 52, h - 52);

        const title = (cfg.placeholder && cfg.placeholder.label) || cfg.badge || 'REAL FOOTAGE SLOT';
        const sub = (cfg.placeholder && cfg.placeholder.sublabel) || (cfg.file ? `File: ${cfg.file}` : 'Add .mp4 clip in director.json');

        ctx.fillStyle = ground;
        ctx.font = '700 34px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(title, w * 0.5, h * 0.46);

        ctx.fillStyle = 'rgba(243, 240, 234, 0.72)';
        ctx.font = '600 18px "IBM Plex Mono", monospace';
        ctx.fillText(sub, w * 0.5, h * 0.55);

        // Moving deterministic progress bar along bottom edge
        const dur = Math.max(0.1, (cfg.end ?? 2.6) - (cfg.start ?? 0));
        const prog = clamp(localT / dur, 0, 1);
        ctx.fillStyle = 'rgba(243, 240, 234, 0.14)';
        ctx.fillRect(36, h - 28, w - 72, 6);
        ctx.fillStyle = entry.toneCol;
        ctx.fillRect(36, h - 28, (w - 72) * prog, 6);
        ctx.restore();
    }

    function computeZoom(entry, t) {
        const z = entry.cfg.zoom;
        if (Array.isArray(z) && z.length === 2) {
            const span = Math.max(0.001, (entry.cfg.end ?? duration) - (entry.cfg.start ?? 0));
            const u = clamp((t - (entry.cfg.start ?? 0)) / span, 0, 1);
            return z[0] + (z[1] - z[0]) * u;
        }
        return typeof z === 'number' ? z : 1.0;
    }

    function paintEntrySync(entry, t) {
        const localT = computeLocalClipTime(entry, t);
        if (entry.tcValEl) {
            entry.tcValEl.textContent = formatTimecode(localT);
        }

        const { ctx, widthPx, heightPx, cfg } = entry;
        const fit = cfg.fit || 'cover';
        const zoom = computeZoom(entry, t);

        if (entry.mode === 'frames' && entry.manifest) {
            const fps = entry.manifest.fps || 24;
            const total = entry.manifest.frameCount;
            const rawIdx = Math.floor(localT * fps);
            const idx0 = cfg.loop === false ? clamp(rawIdx, 0, total - 1) : ((rawIdx % total) + total) % total;
            const frameNum = idx0 + 1;
            const key = `f:${frameNum}:${zoom.toFixed(3)}`;
            entry.requestedFrame = frameNum;
            const img = entry.frameCache.get(frameNum);
            if (img) {
                if (key !== entry.lastDrawnKey) {
                    entry.lastDrawnKey = key;
                    ctx.fillStyle = ink;
                    ctx.fillRect(0, 0, widthPx, heightPx);
                    drawFittedMedia(ctx, img, img.naturalWidth, img.naturalHeight, widthPx, heightPx, fit, entry.objPos, zoom);
                }
            } else {
                // Fire async prefetch for live dev scrubbing (ignore stale replies if scrub moved on)
                getCachedFrame(entry, frameNum)
                    .then((loaded) => {
                        if (entry.requestedFrame !== frameNum) return;
                        entry.lastDrawnKey = key;
                        ctx.fillStyle = ink;
                        ctx.fillRect(0, 0, widthPx, heightPx);
                        drawFittedMedia(ctx, loaded, loaded.naturalWidth, loaded.naturalHeight, widthPx, heightPx, fit, entry.objPos, zoom);
                    })
                    .catch(() => {});
            }
            return;
        }

        if (entry.mode === 'image' && entry.stillImg) {
            const key = `i:${zoom.toFixed(4)}`;
            if (key !== entry.lastDrawnKey) {
                entry.lastDrawnKey = key;
                ctx.fillStyle = ink;
                ctx.fillRect(0, 0, widthPx, heightPx);
                drawFittedMedia(ctx, entry.stillImg, entry.stillImg.naturalWidth, entry.stillImg.naturalHeight, widthPx, heightPx, fit, entry.objPos, zoom);
            }
            return;
        }

        if (entry.mode === 'video' && entry.videoEl && entry.videoEl.readyState >= 2) {
            const v = entry.videoEl;
            const vDur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 10;
            const targetT = cfg.loop === false ? clamp(localT, 0, Math.max(0, vDur - 0.04)) : localT % vDur;
            if (Math.abs(v.currentTime - targetT) > 0.04) {
                try {
                    v.currentTime = targetT;
                } catch {}
            }
            ctx.fillStyle = ink;
            ctx.fillRect(0, 0, widthPx, heightPx);
            drawFittedMedia(ctx, v, v.videoWidth, v.videoHeight, widthPx, heightPx, fit, entry.objPos, zoom);
            return;
        }

        drawPlaceholder(entry, localT);
    }

    async function prepareAtTime(t) {
        const tasks = [];
        for (const entry of entries) {
            const c = entry.cfg;
            const effEnd = Math.min(c.end ?? duration, loopRetireAt);
            if (t < (c.start ?? 0) - 0.05 || t > effEnd + 0.05) continue;

            const localT = computeLocalClipTime(entry, t);
            if (entry.mode === 'frames' && entry.manifest) {
                const fps = entry.manifest.fps || 24;
                const total = entry.manifest.frameCount;
                const rawIdx = Math.floor(localT * fps);
                const idx0 = c.loop === false ? clamp(rawIdx, 0, total - 1) : ((rawIdx % total) + total) % total;
                tasks.push(getCachedFrame(entry, idx0 + 1).catch(() => {}));
            } else if (entry.mode === 'video' && entry.videoEl) {
                const v = entry.videoEl;
                const vDur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 10;
                const targetT = c.loop === false ? clamp(localT, 0, Math.max(0, vDur - 0.04)) : localT % vDur;
                if (Math.abs(v.currentTime - targetT) > 0.015) {
                    tasks.push(
                        new Promise((resolve) => {
                            const done = () => {
                                v.removeEventListener('seeked', done);
                                resolve();
                            };
                            v.addEventListener('seeked', done, { once: true });
                            setTimeout(done, 400);
                            v.currentTime = targetT;
                        })
                    );
                }
            }
        }
        if (tasks.length > 0) {
            await Promise.all(tasks);
        }
    }

    function update(t) {
        const state = {
            active: false,
            layout: null, // 'card' | 'split_top' | null
            activeId: null,
            occupiedTopY: 0,
            cardRect: null
        };

        for (const entry of entries) {
            const c = entry.cfg;
            const start = c.start ?? 0;
            const end = Math.min(c.end ?? duration, loopRetireAt);
            const active = t >= start && t <= end;

            if (!active) {
                entry.wrap.style.opacity = '0';
                entry.wrap.style.visibility = 'hidden';
                entry.wrap.style.filter = '';
                entry.wrap.style.boxShadow = '';
                entry.wrap.style.borderColor = '';
                entry.wrap.style.borderRadius = '';
                entry.tvFlash.style.opacity = '0';
                entry.chrome.style.opacity = '1';
                continue;
            }

            entry.wrap.style.visibility = 'visible';
            paintEntrySync(entry, t);

            // At t=0 hook card, enterSec defaults to 0 so Frame 0 immediately shows full real hook!
            const defaultEnter = !entry.isSplit && start <= 0.001 ? 0.0 : 0.30;
            const enterSec = c.enterSec !== undefined ? c.enterSec : defaultEnter;
            const exitSec = c.exitSec !== undefined ? c.exitSec : (entry.exitStyle === 'tv_off' ? 0.48 : 0.30);

            const inU = enterSec > 0.001 ? clamp((t - start) / enterSec, 0, 1) : 1.0;
            const outU = exitSec > 0.001 ? clamp((end - t) / exitSec, 0, 1) : 1.0;

            if (outU < 1 && entry.exitStyle === 'tv_off') {
                // Deterministic CRT TV power-off:
                // 1) Crisp power-cut blink/flicker (dark/bright pulses while full-size, never a white slab)
                // 2) Rapid vertical collapse into a razor-thin glowing horizontal phosphor line
                // 3) Horizontal pinch into glowing center dot + final twinkle blink-out
                const p = clamp(1 - outU, 0, 1);
                let sx = 1.0;
                let sy = 1.0;
                let tx = 0.0;
                let op = 1.0;
                let bright = 1.0;
                let contrast = 1.0;
                let flashOp = 0.0;
                let chromeOp = 1.0;
                let glow = 0.0;
                let clearBorder = false;

                if (p < 0.34) {
                    // Stage 1: Crisp CRT power-cut blink flicker (dark dip -> bright snap -> dark dip -> snap)
                    if (p < 0.08) {
                        sx = 1.005;
                        sy = 0.995;
                        tx = 4.0;
                        op = 0.16;
                        bright = 0.35;
                        contrast = 1.25;
                        flashOp = 0.0;
                    } else if (p < 0.17) {
                        sx = 1.015;
                        sy = 0.985;
                        tx = -5.0;
                        op = 1.0;
                        bright = 1.48;
                        contrast = 1.38;
                        flashOp = 0.12;
                    } else if (p < 0.25) {
                        sx = 0.995;
                        sy = 0.99;
                        tx = 3.0;
                        op = 0.12;
                        bright = 0.30;
                        contrast = 1.30;
                        flashOp = 0.0;
                    } else {
                        sx = 1.02;
                        sy = 0.92;
                        tx = -2.0;
                        op = 1.0;
                        bright = 1.65;
                        contrast = 1.45;
                        flashOp = 0.18;
                        glow = 0.22;
                    }
                    chromeOp = clamp(1 - p * 3.0, 0, 1);
                } else if (p < 0.64) {
                    // Stage 2: Fast vertical deflection collapse into a razor-thin glowing horizontal TV line
                    const u = (p - 0.34) / 0.30;
                    const collapse = Math.pow(1 - u, 2.8); // snaps thin right away!
                    sy = 0.015 + (0.92 - 0.015) * collapse;
                    sx = 1.02 + 0.05 * Math.sin(u * Math.PI);
                    op = 1.0;
                    // Only turn bright phosphor white once collapsed thin (sy < 0.18)
                    const thinFactor = clamp((0.22 - sy) / 0.20, 0, 1);
                    bright = 1.45 + 1.55 * thinFactor;
                    contrast = 1.45;
                    flashOp = 0.14 + 0.86 * thinFactor;
                    chromeOp = 0.0;
                    glow = 0.25 + 0.75 * thinFactor;
                    clearBorder = sy < 0.16;
                } else {
                    // Stage 3: Razor-thin horizontal line zips into a bright center dot and blinks out
                    const u = (p - 0.64) / 0.36;
                    sx = 1.02 * Math.pow(1 - u, 2.4) + 0.022 * (1 - u);
                    sy = 0.015 * (1 - 0.30 * u);
                    const dotBlink =
                        u < 0.56 ? 1.0 :
                        u < 0.72 ? 0.22 :
                        u < 0.86 ? 0.95 :
                        clamp((1 - u) / 0.14, 0, 1);
                    op = dotBlink;
                    bright = 2.9;
                    contrast = 1.5;
                    flashOp = 1.0;
                    chromeOp = 0.0;
                    glow = dotBlink;
                    clearBorder = true;
                }

                entry.wrap.style.transformOrigin = 'center center';
                entry.wrap.style.opacity = String(clamp(op, 0, 1));
                entry.wrap.style.transform = `translate3d(${tx.toFixed(1)}px, 0, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
                entry.wrap.style.filter = `brightness(${bright.toFixed(2)}) contrast(${contrast.toFixed(2)})`;
                entry.wrap.style.borderColor = clearBorder ? 'rgba(245, 250, 255, 0.9)' : '';
                entry.wrap.style.borderRadius = p >= 0.70 ? '999px' : '';
                entry.wrap.style.boxShadow =
                    glow > 0.02
                        ? `0 0 ${(28 * glow).toFixed(0)}px rgba(242, 248, 255, ${(0.95 * glow).toFixed(2)}), 0 0 ${(72 * glow).toFixed(0)}px rgba(188, 222, 255, ${(0.65 * glow).toFixed(2)})`
                        : '';
                entry.tvFlash.style.opacity = String(clamp(flashOp, 0, 1));
                entry.chrome.style.opacity = String(clamp(chromeOp, 0, 1));

                if (op > 0.05) {
                    state.active = true;
                    state.layout = entry.layout;
                    state.activeId = entry.id;
                    if (entry.isSplit) {
                        state.occupiedTopY = Math.max(state.occupiedTopY, entry.heightPx * sy);
                    } else {
                        state.cardRect = {
                            top: entry.topPx,
                            bottom: entry.topPx + entry.heightPx,
                            height: entry.heightPx
                        };
                    }
                }
            } else if (entry.isSplit) {
                // Split-top slides down cleanly from top edge and retracts smoothly upward
                entry.wrap.style.transformOrigin = 'center top';
                entry.wrap.style.filter = '';
                entry.wrap.style.boxShadow = '';
                entry.wrap.style.borderColor = '';
                entry.wrap.style.borderRadius = '';
                entry.tvFlash.style.opacity = '0';
                entry.chrome.style.opacity = '1';

                const enterY = -(1 - easeOutCubic(inU)) * (entry.heightPx + 16);
                const exitY = -(1 - easeInCubic(outU)) * (entry.heightPx + 16);
                const ty = inU < 1 ? enterY : outU < 1 ? exitY : 0;
                const op = clamp(Math.min(inU * 2.2, outU * 2.2), 0, 1);

                entry.wrap.style.opacity = String(op);
                entry.wrap.style.transform = `translate3d(0, ${ty.toFixed(1)}px, 0)`;

                const visibleBottom = Math.max(0, entry.heightPx + ty);
                if (op > 0.05) {
                    state.active = true;
                    state.layout = 'split_top';
                    state.activeId = entry.id;
                    state.occupiedTopY = Math.max(state.occupiedTopY, visibleBottom);
                }
            } else {
                // Card pops in (or instant at t=0) and collapses smoothly upward on dive_in
                entry.wrap.style.transformOrigin = 'center center';
                entry.wrap.style.filter = '';
                entry.wrap.style.boxShadow = '';
                entry.wrap.style.borderColor = '';
                entry.wrap.style.borderRadius = '';
                entry.tvFlash.style.opacity = '0';
                entry.chrome.style.opacity = '1';

                const inScale = enterSec > 0.001 ? 0.90 + 0.10 * easeOutBack(inU) : 1.0;
                const outScale = outU < 1 ? 0.90 + 0.10 * easeInCubic(outU) : 1.0;
                const scale = Math.min(inScale, outScale);
                const ty = (enterSec > 0.001 ? (1 - easeOutCubic(inU)) * 22 : 0) - (1 - easeInCubic(outU)) * 34;
                const op = clamp(Math.min(enterSec > 0.001 ? inU * 1.6 : 1, outU * 1.4), 0, 1);

                entry.wrap.style.opacity = String(op);
                entry.wrap.style.transform = `translate3d(0, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;

                if (op > 0.05) {
                    state.active = true;
                    state.layout = 'card';
                    state.activeId = entry.id;
                    state.cardRect = {
                        top: entry.topPx,
                        bottom: entry.topPx + entry.heightPx,
                        height: entry.heightPx
                    };
                }
            }
        }

        return state;
    }

    const readyPromise = Promise.all(entries.map((e) => initEntry(e)));

    return {
        ready: () => readyPromise,
        prepareAtTime,
        update,
        count: entries.length
    };
}
