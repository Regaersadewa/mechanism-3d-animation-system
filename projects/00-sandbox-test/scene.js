// projects/00-sandbox-test/scene.js
// Sandbox mechanism: Cutaway Single-Cylinder Crank-Piston + Hybrid Flow + 4 Character Anchors

function computeTotalClockPhase(masterClock, duration) {
    if (!masterClock || masterClock.length === 0) return duration;
    let phase = 0;
    for (let i = 0; i < masterClock.length - 1; i++) {
        const k0 = masterClock[i];
        const k1 = masterClock[i + 1];
        if (duration <= k0.t) break;
        const segEnd = Math.min(duration, k1.t);
        const dt = segEnd - k0.t;
        const span = Math.max(0.0001, k1.t - k0.t);
        const s1 = k0.speed + (k1.speed - k0.speed) * (dt / span);
        phase += 0.5 * (k0.speed + s1) * dt;
    }
    return Math.max(0.0001, phase);
}

export function createScene({ THREE, blueprint, gears, createCelMaterial }) {
    const root = new THREE.Group();
    const cuttablePairs = [];
    const flowStreams = [];

    const pal = blueprint.palette || {};
    const mats = pal.materials || {};

    // Shared kinematic constants (derived 1:1 between geometry and physics)
    const CRANK_Y = 0.72;
    const CRANK_R = 0.42;
    const ROD_LEN = 1.38;
    const PISTON_H = 0.54;
    const PISTON_R = 0.66;
    const CYL_R_IN = 0.72;
    const CYL_R_OUT = 0.96; // Wall thickness 0.24 >= 0.06
    const CYL_H = 2.15;
    const CYL_CENTER_Y = CRANK_Y + ROD_LEN + 0.16;
    const CYL_TOP_Y = CYL_CENTER_Y + CYL_H * 0.5;
    const BASE_Y = 0.0;

    const totalPhase = computeTotalClockPhase(blueprint.masterClock, blueprint.duration || 10.0);
    const loopCycles = blueprint.ending?.loopPhaseCycles || 4;

    function solvePistonPinY(theta) {
        const cx = Math.sin(theta) * CRANK_R;
        const cy = Math.cos(theta) * CRANK_R;
        const dy = Math.sqrt(Math.max(0.001, ROD_LEN * ROD_LEN - cx * cx));
        return CRANK_Y + cy + dy;
    }

    // --- Materials (real-life matte base + subsystem dye roles) ---
    const mBase = createCelMaterial({
        baseHex: mats.darkSteel || '#545B66',
        targetHex: mats.darkSteel || '#545B66',
        system: 'neutral',
        isCuttable: false
    });
    const mHousingBack = createCelMaterial({
        baseHex: mats.frameAlloy || '#C2C7CE',
        targetHex: pal.control || '#8A97D4',
        system: 'control',
        isCuttable: false
    });
    const mHousingFront = createCelMaterial({
        baseHex: mats.frameAlloy || '#C2C7CE',
        targetHex: pal.control || '#8A97D4',
        system: 'control',
        isCuttable: true
    });
    cuttablePairs.push(mHousingFront);

    const mTopCap = createCelMaterial({
        baseHex: mats.darkSteel || '#545B66',
        targetHex: pal.control || '#8A97D4',
        system: 'control',
        isCuttable: false
    });
    const mPiston = createCelMaterial({
        baseHex: mats.machinedSteel || '#8C949F',
        targetHex: pal.transmission || '#79B09F',
        system: 'transmission',
        isCuttable: false
    });
    const mAccentRing = createCelMaterial({
        baseHex: pal.accent || '#E8472A',
        targetHex: pal.accent || '#E8472A',
        system: 'accent',
        isCuttable: false
    });
    const mGear = createCelMaterial({
        baseHex: mats.brassHardware || '#CCA95C',
        targetHex: pal.transmission || '#79B09F',
        system: 'transmission',
        isCuttable: false
    });
    const mFlow = createCelMaterial({
        baseHex: pal.energy || '#E6B94F',
        targetHex: pal.energy || '#E6B94F',
        system: 'energy',
        isFlow: true,
        flowFreq: 5.0,
        isCuttable: false
    });
    const mDroplet = createCelMaterial({
        baseHex: pal.accent || '#E8472A',
        targetHex: pal.accent || '#E8472A',
        system: 'accent',
        isCuttable: false
    });

    // --- 1. Base Plate (y = 0) ---
    const baseShape = new THREE.Shape();
    baseShape.moveTo(-2.3, -1.1);
    baseShape.lineTo(2.3, -1.1);
    baseShape.lineTo(2.3, 1.1);
    baseShape.lineTo(-2.3, 1.1);
    baseShape.closePath();
    const baseMesh = new THREE.Mesh(
        gears.slab(THREE, baseShape, 0.16, { centerZ: true, rotateX: -Math.PI * 0.5 }),
        mBase.mat
    );
    baseMesh.position.y = 0.08;
    root.add(baseMesh);

    // --- 2. Split Cylinder Housing: -Z Back (solid) + +Z Front (cuttable) ---
    // In gears.arcRing(), rotateX(-pi/2) maps sin(a) -> -z:
    // a in [0, PI] => -Z back wall (isCuttable: false)
    // a in [PI, 2*PI] => +Z camera-facing front wall (isCuttable: true)
    const backWall = new THREE.Mesh(
        gears.arcRing(THREE, CYL_R_IN, CYL_R_OUT, CYL_H, 0, Math.PI, 28),
        mHousingBack.mat
    );
    backWall.position.y = CYL_CENTER_Y;
    root.add(backWall);

    const frontWall = new THREE.Mesh(
        gears.arcRing(THREE, CYL_R_IN, CYL_R_OUT, CYL_H, Math.PI, Math.PI * 2, 28),
        mHousingFront.mat
    );
    frontWall.position.y = CYL_CENTER_Y;
    root.add(frontWall);

    // --- 3. Explodable Top Cap + Spark Plug Stub ---
    const topCapGroup = new THREE.Group();
    const capDisk = new THREE.Mesh(
        gears.cylinderBore(THREE, CYL_R_OUT + 0.08, 0.18, 0.24, 36),
        mTopCap.mat
    );
    topCapGroup.add(capDisk);

    const plugBody = new THREE.Mesh(
        gears.cylinderBore(THREE, 0.16, 0.0, 0.42, 20),
        mAccentRing.mat
    );
    plugBody.position.y = 0.30;
    topCapGroup.add(plugBody);

    const topCapRestY = CYL_TOP_Y + 0.12;
    topCapGroup.position.y = topCapRestY;
    root.add(topCapGroup);

    // --- 4. Crank Involute Gear (z = 18, m = 0.095 -> pitch >= 12px at 1080w) ---
    const crankGear = new THREE.Mesh(
        gears.involute(THREE, 18, 0.095, { thickness: 0.24, rBore: 0.16, spokes: 4, spokeW: 0.14 }),
        mGear.mat
    );
    crankGear.position.set(0, CRANK_Y, -0.22);
    root.add(crankGear);

    // Crank pin
    const crankPin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.46, 18),
        mBase.mat
    );
    crankPin.rotation.x = Math.PI * 0.5;
    root.add(crankPin);

    // --- 5. Connecting Rod (exact 2-circle rounded hull) ---
    const rodShape = gears.hull(THREE, [
        { x: 0, y: 0, r: 0.18 },
        { x: 0, y: ROD_LEN, r: 0.14 }
    ]);
    const rodMesh = new THREE.Mesh(
        gears.slab(THREE, rodShape, 0.16, { centerZ: true }),
        mPiston.mat
    );
    root.add(rodMesh);

    // --- 6. Piston Assembly + Accent Failure Ring ---
    const pistonGroup = new THREE.Group();
    const pistonBody = new THREE.Mesh(
        new THREE.CylinderGeometry(PISTON_R, PISTON_R, PISTON_H, 32),
        mPiston.mat
    );
    pistonGroup.add(pistonBody);

    const accentRing = new THREE.Mesh(
        gears.cylinderBore(THREE, PISTON_R + 0.025, PISTON_R - 0.05, 0.09, 32),
        mAccentRing.mat
    );
    accentRing.position.y = PISTON_H * 0.32;
    pistonGroup.add(accentRing);
    root.add(pistonGroup);

    // --- 7. Hybrid Exhaust Leak Flow Stream (TubeGeometry + Velocity-Aligned Teardrops) ---
    const portY = CYL_CENTER_Y + 0.15;
    const leakCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(CYL_R_IN - 0.05, portY, 0.05),
        new THREE.Vector3(CYL_R_OUT + 0.35, portY + 0.08, 0.12),
        new THREE.Vector3(CYL_R_OUT + 0.95, portY + 0.25, 0.18),
        new THREE.Vector3(CYL_R_OUT + 1.45, portY + 0.48, 0.20)
    ]);
    const leakTube = new THREE.Mesh(new THREE.TubeGeometry(leakCurve, 28, 0.11, 12, false), mFlow.mat);
    root.add(leakTube);
    flowStreams.push({ mesh: leakTube, mat: mFlow.mat, speedScale: 2.2 });

    const dropGeom = gears.teardropGeometry(THREE, 0.075, 0.24, 14);
    const droplets = [];
    const upAxis = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 4; i++) {
        const dm = new THREE.Mesh(dropGeom, mDroplet.mat);
        root.add(dm);
        droplets.push(dm);
    }

    // --- 8. World-Space Dynamic Anchors (required by blueprint.json characters & labels) ---
    const dynamicAnchors = {
        floor_left: new THREE.Vector3(-1.55, 0.16, 0.45),
        floor_right: new THREE.Vector3(1.55, 0.16, 0.45),
        cutaway_rim: new THREE.Vector3(-0.86, CYL_TOP_Y, 0.12),
        piston_crown: new THREE.Vector3(0.0, CYL_CENTER_Y, 0.08)
    };

    const tanVec = new THREE.Vector3();

    function update(t, clockPhase, state) {
        // Exact integer cycle wrap for seamless loop parity at t=0 and t=duration
        const theta = (clockPhase / totalPhase) * (loopCycles * Math.PI * 2);

        // 1. Crank gear & pin
        crankGear.rotation.z = -theta;
        const pinX = Math.sin(theta) * CRANK_R;
        const pinY = CRANK_Y + Math.cos(theta) * CRANK_R;
        crankPin.position.set(pinX, pinY, 0.0);

        // 2. Piston & Connecting Rod exact kinematics
        const wristY = solvePistonPinY(theta);
        pistonGroup.position.set(0, wristY, 0);

        rodMesh.position.set(pinX, pinY, 0);
        const rodAngle = Math.atan2(-pinX, wristY - pinY);
        rodMesh.rotation.z = -rodAngle;

        // 3. Explodable Top Cap
        const exTop = state.explode?.topCap?.offset || [0, 0, 0];
        topCapGroup.position.set(exTop[0], topCapRestY + exTop[1], exTop[2]);

        // 4. Velocity-aligned hybrid droplets along leak curve
        for (let i = 0; i < droplets.length; i++) {
            const u = ((clockPhase * 0.85) + i / droplets.length) % 1.0;
            const p = leakCurve.getPointAt(u);
            leakCurve.getTangentAt(u, tanVec).normalize();
            droplets[i].position.copy(p);
            droplets[i].quaternion.setFromUnitVectors(upAxis, tanVec);
            const scalePop = Math.sin(u * Math.PI);
            droplets[i].scale.set(0.85 + 0.2 * scalePop, 1.0 + 0.35 * scalePop, 0.85 + 0.2 * scalePop);
        }

        // 5. Update Dynamic Anchors for 2D Cutout Rig & 3D SVG Labels
        dynamicAnchors.piston_crown.set(0.0, wristY + PISTON_H * 0.5, 0.08);
        // Keep cutaway_rim anchored cleanly at left lip of the cylinder wall
        dynamicAnchors.cutaway_rim.set(-0.84, CYL_TOP_Y, 0.10);
    }

    return {
        root,
        cuttablePairs,
        flowStreams,
        dynamicAnchors,
        metrics: {
            baseY: BASE_Y,
            cylTopY: CYL_TOP_Y,
            crankY: CRANK_Y
        },
        update
    };
}