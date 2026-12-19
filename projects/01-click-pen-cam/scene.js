// projects/01-click-pen-cam/scene.js
// 3D Mechanical Cutaway: Retractable Ballpoint Click-Pen Rotary Cam Mechanism
// Single-source GEOM coordinates + 100% deterministic kinematics locked to timeline.txt

function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(e0, e1, x) {
    const u = clamp01((x - e0) / Math.max(0.0001, e1 - e0));
    return u * u * (3 - 2 * u);
}

function lerp(a, b, u) {
    return a + (b - a) * u;
}

/**
 * Watertight curved annular wedge/shell with optional linear slope on bottom & top faces
 * and optional radial taper from bottom to top.
 * Uses arcRing convention: x = cos(a)*r, z = -sin(a)*r (a in [0,PI] => -Z back; [PI,2*PI] => +Z front).
 * Non-indexed faces so mechanical edges shade cleanly and trigger crisp outlines.
 */
function createSlopedArcSolid(THREE, opts) {
    const {
        rInBot,
        rOutBot,
        rInTop = rInBot,
        rOutTop = rOutBot,
        aStart,
        aEnd,
        yBotStart,
        yBotEnd = yBotStart,
        yTopStart,
        yTopEnd = yTopStart,
        segs = 12
    } = opts;

    const positions = [];
    const pushTri = (a, b, c) => {
        positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    };
    const pushQuad = (a, b, c, d) => {
        pushTri(a, b, c);
        pushTri(a, c, d);
    };

    const pt = (r, a, y) => [Math.cos(a) * r, y, -Math.sin(a) * r];

    const inBot = [];
    const outBot = [];
    const inTop = [];
    const outTop = [];

    for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const a = aStart + (aEnd - aStart) * u;
        const yb = lerp(yBotStart, yBotEnd, u);
        const yt = lerp(yTopStart, yTopEnd, u);
        inBot.push(pt(rInBot, a, yb));
        outBot.push(pt(rOutBot, a, yb));
        inTop.push(pt(rInTop, a, yt));
        outTop.push(pt(rOutTop, a, yt));
    }

    for (let i = 0; i < segs; i++) {
        // Outer face (+T_a x +T_y = outward radial)
        pushQuad(outBot[i], outBot[i + 1], outTop[i + 1], outTop[i]);
        // Inner face (inward radial)
        pushQuad(inBot[i], inTop[i], inTop[i + 1], inBot[i + 1]);
        // Top face (+T_r x +T_a = +Y)
        pushQuad(inTop[i], outTop[i], outTop[i + 1], inTop[i + 1]);
        // Bottom face (-Y)
        pushQuad(inBot[i], inBot[i + 1], outBot[i + 1], outBot[i]);
    }

    // End cap at aStart (-T_a outward)
    pushQuad(inBot[0], outBot[0], outTop[0], inTop[0]);
    // End cap at aEnd (+T_a outward)
    pushQuad(inBot[segs], inTop[segs], outTop[segs], outBot[segs]);

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.computeVertexNormals();
    return geom;
}

/**
 * Watertight LatheGeometry helper (strictly bottom-to-top -Y -> +Y outer, top-to-bottom +Y -> -Y inner).
 */
function createBallpointTipGeometry(THREE, rCollar, rTip, totalH, segs = 24) {
    // Profile goes strictly from bottom (-Y) to top (+Y) along exterior so outward normals are guaranteed
    const pts = [
        new THREE.Vector2(0.0001, 0.0),
        new THREE.Vector2(rTip, 0.04),
        new THREE.Vector2(rTip * 1.35, 0.14),
        new THREE.Vector2(rCollar * 0.68, totalH * 0.56),
        new THREE.Vector2(rCollar, totalH * 0.82),
        new THREE.Vector2(rCollar, totalH),
        new THREE.Vector2(0.0001, totalH)
    ];
    const geom = new THREE.LatheGeometry(pts, segs);
    geom.computeVertexNormals();
    return geom;
}

function createHelixSpringGeometry(THREE, radius, turns, wireRadius, segs = 132) {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const a = u * turns * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * radius, u, -Math.sin(a) * radius));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const geom = new THREE.TubeGeometry(curve, segs, wireRadius, 10, false);
    geom.computeVertexNormals();
    return geom;
}

