// engine/clipRunner.js
// Reusable Three.js PBR Cinematic Clip Stage with Procedural Industrial Textures,
// PMREM Studio Reflection Environment, ACESFilmic Tone Mapping, and Optical Camera Grade.

import * as THREE from 'three';

const params = new URLSearchParams(window.location.search);
const project = (params.get('project') || '07-elevator-safety-brake').trim();
const clipId = (params.get('clip') || '').trim();

// ---------------------------------------------------------------------------
// Procedural Industrial PBR Texture Library (Zero external assets, zero AI artifacts)
// ---------------------------------------------------------------------------
function seededRand(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
}

function createBrushedMetalMaps({ base = '#7A8390', streak = '#A5AFBC', dark = '#4A525E', seed = 101, vertical = true } = {}) {
    const w = 512, h = 512;
    const cCol = makeCanvas(w, h);
    const gCol = cCol.getContext('2d');
    const cBump = makeCanvas(w, h);
    const gBump = cBump.getContext('2d');
    const cRough = makeCanvas(w, h);
    const gRough = cRough.getContext('2d');
    const rand = seededRand(seed);

    gCol.fillStyle = base;
    gCol.fillRect(0, 0, w, h);
    gBump.fillStyle = '#808080';
    gBump.fillRect(0, 0, w, h);
    gRough.fillStyle = '#585858';
    gRough.fillRect(0, 0, w, h);

    for (let i = 0; i < 650; i++) {
        const pos = rand() * (vertical ? w : h);
        const len = (0.25 + rand() * 0.75) * (vertical ? h : w);
        const start = rand() * (vertical ? h : w) - len * 0.3;
        const thick = 0.7 + rand() * 2.2;
        const bright = rand() > 0.45;
        gCol.fillStyle = bright ? streak : dark;
        gCol.globalAlpha = 0.04 + rand() * 0.11;
        gBump.fillStyle = bright ? '#B8B8B8' : '#4A4A4A';
        gBump.globalAlpha = 0.08 + rand() * 0.18;
        gRough.fillStyle = bright ? '#383838' : '#7E7E7E';
        gRough.globalAlpha = 0.08 + rand() * 0.16;

        if (vertical) {
            gCol.fillRect(pos, start, thick, len);
            gBump.fillRect(pos, start, thick, len);
            gRough.fillRect(pos, start, thick, len);
        } else {
            gCol.fillRect(start, pos, len, thick);
            gBump.fillRect(start, pos, len, thick);
            gRough.fillRect(start, pos, len, thick);
        }
    }

    // Subtle oil/wear gradient bands
    gCol.globalAlpha = 0.12;
    for (let i = 0; i < 8; i++) {
        const p = rand() * w;
        const grad = gCol.createLinearGradient(p - 40, 0, p + 40, 0);
        grad.addColorStop(0, 'rgba(30,34,40,0)');
        grad.addColorStop(0.5, 'rgba(30,34,40,0.45)');
        grad.addColorStop(1, 'rgba(30,34,40,0)');
        gCol.fillStyle = grad;
        gCol.fillRect(p - 40, 0, 80, h);
    }

    const toTex = (canvas, isColor = false) => {
        const t = new THREE.CanvasTexture(canvas);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        if (isColor) t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        return t;
    };
    return {
        map: toTex(cCol, true),
        bumpMap: toTex(cBump, false),
        roughnessMap: toTex(cRough, false)
    };
}

