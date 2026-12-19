// projects/00-character-pose-test/scene.js
// Full Character Consistency & Pose Calibration Stage (100% deterministic)

export function createScene({ THREE, blueprint, gears, createCelMaterial }) {
    const root = new THREE.Group();
    const cuttablePairs = [];
    const flowStreams = [];

    const pal = blueprint.palette || {};
    const mats = pal.materials || {};

    const BASE_Y = 0.0;
    const LEDGE_TOP_Y = 1.38;
    const PLATFORM_BASE_Y = 1.42;

    const mBase = createCelMaterial({
        baseHex: mats.darkSteel || '#545B66',
        targetHex: mats.darkSteel || '#545B66',
        system: 'neutral',
        isCuttable: false
    });
    const mPlinth = createCelMaterial({
        baseHex: mats.frameAlloy || '#C2C7CE',
        targetHex: pal.control || '#8A97D4',
        system: 'control',
        isCuttable: false
    });
    const mGear = createCelMaterial({
        baseHex: mats.brassHardware || '#CCA95C',
        targetHex: pal.transmission || '#79B09F',
        system: 'transmission',
        isCuttable: false
    });
    const mPiston = createCelMaterial({
        baseHex: mats.machinedSteel || '#8C949F',
        targetHex: pal.transmission || '#79B09F',
        system: 'transmission',
        isCuttable: false
    });
    const mAccent = createCelMaterial({
        baseHex: pal.accent || '#E8472A',
        targetHex: pal.accent || '#E8472A',
        system: 'accent',
        isCuttable: false
    });

    // 1. Wide Base Platform (y = 0 at top surface)
    const baseShape = new THREE.Shape();
    baseShape.moveTo(-2.8, -1.25);
    baseShape.lineTo(2.8, -1.25);
    baseShape.lineTo(2.8, 1.25);
    baseShape.lineTo(-2.8, 1.25);
    baseShape.closePath();
    const baseMesh = new THREE.Mesh(
        gears.slab(THREE, baseShape, 0.18, { centerZ: true, rotateX: -Math.PI * 0.5 }),
        mBase.mat
    );
    baseMesh.position.y = BASE_Y - 0.09;
    root.add(baseMesh);

    // 2. Center Calibration Plinth / Ledge (narrower for generous 9:16 portrait character margins)
    const plinthGeom = new THREE.BoxGeometry(1.16, LEDGE_TOP_Y, 0.68);
    const plinthMesh = new THREE.Mesh(plinthGeom, mPlinth.mat);
    plinthMesh.position.set(0.0, LEDGE_TOP_Y * 0.5, -0.32);
    root.add(plinthMesh);

    // Thin accent trim rail across front top of plinth
    const trimMesh = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.08, 0.08), mAccent.mat);
    trimMesh.position.set(0.0, LEDGE_TOP_Y - 0.04, 0.04);
    root.add(trimMesh);

    // 3. Slowly rotating brass involute gear mounted on plinth face
    const gearGeom = gears.involute(THREE, 14, 0.072, {
        thickness: 0.14,
        rBore: 0.14,
        spokes: 4
    });
    const gearMesh = new THREE.Mesh(gearGeom, mGear.mat);
    gearMesh.position.set(0.0, 0.72, 0.11);
    root.add(gearMesh);

    const hubMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.22, 20), mBase.mat);
    hubMesh.rotation.x = Math.PI * 0.5;
    hubMesh.position.set(0.0, 0.72, 0.13);
    root.add(hubMesh);

    // 4. Reciprocating Piston Ride Platform on top of plinth (retracts smoothly during peeking beat >= 17.6s)
    const rideGroup = new THREE.Group();
    const rodMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.65, 16), mPiston.mat);
    rodMesh.position.y = -0.325;
    rideGroup.add(rodMesh);

    const capMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.12, 24), mPiston.mat);
    capMesh.position.y = -0.06;
    rideGroup.add(capMesh);

    rideGroup.position.set(0.0, PLATFORM_BASE_Y, -0.32);
    root.add(rideGroup);

    // Dynamic world-space anchors updated every frame
    const dynamicAnchors = {
        floor_left: new THREE.Vector3(-1.18, BASE_Y, 0.45),
        floor_center: new THREE.Vector3(0.0, BASE_Y, 0.65),
        floor_right: new THREE.Vector3(1.18, BASE_Y, 0.45),
        ledge_top: new THREE.Vector3(0.0, PLATFORM_BASE_Y, -0.32),
        ledge_peek: new THREE.Vector3(0.0, 0.56, -0.70),
        ride_platform: new THREE.Vector3(0.0, PLATFORM_BASE_Y, -0.32),
        gear_hub: new THREE.Vector3(0.0, 0.72, 0.22)
    };

    function update(t, clockPhase) {
        const theta = clockPhase * 1.1;
        gearMesh.rotation.z = -theta;

        // Retract ride platform neatly inside plinth during peeking beat (t >= 17.4s) so Leo peeking is 100% unobstructed
        const retract = Math.max(0, Math.min(1, (t - 17.3) / 0.35));
        const activeLift = Math.sin(theta * 1.5) * 0.20;
        const rideY = (PLATFORM_BASE_Y + 0.24 + activeLift) * (1 - retract) + (LEDGE_TOP_Y - 0.04) * retract;
        rideGroup.position.y = rideY;

        dynamicAnchors.ride_platform.set(0.0, rideY, -0.32);
        dynamicAnchors.ledge_top.set(0.0, rideY, -0.32);
    }

    return {
        root,
        cuttablePairs,
        flowStreams,
        dynamicAnchors,
        metrics: {
            baseY: BASE_Y,
            ledgeTopY: LEDGE_TOP_Y
        },
        update
    };
}
