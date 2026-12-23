// projects/02-gas-pump-nozzle/scene.js
// Episode 02: Automatic Gas Pump Nozzle (Venturi Vacuum Shutoff Cutaway)
// 100% deterministic kinematics, single-source-of-truth GEOM, matte cel-shading.

export function createScene({ THREE, blueprint, theme, gears, vfx, createCelMaterial }) {
  // ── 1. SINGLE SOURCE OF TRUTH (GEOM) ────────────────────────────────────────
  const GEOM = {
    baseY: -1.48,
    cutawayRimY: 1.96,
    cutPlaneZ: 0.04,

    // Main cast-aluminum nozzle body
    bodyHalfZ: 0.56,
    bodyWall: 0.14,
    bodyMinX: -1.85,
    bodyMaxX: 0.98,
    bodyMinY: 0.78,
    bodyMaxY: 2.08,

    // Inlet swivel & hose (lower-left)
    inletX: -1.85,
    inletY: 1.16,
    inletR: 0.34,

    // Main poppet valve (vertical stem at X = -0.85)
    valveX: -0.85,
    valveSeatY: 1.42,
    valveLiftMax: 0.25,
    valveDiscR: 0.27,
    valveStemBottomY: 0.52,

    // Diaphragm dome & locking pin column (X = +0.05)
    colX: 0.05,
    diaphragmY: 2.40,
    diaphragmR: 0.46,
    diaphragmLiftMax: 0.24,
    domeOuterR: 0.58,
    domeInnerR: 0.48,
    domeBaseY: 2.08,
    domeTopY: 3.06,

    // Locking pin & trigger fulcrum (X = +0.05, Y = 0.64)
    pinRestY: 0.64,
    pinDropDist: 0.30,
    triggerPivotX: -1.42,
    triggerPivotY: 0.26,
    triggerFulcrumX: 0.05,
    triggerFulcrumY: 0.64,

    // Handle & trigger guard
    handleBackX: -1.62,
    handleFrontX: 0.24,
    handleRestY: -0.22,
    handleLiftMax: 0.38,
    guardBottomY: -0.78,

    // Venturi choke barrel (X = +0.66, Y = +1.56)
    venturiX: 0.66,
    venturiY: 1.56,
    venturiLength: 0.74,
    venturiOuterR: 0.34,
    venturiInletR: 0.24,
    venturiThroatR: 0.125,

    // Angled aluminum spout (starts at nozzle outlet, runs down-right into tank)
    spoutStart: new THREE.Vector3(0.96, 1.56, 0.0),
    spoutBend: new THREE.Vector3(1.38, 1.38, 0.0),
    spoutTip: new THREE.Vector3(2.26, -0.34, 0.0),
    spoutOuterR: 0.26,
    spoutInnerR: 0.18,

    // 3mm Venturi sensing hole (underside near spout tip)
    senseHolePos: new THREE.Vector3(2.10, -0.29, 0.0),
    senseTubeOuterR: 0.055,
    senseTubeInnerR: 0.028,

    // Cutaway fuel tank filler neck & reservoir (lower-right)
    tankX: 2.12,
    tankFloorY: -1.48,
    tankTopY: 0.36,
    tankOuterR: 0.72,
    tankInnerR: 0.60,
    tankLiquidMinY: -1.24,
    tankLiquidMaxY: -0.10, // clearly submerges senseHolePos.y (-0.29) at ~85-100%

    // Character anchors
    floorLeftX: -2.48,
    floorRightX: 3.06,
    cutawayRimX: -1.26,
  };

  const root = new THREE.Group();
  const cuttablePairs = [];
  const flowStreams = [];

  const dynamicAnchors = {
    floor_left: new THREE.Vector3(GEOM.floorLeftX, GEOM.baseY, 0.45),
    floor_right: new THREE.Vector3(GEOM.floorRightX, GEOM.baseY, 0.45),
    cutaway_rim: new THREE.Vector3(GEOM.cutawayRimX, GEOM.cutawayRimY, 0.12),
    spout_tip: GEOM.senseHolePos.clone(),
    sensing_tube: new THREE.Vector3(1.56, 0.48, 0.08),
    venturi_throat: new THREE.Vector3(GEOM.venturiX, GEOM.venturiY, 0.08),
    diaphragm: new THREE.Vector3(GEOM.colX, GEOM.diaphragmY, 0.08),
    locking_pin: new THREE.Vector3(GEOM.colX, GEOM.pinRestY, 0.08),
    trigger_handle: new THREE.Vector3(-0.78, GEOM.handleRestY, 0.08),
    main_valve: new THREE.Vector3(GEOM.valveX, GEOM.valveSeatY, 0.08),
  };

  const metrics = {
    baseY: GEOM.baseY,
    live: {
      vacuumKpa: 0,
      fuelLevelPct: 95,
      valveOpenPct: 0,
    },
  };

  // ── 2. DETERMINISTIC HELPERS ────────────────────────────────────────────────
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const ss = (a, b, x) => {
    const u = clamp01((x - a) / Math.max(1e-5, b - a));
    return u * u * (3 - 2 * u);
  };

  function makeMat(opts) {
    const pair = createCelMaterial(opts);
    if (opts.isCuttable) cuttablePairs.push(pair);
    return pair;
  }

  function addMesh(parent, geom, pair, pos = null, rot = null) {
    const mesh = new THREE.Mesh(geom, pair.mat);
    mesh.userData.ndMat = pair.ndMat;
    if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(mesh);
    return mesh;
  }

  // Variable-radius swept tube with exact longitudinal UVs for scrolling flow chevrons
  function createVariableTubeGeometry(curve, radiusFn, tubularSegs = 48, radialSegs = 14) {
    const frames = curve.computeFrenetFrames(tubularSegs, false);
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const v = new THREE.Vector3();

    for (let i = 0; i <= tubularSegs; i++) {
      const u = i / tubularSegs;
      curve.getPointAt(u, p);
      const r = radiusFn(u);
      const N = frames.normals[i];
      const B = frames.binormals[i];

      for (let j = 0; j <= radialSegs; j++) {
        const theta = (j / radialSegs) * Math.PI * 2;
        const sin = Math.sin(theta);
        const cos = -Math.cos(theta);
        n.x = cos * N.x + sin * B.x;
        n.y = cos * N.y + sin * B.y;
        n.z = cos * N.z + sin * B.z;
        n.normalize();

        v.copy(p).addScaledVector(n, r);
        positions.push(v.x, v.y, v.z);
        normals.push(n.x, n.y, n.z);
        uvs.push(u, j / radialSegs);
      }
    }

    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    return geom;
  }

  // Thick-walled helical coil spring (TubeGeometry along 3D helix)
  function createHelixSpringGeometry(radius, height, turns, wireRadius, segs = 96) {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = u * turns * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, u * height, Math.sin(a) * radius));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.TubeGeometry(curve, segs, wireRadius, 8, false);
  }

  // Thick-walled hollow curved pipe (for cutaway aluminum spout + sensing tube)
  function createHollowPipeGeometry(curve, rOut, rIn, tubularSegs = 36, radialSegs = 20) {
    const frames = curve.computeFrenetFrames(tubularSegs, false);
    const positions = [];
    const indices = [];

    const ringCount = tubularSegs + 1;
    const stride = radialSegs + 1;
    const p = new THREE.Vector3();
    const dir = new THREE.Vector3();

    // Outer rings: 0 .. ringCount-1
    // Inner rings: ringCount .. 2*ringCount-1
    for (let layer = 0; layer < 2; layer++) {
      const r = layer === 0 ? rOut : rIn;
      for (let i = 0; i < ringCount; i++) {
        const u = i / tubularSegs;
        curve.getPointAt(u, p);
        const N = frames.normals[i];
        const B = frames.binormals[i];
        for (let j = 0; j <= radialSegs; j++) {
          const theta = (j / radialSegs) * Math.PI * 2;
          const c = Math.cos(theta);
          const s = Math.sin(theta);
          dir.set(
            c * N.x + s * B.x,
            c * N.y + s * B.y,
            c * N.z + s * B.z
          );
          positions.push(p.x + dir.x * r, p.y + dir.y * r, p.z + dir.z * r);
        }
      }
    }

    // Outer wall faces (outward normals)
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }

    // Inner wall faces (inward normals facing bore)
    const innerBase = ringCount * stride;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = innerBase + i * stride + j;
        const b = innerBase + (i + 1) * stride + j;
        const c = innerBase + (i + 1) * stride + (j + 1);
        const d = innerBase + i * stride + (j + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    // Start cap (i = 0) & End cap (i = tubularSegs)
    for (let j = 0; j < radialSegs; j++) {
      const o0 = j;
      const o1 = j + 1;
      const i0 = innerBase + j;
      const i1 = innerBase + j + 1;
      indices.push(o0, i0, o1);
      indices.push(o1, i0, i1);

      const eo0 = tubularSegs * stride + j;
      const eo1 = tubularSegs * stride + j + 1;
      const ei0 = innerBase + tubularSegs * stride + j;
      const ei1 = innerBase + tubularSegs * stride + j + 1;
      indices.push(eo0, eo1, ei0);
      indices.push(eo1, ei1, ei0);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    return geom;
  }

  // ── 3. MATERIALS (DARK-THEME HIGH-CONTRAST WORKSHOP PALETTE) ───────────────
  const pal = theme.palette;
  const matPal = pal.materials || {};

  const castAlloyCut = makeMat({
    baseHex: '#C8CED6',
    targetHex: '#C8CED6',
    system: 'neutral',
    finish: 'metal',
    isCuttable: true,
    hatchSpacing: 0.085,
  });

  const castAlloyBack = makeMat({
    baseHex: '#B6BEC9',
    targetHex: '#B6BEC9',
    system: 'neutral',
    finish: 'metal',
    isCuttable: false,
  });

  const cavityWallMat = makeMat({
    baseHex: '#464E5A',
    targetHex: '#464E5A',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false,
  });

  const spoutAlloyCut = makeMat({
    baseHex: '#D6DCE3',
    targetHex: '#D6DCE3',
    system: 'neutral',
    finish: 'metallic',
    isCuttable: true,
    hatchSpacing: 0.07,
  });

  const domeAlloyCut = makeMat({
    baseHex: '#BCC4CE',
    targetHex: pal.control,
    system: 'control',
    finish: 'metal',
    isCuttable: true,
    hatchSpacing: 0.08,
  });

  const tankSteelCut = makeMat({
    baseHex: '#7A8494',
    targetHex: '#7A8494',
    system: 'neutral',
    finish: 'metal',
    isCuttable: true,
    hatchSpacing: 0.095,
  });

  const tankInteriorMat = makeMat({
    baseHex: '#3B424D',
    targetHex: '#3B424D',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false,
  });

  const hoseRubberMat = makeMat({
    baseHex: '#3D434E',
    targetHex: '#3D434E',
    system: 'neutral',
    finish: 'matte',
    isCuttable: false,
  });

  const handleGripMat = makeMat({
    baseHex: '#505866',
    targetHex: pal.transmission,
    system: 'transmission',
    finish: 'matte',
    isCuttable: false,
  });

  const triggerSteelMat = makeMat({
    baseHex: '#D0D7E0',
    targetHex: pal.transmission,
    system: 'transmission',
    finish: 'metallic',
    isCuttable: false,
  });

  const brassMat = makeMat({
    baseHex: matPal.brassHardware || '#D4AE58',
    targetHex: pal.energy,
    system: 'energy',
    finish: 'metallic',
    isCuttable: false,
  });

  const venturiCutMat = makeMat({
    baseHex: '#CFA855',
    targetHex: pal.energy,
    system: 'energy',
    finish: 'metallic',
    isCuttable: true,
    hatchSpacing: 0.075,
  });

  const sensingTubeMat = makeMat({
    baseHex: '#BFC9D6',
    targetHex: pal.control,
    system: 'control',
    finish: 'metallic',
    isCuttable: false,
  });

  const diaphragmRubberMat = makeMat({
    baseHex: '#4E5664',
    targetHex: pal.control,
    system: 'control',
    finish: 'matte',
    isCuttable: false,
  });

  const plungerSteelMat = makeMat({
    baseHex: '#D8DFE8',
    targetHex: pal.transmission,
    system: 'transmission',
    finish: 'metallic',
    isCuttable: false,
  });

  const springSteelMat = makeMat({
    baseHex: '#9AA3B0',
    targetHex: pal.transmission,
    system: 'transmission',
    finish: 'metallic',
    isCuttable: false,
  });

  const lockingPinMat = makeMat({
    baseHex: '#D89E54',
    targetHex: pal.accent,
    system: 'accent',
    finish: 'metallic',
    isCuttable: false,
  });

  const poppetSealMat = makeMat({
    baseHex: '#49515E',
    targetHex: pal.accent,
    system: 'accent',
    finish: 'matte',
    isCuttable: false,
  });

  const boltSteelMat = makeMat({
    baseHex: '#8E97A4',
    targetHex: '#8E97A4',
    system: 'neutral',
    finish: 'metallic',
    isCuttable: false,
  });

  // Animated fluid & air flow materials
  const fuelFlowMat = makeMat({
    baseHex: '#E8B84B',
    targetHex: pal.energy,
    system: 'energy',
    finish: 'glossy',
    isCuttable: false,
    isFlow: true,
    flowFreq: 7.0,
  });

  const fuelInletFlowMat = makeMat({
    baseHex: '#E0AE42',
    targetHex: pal.energy,
    system: 'energy',
    finish: 'glossy',
    isCuttable: false,
    isFlow: true,
    flowFreq: 6.0,
  });

  const fuelPoolMat = makeMat({
    baseHex: '#E5B446',
    targetHex: pal.energy,
    system: 'energy',
    finish: 'glossy',
    isCuttable: false,
  });

  const airFlowMat = makeMat({
    baseHex: '#7CCCE8',
    targetHex: pal.control,
    system: 'control',
    finish: 'matte',
    isCuttable: false,
    isFlow: true,
    flowFreq: 9.5,
  });

  const vacuumPullMat = makeMat({
    baseHex: '#E85A3C',
    targetHex: pal.accent,
    system: 'accent',
    finish: 'matte',
    isCuttable: false,
    isFlow: true,
    flowFreq: 8.5,
  });

  const holeAccentMat = makeMat({
    baseHex: '#D4AE58',
    targetHex: pal.accent,
    system: 'accent',
    finish: 'metallic',
    isCuttable: false,
  });

  // ── 4. MAIN NOZZLE BODY (BACK SOLID HOUSING + FRONT CUTTABLE SHELL) ─────────
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  function createNozzleBodyShape() {
    const s = new THREE.Shape();
    s.moveTo(-1.82, 0.86);
    s.lineTo(-1.82, 1.62);
    s.quadraticCurveTo(-1.82, 2.02, -1.48, 2.06);
    s.lineTo(-1.12, 2.08);
    s.lineTo(0.56, 2.08);
    s.quadraticCurveTo(0.88, 2.04, 0.96, 1.84);
    s.lineTo(0.96, 1.24);
    s.quadraticCurveTo(0.86, 1.06, 0.56, 1.02);
    s.lineTo(0.32, 0.82);
    s.lineTo(0.32, 0.54);
    s.quadraticCurveTo(0.32, 0.42, 0.16, 0.42);
    s.lineTo(-0.24, 0.42);
    s.quadraticCurveTo(-0.34, 0.42, -0.34, 0.54);
    s.lineTo(-0.34, 0.82);
    s.lineTo(-1.42, 0.82);
    s.quadraticCurveTo(-1.74, 0.82, -1.82, 0.86);
    s.closePath();
    return s;
  }

  function createInteriorCavityShape() {
    const s = new THREE.Shape();
    s.moveTo(-1.66, 0.98);
    s.lineTo(-1.66, 1.48);
    s.quadraticCurveTo(-1.62, 1.82, -1.28, 1.92);
    s.lineTo(0.46, 1.92);
    s.lineTo(0.84, 1.80);
    s.lineTo(0.84, 1.32);
    s.lineTo(0.46, 1.18);
    s.lineTo(0.20, 1.00);
    s.lineTo(0.20, 0.52);
    s.lineTo(-0.18, 0.52);
    s.lineTo(-0.18, 0.96);
    s.lineTo(-1.40, 0.96);
    s.closePath();
    return s;
  }

  // Back structural half (-Z, non-cuttable, Z = -0.56 .. -0.38)
  const bodyBackGeom = new THREE.ExtrudeGeometry(createNozzleBodyShape(), {
    depth: 0.18,
    bevelEnabled: false,
    curveSegments: 24,
  });
  bodyBackGeom.translate(0, 0, -0.56);
  addMesh(bodyGroup, bodyBackGeom, castAlloyBack);

  // Dark recessed interior pocket wall (Z = -0.38 .. -0.345: sits in front of back plate & behind Venturi Z>=-0.34!)
  const cavityPocketGeom = new THREE.ExtrudeGeometry(createInteriorCavityShape(), {
    depth: 0.035,
    bevelEnabled: false,
    curveSegments: 20,
  });
  cavityPocketGeom.translate(0, 0, -0.38);
  addMesh(bodyGroup, cavityPocketGeom, cavityWallMat);

  // Inner separating bulkhead between inlet chamber (below seat) and upper gallery
  const dividerShape = new THREE.Shape();
  dividerShape.moveTo(-1.68, 1.38);
  dividerShape.lineTo(-1.14, 1.38);
  dividerShape.lineTo(-1.14, 1.50);
  dividerShape.lineTo(-1.68, 1.50);
  dividerShape.closePath();
  const dividerGeom = gears.slab(THREE, dividerShape, 0.24, { centerZ: true });
  addMesh(bodyGroup, dividerGeom, castAlloyBack, [0, 0, -0.06]);

  const dividerRightShape = new THREE.Shape();
  dividerRightShape.moveTo(-0.56, 1.38);
  dividerRightShape.lineTo(-0.22, 1.38);
  dividerRightShape.lineTo(-0.22, 1.50);
  dividerRightShape.lineTo(-0.56, 1.50);
  dividerRightShape.closePath();
  const dividerRightGeom = gears.slab(THREE, dividerRightShape, 0.24, { centerZ: true });
  addMesh(bodyGroup, dividerRightGeom, castAlloyBack, [0, 0, -0.06]);

  // Front cutaway shell (+Z, isCuttable: true):
  // 1) Hollow perimeter wall (Z = -0.02 .. +0.40) so section cut at Z=+0.04 ONLY hatches the outer wall rim!
  const bodyFrontWallShape = createNozzleBodyShape();
  bodyFrontWallShape.holes.push(createInteriorCavityShape());
  const bodyFrontWallGeom = new THREE.ExtrudeGeometry(bodyFrontWallShape, {
    depth: 0.42,
    bevelEnabled: false,
    curveSegments: 24,
  });
  bodyFrontWallGeom.translate(0, 0, -0.02);
  addMesh(bodyGroup, bodyFrontWallGeom, castAlloyCut);

  // 2) Solid front cover plate (Z = +0.40 .. +0.54) -> fully sealed when closed, completely removed when cut!
  const bodyFrontCapGeom = new THREE.ExtrudeGeometry(createNozzleBodyShape(), {
    depth: 0.14,
    bevelEnabled: false,
    curveSegments: 24,
  });
  bodyFrontCapGeom.translate(0, 0, 0.40);
  addMesh(bodyGroup, bodyFrontCapGeom, castAlloyCut);

  // Outer mounting bolts along body perimeter (neutral)
  const bodyBolts = [
    [-1.56, 1.84],
    [-0.46, 1.98],
    [0.64, 1.94],
    [-1.54, 0.90],
    [0.24, 0.56],
  ];
  const boltGeom = new THREE.CylinderGeometry(0.055, 0.055, 0.08, 6);
  boltGeom.rotateX(Math.PI / 2);
  for (const [bx, by] of bodyBolts) {
    addMesh(bodyGroup, boltGeom, boltSteelMat, [bx, by, -0.57]);
  }

  // Trigger guard frame below body (solid steel loop, non-cuttable)
  const guardShape = new THREE.Shape();
  guardShape.moveTo(-1.74, 0.84);
  guardShape.lineTo(-1.74, -0.56);
  guardShape.quadraticCurveTo(-1.74, -0.80, -1.46, -0.80);
  guardShape.lineTo(0.18, -0.80);
  guardShape.quadraticCurveTo(0.46, -0.80, 0.46, -0.50);
  guardShape.lineTo(0.46, 0.84);
  guardShape.lineTo(0.32, 0.84);
  guardShape.lineTo(0.32, -0.46);
  guardShape.quadraticCurveTo(0.32, -0.66, 0.12, -0.66);
  guardShape.lineTo(-1.42, -0.66);
  guardShape.quadraticCurveTo(-1.60, -0.66, -1.60, -0.48);
  guardShape.lineTo(-1.60, 0.84);
  guardShape.closePath();
  const guardGeom = gears.slab(THREE, guardShape, 0.30, { centerZ: true });
  addMesh(bodyGroup, guardGeom, castAlloyBack, [0, 0, -0.10]);

  // ── 5. INLET SWIVEL & RUBBER FUEL HOSE (LOWER-LEFT) ─────────────────────────
  const hoseGroup = new THREE.Group();
  root.add(hoseGroup);

  // Brass hex swivel collar
  const swivelGeom = new THREE.CylinderGeometry(0.36, 0.36, 0.34, 8);
  swivelGeom.rotateZ(Math.PI / 2);
  addMesh(hoseGroup, swivelGeom, brassMat, [-1.98, GEOM.inletY, 0]);

  // Curved thick rubber hose going down-left
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.12, GEOM.inletY, 0),
    new THREE.Vector3(-2.48, GEOM.inletY - 0.14, 0),
    new THREE.Vector3(-2.70, GEOM.inletY - 0.65, 0),
    new THREE.Vector3(-2.76, GEOM.baseY + 0.04, 0),
  ]);
  const hoseOuterGeom = createHollowPipeGeometry(hoseCurve, 0.30, 0.19, 24, 18);
  addMesh(hoseGroup, hoseOuterGeom, hoseRubberMat);

  // Hose end ferrule clamp
  const clampGeom = new THREE.CylinderGeometry(0.33, 0.33, 0.16, 20);
  clampGeom.rotateZ(Math.PI / 2);
  addMesh(hoseGroup, clampGeom, boltSteelMat, [-2.14, GEOM.inletY, 0]);

  // ── 6. MAIN POPPET VALVE, BRASS SEAT & COIL RETURN SPRING ───────────────────
  // Brass valve seat ring (fixed)
  const seatGeom = gears.cylinderBore(THREE, 0.32, 0.20, 0.14, 28, { centerY: true });
  addMesh(bodyGroup, seatGeom, brassMat, [GEOM.valveX, GEOM.valveSeatY, 0]);

  // Packing gland bushing where valve stem exits bottom of body
  const glandGeom = gears.cylinderBore(THREE, 0.16, 0.075, 0.24, 20, { centerY: true });
  addMesh(bodyGroup, glandGeom, brassMat, [GEOM.valveX, 0.86, 0]);

  // Moving poppet valve assembly
  const poppetGroup = new THREE.Group();
  poppetGroup.position.set(GEOM.valveX, GEOM.valveSeatY, 0);
  root.add(poppetGroup);

  // Valve stem
  const stemGeom = new THREE.CylinderGeometry(0.055, 0.055, 1.06, 16);
  addMesh(poppetGroup, stemGeom, plungerSteelMat, [0, -0.38, 0]);

  // Poppet metal head + dark rubber seal ring
  const poppetHeadGeom = new THREE.CylinderGeometry(0.24, 0.28, 0.10, 24);
  addMesh(poppetGroup, poppetHeadGeom, brassMat, [0, 0.12, 0]);

  const poppetSealGeom = new THREE.CylinderGeometry(0.27, 0.27, 0.05, 24);
  addMesh(poppetGroup, poppetSealGeom, poppetSealMat, [0, 0.06, 0]);

  // Valve return coil spring (sits between poppet head top and upper body ceiling Y=1.94)
  const valveSpringRestH = 0.38;
  const valveSpringGeom = createHelixSpringGeometry(0.16, valveSpringRestH, 4.5, 0.028, 72);
  const valveSpringMesh = addMesh(root, valveSpringGeom, springSteelMat, [GEOM.valveX, GEOM.valveSeatY + 0.17, 0]);

  // ── 7. VENTURI CHOKE SLEEVE (CUTTABLE CONVERGING-DIVERGING NOZZLE) ──────────
  // LatheGeometry profile: exterior (-Y -> +Y), interior (+Y -> -Y) -> normals strictly outward!
  const venturiPts = [
    // Exterior wall (bottom -> top in local Y, will rotate -90 deg around Z -> -X to +X)
    new THREE.Vector2(GEOM.venturiInletR, -GEOM.venturiLength * 0.5),
    new THREE.Vector2(GEOM.venturiOuterR, -GEOM.venturiLength * 0.5),
    new THREE.Vector2(GEOM.venturiOuterR, GEOM.venturiLength * 0.5),
    new THREE.Vector2(GEOM.venturiInletR, GEOM.venturiLength * 0.5),
    // Interior Venturi converging-diverging contour (top -> bottom!)
    new THREE.Vector2(GEOM.venturiInletR, GEOM.venturiLength * 0.42),
    new THREE.Vector2(0.17, GEOM.venturiLength * 0.22),
    new THREE.Vector2(GEOM.venturiThroatR, 0.02),
    new THREE.Vector2(GEOM.venturiThroatR, -0.05),
    new THREE.Vector2(0.18, -GEOM.venturiLength * 0.26),
    new THREE.Vector2(GEOM.venturiInletR, -GEOM.venturiLength * 0.45),
    new THREE.Vector2(GEOM.venturiInletR, -GEOM.venturiLength * 0.5),
  ];
  const venturiGeom = new THREE.LatheGeometry(venturiPts, 32);
  venturiGeom.rotateZ(-Math.PI / 2);
  addMesh(root, venturiGeom, venturiCutMat, [GEOM.venturiX, GEOM.venturiY, 0]);

  // Diagonal vacuum suction duct connecting Venturi throat up-left into Diaphragm chamber (cuttable!)
  const vacDuctCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(GEOM.venturiX, GEOM.venturiY + 0.12, 0.0),
    new THREE.Vector3(0.56, 1.94, 0.0),
    new THREE.Vector3(0.28, 2.22, 0.0),
  ]);
  const vacDuctOuter = createHollowPipeGeometry(vacDuctCurve, 0.095, 0.055, 20, 14);
  addMesh(root, vacDuctOuter, castAlloyCut);

  // ── 8. UPPER VACUUM DIAPHRAGM DOME & FLEXIBLE RUBBER DIAPHRAGM ──────────────
  const domeGroup = new THREE.Group();
  domeGroup.position.set(GEOM.colX, GEOM.domeBaseY, 0);
  root.add(domeGroup);

  // Thick-walled cutaway dome cap (LatheGeometry, exterior -Y -> +Y, interior +Y -> -Y)
  const domePts = [
    new THREE.Vector2(GEOM.domeInnerR, 0.0),
    new THREE.Vector2(GEOM.domeOuterR + 0.08, 0.0),
    new THREE.Vector2(GEOM.domeOuterR + 0.08, 0.14),
    new THREE.Vector2(GEOM.domeOuterR, 0.16),
    new THREE.Vector2(GEOM.domeOuterR, 0.64),
    new THREE.Vector2(0.46, 0.88),
    new THREE.Vector2(0.24, 0.98),
    new THREE.Vector2(0.10, 0.98),
    // Interior cavity (+Y -> -Y)
    new THREE.Vector2(0.10, 0.86),
    new THREE.Vector2(0.36, 0.78),
    new THREE.Vector2(GEOM.domeInnerR, 0.58),
    new THREE.Vector2(GEOM.domeInnerR, 0.0),
  ];
  const domeGeom = new THREE.LatheGeometry(domePts, 36);
  addMesh(domeGroup, domeGeom, domeAlloyCut);

  // Solid dark backing disc inside diaphragm dome so chamber looks enclosed when cut
  const domeBackDisc = new THREE.CylinderGeometry(GEOM.domeInnerR - 0.01, GEOM.domeInnerR - 0.01, 0.08, 28);
  domeBackDisc.rotateX(Math.PI / 2);
  addMesh(domeGroup, domeBackDisc, cavityWallMat, [0, 0.44, -0.44]);

  // Flange bolts on diaphragm dome collar
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    if (Math.sin(a) > 0.15) continue; // keep rear bolts visible
    const bx = Math.cos(a) * (GEOM.domeOuterR + 0.02);
    const bz = Math.sin(a) * (GEOM.domeOuterR + 0.02);
    const bMesh = new THREE.CylinderGeometry(0.04, 0.04, 0.12, 6);
    addMesh(domeGroup, bMesh, boltSteelMat, [bx, 0.18, bz]);
  }

  // Dynamic vertex-deformable Flexible Rubber Diaphragm (disc with radial corrugation)
  const diaRadialSegs = 28;
  const diaRings = 8;
  const diaPositions = [];
  const diaIndices = [];
  const diaBaseR = [];
  const diaTopBottom = []; // +1 top face, -1 bottom face

  const diaHalfThick = 0.032;
  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    for (let rIdx = 0; rIdx <= diaRings; rIdx++) {
      const frac = rIdx / diaRings;
      const rad = frac * GEOM.diaphragmR;
      for (let aIdx = 0; aIdx <= diaRadialSegs; aIdx++) {
        const theta = (aIdx / diaRadialSegs) * Math.PI * 2;
        diaPositions.push(Math.cos(theta) * rad, sign * diaHalfThick, Math.sin(theta) * rad);
        diaBaseR.push(frac);
        diaTopBottom.push(sign);
      }
    }
  }
  const diaStride = diaRadialSegs + 1;
  const ringOffset = (diaRings + 1) * diaStride;
  for (let rIdx = 0; rIdx < diaRings; rIdx++) {
    for (let aIdx = 0; aIdx < diaRadialSegs; aIdx++) {
      // Top surface (outward +Y)
      const t0 = rIdx * diaStride + aIdx;
      const t1 = (rIdx + 1) * diaStride + aIdx;
      const t2 = (rIdx + 1) * diaStride + aIdx + 1;
      const t3 = rIdx * diaStride + aIdx + 1;
      diaIndices.push(t0, t3, t1);
      diaIndices.push(t1, t3, t2);
      // Bottom surface (outward -Y)
      const b0 = ringOffset + t0;
      const b1 = ringOffset + t1;
      const b2 = ringOffset + t2;
      const b3 = ringOffset + t3;
      diaIndices.push(b0, b1, b3);
      diaIndices.push(b1, b2, b3);
    }
  }
  // Outer rim stitching
  for (let aIdx = 0; aIdx < diaRadialSegs; aIdx++) {
    const t0 = diaRings * diaStride + aIdx;
    const t1 = t0 + 1;
    const b0 = ringOffset + t0;
    const b1 = ringOffset + t1;
    diaIndices.push(t0, b0, t1);
    diaIndices.push(t1, b0, b1);
  }
  const diaphragmGeom = new THREE.BufferGeometry();
  diaphragmGeom.setAttribute('position', new THREE.Float32BufferAttribute(diaPositions, 3));
  diaphragmGeom.setIndex(diaIndices);
  diaphragmGeom.computeVertexNormals();
  const diaphragmMesh = addMesh(root, diaphragmGeom, diaphragmRubberMat, [GEOM.colX, GEOM.diaphragmY, 0]);

  function updateDiaphragmMesh(liftFrac) {
    const pos = diaphragmGeom.attributes.position;
    const lift = liftFrac * GEOM.diaphragmLiftMax;
    for (let i = 0; i < pos.count; i++) {
      const f = diaBaseR[i];
      // Clamped at outer rim (f=1), smooth bell flex at center (f<=0.45 rigid plate)
      const bell = f <= 0.38 ? 1.0 : Math.cos(((f - 0.38) / 0.62) * Math.PI * 0.5);
      const wave = Math.sin(f * Math.PI * 2.5) * 0.018 * (1 - f);
      const y = diaTopBottom[i] * diaHalfThick + bell * bell * lift + wave;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    diaphragmGeom.computeVertexNormals();
  }
  updateDiaphragmMesh(0);

  // Central metal diaphragm plate + plunger rod extending straight down to locking pin
  const plungerGroup = new THREE.Group();
  plungerGroup.position.set(GEOM.colX, GEOM.diaphragmY, 0);
  root.add(plungerGroup);

  const diaPlateGeom = new THREE.CylinderGeometry(0.19, 0.19, 0.075, 20);
  addMesh(plungerGroup, diaPlateGeom, brassMat, [0, 0.04, 0]);

  // Plunger rod goes down from diaphragm (Y=2.40) to locking pin latch (Y=0.72)
  const plungerRodGeom = new THREE.CylinderGeometry(0.052, 0.052, 1.66, 16);
  addMesh(plungerGroup, plungerRodGeom, plungerSteelMat, [0, -0.82, 0]);

  // Tapered release cone at bottom of plunger rod
  const plungerConeGeom = new THREE.CylinderGeometry(0.085, 0.052, 0.18, 16);
  addMesh(plungerGroup, plungerConeGeom, plungerSteelMat, [0, -1.62, 0]);

  // Sealed brass guide sleeve around plunger rod (fixed to body)
  const plungerSleeveGeom = gears.cylinderBore(THREE, 0.11, 0.06, 0.72, 20, { centerY: true });
  addMesh(bodyGroup, plungerSleeveGeom, brassMat, [GEOM.colX, 1.56, 0]);

  // Diaphragm upper return spring (sits between diaphragm plate and dome ceiling)
  const diaSpringRestH = 0.44;
  const diaSpringGeom = createHelixSpringGeometry(0.14, diaSpringRestH, 4.5, 0.024, 72);
  const diaSpringMesh = addMesh(root, diaSpringGeom, springSteelMat, [GEOM.colX, GEOM.diaphragmY + 0.08, 0]);

  // ── 9. LOCKING PIN, TRIGGER LEVER & SQUEEZE HANDLE ──────────────────────────
  // Locking pin collar & detent block
  const pinCageGeom = gears.cylinderBore(THREE, 0.17, 0.095, 0.28, 20, { centerY: true });
  addMesh(bodyGroup, pinCageGeom, castAlloyBack, [GEOM.colX, GEOM.pinRestY + 0.12, 0]);

  // Moving Locking Pin (accent-colored steel pin with flanged head that drops out when diaphragm tugs up!)
  const lockingPinGroup = new THREE.Group();
  lockingPinGroup.position.set(GEOM.colX, GEOM.pinRestY, 0);
  root.add(lockingPinGroup);

  const pinShaftGeom = new THREE.CylinderGeometry(0.072, 0.072, 0.28, 18);
  addMesh(lockingPinGroup, pinShaftGeom, lockingPinMat, [0, 0, 0]);
  const pinFlangeGeom = new THREE.CylinderGeometry(0.115, 0.115, 0.07, 18);
  addMesh(lockingPinGroup, pinFlangeGeom, lockingPinMat, [0, -0.11, 0]);

  // Internal Trigger Lever Bar (spans from left handle linkage -> pushes valve stem -> front fulcrum at locking pin)
  const triggerBarGroup = new THREE.Group();
  triggerBarGroup.position.set(GEOM.triggerPivotX, GEOM.triggerPivotY, 0);
  root.add(triggerBarGroup);

  const triggerBarShape = gears.hull(THREE, [
    { x: 0, y: 0, r: 0.095 },
    { x: GEOM.triggerFulcrumX - GEOM.triggerPivotX, y: GEOM.triggerFulcrumY - GEOM.triggerPivotY, r: 0.11 },
  ]);
  const triggerBarGeom = gears.slab(THREE, triggerBarShape, 0.14, { centerZ: true });
  addMesh(triggerBarGroup, triggerBarGeom, triggerSteelMat);

  // Valve lift saddle pad on the trigger lever right under valveX
  const saddleX = GEOM.valveX - GEOM.triggerPivotX;
  const saddleY = lerp(0, GEOM.triggerFulcrumY - GEOM.triggerPivotY, saddleX / (GEOM.triggerFulcrumX - GEOM.triggerPivotX));
  const saddleGeom = new THREE.BoxGeometry(0.24, 0.12, 0.18);
  addMesh(triggerBarGroup, saddleGeom, brassMat, [saddleX, saddleY + 0.08, 0]);

  // Ergonomic Squeeze Handle (pivots at back-left, swings upward when squeezed, slams down on shutoff!)
  const handleGroup = new THREE.Group();
  handleGroup.position.set(GEOM.handleBackX + 0.16, GEOM.handleRestY + 0.12, 0);
  root.add(handleGroup);

  const handleShape = new THREE.Shape();
  handleShape.moveTo(-0.18, 0.06);
  handleShape.lineTo(1.56, 0.14);
  handleShape.quadraticCurveTo(1.74, 0.14, 1.74, -0.02);
  handleShape.quadraticCurveTo(1.74, -0.16, 1.54, -0.16);
  handleShape.lineTo(-0.08, -0.22);
  handleShape.quadraticCurveTo(-0.22, -0.22, -0.22, -0.06);
  handleShape.closePath();
  const handleGeom = gears.slab(THREE, handleShape, 0.24, { centerZ: true });
  addMesh(handleGroup, handleGeom, handleGripMat);

  // Rear pivot pin + linking clevis between handle and trigger lever
  const pivotPinGeom = new THREE.CylinderGeometry(0.06, 0.06, 0.34, 14);
  pivotPinGeom.rotateX(Math.PI / 2);
  addMesh(handleGroup, pivotPinGeom, boltSteelMat, [0, 0, 0]);

  // ── 10. ANGLED ALUMINUM SPOUT & 3MM VENTURI SENSING TUBE ────────────────────
  const spoutCurve = new THREE.CatmullRomCurve3([
    GEOM.spoutStart.clone(),
    GEOM.spoutBend.clone(),
    new THREE.Vector3(1.82, 0.56, 0.0),
    GEOM.spoutTip.clone(),
  ]);

  // Thick-walled cutaway aluminum spout (cuttable -> slices open cleanly along Z = +0.04!)
  const spoutPipeGeom = createHollowPipeGeometry(spoutCurve, GEOM.spoutOuterR, GEOM.spoutInnerR, 36, 22);
  addMesh(root, spoutPipeGeom, spoutAlloyCut);

  // Knurled mounting nut where spout threads into nozzle body
  const spoutNutGeom = new THREE.CylinderGeometry(0.36, 0.36, 0.20, 8);
  spoutNutGeom.rotateZ(Math.PI / 2);
  addMesh(root, spoutNutGeom, castAlloyCut, [1.02, 1.56, 0]);

  // Slender Venturi Sensing Tube running inside the underside of the spout from 3mm hole -> Venturi throat!
  const senseTubeCurve = new THREE.CatmullRomCurve3([
    GEOM.senseHolePos.clone(),
    new THREE.Vector3(1.70, 0.41, -0.02),
    new THREE.Vector3(1.28, 1.21, -0.02),
    new THREE.Vector3(0.92, 1.40, -0.02),
    new THREE.Vector3(GEOM.venturiX, GEOM.venturiY - 0.11, -0.02),
  ]);
  const senseTubeGeom = createHollowPipeGeometry(senseTubeCurve, GEOM.senseTubeOuterR, GEOM.senseTubeInnerR, 36, 20);
  addMesh(root, senseTubeGeom, sensingTubeMat);

  // Highlighted 3mm Sensing Hole Bezel Ring right at the spout tip (proud of liquid front face)
  const holeBezelGeom = gears.cylinderBore(THREE, 0.092, 0.045, 0.11, 18, { centerY: true });
  holeBezelGeom.rotateZ(Math.PI * 0.34);
  const holeBezelMesh = addMesh(root, holeBezelGeom, holeAccentMat, [
    GEOM.senseHolePos.x,
    GEOM.senseHolePos.y,
    0.045,
  ]);

  // ── 11. CUTAWAY FUEL TANK FILLER NECK & RESERVOIR (LOWER-RIGHT) ─────────────
  const tankGroup = new THREE.Group();
  tankGroup.position.set(GEOM.tankX, 0, 0);
  root.add(tankGroup);

  // Tank outer shell (LatheGeometry, exterior -Y -> +Y, interior +Y -> -Y, cuttable!)
  const tankPts = [
    new THREE.Vector2(0.02, GEOM.tankFloorY),
    new THREE.Vector2(GEOM.tankOuterR, GEOM.tankFloorY),
    new THREE.Vector2(GEOM.tankOuterR, GEOM.tankTopY - 0.24),
    new THREE.Vector2(GEOM.tankOuterR - 0.14, GEOM.tankTopY - 0.06),
    new THREE.Vector2(GEOM.tankOuterR - 0.06, GEOM.tankTopY),
    new THREE.Vector2(GEOM.tankInnerR - 0.08, GEOM.tankTopY),
    // Interior cavity (+Y -> -Y)
    new THREE.Vector2(GEOM.tankInnerR - 0.14, GEOM.tankTopY - 0.12),
    new THREE.Vector2(GEOM.tankInnerR, GEOM.tankTopY - 0.28),
    new THREE.Vector2(GEOM.tankInnerR, GEOM.tankFloorY + 0.12),
    new THREE.Vector2(0.02, GEOM.tankFloorY + 0.12),
  ];
  const tankShellGeom = new THREE.LatheGeometry(tankPts, 36);
  addMesh(tankGroup, tankShellGeom, tankSteelCut);

  // Pooled Liquid Gasoline inside Tank: clean semicircular cutaway volume (Z <= 0.01)
  // Front cross-section face has clean +Z outward normals so cel-shading stays bright golden amber!
  const liqR = GEOM.tankInnerR - 0.045;
  const liqFrontZ = 0.01;
  const liqArcSegs = 20;
  const liqFrontCols = 12;

  // Build dynamic BufferGeometry for semicircular cutaway liquid body (back arc + flat +Z front + wavy top meniscus)
  function createCutawayLiquidGeometry() {
    // Vertices:
    //  - Front flat wall: (liqFrontCols + 1) x 2 (bottom & top) -> clean +Z normals
    //  - Curved rear wall: (liqArcSegs + 1) x 2 (bottom & top) -> outward radial normals
    //  - Top meniscus fan/grid: center + perimeter points -> upward +Y wavy normals
    const geom = new THREE.BufferGeometry();
    const frontVerts = (liqFrontCols + 1) * 2;
    const backVerts = (liqArcSegs + 1) * 2;
    const topRingVerts = liqFrontCols + liqArcSegs + 2; // center + ring
    const totalVerts = frontVerts + backVerts + topRingVerts;
    const positions = new Float32Array(totalVerts * 3);
    const indices = [];

    // Front flat wall triangles (facing +Z: a=botL, b=botR, c=topR, d=topL)
    for (let i = 0; i < liqFrontCols; i++) {
      const a = i * 2;
      const d = i * 2 + 1;
      const b = (i + 1) * 2;
      const c = (i + 1) * 2 + 1;
      indices.push(a, b, c, a, c, d);
    }

    // Back curved wall triangles (facing outward -Z/±X)
    const backBase = frontVerts;
    for (let i = 0; i < liqArcSegs; i++) {
      const a = backBase + i * 2;
      const d = backBase + i * 2 + 1;
      const b = backBase + (i + 1) * 2;
      const c = backBase + (i + 1) * 2 + 1;
      indices.push(a, b, c, a, c, d);
    }

    // Top meniscus fan (facing +Y)
    const topCenter = frontVerts + backVerts;
    const ringCount = liqFrontCols + liqArcSegs;
    for (let i = 0; i < ringCount; i++) {
      const cur = topCenter + 1 + i;
      const nxt = topCenter + 1 + ((i + 1) % ringCount);
      indices.push(topCenter, nxt, cur);
    }

    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setIndex(indices);
    return geom;
  }

  const liqGeom = createCutawayLiquidGeometry();
  const liqMesh = addMesh(tankGroup, liqGeom, fuelPoolMat, [0, GEOM.tankFloorY + 0.12, 0]);

  function updateTankLiquid(levelFrac, phase) {
    const height = Math.max(0.10, lerp(0.18, GEOM.tankLiquidMaxY - (GEOM.tankFloorY + 0.12), levelFrac));
    const pos = liqGeom.attributes.position;
    const waveAt = (x, z) =>
      Math.sin(x * 7.5 + phase * 4.8) * Math.cos(z * 5.0 - phase * 2.6) * 0.022;

    let idx = 0;
    // 1) Front flat cross-section wall (left -liqR to right +liqR at Z = liqFrontZ)
    for (let i = 0; i <= liqFrontCols; i++) {
      const x = lerp(-liqR, liqR, i / liqFrontCols);
      pos.setXYZ(idx++, x, 0, liqFrontZ);
      pos.setXYZ(idx++, x, height + waveAt(x, liqFrontZ), liqFrontZ);
    }
    // 2) Back curved semicircular wall (angle 0 -> PI around -Z)
    for (let i = 0; i <= liqArcSegs; i++) {
      const theta = lerp(0, Math.PI, i / liqArcSegs);
      const x = Math.cos(theta) * liqR;
      const z = -Math.sin(theta) * liqR;
      pos.setXYZ(idx++, x, 0, z);
      pos.setXYZ(idx++, x, height + waveAt(x, z), z);
    }
    // 3) Top meniscus center + perimeter ring (CCW seen from +Y)
    pos.setXYZ(idx++, 0, height + waveAt(0, -liqR * 0.42), -liqR * 0.42);
    // Front edge left -> right
    for (let i = 0; i < liqFrontCols; i++) {
      const x = lerp(-liqR, liqR, i / liqFrontCols);
      pos.setXYZ(idx++, x, height + waveAt(x, liqFrontZ), liqFrontZ);
    }
    // Back arc right -> left (theta 0 -> PI)
    for (let i = 0; i < liqArcSegs; i++) {
      const theta = lerp(0, Math.PI, i / liqArcSegs);
      const x = Math.cos(theta) * liqR;
      const z = -Math.sin(theta) * liqR;
      pos.setXYZ(idx++, x, height + waveAt(x, z), z);
    }

    pos.needsUpdate = true;
    liqGeom.computeVertexNormals();
    return GEOM.tankFloorY + 0.12 + height;
  }

  // ── 12. FLUID & AIR FLOW STREAMS (NO SPHERES!) ──────────────────────────────
  // A) Pressurized Inlet Fuel Stream (hose -> up to valve seat, always pressurized)
  const inletFlowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.72, GEOM.baseY + 0.08, 0.0),
    new THREE.Vector3(-2.50, 0.88, 0.0),
    new THREE.Vector3(-1.90, GEOM.inletY, 0.0),
    new THREE.Vector3(-1.28, GEOM.inletY + 0.04, 0.0),
    new THREE.Vector3(GEOM.valveX, GEOM.valveSeatY - 0.08, 0.0),
  ]);
  const inletFlowGeom = createVariableTubeGeometry(inletFlowCurve, () => 0.115, 34, 12);
  const inletFlowMesh = addMesh(root, inletFlowGeom, fuelInletFlowMat);
  flowStreams.push({ mesh: inletFlowMesh, mat: fuelInletFlowMat.mat, speedScale: 1.6 });

  // B) Main + Venturi + Spout Fuel Stream (variable-radius: pinches cleanly through Venturi throat!)
  const mainFuelCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(GEOM.valveX, GEOM.valveSeatY + 0.04, 0.0),
    new THREE.Vector3(-0.62, 1.64, 0.0),
    new THREE.Vector3(-0.18, 1.62, 0.0),
    new THREE.Vector3(0.32, 1.58, 0.0),
    new THREE.Vector3(GEOM.venturiX, GEOM.venturiY, 0.0), // u ≈ 0.34 -> narrowest choke!
    new THREE.Vector3(1.06, 1.54, 0.0),
    new THREE.Vector3(1.40, 1.34, 0.0),
    new THREE.Vector3(1.86, 0.48, 0.0),
    new THREE.Vector3(2.26, -0.34, 0.0),
    new THREE.Vector3(2.24, -0.82, 0.0),
  ]);
  const mainFuelGeom = createVariableTubeGeometry(
    mainFuelCurve,
    (u) => {
      // Smooth Venturi choke pinch around u = 0.34
      const dChoke = (u - 0.34) / 0.12;
      const pinch = Math.exp(-dChoke * dChoke);
      const baseR = u > 0.85 ? lerp(0.115, 0.085, (u - 0.85) / 0.15) : 0.125;
      return baseR * (1.0 - 0.46 * pinch);
    },
    64,
    14
  );
  const mainFuelMesh = addMesh(root, mainFuelGeom, fuelFlowMat);
  flowStreams.push({ mesh: mainFuelMesh, mat: fuelFlowMat.mat, speedScale: 3.4 });

  // C) Teardrop Fuel Droplets falling from spout tip into tank (gears.teardropGeometry, velocity-stretched!)
  const dropletGeom = gears.teardropGeometry(THREE, 0.055, 0.19, 14);
  const droplets = [];
  for (let i = 0; i < 6; i++) {
    const mesh = addMesh(root, dropletGeom, fuelPoolMat);
    mesh.visible = false;
    droplets.push({ mesh, phaseOffset: i / 6, xOffset: ((i % 3) - 1) * 0.045 });
  }

  // D) Fresh Air Stream inside 3mm Sensing Tube (tip hole -> up tube -> Venturi throat -> diaphragm chamber!)
  const airFlowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(GEOM.senseHolePos.x + 0.06, GEOM.senseHolePos.y - 0.04, 0.0),
    GEOM.senseHolePos.clone(),
    new THREE.Vector3(1.72, 0.44, -0.01),
    new THREE.Vector3(1.30, 1.24, -0.01),
    new THREE.Vector3(0.92, 1.42, -0.01),
    new THREE.Vector3(GEOM.venturiX, GEOM.venturiY - 0.06, -0.01),
    new THREE.Vector3(0.56, 1.94, -0.04),
    new THREE.Vector3(0.28, 2.24, -0.04),
  ]);
  const airFlowGeom = createVariableTubeGeometry(airFlowCurve, () => 0.032, 48, 10);
  const airFlowMesh = addMesh(root, airFlowGeom, airFlowMat);
  flowStreams.push({ mesh: airFlowMesh, mat: airFlowMat.mat, speedScale: 2.8 });

  // E) Vacuum Suction Evacuation Stream (chamber -> Venturi throat, active ONLY when hole is plugged!)
  const vacPullCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.18, 2.30, 0.01),
    new THREE.Vector3(0.32, 2.18, 0.01),
    new THREE.Vector3(0.56, 1.92, 0.01),
    new THREE.Vector3(GEOM.venturiX, GEOM.venturiY + 0.04, 0.01),
  ]);
  const vacPullGeom = createVariableTubeGeometry(vacPullCurve, () => 0.042, 24, 10);
  const vacPullMesh = addMesh(root, vacPullGeom, vacuumPullMat);
  vacPullMesh.visible = false;
  flowStreams.push({ mesh: vacPullMesh, mat: vacuumPullMat.mat, speedScale: 4.2 });

  // ── 13. VFX: FORCE ARROWS & IMPACT BURSTS ───────────────────────────────────
  // Upward vacuum pull arrow inside diaphragm dome (fires 41.6s -> 48.0s)
  const vacArrow = vfx.createForceArrow(THREE, createCelMaterial, {
    length: 0.54,
    shaftRadius: 0.04,
    headLength: 0.18,
    headRadius: 0.105,
    colorHex: pal.accent,
    system: 'accent',
    finish: 'matte',
  });
  vacArrow.group.position.set(GEOM.colX + 0.28, GEOM.diaphragmY + 0.04, 0.16);
  vacArrow.setActive(false);
  root.add(vacArrow.group);

  // Downward valve-slam force arrow above main poppet valve (fires 52.9s -> 55.2s)
  const slamArrow = vfx.createForceArrow(THREE, createCelMaterial, {
    length: 0.42,
    shaftRadius: 0.035,
    headLength: 0.15,
    headRadius: 0.09,
    colorHex: pal.accent,
    system: 'accent',
    finish: 'matte',
  });
  slamArrow.group.position.set(GEOM.valveX - 0.34, GEOM.valveSeatY + 0.56, 0.14);
  slamArrow.group.rotation.z = Math.PI; // points straight DOWN
  slamArrow.setActive(false);
  root.add(slamArrow.group);

  // Impact bursts (hook slam, pin drop, valve slam)
  const impactBurst = vfx.createImpactBurst(THREE, {
    colorHex: pal.accent,
    ringColorHex: pal.energy,
    ticks: 8,
    baseRadius: 0.48,
  });
  root.add(impactBurst.group);

  const impactEvents = [
    { t: 0.24, duration: 0.36, pos: [GEOM.valveX, GEOM.valveSeatY + 0.05, 0.22], scale: 1.05 },
    { t: 36.25, duration: 0.42, pos: [GEOM.senseHolePos.x, GEOM.senseHolePos.y, 0.22], scale: 0.85 },
    { t: 49.45, duration: 0.36, pos: [GEOM.colX, GEOM.pinRestY - 0.12, 0.22], scale: 0.90 },
    { t: 53.85, duration: 0.40, pos: [GEOM.valveX, GEOM.valveSeatY + 0.05, 0.22], scale: 1.15 },
  ];

  // ── 14. DETERMINISTIC KINEMATIC SOLVER & UPDATE LOOP ────────────────────────
  function solveStateAtTime(t) {
    // 1) HOOK BEAT (0.00s - 10.50s): starts mid-slam and snaps shut at t=0.24s
    if (t < 10.5) {
      const hookSlam = ss(0.0, 0.26, t);
      const recoil = Math.sin(clamp01((t - 0.26) / 0.35) * Math.PI) * 0.06 * (1 - ss(0.26, 0.62, t));
      const handleLift = lerp(0.68, 0.0, hookSlam) + recoil;
      const valveOpen = lerp(0.45, 0.0, hookSlam);
      // Tank starts full (95%), drains back down to 26% between 6.5s and 10.2s ready for cutaway demo
      const tankLevel = lerp(0.95, 0.26, ss(6.4, 10.2, t));
      const diaphragmLift = lerp(0.85, 0.0, ss(0.4, 2.2, t));
      const pinDropped = lerp(1.0, 0.0, ss(6.8, 8.6, t));
      const unhooked = pinDropped;
      const vacuumKpa = lerp(34, 0, ss(0.3, 1.8, t));
      return {
        handleLift,
        valveOpen,
        tankLevel,
        holePlugged: tankLevel > 0.86 ? 1 : 0,
        diaphragmLift,
        pinDropped,
        unhooked,
        vacuumKpa,
        airFlowActive: 0,
        vacPullActive: 0,
      };
    }

    // 2) CUTAWAY DEMO & FULL SHUTOFF CHAIN (10.50s - 60.79s)
    // Pumping engages at 15.8s ("As fuel rushes through a narrow choke point...")
    const pumpStart = ss(15.8, 16.55, t);
    // Shutoff chain:
    //   - 35.6s..36.6s: fuel plugs 3mm sensing hole
    //   - 41.6s..46.4s: vacuum builds and yanks diaphragm upward
    //   - 48.6s..49.6s: locking pin drops out of fulcrum notch
    //   - 51.6s..52.8s: trigger lever unhooks & handle slams down
    //   - 53.2s..53.9s: main poppet valve slams closed
    const pinDropped = ss(48.6, 49.6, t);
    const unhooked = ss(51.5, 52.4, t);
    const handleSlam = ss(51.8, 52.85, t);
    const valveSlam = ss(53.2, 53.9, t);

    const handleLift = pumpStart * (1.0 - handleSlam);
    const valveOpen = pumpStart * (1.0 - valveSlam);

    // Tank fills steadily while pumping (16.5s -> 37.5s, reaching 3mm hole right at 35.8s!)
    const fillEarly = ss(16.5, 31.4, t) * 0.50; // 0.26 -> 0.76
    const fillFinal = ss(31.4, 37.2, t) * 0.21; // 0.76 -> 0.97 (submerges hole at ~35.8s!)
    const fillTail = ss(37.2, 53.6, t) * 0.02;  // 0.97 -> 0.99 while valve still open
    const tankLevel = 0.26 + fillEarly + fillFinal + fillTail;

    const holePlugged = ss(35.6, 36.4, t);

    // Fresh air flows freely while pumping & hole NOT plugged
    const airFlowActive = pumpStart * (1.0 - holePlugged) * (1.0 - valveSlam);

    // Vacuum builds sharply at 41.5s ("Instantly, that suction turns into a vacuum...")
    const vacPre = ss(36.8, 41.4, t) * 5.0; // slight build right after plug
    const vacSurge = ss(41.5, 45.4, t) * 33.0; // surges to 38 kPa
    const vacRelease = ss(54.2, 56.8, t);
    const vacBase = (vacPre + vacSurge) * (1.0 - vacRelease);
    const vacFlutter = airFlowActive > 0.1 ? 1.5 + 0.6 * Math.sin(t * 9.0) : 0.0;
    const vacuumKpa = Math.max(0, vacBase + vacFlutter);

    // Diaphragm stays flat until vacuum surge at 42.0s, then yanks sharply UP!
    const diaYank = ss(42.0, 46.2, t);
    const diaRelax = ss(55.0, 57.4, t);
    const diaphragmLift = diaYank * (1.0 - diaRelax);

    // Evacuation suction stream inside chamber->venturi duct during vacuum surge
    const vacPullActive = ss(41.4, 42.4, t) * (1.0 - ss(48.0, 53.8, t));

    return {
      handleLift,
      valveOpen,
      tankLevel,
      holePlugged,
      diaphragmLift,
      pinDropped,
      unhooked,
      vacuumKpa,
      airFlowActive,
      vacPullActive,
    };
  }

  // ── 15. PER-FRAME UPDATE ────────────────────────────────────────────────────
  function update(t, clockPhase, state) {
    const k = solveStateAtTime(t);

    // Optional explode layer support (e.g. if director lifts diaphragm dome cap)
    const capExp = state?.explode?.domeCap;
    if (capExp) {
      domeGroup.position.set(
        GEOM.colX + (capExp.offset?.[0] || 0) * capExp.factor,
        GEOM.domeBaseY + (capExp.offset?.[1] || 0) * capExp.factor,
        (capExp.offset?.[2] || 0) * capExp.factor
      );
    } else {
      domeGroup.position.set(GEOM.colX, GEOM.domeBaseY, 0);
    }

    // 1) Main poppet valve & return spring compression
    const valveLift = k.valveOpen * GEOM.valveLiftMax;
    poppetGroup.position.y = GEOM.valveSeatY + valveLift;
    const valveSpringCurH = Math.max(0.12, valveSpringRestH - valveLift * 0.85);
    valveSpringMesh.position.y = GEOM.valveSeatY + 0.17 + valveLift;
    valveSpringMesh.scale.y = valveSpringCurH / valveSpringRestH;

    // 2) Flexible Rubber Diaphragm + Plunger Rod + Upper Spring
    updateDiaphragmMesh(k.diaphragmLift);
    const diaYOffset = k.diaphragmLift * GEOM.diaphragmLiftMax;
    plungerGroup.position.y = GEOM.diaphragmY + diaYOffset;
    const diaSpringCurH = Math.max(0.14, diaSpringRestH - diaYOffset * 0.82);
    diaSpringMesh.position.y = GEOM.diaphragmY + 0.08 + diaYOffset;
    diaSpringMesh.scale.y = diaSpringCurH / diaSpringRestH;

    // 3) Locking Pin drops downward out of trigger fulcrum notch
    lockingPinGroup.position.y = GEOM.pinRestY - k.pinDropped * GEOM.pinDropDist;

    // 4) Trigger Lever Bar: tilts up around fulcrum when locked, drops front end when unhooked!
    const lockedPivotAngle = k.handleLift * 0.24;
    const unhookDropY = -k.unhooked * 0.24;
    const unhookAngle = -k.unhooked * 0.16;
    triggerBarGroup.position.set(
      GEOM.triggerPivotX,
      GEOM.triggerPivotY + k.handleLift * 0.20 + unhookDropY * 0.25,
      0
    );
    triggerBarGroup.rotation.z = lockedPivotAngle * (1 - k.unhooked) + unhookAngle;

    // 5) Squeeze Handle swings smoothly up/down
    handleGroup.rotation.z = -0.10 + k.handleLift * 0.30;

    // 6) Pooled Fuel in Cutaway Tank
    const liquidSurfaceY = updateTankLiquid(k.tankLevel, clockPhase);

    // 7) Fuel Flow Streams & Velocity-Stretched Teardrop Droplets
    const flowVis = k.valveOpen > 0.04;
    mainFuelMesh.visible = flowVis;
    if (flowVis) {
      const s = lerp(0.35, 1.0, clamp01(k.valveOpen * 1.4));
      mainFuelMesh.scale.set(1, 1, s);
      flowStreams[1].speedScale = lerp(1.2, 3.8, k.valveOpen);
    } else {
      flowStreams[1].speedScale = 0.0;
    }
    // Inlet line slows when valve closes
    flowStreams[0].speedScale = lerp(0.18, 2.0, k.valveOpen);

    // Teardrop droplets from spout tip down to liquid surface (gated to valveOpen or brief shutoff drip!)
    const dripActive = k.valveOpen > 0.05 || (t > 0.0 && t < 0.75) || (t > 53.8 && t < 54.9);
    const fallStartY = GEOM.spoutTip.y - 0.04;
    const fallDist = Math.max(0.18, fallStartY - liquidSurfaceY);
    for (let i = 0; i < droplets.length; i++) {
      const d = droplets[i];
      if (!dripActive || fallDist < 0.20) {
        d.mesh.visible = false;
        continue;
      }
      const u = (clockPhase * 1.35 + d.phaseOffset) % 1.0;
      const y = fallStartY - u * u * fallDist;
      const speed = 0.6 + 2.2 * u;
      // Volume-preserving teardrop stretch along vertical velocity (-Y)
      const sy = 1.0 + speed * 0.32;
      const sxz = 1.0 / Math.sqrt(sy);
      d.mesh.visible = y > liquidSurfaceY + 0.05;
      d.mesh.position.set(GEOM.spoutTip.x + d.xOffset, y, 0.0);
      d.mesh.rotation.set(0, 0, Math.PI); // blunt nose down (-Y), tapered tail up (+Y)
      d.mesh.scale.set(sxz, sy, sxz);
    }

    // 8) Fresh Air Flow inside Sensing Tube (stops dead when 3mm hole is plugged!)
    airFlowMesh.visible = k.airFlowActive > 0.05;
    flowStreams[2].speedScale = k.airFlowActive * 3.0;

    // 9) Vacuum Evacuation Flow (chamber -> Venturi throat during vacuum surge)
    vacPullMesh.visible = k.vacPullActive > 0.05;
    flowStreams[3].speedScale = k.vacPullActive * 4.5;

    // Subtle pulse on 3mm hole bezel when plugged
    const plugPulse = k.holePlugged > 0.5 && t < 44.0 ? 1.0 + 0.18 * Math.sin(t * 14.0) : 1.0;
    holeBezelMesh.scale.setScalar(plugPulse);

    // 10) VFX Force Arrows
    const showVacArrow = t >= 41.6 && t <= 48.2;
    vacArrow.setActive(showVacArrow, ss(41.6, 43.2, t) * (1 - ss(47.4, 48.2, t)), t * 8.0);
    vacArrow.group.position.y = GEOM.diaphragmY + 0.04 + diaYOffset * 0.5;

    const showSlamArrow = t >= 52.8 && t <= 55.0;
    slamArrow.setActive(showSlamArrow, ss(52.8, 53.5, t) * (1 - ss(54.4, 55.0, t)), t * 10.0);

    // 11) Update Dynamic World-Space Anchors (every frame!)
    dynamicAnchors.floor_left.set(GEOM.floorLeftX, GEOM.baseY, 0.45);
    dynamicAnchors.floor_right.set(GEOM.floorRightX, GEOM.baseY, 0.45);
    dynamicAnchors.cutaway_rim.set(GEOM.cutawayRimX, GEOM.cutawayRimY, 0.12);
    dynamicAnchors.spout_tip.set(GEOM.senseHolePos.x, GEOM.senseHolePos.y, 0.08);
    dynamicAnchors.sensing_tube.set(1.56, 0.50, 0.08);
    dynamicAnchors.venturi_throat.set(GEOM.venturiX, GEOM.venturiY, 0.08);
    dynamicAnchors.diaphragm.set(GEOM.colX, GEOM.diaphragmY + diaYOffset, 0.08);
    dynamicAnchors.locking_pin.set(GEOM.colX, lockingPinGroup.position.y, 0.08);
    dynamicAnchors.trigger_handle.set(-0.78, GEOM.handleRestY + k.handleLift * 0.28, 0.08);
    dynamicAnchors.main_valve.set(GEOM.valveX, GEOM.valveSeatY + valveLift, 0.08);

    // 12) Live Gauge Metrics
    metrics.live.vacuumKpa = Number(k.vacuumKpa.toFixed(1));
    metrics.live.fuelLevelPct = Math.round(k.tankLevel * 100);
    metrics.live.valveOpenPct = Math.round(k.valveOpen * 100);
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
    afterCamera,
  };
}
