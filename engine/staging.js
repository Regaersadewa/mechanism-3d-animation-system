// engine/staging.js
// Adaptive 3D Staging Platform & Topic/Theme-Matched Background Props
// 100% deterministic, zero-collision with mech.root, auto-detects custom pedestals.

export const STAGING_PRESETS = [
    'gas_station',
    'workshop_bench',
    'drafting_desk',
    'blueprint_rig',
    'ceramic_plumbing',
    'outdoor_cargo'
];

const TOPIC_RULES = [
    { preset: 'gas_station', re: /\b(gas|pump|nozzle|fuel|petrol|diesel|spbu|venturi)\b/i },
    { preset: 'ceramic_plumbing', re: /\b(toilet|float|plumb|water|faucet|flush|cistern|siphon)\b/i },
    { preset: 'blueprint_rig', re: /\b(elevator|hoist|hoistway|lift|crane|governor|winch|hydraulic|turbine)\b/i },
    { preset: 'drafting_desk', re: /\b(pen|click|clock|watch|escapement|horolog|calligraph)\b/i },
    { preset: 'outdoor_cargo', re: /\b(cargo|climb|carabiner|camp|trail|tent|hike)\b/i },
    { preset: 'workshop_bench', re: /\b(wrench|torque|ratchet|strap|bike|freehub|gear|clutch|brake|engine|piston|bolt|lock)\b/i }
];

const THEME_FALLBACK = {
    workshop_slate: 'workshop_bench',
    blueprint_dark: 'blueprint_rig',
    drafting_paper: 'drafting_desk',
    editorial_cream: 'drafting_desk',
    ceramic_studio: 'ceramic_plumbing',
    outdoor_sage: 'outdoor_cargo'
};

export function resolveStagingConfig(blueprint = {}, theme = {}, project = '') {
    const raw = blueprint.staging;
    if (raw === false || (raw && raw.enabled === false) || (raw && raw.preset === 'none')) {
        return { enabled: false, preset: 'none', props: false };
    }

    const cfg = (raw && typeof raw === 'object') ? raw : {};
    let preset = typeof cfg.preset === 'string' && cfg.preset !== 'auto' ? cfg.preset : null;

    if (!preset || !STAGING_PRESETS.includes(preset)) {
        const corpus = [
            project || '',
            blueprint.title || '',
            blueprint.titleBlock?.title || '',
            blueprint.titleBlock?.subtitle || '',
            ...Object.values(blueprint.systems || {})
        ].join(' ');

        for (const rule of TOPIC_RULES) {
            if (rule.re.test(corpus)) {
                preset = rule.preset;
                break;
            }
        }
    }

    if (!preset) {
        preset = THEME_FALLBACK[theme.name] || (theme.isDark ? 'workshop_bench' : 'drafting_desk');
    }

    return {
        enabled: true,
        preset,
        props: cfg.props !== false,
        width: typeof cfg.width === 'number' ? cfg.width : null,
        depth: typeof cfg.depth === 'number' ? cfg.depth : null,
        baseY: typeof cfg.baseY === 'number' ? cfg.baseY : null
    };
}

function getStagePalette(theme, preset) {
    const isDark = Boolean(theme.isDark);
    const isBlueprint = theme.name === 'blueprint_dark';

    if (isBlueprint) {
        return {
            deckTop: '#364A66',
            deckSide: '#2B3B52',
            trim: '#628AB8',
            hazardA: '#CFA855',
            hazardB: '#2E3B4E',
            propMain: '#2E405A',
            propDark: '#26364D',
            propAccent: '#6DA2DC',
            brass: '#B89A58'
        };
    }

    if (isDark) {
        return {
            deckTop: '#464F5D',
            deckSide: '#383F4B',
            trim: '#6B7585',
            hazardA: '#D9AA46',
            hazardB: '#383E48',
            propMain: '#3D4450',
            propDark: '#353B45',
            propAccent: preset === 'gas_station' ? '#C99B42' : '#7C8798',
            brass: '#BD9B52'
        };
    }

    // Light themes (drafting_paper, editorial_cream, ceramic_studio, outdoor_sage)
    if (preset === 'ceramic_plumbing') {
        return {
            deckTop: '#D4DFE4',
            deckSide: '#B9C8D0',
            trim: '#7D95A3',
            hazardA: '#D6AA4F',
            hazardB: '#48545E',
            propMain: '#C7D5DC',
            propDark: '#9EB2BD',
            propAccent: '#5B9CA0',
            brass: '#C4A258'
        };
    }

    if (preset === 'outdoor_cargo') {
        return {
            deckTop: '#CFC6B4',
            deckSide: '#ABA08C',
            trim: '#756F62',
            hazardA: '#D4A140',
            hazardB: '#444642',
            propMain: '#C2B9A6',
            propDark: '#9E9685',
            propAccent: '#6A8E7A',
            brass: '#BD9A50'
        };
    }

    return {
        deckTop: '#D4CEC2',
        deckSide: '#B7B0A2',
        trim: '#7B828E',
        hazardA: '#D4A442',
        hazardB: '#434A54',
        propMain: '#CAC4B8',
        propDark: '#A9A295',
        propAccent: '#697A9C',
        brass: '#C4A154'
    };
}

