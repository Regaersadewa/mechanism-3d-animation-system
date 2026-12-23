// engine/clipRunner.js
// Reusable Three.js PBR Cinematic Clip Stage with Procedural Industrial Textures,
// PMREM Studio Reflection Environment, ACESFilmic Tone Mapping, and Optical Camera Grade.

import * as THREE from 'three';

const params = new URLSearchParams(window.location.search);
const project = (params.get('project') || '07-elevator-safety-brake').trim();
const clipId = (params.get('clip') || '').trim();

// ---------------------------------------------------------------------------
// Procedural Industrial PBR Texture Library (Zero external assets, zero AI artifacts)
// ---------------------------------------------------------------------------
function seededRand(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
}

function createBrushedMetalMaps({ base = '#7A8390', streak = '#A5AFBC', dark = '#4A525E', seed = 101, vertical = true } = {}) {
    const w = 512, h = 512;
    const cCol = makeCanvas(w, h);
    const gCol = cCol.getContext('2d');
    const cBump = makeCanvas(w, h);
    const gBump = cBump.getContext('2d');
    const cRough = makeCanvas(w, h);
    const gRough = cRough.getContext('2d');
    const rand = seededRand(seed);

    gCol.fillStyle = base;
    gCol.fillRect(0, 0, w, h);
    gBump.fillStyle = '#808080';
    gBump.fillRect(0, 0, w, h);
    gRough.fillStyle = '#585858';
    gRough.fillRect(0, 0, w, h);

    for (let i = 0; i < 650; i++) {
        const pos = rand() * (vertical ? w : h);
        const len = (0.25 + rand() * 0.75) * (vertical ? h : w);
        const start = rand() * (vertical ? h : w) - len * 0.3;
        const thick = 0.7 + rand() * 2.2;
        const bright = rand() > 0.45;
        gCol.fillStyle = bright ? streak : dark;
        gCol.globalAlpha = 0.04 + rand() * 0.11;
        gBump.fillStyle = bright ? '#B8B8B8' : '#4A4A4A';
        gBump.globalAlpha = 0.08 + rand() * 0.18;
        gRough.fillStyle = bright ? '#383838' : '#7E7E7E';
        gRough.globalAlpha = 0.08 + rand() * 0.16;

        if (vertical) {
            gCol.fillRect(pos, start, thick, len);
            gBump.fillRect(pos, start, thick, len);
            gRough.fillRect(pos, start, thick, len);
        } else {
            gCol.fillRect(start, pos, len, thick);
            gBump.fillRect(start, pos, len, thick);
            gRough.fillRect(start, pos, len, thick);
        }
    }

    // Subtle oil/wear gradient bands
    gCol.globalAlpha = 0.12;
    for (let i = 0; i < 8; i++) {
        const p = rand() * w;
        const grad = gCol.createLinearGradient(p - 40, 0, p + 40, 0);
        grad.addColorStop(0, 'rgba(30,34,40,0)');
        grad.addColorStop(0.5, 'rgba(30,34,40,0.45)');
        grad.addColorStop(1, 'rgba(30,34,40,0)');
        gCol.fillStyle = grad;
        gCol.fillRect(p - 40, 0, 80, h);
    }

    const toTex = (canvas, isColor = false) => {
        const t = new THREE.CanvasTexture(canvas);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        if (isColor) t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        return t;
    };
    return {
        map: toTex(cCol, true),
        bumpMap: toTex(cBump, false),
        roughnessMap: toTex(cRough, false)
    };
}

