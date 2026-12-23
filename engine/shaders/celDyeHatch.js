// engine/shaders/celDyeHatch.js
// Soft 3-tone matte cel + real-life base + spherical dye + AA tangent hatching + AA flow
// Plus depth-occlusion-safe material pair for 2D Cutout sprites.

export function getDefaultLightDir(THREE) {
    return new THREE.Vector3(0.42, 0.78, 0.46).normalize();
}

const CEL_VERT = /* glsl */ `
uniform vec3 uLightDir;
varying vec3 vWorldPos;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying vec3 vLightDirView;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * wp;
  vWorldPos = wp.xyz;
  vViewNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  vLightDirView = normalize(mat3(viewMatrix) * normalize(uLightDir));
  gl_Position = projectionMatrix * mv;
}
`;

const CEL_FRAG = /* glsl */ `
uniform vec3 uBaseColor;
uniform vec3 uNeutralColor;
uniform vec3 uTargetColor;
uniform vec3 uInkColor;
uniform vec3 uShadowMidTint;
uniform vec3 uShadowDeepTint;
uniform int uFinishType;       // 0=matte, 1=metal, 2=glossy
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform vec3 uDyeOrigin;
uniform float uDyeRadius;
uniform float uFocusNeutral;
uniform int uCutMode;
uniform vec4 uCutPlane;
uniform vec3 uCutAxisOrigin;
uniform vec2 uWedgeAngles;
uniform float uHatchSpacing;
uniform float uFlowEnabled;
uniform float uFlowPhase;
uniform float uFlowFreq;

varying vec3 vWorldPos;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying vec3 vLightDirView;
varying vec2 vUv;

vec3 celTone(vec3 col, vec3 n) {
  vec3 nn = normalize(n);
  vec3 lv = normalize(vLightDirView);
  vec3 vv = normalize(vViewDir);
  float ndl = dot(nn, lv);

  // Derivative-anti-aliased 3-tone cel bands (keeps crisp 1px cel look without pixel-staircase crawl!)
  float aaNdl = clamp(fwidth(ndl) * 0.9, 0.006, 0.075);
  float wMid = smoothstep(-0.25 - aaNdl, -0.25 + aaNdl, ndl);
  float wLit = smoothstep(0.22 - aaNdl, 0.22 + aaNdl, ndl);
  vec3 shaded = mix(col * uShadowDeepTint, col * uShadowMidTint, wMid);
  shaded = mix(shaded, col, wLit);

  // Stepped cel specular highlight for metallic or glossy surfaces (derivative-AA stabilized)
  float specGate = smoothstep(0.0, 0.05, ndl);
  if (uFinishType > 0 && specGate > 0.001) {
    vec3 hv = normalize(lv + vv);
    float ndh = max(0.0, dot(nn, hv));
    float aaH = clamp(fwidth(ndh) * 0.9, 0.005, 0.045);
    if (uFinishType == 1) {
      // Machined metal: crisp broad sheen + bright narrow cel highlight band
      float broad = smoothstep(0.69 - aaH, 0.69 + aaH, ndh) * 0.14;
      float sharp = smoothstep(0.89 - aaH, 0.89 + aaH, ndh) * 0.30;
      float spec = clamp(broad + sharp, 0.0, 0.42) * specGate;
      shaded = mix(shaded, mix(col * 1.28, vec3(0.98, 0.97, 0.95), 0.58), spec);
    } else if (uFinishType == 2) {
      // Glossy plastic / ceramic: tight crisp cel highlight
      float sharp = smoothstep(0.945 - aaH, 0.945 + aaH, ndh) * 0.28 * specGate;
      shaded = mix(shaded, vec3(0.98, 0.98, 0.97), sharp);
    }
  }

  // Subtle stepped Fresnel rim-light (derivative-AA stabilized so grazing rims never flicker against outlines)
  if (uRimStrength > 0.001) {
    float fres = 1.0 - clamp(dot(nn, vv), 0.0, 1.0);
    float aaF = clamp(fwidth(fres) * 0.9, 0.01, 0.08);
    float rimStep = smoothstep(0.68 - aaF, 0.68 + aaF, fres);
    float lightBias = 0.35 + 0.65 * clamp(ndl + 0.45, 0.0, 1.0);
    shaded = mix(shaded, uRimColor, clamp(rimStep * lightBias * uRimStrength, 0.0, 0.45));
  }

  return shaded;
}

void main() {
  if (uCutMode == 1) {
    if (dot(vWorldPos, uCutPlane.xyz) > uCutPlane.w) discard;
  } else if (uCutMode == 2) {
    vec2 rel = vWorldPos.xz - uCutAxisOrigin.xz;
    float ang = mod(atan(rel.y, rel.x), 6.2831853);
    bool insideWedge = (uWedgeAngles.x <= uWedgeAngles.y)
      ? (ang > uWedgeAngles.x && ang < uWedgeAngles.y)
      : (ang > uWedgeAngles.x || ang < uWedgeAngles.y);
    if (insideWedge) discard;
  }

  float d = length(vWorldPos - uDyeOrigin);
  float activeDye = smoothstep(0.0, 0.12, uDyeRadius);
  float dyed = (uDyeRadius > 0.001) ? (1.0 - smoothstep(uDyeRadius - 0.06, uDyeRadius, d)) : 0.0;
  float wetEdge = (uDyeRadius > 0.001)
    ? activeDye * smoothstep(uDyeRadius - 0.10, uDyeRadius - 0.03, d) * (1.0 - smoothstep(uDyeRadius - 0.03, uDyeRadius + 0.02, d))
    : 0.0;

  vec3 baseCol = mix(uBaseColor, uTargetColor, dyed);
  baseCol = mix(baseCol, mix(baseCol, vec3(0.98, 0.97, 0.95), 0.45), wetEdge);

  if (uFlowEnabled > 0.5) {
    float chevron = abs(vUv.y - 0.5) * 0.45;
    float p = vUv.x * uFlowFreq - uFlowPhase + chevron;
    float fw = max(fwidth(p), 0.002);
    float dist = abs(fract(p + 0.5) - 0.5);
    float crest = 1.0 - smoothstep(0.19 - fw, 0.19 + fw, dist);
    crest = mix(crest, 0.38, smoothstep(0.25, 0.5, fw));
    baseCol = mix(baseCol, mix(baseCol, vec3(0.98, 0.97, 0.94), 0.34), crest);
  }

  baseCol = mix(baseCol, uNeutralColor, clamp(uFocusNeutral * 0.78, 0.0, 0.85));

  if (!gl_FrontFacing && uCutMode > 0) {
    vec3 cutCol = mix(baseCol, uNeutralColor, 0.25) * 0.94;
    float coord;
    if (uCutMode == 1) {
      vec3 cutN = normalize(uCutPlane.xyz);
      vec3 refUp = (abs(cutN.y) < 0.9) ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 cutT = normalize(cross(refUp, cutN));
      vec3 cutB = cross(cutN, cutT);
      coord = (dot(vWorldPos, cutT) + dot(vWorldPos, cutB)) / max(0.01, uHatchSpacing);
    } else {
      vec2 rel = vWorldPos.xz - uCutAxisOrigin.xz;
      coord = (length(rel) + vWorldPos.y) / max(0.01, uHatchSpacing);
    }
    float aa = max(fwidth(coord), 0.002);
    float distToLine = abs(fract(coord + 0.5) - 0.5);
    float stripe = 1.0 - smoothstep(0.08 - aa, 0.08 + aa, distToLine);
    stripe = mix(stripe, 0.16, smoothstep(0.22, 0.48, aa));
    vec3 hatchInk = mix(baseCol * 0.52, uInkColor, 0.35);
    gl_FragColor = vec4(mix(cutCol, hatchInk, stripe * 0.65), 1.0);
    return;
  }

  gl_FragColor = vec4(celTone(baseCol, vViewNormal), 1.0);
}
`;

