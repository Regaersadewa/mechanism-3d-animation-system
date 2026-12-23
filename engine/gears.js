// engine/gears.js
// Procedural CAD geometry builders (bevelEnabled: false, outward normals, exact clearances).

export function slab(THREE, shape, thickness, opts = {}) {
    const { centerZ = true, curveSegments = 24, rotateX = 0 } = opts;
    const geom = new THREE.ExtrudeGeometry(shape, {
        depth: thickness,
        bevelEnabled: false,
        curveSegments
    });
    if (centerZ) geom.translate(0, 0, -thickness * 0.5);
    if (rotateX) geom.rotateX(rotateX);
    geom.computeVertexNormals();
    return geom;
}

export function windows(THREE, shape, n, rIn, rOut, spokeW = 0.14) {
    if (n <= 0 || rOut <= rIn) return shape;
    const sector = (Math.PI * 2) / n;
    for (let i = 0; i < n; i++) {
        const aMid = i * sector;
        const dIn = spokeW / (2 * Math.max(0.05, rIn));
        const dOut = spokeW / (2 * Math.max(0.05, rOut));
        const a0In = aMid - sector * 0.5 + dIn;
        const a1In = aMid + sector * 0.5 - dIn;
        const a0Out = aMid - sector * 0.5 + dOut;
        const a1Out = aMid + sector * 0.5 - dOut;
        if (a1In <= a0In || a1Out <= a0Out) continue;

        const hole = new THREE.Path();
        const steps = 10;
        hole.moveTo(Math.cos(a0In) * rIn, Math.sin(a0In) * rIn);
        hole.lineTo(Math.cos(a0Out) * rOut, Math.sin(a0Out) * rOut);
        for (let s = 1; s <= steps; s++) {
            const a = a0Out + (a1Out - a0Out) * (s / steps);
            hole.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
        }
        hole.lineTo(Math.cos(a1In) * rIn, Math.sin(a1In) * rIn);
        for (let s = 1; s <= steps; s++) {
            const a = a1In - (a1In - a0In) * (s / steps);
            hole.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
        }
        hole.closePath();
        shape.holes.push(hole);
    }
    return shape;
}

export function involute(THREE, z, m, opts = {}) {
    const {
        alphaDeg = 20,
        thickness = 0.22,
        rBore = 0.12,
        spokes = 0,
        spokeW = 0.14,
        rotateX = 0
    } = opts;

    const alpha = (alphaDeg * Math.PI) / 180;
    const rp = (m * z) * 0.5;
    const rb = rp * Math.cos(alpha);
    const ra = rp + m;
    const rf = Math.max(rBore + 0.08, rp - 1.25 * m);
    const invAlpha = Math.tan(alpha) - alpha;
    const halfTooth = Math.PI / (2 * z) + invAlpha;
    const uMax = Math.sqrt(Math.max(0.0001, (ra / rb) ** 2 - 1));
    const uMin = rf > rb ? Math.sqrt((rf / rb) ** 2 - 1) : 0;

    const shape = new THREE.Shape();
    const pts = [];
    const flankSteps = 5;

    for (let i = 0; i < z; i++) {
        const baseA = (i * Math.PI * 2) / z;
        // Root point before left flank
        const rootAngleL = baseA - halfTooth - (Math.PI / (2 * z)) * 0.35;
        pts.push([Math.cos(rootAngleL) * rf, Math.sin(rootAngleL) * rf]);

        // Left flank (bottom to tip)
        for (let s = 0; s <= flankSteps; s++) {
            const u = uMin + (uMax - uMin) * (s / flankSteps);
            const r = rb * Math.sqrt(1 + u * u);
            const invU = u - Math.atan(u);
            const a = baseA - halfTooth + invU;
            pts.push([Math.cos(a) * r, Math.sin(a) * r]);
        }
        // Right flank (tip to bottom)
        for (let s = flankSteps; s >= 0; s--) {
            const u = uMin + (uMax - uMin) * (s / flankSteps);
            const r = rb * Math.sqrt(1 + u * u);
            const invU = u - Math.atan(u);
            const a = baseA + halfTooth - invU;
            pts.push([Math.cos(a) * r, Math.sin(a) * r]);
        }
    }

    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();

    if (rBore > 0) {
        const bore = new THREE.Path();
        bore.absarc(0, 0, rBore, 0, Math.PI * 2, true);
        shape.holes.push(bore);
    }

    if (spokes > 0 && rf > rBore + 0.28) {
        windows(THREE, shape, spokes, rBore + 0.12, rf - 0.12, spokeW);
    }

    return slab(THREE, shape, thickness, { centerZ: true, rotateX });
}