function createConcreteMaps({ base = '#3A4049', seed = 202 } = {}) {
    const w = 512, h = 512;
    const cCol = makeCanvas(w, h);
    const gCol = cCol.getContext('2d');
    const cBump = makeCanvas(w, h);
    const gBump = cBump.getContext('2d');
    const rand = seededRand(seed);

    gCol.fillStyle = base;
    gCol.fillRect(0, 0, w, h);
    gBump.fillStyle = '#808080';
    gBump.fillRect(0, 0, w, h);

    // Aggregate speckle & mottled concrete stains
    for (let i = 0; i < 3200; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 1 + rand() * 5;
        const v = rand() > 0.5 ? 255 : 15;
        gCol.fillStyle = `rgba(${v},${v},${v},${(0.015 + rand() * 0.045).toFixed(3)})`;
        gCol.fillRect(x, y, r, r);
        gBump.fillStyle = `rgba(${v},${v},${v},${(0.04 + rand() * 0.1).toFixed(3)})`;
        gBump.fillRect(x, y, r, r);
    }

    // Horizontal formwork seam & tie-rod cone holes
    gCol.fillStyle = 'rgba(18, 20, 24, 0.55)';
    gCol.fillRect(0, 0, w, 6);
    gCol.fillRect(0, h * 0.5, w, 4);
    gBump.fillStyle = '#202020';
    gBump.fillRect(0, 0, w, 6);
    gBump.fillRect(0, h * 0.5, w, 4);

    for (const y of [h * 0.25, h * 0.75]) {
        for (const x of [w * 0.2, w * 0.5, w * 0.8]) {
            gCol.beginPath();
            gCol.arc(x, y, 6.5, 0, Math.PI * 2);
            gCol.fillStyle = 'rgba(18,20,24,0.68)';
            gCol.fill();
            gBump.beginPath();
            gBump.arc(x, y, 6.5, 0, Math.PI * 2);
            gBump.fillStyle = '#181818';
            gBump.fill();
        }
    }

    const toTex = (canvas, isColor = false) => {
        const t = new THREE.CanvasTexture(canvas);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        if (isColor) t.colorSpace = THREE.SRGBColorSpace;
        return t;
    };
    return { map: toTex(cCol, true), bumpMap: toTex(cBump, false) };
}

function createWireRopeMaps({ seed = 303 } = {}) {
    const w = 256, h = 256;
    const cCol = makeCanvas(w, h);
    const gCol = cCol.getContext('2d');
    const cBump = makeCanvas(w, h);
    const gBump = cBump.getContext('2d');
    const rand = seededRand(seed);

    gCol.fillStyle = '#58606B';
    gCol.fillRect(0, 0, w, h);
    gBump.fillStyle = '#505050';
    gBump.fillRect(0, 0, w, h);

    // Helical braided steel strands
    const strands = 8;
    for (let i = -strands; i < strands * 2; i++) {
        const x0 = (i / strands) * w;
        const gradCol = gCol.createLinearGradient(x0, 0, x0 + w / strands, 0);
        gradCol.addColorStop(0.0, '#30363E');
        gradCol.addColorStop(0.45, '#AEB8C4');
        gradCol.addColorStop(0.62, '#D0D8E2');
        gradCol.addColorStop(1.0, '#323840');
        gCol.strokeStyle = gradCol;
        gCol.lineWidth = w / strands - 2;
        gCol.beginPath();
        gCol.moveTo(x0, -20);
        gCol.lineTo(x0 + w * 0.5, h + 20);
        gCol.stroke();

        gBump.strokeStyle = '#E6E6E6';
        gBump.lineWidth = w / strands - 4;
        gBump.beginPath();
        gBump.moveTo(x0, -20);
        gBump.lineTo(x0 + w * 0.5, h + 20);
        gBump.stroke();
    }

    // Subtle grease & steel micro-noise
    for (let i = 0; i < 400; i++) {
        gCol.fillStyle = `rgba(20,24,28,${(rand() * 0.14).toFixed(3)})`;
        gCol.fillRect(rand() * w, rand() * h, 3, 8);
    }

    const toTex = (canvas, isColor = false) => {
        const t = new THREE.CanvasTexture(canvas);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(1, 18);
        if (isColor) t.colorSpace = THREE.SRGBColorSpace;
        return t;
    };
    return { map: toTex(cCol, true), bumpMap: toTex(cBump, false) };
}

