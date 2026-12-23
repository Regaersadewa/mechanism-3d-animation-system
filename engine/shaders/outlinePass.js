// engine/shaders/outlinePass.js
// Feedback-loop-safe 2x supersampled own-colour outline pass with 2D Cutout compatibility.

import { hexToVec3 } from './celDyeHatch.js';

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BG_FRAG = /* glsl */ `
uniform vec2 uBaseRes;
uniform vec3 uColorTop;
uniform vec3 uColorBottom;
uniform vec3 uSpotColor;
uniform float uSpotStrength;
uniform float uHorizonShade;
uniform vec3 uPatternColor;
uniform int uPatternType;
uniform float uPatternScale;
uniform float uPatternOpacity;
uniform float uVignette;
uniform float uGrain;
uniform vec2 uParallaxOffset;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float gridLine(vec2 p, float spacing, float halfWidth) {
  vec2 cell = mod(p, spacing);
  vec2 dist = min(cell, spacing - cell);
  float d = min(dist.x, dist.y);
  return 1.0 - smoothstep(halfWidth - 0.45, halfWidth + 0.60, d);
}

void main() {
  // Base vertical studio gradient
  vec3 col = mix(uColorBottom, uColorTop, smoothstep(0.0, 1.0, vUv.y));

  // Dimensional studio center key-light halo & lower-third horizon separation
  vec2 vc = (vUv - vec2(0.5, 0.52)) * vec2(1.0, 1.18);
  float r2 = dot(vc, vc);
  float spotMask = 1.0 - smoothstep(0.0, 0.46, r2);
  col = mix(col, uSpotColor, clamp(spotMask * uSpotStrength, 0.0, 0.55));

  float horizonBand = smoothstep(0.36, 0.0, vUv.y);
  col *= (1.0 - uHorizonShade * horizonBand);

  // Soft cinematic edge vignette
  float vig = 1.0 - uVignette * smoothstep(0.18, 0.94, r2);
  col *= vig;

  // Aspect-correct screen-pixel pattern with optional camera parallax
  vec2 px = vUv * uBaseRes + uParallaxOffset;
  float pat = 0.0;
  float sc = max(12.0, uPatternScale);

  if (uPatternType == 0) {
    // Radial studio: subtle concentric calibration arcs & cross-axis ticks
    vec2 centerPx = uBaseRes * vec2(0.5, 0.52) - uParallaxOffset * 0.35;
    float distC = length(px - centerPx);
    float ringD = min(mod(distC, sc * 3.0), sc * 3.0 - mod(distC, sc * 3.0));
    float rings = (1.0 - smoothstep(0.65, 1.65, ringD)) * 0.72;
    pat = rings * smoothstep(90.0, 220.0, distC);
  } else if (uPatternType == 1) {
    // Drafting grid: crisp minor + bold major lines every 4 cells + intersection pips
    float minor = gridLine(px, sc, 0.85) * 0.62;
    float major = gridLine(px, sc * 4.0, 1.50) * 1.25;
    vec2 mCell = mod(px + sc * 2.0, sc * 4.0) - sc * 2.0;
    float pip = (1.0 - smoothstep(2.4, 3.6, length(mCell))) * 1.15;
    pat = max(max(minor, major), pip);
  } else if (uPatternType == 2) {
    // Dot matrix / engineered workshop pegboard (minor dots + major ringed cross-nodes)
    vec2 cell = mod(px, sc) - 0.5 * sc;
    float dotMinor = 1.0 - smoothstep(2.2, 3.2, length(cell));
    vec2 cellMaj = mod(px, sc * 4.0) - 0.5 * sc;
    float rMaj = length(cellMaj);
    float dotMaj = (1.0 - smoothstep(3.0, 4.1, rMaj)) * 1.35;
    float ringMaj = (1.0 - smoothstep(0.7, 1.55, abs(rMaj - 7.5))) * 0.75;
    pat = max(dotMinor * 0.82, max(dotMaj, ringMaj));
  } else if (uPatternType == 3) {
    // Blueprint CAD grid + bold registration crosshairs at major intersections
    float minor = gridLine(px, sc, 0.78) * 0.52;
    float major = gridLine(px, sc * 4.0, 1.45) * 1.20;
    vec2 mCell = mod(px + sc * 2.0, sc * 4.0) - sc * 2.0;
    float crossH = (1.0 - smoothstep(0.85, 1.7, abs(mCell.y))) * (1.0 - smoothstep(8.5, 11.0, abs(mCell.x)));
    float crossV = (1.0 - smoothstep(0.85, 1.7, abs(mCell.x))) * (1.0 - smoothstep(8.5, 11.0, abs(mCell.y)));
    float crossMark = max(crossH, crossV) * 1.55;
    pat = max(max(minor, major), crossMark);
  } else if (uPatternType == 4) {
    // Staggered ceramic / subway tile grid
    float tileW = sc * 1.65;
    float tileH = sc * 0.82;
    float row = floor(px.y / tileH);
    vec2 tp = vec2(px.x + mod(row, 2.0) * (tileW * 0.5), px.y);
    float gx = min(mod(tp.x, tileW), tileW - mod(tp.x, tileW));
    float gy = min(mod(tp.y, tileH), tileH - mod(tp.y, tileH));
    pat = 1.0 - smoothstep(0.95, 2.05, min(gx, gy));
  } else if (uPatternType == 5) {
    // Crisp 45-degree architectural hatch stripes
    float diag = (px.x + px.y) * 0.70710678;
    float d = min(mod(diag, sc), sc - mod(diag, sc));
    pat = 1.0 - smoothstep(1.0, 2.25, d);
  }

  if (uPatternOpacity > 0.001 && pat > 0.001) {
    // Softly ease pattern near extreme top/bottom edges so headers & subtitles stay legible
    float edgeSoft = 0.78 + 0.22 * (1.0 - smoothstep(0.35, 0.95, r2));
    col = mix(col, uPatternColor, clamp(pat * uPatternOpacity * edgeSoft, 0.0, 0.78));
  }

  // Deterministic pixel-locked paper/film grain (zero temporal flicker)
  if (uGrain > 0.0005) {
    float g = hash21(floor(vUv * uBaseRes)) - 0.5;
    col += g * uGrain;
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const OUTLINE_FRAG = /* glsl */ `
uniform sampler2D uColor;
uniform sampler2D uNormalDepth;
uniform vec2 uBaseRes;
uniform vec2 uRtRes;
uniform float uSsScale;
uniform float uOutlineWidthPx;
uniform float uFar;
uniform float uDepthThresholdUnits;
uniform float uDepthRelScale;
uniform float uNormalThreshold;
uniform float uDarkenFactor;
uniform float uInkMix;
uniform vec3 uInkColor;
varying vec2 vUv;