function createConcreteMaps({ base = '#3A4049', seed = 202 } = {}) {
    const w = 512, h = 512;
    const cCol = makeCanvas(w, h);
    const gCol = cCol.getContext('2d');
    const cBump = makeCanvas(w, h);
    const gBump = cBump.getContext('2d');
    const rand = seededRand(seed);

    gCol.fillStyle = base;
    gCol.fillRect(0, 0, w, h);
    gBump.fillStyle = '#808080';
    gBump.fillRect(0, 0, w, h);

    // Aggregate speckle & mottled concrete stains
    for (let i = 0; i < 3200; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 1 + rand() * 5;
        const v = rand() > 0.5 ? 255 : 15;
        gCol.fillStyle = `rgba(${v},${v},${v},${(0.015 + rand() * 0.045).toFixed(3)})`;
        gCol.fillRect(x, y, r, r);
        gBump.fillStyle = `rgba(${v},${v},${v},${(0.04 + rand() * 0.1).toFixed(3)})`;
        gBump.fillRect(x, y, r, r);
    }

    // Horizontal formwork seam & tie-rod cone holes
    gCol.fillStyle = 'rgba(18, 20, 24, 0.55)';
    gCol.fillRect(0, 0, w, 6);
    gCol.fillRect(0, h * 0.5, w, 4);
    gBump.fillStyle = '#202020';
    gBump.fillRect(0, 0, w, 6);
    gBump.fillRect(0, h * 0.5, w, 4);

    for (const y of [h * 0.25, h * 0.75]) {
        for (const x of [w * 0.2, w * 0.5, w * 0.8]) {
            gCol.beginPath();
            gCol.arc(x, y, 6.5, 0, Math.PI * 2);
            gCol.fillStyle = 'rgba(18,20,24,0.68)';
            gCol.fill();
            gBump.beginPath();
            gBump.arc(x, y, 6.5, 0, Math.PI * 2);
            gBump.fillStyle = '#181818';
            gBump.fill();
        }
    }

    const toTex = (canvas, isColor = false) => {
        const t = new THREE.CanvasTexture(canvas);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        if (isColor) t.colorSpace = THREE.SRGBColorSpace;
        return t;
    };
    return { map: toTex(cCol, true), bumpMap: toTex(cBump, false) };
}

function createWireRopeMaps({ seed = 303 } = {}) {
    const w = 256, h = 256;
    const cCol = makeCanvas(w, h);
    const gCol = cCol.getContext('2d');
    const cBump = makeCanvas(w, h);
    const gBump = cBump.getContext('2d');
    const rand = seededRand(seed);

    gCol.fillStyle = '#58606B';
    gCol.fillRect(0, 0, w, h);
    gBump.fillStyle = '#505050';
    gBump.fillRect(0, 0, w, h);

    // Helical braided steel strands
    const strands = 8;
    for (let i = -strands; i < strands * 2; i++) {
        const x0 = (i / strands) * w;
        const gradCol = gCol.createLinearGradient(x0, 0, x0 + w / strands, 0);
        gradCol.addColorStop(0.0, '#30363E');
        gradCol.addColorStop(0.45, '#AEB8C4');
        gradCol.addColorStop(0.62, '#D0D8E2');
        gradCol.addColorStop(1.0, '#323840');
        gCol.strokeStyle = gradCol;
        gCol.lineWidth = w / strands - 2;
        gCol.beginPath();
        gCol.moveTo(x0, -20);
        gCol.lineTo(x0 + w * 0.5, h + 20);
        gCol.stroke();

        gBump.strokeStyle = '#E6E6E6';
        gBump.lineWidth = w / strands - 4;
        gBump.beginPath();
        gBump.moveTo(x0, -20);
        gBump.lineTo(x0 + w * 0.5, h + 20);
        gBump.stroke();
    }

    // Subtle grease & steel micro-noise
    for (let i = 0; i < 400; i++) {
        gCol.fillStyle = `rgba(20,24,28,${(rand() * 0.14).toFixed(3)})`;
        gCol.fillRect(rand() * w, rand() * h, 3, 8);
    }

    const toTex = (canvas, isColor = false) => {
        const t = new THREE.CanvasTexture(canvas);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(1, 18);
        if (isColor) t.colorSpace = THREE.SRGBColorSpace;
        return t;
    };
    return { map: toTex(cCol, true), bumpMap: toTex(cBump, false) };
}

