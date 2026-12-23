// engine/film.js
// Deterministic 9:16 (1080x1920) 24 fps Shared-Engine Director

import * as THREE from 'three';
import { createCelMaterial, getDefaultLightDir } from './shaders/celDyeHatch.js';
import { createOutlinePipeline } from './shaders/outlinePass.js';
import * as gears from './gears.js';
import * as vfx from './vfx.js';
import { createCutoutRig } from './cutoutRig.js';
import { createOverlay } from './overlay.js';
import { createRealClips } from './realClips.js';
import { resolveTheme } from './themes.js';
import { createEpisodeStaging } from './staging.js';

const STAGE_W = 1080;
const STAGE_H = 1920;

const params = new URLSearchParams(window.location.search);
const project = (params.get('project') || '00-sandbox-test').trim().replace(/^=+/, '') || '00-sandbox-test';
const isRenderMode = params.get('render') === '1';
const showSubtitles = params.get('subtitles') !== '0';
const ssParam = parseFloat(params.get('ss') || '');

if (isRenderMode) {
    document.body.classList.add('render-mode');
}

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function smoothstep(e0, e1, x) {
    if (Math.abs(e1 - e0) < 0.0001) return x >= e1 ? 1 : 0;
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
}

// Analytical C1-smooth integration of piecewise-linear masterClock speed curve
function evaluateMasterClock(clockKeys, t) {
    if (!clockKeys || clockKeys.length === 0) return t;
    let phase = 0;
    for (let i = 0; i < clockKeys.length - 1; i++) {
        const k0 = clockKeys[i];
        const k1 = clockKeys[i + 1];
        if (t <= k0.t) break;
        const segEnd = Math.min(t, k1.t);
        const dt = segEnd - k0.t;
        const span = Math.max(0.0001, k1.t - k0.t);
        const s0 = k0.speed;
        const s1 = k0.speed + (k1.speed - k0.speed) * (dt / span);
        phase += 0.5 * (s0 + s1) * dt;
        if (t <= k1.t) return phase;
    }
    const last = clockKeys[clockKeys.length - 1];
    if (t > last.t) phase += last.speed * (t - last.t);
    return phase;
}

function applyCameraEase(easeName, rawU) {
    const u = clamp(rawU, 0, 1);
    switch (easeName) {
        case 'cut':
        case 'hold':
            return 0.0;
        case 'linear':
            return u;
        case 'punch_in':
            return 1.0 - Math.pow(1.0 - u, 3);
        case 'punch_out':
            return u * u * u;
        case 'snap':
            return u < 0.5 ? 16 * Math.pow(u, 5) : 1.0 - Math.pow(-2 * u + 2, 5) * 0.5;
        case 'smooth':
        default:
            return u * u * (3 - 2 * u);
    }
}

function resolveKeyTargetAndOffset(k, defaultVScale, dynamicAnchors, outTarget, outOffset) {
    const baseTarget = new THREE.Vector3(...k.target);
    const s = (k.vScale ?? defaultVScale) / defaultVScale;
    outOffset.set(...k.pos).sub(baseTarget).multiplyScalar(s);

    if (k.followAnchor && dynamicAnchors && dynamicAnchors[k.followAnchor]) {
        const a = dynamicAnchors[k.followAnchor];
        const off = k.targetOffset || [0, 0, 0];
        outTarget.set(a.x + off[0], a.y + off[1], a.z + off[2]);
    } else {
        outTarget.copy(baseTarget);
    }
}