export function clubWheel(THREE, z, rTip, rRoot, opts = {}) {
    const { thickness = 0.16, rBore = 0.1, rakeRad = 0.22, rotateX = 0 } = opts;
    const shape = new THREE.Shape();
    const sector = (Math.PI * 2) / z;

    for (let i = 0; i < z; i++) {
        const a0 = i * sector;
        const aTip = a0 + sector * 0.28 + rakeRad;
        const aBack = a0 + sector * 0.42;
        const x0 = Math.cos(a0) * rRoot;
        const y0 = Math.sin(a0) * rRoot;
        const xt = Math.cos(aTip) * rTip;
        const yt = Math.sin(aTip) * rTip;
        const xb = Math.cos(aBack) * rRoot;
        const yb = Math.sin(aBack) * rRoot;
        if (i === 0) shape.moveTo(x0, y0);
        else shape.lineTo(x0, y0);
        shape.lineTo(xt, yt);
        shape.lineTo(xb, yb);
    }
    shape.closePath();

    if (rBore > 0) {
        const bore = new THREE.Path();
        bore.absarc(0, 0, rBore, 0, Math.PI * 2, true);
        shape.holes.push(bore);
    }
    return slab(THREE, shape, thickness, { centerZ: true, rotateX });
}

export function hull(THREE, circles) {
    if (circles.length < 2) {
        const s = new THREE.Shape();
        const c = circles[0] || { x: 0, y: 0, r: 0.5 };
        s.absarc(c.x, c.y, c.r, 0, Math.PI * 2, false);
        return s;
    }
    // Exact 2-circle rounded link / connecting rod hull (extensible)
    const [c0, c1] = circles;
    const dx = c1.x - c0.x;
    const dy = c1.y - c0.y;
    const d = Math.hypot(dx, dy) || 0.0001;
    const baseAngle = Math.atan2(dy, dx);
    const cosBeta = Math.max(-0.999, Math.min(0.999, (c0.r - c1.r) / d));
    const beta = Math.acos(cosBeta);

    const shape = new THREE.Shape();
    shape.absarc(c0.x, c0.y, c0.r, baseAngle + beta, baseAngle + Math.PI * 2 - beta, false);
    shape.absarc(c1.x, c1.y, c1.r, baseAngle - beta, baseAngle + beta, false);
    shape.closePath();
    return shape;
}

export function arcRing(THREE, rIn, rOut, height, aStart, aEnd, segs = 32, opts = {}) {
    const { centerY = true } = opts;
    const safeROut = Math.max(rOut, rIn + 0.06); // Enforce minimum closed-wall thickness >= 0.06
    const shape = new THREE.Shape();
    const span = aEnd - aStart;

    shape.moveTo(Math.cos(aStart) * rIn, Math.sin(aStart) * rIn);
    shape.lineTo(Math.cos(aStart) * safeROut, Math.sin(aStart) * safeROut);
    for (let i = 1; i <= segs; i++) {
        const a = aStart + span * (i / segs);
        shape.lineTo(Math.cos(a) * safeROut, Math.sin(a) * safeROut);
    }
    shape.lineTo(Math.cos(aEnd) * rIn, Math.sin(aEnd) * rIn);
    for (let i = 1; i <= segs; i++) {
        const a = aEnd - span * (i / segs);
        shape.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
    }
    shape.closePath();

    const geom = new THREE.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: false,
        curveSegments: segs
    });
    // Orient extruded height along +Y (matching cylinder axis)
    geom.rotateX(-Math.PI * 0.5);
    if (centerY) geom.translate(0, -height * 0.5, 0);
    geom.computeVertexNormals();
    return geom;
}

