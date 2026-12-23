// projects/01-click-pen-cam/clips.js
// High-craft Three.js PBR Vertical Studio Desk Clip (Zero-AI look, real 3D geometry & lighting)
// Rendered via: npm run render-clip -- --project=01-click-pen-cam

export function createClips({ THREE, pbr, metadataOnly = false }) {
  if (metadataOnly || !THREE) {
    return {
      hook_pen_click: {
        width: 670,
        height: 960,
        fps: 24,
        duration: 4.0,
        fileName: 'hook_pen_click.mp4',
        exposure: 1.08
      }
    };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const smoothstep = (e0, e1, x) => {
    const u = clamp((x - e0) / Math.max(1e-5, e1 - e0), 0, 1);
    return u * u * (3 - 2 * u);
  };

  function makeCuttingMatTexture() {
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 1024;
    const cx = cv.getContext('2d');

    // Deep slate-green architectural cutting mat base
    cx.fillStyle = '#253835';
    cx.fillRect(0, 0, 1024, 1024);

    // Subtle matte surface grain
    const rand = pbr.seededRand(101);
    for (let i = 0; i < 6500; i++) {
      const x = rand() * 1024;
      const y = rand() * 1024;
      const a = 0.02 + rand() * 0.04;
      cx.fillStyle = rand() > 0.5 ? `rgba(210,235,228,${a})` : `rgba(12,20,18,${a})`;
      cx.fillRect(x, y, 2, 2);
    }

    // Fine millimeter sub-grid
    cx.strokeStyle = 'rgba(198,224,214,0.10)';
    cx.lineWidth = 1;
    for (let i = 0; i <= 1024; i += 32) {
      cx.beginPath();
      cx.moveTo(i, 0);
      cx.lineTo(i, 1024);
      cx.stroke();
      cx.beginPath();
      cx.moveTo(0, i);
      cx.lineTo(1024, i);
      cx.stroke();
    }

    // Major centimeter grid
    cx.strokeStyle = 'rgba(214,238,226,0.28)';
    cx.lineWidth = 2;
    for (let i = 0; i <= 1024; i += 128) {
      cx.beginPath();
      cx.moveTo(i, 0);
      cx.lineTo(i, 1024);
      cx.stroke();
      cx.beginPath();
      cx.moveTo(0, i);
      cx.lineTo(1024, i);
      cx.stroke();
    }

    // Subtle border frame + printed scale ticks
    cx.strokeStyle = 'rgba(232,244,236,0.42)';
    cx.lineWidth = 4;
    cx.strokeRect(24, 24, 976, 976);

    const tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = 4;
    tx.needsUpdate = true;
    return tx;
  }

  function makeNotepadTexture() {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 512;
    const cx = cv.getContext('2d');
    cx.fillStyle = '#EAE4D5';
    cx.fillRect(0, 0, 512, 512);

    // Subtle paper fiber grain
    const rand = pbr.seededRand(202);
    for (let i = 0; i < 2500; i++) {
      cx.fillStyle = rand() > 0.5 ? 'rgba(90,82,68,0.035)' : 'rgba(255,252,245,0.05)';
      cx.fillRect(rand() * 512, rand() * 512, 2, 1);
    }

    // Engineering grid lines
    cx.strokeStyle = 'rgba(95,126,148,0.18)';
    cx.lineWidth = 1.5;
    for (let i = 0; i <= 512; i += 32) {
      cx.beginPath();
      cx.moveTo(i, 0);
      cx.lineTo(i, 512);
      cx.stroke();
      cx.beginPath();
      cx.moveTo(0, i);
      cx.lineTo(512, i);
      cx.stroke();
    }

    // Ruled major lines
    cx.strokeStyle = 'rgba(72,102,126,0.30)';
    cx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 128) {
      cx.beginPath();
      cx.moveTo(0, i);
      cx.lineTo(512, i);
      cx.stroke();
    }

    // Header rule
    cx.strokeStyle = '#C95A42';
    cx.lineWidth = 3;
    cx.beginPath();
    cx.moveTo(0, 54);
    cx.lineTo(512, 54);
    cx.stroke();

    cx.fillStyle = '#4A5059';
    cx.font = 'bold 20px monospace';
    cx.fillText('TEST PAD · 01', 28, 36);

    const tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.needsUpdate = true;
    return tx;
  }

  function makeRulerTexture() {
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 128;
    const cx = cv.getContext('2d');
    cx.fillStyle = '#B8934A';
    cx.fillRect(0, 0, 1024, 128);

    // Subtle brushed brass streaks
    const rand = pbr.seededRand(303);
    for (let i = 0; i < 450; i++) {
      const y = rand() * 128;
      cx.fillStyle = rand() > 0.5 ? 'rgba(248,228,175,0.14)' : 'rgba(82,60,24,0.12)';
      cx.fillRect(0, y, 1024, 1 + rand() * 2);
    }

    cx.strokeStyle = '#2B2418';
    cx.fillStyle = '#2B2418';
    cx.font = 'bold 24px monospace';
    cx.textAlign = 'center';

    for (let i = 0; i <= 60; i++) {
      const x = 32 + (i / 60) * 960;
      const isMajor = i % 10 === 0;
      const isMid = i % 5 === 0;
      const h = isMajor ? 52 : isMid ? 34 : 20;
      cx.lineWidth = isMajor ? 3 : 2;
      cx.beginPath();
      cx.moveTo(x, 0);
      cx.lineTo(x, h);
      cx.stroke();
      if (isMajor) {
        cx.fillText(String(i / 10), x, 86);
      }
    }

    const tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.needsUpdate = true;
    return tx;
  }

  function createNoseConeGeom(rCollar, rTip, height, segs = 36) {
    // Strictly bottom-to-top (-Y -> +Y) for guaranteed outward normals
    const pts = [
      new THREE.Vector2(rTip, 0.0),
      new THREE.Vector2(rTip + 0.028, 0.03),
      new THREE.Vector2(rCollar * 0.44, height * 0.34),
      new THREE.Vector2(rCollar * 0.80, height * 0.72),
      new THREE.Vector2(rCollar, height * 0.96),
      new THREE.Vector2(rCollar, height)
    ];
    const g = new THREE.LatheGeometry(pts, segs);
    g.computeVertexNormals();
    return g;
  }

  function createTipConeGeom(rBase, rTip, height, segs = 28) {
    const pts = [
      new THREE.Vector2(0.0001, 0.0),
      new THREE.Vector2(rTip, 0.02),
      new THREE.Vector2(rBase * 0.52, height * 0.38),
      new THREE.Vector2(rBase, height * 0.86),
      new THREE.Vector2(rBase, height),
      new THREE.Vector2(0.0001, height)
    ];
    const g = new THREE.LatheGeometry(pts, segs);
    g.computeVertexNormals();
    return g;
  }

  function buildHookPenClick({ width, height }) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1B2129');
    scene.fog = new THREE.FogExp2('#1B2129', 0.048);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
    camera.position.set(1.32, 3.55, 9.65);
    camera.lookAt(0.08, 2.28, 0.0);

    // Studio lighting rig + warm desk bounce + glint light
    pbr.setupLighting(scene, 'studio');

    const deskWarm = new THREE.PointLight('#FFE2B6', 8.5, 16, 1.4);
    deskWarm.position.set(2.4, 2.2, 3.4);
    scene.add(deskWarm);

    const penRim = new THREE.DirectionalLight('#9CC3F0', 1.75);
    penRim.position.set(-4.2, 5.2, -2.6);
    scene.add(penRim);

    const glintLight = new THREE.PointLight('#FFF0C8', 0.0, 8.0, 1.8);
    glintLight.position.set(0.55, 4.95, 1.1);
    scene.add(glintLight);

    // --- Procedural PBR Materials ---
    const aluMaps = pbr.createBrushedMetalMaps({
      base: '#C8D0DA',
      streak: '#ECF2F8',
      dark: '#7A8594',
      seed: 11,
      vertical: true
    });
    const mBrushedAlu = new THREE.MeshStandardMaterial({
      map: aluMaps.map,
      bumpMap: aluMaps.bumpMap,
      bumpScale: 0.015,
      roughnessMap: aluMaps.roughnessMap,
      roughness: 0.30,
      metalness: 0.88
    });

    const mChrome = new THREE.MeshStandardMaterial({
      color: '#DCE3EC',
      roughness: 0.16,
      metalness: 0.96
    });

    const gripMaps = pbr.createKnurledMetalMaps({
      base: '#2E3B4E',
      hi: '#5A708F',
      dark: '#18212C'
    });
    gripMaps.map.repeat.set(2.5, 1.6);
    gripMaps.bumpMap.repeat.set(2.5, 1.6);
    const mKnurledGrip = new THREE.MeshStandardMaterial({
      map: gripMaps.map,
      bumpMap: gripMaps.bumpMap,
      bumpScale: 0.045,
      roughness: 0.42,
      metalness: 0.72
    });

    const mSlateAnodized = new THREE.MeshStandardMaterial({
      color: '#2E3B4E',
      roughness: 0.38,
      metalness: 0.68
    });

    const mBrass = new THREE.MeshStandardMaterial({
      color: '#C9A255',
      roughness: 0.24,
      metalness: 0.92
    });

    const castMaps = pbr.createCastIronMaps({
      base: '#2C323B',
      stencil: null,
      accentBar: '#D8823C',
      seed: 29
    });
    const mTestRig = new THREE.MeshStandardMaterial({
      map: castMaps.map,
      bumpMap: castMaps.bumpMap,
      bumpScale: 0.024,
      roughness: 0.56,
      metalness: 0.72
    });

    const mSteelBall = new THREE.MeshStandardMaterial({
      color: '#343A44',
      roughness: 0.28,
      metalness: 0.86
    });

    // --- Drafting Desk Environment ---
    const matTex = makeCuttingMatTexture();
    const deskMat = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.14, 9.0),
      new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.86, metalness: 0.04 })
    );
    deskMat.position.set(0, -0.07, -0.6);
    deskMat.receiveShadow = true;
    scene.add(deskMat);

    // Ruled engineering notepad beneath the pen tip
    const padTex = makeNotepadTexture();
    const padStack = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.08, 2.5),
      new THREE.MeshStandardMaterial({ color: '#D6CFC0', roughness: 0.90, metalness: 0.0 })
    );
    padStack.position.set(0.0, 0.04, 0.15);
    padStack.receiveShadow = true;
    scene.add(padStack);

    const padTop = new THREE.Mesh(
      new THREE.PlaneGeometry(3.16, 2.46),
      new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.88, metalness: 0.0 })
    );
    padTop.rotation.x = -Math.PI * 0.5;
    padTop.position.set(0.0, 0.082, 0.15);
    padTop.receiveShadow = true;
    scene.add(padTop);

    // Ink test dot / short stroke directly under the tip
    const inkDotMat = new THREE.MeshBasicMaterial({
      color: '#1E2D52',
      transparent: true,
      opacity: 0.0
    });
    const inkDot = new THREE.Mesh(new THREE.CircleGeometry(0.055, 18), inkDotMat);
    inkDot.rotation.x = -Math.PI * 0.5;
    inkDot.position.set(0.0, 0.086, 0.0);
    scene.add(inkDot);

    const inkRingMat = new THREE.MeshBasicMaterial({
      color: '#31528C',
      transparent: true,
      opacity: 0.0
    });
    const inkRing = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.115, 24), inkRingMat);
    inkRing.rotation.x = -Math.PI * 0.5;
    inkRing.position.set(0.0, 0.086, 0.0);
    scene.add(inkRing);

    // Machined brass drafting ruler along front edge
    const rulerTex = makeRulerTexture();
    const ruler = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.06, 0.52),
      new THREE.MeshStandardMaterial({ map: rulerTex, roughness: 0.34, metalness: 0.78 })
    );
    ruler.position.set(0.15, 0.03, 1.85);
    ruler.rotation.y = -0.05;
    scene.add(ruler);

    // Background studio props (-Z) for rich depth without distracting from the pen
    const penStandCup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.62, 1.65, 28),
      mTestRig
    );
    penStandCup.position.set(-2.35, 0.825, -2.35);
    scene.add(penStandCup);

    const standRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.59, 0.035, 12, 32),
      mBrass
    );
    standRim.rotation.x = Math.PI * 0.5;
    standRim.position.set(-2.35, 1.65, -2.35);
    scene.add(standRim);

    // Spare drafting pencil leaning inside background cup
    const sparePencil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6),
      new THREE.MeshStandardMaterial({ color: '#D1933A', roughness: 0.62, metalness: 0.08 })
    );
    sparePencil.position.set(-2.15, 1.55, -2.32);
    sparePencil.rotation.z = -0.22;
    scene.add(sparePencil);

    // Subtle dark caliper bar in right-back (-Z)
    const caliperBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.14, 3.8),
      mBrushedAlu
    );
    caliperBar.position.set(2.35, 0.07, -1.95);
    caliperBar.rotation.y = 0.28;
    scene.add(caliperBar);

    const caliperJaw = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.16, 0.28),
      mChrome
    );
    caliperJaw.position.set(1.88, 0.08, -1.15);
    caliperJaw.rotation.y = 0.28;
    scene.add(caliperJaw);

    // Soft curved studio cyclorama wall in deep background
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 18),
      new THREE.MeshStandardMaterial({ color: '#202833', roughness: 0.92, metalness: 0.05 })
    );
    backWall.position.set(0, 6.2, -5.2);
    scene.add(backWall);

    // --- Live Desk Status Plaque (Aluminum angled stand beside pen base) ---
    const plaqueCanvas = document.createElement('canvas');
    plaqueCanvas.width = 512;
    plaqueCanvas.height = 192;
    const pq = plaqueCanvas.getContext('2d');
    const plaqueTex = new THREE.CanvasTexture(plaqueCanvas);
    plaqueTex.colorSpace = THREE.SRGBColorSpace;

    let lastPlaqueState = '';
    function drawPlaque(state) {
      if (state === lastPlaqueState) return;
      lastPlaqueState = state;
      pq.fillStyle = '#181E27';
      pq.fillRect(0, 0, 512, 192);

      const accent = state === 'LOCKED OUT' ? '#36D98C' : state === 'RETRACTED' ? '#7AA8FF' : '#E8B84F';
      pq.strokeStyle = accent;
      pq.lineWidth = 8;
      pq.strokeRect(8, 8, 496, 176);

      pq.fillStyle = '#9EA8B5';
      pq.font = 'bold 26px monospace';
      pq.textAlign = 'center';
      pq.textBaseline = 'middle';
      pq.fillText('TIP STATUS', 256, 54);

      pq.fillStyle = accent;
      pq.font = 'bold 58px monospace';
      pq.fillText(state, 256, 124);

      plaqueTex.needsUpdate = true;
    }
    drawPlaque('READY');

    const plaqueStand = new THREE.Group();
    plaqueStand.position.set(1.18, 0.08, 0.35);
    plaqueStand.rotation.y = -0.34;
    const plaqueBody = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.56, 0.14), mTestRig);
    plaqueBody.position.y = 0.28;
    plaqueBody.rotation.x = -0.26;
    plaqueStand.add(plaqueBody);
    const plaqueFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.30, 0.48),
      new THREE.MeshBasicMaterial({ map: plaqueTex })
    );
    plaqueFace.position.set(0, 0.28, 0.075);
    plaqueFace.rotation.x = -0.26;
    plaqueStand.add(plaqueFace);
    scene.add(plaqueStand);

    // --- Rear Precision Stand Holding Pen Upright (Clamps strictly from -Z) ---
    const rigGroup = new THREE.Group();
    const rigBasePlate = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 0.95), mTestRig);
    rigBasePlate.position.set(0.0, 0.14, -1.08);
    rigGroup.add(rigBasePlate);
    pbr.addHexBolt(rigGroup, mChrome, -0.52, 0.22, -0.82, 0.05, 0.04, 0);
    pbr.addHexBolt(rigGroup, mChrome, 0.52, 0.22, -0.82, 0.05, 0.04, 0);

    const rigColumn = new THREE.Mesh(new THREE.BoxGeometry(0.28, 5.45, 0.28), mTestRig);
    rigColumn.position.set(0.0, 2.86, -1.16);
    rigGroup.add(rigColumn);

    const railRod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 5.2, 16), mChrome);
    railRod.position.set(0.0, 2.9, -0.96);
    rigGroup.add(railRod);

    // Two machined C-clamp brackets gripping the pen barrel cleanly from -Z
    for (const cy of [1.85, 3.35]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.78), mTestRig);
      arm.position.set(0.0, cy, -0.72);
      rigGroup.add(arm);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.16, 28, 1, false, Math.PI * 0.65, Math.PI * 0.7), mBrass);
      collar.position.set(0.0, cy, 0.0);
      rigGroup.add(collar);
    }
    scene.add(rigGroup);

    // --- Overhead Test-Press Actuator Arm (pushes down identically on BOTH clicks) ---
    const pressArm = new THREE.Group();
    const pressSlide = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.34), mTestRig);
    pressSlide.position.set(0.0, 0.18, -1.04);
    pressArm.add(pressSlide);

    const pressBeam = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 1.18), mBrushedAlu);
    pressBeam.position.set(0.0, 0.16, -0.46);
    pressArm.add(pressBeam);

    const pressPad = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 24), mBrass);
    pressPad.position.set(0.0, 0.06, 0.0);
    pressArm.add(pressPad);

    const pressTipCap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.20, 0.05, 24), mSteelBall);
    pressTipCap.position.set(0.0, -0.02, 0.0);
    pressArm.add(pressTipCap);

    const pressRestY = 5.20;
    pressArm.position.set(0.0, pressRestY, 0.0);
    scene.add(pressArm);

    // --- HERO RETRACTABLE BALLPOINT CLICK PEN ---
    const penGroup = new THREE.Group();
    scene.add(penGroup);

    // Tapered chrome nose cone (bottom Y = 0.68 -> top Y = 1.54)
    const noseCone = new THREE.Mesh(createNoseConeGeom(0.32, 0.10, 0.86, 36), mChrome);
    noseCone.position.y = 0.68;
    penGroup.add(noseCone);

    // Brass lower accent ring
    const lowerRing = new THREE.Mesh(new THREE.CylinderGeometry(0.335, 0.335, 0.09, 36), mBrass);
    lowerRing.position.y = 1.56;
    penGroup.add(lowerRing);

    // Anodized slate lower grip barrel + knurled sleeve
    const gripBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.325, 1.18, 36), mSlateAnodized);
    gripBarrel.position.y = 2.19;
    penGroup.add(gripBarrel);

    const knurlSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.336, 0.336, 0.82, 40), mKnurledGrip);
    knurlSleeve.position.y = 2.14;
    penGroup.add(knurlSleeve);

    // Mid-barrel polished brass coupling ring
    const midRing = new THREE.Mesh(new THREE.CylinderGeometry(0.345, 0.345, 0.14, 36), mBrass);
    midRing.position.y = 2.84;
    penGroup.add(midRing);

    // Brushed aluminum upper barrel
    const upperBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.328, 0.328, 1.66, 36), mBrushedAlu);
    upperBarrel.position.y = 3.74;
    penGroup.add(upperBarrel);

    // Top barrel brass collar
    const topCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.338, 0.338, 0.12, 36), mBrass);
    topCollar.position.y = 4.62;
    penGroup.add(topCollar);

    // Stainless pocket clip mounted on left-front side (-X/+Z angle so silhouette reads unmistakably)
    const clipPivot = new THREE.Group();
    clipPivot.rotation.y = 0.42;
    const clipBand = new THREE.Mesh(new THREE.CylinderGeometry(0.342, 0.342, 0.12, 32), mChrome);
    clipBand.position.y = 4.46;
    clipPivot.add(clipBand);

    const clipArm = new THREE.Mesh(new THREE.BoxGeometry(0.065, 1.52, 0.14), mChrome);
    clipArm.position.set(-0.41, 3.72, 0.0);
    clipPivot.add(clipArm);

    const clipBridge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.14), mChrome);
    clipBridge.position.set(-0.37, 4.44, 0.0);
    clipPivot.add(clipBridge);

    const clipBall = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 14), mChrome);
    clipBall.position.set(-0.39, 2.95, 0.0);
    clipPivot.add(clipBall);
    penGroup.add(clipPivot);

    // Movable top chrome thumb button (recesses slightly when locked out!)
    const buttonGroup = new THREE.Group();
    const buttonShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.56, 32), mChrome);
    buttonShaft.position.y = 0.18;
    buttonGroup.add(buttonShaft);
    const buttonCap = new THREE.Mesh(new THREE.SphereGeometry(0.215, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), mChrome);
    buttonCap.scale.set(1, 0.42, 1);
    buttonCap.position.y = 0.46;
    buttonGroup.add(buttonCap);
    const buttonRestY = 4.66;
    buttonGroup.position.y = buttonRestY;
    penGroup.add(buttonGroup);

    // Movable brass ballpoint writing tip + steel ball (extends cleanly below y = 0.68)
    const tipGroup = new THREE.Group();
    const tipCone = new THREE.Mesh(createTipConeGeom(0.088, 0.026, 0.56, 28), mBrass);
    tipGroup.add(tipCone);
    const tipBall = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 12), mSteelBall);
    tipBall.position.y = 0.015;
    tipGroup.add(tipBall);

    const tipRetractY = 0.66;  // tucked completely inside nose cone (bottom=0.68)
    const tipLockY = 0.24;     // clearly protruding out below nose cone!
    const tipPressMaxY = 0.095; // nearly kisses the ruled notepad at peak push
    tipGroup.position.y = tipRetractY;
    penGroup.add(tipGroup);

    // --- Deterministic 2-Click Animation Solver ---
    // Click 1: 0.45s -> 0.98s (peak 0.72s) -> LOCKED OUT
    // Click 2: 1.95s -> 2.48s (peak 2.22s) -> RETRACTED
    function evalButtonAndTip(t) {
      let btnDrop = 0.0;
      let tipY = tipRetractY;
      let armDrop = 0.0;
      let plaqueState = 'READY';

      if (t < 0.45) {
        btnDrop = 0.0;
        tipY = tipRetractY;
        armDrop = 0.0;
        plaqueState = 'READY';
      } else if (t < 0.72) {
        const u = smoothstep(0.45, 0.72, t);
        btnDrop = lerp(0.0, 0.28, u);
        tipY = lerp(tipRetractY, tipPressMaxY, u);
        armDrop = lerp(0.0, 0.31, u);
        plaqueState = u > 0.85 ? 'LOCKED OUT' : 'READY';
      } else if (t < 0.98) {
        const u = smoothstep(0.72, 0.98, t);
        btnDrop = lerp(0.28, 0.09, u);
        tipY = lerp(tipPressMaxY, tipLockY, u);
        armDrop = lerp(0.31, 0.0, u);
        plaqueState = 'LOCKED OUT';
      } else if (t < 1.95) {
        btnDrop = 0.09;
        tipY = tipLockY;
        armDrop = 0.0;
        plaqueState = 'LOCKED OUT';
      } else if (t < 2.22) {
        const u = smoothstep(1.95, 2.22, t);
        btnDrop = lerp(0.09, 0.28, u);
        tipY = lerp(tipLockY, tipPressMaxY, u);
        armDrop = lerp(0.0, 0.31, u);
        plaqueState = u > 0.85 ? 'RETRACTED' : 'LOCKED OUT';
      } else if (t < 2.48) {
        const u = smoothstep(2.22, 2.48, t);
        btnDrop = lerp(0.28, 0.0, u);
        tipY = lerp(tipPressMaxY, tipRetractY, u);
        armDrop = lerp(0.31, 0.0, u);
        plaqueState = 'RETRACTED';
      } else {
        btnDrop = 0.0;
        tipY = tipRetractY;
        armDrop = 0.0;
        plaqueState = 'RETRACTED';
      }

      return { btnDrop, tipY, armDrop, plaqueState };
    }

    const glintAnchor = new THREE.Vector3(0.18, 4.92, 0.22);

    return {
      scene,
      camera,
      update(t, cam, w, h) {
        const s = evalButtonAndTip(t);
        buttonGroup.position.y = buttonRestY - s.btnDrop;
        tipGroup.position.y = s.tipY;
        pressArm.position.y = pressRestY - s.armDrop;

        drawPlaque(s.plaqueState);

        // Ink test dot appears crisp on the notepad after Click 1 touches down
        const inkU = smoothstep(0.68, 0.78, t);
        inkDotMat.opacity = inkU * 0.92;
        inkRingMat.opacity = Math.max(0, 1.0 - Math.abs(t - 0.74) / 0.26) * 0.55;
        const ringScale = 0.85 + smoothstep(0.68, 0.95, t) * 1.15;
        inkRing.scale.set(ringScale, ringScale, 1);

        // Subtle tactile camera push-in
        const pushU = smoothstep(0.0, 3.8, t);
        const microShake =
          Math.exp(-Math.pow((t - 0.72) / 0.06, 2)) * 0.025 +
          Math.exp(-Math.pow((t - 2.22) / 0.06, 2)) * 0.025;
        cam.position.set(
          lerp(1.32, 1.12, pushU) + Math.sin(t * 95) * microShake,
          lerp(3.55, 3.42, pushU) - microShake * 0.7,
          lerp(9.65, 9.05, pushU)
        );
        cam.lookAt(0.08, lerp(2.28, 2.22, pushU), 0.0);

        // Metallic glint flare at both click peaks
        const peak1 = Math.exp(-Math.pow((t - 0.72) / 0.09, 2));
        const peak2 = Math.exp(-Math.pow((t - 2.22) / 0.09, 2));
        const peak = Math.max(peak1, peak2);
        glintLight.intensity = peak * 18.0;

        if (peak > 0.08) {
          const p = pbr.projectToScreen(glintAnchor, cam, w, h);
          return {
            flare: {
              x: p.x,
              y: p.y,
              radius: 92 + peak * 58,
              intensity: peak * 0.78,
              color: peak1 >= peak2 ? '255, 230, 168' : '200, 224, 255'
            }
          };
        }
        return {};
      }
    };
  }

  return {
    hook_pen_click: {
      width: 670,
      height: 960,
      fps: 24,
      duration: 4.0,
      fileName: 'hook_pen_click.mp4',
      exposure: 1.08,
      build: buildHookPenClick
    }
  };
}