function createKnurledMetalMaps({ base = '#A78D66', hi = '#D8C29B', dark = '#4A3D2B' } = {}) {
    const w = 256, h = 256;
    const cCol = makeCanvas(w, h);
    const gCol = cCol.getContext('2d');
    const cBump = makeCanvas(w, h);
    const gBump = cBump.getContext('2d');

    gCol.fillStyle = base;
    gCol.fillRect(0, 0, w, h);
    gBump.fillStyle = '#404040';
    gBump.fillRect(0, 0, w, h);

    // Crisp industrial horizontal gripping serrations + diamond cross-hatch
    const step = 16;
    for (let y = 0; y < h; y += step) {
        gCol.fillStyle = hi;
        gCol.fillRect(0, y, w, 5);
        gCol.fillStyle = dark;
        gCol.fillRect(0, y + 6, w, 4);
        gBump.fillStyle = '#F0F0F0';
        gBump.fillRect(0, y, w, 6);
        gBump.fillStyle = '#181818';
        gBump.fillRect(0, y + 7, w, 5);
    }
    gBump.strokeStyle = 'rgba(20,20,20,0.45)';
    gBump.lineWidth = 2;
    for (let x = -h; x < w + h; x += 20) {
        gBump.beginPath();
        gBump.moveTo(x, 0);
        gBump.lineTo(x + h, h);
        gBump.stroke();
    }

    const toTex = (canvas, isColor = false) => {
        const t = new THREE.CanvasTexture(canvas);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(1.5, 2.5);
        if (isColor) t.colorSpace = THREE.SRGBColorSpace;
        return t;
    };
    return { map: toTex(cCol, true), bumpMap: toTex(cBump, false) };
}

function createHazardStripeTexture({ label = '' } = {}) {
    const w = 1024, h = 128;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const rand = seededRand(404);

    g.fillStyle = '#CFA032';
    g.fillRect(0, 0, w, h);

    g.fillStyle = '#23262C';
    const step = 92;
    for (let x = -h * 2; x < w + h * 2; x += step) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + 42, 0);
        g.lineTo(x + 42 - h * 0.85, h);
        g.lineTo(x - h * 0.85, h);
        g.closePath();
        g.fill();
    }

    // Subtle industrial scuff marks so it looks used, never sterile plastic
    for (let i = 0; i < 420; i++) {
        g.fillStyle = rand() > 0.5 ? 'rgba(255,245,220,0.08)' : 'rgba(18,20,24,0.16)';
        g.fillRect(rand() * w, rand() * h, 3 + rand() * 18, 1.5 + rand() * 3);
    }

    if (label) {
        g.fillStyle = 'rgba(24,26,30,0.92)';
        g.fillRect(w * 0.36, h * 0.16, w * 0.28, h * 0.68);
        g.strokeStyle = 'rgba(232,227,217,0.35)';
        g.lineWidth = 3;
        g.strokeRect(w * 0.36 + 2, h * 0.16 + 2, w * 0.28 - 4, h * 0.68 - 4);
        g.fillStyle = '#EBE6DC';
        g.font = '700 38px monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(label, w * 0.5, h * 0.53);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function createCastIronMaps({ base = '#3A434E', stencil = '', accentBar = '#4B7D72', seed = 505 } = {}) {
    const w = 512, h = 512;
    const cCol = makeCanvas(w, h);
    const gCol = cCol.getContext('2d');
    const cBump = makeCanvas(w, h);
    const gBump = cBump.getContext('2d');
    const rand = seededRand(seed);

    gCol.fillStyle = base;
    gCol.fillRect(0, 0, w, h);
    gBump.fillStyle = '#808080';
    gBump.fillRect(0, 0, w, h);

    // Sand-cast micro pitting
    for (let i = 0; i < 4500; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 1 + rand() * 2.5;
        const bright = rand() > 0.5;
        gCol.fillStyle = bright ? 'rgba(220,230,240,0.035)' : 'rgba(12,14,18,0.06)';
        gCol.fillRect(x, y, r, r);
        gBump.fillStyle = bright ? 'rgba(210,210,210,0.12)' : 'rgba(30,30,30,0.14)';
        gBump.fillRect(x, y, r, r);
    }

    // Machined paint stripe & crisp industrial stencil
    if (accentBar) {
        gCol.fillStyle = accentBar;
        gCol.fillRect(0, 44, w, 46);
    }
    if (stencil) {
        gCol.fillStyle = 'rgba(235, 232, 224, 0.78)';
        gCol.font = '700 28px monospace';
        gCol.fillText(stencil, 34, 78);
    }

    const toTex = (canvas, isColor = false) => {
        const t = new THREE.CanvasTexture(canvas);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        if (isColor) t.colorSpace = THREE.SRGBColorSpace;
        return t;
    };
    return { map: toTex(cCol, true), bumpMap: toTex(cBump, false) };
}

