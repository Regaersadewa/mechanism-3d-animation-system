// projects/08-aircraft-wheel-fuse-plug/scene.js
// 3D Mechanical Cutaway: Commercial Aircraft Main Wheel, Carbon Brake Stack & Thermal Fuse Plug
// Axle along Z-axis so +Z section cut exposes the full radial cross-section cleanly.

export function createScene({ THREE, blueprint, theme, gears, vfx, createCelMaterial }) {
  // =========================================================================
  // SINGLE SOURCE OF TRUTH — GEOM
  // =========================================================================
  const GEOM = {
    baseY: 0.0,
    padHeight: 0.24,
    padWidth: 6.4,
    padDepth: 3.1,

    // Wheel & Tire radial dimensions (axle along Z)
    tireOuterR: 2.66,
    tireInnerR: 2.30,      // Carcass thickness = 0.36 (>= 0.06)
    tireHalfW: 0.96,       // Total tire width = 1.92 (z = -0.96 .. +0.96)
    wheelCenterY: 2.86,    // Inflated center height (slight 0.04 static contact squish)
    deflateDropY: 0.26,    // Drop height when tire goes flat

    // Forged Aluminum Split-Wheel Rim
    rimBeadOuterR: 1.84,   // Outer rim flange radius
    rimBarrelOutR: 1.58,   // Tire bead seat / barrel exterior radius
    rimBarrelInR: 1.32,    // Barrel interior radius (wall thickness = 0.26 >= 0.06)
    rimHalfW: 0.84,
    cutSplitZ: 0.06,       // Z boundary separating uncuttable rear half vs cuttable front half

    // Brake Heat Shield & Cooling/Vent Annulus (open space r = 1.00 .. 1.32)
    heatShieldOutR: 1.00,
    heatShieldInR: 0.93,   // Thickness = 0.07 >= 0.06

    // Multi-Disc Carbon Brake Stack (r = 0.46 .. 0.90)
    brakeOutR: 0.90,
    brakeInR: 0.46,
    brakeDiscCount: 5,
    brakeDiscThick: 0.14,
    brakeDiscPitch: 0.22,

    // Landing Gear Hollow Axle & Torque Tube
    axleOutR: 0.42,
    axleInR: 0.22,
    axleHalfW: 1.14,

    // Thermal Fuse Plugs (3 radial plugs spaced 120 deg; Hero Plug at +64 deg upper-right)
    plugAngleRad: (64 * Math.PI) / 180,
    plugAnglesDeg: [64, 184, 304],
    plugOuterR: 1.66,      // Pressurized nitrogen side (sticks clearly into tire cavity)
    plugInnerR: 1.21,      // Vent side (opens into cooling annulus r = 1.00 .. 1.32)
    plugBodyOutR: 0.215,   // Threaded brass body outer radius (bold & readable)
    plugBodyInR: 0.115,    // Central bore radius (brass wall = 0.10 >= 0.06)
    plugCoreR: 0.108,      // Eutectic fusible alloy core radius
    plugCoreLen: 0.36,

    // Character anchor baselines
    floorLeft: [-2.18, 0.24, 1.18],
    floorRight: [2.18, 0.24, 1.18]
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const smoothstep = (e0, e1, x) => {
    const u = clamp((x - e0) / Math.max(1e-5, e1 - e0), 0, 1);
    return u * u * (3 - 2 * u);
  };

  const root = new THREE.Group();
  const cuttablePairs = [];
  const flowStreams = [];
  const dynamicAnchors = {
    floor_left: new THREE.Vector3(...GEOM.floorLeft),
    floor_right: new THREE.Vector3(...GEOM.floorRight),
    cutaway_rim: new THREE.Vector3(),
    cutaway_plug_perch: new THREE.Vector3(),
    carbon_brakes: new THREE.Vector3(),
    nitrogen_chamber: new THREE.Vector3(),
    aluminum_rim: new THREE.Vector3(),
    fuse_plug: new THREE.Vector3(),
    vent_plume: new THREE.Vector3(),
    tire_contact: new THREE.Vector3(0, GEOM.padHeight + 0.05, 0.42)
  };
  const metrics = {
    baseY: GEOM.baseY,
    live: {
      brakeTempC: 115,
      tirePsi: 200,
      plugTempC: 45,
      wheelRpm: 0
    }
  };

  const pal = theme.palette;

  function makeMat(opts) {
    const pair = createCelMaterial(opts);
    if (pair.isCuttable) cuttablePairs.push(pair);
    return pair;
  }

  function addMesh(parent, geom, pair, pos = null, rot = null) {
    const m = new THREE.Mesh(geom, pair.mat);
    m.userData.ndMat = pair.ndMat;
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(m);
    return m;
  }

  // =========================================================================
  // MATERIALS (All hex safely within #343942 .. #F1EFEA)
  // =========================================================================
  const matTarmac = makeMat({
    baseHex: '#565D68',
    targetHex: '#565D68',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false
  });
  const matRunwayStripe = makeMat({
    baseHex: '#DEC059',
    targetHex: '#DEC059',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false
  });
  const matChock = makeMat({
    baseHex: '#434952',
    targetHex: '#434952',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false
  });

  // Aircraft Tire Rubber (rear solid + front cuttable)
  const matTireRear = makeMat({
    baseHex: '#3B414B',
    targetHex: '#454C58',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false
  });
  const matTireFront = makeMat({
    baseHex: '#3B414B',
    targetHex: '#454C58',
    system: 'neutral',
    finish: 'matte',
    isCuttable: true,
    hatchSpacing: 0.11
  });
  const matTireTread = makeMat({
    baseHex: '#4B525E',
    targetHex: '#535B68',
    system: 'neutral',
    finish: 'matte',
    isCuttable: true,
    hatchSpacing: 0.11
  });
  const matTireTreadRear = makeMat({
    baseHex: '#4B525E',
    targetHex: '#535B68',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false
  });
  const matBeadWire = makeMat({
    baseHex: '#9BA3AE',
    targetHex: '#B6BFC9',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false
  });

  // Forged Aluminum Split-Wheel Rim (transmission system)
  const matRimRear = makeMat({
    baseHex: '#C7CDD5',
    targetHex: pal.transmission,
    system: 'transmission',
    finish: 'metal',
    isCuttable: false
  });
  const matRimFront = makeMat({
    baseHex: '#CFD5DD',
    targetHex: pal.transmission,
    system: 'transmission',
    finish: 'metal',
    isCuttable: true,
    hatchSpacing: 0.085
  });
  const matBoltSteel = makeMat({
    baseHex: '#7A8390',
    targetHex: '#94A3B2',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false
  });
  const matBoltFront = makeMat({
    baseHex: '#7A8390',
    targetHex: '#94A3B2',
    system: 'neutral',
    finish: 'metal',
    isCuttable: true
  });

  // Stainless Heat Shield
  const matHeatShieldRear = makeMat({
    baseHex: '#A7B0BC',
    targetHex: '#C2B79B',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false
  });
  const matHeatShieldFront = makeMat({
    baseHex: '#A7B0BC',
    targetHex: '#C2B79B',
    system: 'neutral',
    finish: 'metal',
    isCuttable: true
  });

  // Carbon Multi-Disc Brake Stack (energy system — heats up brightly!)
  const matBrakeRotor = makeMat({
    baseHex: '#4C535F',
    targetHex: pal.energy,
    system: 'energy',
    finish: 'matte',
    isCuttable: false
  });
  const matBrakeRotorFront = makeMat({
    baseHex: '#4C535F',
    targetHex: pal.energy,
    system: 'energy',
    finish: 'matte',
    isCuttable: true,
    hatchSpacing: 0.08
  });
  const matBrakeStator = makeMat({
    baseHex: '#5E6673',
    targetHex: '#E5963E',
    system: 'energy',
    finish: 'matte',
    isCuttable: false
  });
  const matBrakeGlow = makeMat({
    baseHex: '#E88B38',
    targetHex: '#E8472A',
    system: 'energy',
    finish: 'glossy',
    isCuttable: false
  });
  const matPiston = makeMat({
    baseHex: '#8E97A4',
    targetHex: '#A6B0BD',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false
  });

  // Landing Gear Axle & Torque Tube
  const matAxle = makeMat({
    baseHex: '#7D8694',
    targetHex: '#8E97A6',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false
  });
  const matAxleCap = makeMat({
    baseHex: '#9DA6B2',
    targetHex: '#ADB6C2',
    system: 'neutral',
    finish: 'metal',
    isCuttable: true
  });

  // Brass Thermal Fuse Plug Body & Eutectic Alloy Core (accent system)
  const matBrassRear = makeMat({
    baseHex: '#CCA95C',
    targetHex: '#D8B565',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false
  });
  const matBrassFront = makeMat({
    baseHex: '#CCA95C',
    targetHex: '#D8B565',
    system: 'neutral',
    finish: 'metal',
    isCuttable: true,
    hatchSpacing: 0.065
  });
  const matOring = makeMat({
    baseHex: '#3B4049',
    targetHex: '#3B4049',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false
  });
  const matAlloyCore = makeMat({
    baseHex: '#D96443',
    targetHex: pal.accent,
    system: 'accent',
    finish: 'glossy',
    isCuttable: false
  });
  const matMoltenDrop = makeMat({
    baseHex: '#E85D35',
    targetHex: pal.accent,
    system: 'accent',
    finish: 'glossy',
    isCuttable: false
  });

  // Flow Materials (manual uFlowPhase in update() so physics-gated cleanly)
  const matHeatFlow = makeMat({
    baseHex: '#E89B3C',
    targetHex: pal.energy,
    system: 'energy',
    finish: 'glossy',
    isCuttable: false,
    isFlow: true,
    flowFreq: 5.5
  });
  flowStreams.push({ mat: matHeatFlow.mat, speedScale: 0, manual: true });

  const matNitrogenFlow = makeMat({
    baseHex: '#7A90D4',
    targetHex: pal.control,
    system: 'control',
    finish: 'glossy',
    isCuttable: false,
    isFlow: true,
    flowFreq: 6.5
  });
  flowStreams.push({ mat: matNitrogenFlow.mat, speedScale: 0, manual: true });

  const matVentJet = makeMat({
    baseHex: '#A7C3E8',
    targetHex: '#B8D4F0',
    system: 'control',
    finish: 'glossy',
    isCuttable: false,
    isFlow: true,
    flowFreq: 7.5
  });
  flowStreams.push({ mat: matVentJet.mat, speedScale: 0, manual: true });

  const matVentMistDrop = makeMat({
    baseHex: '#B6D0EE',
    targetHex: pal.control,
    system: 'control',
    finish: 'glossy',
    isCuttable: false
  });

  // =========================================================================
  // 1. RUNWAY TEST PAD & WHEEL CHOCK PEDESTAL (Static Ground)
  // =========================================================================
  const padGroup = new THREE.Group();
  root.add(padGroup);

  addMesh(
    padGroup,
    new THREE.BoxGeometry(GEOM.padWidth, GEOM.padHeight, GEOM.padDepth),
    matTarmac,
    [0, GEOM.padHeight * 0.5, 0]
  );
  // Taxiway yellow markings on front edge of pad
  addMesh(
    padGroup,
    new THREE.BoxGeometry(GEOM.padWidth - 0.5, 0.025, 0.16),
    matRunwayStripe,
    [0, GEOM.padHeight + 0.012, GEOM.padDepth * 0.5 - 0.24]
  );
  // Subtle rubber stop chocks tucked behind wheel contact zone (x = ±1.48, z = -0.35)
  const chockShape = new THREE.Shape();
  chockShape.moveTo(-0.24, 0);
  chockShape.lineTo(0.24, 0);
  chockShape.lineTo(0.14, 0.26);
  chockShape.lineTo(-0.20, 0.26);
  chockShape.closePath();
  const chockGeom = gears.slab(THREE, chockShape, 1.35, { centerZ: true });
  addMesh(padGroup, chockGeom, matChock, [-1.52, GEOM.padHeight, -0.34]);
  addMesh(padGroup, chockGeom, matChock, [1.52, GEOM.padHeight, -0.34]);

  // Rear vertical landing gear oleo strut stub (behind the wheel at z = -1.28)
  // Gives unmistakable airplane landing gear context without obstructing cutaway!
  const strutGroup = new THREE.Group();
  root.add(strutGroup);
  addMesh(
    strutGroup,
    new THREE.CylinderGeometry(0.30, 0.34, 3.1, 24),
    matAxle,
    [0, GEOM.wheelCenterY + 1.45, -1.26]
  );
  // Axle knuckle block connecting rear strut to horizontal axle
  addMesh(
    strutGroup,
    new THREE.BoxGeometry(0.84, 0.88, 0.62),
    matAxle,
    [0, GEOM.wheelCenterY, -1.16]
  );
  // Hydraulic brake line manifold collar on rear strut
  addMesh(
    strutGroup,
    new THREE.CylinderGeometry(0.38, 0.38, 0.22, 24),
    matPiston,
    [0, GEOM.wheelCenterY + 0.72, -1.26]
  );

  // =========================================================================
  // 2. WHEEL ASSEMBLY ROOT (Moves vertically slightly on tire deflation)
  // =========================================================================
  const wheelRig = new THREE.Group();
  wheelRig.position.set(0, GEOM.wheelCenterY, 0);
  root.add(wheelRig);

  // Rotating sub-assembly (tire + aluminum wheel rim + brake rotors + fuse plugs)
  const spinGroup = new THREE.Group();
  wheelRig.add(spinGroup);

  // Non-rotating sub-assembly (hollow axle + torque tube + brake stators + pistons + heat-soak visuals)
  const staticHubGroup = new THREE.Group();
  wheelRig.add(staticHubGroup);

  // =========================================================================
  // Helper: Closed Lathe Half-Shell (Winding strictly -Y -> +Y exterior, +Y -> -Y interior)
  // Rotated +90 deg around X so local +Y maps to world +Z!
  // =========================================================================
  function buildTireHalfGeometry(yMin, yMax, isFront) {
    // Exterior profile from yMin to yMax, then interior cavity from yMax back to yMin
    const rOut = GEOM.tireOuterR;
    const rIn = GEOM.tireInnerR;
    const rBead = GEOM.rimBarrelOutR + 0.02;
    const hw = GEOM.tireHalfW;

    const pts = [];
    if (!isFront) {
      // Rear half: y from -hw .. cutSplitZ
      // Start at inner bead toe (y = -0.78, r = rBead) -> outer sidewall -> shoulder -> tread to yMax
      pts.push(new THREE.Vector2(rBead, -0.76));
      pts.push(new THREE.Vector2(rBead + 0.24, -0.84));
      pts.push(new THREE.Vector2(rOut - 0.36, -hw));
      pts.push(new THREE.Vector2(rOut - 0.14, -hw + 0.08));
      pts.push(new THREE.Vector2(rOut, -hw + 0.24));
      pts.push(new THREE.Vector2(rOut, yMax));
      // Step inward at cutaway plane yMax (top cap, normal +Y)
      pts.push(new THREE.Vector2(rIn, yMax));
      // Interior cavity wall top-to-bottom (+Y -> -Y)
      pts.push(new THREE.Vector2(rIn, -hw + 0.34));
      pts.push(new THREE.Vector2(rIn - 0.18, -hw + 0.22));
      pts.push(new THREE.Vector2(rBead + 0.26, -0.62));
      pts.push(new THREE.Vector2(rBead, -0.58));
      // Close back to start along inner bead seat
      pts.push(new THREE.Vector2(rBead, -0.76));
    } else {
      // Front half: y from cutSplitZ .. +hw (cuttable!)
      pts.push(new THREE.Vector2(rIn, yMin));
      pts.push(new THREE.Vector2(rOut, yMin));
      pts.push(new THREE.Vector2(rOut, hw - 0.24));
      pts.push(new THREE.Vector2(rOut - 0.14, hw - 0.08));
      pts.push(new THREE.Vector2(rOut - 0.36, hw));
      pts.push(new THREE.Vector2(rBead + 0.24, 0.84));
      pts.push(new THREE.Vector2(rBead, 0.76));
      // Interior cavity returning from +hw down to yMin
      pts.push(new THREE.Vector2(rBead, 0.58));
      pts.push(new THREE.Vector2(rBead + 0.26, 0.62));
      pts.push(new THREE.Vector2(rIn - 0.18, hw - 0.22));
      pts.push(new THREE.Vector2(rIn, hw - 0.34));
      pts.push(new THREE.Vector2(rIn, yMin));
    }
    const g = new THREE.LatheGeometry(pts, 56);
    g.rotateX(Math.PI * 0.5);
    return g;
  }

  // Aircraft Tire Group (allows gentle vertical flattening when deflated)
  const tireDeformGroup = new THREE.Group();
  spinGroup.add(tireDeformGroup);

  addMesh(tireDeformGroup, buildTireHalfGeometry(-GEOM.tireHalfW, GEOM.cutSplitZ, false), matTireRear);
  const frontTireMesh = addMesh(
    tireDeformGroup,
    buildTireHalfGeometry(GEOM.cutSplitZ, GEOM.tireHalfW, true),
    matTireFront
  );

  // Circumferential Runway Tread Ribs (iconic aircraft tire longitudinal grooves!)
  const treadZRear = [-0.62, -0.34, -0.08];
  const treadZFront = [0.22, 0.48, 0.68];
  for (const tz of treadZRear) {
    const rib = gears.cylinderBore(THREE, GEOM.tireOuterR + 0.045, GEOM.tireOuterR - 0.02, 0.14, 56, {
      centerY: true
    });
    rib.rotateX(Math.PI * 0.5);
    addMesh(tireDeformGroup, rib, matTireTreadRear, [0, 0, tz]);
  }
  for (const tz of treadZFront) {
    const rib = gears.cylinderBore(THREE, GEOM.tireOuterR + 0.045, GEOM.tireOuterR - 0.02, 0.14, 56, {
      centerY: true
    });
    rib.rotateX(Math.PI * 0.5);
    addMesh(tireDeformGroup, rib, matTireTread, [0, 0, tz]);
  }

  // Steel Bead Core Wire Bundles visible at rear/front bead seats
  const beadRing = new THREE.TorusGeometry(GEOM.rimBarrelOutR + 0.11, 0.055, 12, 48);
  addMesh(tireDeformGroup, beadRing, matBeadWire, [0, 0, -0.68]);

  // =========================================================================
  // 3. FORGED ALUMINUM SPLIT-WHEEL RIM (Rear Solid + Front Cuttable / Explodable)
  // =========================================================================
  function buildRimHalfGeometry(isFront) {
    const rIn = GEOM.rimBarrelInR;
    const rOut = GEOM.rimBarrelOutR;
    const rBead = GEOM.rimBeadOuterR;
    const rHub = GEOM.axleOutR + 0.08;
    const hw = GEOM.rimHalfW;
    const cz = GEOM.cutSplitZ;

    const pts = [];
    if (!isFront) {
      // Rear split-wheel half: y from -hw .. cz
      // Outer profile (-Y -> +Y)
      pts.push(new THREE.Vector2(rHub, -hw));
      pts.push(new THREE.Vector2(rBead, -hw));
      pts.push(new THREE.Vector2(rBead, -hw + 0.14));
      pts.push(new THREE.Vector2(rOut, -hw + 0.18));
      pts.push(new THREE.Vector2(rOut, cz));
      // Top cutaway step (+Y cap)
      pts.push(new THREE.Vector2(rIn, cz));
      // Interior cavity (+Y -> -Y)
      pts.push(new THREE.Vector2(rIn, -hw + 0.24));
      pts.push(new THREE.Vector2(rHub, -hw + 0.24));
      pts.push(new THREE.Vector2(rHub, -hw));
    } else {
      // Front split-wheel half: y from cz .. +hw (cuttable!)
      pts.push(new THREE.Vector2(rIn, cz));
      pts.push(new THREE.Vector2(rOut, cz));
      pts.push(new THREE.Vector2(rOut, hw - 0.18));
      pts.push(new THREE.Vector2(rBead, hw - 0.14));
      pts.push(new THREE.Vector2(rBead, hw));
      // Front hub face with ventilated cooling window opening down to r = 0.72
      pts.push(new THREE.Vector2(0.76, hw));
      pts.push(new THREE.Vector2(0.76, hw - 0.18));
      pts.push(new THREE.Vector2(rIn, hw - 0.18));
      pts.push(new THREE.Vector2(rIn, cz));
    }
    const g = new THREE.LatheGeometry(pts, 48);
    g.rotateX(Math.PI * 0.5);
    return g;
  }

  const rearRimGroup = new THREE.Group();
  spinGroup.add(rearRimGroup);
  addMesh(rearRimGroup, buildRimHalfGeometry(false), matRimRear);

  const frontRimExplodeGroup = new THREE.Group();
  spinGroup.add(frontRimExplodeGroup);
  addMesh(frontRimExplodeGroup, buildRimHalfGeometry(true), matRimFront);

  // 12 Forged Wheel Tie-Bolts around the rim flange (visible in exterior & cutaway)
  const tieBoltGeom = new THREE.CylinderGeometry(0.055, 0.055, 0.12, 6);
  tieBoltGeom.rotateX(Math.PI * 0.5);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.15;
    const rBolt = 1.69;
    const bx = Math.cos(a) * rBolt;
    const by = Math.sin(a) * rBolt;
    addMesh(frontRimExplodeGroup, tieBoltGeom, matBoltFront, [bx, by, GEOM.rimHalfW + 0.04]);
    addMesh(rearRimGroup, tieBoltGeom, matBoltSteel, [bx, by, -GEOM.rimHalfW - 0.04]);
  }

  // Wheel Drive Keys (6 axial splines inside the rim barrel that drive the carbon brake rotors)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.38; // offset from fuse plugs at 64, 184, 304 deg
    const rk = GEOM.heatShieldOutR + 0.08;
    const keyMesh = addMesh(
      rearRimGroup,
      new THREE.BoxGeometry(0.08, 0.14, 1.15),
      matBoltSteel,
      [Math.cos(a) * rk, Math.sin(a) * rk, -0.14]
    );
    keyMesh.rotation.z = a;
  }

  // =========================================================================
  // 4. STAINLESS BRAKE HEAT SHIELD (Separates brake stack from cooling annulus)
  // =========================================================================
  const shieldRear = gears.cylinderBore(THREE, GEOM.heatShieldOutR, GEOM.heatShieldInR, 0.72, 44, {
    centerY: true
  });
  shieldRear.rotateX(Math.PI * 0.5);
  addMesh(staticHubGroup, shieldRear, matHeatShieldRear, [0, 0, -0.30]);

  const shieldFront = gears.cylinderBore(THREE, GEOM.heatShieldOutR, GEOM.heatShieldInR, 0.54, 44, {
    centerY: true
  });
  shieldFront.rotateX(Math.PI * 0.5);
  addMesh(staticHubGroup, shieldFront, matHeatShieldFront, [0, 0, 0.33]);

  // =========================================================================
  // 5. MULTI-DISC CARBON BRAKE STACK + HYDRAULIC PISTONS + HOLLOW AXLE
  // =========================================================================
  // Hollow Landing Gear Steel Axle
  const axleGeom = gears.cylinderBore(THREE, GEOM.axleOutR, GEOM.axleInR, GEOM.axleHalfW * 2, 36, {
    centerY: true
  });
  axleGeom.rotateX(Math.PI * 0.5);
  addMesh(staticHubGroup, axleGeom, matAxle, [0, 0, -0.06]);

  // Axle Nut & Front Dust Cap (cuttable so axle bore shows cleanly in cutaway)
  const capGeom = new THREE.CylinderGeometry(0.45, 0.45, 0.22, 8);
  capGeom.rotateX(Math.PI * 0.5);
  addMesh(staticHubGroup, capGeom, matAxleCap, [0, 0, 0.88]);

  // Hydraulic Brake Piston Housing Ring (rear side pushing discs forward when braking)
  const pistonRingGeom = gears.cylinderBore(THREE, 0.84, 0.50, 0.18, 32, { centerY: true });
  pistonRingGeom.rotateX(Math.PI * 0.5);
  addMesh(staticHubGroup, pistonRingGeom, matPiston, [0, 0, -0.68]);

  const brakePistons = [];
  const pistonGeom = new THREE.CylinderGeometry(0.085, 0.085, 0.22, 16);
  pistonGeom.rotateX(Math.PI * 0.5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = addMesh(staticHubGroup, pistonGeom, matPiston, [
      Math.cos(a) * 0.68,
      Math.sin(a) * 0.68,
      -0.56
    ]);
    brakePistons.push(p);
  }

  // 5 Alternating Carbon Brake Discs (3 Rotors spin with wheel, 2 Stators fixed to axle)
  const rotorDiscs = [];
  const statorDiscs = [];
  const discGlowRings = [];

  for (let i = 0; i < GEOM.brakeDiscCount; i++) {
    const isRotor = i % 2 === 0;
    const baseZ = -0.42 + i * GEOM.brakeDiscPitch; // -0.42, -0.20, +0.02, +0.24, +0.46
    const isFrontCut = baseZ > GEOM.cutSplitZ;

    // Build toothed brake disc (notched outer tabs for rotors, inner splines for stators)
    const discShape = new THREE.Shape();
    const nTabs = 12;
    const rOut = GEOM.brakeOutR;
    const rIn = GEOM.brakeInR;
    for (let k = 0; k < nTabs * 2; k++) {
      const a0 = (k / (nTabs * 2)) * Math.PI * 2;
      const a1 = ((k + 0.65) / (nTabs * 2)) * Math.PI * 2;
      const rr = isRotor && k % 2 === 0 ? rOut : rOut - 0.055;
      if (k === 0) discShape.moveTo(Math.cos(a0) * rr, Math.sin(a0) * rr);
      else discShape.lineTo(Math.cos(a0) * rr, Math.sin(a0) * rr);
      discShape.lineTo(Math.cos(a1) * rr, Math.sin(a1) * rr);
    }
    discShape.closePath();

    const hole = new THREE.Path();
    hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
    discShape.holes.push(hole);

    const discGeom = gears.slab(THREE, discShape, GEOM.brakeDiscThick, { centerZ: true });
    const matPair = isRotor ? (isFrontCut ? matBrakeRotorFront : matBrakeRotor) : matBrakeStator;
    const parentGrp = isRotor ? spinGroup : staticHubGroup;
    const discMesh = addMesh(parentGrp, discGeom, matPair, [0, 0, baseZ]);
    discMesh.userData.baseZ = baseZ;

    if (isRotor) rotorDiscs.push(discMesh);
    else statorDiscs.push(discMesh);

    // Incandescent thermal glow ring sandwiched between rubbing faces
    if (i < GEOM.brakeDiscCount - 1) {
      const glowGeom = gears.cylinderBore(THREE, rOut - 0.06, rIn + 0.06, 0.04, 36, { centerY: true });
      glowGeom.rotateX(Math.PI * 0.5);
      const gm = addMesh(staticHubGroup, glowGeom, matBrakeGlow, [0, 0, baseZ + GEOM.brakeDiscPitch * 0.5]);
      gm.visible = false;
      discGlowRings.push(gm);
    }
  }

  // =========================================================================
  // 6. THERMAL FUSE PLUGS (3 Radial Plugs — Hero Plug at +64 deg Sliced Cleanly!)
  // =========================================================================
  const heroPlugGroup = new THREE.Group();
  spinGroup.add(heroPlugGroup);

  let heroCoreMesh = null;
  let heroPlugWorldRef = new THREE.Object3D();
  let heroVentWorldRef = new THREE.Object3D();

  GEOM.plugAnglesDeg.forEach((deg, idx) => {
    const rad = (deg * Math.PI) / 180;
    const isHero = idx === 0;
    const pGroup = new THREE.Group();
    // Local +Y points radially outward from axle center
    pGroup.rotation.z = rad - Math.PI * 0.5;
    spinGroup.add(pGroup);

    const plugLen = GEOM.plugOuterR - GEOM.plugInnerR; // 0.39
    const plugMidR = (GEOM.plugOuterR + GEOM.plugInnerR) * 0.5; // 1.435

    if (isHero) {
      // HERO FUSE PLUG: Split longitudinally into Rear Brass Half (-Z, uncuttable)
      // and Front Brass Half (+Z, cuttable!) so cutaway exposes the vivid red eutectic core!
      // Note: arcRing maps angle 0..PI to -Z (rear) and PI..2PI to +Z (front).
      const rearBrass = gears.arcRing(
        THREE,
        GEOM.plugBodyInR,
        GEOM.plugBodyOutR,
        plugLen,
        0,
        Math.PI,
        24,
        { centerY: true }
      );
      addMesh(pGroup, rearBrass, matBrassRear, [0, plugMidR, 0]);

      const frontBrass = gears.arcRing(
        THREE,
        GEOM.plugBodyInR,
        GEOM.plugBodyOutR,
        plugLen,
        Math.PI,
        Math.PI * 2,
        24,
        { centerY: true }
      );
      addMesh(pGroup, frontBrass, matBrassFront, [0, plugMidR, 0]);

      // Hex Collar Flange on the vent-side shoulder (split rear -Z + front +Z)
      const rearHex = gears.arcRing(
        THREE,
        GEOM.plugBodyInR,
        GEOM.plugBodyOutR + 0.065,
        0.11,
        0,
        Math.PI,
        12,
        { centerY: true }
      );
      addMesh(pGroup, rearHex, matBrassRear, [0, GEOM.plugInnerR + 0.055, 0]);

      const frontHex = gears.arcRing(
        THREE,
        GEOM.plugBodyInR,
        GEOM.plugBodyOutR + 0.065,
        0.11,
        Math.PI,
        Math.PI * 2,
        12,
        { centerY: true }
      );
      addMesh(pGroup, frontHex, matBrassFront, [0, GEOM.plugInnerR + 0.055, 0]);

      // O-Ring Seal groove around rear half of brass body (stays visible in cutaway!)
      const oringGeom = new THREE.TorusGeometry(GEOM.plugBodyOutR + 0.016, 0.026, 10, 24, Math.PI);
      oringGeom.rotateX(Math.PI * 0.5);
      addMesh(pGroup, oringGeom, matOring, [0, plugMidR + 0.07, 0]);

      // EUTECTIC FUSIBLE ALLOY CORE (Vivid Accent Red-Orange fully exposed inside cutaway bore!)
      const coreGeom = new THREE.CylinderGeometry(
        GEOM.plugCoreR,
        GEOM.plugCoreR,
        GEOM.plugCoreLen,
        24
      );
      heroCoreMesh = addMesh(pGroup, coreGeom, matAlloyCore, [0, plugMidR + 0.02, 0.015]);
      heroCoreMesh.userData.homeY = plugMidR + 0.02;

      // World-space reference anchors inside the hero plug group
      heroPlugWorldRef.position.set(0, plugMidR, 0.14);
      pGroup.add(heroPlugWorldRef);
      heroVentWorldRef.position.set(0, GEOM.plugInnerR - 0.12, 0.18);
      pGroup.add(heroVentWorldRef);
    } else {
      // Sister fuse plugs (complete solid cylinders for authenticity)
      const bodyGeom = gears.cylinderBore(
        THREE,
        GEOM.plugBodyOutR * 0.88,
        GEOM.plugBodyInR * 0.85,
        plugLen,
        18,
        { centerY: true }
      );
      addMesh(pGroup, bodyGeom, matBrassRear, [0, plugMidR, 0]);
      const cGeom = new THREE.CylinderGeometry(
        GEOM.plugCoreR * 0.85,
        GEOM.plugCoreR * 0.85,
        GEOM.plugCoreLen * 0.92,
        16
      );
      addMesh(pGroup, cGeom, matAlloyCore, [0, plugMidR + 0.01, 0]);
    }
  });

  // =========================================================================
  // 7. THERMAL HEAT-SOAK RIBBONS (TubeGeometry, isFlow: true, ZERO Spheres!)
  // =========================================================================
  const heatSoakGroup = new THREE.Group();
  staticHubGroup.add(heatSoakGroup);

  const heatAnglesDeg = [26, 64, 105, 152, 212, 274, 330];
  const heatTubes = [];
  for (let i = 0; i < heatAnglesDeg.length; i++) {
    const a = (heatAnglesDeg[i] * Math.PI) / 180;
    const isHeroTrack = i === 1; // 64 deg feeds straight into hero fuse plug!
    const r0 = GEOM.brakeOutR - 0.04;
    const r1 = isHeroTrack ? GEOM.plugInnerR + 0.04 : GEOM.rimBarrelOutR + 0.10;
    const pts = [];
    for (let s = 0; s <= 12; s++) {
      const u = s / 12;
      const r = lerp(r0, r1, u);
      const wiggle = Math.sin(u * Math.PI * 2.5 + i * 1.1) * 0.045;
      const ang = a + wiggle / Math.max(0.5, r);
      const zOff = 0.06 + Math.sin(u * Math.PI) * 0.08;
      pts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, zOff));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 24, isHeroTrack ? 0.048 : 0.034, 8, false);
    const m = addMesh(heatSoakGroup, tube, matHeatFlow);
    heatTubes.push(m);
  }
  heatSoakGroup.visible = false;

  // =========================================================================
  // 8. PRESSURIZED NITROGEN CIRCULATION RIBBONS & RADIAL FORCE ARROWS
  // =========================================================================
  const nitrogenGroup = new THREE.Group();
  staticHubGroup.add(nitrogenGroup);

  const n2ArcSpecs = [
    { r: 1.82, a0: 0.25, a1: 1.95, z: 0.04 },
    { r: 2.08, a0: 1.25, a1: 3.05, z: -0.06 },
    { r: 1.92, a0: 2.65, a1: 4.55, z: 0.04 },
    { r: 2.10, a0: 4.35, a1: 6.15, z: -0.05 }
  ];
  for (const spec of n2ArcSpecs) {
    const pts = [];
    const steps = 20;
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const a = lerp(spec.a0, spec.a1, u);
      const rWave = spec.r + Math.sin(u * Math.PI * 4) * 0.045;
      pts.push(new THREE.Vector3(Math.cos(a) * rWave, Math.sin(a) * rWave, spec.z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 32, 0.042, 8, false);
    addMesh(nitrogenGroup, tube, matNitrogenFlow);
  }

  // Radial Nitrogen Pressure Force Arrows pushing outward on tire carcass & inward on fuse plug
  const pressureArrows = [];
  const arrowAnglesDeg = [18, 108, 158, 212, 270, 325];
  for (const deg of arrowAnglesDeg) {
    const rad = (deg * Math.PI) / 180;
    const arr = vfx.createForceArrow(THREE, createCelMaterial, {
      length: 0.44,
      shaftRadius: 0.032,
      headLength: 0.14,
      headRadius: 0.075,
      colorHex: pal.control,
      system: 'control',
      finish: 'glossy'
    });
    arr.group.position.set(Math.cos(rad) * 1.72, Math.sin(rad) * 1.72, 0.14);
    // ForceArrow points along +Y; rotate so +Y points radially outward at angle rad
    arr.group.rotation.z = rad - Math.PI * 0.5;
    nitrogenGroup.add(arr.group);
    pressureArrows.push(arr);
  }

  // One dedicated inward force arrow right above the Hero Fuse Plug showing gas shoving the core!
  const plugPushArrow = vfx.createForceArrow(THREE, createCelMaterial, {
    length: 0.46,
    shaftRadius: 0.038,
    headLength: 0.15,
    headRadius: 0.088,
    colorHex: pal.control,
    system: 'control',
    finish: 'glossy'
  });
  const pRad = GEOM.plugAngleRad;
  plugPushArrow.group.position.set(Math.cos(pRad) * 2.16, Math.sin(pRad) * 2.16, 0.16);
  // Point radially INWARD toward the fuse plug core
  plugPushArrow.group.rotation.z = pRad + Math.PI * 0.5;
  nitrogenGroup.add(plugPushArrow.group);
  nitrogenGroup.visible = false;

  // =========================================================================
  // 9. MELTING CORE TEARDROPS + CONTROLLED NITROGEN VENT PLUME
  // =========================================================================
  const ventGroup = new THREE.Group();
  // Attach to staticHubGroup (wheel is already stopped at t = 14.5s long before blowout at 40.92s!)
  staticHubGroup.add(ventGroup);

  // Curved vent jet TubeGeometry streaming from tire cavity -> through hero plug bore -> into vent gallery
  const cosP = Math.cos(pRad);
  const sinP = Math.sin(pRad);
  const tanX = -sinP;
  const tanY = cosP;

  const ventPts = [
    new THREE.Vector3(cosP * 2.02, sinP * 2.02, 0.08),
    new THREE.Vector3(cosP * 1.62, sinP * 1.62, 0.08),
    new THREE.Vector3(cosP * 1.38, sinP * 1.38, 0.08),
    new THREE.Vector3(cosP * 1.14, sinP * 1.14, 0.14),
    new THREE.Vector3(cosP * 1.06 + tanX * 0.24, sinP * 1.06 + tanY * 0.24, 0.26),
    new THREE.Vector3(cosP * 1.08 + tanX * 0.54, sinP * 1.08 + tanY * 0.54, 0.36)
  ];
  const ventCurve = new THREE.CatmullRomCurve3(ventPts);
  const ventTubeMesh = addMesh(
    ventGroup,
    new THREE.TubeGeometry(ventCurve, 32, 0.068, 10, false),
    matVentJet
  );
  ventTubeMesh.visible = false;

  // Molten eutectic alloy teardrops (gears.teardropGeometry, deterministic!)
  const moltenDropGeom = gears.teardropGeometry(THREE, 0.055, 0.18, 14);
  const moltenDrops = [];
  for (let i = 0; i < 7; i++) {
    const m = addMesh(ventGroup, moltenDropGeom, matMoltenDrop);
    m.visible = false;
    moltenDrops.push({
      mesh: m,
      delay: i * 0.11,
      spread: ((i % 3) - 1) * 0.08,
      zSpread: ((i % 2) * 2 - 1) * 0.05 + 0.10,
      speed: 0.85 + (i % 4) * 0.18
    });
  }

  // Pressurized nitrogen exhaust mist teardrops streaming along ventCurve
  const mistDropGeom = gears.teardropGeometry(THREE, 0.042, 0.20, 12);
  const mistDrops = [];
  for (let i = 0; i < 10; i++) {
    const m = addMesh(ventGroup, mistDropGeom, matVentMistDrop);
    m.visible = false;
    mistDrops.push({
      mesh: m,
      phaseOffset: i / 10,
      lateral: (((i * 7) % 5) - 2) * 0.032
    });
  }

  // =========================================================================
  // 9B. GLOBAL KINETIC VFX: BRAKE TORQUE ARROWS, SPARKS, PULSE RINGS & GAS BURST
  // =========================================================================
  // Opposing braking torque arrows in XY plane around the carbon brake stack
  const brakeTorqueA = vfx.createTorqueArrow(THREE, createCelMaterial, {
    radius: 1.12,
    startAngle: 0.35,
    sweepAngle: 1.15,
    bandWidth: 0.10,
    bandHeight: 0.08,
    headWidth: 0.22,
    headLength: 0.25,
    colorHex: pal.energy,
    system: 'energy',
    finish: 'glossy'
  });
  brakeTorqueA.group.rotation.x = Math.PI * 0.5;
  brakeTorqueA.group.position.z = 0.26;
  staticHubGroup.add(brakeTorqueA.group);

  const brakeTorqueB = vfx.createTorqueArrow(THREE, createCelMaterial, {
    radius: 1.12,
    startAngle: Math.PI + 0.35,
    sweepAngle: 1.15,
    bandWidth: 0.10,
    bandHeight: 0.08,
    headWidth: 0.22,
    headLength: 0.25,
    colorHex: pal.energy,
    system: 'energy',
    finish: 'glossy'
  });
  brakeTorqueB.group.rotation.x = Math.PI * 0.5;
  brakeTorqueB.group.position.z = 0.26;
  staticHubGroup.add(brakeTorqueB.group);

  // Twin deterministic RTO carbon brake spark streams
  const brakeSparksTop = vfx.createSparkStream(THREE, {
    count: 22,
    colorHex: '#E88A34',
    coreHex: '#F0DC8C',
    speed: 3.1,
    spread: 0.52,
    gravity: 2.8,
    streakLen: 0.34,
    streakWidth: 0.036,
    life: 0.44,
    seed: 808
  });
  brakeSparksTop.group.position.set(0.74, 0.38, 0.24);
  staticHubGroup.add(brakeSparksTop.group);

  const brakeSparksBot = vfx.createSparkStream(THREE, {
    count: 20,
    colorHex: '#E88A34',
    coreHex: '#F0DC8C',
    speed: 2.9,
    spread: 0.52,
    gravity: 2.8,
    streakLen: 0.32,
    streakWidth: 0.034,
    life: 0.42,
    seed: 809
  });
  brakeSparksBot.group.position.set(-0.74, -0.38, 0.24);
  staticHubGroup.add(brakeSparksBot.group);

  // Expanding concentric thermal heat-soak pulse rings (radiating outward from brakes)
  const heatPulseRings = vfx.createPulseRings(THREE, {
    count: 3,
    colorHex: '#E87A32',
    innerRadius: 0.72,
    outerRadius: 1.72,
    ringThickness: 0.068,
    speed: 0.72,
    plane: 'xy',
    maxOpacity: 0.68
  });
  heatPulseRings.group.position.z = 0.20;
  staticHubGroup.add(heatPulseRings.group);

  // Expanding 380 PSI overpressure stress pulse rings inside tire & aluminum rim
  const stressPulseRings = vfx.createPulseRings(THREE, {
    count: 3,
    colorHex: '#E8472A',
    innerRadius: 1.44,
    outerRadius: 2.34,
    ringThickness: 0.062,
    speed: 0.95,
    plane: 'xy',
    maxOpacity: 0.62
  });
  stressPulseRings.group.position.z = 0.16;
  staticHubGroup.add(stressPulseRings.group);

  // Pressurized 380 PSI nitrogen blowout jet plume anchored at Hero Fuse Plug inner vent exit
  const ventGasBurst = vfx.createGasBurst(THREE, createCelMaterial, {
    count: 16,
    colorHex: '#9EC2EC',
    coreHex: '#DFECF8',
    system: 'control',
    length: 1.05,
    radius: 0.13,
    speed: 2.8,
    spread: 0.28,
    seed: 812
  });
  ventGasBurst.group.position.set(cosP * 1.24, sinP * 1.24, 0.22);
  // Point +Y inward & deflected tangentially along the vent gallery
  ventGasBurst.group.rotation.z = pRad + Math.PI * 0.5 + 0.42;
  staticHubGroup.add(ventGasBurst.group);

  // Impact Burst VFX for brake clamp slam (10.25s), 177C melt pop (40.92s), blowout (42.02s), parked vent (53.0s)
  const impactBurst = vfx.createImpactBurst(THREE, {
    colorHex: pal.accent,
    ringColorHex: pal.energy,
    ticks: 10,
    baseRadius: 0.44
  });
  root.add(impactBurst.group);

  const tmpPos = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const burstWorldPos = new THREE.Vector3();
  const plugBurstWorldPos = new THREE.Vector3();
  const centerBurstWorldPos = new THREE.Vector3();

  // =========================================================================
  // DETERMINISTIC UPDATE LOOP
  // =========================================================================
  function update(t, clockPhase, state) {
    // 1. Wheel Spin Kinematics (100% deterministic integral of speed curve!)
    //    - 0.0 .. 9.5s: gentle display idle or stopped -> wait: keep hero plug aligned at 64 deg
    //      at t = 0 and after braking stops at t = 14.8s!
    //    - High-speed rejected takeoff spin from t = 9.4s -> decelerates to dead stop at t = 14.8s!
    //      We compute an exact smooth curve ending at an INTEGER multiple of 2*PI so the hero
    //      fuse plug ALWAYS stops squarely at exactly +64 deg upper-right!
    let wheelAngle = 0;
    let rpm = 0;
    if (t >= 9.3 && t <= 14.9) {
      const u = clamp((t - 9.3) / 5.6, 0, 1);
      // Smooth ease-out braking from high speed to 0 (integral of (1-u)^2 * 3 -> 4 full revolutions!)
      const totalRevs = 4.0;
      const eased = 1 - Math.pow(1 - u, 3);
      wheelAngle = -totalRevs * Math.PI * 2 * eased;
      rpm = Math.round(1450 * Math.pow(1 - u, 2));
    } else if (t > 14.9) {
      wheelAngle = 0; // Exact integer multiple of 2*PI -> hero plug sits right at +64 deg!
      rpm = 0;
    }
    spinGroup.rotation.z = wheelAngle;

    // 2. Hydraulic Brake Piston Clamping during RTO braking (9.8s .. 15.2s) & parked brake hold
    const clampIn = smoothstep(9.6, 10.6, t) * (1 - smoothstep(58.4, 59.8, t));
    const clampShift = clampIn * 0.065;
    for (const p of brakePistons) {
      p.position.z = -0.56 + clampShift;
    }

    // 3. Carbon Brake Temperature & Thermal Glow Curve
    //    Heats steeply 10.0s .. 15.2s (115C -> 945C), holds intense heat during soak (15.2..58.2s), resets for loop
    const heatRise = smoothstep(9.8, 15.0, t);
    const heatCoolTail = smoothstep(58.2, 60.2, t);
    const soakDecay = smoothstep(16.0, 56.0, t) * 260;
    const brakeTempC = lerp(115, 945 - soakDecay, heatRise) * (1 - heatCoolTail) + 115 * heatCoolTail;
    const brakeHotNorm = clamp((brakeTempC - 220) / 700, 0, 1);

    for (let i = 0; i < discGlowRings.length; i++) {
      const gm = discGlowRings[i];
      gm.visible = brakeHotNorm > 0.08;
      const pulse = 1.0 + Math.sin(t * 7.5 + i * 0.9) * 0.025 * brakeHotNorm;
      gm.scale.set(pulse, pulse, 0.7 + brakeHotNorm * 0.8);
    }

    // 4. Thermal Heat-Soak Ribbons (17.2s .. 57.6s — including parked thermal soak 48.6s..56.5s!)
    const heatFlowOn = smoothstep(17.1, 18.2, t) * (1 - smoothstep(57.2, 58.6, t));
    heatSoakGroup.visible = heatFlowOn > 0.02;
    if (heatSoakGroup.visible) {
      const pulseBoost = t > 48.5 && t < 56.5 ? 1.25 : 1.0;
      matHeatFlow.mat.uniforms.uFlowPhase.value = t * 1.45 * pulseBoost;
      const s = 0.35 + 0.65 * heatFlowOn;
      for (const ht of heatTubes) {
        ht.scale.set(1, 1, s);
      }
    }

    // 5. Fuse Plug Temperature & Tire Nitrogen Pressure
    const plugHeatRise = smoothstep(17.5, 40.92, t);
    const plugCoolLoop = smoothstep(58.4, 60.2, t);
    const plugTempC = lerp(45, 179, plugHeatRise) * (1 - plugCoolLoop) + 45 * plugCoolLoop;

    const psiRise = smoothstep(19.0, 40.92, t);
    const deflateU = smoothstep(41.95, 45.55, t) * (1 - smoothstep(58.4, 60.1, t));
    const peakPsi = lerp(200, 382, psiRise);
    const tirePsi = lerp(peakPsi, 14, deflateU) * (1 - plugCoolLoop) + 200 * plugCoolLoop;
    const pressureNorm = clamp((tirePsi - 180) / 210, 0, 1);

    // 6. Nitrogen Chamber Circulation & Pressure Force Arrows (20.8s .. 45.2s)
    const n2Vis = smoothstep(20.6, 21.5, t) * (1 - smoothstep(44.2, 45.6, t));
    nitrogenGroup.visible = n2Vis > 0.02;
    if (nitrogenGroup.visible) {
      // Speed accelerates as pressure rises!
      matNitrogenFlow.mat.uniforms.uFlowPhase.value = t * (1.2 + pressureNorm * 2.2);
      const arrStrength = n2Vis * (0.45 + 0.72 * pressureNorm);
      for (let i = 0; i < pressureArrows.length; i++) {
        pressureArrows[i].setActive(arrStrength > 0.05, arrStrength, t * 5.0 + i * 0.7);
      }
      // Highlight inward push arrow on Hero Fuse Plug strongly during 36s..44s
      const plugPushBoost = smoothstep(35.8, 36.8, t) * (1 - smoothstep(43.8, 45.0, t));
      plugPushArrow.setActive(
        arrStrength > 0.05,
        clamp(arrStrength + plugPushBoost * 0.45, 0, 1.35),
        t * 7.0
      );
    }

    // 7. Hero Fuse Plug Melting & Blowout (39.4s .. 45.8s)
    const meltSoften = smoothstep(39.3, 40.92, t) * (1 - smoothstep(58.5, 59.8, t));
    const coreEject = smoothstep(40.92, 42.35, t) * (1 - smoothstep(58.5, 59.8, t));
    const coreReset = smoothstep(58.5, 59.8, t);

    if (heroCoreMesh) {
      if (coreEject > 0.92 && coreReset < 0.1) {
        heroCoreMesh.visible = false;
      } else {
        heroCoreMesh.visible = true;
        // Core softens, sags inward, and gets shoved straight out of the bore!
        const sagIn = meltSoften * 0.055 + coreEject * 0.38;
        heroCoreMesh.position.y = heroCoreMesh.userData.homeY - sagIn;
        const radialThin = 1.0 - coreEject * 0.45;
        const axialStretch = 1.0 + meltSoften * 0.12 + coreEject * 0.35;
        heroCoreMesh.scale.set(radialThin, axialStretch, radialThin);
      }
    }

    // Molten eutectic alloy teardrops flying inward from the bore (40.92s .. 43.2s)
    for (let i = 0; i < moltenDrops.length; i++) {
      const d = moltenDrops[i];
      const dt = t - (40.92 + d.delay);
      if (dt > 0 && dt < 1.35) {
        const u = dt / 1.35;
        d.mesh.visible = true;
        const r = lerp(GEOM.plugInnerR + 0.12, GEOM.heatShieldOutR + 0.03, Math.pow(u, 0.75));
        const lat = d.spread * u * 2.4;
        const x = cosP * r + tanX * lat;
        const y = sinP * r + tanY * lat;
        const z = d.zSpread + u * 0.22;
        d.mesh.position.set(x, y, z);
        // Orient teardrop along inward ejection vector + volume-preserving stretch
        d.mesh.rotation.set(0, 0, pRad + Math.PI * 0.5);
        const sy = 1.0 + (1 - u) * 0.65;
        const sxz = 1.0 / Math.sqrt(sy);
        const fade = 1 - smoothstep(0.68, 1.0, u);
        d.mesh.scale.set(sxz * fade, sy * fade, sxz * fade);
      } else {
        d.mesh.visible = false;
      }
    }

    // Pressurized Nitrogen Vent Jet & Mist Teardrops (41.88s .. 45.8s)
    const ventPower = smoothstep(41.88, 42.18, t) * (1 - smoothstep(44.8, 45.85, t));
    ventTubeMesh.visible = ventPower > 0.02;
    if (ventTubeMesh.visible) {
      matVentJet.mat.uniforms.uFlowPhase.value = t * 5.2;
      ventTubeMesh.scale.setScalar(0.65 + 0.35 * ventPower);
    }

    for (let i = 0; i < mistDrops.length; i++) {
      const md = mistDrops[i];
      if (ventPower > 0.04) {
        md.mesh.visible = true;
        const u = (t * 2.4 + md.phaseOffset) % 1.0;
        ventCurve.getPointAt(u, tmpPos);
        ventCurve.getTangentAt(u, tmpTan).normalize();
        md.mesh.position.set(
          tmpPos.x + tanX * md.lateral * (0.4 + u),
          tmpPos.y + tanY * md.lateral * (0.4 + u),
          tmpPos.z + 0.04
        );
        md.mesh.quaternion.setFromUnitVectors(upVec, tmpTan);
        const sy = 1.25 + ventPower * 0.75;
        const sxz = 1.0 / Math.sqrt(sy);
        const env = Math.sin(u * Math.PI) * ventPower;
        md.mesh.scale.set(sxz * env, sy * env, sxz * env);
      } else {
        md.mesh.visible = false;
      }
    }

    // 8. Realistic Tire Deflation Squat (42.0s .. 58.4s) + Kinetic VFX Drivers
    const curWheelY = GEOM.wheelCenterY - deflateU * GEOM.deflateDropY;
    wheelRig.position.y = curWheelY;
    // Slight realistic rubber carcass compression (wider horizontally, flatter vertically)
    tireDeformGroup.scale.set(1.0 + deflateU * 0.055, 1.0 - deflateU * 0.085, 1.0 + deflateU * 0.035);

    // Braking intensity (9.5s .. 14.8s): drives torque arrows, sparks, and brake shudder tremor
    const brakeIntensity = smoothstep(9.5, 10.2, t) * (1 - smoothstep(13.9, 14.85, t));
    brakeTorqueA.setActive(brakeIntensity > 0.03, brakeIntensity, t * 2.4);
    brakeTorqueB.setActive(brakeIntensity > 0.03, brakeIntensity, t * 2.4 + 0.5);
    brakeSparksTop.update(t, brakeIntensity, [-0.55, 0.85, 0.35]);
    brakeSparksBot.update(t, brakeIntensity, [0.55, -0.85, 0.35]);

    // Thermal Heat-Soak Pulse Rings (17.2s .. 41.8s AND surging during parked soak 48.6s .. 56.8s)
    const heatRingAct =
      smoothstep(17.2, 18.2, t) * (1 - smoothstep(41.2, 42.4, t)) * 0.85 +
      smoothstep(48.6, 49.4, t) * (1 - smoothstep(55.8, 57.0, t)) * 1.0;
    heatPulseRings.update(t, clamp(heatRingAct, 0, 1));

    // 380 PSI Overpressure Stress Pulse Rings + Rim Micro-Tremor (26.8s .. 41.95s)
    const stressAct = smoothstep(26.8, 30.5, t) * (1 - smoothstep(41.85, 42.3, t));
    stressPulseRings.update(t, stressAct);

    const tremorStrength = clamp(brakeIntensity * 0.72 + stressAct * 0.92, 0, 1);
    const tr = vfx.evalTremor(t, tremorStrength, 48.0);
    spinGroup.position.set(tr.x, tr.y, tr.z);

    // Pressurized 380 PSI Nitrogen Gas Burst Plume (41.92s .. 45.75s + subtle burst during parked sync 52.9s .. 55.4s)
    const gasBurstAct =
      smoothstep(41.9, 42.15, t) * (1 - smoothstep(44.85, 45.8, t)) +
      smoothstep(52.9, 53.2, t) * (1 - smoothstep(54.8, 55.5, t)) * 0.75;
    ventGasBurst.update(t, clamp(gasBurstAct, 0, 1));

    // 9. Optional Explode Layer for Front Rim Half (if triggered in director.json)
    const rimExp = state && state.explode && state.explode.frontRim;
    if (rimExp) {
      frontRimExplodeGroup.position.set(
        rimExp.offset[0] * rimExp.factor,
        rimExp.offset[1] * rimExp.factor,
        rimExp.offset[2] * rimExp.factor
      );
      frontTireMesh.position.z = rimExp.offset[2] * rimExp.factor * 0.55;
    } else {
      frontRimExplodeGroup.position.set(0, 0, 0);
      frontTireMesh.position.z = 0;
    }

    // 10. Update Live Metrics
    metrics.live.brakeTempC = brakeTempC;
    metrics.live.tirePsi = tirePsi;
    metrics.live.plugTempC = plugTempC;
    metrics.live.wheelRpm = rpm;

    // 11. Update ALL World-Space Dynamic Anchors
    wheelRig.updateMatrixWorld(true);
    dynamicAnchors.floor_left.set(GEOM.floorLeft[0], GEOM.floorLeft[1], GEOM.floorLeft[2]);
    dynamicAnchors.floor_right.set(GEOM.floorRight[0], GEOM.floorRight[1], GEOM.floorRight[2]);
    dynamicAnchors.cutaway_rim.set(-1.58, curWheelY + 1.02, 0.36);
    dynamicAnchors.cutaway_plug_perch.set(-0.98, curWheelY + 0.92, 0.36);
    dynamicAnchors.carbon_brakes.set(-0.34, curWheelY - 0.14, 0.24);
    dynamicAnchors.nitrogen_chamber.set(1.94, curWheelY + 0.18, 0.10);
    dynamicAnchors.aluminum_rim.set(-1.45, curWheelY + 0.36, 0.18);
    dynamicAnchors.tire_contact.set(0.0, GEOM.padHeight + 0.05, 0.45);

    heroPlugWorldRef.getWorldPosition(dynamicAnchors.fuse_plug);
    heroVentWorldRef.getWorldPosition(dynamicAnchors.vent_plume);
    plugBurstWorldPos.copy(dynamicAnchors.fuse_plug);
    burstWorldPos.copy(dynamicAnchors.vent_plume);
    centerBurstWorldPos.set(0.0, curWheelY, 0.36);
  }

  function afterCamera(t, camera) {
    impactBurst.updateAtTime(
      t,
      [
        {
          t: 10.25,
          duration: 0.34,
          pos: [centerBurstWorldPos.x, centerBurstWorldPos.y, centerBurstWorldPos.z],
          scale: 0.95
        },
        {
          t: 40.92,
          duration: 0.32,
          pos: [plugBurstWorldPos.x, plugBurstWorldPos.y, plugBurstWorldPos.z + 0.12],
          scale: 0.85
        },
        {
          t: 42.02,
          duration: 0.42,
          pos: [burstWorldPos.x, burstWorldPos.y, burstWorldPos.z + 0.14],
          scale: 1.32
        },
        {
          t: 53.0,
          duration: 0.36,
          pos: [burstWorldPos.x, burstWorldPos.y, burstWorldPos.z + 0.14],
          scale: 0.95
        }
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