export function cylinderBore(THREE, rOut, rIn, height, segs = 40, opts = {}) {
    const { centerY = true } = opts;
    const safeROut = Math.max(rOut, rIn + 0.06);
    const shape = new THREE.Shape();
    shape.absarc(0, 0, safeROut, 0, Math.PI * 2, false);
    if (rIn > 0.001) {
        const hole = new THREE.Path();
        hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
        shape.holes.push(hole);
    }
    const geom = new THREE.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: false,
        curveSegments: segs
    });
    geom.rotateX(-Math.PI * 0.5);
    if (centerY) geom.translate(0, -height * 0.5, 0);
    geom.computeVertexNormals();
    return geom;
}

export function spiralStrip(THREE, turns, rIn, rOut, width = 0.08, height = 0.14, segsPerTurn = 36) {
    const total = Math.max(12, Math.round(turns * segsPerTurn));
    const shape = new THREE.Shape();
    const outer = [];
    const inner = [];
    for (let i = 0; i <= total; i++) {
        const u = i / total;
        const a = u * turns * Math.PI * 2;
        const r = rIn + (rOut - rIn) * u;
        outer.push([Math.cos(a) * (r + width * 0.5), Math.sin(a) * (r + width * 0.5)]);
        inner.push([Math.cos(a) * Math.max(0.01, r - width * 0.5), Math.sin(a) * Math.max(0.01, r - width * 0.5)]);
    }
    shape.moveTo(outer[0][0], outer[0][1]);
    for (let i = 1; i < outer.length; i++) shape.lineTo(outer[i][0], outer[i][1]);
    for (let i = inner.length - 1; i >= 0; i--) shape.lineTo(inner[i][0], inner[i][1]);
    shape.closePath();
    return slab(THREE, shape, height, { centerZ: true });
}

// Mandatory LatheGeometry winding: bottom-to-top (-Y -> +Y) for outward normals
export function teardropGeometry(THREE, radius = 0.09, length = 0.28, radialSegments = 16) {
    const pts = [];
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
        const u = i / steps; // 0 = tapered tail (-Y), 1 = rounded head (+Y)
        const y = (u - 0.5) * length;
        let r = 0;
        if (u > 0.001 && u < 0.999) {
            r = radius * Math.pow(u, 0.85) * Math.sin(Math.pow(u, 0.72) * Math.PI);
        }
        pts.push(new THREE.Vector2(Math.max(0.0001, r), y));
    }
    const geom = new THREE.LatheGeometry(pts, radialSegments);
    geom.computeVertexNormals();
    return geom;
}

export function coilSpring(THREE, opts = {}) {
    const {
        radius = 0.22,
        wireRadius = 0.04,
        height = 1.4,
        turns = 8,
        tubularSegs = null,
        radialSegs = 10,
        centerY = true
    } = opts;

    const segs = Math.max(24, tubularSegs || Math.round(turns * 20));
    const sampleCount = Math.max(segs + 1, Math.round(turns * 16));
    const pts = [];
    for (let i = 0; i <= sampleCount; i++) {
        const u = i / sampleCount;
        // Flat ground-end lead-in/out over first and last 5%
        let yFrac = u;
        if (u < 0.05) {
            const k = u / 0.05;
            yFrac = 0.05 * k * k * (3 - 2 * k) * 0.5;
        } else if (u > 0.95) {
            const k = (1 - u) / 0.05;
            yFrac = 1.0 - 0.05 * k * k * (3 - 2 * k) * 0.5;
        } else {
            yFrac = 0.025 + ((u - 0.05) / 0.90) * 0.95;
        }
        const a = u * turns * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * radius, yFrac * height, Math.sin(a) * radius));
    }

    const curve = new THREE.CatmullRomCurve3(pts);
    const geom = new THREE.TubeGeometry(curve, segs, wireRadius, radialSegs, false);
    if (centerY) geom.translate(0, -height * 0.5, 0);
    geom.computeVertexNormals();
    return geom;
}

