// Episode 04: PBR 3D Hook Clip — Full Torque Wrench Tightening a Wheel-Hub Lug Bolt on Workshop Bench
// Wide 944x540 horizontal framing (1:1 match with realClips layout:"card" horizontal)

export function createClips({ THREE, pbr, metadataOnly }) {
  const specs = {
    hook_wrench_click: {
      width: 944,
      height: 540,
      fps: 24,
      duration: 3.6,
      fileName: 'hook_wrench_click.mp4',
      exposure: 1.48,
      build: metadataOnly ? null : buildHookWrenchClip
    }
  };
  return specs;
}

function buildHookWrenchClip({ THREE, pbr, width, height, envMap }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#273344');
  scene.fog = new THREE.Fog('#273344', 11.0, 26.0);
  if (envMap) scene.environment = envMap;

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 45);
  camera.position.set(0.35, 1.85, 6.25);
  camera.lookAt(0.25, 0.92, 0.0);

  // Studio + industrial workshop overhead lighting (bright crisp contrast)
  const hemi = new THREE.HemisphereLight('#DCEBFF', '#384354', 1.45);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#FFF6E8', 3.15);
  keyLight.position.set(3.8, 6.8, 5.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 18;
  keyLight.shadow.camera.left = -5;
  keyLight.shadow.camera.right = 5;
  keyLight.shadow.camera.top = 4;
  keyLight.shadow.camera.bottom = -3;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight('#A6C8F8', 1.35);
  fillLight.position.set(-4.2, 3.8, 4.6);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight('#7EB8FF', 1.65);
  rimLight.position.set(-3.5, 4.0, -3.5);
  scene.add(rimLight);

  const warmAccent = new THREE.PointLight('#FF9259', 1.75, 11.0);
  warmAccent.position.set(1.8, 1.9, 2.8);
  scene.add(warmAccent);

  // PBR procedural textures from engine/clipRunner.js
  const chromeMaps = pbr.createBrushedMetalMaps({
    base: '#DCE3EC', streak: '#F0F4F8', dark: '#9CA6B5', seed: 104, vertical: false
  });
  const darkSteelMaps = pbr.createBrushedMetalMaps({
    base: '#4C5665', streak: '#677487', dark: '#343B46', seed: 204, vertical: false
  });
  const knurlMaps = pbr.createKnurledMetalMaps({
    base: '#3D4553', hi: '#6D7A8E', dark: '#272D36'
  });
  const castMaps = pbr.createCastIronMaps({
    base: '#464F5E', stencil: 'HUB-80Nm', accentBar: '#EE5D3E', seed: 304
  });
  const concreteMaps = pbr.createConcreteMaps({ base: '#3A4352', seed: 404 });
  const hazardTex = pbr.createHazardStripeTexture({ label: 'TORQUE TEST BAY 04' });

  const matChrome = new THREE.MeshStandardMaterial({
    map: chromeMaps.map, bumpMap: chromeMaps.bumpMap, bumpScale: 0.012,
    roughnessMap: chromeMaps.roughnessMap, metalness: 0.92, roughness: 0.22
  });
  const matDarkSteel = new THREE.MeshStandardMaterial({
    map: darkSteelMaps.map, bumpMap: darkSteelMaps.bumpMap, bumpScale: 0.018,
    roughnessMap: darkSteelMaps.roughnessMap, metalness: 0.78, roughness: 0.42
  });
  const matKnurl = new THREE.MeshStandardMaterial({
    map: knurlMaps.map, bumpMap: knurlMaps.bumpMap, bumpScale: 0.045,
    metalness: 0.65, roughness: 0.48
  });
  const matCastIron = new THREE.MeshStandardMaterial({
    map: castMaps.map, bumpMap: castMaps.bumpMap, bumpScale: 0.035,
    metalness: 0.55, roughness: 0.68
  });
  const matBench = new THREE.MeshStandardMaterial({
    map: concreteMaps.map, bumpMap: concreteMaps.bumpMap, bumpScale: 0.028,
    metalness: 0.22, roughness: 0.78
  });
  const matBrass = new THREE.MeshStandardMaterial({
    color: '#D4A84E', metalness: 0.88, roughness: 0.28
  });
  const matRedTool = new THREE.MeshStandardMaterial({
    color: '#C9442E', metalness: 0.35, roughness: 0.38
  });
  const matHazard = new THREE.MeshStandardMaterial({
    map: hazardTex, roughness: 0.55, metalness: 0.15
  });
  const matGlowRing = new THREE.MeshBasicMaterial({
    color: '#FF7D45', transparent: true, opacity: 0.0, side: THREE.DoubleSide
  });

  // ── 1. WORKSHOP BENCH & CONTEXT PROPS ──
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.36, 5.2), matBench);
  benchTop.position.set(0, -0.18, 0.0);
  benchTop.receiveShadow = true;
  scene.add(benchTop);

  // Front safety stripe edge on workbench
  const benchEdge = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.24, 0.06), matHazard);
  benchEdge.position.set(0, -0.16, 2.61);
  scene.add(benchEdge);

  // Industrial workshop back wall & steel pegboard frame
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(14.0, 6.0, 0.2), matDarkSteel);
  backWall.position.set(0, 2.6, -2.55);
  scene.add(backWall);

  // Red mechanic socket rail & spare chrome sockets on right background bench
  const tray = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 0.55), matRedTool);
  tray.position.set(2.35, 0.07, -0.95);
  tray.rotation.y = -0.18;
  tray.castShadow = true;
  tray.receiveShadow = true;
  scene.add(tray);

  for (let i = 0; i < 5; i++) {
    const r = 0.085 + i * 0.011;
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.28 + i * 0.025, 18), matChrome);
    sock.position.set(1.75 + i * 0.28, 0.22 + i * 0.012, -0.90 - i * 0.05);
    sock.castShadow = true;
    scene.add(sock);
  }

  // ── 2. AUTOMOTIVE WHEEL HUB / CAST-IRON FLANGE TEST FIXTURE (Left-Center) ──
  const hubX = -1.65;
  const hubY = 1.08;
  const hubZ = 0.0;

  const fixtureGroup = new THREE.Group();
  fixtureGroup.position.set(hubX, 0, hubZ);
  scene.add(fixtureGroup);

  // Heavy cast-iron pedestal mount bolted to bench
  const pedBase = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.20, 1.35), matDarkSteel);
  pedBase.position.set(0, 0.10, -0.10);
  pedBase.castShadow = true;
  pedBase.receiveShadow = true;
  fixtureGroup.add(pedBase);

  const pedUpright = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.45, 0.58), matCastIron);
  pedUpright.position.set(0, 0.85, -0.35);
  pedUpright.castShadow = true;
  pedUpright.receiveShadow = true;
  fixtureGroup.add(pedUpright);

  // Machined steel brake-hub flange rotor facing +Z
  const rotorDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 0.18, 40), matDarkSteel);
  rotorDisc.rotation.x = Math.PI / 2;
  rotorDisc.position.set(0, hubY, 0.0);
  rotorDisc.castShadow = true;
  rotorDisc.receiveShadow = true;
  fixtureGroup.add(rotorDisc);

  const hubHat = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 0.24, 36), matCastIron);
  hubHat.rotation.x = Math.PI / 2;
  hubHat.position.set(0, hubY, 0.14);
  hubHat.castShadow = true;
  fixtureGroup.add(hubHat);

  // 5 perimeter lug bolts around hub (top one is the active bolt being torqued!)
  const boltAngles = [Math.PI / 2, Math.PI / 2 + 1.256, Math.PI / 2 + 2.513, Math.PI / 2 + 3.770, Math.PI / 2 + 5.026];
  const activeBoltLocalY = hubY + 0.36;
  for (let i = 0; i < 5; i++) {
    const a = boltAngles[i];
    const bx = Math.cos(a) * 0.36;
    const by = hubY + Math.sin(a) * 0.36;
    const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.16, 6), i === 0 ? matBrass : matChrome);
    lug.rotation.x = Math.PI / 2;
    lug.position.set(bx, by, 0.28);
    lug.castShadow = true;
    fixtureGroup.add(lug);
  }

  // ── 3. FULL-LENGTH CLICK-TYPE TORQUE WRENCH (pivoting around top lug bolt!) ──
  const wrenchPivot = new THREE.Group();
  wrenchPivot.position.set(hubX, activeBoltLocalY, 0.44);
  scene.add(wrenchPivot);

  // Deep chrome hex socket reaching back onto the brass lug bolt
  const deepSocket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.34, 24), matChrome);
  deepSocket.rotation.x = Math.PI / 2;
  deepSocket.position.set(0, 0, -0.10);
  deepSocket.castShadow = true;
  wrenchPivot.add(deepSocket);

  // Pear-shaped ratchet head
  const headMain = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 32), matChrome);
  headMain.rotation.x = Math.PI / 2;
  headMain.position.set(0, 0, 0.12);
  headMain.castShadow = true;
  wrenchPivot.add(headMain);

  const headNeck = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.18), matChrome);
  headNeck.position.set(0.24, 0, 0.12);
  headNeck.castShadow = true;
  wrenchPivot.add(headNeck);

  // Reversing switch on front of ratchet head
  const revSwitch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.06), matDarkSteel);
  revSwitch.position.set(0.02, 0, 0.25);
  wrenchPivot.add(revSwitch);

  // Hinged handle tube pivot (lets the handle visibly BREAK ~6.5° at the exact CLICK moment!)
  const handleBreakPivot = new THREE.Group();
  handleBreakPivot.position.set(0.46, 0, 0.12);
  wrenchPivot.add(handleBreakPivot);

  // Fulcrum pivot pin visible on the wrench neck
  const neckPin = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 16), matDarkSteel);
  neckPin.rotation.x = Math.PI / 2;
  handleBreakPivot.add(neckPin);

  // Long polished chrome hollow tubular shaft extending rightward (+X)
  const shaftLen = 2.45;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.135, shaftLen, 32), matChrome);
  shaft.rotation.z = -Math.PI / 2;
  shaft.position.set(shaftLen * 0.5, 0, 0);
  shaft.castShadow = true;
  handleBreakPivot.add(shaft);

  // Micrometer scale collar & engraved chrome ring
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.142, 0.34, 32), matDarkSteel);
  collar.rotation.z = -Math.PI / 2;
  collar.position.set(shaftLen + 0.12, 0, 0);
  collar.castShadow = true;
  handleBreakPivot.add(collar);

  const scaleAccentRing = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 32), matBrass);
  scaleAccentRing.rotation.z = -Math.PI / 2;
  scaleAccentRing.position.set(shaftLen + 0.26, 0, 0);
  handleBreakPivot.add(scaleAccentRing);

  // Knurled dark industrial twist grip at right end
  const gripLen = 1.25;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.178, 0.178, gripLen, 36), matKnurl);
  grip.rotation.z = -Math.PI / 2;
  grip.position.set(shaftLen + 0.30 + gripLen * 0.5, 0, 0);
  grip.castShadow = true;
  handleBreakPivot.add(grip);

  // Anodized red lock cap at tail of handle
  const lockCap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.145, 0.14, 32), matRedTool);
  lockCap.rotation.z = -Math.PI / 2;
  lockCap.position.set(shaftLen + 0.30 + gripLen + 0.07, 0, 0);
  handleBreakPivot.add(lockCap);

  // Expanding visual shockwave ring around neck at CLICK!
  const clickRing = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.30, 36), matGlowRing);
  clickRing.position.set(0.46, 0, 0.34);
  wrenchPivot.add(clickRing);

  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function smoothstep(a, b, x) {
    const u = clamp01((x - a) / (b - a));
    return u * u * (3 - 2 * u);
  }

  // Click happens crisply at t = 2.08s!
  const clickT = 2.08;

  function update(t, cam) {
    // Wrench smoothly pulls downward from +22 deg -> -6 deg as torque builds
    const pullU = smoothstep(0.15, clickT, t);
    const followThrough = smoothstep(clickT, clickT + 0.14, t) * 0.08;
    const baseAngle = 0.38 - pullU * 0.42 - followThrough;

    // Subtle mechanical strain vibration right before click
    const preStrain = smoothstep(1.35, clickT, t) * (1 - smoothstep(clickT, clickT + 0.08, t));
    const vib = Math.sin(t * 78.0) * 0.006 * preStrain;

    wrenchPivot.rotation.z = baseAngle + vib;

    // Handle visibly BREAKS / SNAPS ~7.5 deg at the fulcrum neck at t = clickT!
    const snapU = smoothstep(clickT - 0.02, clickT + 0.07, t);
    const ringBounce = (t > clickT && t < clickT + 0.45)
      ? Math.exp(-(t - clickT) * 11.0) * Math.sin((t - clickT) * 44.0) * 0.025
      : 0;
    handleBreakPivot.rotation.z = -snapU * 0.125 + ringBounce;

    // Shockwave ring expands outward from the fulcrum neck right at clickT
    if (t >= clickT && t <= clickT + 0.65) {
      const rw = (t - clickT) / 0.65;
      const sc = 0.8 + rw * 4.4;
      clickRing.scale.set(sc, sc, 1);
      matGlowRing.opacity = (1 - rw) * (1 - rw) * 0.92;
    } else {
      matGlowRing.opacity = 0;
    }

    // Subtle cinematic push-in & punch shake at click
    const shakeDecay = (t >= clickT && t < clickT + 0.28)
      ? Math.exp(-(t - clickT) * 14.0) * 0.075
      : 0;
    const sx = Math.sin(t * 92.0) * shakeDecay;
    const sy = Math.cos(t * 81.0) * shakeDecay;

    const camZoom = smoothstep(0.0, 2.2, t);
    cam.position.set(0.38 - camZoom * 0.18 + sx, 1.85 - camZoom * 0.16 + sy, 6.25 - camZoom * 0.55);
    cam.lookAt(0.22 + sx * 0.3, 0.98 + sy * 0.3, 0.0);

    // Optical flare & brief strobe flash right on the CLICK!
    const flash = (t >= clickT && t < clickT + 0.22)
      ? Math.exp(-(t - clickT) * 18.0)
      : 0;
    if (flash > 0.02) {
      return {
        flare: { x: 0.36, y: 0.44, radius: 190, intensity: flash * 0.95, color: '255, 154, 82' },
        strobe: flash * 0.22
      };
    }
    return null;
  }

  return { scene, camera, update };
}