export function createEpisodeStaging({ THREE, blueprint, theme, project, mech, createCelMaterial }) {
    const cfg = resolveStagingConfig(blueprint, theme, project);
    const group = new THREE.Group();
    group.name = 'engine_staging';

    if (!cfg.enabled) {
        return {
            group,
            config: cfg,
            platformTopY: mech.metrics?.baseY ?? 0,
            update() {}
        };
    }

    // Measure mechanism bounds & character anchors at frame 0 (non-destructive)
    mech.root.updateMatrixWorld(true);
    const mechBox = new THREE.Box3().setFromObject(mech.root);
    const mechSize = new THREE.Vector3();
    const mechCenter = new THREE.Vector3();
    if (!mechBox.isEmpty()) {
        mechBox.getSize(mechSize);
        mechBox.getCenter(mechCenter);
    } else {
        mechSize.set(4.0, 3.6, 1.2);
        mechCenter.set(0, 1.8, 0);
    }

    const anchors = mech.dynamicAnchors || {};
    const fl = anchors.floor_left;
    const fr = anchors.floor_right;

    let minX = mechBox.isEmpty() ? -2.2 : mechBox.min.x;
    let maxX = mechBox.isEmpty() ? 2.2 : mechBox.max.x;
    let maxZ = mechBox.isEmpty() ? 0.6 : mechBox.max.z;
    let minZ = mechBox.isEmpty() ? -0.6 : mechBox.min.z;

    if (fl) {
        minX = Math.min(minX, fl.x - 0.65);
        maxX = Math.max(maxX, fl.x + 0.65);
        maxZ = Math.max(maxZ, fl.z + 0.45);
    }
    if (fr) {
        minX = Math.min(minX, fr.x - 0.65);
        maxX = Math.max(maxX, fr.x + 0.65);
        maxZ = Math.max(maxZ, fr.z + 0.45);
    }

    const metricBaseY = typeof mech.metrics?.baseY === 'number' ? mech.metrics.baseY : mechBox.min.y;
    const floorAnchorY = fl ? fl.y : fr ? fr.y : metricBaseY;

    // Detect if scene.js already constructed its own elevated pedestal on top of baseY (e.g. Ep. 01 cutting mat)
    const hasCustomStage =
        Boolean(mech.metrics?.hasCustomStage) ||
        (Number.isFinite(floorAnchorY) && Number.isFinite(metricBaseY) && (floorAnchorY - metricBaseY) > 0.05);

    const platformTopY = cfg.baseY !== null
        ? cfg.baseY
        : hasCustomStage
            ? metricBaseY - 0.015
            : Math.min(metricBaseY, floorAnchorY);

    const stageCenterX = (minX + maxX) * 0.5;
    const stageW = cfg.width ?? Math.max(5.6, (maxX - minX) + 1.35);
    const frontZ = Math.max(0.85, maxZ + 0.25);
    const rearZ = Math.min(-1.55, minZ - 1.15);
    const stageD = cfg.depth ?? Math.max(2.3, frontZ - rearZ);
    const stageCenterZ = frontZ - stageD * 0.5;
    const slabH = hasCustomStage ? 0.16 : 0.26;
    const propZ = rearZ + 0.32;
    const propBaseY = platformTopY;
    const propH = Math.max(3.2, Math.min(5.6, mechSize.y * 0.96));

    const sp = getStagePalette(theme, cfg.preset);

    function makeMat(hex, finish = 'matte') {
        return createCelMaterial({
            baseHex: hex,
            targetHex: hex,
            system: 'neutral',
            finish,
            isCuttable: false,
            rimStrength: theme.isDark ? 0.14 : 0.08
        });
    }

    function addBox(parent, w, h, d, matPair, x, y, z, rotY = 0, rotZ = 0) {
        const geom = new THREE.BoxGeometry(w, h, d);
        const mesh = new THREE.Mesh(geom, matPair.mat);
        mesh.userData.ndMat = matPair.ndMat;
        mesh.position.set(x, y, z);
        mesh.rotation.set(0, rotY, rotZ);
        parent.add(mesh);
        return mesh;
    }

    function addCyl(parent, rTop, rBot, h, segs, matPair, x, y, z, rotX = 0, rotZ = 0) {
        const geom = new THREE.CylinderGeometry(rTop, rBot, h, segs);
        const mesh = new THREE.Mesh(geom, matPair.mat);
        mesh.userData.ndMat = matPair.ndMat;
        mesh.position.set(x, y, z);
        mesh.rotation.set(rotX, 0, rotZ);
        parent.add(mesh);
        return mesh;
    }

    const mDeckTop = makeMat(sp.deckTop, 'matte');
    const mDeckSide = makeMat(sp.deckSide, 'metal');
    const mTrim = makeMat(sp.trim, 'metal');
    const mHazA = makeMat(sp.hazardA, 'matte');
    const mHazB = makeMat(sp.hazardB, 'matte');
    const mPropMain = makeMat(sp.propMain, 'matte');
    const mPropDark = makeMat(sp.propDark, 'matte');
    const mPropAccent = makeMat(sp.propAccent, 'metal');
    const mBrass = makeMat(sp.brass, 'metallic');

    // ── 1. GROUNDED 3D STAGING PLATFORM / WORKBENCH DECK ────────────────────────
    const deckGroup = new THREE.Group();
    group.add(deckGroup);

    // Main structural slab + recessed top working mat (strictly non-coplanar to prevent floor Z-fighting!)
    if (!hasCustomStage) {
        const matH = 0.032;
        const bodyH = Math.max(0.08, slabH - matH);
        addBox(
            deckGroup,
            stageW,
            bodyH,
            stageD,
            mDeckSide,
            stageCenterX,
            platformTopY - matH - bodyH * 0.5,
            stageCenterZ
        );
        addBox(
            deckGroup,
            stageW - 0.18,
            matH,
            stageD - 0.18,
            mDeckTop,
            stageCenterX,
            platformTopY - matH * 0.5,
            stageCenterZ
        );
    } else {
        addBox(deckGroup, stageW, slabH, stageD, mDeckSide, stageCenterX, platformTopY - slabH * 0.5, stageCenterZ);
    }

    // Lower plinth base skirt for strong architectural silhouette
    addBox(
        deckGroup,
        stageW - 0.28,
        0.14,
        stageD - 0.24,
        mPropDark,
        stageCenterX,
        platformTopY - slabH - 0.07,
        stageCenterZ
    );

    // Corner tie-down bolts on front corners of deck
    const cornerOffX = stageW * 0.5 - 0.24;
    const cornerBoltZ = frontZ - 0.18;
    for (const sx of [-1, 1]) {
        addCyl(deckGroup, 0.06, 0.06, 0.05, 6, mTrim, stageCenterX + sx * cornerOffX, platformTopY + 0.01, cornerBoltZ);
    }

    // Front fascia accent tailored per preset
    const fasciaY = platformTopY - slabH * 0.5;
    const fasciaZ = frontZ + 0.015;

    if (cfg.preset === 'gas_station' || cfg.preset === 'outdoor_cargo') {
        // Diagonal yellow-charcoal SPBU / safety hazard stripe strip across front lip
        const stripW = stageW - 0.36;
        const stripH = Math.min(0.14, slabH * 0.58);
        addBox(deckGroup, stripW, stripH, 0.03, mHazB, stageCenterX, fasciaY, fasciaZ);

        const stripeCount = Math.max(8, Math.floor(stripW / 0.44));
        const pitch = stripW / stripeCount;
        const barW = pitch * 0.48;
        for (let i = 0; i < stripeCount; i++) {
            const x0 = stageCenterX - stripW * 0.5 + (i + 0.5) * pitch;
            const sh = new THREE.Shape();
            const skew = stripH * 0.35;
            sh.moveTo(-barW * 0.5 - skew * 0.5, -stripH * 0.48);
            sh.lineTo(barW * 0.5 - skew * 0.5, -stripH * 0.48);
            sh.lineTo(barW * 0.5 + skew * 0.5, stripH * 0.48);
            sh.lineTo(-barW * 0.5 + skew * 0.5, stripH * 0.48);
            sh.closePath();
            const g = new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: false });
            const m = new THREE.Mesh(g, mHazA.mat);
            m.userData.ndMat = mHazA.ndMat;
            m.position.set(x0, fasciaY, fasciaZ + 0.01);
            deckGroup.add(m);
        }
    } else if (cfg.preset === 'drafting_desk' && !hasCustomStage) {
        // Brass-pinned ruler strip across front edge of drafting deck
        const rulerW = stageW * 0.72;
        addBox(deckGroup, rulerW, 0.04, 0.16, mBrass, stageCenterX, platformTopY + 0.015, frontZ - 0.14);
        const ticks = 12;
        for (let i = 0; i <= ticks; i++) {
            const tx = stageCenterX - rulerW * 0.46 + (i / ticks) * rulerW * 0.92;
            const th = i % 3 === 0 ? 0.08 : 0.045;
            addBox(deckGroup, 0.025, 0.018, th, mHazB, tx, platformTopY + 0.035, frontZ - 0.16);
        }
    } else if (cfg.preset === 'blueprint_rig') {
        // Precision machined rail & calibration notches along front lip
        addBox(deckGroup, stageW - 0.24, 0.06, 0.04, mPropAccent, stageCenterX, fasciaY, fasciaZ);
        const marks = 10;
        for (let i = 0; i <= marks; i++) {
            const mx = stageCenterX - (stageW - 0.8) * 0.5 + (i / marks) * (stageW - 0.8);
            addBox(deckGroup, 0.03, 0.12, 0.05, mTrim, mx, fasciaY, fasciaZ + 0.01);
        }
    } else {
        // Workshop / ceramic clean chamfer trim strip along front lip
        addBox(deckGroup, stageW - 0.24, 0.065, 0.035, mTrim, stageCenterX, fasciaY, fasciaZ);
    }

    // ── 2. REAR TOPIC & THEME DEPTH PROPS (STRICTLY BEHIND -Z) ──────────────────
    let ambientNeedle = null;

    if (cfg.props) {
        const propsGroup = new THREE.Group();
        group.add(propsGroup);

        // Low rear backsplash curb connecting left & right props (creates clean 3D horizon!)
        addBox(propsGroup, stageW - 0.16, 0.28, 0.16, mPropDark, stageCenterX, propBaseY + 0.14, propZ);
        addBox(propsGroup, stageW - 0.22, 0.05, 0.18, mTrim, stageCenterX, propBaseY + 0.29, propZ);

        const leftX = stageCenterX - stageW * 0.37;
        const rightX = stageCenterX + stageW * 0.37;

        if (cfg.preset === 'gas_station') {
            // Left-rear: Fuel Dispenser Column Silhouette + Analog Liter Register + Nozzle Holster
            const colH = propH * 0.92;
            const colW = 1.15;
            addBox(propsGroup, colW, colH, 0.36, mPropMain, leftX, propBaseY + colH * 0.5, propZ - 0.14);
            // Side vertical trim rail
            addBox(propsGroup, 0.09, colH - 0.14, 0.40, mPropAccent, leftX + colW * 0.46, propBaseY + colH * 0.5, propZ - 0.14);
            // Top pump canopy cap
            addBox(propsGroup, colW + 0.16, 0.22, 0.44, mPropDark, leftX, propBaseY + colH + 0.11, propZ - 0.14);
            // Recessed analog liter dial register window
            const dialY = propBaseY + colH * 0.72;
            addBox(propsGroup, 0.78, 0.54, 0.08, mPropDark, leftX, dialY, propZ + 0.04);
            addBox(propsGroup, 0.64, 0.38, 0.06, mDeckTop, leftX, dialY, propZ + 0.07);
            // Tiny ambient mechanical counter needle inside register
            const needlePivot = new THREE.Group();
            needlePivot.position.set(leftX, dialY - 0.06, propZ + 0.11);
            addBox(needlePivot, 0.032, 0.20, 0.025, mHazA, 0, 0.08, 0);
            propsGroup.add(needlePivot);
            ambientNeedle = needlePivot;

            // Nozzle holster cradle slot lower down
            addBox(propsGroup, 0.48, 0.88, 0.10, mPropDark, leftX + 0.06, propBaseY + colH * 0.36, propZ + 0.05);
            addBox(propsGroup, 0.54, 0.08, 0.16, mTrim, leftX + 0.06, propBaseY + colH * 0.36 + 0.42, propZ + 0.08);

            // Right-rear: Fuel Service Island Bollard & Overhead Pipe Stanchion
            const postH = propH * 0.86;
            addCyl(propsGroup, 0.11, 0.11, postH, 16, mPropMain, rightX, propBaseY + postH * 0.5, propZ - 0.12);
            // Base flange & mid-collar rings
            addCyl(propsGroup, 0.22, 0.24, 0.14, 16, mPropDark, rightX, propBaseY + 0.07, propZ - 0.12);
            addCyl(propsGroup, 0.16, 0.16, 0.12, 16, mPropAccent, rightX, propBaseY + postH * 0.55, propZ - 0.12);
            // Overhead horizontal feed manifold bar tying right stanchion toward center-top
            addCyl(
                propsGroup,
                0.075,
                0.075,
                stageW * 0.76,
                14,
                mPropDark,
                stageCenterX,
                propBaseY + postH - 0.06,
                propZ - 0.12,
                0,
                Math.PI * 0.5
            );
            // Small safety bollard in front-right rear corner
            addCyl(propsGroup, 0.12, 0.13, 0.92, 16, mHazB, rightX + 0.42, propBaseY + 0.46, propZ + 0.04);
            addCyl(propsGroup, 0.128, 0.128, 0.16, 16, mHazA, rightX + 0.42, propBaseY + 0.74, propZ + 0.04);
        } else if (cfg.preset === 'workshop_bench') {
            // Rear framed workshop pegboard rail + side upright posts + silhouette wrench hooks
            const railH = propH * 0.88;
            for (const sx of [-1, 1]) {
                addBox(propsGroup, 0.16, railH, 0.18, mPropDark, stageCenterX + sx * (stageW * 0.42), propBaseY + railH * 0.5, propZ - 0.12);
            }
            addBox(propsGroup, stageW * 0.86, 0.16, 0.18, mPropDark, stageCenterX, propBaseY + railH, propZ - 0.12);
            // Perforated tool-rack bar on left & right flanks
            addBox(propsGroup, 0.95, 0.12, 0.12, mTrim, leftX + 0.15, propBaseY + railH * 0.68, propZ - 0.04);
            for (let i = 0; i < 3; i++) {
                const wx = leftX - 0.12 + i * 0.28;
                const wh = 0.62 + i * 0.14;
                addBox(propsGroup, 0.10, wh, 0.056, mPropMain, wx, propBaseY + railH * 0.68 - wh * 0.5 - 0.04, propZ - 0.02);
                addCyl(propsGroup, 0.10, 0.10, 0.068, 12, mPropMain, wx, propBaseY + railH * 0.68 - 0.02, propZ - 0.02, Math.PI * 0.5);
            }
            // Right flank dial gauge / workshop lamp arm silhouette
            addCyl(propsGroup, 0.28, 0.28, 0.10, 20, mPropMain, rightX - 0.1, propBaseY + railH * 0.72, propZ - 0.04, Math.PI * 0.5);
            addCyl(propsGroup, 0.21, 0.21, 0.11, 20, mDeckTop, rightX - 0.1, propBaseY + railH * 0.72, propZ - 0.02, Math.PI * 0.5);
        } else if (cfg.preset === 'drafting_desk') {
            // Subtle architectural drafting parallel-rule rail & set-square silhouette in -Z
            const frameH = propH * 0.86;
            for (const sx of [-1, 1]) {
                addBox(propsGroup, 0.12, frameH, 0.12, mPropDark, stageCenterX + sx * (stageW * 0.43), propBaseY + frameH * 0.5, propZ - 0.12);
            }
            // Horizontal parallel bar near top of drafting frame (stays clear of mid-frame labels)
            addBox(propsGroup, stageW * 0.88, 0.10, 0.10, mTrim, stageCenterX, propBaseY + frameH * 0.96, propZ - 0.08);
            // Set-square triangle leaning subtly on right-rear flank
            const tri = new THREE.Shape();
            tri.moveTo(0, 0);
            tri.lineTo(0.88, 0);
            tri.lineTo(0, 1.32);
            tri.closePath();
            const hole = new THREE.Path();
            hole.moveTo(0.18, 0.20);
            hole.lineTo(0.50, 0.20);
            hole.lineTo(0.18, 0.72);
            hole.closePath();
            tri.holes.push(hole);
            const triGeom = new THREE.ExtrudeGeometry(tri, { depth: 0.07, bevelEnabled: false });
            const triMesh = new THREE.Mesh(triGeom, mPropMain.mat);
            triMesh.userData.ndMat = mPropMain.ndMat;
            triMesh.position.set(rightX - 0.46, propBaseY + 0.28, propZ - 0.04);
            propsGroup.add(triMesh);
        } else if (cfg.preset === 'blueprint_rig') {
            // Optical test-stand vertical height gauge column & registration crossbars
            const colH = propH * 0.90;
            addBox(propsGroup, 0.22, colH, 0.22, mPropMain, leftX, propBaseY + colH * 0.5, propZ - 0.12);
            addBox(propsGroup, 0.22, colH, 0.22, mPropMain, rightX, propBaseY + colH * 0.5, propZ - 0.12);
            addBox(propsGroup, stageW * 0.82, 0.12, 0.14, mPropAccent, stageCenterX, propBaseY + colH - 0.10, propZ - 0.12);
            // Calibration tick rungs along left column
            for (let i = 1; i <= 7; i++) {
                const ty = propBaseY + (i / 8) * colH;
                addBox(propsGroup, 0.34, 0.045, 0.08, mPropAccent, leftX + 0.10, ty, propZ - 0.04);
            }
        } else if (cfg.preset === 'ceramic_plumbing') {
            // Clean brass pipe manifold stanchions & pressure T-junction behind -Z
            const pipeH = propH * 0.84;
            addCyl(propsGroup, 0.09, 0.09, pipeH, 16, mPropMain, leftX, propBaseY + pipeH * 0.5, propZ - 0.12);
            addCyl(propsGroup, 0.09, 0.09, pipeH, 16, mPropMain, rightX, propBaseY + pipeH * 0.5, propZ - 0.12);
            addCyl(propsGroup, 0.08, 0.08, stageW * 0.76, 16, mPropDark, stageCenterX, propBaseY + pipeH * 0.82, propZ - 0.12, 0, Math.PI * 0.5);
            // Brass coupling rings
            for (const x of [leftX, rightX]) {
                addCyl(propsGroup, 0.14, 0.14, 0.12, 16, mBrass, x, propBaseY + pipeH * 0.82, propZ - 0.12);
                addCyl(propsGroup, 0.18, 0.20, 0.12, 16, mBrass, x, propBaseY + 0.08, propZ - 0.12);
            }
        } else if (cfg.preset === 'outdoor_cargo') {
            // Timber/steel rack uprights & anchor D-rings
            const postH = propH * 0.84;
            addBox(propsGroup, 0.20, postH, 0.20, mPropMain, leftX, propBaseY + postH * 0.5, propZ - 0.12);
            addBox(propsGroup, 0.20, postH, 0.20, mPropMain, rightX, propBaseY + postH * 0.5, propZ - 0.12);
            addBox(propsGroup, stageW * 0.82, 0.14, 0.16, mPropAccent, stageCenterX, propBaseY + postH * 0.84, propZ - 0.12);
        }
    }

    return {
        group,
        config: cfg,
        platformTopY,
        hasCustomStage,
        update(t, clockPhase) {
            if (ambientNeedle) {
                // Slow deterministic ambient sweep tied to clockPhase
                ambientNeedle.rotation.z = -0.75 + 1.5 * (0.5 + 0.5 * Math.sin(clockPhase * 0.45));
            }
        }
    };
}