// Smooth orbital camera interpolation with per-key vScale, ease modes, and optional followAnchor
function evaluateCamera(keys, t, defaultVScale, outPos, outTarget, dynamicAnchors) {
    if (!keys || keys.length === 0) {
        outPos.set(0, 1.5, 9.0);
        outTarget.set(0, 0.8, 0);
        return;
    }
    const off0 = new THREE.Vector3();
    const off1 = new THREE.Vector3();
    const t0 = new THREE.Vector3();
    const t1 = new THREE.Vector3();

    if (t <= keys[0].t) {
        resolveKeyTargetAndOffset(keys[0], defaultVScale, dynamicAnchors, outTarget, off0);
        outPos.copy(outTarget).add(off0);
        return;
    }
    const last = keys[keys.length - 1];
    if (t >= last.t) {
        resolveKeyTargetAndOffset(last, defaultVScale, dynamicAnchors, outTarget, off0);
        outPos.copy(outTarget).add(off0);
        return;
    }

    let idx = 0;
    for (let i = 0; i < keys.length - 1; i++) {
        if (t >= keys[i].t && t <= keys[i + 1].t) {
            idx = i;
            break;
        }
    }
    const k0 = keys[idx];
    const k1 = keys[idx + 1];
    const rawU = clamp((t - k0.t) / Math.max(0.0001, k1.t - k0.t), 0, 1);
    const u = applyCameraEase(k0.ease, rawU);

    resolveKeyTargetAndOffset(k0, defaultVScale, dynamicAnchors, t0, off0);
    resolveKeyTargetAndOffset(k1, defaultVScale, dynamicAnchors, t1, off1);
    outTarget.lerpVectors(t0, t1, u);

    // Spherical orbital interpolation around target so camera arcs smoothly around mechanism
    const r0 = off0.length();
    const r1 = off1.length();
    const az0 = Math.atan2(off0.x, off0.z);
    let az1 = Math.atan2(off1.x, off1.z);
    while (az1 - az0 > Math.PI) az1 -= Math.PI * 2;
    while (az1 - az0 < -Math.PI) az1 += Math.PI * 2;

    const y0 = off0.y;
    const y1 = off1.y;
    const r = r0 + (r1 - r0) * u;
    const az = az0 + (az1 - az0) * u;
    const y = y0 + (y1 - y0) * u;
    const horiz = Math.sqrt(Math.max(0.01, r * r - y * y));

    outPos.set(
        outTarget.x + Math.sin(az) * horiz,
        outTarget.y + y,
        outTarget.z + Math.cos(az) * horiz
    );
}

// Deterministic damped-sinusoid lens recoil / mechanical impact shake
function computeCameraShakeOffset(shakes, t, camPos, camTarget, outPosOff, outTargetOff) {
    outPosOff.set(0, 0, 0);
    outTargetOff.set(0, 0, 0);
    if (!Array.isArray(shakes) || shakes.length === 0) return;

    let sx = 0;
    let sy = 0;
    for (let i = 0; i < shakes.length; i++) {
        const s = shakes[i];
        const dur = Math.max(0.04, s.duration ?? 0.22);
        const dt = t - s.t;
        if (dt < 0 || dt > dur) continue;
        const u = dt / dur;
        const env = Math.exp(-u * 5.5) * (1.0 - u);
        const freq = s.freq ?? 36.0;
        const amp = s.intensity ?? 0.08;
        const seed = s.seed ?? (i + 1) * 1.37;
        sx += Math.sin(dt * Math.PI * 2 * freq + seed * 2.1) * amp * env;
        sy += Math.cos(dt * Math.PI * 2 * freq * 1.31 + seed * 3.7) * amp * 0.78 * env;
    }

    if (Math.abs(sx) < 1e-5 && Math.abs(sy) < 1e-5) return;

    const fwd = new THREE.Vector3().subVectors(camTarget, camPos).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
    if (right.lengthSq() < 1e-5) right.set(1, 0, 0);
    else right.normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();

    outPosOff.addScaledVector(right, sx).addScaledVector(up, sy);
    outTargetOff.copy(outPosOff).multiplyScalar(0.45);
}