function buildIndustrialEnvMap(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#151920');

    // Overhead fluorescent strips & industrial side bounce cards for realistic metallic speculars
    const stripGeo = new THREE.PlaneGeometry(14, 1.8);
    const topStrip = new THREE.Mesh(stripGeo, new THREE.MeshBasicMaterial({ color: '#DDE8F6', side: THREE.DoubleSide }));
    topStrip.position.set(0, 8, 1);
    topStrip.rotation.x = Math.PI * 0.5;
    envScene.add(topStrip);

    const sideWarm = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 10),
        new THREE.MeshBasicMaterial({ color: '#5A4A38', side: THREE.DoubleSide })
    );
    sideWarm.position.set(-9, 2, 2);
    sideWarm.rotation.y = Math.PI * 0.5;
    envScene.add(sideWarm);

    const sideCool = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 10),
        new THREE.MeshBasicMaterial({ color: '#4B637E', side: THREE.DoubleSide })
    );
    sideCool.position.set(9, 2, 2);
    sideCool.rotation.y = -Math.PI * 0.5;
    envScene.add(sideCool);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
}

// ---------------------------------------------------------------------------
// Deterministic Optical Film Overlay (Vignette + Fine 35mm Grain + Optional Heat Bloom)
// ---------------------------------------------------------------------------
function createOpticalPass(fxCanvas, w, h) {
    fxCanvas.width = w;
    fxCanvas.height = h;
    const ctx = fxCanvas.getContext('2d');

    // Pre-generate 6 deterministic tileable grain plates (fast zero-flicker organic sensor texture)
    const grainSize = 256;
    const grainTiles = [];
    for (let k = 0; k < 6; k++) {
        const gc = makeCanvas(grainSize, grainSize);
        const gg = gc.getContext('2d');
        const img = gg.createImageData(grainSize, grainSize);
        const rand = seededRand(9001 + k * 77);
        for (let i = 0; i < img.data.length; i += 4) {
            const v = Math.floor(110 + (rand() - 0.5) * 65);
            img.data[i] = v;
            img.data[i + 1] = v;
            img.data[i + 2] = v;
            img.data[i + 3] = 20;
        }
        gg.putImageData(img, 0, 0);
        grainTiles.push(gc);
    }

    return function drawOptical(frameIdx, fxState = {}) {
        ctx.clearRect(0, 0, w, h);

        // Optional radial heat/spark lens flare bloom (projected from 3D world position!)
        if (fxState.flare && fxState.flare.intensity > 0.01) {
            const { x, y, radius = 260, intensity = 0.5, color = '255, 165, 68' } = fxState.flare;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const g = ctx.createRadialGradient(x, y, 4, x, y, radius);
            g.addColorStop(0.0, `rgba(255, 240, 200, ${(intensity * 0.72).toFixed(3)})`);
            g.addColorStop(0.28, `rgba(${color}, ${(intensity * 0.44).toFixed(3)})`);
            g.addColorStop(1.0, `rgba(${color}, 0)`);
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);

            // Subtle anamorphic horizontal lens streak on peak flash
            if (intensity > 0.25) {
                const sg = ctx.createLinearGradient(x - radius * 1.4, y, x + radius * 1.4, y);
                sg.addColorStop(0, `rgba(${color}, 0)`);
                sg.addColorStop(0.5, `rgba(255, 215, 145, ${(intensity * 0.34).toFixed(3)})`);
                sg.addColorStop(1, `rgba(${color}, 0)`);
                ctx.fillStyle = sg;
                ctx.fillRect(x - radius * 1.4, y - 5, radius * 2.8, 10);
            }
            ctx.restore();
        }

        // Optional red emergency strobe wash around frame periphery
        if (fxState.strobe && fxState.strobe > 0.01) {
            const rg = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
            rg.addColorStop(0, 'rgba(230, 55, 35, 0)');
            rg.addColorStop(1, `rgba(230, 55, 35, ${(fxState.strobe * 0.22).toFixed(3)})`);
            ctx.fillStyle = rg;
            ctx.fillRect(0, 0, w, h);
        }

        // Subtle documentary lens vignette
        const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, Math.min(w, h) * 0.28, w * 0.5, h * 0.5, Math.max(w, h) * 0.74);
        vig.addColorStop(0.0, 'rgba(10, 12, 16, 0)');
        vig.addColorStop(0.75, 'rgba(10, 12, 16, 0.16)');
        vig.addColorStop(1.0, 'rgba(10, 12, 16, 0.54)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);

        // Fine organic 35mm sensor grain (deterministic per frame)
        const tile = grainTiles[Math.abs(frameIdx) % grainTiles.length];
        const pat = ctx.createPattern(tile, 'repeat');
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
    };
}

