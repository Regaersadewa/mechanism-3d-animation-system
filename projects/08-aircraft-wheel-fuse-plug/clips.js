// projects/08-aircraft-wheel-fuse-plug/clips.js
// High-craft Three.js PBR Cinematic Aviation Clips (Zero-AI look, real 3D geometry & lighting)
// Rendered via: npm run render-clip -- --project=08-aircraft-wheel-fuse-plug

export function createClips({ THREE, pbr, metadataOnly = false }) {
  if (metadataOnly || !THREE) {
    return {
      hook_rto_brake: {
        width: 944,
        height: 540,
        fps: 24,
        duration: 4.5,
        fileName: 'hook_rto_brake.mp4'
      },
      proof_thermal_soak: {
        width: 1080,
        height: 740,
        fps: 24,
        duration: 6.2,
        fileName: 'proof_thermal_soak.mp4'
      }
    };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, u) => a + (b - a) * u;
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

  function makeSparkSystem(count, seed) {
    const rand = pbr.seededRand(seed);
    const geom = new THREE.CylinderGeometry(0.005, 0.011, 0.34, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: '#FFB952',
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
        vx: -(4.5 + rand() * 8.5),
        vy: 0.6 + rand() * 3.2,
        vz: (rand() - 0.5) * 2.4,
        phase: rand(),
        len: 0.65 + rand() * 1.45,
        yOff: (rand() - 0.5) * 0.38
      });
    }
    return { group, sparks };
  }

  function makeMistPlume(count, seed) {
    const rand = pbr.seededRand(seed);
    const geom = new THREE.ConeGeometry(0.06, 0.34, 10);
    geom.rotateX(Math.PI * 0.5);
    const mat = new THREE.MeshStandardMaterial({
      color: '#DCE9F6',
      roughness: 0.92,
      metalness: 0.0,
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    });
    const group = new THREE.Group();
    const puffs = [];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geom, mat.clone());
      m.visible = false;
      group.add(m);
      puffs.push({
        mesh: m,
        phase: i / count,
        spreadX: (rand() - 0.5) * 0.55,
        spreadY: (rand() - 0.5) * 0.45,
        speed: 1.5 + rand() * 1.1,
        scale0: 0.45 + rand() * 0.55
      });
    }
    return { group, puffs };
  }

  function buildAircraftWheelUnit(mats) {
    const wheel = new THREE.Group();

    // Tire outer torus-like cylinder + rounded shoulders (axle along Z)
    const tirePts = [
      new THREE.Vector2(0.76, -0.44),
      new THREE.Vector2(1.14, -0.52),
      new THREE.Vector2(1.36, -0.46),
      new THREE.Vector2(1.44, -0.34),
      new THREE.Vector2(1.44, 0.34),
      new THREE.Vector2(1.36, 0.46),
      new THREE.Vector2(1.14, 0.52),
      new THREE.Vector2(0.76, 0.44),
      new THREE.Vector2(0.76, -0.44)
    ];
    const tireGeom = new THREE.LatheGeometry(tirePts, 48);
    tireGeom.rotateX(Math.PI * 0.5);
    const tireMesh = new THREE.Mesh(tireGeom, mats.rubber);
    wheel.add(tireMesh);

    // Circumferential tread grooves (5 aircraft tire ribs)
    for (const tz of [-0.26, -0.13, 0, 0.13, 0.26]) {
      const rib = new THREE.Mesh(
        new THREE.CylinderGeometry(1.452, 1.452, 0.068, 48, 1, true),
        mats.rubberTread
      );
      rib.rotation.x = Math.PI * 0.5;
      rib.position.z = tz;
      wheel.add(rib);
    }

    // Forged aluminum rim flange & ventilated hub bowl
    const rimOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.84, 0.84, 0.90, 40),
      mats.aluminum
    );
    rimOuter.rotation.x = Math.PI * 0.5;
    wheel.add(rimOuter);

    const hubRecess = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.64, 0.94, 36),
      mats.darkSteel
    );
    hubRecess.rotation.x = Math.PI * 0.5;
    wheel.add(hubRecess);

    // Glowing Carbon Brake Stack inside the hub cavity
    const brakeGlowDiscs = [];
    for (let i = 0; i < 4; i++) {
      const bm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56, 0.56, 0.075, 32),
        mats.brakeHot.clone()
      );
      bm.rotation.x = Math.PI * 0.5;
      bm.position.z = -0.22 + i * 0.17;
      wheel.add(bm);
      brakeGlowDiscs.push(bm);
    }

    // Axle center nut & cap
    const axleCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 1.02, 8),
      mats.chrome
    );
    axleCap.rotation.x = Math.PI * 0.5;
    wheel.add(axleCap);

    // 10 Rim tie-bolts around wheel perimeter
    const boltGeom = new THREE.CylinderGeometry(0.036, 0.036, 0.08, 6);
    boltGeom.rotateX(Math.PI * 0.5);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const b = new THREE.Mesh(boltGeom, mats.chrome);
      b.position.set(Math.cos(a) * 0.74, Math.sin(a) * 0.74, 0.46);
      wheel.add(b);
    }

    // Visible Brass Thermal Fuse Plug Boss at upper-right of rim
    const plugBoss = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.072, 0.14, 6),
      mats.brass
    );
    plugBoss.position.set(Math.cos(0.95) * 0.69, Math.sin(0.95) * 0.69, 0.45);
    plugBoss.rotation.x = Math.PI * 0.5;
    wheel.add(plugBoss);

    return { wheel, tireMesh, brakeGlowDiscs, plugBoss };
  }

  function makeSharedMats() {
    const brushed = pbr.createBrushedMetalMaps({
      base: '#B8C1CC',
      streak: '#D2DAE4',
      dark: '#6D7682',
      seed: 108,
      vertical: false
    });
    const concrete = pbr.createConcreteMaps({ base: '#343942', seed: 208 });
    concrete.map.repeat.set(6, 4);
    concrete.bumpMap.repeat.set(6, 4);
    concrete.map.wrapS = concrete.map.wrapT = THREE.RepeatWrapping;
    concrete.bumpMap.wrapS = concrete.bumpMap.wrapT = THREE.RepeatWrapping;

    const knurl = pbr.createKnurledMetalMaps({ base: '#2D323A', hi: '#414752', dark: '#1E2228' });
    knurl.map.repeat.set(8, 2);
    knurl.bumpMap.repeat.set(8, 2);
    knurl.map.wrapS = knurl.map.wrapT = THREE.RepeatWrapping;
    knurl.bumpMap.wrapS = knurl.bumpMap.wrapT = THREE.RepeatWrapping;

    return {
      tarmac: new THREE.MeshStandardMaterial({
        map: concrete.map,
        bumpMap: concrete.bumpMap,
        bumpScale: 0.035,
        roughness: 0.86,
        metalness: 0.06
      }),
      rubber: new THREE.MeshStandardMaterial({
        color: '#2B3038',
        bumpMap: knurl.bumpMap,
        bumpScale: 0.018,
        roughness: 0.82,
        metalness: 0.04
      }),
      rubberTread: new THREE.MeshStandardMaterial({
        color: '#23282F',
        roughness: 0.88,
        metalness: 0.02
      }),
      aluminum: new THREE.MeshStandardMaterial({
        map: brushed.map,
        bumpMap: brushed.bumpMap,
        roughnessMap: brushed.roughnessMap,
        roughness: 0.34,
        metalness: 0.84
      }),
      chrome: new THREE.MeshStandardMaterial({
        color: '#D6DDE6',
        roughness: 0.18,
        metalness: 0.94
      }),
      darkSteel: new THREE.MeshStandardMaterial({
        color: '#313742',
        roughness: 0.55,
        metalness: 0.72
      }),
      strutWhite: new THREE.MeshStandardMaterial({
        color: '#D4D9DF',
        roughness: 0.42,
        metalness: 0.28
      }),
      brass: new THREE.MeshStandardMaterial({
        color: '#D8B15B',
        roughness: 0.28,
        metalness: 0.88
      }),
      brakeHot: new THREE.MeshStandardMaterial({
        color: '#3A3E46',
        emissive: new THREE.Color('#FF4B12'),
        emissiveIntensity: 0.0,
        roughness: 0.62,
        metalness: 0.45
      })
    };
  }

  // =========================================================================
  // CLIP 1: HOOK — Wide Establishing Rejected Takeoff (RTO) Runway Braking
  // Full Main Landing Gear Bogie (Twin Wheels + Oleo Strut + Fuselage Belly +
  // Runway Lights + Glowing Carbon Brakes + Sparks + Fuse Plug Deflation)
  // =========================================================================
  function buildHookRtoBrake({ width, height }) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#131924');
    scene.fog = new THREE.FogExp2('#131924', 0.036);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(1.65, 1.85, 7.6);
    camera.lookAt(0.15, 1.55, 0.0);

    // Dusk/Night Airport Runway Lighting
    scene.add(new THREE.HemisphereLight('#8CA9D4', '#22262E', 0.88));
    const keyLight = new THREE.SpotLight('#EEF4FF', 55, 40, Math.PI * 0.42, 0.5, 1.15);
    keyLight.position.set(6.5, 9.0, 8.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#7EB0E8', 1.35);
    rimLight.position.set(-7, 5, -5);
    scene.add(rimLight);

    // Dynamic fiery brake glow point light inside the front wheel hub!
    const brakeGlowLight = new THREE.PointLight('#FF5514', 0.0, 9.5, 1.5);
    brakeGlowLight.position.set(0.0, 1.44, 1.65);
    scene.add(brakeGlowLight);

    const mats = makeSharedMats();

    // Runway Tarmac Ground Plane
    const runway = new THREE.Mesh(new THREE.PlaneGeometry(70, 32), mats.tarmac);
    runway.rotation.x = -Math.PI * 0.5;
    scene.add(runway);

    // Scrolling Runway Centerline Dashes & Amber Edge Lights
    const runwayDashes = [];
    const dashMat = new THREE.MeshStandardMaterial({ color: '#E8E6DF', roughness: 0.78 });
    for (let i = 0; i < 8; i++) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.02, 0.28), dashMat);
      dash.position.set(-14 + i * 5.6, 0.01, 2.35);
      scene.add(dash);
      runwayDashes.push(dash);
    }

    const edgeLightMat = new THREE.MeshBasicMaterial({ color: '#FFBE55' });
    const edgeLights = [];
    for (let i = 0; i < 9; i++) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), edgeLightMat);
      lamp.position.set(-16 + i * 4.8, 0.22, -4.8);
      scene.add(lamp);
      edgeLights.push(lamp);
    }

    // Main Landing Gear Assembly (Oleo Shock Strut + Torque Links + Fuselage Belly Overhang)
    const gearRig = new THREE.Group();
    scene.add(gearRig);

    // Fuselage underside wing-root fairing overhang at top of frame for instant airplane context
    const belly = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 3.6, 12.0, 32, 1, false, Math.PI * 0.85, Math.PI * 0.35),
      mats.strutWhite
    );
    belly.rotation.z = Math.PI * 0.5;
    belly.position.set(0.2, 7.25, -0.3);
    gearRig.add(belly);

    // Wheel-well dark bay door hint
    const bayDoor = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 2.6), mats.darkSteel);
    bayDoor.position.set(-0.4, 3.92, -0.4);
    gearRig.add(bayDoor);

    // Main vertical oleo shock strut (white upper cylinder + chrome inner piston)
    const upperStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.25, 24), mats.strutWhite);
    upperStrut.position.set(0, 3.05, 0);
    gearRig.add(upperStrut);

    const chromePiston = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 1.35, 24), mats.chrome);
    chromePiston.position.set(0, 1.95, 0);
    gearRig.add(chromePiston);

    // Drag brace diagonal strut
    const dragBrace = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.65, 16), mats.strutWhite);
    dragBrace.position.set(-0.85, 2.85, -0.15);
    dragBrace.rotation.z = -0.58;
    gearRig.add(dragBrace);

    // Torque scissor links
    const scissor1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.65, 0.12), mats.strutWhite);
    scissor1.position.set(0.32, 2.38, 0.12);
    scissor1.rotation.z = 0.52;
    gearRig.add(scissor1);
    const scissor2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.65, 0.12), mats.strutWhite);
    scissor2.position.set(0.32, 1.92, 0.12);
    scissor2.rotation.z = -0.52;
    gearRig.add(scissor2);

    // Twin Main Axle Beam
    const axleBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3.2, 24), mats.darkSteel);
    axleBeam.rotation.x = Math.PI * 0.5;
    axleBeam.position.set(0, 1.44, 0);
    gearRig.add(axleBeam);

    // Front Wheel (Hero foreground) & Rear Paired Wheel (depth silhouette!)
    const frontWheel = buildAircraftWheelUnit(mats);
    frontWheel.wheel.position.set(0, 1.44, 1.05);
    gearRig.add(frontWheel.wheel);

    const rearWheel = buildAircraftWheelUnit(mats);
    rearWheel.wheel.position.set(0, 1.44, -1.05);
    gearRig.add(rearWheel.wheel);

    // Sparks streaking from the overheating carbon brakes during max RTO braking
    const sparkSys = makeSparkSystem(36, 801);
    sparkSys.group.position.set(-0.1, 1.25, 1.38);
    scene.add(sparkSys.group);

    // Nitrogen vapor blowout jet erupting from the front wheel fuse plug at t >= 2.85s
    const ventMist = makeMistPlume(22, 802);
    ventMist.group.position.set(0.42, 2.02, 1.54);
    scene.add(ventMist.group);

    function update(t, cam, w, h) {
      // High-speed braking deceleration from t = 0.0s -> stops around t = 2.45s
      const brakeU = clamp(t / 2.45, 0, 1);
      const speed = Math.pow(1 - brakeU, 1.85);
      const distTraveled = (2.45 / 2.85) * (1 - Math.pow(1 - brakeU, 2.85)) * 22.0;

      // Scroll runway dashes & edge lights
      for (let i = 0; i < runwayDashes.length; i++) {
        const baseX = -14 + i * 5.6;
        runwayDashes[i].position.x = ((((baseX - distTraveled) % 44.8) + 44.8) % 44.8) - 22.4;
      }
      for (let i = 0; i < edgeLights.length; i++) {
        const baseX = -16 + i * 4.8;
        edgeLights[i].position.x = ((((baseX - distTraveled * 0.85) % 43.2) + 43.2) % 43.2) - 21.6;
      }

      // Spin twin aircraft wheels
      const wheelRot = -distTraveled * 0.72;
      frontWheel.wheel.rotation.z = wheelRot;
      rearWheel.wheel.rotation.z = wheelRot;

      // Carbon Brake Incandescent Glow Surge (0.2s -> 3.8s)
      const glow = smoothstep(0.15, 2.15, t);
      const glowPulse = glow * (1.0 + Math.sin(t * 11.0) * 0.08);
      for (const bm of frontWheel.brakeGlowDiscs) {
        bm.material.emissiveIntensity = glowPulse * 4.8;
      }
      for (const bm of rearWheel.brakeGlowDiscs) {
        bm.material.emissiveIntensity = glowPulse * 3.8;
      }
      brakeGlowLight.intensity = glowPulse * 24.0;

      // Braking Sparks during active deceleration (0.15s .. 2.4s)
      const sparkActive = smoothstep(0.1, 0.4, t) * (1 - smoothstep(2.05, 2.5, t));
      for (const sp of sparkSys.sparks) {
        if (sparkActive > 0.03) {
          const u = (t * 2.1 + sp.phase) % 1.0;
          sp.mesh.visible = true;
          sp.mesh.position.set(
            sp.vx * u * (0.4 + 0.6 * speed) * 0.42,
            sp.yOff + sp.vy * u * 0.35 - 4.8 * u * u * 0.25,
            sp.vz * u * 0.35
          );
          sp.mesh.rotation.z = 1.25 + u * 0.35;
          sp.mesh.scale.set(1, sp.len * (1 - u * 0.55), 1);
          sp.mesh.material.opacity = (1 - u) * sparkActive * 0.95;
        } else {
          sp.mesh.visible = false;
        }
      }

      // Fuse Plug Blowout Vapor Jet + Tire Deflation Squat (2.82s .. 4.5s)
      const ventOn = smoothstep(2.82, 3.05, t);
      const squat = smoothstep(2.92, 4.15, t);
      frontWheel.wheel.position.y = 1.44 - squat * 0.16;
      frontWheel.tireMesh.scale.set(1 + squat * 0.04, 1 - squat * 0.07, 1 + squat * 0.04);

      for (const pf of ventMist.puffs) {
        if (ventOn > 0.04) {
          const u = ((t - 2.82) * pf.speed + pf.phase) % 1.0;
          pf.mesh.visible = true;
          pf.mesh.position.set(
            pf.spreadX * u * 1.1,
            pf.spreadY * u * 0.9 + u * 0.35,
            u * 2.15
          );
          const sc = pf.scale0 * (0.45 + u * 2.1) * ventOn;
          pf.mesh.scale.set(sc, sc, sc * 1.2);
          pf.mesh.material.opacity = Math.sin(u * Math.PI) * 0.68 * ventOn;
        } else {
          pf.mesh.visible = false;
        }
      }

      // Dynamic handheld-feel camera braking shudder + wide landing-gear framing
      const shudder = sparkActive * 0.042;
      const sx = Math.sin(t * 48) * shudder;
      const sy = Math.cos(t * 54) * shudder * 0.7;
      const pushU = smoothstep(0.0, 3.6, t);
      cam.position.set(
        lerp(2.45, 1.85, pushU) + sx,
        lerp(2.38, 2.05, pushU) + sy,
        lerp(9.15, 7.15, pushU)
      );
      cam.lookAt(lerp(0.0, 0.15, pushU), lerp(1.98, 1.78, pushU), lerp(0.0, 0.55, pushU));
      cam.updateMatrixWorld(true);

      const flarePos = projectToScreen(new THREE.Vector3(0.05, 1.44, 1.48), cam, w, h);
      return {
        flare: glow > 0.15
          ? { x: flarePos.x, y: flarePos.y, radius: 260, intensity: glow * 0.62, color: '255, 123, 46' }
          : null
      };
    }

    return { scene, camera, update };
  }

  // =========================================================================
  // CLIP 2: PROOF SPLIT — Parked Apron Thermal Heat-Soak & Delayed Blowout
  // Stationary Wheel with Chocks Set, Radiant Brake Heat Soaking Outward,
  // Followed by Controlled Fuse Plug Venting!
  // =========================================================================
  function buildProofThermalSoak({ width, height }) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#181F2B');
    scene.fog = new THREE.FogExp2('#181F2B', 0.045);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 80);
    camera.position.set(1.25, 1.65, 4.95);
    camera.lookAt(0.18, 1.52, 0.9);

    scene.add(new THREE.HemisphereLight('#9AB4D6', '#2A2F38', 0.96));
    const apronLight = new THREE.SpotLight('#F4F8FF', 48, 30, Math.PI * 0.45, 0.45, 1.1);
    apronLight.position.set(4.5, 7.5, 6.5);
    scene.add(apronLight);

    const soakGlowLight = new THREE.PointLight('#FF621A', 18.0, 8.5, 1.5);
    soakGlowLight.position.set(0.0, 1.44, 1.65);
    scene.add(soakGlowLight);

    const mats = makeSharedMats();

    // Airport Gate Apron Tarmac + Yellow Parking Bay Line + Rubber Chocks
    const tarmac = new THREE.Mesh(new THREE.PlaneGeometry(36, 26), mats.tarmac);
    tarmac.rotation.x = -Math.PI * 0.5;
    scene.add(tarmac);

    const bayLine = new THREE.Mesh(
      new THREE.BoxGeometry(12.0, 0.02, 0.24),
      new THREE.MeshStandardMaterial({ color: '#E5BC42', roughness: 0.72 })
    );
    bayLine.position.set(0, 0.01, 2.05);
    scene.add(bayLine);

    // Wheel Chocks clearly proving the aircraft is PARKED & STATIONARY
    const chockMat = new THREE.MeshStandardMaterial({ color: '#E6B23A', roughness: 0.62 });
    const chockL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.96), chockMat);
    chockL.position.set(-1.18, 0.13, 1.05);
    scene.add(chockL);
    const chockR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.96), chockMat);
    chockR.position.set(1.18, 0.13, 1.05);
    scene.add(chockR);

    // Stationary Strut + Twin Wheels
    const upperStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.6, 24), mats.strutWhite);
    upperStrut.position.set(0, 2.8, 0);
    scene.add(upperStrut);

    const axleBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3.0, 24), mats.darkSteel);
    axleBeam.rotation.x = Math.PI * 0.5;
    axleBeam.position.set(0, 1.44, 0);
    scene.add(axleBeam);

    const frontWheel = buildAircraftWheelUnit(mats);
    frontWheel.wheel.position.set(0, 1.44, 1.05);
    scene.add(frontWheel.wheel);

    const rearWheel = buildAircraftWheelUnit(mats);
    rearWheel.wheel.position.set(0, 1.44, -1.05);
    scene.add(rearWheel.wheel);

    // Translucent radial heat-soak glow rings expanding slowly outward from hot brakes to rim!
    const heatWaveRings = [];
    for (let i = 0; i < 3; i++) {
      const rm = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.022, 10, 40),
        new THREE.MeshBasicMaterial({
          color: '#FF7D2E',
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      rm.position.set(0, 1.44, 1.54);
      scene.add(rm);
      heatWaveRings.push({ mesh: rm, offset: i / 3 });
    }

    // Controlled Nitrogen Vent Plume erupting at t = 3.1s after heat soaks into fuse plug!
    const ventMist = makeMistPlume(28, 809);
    ventMist.group.position.set(0.41, 2.01, 1.52);
    scene.add(ventMist.group);

    function update(t, cam, w, h) {
      // Wheel stays 100% parked (zero rotation!), while glowing heat pulses outward into the rim
      const soakIntensity = 0.85 + Math.sin(t * 4.2) * 0.12;
      for (const bm of frontWheel.brakeGlowDiscs) {
        bm.material.emissiveIntensity = 4.6 * soakIntensity;
      }
      for (const bm of rearWheel.brakeGlowDiscs) {
        bm.material.emissiveIntensity = 3.4 * soakIntensity;
      }
      soakGlowLight.intensity = 22.0 * soakIntensity;

      // Expanding thermal soak waves creeping from brake stack (r=0.45) outward to rim/tire (r=1.22)
      for (const hw of heatWaveRings) {
        const u = (t * 0.45 + hw.offset) % 1.0;
        const sc = 0.72 + u * 1.45;
        hw.mesh.scale.set(sc, sc, 1);
        hw.mesh.material.opacity = Math.sin(u * Math.PI) * 0.52;
      }

      // Delayed Fuse Plug Blowout at t = 3.05s while parked!
      const ventOn = smoothstep(3.05, 3.28, t);
      const squat = smoothstep(3.22, 5.2, t);
      frontWheel.wheel.position.y = 1.44 - squat * 0.18;
      frontWheel.tireMesh.scale.set(1 + squat * 0.045, 1 - squat * 0.08, 1 + squat * 0.045);

      for (const pf of ventMist.puffs) {
        if (ventOn > 0.04) {
          const u = ((t - 3.05) * pf.speed + pf.phase) % 1.0;
          pf.mesh.visible = true;
          pf.mesh.position.set(
            pf.spreadX * u * 1.15 + u * 0.25,
            pf.spreadY * u * 0.95 + u * 0.45,
            u * 2.25
          );
          const sc = pf.scale0 * (0.48 + u * 2.25) * ventOn;
          pf.mesh.scale.set(sc, sc, sc * 1.25);
          pf.mesh.material.opacity = Math.sin(u * Math.PI) * 0.72 * ventOn;
        } else {
          pf.mesh.visible = false;
        }
      }

      // Slow cinematic dolly orbit showing parked yellow wheel chocks + strut + venting wheel
      const orbitU = clamp(t / 6.2, 0, 1);
      cam.position.set(
        lerp(2.25, 1.55, orbitU),
        lerp(2.05, 1.88, orbitU),
        lerp(6.45, 5.75, orbitU)
      );
      cam.lookAt(lerp(0.05, 0.18, orbitU), lerp(1.42, 1.48, orbitU), 0.75);
      cam.updateMatrixWorld(true);

      const flarePos = projectToScreen(new THREE.Vector3(0.05, 1.44, 1.50), cam, w, h);
      return {
        flare: {
          x: flarePos.x,
          y: flarePos.y,
          radius: 250,
          intensity: 0.54 * soakIntensity,
          color: '255, 112, 36'
        }
      };
    }

    return { scene, camera, update };
  }

  return {
    hook_rto_brake: {
      width: 944,
      height: 540,
      fps: 24,
      duration: 4.5,
      exposure: 1.18,
      fileName: 'hook_rto_brake.mp4',
      build: buildHookRtoBrake
    },
    proof_thermal_soak: {
      width: 1080,
      height: 740,
      fps: 24,
      duration: 6.2,
      exposure: 1.16,
      fileName: 'proof_thermal_soak.mp4',
      build: buildProofThermalSoak
    }
  };
}
