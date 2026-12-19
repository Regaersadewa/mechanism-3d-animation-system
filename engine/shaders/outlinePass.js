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
uniform float uOutlineWidthPx;
uniform float uFar;
uniform float uDepthThresholdUnits;
uniform float uDepthRelScale;
uniform float uNormalThreshold;
uniform float uDarkenFactor;
uniform float uInkMix;
uniform vec3 uInkColor;
varying vec2 vUv;

void main() {
  vec4 colC = texture2D(uColor, vUv);
  vec4 ndC = texture2D(uNormalDepth, vUv);

  // Skip empty background pixels and 2D Cutout sprite pixels (sentinel r < -0.5)
  if (ndC.a >= 0.9995 || ndC.r < -0.5) {
    gl_FragColor = colC;
    return;
  }

  vec3 nC = normalize(ndC.rgb * 2.0 - 1.0);
  float zC = ndC.a * uFar;
  float zThresh = max(uDepthThresholdUnits, zC * uDepthRelScale);
  vec2 stepUv = uOutlineWidthPx / uBaseRes;

  vec2 offsets[4];
  offsets[0] = vec2( stepUv.x, 0.0);
  offsets[1] = vec2(-stepUv.x, 0.0);
  offsets[2] = vec2(0.0,  stepUv.y);
  offsets[3] = vec2(0.0, -stepUv.y);

  float edge = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 ndN = texture2D(uNormalDepth, vUv + offsets[i]);
    if (ndN.a >= 0.9995) {
      edge = 1.0;
      break;
    }
    float zN = ndN.a * uFar;
    if ((zN - zC) > zThresh) {
      edge = 1.0;
      break;
    }
    // Only compare surface normals against other 3D meshes (ignore 2D cutout sentinel)
    if (ndN.r >= -0.5 && abs(zN - zC) <= zThresh) {
      vec3 nN = normalize(ndN.rgb * 2.0 - 1.0);
      if ((1.0 - dot(nC, nN)) > uNormalThreshold) {
        edge = 1.0;
      }
    }
  }

  vec3 edgeCol = mix(colC.rgb * uDarkenFactor, uInkColor, uInkMix);
  gl_FragColor = vec4(mix(colC.rgb, edgeCol, edge), 1.0);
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
        far = 65.0
    } = opts;

    const gl = renderer.getContext();
    const maxRB = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096;
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
    const maxDim = Math.min(maxRB, maxTex);

    const safeScale = Math.min(ssScale, maxDim / width, maxDim / height);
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

    // Pass 3: Fullscreen own-colour outline composite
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
            uOutlineWidthPx: { value: outlineCfg.widthPx ?? 1.2 },
            uFar: { value: far },
            uDepthThresholdUnits: { value: outlineCfg.depthThresholdUnits ?? 0.12 },
            uDepthRelScale: { value: outlineCfg.depthRelScale ?? 0.015 },
            uNormalThreshold: { value: outlineCfg.normalThreshold ?? 0.28 },
            uDarkenFactor: { value: outlineCfg.darkenFactor ?? 0.52 },
            uInkMix: { value: outlineCfg.inkMix ?? 0.28 },
            uInkColor: { value: hexToVec3(THREE, outlineInkHex) }
        }
    });

    const fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fsMat);
    fsScene.add(fsQuad);

    function render(scene, camera) {
        const prevAutoClear = renderer.autoClear;

        // Pass 1a + 1b: Procedural backdrop + Cel colour + contact/blob shadows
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

        // Pass 3: Own-colour outline composite to screen
        renderer.setRenderTarget(null);
        renderer.render(fsScene, fsCam);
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
        bgMat.dispose();
        bgQuad.geometry.dispose();
        fsMat.dispose();
        fsQuad.geometry.dispose();
    }

    return { render, updateBackgroundParallax, updateFar, dispose, rtW, rtH };
}