// ---------------------------------------------------------------------------
// Main Clip Runner Boot
// ---------------------------------------------------------------------------
async function init() {
    const mod = await import(`/projects/${encodeURIComponent(project)}/clips.js?v=${Date.now()}`);
    if (typeof mod.createClips !== 'function') {
        throw new Error(`projects/${project}/clips.js must export createClips({ THREE, pbr })`);
    }

    const pbr = {
        seededRand,
        createBrushedMetalMaps,
        createConcreteMaps,
        createWireRopeMaps,
        createKnurledMetalMaps,
        createHazardStripeTexture,
        createCastIronMaps
    };

    const defs = mod.createClips({ THREE, pbr });
    const spec = defs[clipId] || Object.values(defs)[0];
    if (!spec) {
        throw new Error(`Clip "${clipId}" not found in projects/${project}/clips.js`);
    }

    const width = spec.width || 960;
    const height = spec.height || 540;
    const fps = spec.fps || 24;
    const duration = spec.duration || 5.0;

    const wrap = document.getElementById('clip-wrap');
    wrap.style.width = `${width}px`;
    wrap.style.height = `${height}px`;

    const glCanvas = document.getElementById('clip-gl');
    const fxCanvas = document.getElementById('clip-fx');

    const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = spec.exposure ?? 1.16;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const envMap = buildIndustrialEnvMap(renderer);
    const drawOptical = createOpticalPass(fxCanvas, width, height);

    const instance = spec.build({ THREE, pbr, width, height, envMap });
    instance.scene.environment = envMap;

    function renderClipFrame(t, frameIdx = 0) {
        const fxState = instance.update(t, instance.camera, width, height) || {};
        renderer.render(instance.scene, instance.camera);
        drawOptical(frameIdx, fxState);
        renderer.getContext().finish();
    }

    window.__CLIP_META__ = { id: clipId, width, height, fps, duration };
    window.renderClipFrame = renderClipFrame;

    renderClipFrame(0, 0);
    window.__CLIP_READY__ = true;
}

init().catch((err) => {
    console.error('[clipRunner] Error:', err);
    window.__CLIP_ERROR__ = err.message;
});
