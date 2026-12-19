// engine/vfx.js
// Deterministic 3D Mechanical VFX helpers compatible with cel shading & own-colour outlines.
// Passed into scene.js via sceneCtx.vfx (100% Node-safe for headless validate.mjs).

function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
}

function easeOutCubic(x) {
    const t = clamp01(x);
    return 1 - Math.pow(1 - t, 3);
}

/**
 * Curved 3D torque/rotation arrow lying in the XZ plane around the Y axis.
 * Uses explicit non-indexed quads so edges trigger crisp own-colour outlines.
 */
export function createTorqueArrow(THREE, createCelMaterial, opts = {}) {
    const {
        radius = 0.95,
        startAngle = Math.PI * 0.25,
        sweepAngle = Math.PI * 0.5,
        bandWidth = 0.11,
        bandHeight = 0.08,
        headWidth = 0.24,
        headLength = 0.28,
        segments = 24,
        colorHex = '#E8472A',
        system = 'accent',
        finish = 'glossy'
    } = opts;

    const dir = sweepAngle >= 0 ? 1 : -1;
    const absSweep = Math.abs(sweepAngle);
    const headAngle = Math.min(absSweep * 0.35, headLength / Math.max(0.15, radius));
    const bodySweep = Math.max(0.05, absSweep - headAngle) * dir;
    const bodyEnd = startAngle + bodySweep;
    const tipAngle = startAngle + sweepAngle;

    const rIn = Math.max(0.05, radius - bandWidth * 0.5);
    const rOut = radius + bandWidth * 0.5;
    const hHalf = bandHeight * 0.5;

    const positions = [];
    const pushTri = (a, b, c) => {
        positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    };
    const pushQuad = (a, b, c, d) => {
        pushTri(a, b, c);
        pushTri(a, c, d);
    };

    const pt = (r, a, y) => [Math.cos(a) * r, y, Math.sin(a) * r];

    for (let i = 0; i < segments; i++) {
        const a0 = startAngle + (bodySweep * i) / segments;
        const a1 = startAngle + (bodySweep * (i + 1)) / segments;
        const lo = dir > 0 ? a0 : a1;
        const hi = dir > 0 ? a1 : a0;

        const ib0 = pt(rIn, lo, -hHalf);
        const ib1 = pt(rIn, hi, -hHalf);
        const it0 = pt(rIn, lo, hHalf);
        const it1 = pt(rIn, hi, hHalf);
        const ob0 = pt(rOut, lo, -hHalf);
        const ob1 = pt(rOut, hi, -hHalf);
        const ot0 = pt(rOut, lo, hHalf);
        const ot1 = pt(rOut, hi, hHalf);

        // Top (+Y), Bottom (-Y), Outer (+R), Inner (-R)
        pushQuad(it0, ot0, ot1, it1);
        pushQuad(ib0, ib1, ob1, ob0);
        pushQuad(ob0, ob1, ot1, ot0);
        pushQuad(ib0, it0, it1, ib1);
    }

    // Start cap
    const sIb = pt(rIn, startAngle, -hHalf);
    const sIt = pt(rIn, startAngle, hHalf);
    const sOb = pt(rOut, startAngle, -hHalf);
    const sOt = pt(rOut, startAngle, hHalf);
    if (dir > 0) pushQuad(sIb, sOb, sOt, sIt);
    else pushQuad(sIb, sIt, sOt, sOb);

    // Triangular 3D arrowhead prism at bodyEnd -> tipAngle
    const rHeadIn = Math.max(0.02, radius - headWidth * 0.5);
    const rHeadOut = radius + headWidth * 0.5;
    const hbIn = pt(rHeadIn, bodyEnd, -hHalf);
    const htIn = pt(rHeadIn, bodyEnd, hHalf);
    const hbOut = pt(rHeadOut, bodyEnd, -hHalf);
    const htOut = pt(rHeadOut, bodyEnd, hHalf);
    const tipB = pt(radius, tipAngle, -hHalf);
    const tipT = pt(radius, tipAngle, hHalf);

    if (dir > 0) {
        pushTri(htIn, htOut, tipT);
        pushTri(hbIn, tipB, hbOut);
        pushQuad(hbOut, tipB, tipT, htOut);
        pushQuad(hbIn, htIn, tipT, tipB);
        pushQuad(hbIn, hbOut, htOut, htIn);
    } else {
        pushTri(htIn, tipT, htOut);
        pushTri(hbIn, hbOut, tipB);
        pushQuad(hbOut, htOut, tipT, tipB);
        pushQuad(hbIn, tipB, tipT, htIn);
        pushQuad(hbIn, htIn, htOut, hbOut);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.computeVertexNormals();

    const pair = createCelMaterial({
        baseHex: colorHex,
        targetHex: colorHex,
        system,
        finish,
        rimStrength: 0.22
    });

    const mesh = new THREE.Mesh(geom, pair.mat);
    mesh.userData.ndMat = pair.ndMat;

    const group = new THREE.Group();
    group.add(mesh);
    group.visible = false;

    function setActive(visible, revealU = 1.0, pulsePhase = 0.0) {
        if (!visible || revealU <= 0.005) {
            group.visible = false;
            return;
        }
        group.visible = true;
        const k = easeOutCubic(revealU);
        const pulse = 1.0 + Math.sin(pulsePhase * Math.PI * 2) * 0.045;
        group.scale.set(k * pulse, k, k * pulse);
    }

    return { group, mesh, pair, setActive };
}

/**
 * Crisp 3D linear force / thrust arrow aligned along +Y (origin at tail).
 */
export function createForceArrow(THREE, createCelMaterial, opts = {}) {
    const {
        length = 1.1,
        shaftRadius = 0.055,
        headLength = 0.28,
        headRadius = 0.14,
        colorHex = '#E6B94F',
        system = 'energy',
        finish = 'glossy'
    } = opts;

    const shaftLen = Math.max(0.08, length - headLength);
    const pair = createCelMaterial({
        baseHex: colorHex,
        targetHex: colorHex,
        system,
        finish,
        rimStrength: 0.20
    });

    const shaftGeom = new THREE.CylinderGeometry(shaftRadius, shaftRadius, shaftLen, 14);
    shaftGeom.translate(0, shaftLen * 0.5, 0);
    const shaftMesh = new THREE.Mesh(shaftGeom, pair.mat);
    shaftMesh.userData.ndMat = pair.ndMat;

    const headGeom = new THREE.ConeGeometry(headRadius, headLength, 16);
    headGeom.translate(0, shaftLen + headLength * 0.5, 0);
    const headMesh = new THREE.Mesh(headGeom, pair.mat);
    headMesh.userData.ndMat = pair.ndMat;

    const group = new THREE.Group();
    group.add(shaftMesh, headMesh);
    group.visible = false;

    function setActive(visible, strength = 1.0, pulsePhase = 0.0) {
        if (!visible || strength <= 0.01) {
            group.visible = false;
            return;
        }
        group.visible = true;
        const k = easeOutCubic(strength);
        const pulse = 1.0 + Math.sin(pulsePhase * Math.PI * 2) * 0.06;
        group.scale.set(k, k * pulse, k);
    }

    return { group, pair, setActive };
}

/**
 * Crisp 2D-in-3D expanding impact shockwave ring + comic radial burst ticks.
 * Marked skipNormalDepth so it never causes thick outline bloat.
 */
export function createImpactBurst(THREE, opts = {}) {
    const {
        colorHex = '#E8472A',
        ringColorHex = '#F5F2EA',
        ticks = 8,
        baseRadius = 0.55
    } = opts;

    const group = new THREE.Group();
    group.visible = false;
    group.renderOrder = 15;

    const ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(ringColorHex),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide
    });
    const ringGeom = new THREE.RingGeometry(baseRadius * 0.78, baseRadius, 32);
    const ringMesh = new THREE.Mesh(ringGeom, ringMat);
    ringMesh.userData.skipNormalDepth = true;
    ringMesh.renderOrder = 15;
    group.add(ringMesh);

    const tickMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide
    });

    const tickMeshes = [];
    const tickGeom = new THREE.PlaneGeometry(baseRadius * 0.11, baseRadius * 0.42);
    for (let i = 0; i < ticks; i++) {
        const ang = (i / ticks) * Math.PI * 2 + Math.PI / ticks;
        const m = new THREE.Mesh(tickGeom, tickMat);
        m.userData.skipNormalDepth = true;
        m.renderOrder = 16;
        m.rotation.z = ang - Math.PI * 0.5;
        m.userData.angle = ang;
        group.add(m);
        tickMeshes.push(m);
    }

    function updateAtTime(t, events = [], camera = null) {
        let active = null;
        for (let i = events.length - 1; i >= 0; i--) {
            const ev = events[i];
            const dur = ev.duration ?? 0.30;
            if (t >= ev.t && t <= ev.t + dur) {
                active = { ev, u: clamp01((t - ev.t) / Math.max(0.04, dur)) };
                break;
            }
        }
        if (!active) {
            group.visible = false;
            return;
        }

        const { ev, u } = active;
        const e = easeOutCubic(u);
        const fade = 1.0 - clamp01((u - 0.35) / 0.65);
        const sc = ev.scale ?? 1.0;

        group.visible = true;
        group.position.set(ev.pos[0], ev.pos[1], ev.pos[2]);
        if (camera) {
            group.quaternion.copy(camera.quaternion);
        }

        const ringScale = (0.35 + 1.05 * e) * sc;
        ringMesh.scale.set(ringScale, ringScale, 1.0);
        ringMat.opacity = fade * 0.82;

        const tickDist = baseRadius * (0.65 + 0.95 * e) * sc;
        const tickLenScale = (1.1 - 0.55 * e) * sc;
        tickMat.opacity = fade * 0.96;
        for (let i = 0; i < tickMeshes.length; i++) {
            const tm = tickMeshes[i];
            const ang = tm.userData.angle;
            tm.position.set(Math.cos(ang) * tickDist, Math.sin(ang) * tickDist, 0.01);
            tm.scale.set(sc * (0.9 - 0.3 * e), Math.max(0.15, tickLenScale), 1.0);
        }
    }

    return { group, updateAtTime };
}
