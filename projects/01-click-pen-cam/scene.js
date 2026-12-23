// projects/01-click-pen-cam/scene.js
// 3D Mechanical Cutaway: Retractable Ballpoint Click-Pen Rotary Cam Mechanism
// Single-source GEOM coordinates + 100% deterministic kinematics locked to 68.00s timeline.txt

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
    pushQuad(outBot[i], outBot[i + 1], outTop[i + 1], outTop[i]);
    pushQuad(inBot[i], inTop[i], inTop[i + 1], inBot[i + 1]);
    pushQuad(inTop[i], outTop[i], outTop[i + 1], inTop[i + 1]);
    pushQuad(inBot[i], inBot[i + 1], outBot[i + 1], outBot[i]);
  }

  pushQuad(inBot[0], outBot[0], outTop[0], inTop[0]);
  pushQuad(inBot[segs], inTop[segs], outTop[segs], outBot[segs]);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Watertight 360-degree hollow tapered cone (zero internal end-caps at z = 0).
 * Non-indexed faces so bevel-free rims shade crisply and trigger clean outlines.
 * Outward-facing normals verified: outer (+R), inner (-R), top (+Y), bottom (-Y).
 */
function createHollowConeGeometry(THREE, opts) {
  const { rInBot, rOutBot, rInTop, rOutTop, yBot, yTop, segs = 48 } = opts;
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
    const a = (i / segs) * Math.PI * 2;
    inBot.push(pt(rInBot, a, yBot));
    outBot.push(pt(rOutBot, a, yBot));
    inTop.push(pt(rInTop, a, yTop));
    outTop.push(pt(rOutTop, a, yTop));
  }

  for (let i = 0; i < segs; i++) {
    // Outer wall (+R outward)
    pushQuad(outBot[i], outBot[i + 1], outTop[i + 1], outTop[i]);
    // Inner bore (-R inward toward axis)
    pushQuad(inBot[i], inTop[i], inTop[i + 1], inBot[i + 1]);
    // Top annular cap (+Y upward)
    pushQuad(inTop[i], outTop[i], outTop[i + 1], inTop[i + 1]);
    // Bottom annular cap (-Y downward)
    pushQuad(inBot[i], inBot[i + 1], outBot[i + 1], outBot[i]);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Watertight LatheGeometry helper (strictly bottom-to-top -Y -> +Y outer).
 */
function createBallpointTipGeometry(THREE, rCollar, rTip, totalH, segs = 24) {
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

export function createScene({ THREE, blueprint, theme, gears, vfx, createCelMaterial }) {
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
    // trackROut stays 0.004 inside barrelRIn (0.50) to eliminate radial Z-fighting on the cutaway plane
    trackRIn: 0.39,
    trackROut: 0.496,
    wallBottomY: 3.50,
    wallTopY: 4.76,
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

    // Plunger / Click Button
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

  const pal = theme?.palette || blueprint.palette || {};
  const bpPal = blueprint.palette || {};
  const mats = { ...(bpPal.materials || {}), ...(pal.materials || {}) };

  function makeMat(opts) {
    const pair = createCelMaterial(opts);
    if (pair.isCuttable) cuttablePairs.push(pair);
    return pair;
  }

  function makeMesh(parent, geom, pair, pos, rot, name) {
    const mesh = new THREE.Mesh(geom, pair.mat);
    mesh.userData.ndMat = pair.ndMat;
    if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
  }

  // --- Materials (Differentiated cel finishes; zero #000000 / #FFFFFF) ---
  const mStand = makeMat({
    baseHex: mats.darkSteel || '#545B66',
    targetHex: mats.darkSteel || '#545B66',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false
  });
  const mTrimMetal = makeMat({
    baseHex: mats.brassHardware || '#CCA95C',
    targetHex: mats.brassHardware || '#CCA95C',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false
  });
  const mTrimCut = makeMat({
    baseHex: mats.brassHardware || '#CCA95C',
    targetHex: mats.brassHardware || '#CCA95C',
    system: 'neutral',
    finish: 'metal',
    isCuttable: true
  });
  const mGripRing = makeMat({
    baseHex: '#46515E',
    targetHex: pal.control || '#8A97D4',
    system: 'control',
    finish: 'matte',
    isCuttable: true
  });
  const mClipMetal = makeMat({
    baseHex: mats.keySteel || '#D5DCE4',
    targetHex: mats.keySteel || '#D5DCE4',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false
  });
  const mBarrel = makeMat({
    baseHex: mats.frameAlloy || '#C2C7CE',
    targetHex: pal.control || '#8A97D4',
    system: 'control',
    finish: 'glossy',
    isCuttable: true
  });
  const mTrackBack = makeMat({
    baseHex: mats.machinedSteel || '#8C949F',
    targetHex: pal.control || '#8A97D4',
    system: 'control',
    finish: 'metal',
    isCuttable: false
  });
  const mTrackFront = makeMat({
    baseHex: mats.machinedSteel || '#8C949F',
    targetHex: pal.control || '#8A97D4',
    system: 'control',
    finish: 'metal',
    isCuttable: true
  });
  const mPlunger = makeMat({
    baseHex: mats.whiteCeramic || '#EEECE6',
    targetHex: pal.transmission || '#79B09F',
    system: 'transmission',
    finish: 'glossy',
    isCuttable: false
  });
  const mInkTube = makeMat({
    baseHex: mats.keySteel || '#D5DCE4',
    targetHex: pal.transmission || '#79B09F',
    system: 'transmission',
    finish: 'metal',
    isCuttable: false
  });
  const mTipMetal = makeMat({
    baseHex: mats.brassHardware || '#CCA95C',
    targetHex: pal.transmission || '#79B09F',
    system: 'transmission',
    finish: 'metal',
    isCuttable: false
  });
  const mInkCore = makeMat({
    baseHex: mats.rubberTire || '#383D46',
    targetHex: mats.rubberTire || '#383D46',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false
  });
  const mInkDot = makeMat({
    baseHex: '#35496E',
    targetHex: '#35496E',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false
  });
  const mCam = makeMat({
    baseHex: pal.accent || '#E8472A',
    targetHex: pal.accent || '#E8472A',
    system: 'accent',
    finish: 'glossy',
    isCuttable: false
  });
  const mSpring = makeMat({
    baseHex: pal.energy || '#E6B94F',
    targetHex: pal.energy || '#E6B94F',
    system: 'energy',
    finish: 'metal',
    isCuttable: false
  });
  const mDeskMat = makeMat({
    baseHex: '#435857',
    targetHex: '#435857',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false
  });
  const mDeskPaper = makeMat({
    baseHex: '#EAE4D7',
    targetHex: '#EAE4D7',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false
  });

  // =========================================================================
  // 1. CONTEXTUAL DIORAMA BASE: DRAFTING CUTTING MAT + BRASS SCALE RULER
  // =========================================================================
  const baseShape = new THREE.Shape();
  baseShape.moveTo(-GEOM.baseHalfW, -GEOM.baseHalfD);
  baseShape.lineTo(GEOM.baseHalfW, -GEOM.baseHalfD);
  baseShape.lineTo(GEOM.baseHalfW, GEOM.baseHalfD);
  baseShape.lineTo(-GEOM.baseHalfW, GEOM.baseHalfD);
  baseShape.closePath();
  makeMesh(
    root,
    gears.slab(THREE, baseShape, GEOM.baseH, { centerZ: true, rotateX: -Math.PI * 0.5 }),
    mDeskMat,
    [0, GEOM.baseH * 0.5, 0],
    null,
    'desk_mat_base'
  );

  // Subtle inlaid drafting sheet beneath the click-pen tip
  makeMesh(
    root,
    new THREE.BoxGeometry(1.55, 0.018, 1.15),
    mDeskPaper,
    [0.0, GEOM.baseH + 0.009, 0.02],
    null,
    'drafting_sheet'
  );

  // Front-edge machined brass drafting ruler bar + millimeter tick blocks
  const rulerW = GEOM.baseHalfW * 1.76;
  makeMesh(
    root,
    new THREE.BoxGeometry(rulerW, 0.028, 0.16),
    mTrimMetal,
    [0, GEOM.baseH + 0.014, GEOM.baseHalfD - 0.11],
    null,
    'brass_ruler'
  );
  for (let i = -5; i <= 5; i++) {
    const isMajor = i % 2 === 0;
    makeMesh(
      root,
      new THREE.BoxGeometry(0.018, 0.012, isMajor ? 0.085 : 0.052),
      mStand,
      [i * 0.30, GEOM.baseH + 0.032, GEOM.baseHalfD - 0.11 - (isMajor ? 0.022 : 0.036)]
    );
  }

  // Recessed brass tip target pad beneath the ballpoint tip + crisp dark ink test-dot
  makeMesh(
    root,
    gears.cylinderBore(THREE, 0.42, 0.0, 0.06, 28),
    mTrimMetal,
    [0, GEOM.baseH + 0.03, 0],
    null,
    'tip_target_pad'
  );
  const inkTestDot = makeMesh(
    root,
    gears.cylinderBore(THREE, 0.085, 0.0, 0.014, 20),
    mInkDot,
    [0, GEOM.tipPadTopY + 0.005, 0],
    null,
    'ink_test_dot'
  );

  // Rear mounting post holding the back barrel wall cleanly from -Z
  const postH = 3.45;
  makeMesh(root, new THREE.BoxGeometry(0.20, postH, 0.20), mStand, [0, GEOM.baseH + postH * 0.5, -0.88]);
  for (const clampY of [2.46, 3.46]) {
    makeMesh(root, new THREE.BoxGeometry(0.28, 0.12, 0.34), mStand, [0, clampY, -0.72]);
  }

  // =========================================================================
  // 2. CONTINUOUS 360° PEN BARREL, GRIP BANDS & TAPERED NOSE CONE
  //    Single continuous cuttable meshes (zero coplanar end-caps at z = 0)
  //    with strict >= 0.003 vertical/radial clearances to eliminate Z-fighting.
  // =========================================================================
  // Main pen barrel: y = 2.310 .. 4.777 (height 2.467)
  makeMesh(
    root,
    gears.cylinderBore(THREE, GEOM.barrelROut, GEOM.barrelRIn, 2.467, 48),
    mBarrel,
    [0, 3.5435, 0],
    null,
    'pen_barrel'
  );

  // 3 continuous knurled grip bands strictly OUTSIDE barrel (r: 0.624 .. 0.688, thickness 0.064 >= 0.06)
  for (let i = 0; i < 3; i++) {
    const bandY = 2.50 + i * 0.17;
    makeMesh(
      root,
      gears.cylinderBore(THREE, 0.688, 0.624, 0.085, 48),
      mGripRing,
      [0, bandY, 0],
      null,
      `grip_ring_${i}`
    );
  }

  // Top barrel brass collar: y = 4.780 .. 4.920 (0.003 gap above barrel)
  makeMesh(
    root,
    gears.cylinderBore(THREE, 0.64, 0.41, 0.14, 48),
    mTrimCut,
    [0, 4.85, 0],
    null,
    'top_collar'
  );

  // Mid-barrel brass band at barrel-to-nose seam: y = 2.173 .. 2.307 (0.003 gap above nose & below barrel)
  makeMesh(
    root,
    gears.cylinderBore(THREE, 0.65, 0.50, 0.134, 48),
    mTrimCut,
    [0, 2.24, 0],
    null,
    'mid_band'
  );

  // Continuous 360° tapered hollow nose cone: y = 1.240 .. 2.170 (0.003 gap below midBand)
  makeMesh(
    root,
    createHollowConeGeometry(THREE, {
      rInBot: GEOM.noseRInBot,
      rOutBot: GEOM.noseROutBot,
      rInTop: GEOM.barrelRIn,
      rOutTop: GEOM.barrelROut,
      yBot: GEOM.noseBottomY,
      yTop: 2.17,
      segs: 48
    }),
    mBarrel,
    null,
    null,
    'nose_cone'
  );

  // Internal spring seat ledge nested strictly inside back nose cone bore (-Z, top = 1.42 = springBottomY)
  makeMesh(
    root,
    gears.arcRing(THREE, 0.14, 0.20, 0.07, 0, Math.PI, 20),
    mTrackBack,
    [0, 1.385, 0],
    null,
    'spring_seat_back'
  );

  // Classic metallic pocket clip on right-back exterior (+X, slightly -Z so it stays intact)
  const clipGroup = new THREE.Group();
  makeMesh(clipGroup, new THREE.BoxGeometry(0.08, 1.62, 0.14), mClipMetal, [GEOM.barrelROut + 0.11, 3.98, -0.12]);
  makeMesh(clipGroup, new THREE.BoxGeometry(0.20, 0.11, 0.14), mClipMetal, [GEOM.barrelROut + 0.05, 4.76, -0.12]);
  makeMesh(clipGroup, new THREE.BoxGeometry(0.13, 0.15, 0.14), mClipMetal, [GEOM.barrelROut + 0.08, 3.16, -0.12]);
  root.add(clipGroup);

  // =========================================================================
  // 3. INNER BARREL WALL TRACKS: 4 DEEP CHANNELS + 4 SHALLOW STOP SHELVES
  // =========================================================================
  const halfGuideSpan = 0.085;
  const halfShelfSpan = 0.24;

  for (let k = 0; k < 8; k++) {
    const aMid = (k + 0.5) * (Math.PI / 4);
    const isFront = aMid > Math.PI;
    const pairUse = isFront ? mTrackFront : mTrackBack;
    makeMesh(
      root,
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
      pairUse
    );
  }

  for (let s = 0; s < 4; s++) {
    const aCenter = (s * 2 + 1) * (Math.PI / 4);
    const isFront = aCenter > Math.PI;
    const pairUse = isFront ? mTrackFront : mTrackBack;
    makeMesh(
      root,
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
      pairUse
    );
  }

  // =========================================================================
  // 4. PLUNGER / CLICK BUTTON WITH 4 ANGLED SAWTOOTH CROWN TEETH
  // =========================================================================
  const plungerGroup = new THREE.Group();
  makeMesh(plungerGroup, gears.cylinderBore(THREE, GEOM.plungerButtonROut, 0.0, 0.78, 28), mPlunger, [0, 0.14, 0]);
  makeMesh(plungerGroup, gears.cylinderBore(THREE, GEOM.plungerButtonROut - 0.03, 0.0, 0.10, 28), mTrimMetal, [0, 0.56, 0]);
  makeMesh(plungerGroup, gears.cylinderBore(THREE, GEOM.plungerROut, GEOM.plungerRIn, 0.56, 28), mPlunger, [0, -0.34, 0]);

  for (let i = 0; i < 4; i++) {
    const a0 = i * (Math.PI / 2) - 0.34;
    const a1 = a0 + 0.68;
    makeMesh(
      plungerGroup,
      createSlopedArcSolid(THREE, {
        rInBot: GEOM.plungerRIn + 0.02,
        rOutBot: GEOM.plungerROut,
        aStart: a0,
        aEnd: a1,
        yBotStart: -0.78,
        yBotEnd: -0.58,
        yTopStart: -0.52,
        yTopEnd: -0.52,
        segs: 5
      }),
      mPlunger
    );
  }
  root.add(plungerGroup);

  // =========================================================================
  // 5. HERO ROTARY CAM (4 Vertical Guide Ribs + 4 Angled Top Ramp Teeth)
  // =========================================================================
  const camGroup = new THREE.Group();
  makeMesh(camGroup, gears.cylinderBore(THREE, GEOM.camHubROut, GEOM.camHubRIn, GEOM.camH * 0.76, 28), mCam, [0, -0.05, 0]);

  for (let i = 0; i < 4; i++) {
    const aCenter = i * (Math.PI / 2);
    makeMesh(
      camGroup,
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
      mCam
    );
    makeMesh(
      camGroup,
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
      mCam
    );
  }
  root.add(camGroup);

  // =========================================================================
  // 6. INK CARTRIDGE, COLLAR, SPRING STOP FLANGE & BALLPOINT TIP
  // =========================================================================
  const inkGroup = new THREE.Group();
  const tubeTopRel = -GEOM.camHalfH;
  const tubeBotRel = -(GEOM.camToTipOffset - GEOM.tipConeH);
  const tubeLen = tubeTopRel - tubeBotRel;

  makeMesh(
    inkGroup,
    new THREE.CylinderGeometry(GEOM.inkTubeR, GEOM.inkTubeR, tubeLen, 20),
    mInkTube,
    [0, (tubeTopRel + tubeBotRel) * 0.5, 0]
  );

  // Subtle machined ink-tube collar ring right beneath the rotary cam
  makeMesh(
    inkGroup,
    gears.cylinderBore(THREE, GEOM.inkTubeR + 0.07, GEOM.inkTubeR - 0.01, 0.09, 24),
    mTrimMetal,
    [0, tubeTopRel - 0.08, 0]
  );

  // Dark ink fill sleeve on upper half of cartridge
  makeMesh(
    inkGroup,
    new THREE.CylinderGeometry(GEOM.inkTubeR + 0.008, GEOM.inkTubeR + 0.008, tubeLen * 0.42, 20),
    mInkCore,
    [0, tubeTopRel - tubeLen * 0.34, 0]
  );

  // Spring-stop flange collar
  makeMesh(
    inkGroup,
    gears.cylinderBore(THREE, GEOM.springRadius + 0.07, GEOM.inkTubeR - 0.02, 0.11, 24),
    mTipMetal,
    [0, -GEOM.camToSpringTopOffset + 0.055, 0]
  );

  // Tapered metallic ballpoint writing cone (LatheGeometry wound strictly -Y -> +Y)
  makeMesh(
    inkGroup,
    createBallpointTipGeometry(THREE, GEOM.inkTubeR + 0.015, 0.042, GEOM.tipConeH, 24),
    mTipMetal,
    [0, -GEOM.camToTipOffset, 0]
  );

  // Tiny ballpoint bead at bottom tip
  makeMesh(
    inkGroup,
    new THREE.SphereGeometry(0.036, 14, 12),
    mInkCore,
    [0, -GEOM.camToTipOffset + 0.025, 0]
  );
  root.add(inkGroup);

  // =========================================================================
  // 7. HELICAL RETURN SPRING (system: 'energy')
  // =========================================================================
  const springMesh = makeMesh(
    root,
    createHelixSpringGeometry(THREE, GEOM.springRadius, GEOM.springTurns, GEOM.springWireR, 132),
    mSpring,
    [0, GEOM.springBottomY, 0],
    null,
    'return_spring'
  );

  // =========================================================================
  // 8. DETERMINISTIC PIECEWISE KINEMATIC SOLVER (LOCKED TO 68.00s timeline.txt)
  //    Exact loop parity: state(t = 0) === state(t = 68.00) (4*Q = PI under 4-fold symmetry)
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
      const slipU = smoothstep(0.76, 1.0, u);
      const rot = baseAngle + slipU * (Math.PI / 8);
      return { pDown, camY, rot };
    }
    const u = smoothstep(tPressEnd, tReleaseEnd, t);
    const pDown = lerp(GEOM.plungerMaxStroke, pEnd, u);
    const camY = lerp(GEOM.camBottomY, yEnd, u);
    const rot = baseAngle + (Math.PI / 8) + u * (Math.PI / 8);
    return { pDown, camY, rot };
  }

  function solveMechanism(t) {
    const Q = Math.PI / 4; // 45 deg per click step

    // 0.00 - 4.15: Rest retracted (exact loop parity start)
    if (t < 4.15) {
      return { pDown: 0.0, camY: GEOM.camRetractY, rot: 0.0 };
    }
    // 4.15 - 5.55: Asker Click #1 -> locks OUT (0 -> 1*Q)
    if (t < 5.55) {
      return evalClickCycle(t, 4.15, 4.85, 5.55, false, 0.0);
    }
    // 5.55 - 6.85: Hold locked out (1*Q)
    if (t < 6.85) {
      return { pDown: GEOM.plungerLockRestDrop, camY: GEOM.camLockY, rot: Q };
    }
    // 6.85 - 8.35: Asker Click #2 -> retracts IN (1*Q -> 2*Q)
    if (t < 8.35) {
      return evalClickCycle(t, 6.85, 7.60, 8.35, true, Q);
    }
    // 8.35 - 31.80: Retracted inside deep tracks (2*Q)
    // Blocked-spin rotational wiggle at 28.20 - 30.40 ("so it can't spin")
    if (t < 31.80) {
      let wiggle = 0.0;
      if (t >= 28.20 && t <= 30.40) {
        const env = Math.sin(clamp01((t - 28.20) / 2.20) * Math.PI);
        wiggle = Math.sin((t - 28.20) * 19.0) * 0.032 * env;
      }
      return { pDown: 0.0, camY: GEOM.camRetractY, rot: 2 * Q + wiggle };
    }
    // 31.80 - 35.60: Slow-motion press down ("Angled teeth shove the ribs off the track's edge")
    if (t < 35.60) {
      const u = smoothstep(31.80, 35.55, t);
      const pDown = lerp(0.0, GEOM.plungerMaxStroke, u);
      const camY = Math.min(GEOM.camRetractY, GEOM.camRetractY - pDown);
      const slipStart = smoothstep(0.82, 1.0, u) * (Q * 0.20);
      return { pDown, camY, rot: 2 * Q + slipStart };
    }
    // 35.60 - 38.60: "and the cam turns a little." (2*Q + 0.20*Q -> 2.5*Q = 22.5 deg slip)
    if (t < 38.60) {
      const u = smoothstep(35.60, 38.30, t);
      return { pDown: GEOM.plungerMaxStroke, camY: GEOM.camBottomY, rot: 2 * Q + lerp(Q * 0.20, Q * 0.50, u) };
    }
    // 38.60 - 43.45: "The spring pushes back, but the ribs catch a shallow ledge." (locks crisply at 43.35s)
    if (t < 43.45) {
      const u = smoothstep(38.60, 43.35, t);
      const pDown = lerp(GEOM.plungerMaxStroke, GEOM.plungerLockRestDrop, u);
      const camY = lerp(GEOM.camBottomY, GEOM.camLockY, u);
      const rot = 2.5 * Q + u * (Q * 0.50);
      return { pDown, camY, rot };
    }
    // 43.45 - 48.20: Hold locked out ("The tip stays out.", "No latch, no gears?")
    if (t < 48.20) {
      return { pDown: GEOM.plungerLockRestDrop, camY: GEOM.camLockY, rot: 3 * Q };
    }
    // 48.20 - 51.80: "Just angled plastic fighting one stiff spring." (tension micro-pulse)
    if (t < 51.80) {
      const env = smoothstep(48.20, 48.80, t) * (1.0 - smoothstep(51.10, 51.80, t));
      const pulse = Math.sin((t - 48.20) * 4.2) * 0.038 * env;
      return {
        pDown: GEOM.plungerLockRestDrop + Math.max(0, pulse),
        camY: GEOM.camLockY - Math.max(0, pulse * 0.6),
        rot: 3 * Q + env * 0.025 * Math.sin((t - 48.20) * 4.2)
      };
    }
    // 51.80 - 56.60: Hold locked out while Asker asks second question
    if (t < 56.60) {
      return { pDown: GEOM.plungerLockRestDrop, camY: GEOM.camLockY, rot: 3 * Q };
    }
    // 56.60 - 59.10: "Press again, the cam turns" (3*Q -> 3.5*Q)
    if (t < 59.10) {
      const u = smoothstep(56.60, 58.95, t);
      const pDown = lerp(GEOM.plungerLockRestDrop, GEOM.plungerMaxStroke, u);
      const camY = Math.min(GEOM.camLockY, GEOM.camRetractY - pDown);
      const slipU = smoothstep(0.55, 1.0, u);
      return { pDown, camY, rot: 3 * Q + slipU * (Q * 0.50) };
    }
    // 59.10 - 62.35: "and the ribs line up with a deep track." (3.5*Q -> 4*Q = PI)
    if (t < 62.35) {
      const u = smoothstep(59.10, 62.10, t);
      return { pDown: GEOM.plungerMaxStroke, camY: GEOM.camBottomY, rot: 3.5 * Q + u * (Q * 0.50) };
    }
    // 62.35 - 63.45: "The spring snaps everything home." (fast snap up to camRetractY!)
    if (t < 63.45) {
      const u = smoothstep(62.35, 63.35, t);
      return {
        pDown: lerp(GEOM.plungerMaxStroke, 0.0, u),
        camY: lerp(GEOM.camBottomY, GEOM.camRetractY, u),
        rot: 4 * Q
      };
    }
    // 63.45 - 68.00: Exact loop parity retracted rest (4*Q = PI == 0 under 4-fold symmetry)
    return { pDown: 0.0, camY: GEOM.camRetractY, rot: 4 * Q };
  }

  // =========================================================================
  // 8b. LAYERED 3D KINETIC VFX (Torque, Force, Sparks, Pulse Rings, Tremor, Impact)
  // =========================================================================
  const torqueArrow = vfx?.createTorqueArrow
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

  const springArrow = vfx?.createForceArrow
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

  const sparkSlip = vfx?.createSparkStream
    ? vfx.createSparkStream(THREE, {
        count: 18,
        colorHex: '#E89B3C',
        coreHex: '#F1EFEA',
        speed: 2.3,
        spread: 0.65,
        gravity: 3.0,
        streakLen: 0.22,
        streakWidth: 0.028,
        life: 0.38,
        seed: 41
      })
    : null;
  if (sparkSlip) {
    sparkSlip.group.position.set(0.28, GEOM.wallBottomY, 0.32);
    root.add(sparkSlip.group);
  }

  const sparkLock = vfx?.createSparkStream
    ? vfx.createSparkStream(THREE, {
        count: 22,
        colorHex: pal.accent || '#E8472A',
        coreHex: '#F1EFEA',
        speed: 2.6,
        spread: 0.62,
        gravity: 2.8,
        streakLen: 0.25,
        streakWidth: 0.030,
        life: 0.42,
        seed: 73
      })
    : null;
  if (sparkLock) root.add(sparkLock.group);

  const pulseRings = vfx?.createPulseRings
    ? vfx.createPulseRings(THREE, {
        count: 3,
        colorHex: pal.accent || '#E8472A',
        innerRadius: 0.56,
        outerRadius: 1.28,
        ringThickness: 0.045,
        speed: 0.85,
        plane: 'xy',
        maxOpacity: 0.64
      })
    : null;
  if (pulseRings) root.add(pulseRings.group);

  const impactBurst = vfx?.createImpactBurst
    ? vfx.createImpactBurst(THREE, {
        colorHex: pal.accent || '#E8472A',
        ringColorHex: pal.energy || '#E6B94F',
        ticks: 8,
        baseRadius: 0.44
      })
    : null;
  if (impactBurst) root.add(impactBurst.group);

  const impactEvents = [
    { t: 4.85, pos: [0.0, 5.25, 0.35], duration: 0.26, scale: 0.90 },
    { t: 7.60, pos: [0.0, 5.25, 0.35], duration: 0.26, scale: 0.90 },
    { t: 35.65, pos: [0.22, GEOM.wallBottomY, 0.40], duration: 0.30, scale: 0.92 },
    { t: 43.35, pos: [0.35, GEOM.shelfBottomY, 0.45], duration: 0.36, scale: 1.15 },
    { t: 58.20, pos: [0.18, GEOM.wallBottomY, 0.40], duration: 0.28, scale: 0.90 },
    { t: 63.35, pos: [0.0, GEOM.camRetractY, 0.45], duration: 0.36, scale: 1.15 }
  ];

  // =========================================================================
  // 9. WORLD-SPACE DYNAMIC ANCHORS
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

    // Deterministic micro-tremor during blocked spin (28.4-30.3) and spring-fight (48.5-51.4)
    const blockEnv = smoothstep(28.4, 28.8, t) * (1.0 - smoothstep(29.9, 30.3, t));
    const fightEnv = smoothstep(48.5, 49.0, t) * (1.0 - smoothstep(50.9, 51.4, t));
    const camTremor = vfx?.evalTremor
      ? vfx.evalTremor(t, Math.max(blockEnv * 0.018, fightEnv * 0.014), 48)
      : { x: 0, y: 0, z: 0 };
    const springTremor = vfx?.evalTremor
      ? vfx.evalTremor(t + 1.3, fightEnv * 0.016, 42)
      : { x: 0, y: 0, z: 0 };

    // Explodable plunger layer for unobstructed sawtooth ramp inspection
    const exPlunger = state.explode?.plunger?.offset || [0, 0, 0];
    const plungerY = GEOM.plungerRestY - mech.pDown;
    plungerGroup.position.set(exPlunger[0], plungerY + exPlunger[1], exPlunger[2]);

    // Rotary cam vertical & rotational motion + tremor
    camGroup.position.set(camTremor.x, mech.camY + camTremor.y, camTremor.z);
    camGroup.rotation.y = mech.rot;

    // Ink cartridge & ballpoint tip track cam directly
    inkGroup.position.set(0, mech.camY, 0);

    // Subtle visibility of dark ink dot when pen has touched down
    inkTestDot.visible = t >= 4.75;

    // Helical return spring compresses cleanly between springBottomY and ink flange
    const springTopY = mech.camY - GEOM.camToSpringTopOffset;
    const springLen = Math.max(0.46, springTopY - GEOM.springBottomY);
    springMesh.position.set(springTremor.x, GEOM.springBottomY + springTremor.y * 0.35, springTremor.z);
    springMesh.scale.set(1, springLen, 1);

    // Update all dynamic anchors in world space
    dynamicAnchors.floor_left.set(...GEOM.floorLeft);
    dynamicAnchors.floor_right.set(...GEOM.floorRight);
    dynamicAnchors.cutaway_rim.set(...GEOM.cutawayRimPos);
    dynamicAnchors.plunger_ride.set(exPlunger[0], plungerY + exPlunger[1] + 0.61, exPlunger[2] + 0.04);
    dynamicAnchors.rotary_cam.set(0.0, mech.camY, 0.36);
    dynamicAnchors.wall_tracks.set(-0.38, 4.22, -0.26);
    dynamicAnchors.stop_shelf.set(0.35, GEOM.shelfBottomY, -0.30);
    dynamicAnchors.plunger_teeth.set(exPlunger[0], plungerY + exPlunger[1] - 0.64, exPlunger[2] + 0.28);
    dynamicAnchors.return_spring.set(0.0, GEOM.springBottomY + springLen * 0.5, 0.22);
    dynamicAnchors.ballpoint_tip.set(0.0, mech.camY - GEOM.camToTipOffset + 0.12, 0.12);

    // Live telemetry for HUD gauges (smooth 45 -> 90 sweep on second click without wrapping!)
    const rotDeg = (mech.rot * 180) / Math.PI;
    if (t < 56.5) {
      metrics.live.camStepDeg = ((rotDeg % 90) + 90) % 90;
    } else if (t <= 65.2) {
      const Q = Math.PI / 4;
      metrics.live.camStepDeg = 45 + clamp01((mech.rot - 3 * Q) / Q) * 45;
    } else {
      metrics.live.camStepDeg = 0;
    }
    metrics.live.springLoadPct = clamp01((1.44 - springLen) / (1.44 - 0.55)) * 100.0;

    // Update 3D VFX: Torque Arrow (active during BOTH cam twists)
    if (torqueArrow) {
      const w1 = smoothstep(35.2, 35.8, t) * (1.0 - smoothstep(43.2, 43.8, t));
      const w2 = smoothstep(57.6, 58.2, t) * (1.0 - smoothstep(61.6, 62.2, t));
      const reveal = Math.max(w1, w2);
      torqueArrow.group.position.set(0.0, mech.camY - 0.14, 0.04);
      torqueArrow.group.rotation.y = (t - 35.2) * 0.09;
      torqueArrow.setActive(reveal > 0.01, reveal, t * 1.45);
    }

    // Update 3D VFX: Spring Upward Force Arrow
    if (springArrow) {
      const a1 = smoothstep(38.6, 39.2, t) * (1.0 - smoothstep(43.0, 43.6, t));
      const a2 = smoothstep(48.2, 48.8, t) * (1.0 - smoothstep(51.2, 51.8, t));
      const a3 = smoothstep(62.2, 62.5, t) * (1.0 - smoothstep(63.6, 64.1, t));
      const reveal = Math.max(a1, a2, a3);
      springArrow.group.position.set(-0.78, GEOM.springBottomY + 0.62, 0.28);
      springArrow.setActive(reveal > 0.01, reveal, t * 1.85);
    }

    // Update 3D VFX: Friction / Lock Sparks
    if (sparkSlip) {
      const s1 = Math.max(0, 1.0 - Math.abs(t - 35.85) / 0.55);
      sparkSlip.update(t, s1, [0.9, 0.2, 0.35]);
    }
    if (sparkLock) {
      const sLock = Math.max(0, 1.0 - Math.abs(t - 43.50) / 0.52);
      const sHome = Math.max(0, 1.0 - Math.abs(t - 63.50) / 0.55);
      if (sHome >= sLock) {
        sparkLock.group.position.set(0.0, GEOM.camRetractY, 0.38);
        sparkLock.update(t, sHome, [0.45, 0.75, 0.35]);
      } else {
        sparkLock.group.position.set(0.32, GEOM.shelfBottomY, 0.36);
        sparkLock.update(t, sLock, [0.85, 0.45, 0.35]);
      }
    }

    // Update 3D VFX: Stress / Alignment Pulse Rings
    if (pulseRings) {
      const pBlock = smoothstep(28.4, 28.8, t) * (1.0 - smoothstep(29.9, 30.3, t));
      const pSpring = smoothstep(48.3, 48.8, t) * (1.0 - smoothstep(51.1, 51.6, t));
      const pAlign = smoothstep(60.2, 60.7, t) * (1.0 - smoothstep(61.9, 62.3, t));
      if (pSpring >= pBlock && pSpring >= pAlign) {
        pulseRings.group.position.set(0.0, GEOM.springBottomY + springLen * 0.5, 0.32);
        pulseRings.update(t, pSpring * 0.85, pal.energy || '#E6B94F');
      } else if (pAlign >= pBlock) {
        pulseRings.group.position.set(0.0, GEOM.camBottomY + 0.15, 0.36);
        pulseRings.update(t, pAlign * 0.80, pal.transmission || '#79B09F');
      } else {
        pulseRings.group.position.set(0.0, mech.camY, 0.38);
        pulseRings.update(t, pBlock * 0.78, pal.accent || '#E8472A');
      }
    }
  }

  function afterCamera(t, camera) {
    if (impactBurst) {
      impactBurst.updateAtTime(t, impactEvents, camera);
    }
  }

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