function createBaseContactShadow(THREE, shadowAlpha = 0.22, isDark = false) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    const rgb = isDark ? '12, 16, 24' : '37, 40, 45';
    const grad = g.createRadialGradient(128, 128, 12, 128, 128, 108); // fades to 0 by UV radius 0.85
    grad.addColorStop(0.0, `rgba(${rgb}, ${shadowAlpha.toFixed(3)})`);
    grad.addColorStop(0.6, `rgba(${rgb}, ${(shadowAlpha * 0.5).toFixed(3)})`);
    grad.addColorStop(1.0, `rgba(${rgb}, 0.0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);

    const tex = new THREE.CanvasTexture(c);
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;

    const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
    });
    const geom = new THREE.PlaneGeometry(7.5, 7.5);
    geom.rotateX(-Math.PI * 0.5);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.y = -0.025;
    mesh.renderOrder = -1;
    mesh.userData.isShadow = true;
    return mesh;
}

function layoutLetterbox(renderer = null, onResizeRender = null) {
    if (isRenderMode) return;
    const stage = document.getElementById('stage');
    const padBottom = 74;
    const scale = Math.max(0.1, Math.min(window.innerWidth / STAGE_W, (window.innerHeight - padBottom) / STAGE_H));
    stage.style.transform = `scale(${scale.toFixed(4)})`;

    // Size preview drawing buffer slightly above physical monitor pixels (1.45x) so trilinear
    // aaMipRT eliminates Chrome's >2:1 downscale shimmer WITHOUT over-softening details!
    if (renderer) {
        const dpr = Math.min(2.5, window.devicePixelRatio || 1);
        const oversample = 1.45;
        const targetW = Math.min(STAGE_W, Math.max(540, Math.round(STAGE_W * scale * dpr * oversample)));
        const targetH = Math.min(STAGE_H, Math.max(960, Math.round(STAGE_H * scale * dpr * oversample)));
        const cur = new THREE.Vector2();
        renderer.getDrawingBufferSize(cur);
        if (Math.abs(cur.x - targetW) > 2 || Math.abs(cur.y - targetH) > 2) {
            renderer.setSize(targetW, targetH, false);
            if (typeof onResizeRender === 'function') onResizeRender();
        }
    }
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

async function init() {
    let curPreviewT = 0;
    layoutLetterbox();

    const blueprint =
        (await fetchJsonSafe(`/projects/${project}/.build/blueprint.json`)) ||
        (await fetchJsonSafe(`/projects/${project}/blueprint.json`));
    if (!blueprint) {
        throw new Error(`Missing blueprint.json for project: ${project}`);
    }
    const voEnvelope =
        (await fetchJsonSafe(`/projects/${project}/.build/vo_envelope.json`)) ||
        (await fetchJsonSafe(`/projects/${project}/vo_envelope.json`));
    const sceneModule = await import(`/projects/${project}/scene.js?v=${Date.now()}`);

    const duration = blueprint.duration || 10.0;
    const camCfg = blueprint.camera || {};
    const far = Math.max(65.0, camCfg.far || 65.0);
    const defaultVScale = camCfg.verticalDistanceScale || 2.15;

    const canvas = document.getElementById('gl-canvas');
    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
    });
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setPixelRatio(1); // Never multiply DPR on top of ssScale
    renderer.setSize(STAGE_W, STAGE_H, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(camCfg.fov || 38, STAGE_W / STAGE_H, camCfg.near || 0.2, far);

    // Track every cel material built by scene.js so film.js drives dye & focus automatically
    const allCelMaterials = [];
    const theme = resolveTheme(blueprint);
    const palette = theme.palette;
    const lighting = theme.lighting || {};
    const lightDir = Array.isArray(lighting.dir) && lighting.dir.length === 3
        ? new THREE.Vector3(...lighting.dir).normalize()
        : getDefaultLightDir(THREE);

    function createProjectCelMaterial(opts = {}) {
        const pair = createCelMaterial(THREE, {
            neutralHex: palette.neutral || '#D6D2CA',
            inkHex: palette.outlineInk || palette.ink || '#25282D',
            shadowMidTint: lighting.shadowMidTint || [0.78, 0.80, 0.84],
            shadowDeepTint: lighting.shadowDeepTint || [0.68, 0.70, 0.75],
            rimColor: lighting.rimColor || '#F6F4EE',
            rimStrength: lighting.rimStrength ?? 0.12,
            far,
            lightDir,
            ...opts
        });
        allCelMaterials.push(pair);
        return pair;
    }

    const sceneCtx = {
        THREE,
        blueprint,
        theme,
        gears,
        vfx,
        math: {
            clamp,
            lerp: (a, b, u) => a + (b - a) * u,
            smoothstep
        },
        addMesh(parent, geom, pair, pos = null, rot = null, name = '') {
            const mat = pair && pair.mat ? pair.mat : pair;
            const m = new THREE.Mesh(geom, mat);
            if (pair && pair.ndMat) m.userData.ndMat = pair.ndMat;
            if (pos) m.position.set(pos[0], pos[1], pos[2]);
            if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
            if (name) m.name = name;
            if (parent) parent.add(m);
            return m;
        },
        createCelMaterial: createProjectCelMaterial
    };

    const mech = sceneModule.createScene(sceneCtx);
    scene.add(mech.root);

    // Pre-update frame 0 once so staging auto-measures accurate Box3 & floor anchors
    mech.update(0, 0, { explode: {}, blueprint });
    scene.updateMatrixWorld(true);

    const staging = createEpisodeStaging({
        THREE,
        blueprint,
        theme,
        project,
        mech,
        createCelMaterial: createProjectCelMaterial
    });
    scene.add(staging.group);

    const baseShadow = createBaseContactShadow(THREE, theme.shadowAlpha, theme.isDark);
    if (staging.config.enabled && !staging.hasCustomStage) {
        baseShadow.position.y = staging.platformTopY + 0.014;
    } else if (mech.metrics && typeof mech.metrics.baseY === 'number') {
        baseShadow.position.y = mech.metrics.baseY - 0.025;
    }
    scene.add(baseShadow);

    const cutoutRig = createCutoutRig(THREE, scene, blueprint, voEnvelope, far, { isDark: theme.isDark });
    const realClips = createRealClips({ project, blueprint, theme });
    const overlay = createOverlay(THREE, blueprint, voEnvelope, cutoutRig, { showSubtitles, theme });

    const ssScale = Number.isFinite(ssParam)
        ? ssParam
        : blueprint.outline?.ssScale ?? 2.0;

    const outlinePipeline = createOutlinePipeline(THREE, renderer, {
        width: STAGE_W,
        height: STAGE_H,
        ssScale,
        outlineCfg: blueprint.outline || {},
        palette,
        background: theme.background,
        colorGrade: theme.colorGrade || blueprint.colorGrade || {},
        far
    });

    await Promise.all([document.fonts.ready, cutoutRig.ready(), realClips.ready()]);

    const camPos = new THREE.Vector3();
    const camTarget = new THREE.Vector3();
    const shakePosOff = new THREE.Vector3();
    const shakeTargetOff = new THREE.Vector3();
    const finalCamTarget = new THREE.Vector3();

    function evaluateExplodes(t) {
        const out = {};
        for (const ex of blueprint.explodeLayers || []) {
            const ramp = ex.rampSec ?? 0.4;
            let f = 0;
            if (t >= ex.start && t <= ex.end) {
                const fi = smoothstep(ex.start, ex.start + ramp, t);
                const fo = smoothstep(ex.end, ex.end - ramp, t);
                f = Math.min(fi, fo);
            }
            out[ex.layer] = {
                factor: f,
                offset: [
                    (ex.offset?.[0] || 0) * f,
                    (ex.offset?.[1] || 0) * f,
                    (ex.offset?.[2] || 0) * f
                ]
            };
        }
        return out;
    }

    function applySectionCuts(t) {
        const cuts = blueprint.sectionCuts || [];
        let cutMode = 0;
        let nx = 0, ny = 0, nz = 1, offset = 100;
        let axisX = 0, axisY = 0, axisZ = 0;
        let wedgeA0 = 0, wedgeA1 = 0;
        const TAU = Math.PI * 2;

        for (const c of cuts) {
            if (t >= c.start && t <= c.end) {
                const ramp = c.rampSec ?? 0.5;
                const fi = smoothstep(c.start, c.start + ramp, t);
                const fo = smoothstep(c.end, c.end - ramp, t);
                const k = Math.min(fi, fo);
                if (k > 0.001) {
                    if (c.mode === 'wedge') {
                        cutMode = 2;
                        axisX = c.axisOrigin?.[0] ?? 0;
                        axisY = c.axisOrigin?.[1] ?? 0;
                        axisZ = c.axisOrigin?.[2] ?? 0;
                        const centerRad = ((c.wedgeCenterDeg ?? 90) * Math.PI) / 180;
                        const halfRad = (((c.wedgeSpanDeg ?? 130) * 0.5) * Math.PI) / 180 * k;
                        wedgeA0 = (((centerRad - halfRad) % TAU) + TAU) % TAU;
                        wedgeA1 = (((centerRad + halfRad) % TAU) + TAU) % TAU;
                    } else {
                        cutMode = 1;
                        nx = c.normal?.[0] ?? 0;
                        ny = c.normal?.[1] ?? 0;
                        nz = c.normal?.[2] ?? 1;
                        const closed = c.offsetClosed ?? 4.0;
                        const open = c.offsetOpen ?? 0.05;
                        offset = closed + (open - closed) * k;
                    }
                }
            }
        }

        for (const pair of mech.cuttablePairs || []) {
            pair.mat.uniforms.uCutMode.value = cutMode;
            pair.mat.uniforms.uCutPlane.value.set(nx, ny, nz, offset);
            pair.mat.uniforms.uCutAxisOrigin.value.set(axisX, axisY, axisZ);
            pair.mat.uniforms.uWedgeAngles.value.set(wedgeA0, wedgeA1);
        }
    }

    function applyDyeAndFocus(t) {
        const dyes = blueprint.dyeEvents || [];
        const focusList = blueprint.focusModes || [];

        // Compute active focus dim weight & kept systems
        let focusFactor = 0;
        let kept = null;
        for (const fm of focusList) {
            if (t >= fm.start && t <= fm.end) {
                const ramp = fm.rampSec ?? 0.3;
                focusFactor = Math.min(smoothstep(fm.start, fm.start + ramp, t), smoothstep(fm.end, fm.end - ramp, t));
                kept = new Set(fm.keepSystems || []);
            }
        }

        for (const pair of allCelMaterials) {
            const sys = pair.system || 'neutral';
            let rad = 0;
            let ox = 0, oy = 0, oz = 0;

            for (const d of dyes) {
                if (d.system !== sys) continue;
                if (t >= d.start && t <= (d.end ?? duration)) {
                    const u = clamp((t - d.start) / Math.max(0.05, d.duration || 1.0), 0, 1);
                    const fadeOut = d.end ? smoothstep(d.end, d.end - 0.35, t) : 1.0;
                    rad = Math.max(rad, smoothstep(0, 1, u) * (d.maxRadius || 8.0) * fadeOut);
                    ox = d.origin?.[0] || 0;
                    oy = d.origin?.[1] || 0;
                    oz = d.origin?.[2] || 0;
                }
            }

            pair.mat.uniforms.uDyeOrigin.value.set(ox, oy, oz);
            pair.mat.uniforms.uDyeRadius.value = rad;
            pair.mat.uniforms.uFocusNeutral.value = kept && !kept.has(sys) ? focusFactor : 0.0;
        }
    }

    function renderAtTime(t) {
        const safeT = clamp(t, 0, duration);
        curPreviewT = safeT;
        const clockPhase = evaluateMasterClock(blueprint.masterClock, safeT);
        const explodeState = evaluateExplodes(safeT);

        // 1. Update procedural 3D mechanism, staging props & dynamicAnchors
        mech.update(safeT, clockPhase, { explode: explodeState, blueprint });
        staging.update(safeT, clockPhase, camera);
        scene.updateMatrixWorld(true);

        // 2. Update camera along smooth/snappy orbital spline + deterministic impact shakes
        evaluateCamera(blueprint.cameraKeys, safeT, defaultVScale, camPos, camTarget, mech.dynamicAnchors);
        computeCameraShakeOffset(blueprint.cameraShakes, safeT, camPos, camTarget, shakePosOff, shakeTargetOff);
        camera.position.copy(camPos).add(shakePosOff);
        finalCamTarget.copy(camTarget).add(shakeTargetOff);
        camera.lookAt(finalCamTarget);
        camera.updateMatrixWorld(true);

        if (typeof mech.afterCamera === 'function') {
            mech.afterCamera(safeT, camera);
        }

        // 2b. Subtle deterministic background parallax driven by camera orbit
        const par = theme.background.parallax || 0;
        if (par > 0.0001) {
            const dx = camPos.x - camTarget.x;
            const dy = camPos.y - camTarget.y;
            const dz = camPos.z - camTarget.z;
            const az = Math.atan2(dx, dz);
            const el = Math.atan2(dy, Math.max(0.1, Math.hypot(dx, dz)));
            outlinePipeline.updateBackgroundParallax(az * 240.0 * par, -el * 240.0 * par);
        }

        // 3. Update cutaway, dye, focus, and fluid streams
        applySectionCuts(safeT);
        applyDyeAndFocus(safeT);
        for (const fs of mech.flowStreams || []) {
            if (fs.mat && fs.mat.uniforms.uFlowPhase && !fs.manual && fs.speedScale !== 0) {
                fs.mat.uniforms.uFlowPhase.value = clockPhase * (fs.speedScale ?? 1.2);
            }
        }

        // 4. Update 2D Cutout characters (Leo & Asker)
        cutoutRig.update(safeT, mech.dynamicAnchors, camera);

        // 4b. Update Real-Life Footage Overlay ("card" / "split_top") before 3D pass
        //     so characters can promote cleanly in front of any active clip (z-index 19 > 18)
        const clipState = realClips.update(safeT);
        cutoutRig.setCardMeshVisible(!clipState.active);

        // 5. Render 3D cel + 2x supersampled own-colour outline pass (blob shadows stay in 3D)
        outlinePipeline.render(scene, camera);

        // 5b. Render characters in front of active clips on #characters-fg-canvas
        cutoutRig.renderForeground(camera, clipState.active);

        // 6. Update HTML/SVG overlay (Hook, FIG, 3D leaders, Live Gauges, Peek-In, subtitles)
        overlay.update(safeT, camera, mech.dynamicAnchors, mech.metrics, clipState);

        if (isRenderMode) {
            renderer.getContext().finish();
        }
    }

    async function renderAtTimeAsync(t) {
        const safeT = clamp(t, 0, duration);
        await realClips.prepareAtTime(safeT);
        renderAtTime(safeT);
    }

    window.DURATION = duration;
    window.BLUEPRINT = blueprint;
    window.renderAtTime = renderAtTime;
    window.renderAtTimeAsync = renderAtTimeAsync;
    window.getAuditMeta = () => ({
        project,
        leoScreenHeightPct: cutoutRig.getLeoScreenHeightPct()
    });

    if (!isRenderMode) {
        layoutLetterbox(renderer);
        window.addEventListener('resize', () => layoutLetterbox(renderer, () => renderAtTime(curPreviewT)));
    }

    // Render Frame 0 before marking ready
    await renderAtTimeAsync(0);
    window.__APP_READY__ = true;

    // Interactive Dev HUD Controls (only outside ?render=1)
    if (!isRenderMode) {
        const btnPlay = document.getElementById('btn-play');
        const btnRestart = document.getElementById('btn-restart');
        const btnMark = document.getElementById('btn-mark');
        const btnSafeZone = document.getElementById('btn-safe-zone');
        const stageEl = document.getElementById('stage');
        const selSpeed = document.getElementById('dev-speed-preset');
        const btnSavePreset = document.getElementById('btn-save-preset');
        const scrub = document.getElementById('dev-scrub');
        const status = document.getElementById('dev-status');

        scrub.max = String(duration);
        let playing = false;
        let curT = 0;
        let lastTs = performance.now();

        const PREVIEW_PRESETS = {
            none: 1.0,
            snappy: 1.08,
            reels: 1.15,
            fast: 1.20,
            turbo: 1.25
        };

        function resolvePreviewSpeed(presetKey) {
            if (presetKey === 'shorts') {
                return duration > 58.5 ? Math.min(1.35, duration / 58.5) : 1.0;
            }
            return PREVIEW_PRESETS[presetKey] ?? 1.0;
        }

        // Initialize from URL ?preset=... or saved director.json postProcess.speedPreset
        const urlPreset = (params.get('preset') || '').trim().toLowerCase();
        const savedPreset = String(blueprint.postProcess?.speedPreset || 'none').trim().toLowerCase();
        let activePreset = (urlPreset && (urlPreset in PREVIEW_PRESETS || urlPreset === 'shorts'))
            ? urlPreset
            : (savedPreset in PREVIEW_PRESETS || savedPreset === 'shorts')
                ? savedPreset
                : 'none';
        let playbackSpeed = resolvePreviewSpeed(activePreset);

        if (selSpeed) {
            selSpeed.value = activePreset;
            // Show exact computed multiplier on Shorts option
            const shortsOpt = selSpeed.querySelector('option[value="shorts"]');
            if (shortsOpt) {
                const sSpd = resolvePreviewSpeed('shorts');
                shortsOpt.textContent = sSpd > 1.005 ? `Shorts ≤58.5s (${sSpd.toFixed(2)}x)` : 'Shorts ≤58.5s (1.00x)';
            }
        }

        // Optional preview audio (prefers mastered mix, falls back to raw audio.wav)
        const audioEl = new Audio();
        audioEl.preload = 'auto';
        audioEl.preservesPitch = true;
        audioEl.mozPreservesPitch = true;
        audioEl.webkitPreservesPitch = true;
        audioEl.playbackRate = playbackSpeed;
        let hasAudio = false;
        for (const candidate of [
            `/projects/${project}/out/master.wav`,
            `/projects/${project}/input/audio.wav`,
            `/projects/${project}/audio.wav`
        ]) {
            try {
                const head = await fetch(candidate, { method: 'HEAD' });
                if (head.ok) {
                    audioEl.src = candidate;
                    hasAudio = true;
                    break;
                }
            } catch { }
        }

        function applyPreviewPreset(nextPreset) {
            activePreset = nextPreset;
            playbackSpeed = resolvePreviewSpeed(activePreset);
            if (hasAudio) {
                audioEl.preservesPitch = true;
                audioEl.playbackRate = playbackSpeed;
            }
            updateStatus(curT);
        }

        function updateStatus(t) {
            const leoPct = Math.round(cutoutRig.getLeoScreenHeightPct() * 100);
            if (playbackSpeed > 1.005) {
                const effDur = duration / playbackSpeed;
                status.textContent = `t=${t.toFixed(1)}s | ${effDur.toFixed(1)}s (${playbackSpeed.toFixed(2)}x) | Leo=${leoPct}%H`;
            } else {
                status.textContent = `t=${t.toFixed(2)}s / ${duration.toFixed(1)}s | Leo=${leoPct}%H`;
            }
            scrub.value = String(t);
        }

        function setPlaying(next) {
            playing = next;
            btnPlay.textContent = playing ? 'Pause' : 'Play';
            lastTs = performance.now();
            if (hasAudio) {
                audioEl.preservesPitch = true;
                audioEl.playbackRate = playbackSpeed;
                if (playing) {
                    audioEl.currentTime = curT;
                    audioEl.play().catch(() => { });
                } else {
                    audioEl.pause();
                }
            }
        }

        if (selSpeed) {
            selSpeed.addEventListener('change', () => {
                applyPreviewPreset(selSpeed.value);
                selSpeed.blur();
            });
        }

        if (btnSavePreset) {
            btnSavePreset.addEventListener('click', async () => {
                btnSavePreset.disabled = true;
                btnSavePreset.textContent = '...';
                try {
                    const res = await fetch('/__api/save-speed-preset', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ project, speedPreset: activePreset })
                    });
                    if (!res.ok) throw new Error(`HTTP ${res.status}`);
                    btnSavePreset.textContent = 'Saved!';
                    setTimeout(() => {
                        btnSavePreset.textContent = 'Save';
                        btnSavePreset.disabled = false;
                    }, 1400);
                } catch (err) {
                    console.error('[Save Preset Error]', err);
                    btnSavePreset.textContent = 'Err';
                    setTimeout(() => {
                        btnSavePreset.textContent = 'Save';
                        btnSavePreset.disabled = false;
                    }, 1600);
                }
            });
        }

        btnPlay.addEventListener('click', () => setPlaying(!playing));
        btnRestart.addEventListener('click', () => {
            curT = 0;
            if (hasAudio) audioEl.currentTime = 0;
            renderAtTime(0);
            updateStatus(0);
        });
        function toggleSafeZone() {
            if (!stageEl) return;
            const on = stageEl.classList.toggle('show-safe-zone');
            if (btnSafeZone) btnSafeZone.classList.toggle('active', on);
        }
        if (btnSafeZone) {
            btnSafeZone.addEventListener('click', toggleSafeZone);
        }
        btnMark.addEventListener('click', () => {
            console.log(`[MARK] t=${curT.toFixed(3)}s | Leo=${(cutoutRig.getLeoScreenHeightPct() * 100).toFixed(1)}%H`);
        });
        scrub.addEventListener('input', () => {
            curT = parseFloat(scrub.value);
            if (hasAudio) audioEl.currentTime = curT;
            renderAtTime(curT);
            updateStatus(curT);
        });
        window.addEventListener('keydown', (e) => {
            if (e.code === 'Space' && document.activeElement !== selSpeed) {
                e.preventDefault();
                setPlaying(!playing);
            } else if ((e.key === 's' || e.key === 'S') && document.activeElement !== selSpeed) {
                toggleSafeZone();
            } else if (e.key === 'm' || e.key === 'M') {
                console.log(`[MARK] t=${curT.toFixed(3)}s | Leo=${(cutoutRig.getLeoScreenHeightPct() * 100).toFixed(1)}%H`);
            }
        });

        function tick(now) {
            const dt = (now - lastTs) / 1000;
            lastTs = now;
            if (playing) {
                if (hasAudio && !audioEl.paused && Number.isFinite(audioEl.currentTime)) {
                    // Keep visual frames locked tightly to pitch-preserved audio clock at any speed preset!
                    curT = audioEl.currentTime;
                } else {
                    curT += dt * playbackSpeed;
                }
                if (curT >= duration) {
                    if (blueprint.ending?.mode === 'seamless_loop') {
                        curT = curT % duration;
                        if (hasAudio) audioEl.currentTime = curT;
                    } else {
                        curT = duration;
                        setPlaying(false);
                    }
                }
                renderAtTime(curT);
                updateStatus(curT);
            }
            requestAnimationFrame(tick);
        }
        updateStatus(0);
        requestAnimationFrame(tick);
    }
}

init().catch((err) => {
    console.error('[Engine Init Error]', err);
    const status = document.getElementById('dev-status');
    if (status) status.textContent = `ERROR: ${err.message}`;
});