// Sample outline + cel colour at an EXACT normalDepthRT texel center (zero NearestFilter phase jitter)
vec3 shadeTexelAt(vec2 tc, vec2 rtTexel) {
  vec4 colC = texture2D(uColor, tc);
  vec4 ndC = texture2D(uNormalDepth, tc);

  // Skip empty background pixels and 2D Cutout sprite pixels (sentinel r < -0.5)
  if (ndC.a >= 0.9995 || ndC.r < -0.5) {
    return colC.rgb;
  }

  vec3 nC = normalize(ndC.rgb * 2.0 - 1.0);
  float zC = ndC.a * uFar;

  // Grazing-angle depth compensation: prevents false depth outlines on slanted floors & cylinder flanks
  float facing = clamp(abs(nC.z), 0.16, 1.0);
  float grazingBoost = clamp(1.0 + (1.0 / facing - 1.0) * 0.95, 1.0, 4.8);
  float zThresh = max(uDepthThresholdUnits, zC * uDepthRelScale) * grazingBoost;

  // Exact integer texel ring steps in 2x supersampled RT
  float rScale = max(1.0, floor(uOutlineWidthPx * uSsScale * 0.5 + 0.5));
  vec2 s1 = rtTexel * rScale;
  vec2 s2 = rtTexel * (rScale + 1.0);

  vec2 dirs[4];
  dirs[0] = vec2(1.0, 0.0);
  dirs[1] = vec2(0.0, 1.0);
  dirs[2] = vec2(1.0, 1.0);
  dirs[3] = vec2(-1.0, 1.0);

  float silAcc = 0.0;
  float depthEdge = 0.0;
  float creaseEdge = 0.0;

  for (int i = 0; i < 4; i++) {
    float dirW = (i < 2) ? 1.0 : 0.78;
    vec2 d1 = dirs[i] * s1;
    vec2 d2 = dirs[i] * s2;

    vec4 ndP1 = texture2D(uNormalDepth, tc + d1);
    vec4 ndM1 = texture2D(uNormalDepth, tc - d1);
    vec4 ndP2 = texture2D(uNormalDepth, tc + d2);
    vec4 ndM2 = texture2D(uNormalDepth, tc - d2);

    // 1) Multi-ring smooth silhouette coverage
    float bg1 = ((ndP1.a >= 0.9995) ? 1.0 : 0.0) + ((ndM1.a >= 0.9995) ? 1.0 : 0.0);
    float bg2 = ((ndP2.a >= 0.9995) ? 1.0 : 0.0) + ((ndM2.a >= 0.9995) ? 1.0 : 0.0);
    if (bg1 > 0.5) {
      silAcc = max(silAcc, dirW);
    } else if (bg2 > 0.5) {
      silAcc = max(silAcc, 0.54 * dirW);
    }

    // 2) Smooth foreground-only depth discontinuity across both rings
    if (ndP1.a < 0.9995) {
      float dzP1 = ndP1.a * uFar - zC;
      depthEdge = max(depthEdge, smoothstep(zThresh * 0.85, zThresh * 1.65, dzP1) * dirW);
    }
    if (ndM1.a < 0.9995) {
      float dzM1 = ndM1.a * uFar - zC;
      depthEdge = max(depthEdge, smoothstep(zThresh * 0.85, zThresh * 1.65, dzM1) * dirW);
    }
    if (ndP2.a < 0.9995) {
      float dzP2 = ndP2.a * uFar - zC;
      depthEdge = max(depthEdge, smoothstep(zThresh * 0.95, zThresh * 1.80, dzP2) * 0.52 * dirW);
    }
    if (ndM2.a < 0.9995) {
      float dzM2 = ndM2.a * uFar - zC;
      depthEdge = max(depthEdge, smoothstep(zThresh * 0.95, zThresh * 1.80, dzM2) * 0.52 * dirW);
    }

    // 3) Symmetric Second-Order Normal Crease Filter (0 on smooth cylinders/springs, crisp on sharp creases)
    bool validP = (ndP1.a < 0.9995) && (ndP1.r >= -0.5) && (abs(ndP1.a * uFar - zC) <= zThresh * 1.15);
    bool validM = (ndM1.a < 0.9995) && (ndM1.r >= -0.5) && (abs(ndM1.a * uFar - zC) <= zThresh * 1.15);
    if (validP && validM) {
      vec3 nP = normalize(ndP1.rgb * 2.0 - 1.0);
      vec3 nM = normalize(ndM1.rgb * 2.0 - 1.0);
      float aP = 1.0 - clamp(dot(nC, nP), -1.0, 1.0);
      float aM = 1.0 - clamp(dot(nC, nM), -1.0, 1.0);
      float asym = abs(aP - aM);
      float sharp = max(aP, aM);
      float cVal = min(
        smoothstep(uNormalThreshold * 0.95, uNormalThreshold * 1.75, sharp),
        smoothstep(uNormalThreshold * 0.70, uNormalThreshold * 1.45, asym)
      );
      creaseEdge = max(creaseEdge, cVal * dirW);
    }
  }

  float edge = clamp(max(silAcc, max(depthEdge, creaseEdge)), 0.0, 1.0);
  vec3 edgeCol = mix(colC.rgb * uDarkenFactor, uInkColor, uInkMix);
  return mix(colC.rgb, edgeCol, edge);
}