export function createScene({ THREE, blueprint, gears, vfx, createCelMaterial }) {
    // =========================================================================
    // SINGLE SOURCE OF TRUTH: REAL GEOMETRY DIMENSIONS & COORDINATES (GEOM)
    // =========================================================================
    const GEOM = {
        // Pedestal base & character floor anchors
        baseY: 0.0,
        baseH: 0.16,
        baseHalfW: 1.95,
        baseHalfD: 0.86,
        tipPadTopY: 0.22,
        floorLeft: [-1.26, 0.16, 0.32],
        floorRight: [1.26, 0.16, 0.32],

        // Sleek iconic click-pen barrel & nose cone (wall thickness >= 0.10 everywhere)
        barrelRIn: 0.50,
        barrelROut: 0.62, // thickness 0.12 >= 0.06
        frontWallZ: 0.62,
        cutPlaneOpenZ: 0.04,
        cutPlaneClosedZ: 1.45,
        noseBottomY: 1.24,
        noseTopY: 2.24,
        noseRInBot: 0.15,
        noseROutBot: 0.25, // thickness 0.10 >= 0.06
        barrelBottomY: 2.24,
        barrelTopY: 4.92,
        cutawayRimPos: [-0.56, 4.92, 0.04],

        // Inner barrel wall tracks (4 deep vertical channels + 4 shallow stop shelves at 45 deg intervals)
        trackRIn: 0.39,
        trackROut: 0.51,
        wallBottomY: 3.50,
        wallTopY: 4.78,
        shelfBottomY: 3.92,
        shelfRampDrop: 0.09,

        // Rotary Cam (4-fold symmetry, 45 deg = PI/4 per click step)
        camHubRIn: 0.14,
        camHubROut: 0.29,
        camRibROut: 0.46,
        camH: 0.40,
        camHalfH: 0.20,
        camRetractY: 4.14, // rib top = 4.34 (deep inside channel, trapped)
        camLockY: 3.72,    // rib top = 3.92 (seated on shallow stop shelf)
        camBottomY: 3.25,  // rib top = 3.45 (< wallBottomY 3.50 -> clears wall!)

        // Plunger / Click Button (proudly visible above barrelTopY = 4.92 -> top at 5.58)
        plungerRIn: 0.18,
        plungerROut: 0.34,
        plungerButtonROut: 0.36,
        plungerRestY: 5.10,
        plungerMaxStroke: 0.89,
        plungerLockRestDrop: 0.16,
        explodePlungerMaxY: 0.72,

        // Ink cartridge, tip & return spring
        inkTubeR: 0.11,
        camToTipOffset: 2.86, // Retracted tipY=1.28 (>1.24), Locked tipY=0.86, FullPress tipY=0.39 (>0.22)
        tipConeH: 0.56,
        springBottomY: 1.42,
        camToSpringTopOffset: 1.28, // L_retract=1.44, L_lock=1.02, L_press=0.55
        springRadius: 0.20,
        springWireR: 0.034,
        springTurns: 6.5
    };

    const root = new THREE.Group();
    const cuttablePairs = [];
    const flowStreams = [];

    const pal = blueprint.palette || {};
    const mats = pal.materials || {};

    // --- Materials (Differentiated cel finishes: metal / glossy / matte; zero #000000/#FFFFFF) ---
    const mStand = createCelMaterial({
        baseHex: mats.darkSteel || '#545B66',
        targetHex: mats.darkSteel || '#545B66',
        system: 'neutral',
        finish: 'matte',
        isCuttable: false
    });
    const mTrimMetal = createCelMaterial({
        baseHex: mats.brassHardware || '#CCA95C',
        targetHex: mats.brassHardware || '#CCA95C',
        system: 'neutral',
        finish: 'metal',
        isCuttable: false
    });
    const mTrimMetalFront = createCelMaterial({
        baseHex: mats.brassHardware || '#CCA95C',
        targetHex: mats.brassHardware || '#CCA95C',
        system: 'neutral',
        finish: 'metal',
        isCuttable: true
    });
    cuttablePairs.push(mTrimMetalFront);

    const mClipMetal = createCelMaterial({
        baseHex: mats.keySteel || '#D5DCE4',
        targetHex: mats.keySteel || '#D5DCE4',
        system: 'neutral',
        finish: 'metal',
        isCuttable: false
    });

    const mBarrelBack = createCelMaterial({
        baseHex: mats.frameAlloy || '#C2C7CE',
        targetHex: pal.control || '#8A97D4',
        system: 'control',
        finish: 'glossy',
        isCuttable: false
    });
    const mBarrelFront = createCelMaterial({
        baseHex: mats.frameAlloy || '#C2C7CE',
        targetHex: pal.control || '#8A97D4',
        system: 'control',
        finish: 'glossy',
        isCuttable: true
    });
    cuttablePairs.push(mBarrelFront);

    const mTrackBack = createCelMaterial({
        baseHex: mats.machinedSteel || '#8C949F',
        targetHex: pal.control || '#8A97D4',
        system: 'control',
        finish: 'metal',
        isCuttable: false
    });
    const mTrackFront = createCelMaterial({
        baseHex: mats.machinedSteel || '#8C949F',
        targetHex: pal.control || '#8A97D4',
        system: 'control',
        finish: 'metal',
        isCuttable: true
    });
    cuttablePairs.push(mTrackFront);

    const mPlunger = createCelMaterial({
        baseHex: mats.whiteCeramic || '#EEECE6',
        targetHex: pal.transmission || '#79B09F',
        system: 'transmission',
        finish: 'glossy',
        isCuttable: false
    });
    const mInkTube = createCelMaterial({
        baseHex: mats.keySteel || '#D5DCE4',
        targetHex: pal.transmission || '#79B09F',
        system: 'transmission',
        finish: 'metal',
        isCuttable: false
    });
    const mTipMetal = createCelMaterial({
        baseHex: mats.brassHardware || '#CCA95C',
        targetHex: pal.transmission || '#79B09F',
        system: 'transmission',
        finish: 'metal',
        isCuttable: false
    });
    const mInkCore = createCelMaterial({
        baseHex: mats.rubberTire || '#383D46',
        targetHex: mats.rubberTire || '#383D46',
        system: 'neutral',
        finish: 'matte',
        isCuttable: false
    });

    const mCam = createCelMaterial({
        baseHex: pal.accent || '#E8472A',
        targetHex: pal.accent || '#E8472A',
        system: 'accent',
        finish: 'glossy',
        isCuttable: false
    });

    const mSpring = createCelMaterial({
        baseHex: pal.energy || '#E6B94F',
        targetHex: pal.energy || '#E6B94F',
        system: 'energy',
        finish: 'metal',
        isCuttable: false
    });

    // =========================================================================
    // 1. CONTEXTUAL DIORAMA BASE: DRAFTING CUTTING MAT + BRASS SCALE RULER
    // =========================================================================
    const mDeskMat = createCelMaterial({
        baseHex: '#435857',
        targetHex: '#435857',
        system: 'neutral',
        finish: 'matte',
        isCuttable: false
    });
    const mDeskPaper = createCelMaterial({
        baseHex: '#EAE4D7',
        targetHex: '#EAE4D7',
        system: 'neutral',
        finish: 'matte',
        isCuttable: false
    });

    const baseShape = new THREE.Shape();
    baseShape.moveTo(-GEOM.baseHalfW, -GEOM.baseHalfD);
    baseShape.lineTo(GEOM.baseHalfW, -GEOM.baseHalfD);
    baseShape.lineTo(GEOM.baseHalfW, GEOM.baseHalfD);
    baseShape.lineTo(-GEOM.baseHalfW, GEOM.baseHalfD);
    baseShape.closePath();
    const baseMesh = new THREE.Mesh(
        gears.slab(THREE, baseShape, GEOM.baseH, { centerZ: true, rotateX: -Math.PI * 0.5 }),
        mDeskMat.mat
    );
    baseMesh.position.y = GEOM.baseH * 0.5;
    root.add(baseMesh);

    // Subtle inlaid drafting sheet beneath the click-pen tip
    const sheetMesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.55, 0.018, 1.15),
        mDeskPaper.mat
    );
    sheetMesh.position.set(0.0, GEOM.baseH + 0.009, 0.02);
    root.add(sheetMesh);

    // Front-edge machined brass drafting ruler bar + crisp millimeter tick blocks
    const rulerW = GEOM.baseHalfW * 1.76;
    const rulerBar = new THREE.Mesh(
        new THREE.BoxGeometry(rulerW, 0.028, 0.16),
        mTrimMetal.mat
    );
    rulerBar.position.set(0, GEOM.baseH + 0.014, GEOM.baseHalfD - 0.11);
    root.add(rulerBar);

    for (let i = -5; i <= 5; i++) {
        const isMajor = i % 2 === 0;
        const tick = new THREE.Mesh(
            new THREE.BoxGeometry(0.018, 0.012, isMajor ? 0.085 : 0.052),
            mStand.mat
        );
        tick.position.set(
            i * 0.30,
            GEOM.baseH + 0.032,
            GEOM.baseHalfD - 0.11 - (isMajor ? 0.022 : 0.036)
        );
        root.add(tick);
    }

    // Recessed tip target pad beneath the ballpoint tip
    const tipPad = new THREE.Mesh(
        gears.cylinderBore(THREE, 0.42, 0.0, 0.06, 28),
        mTrimMetal.mat
    );
    tipPad.position.set(0, GEOM.baseH + 0.03, 0);
    root.add(tipPad);

    // Rear mounting post holding the back barrel wall cleanly from -Z
    const postH = 3.45;
    const rearPost = new THREE.Mesh(
        new THREE.BoxGeometry(0.20, postH, 0.20),
        mStand.mat
    );
    rearPost.position.set(0, GEOM.baseH + postH * 0.5, -0.88);
    root.add(rearPost);

    // Two horizontal rear brackets clamping into the back barrel (-Z)
    for (const clampY of [2.46, 3.46]) {
        const bracket = new THREE.Mesh(
            new THREE.BoxGeometry(0.28, 0.12, 0.34),
            mStand.mat
        );
        bracket.position.set(0, clampY, -0.72);
        root.add(bracket);
    }

    // =========================================================================
    // 2. SPLIT PEN BARREL & TAPERED NOSE CONE (-Z Solid Back / +Z Cuttable Front)
    // =========================================================================
    const barrelH = GEOM.barrelTopY - GEOM.barrelBottomY;
    const barrelMidY = (GEOM.barrelTopY + GEOM.barrelBottomY) * 0.5;

    const barrelBack = new THREE.Mesh(
        gears.arcRing(THREE, GEOM.barrelRIn, GEOM.barrelROut, barrelH, 0, Math.PI, 32),
        mBarrelBack.mat
    );
    barrelBack.position.y = barrelMidY;
    root.add(barrelBack);

    const barrelFront = new THREE.Mesh(
        gears.arcRing(THREE, GEOM.barrelRIn, GEOM.barrelROut, barrelH, Math.PI, Math.PI * 2, 32),
        mBarrelFront.mat
    );
    barrelFront.position.y = barrelMidY;
    root.add(barrelFront);

    // Top barrel collar rim (reduces opening slightly around plunger, split -Z / +Z)
    const topRimBack = new THREE.Mesh(
        gears.arcRing(THREE, GEOM.plungerButtonROut + 0.05, GEOM.barrelROut + 0.02, 0.14, 0, Math.PI, 32),
        mTrimMetal.mat
    );
    topRimBack.position.y = GEOM.barrelTopY - 0.07;
    root.add(topRimBack);

    const topRimFront = new THREE.Mesh(
        gears.arcRing(THREE, GEOM.plungerButtonROut + 0.05, GEOM.barrelROut + 0.02, 0.14, Math.PI, Math.PI * 2, 32),
        mTrimMetalFront.mat
    );
    topRimFront.position.y = GEOM.barrelTopY - 0.07;
    root.add(topRimFront);

    // Mid-barrel trim band at barrel-to-nose seam (split -Z / +Z)
    const midBandBack = new THREE.Mesh(
        gears.arcRing(THREE, GEOM.barrelRIn - 0.01, GEOM.barrelROut + 0.03, 0.14, 0, Math.PI, 32),
        mTrimMetal.mat
    );
    midBandBack.position.y = GEOM.barrelBottomY;
    root.add(midBandBack);

    const midBandFront = new THREE.Mesh(
        gears.arcRing(THREE, GEOM.barrelRIn - 0.01, GEOM.barrelROut + 0.03, 0.14, Math.PI, Math.PI * 2, 32),
        mTrimMetalFront.mat
    );
    midBandFront.position.y = GEOM.barrelBottomY;
    root.add(midBandFront);

    // Split tapered nose cone (-Z solid back, +Z cuttable front)
    const noseBack = new THREE.Mesh(
        createSlopedArcSolid(THREE, {
            rInBot: GEOM.noseRInBot,
            rOutBot: GEOM.noseROutBot,
            rInTop: GEOM.barrelRIn,
            rOutTop: GEOM.barrelROut,
            aStart: 0,
            aEnd: Math.PI,
            yBotStart: GEOM.noseBottomY,
            yTopStart: GEOM.noseTopY,
            segs: 24
        }),
        mBarrelBack.mat
    );
    root.add(noseBack);

    const noseFront = new THREE.Mesh(
        createSlopedArcSolid(THREE, {
            rInBot: GEOM.noseRInBot,
            rOutBot: GEOM.noseROutBot,
            rInTop: GEOM.barrelRIn,
            rOutTop: GEOM.barrelROut,
            aStart: Math.PI,
            aEnd: Math.PI * 2,
            yBotStart: GEOM.noseBottomY,
            yTopStart: GEOM.noseTopY,
            segs: 24
        }),
        mBarrelFront.mat
    );
    root.add(noseFront);

    // Internal spring seat ledge inside back nose cone (-Z)
    const springSeatBack = new THREE.Mesh(
        gears.arcRing(THREE, GEOM.inkTubeR + 0.04, GEOM.springRadius + 0.12, 0.10, 0, Math.PI, 20),
        mTrackBack.mat
    );
    springSeatBack.position.y = GEOM.springBottomY - 0.05;
    root.add(springSeatBack);

    // Classic metallic pocket clip on right-back exterior (+X, slightly -Z so it stays intact)
    const clipGroup = new THREE.Group();
    const clipArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.62, 0.14), mClipMetal.mat);
    clipArm.position.set(GEOM.barrelROut + 0.11, 3.98, -0.12);
    clipGroup.add(clipArm);
    const clipBridge = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.11, 0.14), mClipMetal.mat);
    clipBridge.position.set(GEOM.barrelROut + 0.05, 4.76, -0.12);
    clipGroup.add(clipBridge);
    const clipBall = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.15, 0.14), mClipMetal.mat);
    clipBall.position.set(GEOM.barrelROut + 0.08, 3.16, -0.12);
    clipGroup.add(clipBall);
    root.add(clipGroup);

    // =========================================================================
    // 3. INNER BARREL WALL TRACKS: 4 DEEP CHANNELS + 4 SHALLOW STOP SHELVES
    // =========================================================================
    // Deep channels sit at a = 0, PI/2 (-Z center), PI, 3*PI/2 (+Z center).
    // Shallow stop shelves sit at a = PI/4 (right-back), 3*PI/4 (left-back), 5*PI/4, 7*PI/4.
    // Vertical guide walls sit between each 45 deg slot (at odd multiples of PI/8).
    const halfGuideSpan = 0.085; // radians (~5 deg) -> solid wall thickness >= 0.09
    const halfShelfSpan = 0.24;  // radians (~14 deg)

    for (let k = 0; k < 8; k++) {
        // Vertical separator rib at (k + 0.5) * PI/4
        const aMid = (k + 0.5) * (Math.PI / 4);
        const isFront = aMid > Math.PI;
        const matUse = isFront ? mTrackFront.mat : mTrackBack.mat;

        // Taper the bottom of each guide fin slightly into a crisp guide edge
        const fin = new THREE.Mesh(
            createSlopedArcSolid(THREE, {
                rInBot: GEOM.trackRIn,
                rOutBot: GEOM.trackROut,
                aStart: aMid - halfGuideSpan,
                aEnd: aMid + halfGuideSpan,
                yBotStart: GEOM.wallBottomY,
                yBotEnd: GEOM.wallBottomY + 0.06,
                yTopStart: GEOM.wallTopY,
                yTopEnd: GEOM.wallTopY,
                segs: 4
            }),
            matUse
        );
        root.add(fin);
    }

    // 4 Shallow Stop Shelves at PI/4, 3*PI/4, 5*PI/4, 7*PI/4 with sloped 45 deg catch ramp on underside
    for (let s = 0; s < 4; s++) {
        const aCenter = (s * 2 + 1) * (Math.PI / 4);
        const isFront = aCenter > Math.PI;
        const matUse = isFront ? mTrackFront.mat : mTrackBack.mat;

        const shelf = new THREE.Mesh(
            createSlopedArcSolid(THREE, {
                rInBot: GEOM.trackRIn,
                rOutBot: GEOM.trackROut,
                aStart: aCenter - halfShelfSpan,
                aEnd: aCenter + halfShelfSpan,
                yBotStart: GEOM.shelfBottomY - GEOM.shelfRampDrop,
                yBotEnd: GEOM.shelfBottomY + 0.02,
                yTopStart: GEOM.wallTopY,
                yTopEnd: GEOM.wallTopY,
                segs: 6
            }),
            matUse
        );
        root.add(shelf);
    }

    // =========================================================================
    // 4. PLUNGER / CLICK BUTTON WITH 4 ANGLED SAWTOOTH CROWN TEETH
    // =========================================================================
    const plungerGroup = new THREE.Group();

    // Top thumb button cylinder (protruding proudly above topRim: 4.92 -> 5.62 at rest)
    const buttonCap = new THREE.Mesh(
        gears.cylinderBore(THREE, GEOM.plungerButtonROut, 0.0, 0.78, 28),
        mPlunger.mat
    );
    buttonCap.position.y = 0.14; // Relative to plungerGroup.y (at rest 5.10 -> 4.75..5.53)
    plungerGroup.add(buttonCap);

    // Rounded thumb-cap crown ring at top of plunger button
    const buttonCrown = new THREE.Mesh(
        gears.cylinderBore(THREE, GEOM.plungerButtonROut - 0.03, 0.0, 0.10, 28),
        mTrimMetal.mat
    );
    buttonCrown.position.y = 0.56;
    plungerGroup.add(buttonCrown);

    // Internal plunger shaft sleeve reaching down toward the rotary cam
    const sleeveH = 0.56;
    const plungerSleeve = new THREE.Mesh(
        gears.cylinderBore(THREE, GEOM.plungerROut, GEOM.plungerRIn, sleeveH, 28),
        mPlunger.mat
    );
    plungerSleeve.position.y = -0.34; // spans -0.62..-0.06 relative to plungerGroup.y
    plungerGroup.add(plungerSleeve);

    // 4 crisp downward-pointing angled sawtooth crown teeth (mesh with cam ramps!)
    // Tooth tips reach down to yRel = -0.77 (at rest 5.20 - 0.77 = 4.43 = camRetractY + camHalfH!)
    for (let i = 0; i < 4; i++) {
        const a0 = i * (Math.PI / 2) - 0.34;
        const a1 = a0 + 0.68;
        const tooth = new THREE.Mesh(
            createSlopedArcSolid(THREE, {
                rInBot: GEOM.plungerRIn + 0.02,
                rOutBot: GEOM.plungerROut,
                aStart: a0,
                aEnd: a1,
                yBotStart: -0.78, // sharp low edge
                yBotEnd: -0.58,   // 45 deg upward slope
                yTopStart: -0.52,
                yTopEnd: -0.52,
                segs: 5
            }),
            mPlunger.mat
        );
        plungerGroup.add(tooth);
    }

    root.add(plungerGroup);

    // =========================================================================
    // 5. HERO ROTARY CAM (4 Vertical Guide Ribs + 4 Angled Top Ramp Teeth)
    // =========================================================================
    const camGroup = new THREE.Group();

    // Central cam hub
    const camHub = new THREE.Mesh(
        gears.cylinderBore(THREE, GEOM.camHubROut, GEOM.camHubRIn, GEOM.camH * 0.76, 28),
        mCam.mat
    );
    camHub.position.y = -0.05;
    camGroup.add(camHub);

    // 4 Radial Guide Ribs (aligned at 0, PI/2, PI, 3*PI/2 -> start seated inside the 4 deep channels!)
    // Each rib has a 45 deg sloped top ramp that catches the plunger & stop shelves.
    for (let i = 0; i < 4; i++) {
        const aCenter = i * (Math.PI / 2);
        const rib = new THREE.Mesh(
            createSlopedArcSolid(THREE, {
                rInBot: GEOM.camHubROut - 0.04,
                rOutBot: GEOM.camRibROut,
                aStart: aCenter - 0.16,
                aEnd: aCenter + 0.16,
                yBotStart: -GEOM.camHalfH,
                yBotEnd: -GEOM.camHalfH,
                yTopStart: GEOM.camHalfH - 0.09,
                yTopEnd: GEOM.camHalfH,
                segs: 4
            }),
            mCam.mat
        );
        camGroup.add(rib);

        // Matching angled ramp crown tooth on cam hub top (mates cleanly with plunger sawtooth)
        const rampTooth = new THREE.Mesh(
            createSlopedArcSolid(THREE, {
                rInBot: GEOM.camHubRIn + 0.02,
                rOutBot: GEOM.camHubROut,
                aStart: aCenter - 0.34,
                aEnd: aCenter + 0.34,
                yBotStart: 0.06,
                yBotEnd: 0.06,
                yTopStart: 0.10,
                yTopEnd: GEOM.camHalfH + 0.03,
                segs: 5
            }),
            mCam.mat
        );
        camGroup.add(rampTooth);
    }

    root.add(camGroup);

    // =========================================================================
    // 6. INK CARTRIDGE, SPRING STOP FLANGE & BALLPOINT TIP
    // =========================================================================
    const inkGroup = new THREE.Group();

    // Main ink reservoir tube (from directly under cam down to tip collar)
    const tubeTopRel = -GEOM.camHalfH;
    const tubeBotRel = -(GEOM.camToTipOffset - GEOM.tipConeH);
    const tubeLen = tubeTopRel - tubeBotRel;

    const inkTube = new THREE.Mesh(
        new THREE.CylinderGeometry(GEOM.inkTubeR, GEOM.inkTubeR, tubeLen, 20),
        mInkTube.mat
    );
    inkTube.position.y = (tubeTopRel + tubeBotRel) * 0.5;
    inkGroup.add(inkTube);

    // Visual dark ink fill sleeve on upper half of cartridge
    const inkFill = new THREE.Mesh(
        new THREE.CylinderGeometry(GEOM.inkTubeR + 0.008, GEOM.inkTubeR + 0.008, tubeLen * 0.42, 20),
        mInkCore.mat
    );
    inkFill.position.y = tubeTopRel - tubeLen * 0.32;
    inkGroup.add(inkFill);

    // Spring-stop flange collar on the ink tube (presses directly on top of the helical spring)
    const springFlange = new THREE.Mesh(
        gears.cylinderBore(THREE, GEOM.springRadius + 0.07, GEOM.inkTubeR - 0.02, 0.11, 24),
        mTipMetal.mat
    );
    springFlange.position.y = -GEOM.camToSpringTopOffset + 0.055;
    inkGroup.add(springFlange);

    // Tapered metallic ballpoint writing cone (LatheGeometry wound strictly -Y -> +Y)
    const tipCone = new THREE.Mesh(
        createBallpointTipGeometry(THREE, GEOM.inkTubeR + 0.015, 0.042, GEOM.tipConeH, 24),
        mTipMetal.mat
    );
    tipCone.position.y = -GEOM.camToTipOffset;
    inkGroup.add(tipCone);

    // Tiny ballpoint bead at bottom tip
    const ballTip = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 14, 12),
        mInkCore.mat
    );
    ballTip.position.y = -GEOM.camToTipOffset + 0.025;
    inkGroup.add(ballTip);

    root.add(inkGroup);

    // =========================================================================
    // 7. HELICAL RETURN SPRING (system: 'energy')
    // =========================================================================
    const springMesh = new THREE.Mesh(
        createHelixSpringGeometry(THREE, GEOM.springRadius, GEOM.springTurns, GEOM.springWireR, 132),
        mSpring.mat
    );
    springMesh.position.set(0, GEOM.springBottomY, 0);
    root.add(springMesh);

    // =========================================================================
    // 8. DETERMINISTIC PIECEWISE KINEMATIC SOLVER (LOCKED TO timeline.txt)
    //    Exact loop parity: state(t = 0) === state(t = 68.75) (mod 90 deg 4-fold cam symmetry)
    // =========================================================================
    function evalClickCycle(t, tPressStart, tPressEnd, tReleaseEnd, startLocked, baseAngle) {
        const yStart = startLocked ? GEOM.camLockY : GEOM.camRetractY;
        const yEnd = startLocked ? GEOM.camRetractY : GEOM.camLockY;
        const pStart = startLocked ? GEOM.plungerLockRestDrop : 0.0;
        const pEnd = startLocked ? 0.0 : GEOM.plungerLockRestDrop;

        if (t <= tPressEnd) {
            const u = smoothstep(tPressStart, tPressEnd, t);
            const pDown = lerp(pStart, GEOM.plungerMaxStroke, u);
            const camY = Math.min(yStart, GEOM.camRetractY - pDown);
            // Cam only begins turning once ribs drop near wall bottom
            const slipU = smoothstep(0.76, 1.0, u);
            const rot = baseAngle + slipU * (Math.PI / 8); // first 22.5 deg at clearance
            return { pDown, camY, rot };
        }
        const u = smoothstep(tPressEnd, tReleaseEnd, t);
        const pDown = lerp(GEOM.plungerMaxStroke, pEnd, u);
        const camY = lerp(GEOM.camBottomY, yEnd, u);
        const rot = baseAngle + (Math.PI / 8) + u * (Math.PI / 8); // completes exact 45 deg (PI/4)
        return { pDown, camY, rot };
    }

    function solveMechanism(t) {
        const Q = Math.PI / 4; // 45 degrees per click step

        // 0.00s - 0.45s: Rest retracted (exact loop parity start)
        if (t < 0.45) {
            return { pDown: 0.0, camY: GEOM.camRetractY, rot: 0.0 };
        }
        // 0.45s - 1.25s: Hook Click 1 -> Locks OUT (0 -> 45 deg)
        if (t < 1.25) {
            return evalClickCycle(t, 0.45, 0.85, 1.25, false, 0.0);
        }
        // 1.25s - 1.90s: Hold locked out
        if (t < 1.90) {
            return { pDown: GEOM.plungerLockRestDrop, camY: GEOM.camLockY, rot: Q };
        }
        // 1.90s - 2.65s: Hook Click 2 -> Snaps BACK IN (45 -> 90 deg)
        if (t < 2.65) {
            return evalClickCycle(t, 1.90, 2.25, 2.65, true, Q);
        }
        // 2.65s - 4.40s: Rest retracted while Asker begins talking
        if (t < 4.40) {
            return { pDown: 0.0, camY: GEOM.camRetractY, rot: 2 * Q };
        }
        // 4.40s - 5.75s: Asker Click 3 -> "Why does it lock out once" (90 -> 135 deg)
        if (t < 5.75) {
            return evalClickCycle(t, 4.40, 5.10, 5.75, false, 2 * Q);
        }
        // 5.75s - 6.65s: Hold locked out
        if (t < 6.65) {
            return { pDown: GEOM.plungerLockRestDrop, camY: GEOM.camLockY, rot: 3 * Q };
        }
        // 6.65s - 7.85s: Asker Click 4 -> "then snap back in?" (135 -> 180 deg)
        if (t < 7.85) {
            return evalClickCycle(t, 6.65, 7.25, 7.85, true, 3 * Q);
        }
        // 7.85s - 26.75s: Retracted inside deep tracks (cutaway at 14.8s; meet cam at 17.2s)
        // Subtle tiny blocked rotational wiggle at 24.4s - 26.0s ("so it can't spin")
        if (t < 26.75) {
            let wiggle = 0.0;
            if (t >= 24.4 && t <= 26.0) {
                const env = Math.sin(clamp01((t - 24.4) / 1.6) * Math.PI);
                wiggle = Math.sin((t - 24.4) * 18.0) * 0.028 * env;
            }
            return { pDown: 0.0, camY: GEOM.camRetractY, rot: 4 * Q + wiggle };
        }
        // 26.75s - 30.80s: Slow-motion push -> "Press down, and angled teeth shove it past the wall."
        if (t < 30.80) {
            const u = smoothstep(26.75, 30.60, t);
            const pDown = lerp(0.0, GEOM.plungerMaxStroke, u);
            const camY = Math.min(GEOM.camRetractY, GEOM.camRetractY - pDown);
            const slipStart = smoothstep(0.84, 1.0, u) * (Q * 0.25);
            return { pDown, camY, rot: 4 * Q + slipStart };
        }
        // 30.80s - 49.36s: Held right below wall clearance during Asker peek-in + exploded inspection
        // Gentle spring-fight pulse during 39.5s - 47.0s ("angled plastic fighting one stiff spring")
        if (t < 49.36) {
            const fightEnv = smoothstep(39.2, 40.5, t) * (1.0 - smoothstep(46.2, 47.8, t));
            const pulse = Math.sin((t - 39.2) * 2.8) * 0.06 * fightEnv;
            const camY = GEOM.camBottomY + Math.max(0, pulse);
            const pDown = GEOM.plungerMaxStroke - Math.max(0, pulse);
            const rot = 4 * Q + Q * 0.25 + fightEnv * 0.04 * Math.sin((t - 39.2) * 2.8);
            return { pDown, camY, rot };
        }
        // 49.36s - 56.50s: CLIMAX -> "The millisecond those ribs clear the wall, the spring twists the cam 45 deg onto a shallow stop shelf"
        if (t < 56.50) {
            // 49.36 -> 52.50: cam slips sideways past the wall edge
            const slipU = smoothstep(49.36, 52.60, t);
            // 52.60 -> 56.30: spring drives cam upward while rotating full 45 deg onto shallow stop shelf!
            const riseU = smoothstep(52.60, 56.30, t);
            const pDown = lerp(GEOM.plungerMaxStroke, GEOM.plungerLockRestDrop, riseU);
            const camY = lerp(GEOM.camBottomY, GEOM.camLockY, riseU);
            const rot = 4 * Q + lerp(Q * 0.25, Q * 0.50, slipU) + lerp(0.0, Q * 0.50, riseU);
            return { pDown, camY, rot };
        }
        // 56.50s - 59.85s: Hold LOCKED OUT ("locking the tip out.")
        if (t < 59.85) {
            return { pDown: GEOM.plungerLockRestDrop, camY: GEOM.camLockY, rot: 5 * Q };
        }
        // 59.85s - 64.80s: "Click again, it rotates straight into the next deep channel, and snaps back home."
        if (t < 64.80) {
            return evalClickCycle(t, 59.85, 61.25, 64.60, true, 5 * Q);
        }
        // 64.80s - 68.75s: Snapped home & closed loop parity (6 * Q = 270 deg = 0 deg under 4-fold symmetry!)
        return { pDown: 0.0, camY: GEOM.camRetractY, rot: 6 * Q };
    }

    // =========================================================================
    // 8b. 3D MECHANICAL VFX (Torque Arrow, Spring Force Arrow, Click Impact Burst)
    // =========================================================================
    const torqueArrow = vfx
        ? vfx.createTorqueArrow(THREE, createCelMaterial, {
              radius: 0.90,
              startAngle: Math.PI * 0.16,
              sweepAngle: Math.PI * 0.68,
              bandWidth: 0.13,
              bandHeight: 0.10,
              headWidth: 0.28,
              headLength: 0.30,
              colorHex: pal.energy || '#E6B94F',
              system: 'energy',
              finish: 'glossy'
          })
        : null;
    if (torqueArrow) {
        torqueArrow.group.rotation.x = 0.28;
        root.add(torqueArrow.group);
    }

    const springArrow = vfx
        ? vfx.createForceArrow(THREE, createCelMaterial, {
              length: 0.88,
              shaftRadius: 0.048,
              headLength: 0.24,
              headRadius: 0.125,
              colorHex: pal.energy || '#E6B94F',
              system: 'energy',
              finish: 'glossy'
          })
        : null;
    if (springArrow) root.add(springArrow.group);

    const impactBurst = vfx
        ? vfx.createImpactBurst(THREE, {
              colorHex: pal.accent || '#E8472A',
              ringColorHex: pal.energy || '#E6B94F',
              ticks: 8,
              baseRadius: 0.42
          })
        : null;
    if (impactBurst) root.add(impactBurst.group);

    const impactEvents = [
        { t: 0.85, pos: [0.0, 5.25, 0.35], duration: 0.26, scale: 0.9 },
        { t: 2.25, pos: [0.0, 5.25, 0.35], duration: 0.26, scale: 0.9 },
        { t: 5.10, pos: [0.0, 5.25, 0.35], duration: 0.26, scale: 0.9 },
        { t: 7.25, pos: [0.0, 5.25, 0.35], duration: 0.26, scale: 0.9 },
        { t: 56.20, pos: [0.35, GEOM.shelfBottomY, 0.45], duration: 0.34, scale: 1.05 },
        { t: 64.40, pos: [0.0, GEOM.camRetractY, 0.45], duration: 0.30, scale: 0.95 }
    ];

    // =========================================================================
    // 9. WORLD-SPACE DYNAMIC ANCHORS (Updated every frame for 2D Rig & SVG Labels)
    // =========================================================================
    const dynamicAnchors = {
        floor_left: new THREE.Vector3(...GEOM.floorLeft),
        floor_right: new THREE.Vector3(...GEOM.floorRight),
        cutaway_rim: new THREE.Vector3(...GEOM.cutawayRimPos),
        plunger_ride: new THREE.Vector3(0.0, GEOM.plungerRestY + 0.61, 0.04),
        rotary_cam: new THREE.Vector3(0.0, GEOM.camRetractY, 0.36),
        wall_tracks: new THREE.Vector3(-0.38, 4.22, -0.26),
        stop_shelf: new THREE.Vector3(0.35, GEOM.shelfBottomY, -0.30),
        plunger_teeth: new THREE.Vector3(0.0, GEOM.plungerRestY - 0.65, 0.28),
        return_spring: new THREE.Vector3(0.0, 2.15, 0.22),
        ballpoint_tip: new THREE.Vector3(0.0, GEOM.camRetractY - GEOM.camToTipOffset, 0.12)
    };

    const metrics = {
        baseY: GEOM.baseY,
        barrelBottomY: GEOM.barrelBottomY,
        barrelTopY: GEOM.barrelTopY,
        frontWallZ: GEOM.frontWallZ,
        wallBottomY: GEOM.wallBottomY,
        shelfBottomY: GEOM.shelfBottomY,
        camRetractY: GEOM.camRetractY,
        camLockY: GEOM.camLockY,
        camBottomY: GEOM.camBottomY,
        tipRetractY: GEOM.camRetractY - GEOM.camToTipOffset,
        tipLockY: GEOM.camLockY - GEOM.camToTipOffset,
        tipFullPressY: GEOM.camBottomY - GEOM.camToTipOffset,
        live: {
            camStepDeg: 0,
            springLoadPct: 0
        }
    };

    function update(t, _clockPhase, state) {
        const mech = solveMechanism(t);

        // Explodable plunger layer for unobstructed sawtooth ramp inspection
        const exPlunger = state.explode?.plunger?.offset || [0, 0, 0];
        const plungerY = GEOM.plungerRestY - mech.pDown;
        plungerGroup.position.set(exPlunger[0], plungerY + exPlunger[1], exPlunger[2]);

        // Rotary cam vertical & rotational motion
        camGroup.position.set(0, mech.camY, 0);
        camGroup.rotation.y = mech.rot;

        // Ink cartridge & ballpoint tip track the cam directly (no rotation needed)
        inkGroup.position.set(0, mech.camY, 0);

        // Helical return spring compresses cleanly between springBottomY and ink flange
        const springTopY = mech.camY - GEOM.camToSpringTopOffset;
        const springLen = Math.max(0.46, springTopY - GEOM.springBottomY);
        springMesh.position.set(0, GEOM.springBottomY, 0);
        springMesh.scale.set(1, springLen, 1);

        // Update all dynamic anchors in world space
        dynamicAnchors.floor_left.set(...GEOM.floorLeft);
        dynamicAnchors.floor_right.set(...GEOM.floorRight);
        dynamicAnchors.cutaway_rim.set(...GEOM.cutawayRimPos);
        dynamicAnchors.plunger_ride.set(
            exPlunger[0],
            plungerY + exPlunger[1] + 0.61,
            exPlunger[2] + 0.04
        );
        dynamicAnchors.rotary_cam.set(0.0, mech.camY, 0.36);
        dynamicAnchors.wall_tracks.set(-0.38, 4.22, -0.26);
        dynamicAnchors.stop_shelf.set(0.35, GEOM.shelfBottomY, -0.30);
        dynamicAnchors.plunger_teeth.set(
            exPlunger[0],
            plungerY + exPlunger[1] - 0.64,
            exPlunger[2] + 0.28
        );
        dynamicAnchors.return_spring.set(0.0, GEOM.springBottomY + springLen * 0.5, 0.22);
        dynamicAnchors.ballpoint_tip.set(0.0, mech.camY - GEOM.camToTipOffset + 0.12, 0.12);

        // Update live mechanical telemetry for Phase 3 HUD gauges
        const rotDeg = (mech.rot * 180) / Math.PI;
        metrics.live.camStepDeg = ((rotDeg % 90) + 90) % 90;
        metrics.live.springLoadPct = clamp01((1.44 - springLen) / (1.44 - 0.55)) * 100.0;

        // Update 3D mechanical VFX (curved 45-deg torque arrow & upward spring thrust arrow)
        if (torqueArrow) {
            const showTorque = t >= 49.6 && t <= 59.0;
            const revealIn = smoothstep(49.6, 50.35, t);
            const revealOut = 1.0 - smoothstep(58.4, 59.0, t);
            const reveal = Math.min(revealIn, revealOut);
            torqueArrow.group.position.set(0.0, mech.camY - 0.14, 0.04);
            torqueArrow.group.rotation.y = (t - 49.6) * 0.08;
            torqueArrow.setActive(showTorque, reveal, t * 1.4);
        }
        if (springArrow) {
            const showSpring = t >= 39.6 && t <= 48.6;
            const revealIn = smoothstep(39.6, 40.2, t);
            const revealOut = 1.0 - smoothstep(48.0, 48.6, t);
            const reveal = Math.min(revealIn, revealOut);
            springArrow.group.position.set(-0.78, GEOM.springBottomY + 0.62, 0.28);
            springArrow.setActive(showSpring, reveal, t * 1.8);
        }
    }

    function afterCamera(t, camera) {
        if (impactBurst) {
            impactBurst.updateAtTime(t, impactEvents, camera);
        }
    }

    // Initialize at t = 0 so initial bounding box / static audit is immediately accurate
    update(0, 0, { explode: {} });

    return {
        root,
        cuttablePairs,
        flowStreams,
        dynamicAnchors,
        metrics,
        update,
        afterCamera
    };
}
