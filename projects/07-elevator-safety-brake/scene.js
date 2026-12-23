// projects/07-elevator-safety-brake/scene.js
// Mechanical Cutaway: Otis Overspeed Governor + Progressive Wedge Rail Safety Brake
// 100% deterministic kinematics, +Z cutaway housing, 4 color-coded systems, live telemetry,
// and seamless loop reset at end of locked duration.

export function createScene({ THREE, blueprint, theme, gears, vfx, createCelMaterial }) {
  const GEOM = {
    baseY: 0.0,
    shaftW: 3.10,
    shaftH: 5.45,
    shaftD: 1.56,
    wallT: 0.12,
    frontWallZ: 0.72,
    backWallZ: -0.72,

    // Twin vertical steel T-guide rails
    railX: 1.12,
    railZ: -0.02,
    railWebW: 0.14,
    railFlangeW: 0.28,
    railDepth: 0.26,

    // Upper overspeed governor sheave & lower tension sheave
    govY: 4.38,
    govZ: -0.04,
    govRadius: 0.62,
    tensionY: 0.80,
    tensionRadius: 0.56,
    ropeX: 0.62,
    ropeZ: 0.02,

    // Elevator cab cutaway frame & travel range
    cabW: 1.98,
    cabH: 1.38,
    cabD: 0.92,
    cabRestY: 2.52,
    cabDropDist: 0.68,

    // Progressive safety gear housing & tapered wedges (mounted beneath cab on both rails)
    brakeRelY: -0.94,
    wedgeTravelY: 0.34,
    wedgeRestGap: 0.13,

    // Character perch coordinates (positioned cleanly beside centered 1/2-screen hook clip)
    floorLeftX: -2.60,
    floorRightX: 2.60,
    cutawayRimX: -1.04,
    cutawayRimY: 3.16,
    cutawayRimZ: 0.30
  };

  const duration = Number(blueprint.duration || 64.08);
  const pal = theme.palette || {};
  const mats = pal.materials || {};

  const cuttablePairs = [];
  const flowStreams = [];

  const dynamicAnchors = {
    floor_left: new THREE.Vector3(GEOM.floorLeftX, GEOM.baseY, 0.46),
    floor_right: new THREE.Vector3(GEOM.floorRightX, GEOM.baseY, 0.46),
    cutaway_rim: new THREE.Vector3(GEOM.cutawayRimX, GEOM.cutawayRimY, GEOM.cutawayRimZ),
    linkage_ride: new THREE.Vector3(-0.34, GEOM.cabRestY - 0.56, 0.46),
    governor_wheel: new THREE.Vector3(0.0, GEOM.govY, 0.22),
    flyweights: new THREE.Vector3(0.46, GEOM.govY + 0.16, 0.26),
    rope_clamp: new THREE.Vector3(-GEOM.ropeX, GEOM.govY - 0.38, 0.24),
    safety_linkage: new THREE.Vector3(0.0, GEOM.cabRestY - 0.78, 0.32),
    wedge_left: new THREE.Vector3(-GEOM.railX, GEOM.cabRestY + GEOM.brakeRelY, 0.28),
    wedge_right: new THREE.Vector3(GEOM.railX, GEOM.cabRestY + GEOM.brakeRelY, 0.28),
    rail_pinch: new THREE.Vector3(0.0, GEOM.cabRestY + GEOM.brakeRelY + 0.10, 0.24)
  };

  const metrics = {
    baseY: GEOM.baseY,
    live: {
      cabSpeedPct: 100,
      clampForceKn: 0
    }
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smoothstep = (e0, e1, x) => {
    if (Math.abs(e1 - e0) < 1e-5) return x >= e1 ? 1 : 0;
    const u = clamp((x - e0) / (e1 - e0), 0, 1);
    return u * u * (3 - 2 * u);
  };

  function makeMat(opts) {
    const pair = createCelMaterial(opts);
    if (opts.isCuttable) cuttablePairs.push(pair);
    return pair;
  }

  function makeMesh(geom, pair, name = '') {
    const m = new THREE.Mesh(geom, pair.mat);
    m.userData.ndMat = pair.ndMat;
    if (name) m.name = name;
    return m;
  }

  // -------------------------------------------------------------------------
  // Materials (strictly avoiding #000 and #FFF; clear system separation)
  // -------------------------------------------------------------------------
  const mShaftFrontCut = makeMat({
    baseHex: '#B8BFC8',
    targetHex: '#B8BFC8',
    system: 'neutral',
    finish: 'matte',
    isCuttable: true,
    hatchSpacing: 0.085
  });

  const mShaftBack = makeMat({
    baseHex: '#636B77',
    targetHex: '#636B77',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false
  });

  const mShaftFrame = makeMat({
    baseHex: mats.darkSteel || '#4B525D',
    targetHex: mats.darkSteel || '#4B525D',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false
  });

  const mRailSteel = makeMat({
    baseHex: mats.machinedSteel || '#8F98A4',
    targetHex: mats.machinedSteel || '#8F98A4',
    system: 'neutral',
    finish: 'metallic',
    isCuttable: false
  });

  const mCabWallCut = makeMat({
    baseHex: '#D5D0C6',
    targetHex: '#D5D0C6',
    system: 'neutral',
    finish: 'matte',
    isCuttable: true,
    hatchSpacing: 0.078
  });

  const mCabFrame = makeMat({
    baseHex: '#9FA7B2',
    targetHex: '#9FA7B2',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false
  });

  const mEnergyWheel = makeMat({
    baseHex: '#9FA6B0',
    targetHex: pal.energy || '#E6B94F',
    system: 'energy',
    finish: 'metal',
    isCuttable: false
  });

  const mEnergyRopeFlow = makeMat({
    baseHex: '#7A828E',
    targetHex: pal.energy || '#E6B94F',
    system: 'energy',
    finish: 'metal',
    isCuttable: false,
    isFlow: true,
    flowFreq: 7.5
  });

  const mControlWeight = makeMat({
    baseHex: '#B89E68',
    targetHex: pal.control || '#8A97D4',
    system: 'control',
    finish: 'metallic',
    isCuttable: false
  });

  const mControlClamp = makeMat({
    baseHex: '#767E8A',
    targetHex: pal.control || '#8A97D4',
    system: 'control',
    finish: 'metal',
    isCuttable: false
  });

  const mTransLink = makeMat({
    baseHex: '#8E97A2',
    targetHex: pal.transmission || '#79B09F',
    system: 'transmission',
    finish: 'metal',
    isCuttable: false
  });

  const mAccentWedge = makeMat({
    baseHex: '#7D6862',
    targetHex: pal.accent || '#E8472A',
    system: 'accent',
    finish: 'metallic',
    isCuttable: false
  });

  const mBrassPin = makeMat({
    baseHex: mats.brassHardware || '#CCA95C',
    targetHex: mats.brassHardware || '#CCA95C',
    system: 'neutral',
    finish: 'metallic',
    isCuttable: false
  });

  const root = new THREE.Group();
  root.name = 'elevator-safety-brake-root';

  // -------------------------------------------------------------------------
  // 1. Hoistway Base Plinth, Structural Columns & Back Wall (-Z, Solid)
  // -------------------------------------------------------------------------
  const shaftGroup = new THREE.Group();
  root.add(shaftGroup);

  // Heavy base plinth
  const baseSlab = makeMesh(
    new THREE.BoxGeometry(GEOM.shaftW + 0.36, 0.20, GEOM.shaftD + 0.24),
    mShaftFrame,
    'shaft-plinth'
  );
  baseSlab.position.set(0, 0.10, 0);
  shaftGroup.add(baseSlab);

  // Top headframe beam
  const topBeam = makeMesh(
    new THREE.BoxGeometry(GEOM.shaftW + 0.28, 0.24, GEOM.shaftD + 0.16),
    mShaftFrame,
    'shaft-header'
  );
  topBeam.position.set(0, GEOM.shaftH - 0.12, 0);
  shaftGroup.add(topBeam);

  // Back wall (-Z, non-cuttable)
  const backWall = makeMesh(
    new THREE.BoxGeometry(GEOM.shaftW, GEOM.shaftH - 0.36, GEOM.wallT),
    mShaftBack,
    'shaft-back-wall'
  );
  backWall.position.set(0, GEOM.shaftH * 0.5, GEOM.backWallZ);
  shaftGroup.add(backWall);

  // Horizontal structural shaft ribs on back wall
  for (let i = 0; i < 4; i++) {
    const rib = makeMesh(
      new THREE.BoxGeometry(GEOM.shaftW - 0.24, 0.10, 0.10),
      mShaftFrame
    );
    rib.position.set(0, 0.95 + i * 1.18, GEOM.backWallZ + 0.10);
    shaftGroup.add(rib);
  }

  // Left & right vertical corner pillars (-Z half solid, +Z half cuttable)
  for (const side of [-1, 1]) {
    const sideBack = makeMesh(
      new THREE.BoxGeometry(GEOM.wallT, GEOM.shaftH - 0.36, GEOM.shaftD * 0.54),
      mShaftFrame
    );
    sideBack.position.set(side * (GEOM.shaftW * 0.5 - GEOM.wallT * 0.5), GEOM.shaftH * 0.5, -GEOM.shaftD * 0.23);
    shaftGroup.add(sideBack);

    // Cutaway perch shelf ledge inside left shaft wall for miniature Leo
    if (side === -1) {
      const ledge = makeMesh(new THREE.BoxGeometry(0.46, 0.10, 0.44), mShaftFrame, 'cutaway-ledge');
      ledge.position.set(GEOM.cutawayRimX - 0.04, GEOM.cutawayRimY - 0.05, GEOM.cutawayRimZ - 0.04);
      shaftGroup.add(ledge);
    }
  }

  // -------------------------------------------------------------------------
  // 2. Cuttable +Z Front Hoistway Casing (Slices cleanly open with 45° hatch)
  // -------------------------------------------------------------------------
  const frontShellGroup = new THREE.Group();
  root.add(frontShellGroup);

  // Front casing with subtle inspection window recess
  const frontShape = new THREE.Shape();
  const hw = GEOM.shaftW * 0.5;
  const hh = GEOM.shaftH - 0.42;
  frontShape.moveTo(-hw, 0.20);
  frontShape.lineTo(hw, 0.20);
  frontShape.lineTo(hw, 0.20 + hh);
  frontShape.lineTo(-hw, 0.20 + hh);
  frontShape.closePath();

  // Two clean observation port windows (safely spaced apart)
  const winTop = new THREE.Path();
  winTop.absarc(0, GEOM.govY, 0.34, 0, Math.PI * 2, true);
  frontShape.holes.push(winTop);

  const frontCasingGeom = gears.slab(THREE, frontShape, 0.14, { centerZ: true });
  const frontCasing = makeMesh(frontCasingGeom, mShaftFrontCut, 'shaft-front-casing');
  frontCasing.position.set(0, 0, GEOM.frontWallZ);
  frontShellGroup.add(frontCasing);

  // Subtle cuttable hoistway architectural panels & inspection bezel (avoids blank flat slab on loop close)
  const frontTrimCut = makeMat({
    baseHex: '#9BA4B0',
    targetHex: '#9BA4B0',
    system: 'neutral',
    finish: 'metal',
    isCuttable: true,
    hatchSpacing: 0.085
  });
  const bezelShape = new THREE.Shape();
  bezelShape.absarc(0, GEOM.govY, 0.44, 0, Math.PI * 2, false);
  const bezelHole = new THREE.Path();
  bezelHole.absarc(0, GEOM.govY, 0.34, 0, Math.PI * 2, true);
  bezelShape.holes.push(bezelHole);
  const bezelMesh = makeMesh(gears.slab(THREE, bezelShape, 0.06, { centerZ: true }), frontTrimCut, 'front-port-bezel');
  bezelMesh.position.set(0, 0, GEOM.frontWallZ + 0.08);
  frontShellGroup.add(bezelMesh);

  for (const side of [-1, 1]) {
    const doorPanel = makeMesh(
      new THREE.BoxGeometry(1.06, 2.55, 0.05),
      frontTrimCut,
      `front-door-panel-${side}`
    );
    doorPanel.position.set(side * 0.58, 1.82, GEOM.frontWallZ + 0.075);
    frontShellGroup.add(doorPanel);
  }
  const frontHeaderBand = makeMesh(
    new THREE.BoxGeometry(2.36, 0.24, 0.06),
    frontTrimCut,
    'front-header-band'
  );
  frontHeaderBand.position.set(0, 3.32, GEOM.frontWallZ + 0.08);
  frontShellGroup.add(frontHeaderBand);

  // Front left & right side return walls (+Z half, cuttable)
  for (const side of [-1, 1]) {
    const sideFront = makeMesh(
      new THREE.BoxGeometry(GEOM.wallT, GEOM.shaftH - 0.42, GEOM.shaftD * 0.46),
      mShaftFrontCut
    );
    sideFront.position.set(
      side * (GEOM.shaftW * 0.5 - GEOM.wallT * 0.5),
      0.20 + hh * 0.5,
      GEOM.shaftD * 0.23
    );
    frontShellGroup.add(sideFront);
  }

  // -------------------------------------------------------------------------
  // 3. Twin Vertical Steel T-Guide Rails (Left & Right)
  // -------------------------------------------------------------------------
  const railH = GEOM.shaftH - 0.44;
  for (const side of [-1, 1]) {
    const railGroup = new THREE.Group();
    railGroup.position.set(side * GEOM.railX, GEOM.shaftH * 0.5, GEOM.railZ);

    // T-rail outer flange (faces shaft wall)
    const flange = makeMesh(
      new THREE.BoxGeometry(0.10, railH, GEOM.railFlangeW),
      mRailSteel
    );
    flange.position.x = side * 0.10;
    railGroup.add(flange);

    // T-rail inner machined blade (pinched by safety wedges!)
    const blade = makeMesh(
      new THREE.BoxGeometry(GEOM.railWebW, railH, 0.12),
      mRailSteel,
      side < 0 ? 'rail-left' : 'rail-right'
    );
    blade.position.x = -side * 0.02;
    railGroup.add(blade);

    // Mounting brackets bolting rail to shaft column
    for (let b = 0; b < 5; b++) {
      const br = makeMesh(new THREE.BoxGeometry(0.32, 0.12, 0.30), mShaftFrame);
      br.position.set(side * 0.24, -railH * 0.42 + b * (railH * 0.21), 0);
      railGroup.add(br);
    }

    shaftGroup.add(railGroup);
  }

  // -------------------------------------------------------------------------
  // 4. ENERGY SYSTEM: Overspeed Governor Wheel, Tension Sheave & Steel Rope Loop
  // -------------------------------------------------------------------------
  const govMount = makeMesh(new THREE.BoxGeometry(0.46, 0.46, 0.54), mShaftFrame);
  govMount.position.set(0, GEOM.govY, -0.44);
  shaftGroup.add(govMount);

  const govAxle = makeMesh(new THREE.CylinderGeometry(0.10, 0.10, 0.62, 20), mBrassPin);
  govAxle.rotation.x = Math.PI * 0.5;
  govAxle.position.set(0, GEOM.govY, -0.10);
  shaftGroup.add(govAxle);

  // Outer stationary trip ratchet ring (catches flyweights past +25% overspeed)
  const tripRingShape = new THREE.Shape();
  tripRingShape.absarc(0, 0, GEOM.govRadius + 0.18, 0, Math.PI * 2, false);
  const tripHole = new THREE.Path();
  tripHole.absarc(0, 0, GEOM.govRadius + 0.07, 0, Math.PI * 2, true);
  tripRingShape.holes.push(tripHole);
  const tripRing = makeMesh(gears.slab(THREE, tripRingShape, 0.14, { centerZ: true }), mControlClamp, 'trip-ring');
  tripRing.position.set(0, GEOM.govY, GEOM.govZ + 0.10);
  shaftGroup.add(tripRing);

  // Internal stop lugs inside trip ring (4 notches)
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const lug = makeMesh(new THREE.BoxGeometry(0.11, 0.08, 0.14), mControlClamp);
    lug.position.set(
      Math.cos(ang) * (GEOM.govRadius + 0.05),
      GEOM.govY + Math.sin(ang) * (GEOM.govRadius + 0.05),
      GEOM.govZ + 0.10
    );
    lug.rotation.z = ang;
    shaftGroup.add(lug);
  }

  // Spinning Governor Sheave Wheel Group
  const govWheelGroup = new THREE.Group();
  govWheelGroup.position.set(0, GEOM.govY, GEOM.govZ);
  root.add(govWheelGroup);

  const sheaveShape = new THREE.Shape();
  sheaveShape.absarc(0, 0, GEOM.govRadius, 0, Math.PI * 2, false);
  gears.windows(THREE, sheaveShape, 4, 0.18, GEOM.govRadius - 0.12, 0.11);
  const sheaveRim = makeMesh(gears.slab(THREE, sheaveShape, 0.18, { centerZ: true }), mEnergyWheel, 'governor-wheel');
  govWheelGroup.add(sheaveRim);

  // Rope groove flange lip
  const grooveRing = makeMesh(
    gears.cylinderBore(THREE, GEOM.govRadius + 0.04, GEOM.govRadius - 0.04, 0.08, 36),
    mEnergyWheel
  );
  grooveRing.rotation.x = Math.PI * 0.5;
  grooveRing.position.z = -0.07;
  govWheelGroup.add(grooveRing);

  // CONTROL SYSTEM: Two Balanced Centrifugal Flyweights Mounted on Governor Wheel
  const flyweightPivots = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    const baseAngle = side > 0 ? 0.35 : Math.PI + 0.35;
    pivot.position.set(Math.cos(baseAngle) * 0.26, Math.sin(baseAngle) * 0.26, 0.13);
    pivot.rotation.z = baseAngle;

    // Flyweight curved lever arm (gears.hull)
    const armShape = gears.hull(THREE, [
      { x: 0, y: 0, r: 0.075 },
      { x: 0.06, y: 0.29, r: 0.105 }
    ]);
    const armMesh = makeMesh(gears.slab(THREE, armShape, 0.09, { centerZ: true }), mControlWeight, `flyweight-${side}`);
    pivot.add(armMesh);

    // Brass pivot pin
    const pin = makeMesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 14), mBrassPin);
    pin.rotation.x = Math.PI * 0.5;
    pivot.add(pin);

    // Weighted brass tip boss
    const tipBoss = makeMesh(new THREE.CylinderGeometry(0.085, 0.085, 0.12, 16), mControlWeight);
    tipBoss.rotation.x = Math.PI * 0.5;
    tipBoss.position.set(0.06, 0.29, 0.02);
    pivot.add(tipBoss);

    govWheelGroup.add(pivot);
    flyweightPivots.push({ pivot, baseAngle, side });
  }

  // Governor Rope Clamp Jaw (mounted beside left governor rope run)
  const clampPivot = new THREE.Group();
  clampPivot.position.set(-GEOM.ropeX - 0.24, GEOM.govY - 0.38, GEOM.ropeZ + 0.06);
  root.add(clampPivot);

  const clampBodyShape = gears.hull(THREE, [
    { x: 0, y: 0, r: 0.09 },
    { x: 0.22, y: 0.02, r: 0.08 }
  ]);
  const clampJawMesh = makeMesh(gears.slab(THREE, clampBodyShape, 0.14, { centerZ: true }), mControlClamp, 'rope-clamp-jaw');
  clampPivot.add(clampJawMesh);

  const clampAnvil = makeMesh(new THREE.BoxGeometry(0.12, 0.24, 0.16), mShaftFrame, 'rope-clamp-anvil');
  clampAnvil.position.set(-GEOM.ropeX + 0.12, GEOM.govY - 0.38, GEOM.ropeZ + 0.06);
  root.add(clampAnvil);

  // Lower Tension Sheave (smooth grooved pulley matching rope loop diameter, never toothed gear)
  const tensionWheel = new THREE.Group();
  tensionWheel.position.set(0, GEOM.tensionY, GEOM.govZ);
  root.add(tensionWheel);

  const tensionShape = new THREE.Shape();
  tensionShape.absarc(0, 0, GEOM.tensionRadius, 0, Math.PI * 2, false);
  gears.windows(THREE, tensionShape, 4, 0.14, GEOM.tensionRadius - 0.11, 0.10);
  const tensionRim = makeMesh(gears.slab(THREE, tensionShape, 0.14, { centerZ: true }), mEnergyWheel, 'tension-sheave');
  tensionWheel.add(tensionRim);

  const tensionGroove = makeMesh(
    gears.cylinderBore(THREE, GEOM.tensionRadius + 0.04, GEOM.tensionRadius - 0.04, 0.07, 36),
    mEnergyWheel
  );
  tensionGroove.rotation.x = Math.PI * 0.5;
  tensionGroove.position.z = -0.05;
  tensionWheel.add(tensionGroove);

  const tensionAxle = makeMesh(new THREE.CylinderGeometry(0.08, 0.08, 0.42, 18), mBrassPin);
  tensionAxle.rotation.x = Math.PI * 0.5;
  tensionAxle.position.set(0, GEOM.tensionY, -0.14);
  shaftGroup.add(tensionAxle);

  // Steel Governor Rope Loop (continuous closed loop wrapping upper governor & lower tension sheaves)
  const ropeLeftCurve = new THREE.LineCurve3(
    new THREE.Vector3(-GEOM.ropeX, GEOM.govY, GEOM.ropeZ),
    new THREE.Vector3(-GEOM.ropeX, GEOM.tensionY, GEOM.ropeZ)
  );
  const ropeRightCurve = new THREE.LineCurve3(
    new THREE.Vector3(GEOM.ropeX, GEOM.tensionY, GEOM.ropeZ),
    new THREE.Vector3(GEOM.ropeX, GEOM.govY, GEOM.ropeZ)
  );
  const buildArcPoints = (cy, rx, ry, a0, a1, steps = 20) => {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (a1 - a0) * (i / steps);
      pts.push(new THREE.Vector3(Math.cos(a) * rx, cy + Math.sin(a) * ry, GEOM.ropeZ));
    }
    return new THREE.CatmullRomCurve3(pts);
  };
  const ropeTopCurve = buildArcPoints(GEOM.govY, GEOM.ropeX, GEOM.govRadius, 0, Math.PI, 20);
  const ropeBotCurve = buildArcPoints(GEOM.tensionY, GEOM.ropeX, GEOM.tensionRadius, Math.PI, Math.PI * 2, 20);

  const ropeLeftMesh = makeMesh(new THREE.TubeGeometry(ropeLeftCurve, 32, 0.042, 10, false), mEnergyRopeFlow, 'gov-rope-left');
  const ropeRightMesh = makeMesh(new THREE.TubeGeometry(ropeRightCurve, 32, 0.042, 10, false), mEnergyRopeFlow, 'gov-rope-right');
  const ropeTopMesh = makeMesh(new THREE.TubeGeometry(ropeTopCurve, 24, 0.042, 10, false), mEnergyRopeFlow, 'gov-rope-top');
  const ropeBotMesh = makeMesh(new THREE.TubeGeometry(ropeBotCurve, 24, 0.042, 10, false), mEnergyRopeFlow, 'gov-rope-bottom');
  root.add(ropeLeftMesh, ropeRightMesh, ropeTopMesh, ropeBotMesh);
  flowStreams.push(
    { mesh: ropeLeftMesh, mat: mEnergyRopeFlow.mat, speedScale: 0.0, manual: true },
    { mesh: ropeRightMesh, mat: mEnergyRopeFlow.mat, speedScale: 0.0, manual: true }
  );

  // Main Overhead Hoist Cable (visibly snaps at Hook Beat and reconnects cleanly at loop wrap)
  const mainCableUpper = makeMesh(new THREE.CylinderGeometry(0.052, 0.052, 1.45, 12), mShaftFrame, 'hoist-cable-upper');
  mainCableUpper.position.set(0, 4.65, -0.34);
  root.add(mainCableUpper);

  const mainCableLower = makeMesh(new THREE.CylinderGeometry(0.052, 0.052, 1.15, 12), mShaftFrame, 'hoist-cable-lower');
  mainCableLower.position.set(0, 3.35, -0.34);
  root.add(mainCableLower);

  // -------------------------------------------------------------------------
  // 5. ELEVATOR CAB + TRANSMISSION LINKAGE + ACCENT PROGRESSIVE WEDGE BRAKES
  // -------------------------------------------------------------------------
  const cabGroup = new THREE.Group();
  cabGroup.position.set(0, GEOM.cabRestY, 0);
  root.add(cabGroup);

  // Cab structural back panel (-Z, solid)
  const cabBack = makeMesh(new THREE.BoxGeometry(GEOM.cabW, GEOM.cabH, 0.10), mCabFrame, 'cab-back');
  cabBack.position.set(0, 0, -0.40);
  cabGroup.add(cabBack);

  // Cab roof beam & floor platform (solid steel frame)
  const cabRoof = makeMesh(new THREE.BoxGeometry(GEOM.cabW + 0.14, 0.14, GEOM.cabD), mCabFrame, 'cab-roof');
  cabRoof.position.set(0, GEOM.cabH * 0.5, 0);
  cabGroup.add(cabRoof);

  const cabFloor = makeMesh(new THREE.BoxGeometry(GEOM.cabW + 0.22, 0.16, GEOM.cabD + 0.06), mCabFrame, 'cab-floor');
  cabFloor.position.set(0, -GEOM.cabH * 0.5, 0);
  cabGroup.add(cabFloor);

  // Cab left & right side walls
  for (const side of [-1, 1]) {
    const cabSide = makeMesh(new THREE.BoxGeometry(0.10, GEOM.cabH, GEOM.cabD), mCabFrame);
    cabSide.position.set(side * (GEOM.cabW * 0.5 - 0.05), 0, 0);
    cabGroup.add(cabSide);
  }

  // Cuttable front cab door fascia (+Z)
  const cabFrontDoor = makeMesh(new THREE.BoxGeometry(GEOM.cabW - 0.18, GEOM.cabH - 0.18, 0.08), mCabWallCut, 'cab-front-door');
  cabFrontDoor.position.set(0, 0, 0.42);
  cabGroup.add(cabFrontDoor);

  // TRANSMISSION: Steel Actuator Linkage Underneath Cab
  const linkageGroup = new THREE.Group();
  linkageGroup.position.set(0, -GEOM.cabH * 0.5 - 0.28, 0.22);
  cabGroup.add(linkageGroup);

  // Central fulcrum bracket bolted under cab floor
  const fulcrumBlock = makeMesh(new THREE.BoxGeometry(0.24, 0.22, 0.20), mShaftFrame);
  linkageGroup.add(fulcrumBlock);

  // Pivoting steel rocker bar (yanked up on left side by clamped governor rope!)
  const rockerPivot = new THREE.Group();
  linkageGroup.add(rockerPivot);

  const rockerShape = gears.hull(THREE, [
    { x: -0.98, y: 0, r: 0.07 },
    { x: 0.98, y: 0, r: 0.07 }
  ]);
  const rockerBar = makeMesh(gears.slab(THREE, rockerShape, 0.10, { centerZ: true }), mTransLink, 'safety-linkage-bar');
  rockerPivot.add(rockerBar);

  // Rope-to-linkage clevis collar (connects left governor rope to linkage arm)
  const ropeClevis = makeMesh(new THREE.BoxGeometry(0.18, 0.22, 0.18), mTransLink, 'rope-clevis');
  ropeClevis.position.set(-GEOM.ropeX, 0.12, -0.20);
  rockerPivot.add(ropeClevis);

  // Central pivot pin
  const linkPin = makeMesh(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 16), mBrassPin);
  linkPin.rotation.x = Math.PI * 0.5;
  rockerPivot.add(linkPin);

  // Twin vertical wedge-lift rods connecting linkage to left & right tapered wedges
  const liftRods = [];
  for (const side of [-1, 1]) {
    const rod = makeMesh(new THREE.CylinderGeometry(0.036, 0.036, 0.46, 12), mTransLink);
    rod.position.set(side * (GEOM.railX - 0.14), -0.18, -0.02);
    linkageGroup.add(rod);
    liftRods.push({ rod, side });
  }

  // ACCENT: Twin Progressive Wedge Safety Gear Housings & Tapered Pinch Jaws
  const wedgeAssemblies = [];
  for (const side of [-1, 1]) {
    const blockGroup = new THREE.Group();
    blockGroup.position.set(side * GEOM.railX, GEOM.brakeRelY, GEOM.railZ);
    cabGroup.add(blockGroup);

    // Tapered U-shaped safety block housing straddling the vertical T-rail
    const backHousing = makeMesh(new THREE.BoxGeometry(0.68, 0.56, 0.14), mShaftFrame);
    backHousing.position.set(0, 0, -0.18);
    blockGroup.add(backHousing);

    for (const s2 of [-1, 1]) {
      const cheek = makeMesh(new THREE.BoxGeometry(0.11, 0.56, 0.44), mShaftFrame);
      cheek.position.set(s2 * 0.29, 0, 0);
      blockGroup.add(cheek);
    }

    // Inner & outer tapered steel wedges that drive UP and PINCH inward onto rail blade!
    const wedgePair = [];
    for (const jawDir of [-1, 1]) {
      const wShape = new THREE.Shape();
      // Tapered wedge profile (narrow top tip, thick lower base)
      if (jawDir < 0) {
        wShape.moveTo(0.0, -0.20);
        wShape.lineTo(0.14, -0.20);
        wShape.lineTo(0.14, 0.20);
        wShape.lineTo(0.05, 0.20);
        wShape.closePath();
      } else {
        wShape.moveTo(-0.14, -0.20);
        wShape.lineTo(0.0, -0.20);
        wShape.lineTo(-0.05, 0.20);
        wShape.lineTo(-0.14, 0.20);
        wShape.closePath();
      }
      const wMesh = makeMesh(
        gears.slab(THREE, wShape, 0.22, { centerZ: true }),
        mAccentWedge,
        `wedge-${side}-${jawDir}`
      );
      wMesh.position.set(jawDir * 0.21, -0.16, 0.04);
      blockGroup.add(wMesh);
      wedgePair.push({ mesh: wMesh, jawDir });
    }

    wedgeAssemblies.push({ blockGroup, side, wedgePair });
  }

  // -------------------------------------------------------------------------
  // 6. VFX: Pinch Force Arrows + Impact Bursts (Clamp Trip & Rail Lock)
  // -------------------------------------------------------------------------
  const pinchArrowLeft = vfx.createForceArrow(THREE, createCelMaterial, {
    length: 0.48,
    shaftRadius: 0.045,
    headLength: 0.17,
    headRadius: 0.105,
    colorHex: pal.accent || '#E8472A',
    system: 'accent',
    finish: 'matte'
  });
  pinchArrowLeft.group.rotation.z = -Math.PI * 0.5; // points +X toward left rail
  root.add(pinchArrowLeft.group);

  const pinchArrowRight = vfx.createForceArrow(THREE, createCelMaterial, {
    length: 0.48,
    shaftRadius: 0.045,
    headLength: 0.17,
    headRadius: 0.105,
    colorHex: pal.accent || '#E8472A',
    system: 'accent',
    finish: 'matte'
  });
  pinchArrowRight.group.rotation.z = Math.PI * 0.5; // points -X toward right rail
  root.add(pinchArrowRight.group);

  const impactBurst = vfx.createImpactBurst(THREE, {
    colorHex: pal.accent || '#E8472A',
    ringColorHex: pal.energy || '#E6B94F',
    ticks: 10,
    baseRadius: 0.48
  });
  root.add(impactBurst.group);

  // Governor overspeed torque arrows (XY plane around governor wheel)
  const govTorqueA = vfx.createTorqueArrow(THREE, createCelMaterial, {
    radius: 0.78,
    startAngle: 0.35,
    sweepAngle: 1.2,
    bandWidth: 0.085,
    bandHeight: 0.07,
    headWidth: 0.19,
    headLength: 0.22,
    colorHex: pal.energy || '#E6B94F',
    system: 'energy',
    finish: 'glossy'
  });
  govTorqueA.group.rotation.x = Math.PI * 0.5;
  govTorqueA.group.position.set(0, GEOM.govY, 0.20);
  root.add(govTorqueA.group);

  const govTorqueB = vfx.createTorqueArrow(THREE, createCelMaterial, {
    radius: 0.78,
    startAngle: Math.PI + 0.35,
    sweepAngle: 1.2,
    bandWidth: 0.085,
    bandHeight: 0.07,
    headWidth: 0.19,
    headLength: 0.22,
    colorHex: pal.energy || '#E6B94F',
    system: 'energy',
    finish: 'glossy'
  });
  govTorqueB.group.rotation.x = Math.PI * 0.5;
  govTorqueB.group.position.set(0, GEOM.govY, 0.20);
  root.add(govTorqueB.group);

  // Centrifugal overspeed pulse rings radiating from governor flyweights
  const govPulseRings = vfx.createPulseRings(THREE, {
    count: 3,
    colorHex: pal.control || '#8A97D4',
    innerRadius: 0.44,
    outerRadius: 1.06,
    ringThickness: 0.052,
    speed: 0.92,
    plane: 'xy',
    maxOpacity: 0.68
  });
  govPulseRings.group.position.set(0, GEOM.govY, 0.22);
  root.add(govPulseRings.group);

  // Twin steel-on-steel rail braking spark streams (left & right T-guide rails)
  const railSparksLeft = vfx.createSparkStream(THREE, {
    count: 22,
    colorHex: '#E88B38',
    coreHex: '#F0DF90',
    speed: 3.1,
    spread: 0.46,
    gravity: 3.2,
    streakLen: 0.32,
    streakWidth: 0.032,
    life: 0.42,
    seed: 701
  });
  root.add(railSparksLeft.group);

  const railSparksRight = vfx.createSparkStream(THREE, {
    count: 22,
    colorHex: '#E88B38',
    coreHex: '#F0DF90',
    speed: 3.1,
    spread: 0.46,
    gravity: 3.2,
    streakLen: 0.32,
    streakWidth: 0.032,
    life: 0.42,
    seed: 702
  });
  root.add(railSparksRight.group);

  // Twin clamping grip stress pulse rings at left & right wedge pinch jaws
  const railGripPulseL = vfx.createPulseRings(THREE, {
    count: 3,
    colorHex: pal.accent || '#E8472A',
    innerRadius: 0.24,
    outerRadius: 0.72,
    ringThickness: 0.048,
    speed: 1.05,
    plane: 'xy',
    maxOpacity: 0.70
  });
  root.add(railGripPulseL.group);

  const railGripPulseR = vfx.createPulseRings(THREE, {
    count: 3,
    colorHex: pal.accent || '#E8472A',
    innerRadius: 0.24,
    outerRadius: 0.72,
    ringThickness: 0.048,
    speed: 1.05,
    plane: 'xy',
    maxOpacity: 0.70
  });
  root.add(railGripPulseR.group);

  let lastCabY = GEOM.cabRestY;
  let lastWedgeWorldY = GEOM.cabRestY + GEOM.brakeRelY;

  // -------------------------------------------------------------------------
  // 7. Deterministic Kinematics Update (100% locked to timeline.txt)
  // -------------------------------------------------------------------------
  function update(t, clockPhase, state) {
    const loopReset = smoothstep(duration - 2.20, duration - 0.16, t);

    // Phase 1: Governor wheel speed curve (normal -> accelerates at 17.0s -> overspeed trip at 33.8s -> clamps dead at 37.0s)
    const accelU = smoothstep(17.0, 33.8, t) * (1.0 - loopReset);
    const clampLockU = smoothstep(36.4, 37.3, t) * (1.0 - loopReset);

    // Analytical governor wheel spin (stops cleanly when rope clamp bites at 37.0s)
    let govAngle = 0;
    if (t < 37.0) {
      const baseSpin = t * 2.2;
      const extraSpin = Math.max(0, t - 17.0) * Math.max(0, t - 17.0) * 0.13;
      govAngle = -(baseSpin + extraSpin);
    } else {
      const stopBase = 37.0 * 2.2 + 20.0 * 20.0 * 0.13;
      const settle = Math.min(1.0, (t - 37.0) / 0.35);
      govAngle = -(stopBase + 0.35 * (1.0 - (1.0 - settle) * (1.0 - settle)));
      // Smooth wrap to 2*pi multiple during seamless loop reset
      if (loopReset > 0.001) {
        const nearestTurn = Math.round(govAngle / (Math.PI * 2)) * (Math.PI * 2);
        govAngle = govAngle + (nearestTurn - govAngle) * loopReset;
      }
    }

    govWheelGroup.rotation.z = govAngle;
    tensionWheel.rotation.z = govAngle * (GEOM.govRadius / GEOM.tensionRadius);

    // Update governor rope chevron flow phase (freezes dead when clamped!)
    const ropeFlowPhase = -govAngle * 0.55;
    mEnergyRopeFlow.mat.uniforms.uFlowPhase.value = ropeFlowPhase;

    // Centrifugal flyweights swing outward as speed climbs, flip full out at +25% overspeed
    const flySwing = (0.14 + 0.42 * accelU + 0.28 * smoothstep(32.0, 36.6, t)) * (1.0 - loopReset);
    for (const fw of flyweightPivots) {
      fw.pivot.rotation.z = fw.baseAngle - flySwing;
    }

    // Rope clamp jaw slams shut onto left governor rope at t = 36.4 -> 37.3s
    clampPivot.rotation.z = -0.32 + 0.50 * clampLockU;

    // Cab descent & linkage yank:
    // - Subtle hook drop jolt (0.15s -> 1.8s)
    // - Smooth overspeed drop after rope clamp (39.2s -> 54.0s)
    // - Decelerates to dead stop during rail pinch (50.4s -> 55.6s)
    // - Resets smoothly to cabRestY during loopReset
    const hookDrop = Math.sin(clamp((t - 0.15) / 2.2, 0, 1) * Math.PI) * 0.16 * (1.0 - smoothstep(2.4, 3.2, t));
    const slideDownU = smoothstep(39.2, 54.0, t) * (1.0 - loopReset);
    const cabY = GEOM.cabRestY - hookDrop - GEOM.cabDropDist * slideDownU;

    // Deterministic cab tremor during overspeed descent & intense rail-grinding deceleration
    const fallTremor = smoothstep(37.2, 41.0, t) * (1.0 - smoothstep(50.2, 50.8, t)) * 0.42;
    const grindTremor = smoothstep(50.3, 50.65, t) * (1.0 - smoothstep(53.4, 54.6, t)) * 0.95;
    const cabTr = vfx.evalTremor(t, clamp(fallTremor + grindTremor, 0, 1) * (1.0 - loopReset), 52.0);
    cabGroup.position.set(cabTr.x, cabY + cabTr.y * 0.5, cabTr.z);
    lastCabY = cabY;

    // Main hoist cable visually snaps & recoils during hook & cutaway, reconnects at loopReset
    const snapU = smoothstep(0.05, 0.45, t) * (1.0 - loopReset);
    mainCableUpper.position.y = 4.65 + 0.48 * snapU;
    mainCableUpper.rotation.z = 0.08 * snapU * Math.sin(t * 9.0) * Math.exp(-Math.max(0, t - 0.2) * 1.4);
    mainCableLower.position.y = cabY + 0.96 - 0.20 * snapU;
    mainCableLower.rotation.z = -0.14 * snapU;

    // Safety linkage arm yanked upward on left side once rope clamps and cab drops (41.0s -> 45.6s)
    const linkagePullU = smoothstep(41.0, 45.6, t) * (1.0 - loopReset);
    rockerPivot.rotation.z = -0.19 * linkagePullU;
    rockerPivot.position.y = 0.05 * linkagePullU;
    for (const lr of liftRods) {
      lr.rod.position.y = -0.18 + 0.24 * smoothstep(45.9, 50.4, t) * (1.0 - loopReset);
    }

    // Progressive tapered wedges drive straight UP and PINCH hard onto both steel T-rails (46.05s -> 50.60s)!
    const wedgeDriveU = smoothstep(46.05, 50.60, t) * (1.0 - loopReset);
    for (const wa of wedgeAssemblies) {
      for (const wp of wa.wedgePair) {
        // As wedge rises along taper (+Y), inner face converges inward toward rail blade!
        const xOff = wp.jawDir * (0.21 - 0.132 * wedgeDriveU);
        const yOff = -0.17 + GEOM.wedgeTravelY * wedgeDriveU;
        wp.mesh.position.set(xOff, yOff, 0.04);
      }
    }

    const wedgeWorldY = cabY + GEOM.brakeRelY - 0.17 + GEOM.wedgeTravelY * wedgeDriveU;
    lastWedgeWorldY = wedgeWorldY;

    // Explode support (optional front shell shift)
    const frontEx = state?.explode?.frontShell;
    if (frontEx) {
      frontShellGroup.position.set(frontEx.offset[0], frontEx.offset[1], frontEx.offset[2]);
    } else {
      frontShellGroup.position.set(0, 0, 0);
    }

    // Force arrows pulse inward onto both steel rails during rail-pinch climax (50.0s -> 58.6s)
    const pinchVis = t >= 50.0 && t <= 58.6 && loopReset < 0.2;
    const pinchStrength = smoothstep(50.0, 50.8, t) * smoothstep(58.6, 57.8, t);
    pinchArrowLeft.group.position.set(-GEOM.railX - 0.54, wedgeWorldY + 0.02, 0.28);
    pinchArrowRight.group.position.set(GEOM.railX + 0.54, wedgeWorldY + 0.02, 0.28);
    pinchArrowLeft.setActive(pinchVis, pinchStrength, t * 5.0);
    pinchArrowRight.setActive(pinchVis, pinchStrength, t * 5.0);

    // Governor overspeed torque arrows & centrifugal pulse rings (17.0s -> 37.3s)
    const govTorqueAct = smoothstep(17.0, 18.2, t) * (1.0 - smoothstep(36.9, 37.35, t)) * (1.0 - loopReset);
    govTorqueA.setActive(govTorqueAct > 0.03, govTorqueAct, t * (2.0 + 1.8 * accelU));
    govTorqueB.setActive(govTorqueAct > 0.03, govTorqueAct, t * (2.0 + 1.8 * accelU) + 0.5);

    const govPulseAct = smoothstep(26.5, 31.8, t) * (1.0 - smoothstep(37.1, 37.8, t)) * (1.0 - loopReset);
    govPulseRings.update(t, govPulseAct, t >= 31.8 ? (pal.accent || '#E8472A') : (pal.control || '#8A97D4'));

    // Twin steel-on-steel rail braking sparks + clamping stress rings (50.2s -> 56.2s)
    const railSparkAct = smoothstep(50.2, 50.65, t) * (1.0 - smoothstep(53.8, 55.2, t)) * (1.0 - loopReset);
    railSparksLeft.group.position.set(-GEOM.railX, wedgeWorldY + 0.14, 0.28);
    railSparksRight.group.position.set(GEOM.railX, wedgeWorldY + 0.14, 0.28);
    railSparksLeft.update(t, railSparkAct, [-0.38, 0.92, 0.35]);
    railSparksRight.update(t, railSparkAct, [0.38, 0.92, 0.35]);

    const gripPulseAct = smoothstep(50.35, 50.85, t) * (1.0 - smoothstep(55.4, 56.8, t)) * (1.0 - loopReset);
    railGripPulseL.group.position.set(-GEOM.railX, wedgeWorldY + 0.04, 0.26);
    railGripPulseR.group.position.set(GEOM.railX, wedgeWorldY + 0.04, 0.26);
    railGripPulseL.update(t, gripPulseAct);
    railGripPulseR.update(t, gripPulseAct);

    // Update live telemetry numbers for HUD gauges
    let speedPct = 100;
    if (t < 17.0) {
      speedPct = 100;
    } else if (t < 37.0) {
      speedPct = 100 + 28 * smoothstep(17.0, 34.5, t);
    } else if (t < 50.4) {
      speedPct = 128;
    } else if (t < 56.5) {
      speedPct = 128 * (1.0 - smoothstep(50.4, 56.0, t));
    } else {
      speedPct = 100 * loopReset;
    }
    metrics.live.cabSpeedPct = Math.round(speedPct);
    metrics.live.clampForceKn = Math.round(84 * wedgeDriveU);

    // Update all world-space dynamicAnchors every frame!
    dynamicAnchors.floor_left.set(GEOM.floorLeftX, GEOM.baseY, 0.46);
    dynamicAnchors.floor_right.set(GEOM.floorRightX, GEOM.baseY, 0.46);
    dynamicAnchors.cutaway_rim.set(GEOM.cutawayRimX, GEOM.cutawayRimY, GEOM.cutawayRimZ);
    // Leo dynamic_ride perch sits squarely on the moving elevator cab lower deck!
    dynamicAnchors.linkage_ride.set(-0.34, cabY - GEOM.cabH * 0.5 + 0.09, 0.46);
    dynamicAnchors.governor_wheel.set(0.0, GEOM.govY, 0.22);
    dynamicAnchors.flyweights.set(0.46 + 0.16 * flySwing, GEOM.govY + 0.16, 0.26);
    dynamicAnchors.rope_clamp.set(-GEOM.ropeX, GEOM.govY - 0.38, 0.24);
    dynamicAnchors.safety_linkage.set(0.0, cabY - GEOM.cabH * 0.5 - 0.28 + 0.05 * linkagePullU, 0.32);
    dynamicAnchors.wedge_left.set(-GEOM.railX, wedgeWorldY, 0.28);
    dynamicAnchors.wedge_right.set(GEOM.railX, wedgeWorldY, 0.28);
    dynamicAnchors.rail_pinch.set(0.0, wedgeWorldY + 0.10, 0.24);
  }

  function afterCamera(t, camera) {
    impactBurst.updateAtTime(
      t,
      [
        { t: 37.0, duration: 0.36, pos: [-GEOM.ropeX, GEOM.govY - 0.38, 0.30], scale: 0.76 },
        { t: 50.45, duration: 0.42, pos: [-GEOM.railX, lastWedgeWorldY, 0.34], scale: 1.25 },
        { t: 50.51, duration: 0.42, pos: [GEOM.railX, lastWedgeWorldY, 0.34], scale: 1.25 }
      ],
      camera
    );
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
