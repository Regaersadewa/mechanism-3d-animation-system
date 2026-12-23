// engine/cutoutRig.js
// Deterministic 2D Cutout Character Rig in 3D space (Leo + Asker)
// Supports: 3-layer CanvasTexture compositing, Cylindrical Billboarding, Paper Flip 180°,
// Talk Bounce, 4-mouth lip-sync, Paper Hop, Dive-In scale transition, Miniature screen-height lock,
// and outline-safe Blob Shadow.

import { createCutoutMaterials } from './shaders/celDyeHatch.js';

const CANVAS_W = 512;
const CANVAS_H = 768;
// Mandatory PNG foot-pivot rule: feet touch Y = 720px on 512x768 canvas
const FOOT_OFFSET_FRAC = (CANVAS_H - 720) / CANVAS_H; // 0.0625
const PLANE_ASPECT = CANVAS_W / CANVAS_H; // 2/3

const MOUTH_NAMES = ['closed', 'small', 'round_o', 'wide_a'];

function resolveAskerId(rawId) {
    if (typeof rawId === 'string') {
        const clean = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
        if (clean) return clean;
    }
    return 'asker_base';
}

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
}

function loadImageSafe(url) {
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

// Deterministic fallback speech envelope from subtitles when vo_envelope.json is not yet generated
export function sampleSpeechActivity(blueprint, voEnvelope, speaker, t) {
    const fps = blueprint.fps || 24;
    const frame = Math.max(0, Math.floor(t * fps));

    if (voEnvelope && Array.isArray(voEnvelope[speaker]) && voEnvelope[speaker].length > 0) {
        const idx = Math.min(frame, voEnvelope[speaker].length - 1);
        const rec = voEnvelope[speaker][idx];
        return {
            mouth: clamp(Math.round(rec.mouth ?? 0), 0, 3),
            bounce: clamp(rec.bounce ?? 0, 0, 1)
        };
    }

    // Fallback: derive deterministic lip-sync & bounce from active subtitle words
    const subs = blueprint.subtitles || [];
    for (let i = subs.length - 1; i >= 0; i--) {
        const chunk = subs[i];
        if ((chunk.speaker || 'leo') !== speaker) continue;
        if (t < chunk.start || t > chunk.end) continue;
        const words = chunk.words || [];
        for (let w = 0; w < words.length; w++) {
            const wd = words[w];
            if (t >= wd.s && t <= wd.e) {
                const u = (t - wd.s) / Math.max(0.05, wd.e - wd.s);
                const env = Math.sin(u * Math.PI);
                const text = (wd.w || '').toLowerCase();
                let mouth = 1;
                if (/[o0u]/.test(text) && u > 0.25 && u < 0.75) mouth = 2;
                else if (/[aei]/.test(text) && env > 0.65) mouth = 3;
                else if (env < 0.2) mouth = 0;
                const bounce = env * (wd.emphasis ? 1.0 : 0.72);
                return { mouth, bounce };
            }
        }
    }
    return { mouth: 0, bounce: 0 };
}

// Deterministic natural blink every ~3.4s (lasts 3 frames = 0.125s)
function isBlinking(t, seedOffset = 0) {
    const period = 3.45;
    const phase = (t + seedOffset) % period;
    return phase > 3.22 && phase < 3.35;
}

function createBlobShadowMesh(THREE, isDark = false) {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const rgb = isDark ? '10, 14, 22' : '37, 40, 45';
    const maxA = isDark ? 0.52 : 0.34;
    const grad = g.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size * 0.44);
    grad.addColorStop(0.0, `rgba(${rgb}, ${maxA})`);
    grad.addColorStop(0.55, `rgba(${rgb}, ${(maxA * 0.48).toFixed(3)})`);
    grad.addColorStop(1.0, `rgba(${rgb}, 0.0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(c);
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;

    const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        opacity: 0.9
    });

    const geom = new THREE.PlaneGeometry(1.0, 0.65);
    geom.rotateX(-Math.PI * 0.5);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.renderOrder = -1;
    mesh.userData.isShadow = true;
    return mesh;
}

function drawFallbackSprite(ctx, charName, pose, eye, mouthIdx) {
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    const isLeo = charName === 'leo';
    const bodyCol = isLeo ? '#D8C9B0' : '#8A97D4';
    const pantsCol = '#3D4552';
    const ink = '#25282D';

    // Legs (touching Y = 720)
    ctx.fillStyle = pantsCol;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(188, 520, 56, 200, 18);
    ctx.roundRect(268, 520, 56, 200, 18);
    ctx.fill();
    ctx.stroke();

    // Torso
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.roundRect(156, 300, 200, 240, 34);
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.fillStyle = '#F0D8C0';
    ctx.beginPath();
    ctx.arc(256, 198, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Safety goggles for Leo
    if (isLeo) {
        ctx.fillStyle = '#CCA95C';
        ctx.beginPath();
        ctx.roundRect(178, 118, 156, 42, 16);
        ctx.fill();
        ctx.stroke();
    }

    // Eyes
    ctx.fillStyle = ink;
    if (eye === 'blink') {
        ctx.fillRect(212, 196, 28, 7);
        ctx.fillRect(274, 196, 28, 7);
    } else {
        const r = eye === 'wide' ? 13 : 9;
        ctx.beginPath();
        ctx.arc(226, 196, r, 0, Math.PI * 2);
        ctx.arc(286, 196, r, 0, Math.PI * 2);
        ctx.fill();
    }

    // Mouth (4 basic shapes)
    ctx.fillStyle = ink;
    if (mouthIdx === 0) {
        ctx.fillRect(236, 242, 40, 7);
    } else if (mouthIdx === 1) {
        ctx.beginPath();
        ctx.roundRect(236, 236, 40, 18, 8);
        ctx.fill();
    } else if (mouthIdx === 2) {
        ctx.beginPath();
        ctx.arc(256, 245, 16, 0, Math.PI * 2);
        ctx.fill();
    } else {
        ctx.beginPath();
        ctx.roundRect(228, 232, 56, 30, 12);
        ctx.fill();
    }

    // Pose badge text for sandbox debugging
    ctx.fillStyle = ink;
    ctx.font = 'bold 34px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isLeo ? 'LEO' : 'ASKER', 256, 395);
    ctx.font = 'bold 26px monospace';
    ctx.fillText((pose || 'idle').toUpperCase(), 256, 442);
}

class CutoutActor {
    constructor(THREE, name, far, opts = {}) {
        this.THREE = THREE;
        this.name = name;
        this.hueDeg = Number(opts.hueDeg || 0);
        this.assetDir = opts.assetDir || (name === 'leo' ? '/assets/leo' : '/assets/asker_base');
        this.fallbackMouthDir = name === 'leo' ? '/assets/leo/mouth' : '/assets/asker_base/mouth';
        this.sprites = { body: {}, eyes: {}, mouth: {} };
        this.lastCompositeKey = '';
        this.currentScreenHeightPct = 0;

        this.canvas = document.createElement('canvas');
        this.canvas.width = CANVAS_W;
        this.canvas.height = CANVAS_H;
        this.ctx = this.canvas.getContext('2d');

        this.texture = new THREE.CanvasTexture(this.canvas);
        this.texture.colorSpace = THREE.NoColorSpace; // Raw sRGB match with NoToneMapping
        this.texture.generateMipmaps = false;
        this.texture.minFilter = THREE.LinearFilter;
        this.texture.magFilter = THREE.LinearFilter;

        const { mat, ndMat } = createCutoutMaterials(THREE, this.texture, far);
        this.mat = mat;
        this.ndMat = ndMat;

        // Geometry: width = 2/3, height = 1.0, shifted so Y = 0 sits exactly at feet (Y = 720px)
        const geom = new THREE.PlaneGeometry(PLANE_ASPECT, 1.0);
        geom.translate(0, 0.5 - FOOT_OFFSET_FRAC, 0);

        this.cardMesh = new THREE.Mesh(geom, mat);
        this.cardMesh.userData.ndMat = ndMat;
        this.cardMesh.userData.isCutout = true;

        this.tiltPivot = new THREE.Group();
        this.tiltPivot.add(this.cardMesh);

        this.billboardPivot = new THREE.Group();
        this.billboardPivot.add(this.tiltPivot);

        this.blobShadow = createBlobShadowMesh(THREE, Boolean(opts.isDark));

        this.group = new THREE.Group();
        this.group.add(this.billboardPivot);
        this.group.add(this.blobShadow);
        this.group.visible = false;
    }

    async preload(cues) {
        const bodySet = new Set(['idle', 'hop']);
        const eyeSet = new Set(['neutral', 'blink', 'wide', 'squint']);

        for (const c of cues || []) {
            if (c.pose) bodySet.add(c.pose);
            if (c.eye) eyeSet.add(c.eye);
        }

        const baseDir = this.assetDir;
        const tasks = [];

        for (const pose of bodySet) {
            tasks.push(
                loadImageSafe(`${baseDir}/body/${pose}.png`).then((img) => {
                    if (img) this.sprites.body[pose] = img;
                })
            );
        }
        if (this.name === 'leo') {
            for (const eye of eyeSet) {
                tasks.push(
                    loadImageSafe(`${baseDir}/eyes/${eye}.png`).then((img) => {
                        if (img) this.sprites.eyes[eye] = img;
                    })
                );
            }
        }
        for (const m of MOUTH_NAMES) {
            tasks.push(
                loadImageSafe(`${baseDir}/mouth/${m}.png`).then(async (img) => {
                    if (img) {
                        this.sprites.mouth[m] = img;
                    } else if (`${baseDir}/mouth` !== this.fallbackMouthDir) {
                        const fb = await loadImageSafe(`${this.fallbackMouthDir}/${m}.png`);
                        if (fb) this.sprites.mouth[m] = fb;
                    }
                })
            );
        }

        await Promise.all(tasks);
    }

    composite(pose, eye, mouthIdx) {
        const key = `${pose}|${eye}|${mouthIdx}`;
        if (key === this.lastCompositeKey) return;
        this.lastCompositeKey = key;

        const bodyImg = this.sprites.body[pose] || this.sprites.body.idle || null;
        if (!bodyImg) {
            drawFallbackSprite(this.ctx, this.name, pose, eye, mouthIdx);
            this.texture.needsUpdate = true;
            return;
        }

        this.ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
        this.ctx.save();
        if (Math.abs(this.hueDeg) > 0.5) {
            this.ctx.filter = `hue-rotate(${this.hueDeg.toFixed(1)}deg)`;
        }
        this.ctx.drawImage(bodyImg, 0, 0, CANVAS_W, CANVAS_H);
        this.ctx.restore();

        const eyeImg = this.sprites.eyes[eye] || this.sprites.eyes.neutral;
        if (eyeImg) {
            this.ctx.drawImage(eyeImg, 0, 0, CANVAS_W, CANVAS_H);
        }
        const mouthImg = this.sprites.mouth[MOUTH_NAMES[mouthIdx]] || this.sprites.mouth.closed;
        if (mouthImg) {
            this.ctx.drawImage(mouthImg, 0, 0, CANVAS_W, CANVAS_H);
        }
        this.texture.needsUpdate = true;
    }

    update(t, cues, dynamicAnchors, camera, blueprint, voEnvelope) {
        if (!cues || cues.length === 0) {
            this.group.visible = false;
            this.currentScreenHeightPct = 0;
            return;
        }

        // Find active 3D cue (ignore peek_in which is rendered by overlay.js)
        let activeIdx = -1;
        for (let i = cues.length - 1; i >= 0; i--) {
            const c = cues[i];
            if (c.mode === 'peek_in') continue;
            if (t >= c.start && t <= c.end + 0.0001) {
                activeIdx = i;
                break;
            }
        }

        if (activeIdx === -1) {
            this.group.visible = false;
            this.currentScreenHeightPct = 0;
            return;
        }

        const cue = cues[activeIdx];
        const prevCue = activeIdx > 0 ? cues[activeIdx - 1] : null;
        this.group.visible = true;

        const getAnchorPos = (name) => {
            if (name && dynamicAnchors && dynamicAnchors[name]) {
                return dynamicAnchors[name];
            }
            return new this.THREE.Vector3(0, 0, 0);
        };

        const pos = new this.THREE.Vector3();
        let hopArc = 0;
        let tiltZ = 0;
        let squashY = 1.0;
        let squashX = 1.0;
        let pose = cue.pose || 'idle';
        let targetWorldHeight = cue.worldHeight || 1.6;
        const fovRad = (camera.fov * Math.PI) / 180;

        const computeHeightFromScreenPct = (worldPos, pct) => {
            const dist = Math.max(0.5, camera.position.distanceTo(worldPos));
            const visibleH = 2.0 * dist * Math.tan(fovRad * 0.5);
            return visibleH * pct;
        };

        if (cue.mode === 'dive_in') {
            const u = clamp((t - cue.start) / Math.max(0.05, cue.end - cue.start), 0, 1);
            const easeU = smoothstep(0, 1, u);
            const fromP = getAnchorPos(cue.fromAnchor);
            const toP = getAnchorPos(cue.toAnchor);
            pos.lerpVectors(fromP, toP, easeU);

            const arcH = cue.hopArcHeight ?? 0.85;
            hopArc = 4.0 * u * (1.0 - u) * arcH;
            const dirSign = toP.x >= fromP.x ? -1 : 1;
            tiltZ = Math.sin(u * Math.PI) * 0.14 * dirSign; // ±8 degrees
            pose = cue.pose || 'hop';

            const startH = cue.fromWorldHeight ?? 1.75;
            const endH = computeHeightFromScreenPct(toP, cue.toScreenHeightPct ?? 0.18);
            // Slight pop scale right at landing
            const pop = u > 0.85 ? 1.0 + Math.sin(((u - 0.85) / 0.15) * Math.PI) * 0.12 : 1.0;
            targetWorldHeight = (startH + (endH - startH) * easeU) * pop;
        } else if (cue.mode === 'drop_in') {
            const anchorP = getAnchorPos(cue.anchor);
            pos.copy(anchorP);
            const dropDur = Math.max(0.12, cue.dropDurSec ?? 0.42);
            const elapsed = t - cue.start;
            const dropH = cue.dropHeight ?? 2.4;
            if (elapsed < dropDur) {
                const u = clamp(elapsed / dropDur, 0, 1);
                // Gravity accelerate in, then crisp landing squash
                hopArc = (1.0 - u * u) * dropH;
                pose = u < 0.85 ? 'hop' : (cue.pose || 'idle');
                tiltZ = Math.sin(u * Math.PI) * 0.08;
            } else if (elapsed < dropDur + 0.18) {
                const bu = (elapsed - dropDur) / 0.18;
                const sq = Math.sin(bu * Math.PI) * 0.12;
                squashY = 1.0 - sq;
                squashX = 1.0 + sq * 0.85;
            }
            targetWorldHeight = cue.screenHeightPct
                ? computeHeightFromScreenPct(pos, cue.screenHeightPct)
                : (cue.worldHeight ?? 1.72);
        } else if (cue.mode === 'peek_out') {
            const anchorP = getAnchorPos(cue.anchor);
            pos.copy(anchorP);
            const slideDur = Math.max(0.1, cue.peekDurSec ?? 0.28);
            const inU = smoothstep(0, slideDur, t - cue.start);
            const outU = smoothstep(0, slideDur, cue.end - t);
            const k = Math.min(inU, outU);
            const fromOff = cue.slideFromOffset || [-0.48, 0, -0.06];
            pos.x += fromOff[0] * (1.0 - k);
            pos.y += fromOff[1] * (1.0 - k);
            pos.z += fromOff[2] * (1.0 - k);
            tiltZ = (1.0 - k) * (fromOff[0] < 0 ? 0.18 : -0.18);
            pose = cue.pose || 'peeking';
            targetWorldHeight = cue.screenHeightPct
                ? computeHeightFromScreenPct(pos, cue.screenHeightPct)
                : (cue.worldHeight ?? 1.65);
        } else {
            const anchorP = getAnchorPos(cue.anchor);
            pos.copy(anchorP);

            // Optional Paper Hop from previous cue's anchor
            const hopDur = cue.hopFromPrevSec || 0;
            const elapsed = t - cue.start;
            if (hopDur > 0 && prevCue && elapsed < hopDur) {
                const prevAnchorName = prevCue.toAnchor || prevCue.anchor;
                const fromP = getAnchorPos(prevAnchorName);
                const u = clamp(elapsed / hopDur, 0, 1);
                const easeU = smoothstep(0, 1, u);
                pos.lerpVectors(fromP, anchorP, easeU);
                hopArc = 4.0 * u * (1.0 - u) * (cue.hopArcHeight ?? 0.55);
                const dirSign = anchorP.x >= fromP.x ? -1 : 1;
                tiltZ = Math.sin(u * Math.PI) * 0.14 * dirSign;
                pose = 'hop';
            }

            if (cue.mode === 'miniature') {
                targetWorldHeight = computeHeightFromScreenPct(pos, cue.screenHeightPct ?? 0.18);
            } else {
                targetWorldHeight = cue.worldHeight ?? 1.75;
            }
        }

        // Optional local anchor offset [dx, dy, dz]
        if (Array.isArray(cue.offset) && cue.offset.length === 3) {
            pos.x += cue.offset[0];
            pos.y += cue.offset[1];
            pos.z += cue.offset[2];
        }

        // Deterministic physical sway when riding a moving mechanical part
        if (cue.attach === 'dynamic_ride') {
            tiltZ += Math.sin(t * 7.5) * 0.055;
            const rideBob = Math.sin(t * 15.0) * 0.025;
            squashY *= 1.0 + rideBob;
            squashX *= 1.0 - rideBob * 0.7;
        }

        // Place root group at ground/anchor position; jump height lifts only the card
        this.group.position.copy(pos);
        this.billboardPivot.position.set(0, hopArc, 0);

        // Cylindrical Billboarding (locked vertical Y axis)
        const dx = camera.position.x - pos.x;
        const dz = camera.position.z - pos.z;
        const baseYaw = Math.atan2(dx, dz);

        // Paper Flip 180° over 5 frames (~0.208s at 24 fps) when facing changes
        const targetFlip = cue.facing === 'left' ? Math.PI : 0.0;
        let flipAngle = targetFlip;
        if (prevCue && prevCue.facing && prevCue.facing !== cue.facing) {
            const flipDur = 5 / (blueprint.fps || 24);
            const uFlip = clamp((t - cue.start) / flipDur, 0, 1);
            const prevFlip = prevCue.facing === 'left' ? Math.PI : 0.0;
            flipAngle = prevFlip + (targetFlip - prevFlip) * smoothstep(0, 1, uFlip);
        }

        this.billboardPivot.rotation.set(0, baseYaw + flipAngle, 0);
        this.tiltPivot.rotation.set(0, 0, tiltZ);

        // Speech Talk Bounce + Lip-Sync + Deterministic Blink
        const speech = sampleSpeechActivity(blueprint, voEnvelope, this.name, t);
        const bounceY = (1.0 + 0.06 * speech.bounce) * squashY;
        const bounceX = (1.0 - 0.05 * speech.bounce) * squashX;
        this.cardMesh.scale.set(targetWorldHeight * bounceX, targetWorldHeight * bounceY, 1.0);

        // Contact Blob Shadow right beneath feet (shrinks & softens during Paper Hop)
        const shadowScale = targetWorldHeight * 0.52 * clamp(1.0 - hopArc * 0.32, 0.35, 1.0);
        this.blobShadow.position.set(0, 0.008, 0);
        this.blobShadow.scale.set(shadowScale, 1.0, shadowScale);
        this.blobShadow.material.opacity = clamp(0.85 - hopArc * 0.45, 0.2, 0.85);

        // Record live screen height percentage for audit watermark
        const camDist = Math.max(0.5, camera.position.distanceTo(pos));
        const visH = 2.0 * camDist * Math.tan(fovRad * 0.5);
        this.currentScreenHeightPct = targetWorldHeight / Math.max(0.001, visH);

        // Composite 3-layer texture
        let eye = cue.eye || 'neutral';
        if (eye === 'neutral' && isBlinking(t, this.name === 'leo' ? 0.4 : 1.7)) {
            eye = 'blink';
        }
        this.composite(pose, eye, speech.mouth);
    }
}

export function createCutoutRig(THREE, scene, blueprint, voEnvelope, far = 65.0, opts = {}) {
    const isDark = Boolean(opts.isDark);
    const chars = blueprint.characters || {};
    const askerHueDeg = Number(chars.askerHueDeg || 0);
    const askerId = resolveAskerId(chars.askerId);

    const leo = new CutoutActor(THREE, 'leo', far, { isDark, assetDir: '/assets/leo' });
    const asker = new CutoutActor(THREE, 'asker', far, {
        isDark,
        hueDeg: askerHueDeg,
        assetDir: `/assets/${askerId}`
    });
    scene.add(leo.group);
    scene.add(asker.group);

    async function ready() {
        await Promise.all([
            leo.preload(chars.leo || []),
            asker.preload(chars.asker || [])
        ]);
    }

    const actors = [leo, asker];
    const fgCanvas = typeof document !== 'undefined' ? document.getElementById('characters-fg-canvas') : null;
    const fgCtx = fgCanvas ? fgCanvas.getContext('2d') : null;
    const STAGE_W = 1080;
    const STAGE_H = 1920;
    const halfW = PLANE_ASPECT * 0.5;
    const yTop = 1.0 - FOOT_OFFSET_FRAC;
    const yBot = -FOOT_OFFSET_FRAC;
    const vTL = new THREE.Vector3();
    const vTR = new THREE.Vector3();
    const vBL = new THREE.Vector3();
    const vPos = new THREE.Vector3();

    function projectStage(vec3, camera) {
        vec3.project(camera);
        return {
            x: (vec3.x * 0.5 + 0.5) * STAGE_W,
            y: (-vec3.y * 0.5 + 0.5) * STAGE_H,
            z: vec3.z
        };
    }

    function setCardMeshVisible(visible) {
        for (const actor of actors) {
            actor.cardMesh.visible = visible;
        }
    }

    function renderForeground(camera, active) {
        if (!fgCtx) return;
        fgCtx.setTransform(1, 0, 0, 1, 0, 0);
        fgCtx.clearRect(0, 0, STAGE_W, STAGE_H);
        if (!active) return;

        camera.updateMatrixWorld(true);

        // Sort visible actors back-to-front relative to camera
        const drawList = [];
        for (const actor of actors) {
            if (!actor.group.visible) continue;
            actor.group.updateMatrixWorld(true);
            vPos.setFromMatrixPosition(actor.cardMesh.matrixWorld);
            const distSq = camera.position.distanceToSquared(vPos);
            drawList.push({ actor, distSq });
        }
        drawList.sort((a, b) => b.distSq - a.distSq);

        fgCtx.imageSmoothingEnabled = true;
        fgCtx.imageSmoothingQuality = 'high';

        for (const item of drawList) {
            const { actor } = item;
            const matW = actor.cardMesh.matrixWorld;
            vTL.set(-halfW, yTop, 0).applyMatrix4(matW);
            vTR.set(halfW, yTop, 0).applyMatrix4(matW);
            vBL.set(-halfW, yBot, 0).applyMatrix4(matW);

            const pTL = projectStage(vTL, camera);
            const pTR = projectStage(vTR, camera);
            const pBL = projectStage(vBL, camera);

            // Skip if behind camera plane
            if (pTL.z > 1.0 && pTR.z > 1.0 && pBL.z > 1.0) continue;

            const a = (pTR.x - pTL.x) / CANVAS_W;
            const b = (pTR.y - pTL.y) / CANVAS_W;
            const c = (pBL.x - pTL.x) / CANVAS_H;
            const d = (pBL.y - pTL.y) / CANVAS_H;
            const det = a * d - b * c;
            if (!Number.isFinite(det) || Math.abs(det) < 1e-6) continue;

            fgCtx.setTransform(a, b, c, d, pTL.x, pTL.y);
            fgCtx.drawImage(actor.canvas, 0, 0);
        }
        fgCtx.setTransform(1, 0, 0, 1, 0, 0);
    }

    function update(t, dynamicAnchors, camera) {
        leo.update(t, chars.leo || [], dynamicAnchors, camera, blueprint, voEnvelope);
        asker.update(t, chars.asker || [], dynamicAnchors, camera, blueprint, voEnvelope);
    }

    return {
        leo,
        asker,
        ready,
        update,
        setCardMeshVisible,
        renderForeground,
        getLeoScreenHeightPct: () => leo.currentScreenHeightPct
    };
}