function createKnurledMetalMaps({ base = '#A78D66', hi = '#D8C29B', dark = '#4A3D2B' } = {}) {
    const w = 256, h = 256;
    const cCol = makeCanvas(w, h);
    const gCol = cCol.getContext('2d');
    const cBump = makeCanvas(w, h);
    const gBump = cBump.getContext('2d');

    gCol.fillStyle = base;
    gCol.fillRect(0, 0, w, h);
    gBump.fillStyle = '#404040';
    gBump.fillRect(0, 0, w, h);

    // Crisp industrial horizontal gripping serrations + diamond cross-hatch
    const step = 16;
    for (let y = 0; y < h; y += step) {
        gCol.fillStyle = hi;
        gCol.fillRect(0, y, w, 5);
        gCol.fillStyle = dark;
        gCol.fillRect(0, y + 6, w, 4);
        gBump.fillStyle = '#F0F0F0';
        gBump.fillRect(0, y, w, 6);
        gBump.fillStyle = '#181818';
        gBump.fillRect(0, y + 7, w, 5);
    }
    gBump.strokeStyle = 'rgba(20,20,20,0.45)';
    gBump.lineWidth = 2;
    for (let x = -h; x < w + h; x += 20) {
        gBump.beginPath();
        gBump.moveTo(x, 0);
        gBump.lineTo(x + h, h);
        gBump.stroke();
    }

    const toTex = (canvas, isColor = false) => {
        const t = new THREE.CanvasTexture(canvas);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(1.5, 2.5);
        if (isColor) t.colorSpace = THREE.SRGBColorSpace;
        return t;
    };
    return { map: toTex(cCol, true), bumpMap: toTex(cBump, false) };
}

function createHazardStripeTexture({ label = '' } = {}) {
    const w = 1024, h = 128;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const rand = seededRand(404);

    g.fillStyle = '#CFA032';
    g.fillRect(0, 0, w, h);

    g.fillStyle = '#23262C';
    const step = 92;
    for (let x = -h * 2; x < w + h * 2; x += step) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + 42, 0);
        g.lineTo(x + 42 - h * 0.85, h);
        g.lineTo(x - h * 0.85, h);
        g.closePath();
        g.fill();
    }

    // Subtle industrial scuff marks so it looks used, never sterile plastic
    for (let i = 0; i < 420; i++) {
        g.fillStyle = rand() > 0.5 ? 'rgba(255,245,220,0.08)' : 'rgba(18,20,24,0.16)';
        g.fillRect(rand() * w, rand() * h, 3 + rand() * 18, 1.5 + rand() * 3);
    }

    if (label) {
        g.fillStyle = 'rgba(24,26,30,0.92)';
        g.fillRect(w * 0.36, h * 0.16, w * 0.28, h * 0.68);
        g.strokeStyle = 'rgba(232,227,217,0.35)';
        g.lineWidth = 3;
        g.strokeRect(w * 0.36 + 2, h * 0.16 + 2, w * 0.28 - 4, h * 0.68 - 4);
        g.fillStyle = '#EBE6DC';
        g.font = '700 38px monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(label, w * 0.5, h * 0.53);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function createCastIronMaps({ base = '#3A434E', stencil = '', accentBar = '#4B7D72', seed = 505 } = {}) {
    const w = 512, h = 512;
    const cCol = makeCanvas(w, h);
    const gCol = cCol.getContext('2d');
    const cBump = makeCanvas(w, h);
    const gBump = cBump.getContext('2d');
    const rand = seededRand(seed);

    gCol.fillStyle = base;
    gCol.fillRect(0, 0, w, h);
    gBump.fillStyle = '#808080';
    gBump.fillRect(0, 0, w, h);

    // Sand-cast micro pitting
    for (let i = 0; i < 4500; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 1 + rand() * 2.5;
        const bright = rand() > 0.5;
        gCol.fillStyle = bright ? 'rgba(220,230,240,0.035)' : 'rgba(12,14,18,0.06)';
        gCol.fillRect(x, y, r, r);
        gBump.fillStyle = bright ? 'rgba(210,210,210,0.12)' : 'rgba(30,30,30,0.14)';
        gBump.fillRect(x, y, r, r);
    }

    // Machined paint stripe & crisp industrial stencil
    if (accentBar) {
        gCol.fillStyle = accentBar;
        gCol.fillRect(0, 44, w, 46);
    }
    if (stencil) {
        gCol.fillStyle = 'rgba(235, 232, 224, 0.78)';
        gCol.font = '700 28px monospace';
        gCol.fillText(stencil, 34, 78);
    }

    const toTex = (canvas, isColor = false) => {
        const t = new THREE.CanvasTexture(canvas);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        if (isColor) t.colorSpace = THREE.SRGBColorSpace;
        return t;
    };
    return { map: toTex(cCol, true), bumpMap: toTex(cBump, false) };
}

