// engine/overlay.js
// Deterministic 1080x1920 HTML/SVG Overlay:
// Hook Headline, delayed FIG. header, 3D-projected non-crossing SVG leaders,
// Asker 2D Peek-In pop-up, conditional titleBlock, and zero-reflow word-by-word subtitles.

import { sampleSpeechActivity } from './cutoutRig.js';
import { resolveTheme } from './themes.js';

const STAGE_W = 1080;
const STAGE_H = 1920;
const MOUTH_NAMES = ['closed', 'small', 'round_o', 'wide_a'];

const TOP_CARD_ICONS = {
    question: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.4 9.2a2.8 2.8 0 0 1 5.3 1c0 1.8-2.7 2.2-2.7 3.8"/><circle cx="12" cy="17.2" r="0.8" fill="currentColor"/></svg>',
    sensor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/><circle cx="12" cy="12" r="2"/></svg>',
    no_spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.2"/><path d="M13 5.8 8.8 12.2h3.4L11 18.2l4.2-6.4h-3.4z" opacity="0.55"/><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"/></svg>',
    slice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 3"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 4v16"/></svg>',
    pressure: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16a8 8 0 1 1 16 0"/><line x1="12" y1="16" x2="16.2" y2="10.8"/><circle cx="12" cy="16" r="1.6" fill="currentColor"/><line x1="4" y1="19" x2="20" y2="19"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2.5 12h3M18.5 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.4 2.4 2.4 4.8-5.2"/></svg>'
};

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function easeOutBack(x) {
    const t = clamp(x, 0, 1);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutCubic(x) {
    const t = clamp(x, 0, 1);
    return 1 - Math.pow(1 - t, 3);
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

export function createOverlay(THREE, blueprint, voEnvelope, cutoutRig, opts = {}) {
    const showSubtitles = opts.showSubtitles !== false;
    const isLoop = blueprint.ending?.mode === 'seamless_loop';
    const duration = blueprint.duration || 10.0;
    const loopRetireAt = isLoop ? duration - 0.15 : duration + 10;

    const theme = opts.theme || resolveTheme(blueprint);
    const palette = theme.palette || blueprint.palette || {};
    const ink = palette.ink || '#25282D';
    const muted = palette.muted || (theme.isDark ? '#9BA8BC' : '#6C717A');
    const accent = palette.accent || '#E8472A';
    const ground = palette.ground || '#F3F0EA';
    const surface = palette.surface || (theme.isDark ? '#243245' : '#E8E3D9');

    // Apply adaptive theme CSS variables
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--ground', ground);
    rootStyle.setProperty('--ink', ink);
    rootStyle.setProperty('--muted', muted);
    rootStyle.setProperty('--accent', accent);
    rootStyle.setProperty('--surface', surface);
    rootStyle.setProperty(
        '--surface-alpha',
        theme.isDark ? 'rgba(22, 30, 42, 0.90)' : 'rgba(243, 240, 234, 0.92)'
    );
    rootStyle.setProperty(
        '--label-bg',
        theme.isDark ? 'rgba(24, 34, 48, 0.84)' : 'rgba(246, 243, 236, 0.86)'
    );
    rootStyle.setProperty(
        '--label-border',
        theme.isDark ? 'rgba(155, 184, 224, 0.24)' : 'rgba(37, 40, 45, 0.16)'
    );
    rootStyle.setProperty(
        '--sub-glow',
        theme.isDark ? 'rgba(14, 20, 30, 0.88)' : 'rgba(243, 240, 234, 0.85)'
    );

    const stageEl = document.getElementById('stage');
    if (stageEl) {
        stageEl.dataset.theme = theme.name;
        stageEl.dataset.themeMode = theme.isDark ? 'dark' : 'light';
        stageEl.dataset.uiStyle = theme.uiStyle || 'editorial';
    }

    const svgEl = document.getElementById('leader-svg');
    const studioFrameEl = document.getElementById('studio-frame');
    const figEl = document.getElementById('fig-header');
    const hookEl = document.getElementById('hook-headline');
    const topCardEl = document.getElementById('top-card-layer');
    const compEl = document.getElementById('comparison-layer');
    const compValEl = compEl.querySelector('.comp-value');
    const compNoteEl = compEl.querySelector('.comp-note');
    const labelsLayer = document.getElementById('labels-layer');
    const gaugesLayer = document.getElementById('gauges-layer');
    const peekEl = document.getElementById('peek-in-layer');
    const tbEl = document.getElementById('title-block');
    const subLayer = document.getElementById('subtitle-layer');

    // 0. Subtle Technical Studio Frame (corner registration brackets + outer scale ticks + micro metadata)
    if (studioFrameEl) {
        const showFrame = theme.background?.frame !== false;
        if (!showFrame) {
            studioFrameEl.style.display = 'none';
        } else {
            studioFrameEl.style.display = 'block';
            const uiStyle = theme.uiStyle || 'editorial';
            const strokeCol = theme.isDark ? 'rgba(220, 232, 246, 0.30)' : 'rgba(35, 39, 46, 0.24)';
            const subtleCol = theme.isDark ? 'rgba(220, 232, 246, 0.14)' : 'rgba(35, 39, 46, 0.12)';
            const accentStroke = accent;
            const sw = uiStyle === 'workshop' ? '3' : '2';

            // Outer margin vertical scale ticks (mid-height band, far from labels/gauges)
            let ticksSvg = '';
            for (let i = 0; i <= 12; i++) {
                const y = 620 + i * 56;
                const major = i % 4 === 0;
                const len = major ? 14 : 7;
                const col = major ? strokeCol : subtleCol;
                ticksSvg += `<line x1="16" y1="${y}" x2="${16 + len}" y2="${y}" stroke="${col}" stroke-width="${major ? 2 : 1.5}" />`;
                ticksSvg += `<line x1="${1064 - len}" y1="${y}" x2="1064" y2="${y}" stroke="${col}" stroke-width="${major ? 2 : 1.5}" />`;
            }

            // Corner registration brackets (24px inset from stage borders)
            const cornerSvg = `
              <path d="M 24 68 L 24 24 L 68 24" fill="none" stroke="${strokeCol}" stroke-width="${sw}" />
              <path d="M 1012 24 L 1056 24 L 1056 68" fill="none" stroke="${strokeCol}" stroke-width="${sw}" />
              <path d="M 24 1852 L 24 1896 L 68 1896" fill="none" stroke="${strokeCol}" stroke-width="${sw}" />
              <path d="M 1012 1896 L 1056 1896 L 1056 1852" fill="none" stroke="${strokeCol}" stroke-width="${sw}" />
              <line x1="24" y1="24" x2="38" y2="24" stroke="${accentStroke}" stroke-width="${sw}" opacity="0.82" />
              <line x1="1042" y1="1896" x2="1056" y2="1896" stroke="${accentStroke}" stroke-width="${sw}" opacity="0.82" />
              <line x1="44" y1="1862" x2="1036" y2="1862" stroke="${subtleCol}" stroke-width="1.5" />
            `;

            const metaTitle = (blueprint.titleBlock?.title || blueprint.title || 'MECHANISM CUTAWAY').toUpperCase();
            const metaRight = `${(theme.name || 'STUDIO').replace(/_/g, ' ').toUpperCase()} · 9:16`;

            studioFrameEl.innerHTML = `
              <svg viewBox="0 0 1080 1920" width="1080" height="1920">
                ${cornerSvg}
                ${ticksSvg}
              </svg>
              <div class="sf-meta">
                <span><span class="sf-meta-dot"></span>${escapeHtml(metaTitle)}</span>
                <span>${escapeHtml(metaRight)}</span>
              </div>
            `;
        }
    }

    // 1. Hook Headline Setup
    const hook = blueprint.hookBeat || {};
    if (hook.enabled && hook.headline) {
        const accents = new Set(
            (hook.accentWords || [])
                .map((w) => String(w).replace(/[^A-Z0-9%]/gi, '').toUpperCase())
                .filter(Boolean)
        );
        const html = hook.headline
            .split(/\s+/)
            .map((word) => {
                const clean = word.replace(/[^A-Z0-9%]/gi, '').toUpperCase();
                return accents.has(clean)
                    ? `<span class="accent-word">${escapeHtml(word)}</span>`
                    : escapeHtml(word);
            })
            .join(' ');
        hookEl.innerHTML = html;
    }

    // 2. Pre-build Part Labels & SVG Leader Paths
    const labelItems = (blueprint.labels || []).map((lbl) => {
        const el = document.createElement('div');
        el.className = 'part-label';
        if (String(lbl.title || '').trim().length > 15) {
            el.classList.add('long-title');
        }
        const dotCol = palette[lbl.system] || accent;
        el.innerHTML = `
      <div class="part-label-head">
        <span class="part-label-dot" style="background:${dotCol}"></span>
        <span>${escapeHtml(lbl.title)}</span>
      </div>
      <div class="part-label-line">${escapeHtml(lbl.line)}</div>
    `;
        labelsLayer.appendChild(el);

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', ink);
        path.setAttribute('stroke-width', '2.5');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        svgEl.appendChild(path);

        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('r', '5.5');
        dot.setAttribute('fill', dotCol);
        dot.setAttribute('stroke', ink);
        dot.setAttribute('stroke-width', '2');
        svgEl.appendChild(dot);

        return {
            cfg: lbl,
            el,
            headEl: el.querySelector('.part-label-head'),
            path,
            dot,
            lastDimmed: null,
            sizeCache: { normal: null, dimmed: null }
        };
    });

    function getCachedLabelMetrics(item, isDimmed) {
        const key = isDimmed ? 'dimmed' : 'normal';
        if (item.sizeCache[key]) return item.sizeCache[key];
        const prevDim = item.el.classList.contains('dimmed');
        item.el.classList.toggle('dimmed', isDimmed);
        item.el.style.left = '0px';
        const w = Math.min(344, Math.max(140, item.el.offsetWidth || 260));
        const h = Math.max(64, item.el.offsetHeight || 96);
        const headBottom = item.headEl.offsetTop + item.headEl.offsetHeight;
        if (prevDim !== isDimmed) item.el.classList.toggle('dimmed', prevDim);
        const measured = { w, h, headBottom };
        item.sizeCache[key] = measured;
        return measured;
    }

    // 2b. Pre-build Live Mechanical Telemetry Gauges (dial / bar / counter)
    const DIAL_ARC_LEN = Math.PI * 72; // 226.1947
    const gaugeItems = (blueprint.gauges || []).map((g) => {
        const el = document.createElement('div');
        el.className = 'mech-gauge';
        const sysCol = palette[g.system] || accent;
        const gType = g.type || 'counter';
        const subHtml = g.sublabel ? `<div class="mech-gauge-sub">${escapeHtml(g.sublabel)}</div>` : '';

        if (gType === 'dial') {
            el.innerHTML = `
              <div class="mech-gauge-k">
                <span>${escapeHtml(g.label || 'METRIC')}</span>
                <span class="mech-gauge-dot" style="background:${sysCol}"></span>
              </div>
              <div class="mech-gauge-dial-wrap">
                <svg viewBox="0 0 180 104">
                  <path d="M 18 92 A 72 72 0 0 1 162 92" fill="none" stroke="var(--label-border)" stroke-width="12" stroke-linecap="round" />
                  <path class="g-arc" d="M 18 92 A 72 72 0 0 1 162 92" fill="none" stroke="${sysCol}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${DIAL_ARC_LEN.toFixed(1)}" stroke-dashoffset="${DIAL_ARC_LEN.toFixed(1)}" />
                  <circle class="g-pip" cx="18" cy="92" r="8" fill="${ink}" stroke="var(--ground)" stroke-width="3" />
                </svg>
                <div class="mech-gauge-dial-val"><span class="g-num">0</span><span class="mech-gauge-unit">${escapeHtml(g.unit || '')}</span></div>
              </div>
              ${subHtml}
            `;
        } else if (gType === 'bar') {
            el.innerHTML = `
              <div class="mech-gauge-k">
                <span>${escapeHtml(g.label || 'LEVEL')}</span>
                <span class="mech-gauge-dot" style="background:${sysCol}"></span>
              </div>
              <div class="mech-gauge-val"><span class="g-num">0</span><span class="mech-gauge-unit">${escapeHtml(g.unit || '')}</span></div>
              <div class="mech-gauge-bar-track">
                <div class="mech-gauge-bar-fill" style="background:${sysCol}"></div>
              </div>
              ${subHtml}
            `;
        } else {
            el.innerHTML = `
              <div class="mech-gauge-k">
                <span>${escapeHtml(g.label || 'VALUE')}</span>
                <span class="mech-gauge-dot" style="background:${sysCol}"></span>
              </div>
              <div class="mech-gauge-val"><span class="g-num">0</span><span class="mech-gauge-unit">${escapeHtml(g.unit || '')}</span></div>
              ${subHtml}
            `;
        }

        if (gaugesLayer) gaugesLayer.appendChild(el);
        return {
            cfg: g,
            type: gType,
            el,
            numEl: el.querySelector('.g-num'),
            arcEl: el.querySelector('.g-arc'),
            pipEl: el.querySelector('.g-pip'),
            barEl: el.querySelector('.mech-gauge-bar-fill')
        };
    });

    // 3. Asker Peek-In Canvas Setup (shares sprites from cutoutRig.asker)
    const peekCanvas = document.createElement('canvas');
    peekCanvas.width = 512;
    peekCanvas.height = 768;
    peekCanvas.style.cssText =
        'position:absolute;left:50%;top:-12px;width:310px;height:465px;transform:translateX(-50%);';
    peekEl.innerHTML = '';
    peekEl.appendChild(peekCanvas);
    const peekCtx = peekCanvas.getContext('2d');
    let lastPeekKey = '';

    // 4. Conditional Title Block Setup (only when ending.mode === 'title_block')
    const tb = blueprint.titleBlock || {};
    if (!isLoop && blueprint.ending?.mode === 'title_block') {
        tbEl.style.display = 'block';
        const rowsHtml =
            Array.isArray(tb.rows) && tb.rows.length > 0
                ? `<div class="tb-table">${tb.rows
                    .map(
                        (r) =>
                            `<div class="tb-cell"><div class="tb-k">${escapeHtml(r.k)}</div><div class="tb-v">${escapeHtml(r.v)}</div></div>`
                    )
                    .join('')}</div>`
                : '';
        tbEl.innerHTML = `
      <div class="tb-title">${escapeHtml(tb.title || blueprint.title)}</div>
      <div class="tb-sub">${escapeHtml(tb.subtitle || '')}</div>
      ${rowsHtml}
    `;
    } else {
        tbEl.style.display = 'none';
    }

    // 5. Subtitle Style Config (apply all blueprint.subtitlesStyle properties with theme defaults)
    const subStyle = blueprint.subtitlesStyle || {};
    const subDefaults = theme.subtitlesDefaults || {};
    subLayer.style.bottom = `${subStyle.bottomPct ?? 29}%`;
    subLayer.style.left = `${subStyle.sideMarginPx ?? 64}px`;
    subLayer.style.right = `${subStyle.sideMarginPx ?? 64}px`;
    subLayer.style.gap = `${subStyle.gapY ?? 8}px ${subStyle.gapX ?? 18}px`;
    const effectiveStroke = subStyle.strokeColor || subDefaults.strokeColor || ground;
    rootStyle.setProperty('--sub-stroke', effectiveStroke);
    const pillBg = subStyle.pillBg !== undefined ? subStyle.pillBg : subDefaults.pillBg;
    if (pillBg && pillBg !== 'none' && pillBg !== 'transparent') {
        rootStyle.setProperty('--sub-pill-bg', pillBg);
        subLayer.classList.add('has-pill');
    } else {
        subLayer.classList.remove('has-pill');
    }

    let activeChunkIdx = -1;
    let activeWordEls = [];
    let lastTopCardKey = '';

    const projVec = new THREE.Vector3();
    const viewVec = new THREE.Vector3();

    function update(t, camera, dynamicAnchors, metrics = null, clipState = null) {
        const activeClipLayout = clipState && clipState.active ? clipState.layout : null;
        const splitTopActive = activeClipLayout === 'split_top';
        const cardClipActive = activeClipLayout === 'card';
        const occupiedTopY = splitTopActive ? (clipState.occupiedTopY || 748) : 0;

        // A. Hook Headline (0 -> hookBeat.end; compacts cleanly above high cards, centers above mid-screen cards)
        const cardTop = cardClipActive && clipState && clipState.cardRect ? clipState.cardRect.top : 0;
        const needsCompactHook = cardClipActive && cardTop > 0 && cardTop < 360;
        hookEl.classList.toggle('compact-above-card', needsCompactHook);
        if (cardClipActive && cardTop >= 360) {
            hookEl.style.top = `${Math.round(clamp(cardTop * 0.44, 150, 240))}px`;
        } else {
            hookEl.style.top = '';
        }
        if (hook.enabled && !splitTopActive && t >= (hook.start ?? 0) && t <= (hook.end ?? 2.6)) {
            const fadeIn = clamp((t - (hook.start ?? 0)) / 0.18, 0, 1);
            const fadeOut = clamp(((hook.end ?? 2.6) - t) / 0.2, 0, 1);
            hookEl.style.opacity = String(Math.min(fadeIn, fadeOut));
        } else {
            hookEl.style.opacity = '0';
        }

        // B. Delayed FIG. Header (hidden during Hook Beat, realClips overlay & before loop wrap)
        const figs = blueprint.figHeaders || [];
        let activeFig = null;
        if (t < loopRetireAt && !splitTopActive && !cardClipActive) {
            for (let i = figs.length - 1; i >= 0; i--) {
                if (t >= figs[i].start && t <= figs[i].end) {
                    activeFig = figs[i];
                    break;
                }
            }
        }
        if (activeFig && (!hook.enabled || t >= (hook.end ?? 0) - 0.05)) {
            figEl.textContent = activeFig.text;
            const fi = clamp((t - activeFig.start) / 0.25, 0, 1);
            const fo = clamp((Math.min(activeFig.end, loopRetireAt) - t) / 0.2, 0, 1);
            figEl.style.opacity = String(Math.min(fi, fo));
        } else {
            figEl.style.opacity = '0';
        }

        // C. Asker 2D Peek-In Pop-Up
        const askerCues = (blueprint.characters && blueprint.characters.asker) || [];
        let activePeek = null;
        if (t < loopRetireAt) {
            for (let i = askerCues.length - 1; i >= 0; i--) {
                const c = askerCues[i];
                if (c.mode === 'peek_in' && t >= c.start && t <= c.end) {
                    activePeek = c;
                    break;
                }
            }
        }
        let peekCorner = null;
        if (activePeek) {
            peekCorner = activePeek.corner || 'top_right';
            peekEl.className = `corner-${peekCorner}`;
            const fi = easeOutBack((t - activePeek.start) / 0.22);
            const fo = clamp((Math.min(activePeek.end, loopRetireAt) - t) / 0.18, 0, 1);
            const speech = sampleSpeechActivity(blueprint, voEnvelope, 'asker', t);
            const bounceY = 1.0 + 0.05 * speech.bounce;
            const bounceX = 1.0 - 0.04 * speech.bounce;
            peekEl.style.opacity = String(clamp(fo, 0, 1));
            peekEl.style.transform = `scale(${(0.85 + 0.15 * fi) * bounceX}, ${(0.85 + 0.15 * fi) * bounceY})`;

            const pose = activePeek.pose || 'confused';
            const pKey = `${pose}|${speech.mouth}`;
            if (pKey !== lastPeekKey && cutoutRig && cutoutRig.asker) {
                lastPeekKey = pKey;
                const bodyImg = cutoutRig.asker.sprites.body[pose] || cutoutRig.asker.sprites.body.idle;
                const mouthImg = cutoutRig.asker.sprites.mouth[MOUTH_NAMES[speech.mouth]];
                peekCtx.clearRect(0, 0, 512, 768);
                if (bodyImg) {
                    peekCtx.save();
                    if (Math.abs(cutoutRig.asker.hueDeg || 0) > 0.5) {
                        peekCtx.filter = `hue-rotate(${Number(cutoutRig.asker.hueDeg).toFixed(1)}deg)`;
                    }
                    peekCtx.drawImage(bodyImg, 0, 0, 512, 768);
                    peekCtx.restore();
                    if (mouthImg) peekCtx.drawImage(mouthImg, 0, 0, 512, 768);
                } else {
                    // Reuse fallback canvas rendered by CutoutActor
                    cutoutRig.asker.composite(pose, 'neutral', speech.mouth);
                    peekCtx.drawImage(cutoutRig.asker.canvas, 0, 0);
                }
            }
        } else {
            peekEl.style.opacity = '0';
        }

        // D. Human-Scale Comparison Readout (configurable position & alignment to prevent overlap)
        const comps = blueprint.comparisons || [];
        let activeComp = null;
        if (t < loopRetireAt && !splitTopActive) {
            for (let i = comps.length - 1; i >= 0; i--) {
                if (t >= comps[i].start && t <= comps[i].end) {
                    activeComp = comps[i];
                    break;
                }
            }
        }
        if (activeComp) {
            compValEl.textContent = activeComp.value || '';
            compNoteEl.textContent = activeComp.note || '';
            const align = activeComp.align || 'center';
            compEl.className = align === 'center' ? '' : `align-${align}`;
            const topPx = activeComp.topPx !== undefined
                ? activeComp.topPx
                : activeComp.topPct !== undefined
                    ? (activeComp.topPct / 100) * STAGE_H
                    : 120;
            compEl.style.top = `${Math.round(topPx)}px`;
            compValEl.style.fontSize = `${activeComp.fontSizePx ?? 120}px`;

            const fi = clamp((t - activeComp.start) / 0.22, 0, 1);
            const fo = clamp((Math.min(activeComp.end, loopRetireAt) - t) / 0.2, 0, 1);
            const pop = easeOutBack((t - activeComp.start) / 0.26);
            compEl.style.opacity = String(Math.min(fi, fo));
            compEl.style.transform = `translateY(${((1 - clamp(pop, 0, 1.05)) * 16).toFixed(1)}px)`;
        } else {
            compEl.style.opacity = '0';
        }

        // D1. Time-Windowed Upper Story / Spec / Legend / Steps Card (fills wide-shot dead air)
        if (topCardEl) {
            const topCards = blueprint.topCards || [];
            const hookBusy = hook.enabled && t >= (hook.start ?? 0) && t <= (hook.end ?? 2.6);
            let activeCard = null;
            if (t < loopRetireAt && !hookBusy && !activeComp && !splitTopActive && !cardClipActive) {
                for (let i = topCards.length - 1; i >= 0; i--) {
                    const tc = topCards[i];
                    if (t >= tc.start && t <= tc.end) {
                        if (activePeek && !tc.allowWithPeek) continue;
                        activeCard = tc;
                        break;
                    }
                }
            }

            if (activeCard) {
                const variant = activeCard.variant || 'fact';
                const cardAccent = (activeCard.system && palette[activeCard.system]) || accent;
                let stepIdx = typeof activeCard.activeStep === 'number' ? activeCard.activeStep : 0;
                if (Array.isArray(activeCard.stepTimes) && activeCard.stepTimes.length > 0) {
                    stepIdx = 0;
                    for (let s = 0; s < activeCard.stepTimes.length; s++) {
                        if (t >= activeCard.stepTimes[s]) stepIdx = s;
                    }
                }

                const cardKey = `${activeCard.start}|${activeCard.end}|${variant}|${stepIdx}|${activeCard.title || ''}`;
                if (cardKey !== lastTopCardKey) {
                    lastTopCardKey = cardKey;
                    const iconKey = activeCard.icon || (variant === 'question' ? 'question' : variant === 'legend' ? 'slice' : variant === 'steps' ? 'gear' : 'check');
                    const iconSvg = TOP_CARD_ICONS[iconKey] || TOP_CARD_ICONS.check;
                    const eyebrowHtml = activeCard.eyebrow ? `<div class="tc-eyebrow">${escapeHtml(activeCard.eyebrow)}</div>` : '';
                    const titleHtml = activeCard.title ? `<div class="tc-title">${escapeHtml(activeCard.title)}</div>` : '';
                    const subHtml = activeCard.subtitle ? `<div class="tc-sub">${escapeHtml(activeCard.subtitle)}</div>` : '';

                    let bodyHtml = '';
                    if (variant === 'legend') {
                        const sysMap = blueprint.systems || {};
                        const keys = Array.isArray(activeCard.systems) && activeCard.systems.length > 0
                            ? activeCard.systems
                            : ['energy', 'control', 'transmission', 'accent'];
                        const items = keys
                            .filter((k) => sysMap[k])
                            .map((k) => `<div class="tc-legend-item"><span class="tc-legend-dot" style="background:${palette[k] || accent}"></span><span>${escapeHtml(sysMap[k])}</span></div>`)
                            .join('');
                        if (items) bodyHtml = `<div class="tc-legend-grid">${items}</div>`;
                    } else if (variant === 'steps' && Array.isArray(activeCard.steps)) {
                        const stepHtml = activeCard.steps
                            .map((lbl, idx) => {
                                const cls = idx < stepIdx ? 'done' : idx === stepIdx ? 'active' : '';
                                return `<div class="tc-step ${cls}"><span class="tc-step-num">${idx + 1}</span><span class="tc-step-lbl">${escapeHtml(lbl)}</span></div>`;
                            })
                            .join('');
                        bodyHtml = `<div class="tc-steps-row">${stepHtml}</div>`;
                    } else if (Array.isArray(activeCard.pills) && activeCard.pills.length > 0) {
                        const pillsHtml = activeCard.pills
                            .map((p) => `<span class="tc-pill">${escapeHtml(p)}</span>`)
                            .join('');
                        bodyHtml = `<div class="tc-pills">${pillsHtml}</div>`;
                    }

                    topCardEl.innerHTML = `
                      <div class="tc-card" style="--tc-accent:${cardAccent}">
                        <div class="tc-top">
                          <div class="tc-icon">${iconSvg}</div>
                          <div class="tc-head-text">${eyebrowHtml}${titleHtml}${subHtml}</div>
                        </div>
                        ${bodyHtml}
                      </div>
                    `;
                }

                const topPx = activeCard.topPx !== undefined ? activeCard.topPx : 122;
                topCardEl.style.top = `${Math.round(topPx)}px`;
                const fi = clamp((t - activeCard.start) / 0.22, 0, 1);
                const fo = clamp((Math.min(activeCard.end, loopRetireAt) - t) / 0.18, 0, 1);
                const pop = easeOutBack((t - activeCard.start) / 0.28);
                topCardEl.style.opacity = String(Math.min(fi, fo));
                topCardEl.style.transform = `translateY(${((1 - clamp(pop, 0, 1.05)) * 18).toFixed(1)}px)`;
            } else {
                topCardEl.style.opacity = '0';
            }
        }

        // D2. Live Mechanical Telemetry Gauges (auto-avoids Asker Peek-In corner)
        const liveMetrics = (metrics && metrics.live) || {};
        for (let i = 0; i < gaugeItems.length; i++) {
            const gi = gaugeItems[i];
            const g = gi.cfg;
            const effEnd = Math.min(g.end ?? duration, loopRetireAt);
            const visible = t >= (g.start ?? 0) && t <= effEnd;

            if (!visible) {
                gi.el.style.opacity = '0';
                continue;
            }

            const corner = g.corner || 'top_right';
            const fi = clamp((t - (g.start ?? 0)) / 0.22, 0, 1);
            const fo = clamp((effEnd - t) / 0.2, 0, 1);
            const pop = easeOutCubic((t - (g.start ?? 0)) / 0.26);

            let topY = g.topPx ?? 132;
            if (peekCorner === corner) {
                topY += 258; // cleanly slide beneath Asker peek-in box
            }
            if (splitTopActive && (corner === 'top_left' || corner === 'top_right')) {
                topY = Math.max(topY, occupiedTopY + 24);
            }
            const isLeft = corner === 'top_left' || corner === 'bottom_left';
            const isBottom = corner === 'bottom_left' || corner === 'bottom_right';
            gi.el.style.left = isLeft ? '44px' : 'auto';
            gi.el.style.right = isLeft ? 'auto' : '44px';
            gi.el.style.top = isBottom ? 'auto' : `${Math.round(topY)}px`;
            gi.el.style.bottom = isBottom ? `${g.bottomPx ?? 340}px` : 'auto';

            const rawVal = liveMetrics[g.metricKey];
            const minV = g.min ?? 0;
            const maxV = g.max ?? 100;
            const numVal = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : minV;
            const span = Math.max(0.0001, maxV - minV);
            const frac = g.wrap
                ? ((((numVal - minV) % span) + span) % span) / span
                : clamp((numVal - minV) / span, 0, 1);

            const decimals = g.decimals ?? 0;
            const displayVal = g.wrap ? minV + frac * span : numVal;
            if (gi.numEl) {
                gi.numEl.textContent = decimals > 0 ? displayVal.toFixed(decimals) : String(Math.round(displayVal));
            }
            if (gi.type === 'dial' && gi.arcEl && gi.pipEl) {
                const offset = DIAL_ARC_LEN * (1.0 - frac);
                gi.arcEl.setAttribute('stroke-dashoffset', offset.toFixed(1));
                const ang = Math.PI * (1.0 - frac);
                const px = 90 + Math.cos(ang) * 72;
                const py = 92 - Math.sin(ang) * 72;
                gi.pipEl.setAttribute('cx', px.toFixed(1));
                gi.pipEl.setAttribute('cy', py.toFixed(1));
            } else if (gi.type === 'bar' && gi.barEl) {
                gi.barEl.style.width = `${(frac * 100).toFixed(1)}%`;
            }

            gi.el.style.opacity = String(Math.min(fi, fo));
            gi.el.style.transform = `translateY(${((1.0 - pop) * 14).toFixed(1)}px) scale(${(0.95 + 0.05 * pop).toFixed(4)})`;
        }

        // E. 3D-Projected Impact Labels & Animated Non-Crossing SVG Leaders
        for (let i = 0; i < labelItems.length; i++) {
            const item = labelItems[i];
            const c = item.cfg;
            const effEnd = Math.min(c.end, loopRetireAt);
            const visible = t >= c.start && t <= effEnd;

            if (!visible) {
                item.el.style.opacity = '0';
                item.path.style.opacity = '0';
                item.dot.style.opacity = '0';
                continue;
            }

            const worldAnchor = dynamicAnchors && dynamicAnchors[c.anchor];
            if (!worldAnchor) {
                item.el.style.opacity = '0';
                item.path.style.opacity = '0';
                item.dot.style.opacity = '0';
                continue;
            }

            // Behind-Camera Guard (view-space z < -near and NDC z in [-1, 1])
            viewVec.copy(worldAnchor).applyMatrix4(camera.matrixWorldInverse);
            projVec.copy(worldAnchor).project(camera);
            const sx = (projVec.x * 0.5 + 0.5) * STAGE_W;
            const sy = (-projVec.y * 0.5 + 0.5) * STAGE_H;

            const behindOrClipped =
                viewVec.z >= -camera.near ||
                projVec.z < -1 ||
                projVec.z > 1 ||
                sx < 0 ||
                sx > STAGE_W ||
                sy < 0 ||
                sy > STAGE_H;

            if (behindOrClipped) {
                item.el.style.opacity = '0';
                item.path.style.opacity = '0';
                item.dot.style.opacity = '0';
                continue;
            }

            const isDimmed = c.dimAt !== undefined && t >= c.dimAt;
            if (item.lastDimmed !== isDimmed) {
                item.el.classList.toggle('dimmed', isDimmed);
                item.lastDimmed = isDimmed;
            }

            // Read cached label metrics once per normal/dimmed state (zero forced reflow per frame)
            const { w: boxW, h: boxH, headBottom } = getCachedLabelMetrics(item, isDimmed);
            const pin = c.pinPos || [0.72, 0.28];

            let rawBx;
            if (c.align === 'right') {
                rawBx = pin[0] * STAGE_W - boxW;
            } else if (c.align === 'left') {
                rawBx = pin[0] * STAGE_W;
            } else {
                rawBx = pin[0] * STAGE_W - boxW * 0.5;
            }
            let bx = clamp(rawBx, 44, STAGE_W - 44 - boxW);
            const minLabelY = splitTopActive ? Math.max(150, occupiedTopY + 22) : 150;
            let by = clamp(pin[1] * STAGE_H, minLabelY, 1500 - boxH);

            item.el.style.left = `${Math.round(bx)}px`;
            item.el.style.top = `${Math.round(by)}px`;

            // Automatically fade label if Asker Peek-In occupies the same upper corner
            let peekOverlapFade = 1.0;
            if (peekCorner === 'top_right' && bx + boxW > 760 && by < 400) peekOverlapFade = 0.0;
            if (peekCorner === 'top_left' && bx < 320 && by < 400) peekOverlapFade = 0.0;

            const dtIn = Math.max(0, t - c.start);
            const drawU = easeOutCubic(dtIn / 0.28);
            const dotPop = easeOutBack(dtIn / 0.18);
            const cardU = easeOutCubic((dtIn - 0.06) / 0.24);
            const fo = clamp((effEnd - t) / 0.2, 0, 1);
            const baseAlpha = Math.min(clamp(dtIn / 0.14, 0, 1), fo) * (isDimmed ? 0.56 : 1.0) * peekOverlapFade;

            item.el.style.opacity = String(clamp(cardU, 0, 1) * Math.min(1, fo) * (isDimmed ? 0.56 : 1.0) * peekOverlapFade);
            item.el.style.transform = `translateY(${((1 - cardU) * 10).toFixed(1)}px)`;
            item.path.style.opacity = String(baseAlpha);
            item.dot.style.opacity = String(baseAlpha);

            // Underline leader strictly inside the gap between .part-label-head and .part-label-line
            // Path starts at 3D anchor (sx, sy) -> nearest outer edge -> far inner edge so dashoffset shoots outward!
            const padX = isDimmed ? 12 : 15;
            const lineY = by + headBottom + 6;
            const boxCenterX = bx + boxW * 0.5;
            const anchorOnRight = sx > boxCenterX;

            const elbowX = anchorOnRight ? bx + boxW : bx;
            const farX = anchorOnRight ? bx + padX : bx + boxW - padX;
            const pathLen = Math.hypot(elbowX - sx, lineY - sy) + Math.abs(farX - elbowX);

            item.path.setAttribute(
                'd',
                `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${elbowX.toFixed(1)} ${lineY.toFixed(1)} L ${farX.toFixed(1)} ${lineY.toFixed(1)}`
            );
            item.path.setAttribute('stroke-dasharray', pathLen.toFixed(1));
            item.path.setAttribute('stroke-dashoffset', (pathLen * (1.0 - drawU)).toFixed(1));
            item.dot.setAttribute('cx', sx.toFixed(1));
            item.dot.setAttribute('cy', sy.toFixed(1));
            item.dot.setAttribute('r', (5.5 * clamp(dotPop, 0.01, 1.25)).toFixed(2));
        }

        // F. Conditional Title Block (ending.mode === 'title_block')
        if (!isLoop && blueprint.ending?.mode === 'title_block') {
            const tbStart = blueprint.ending.titleBlockStart ?? Math.max(0, duration - 3.0);
            const op = clamp((t - tbStart) / 0.45, 0, 1);
            tbEl.style.opacity = String(op);
        }

        // G. Zero-Reflow, Centered Word-by-Word Pop-Up Subtitles
        if (!showSubtitles) {
            subLayer.style.display = 'none';
            return;
        }
        subLayer.style.display = 'flex';

        const subs = blueprint.subtitles || [];
        let foundIdx = -1;
        for (let i = subs.length - 1; i >= 0; i--) {
            const s = subs[i];
            const effEnd = Math.min(s.end, loopRetireAt);
            if (t >= s.start && t < effEnd) {
                foundIdx = i;
                break;
            }
        }

        if (foundIdx !== activeChunkIdx) {
            activeChunkIdx = foundIdx;
            subLayer.innerHTML = '';
            activeWordEls = [];
            if (foundIdx >= 0) {
                const chunk = subs[foundIdx];
                const words = chunk.words || [];
                const baseFont = subStyle.fontSizePx ?? 50;
                const minFont = subStyle.minFontSizePx ?? 42;
                const totalChars = words.reduce((acc, x) => acc + (x.w || '').length + 1, 0);
                const maxWordLen = Math.max(1, ...words.map((x) => (x.w || '').length));
                const fontSize = maxWordLen >= 13 || totalChars >= 28 ? minFont : baseFont;

                for (const wd of words) {
                    const sp = document.createElement('span');
                    sp.className = 'sub-word';
                    sp.textContent = wd.w;
                    sp.style.fontSize = `${fontSize}px`;
                    if (subStyle.fontFamily) sp.style.fontFamily = `'${subStyle.fontFamily}', system-ui, sans-serif`;
                    if (subStyle.fontWeight) sp.style.fontWeight = String(subStyle.fontWeight);
                    if (subStyle.lineHeight) sp.style.lineHeight = String(subStyle.lineHeight);
                    if (subStyle.letterSpacingEm !== undefined) {
                        sp.style.letterSpacing = `${subStyle.letterSpacingEm}em`;
                    }
                    subLayer.appendChild(sp);
                    activeWordEls.push({ el: sp, wd });
                }
            }
        }

        if (foundIdx >= 0) {
            const chunk = subs[foundIdx];
            const chunkEnd = Math.min(chunk.end, loopRetireAt);
            const popDur = subStyle.popDurationSec ?? 0.10;
            const overshoot = subStyle.popOvershootScale ?? 1.07;
            const activeScale = subStyle.activeScale ?? 1.04;
            const upcomingOp = subStyle.upcomingOpacity ?? 0.42;
            const textCol = subStyle.textColor || ink;
            const activeCol = subStyle.activeColor || accent;

            // Smooth exit fade in the final 0.08s of chunk or loop retirement
            const chunkFadeOut = clamp((chunkEnd - t) / 0.08, 0, 1);
            subLayer.style.opacity = String(chunkFadeOut);

            for (let i = 0; i < activeWordEls.length; i++) {
                const { el, wd } = activeWordEls[i];
                const nextStart = i + 1 < activeWordEls.length ? activeWordEls[i + 1].wd.s : chunkEnd;
                const activeEnd = Math.max(wd.e, nextStart);

                if (t < wd.s) {
                    // Show upcoming words softly so chunk stays centered with zero horizontal/vertical jump
                    el.style.opacity = String(upcomingOp);
                    el.style.transform = 'scale(1)';
                    el.style.color = textCol;
                } else {
                    const dt = t - wd.s;
                    const isCurrent = t <= activeEnd;
                    el.style.opacity = '1';
                    if (dt < popDur) {
                        const p = easeOutBack(dt / popDur);
                        const sc = 0.94 + (overshoot - 0.94) * p;
                        el.style.transform = `scale(${sc.toFixed(4)})`;
                    } else {
                        const targetSc = isCurrent ? activeScale : 1.0;
                        el.style.transform = `scale(${targetSc.toFixed(4)})`;
                    }
                    el.style.color = wd.emphasis ? activeCol : textCol;
                }
            }
        } else {
            subLayer.style.opacity = '0';
        }
    }

    return { update };
}