// Episode 04: Click-Type Torque Wrench — 3D Mechanical Cutaway Scene
// Blueprint Dark + Workshop Slate industrial styling with deterministic kinematics & layered VFX.

export function createScene({ THREE, blueprint, theme, gears, vfx, createCelMaterial }) {
  // ── 1. SINGLE SOURCE OF TRUTH (All real dimensions & world coordinates) ──
  const GEOM = {
    baseY: 0.0,

    // Knurled micrometer twist grip (bottom)
    gripBottomY: 0.28,
    gripTopY: 1.50,
    gripRadius: 0.39,
    lockCollarY: 0.28,
    scaleCollarY: 1.50,
    scaleCollarH: 0.34,

    // Main hollow steel handle tube
    tubeBottomY: 1.54,
    tubeTopY: 5.36,
    tubeOuterR: 0.39,
    tubeInnerR: 0.295, // wall thickness = 0.095 (>= 0.06)

    // Threaded adjuster & lower spring seat
    screwR: 0.095,
    seatBaseY: 1.72,       // at 80 N·m setting
    seatMaxLift: 0.44,     // lifts to 2.16 at 120 N·m setting
    seatH: 0.16,

    // Heavy compression coil spring
    springRestBottomY: 1.80,
    springRestTopY: 3.24,
    springCoilR: 0.19,
    springWireR: 0.044,
    springTurns: 10.5,

    // Spring plunger cup
    plungerH: 0.28,
    plungerR: 0.255,
    plungerRestBottomY: 3.24,

    // Square steel toggle / pivot block (the clicker cube)
    blockW: 0.24,
    blockH: 0.34,
    blockD: 0.24,
    blockBaseY: 3.52,      // rests squarely on plunger saddle

    // Internal lever beam & fulcrum pin
    fulcrumY: 5.06,
    fulcrumR: 0.09,
    leverW: 0.17,
    leverD: 0.22,
    leverTailY: 3.86,      // contacts top flat face of toggle block
    leverStrikerHalfW: 0.115,
    // Distance from striker nose (+0.115) to inner anvil plate (+0.273) = 0.158
    // Lever arm below fulcrum = 5.06 - 3.92 = 1.14 => exact slap angle = asin(0.158 / 1.14) = 0.139 rad
    leverSlapRad: 0.139,
    impactWallX: 0.275,
    impactWallY: 3.92,

    // Ratchet head & hex bolt test fixture (top)
    headY: 6.08,
    headOuterR: 0.56,
    headDepth: 0.42,
    boltZ: -0.52,
    flangeZ: -0.96,
    standZ: -1.32,

    // Character anchor coordinates
    floorLeft: [-1.85, 0.0, 0.45],
    floorRight: [1.85, 0.0, 0.45],
    rimMid: [-0.72, 3.30, 0.42],
    rimHigh: [-0.78, 4.90, 0.42],
    rimLow: [-0.74, 1.48, 0.42]
  };

  const root = new THREE.Group();
  const cuttablePairs = [];
  const flowStreams = [];
  const dynamicAnchors = {
    floor_left: new THREE.Vector3(...GEOM.floorLeft),
    floor_right: new THREE.Vector3(...GEOM.floorRight),
    cutaway_rim: new THREE.Vector3(...GEOM.rimMid),
    cutaway_rim_high: new THREE.Vector3(...GEOM.rimHigh),
    cutaway_rim_low: new THREE.Vector3(...GEOM.rimLow),
    heavy_spring: new THREE.Vector3(0, 2.52, 0.14),
    steel_block: new THREE.Vector3(0, 3.69, 0.16),
    lever_arm: new THREE.Vector3(-0.08, 4.46, 0.15),
    fulcrum_pin: new THREE.Vector3(0, GEOM.fulcrumY, 0.26),
    hollow_wall: new THREE.Vector3(GEOM.tubeOuterR, GEOM.impactWallY, 0.12),
    bolt_head: new THREE.Vector3(0, GEOM.headY, -0.26),
    twist_grip: new THREE.Vector3(0, 0.89, 0.39),
    scale_collar: new THREE.Vector3(0, 1.67, 0.36)
  };
  const metrics = {
    baseY: GEOM.baseY,
    live: {
      torqueNm: 0,
      thresholdNm: 80,
      springLoadPct: 45
    }
  };

  // Palette references (safe bounds: >= #343942 and <= #F1EFEA)
  const pal = (theme && theme.palette) || {};
  const mats = (blueprint && blueprint.palette && blueprint.palette.materials) || {};
  const C = {
    chrome: mats.keySteel || '#D5DCE4',
    alloy: mats.frameAlloy || '#C2C7CE',
    machined: mats.machinedSteel || '#8C949F',
    darkSteel: mats.darkSteel || '#4B5360',
    castIron: '#3D4450',
    slateGrip: '#3A414D',
    brass: mats.brassHardware || '#CCA95C',
    energy: pal.energy || '#E6B94F',
    transmission: pal.transmission || '#6AC2AA',
    control: pal.control || '#8596E0',
    accent: pal.accent || '#EA5034',
    warnHot: '#F06A3E',
    paleText: '#E8EBF0'
  };

  function makeMat(opts) {
    const pair = createCelMaterial(opts);
    if (pair.isCuttable) cuttablePairs.push(pair);
    return pair;
  }

  function addMesh(parent, geom, pair, pos, rot) {
    const m = new THREE.Mesh(geom, pair.mat);
    m.userData.ndMat = pair.ndMat;
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(m);
    return m;
  }

  // ── 2. MATERIALS ──
  const mStandDark = makeMat({
    baseHex: C.castIron, targetHex: C.castIron, system: 'neutral', finish: 'matte', isCuttable: false
  });
  const mFlangeSteel = makeMat({
    baseHex: C.darkSteel, targetHex: C.darkSteel, system: 'neutral', finish: 'metal', isCuttable: false
  });
  const mTubeCut = makeMat({
    baseHex: C.chrome, targetHex: C.alloy, system: 'neutral', finish: 'metal', isCuttable: true, hatchSpacing: 0.08
  });
  const mTubeInnerWall = makeMat({
    baseHex: C.machined, targetHex: C.accent, system: 'accent', finish: 'metal', isCuttable: false
  });
  const mLever = makeMat({
    baseHex: C.machined, targetHex: C.transmission, system: 'transmission', finish: 'metal', isCuttable: false
  });
  const mRatchetCoverCut = makeMat({
    baseHex: C.chrome, targetHex: C.transmission, system: 'transmission', finish: 'metal', isCuttable: true, hatchSpacing: 0.075
  });
  const mRatchetBack = makeMat({
    baseHex: C.alloy, targetHex: C.transmission, system: 'transmission', finish: 'metal', isCuttable: false
  });
  const mBolt = makeMat({
    baseHex: C.brass, targetHex: C.warnHot, system: 'accent', finish: 'metallic', isCuttable: false
  });
  const mFulcrum = makeMat({
    baseHex: C.darkSteel, targetHex: C.brass, system: 'neutral', finish: 'metallic', isCuttable: false
  });
  const mSpring = makeMat({
    baseHex: C.brass, targetHex: C.energy, system: 'energy', finish: 'metallic', isCuttable: false
  });
  const mPlunger = makeMat({
    baseHex: C.alloy, targetHex: C.energy, system: 'energy', finish: 'metal', isCuttable: false
  });
  const mBlock = makeMat({
    baseHex: C.chrome, targetHex: C.accent, system: 'accent', finish: 'metallic', isCuttable: false
  });
  const mGripCut = makeMat({
    baseHex: C.slateGrip, targetHex: C.control, system: 'control', finish: 'matte', isCuttable: true, hatchSpacing: 0.08
  });
  const mGripSolid = makeMat({
    baseHex: C.darkSteel, targetHex: C.control, system: 'control', finish: 'metal', isCuttable: false
  });
  const mScrew = makeMat({
    baseHex: C.machined, targetHex: C.control, system: 'control', finish: 'metallic', isCuttable: false
  });
  const mFlowPull = makeMat({
    baseHex: C.accent, targetHex: C.accent, system: 'accent', finish: 'glossy', isCuttable: false, isFlow: true, flowFreq: 7.0
  });
  mFlowPull.mat.transparent = true;
  mFlowPull.mat.opacity = 0.0;
  mFlowPull.mat.depthWrite = false;
  flowStreams.push({ mat: mFlowPull.mat, speedScale: 0, manual: true });

  // ── 3. GROUNDED WORKSHOP TEST STAND & HEX BOLT FLANGE (-Z, uncut) ──
  const fixtureGroup = new THREE.Group();
  root.add(fixtureGroup);

  // Base plate resting squarely at baseY = 0.0
  addMesh(fixtureGroup, new THREE.BoxGeometry(2.50, 0.14, 1.30), mStandDark, [0, 0.07, GEOM.standZ + 0.18]);
  // Chamfered gusset plates & vertical I-beam test column behind wrench
  addMesh(fixtureGroup, new THREE.BoxGeometry(0.46, 6.20, 0.28), mStandDark, [0, 3.24, GEOM.standZ]);
  addMesh(fixtureGroup, new THREE.BoxGeometry(0.76, 0.16, 0.56), mFlangeSteel, [0, 0.22, GEOM.standZ + 0.12]);
  // Side web ribs on column
  addMesh(fixtureGroup, new THREE.BoxGeometry(0.10, 5.60, 0.42), mFlangeSteel, [-0.24, 3.10, GEOM.standZ + 0.08]);
  addMesh(fixtureGroup, new THREE.BoxGeometry(0.10, 5.60, 0.42), mFlangeSteel, [0.24, 3.10, GEOM.standZ + 0.08]);

  // Heavy cast-iron bolted flange housing at top (y = headY)
  const flangeBlock = new THREE.Group();
  flangeBlock.position.set(0, GEOM.headY, GEOM.flangeZ);
  fixtureGroup.add(flangeBlock);
  addMesh(flangeBlock, new THREE.BoxGeometry(1.72, 1.38, 0.48), mStandDark, [0, 0, 0]);
  // Circular machined boss around bolt seat
  const bossGeom = new THREE.CylinderGeometry(0.52, 0.56, 0.16, 32);
  bossGeom.rotateX(Math.PI / 2);
  addMesh(flangeBlock, bossGeom, mFlangeSteel, [0, 0, 0.28]);
  // 4 corner fixture bolts on flange
  for (const [cx, cy] of [[-0.64, 0.48], [0.64, 0.48], [-0.64, -0.48], [0.64, -0.48]]) {
    const fb = new THREE.CylinderGeometry(0.09, 0.09, 0.10, 6);
    fb.rotateX(Math.PI / 2);
    addMesh(flangeBlock, fb, mFulcrum, [cx, cy, 0.27]);
  }
  // Hardened steel washer under test hex bolt
  const washerGeom = gears.cylinderBore(THREE, 0.34, 0.17, 0.06, 28, { centerY: true });
  washerGeom.rotateX(Math.PI / 2);
  addMesh(flangeBlock, washerGeom, mRatchetBack, [0, 0, 0.37]);

  // Rotating Rear Hex Bolt seated cleanly on the cast-iron flange (strictly behind socket, z = -0.52)
  const boltPivot = new THREE.Group();
  boltPivot.position.set(0, GEOM.headY, GEOM.boltZ);
  root.add(boltPivot);

  const hexHeadGeom = new THREE.CylinderGeometry(0.24, 0.24, 0.14, 6);
  hexHeadGeom.rotateX(Math.PI / 2);
  addMesh(boltPivot, hexHeadGeom, mBolt, [0, 0, -0.02]);
  // Flange collar on bolt (strictly behind hexHeadGeom, zero Z-fighting)
  const boltFlangeGeom = new THREE.CylinderGeometry(0.29, 0.29, 0.05, 24);
  boltFlangeGeom.rotateX(Math.PI / 2);
  addMesh(boltPivot, boltFlangeGeom, mBolt, [0, 0, -0.115]);

  // ── 4. MAIN WRENCH ASSEMBLY (pivots subtly around bolt axis during pull) ──
  const wrenchAssembly = new THREE.Group();
  wrenchAssembly.position.set(0, GEOM.headY, 0);
  root.add(wrenchAssembly);

  // Offset child container so coordinates inside match GEOM directly!
  const wrenchBody = new THREE.Group();
  wrenchBody.position.set(0, -GEOM.headY, 0);
  wrenchAssembly.add(wrenchBody);

  // ── 4A. OUTER HOLLOW STEEL TUBE (Cuttable front + solid rear) ──
  const tubeGroup = new THREE.Group();
  wrenchBody.add(tubeGroup);

  const tubeLen = GEOM.tubeTopY - GEOM.tubeBottomY;
  const tubeCenterY = (GEOM.tubeBottomY + GEOM.tubeTopY) * 0.5;
  const mainTubeGeom = gears.cylinderBore(THREE, GEOM.tubeOuterR, GEOM.tubeInnerR, tubeLen, 44, { centerY: true });
  addMesh(tubeGroup, mainTubeGeom, mTubeCut, [0, tubeCenterY, 0]);

  // Upper flared collar ring around fulcrum pin
  const upperCollarGeom = gears.cylinderBore(THREE, GEOM.tubeOuterR + 0.055, GEOM.tubeInnerR, 0.56, 40, { centerY: true });
  addMesh(tubeGroup, upperCollarGeom, mTubeCut, [0, GEOM.fulcrumY, 0]);

  // Highlighted internal striker anvil pad mounted cleanly inside the right inner hollow wall (+X)
  // Strictly inside tubeInnerR (x = 0.273..0.291) so zero Z-fighting with mainTubeGeom!
  const impactWallStrip = addMesh(
    tubeGroup,
    new THREE.BoxGeometry(0.018, 0.50, 0.18),
    mTubeInnerWall,
    [GEOM.tubeInnerR - 0.013, GEOM.impactWallY, -0.02]
  );

  // Engraved micrometer scale collar above twist grip (y = 1.50..1.84)
  const scaleCollarGeom = gears.cylinderBore(THREE, GEOM.tubeOuterR + 0.032, GEOM.tubeInnerR + 0.03, GEOM.scaleCollarH, 40, { centerY: true });
  addMesh(tubeGroup, scaleCollarGeom, mGripCut, [0, GEOM.scaleCollarY + GEOM.scaleCollarH * 0.5, 0]);

  // Scale tick marks on rear-left & outer rim (uncut subtle grooves)
  for (let i = 0; i < 6; i++) {
    const ty = GEOM.scaleCollarY + 0.05 + i * 0.048;
    const tickGeom = gears.cylinderBore(THREE, GEOM.tubeOuterR + 0.04, GEOM.tubeOuterR + 0.015, 0.014, 32, { centerY: true });
    addMesh(tubeGroup, tickGeom, mFulcrum, [0, ty, 0]);
  }

  // Fulcrum transverse pivot pin passing through outer tube & lever
  const pinGeom = new THREE.CylinderGeometry(GEOM.fulcrumR, GEOM.fulcrumR, GEOM.tubeOuterR * 2 + 0.16, 24);
  pinGeom.rotateX(Math.PI / 2);
  addMesh(tubeGroup, pinGeom, mFulcrum, [0, GEOM.fulcrumY, 0]);

  // ── 4B. INTERNAL LEVER BEAM + RATCHET HEAD (pivots around fulcrumY!) ──
  const leverPivot = new THREE.Group();
  leverPivot.position.set(0, GEOM.fulcrumY, 0);
  wrenchBody.add(leverPivot);

  // Internal forged steel lever shaft (from fulcrum down to leverTailY)
  const leverDownLen = GEOM.fulcrumY - GEOM.leverTailY;
  addMesh(leverPivot, new THREE.BoxGeometry(GEOM.leverW, leverDownLen, GEOM.leverD), mLever, [0, -leverDownLen * 0.5, 0]);

  // Rounded fulcrum hub boss
  const hubGeom = new THREE.CylinderGeometry(0.17, 0.17, GEOM.leverD + 0.02, 24);
  hubGeom.rotateX(Math.PI / 2);
  addMesh(leverPivot, hubGeom, mLever, [0, 0, 0]);

  // Lower lever anvil shoe & right-side striker nose (slaps into hollow wall!)
  const tailLocalY = GEOM.leverTailY - GEOM.fulcrumY; // -1.20
  addMesh(leverPivot, new THREE.BoxGeometry(0.22, 0.22, GEOM.leverD + 0.02), mLever, [0, tailLocalY + 0.11, 0]);
  // Right striker bump projecting to x = +0.115 at y = impactWallY
  const strikerLocalY = GEOM.impactWallY - GEOM.fulcrumY; // -1.14
  addMesh(leverPivot, new THREE.BoxGeometry(0.06, 0.14, 0.16), mLever, [GEOM.leverStrikerHalfW - 0.02, strikerLocalY, 0]);

  // Upper neck extending from fulcrum up to ratchet head
  const neckLen = GEOM.headY - GEOM.fulcrumY; // 1.02
  addMesh(leverPivot, new THREE.BoxGeometry(0.28, neckLen, 0.28), mRatchetBack, [0, neckLen * 0.5, 0]);

  // Pear-shaped forged Ratchet Head centered at local y = neckLen (world y = headY)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, neckLen, 0);
  leverPivot.add(headGroup);

  // Rear solid ratchet housing (-Z, uncut, strictly z = -0.24..-0.12)
  const headBackShape = gears.hull(THREE, [
    { x: 0, y: 0, r: GEOM.headOuterR },
    { x: 0, y: -0.58, r: 0.26 }
  ]);
  const headBackGeom = gears.slab(THREE, headBackShape, 0.12, { centerZ: true, curveSegments: 28 });
  addMesh(headGroup, headBackGeom, mRatchetBack, [0, 0, -0.18]);

  // Outer perimeter ring of ratchet head (cuttable front lip, strictly z = -0.11..+0.13, clear of gear teeth)
  const headRingGeom = gears.cylinderBore(THREE, GEOM.headOuterR, GEOM.headOuterR - 0.11, 0.24, 36, { centerY: true });
  headRingGeom.rotateX(Math.PI / 2);
  addMesh(headGroup, headRingGeom, mRatchetCoverCut, [0, 0, 0.01]);

  // Front cover plate of ratchet head (+Z, cuttable, strictly z = +0.14..+0.20)
  const headFrontCap = new THREE.CylinderGeometry(GEOM.headOuterR - 0.02, GEOM.headOuterR - 0.02, 0.06, 36);
  headFrontCap.rotateX(Math.PI / 2);
  addMesh(headGroup, headFrontCap, mRatchetCoverCut, [0, 0, 0.17]);

  // Internal 24-tooth involute ratchet gear (strictly z = -0.10..+0.08, rBore = 0.15)
  const ratchetGearGroup = new THREE.Group();
  headGroup.add(ratchetGearGroup);
  const ratchetGearGeom = gears.involute(THREE, 24, 0.032, {
    thickness: 0.18, rBore: 0.15, spokes: 0
  });
  addMesh(ratchetGearGroup, ratchetGearGeom, mLever, [0, 0, -0.01]);

  // Coaxial Front Hex Bolt Drive Anvil inside ratchet bore (100% locked to gear axis — zero clipping/Z-fighting!)
  const boltFrontHex = new THREE.CylinderGeometry(0.132, 0.132, 0.18, 6);
  boltFrontHex.rotateX(Math.PI / 2);
  addMesh(ratchetGearGroup, boltFrontHex, mBolt, [0, 0, 0.03]);
  // Raised dark reference notch strictly proud of boltFrontHex front face (z = +0.12..+0.155)
  addMesh(ratchetGearGroup, new THREE.BoxGeometry(0.046, 0.20, 0.035), mStandDark, [0, 0, 0.138]);

  // Reversing pawl lever inside ratchet head (strictly clear of gear in -Y neck recess)
  addMesh(headGroup, new THREE.BoxGeometry(0.15, 0.22, 0.12), mFulcrum, [0.18, -0.46, 0.01], [0, 0, 0.35]);

  // Square drive & chrome socket reaching back to hex bolt (-Z, strictly z = -0.45..-0.25)
  const socketGeom = new THREE.CylinderGeometry(0.26, 0.28, 0.20, 24);
  socketGeom.rotateX(Math.PI / 2);
  addMesh(ratchetGearGroup, socketGeom, mRatchetBack, [0, 0, -0.35]);

  // ── 4C. SQUARE STEEL TOGGLE / PIVOT BLOCK (The Clicker Cube — non-overlapping stacked faces!) ──
  // Pivots cleanly around its bottom-right corner (+0.10, blockBaseY) so it tips & flips realistically!
  const blockHolder = new THREE.Group();
  blockHolder.position.set(0, GEOM.blockBaseY, 0);
  wrenchBody.add(blockHolder);

  const blockCornerPivot = new THREE.Group();
  blockCornerPivot.position.set(GEOM.blockW * 0.44, 0, 0);
  blockHolder.add(blockCornerPivot);

  // Stacked non-overlapping geometry (zero coplanar Z-fighting!)
  const blockOffsetX = -GEOM.blockW * 0.44;
  // Bottom machined flat-edge cap: y = 0.000 .. 0.045
  addMesh(blockCornerPivot, new THREE.BoxGeometry(GEOM.blockW + 0.016, 0.045, GEOM.blockD + 0.016), mFulcrum, [blockOffsetX, 0.0225, 0]);
  // Main central steel block body: y = 0.045 .. 0.295
  addMesh(blockCornerPivot, new THREE.BoxGeometry(GEOM.blockW, GEOM.blockH - 0.09, GEOM.blockD), mBlock, [blockOffsetX, GEOM.blockH * 0.5, 0]);
  // Top machined flat-edge cap: y = 0.295 .. 0.340
  addMesh(blockCornerPivot, new THREE.BoxGeometry(GEOM.blockW + 0.016, 0.045, GEOM.blockD + 0.016), mFulcrum, [blockOffsetX, GEOM.blockH - 0.0225, 0]);

  // ── 4D. SPRING PLUNGER CUP (slides vertically beneath toggle block) ──
  const plungerGroup = new THREE.Group();
  plungerGroup.position.set(0, GEOM.plungerRestBottomY, 0);
  wrenchBody.add(plungerGroup);

  addMesh(plungerGroup, new THREE.CylinderGeometry(GEOM.plungerR, GEOM.plungerR, GEOM.plungerH, 32), mPlunger, [0, GEOM.plungerH * 0.5, 0]);
  // Center guide spigot protruding down into top of coil spring
  addMesh(plungerGroup, new THREE.CylinderGeometry(0.11, 0.10, 0.24, 20), mPlunger, [0, -0.10, 0]);

  // ── 4E. HEAVY COMPRESSION COIL SPRING (True 3D Helical TubeGeometry) ──
  const springGroup = new THREE.Group();
  springGroup.position.set(0, GEOM.springRestBottomY, 0);
  wrenchBody.add(springGroup);

  const springRestLen = GEOM.springRestTopY - GEOM.springRestBottomY; // 1.44
  class HelixCurve extends THREE.Curve {
    constructor(radius, height, turns) {
      super();
      this.radius = radius;
      this.height = height;
      this.turns = turns;
    }
    getPoint(t) {
      const a = t * Math.PI * 2 * this.turns;
      // Flatten start and end half-turns slightly for realistic squared spring ends
      const y = t * this.height;
      return new THREE.Vector3(Math.cos(a) * this.radius, y, Math.sin(a) * this.radius);
    }
  }
  const helixCurve = new HelixCurve(GEOM.springCoilR, springRestLen, GEOM.springTurns);
  const springTubeGeom = new THREE.TubeGeometry(helixCurve, 180, GEOM.springWireR, 10, false);
  addMesh(springGroup, springTubeGeom, mSpring, [0, 0, 0]);

  // ── 4F. LOWER SPRING SEAT + THREADED ADJUSTER + KNURLED TWIST GRIP ──
  const seatGroup = new THREE.Group();
  seatGroup.position.set(0, GEOM.seatBaseY, 0);
  wrenchBody.add(seatGroup);
  addMesh(seatGroup, new THREE.CylinderGeometry(GEOM.plungerR, GEOM.plungerR, GEOM.seatH, 32), mScrew, [0, 0, 0]);
  addMesh(seatGroup, new THREE.CylinderGeometry(0.115, 0.115, 0.22, 20), mScrew, [0, 0.14, 0]);

  // Threaded adjustment shaft & rotating knurled grip assembly
  const gripRotateGroup = new THREE.Group();
  gripRotateGroup.position.set(0, GEOM.gripBottomY, 0);
  wrenchBody.add(gripRotateGroup);

  // Central threaded screw shaft rising inside lower handle
  const screwLen = 2.05;
  addMesh(gripRotateGroup, new THREE.CylinderGeometry(GEOM.screwR, GEOM.screwR, screwLen, 20), mScrew, [0, screwLen * 0.5 + 0.12, 0]);
  // Visible machined helical thread rings on the adjuster shaft
  for (let i = 0; i < 14; i++) {
    const ty = 0.78 + i * 0.088;
    const threadRing = new THREE.TorusGeometry(GEOM.screwR + 0.015, 0.014, 8, 20);
    threadRing.rotateX(Math.PI / 2);
    addMesh(gripRotateGroup, threadRing, mFulcrum, [0, ty, 0]);
  }

  // Knurled Twist Grip outer sleeve (cuttable front so screw shaft shows inside!)
  const gripH = GEOM.gripTopY - GEOM.gripBottomY; // 1.22
  const gripShellGeom = gears.cylinderBore(THREE, GEOM.gripRadius, GEOM.tubeInnerR - 0.04, gripH, 36, { centerY: true });
  addMesh(gripRotateGroup, gripShellGeom, mGripCut, [0, gripH * 0.5, 0]);

  // Vertical knurled grip flutes around exterior (makes grip twisting unmistakably visible!)
  const fluteCount = 16;
  for (let i = 0; i < fluteCount; i++) {
    const a = (i / fluteCount) * Math.PI * 2;
    const fx = Math.cos(a) * (GEOM.gripRadius + 0.008);
    const fz = Math.sin(a) * (GEOM.gripRadius + 0.008);
    const isFront = fz > 0.02;
    const fluteMat = isFront ? mGripCut : mGripSolid;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.038, gripH - 0.18, 0.032), fluteMat.mat);
    rib.userData.ndMat = fluteMat.ndMat;
    rib.position.set(fx, gripH * 0.5, fz);
    rib.rotation.y = -a;
    gripRotateGroup.add(rib);
  }

  // Bottom anodized end-cap & lock knob (uncut solid cap)
  addMesh(gripRotateGroup, new THREE.CylinderGeometry(GEOM.gripRadius * 0.88, GEOM.gripRadius * 0.76, 0.14, 32), mGripSolid, [0, -0.05, 0]);
  // Visual index indicator stripe on grip collar
  addMesh(gripRotateGroup, new THREE.BoxGeometry(0.07, 0.24, 0.06), mSpring, [0, gripH - 0.16, -GEOM.gripRadius - 0.01]);

  // ── 4G. FORCE-FLOW RIBBON STRICTLY IN FRONT OF LEVER SPINE (zero overlap with lever/anvil!) ──
  const flowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.02, 4.96, 0.165),
    new THREE.Vector3(-0.01, 4.55, 0.165),
    new THREE.Vector3(0.01, 4.18, 0.165),
    new THREE.Vector3(0.03, 3.94, 0.165)
  ]);
  const flowRibbonGeom = new THREE.TubeGeometry(flowCurve, 28, 0.024, 8, false);
  const flowRibbonMesh = addMesh(leverPivot, flowRibbonGeom, mFlowPull);
  // Shift flowRibbonMesh into leverPivot local space (origin = fulcrumY)
  flowRibbonMesh.position.set(0, -GEOM.fulcrumY, 0);

  // ── 5. LAYERED KINETIC 3D VFX ──
  // A) Pull Force Arrow (pushing lever/handle to +X)
  const pullArrow = vfx.createForceArrow(THREE, createCelMaterial, {
    length: 1.05, shaftRadius: 0.055, headLength: 0.28, headRadius: 0.135,
    colorHex: C.accent, system: 'accent', finish: 'glossy'
  });
  pullArrow.group.rotation.z = -Math.PI / 2; // points +X (rightward pull)
  pullArrow.group.position.set(-1.55, 3.88, 0.22);
  wrenchBody.add(pullArrow.group);

  // B) Spring Resistance Force Arrow (pushing straight UP +Y: "The spring says no")
  const springArrow = vfx.createForceArrow(THREE, createCelMaterial, {
    length: 0.92, shaftRadius: 0.055, headLength: 0.26, headRadius: 0.13,
    colorHex: C.energy, system: 'energy', finish: 'glossy'
  });
  springArrow.group.position.set(0.66, 2.25, 0.25);
  wrenchBody.add(springArrow.group);

  // C) Grip Twist Torque Arrow (wraps around bottom knurled grip in XZ plane)
  const gripTorqueArrow = vfx.createTorqueArrow(THREE, createCelMaterial, {
    radius: 0.62, startAngle: -0.9, sweepAngle: 3.7,
    bandWidth: 0.09, bandHeight: 0.07, headWidth: 0.22, headLength: 0.24,
    segments: 36, colorHex: C.control, system: 'control', finish: 'glossy'
  });
  gripTorqueArrow.group.position.set(0, 0.88, 0);
  wrenchBody.add(gripTorqueArrow.group);

  // D) Impact Burst Billboards (double-layered: block flip + lever-wall slap + exterior demo click)
  const impactBurst = vfx.createImpactBurst(THREE, {
    colorHex: C.energy, ringColorHex: C.accent, ticks: 10, baseRadius: 0.62
  });
  root.add(impactBurst.group);

  const impactEvents = [
    { t: 4.62, duration: 0.34, pos: [0.32, GEOM.impactWallY, 0.42], scale: 1.05 }, // exterior "felt like something broke"
    { t: 27.12, duration: 0.32, pos: [0.06, 3.70, 0.32], scale: 0.92 },            // block flips off flat edge
    { t: 28.56, duration: 0.40, pos: [0.34, GEOM.impactWallY, 0.34], scale: 1.38 },// lever SLAPS hollow wall!
    { t: 30.22, duration: 0.32, pos: [0.34, GEOM.impactWallY, 0.34], scale: 1.08 },// hollow wall knock emphasis
    { t: 59.35, duration: 0.38, pos: [0.34, GEOM.impactWallY, 0.36], scale: 1.25 } // celebratory finale click
  ];

  // E) Directional Metal Sparks at hollow wall slap & over-tightened bolt
  const wallSparks = vfx.createSparkStream(THREE, {
    count: 26, colorHex: C.energy, coreHex: C.paleText,
    speed: 3.1, spread: 0.65, gravity: 3.2, streakLen: 0.32, streakWidth: 0.036, life: 0.42, seed: 404
  });
  wallSparks.group.position.set(GEOM.impactWallX + 0.02, GEOM.impactWallY, 0.24);
  wrenchBody.add(wallSparks.group);

  const boltSparks = vfx.createSparkStream(THREE, {
    count: 20, colorHex: C.accent, coreHex: C.energy,
    speed: 2.5, spread: 0.72, gravity: 2.8, streakLen: 0.26, streakWidth: 0.032, life: 0.40, seed: 808
  });
  boltSparks.group.position.set(0.06, 0.0, 0.18);
  headGroup.add(boltSparks.group);

  // F) Acoustic Click Shockwave & Tension Pulse Rings
  const clickWaves = vfx.createPulseRings(THREE, {
    count: 3, colorHex: C.accent, innerRadius: 0.24, outerRadius: 1.48,
    ringThickness: 0.055, speed: 1.15, plane: 'xy', maxOpacity: 0.82
  });
  clickWaves.group.position.set(GEOM.tubeOuterR, GEOM.impactWallY, 0.28);
  wrenchBody.add(clickWaves.group);

  const springPulse = vfx.createPulseRings(THREE, {
    count: 3, colorHex: C.energy, innerRadius: 0.34, outerRadius: 1.05,
    ringThickness: 0.048, speed: 0.92, plane: 'xy', maxOpacity: 0.68
  });
  springPulse.group.position.set(0, 2.65, 0.26);
  wrenchBody.add(springPulse.group);

  const boltStressRings = vfx.createPulseRings(THREE, {
    count: 3, colorHex: C.accent, innerRadius: 0.48, outerRadius: 1.28,
    ringThickness: 0.055, speed: 1.15, plane: 'xy', maxOpacity: 0.78
  });
  boltStressRings.group.position.set(0, 0, 0.16);
  headGroup.add(boltStressRings.group);

  // ── 6. DETERMINISTIC MATH HELPERS ──
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function smoothstep(a, b, x) {
    const u = clamp01((x - a) / (b - a));
    return u * u * (3 - 2 * u);
  }
  function lerp(a, b, u) { return a + (b - a) * u; }
  function pulseWindow(t, start, peak, end) {
    if (t <= start || t >= end) return 0;
    if (t < peak) return smoothstep(start, peak, t);
    return 1 - smoothstep(peak, end, t);
  }

  // Compute deterministic kinematic state from narrative timeline t (seconds)
  function evalKinematics(t) {
    // 1. Threshold setting (80 N·m baseline -> 120 N·m during grip twist 48.4..54.0s)
    let twistU = 0;
    if (t >= 48.35 && t <= 54.4) {
      twistU = smoothstep(48.35, 53.95, t);
    } else if (t > 54.4) {
      twistU = 1.0;
    }
    const thresholdNm = lerp(80, 120, twistU);

    // 2. Mechanical click & load timeline synchronized precisely to timeline.txt
    let loadU = 0;          // 0..1 approaching click, >1 over-tighten!
    let blockFlipU = 0;     // 0 = upright flat, 0.22 = teetering, 1.0 = flipped!
    let leverSlapU = 0;     // 0 = centered, 1.0 = hard against right hollow wall
    let boltSpinRad = 0;    // cumulative visual bolt rotation
    let pullVis = 0;        // pull force arrow intensity
    let springResistVis = 0;// upward spring resistance arrow
    let clickWaveInt = 0;   // acoustic wave rings on hollow wall
    let wallSparkInt = 0;   // spark burst at hollow wall
    let boltStressInt = 0;  // red stress rings + sparks at bolt
    let gripArrowVis = 0;   // torque arrow around bottom grip
    let tremorInt = 0;      // micro-tremor under tension

    if (t < 3.65) {
      // Hook background demo cycle (smooth tightening & click behind hook card)
      const c = smoothstep(0.6, 2.35, t);
      loadU = c;
      blockFlipU = smoothstep(2.25, 2.42, t);
      leverSlapU = smoothstep(2.34, 2.52, t);
      boltSpinRad = c * 0.45;
    } else if (t < 6.0) {
      // ASKER: "Clicks? It felt like something broke." (exterior sharp recoil click at 4.62s)
      const ramp = smoothstep(3.85, 4.58, t);
      const release = smoothstep(5.45, 5.95, t);
      loadU = ramp * (1 - release);
      blockFlipU = smoothstep(4.56, 4.66, t) * (1 - release);
      leverSlapU = smoothstep(4.60, 4.70, t) * (1 - release);
      clickWaveInt = pulseWindow(t, 4.58, 4.76, 5.42) * 0.9;
      boltSpinRad = 0.45 + ramp * 0.25;
    } else if (t < 13.8) {
      // Inside cutaway reveal: calm resting state showing spring, block, lever
      loadU = 0.08 * Math.sin(t * 1.4) + 0.08;
      boltSpinRad = 0.70;
    } else if (t < 22.8) {
      // LEO: "Your pull travels up the lever and tries to tip that block off its flat edge."
      const u = smoothstep(14.0, 21.6, t);
      loadU = lerp(0.10, 0.78, u);
      blockFlipU = lerp(0.0, 0.23, u); // visibly tips onto its corner!
      leverSlapU = lerp(0.0, 0.16, u);
      pullVis = smoothstep(14.1, 15.2, t);
      tremorInt = smoothstep(18.5, 22.0, t) * 0.35;
      boltSpinRad = 0.70 + u * 0.32;
    } else if (t < 25.4) {
      // LEO: "The spring says no." — spring pushes back upright!
      const pushBack = smoothstep(22.85, 24.3, t);
      loadU = lerp(0.78, 0.62, pushBack);
      blockFlipU = lerp(0.23, 0.09, pushBack);
      leverSlapU = lerp(0.16, 0.06, pushBack);
      pullVis = 0.65;
      springResistVis = smoothstep(22.82, 23.4, t) * (1 - smoothstep(24.9, 25.4, t));
      tremorInt = 0.45;
      boltSpinRad = 1.02;
    } else if (t < 26.94) {
      // ASKER: "And when you win?" — tension surges right to the tipping brink!
      const surge = smoothstep(25.45, 26.85, t);
      loadU = lerp(0.62, 0.99, surge);
      blockFlipU = lerp(0.09, 0.28, surge);
      leverSlapU = lerp(0.06, 0.20, surge);
      pullVis = 1.0;
      tremorInt = lerp(0.45, 0.95, surge);
      boltSpinRad = 1.02 + surge * 0.12;
    } else if (t < 34.05) {
      // CLIMAX: "The block flips, and the lever slaps the hollow wall. That knock is the click."
      const flip = smoothstep(26.96, 27.32, t);
      // Lever whips across the gap and slaps hollow wall cleanly at 28.55s!
      const slap = smoothstep(27.95, 28.56, t);
      // Elastic wall bounce ring right after impact
      const bounce = (t > 28.56 && t < 29.1) ? -0.06 * Math.exp(-(t - 28.56) * 9.0) * Math.sin((t - 28.56) * 32.0) : 0;
      // Subtle emphasis double-tap at 30.22s ("slaps the hollow wall")
      const retap = pulseWindow(t, 29.85, 30.22, 30.55);
      loadU = 1.02;
      blockFlipU = lerp(0.28, 1.0, flip);
      leverSlapU = clamp01(lerp(0.20, 1.0, slap) + bounce - retap * 0.08);
      pullVis = 1.0 * (1 - smoothstep(32.8, 34.0, t));
      wallSparkInt = pulseWindow(t, 28.50, 28.62, 29.25) + pulseWindow(t, 30.16, 30.26, 30.72) * 0.7;
      clickWaveInt = Math.max(
        pulseWindow(t, 28.54, 28.85, 30.05) * 0.9,
        pulseWindow(t, 31.65, 32.25, 33.95) * 1.0
      );
      boltSpinRad = 1.14 + slap * 0.08;
    } else if (t < 36.6) {
      // ASKER: "So it locks up and protects the bolt?" — lever stays resting against hollow wall
      loadU = 1.02;
      blockFlipU = 1.0;
      leverSlapU = 1.0;
      boltSpinRad = 1.22;
    } else if (t < 43.4) {
      // LEO: "Nothing locks. Keep pulling, and you'll still over-tighten that bolt."
      const over = smoothstep(38.75, 42.35, t);
      loadU = lerp(1.02, 1.85, over); // rockets from 82 N·m -> 148 N·m!
      blockFlipU = 1.0;
      leverSlapU = 1.0; // hard-stopped against hollow wall -> solid bar!
      pullVis = smoothstep(38.3, 39.2, t) * (1 - smoothstep(42.5, 43.3, t));
      boltStressInt = smoothstep(39.1, 40.4, t) * (1 - smoothstep(42.6, 43.35, t));
      tremorInt = boltStressInt * 1.1;
      boltSpinRad = 1.22 + over * 1.15; // bolt visibly over-rotates!
    } else if (t < 48.3) {
      // ASKER: "So the click is just a warning." / LEO: "A mechanical one." -> release & crisp reset!
      const relax = smoothstep(43.5, 45.2, t);
      const resetSnap = smoothstep(46.65, 47.05, t);
      loadU = lerp(1.85, 0.0, relax);
      blockFlipU = lerp(1.0, 0.0, resetSnap);
      leverSlapU = lerp(1.0, 0.0, resetSnap);
      boltSpinRad = 2.37;
    } else if (t < 56.3) {
      // LEO: "Twisting the grip squeezes the spring tighter..."
      loadU = 0.0;
      blockFlipU = 0.0;
      leverSlapU = 0.0;
      gripArrowVis = pulseWindow(t, 48.35, 49.0, 54.15);
      boltSpinRad = 2.37;
    } else {
      // FINALE: "Just a spring, a steel block, and a hollow wall." -> celebratory click at 59.35s!
      const build = smoothstep(57.8, 59.30, t);
      const flip = smoothstep(59.26, 59.40, t);
      const slap = smoothstep(59.32, 59.46, t);
      const settle = smoothstep(60.35, 60.90, t);
      loadU = build * (1 - settle * 0.5);
      blockFlipU = flip * (1 - settle);
      leverSlapU = slap * (1 - settle);
      wallSparkInt = pulseWindow(t, 59.30, 59.42, 59.95) * 0.85;
      clickWaveInt = pulseWindow(t, 59.34, 59.65, 60.65) * 0.95;
      boltSpinRad = 2.37 + build * 0.25;
    }

    return {
      twistU,
      thresholdNm,
      torqueNm: Math.min(148, loadU * thresholdNm),
      loadU,
      blockFlipU,
      leverSlapU,
      boltSpinRad,
      pullVis,
      springResistVis,
      clickWaveInt,
      wallSparkInt,
      boltStressInt,
      gripArrowVis,
      tremorInt
    };
  }

  // ── 7. DETERMINISTIC UPDATE LOOP ──
  function update(t, clockPhase, state) {
    const k = evalKinematics(t);
    const explode = (state && state.explode) || {};

    // Subtle explode offset if director uses explodeLayers on ratchetCap
    const capExp = explode.ratchetCap ? explode.ratchetCap.offset : [0, 0, 0];
    headGroup.position.set(capExp[0], (GEOM.headY - GEOM.fulcrumY) + capExp[1], capExp[2]);

    // 1. Grip rotation & lower spring seat rise
    gripRotateGroup.rotation.y = k.twistU * Math.PI * 6.0; // 3 full visible rotations
    const currentSeatY = GEOM.seatBaseY + k.twistU * GEOM.seatMaxLift;
    seatGroup.position.y = currentSeatY;

    // 2. Toggle block tilt/flip & spring plunger depression
    // Flip angle: 0 deg -> 29 deg (0.506 rad) clockwise around bottom-right corner, staying neatly seated under lever tail!
    const blockAngleRad = -k.blockFlipU * 0.506;
    blockCornerPivot.rotation.z = blockAngleRad;
    blockHolder.position.x = -k.blockFlipU * 0.048;

    // As block tilts/flips, plunger dips smoothly so block stays sandwiched cleanly between plunger and lever
    const plungerDip = (k.blockFlipU < 0.3)
      ? k.blockFlipU * 0.18
      : 0.054 + (k.blockFlipU - 0.3) * 0.085;
    const currentPlungerBottomY = GEOM.plungerRestBottomY - plungerDip;
    plungerGroup.position.y = currentPlungerBottomY;
    blockHolder.position.y = currentPlungerBottomY + GEOM.plungerH - k.blockFlipU * 0.015;

    // 3. Heavy coil spring dynamically compressed between currentSeatY + 0.08 and currentPlungerBottomY
    const springBottomY = currentSeatY + 0.08;
    const springLenNow = Math.max(0.55, currentPlungerBottomY - springBottomY);
    springGroup.position.y = springBottomY;
    springGroup.scale.set(1.0, springLenNow / springRestLen, 1.0);

    // 4. Internal lever swing across gap -> slaps right hollow wall!
    // Positive rotation.z swings bottom lever tail (+X) toward inner right wall
    leverPivot.rotation.z = k.leverSlapU * GEOM.leverSlapRad;

    // 5. Outer wrench smooth torque swing & bolt rotation (anti-alias 16 Hz strain quiver, zero conflicting jitter)
    const wrenchSwing = -Math.min(1.0, k.loadU) * 0.042 - Math.max(0, k.loadU - 1.0) * 0.085;
    const trem = vfx.evalTremor(t, k.tremorInt * 0.012, 16);
    wrenchAssembly.rotation.z = wrenchSwing + trem.x * 0.45;
    wrenchAssembly.position.set(0, GEOM.headY, 0);

    boltPivot.rotation.z = -k.boltSpinRad;
    boltPivot.position.set(0, GEOM.headY, GEOM.boltZ);
    ratchetGearGroup.rotation.z = -k.boltSpinRad;

    // 6. Force-flow ribbon along lever spine
    const showFlow = k.pullVis > 0.05;
    flowRibbonMesh.visible = showFlow;
    if (showFlow) {
      mFlowPull.mat.opacity = 0.85 * k.pullVis;
      if (mFlowPull.mat.uniforms && mFlowPull.mat.uniforms.uFlowPhase) {
        mFlowPull.mat.uniforms.uFlowPhase.value = t * 2.4;
      }
    }

    // 7. Update 3D VFX helpers
    pullArrow.setActive(k.pullVis > 0.04, 0.72 + Math.min(0.65, k.loadU * 0.42), t * 4.5);
    springArrow.setActive(k.springResistVis > 0.04, 0.82 + k.springResistVis * 0.28, t * 5.0);
    gripTorqueArrow.setActive(k.gripArrowVis > 0.04, clamp01(k.gripArrowVis * 1.4), t * 4.0);
    gripTorqueArrow.group.rotation.y = k.twistU * Math.PI * 2.0;

    wallSparks.update(t, k.wallSparkInt, [1.0, 0.35, 0.35]);
    boltSparks.update(t, k.boltStressInt * 0.95, [0.85, 0.55, 0.45]);
    clickWaves.update(t, k.clickWaveInt);

    const springPulseInt = Math.max(
      k.springResistVis * 0.9,
      k.gripArrowVis * 0.72,
      pulseWindow(t, 56.45, 57.0, 57.65) * 0.85
    );
    springPulse.update(t, springPulseInt);
    boltStressRings.update(t, k.boltStressInt);

    // Subtle visual highlight pulse on impact wall strip during hollow-wall focus
    const wallGlow = Math.max(k.clickWaveInt, pulseWindow(t, 59.0, 59.6, 60.4));
    impactWallStrip.scale.set(1.0 + wallGlow * 0.04, 1.0, 1.0);

    // 8. Update world-space dynamic anchors every frame
    wrenchAssembly.updateMatrixWorld(true);
    const localToWorld = (lx, ly, lz, outVec) => {
      outVec.set(lx, ly, lz).applyMatrix4(wrenchBody.matrixWorld);
    };
    dynamicAnchors.floor_left.set(...GEOM.floorLeft);
    dynamicAnchors.floor_right.set(...GEOM.floorRight);
    dynamicAnchors.cutaway_rim.set(...GEOM.rimMid);
    dynamicAnchors.cutaway_rim_high.set(...GEOM.rimHigh);
    dynamicAnchors.cutaway_rim_low.set(...GEOM.rimLow);

    localToWorld(0, springBottomY + springLenNow * 0.5, 0.16, dynamicAnchors.heavy_spring);
    localToWorld(0.02, blockHolder.position.y + GEOM.blockH * 0.5, 0.16, dynamicAnchors.steel_block);
    localToWorld(-0.08 + k.leverSlapU * 0.07, 4.46, 0.16, dynamicAnchors.lever_arm);
    localToWorld(0, GEOM.fulcrumY, 0.26, dynamicAnchors.fulcrum_pin);
    localToWorld(GEOM.tubeOuterR, GEOM.impactWallY, 0.14, dynamicAnchors.hollow_wall);
    // Track exact world-space center of the coaxial bolt inside headGroup!
    headGroup.getWorldPosition(dynamicAnchors.bolt_head);
    dynamicAnchors.bolt_head.z += 0.12;
    localToWorld(0, 0.89, 0.40, dynamicAnchors.twist_grip);
    localToWorld(0, 1.67, 0.36, dynamicAnchors.scale_collar);

    // 9. Update live gauge metrics
    metrics.live.torqueNm = Math.round(k.torqueNm);
    metrics.live.thresholdNm = Math.round(k.thresholdNm);
    metrics.live.springLoadPct = Math.round(lerp(42, 96, clamp01(k.twistU * 0.72 + plungerDip * 1.4)));
  }

  function afterCamera(t, camera) {
    impactBurst.updateAtTime(t, impactEvents, camera);
  }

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