void main() {
  vec2 rtTexel = 1.0 / uRtRes;

  if (uSsScale >= 1.75) {
    // Texel-center-locked 4x4 Cubic B-Spline Supersampled Resolve (ultra-smooth temporal motion)
    vec2 centerTex = floor(vUv * uBaseRes) * (uRtRes / uBaseRes) + 0.5 * (uRtRes / uBaseRes);
    vec2 seam = floor(centerTex + 0.5);

    float w[4];
    w[0] = 0.125;
    w[1] = 0.375;
    w[2] = 0.375;
    w[3] = 0.125;

    float offs[4];
    offs[0] = -1.5;
    offs[1] = -0.5;
    offs[2] =  0.5;
    offs[3] =  1.5;

    vec3 acc = vec3(0.0);
    for (int iy = 0; iy < 4; iy++) {
      for (int ix = 0; ix < 4; ix++) {
        vec2 tc = (seam + vec2(offs[ix], offs[iy])) * rtTexel;
        acc += shadeTexelAt(tc, rtTexel) * (w[ix] * w[iy]);
      }
    }
    gl_FragColor = vec4(acc, 1.0);
  } else {
    vec2 tc = (floor(vUv * uRtRes) + 0.5) * rtTexel;
    gl_FragColor = vec4(shadeTexelAt(tc, rtTexel), 1.0);
  }
}
`;

// Pass 4: Full 24-Step Bidirectional Span FXAA + Contrast-Adaptive Micro-Sharpen (CAS) + Studio Color Grading
// Keeps the butter-smooth outline motion while restoring rich contrast, vibrant colour & crisp detail!
const FXAA_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform vec2 uTexSize;
uniform float uContrast;
uniform float uSaturation;
uniform float uGamma;
uniform float uSharpen;
uniform vec3 uGradeTint;
varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec3 applyColorGrade(vec3 c) {
  // 1) Subtle gamma / black-point depth (removes milky softness on dark & light themes)
  c = pow(max(c, vec3(0.0)), vec3(uGamma));
  // 2) Clean mid-pivot S-curve contrast
  c = (c - 0.5) * uContrast + 0.5;
  // 3) Vibrance-preserving saturation lift
  float lum = luma(c);
  c = mix(vec3(lum), c, uSaturation);
  // 4) Subtle studio tint balance
  c *= uGradeTint;
  return clamp(c, 0.0, 1.0);
}

void main() {
  vec2 rcp = 1.0 / uTexSize;
  vec3 rgbM = texture2D(uTex, vUv).rgb;
  vec3 rgbN = texture2D(uTex, vUv + vec2( 0.0,  rcp.y)).rgb;
  vec3 rgbS = texture2D(uTex, vUv + vec2( 0.0, -rcp.y)).rgb;
  vec3 rgbE = texture2D(uTex, vUv + vec2( rcp.x, 0.0)).rgb;
  vec3 rgbW = texture2D(uTex, vUv + vec2(-rcp.x, 0.0)).rgb;

  float lM = luma(rgbM);
  float lN = luma(rgbN);
  float lS = luma(rgbS);
  float lE = luma(rgbE);
  float lW = luma(rgbW);

  float lMin = min(lM, min(min(lN, lS), min(lE, lW)));
  float lMax = max(lM, max(max(lN, lS), max(lE, lW)));
  float range = lMax - lMin;

  vec3 aaCol = rgbM;

  if (range >= max(0.022, lMax * 0.065)) {
    float lNW = luma(texture2D(uTex, vUv + vec2(-rcp.x,  rcp.y)).rgb);
    float lNE = luma(texture2D(uTex, vUv + vec2( rcp.x,  rcp.y)).rgb);
    float lSW = luma(texture2D(uTex, vUv + vec2(-rcp.x, -rcp.y)).rgb);
    float lSE = luma(texture2D(uTex, vUv + vec2( rcp.x, -rcp.y)).rgb);

    float lAvg = (2.0 * (lN + lS + lE + lW) + (lNW + lNE + lSW + lSE)) / 12.0;
    float subPix = clamp(abs(lAvg - lM) / range, 0.0, 1.0);
    float subPixBlend = smoothstep(0.0, 1.0, subPix);
    subPixBlend = subPixBlend * subPixBlend * 0.72;

    float edgeHorz =
      abs(-2.0 * lW + lNW + lSW) +
      abs(-2.0 * lM + lN  + lS ) * 2.0 +
      abs(-2.0 * lE + lNE + lSE);
    float edgeVert =
      abs(-2.0 * lN + lNW + lNE) +
      abs(-2.0 * lM + lW  + lE ) * 2.0 +
      abs(-2.0 * lS + lSW + lSE);
    bool isHorz = (edgeHorz >= edgeVert);

    float l1 = isHorz ? lS : lW;
    float l2 = isHorz ? lN : lE;
    float g1 = abs(l1 - lM);
    float g2 = abs(l2 - lM);
    bool is1Steepest = (g1 >= g2);

    float gradScaled = 0.25 * max(g1, g2);
    float stepLen = isHorz ? rcp.y : rcp.x;
    if (is1Steepest) stepLen = -stepLen;
    float lLocalAvg = 0.5 * ((is1Steepest ? l1 : l2) + lM);

    vec2 curUv = vUv;
    if (isHorz) curUv.y += stepLen * 0.5;
    else curUv.x += stepLen * 0.5;

    vec2 tangent = isHorz ? vec2(rcp.x, 0.0) : vec2(0.0, rcp.y);
    vec2 uv1 = curUv - tangent;
    vec2 uv2 = curUv + tangent;

    float end1 = luma(texture2D(uTex, uv1).rgb) - lLocalAvg;
    float end2 = luma(texture2D(uTex, uv2).rgb) - lLocalAvg;
    bool reached1 = (abs(end1) >= gradScaled);
    bool reached2 = (abs(end2) >= gradScaled);

    for (int i = 0; i < 24; i++) {
      float stride = (i < 6) ? 1.0 : ((i < 12) ? 2.0 : ((i < 18) ? 4.0 : 8.0));
      if (!reached1) {
        uv1 -= tangent * stride;
        end1 = luma(texture2D(uTex, uv1).rgb) - lLocalAvg;
        reached1 = (abs(end1) >= gradScaled);
      }
      if (!reached2) {
        uv2 += tangent * stride;
        end2 = luma(texture2D(uTex, uv2).rgb) - lLocalAvg;
        reached2 = (abs(end2) >= gradScaled);
      }
      if (reached1 && reached2) break;
    }

    float dist1 = isHorz ? (vUv.x - uv1.x) : (vUv.y - uv1.y);
    float dist2 = isHorz ? (uv2.x - vUv.x) : (uv2.y - vUv.y);
    float distMin = min(dist1, dist2);
    float spanLen = max(dist1 + dist2, 1e-5);

    bool isDir1 = (dist1 < dist2);
    bool lMLess = (lM < lLocalAvg);
    bool correctVar = (((isDir1 ? end1 : end2) < 0.0) != lMLess);
    float edgeOffset = correctVar ? (0.5 - distMin / spanLen) : 0.0;
    float finalOffset = max(edgeOffset, subPixBlend);

    vec2 finalUv = vUv;
    if (isHorz) finalUv.y += finalOffset * stepLen;
    else finalUv.x += finalOffset * stepLen;

    aaCol = texture2D(uTex, finalUv).rgb;
  }

  // Contrast-Adaptive Micro-Sharpen (CAS): restores crisp local clarity without ringing or outline flicker!
  if (uSharpen > 0.001) {
    vec3 minC = min(aaCol, min(min(rgbN, rgbS), min(rgbE, rgbW)));
    vec3 maxC = max(aaCol, max(max(rgbN, rgbS), max(rgbE, rgbW)));
    vec3 avgN = (rgbN + rgbS + rgbE + rgbW) * 0.25;
    vec3 sharpened = aaCol + (aaCol - avgN) * uSharpen;
    // Clamp strictly inside local neighborhood min..max -> zero white/black halos!
    aaCol = clamp(sharpened, minC, maxC);
  }

  gl_FragColor = vec4(applyColorGrade(aaCol), 1.0);
}
`;