export function hexBolt(THREE, pair, opts = {}) {
    const {
        headRadius = 0.14,
        headHeight = 0.09,
        shaftRadius = 0.075,
        shaftLength = 0.24,
        washerRadius = 0,
        washerHeight = 0.03,
        axis = 'z'
    } = opts;

    const mat = pair && pair.mat ? pair.mat : pair;
    const ndMat = pair && pair.ndMat ? pair.ndMat : null;
    const group = new THREE.Group();

    const makePart = (geom) => {
        const m = new THREE.Mesh(geom, mat);
        if (ndMat) m.userData.ndMat = ndMat;
        return m;
    };

    const head = makePart(new THREE.CylinderGeometry(headRadius, headRadius, headHeight, 6));
    head.position.y = headHeight * 0.5;
    group.add(head);

    let yCursor = 0;
    if (washerRadius > 0 && washerHeight > 0) {
        const washer = makePart(new THREE.CylinderGeometry(washerRadius, washerRadius, washerHeight, 20));
        yCursor -= washerHeight * 0.5 + 0.002;
        washer.position.y = yCursor;
        group.add(washer);
        yCursor -= washerHeight * 0.5;
    }

    if (shaftLength > 0 && shaftRadius > 0) {
        const shaft = makePart(new THREE.CylinderGeometry(shaftRadius, shaftRadius, shaftLength, 14));
        shaft.position.y = yCursor - shaftLength * 0.5;
        group.add(shaft);
    }

    if (axis === 'z') group.rotation.x = Math.PI * 0.5;
    else if (axis === 'x') group.rotation.z = -Math.PI * 0.5;

    return group;
}

export function cutawayShellPair(THREE, opts = {}) {
    const {
        rOut = 0.5,
        rIn = 0.4,
        height = 2.0,
        splitAngleRad = 0,
        segs = 36,
        centerY = true,
        axis = 'y',
        splitZ = 0
    } = opts;

    const safeROut = Math.max(rOut, rIn + 0.06);

    if (axis === 'z') {
        const backLen = Math.max(0.06, height * 0.5 + splitZ);
        const frontLen = Math.max(0.06, height * 0.5 - splitZ);

        const backGeom = cylinderBore(THREE, safeROut, rIn, backLen, segs, { centerY: true });
        backGeom.rotateX(Math.PI * 0.5);
        backGeom.translate(0, 0, -height * 0.5 + backLen * 0.5);
        backGeom.computeVertexNormals();

        const frontGeom = cylinderBore(THREE, safeROut, rIn, frontLen, segs, { centerY: true });
        frontGeom.rotateX(Math.PI * 0.5);
        frontGeom.translate(0, 0, splitZ + frontLen * 0.5);
        frontGeom.computeVertexNormals();

        return { frontGeom, backGeom };
    }

    // Vertical cylinder (axis === 'y'):
    // arcRing calls rotateX(-PI/2), mapping shape +Y -> world -Z.
    // So [0, PI] sits at -Z (solid back), [PI, 2*PI] sits at +Z (cuttable front).
    const halfSegs = Math.max(12, Math.round(segs / 2));
    const backGeom = arcRing(THREE, rIn, safeROut, height, splitAngleRad, Math.PI + splitAngleRad, halfSegs, { centerY });
    const frontGeom = arcRing(THREE, rIn, safeROut, height, Math.PI + splitAngleRad, Math.PI * 2 + splitAngleRad, halfSegs, { centerY });
    return { frontGeom, backGeom };
}