function projectToScreen(vec3, camera, w, h) {
    const v = vec3.clone().project(camera);
    return {
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h
    };
}

function setupLighting(scene, preset = 'workshop', opts = {}) {
    const configs = {
        workshop: {
            bg: '#273344',
            fog: { color: '#273344', near: 11.0, far: 26.0 },
            hemi: ['#DCEBFF', '#384354', 1.45],
            key: ['#FFF6E8', 3.1, [3.8, 6.8, 5.4]],
            fill: ['#A6C8F8', 1.35, [-4.2, 3.8, 4.6]],
            rim: ['#7EB8FF', 1.65, [-3.5, 4.0, -3.5]],
            accent: ['#FF9259', 1.7, 11.0, [1.8, 1.9, 2.8]]
        },
        hoistway: {
            bg: '#141920',
            fogExp2: { color: '#141920', density: 0.042 },
            hemi: ['#B4CBE4', '#2C2A27', 1.05],
            key: ['#EBF3FF', 2.8, [2.2, 8.2, 6.0]],
            fill: ['#B0C8E8', 1.05, [3.0, 2.5, 4.5]],
            rim: ['#86A9D4', 1.95, [-5.5, 4.2, 4.5]],
            accent: ['#FF9638', 1.5, 14.0, [0.0, 2.2, 1.8]]
        },
        tarmac: {
            bg: '#202733',
            fog: { color: '#202733', near: 12.0, far: 30.0 },
            hemi: ['#E6F0FF', '#3A3E46', 1.55],
            key: ['#FFF1DA', 3.25, [5.0, 7.5, 5.5]],
            fill: ['#9DBCE6', 1.25, [-4.5, 3.0, 4.2]],
            rim: ['#FFAE70', 1.5, [-4.0, 4.2, -3.8]],
            accent: ['#FF7B38', 1.8, 12.0, [1.2, 1.4, 2.4]]
        },
        studio: {
            bg: '#1D222B',
            fog: null,
            hemi: ['#E8EEF6', '#2E3440', 1.35],
            key: ['#FFFFFF', 2.9, [4.0, 6.5, 5.5]],
            fill: ['#B8CBE0', 1.2, [-4.0, 3.5, 4.0]],
            rim: ['#9AC2F2', 1.5, [-3.0, 4.5, -4.0]],
            accent: ['#E8EBF0', 0.9, 10.0, [2.0, 2.0, 3.0]]
        }
    };

    const cfg = configs[preset] || configs.workshop;
    const bgHex = opts.bg || cfg.bg;
    scene.background = new THREE.Color(bgHex);
    if (opts.fog !== false) {
        if (cfg.fogExp2) {
            scene.fog = new THREE.FogExp2(cfg.fogExp2.color, cfg.fogExp2.density);
        } else if (cfg.fog) {
            scene.fog = new THREE.Fog(cfg.fog.color, cfg.fog.near, cfg.fog.far);
        }
    }

    const hemi = new THREE.HemisphereLight(cfg.hemi[0], cfg.hemi[1], cfg.hemi[2]);
    const key = new THREE.DirectionalLight(cfg.key[0], cfg.key[1]);
    key.position.set(cfg.key[2][0], cfg.key[2][1], cfg.key[2][2]);
    key.castShadow = opts.shadows !== false;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 22;
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 5;
    key.shadow.camera.bottom = -4;
    key.shadow.bias = -0.0005;

    const fill = new THREE.DirectionalLight(cfg.fill[0], cfg.fill[1]);
    fill.position.set(cfg.fill[2][0], cfg.fill[2][1], cfg.fill[2][2]);

    const rim = new THREE.DirectionalLight(cfg.rim[0], cfg.rim[1]);
    rim.position.set(cfg.rim[2][0], cfg.rim[2][1], cfg.rim[2][2]);

    const accent = new THREE.PointLight(cfg.accent[0], cfg.accent[1], cfg.accent[2]);
    accent.position.set(cfg.accent[3][0], cfg.accent[3][1], cfg.accent[3][2]);

    scene.add(hemi, key, fill, rim, accent);
    return { hemi, key, fill, rim, accent };
}