export function createOutlinePipeline(THREE, renderer, opts) {
    const {
        width = 1080,
        height = 1920,
        ssScale = 2.0,
        outlineCfg = {},
        palette = {},
        background = {},
        colorGrade = {},
        far = 65.0
    } = opts;

    const gl = renderer.getContext();
    const maxRB = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096;
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
    const maxDim = Math.min(maxRB, maxTex);

    // Enforce integer supersampling: 1x for fast/grid preview (ssScale <= 1.25), 2x+ integer for production.
    // Non-integer scales like 1.5x cause fractional texel-phase moire on moving outlines!
    const targetScale = ssScale <= 1.25 ? 1.0 : Math.max(2.0, Math.round(ssScale));
    const safeScale = (targetScale >= 2.0 && maxDim >= width * 2 && maxDim >= height * 2)
        ? Math.min(targetScale, Math.floor(Math.min(maxDim / width, maxDim / height)))
        : 1.0;
    const rtW = Math.max(1, Math.round(width * safeScale));
    const rtH = Math.max(1, Math.round(height * safeScale));

    const colorRT = new THREE.WebGLRenderTarget(rtW, rtH, {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
        samples: 0
    });

    const normalDepthRT = new THREE.WebGLRenderTarget(rtW, rtH, {
        format: THREE.RGBAFormat,
        type: THREE.HalfFloatType,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: true,
        stencilBuffer: false,
        samples: 0
    });

    // Intermediate 1x resolved target with hardware mipmaps:
    // - Feeds Pass 4 (16-step Span FXAA)
    // - Also prevents bilinear minification shimmer when preview window scales #stage < 50%!
    const resolveRT = new THREE.WebGLRenderTarget(width, height, {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
        samples: 0
    });

    const groundHex = palette.ground || '#F3F0EA';
    const groundColor = new THREE.Color();
    const gv = hexToVec3(THREE, groundHex);
    groundColor.setRGB(gv.x, gv.y, gv.z);

    const ndClearColor = new THREE.Color().setRGB(0.5, 0.5, 1.0);

    const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    // Pass 1a: Procedural screen-space backdrop (rendered before 3D meshes & contact shadows,
    // never rendered into normalDepthRT so own-colour outlines stay 100% clean)
    const bgScene = new THREE.Scene();
    const bgMat = new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: BG_FRAG,
        depthTest: false,
        depthWrite: false,
        uniforms: {
            uBaseRes: { value: new THREE.Vector2(width, height) },
            uColorTop: { value: hexToVec3(THREE, background.colorTop || groundHex) },
            uColorBottom: { value: hexToVec3(THREE, background.colorBottom || groundHex) },
            uSpotColor: { value: hexToVec3(THREE, background.spotColor || background.colorTop || groundHex) },
            uSpotStrength: { value: background.spotStrength ?? 0.14 },
            uHorizonShade: { value: background.horizonShade ?? 0.08 },
            uPatternColor: { value: hexToVec3(THREE, background.patternColor || palette.ink || '#25282D') },
            uPatternType: { value: background.patternType ?? 0 },
            uPatternScale: { value: background.patternScale ?? 52.0 },
            uPatternOpacity: { value: background.patternOpacity ?? 0.0 },
            uVignette: { value: background.vignette ?? 0.0 },
            uGrain: { value: background.grain ?? 0.0 },
            uParallaxOffset: { value: new THREE.Vector2(0, 0) }
        }
    });
    const bgQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat);
    bgScene.add(bgQuad);

    // Pass 3: Supersampled own-colour outline composite -> resolveRT (1080x1920)
    const fsScene = new THREE.Scene();
    const outlineInkHex = palette.outlineInk || palette.ink || '#25282D';
    const fsMat = new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: OUTLINE_FRAG,
        depthTest: false,
        depthWrite: false,
        uniforms: {
            uColor: { value: colorRT.texture },
            uNormalDepth: { value: normalDepthRT.texture },
            uBaseRes: { value: new THREE.Vector2(width, height) },
            uRtRes: { value: new THREE.Vector2(rtW, rtH) },
            uSsScale: { value: safeScale },
            uOutlineWidthPx: { value: outlineCfg.widthPx ?? 1.25 },
            uFar: { value: far },
            uDepthThresholdUnits: { value: outlineCfg.depthThresholdUnits ?? 0.14 },
            uDepthRelScale: { value: outlineCfg.depthRelScale ?? 0.016 },
            uNormalThreshold: { value: outlineCfg.normalThreshold ?? 0.30 },
            uDarkenFactor: { value: outlineCfg.darkenFactor ?? 0.52 },
            uInkMix: { value: outlineCfg.inkMix ?? 0.28 },
            uInkColor: { value: hexToVec3(THREE, outlineInkHex) }
        }
    });

    const fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fsMat);
    fsScene.add(fsQuad);

    // Pass 4: 24-step Span FXAA + CAS Micro-Sharpen + Studio Color Grading
    const fxaaScene = new THREE.Scene();
    const gradeTint = Array.isArray(colorGrade.tint) && colorGrade.tint.length === 3
        ? new THREE.Vector3(...colorGrade.tint)
        : new THREE.Vector3(1.0, 1.0, 1.0);
    const fxaaMat = new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: FXAA_FRAG,
        depthTest: false,
        depthWrite: false,
        uniforms: {
            uTex: { value: resolveRT.texture },
            uTexSize: { value: new THREE.Vector2(width, height) },
            uContrast: { value: colorGrade.contrast ?? 1.08 },
            uSaturation: { value: colorGrade.saturation ?? 1.12 },
            uGamma: { value: colorGrade.gamma ?? 1.04 },
            uSharpen: { value: colorGrade.sharpen ?? 0.36 },
            uGradeTint: { value: gradeTint }
        }
    });
    const fxaaQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fxaaMat);
    fxaaScene.add(fxaaQuad);

    // Hardware trilinear-mipmapped final target so downscaled preview windows stay 100% glitch-free!
    const aaMipRT = new THREE.WebGLRenderTarget(width, height, {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: true,
        depthBuffer: false,
        stencilBuffer: false,
        samples: 0
    });
    const blitScene = new THREE.Scene();
    // MUST use raw ShaderMaterial (NOT MeshBasicMaterial!) so Three.js r170 never injects
    // LinearTosRGB double-gamma (#include <colorspace_fragment>) which caused milky fog!
    const blitMat = new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap;
          varying vec2 vUv;
          void main() {
            gl_FragColor = vec4(texture2D(uMap, vUv).rgb, 1.0);
          }
        `,
        depthTest: false,
        depthWrite: false,
        uniforms: {
            uMap: { value: aaMipRT.texture }
        }
    });
    const blitQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat);
    blitScene.add(blitQuad);

    function render(scene, camera) {
        const prevAutoClear = renderer.autoClear;

        // Pass 1a + 1b: Procedural backdrop + Cel colour + contact/blob shadows (2x supersampled)
        renderer.setRenderTarget(colorRT);
        renderer.setClearColor(groundColor, 1.0);
        renderer.clear(true, true, false);
        renderer.autoClear = false;
        renderer.render(bgScene, fsCam);
        renderer.render(scene, camera);
        renderer.autoClear = prevAutoClear;

        // Pass 2: View normals + linear view depth (hide shadows, swap to ndMat)
        const swapped = [];
        const hiddenShadows = [];
        scene.traverse((obj) => {
            if (!obj.isMesh || !obj.visible) return;
            if (obj.userData.isShadow || obj.userData.skipNormalDepth) {
                hiddenShadows.push(obj);
                obj.visible = false;
                return;
            }
            const ndMat = obj.userData.ndMat || (obj.material && obj.material.userData && obj.material.userData.ndMat);
            if (ndMat) {
                swapped.push([obj, obj.material]);
                obj.material = ndMat;
            }
        });

        renderer.setRenderTarget(normalDepthRT);
        renderer.setClearColor(ndClearColor, 1.0); // Mandatory alpha = 1.0
        renderer.clear(true, true, false);
        renderer.render(scene, camera);

        // Restore original materials and shadow visibility
        for (let i = 0; i < swapped.length; i++) {
            swapped[i][0].material = swapped[i][1];
        }
        for (let i = 0; i < hiddenShadows.length; i++) {
            hiddenShadows[i].visible = true;
        }

        // Pass 3: 4x4 B-Spline supersampled outline resolve -> resolveRT (1080x1920)
        renderer.setRenderTarget(resolveRT);
        renderer.render(fsScene, fsCam);

        // Pass 4: Span FXAA + CAS Micro-Sharpen + Color Grading (with trilinear mipmap blit when preview < 1080x1920)
        const drawingBuf = new THREE.Vector2();
        renderer.getDrawingBufferSize(drawingBuf);
        if (drawingBuf.x < width - 2 || drawingBuf.y < height - 2) {
            renderer.setRenderTarget(aaMipRT);
            renderer.render(fxaaScene, fsCam);
            renderer.setRenderTarget(null);
            renderer.render(blitScene, fsCam);
        } else {
            renderer.setRenderTarget(null);
            renderer.render(fxaaScene, fsCam);
        }
    }

    function updateBackgroundParallax(pxX, pxY) {
        bgMat.uniforms.uParallaxOffset.value.set(pxX, pxY);
    }

    function updateFar(newFar) {
        fsMat.uniforms.uFar.value = newFar;
    }

    function dispose() {
        colorRT.dispose();
        normalDepthRT.dispose();
        resolveRT.dispose();
        aaMipRT.dispose();
        bgMat.dispose();
        bgQuad.geometry.dispose();
        fsMat.dispose();
        fsQuad.geometry.dispose();
        fxaaMat.dispose();
        fxaaQuad.geometry.dispose();
        blitMat.dispose();
        blitQuad.geometry.dispose();
    }

    return { render, updateBackgroundParallax, updateFar, dispose, rtW, rtH };
}