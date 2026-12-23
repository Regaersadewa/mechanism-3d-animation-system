// projects/07-elevator-safety-brake/clips.js
// High-craft Three.js PBR Cinematic Industrial Clips (Zero-AI look, real 3D geometry & lighting)
// Rendered via: node scripts/render_clip.mjs --project=07-elevator-safety-brake

export function createClips({ THREE, pbr, metadataOnly = false }) {
  if (metadataOnly || !THREE) {
    return {
      hook_cable_snap: { width: 960, height: 540, fps: 24, duration: 7.0, fileName: 'hook_cable_snap.mp4' },
      proof_rail_lock: { width: 1080, height: 760, fps: 24, duration: 5.5, fileName: 'proof_rail_lock.mp4' }
    };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smoothstep = (e0, e1, x) => {
    const u = clamp((x - e0) / Math.max(1e-5, e1 - e0), 0, 1);
    return u * u * (3 - 2 * u);
  };

  function projectToScreen(vec3, camera, w, h) {
    const v = vec3.clone().project(camera);
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h
    };
  }

  function addHexBolt(parent, mat, x, y, z, r = 0.085, depth = 0.06, rotX = Math.PI * 0.5) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 6), mat);
    head.rotation.x = rotX;
    const washer = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.38, r * 1.38, depth * 0.35, 16), mat);
    washer.rotation.x = rotX;
    washer.position.z = -depth * 0.32;
    g.add(washer, head);
    parent.add(g);
    return g;
  }

  function makeSparkSystem(count, seed) {
    const rand = pbr.seededRand(seed);
    // Razor-thin incandescent metal spark streaks (looks like real high-speed sparks, never thick bars)
    const geom = new THREE.CylinderGeometry(0.004, 0.009, 0.26, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: '#FFB84D',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const group = new THREE.Group();
    const sparks = [];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geom, mat.clone());
      m.visible = false;
      group.add(m);
      sparks.push({
        mesh: m,
        vx: (rand() - 0.5) * 6.8,
        vy: 1.4 + rand() * 5.6,
        vz: (rand() - 0.35) * 4.4,
        t0: rand() * 0.16,
        life: 0.38 + rand() * 0.54,
        len: 0.55 + rand() * 1.25,
        side: rand() > 0.5 ? 1 : -1
      });
    }
    return { group, sparks };
  }

  // =========================================================================
  // CLIP 1: HOOK — Wide Establishing Hoistway Drop Test (Full Elevator Cabin
  //         + Bi-Parting Doors + Live Digital Floor Indicator + Snapping Cables)
  // =========================================================================
  function buildHookCableSnap({ width, height }) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#141920');
    scene.fog = new THREE.FogExp2('#141920', 0.042);

    // Wide establishing angle showing the FULL elevator cabin box inside the hoistway shaft,
    // bi-parting elevator doors, glowing digital floor indicator, AND all 4 traction cables above!
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 90);
    camera.position.set(0.68, 0.45, 9.65);
    camera.lookAt(0, 0.32, -0.35);

    // Industrial Shaft & Warm Cabin Interior Lighting
    const hemi = new THREE.HemisphereLight('#B4CBE4', '#2C2A27', 1.05);
    scene.add(hemi);

    const keySpot = new THREE.SpotLight('#EBF3FF', 42.0, 42, Math.PI * 0.46, 0.56, 1.18);
    keySpot.position.set(1.2, 8.8, 6.2);
    keySpot.target.position.set(0, 0.1, -0.2);
    keySpot.castShadow = true;
    scene.add(keySpot, keySpot.target);

    const rimLight = new THREE.DirectionalLight('#86A9D4', 1.95);
    rimLight.position.set(-5.5, 4.2, 4.5);
    scene.add(rimLight);

    const cabFrontFill = new THREE.PointLight('#D4E4F8', 11.5, 16.0, 1.35);
    cabFrontFill.position.set(1.5, 1.1, 4.4);
    scene.add(cabFrontFill);

    const sparkLight = new THREE.PointLight('#FF9638', 0.0, 16.0, 1.4);
    sparkLight.position.set(0, 2.35, 0.45);
    scene.add(sparkLight);

    const arrestSparkLight = new THREE.PointLight('#FF7828', 0.0, 12.0, 1.4);
    arrestSparkLight.position.set(0, -1.55, 0.65);
    scene.add(arrestSparkLight);

    const strobeLight = new THREE.PointLight('#E83A28', 0.0, 18.0, 1.35);
    strobeLight.position.set(-3.1, 2.9, 1.8);
    scene.add(strobeLight);

    // Procedural PBR Materials
    const concMaps = pbr.createConcreteMaps({ base: '#3B424D', seed: 111 });
    concMaps.map.repeat.set(3, 7);
    concMaps.bumpMap.repeat.set(3, 7);
    const mConcrete = new THREE.MeshStandardMaterial({
      map: concMaps.map,
      bumpMap: concMaps.bumpMap,
      bumpScale: 0.045,
      roughness: 0.90,
      metalness: 0.06
    });

    const steelMaps = pbr.createBrushedMetalMaps({ base: '#8B96A4', streak: '#CFD8E4', dark: '#4B535F', seed: 112 });
    steelMaps.map.repeat.set(1, 6);
    steelMaps.bumpMap.repeat.set(1, 6);
    steelMaps.roughnessMap.repeat.set(1, 6);
    const mSteelRail = new THREE.MeshStandardMaterial({
      map: steelMaps.map,
      bumpMap: steelMaps.bumpMap,
      bumpScale: 0.02,
      roughnessMap: steelMaps.roughnessMap,
      roughness: 0.30,
      metalness: 0.88
    });

    const doorMaps = pbr.createBrushedMetalMaps({ base: '#B5BFC9', streak: '#E6EEF6', dark: '#6E7885', seed: 121 });
    const mDoorSteel = new THREE.MeshStandardMaterial({
      map: doorMaps.map,
      bumpMap: doorMaps.bumpMap,
      bumpScale: 0.014,
      roughnessMap: doorMaps.roughnessMap,
      roughness: 0.28,
      metalness: 0.84
    });

    const cabShellMaps = pbr.createCastIronMaps({ base: '#3A4450', accentBar: '#D8A23C', seed: 122 });
    const mCabShell = new THREE.MeshStandardMaterial({
      map: cabShellMaps.map,
      bumpMap: cabShellMaps.bumpMap,
      bumpScale: 0.025,
      roughness: 0.50,
      metalness: 0.62
    });

    const darkIronMaps = pbr.createCastIronMaps({ base: '#2B313B', accentBar: null, seed: 113 });
    const mDarkIron = new THREE.MeshStandardMaterial({
      map: darkIronMaps.map,
      bumpMap: darkIronMaps.bumpMap,
      bumpScale: 0.03,
      roughness: 0.62,
      metalness: 0.68
    });

    const mBoltSteel = new THREE.MeshStandardMaterial({
      color: '#B8C2D0',
      roughness: 0.26,
      metalness: 0.92
    });

    const ropeMaps = pbr.createWireRopeMaps({ seed: 114 });
    const mWireRope = new THREE.MeshStandardMaterial({
      map: ropeMaps.map,
      bumpMap: ropeMaps.bumpMap,
      bumpScale: 0.05,
      roughness: 0.34,
      metalness: 0.88
    });

    const hazardTex = pbr.createHazardStripeTexture({ label: 'DROP TEST · 4500 KG' });
    const mHazard = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.54,
      metalness: 0.18
    });

    const mFluorescent = new THREE.MeshBasicMaterial({ color: '#E8F2FF' });
    const mCabGlow = new THREE.MeshBasicMaterial({ color: '#FFF0C8' });
    const mDoorSeam = new THREE.MeshBasicMaterial({ color: '#14181E' });

    // Helper: Painted concrete floor-level marker sign on shaft walls (e.g. "42F", "41F"...)
    function makeFloorSignTexture(label) {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 128;
      const cx = cv.getContext('2d');
      cx.fillStyle = '#252B33';
      cx.fillRect(0, 0, 256, 128);
      cx.strokeStyle = '#E6A835';
      cx.lineWidth = 8;
      cx.strokeRect(8, 8, 240, 112);
      cx.fillStyle = '#F2F5F8';
      cx.font = 'bold 68px monospace';
      cx.textAlign = 'center';
      cx.textBaseline = 'middle';
      cx.fillText(label, 128, 68);
      const tx = new THREE.CanvasTexture(cv);
      tx.needsUpdate = true;
      return tx;
    }

    // Dynamic LED Digital Floor Indicator above Elevator Doors (updates live per frame!)
    const ledCanvas = document.createElement('canvas');
    ledCanvas.width = 512;
    ledCanvas.height = 128;
    const ledCtx = ledCanvas.getContext('2d');
    const ledTex = new THREE.CanvasTexture(ledCanvas);

    function drawFloorIndicator(floorNum, mode, blinkOn) {
      ledCtx.fillStyle = '#0D1117';
      ledCtx.fillRect(0, 0, 512, 128);

      // Brushed metal inner bezel frame
      ledCtx.strokeStyle = mode === 'falling' ? '#FF3B28' : mode === 'locked' ? '#2BE68E' : '#F4B838';
      ledCtx.lineWidth = 6;
      ledCtx.strokeRect(6, 6, 500, 116);

      // Subtle LED dot-matrix scanlines
      ledCtx.fillStyle = 'rgba(255,255,255,0.04)';
      for (let y = 12; y < 120; y += 8) {
        ledCtx.fillRect(10, y, 492, 2);
      }

      if (mode === 'normal') {
        ledCtx.fillStyle = '#FFBF3B';
        ledCtx.font = 'bold 74px monospace';
        ledCtx.textAlign = 'left';
        ledCtx.textBaseline = 'middle';
        ledCtx.fillText(`▼ ${String(floorNum).padStart(2, '0')}`, 36, 66);
        ledCtx.fillStyle = '#7CE8A8';
        ledCtx.font = 'bold 30px monospace';
        ledCtx.textAlign = 'right';
        ledCtx.fillText('NORMAL', 474, 66);
      } else if (mode === 'falling') {
        ledCtx.fillStyle = blinkOn ? '#FF3D2E' : '#961E16';
        ledCtx.font = 'bold 74px monospace';
        ledCtx.textAlign = 'left';
        ledCtx.textBaseline = 'middle';
        ledCtx.fillText(`▼ ${String(floorNum).padStart(2, '0')}`, 36, 66);
        ledCtx.fillStyle = blinkOn ? '#FF5244' : '#B82820';
        ledCtx.font = 'bold 30px monospace';
        ledCtx.textAlign = 'right';
        ledCtx.fillText('FREEFALL!', 474, 66);
      } else {
        ledCtx.fillStyle = '#38EB9C';
        ledCtx.font = 'bold 74px monospace';
        ledCtx.textAlign = 'left';
        ledCtx.textBaseline = 'middle';
        ledCtx.fillText(`■ ${String(floorNum).padStart(2, '0')}`, 36, 66);
        ledCtx.fillStyle = blinkOn ? '#4BF7A8' : '#26A86E';
        ledCtx.font = 'bold 28px monospace';
        ledCtx.textAlign = 'right';
        ledCtx.fillText('BRAKE LOCK', 474, 66);
      }
      ledTex.needsUpdate = true;
    }
    drawFloorIndicator(42, 'normal', true);

    const mLedScreen = new THREE.MeshBasicMaterial({ map: ledTex });

    // 1. Wide Concrete Hoistway Shaft Tunnel (back & side walls + repeating floor landings)
    const shaftScrollGroup = new THREE.Group();
    scene.add(shaftScrollGroup);

    const wallBack = new THREE.Mesh(new THREE.BoxGeometry(9.2, 42, 0.35), mConcrete);
    wallBack.position.set(0, 0, -2.55);
    shaftScrollGroup.add(wallBack);

    for (const sx of [-1, 1]) {
      const wallSide = new THREE.Mesh(new THREE.BoxGeometry(0.35, 42, 6.8), mConcrete);
      wallSide.position.set(sx * 4.55, 0, 0.4);
      shaftScrollGroup.add(wallSide);
    }

    const SEG_PITCH = 4.6;
    const scrollRings = [];
    const floorLabels = ['37F', '38F', '39F', '40F', '41F', '42F', '43F', '44F'];
    for (let i = -3; i <= 4; i++) {
      const ring = new THREE.Group();
      ring.position.y = i * SEG_PITCH;

      // Steel floor divider I-beam across back wall
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.32, 0.46), mDarkIron);
      ledge.position.set(0, 0, -2.22);
      ring.add(ledge);

      // Stenciled concrete floor marker sign on right-back hoistway wall
      const signTex = makeFloorSignTexture(floorLabels[(i + 3) % floorLabels.length]);
      const signMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1.18, 0.58),
        new THREE.MeshBasicMaterial({ map: signTex })
      );
      signMesh.position.set(3.25, 1.15, -2.35);
      ring.add(signMesh);

      // Steel rail wall-tie brackets (left & right)
      for (const sx of [-1, 1]) {
        const br = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.20, 0.36), mDarkIron);
        br.position.set(sx * 3.45, 0.08, -0.35);
        ring.add(br);
        addHexBolt(ring, mBoltSteel, sx * 2.95, 0.08, -0.14, 0.06, 0.05);
      }

      // Caged hoistway fluorescent strip fixture on left-back wall
      const lampHousing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.55, 0.18), mDarkIron);
      lampHousing.position.set(-3.35, 1.85, -2.28);
      const lampTube = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.36, 10), mFluorescent);
      lampTube.position.set(-3.35, 1.85, -2.16);
      ring.add(lampHousing, lampTube);

      shaftScrollGroup.add(ring);
      scrollRings.push(ring);
    }

    // 2. Twin Vertical Brushed-Steel T-Guide Rails Flanking the Elevator Cabin
    for (const sx of [-1, 1]) {
      const rg = new THREE.Group();
      rg.position.set(sx * 2.52, 0, -0.25);
      const flange = new THREE.Mesh(new THREE.BoxGeometry(0.16, 36, 0.42), mSteelRail);
      flange.position.x = sx * 0.13;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 36, 0.12), mSteelRail);
      blade.position.x = -sx * 0.04;
      rg.add(flange, blade);
      scene.add(rg);
    }

    // 3. FULL RECOGNIZABLE ELEVATOR CABIN BOX (Doors + Warm Glass Slit + LED Floor Indicator + Crosshead)
    const cabGroup = new THREE.Group();
    cabGroup.position.set(0, -0.42, -0.25);
    scene.add(cabGroup);

    // Main elevator cabin enclosure box (unmistakable silhouette!)
    const cabW = 3.92;
    const cabH = 3.35;
    const cabD = 2.30;
    const cabBody = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabH, cabD), mCabShell);
    cabBody.position.set(0, -0.10, 0);
    cabGroup.add(cabBody);

    // Recessed stainless-steel elevator door frame + transom header
    const doorFrameOuter = new THREE.Mesh(new THREE.BoxGeometry(2.74, 2.58, 0.16), mDarkIron);
    doorFrameOuter.position.set(0, -0.34, cabD * 0.5 + 0.02);
    cabGroup.add(doorFrameOuter);

    // Twin brushed-steel bi-parting elevator doors
    for (const sx of [-1, 1]) {
      const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.38, 0.08), mDoorSteel);
      doorLeaf.position.set(sx * 0.61, -0.40, cabD * 0.5 + 0.08);
      cabGroup.add(doorLeaf);

      // Vertical frosted glass viewing window on each door leaf showing warm lit cabin interior!
      const glassFrame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.24, 0.04), mDarkIron);
      glassFrame.position.set(sx * 0.42, -0.14, cabD * 0.5 + 0.12);
      const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 1.16), mCabGlow);
      glassPane.position.set(sx * 0.42, -0.14, cabD * 0.5 + 0.145);
      cabGroup.add(glassFrame, glassPane);
    }

    // Crisp center door meeting seam
    const centerSeam = new THREE.Mesh(new THREE.BoxGeometry(0.045, 2.40, 0.10), mDoorSeam);
    centerSeam.position.set(0, -0.40, cabD * 0.5 + 0.09);
    cabGroup.add(centerSeam);

    // Threshold sill plate at bottom of elevator doors
    const sillPlate = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.12, 0.24), mSteelRail);
    sillPlate.position.set(0, -1.66, cabD * 0.5 + 0.08);
    cabGroup.add(sillPlate);

    // Illuminated LED Digital Floor Indicator Box mounted prominently above the doors!
    const ledHousing = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.62, 0.16), mDarkIron);
    ledHousing.position.set(0, 1.14, cabD * 0.5 + 0.08);
    const ledFace = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 0.50), mLedScreen);
    ledFace.position.set(0, 1.14, cabD * 0.5 + 0.168);
    cabGroup.add(ledHousing, ledFace);

    // Heavy Steel Crosshead Beam & Hazard Stripe Plate on Cabin Roof
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(4.68, 0.44, 0.60), mDarkIron);
    crossBeam.position.set(0, cabH * 0.5 + 0.14, 0.12);
    const hazardFace = new THREE.Mesh(new THREE.BoxGeometry(4.24, 0.30, 0.04), mHazard);
    hazardFace.position.set(0, cabH * 0.5 + 0.14, 0.44);
    cabGroup.add(crossBeam, hazardFace);

    // Central cable hitch assembly + hex bolts on roof
    const hitchPlate = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.26, 0.54), mSteelRail);
    hitchPlate.position.set(0, cabH * 0.5 + 0.46, 0.12);
    cabGroup.add(hitchPlate);
    for (const bx of [-0.48, 0.48]) {
      addHexBolt(cabGroup, mBoltSteel, bx, cabH * 0.5 + 0.46, 0.41, 0.06, 0.05);
    }

    // Upper & Lower Roller Guide Shoes + Under-Cab Safety Brake Jaws hugging both T-rails!
    for (const sx of [-1, 1]) {
      // Upper guide shoe
      const shoeTop = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.38), mDarkIron);
      shoeTop.position.set(sx * 2.38, cabH * 0.5 + 0.22, 0);
      const wheelTop = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 18), mSteelRail);
      wheelTop.rotation.x = Math.PI * 0.5;
      wheelTop.position.set(sx * 2.30, cabH * 0.5 + 0.38, 0.18);
      cabGroup.add(shoeTop, wheelTop);

      // Lower under-cab safety brake block straddling T-rail (where arrest sparks erupt!)
      const brakeBlock = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.52, 0.52), mDarkIron);
      brakeBlock.position.set(sx * 2.38, -cabH * 0.5 - 0.14, 0);
      cabGroup.add(brakeBlock);
    }

    // 4. Four Dynamic Braided 3D Steel Traction Cables above the Elevator Cabin (Intact -> Violent Whip Snap!)
    const cableOffsets = [-0.30, -0.10, 0.10, 0.30];
    const upperCables = [];
    const lowerCables = [];
    const snapY = 2.68;

    function buildCableMesh(pts, r = 0.048) {
      const curve = new THREE.CatmullRomCurve3(pts);
      return new THREE.TubeGeometry(curve, 24, r, 10, false);
    }

    for (let i = 0; i < cableOffsets.length; i++) {
      const ox = cableOffsets[i];
      const uMesh = new THREE.Mesh(
        buildCableMesh([
          new THREE.Vector3(ox, 8.2, 0.12),
          new THREE.Vector3(ox, 5.4, 0.12),
          new THREE.Vector3(ox, snapY, 0.12)
        ]),
        mWireRope
      );
      const lMesh = new THREE.Mesh(
        buildCableMesh([
          new THREE.Vector3(ox, snapY, 0.12),
          new THREE.Vector3(ox, 2.2, 0.12),
          new THREE.Vector3(ox, 1.78, 0.12)
        ]),
        mWireRope
      );
      scene.add(uMesh, lMesh);
      upperCables.push({ mesh: uMesh, ox, idx: i });
      lowerCables.push({ mesh: lMesh, ox, idx: i });
    }

    // 5. Incandescent 3D Spark Bursts (Upper Cable Snap + Lower Rail Safety Arrest!)
    const snapSparks = makeSparkSystem(95, 701);
    scene.add(snapSparks.group);

    const arrestSparks = makeSparkSystem(84, 705);
    scene.add(arrestSparks.group);

    function update(t, cam, w, h) {
      // Timed tightly to SFX: t=0.00s elevator bell "DING!" -> t=0.28s violent cable SNAP! -> t=1.55s rail arrest!
      const snapT = 0.28;
      const arrestT = 1.55;

      // Vertical hoistway rush (steady ride -> sudden plunge -> abrupt safety arrest!)
      let scrollDist = 0;
      if (t < snapT) {
        scrollDist = t * 1.1;
      } else if (t < arrestT) {
        const dt = t - snapT;
        scrollDist = snapT * 1.1 + 11.4 * Math.pow(dt, 1.78);
      } else {
        const dt = t - arrestT;
        const dropPeak = snapT * 1.1 + 11.4 * Math.pow(arrestT - snapT, 1.78);
        scrollDist = dropPeak + 0.95 * (1.0 - Math.exp(-dt * 6.8));
      }

      // Scroll shaft rings & floor signs UPWARD past the falling elevator cabin
      const totalSpan = scrollRings.length * SEG_PITCH;
      for (let i = 0; i < scrollRings.length; i++) {
        const base = (i - 3) * SEG_PITCH;
        const raw = base + scrollDist;
        const wrapped = ((((raw + totalSpan * 0.5) % totalSpan) + totalSpan) % totalSpan) - totalSpan * 0.5;
        scrollRings[i].position.y = wrapped;
      }
      concMaps.map.offset.y = -scrollDist * 0.12;
      concMaps.bumpMap.offset.y = -scrollDist * 0.12;
      steelMaps.map.offset.y = -scrollDist * 0.20;
      steelMaps.bumpMap.offset.y = -scrollDist * 0.20;

      // Update Live Digital Floor Indicator above elevator doors
      const floorsDropped = Math.min(4, Math.floor(scrollDist / 4.0));
      const curFloor = Math.max(38, 42 - floorsDropped);
      const blinkOn = Math.floor(t * 7.5) % 2 === 0;
      if (t < snapT) {
        drawFloorIndicator(42, 'normal', true);
      } else if (t < arrestT) {
        drawFloorIndicator(curFloor, 'falling', blinkOn);
      } else {
        drawFloorIndicator(38, 'locked', blinkOn);
      }

      // Cabin vertical plunge recoil & subtle tilt on snap/arrest
      let cabDropVis = 0;
      let cabTilt = 0;
      if (t >= snapT && t < arrestT) {
        cabDropVis = 0.52 * smoothstep(snapT, arrestT, t);
        cabTilt = Math.sin((t - snapT) * 14.0) * 0.018;
      } else if (t >= arrestT) {
        const dt = t - arrestT;
        const bounce = Math.sin(dt * 19.0) * Math.exp(-dt * 5.8) * 0.11;
        cabDropVis = 0.52 * Math.exp(-dt * 4.2) + bounce;
        cabTilt = Math.sin(dt * 24.0) * Math.exp(-dt * 6.5) * 0.024;
      }
      cabGroup.position.y = -0.44 - cabDropVis;
      cabGroup.rotation.z = cabTilt;

      // Flicker interior cabin glow slightly during freefall jolt
      const flick = (t >= snapT && t < arrestT) ? (0.78 + 0.22 * Math.sin(t * 54.0)) : 1.0;
      mCabGlow.color.setRGB(1.0 * flick, 0.94 * flick, 0.78 * flick);

      // Dynamic 3D whipping frayed traction cables above cabin roof
      const cabTopY = cabGroup.position.y + cabH * 0.5 + 0.54;
      for (let i = 0; i < cableOffsets.length; i++) {
        const ox = cableOffsets[i];
        const uObj = upperCables[i];
        const lObj = lowerCables[i];

        if (t < snapT) {
          uObj.mesh.geometry.dispose();
          uObj.mesh.geometry = buildCableMesh([
            new THREE.Vector3(ox, 8.2, 0.12),
            new THREE.Vector3(ox, 5.3, 0.12),
            new THREE.Vector3(ox, snapY, 0.12)
          ]);
          lObj.mesh.geometry.dispose();
          lObj.mesh.geometry = buildCableMesh([
            new THREE.Vector3(ox, snapY, 0.12),
            new THREE.Vector3(ox, (snapY + cabTopY) * 0.5, 0.12),
            new THREE.Vector3(ox, cabTopY, 0.12)
          ]);
        } else {
          const dt = t - snapT;
          const recoil = Math.min(3.4, dt * 6.8 + (i % 2) * 0.34);
          const whip = Math.exp(-dt * 1.1) * 0.85;
          const phase = i * 1.7 + dt * 16.0;
          const tipY = Math.max(3.0, snapY + recoil);

          // Upper recoiling steel strand whipping upward
          uObj.mesh.geometry.dispose();
          uObj.mesh.geometry = buildCableMesh([
            new THREE.Vector3(ox, 8.4, 0.12),
            new THREE.Vector3(ox + Math.sin(phase) * whip * 0.55, (8.4 + tipY) * 0.5, 0.12 + Math.cos(phase) * whip * 0.42),
            new THREE.Vector3(ox + Math.sin(phase - 1.3) * whip * 1.25 + (i - 1.5) * 0.18, tipY, 0.12 + Math.cos(phase - 0.9) * whip * 0.85)
          ]);

          // Lower broken stub flopping down onto cabin crosshead
          const stubH = Math.max(0.30, 1.15 - dt * 1.45);
          const flopX = ox + (i - 1.5) * 0.34 * Math.min(1, dt * 2.8) + Math.sin(phase * 0.7) * 0.22 * Math.exp(-dt * 1.6);
          const flopZ = 0.12 + Math.cos(phase * 0.6) * 0.28 * Math.min(1, dt * 2.2);
          lObj.mesh.geometry.dispose();
          lObj.mesh.geometry = buildCableMesh([
            new THREE.Vector3(flopX, cabTopY + stubH, flopZ),
            new THREE.Vector3(ox + (flopX - ox) * 0.45, cabTopY + stubH * 0.55, 0.12 + (flopZ - 0.12) * 0.5),
            new THREE.Vector3(ox, cabTopY, 0.12)
          ]);
        }
      }

      // 3D Spark shower #1: Cable Snap above cabin roof at t = snapT
      const dtSnap = t - snapT;
      const flashInt = dtSnap >= 0 ? Math.exp(-dtSnap * 8.0) : 0;
      sparkLight.intensity = flashInt * 34.0;

      for (const sp of snapSparks.sparks) {
        const dt = dtSnap - sp.t0;
        if (dt > 0 && dt < sp.life) {
          sp.mesh.visible = true;
          const u = dt / sp.life;
          const px = sp.vx * dt;
          const py = snapY + sp.vy * dt - 5.1 * dt * dt;
          const pz = 0.22 + sp.vz * dt;
          sp.mesh.position.set(px, py, pz);
          const vyCur = sp.vy - 10.2 * dt;
          sp.mesh.lookAt(px + sp.vx, py + vyCur, pz + sp.vz);
          sp.mesh.rotateX(Math.PI * 0.5);
          sp.mesh.scale.set(1.1 - u * 0.5, sp.len * (1.25 - u * 0.75), 1.1 - u * 0.5);
          sp.mesh.material.opacity = clamp(1.0 - u * u, 0, 1);
          sp.mesh.material.color.setRGB(1.0, 0.86 - u * 0.48, 0.42 - u * 0.36);
        } else {
          sp.mesh.visible = false;
        }
      }

      // 3D Spark shower #2: Twin Rail Safety Arrest sparks erupting from under cabin at t = arrestT!
      const dtArrest = t - arrestT;
      const arrestFlash = dtArrest >= 0 ? Math.exp(-dtArrest * 6.5) : 0;
      arrestSparkLight.intensity = arrestFlash * 24.0;
      const brakeY = cabGroup.position.y - cabH * 0.5 - 0.10;

      for (const sp of arrestSparks.sparks) {
        const dt = dtArrest - sp.t0 * 1.4;
        if (dt > 0 && dt < sp.life) {
          sp.mesh.visible = true;
          const u = dt / sp.life;
          const baseX = sp.side * 2.46;
          const px = baseX + sp.side * Math.abs(sp.vx) * 0.65 * dt;
          const py = brakeY + Math.abs(sp.vy) * 0.95 * dt - 4.8 * dt * dt;
          const pz = 0.20 + Math.abs(sp.vz) * 0.65 * dt;
          sp.mesh.position.set(px, py, pz);
          const vyCur = Math.abs(sp.vy) * 0.95 - 9.6 * dt;
          sp.mesh.lookAt(px + sp.side * Math.abs(sp.vx) * 0.65, py + vyCur, pz + Math.abs(sp.vz) * 0.65);
          sp.mesh.rotateX(Math.PI * 0.5);
          sp.mesh.scale.set(1.0 - u * 0.45, sp.len * (1.15 - u * 0.65), 1.0 - u * 0.45);
          sp.mesh.material.opacity = clamp(1.0 - u * u, 0, 1);
          sp.mesh.material.color.setRGB(1.0, 0.80 - u * 0.45, 0.35 - u * 0.30);
        } else {
          sp.mesh.visible = false;
        }
      }

      // Red emergency hoistway strobe after arrest
      const strobe = t >= arrestT ? (0.4 + 0.6 * (0.5 + 0.5 * Math.sin((t - arrestT) * 7.2))) : 0;
      strobeLight.intensity = strobe * 12.0;

      // Handheld wide establishing camera + sharp snap & arrest recoil
      const shakeSnap = dtSnap >= 0 ? Math.exp(-dtSnap * 6.8) * 0.28 : 0;
      const shakeStop = dtArrest >= 0 ? Math.exp(-dtArrest * 5.6) * 0.24 : 0;
      const swayX = Math.sin(t * 1.6) * 0.055 + Math.sin(t * 58.0) * (shakeSnap + shakeStop);
      const swayY = Math.cos(t * 1.25) * 0.04 + Math.cos(t * 67.0) * (shakeSnap * 0.85 + shakeStop * 1.3);

      cam.position.set(0.68 + swayX, 0.45 + swayY, 9.65 - smoothstep(snapT, arrestT, t) * 0.48);
      cam.lookAt(swayX * 0.25, 0.24 + swayY * 0.3, -0.35);
      cam.updateMatrixWorld(true);

      const flarePos = projectToScreen(new THREE.Vector3(0, snapY, 0.18), cam, w, h);
      return {
        flare: flashInt > 0.02 ? { x: flarePos.x, y: flarePos.y, radius: 380, intensity: flashInt * 0.95 } : null,
        strobe: strobe * 0.75
      };
    }

    return { scene, camera, update };
  }

  // =========================================================================
  // CLIP 2: PROOF — High-Speed Rail Clamp Drop-Test Close-Up (1080x760)
  // =========================================================================
  function buildProofRailLock({ width, height }) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#161B22');
    scene.fog = new THREE.FogExp2('#161B22', 0.055);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 60);
    camera.position.set(1.38, 0.38, 4.45);
    camera.lookAt(0.0, -0.04, 0.0);

    // Industrial Test-Rig 3-Point Lighting
    const hemi = new THREE.HemisphereLight('#B4CCE8', '#2A2824', 0.96);
    scene.add(hemi);

    const keyDir = new THREE.DirectionalLight('#EFF6FF', 2.85);
    keyDir.position.set(3.8, 5.2, 5.2);
    scene.add(keyDir);

    const railSpecLight = new THREE.DirectionalLight('#D6E8FA', 1.85);
    railSpecLight.position.set(-2.2, 3.4, 4.8);
    scene.add(railSpecLight);

    const rimCool = new THREE.DirectionalLight('#6A94C4', 1.55);
    rimCool.position.set(-4.5, 2.0, -2.5);
    scene.add(rimCool);

    const heatLight = new THREE.PointLight('#FF7A28', 0.0, 7.5, 1.6);
    heatLight.position.set(0, -0.1, 0.65);
    scene.add(heatLight);

    const ledLight = new THREE.PointLight('#38E89A', 0.0, 2.4, 1.8);
    ledLight.position.set(1.04, 0.04, 0.56);
    scene.add(ledLight);

    // Procedural PBR Materials
    const railMaps = pbr.createBrushedMetalMaps({ base: '#96A1AE', streak: '#DCE5F0', dark: '#505966', seed: 211 });
    railMaps.map.repeat.set(1, 6);
    railMaps.bumpMap.repeat.set(1, 6);
    railMaps.roughnessMap.repeat.set(1, 6);
    const mRail = new THREE.MeshStandardMaterial({
      map: railMaps.map,
      bumpMap: railMaps.bumpMap,
      bumpScale: 0.025,
      roughnessMap: railMaps.roughnessMap,
      roughness: 0.24,
      metalness: 0.92
    });

    const castMaps = pbr.createCastIronMaps({
      base: '#36404B',
      stencil: 'OTIS-7B  4500 KG',
      accentBar: '#4E8276',
      seed: 212
    });
    const mCastHousing = new THREE.MeshStandardMaterial({
      map: castMaps.map,
      bumpMap: castMaps.bumpMap,
      bumpScale: 0.04,
      roughness: 0.58,
      metalness: 0.56
    });

    const mMachinedPocket = new THREE.MeshStandardMaterial({
      color: '#5A6470',
      roughness: 0.34,
      metalness: 0.84
    });

    const mBolt = new THREE.MeshStandardMaterial({
      color: '#BCC5D1',
      roughness: 0.24,
      metalness: 0.94
    });

    const knurlMaps = pbr.createKnurledMetalMaps({ base: '#B59666', hi: '#E4CD9E', dark: '#54432C' });
    const mWedge = new THREE.MeshStandardMaterial({
      map: knurlMaps.map,
      bumpMap: knurlMaps.bumpMap,
      bumpScale: 0.055,
      roughness: 0.34,
      metalness: 0.85
    });

    const mHeatStrip = new THREE.MeshBasicMaterial({
      color: '#FF7B26',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const mStatusLed = new THREE.MeshStandardMaterial({
      color: '#2A3632',
      emissive: '#1EDB86',
      emissiveIntensity: 0.0,
      roughness: 0.25,
      metalness: 0.2
    });

    // 1. Background Steel Test-Tower Structure (Scrolling past vertically!)
    const towerScrollGroup = new THREE.Group();
    scene.add(towerScrollGroup);

    const TOWER_PITCH = 2.4;
    const towerBeams = [];
    for (let i = -3; i <= 4; i++) {
      const g = new THREE.Group();
      g.position.y = i * TOWER_PITCH;
      const cross = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.32, 0.38), mMachinedPocket);
      cross.position.set(0, 0, -1.95);
      // Rail joint splice plate & mounting bracket rushing past on the T-rail!
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.36, 0.14), mMachinedPocket);
      clip.position.set(0, 0, -0.44);
      addHexBolt(g, mBolt, -0.32, 0, -0.34, 0.055, 0.045);
      addHexBolt(g, mBolt, 0.32, 0, -0.34, 0.055, 0.045);
      g.add(cross, clip);
      towerScrollGroup.add(g);
      towerBeams.push(g);
    }

    // 2. Central Vertical Brushed-Steel T-Guide Rail
    const railGroup = new THREE.Group();
    scene.add(railGroup);
    const railBackFlange = new THREE.Mesh(new THREE.BoxGeometry(0.72, 16.0, 0.16), mRail);
    railBackFlange.position.set(0, 0, -0.30);
    const railBlade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 16.0, 0.42), mRail);
    railBlade.position.set(0, 0, -0.02);
    railGroup.add(railBackFlange, railBlade);

    // Glowing friction heat strips along left & right rail contact surfaces
    const heatStrips = [];
    for (const sx of [-1, 1]) {
      const hs = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.92, 0.46), mHeatStrip);
      hs.position.set(sx * 0.168, -0.05, 0.02);
      scene.add(hs);
      heatStrips.push(hs);
    }

    // 3. Heavy Cast-Iron Safety Gear Housing Flanking the Rail (3D Angled Pocket!)
    const rigGroup = new THREE.Group();
    scene.add(rigGroup);

    // Back tie bridge connecting left & right blocks behind rail
    const backBridge = new THREE.Mesh(new THREE.BoxGeometry(3.18, 1.88, 0.24), mCastHousing);
    backBridge.position.set(0, 0.02, -0.58);
    rigGroup.add(backBridge);

    // Left & right tapered cast-iron jaw blocks with real beveled pockets
    for (const sx of [-1, 1]) {
      const sideBlock = new THREE.Mesh(new THREE.BoxGeometry(1.04, 1.86, 0.92), mCastHousing);
      sideBlock.position.set(sx * 1.06, 0.02, -0.02);
      rigGroup.add(sideBlock);

      // Machined sloped guide ramp inside pocket (14 deg wedge incline)
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.56, 0.62), mMachinedPocket);
      ramp.position.set(sx * 0.52, 0.0, 0.04);
      ramp.rotation.z = sx * 0.16;
      rigGroup.add(ramp);

      // Heavy mounting hex bolts with washers on front face
      for (const bx of [0.76, 1.32]) {
        for (const by of [0.56, -0.56]) {
          addHexBolt(rigGroup, mBolt, sx * bx, by, 0.46, 0.088, 0.075);
        }
      }
    }

    // Lower actuation cross-yoke bar & vertical steel lift rods
    const yokeBar = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.18, 0.24), mMachinedPocket);
    yokeBar.position.set(0, -1.24, 0.16);
    rigGroup.add(yokeBar);

    const liftRods = [];
    for (const sx of [-1, 1]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.85, 14), mBolt);
      rod.position.set(sx * 0.34, -0.88, 0.16);
      rigGroup.add(rod);
      liftRods.push(rod);
    }

    // Industrial LOCKED indicator lamp bezel centered cleanly between top & bottom right bolts
    const ledBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.08, 18), mMachinedPocket);
    ledBezel.rotation.x = Math.PI * 0.5;
    ledBezel.position.set(1.04, 0.04, 0.46);
    const ledLens = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), mStatusLed);
    ledLens.position.set(1.04, 0.04, 0.50);
    rigGroup.add(ledBezel, ledLens);

    // 4. Hardened Knurled 3D Tapered Steel Wedges (Drive UP & PINCH T-Rail!)
    const wedges = [];
    for (const sx of [-1, 1]) {
      const sh = new THREE.Shape();
      if (sx < 0) {
        sh.moveTo(-0.34, -0.46);
        sh.lineTo(0.0, -0.46);
        sh.lineTo(0.0, 0.46);
        sh.lineTo(-0.18, 0.46);
        sh.closePath();
      } else {
        sh.moveTo(0.0, -0.46);
        sh.lineTo(0.34, -0.46);
        sh.lineTo(0.18, 0.46);
        sh.lineTo(0.0, 0.46);
        sh.closePath();
      }
      const geom = new THREE.ExtrudeGeometry(sh, {
        depth: 0.48,
        bevelEnabled: true,
        bevelThickness: 0.022,
        bevelSize: 0.018,
        bevelSegments: 2
      });
      geom.translate(0, 0, -0.24);
      const mesh = new THREE.Mesh(geom, mWedge);
      rigGroup.add(mesh);
      wedges.push({ mesh, sx });
    }

    // 5. Friction Spark Spray System (sprays upward from left & right rail clamp seams!)
    const sparkSys = makeSparkSystem(115, 702);
    // Spread sparks across braking window (0.82s -> 2.45s)
    const sRand = pbr.seededRand(703);
    for (const sp of sparkSys.sparks) {
      sp.t0 = 0.80 + sRand() * 1.55;
      sp.vx = sp.side * (0.9 + sRand() * 3.1);
      sp.vy = 2.4 + sRand() * 4.8;
      sp.vz = 0.4 + sRand() * 2.6;
      sp.life = 0.30 + sRand() * 0.36;
    }
    scene.add(sparkSys.group);

    function update(t, cam, w, h) {
      const contactT = 0.80;
      const stopT = 2.65;

      // Rail velocity profile: blazing fast -> intense frictional braking -> DEAD LOCK!
      let scroll = 0;
      if (t < contactT) {
        scroll = t * 14.5;
      } else if (t < stopT) {
        const u = (t - contactT) / (stopT - contactT);
        const ease = 1.0 - Math.pow(1.0 - u, 2.5);
        scroll = contactT * 14.5 + 10.6 * ease;
      } else {
        scroll = contactT * 14.5 + 10.6;
      }

      // Scroll T-rail machined texture & background tower beams smoothly UPWARD relative to falling cab
      railMaps.map.offset.y = -scroll * 0.34;
      railMaps.bumpMap.offset.y = -scroll * 0.34;
      railMaps.roughnessMap.offset.y = -scroll * 0.34;

      const totalSpan = towerBeams.length * TOWER_PITCH;
      for (let i = 0; i < towerBeams.length; i++) {
        const base = (i - 3) * TOWER_PITCH;
        const raw = base + scroll;
        const wrapped = ((((raw + totalSpan * 0.5) % totalSpan) + totalSpan) % totalSpan) - totalSpan * 0.5;
        towerBeams[i].position.y = wrapped;
      }

      // Wedge drive upward along angled ramp & clamp flush onto T-rail blade (x = +/- 0.16)
      const wedgeU = smoothstep(0.32, 0.98, t);
      const wedgeY = -0.62 + 0.64 * wedgeU;
      const gap = 0.18 * (1.0 - wedgeU);
      for (const wd of wedges) {
        wd.mesh.position.set(wd.sx * (0.162 + gap), wedgeY, 0.04);
      }
      yokeBar.position.y = -1.26 + 0.48 * wedgeU;
      for (const r of liftRods) {
        r.position.y = -0.92 + 0.48 * wedgeU;
      }

      // Friction heat glow along clamp contact faces
      let heat = 0;
      if (t >= contactT) {
        const rampIn = smoothstep(contactT, contactT + 0.35, t);
        const coolOff = Math.exp(-Math.max(0, t - 1.75) * 0.95);
        heat = rampIn * coolOff;
      }
      mHeatStrip.opacity = heat * 0.88;
      heatLight.intensity = heat * 16.0;
      for (const hs of heatStrips) {
        hs.position.y = wedgeY + 0.02;
      }

      // Spraying incandescent 3D sparks from wedge-rail friction seam
      for (const sp of sparkSys.sparks) {
        const dt = t - sp.t0;
        if (dt > 0 && dt < sp.life) {
          sp.mesh.visible = true;
          const u = dt / sp.life;
          const px = sp.side * 0.18 + sp.vx * dt;
          const py = wedgeY + 0.32 + sp.vy * dt - 5.2 * dt * dt;
          const pz = 0.22 + sp.vz * dt;
          sp.mesh.position.set(px, py, pz);
          const vyCur = sp.vy - 10.4 * dt;
          sp.mesh.lookAt(px + sp.vx, py + vyCur, pz + sp.vz);
          sp.mesh.rotateX(Math.PI * 0.5);
          sp.mesh.scale.set(0.95 - u * 0.45, sp.len * (1.2 - u * 0.7), 0.95 - u * 0.45);
          sp.mesh.material.opacity = clamp(1.0 - u * u, 0, 1);
          sp.mesh.material.color.setRGB(1.0, 0.82 - u * 0.45, 0.36 - u * 0.32);
        } else {
          sp.mesh.visible = false;
        }
      }

      // Emerald LOCKED indicator lamp lights up cleanly once cab halts dead
      const lockedU = smoothstep(stopT - 0.15, stopT + 0.25, t);
      mStatusLed.emissiveIntensity = lockedU * 3.8;
      ledLight.intensity = lockedU * 2.4;

      // High-frequency mechanical braking shudder + subtle camera push-in
      const vibEnv = t >= contactT && t <= stopT + 0.35
        ? Math.exp(-Math.max(0, t - contactT) * 2.1) * (1.0 - smoothstep(stopT - 0.1, stopT + 0.25, t))
        : 0;
      const vx = Math.sin(t * 118.0) * 0.055 * vibEnv;
      const vy = Math.cos(t * 142.0) * 0.042 * vibEnv;
      const pushZ = 4.45 - smoothstep(0.4, 2.8, t) * 0.32;

      cam.position.set(1.36 + vx, 0.36 + vy, pushZ);
      cam.lookAt(vx * 0.3, -0.02 + vy * 0.3, 0.0);
      cam.updateMatrixWorld(true);

      const flarePos = projectToScreen(new THREE.Vector3(0, wedgeY + 0.15, 0.25), cam, w, h);
      return {
        flare: heat > 0.05 ? { x: flarePos.x, y: flarePos.y, radius: 280, intensity: heat * 0.65 } : null
      };
    }

    return { scene, camera, update };
  }

  return {
    hook_cable_snap: {
      width: 960,
      height: 540,
      fps: 24,
      duration: 7.0,
      exposure: 1.18,
      fileName: 'hook_cable_snap.mp4',
      build: buildHookCableSnap
    },
    proof_rail_lock: {
      width: 1080,
      height: 760,
      fps: 24,
      duration: 5.5,
      exposure: 1.16,
      fileName: 'proof_rail_lock.mp4',
      build: buildProofRailLock
    }
  };
}