function createStandardMaterials(opts = {}) {
    const {
        seedOffset = 0,
        castStencil = '',
        castAccent = '#EE5D3E',
        hazardLabel = ''
    } = opts;

    const chromeMaps = createBrushedMetalMaps({
        base: '#DCE3EC', streak: '#F0F4F8', dark: '#9CA6B5', seed: 104 + seedOffset, vertical: false
    });
    const darkSteelMaps = createBrushedMetalMaps({
        base: '#4C5665', streak: '#677487', dark: '#343B46', seed: 204 + seedOffset, vertical: false
    });
    const castMaps = createCastIronMaps({
        base: '#464F5E', stencil: castStencil, accentBar: castAccent, seed: 304 + seedOffset
    });
    const knurlMaps = createKnurledMetalMaps({
        base: '#3D4553', hi: '#6D7A8E', dark: '#272D36'
    });
    const concreteMaps = createConcreteMaps({ base: '#3A4352', seed: 404 + seedOffset });
    const hazardTex = createHazardStripeTexture({ label: hazardLabel });

    return {
        chrome: new THREE.MeshStandardMaterial({
            map: chromeMaps.map, bumpMap: chromeMaps.bumpMap, bumpScale: 0.012,
            roughnessMap: chromeMaps.roughnessMap, metalness: 0.92, roughness: 0.22
        }),
        darkSteel: new THREE.MeshStandardMaterial({
            map: darkSteelMaps.map, bumpMap: darkSteelMaps.bumpMap, bumpScale: 0.018,
            roughnessMap: darkSteelMaps.roughnessMap, metalness: 0.78, roughness: 0.42
        }),
        castIron: new THREE.MeshStandardMaterial({
            map: castMaps.map, bumpMap: castMaps.bumpMap, bumpScale: 0.035,
            metalness: 0.55, roughness: 0.68
        }),
        knurled: new THREE.MeshStandardMaterial({
            map: knurlMaps.map, bumpMap: knurlMaps.bumpMap, bumpScale: 0.045,
            metalness: 0.65, roughness: 0.48
        }),
        brass: new THREE.MeshStandardMaterial({
            color: '#D4A84E', metalness: 0.88, roughness: 0.28
        }),
        concrete: new THREE.MeshStandardMaterial({
            map: concreteMaps.map, bumpMap: concreteMaps.bumpMap, bumpScale: 0.028,
            metalness: 0.22, roughness: 0.78
        }),
        hazard: new THREE.MeshStandardMaterial({
            map: hazardTex, roughness: 0.55, metalness: 0.15
        }),
        redTool: new THREE.MeshStandardMaterial({
            color: '#C9442E', metalness: 0.35, roughness: 0.38
        })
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

function createSparks(opts = {}) {
    const {
        count = 36,
        seed = 42,
        color = '#FFB84D',
        streakLen = 0.26,
        gravity = 9.2
    } = opts;

    const rand = seededRand(seed);
    const geom = new THREE.CylinderGeometry(0.004, 0.009, streakLen, 6);
    const group = new THREE.Group();
    const sparks = [];
    const upVec = new THREE.Vector3(0, 1, 0);
    const velVec = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.visible = false;
        group.add(mesh);
        sparks.push({
            mesh,
            mat,
            vx: (rand() - 0.5) * 6.8,
            vy: 1.4 + rand() * 5.6,
            vz: (rand() - 0.35) * 4.4,
            t0: rand() * 0.16,
            life: 0.38 + rand() * 0.54,
            len: 0.55 + rand() * 1.25
        });
    }

    function update(t, burstStartSec = 0, intensity = 1.0, origin = [0, 0, 0]) {
        const k = Math.max(0, Math.min(1, intensity));
        if (k <= 0.01) {
            group.visible = false;
            return;
        }
        group.visible = true;
        group.position.set(origin[0], origin[1], origin[2]);
        for (let i = 0; i < sparks.length; i++) {
            const s = sparks[i];
            const dt = t - burstStartSec - s.t0;
            if (dt <= 0 || dt > s.life) {
                s.mesh.visible = false;
                continue;
            }
            const u = dt / s.life;
            s.mesh.visible = true;
            s.mesh.position.set(
                s.vx * dt,
                s.vy * dt - 0.5 * gravity * dt * dt,
                s.vz * dt
            );
            velVec.set(s.vx, s.vy - gravity * dt, s.vz).normalize();
            s.mesh.quaternion.setFromUnitVectors(upVec, velVec);
            s.mesh.scale.set(1, s.len * (1 - u * 0.45), 1);
            s.mat.opacity = (1 - u * u) * 0.92 * k;
        }
    }

    return { group, update };
}

function buildIndustrialEnvMap(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#151920');

    // Overhead fluorescent strips & industrial side bounce cards for realistic metallic speculars
    const stripGeo = new THREE.PlaneGeometry(14, 1.8);
    const topStrip = new THREE.Mesh(stripGeo, new THREE.MeshBasicMaterial({ color: '#DDE8F6', side: THREE.DoubleSide }));
    topStrip.position.set(0, 8, 1);
    topStrip.rotation.x = Math.PI * 0.5;
    envScene.add(topStrip);

    const sideWarm = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 10),
        new THREE.MeshBasicMaterial({ color: '#5A4A38', side: THREE.DoubleSide })
    );
    sideWarm.position.set(-9, 2, 2);
    sideWarm.rotation.y = Math.PI * 0.5;
    envScene.add(sideWarm);

    const sideCool = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 10),
        new THREE.MeshBasicMaterial({ color: '#4B637E', side: THREE.DoubleSide })
    );
    sideCool.position.set(9, 2, 2);
    sideCool.rotation.y = -Math.PI * 0.5;
    envScene.add(sideCool);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
}