const ND_VERT = /* glsl */ `
uniform vec4 uCutPlane;
varying vec3 vWorldPos;
varying vec3 vViewNormal;
varying vec3 vCutNormalView;
varying float vViewDepth;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * wp;
  vWorldPos = wp.xyz;
  vViewNormal = normalize(normalMatrix * normal);
  vCutNormalView = normalize(mat3(viewMatrix) * normalize(uCutPlane.xyz));
  vViewDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const ND_FRAG = /* glsl */ `
uniform float uFar;
uniform int uCutMode;
uniform vec4 uCutPlane;
uniform vec3 uCutAxisOrigin;
uniform vec2 uWedgeAngles;

varying vec3 vWorldPos;
varying vec3 vViewNormal;
varying vec3 vCutNormalView;
varying float vViewDepth;

void main() {
  if (uCutMode == 1) {
    if (dot(vWorldPos, uCutPlane.xyz) > uCutPlane.w) discard;
  } else if (uCutMode == 2) {
    vec2 rel = vWorldPos.xz - uCutAxisOrigin.xz;
    float ang = mod(atan(rel.y, rel.x), 6.2831853);
    bool insideWedge = (uWedgeAngles.x <= uWedgeAngles.y)
      ? (ang > uWedgeAngles.x && ang < uWedgeAngles.y)
      : (ang > uWedgeAngles.x || ang < uWedgeAngles.y);
    if (insideWedge) discard;
  }

  vec3 n = normalize(vViewNormal);
  if (!gl_FrontFacing && uCutMode > 0) {
    // Hatched cutaway interior behaves as a uniform flat section face toward camera
    n = (uCutMode == 1) ? normalize(vCutNormalView) : -n;
  }
  float linDepth = clamp(vViewDepth / uFar, 0.0, 0.998);
  gl_FragColor = vec4(n * 0.5 + 0.5, linDepth);
}
`;

// Helper: keep raw sRGB colour values consistent with NoToneMapping single colour-space pass
export function hexToVec3(THREE, hex) {
    const c = new THREE.Color(hex);
    // Read direct 0..1 sRGB channel values without double gamma conversion
    const h = hex.replace('#', '');
    if (h.length === 6) {
        return new THREE.Vector3(
            parseInt(h.slice(0, 2), 16) / 255,
            parseInt(h.slice(2, 4), 16) / 255,
            parseInt(h.slice(4, 6), 16) / 255
        );
    }
    return new THREE.Vector3(c.r, c.g, c.b);
}

const FINISH_MAP = {
    matte: 0,
    metal: 1,
    metallic: 1,
    glossy: 2,
    ceramic: 2
};

export function createCelMaterial(THREE, opts = {}) {
    const {
        baseHex = '#C2C7CE',
        targetHex = baseHex,
        neutralHex = '#D6D2CA',
        inkHex = '#25282D',
        finish = 'matte',
        rimColor = '#F6F4EE',
        rimStrength = 0.0,
        shadowMidTint = [0.78, 0.80, 0.84],
        shadowDeepTint = [0.68, 0.70, 0.75],
        isCuttable = false,
        isFlow = false,
        flowFreq = 6.0,
        hatchSpacing = 0.085,
        far = 65.0,
        system = 'neutral',
        lightDir = getDefaultLightDir(THREE)
    } = opts;

    const finishType = typeof finish === 'number' ? finish : (FINISH_MAP[String(finish).toLowerCase()] ?? 0);
    const side = isCuttable ? THREE.DoubleSide : THREE.FrontSide;
    const sharedCutUniforms = {
        uCutMode: { value: 0 },
        uCutPlane: { value: new THREE.Vector4(0, 0, 1, 100) },
        uCutAxisOrigin: { value: new THREE.Vector3(0, 0, 0) },
        uWedgeAngles: { value: new THREE.Vector2(0, 0) }
    };

    const mat = new THREE.ShaderMaterial({
        vertexShader: CEL_VERT,
        fragmentShader: CEL_FRAG,
        side,
        uniforms: {
            uLightDir: { value: lightDir.clone() },
            uBaseColor: { value: hexToVec3(THREE, baseHex) },
            uNeutralColor: { value: hexToVec3(THREE, neutralHex) },
            uTargetColor: { value: hexToVec3(THREE, targetHex) },
            uInkColor: { value: hexToVec3(THREE, inkHex) },
            uShadowMidTint: { value: new THREE.Vector3(...shadowMidTint) },
            uShadowDeepTint: { value: new THREE.Vector3(...shadowDeepTint) },
            uFinishType: { value: finishType },
            uRimColor: { value: hexToVec3(THREE, rimColor) },
            uRimStrength: { value: rimStrength },
            uDyeOrigin: { value: new THREE.Vector3(0, 0, 0) },
            uDyeRadius: { value: 0.0 },
            uFocusNeutral: { value: 0.0 },
            uHatchSpacing: { value: hatchSpacing },
            uFlowEnabled: { value: isFlow ? 1.0 : 0.0 },
            uFlowPhase: { value: 0.0 },
            uFlowFreq: { value: flowFreq },
            ...sharedCutUniforms
        }
    });

    const ndMat = new THREE.ShaderMaterial({
        vertexShader: ND_VERT,
        fragmentShader: ND_FRAG,
        side,
        uniforms: {
            uFar: { value: far },
            uCutMode: sharedCutUniforms.uCutMode,
            uCutPlane: sharedCutUniforms.uCutPlane,
            uCutAxisOrigin: sharedCutUniforms.uCutAxisOrigin,
            uWedgeAngles: sharedCutUniforms.uWedgeAngles
        }
    });

    mat.userData.ndMat = ndMat;
    mat.userData.system = system;
    mat.userData.isCuttable = isCuttable;

    return { mat, ndMat, isCuttable, system };
}

// 2D Cutout Sprite material pair:
// - Colour pass draws crisp alpha-tested PNG sprite (immune to section cuts, dye, focus dim)
// - NormalDepth pass writes exact view depth + RGB sentinel (-1,-1,-1) so 3D depth occlusion works
//   while outlinePass skips drawing a rectangular box around the 2D character plane.
const CUTOUT_VERT = /* glsl */ `
varying vec2 vUv;
varying float vViewDepth;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const CUTOUT_COLOR_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uFlipX;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec2 uv = vec2(uFlipX > 0.5 ? (1.0 - vUv.x) : vUv.x, vUv.y);
  vec4 tex = texture2D(uMap, uv);
  if (tex.a < 0.5) discard;
  gl_FragColor = vec4(tex.rgb, tex.a * uOpacity);
}
`;

const CUTOUT_ND_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uFlipX;
uniform float uFar;
varying vec2 vUv;
varying float vViewDepth;
void main() {
  vec2 uv = vec2(uFlipX > 0.5 ? (1.0 - vUv.x) : vUv.x, vUv.y);
  vec4 tex = texture2D(uMap, uv);
  if (tex.a < 0.5) discard;
  float linDepth = clamp(vViewDepth / uFar, 0.0, 0.998);
  gl_FragColor = vec4(-1.0, -1.0, -1.0, linDepth);
}
`;

export function createCutoutMaterials(THREE, texture, far = 65.0) {
    const sharedFlip = { value: 0.0 };
    const sharedMap = { value: texture };

    const mat = new THREE.ShaderMaterial({
        vertexShader: CUTOUT_VERT,
        fragmentShader: CUTOUT_COLOR_FRAG,
        side: THREE.DoubleSide,
        transparent: false,
        depthWrite: true,
        depthTest: true,
        uniforms: {
            uMap: sharedMap,
            uFlipX: sharedFlip,
            uOpacity: { value: 1.0 }
        }
    });

    const ndMat = new THREE.ShaderMaterial({
        vertexShader: CUTOUT_VERT,
        fragmentShader: CUTOUT_ND_FRAG,
        side: THREE.DoubleSide,
        depthWrite: true,
        depthTest: true,
        uniforms: {
            uMap: sharedMap,
            uFlipX: sharedFlip,
            uFar: { value: far }
        }
    });

    mat.userData.ndMat = ndMat;
    mat.userData.isCutout = true;
    return { mat, ndMat };
}