// ---------------------------------------------------------------------------
// Deterministic Optical Film Overlay (Vignette + Fine 35mm Grain + Optional Heat Bloom)
// ---------------------------------------------------------------------------
function createOpticalPass(fxCanvas, w, h) {
    fxCanvas.width = w;
    fxCanvas.height = h;
    const ctx = fxCanvas.getContext('2d');

    // Pre-generate 6 deterministic tileable grain plates (fast zero-flicker organic sensor texture)
    const grainSize = 256;
    const grainTiles = [];
    for (let k = 0; k < 6; k++) {
        const gc = makeCanvas(grainSize, grainSize);
        const gg = gc.getContext('2d');
        const img = gg.createImageData(grainSize, grainSize);
        const rand = seededRand(9001 + k * 77);
        for (let i = 0; i < img.data.length; i += 4) {
            const v = Math.floor(110 + (rand() - 0.5) * 65);
            img.data[i] = v;
            img.data[i + 1] = v;
            img.data[i + 2] = v;
            img.data[i + 3] = 20;
        }
        gg.putImageData(img, 0, 0);
        grainTiles.push(gc);
    }

    return function drawOptical(frameIdx, fxState = {}) {
        ctx.clearRect(0, 0, w, h);

        // Optional radial heat/spark lens flare bloom (projected from 3D world position!)
        if (fxState.flare && fxState.flare.intensity > 0.01) {
            const { x, y, radius = 260, intensity = 0.5, color = '255, 165, 68' } = fxState.flare;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const g = ctx.createRadialGradient(x, y, 4, x, y, radius);
            g.addColorStop(0.0, `rgba(255, 240, 200, ${(intensity * 0.72).toFixed(3)})`);
            g.addColorStop(0.28, `rgba(${color}, ${(intensity * 0.44).toFixed(3)})`);
            g.addColorStop(1.0, `rgba(${color}, 0)`);
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);

            // Subtle anamorphic horizontal lens streak on peak flash
            if (intensity > 0.25) {
                const sg = ctx.createLinearGradient(x - radius * 1.4, y, x + radius * 1.4, y);
                sg.addColorStop(0, `rgba(${color}, 0)`);
                sg.addColorStop(0.5, `rgba(255, 215, 145, ${(intensity * 0.34).toFixed(3)})`);
                sg.addColorStop(1, `rgba(${color}, 0)`);
                ctx.fillStyle = sg;
                ctx.fillRect(x - radius * 1.4, y - 5, radius * 2.8, 10);
            }
            ctx.restore();
        }

        // Optional red emergency strobe wash around frame periphery
        if (fxState.strobe && fxState.strobe > 0.01) {
            const rg = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
            rg.addColorStop(0, 'rgba(230, 55, 35, 0)');
            rg.addColorStop(1, `rgba(230, 55, 35, ${(fxState.strobe * 0.22).toFixed(3)})`);
            ctx.fillStyle = rg;
            ctx.fillRect(0, 0, w, h);
        }

        // Subtle documentary lens vignette
        const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, Math.min(w, h) * 0.28, w * 0.5, h * 0.5, Math.max(w, h) * 0.74);
        vig.addColorStop(0.0, 'rgba(10, 12, 16, 0)');
        vig.addColorStop(0.75, 'rgba(10, 12, 16, 0.16)');
        vig.addColorStop(1.0, 'rgba(10, 12, 16, 0.54)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);

        // Fine organic 35mm sensor grain (deterministic per frame)
        const tile = grainTiles[Math.abs(frameIdx) % grainTiles.length];
        const pat = ctx.createPattern(tile, 'repeat');
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
    };
}

// ---------------------------------------------------------------------------
// Main Clip Runner Boot
// ---------------------------------------------------------------------------
async function init() {
    const mod = await import(`/projects/${encodeURIComponent(project)}/clips.js?v=${Date.now()}`);
    if (typeof mod.createClips !== 'function') {
        throw new Error(`projects/${project}/clips.js must export createClips({ THREE, pbr })`);
    }

    const pbr = {
        seededRand,
        createBrushedMetalMaps,
        createConcreteMaps,
        createWireRopeMaps,
        createKnurledMetalMaps,
        createHazardStripeTexture,
        createCastIronMaps,
        projectToScreen,
        setupLighting,
        createStandardMaterials,
        addHexBolt,
        createSparks
    };

    const defs = mod.createClips({ THREE, pbr });
    const spec = defs[clipId] || Object.values(defs)[0];
    if (!spec) {
        throw new Error(`Clip "${clipId}" not found in projects/${project}/clips.js`);
    }

    const width = spec.width || 960;
    const height = spec.height || 540;
    const fps = spec.fps || 24;
    const duration = spec.duration || 5.0;

    const wrap = document.getElementById('clip-wrap');
    wrap.style.width = `${width}px`;
    wrap.style.height = `${height}px`;

    const glCanvas = document.getElementById('clip-gl');
    const fxCanvas = document.getElementById('clip-fx');

    const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = spec.exposure ?? 1.16;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const envMap = buildIndustrialEnvMap(renderer);
    const drawOptical = createOpticalPass(fxCanvas, width, height);

    const instance = spec.build({ THREE, pbr, width, height, envMap });
    instance.scene.environment = envMap;

    function renderClipFrame(t, frameIdx = 0) {
        const fxState = instance.update(t, instance.camera, width, height) || {};
        renderer.render(instance.scene, instance.camera);
        drawOptical(frameIdx, fxState);
        renderer.getContext().finish();
    }

    window.__CLIP_META__ = { id: clipId, width, height, fps, duration };
    window.renderClipFrame = renderClipFrame;

    renderClipFrame(0, 0);
    window.__CLIP_READY__ = true;
}

init().catch((err) => {
    console.error('[clipRunner] Error:', err);
    window.__CLIP_ERROR__ = err.message;
});
