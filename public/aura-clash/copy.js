// Aura Clash UI · <aura-copy> · MIT · https://github.com/finktheartist/aura-clash-ui
// Built from src/ by tools/build.mjs. Edit src/, not this file.
var _e=`#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`,kt=`#version 300 es
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uDpr;
uniform float uDark;     // 0.0 = warm paper light, 1.0 = midnight dojo dark
uniform int uMode;       // 0=flameBar, 1=spectralRing, 2=kiAura, 3=beamClash, 4=sealVortex, 5=burstFlare
uniform vec4 uBox;       // cx, cy, hw, hh (CSS px, y-down)
uniform float uRad;      // corner radius (CSS px)
uniform float uLit;      // global visibility 0..1
uniform float uLevel;    // intensity / progress 0..3
uniform float uHeight;   // flame/aura reach (CSS px)
uniform float uSpeed;    // animation speed multiplier
uniform float uParam1;   // mode-specific
uniform float uParam2;   // mode-specific
uniform float uParam3;   // mode-specific
uniform vec3 uOuter;
uniform vec3 uMid;
uniform vec3 uCore;
uniform vec3 uRim;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outBloom;

// --- Clean isotropic 2D Simplex Noise ---
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                     -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);

// Smooth 2-octave painterly noise (sculptural anime silhouettes, ZERO pixel grit!)
float fbm2(vec2 p) {
  float f = 0.64 * (snoise(p) * 0.5 + 0.5);
  p = ROT * p * 2.02 + vec2(11.3, 7.1);
  f += 0.36 * (snoise(p) * 0.5 + 0.5);
  return f;
}

// 3-octave fluid noise for internal flow & beam plasma
float fbm3(vec2 p) {
  float f = 0.56 * (snoise(p) * 0.5 + 0.5);
  p = ROT * p * 2.04 + vec2(17.3, 9.2);
  f += 0.29 * (snoise(p) * 0.5 + 0.5);
  p = ROT * p * 2.08 + vec2(5.7, 13.4);
  f += 0.15 * (snoise(p) * 0.5 + 0.5);
  return f;
}

float ridged2(vec2 p) {
  float n1 = 1.0 - abs(snoise(p));
  p = ROT * p * 2.05 + vec2(6.1, 14.3);
  float n2 = 1.0 - abs(snoise(p));
  return 0.68 * n1 * n1 + 0.32 * n2 * n2;
}

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// Fast 2D Voronoi cellular F1 distance (drives Stylized-Sword-Aura & Godot-style cel flame erosion)
float voronoiF1(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      vec2 r = g + o - f;
      md = min(md, dot(r, r));
    }
  }
  return sqrt(md);
}

float sdRR(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Unified cel-fire compositing shader language across ALL 12 controls!):
// Razor-sharp 3-band stepped cel tiers + deep shadow-tip curl + bold dark-ink calligraphic outline
// on BOTH Warm Paper and Midnight Dojo + selective optical outer halo strictly outside the ink contour.
vec4 shadeSakuga(float field, float temp, float distFromCore, float glowReach) {
  float aa = 0.032;
  float body = smoothstep(-aa, aa, field);

  // Crisp calligraphic anime dark-ink contour tracing every flame tongue on BOTH Paper & Dark!
  float inkW = mix(0.115, 0.095, uDark);
  float innerBody = smoothstep(inkW - aa, inkW + aa, field);
  vec3 cInk   = mix(uRim * 0.72, uRim * 0.34, uDark);
  vec3 cDeep  = mix(uOuter * 0.62, mix(uRim * 0.85, uOuter * 0.72, 0.5), uDark);
  vec3 cOuter = mix(uOuter * 0.94, uOuter * 1.12, uDark);
  vec3 cHot   = mix(uCore, vec3(1.0, 0.996, 0.98), 0.86);

  // Razor-sharp stepped anime luminance ladder (shadow curl -> primary -> neon mid -> white-hot heart!)
  float bandPri  = smoothstep(0.14, 0.19, temp);
  float bandMid  = smoothstep(0.38, 0.43, temp);
  float bandCore = smoothstep(0.66, 0.71, temp);
  float bandHot  = smoothstep(0.84, 0.88, temp);

  vec3 col = mix(cDeep, cOuter, bandPri);
  col = mix(col, uMid, bandMid);
  col = mix(col, uCore, bandCore);
  col = mix(col, cHot, bandHot);
  col = mix(cInk, col, innerBody);

  // Selective luminous optical bloom strictly behind the crisp dark-ink silhouette
  float outside = max(0.0, -field);
  float haloFall = exp(-outside * mix(6.8, 3.6, uDark)) * (1.0 - smoothstep(0.0, glowReach, distFromCore));
  float haloA = (1.0 - body) * haloFall * mix(0.16, 0.48, uDark);
  vec3 haloCol = mix(uOuter, uMid, 0.52);

  float a = clamp(body + haloA * (1.0 - body), 0.0, 1.0);
  vec3 rgb = (col * body + haloCol * haloA * (1.0 - body)) / max(a, 0.0001);
  return vec4(rgb, a);
}

// =========================================================================
// MODE 0: SCULPTED CALLIGRAPHIC SAKUGA FIRE ON SUPER METER & TOAST
// Escalates dramatically from calm LV.1 edge lick -> LV.2 billowing plumes
// -> LV.3 MAX OVERDRIVE (double-layer overdrive aura shroud, side plasma
// jets, vertical ki wind-streaks, incandescent reactor core, detached wisps).
// =========================================================================
vec4 modeFlameBar(vec2 px, vec2 sizeCss) {
  vec2 rel = px - uBox.xy;
  float d = sdRR(rel, uBox.zw, uRad);
  float dOut = max(0.0, d);

  // Smooth boundary safety margin so flames NEVER crop at the canvas edge
  float mFade = smoothstep(0.0, 38.0, px.x) * smoothstep(sizeCss.x, sizeCss.x - 38.0, px.x)
              * smoothstep(0.0, 48.0, px.y) * smoothstep(sizeCss.y, sizeCss.y - 28.0, px.y);

  // Escalation kicks into overdrive EARLY \u2014 starting right at the 2nd notch (LV.2)!
  float od2 = smoothstep(1.35, 2.05, uLevel); // 0 at LV.1, 1.0 at LV.2+
  float od3 = smoothstep(2.25, 3.00, uLevel); // ramps into ULTRA GOD MODE at LV.3!
  float od  = clamp(od2 * 0.52 + od3 * 0.68, 0.0, 1.2);

  float xLeft = uBox.x - uBox.z;
  float xHot = uParam1;
  float sideReachPad = 24.0 + od2 * 44.0 + od3 * 64.0;
  float xMask = smoothstep(xLeft - sideReachPad, xLeft + 2.0, px.x)
              * smoothstep(xHot + sideReachPad, xHot - 4.0, px.x);
  if (xMask < 0.002) return vec4(0.0);

  float above = max(0.0, -rel.y - uBox.w);
  float below = max(0.0, rel.y - uBox.w);
  float topFace = smoothstep(uBox.w * 0.45, -uBox.w * 0.55, rel.y);
  float t = uTime * uSpeed;

  // Fluid S-curve curl warp: strictly capped so flames stay razor-graphic \u2014 ZERO woodgrain marbling!
  float hotDist = abs(px.x - xHot);
  float hotBoost = exp(-(hotDist * hotDist) / (1050.0 + uLevel * 380.0)) * (0.45 + 0.25 * uParam3);
  float wind = uParam2 * (0.26 + 0.24 * hotBoost);

  float xNorm = clamp(rel.x / max(uBox.z, 1.0), -1.6, 1.6);
  float fanOut = (od2 * 0.10 + od3 * 0.14) * xNorm * above;

  float curlAmp = min(22.0 + 4.0 * od3, 9.0 + above * 0.16);
  float curlX = snoise(vec2(px.x * 0.016, px.y * 0.011 + t * 1.75)) * curlAmp;
  float curlY = snoise(vec2(px.x * 0.017 + 13.7, px.y * 0.012 + t * 1.55)) * min(9.0, 4.5 + above * 0.05);
  vec2 q = vec2(px.x + curlX - above * wind - fanOut, px.y + curlY);

  // Sculptural rolling flame billows (2-octave smooth noise -> sweeping anime tongues!)
  float macroBillow = fbm2(vec2(q.x * 0.013 - t * 0.48, t * 0.85));
  float lickShape   = fbm2(vec2(q.x * 0.031, q.y * 0.014 + t * 2.35));
  float sharpTip    = pow(clamp(fbm2(vec2(q.x * 0.045 + 4.2, q.y * 0.019 + t * 3.0)), 0.0, 1.0), 1.45);

  float fullBarMix = smoothstep(0.85, 1.55, uLevel);
  float leadFocus = mix(exp(-pow(max(0.0, xHot - px.x) / 105.0, 1.5)), 1.0, fullBarMix);
  float edgeTaper = smoothstep(xLeft - (16.0 * od2 + 34.0 * od3), xLeft + 18.0, px.x)
                  * smoothstep(xHot + 16.0 + (22.0 * od2 + 44.0 * od3), xHot - 12.0, px.x);
  float arch = 1.0 - (0.14 * od2 + 0.16 * od3) * clamp(xNorm * xNorm, 0.0, 1.3);

  // Furious reactor throb at LV.2 -> LV.3 ULTRA!
  float pulse = 1.0 + od2 * (0.08 * sin(t * 14.0)) + od3 * (0.15 * sin(t * 19.0) + 0.09 * sin(t * 31.0));

  float localH = uHeight * arch * (0.40 + 0.74 * macroBillow) * (0.50 + 0.90 * lickShape)
               * (1.0 + hotBoost) * pulse * (0.36 + 0.64 * edgeTaper) * (0.30 + 0.70 * leadFocus);

  // MASSIVE blazing wing-jets blasting horizontally & diagonally outward off BOTH rounded caps!
  float capSide = smoothstep(uBox.z - 16.0, uBox.z + 10.0, abs(rel.x));
  float capBand = exp(-pow((rel.y + 4.0 * od3) / (26.0 + 18.0 * od3), 2.0));
  float jetStream = fbm2(vec2(abs(rel.x) * 0.030 - t * (3.6 + 2.2 * od3), rel.y * 0.055 + sign(rel.x) * 4.3));
  float jetTip    = fbm2(vec2(abs(rel.x) * 0.052 - t * 5.2, rel.y * 0.085));
  float capJet = capSide * capBand * ((28.0 + 26.0 * jetStream) * od2 + (46.0 + 44.0 * jetStream * (0.6 + 0.6 * jetTip)) * od3) * pulse;

  // Under-bar blazing flames hugging & licking violently around the underside at LV.2 -> LV.3!
  float underNoise = fbm2(vec2(q.x * 0.044, q.y * 0.035 - t * 3.2));
  float rimBot = (2.6 + uLevel * 1.4 + od2 * 8.0 * underNoise + od3 * 16.0 * underNoise)
               * smoothstep(uBox.w + 8.0 + od2 * 14.0 + od3 * 22.0, -uBox.w * 0.2, rel.y);
  float flameReach = max(rimBot, max(capJet, localH * topFace));

  float rawField = (flameReach - dOut) / max(flameReach, 1.0);
  float tipCarve = smoothstep(0.16, 0.92, above / max(uHeight, 1.0));
  // Voronoi crescent anime flame erosion (matches fire!)
  float vorBar = voronoiF1(vec2(q.x * 0.025, (q.y + t * (82.0 + 48.0 * od)) * 0.021));
  float vorCarve = ((1.0 - vorBar) - 0.52) * (0.42 + 0.38 * tipCarve);
  float field = rawField + ((sharpTip - 0.38) * 0.32 + vorCarve) * max(topFace, capSide * od2);

  // Detached calligraphic teardrop flame droplets flying high out of the inferno
  vec2 dq = vec2(q.x * 0.040, (q.y + t * (62.0 + 45.0 * od)) * 0.025);
  float dropN = snoise(dq);
  float dropZone = (1.0 - smoothstep(uHeight * 0.44, uHeight * 1.65, above))
                 * smoothstep(10.0, 26.0, above) * edgeTaper * topFace;
  if (dropZone > 0.02) {
    float dropField = (dropN - (0.65 - 0.08 * od)) * 3.9;
    field = max(field, mix(-2.0, dropField, dropZone));
  }

  // Internal temperature: white-hot ionized reactor core -> electric neon mid -> saturated primary -> shadow curl tips!
  float contact = exp(-dOut / (8.0 + uLevel * 3.0 + od3 * 8.0)) * (0.44 + 0.56 * topFace + 0.30 * od);
  float innerFlow = fbm2(vec2(q.x * 0.036, q.y * 0.017 + t * 2.9));
  float temp = clamp(field * 0.52 + contact * (0.58 + 0.22 * od) + (innerFlow - 0.46) * 0.28, 0.0, 1.0);

  vec4 res = shadeSakuga(field, temp, dOut, uHeight * (1.35 + 0.45 * od));

  // --- OVERDRIVE VERTICAL KI SPIRES (STARTS AT LV.2, GOES NUCLEAR AT LV.3 ULTRA!) ---
  if (od > 0.02) {
    float sx = (rel.x - fanOut * 0.55) * 0.035 + sin(above * 0.028 + t * 5.8) * 0.24;
    float s1 = pow(clamp(1.0 - abs(snoise(vec2(sx, (px.y + t * (145.0 + 75.0 * od3)) * 0.0042))), 0.0, 1.0), 2.2);
    float s2 = pow(clamp(1.0 - abs(snoise(vec2(sx * 1.95 + 8.7, (px.y + t * (215.0 + 95.0 * od3)) * 0.0062))), 0.0, 1.0), 2.5);
    float spires = max(s1, s2 * 0.88);

    float spireMaxH = uHeight * (1.30 + 0.42 * od3) * arch * (0.52 + 0.68 * s1) * pulse;
    float hMask = smoothstep(spireMaxH, 6.0, above) * smoothstep(2.0, 16.0, above)
                * smoothstep(uBox.z + 32.0 + 36.0 * od3, uBox.z * 0.45, abs(rel.x)) * topFace;

    float spireBody = smoothstep(0.24, 0.50, spires * (0.50 + 0.98 * hMask)) * hMask;
    float spireCore = smoothstep(0.52, 0.76, spires * (0.58 + 0.98 * hMask)) * hMask;
    // Element-reactive overdrive spires (Arcane violet / Thunder cyan-gold / Solar crimson-gold!)
    vec3 spireLow = mix(uOuter, uOuter * 1.18, uDark);
    vec3 spireMid = mix(uMid, mix(uMid, uCore, 0.35), uDark);
    vec3 spireCol = mix(spireLow, spireMid, smoothstep(0.20, 0.56, spires));
    vec3 hotTip   = mix(uCore, vec3(1.0, 0.99, 0.96), 0.55 + od3 * 0.30);
    spireCol = mix(spireCol, hotTip, spireCore * mix(0.75, 1.0, uDark));

    float backGlow = exp(-dOut / (38.0 + 22.0 * od3 + 18.0 * uDark)) * smoothstep(uBox.w + 20.0, -uBox.w, rel.y)
                   * edgeTaper * od * mix(0.28, 0.52, uDark);
    float spireA = clamp(spireBody * mix(0.84, 0.92, uDark) * clamp(od * 1.1, 0.0, 1.0) + backGlow, 0.0, 1.0);
    vec3 backCol = mix(uMid, spireCol, clamp(spireBody * 1.5, 0.0, 1.0));

    float outA = clamp(res.a + spireA * (1.0 - res.a), 0.0, 1.0);
    res.rgb = (res.rgb * res.a + backCol * spireA * (1.0 - res.a)) / max(outA, 0.0001);
    res.a = outA;
  }

  // Rising glowing ember streaks (dense blazing storm from LV.2 -> LV.3!)
  vec2 spGrid = vec2(px.x / (22.0 - 7.0 * clamp(od, 0.0, 1.0)), (px.y + t * (58.0 + 62.0 * od)) / 26.0);
  vec2 si = floor(spGrid), sf = fract(spGrid) - 0.5;
  float sh = hash21(si + vec2(3.1, 7.7));
  if (sh > (0.85 - 0.14 * clamp(od, 0.0, 1.0))) {
    vec2 dp = sf - (vec2(hash21(si + 1.3), hash21(si + 9.1)) - 0.5) * 0.45;
    dp.x += dp.y * (0.20 - 0.14 * clamp(od, 0.0, 1.0));
    float sd = length(vec2(dp.x * 3.2, dp.y * 0.9));
    float sLife = smoothstep(uHeight * (2.0 + 0.6 * od), 8.0, above) * smoothstep(3.0, 14.0, above) * edgeTaper;
    float sp = (1.0 - smoothstep(0.05, 0.15, sd)) * sLife;
    res.rgb = mix(res.rgb, mix(uCore, vec3(1.0), 0.85), sp);
    res.a = max(res.a, sp * 0.98);
  }

  float outsidePill = smoothstep(-1.5, 1.0, d);
  res.a *= outsidePill * xMask * mFade;
  return res;
}

// =========================================================================
// MODE 1: SLEEK SPECTRAL GHOST-FLAME PERIMETER (CHECKBOX OVERDRIVE)
// =========================================================================
vec4 modeSpectralRing(vec2 px, vec2 sizeCss) {
  vec2 rel = px - uBox.xy;
  float d = sdRR(rel, uBox.zw, uRad);
  float dOut = max(0.0, d);
  float mFade = smoothstep(0.0, 12.0, px.x) * smoothstep(sizeCss.x, sizeCss.x - 12.0, px.x)
              * smoothstep(0.0, 14.0, px.y) * smoothstep(sizeCss.y, sizeCss.y - 10.0, px.y);

  float t = uTime * uSpeed;
  float above = max(0.0, -rel.y - uBox.w);
  float topBias = smoothstep(uBox.w * 0.45, -uBox.w * 0.85, rel.y);

  // Smooth calligraphic sway for ghost-flame crest (zero speckled noise!)
  float swayX = snoise(vec2(rel.x * 0.032, rel.y * 0.025 + t * 1.7)) * (7.0 + above * 0.32);
  vec2 q = vec2(rel.x + swayX, rel.y);

  float crestWave = fbm2(vec2(q.x * 0.052, q.y * 0.030 + t * 2.1));
  float centerTaper = exp(-(rel.x * rel.x) / (uBox.z * uBox.z * 1.35));
  float topReach = uHeight * (0.42 + 0.82 * centerTaper) * (0.55 + 0.75 * crestWave);

  // Crisp glowing aura rim hugging all 4 sides, licking slightly upward on sides, clean bottom!
  float rimWob = fbm2(vec2(q.x * 0.06 + q.y * 0.05, t * 2.3));
  float rimWidth = (3.8 + 3.4 * rimWob) * (0.62 + 0.48 * topBias);

  float onSide = smoothstep(uBox.z - 4.0, uBox.z + 2.0, abs(rel.x)) * smoothstep(uBox.w * 0.55, -uBox.w * 0.4, rel.y);
  float sideLick = fbm2(vec2(sign(rel.x) * 2.5, (rel.y + t * 40.0) * 0.055));
  float sideReach = onSide * (4.5 + 8.5 * sideLick);

  float topZone = smoothstep(uBox.z + 10.0, uBox.z * 0.3, abs(rel.x)) * smoothstep(4.0, -uBox.w * 0.5, rel.y);
  float reach = max(rimWidth, max(sideReach, topReach * topZone));

  float field = (reach - dOut) / max(reach, 1.0);
  // Smooth sharp tip pinch on top ghost tongue
  float tipPinch = fbm2(vec2(q.x * 0.068 + 3.1, q.y * 0.036 + t * 2.6));
  field += (tipPinch - 0.46) * (0.24 + 0.28 * smoothstep(4.0, uHeight, above));

  // Clean detached soul teardrop rising cleanly off the crest
  float wispZone = smoothstep(uHeight * 1.75, uHeight * 0.55, above)
                 * smoothstep(10.0, 22.0, above)
                 * smoothstep(uBox.z + 8.0, 0.0, abs(rel.x));
  float wn = snoise(vec2(q.x * 0.068, (q.y + t * 48.0) * 0.048));
  field = max(field, (wn - 0.68) * 3.8 * wispZone - (1.0 - wispZone) * 2.0);

  float contact = exp(-dOut / 5.5);
  float temp = clamp(field * 0.72 + contact * 0.56 + (crestWave - 0.45) * 0.24, 0.0, 1.0);

  vec4 res = shadeSakuga(field, temp, dOut, uHeight * 1.4);
  res.a *= smoothstep(-1.4, 1.0, d) * mFade;
  return res;
}

// =========================================================================
// MODE 2: VERTICAL KI POWER-CHARGE SHROUD (TEXT INPUT & ACTIVE TAB)
// =========================================================================
vec4 modeKiAura(vec2 px, vec2 sizeCss) {
  vec2 rel = px - uBox.xy;
  float d = sdRR(rel, uBox.zw, uRad);
  float dOut = max(0.0, d);
  float mFade = smoothstep(0.0, 14.0, px.x) * smoothstep(sizeCss.x, sizeCss.x - 14.0, px.x)
              * smoothstep(0.0, 18.0, px.y) * smoothstep(sizeCss.y, sizeCss.y - 10.0, px.y);

  float t = uTime * uSpeed;
  float above = max(0.0, -rel.y - uBox.w);
  float topBias = smoothstep(uBox.w * 0.45, -uBox.w * 0.85, rel.y);

  // Smooth calligraphic upward-sweeping ki curtains (arched naturally, ZERO flat top ceiling!)
  float sway = snoise(vec2(rel.x * 0.022, rel.y * 0.014 + t * 1.8)) * (8.0 + above * 0.24);
  vec2 q = vec2(rel.x + sway, rel.y);

  // Natural hero arch: taller irregular pillars across the width, gracefully tapering toward corners
  float xNorm = clamp(rel.x / max(uBox.z + 8.0, 1.0), -1.0, 1.0);
  float arch = 0.52 + 0.48 * (1.0 - xNorm * xNorm * 0.68);
  float pillars = fbm2(vec2(q.x * 0.036, q.y * 0.013 + t * 2.2));
  float streaks = fbm2(vec2(q.x * 0.062 + 7.1, q.y * 0.016 + t * 2.9));

  float topReach = uHeight * arch * (0.42 + 0.88 * pillars) * (0.65 + 0.55 * streaks) * topBias;
  float rimReach = (3.4 + 3.0 * pillars) * (1.0 - smoothstep(-uBox.w * 0.4, uBox.w + 8.0, rel.y));
  float reach = max(rimReach, topReach);

  // Voronoi crescent cel flame carving (matches Tabs & Command Input!)
  float vorKi = voronoiF1(vec2(q.x * 0.032, (q.y + t * 78.0) * 0.024));
  float field = (reach - dOut) / max(reach, 1.0)
              + ((streaks - 0.48) * 0.26 + ((1.0 - vorKi) - 0.52) * 0.44) * topBias;
  float contact = exp(-dOut / 6.0);
  float temp = clamp(field * 0.54 + contact * 0.62 + (streaks - 0.48) * 0.24, 0.0, 1.0);

  vec4 res = shadeSakuga(field, temp, dOut, uHeight * 1.4);

  // Floating ink-rimmed 4-point anime diamond mana sparks rising off the cel ki shroud!
  vec2 spK = vec2(q.x / 26.0, (-rel.y - t * 48.0) / 28.0);
  vec2 ki = floor(spK), kf = fract(spK) - 0.5;
  if (hash21(ki + vec2(5.1, 8.7)) > 0.78) {
    vec2 dp = kf - (hash22(ki + 2.7) - 0.5) * 0.44;
    float dDia = abs(dp.x) * 2.1 + abs(dp.y) * 1.15;
    float sZone = smoothstep(6.0, 22.0, above) * (1.0 - smoothstep(uHeight * 1.0, uHeight * 1.65, above))
                * (1.0 - smoothstep(uBox.z * 0.82, uBox.z * 1.18, abs(rel.x)));
    if (sZone > 0.02) {
      float diaOut = (1.0 - smoothstep(0.14, 0.19, dDia)) * sZone;
      float diaIn  = (1.0 - smoothstep(0.07, 0.11, dDia)) * sZone;
      vec3 cInkK = mix(uRim * 0.72, uRim * 0.34, uDark);
      vec3 dCol = mix(cInkK, mix(uMid, vec3(1.0), 0.72), diaIn);
      res.rgb = mix(res.rgb, dCol, diaOut);
      res.a = clamp(res.a + diaOut * (1.0 - res.a), 0.0, 1.0);
    }
  }

  res.a *= smoothstep(-1.2, 1.1, d) * mFade;
  return res;
}

// =========================================================================
// MODE 3: REAL-TIME DUAL ENERGY BEAM CLASH (SLIDER)
// =========================================================================
// =========================================================================
// MODE 3: REAL-TIME DUAL ENERGY BEAM CLASH (CONCEPT A \xB7 SLIDER)
// Left = Electric Cyan-Blue beam flowing RIGHTWARD
// Right = Blazing Solar Crimson-Gold beam flowing LEFTWARD
// uLevel: 0.0 (Deadlock) -> 1.0 (Overpowering) -> 2.0 (Beam Break Finish!)
// uParam1: clash X (CSS px), uParam2: push (-1..1), uParam3: surge (0..1.6)
// =========================================================================
vec4 modeBeamClash(vec2 px, vec2 sizeCss) {
  float cx = uParam1;
  float cy = uBox.y;
  float x0 = uBox.x - uBox.z;
  float x1 = uBox.x + uBox.z;
  float push = clamp(uParam2, -1.0, 1.0);
  float surge = clamp(uParam3, 0.0, 1.6);
  float ovp = smoothstep(0.18, 0.95, uLevel); // 0->1 overpowering
  float brk = smoothstep(1.15, 2.00, uLevel); // 0->1 BEAM BREAK FINISH!
  float t = uTime * uSpeed;

  // Generous self-contained feather so beams & explosions NEVER crop on canvas edges
  float mFade = smoothstep(0.0, 44.0, px.x) * smoothstep(sizeCss.x, sizeCss.x - 44.0, px.x)
              * smoothstep(0.0, 38.0, px.y) * smoothstep(sizeCss.y, sizeCss.y - 38.0, px.y);

  float dy = px.y - cy;
  float ady = abs(dy);
  float dx = px.x - cx;

  // Parabolic bow-shock curve bending violently away from the overpowering beam
  float bowOffset = (dy * dy) * (-0.011 * push * (1.0 + 0.5 * ovp) + 0.002 * sin(t * 16.0));
  float seamDx = dx - bowOffset;
  float nearCore = exp(-(seamDx * seamDx) / (1550.0 + 900.0 * ovp));
  float pulse = 1.0 + ovp * 0.07 * sin(t * 18.0) + brk * (0.14 * sin(t * 25.0) + 0.08 * sin(t * 39.0));

  float cyanWin = smoothstep(0.05, 0.45, push);
  float redWin  = smoothstep(-0.05, -0.45, push);

  // When BEAM BREAK hits at right cap (cyanWin) or left cap (redWin), super-beam blasts PAST the rail!
  float blastReachR = 118.0 * brk * cyanWin;
  float blastReachL = 118.0 * brk * redWin;

  // --- LEFT BEAM: Electric Cyan-Blue flowing RIGHTWARD (tapered aerodynamic anime spear tips!) ---
  float tipLx = x0 - 44.0;
  float uTipL = clamp((px.x - tipLx) / 92.0, 0.0, 1.0);
  float pointL = pow(uTipL, 0.72); // smooth pointed spear cone from 0px tip to full beam body!
  float uBlastR = clamp((x1 + blastReachR - px.x) / max(42.0, blastReachR * 0.92), 0.0, 1.0);
  float pointBlastR = mix(1.0, pow(uBlastR, 0.72), brk * cyanWin);
  float endTaperL = pointL * pointBlastR;

  float leftActive = smoothstep(tipLx - 2.0, tipLx + 4.0, px.x)
                   * mix(1.0 - smoothstep(-5.0, 10.0, seamDx), 1.0 - smoothstep(x1 + blastReachR - 4.0, x1 + blastReachR + 4.0, px.x), brk * cyanWin);
  float nL1 = fbm2(vec2(px.x * 0.022 - t * (6.2 + 3.8 * ovp + 2.8 * brk), dy * 0.055));
  float nL2 = fbm2(vec2(px.x * 0.042 - t * (9.5 + 4.5 * brk), dy * 0.088 + (nL1 - 0.5) * 0.85));
  float baseL = (11.5 + 3.5 * surge + 6.8 * ovp * cyanWin + 12.0 * brk * cyanWin + 6.5 * nearCore * (1.0 - brk * 0.5)) * pulse;
  float halfHL = baseL * (0.76 + 0.44 * nL1) * endTaperL;
  halfHL += exp(-pow(max(0.0, -seamDx) / 34.0, 1.5)) * (8.0 + 8.0 * surge + 6.0 * ovp) * nL2 * (1.0 - brk * 0.5) * endTaperL;
  // Crisp contained cap flare where the beam blows out the endcap!
  float capFlareR = exp(-pow((px.x - x1) / 36.0, 2.0)) * exp(-ady / 44.0) * brk * cyanWin * (18.0 + 12.0 * nL2) * pointBlastR;
  halfHL += capFlareR;
  float safeHL = max(halfHL, 0.35);
  float fieldL = (halfHL - ady) / safeHL + (nL2 - 0.48) * (0.22 + 0.10 * ovp) * smoothstep(0.08, 0.45, endTaperL);
  // Keep pointed spear tips razor-clean with crisp outline
  float tipCleanL = smoothstep(0.02, 0.12, endTaperL);
  float maskL = smoothstep(-0.05, 0.05, fieldL) * leftActive * tipCleanL;
  float coreL = smoothstep(0.30, 0.70, fieldL + (1.0 - ady / max(safeHL * 0.58, 0.35)) * 0.48) * leftActive * tipCleanL;
  float hotL  = smoothstep(0.66, 0.90, fieldL + exp(-ady / (4.4 + 3.6 * brk * cyanWin)) * 0.62) * leftActive * tipCleanL;

  vec3 colL = mix(vec3(0.08, 0.34, 0.98), vec3(0.14, 0.88, 1.0), smoothstep(0.16, 0.52, fieldL + nL1 * 0.22));
  // At BEAM BREAK, add incandescent golden-white energy edge inside the cyan energy blast!
  colL = mix(colL, vec3(1.0, 0.86, 0.32), brk * cyanWin * smoothstep(x1 - 22.0, x1 + 48.0, px.x) * (1.0 - coreL) * 0.55);
  colL = mix(colL, vec3(0.78, 0.98, 1.0), coreL);
  colL = mix(colL, vec3(1.0, 1.0, 1.0), hotL);
  colL = mix(colL, vec3(0.05, 0.10, 0.34), maskL * (1.0 - smoothstep(0.03, 0.13, fieldL)) * mix(0.62, 0.34, uDark));
  float haloL = (1.0 - maskL) * exp(-max(0.0, -fieldL) * mix(5.4, 3.2, uDark)) * exp(-ady / 54.0) * leftActive * endTaperL * mix(0.24 + 0.12 * brk, 0.64, uDark);

  // --- RIGHT BEAM: Blazing Solar Crimson-Gold flowing LEFTWARD (tapered aerodynamic anime spear tips!) ---
  float tipRx = x1 + 44.0;
  float uTipR = clamp((tipRx - px.x) / 92.0, 0.0, 1.0);
  float pointR = pow(uTipR, 0.72);
  float uBlastL = clamp((px.x - (x0 - blastReachL)) / max(42.0, blastReachL * 0.92), 0.0, 1.0);
  float pointBlastL = mix(1.0, pow(uBlastL, 0.72), brk * redWin);
  float endTaperR = pointR * pointBlastL;

  float rightActive = (1.0 - smoothstep(tipRx - 4.0, tipRx + 2.0, px.x))
                    * mix(smoothstep(-10.0, 5.0, seamDx), smoothstep(x0 - blastReachL - 4.0, x0 - blastReachL + 4.0, px.x), brk * redWin);
  // Suppress losing beam completely during opponent's BEAM BREAK
  leftActive  *= (1.0 - brk * redWin);
  rightActive *= (1.0 - brk * cyanWin);

  float nR1 = fbm2(vec2(px.x * 0.022 + t * (6.2 + 3.8 * ovp + 2.8 * brk), dy * 0.055 + 7.3));
  float nR2 = fbm2(vec2(px.x * 0.042 + t * (9.5 + 4.5 * brk), dy * 0.088 + (nR1 - 0.5) * 0.85));
  float baseR = (11.5 + 3.5 * surge + 6.8 * ovp * redWin + 12.0 * brk * redWin + 6.5 * nearCore * (1.0 - brk * 0.5)) * pulse;
  float halfHR = baseR * (0.76 + 0.44 * nR1) * endTaperR;
  halfHR += exp(-pow(max(0.0, seamDx) / 34.0, 1.5)) * (8.0 + 8.0 * surge + 6.0 * ovp) * nR2 * (1.0 - brk * 0.5) * endTaperR;
  float capFlareL = exp(-pow((px.x - x0) / 36.0, 2.0)) * exp(-ady / 44.0) * brk * redWin * (18.0 + 12.0 * nR2) * pointBlastL;
  halfHR += capFlareL;
  float safeHR = max(halfHR, 0.35);
  float fieldR = (halfHR - ady) / safeHR + (nR2 - 0.48) * (0.22 + 0.10 * ovp) * smoothstep(0.08, 0.45, endTaperR);
  float tipCleanR = smoothstep(0.02, 0.12, endTaperR);
  float maskR = smoothstep(-0.05, 0.05, fieldR) * rightActive * tipCleanR;
  float coreR = smoothstep(0.30, 0.70, fieldR + (1.0 - ady / max(safeHR * 0.58, 0.35)) * 0.48) * rightActive * tipCleanR;
  float hotR  = smoothstep(0.66, 0.90, fieldR + exp(-ady / (4.4 + 3.6 * brk * redWin)) * 0.62) * rightActive * tipCleanR;

  vec3 colR = mix(vec3(0.92, 0.09, 0.32), vec3(1.0, 0.70, 0.12), smoothstep(0.16, 0.52, fieldR + nR1 * 0.22));
  colR = mix(colR, vec3(1.0, 0.95, 0.58), coreR);
  colR = mix(colR, vec3(1.0, 0.995, 0.96), hotR);
  colR = mix(colR, vec3(0.30, 0.04, 0.12), maskR * (1.0 - smoothstep(0.03, 0.13, fieldR)) * mix(0.62, 0.34, uDark));
  float haloR = (1.0 - maskR) * exp(-max(0.0, -fieldR) * mix(5.4, 3.2, uDark)) * exp(-ady / 54.0) * rightActive * endTaperR * mix(0.24 + 0.12 * brk, 0.64, uDark);

  // --- CLASH CORE REACTOR ORB / SHATTERED CAP EXPLOSION CORE ---
  float orbX = mix(cx, cyanWin > 0.5 ? x1 + 2.0 : x0 - 2.0, brk);
  vec2 cRel = px - vec2(orbX, cy);
  float r = length(cRel);
  float ang = atan(cRel.y, cRel.x);
  float spikes = ridged2(vec2(cos(ang) * 2.2 + t * 2.6, sin(ang) * 2.2 - t * 2.2));
  float clashR = (18.0 + 5.5 * surge + 7.5 * ovp + 18.0 * brk) * (0.78 + 0.46 * spikes) * pulse;
  float coreField = (clashR - r) / max(clashR, 1.0);
  float coreBody = smoothstep(-0.05, 0.05, coreField);
  float coreWhite = smoothstep(0.24, 0.60, coreField);
  float sideMix = smoothstep(-6.0, 6.0, seamDx);
  vec3 clashCyan = vec3(0.18, 0.86, 1.0);
  vec3 clashGold = vec3(1.0, 0.62, 0.14);
  vec3 sphereEdge = mix(mix(clashCyan, clashGold, sideMix), cyanWin > 0.5 ? vec3(1.0, 0.78, 0.22) : vec3(1.0, 0.34, 0.18), brk);
  vec3 sphereCol = mix(sphereEdge, vec3(1.0, 0.995, 0.95), coreWhite);
  sphereCol = mix(sphereCol, mix(vec3(0.07, 0.16, 0.45), vec3(0.36, 0.05, 0.18), sideMix),
                  coreBody * (1.0 - smoothstep(0.04, 0.14, coreField)) * mix(0.44, 0.08, uDark));
  float sphereHalo = (1.0 - coreBody) * exp(-max(0.0, -coreField) * mix(4.8, 2.8, uDark)) * exp(-r / 68.0) * mix(0.32 + 0.16 * brk, 0.74, uDark);

  float aL = clamp(maskL + haloL, 0.0, 1.0);
  vec3 rgbL = (colL * maskL + vec3(0.16, 0.72, 1.0) * haloL) / max(aL, 0.0001);
  float aR = clamp(maskR + haloR, 0.0, 1.0);
  vec3 rgbR = (colR * maskR + vec3(1.0, 0.48, 0.16) * haloR) / max(aR, 0.0001);

  float wL = aL * (1.0 - sideMix * 0.5 * (1.0 - brk));
  float wR = aR * (0.5 + sideMix * 0.5);
  float beamA = clamp(aL + aR * (1.0 - aL * 0.6), 0.0, 1.0);
  vec3 beamRgb = (rgbL * wL + rgbR * wR) / max(wL + wR, 0.0001);

  float aS = clamp(coreBody + sphereHalo, 0.0, 1.0);
  vec3 rgbS = (sphereCol * coreBody + sphereEdge * sphereHalo) / max(aS, 0.0001);

  float outA = clamp(aS + beamA * (1.0 - coreBody), 0.0, 1.0);
  vec3 outRgb = mix(beamRgb, rgbS, clamp(coreBody + sphereHalo * (1.0 - beamA * 0.5), 0.0, 1.0));
  return vec4(outRgb, outA * mFade);
}

// =========================================================================
// MODE 4: CONCEPT B \xB7 SINGULARITY HOLD (SELF-CONTAINED ZERO-CROP VORTEX & FLAME RING)
// uLevel: hold progress 0..1 (0..0.36 Awakening golden-crimson flames -> 0.36..1.0 Gravity Implosion)
// uParam1: blast 0..1 (Domain Detonation starburst & dome)
// =========================================================================
vec4 modeSealVortex(vec2 px, vec2 sizeCss) {
  vec2 rel = px - uBox.xy;
  float r = length(rel);
  float maxR = min(sizeCss.x, sizeCss.y) * 0.45;
  float ringR = uBox.z; // ~66px golden arcane ring radius
  float prog = clamp(uLevel, 0.0, 1.0);
  float blast = clamp(uParam1, 0.0, 1.0);
  float t = uTime * uSpeed;

  // Strict radial safety feather so ZERO glow or flame ever touches the canvas edge
  float env = smoothstep(maxR, maxR * 0.62, r);
  if (env < 0.002) return vec4(0.0);

  vec4 res = vec4(0.0);

  if (prog > 0.005 && blast < 0.85) {
    float chargeVis = smoothstep(0.0, 0.08, prog) * (1.0 - blast);
    float imp = smoothstep(0.32, 0.56, prog); // 0 = Awakening flame ring, 1 = Gravity Implosion
    float pinch = smoothstep(0.88, 1.0, prog);
    float ang = atan(rel.y, rel.x);

    // --- STAGE 1: ELEMENT-SYNCED VORONOI CEL CURLING FLAMES AROUND THE RUNES ---
    float flameFade = (1.0 - imp * 0.72) * chargeVis;
    if (flameFade > 0.01) {
      float swirlDist = r - ringR;
      float curlA = ang - t * 1.35 - max(0.0, swirlDist) * 0.026;
      float lick1 = fbm2(vec2(cos(curlA) * 1.85 + t * 0.65, sin(curlA) * 1.85 - t * 0.72));
      float lick2 = fbm2(vec2(cos(curlA * 2.0 + 2.4) * 2.1 - t * 1.05, sin(curlA * 2.0) * 2.1 + t * 0.85));
      float vorS = voronoiF1(vec2(cos(curlA) * 3.1 + t * 0.9, sin(curlA) * 3.1 - t * 0.9));
      float flameReach = (28.0 + 20.0 * smoothstep(0.0, 0.35, prog)) * (0.44 + 0.96 * lick1 * lick2);
      float outerBand = (flameReach - max(0.0, swirlDist)) / max(flameReach, 1.0);
      float innerCut = smoothstep(ringR - 12.0, ringR - 2.0, r);
      float fField = (outerBand + (lick2 - 0.44) * 0.36 + ((1.0 - vorS) - 0.52) * 0.44) * innerCut - (1.0 - innerCut) * 1.8;
      float fTemp = clamp(fField * 0.56 + exp(-abs(swirlDist) / 10.0) * 0.68, 0.0, 1.0);
      vec4 fRes = shadeSakuga(fField, fTemp, max(0.0, swirlDist), 56.0);
      fRes.a *= flameFade * env;
      res = fRes;
    }

    // --- STAGE 2: SELF-CONTAINED INWARD GRAVITY SINGULARITY VORTEX (Element-Synced!) ---
    if (imp > 0.01) {
      vec2 pillRel = rel / vec2(1.56, 0.84);
      float pr = length(pillRel);
      float swirlAng = atan(pillRel.y, pillRel.x) + log(max(pr, 16.0)) * (2.6 + imp * 1.6) + t * (4.4 + imp * 3.8);
      vec2 sp = vec2(cos(swirlAng), sin(swirlAng)) * (2.2 + (pr / maxR) * 3.0);
      float wisp = fbm2(sp + vec2(t * 1.2, -t * 0.9));
      float reach = mix(ringR * 1.56, ringR * 0.98, pinch);
      float band = smoothstep(ringR * 0.44, ringR * 0.84, pr) * (1.0 - smoothstep(ringR * 0.78, reach, pr));
      float vField = (band * (0.58 + 0.88 * wisp) - 0.32) * 2.5;
      float vBody = smoothstep(-0.06, 0.06, vField);
      float armPhase = sin(swirlAng * 2.0);
      vec3 vCol = mix(uOuter, uMid, smoothstep(-0.25, 0.25, armPhase));
      vCol = mix(uRim * 1.25, vCol, smoothstep(0.18, 0.72, vField));
      vCol = mix(vCol, mix(uCore, vec3(1.0), 0.75), smoothstep(0.68, 0.96, vField) * 0.60 + pinch * 0.45);
      float vHalo = exp(-abs(pr - ringR * 0.86) / (14.0 + 8.0 * imp)) * (0.24 + 0.30 * imp) * mix(0.30, 0.72, uDark);
      float va = clamp((vBody * mix(0.46, 0.62, uDark) + vHalo) * imp * chargeVis * env, 0.0, 0.90);
      vec3 vrgb = mix(uOuter, vCol, clamp(vBody + 0.35, 0.0, 1.0));
      res.rgb = mix(res.rgb, vrgb, va);
      res.a = clamp(res.a + va * (1.0 - res.a * 0.50), 0.0, 1.0);
    }
  }

  // --- STAGE 3: SELF-CONTAINED DOMAIN DETONATION STARBURST & ENERGY DOME (Element-Synced!) ---
  if (blast > 0.001) {
    float ease = 1.0 - pow(1.0 - blast, 3.0);
    float domeR = mix(ringR * 0.72, maxR * 0.86, ease);
    float fade = 1.0 - smoothstep(0.38, 1.0, blast);
    float ang = atan(rel.y, rel.x);
    float edgeNoise = snoise(vec2(cos(ang) * 3.6, sin(ang) * 3.6 + t * 5.0)) * 3.5 * (1.0 - blast * 0.5);
    float rd = r + edgeNoise;

    float shell = exp(-abs(rd - domeR) / (7.0 + 9.0 * (1.0 - blast)));
    float innerGlow = exp(-r / (52.0 * (1.0 - blast * 0.45))) * (1.0 - blast * 0.7);
    vec3 domeCol = mix(uOuter, uMid, smoothstep(0.25, 0.75, shell + innerGlow));
    domeCol = mix(domeCol, mix(uCore, vec3(1.0), 0.85), smoothstep(0.45, 0.88, shell + innerGlow));
    float domeA = clamp((shell * 0.92 + innerGlow * 0.78) * fade * env, 0.0, 1.0);

    res.rgb = mix(res.rgb, domeCol, domeA);
    res.a = clamp(res.a + domeA * (1.0 - res.a * 0.35), 0.0, 1.0);
  }
  return res;
}

// =========================================================================
// MODE 5: RADIAL FINISHING-BLOW KI FLARE BURST (UNLEASH PRIMARY BUTTON)
// =========================================================================
vec4 modeBurstFlare(vec2 px, vec2 sizeCss) {
  vec2 rel = px - uBox.xy;
  float r = length(rel);
  float maxR = min(sizeCss.x, sizeCss.y) * 0.48;
  float k = clamp(uParam1, 0.0, 1.0);
  float t = uTime * uSpeed;

  float env = smoothstep(maxR, maxR * 0.65, r);
  if (env < 0.002 || k <= 0.001 || k >= 0.999) return vec4(0.0);

  float ang = atan(rel.y, rel.x);
  float easeOut = 1.0 - pow(1.0 - k, 3.0);
  float fade = 1.0 - smoothstep(0.48, 1.0, k);

  float petals = ridged2(vec2(cos(ang) * 3.4, sin(ang) * 3.4) + vec2(r * 0.014 - k * 3.2, t * 0.4));
  float sub    = fbm2(vec2(cos(ang) * 5.2 + 4.1, sin(ang) * 5.2) - vec2(k * 3.6));

  float outerR = mix(26.0, maxR * 0.96, easeOut) * (0.64 + 0.62 * petals);
  float innerHole = mix(0.0, maxR * 0.56, smoothstep(0.18, 0.95, k)) * (0.80 + 0.32 * sub);

  float field = min((outerR - r) / max(outerR, 1.0), (r - innerHole) / max(outerR * 0.4, 1.0));
  field += (petals - 0.5) * 0.38;

  float temp = clamp(field * 0.72 + (1.0 - k) * 0.52 + (sub - 0.45) * 0.28, 0.0, 1.0);
  vec4 res = shadeSakuga(field, temp, max(0.0, r - outerR * 0.5), maxR * 0.5);
  res.a *= fade * env;
  return res;
}

// =========================================================================
// MODE 6: UPGRADE 01 \xB7 RISING 3-BAND STEPPED CEL-ERODED KI AURA (CONTROL 01)
// Inspired by IRCSS/Stylized-Sword-Aura & GDQuest/godot-shaders:
// Voronoi-eroded organic rising anime flame tongues with crisp 3-band stepped
// cel shading, bold dark-ink calligraphic outline, and detached diamond sparks.
// =========================================================================
vec4 modeCelKiFlame(vec2 px, vec2 sizeCss) {
  vec2 rel = px - uBox.xy;
  float dPill = sdRR(rel, uBox.zw, uRad);
  float t = uTime * uSpeed;
  float lvl = clamp(uLevel, 0.25, 1.65);

  // Soft canvas margin fade so curling tips never clip cleanly
  float mFade = smoothstep(0.0, 18.0, px.x) * (1.0 - smoothstep(sizeCss.x - 18.0, sizeCss.x, px.x))
              * smoothstep(0.0, 22.0, px.y) * (1.0 - smoothstep(sizeCss.y - 12.0, sizeCss.y, px.y));
  if (mFade < 0.002) return vec4(0.0);

  // Coordinate measured upward from the pill top lip (yUp = 0 at pill center, > hh above pill)
  float yUp = -rel.y;
  float above = max(0.0, yUp - uBox.w * 0.45);
  float flameH = uHeight * (0.72 + 0.46 * lvl);
  float hNorm = above / max(flameH, 1.0);

  // Sculptural multi-fingered S-curve flame sway + curling tips (closer to
  float sway = snoise(vec2(rel.x * 0.017, yUp * 0.015 - t * 2.2)) * (13.0 + above * 0.28)
             + sin(yUp * 0.055 - t * 4.9) * (4.5 + above * 0.10);
  float xTaper = 1.0 + hNorm * 0.68;
  vec2 q = vec2((rel.x + sway) * xTaper, yUp);

  // Hero multi-tongue flame crown: tall curling central spire + twin flanking curling hook tongues!
  float xHalf = uBox.z * (0.96 + 0.08 * lvl);
  float xEnv = 1.0 - pow(abs(q.x) / max(xHalf, 1.0), 1.85);
  float centralArch = exp(-pow(q.x / (xHalf * 0.42), 2.0)) * 0.56;
  float sideTongues = exp(-pow((abs(q.x) - xHalf * 0.58) / (xHalf * 0.22), 2.0)) * 0.40;

  // Dual-scale Voronoi + scrolling FBM cel erosion (carves dramatic concave anime flame bites & curling fingers!)
  float vor1 = voronoiF1(vec2(q.x * 0.026, (yUp - t * 82.0) * 0.020));
  float vor2 = voronoiF1(vec2(q.x * 0.044 + 4.3, (yUp - t * 116.0) * 0.032));
  float fbm  = fbm2(vec2(q.x * 0.030 + 3.1, (yUp - t * 94.0) * 0.023));
  float erode = (1.0 - vor1) * 0.52 + (1.0 - vor2) * 0.24 + fbm * 0.42;

  // Smooth vertical reach profile (ZERO hard box cutoff, ZERO side horizontal smudge!)
  float horizEnv = 1.0 - smoothstep(xHalf * 0.78, xHalf * 1.08, abs(rel.x));
  float maxReach = flameH * clamp(xEnv * 0.58 + centralArch + sideTongues, 0.0, 1.36) * horizEnv;
  float baseField = (maxReach - above) / max(flameH * 0.44, 1.0);
  float erodeMask = smoothstep(0.05, 0.30, hNorm);
  float field = baseField + (erode - 0.55) * (0.58 + 0.56 * erodeMask) * horizEnv;
  // Pull far-side pixels cleanly negative so no horizontal ink smudge ever appears off-shoulder!
  field = mix(-2.2, field, smoothstep(0.02, 0.22, horizEnv));

  // Crisp bottom hug so flame wraps around pill shoulders without spilling below bottom edge
  float belowCut = smoothstep(-uBox.w * 0.25, uBox.w * 0.62, yUp);
  field = mix(-2.2, field, belowCut);

  // Detached curling upper flame wisp tongue floating cleanly above the peak!
  float wispMask = (1.0 - smoothstep(flameH * 0.72, flameH * 1.55, above)) * horizEnv * belowCut;
  if (wispMask > 0.01) {
    float wispY = yUp - (uBox.w + flameH * 0.98);
    float wispX = rel.x + sin(t * 2.8) * 9.0 + sway * 0.55;
    float wispR = length(vec2(wispX * 1.55, wispY * 0.66));
    float wispN = snoise(vec2(wispX * 0.05, (wispY - t * 55.0) * 0.04));
    float wispField = (16.0 * lvl - wispR) / 14.0 + wispN * 0.45;
    field = max(field, mix(-2.2, wispField, wispMask));
  }

  // --- RAZOR-SHARP 4-TIER STEPPED CEL SHADING + DEEP SHADOW CURL + BOLD DARK-INK OUTLINE ---
  float aa = 0.028;
  float outerMask = smoothstep(-aa, aa, field);
  // Crisp anime sumi/deep-indigo ink outline around the outer silhouette!
  float inkWidth = mix(0.115, 0.10, uDark);
  float innerBody = smoothstep(inkWidth - aa, inkWidth + aa, field);

  // Stepped internal temperature (deep shadow outer curl tips -> royal primary -> vivid neon mid -> jagged white mini-flame!)
  float lipHeat = exp(-above / max(flameH * 0.26, 1.0)) * (1.0 - smoothstep(xHalf * 0.10, xHalf * 0.84, abs(rel.x)));
  float coreCurl = fbm2(vec2(q.x * 0.040 + 7.4, (yUp - t * 124.0) * 0.032));
  float temp = clamp(field * 0.36 + lipHeat * 0.78 + (coreCurl - 0.48) * 0.28, 0.0, 1.0);

  float bandPri = smoothstep(0.16, 0.21, temp);
  float bandMid = smoothstep(0.42, 0.47, temp);
  float bandHot = smoothstep(0.76, 0.81, temp);

  vec3 cDeep  = mix(uOuter * 0.58, mix(uRim * 0.90, uOuter * 0.62, 0.55), uDark);
  vec3 cOuter = mix(uOuter * 0.94, uOuter * 1.12, uDark);
  vec3 cMid   = uMid;
  vec3 cHot   = mix(uCore, vec3(1.0, 0.996, 0.99), 0.90);
  vec3 cInk   = mix(uRim * 0.72, uRim * 0.32, uDark);

  vec3 bodyCol = mix(cDeep, cOuter, bandPri);
  bodyCol = mix(bodyCol, cMid, bandMid);
  bodyCol = mix(bodyCol, cHot, bandHot);
  vec3 fillCol = mix(cInk, bodyCol, innerBody);

  // Subtle luminous optical outer aura ONLY behind the dark-ink contour (strictly bounded horizontally!)
  float outside = max(0.0, -field);
  float glowFall = exp(-outside * mix(6.2, 3.4, uDark)) * (1.0 - smoothstep(0.0, flameH * 1.45, above)) * belowCut * horizEnv;
  float glowA = (1.0 - outerMask) * glowFall * mix(0.18, 0.56, uDark);
  vec3 glowCol = mix(uOuter, uMid, 0.55);

  float a = clamp(outerMask + glowA * (1.0 - outerMask), 0.0, 1.0);
  vec3 rgb = (fillCol * outerMask + glowCol * glowA * (1.0 - outerMask)) / max(a, 0.0001);

  // --- DETACHED 4-POINT ANIME DIAMOND MANA SPARKS FLOATING AROUND THE FLAME! ---
  vec2 spGrid = vec2((rel.x + sway * 0.35) / 28.0, (yUp - t * 52.0) / 30.0);
  vec2 si = floor(spGrid), sf = fract(spGrid) - 0.5;
  float sh = hash21(si + vec2(4.7, 9.3));
  if (sh > 0.76) {
    vec2 jitter = (hash22(si + vec2(1.9, 6.1)) - 0.5) * 0.46;
    vec2 dp = sf - jitter;
    float dDia = abs(dp.x) * 2.15 + abs(dp.y) * 1.12;
    float sR = 0.14 + 0.10 * hash21(si + vec2(2.3, 5.1));
    float sZone = smoothstep(8.0, 28.0, above) * (1.0 - smoothstep(flameH * 1.15, flameH * 1.65, above))
                * (1.0 - smoothstep(xHalf * 0.85, xHalf * 1.42, abs(rel.x)));
    if (sZone > 0.02) {
      float diaOut = (1.0 - smoothstep(sR - 0.025, sR + 0.025, dDia)) * sZone;
      float diaIn  = (1.0 - smoothstep(sR * 0.58 - 0.02, sR * 0.58 + 0.02, dDia)) * sZone;
      vec3 diaCol  = mix(cInk, mix(uMid, vec3(1.0), 0.65), diaIn);
      float outA = clamp(a + diaOut * (1.0 - a), 0.0, 1.0);
      rgb = mix(rgb, diaCol, diaOut);
      a = outA;
    }
  }

  // Cleanly mask out the pill interior so the flame emerges seamlessly from behind the Obsidian rim
  float outPill = smoothstep(-2.0, 1.2, dPill);
  a *= outPill * mFade;
  return vec4(rgb, a);
}

// =========================================================================
// MODE 8: UPGRADE 03 \xB7 TAPERED UV-SCROLLED ELEMENTAL BRUSH RIBBONS
// Inspired by AvatarCastingAbilitiesThreeJS & stylized-components:
// Sweeping tilted elliptical calligraphic brushstroke wrapping around Obsidian UI
// pills (02 Slider, 05 Toggle, 06 Tabs) with Arcane Void Swirl (0), Thunder
// Zigzag Lightning Vein (1), or Solar Fire Tongues (2) + sumi ink rim.
// uParam1 = sweep phase/intensity (0..1), uParam2 = style (0=arcane,1=thunder,2=solar),
// uParam3 = depth pass (0=full with pill-front cut, -1=back, +1=front)
// =========================================================================
vec4 modeBrushRibbon(vec2 px, vec2 sizeCss) {
  vec2 rel = px - uBox.xy;
  float dPill = sdRR(rel, uBox.zw, uRad);
  float t = uTime * uSpeed;
  float lvl = clamp(uLevel, 0.0, 1.5);
  float style = uParam2;

  float mFade = smoothstep(0.0, 16.0, px.x) * (1.0 - smoothstep(sizeCss.x - 16.0, sizeCss.x, px.x))
              * smoothstep(0.0, 16.0, px.y) * (1.0 - smoothstep(sizeCss.y - 16.0, sizeCss.y, px.y));
  if (mFade < 0.002 || lvl < 0.01) return vec4(0.0);

  // Tilted 3D elliptical brushstroke orbit wrapping organically around the Obsidian Glass pill
  float tilt = -0.26;
  float ct = cos(tilt), st = sin(tilt);
  vec2 rp = vec2(rel.x * ct - rel.y * st, rel.x * st + rel.y * ct);

  float rx = max(uBox.z + 24.0, 48.0);
  float ry = max(uBox.w + 26.0, 34.0);
  vec2 ep = vec2(rp.x / rx, rp.y / ry);
  float eRad = length(ep);
  float ang = atan(ep.y, ep.x); // -PI..PI

  // Quick reject far from orbital band
  if (eRad < 0.35 || eRad > 1.72) return vec4(0.0);

  // Continuous sweeping arc head rotating smoothly (or surging faster on interaction uParam1!)
  float sweepHead = -t * (1.55 + uParam1 * 2.2);
  // Arc coordinate uArc in [0..1] along the 285-degree calligraphic stroke
  float dAng = mod(ang - sweepHead + 6.2831853, 6.2831853);
  float arcSpan = 4.95; // ~284 deg open calligraphic C-sweep (leaving a dramatic breathing gap!)
  float uArc = dAng / arcSpan;
  float inArc = smoothstep(0.0, 0.05, uArc) * (1.0 - smoothstep(0.95, 1.0, uArc));

  // Tapered calligraphic brush width: needle tail -> sweeping crest -> razor-whip leading tip!
  float taper = pow(sin(clamp(uArc, 0.0, 1.0) * 3.14159265), 0.70) * inArc;

  // Approximate Euclidean distance to ellipse curve (strictly bounded by eRad!)
  vec2 grad = vec2(ep.x / rx, ep.y / ry);
  float distToArc = (eRad - 1.0) / max(length(grad), 1e-4);

  // Organic calligraphic edge modulation per element style!
  float scrollU = uArc * 5.2 - t * 2.6;
  float edgeNoise = fbm2(vec2(scrollU * 1.4, distToArc * 0.05 + 2.3));
  float lick = 0.0;
  if (style > 1.5) {
    // Solar: curling stepped fire tongues licking off outer edge!
    float flameLick = fbm2(vec2(scrollU * 2.2, (distToArc - t * 22.0) * 0.055));
    lick = smoothstep(0.42, 0.85, flameLick) * 9.5 * smoothstep(-2.0, 8.0, distToArc);
  } else if (style > 0.5) {
    // Thunder: sharp angular electric notch spurs!
    float jag = abs(snoise(vec2(scrollU * 3.6, 1.7)));
    lick = smoothstep(0.55, 0.92, jag) * 5.2;
  } else {
    // Arcane Void: silky trailing speed-whip split strands!
    float silk = fbm2(vec2(scrollU * 1.9, distToArc * 0.08));
    lick = (silk - 0.45) * 6.5;
  }

  float halfW = (11.5 * lvl) * taper + lick * taper;
  float ribField = (halfW - abs(distToArc)) / max(halfW + 3.0, 1.0);

  // Secondary delicate trailing whip filament offset cleanly outside the main brush sweep!
  float distWhip = distToArc - (7.5 + 3.5 * sin(scrollU * 2.2));
  float whipW = (2.8 * lvl) * pow(sin(clamp(uArc * 1.08 - 0.04, 0.0, 1.0) * 3.14159265), 0.9) * inArc;
  float whipField = (whipW - abs(distWhip)) / max(whipW + 2.0, 1.0);
  float field = max(ribField, whipField * 0.85);

  float aa = 0.05;
  float outerMask = smoothstep(-aa, aa, field);
  // Bold Japanese calligraphy sumi-ink outline on EVERY ribbon edge (crisp on Paper & Dark!)
  float inkT = mix(0.20, 0.14, uDark);
  float innerBody = smoothstep(inkT - aa, inkT + aa, field);
  vec3 cInk = mix(vec3(0.08, 0.06, 0.12), uRim * 0.45, uDark);

  // Normalized cross-ribbon coordinate vRib in [-1..1]
  float vRib = clamp(distToArc / max(halfW, 1.0), -1.0, 1.0);
  vec3 ribCol = uOuter;

  if (style > 1.5) {
    // SOLAR: vermilion outer -> blazing gold mid -> incandescent core + black sumi inner swirl!
    float fireBand = fbm2(vec2(scrollU * 2.6, vRib * 1.8));
    float midStep = smoothstep(0.35, 0.45, (1.0 - abs(vRib)) * 0.72 + fireBand * 0.45);
    float hotStep = smoothstep(0.72, 0.80, (1.0 - abs(vRib)) * 0.88 + fireBand * 0.25);
    ribCol = mix(uOuter, uMid, midStep);
    ribCol = mix(ribCol, mix(uCore, vec3(1.0), 0.70), hotStep);
    // Crisp dark sumi calligraphic swirl line weaving inside the fire ribbon
    float sumiLine = (1.0 - smoothstep(0.04, 0.14, abs(vRib - 0.34 * sin(scrollU * 2.4)))) * smoothstep(0.25, 0.75, taper);
    ribCol = mix(ribCol, cInk, sumiLine * mix(0.82, 0.55, uDark));
  } else if (style > 0.5) {
    // THUNDER BREATHING: turquoise cyan body + RAZOR-SHARP GOLDEN-WHITE ZIGZAG LIGHTNING VEIN!
    float zig = sin(scrollU * 5.5) * 0.38 + (fract(scrollU * 2.1) - 0.5) * 0.42;
    float dVein = abs(vRib - zig * 0.65);
    float veinMask = 1.0 - smoothstep(0.12, 0.24, dVein);
    float veinCore = 1.0 - smoothstep(0.03, 0.10, dVein);
    float cyanBand = smoothstep(-0.3, 0.45, 0.55 - abs(vRib) + edgeNoise * 0.25);
    ribCol = mix(uOuter, mix(uMid, vec3(0.20, 0.94, 1.0), 0.5), cyanBand);
    ribCol = mix(ribCol, vec3(1.0, 0.84, 0.22), veinMask);
    ribCol = mix(ribCol, vec3(1.0, 1.0, 0.94), veinCore);
  } else {
    // ARCANE VOID: stepped royal violet -> orchid magenta -> razor white silk speed-streaks!
    float streak1 = 1.0 - smoothstep(0.10, 0.22, abs(vRib + 0.16 * sin(scrollU * 2.0)));
    float streak2 = 1.0 - smoothstep(0.05, 0.14, abs(vRib - 0.42));
    float midBand = smoothstep(0.26, 0.36, (1.0 - abs(vRib)) * 0.72 + edgeNoise * 0.34);
    ribCol = mix(uOuter, uMid, midBand);
    ribCol = mix(ribCol, mix(uCore, vec3(1.0), 0.88), max(streak1 * 0.85, streak2 * 0.55));
  }

  vec3 fillCol = mix(cInk, ribCol, innerBody);

  // Subtle luminous glow behind the ribbon on Midnight Dojo
  float outside = max(0.0, -field);
  float haloFall = exp(-outside * mix(7.0, 3.4, uDark)) * inArc;
  float haloA = (1.0 - outerMask) * haloFall * mix(0.14, 0.52, uDark);
  vec3 haloCol = mix(uOuter, uMid, 0.5);

  float a = clamp(outerMask + haloA * (1.0 - outerMask), 0.0, 1.0);
  vec3 rgb = (fillCol * outerMask + haloCol * haloA * (1.0 - outerMask)) / max(a, 0.0001);

  // Floating 4-point diamond sparks / embers orbiting just outside the brush ribbon!
  vec2 spP = vec2(uArc * 10.0 - t * 1.4, (distToArc + 14.0) / 14.0);
  vec2 si = floor(spP), sf = fract(spP) - 0.5;
  if (hash21(si + vec2(3.7, 8.1)) > 0.74 && inArc > 0.2) {
    vec2 dp = sf - (hash22(si + 2.1) - 0.5) * 0.45;
    float dDia = abs(dp.x) * 1.8 + abs(dp.y) * 1.8;
    float sM = (1.0 - smoothstep(0.12, 0.20, dDia)) * inArc;
    vec3 sCol = style > 0.5 ? vec3(1.0, 0.86, 0.28) : mix(uMid, vec3(1.0), 0.75);
    rgb = mix(rgb, sCol, sM);
    a = max(a, sM * 0.95);
  }

  // True 3D wrap illusion: keep pill interior text crisp while front lower sweep hugs outer rim cleanly!
  // (When uParam3 == -1 back half; when +1 front half; when 0 duck behind pill interior!)
  float isFrontHalf = smoothstep(-0.08, 0.14, rp.y);
  if (uParam3 < -0.5) {
    a *= (1.0 - isFrontHalf) * smoothstep(-2.0, 1.5, dPill);
  } else if (uParam3 > 0.5) {
    a *= isFrontHalf;
  } else {
    float insidePill = 1.0 - smoothstep(-1.5, 1.5, dPill);
    float hideBehind = mix(insidePill, insidePill * 0.82, isFrontHalf);
    a *= (1.0 - hideBehind);
  }

  a *= clamp(lvl, 0.0, 1.0) * mFade;
  return vec4(rgb, a);
}

void main() {
  vec2 sizeCss = uRes / uDpr;
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;

  vec4 c = vec4(0.0);
  if (uMode == 0)      c = modeFlameBar(px, sizeCss);
  else if (uMode == 1) c = modeSpectralRing(px, sizeCss);
  else if (uMode == 2) c = modeKiAura(px, sizeCss);
  else if (uMode == 3) c = modeBeamClash(px, sizeCss);
  else if (uMode == 4) c = modeSealVortex(px, sizeCss);
  else if (uMode == 5) c = modeBurstFlare(px, sizeCss);
  else if (uMode == 6) c = modeCelKiFlame(px, sizeCss);
  else if (uMode == 8) c = modeBrushRibbon(px, sizeCss);

  float alpha = clamp(c.a * uLit, 0.0, 1.0);
  outColor = vec4(c.rgb * alpha, alpha);

  // Selective HDR bloom extraction: incandescent cores & neon inner energy ONLY (never dark ink outlines!)
  float peak = max(c.r, max(c.g, c.b));
  float bMask = smoothstep(0.54, 0.94, peak) * alpha;
  float boost = 0.90 + 0.95 * smoothstep(0.84, 1.0, peak);
  outBloom = vec4(c.rgb * bMask * boost, bMask);
}`,Tt=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform vec2 uUvMax;
uniform float uOff;
out vec4 fragColor;
vec2 cl(vec2 uv) {
  return clamp(uv, uTexel * 0.5, max(uTexel * 0.5, uUvMax - uTexel * 0.5));
}
void main() {
  vec2 uv = vUv * uUvMax;
  vec2 d = uTexel * uOff;
  vec4 c = texture(uTex, cl(uv)) * 0.25;
  c += texture(uTex, cl(uv + vec2( d.x,  d.y))) * 0.1875;
  c += texture(uTex, cl(uv + vec2(-d.x,  d.y))) * 0.1875;
  c += texture(uTex, cl(uv + vec2( d.x, -d.y))) * 0.1875;
  c += texture(uTex, cl(uv + vec2(-d.x, -d.y))) * 0.1875;
  fragColor = c;
}`,Et=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uB1;
uniform sampler2D uB2;
uniform vec2 uScMax;
uniform vec2 uB1Max;
uniform vec2 uB2Max;
uniform vec2 uScTexel;
uniform vec2 uB1Texel;
uniform vec2 uB2Texel;
uniform float uDark;
out vec4 fragColor;

vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec2 uvSc = clamp(vUv * uScMax, uScTexel * 0.5, max(uScTexel * 0.5, uScMax - uScTexel * 0.5));
  vec2 uvB1 = clamp(vUv * uB1Max, uB1Texel * 0.5, max(uB1Texel * 0.5, uB1Max - uB1Texel * 0.5));
  vec2 uvB2 = clamp(vUv * uB2Max, uB2Texel * 0.5, max(uB2Texel * 0.5, uB2Max - uB2Texel * 0.5));

  vec4 sc = texture(uScene, uvSc);
  vec3 b1 = texture(uB1, uvB1).rgb;
  vec3 b2 = texture(uB2, uvB2).rgb;
  vec3 bloom = b1 * 0.44 + b2 * 0.62;

  if (uDark > 0.5) {
    // Theatrical selective Dual-Kawase HDR bloom + ACES tone-mapping while preserving razor-sharp dark-ink strokes!
    vec3 straight = sc.a > 0.002 ? (sc.rgb / sc.a) : vec3(0.0);
    float darkInk = (1.0 - smoothstep(0.08, 0.24, max(straight.r, max(straight.g, straight.b)))) * sc.a;
    vec3 bloomAdd = bloom * 0.72 * (1.0 - darkInk * 0.85);
    vec3 hdrPremul = sc.rgb + bloomAdd;
    float bLum = max(bloomAdd.r, max(bloomAdd.g, bloomAdd.b));
    float outA = clamp(max(sc.a, bLum * 0.86), 0.0, 1.0);
    vec3 unpremul = outA > 0.002 ? (hdrPremul / outA) : vec3(0.0);
    vec3 mapped = mix(aces(unpremul * 1.12), straight, darkInk);
    fragColor = vec4(mapped * outA, outA);
  } else {
    // Warm Paper: ultra-crisp cel art + subtle incandescent core gleam (zero muddy bloom halo!)
    vec3 gleam = bloom * 0.20 * sc.a;
    vec3 rgb = clamp(sc.rgb + gleam, 0.0, sc.a);
    fragColor = vec4(rgb, sc.a);
  }
}`,Ae=T=>[parseInt(T.slice(1,3),16)/255,parseInt(T.slice(3,5),16)/255,parseInt(T.slice(5,7),16)/255],Rt={solar:{outer:"#e8194a",mid:"#ff9e18",core:"#fff5b8",rim:"#2a0610"},overdrive:{outer:"#ff2442",mid:"#ffb420",core:"#fff5a8",rim:"#2e0812"},spectral:{outer:"#7b4dff",mid:"#14e09e",core:"#e6fff6",rim:"#160d34"},volt:{outer:"#0ea5e9",mid:"#28f2ff",core:"#fffad0",rim:"#07182c"},arcane:{outer:"#6e24f4",mid:"#e84aff",core:"#fff2ff",rim:"#16072c"},gale:{outer:"#0fa880",mid:"#48f2b8",core:"#ecfff8",rim:"#092a22"},plasma:{outer:"#7e3aff",mid:"#1ad8ff",core:"#ecfeff",rim:"#140b34"},parryGold:{outer:"#14bfff",mid:"#ffcb30",core:"#fffbe0",rim:"#140e28"}},St={flameBar:0,spectralRing:1,kiAura:2,beamClash:3,sealVortex:4,burstFlare:5,celKiFlame:6,brushRibbon:8},Ue=class{constructor(){if(this.cv=document.createElement("canvas"),this.gl=this.cv.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1,depth:!1,stencil:!1,powerPreference:"high-performance"}),!this.gl)return;let e=this.gl;this.halfFloat=!!e.getExtension("EXT_color_buffer_float"),this.internalFmt=this.halfFloat?e.RGBA16F:e.RGBA8,this.texType=this.halfFloat?e.HALF_FLOAT:e.UNSIGNED_BYTE;let o=(r,c)=>{let n=e.createShader(r);if(e.shaderSource(n,c),e.compileShader(n),!e.getShaderParameter(n,e.COMPILE_STATUS))throw new Error("AuraGL shader error: "+e.getShaderInfoLog(n));return n},t=(r,c)=>{let n=e.createProgram();if(e.attachShader(n,o(e.VERTEX_SHADER,r)),e.attachShader(n,o(e.FRAGMENT_SHADER,c)),e.linkProgram(n),!e.getProgramParameter(n,e.LINK_STATUS))throw new Error("AuraGL link error: "+e.getProgramInfoLog(n));return n};this.pr=t(_e,kt),this.prKawase=t(_e,Tt),this.prComp=t(_e,Et);let a=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,a),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW),e.enableVertexAttribArray(0),e.vertexAttribPointer(0,2,e.FLOAT,!1,0,0);let l=(r,c)=>{let n={};for(let i of c)n[i]=e.getUniformLocation(r,i);return n};this.u=l(this.pr,["uRes","uTime","uDpr","uDark","uMode","uBox","uRad","uLit","uLevel","uHeight","uSpeed","uParam1","uParam2","uParam3","uOuter","uMid","uCore","uRim"]),this.uKawase=l(this.prKawase,["uTex","uTexel","uUvMax","uOff"]),this.uComp=l(this.prComp,["uScene","uB1","uB2","uScMax","uB1Max","uB2Max","uScTexel","uB1Texel","uB2Texel","uDark"]),this.w=0,this.h=0,this.targets=null}_makeTex(e,o){let t=this.gl,a=t.createTexture();return t.bindTexture(t.TEXTURE_2D,a),t.texImage2D(t.TEXTURE_2D,0,this.internalFmt,e,o,0,t.RGBA,this.texType,null),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),a}_makeFbo(e){let o=this.gl,t=o.createFramebuffer();o.bindFramebuffer(o.FRAMEBUFFER,t);let a=[];return e.forEach((l,r)=>{o.framebufferTexture2D(o.FRAMEBUFFER,o.COLOR_ATTACHMENT0+r,o.TEXTURE_2D,l,0),a.push(o.COLOR_ATTACHMENT0+r)}),o.drawBuffers(a),o.bindFramebuffer(o.FRAMEBUFFER,null),t}_ensureTargets(e,o){if(this.w>=e&&this.h>=o&&this.targets)return;let t=this.gl;if(this.targets)for(let s of Object.keys(this.targets)){let y=this.targets[s];y.fbo&&t.deleteFramebuffer(y.fbo),y.tex&&t.deleteTexture(y.tex),y.tex2&&t.deleteTexture(y.tex2)}this.w=Math.max(this.w,e),this.h=Math.max(this.h,o),this.cv.width=this.w,this.cv.height=this.h;let a=this._makeTex(this.w,this.h),l=this._makeTex(this.w,this.h),r=Math.max(4,this.w>>1),c=Math.max(4,this.h>>1),n=Math.max(4,this.w>>2),i=Math.max(4,this.h>>2),b=this._makeTex(r,c),g=this._makeTex(n,i);this.targets={scene:{fbo:this._makeFbo([a,l]),tex:a,tex2:l,w:this.w,h:this.h},b1:{fbo:this._makeFbo([b]),tex:b,w:r,h:c},b2:{fbo:this._makeFbo([g]),tex:g,w:n,h:i}}}renderTo(e,o,t,a,l){let r=this.gl;if(!r)return;this._ensureTargets(o,t);let c=this.targets,n=Math.max(2,o>>1),i=Math.max(2,t>>1),b=Math.max(2,o>>2),g=Math.max(2,t>>2);r.disable(r.BLEND),r.enable(r.SCISSOR_TEST),r.bindFramebuffer(r.FRAMEBUFFER,c.scene.fbo),r.viewport(0,0,o,t),r.scissor(0,0,o,t),r.clearColor(0,0,0,0),r.clear(r.COLOR_BUFFER_BIT),r.useProgram(this.pr);let s=this.u;r.uniform2f(s.uRes,o,t),r.uniform1f(s.uTime,l.time),r.uniform1f(s.uDpr,a),r.uniform1f(s.uDark,l.dark?1:0),r.uniform1i(s.uMode,l.mode),r.uniform4f(s.uBox,l.box.cx,l.box.cy,l.box.hw,l.box.hh),r.uniform1f(s.uRad,l.box.r??12),r.uniform1f(s.uLit,l.lit),r.uniform1f(s.uLevel,l.level),r.uniform1f(s.uHeight,l.height),r.uniform1f(s.uSpeed,l.speed),r.uniform1f(s.uParam1,l.p1??0),r.uniform1f(s.uParam2,l.p2??0),r.uniform1f(s.uParam3,l.p3??0),r.uniform3fv(s.uOuter,l.pal.outer),r.uniform3fv(s.uMid,l.pal.mid),r.uniform3fv(s.uCore,l.pal.core),r.uniform3fv(s.uRim,l.pal.rim),r.drawArrays(r.TRIANGLES,0,3),r.bindFramebuffer(r.FRAMEBUFFER,c.b1.fbo),r.viewport(0,0,n,i),r.scissor(0,0,n,i),r.useProgram(this.prKawase),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,c.scene.tex2),r.uniform1i(this.uKawase.uTex,0),r.uniform2f(this.uKawase.uTexel,1/c.scene.w,1/c.scene.h),r.uniform2f(this.uKawase.uUvMax,o/c.scene.w,t/c.scene.h),r.uniform1f(this.uKawase.uOff,1.35),r.drawArrays(r.TRIANGLES,0,3),r.bindFramebuffer(r.FRAMEBUFFER,c.b2.fbo),r.viewport(0,0,b,g),r.scissor(0,0,b,g),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,c.b1.tex),r.uniform2f(this.uKawase.uTexel,1/c.b1.w,1/c.b1.h),r.uniform2f(this.uKawase.uUvMax,n/c.b1.w,i/c.b1.h),r.uniform1f(this.uKawase.uOff,1.95),r.drawArrays(r.TRIANGLES,0,3),r.bindFramebuffer(r.FRAMEBUFFER,null),r.viewport(0,0,o,t),r.scissor(0,0,o,t),r.clearColor(0,0,0,0),r.clear(r.COLOR_BUFFER_BIT),r.useProgram(this.prComp),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,c.scene.tex),r.uniform1i(this.uComp.uScene,0),r.activeTexture(r.TEXTURE1),r.bindTexture(r.TEXTURE_2D,c.b1.tex),r.uniform1i(this.uComp.uB1,1),r.activeTexture(r.TEXTURE2),r.bindTexture(r.TEXTURE_2D,c.b2.tex),r.uniform1i(this.uComp.uB2,2),r.uniform2f(this.uComp.uScMax,o/c.scene.w,t/c.scene.h),r.uniform2f(this.uComp.uB1Max,n/c.b1.w,i/c.b1.h),r.uniform2f(this.uComp.uB2Max,b/c.b2.w,g/c.b2.h),r.uniform2f(this.uComp.uScTexel,1/c.scene.w,1/c.scene.h),r.uniform2f(this.uComp.uB1Texel,1/c.b1.w,1/c.b1.h),r.uniform2f(this.uComp.uB2Texel,1/c.b2.w,1/c.b2.h),r.uniform1f(this.uComp.uDark,l.dark?1:0),r.drawArrays(r.TRIANGLES,0,3),r.disable(r.SCISSOR_TEST),e.clearRect(0,0,o,t),e.drawImage(this.cv,0,this.h-t,o,t,0,0,o,t)}},At=null,Ct=()=>At||=new Ue,Ce=class{constructor(e,{mode:o="flameBar",palette:t="solar",height:a=34,speed:l=1.15,z:r=1,quality:c=1}={}){this.cv=document.createElement("canvas"),Object.assign(this.cv.style,{position:"absolute",pointerEvents:"none",zIndex:String(r),opacity:"0"}),e.appendChild(this.cv),this.ctx=this.cv.getContext("2d"),this.mode=typeof o=="number"?o:St[o],this.height=a,this.speed=l,this.quality=c,this.setPalette(t),this.x=0,this.y=0,this.w=0,this.h=0,this.box=null,this.lit=0,this.target=0,this.level=1,this.p1=0,this.p2=0,this.p3=0,this.visible=!0,this.dirty=!1,this.t0=performance.now(),this.stepped=!1,this.dark=!1,typeof IntersectionObserver<"u"&&new IntersectionObserver(n=>{this.visible=n[0]?.isIntersecting??!0},{rootMargin:"80px"}).observe(this.cv)}setPalette(e){let o=typeof e=="string"?Rt[e]:e;this.pal={outer:Ae(o.outer),mid:Ae(o.mid),core:Ae(o.core),rim:Ae(o.rim)}}place(e,o,t,a,l){this.x=e,this.y=o,this.w=t,this.h=a,this.box=l,Object.assign(this.cv.style,{left:e+"px",top:o+"px",width:t+"px",height:a+"px"})}set on(e){this.target=e?1:0}snap(e){this.lit=this.target=e}render(e,o){if(!this.box||this.w<2||this.h<2)return;let t=Math.min(1,o*10.5);if(this.lit+=(this.target-this.lit)*t,this.lit<.008&&this.target===0){this.lit=0,this.dirty&&(this.cv.style.opacity="0",this.ctx.clearRect(0,0,this.cv.width,this.cv.height),this.dirty=!1);return}if(!this.visible)return;this.cv.style.opacity="1",this.dirty=!0;let a=Ct(),l=Math.min(2,(window.devicePixelRatio||1)*this.quality),r=Math.max(2,Math.round(this.w*l)),c=Math.max(2,Math.round(this.h*l));(this.cv.width!==r||this.cv.height!==c)&&(this.cv.width=r,this.cv.height=c);let n=(e-this.t0)/1e3;this.stepped&&(n=Math.floor(n*12)/12),a.renderTo(this.ctx,r,c,l,{time:n,dark:this.dark,mode:this.mode,box:this.box,lit:Math.min(1,this.lit),level:this.level,height:this.height,speed:this.speed,p1:this.p1,p2:this.p2,p3:this.p3,pal:this.pal})}},Je=new Set,He=performance.now(),Ze=!1;function Qe(T){let e=Math.min(.05,Math.max(.001,(T-He)/1e3));He=T;for(let o of Je)o.render(T,e);requestAnimationFrame(Qe)}function et(T){return Je.add(T),Ze||(Ze=!0,He=performance.now(),requestAnimationFrame(Qe)),T}var B=(T,e)=>T+Math.random()*(e-T),Q=(T,e,o)=>Math.max(e,Math.min(o,T));function ve(T,e,o,t,a,l=0){T.save(),T.translate(e,o),T.rotate(l),T.beginPath(),T.moveTo(0,-t),T.quadraticCurveTo(0,0,a,0),T.quadraticCurveTo(0,0,0,t),T.quadraticCurveTo(0,0,-a,0),T.quadraticCurveTo(0,0,0,-t),T.closePath(),T.restore()}function tt(T,e,o,t,a=.24,l=5){let r=Math.hypot(o-T,t-e)||1,c=[],n=0;function i(g,s,y,m,p,k,x,h){if(k<=0){x.push([y,m]);return}let u=y-g,C=m-s,d=Math.hypot(u,C)||1,f=-C/d,E=u/d,w=(Math.random()-.5)*p,R=.42+Math.random()*.16,v=g+u*R+f*w,S=s+C*R+E*w;if(i(g,s,v,S,p*.54,k-1,x,h),h<2&&k>=2&&n<l&&Math.random()<(h===0?.34:.22)){n++;let F=Math.atan2(m-s,y-g)+(Math.random()<.5?-1:1)*B(.32,.88),D=d*B(.55,1.05)*(h===0?.85:.65),z=v+Math.cos(F)*D,_=S+Math.sin(F)*D,U=[[v,S]];i(v,S,z,_,p*.58,Math.max(2,k-1),U,h+1),c.push({pts:U,level:h+1})}i(v,S,y,m,p*.54,k-1,x,h)}let b=[[T,e]];return i(T,e,o,t,r*a*1.15,5,b,0),[{pts:b,level:0},...c]}var at=new Set,ot=!1;function rt(T){for(let e of at)e.frame(T);requestAnimationFrame(rt)}var Me=class{constructor(e,{z:o=6,bleed:t=0}={}){this.host=e,this.bleed=t,this.cv=document.createElement("canvas"),Object.assign(this.cv.style,{position:"absolute",left:-t+"px",top:-t+"px",pointerEvents:"none",zIndex:String(o)}),e.appendChild(this.cv),this.ctx=this.cv.getContext("2d"),this.items=[],this.persistent=[],this.stepped=!1,this.dark=!1,this.dirty=!1,this.visible=!0,typeof IntersectionObserver<"u"&&new IntersectionObserver(a=>{this.visible=a[0]?.isIntersecting??!0},{rootMargin:"120px"}).observe(this.cv),at.add(this),ot||(ot=!0,requestAnimationFrame(rt))}size(){let e=this.host.clientWidth+this.bleed*2,o=this.host.clientHeight+this.bleed*2,t=Math.min(2,window.devicePixelRatio||1),a=Math.max(2,Math.round(e*t)),l=Math.max(2,Math.round(o*t));(this.cv.width!==a||this.cv.height!==l)&&(this.cv.width=a,this.cv.height=l,this.cv.style.width=e+"px",this.cv.style.height=o+"px"),this.ctx.setTransform(t,0,0,t,this.bleed*t,this.bleed*t)}add(e){return e.t0=performance.now()+(e.delay||0),this.items.push(e),e}addPersistent(e){return this.persistent.push(e),()=>{let o=this.persistent.indexOf(e);o>=0&&this.persistent.splice(o,1)}}clear(){this.items.length=0,this.dirty=!0}frame(e){if(!(this.items.length>0||this.persistent.length>0)){this.dirty&&(this.size(),this.ctx.clearRect(-this.bleed,-this.bleed,this.host.clientWidth+this.bleed*2,this.host.clientHeight+this.bleed*2),this.dirty=!1);return}if(!this.visible&&this.items.length===0)return;this.size(),this.dirty=!0;let t=this.ctx;t.clearRect(-this.bleed,-this.bleed,this.host.clientWidth+this.bleed*2,this.host.clientHeight+this.bleed*2);let a=this.stepped?Math.floor(e/83.33)*83.33:e;for(let l of this.persistent)l(t,a,this.dark);this.items=this.items.filter(l=>{let r=(a-l.t0)/l.dur;return r>=1?(l.onDone&&!l._done&&(l._done=!0,l.onDone()),!1):(r>=0&&(t.save(),l.draw(t,Q(r,0,1),a,this.dark),t.restore()),!0)})}bolt(e,o,t,a,{dur:l=270,width:r=2.6,jag:c=.22,coreColor:n="#ffffff",midColor:i="#66e4ff",outerColor:b="#2542e8",outerColorDark:g="#3a86ff",anchorFlare:s=!0,taper:y="both",delay:m=0}={}){let p=tt(e,o,t,a,c,5),k=0,x=h=>h<.14?1:h<.25?.28:h<.4?.96:h<.56?.42:h<.66?.78:Math.max(0,(1-(h-.66)/.34)*.72);return this.add({dur:l,delay:m,draw(h,u,C,d){C-k>72&&u>.22&&u<.72&&Math.random()<.65&&(p=tt(e,o,t,a,c*1.08,4),k=C);let f=x(u);if(f<=.01)return;h.lineCap="round",h.lineJoin="round";let E=(w,R,v,S="source-over")=>{h.save(),h.globalCompositeOperation=S,h.strokeStyle=w;for(let{pts:L,level:F}of p){let D=L.length-1,z=F===0?1:F===1?.52:.3;for(let _=0;_<D;_++){let U=(_+.5)/D,X=1;F>0||y==="tip"?X=Math.max(.18,1-U*.85):y==="both"&&(X=.58+.52*Math.sin(U*Math.PI));let W=Math.max(.45,r*z*X*R);h.globalAlpha=Q(f*v*(F===0?1:.82),0,1),h.lineWidth=W,h.beginPath(),h.moveTo(L[_][0],L[_][1]),h.lineTo(L[_+1][0],L[_+1][1]),h.stroke()}}h.restore()};if(d?(E(g,4.6,.17,"lighter"),E(i,2,.56,"lighter"),E(n,.72,1,"lighter")):(E(b,3.6,.11,"source-over"),E(b,1.65,.72,"source-over"),E(i,1.05,.94,"source-over"),E(n,.48,1,"source-over")),s&&u<.65){let w=(1-u/.65)*f,R=[[e,o],[t,a]];for(let[v,S]of R)h.save(),h.globalCompositeOperation=d?"lighter":"source-over",h.globalAlpha=w*.65,h.fillStyle=d?i:b,ve(h,v,S,9*w+3,2.2*w+.8,.2),h.fill(),h.globalAlpha=w,h.fillStyle="#ffffff",ve(h,v,S,5.5*w+2,1.3*w+.5,.2),h.fill(),h.restore()}}})}slash(e,o,t,a,{dur:l=280,bend:r=-28,width:c=16,color:n="#e8194a",midColor:i="#ffbe2e",coreColor:b="#ffffff",inkColor:g="#2a0918",delay:s=0}={}){let y=(e+t)/2,m=(o+a)/2,p=t-e,k=a-o,x=Math.hypot(p,k)||1,h=-k/x,u=p/x,C=y+h*r,d=m+u*r,f=R=>{let v=1-R;return[v*v*e+2*v*R*C+R*R*t,v*v*o+2*v*R*d+R*R*a]},E=R=>{let v=2*(1-R)*(C-e)+2*R*(t-C),S=2*(1-R)*(d-o)+2*R*(a-d),L=Math.hypot(v,S)||1;return[-S/L,v/L]},w=(R,v,S,L,F)=>{let z=[],_=[];for(let U=0;U<=18;U++){let X=U/18,W=v+(S-v)*X,[fe,be]=f(W),[de,ye]=E(W),ge=Math.pow(Math.sin(X*Math.PI),.72)*(.65+.55*X),ie=L*ge*.5;z.push([fe+de*ie,be+ye*ie]),_.push([fe-de*ie,be-ye*ie])}R.beginPath(),R.moveTo(z[0][0],z[0][1]);for(let U=1;U<z.length;U++)R.lineTo(z[U][0],z[U][1]);for(let U=_.length-1;U>=0;U--)R.lineTo(_[U][0],_[U][1]);R.closePath(),R.fillStyle=F,R.fill()};return this.add({dur:l,delay:s,draw(R,v,S,L){let F=Q(Math.pow(v*1.45,.55),0,1),D=Q((v-.16)/.84,0,1),z=v<.6?1:1-(v-.6)/.4;if(F-D<.02)return;let _=c*(1-v*.45);R.save(),L?(R.globalCompositeOperation="lighter",R.globalAlpha=z*.35,w(R,D,F,_*2.1,n)):(R.globalAlpha=z*.25,w(R,D,F,_*1.75,n),R.globalAlpha=z*.75,w(R,D,F,_*1.15,g)),R.globalAlpha=z*.96,w(R,D,F,_,n),R.globalAlpha=z,w(R,D,F,_*.62,i),w(R,D,F,_*.32,b),R.restore()}})}hexShatter(e,o,t=34,{dur:a=580,delay:l=0}={}){let r=[];for(let i=0;i<14;i++){let b=i/14*Math.PI*2+B(-.1,.1),g=b+B(.28,.56),s=B(.15,.48)*t,y=B(.75,1.12)*t,m=(b+g)/2,p=(s+y)*.5,k=Math.cos(m)*p,x=Math.sin(m)*p,h=[[Math.cos(b)*s-k,Math.sin(b)*s-x],[Math.cos(b)*y-k,Math.sin(b)*y-x],[Math.cos(g)*y-k,Math.sin(g)*y-x],[Math.cos(g)*s-k,Math.sin(g)*s-x]];r.push({px0:k,py0:x,poly:h,vx:Math.cos(m)*B(110,235),vy:Math.sin(m)*B(110,235)-B(20,65),rotSpd:B(-11,11),flipSpd:B(5,13),tint:i%3===0?"#a8f8ff":i%3===1?"#3ee0ff":"#c4a8ff"})}let n=[...Array(7)].map((i,b)=>{let g=b/7*Math.PI*2+B(-.2,.2),s=[[0,0]],y=0;for(let m=1;m<=3;m++){y=m/3*t;let p=g+B(-.22,.22);s.push([Math.cos(p)*y,Math.sin(p)*y])}return s});return this.add({dur:a,delay:l,draw(i,b,g,s){if(b<.24){let x=b/.24;i.save(),i.translate(e,o),i.beginPath();for(let h=0;h<6;h++){let u=h/6*Math.PI*2-Math.PI/6,C=Math.cos(u)*t*(.94+.1*x),d=Math.sin(u)*t*(.94+.1*x);h===0?i.moveTo(C,d):i.lineTo(C,d)}i.closePath(),i.fillStyle=s?"rgba(56, 224, 255, 0.24)":"rgba(32, 190, 240, 0.22)",i.fill(),i.strokeStyle=s?"#7ef4ff":"#1680c8",i.lineWidth=2.6,i.stroke(),i.strokeStyle="#ffffff",i.lineWidth=2.2;for(let h of n){i.beginPath(),i.moveTo(h[0][0],h[0][1]);for(let u=1;u<h.length;u++)i.lineTo(h[u][0]*(.4+.65*x),h[u][1]*(.4+.65*x));i.stroke()}i.restore();return}let y=(b-.24)/.76,m=y*(a*.76)/1e3,p=y<.55?1:1-(y-.55)/.45,k=(1-Math.exp(-m*3.8))/3.8;for(let x of r){let h=e+x.px0+x.vx*k,u=o+x.py0+x.vy*k+220*m*m,C=x.rotSpd*m,d=.28+.72*Math.abs(Math.cos(x.flipSpd*m));i.save(),i.translate(h,u),i.rotate(C),i.scale(1,d),i.globalAlpha=p*.92,i.beginPath(),i.moveTo(x.poly[0][0],x.poly[0][1]);for(let f=1;f<x.poly.length;f++)i.lineTo(x.poly[f][0],x.poly[f][1]);i.closePath(),i.fillStyle=x.tint,i.fill(),i.strokeStyle=s?"#ffffff":"#1b3b72",i.lineWidth=1.4,i.stroke(),i.restore()}}})}impactFrame(e,o,{rMax:t=136,spikes:a=28,dur:l=480,colors:r=["#24f0ff","#a84dff","#ffca2c","#ffffff"],delay:c=0}={}){let n=[...Array(a)].map((s,y)=>({a:y/a*Math.PI*2+B(-.08,.08),len:B(.56,1.06),w:B(.028,.074),col:r[y%r.length]})),i=[...Array(56)].map((s,y)=>({a:y/56*Math.PI*2+B(-.025,.025),inR:B(.32,.62),w:B(.01,.036)})),b=[...Array(4)].map((s,y)=>{let m=y*(Math.PI*.5)+B(-.35,.35),p=[];for(let k=0;k<=6;k++){let x=k/6,h=m+(k>0&&k<6?B(-.22,.22):0);p.push({a:h,r:x*.96})}return p}),g=[...Array(14)].map(()=>({a:B(0,Math.PI*2),dist0:B(.28,.62),dist1:B(.88,1.28),sz:B(2.2,5.2),col:r[Math.floor(B(0,r.length))]}));return this.add({dur:l,delay:c,draw(s,y,m,p){let k=r[0]||"#24f0ff",x=r[1]||"#a84dff",h=r[2]||"#ffca2c";if(y<.24){let w=y<.12,R=.84+.2*(y/.24),v=t*R;s.save(),s.translate(e,o),s.beginPath(),s.arc(0,0,v,0,Math.PI*2),s.clip(),s.fillStyle=w?"#ffffff":"#0b0a14",s.fillRect(-v,-v,v*2,v*2),s.fillStyle=w?"#090812":"#ffffff";for(let S of i){let L=v*S.inR;s.beginPath(),s.moveTo(Math.cos(S.a-S.w)*(v*1.05),Math.sin(S.a-S.w)*(v*1.05)),s.lineTo(Math.cos(S.a)*L,Math.sin(S.a)*L),s.lineTo(Math.cos(S.a+S.w)*(v*1.05),Math.sin(S.a+S.w)*(v*1.05)),s.closePath(),s.fill()}s.beginPath();for(let S=0;S<a;S++){let L=n[S],F=v*L.len*.88,D=v*(S%2===0?.24:.34),z=L.a+Math.PI/a,_=Math.cos(L.a)*F,U=Math.sin(L.a)*F,X=Math.cos(z)*D,W=Math.sin(z)*D;S===0?s.moveTo(_,U):s.lineTo(_,U),s.lineTo(X,W)}s.closePath(),s.fillStyle=w?"#090812":"#ffffff",s.fill(),s.beginPath(),s.arc(0,0,v*(w?.28:.22),0,Math.PI*2),s.fillStyle=w?"#ffffff":"#090812",s.fill(),s.save(),s.strokeStyle=k,s.lineWidth=6.5,s.shadowColor=k,s.shadowBlur=22,s.beginPath(),s.arc(0,0,v*.62,0,Math.PI*2),s.stroke(),s.strokeStyle="#ffffff",s.lineWidth=2,s.stroke(),s.restore(),s.save(),s.strokeStyle="#ffffff",s.shadowColor=k,s.shadowBlur=12,s.lineWidth=2.6,s.lineJoin="miter";for(let S of b){s.beginPath();for(let L=0;L<S.length;L++){let F=Math.cos(S[L].a)*v*S[L].r,D=Math.sin(S[L].a)*v*S[L].r;L===0?s.moveTo(F,D):s.lineTo(F,D)}s.stroke()}s.restore(),s.restore();return}let u=(y-.24)/.76,C=1-Math.pow(1-u,3),d=Math.pow(1-u,1.25),f=t*(.44+.72*C);if(s.save(),s.translate(e,o),d>.08){s.save(),s.beginPath(),s.arc(0,0,f,0,Math.PI*2),s.clip();let w=s.createRadialGradient(0,0,f*.52,0,0,f);w.addColorStop(0,"rgba(255,255,255,0)"),w.addColorStop(.76,p?"rgba(255,255,255,0.03)":"rgba(20,16,38,0.02)"),w.addColorStop(.94,k),w.addColorStop(1,"rgba(255,255,255,0)"),s.globalAlpha=d*(p?.24:.14),s.fillStyle=w,s.fillRect(-f,-f,f*2,f*2),s.strokeStyle=p?"rgba(180, 232, 255, 0.22)":"rgba(40, 32, 68, 0.12)",s.lineWidth=1,s.globalAlpha=d*(1-u*.5);let R=Math.max(18,f*.26);for(let S=-f;S<=f;S+=R){let L=S/f*f*.22*(1-u*.4);s.beginPath(),s.moveTo(-f,S),s.quadraticCurveTo(0,S+L,f,S),s.stroke(),s.beginPath(),s.moveTo(S,-f),s.quadraticCurveTo(S+L,0,S,f),s.stroke()}s.save(),s.rotate(-.62);let v=s.createLinearGradient(-f,0,f,0);v.addColorStop(0,"rgba(255,255,255,0)"),v.addColorStop(.5,p?"rgba(220,235,255,0.28)":"rgba(60,55,88,0.14)"),v.addColorStop(1,"rgba(255,255,255,0)"),s.globalAlpha=d*.65,s.fillStyle=v,s.beginPath(),s.ellipse(f*.15*u,-f*.08,f*.85,11*(1-u*.4),0,0,Math.PI*2),s.fill(),s.restore(),s.restore()}p&&(s.globalCompositeOperation="lighter");let E=Math.max(1.2,7.5-5.5*u);if(s.globalAlpha=d*(p?.72:.48),s.strokeStyle=x,s.lineWidth=E*.85,s.beginPath(),s.arc(2.4*(1-u*.5),1.6*(1-u*.5),Math.max(2,f-2.2),0,Math.PI*2),s.stroke(),s.globalAlpha=d*(p?.92:.72),s.strokeStyle=k,s.lineWidth=E,p&&(s.shadowColor=k,s.shadowBlur=14),s.beginPath(),s.arc(0,0,f,0,Math.PI*2),s.stroke(),s.shadowBlur=0,s.globalAlpha=d*.88,s.strokeStyle="#ffffff",s.lineWidth=Math.max(1,E*.36),s.beginPath(),s.arc(0,0,f-.5,-Math.PI*.82,-Math.PI*.24),s.stroke(),s.beginPath(),s.arc(0,0,f-.5,Math.PI*.16,Math.PI*.64),s.stroke(),u<.55){let w=u/.55;for(let R=0;R<n.length;R+=2){let v=n[R],S=t*(.22+.48*w),L=t*v.len*(.68+.38*w),F=v.w*(1-w*.75);s.globalAlpha=(1-w)*.68,s.beginPath(),s.moveTo(Math.cos(v.a-F)*S,Math.sin(v.a-F)*S),s.lineTo(Math.cos(v.a)*L,Math.sin(v.a)*L),s.lineTo(Math.cos(v.a+F)*S,Math.sin(v.a+F)*S),s.closePath(),s.fillStyle=v.col,s.fill()}}for(let w of g){let R=t*(w.dist0+(w.dist1-w.dist0)*C),v=Math.cos(w.a)*R,S=Math.sin(w.a)*R-u*14;s.save(),s.translate(v,S),s.rotate(w.a),s.globalAlpha=d*.92,s.fillStyle=w.col,s.beginPath(),s.ellipse(0,0,w.sz*1.45,w.sz*.58,0,0,Math.PI*2),s.fill(),s.fillStyle="#ffffff",s.beginPath(),s.ellipse(0,0,w.sz*.65,w.sz*.25,0,0,Math.PI*2),s.fill(),s.restore()}s.restore()}})}compressRings(e,o,{hw:t=74,hh:a=26,dur:l=360,pri:r="#24f0ff",sec:c="#a84dff",delay:n=0}={}){return this.add({dur:l,delay:n,draw(i,b,g,s){let y=1-Math.pow(b,1.5),m=Math.sin(b*Math.PI)*(s?.82:.62);if(!(m<=.01)){i.save(),i.translate(e,o),s&&(i.globalCompositeOperation="lighter");for(let p=0;p<3;p++){let k=(12+p*16)*(.28+.72*y),x=t+k,h=a+k*.85;i.globalAlpha=m*(1-p*.25),i.strokeStyle=p%2===0?r:c,i.lineWidth=Math.max(1.1,2.4-p*.5),i.beginPath(),i.ellipse(0,0,x,h,0,Math.PI*.64,Math.PI*1.36),i.stroke(),i.beginPath(),i.ellipse(0,0,x,h,0,-Math.PI*.36,Math.PI*.36),i.stroke()}i.restore()}}})}ring(e,o,{r0:t=12,r1:a=96,dur:l=380,color:r="#ffbe2e",outerColor:c="#e8194a",width:n=8,aspect:i=1,tilt:b=0,delay:g=0}={}){return this.add({dur:l,delay:g,draw(s,y,m,p){let k=1-Math.pow(1-y,3),x=t+(a-t)*k,h=Math.max(.8,n*(1-y*.88)),u=1-y*y;s.save(),s.translate(e,o),s.rotate(b),s.scale(1,i),p&&(s.globalCompositeOperation="lighter"),s.beginPath(),s.arc(0,0,x,0,Math.PI*2);let C=p?1:.68;s.strokeStyle=c,s.globalAlpha=u*(p?.34:.2),s.lineWidth=h*2.4*C,s.stroke(),s.strokeStyle=r,s.globalAlpha=u*(p?.94:.85),s.lineWidth=h*1.05*C,s.stroke(),s.strokeStyle="#ffffff",s.globalAlpha=u,s.lineWidth=Math.max(.8,h*.36*C),s.stroke(),s.restore()}})}sparks(e,o,{n:t=16,speed:a=240,dur:l=520,colors:r=["#ffbe2e","#ff2855","#34d8ff","#ffffff"],dir:c=0,spread:n=Math.PI*2,size:i=4.5,gravity:b=190,debris:g=!1,delay:s=0}={}){let y=[...Array(t)].map((m,p)=>{let k=c+B(-n/2,n/2),x=a*B(.38,1.15);return{vx:Math.cos(k)*x,vy:Math.sin(k)*x,col:r[p%r.length],sz:i*B(.65,1.35),rot:B(0,Math.PI*2),rotV:B(-10,10),isCube:g&&p%3===0}});return this.add({dur:l,delay:s,draw(m,p,k,x){let h=p*l/1e3,u=3.4,C=(1-Math.exp(-h*u))/u,d=Math.exp(-h*u),f=p<.55?1:1-(p-.55)/.45;m.save();for(let E of y){let w=e+E.vx*C,R=o+E.vy*C+.5*b*h*h;if(E.isCube){let z=E.sz*1.45*(1-p*.55);m.save(),m.translate(w,R),m.rotate(E.rot+E.rotV*h),m.globalAlpha=f,m.fillStyle=x?"#2a3048":"#262033",m.fillRect(-z*.5,-z*.5,z,z*.72),m.fillStyle=E.col,m.fillRect(-z*.5,-z*.5,z,z*.26),m.restore();continue}let v=E.vx*d,S=E.vy*d+b*h,L=.042,F=w-v*L,D=R-S*L;m.save(),x&&(m.globalCompositeOperation="lighter"),m.lineCap="round",m.strokeStyle=E.col,m.globalAlpha=f*(x?.5:.4),m.lineWidth=E.sz*1.65*(1-p*.5),m.beginPath(),m.moveTo(F,D),m.lineTo(w,R),m.stroke(),m.globalAlpha=f*.95,m.lineWidth=E.sz*.85*(1-p*.5),m.stroke(),m.strokeStyle="#ffffff",m.globalAlpha=f,m.lineWidth=Math.max(.8,E.sz*.38*(1-p*.5)),m.beginPath(),m.moveTo((F+w)*.5,(D+R)*.5),m.lineTo(w,R),m.stroke(),m.restore()}m.restore()}})}smoke(e,o,{n:t=8,dur:a=760,r:l=14,spread:r=24,rise:c=44,tint:n="cool",delay:i=0}={}){let b=[...Array(t)].map((g,s)=>{let y=s/t*Math.PI*2+B(-.35,.35);return{ox:Math.cos(y)*B(.25,1)*r,oy:Math.sin(y)*B(.2,.8)*r*.6,vx:Math.cos(y)*B(18,52),vy:-B(c*.55,c*1.25),r:l*B(.75,1.38),phase:B(0,6.28)}});return this.add({dur:a,delay:i,draw(g,s,y,m){let p=s*a/1e3,k=s<.28?.45+s/.28*.72:1.17+(s-.28)*.32,x=s<.32?s/.32:Math.pow(1-(s-.32)/.68,1.35);for(let h of b){let u=e+h.ox+h.vx*p*.75+Math.sin(p*4+h.phase)*3,C=o+h.oy+h.vy*p,d=h.r*k,f=g.createRadialGradient(u-d*.25,C-d*.28,d*.08,u,C,d);if(m){let E=n==="spectral"?`rgba(180, 245, 225, ${.55*x})`:`rgba(210, 206, 232, ${.52*x})`,w=n==="spectral"?`rgba(92, 74, 155, ${.28*x})`:`rgba(108, 102, 134, ${.26*x})`;f.addColorStop(0,E),f.addColorStop(.62,w),f.addColorStop(1,"rgba(80, 76, 110, 0)")}else{let E=n==="spectral"?`rgba(145, 210, 194, ${.65*x})`:`rgba(220, 214, 228, ${.72*x})`,w=n==="spectral"?`rgba(96, 84, 136, ${.42*x})`:`rgba(132, 124, 148, ${.42*x})`;f.addColorStop(0,E),f.addColorStop(.65,w),f.addColorStop(1,"rgba(120, 112, 138, 0)")}g.fillStyle=f,g.beginPath(),g.arc(u,C,d,0,Math.PI*2),g.fill()}}})}homingBolt(e,o,t,a,{dur:l=300,bend:r=55,color:c="#ff2454",midColor:n="#ffbe2e",onHit:i=null,delay:b=0}={}){let g=t-e,s=a-o,y=Math.hypot(g,s)||1,m=-s/y,p=g/y,k=e+g*.28+m*r,x=o+s*.28+p*r,h=e+g*.72+m*(r*.55),u=o+s*.72+p*(r*.55),C=d=>{let f=1-d;return[f*f*f*e+3*f*f*d*k+3*f*d*d*h+d*d*d*t,f*f*f*o+3*f*f*d*x+3*f*d*d*u+d*d*d*a]};return this.add({dur:l,delay:b,onDone:i,draw(d,f,E,w){let R=Q(Math.pow(f,.78),0,1),v=Q(R-.44,0,1),S=16;d.save(),w&&(d.globalCompositeOperation="lighter"),d.lineCap="round";for(let D=0;D<S;D++){let z=v+(R-v)*D/S,_=v+(R-v)*(D+1)/S,U=C(z),X=C(_),W=(D+1)/S;d.strokeStyle=c,d.globalAlpha=W*(w?.55:.42),d.lineWidth=W*12,d.beginPath(),d.moveTo(U[0],U[1]),d.lineTo(X[0],X[1]),d.stroke(),d.strokeStyle=n,d.globalAlpha=W*.95,d.lineWidth=W*5.5,d.stroke(),d.strokeStyle="#ffffff",d.globalAlpha=W,d.lineWidth=Math.max(1,W*2.4),d.stroke()}let[L,F]=C(R);d.fillStyle="#ffffff",d.globalAlpha=1,ve(d,L,F,11,3.4,R*4),d.fill(),d.restore()}})}speedLines(e,o,t,a,{n:l=9,spreadY:r=22,dur:c=240,color:n="#24d8ff",delay:i=0}={}){let b=[...Array(l)].map(()=>({oy:B(-r,r),s0:B(0,.25),s1:B(.75,1.08),w:B(1.2,2.8)}));return this.add({dur:c,delay:i,draw(g,s,y,m){let p=1-s;g.save(),m&&(g.globalCompositeOperation="lighter");for(let k of b){let x=k.s0+(k.s1-k.s0)*Q(s*.9,0,1),h=Q(k.s1+s*.15,0,1.15),u=e+(t-e)*x,C=o+(a-o)*x+k.oy,d=e+(t-e)*h,f=o+(a-o)*h+k.oy,E=g.createLinearGradient(u,C,d,f);E.addColorStop(0,"rgba(36, 216, 255, 0)"),E.addColorStop(.6,n),E.addColorStop(1,"#ffffff"),g.strokeStyle=E,g.globalAlpha=p*(m?.95:.85),g.lineWidth=k.w*(1-s*.4),g.beginPath(),g.moveTo(u,C),g.lineTo(d,f),g.stroke()}g.restore()}})}glint(e,o,{r:t=24,dur:a=240,color:l="#ffbe2e",rot:r=.25,delay:c=0}={}){return this.add({dur:a,delay:c,draw(n,i,b,g){let s=i<.35?i/.35:1-(i-.35)/.65;n.save(),g&&(n.globalCompositeOperation="lighter"),n.globalAlpha=s*.85,n.fillStyle=l,ve(n,e,o,t*s*1.25,t*.22*s,r+i*.35),n.fill(),n.globalAlpha=s,n.fillStyle="#ffffff",ve(n,e,o,t*s*.85,t*.12*s,r+i*.35),n.fill(),n.restore()}})}drawPentagram(e,o,t,a,l,r,c){if(l<=.01)return;let n=Q(l,0,1);e.save(),e.translate(o,t),c&&(e.globalCompositeOperation="lighter");let i=c?"#7c3aed":"#4a26d4",b=c?"#c084fc":"#8b3dff",g="#eefaff",s=(k,x)=>{e.lineCap="round",e.lineJoin="round",e.strokeStyle=i,e.globalAlpha=(c?.32:.24)*Math.min(1,n*2.2),e.lineWidth=x*4.2,e.beginPath(),k(),e.stroke(),e.strokeStyle=b,e.globalAlpha=.88*Math.min(1,n*2),e.lineWidth=x*1.7,e.beginPath(),k(),e.stroke(),e.strokeStyle=g,e.globalAlpha=.96*Math.min(1,n*2),e.lineWidth=Math.max(1,x*.68),e.beginPath(),k(),e.stroke()},y=Math.PI*2*Q(n*1.25,0,1),m=r*(.45+n*.9);if(s(()=>{e.arc(0,0,a,-Math.PI/2+m*.35,-Math.PI/2+m*.35+y)},2.4),n>.12){let k=Math.PI*2*Q((n-.12)*1.3,0,1);s(()=>{e.arc(0,0,a*.86,Math.PI/2-m*.5,Math.PI/2-m*.5+k)},1.5)}if(n>.22){let x=Math.floor(24*Q((n-.22)/.68,0,1));e.save(),e.rotate(m*.25),s(()=>{for(let h=0;h<x;h++){let u=h/24*Math.PI*2,C=a*(h%4===0?.82:.87),d=a*(h%4===0?1.03:.98);e.moveTo(Math.cos(u)*C,Math.sin(u)*C),e.lineTo(Math.cos(u)*d,Math.sin(u)*d)}},1.2),e.restore()}let p=Q((n-.15)/.8,0,1);if(p>0){let k=[0,2,4,1,3,0],x=[...Array(5)].map((C,d)=>{let f=-Math.PI/2+d*Math.PI*2/5+m*.15;return[Math.cos(f)*a*.84,Math.sin(f)*a*.84]}),h=5,u=p*h;s(()=>{for(let C=0;C<h;C++){let d=Q(u-C,0,1);if(d<=0)break;let f=x[k[C]],E=x[k[C+1]];e.moveTo(f[0],f[1]),e.lineTo(f[0]+(E[0]-f[0])*d,f[1]+(E[1]-f[1])*d)}},2.6);for(let C=0;C<5;C++)if(u>=C+.25){let[d,f]=x[k[C]];e.save(),e.globalAlpha=.95,e.fillStyle="#ffffff",ve(e,d,f,9+n*6,2.5+n*1.5,r*2),e.fill(),e.restore()}}e.restore()}drawCrater(e,o,t,a,l,r){if(l<=.01)return;e.save(),e.translate(o,t),e.globalAlpha=l;let c=e.createRadialGradient(0,0,a*.35,0,0,a*1.12);r?(c.addColorStop(0,"rgba(6, 5, 14, 0.8)"),c.addColorStop(.58,"rgba(34, 26, 62, 0.42)"),c.addColorStop(1,"rgba(18, 14, 34, 0)")):(c.addColorStop(0,"rgba(36, 28, 48, 0.32)"),c.addColorStop(.55,"rgba(72, 62, 86, 0.16)"),c.addColorStop(1,"rgba(72, 62, 86, 0)")),e.fillStyle=c,e.beginPath(),e.arc(0,0,a*1.12,0,Math.PI*2),e.fill();let n=[{a:.18,len:1.02,w:5,kinks:[.06,-.09,.07,-.04],fork:.42},{a:.92,len:.88,w:4.2,kinks:[-.08,.11,-.05,.03],fork:-.48},{a:1.62,len:1.08,w:5.4,kinks:[.09,-.07,.08,-.06],fork:.38},{a:2.38,len:.82,w:3.8,kinks:[-.07,-.05,.1,-.03],fork:0},{a:3.04,len:1.04,w:4.8,kinks:[.05,.09,-.1,.05],fork:-.4},{a:3.82,len:.9,w:4.2,kinks:[-.09,.06,-.08,.04],fork:.46},{a:4.62,len:1,w:5,kinks:[.08,-.1,.06,-.05],fork:-.44},{a:5.42,len:.86,w:3.6,kinks:[-.06,.08,-.04,.03],fork:0}],i=r?"#7e76a8":"#241c30",b=r?"rgba(180,170,230,0.35)":"rgba(255,250,242,0.55)";for(let s of n){let y=a*.46,m=a*s.len*.68,p=[[Math.cos(s.a)*y,Math.sin(s.a)*y]],k=s.a;for(let u=0;u<s.kinks.length;u++){k+=s.kinks[u];let C=y+m*(u+1)/s.kinks.length;p.push([Math.cos(k)*C,Math.sin(k)*C])}let x=[],h=[];for(let u=0;u<p.length;u++){let C=u/(p.length-1),d=s.w*Math.pow(1-C,1.35)*.5,f=p[u],E=p[Math.min(p.length-1,u+1)],w=p[Math.max(0,u-1)],R=E[0]-w[0],v=E[1]-w[1],S=Math.hypot(R,v)||1,L=-v/S,F=R/S;x.push([f[0]+L*d,f[1]+F*d]),h.push([f[0]-L*d,f[1]-F*d])}e.strokeStyle=b,e.lineWidth=1.1,e.beginPath(),e.moveTo(x[0][0]+.8,x[0][1]+.8);for(let u=1;u<x.length;u++)e.lineTo(x[u][0]+.8,x[u][1]+.8);e.stroke(),e.fillStyle=i,e.beginPath(),e.moveTo(x[0][0],x[0][1]);for(let u=1;u<x.length;u++)e.lineTo(x[u][0],x[u][1]);for(let u=h.length-1;u>=0;u--)e.lineTo(h[u][0],h[u][1]);if(e.closePath(),e.fill(),s.fork){let u=p[2],C=s.a+s.fork,d=a*.24,f=u[0]+Math.cos(C+.08)*d*.5,E=u[1]+Math.sin(C+.08)*d*.5,w=u[0]+Math.cos(C-.06)*d,R=u[1]+Math.sin(C-.06)*d,v=-Math.sin(C),S=Math.cos(C);e.beginPath(),e.moveTo(u[0]+v*1.4,u[1]+S*1.4),e.lineTo(f+v*.7,E+S*.7),e.lineTo(w,R),e.lineTo(f-v*.7,E-S*.7),e.lineTo(u[0]-v*1.4,u[1]-S*1.4),e.closePath(),e.fill()}}e.strokeStyle=r?"rgba(130, 118, 172, 0.45)":"rgba(32, 24, 44, 0.5)",e.lineWidth=2;for(let s=0;s<5;s++){let y=s*1.26+.15;e.beginPath(),e.arc(0,0,a*.68,y,y+.65),e.stroke()}let g=[[.78,-.32,11,7,.4],[-.76,.36,12,8,-.5],[.4,.8,10,7,1.1],[-.52,-.72,11,7,.8],[.68,.58,8,5,-.2],[-.82,-.2,8,5,.5],[.14,-.82,9,6,-.9],[-.22,.82,8,5,.3]];for(let[s,y,m,p,k]of g)e.save(),e.translate(s*a*.9,y*a*.9),e.rotate(k),e.fillStyle=r?"#383254":"#554c66",e.strokeStyle=r?"#110e1c":"#1b1526",e.lineWidth=1.5,e.beginPath(),e.moveTo(-m*.55,p*.32),e.lineTo(-m*.22,-p*.58),e.lineTo(m*.52,-p*.22),e.lineTo(m*.36,p*.52),e.closePath(),e.fill(),e.fillStyle=r?"#5b5282":"#857b98",e.beginPath(),e.moveTo(-m*.52,p*.1),e.lineTo(-m*.22,-p*.56),e.lineTo(m*.48,-p*.22),e.lineTo(0,-p*.05),e.closePath(),e.fill(),e.stroke(),e.restore();e.restore()}};var Ne=`#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`,Mt=`#version 300 es
precision highp float;

in vec2 vUv;
uniform vec2 uRes;
uniform float uTime;
uniform float uDark;
uniform float uSolo;
uniform vec3 uElPri;
uniform vec3 uElSec;
uniform vec3 uElDeep;
uniform vec3 uElHot;
uniform float uWaveU;
uniform vec3 uPrevPri;
uniform vec3 uPrevSec;
uniform vec3 uPrevDeep;
uniform int uPillCount;
uniform vec4 uPills[16];     // cx, cy, hw, hh (CSS px, y-down)
uniform vec4 uPillMeta[16];  // radius, energy, active, pad

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outBloom;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                     -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);

float fbm2(vec2 p) {
  float f = 0.64 * (snoise(p) * 0.5 + 0.5);
  p = ROT * p * 2.02 + vec2(13.1, 7.7);
  f += 0.36 * (snoise(p) * 0.5 + 0.5);
  return f;
}

float sdRR(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Flowing multi-ribbon anime ki energy currents sweeping diagonally across the viewport
vec4 evalKiStreams(vec2 uv, float t, vec3 pri, vec3 sec, vec3 deep) {
  // Diagonal flow coordinate (bottom-left -> top-right, sweeping gently behind controls)
  vec2 p = vec2(uv.x * 1.45 - 0.22, uv.y * 1.15 - 0.08);
  float warpA = snoise(vec2(p.x * 1.35 - t * 0.16, p.y * 1.55 + t * 0.11));
  float warpB = fbm2(vec2(p.x * 2.4 - t * 0.28 + warpA * 0.45, p.y * 2.1 + t * 0.19));

  // Stream 1: Broad hero primary silk ribbon sweeping lower-left to upper-right
  float y1 = 0.72 - p.x * 0.46 + 0.13 * sin(p.x * 3.6 - t * 0.45) + (warpA * 0.09);
  float d1 = abs(p.y - y1);
  float w1 = 0.055 + 0.045 * warpB;
  float s1Body = exp(-pow(d1 / max(0.015, w1), 1.65));
  float s1Silk = pow(clamp(1.0 - abs(sin((p.y - y1) * 44.0 + warpB * 4.5 - t * 1.6)), 0.0, 1.0), 3.2) * s1Body;

  // Stream 2: Secondary accent ribbon weaving gracefully across mid-screen
  float y2 = 0.34 + p.x * 0.26 + 0.11 * cos(p.x * 4.2 + t * 0.38) - (warpA * 0.08);
  float d2 = abs(p.y - y2);
  float w2 = 0.044 + 0.036 * (1.0 - warpB);
  float s2Body = exp(-pow(d2 / max(0.015, w2), 1.75));
  float s2Silk = pow(clamp(1.0 - abs(sin((p.y - y2) * 52.0 - warpB * 3.8 + t * 1.9)), 0.0, 1.0), 3.5) * s2Body;

  // Stream 3: Lower sweeping luminous counter-ribbon near bottom cards
  float y3 = 0.88 - p.x * 0.20 + 0.08 * sin(p.x * 5.0 - t * 0.52 + 1.4) + (warpB - 0.5) * 0.09;
  float d3 = abs(p.y - y3);
  float w3 = 0.038 + 0.028 * warpB;
  float s3Body = exp(-pow(d3 / max(0.014, w3), 1.8));
  float s3Silk = pow(clamp(1.0 - abs(sin((p.y - y3) * 58.0 + warpA * 4.2 - t * 2.1)), 0.0, 1.0), 3.6) * s3Body;

  // Rich elemental silk color ramp (never flat noise, pure luminous silk)
  vec3 c1 = mix(deep, pri, smoothstep(0.10, 0.72, s1Body)) + sec * (s1Silk * 0.72) + uElHot * (s1Silk * s1Silk * 0.85);
  vec3 c2 = mix(pri, sec, smoothstep(0.15, 0.80, s2Body)) + uElHot * (s2Silk * 0.92);
  vec3 c3 = mix(sec, pri, 0.55) * (0.75 + 0.45 * warpB) + uElHot * (s3Silk * 0.80);

  vec3 col = c1 * (s1Body * 0.62 + s1Silk * 0.55)
           + c2 * (s2Body * 0.48 + s2Silk * 0.52)
           + c3 * (s3Body * 0.36 + s3Silk * 0.42);
  float density = clamp(s1Body * 0.62 + s2Body * 0.46 + s3Body * 0.34 + (s1Silk + s2Silk + s3Silk) * 0.45, 0.0, 1.0);
  return vec4(col, density);
}

void main() {
  vec2 px = vec2(vUv.x * uRes.x, (1.0 - vUv.y) * uRes.y);
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  float t = uTime;

  float soloAtten = mix(1.0, 0.45, uSolo);

  // Diagonal Elemental Shockwave Transition Curtain (0..1 sweep across viewport)
  bool waveActive = (uWaveU >= 0.0 && uWaveU <= 1.0);
  float diag = uv.x * 0.78 + uv.y * 0.42;
  float waveFront = -10.0;
  float waveDelta = -10.0;
  float waveEnv = 0.0;
  vec3 curPri = uElPri;
  vec3 curSec = uElSec;
  vec3 curDeep = uElDeep;

  if (waveActive) {
    float ripple = snoise(vec2(uv.y * 5.6 - uWaveU * 3.8, uv.x * 3.4 + t * 1.4)) * 0.032;
    waveFront = mix(-0.18, 1.38, uWaveU) + ripple;
    waveDelta = diag - waveFront; // < 0: behind slash (NEW element), > 0: ahead (PREV element)
    waveEnv = sin(clamp(uWaveU, 0.0, 1.0) * 3.14159265);
    float side = smoothstep(-0.025, 0.025, waveDelta);
    curPri = mix(uElPri, uPrevPri, side);
    curSec = mix(uElSec, uPrevSec, side);
    curDeep = mix(uElDeep, uPrevDeep, side);
  }

  vec4 stream = evalKiStreams(uv, t, curPri, curSec, curDeep);

  // Balanced ambient energy visibility (silky luminous currents on Midnight Dojo that never wash out captions;
  // ultra-clean pure pastel tinted ribbons on Warm Paper with ZERO grey muddiness!)
  float baseStrength = mix(0.18, 0.34, uDark) * soloAtten;
  vec3 paperTint = mix(curPri, curSec, 0.45);
  vec3 scRgb = uDark > 0.5 ? (stream.rgb * baseStrength) : (paperTint * 0.92);
  float scA = uDark > 0.5
    ? clamp(stream.a * 0.48 * soloAtten, 0.0, 0.72)
    : clamp(smoothstep(0.28, 0.92, stream.a) * 0.13 * soloAtten, 0.0, 0.15);
  vec3 bloomRgb = stream.rgb * max(0.0, stream.a - 0.42) * mix(0.08, 0.58, uDark) * soloAtten;

  // Blazing 3-Band Sakuga Diagonal Energy Shockwave Slash + Turbulent Elemental Plasma Wake!
  if (waveActive && waveEnv > 0.01) {
    float wakeN = fbm2(vec2(uv.x * 11.5 - uWaveU * 9.0, uv.y * 11.5 + t * 2.8));
    // Razor-thin hot blade core + vivid colored elemental plasma edge + silky trailing wake (never foggy white!)
    float leadCore = exp(-pow(waveDelta / 0.0042, 2.0)) * waveEnv;
    float midBlade = exp(-pow((waveDelta + 0.011) / 0.016, 2.0)) * waveEnv;
    float backDist = max(0.0, -waveDelta);
    float wakeBand = (1.0 - smoothstep(0.0, 0.13, backDist)) * (1.0 - smoothstep(-0.006, 0.010, waveDelta)) * (0.35 + 0.65 * wakeN) * waveEnv;
    float streakLine = pow(clamp(1.0 - abs(sin((uv.y - uv.x * 0.48) * 72.0 + wakeN * 4.5 - uWaveU * 20.0)), 0.0, 1.0), 4.5) * wakeBand;

    vec3 slashCol = mix(uElSec, uElHot, 0.72) * (leadCore * mix(1.05, 1.55, uDark))
                  + mix(uElPri, uElSec, 0.55) * (midBlade * mix(0.85, 1.45, uDark))
                  + mix(uElDeep, uElPri, wakeN) * ((wakeBand * 0.62 + streakLine * 0.95) * mix(0.55, 1.15, uDark));
    float slashA = clamp(leadCore * 0.94 + midBlade * 0.76 + wakeBand * 0.44 + streakLine * 0.48, 0.0, 0.92);

    scRgb = mix(scRgb, slashCol, clamp(slashA * mix(0.52, 0.88, uDark), 0.0, 0.90)) + uElHot * (leadCore * mix(0.20, 0.45, uDark));
    scA = max(scA, slashA * mix(0.42, 0.90, uDark));
    bloomRgb += (mix(uElSec, uElHot, 0.45) * (leadCore * 1.05) + mix(uElPri, uElSec, 0.45) * (midBlade * 1.15 + wakeBand * 0.48 + streakLine * 0.72)) * mix(0.28, 0.95, uDark);
  }

  // --- DOM-SYNCED PRISMATIC OBSIDIAN GLASS BEVEL REFRACTION ---
  // For every visible Obsidian Glass pill, compute smooth rounded-box SDF bevel normal
  // and refract the underlying WebGL2 ki stream prismatically (R/G/B dispersion!) along the bevel!
  for (int i = 0; i < 16; i++) {
    if (i >= uPillCount) break;
    vec4 box = uPills[i];
    vec4 meta = uPillMeta[i];
    vec2 rel = px - box.xy;
    float d = sdRR(rel, box.zw, meta.x);

    // Quick reject far outside pill influence halo
    if (d > 38.0) continue;

    // Bevel band right along the glass perimeter (-7px inside to +4px outside)
    float bevelMask = exp(-pow((d + 1.2) / 4.2, 2.0));
    // Soft exterior Fresnel spill aura hugging the pill
    float outerAura = (1.0 - smoothstep(0.0, 32.0, max(0.0, d))) * smoothstep(-2.0, 2.0, d);

    if (bevelMask > 0.015 || outerAura > 0.015) {
      // Analytic rounded-box outward normal for prismatic refraction
      vec2 q = abs(rel) - box.zw + meta.x;
      vec2 g = (q.x > 0.0 || q.y > 0.0)
        ? normalize(max(q, 0.0) + 1e-5) * sign(rel)
        : (q.x > q.y ? vec2(sign(rel.x), 0.0) : vec2(0.0, sign(rel.y)));

      // Prismatic RGB chromatic dispersion sampling the live ki streams through the glass bevel!
      vec2 offR = g * (0.012);
      vec2 offG = g * (0.004);
      vec2 offB = g * (-0.010);
      float sR = evalKiStreams(uv + offR, t, curPri, curSec, curDeep).r;
      float sG = evalKiStreams(uv + offG, t, curPri, curSec, curDeep).g;
      float sB = evalKiStreams(uv + offB, t, curPri, curSec, curDeep).b;
      vec3 refrCol = vec3(sR, sG, sB) * 1.45;

      // Extra incandescent bezel ignition right as the diagonal elemental wave hits this pill!
      float waveHit = waveActive ? exp(-pow(waveDelta / 0.065, 2.0)) * waveEnv : 0.0;

      // Top-edge specular glass glint + chromatic Fresnel corner highlight
      float topSpec = (1.0 - smoothstep(-0.85, 0.35, g.y)) * (0.55 + 0.45 * meta.y);
      vec3 fresCol = mix(curPri, curSec, 0.5 + 0.5 * g.x) * (0.65 + 0.55 * meta.y + waveHit * 1.1)
                   + refrCol * (0.75 + 0.5 * uDark)
                   + uElHot * (topSpec * 0.42 + waveHit * 0.95);

      float bAmt = bevelMask * mix(0.24, 0.92, uDark) * (0.65 + 0.55 * meta.y + waveHit * 0.85);
      float aAmt = outerAura * (0.14 + 0.34 * stream.a + 0.24 * meta.y + waveHit * 0.65) * mix(0.18, 0.65, uDark);

      scRgb += fresCol * bAmt + mix(curPri, curSec, 0.35) * aAmt;
      scA = clamp(scA + bAmt * 0.72 + aAmt * 0.55, 0.0, 0.96);

      // Selective HDR Bloom feeds ONLY the luminous glass rim refraction & active corner highlights!
      bloomRgb += fresCol * (bAmt * mix(0.18, 1.15, uDark)) + mix(curPri, curSec, 0.4) * (aAmt * mix(0.10, 0.68, uDark));
    }
  }

  // On Warm Paper, keep strictly non-muddy tinted color without dark premultiply halos
  outColor = vec4(scRgb, scA);
  outBloom = vec4(bloomRgb, clamp(max(bloomRgb.r, max(bloomRgb.g, bloomRgb.b)), 0.0, 1.0));
}`,Lt=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uOff;
out vec4 fragColor;
void main() {
  vec2 d = uTexel * uOff;
  vec4 c = texture(uTex, vUv) * 0.25;
  c += texture(uTex, vUv + vec2( d.x,  d.y)) * 0.1875;
  c += texture(uTex, vUv + vec2(-d.x,  d.y)) * 0.1875;
  c += texture(uTex, vUv + vec2( d.x, -d.y)) * 0.1875;
  c += texture(uTex, vUv + vec2(-d.x, -d.y)) * 0.1875;
  fragColor = c;
}`,Dt=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uB1;
uniform sampler2D uB2;
uniform sampler2D uB3;
uniform float uDark;
out vec4 fragColor;

vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec4 sc = texture(uScene, vUv);
  vec3 b1 = texture(uB1, vUv).rgb;
  vec3 b2 = texture(uB2, vUv).rgb;
  vec3 b3 = texture(uB3, vUv).rgb;
  vec3 bloom = b1 * 0.42 + b2 * 0.55 + b3 * 0.65;

  if (uDark > 0.5) {
    vec3 hdr = sc.rgb + bloom * 0.85;
    vec3 col = aces(hdr);
    float bLum = max(bloom.r, max(bloom.g, bloom.b));
    float a = clamp(max(sc.a, bLum * 0.78), 0.0, 1.0);
    fragColor = vec4(col * a, a);
  } else {
    // Warm Paper: ultra-clean tinted editorial silk (zero grey muddiness!)
    vec3 rgb = clamp(sc.rgb, 0.0, 1.0);
    float a = clamp(sc.a, 0.0, 0.22);
    fragColor = vec4(rgb * a, a);
  }
}`,Le=class{constructor(){if(this.cv=document.createElement("canvas"),this.cv.id="glass-field-gl",this.cv.setAttribute("aria-hidden","true"),Object.assign(this.cv.style,{position:"fixed",inset:"0",width:"100vw",height:"100vh",pointerEvents:"none",zIndex:"0"}),document.body.prepend(this.cv),this.gl=this.cv.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1,depth:!1,stencil:!1,powerPreference:"high-performance"}),this.ok=!1,!this.gl)return;let e=this.gl;this.halfFloat=!!e.getExtension("EXT_color_buffer_float"),this.internalFmt=this.halfFloat?e.RGBA16F:e.RGBA8,this.texType=this.halfFloat?e.HALF_FLOAT:e.UNSIGNED_BYTE;let o=(r,c)=>{let n=e.createShader(r);if(e.shaderSource(n,c),e.compileShader(n),!e.getShaderParameter(n,e.COMPILE_STATUS))throw new Error("GlassFieldGL shader error: "+e.getShaderInfoLog(n));return n},t=(r,c)=>{let n=e.createProgram();if(e.attachShader(n,o(e.VERTEX_SHADER,r)),e.attachShader(n,o(e.FRAGMENT_SHADER,c)),e.linkProgram(n),!e.getProgramParameter(n,e.LINK_STATUS))throw new Error("GlassFieldGL link error: "+e.getProgramInfoLog(n));return n};this.prScene=t(Ne,Mt),this.prKawase=t(Ne,Lt),this.prComp=t(Ne,Dt),this.vao=e.createVertexArray(),e.bindVertexArray(this.vao);let a=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,a),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW),e.enableVertexAttribArray(0),e.vertexAttribPointer(0,2,e.FLOAT,!1,0,0),e.bindVertexArray(null);let l=(r,c)=>{let n={};for(let i of c)n[i]=e.getUniformLocation(r,i);return n};this.uScene=l(this.prScene,["uRes","uTime","uDark","uSolo","uElPri","uElSec","uElDeep","uElHot","uWaveU","uPrevPri","uPrevSec","uPrevDeep","uPillCount"]),this.uScene.uPills=e.getUniformLocation(this.prScene,"uPills[0]"),this.uScene.uPillMeta=e.getUniformLocation(this.prScene,"uPillMeta[0]"),this.uKawase=l(this.prKawase,["uTex","uTexel","uOff"]),this.uComp=l(this.prComp,["uScene","uB1","uB2","uB3","uDark"]),this.dark=!1,this.solo=!1,this.stepped=!1,this.el={id:"arcane",pri:[.64,.22,1],sec:[.95,.34,1],deep:[.3,.06,.64],hot:[1,.94,1]},this.prevEl={pri:[...this.el.pri],sec:[...this.el.sec],deep:[...this.el.deep]},this.waveStart=-1,this.waveDur=580,this.waveFreeze=null,this.pillData=new Float32Array(16*4),this.pillMeta=new Float32Array(16*4),this.pillCount=0,this.pillNodes=[],this.rectsDirty=!0,this.w=0,this.h=0,this.cssW=1,this.cssH=1,this.targets=null,this.t0=performance.now(),this.ok=!0,this._bindEvents(),this._resize(),this._start()}_bindEvents(){let e=()=>{this.rectsDirty=!0};window.addEventListener("scroll",e,{passive:!0}),window.addEventListener("resize",()=>{this._resize(),this.rectsDirty=!0},{passive:!0})}trackPills(e){this.pillNodes=[...e].filter(Boolean),this.rectsDirty=!0}setElement(e,{wave:o=!1}={}){e&&(o&&this.el&&e.id!==this.el.id&&(this.prevEl={pri:[...this.el.pri],sec:[...this.el.sec],deep:[...this.el.deep]},this.waveStart=performance.now(),this.waveFreeze=null,this.rectsDirty=!0),this.el=e)}triggerWave(e=null,o=null){e&&(this.prevEl={pri:[...e.pri],sec:[...e.sec],deep:[...e.deep]}),this.waveFreeze=typeof o=="number"?o:null,this.waveStart=performance.now(),this.rectsDirty=!0}setTheme(e){this.dark=!!e}setSolo(e){this.solo=!!e}_makeTex(e,o){let t=this.gl,a=t.createTexture();return t.bindTexture(t.TEXTURE_2D,a),t.texImage2D(t.TEXTURE_2D,0,this.internalFmt,e,o,0,t.RGBA,this.texType,null),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),a}_makeFbo(e){let o=this.gl,t=o.createFramebuffer();o.bindFramebuffer(o.FRAMEBUFFER,t);let a=[];return e.forEach((l,r)=>{o.framebufferTexture2D(o.FRAMEBUFFER,o.COLOR_ATTACHMENT0+r,o.TEXTURE_2D,l,0),a.push(o.COLOR_ATTACHMENT0+r)}),o.drawBuffers(a),o.bindFramebuffer(o.FRAMEBUFFER,null),t}_destroyTargets(){if(!this.targets)return;let e=this.gl;for(let o of Object.keys(this.targets)){let t=this.targets[o];t.fbo&&e.deleteFramebuffer(t.fbo),t.tex&&e.deleteTexture(t.tex),t.tex2&&e.deleteTexture(t.tex2)}this.targets=null}_resize(){if(!this.ok)return;this.cssW=Math.max(1,window.innerWidth),this.cssH=Math.max(1,window.innerHeight);let e=Math.min(1,window.devicePixelRatio||1),o=Math.max(64,Math.round(this.cssW*e)),t=Math.max(64,Math.round(this.cssH*e));if(o===this.w&&t===this.h&&this.targets)return;this.w=o,this.h=t,this.cv.width=o,this.cv.height=t,this._destroyTargets();let a=this._makeTex(o,t),l=this._makeTex(o,t),r=Math.max(16,o>>1),c=Math.max(16,t>>1),n=Math.max(8,o>>2),i=Math.max(8,t>>2),b=Math.max(4,o>>3),g=Math.max(4,t>>3),s=this._makeTex(r,c),y=this._makeTex(n,i),m=this._makeTex(b,g);this.targets={scene:{fbo:this._makeFbo([a,l]),tex:a,tex2:l,w:o,h:t},b1:{fbo:this._makeFbo([s]),tex:s,w:r,h:c},b2:{fbo:this._makeFbo([y]),tex:y,w:n,h:i},b3:{fbo:this._makeFbo([m]),tex:m,w:b,h:g}}}_syncPills(){if(!this.rectsDirty)return;this.rectsDirty=!1;let e=0,o=this.cssH,t=this.cssW;for(let a=0;a<this.pillNodes.length&&e<16;a++){let l=this.pillNodes[a];if(!l||!l.isConnected)continue;let r=l.getBoundingClientRect();if(r.width<12||r.height<10||r.bottom<-40||r.top>o+40||r.right<-40||r.left>t+40)continue;let c=e*4;this.pillData[c]=r.left+r.width*.5,this.pillData[c+1]=r.top+r.height*.5,this.pillData[c+2]=r.width*.5,this.pillData[c+3]=r.height*.5;let n=Math.min(r.height*.5,Number(l.dataset.glassRad)||18),i=l.classList.contains("on")||l.classList.contains("lit")||l.classList.contains("checked")||l.classList.contains("charging")?1:.45;this.pillMeta[c]=n,this.pillMeta[c+1]=i,this.pillMeta[c+2]=1,this.pillMeta[c+3]=0,e++}this.pillCount=e}_kawasePass(e,o,t,a,l){let r=this.gl;r.bindFramebuffer(r.FRAMEBUFFER,o.fbo),r.viewport(0,0,o.w,o.h),r.useProgram(this.prKawase),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,e),r.uniform1i(this.uKawase.uTex,0),r.uniform2f(this.uKawase.uTexel,1/t,1/a),r.uniform1f(this.uKawase.uOff,l),r.drawArrays(r.TRIANGLES,0,3)}_render(e){if(!this.ok||!this.targets||document.hidden)return;this._syncPills();let o=this.gl,t=this.targets,a=(e-this.t0)*.001;this.stepped&&(a=Math.floor(a*12)/12),o.bindVertexArray(this.vao),o.disable(o.BLEND),o.bindFramebuffer(o.FRAMEBUFFER,t.scene.fbo),o.viewport(0,0,t.scene.w,t.scene.h),o.useProgram(this.prScene);let l=this.uScene;o.uniform2f(l.uRes,this.cssW,this.cssH),o.uniform1f(l.uTime,a),o.uniform1f(l.uDark,this.dark?1:0),o.uniform1f(l.uSolo,this.solo?1:0),o.uniform3fv(l.uElPri,this.el.pri),o.uniform3fv(l.uElSec,this.el.sec),o.uniform3fv(l.uElDeep,this.el.deep),o.uniform3fv(l.uElHot,this.el.hot);let r=-1;if(typeof this.waveFreeze=="number")r=this.waveFreeze;else if(this.waveStart>=0){let c=(e-this.waveStart)/this.waveDur;c>=1?this.waveStart=-1:c>=0&&(r=1-Math.pow(1-c,2.2))}o.uniform1f(l.uWaveU,r),o.uniform3fv(l.uPrevPri,this.prevEl.pri),o.uniform3fv(l.uPrevSec,this.prevEl.sec),o.uniform3fv(l.uPrevDeep,this.prevEl.deep),o.uniform1i(l.uPillCount,this.pillCount),o.uniform4fv(l.uPills,this.pillData),o.uniform4fv(l.uPillMeta,this.pillMeta),o.drawArrays(o.TRIANGLES,0,3),this._kawasePass(t.scene.tex2,t.b1,t.scene.w,t.scene.h,1.25),this._kawasePass(t.b1.tex,t.b2,t.b1.w,t.b1.h,1.75),this._kawasePass(t.b2.tex,t.b3,t.b2.w,t.b2.h,2.25),o.bindFramebuffer(o.FRAMEBUFFER,null),o.viewport(0,0,this.w,this.h),o.clearColor(0,0,0,0),o.clear(o.COLOR_BUFFER_BIT),o.useProgram(this.prComp),o.activeTexture(o.TEXTURE0),o.bindTexture(o.TEXTURE_2D,t.scene.tex),o.uniform1i(this.uComp.uScene,0),o.activeTexture(o.TEXTURE1),o.bindTexture(o.TEXTURE_2D,t.b1.tex),o.uniform1i(this.uComp.uB1,1),o.activeTexture(o.TEXTURE2),o.bindTexture(o.TEXTURE_2D,t.b2.tex),o.uniform1i(this.uComp.uB2,2),o.activeTexture(o.TEXTURE3),o.bindTexture(o.TEXTURE_2D,t.b3.tex),o.uniform1i(this.uComp.uB3,3),o.uniform1f(this.uComp.uDark,this.dark?1:0),o.drawArrays(o.TRIANGLES,0,3),o.bindVertexArray(null)}_start(){let e=0,o=t=>{t-e>450&&(this.rectsDirty=!0,e=t),this._render(t),requestAnimationFrame(o)};requestAnimationFrame(o)}};var pe={arcane:{id:"arcane",label:"Arcane",aura:"arcane",sfx:"arcane",pri:[.64,.22,1],sec:[.95,.34,1],deep:[.3,.06,.64],hot:[1,.94,1],ink:[.16,.05,.28],hex:{pri:"#a84dff",sec:"#f056ff",light:"#f0c4ff",deep:"#4c129e",darkInk:"#18082e",sparks:["#a84dff","#f056ff","#e4b6ff","#ffffff"],ring:"#f0c4ff",ringOut:"#9c2eff",boltMid:"#e8b6ff",boltOut:"#7e22ff",boltDark:"#d874ff",slash:"#a83dff",slashMid:"#f486ff",cubeRim:"#d874ff",crest0:"#f2c4ff",crest1:"#a83dff",crest2:"#5812b8"},crystal:{f0D:"#df8cff",f0L:"#cc66ff",f1D:"#9a36f0",f1L:"#8020d8",f2D:"#4c1288",f2L:"#3a0c6e",f3D:"#2d0a56",f3L:"#240748",f4D:"#6e20c4",f4L:"#5814a8",f5D:"#f8dcff",f5L:"#efc6ff",t0D:"#fff2ff",t0L:"#f7d8ff",t1D:"#b850ff",t1L:"#9c34f2",t2D:"#4c1494",t2L:"#400e7e",glow:"#d45cff",glint:"#e69cff",runeD:"rgba(238, 198, 255, 0.78)",runeL:"rgba(138, 52, 214, 0.62)",lineD:"rgba(212, 152, 255, 0.54)",lineL:"rgba(148, 62, 224, 0.46)",innerD:"rgba(196, 128, 255, 0.36)",innerL:"rgba(156, 76, 228, 0.34)",nodeD:"rgba(236, 196, 255, 0.70)",nodeL:"rgba(154, 62, 232, 0.60)"},zCleave:{g0:"#9c28ff",g1:"#f062ff",g2:"#6a12d8",glow:"#d454ff",ink:"#1a062c",whipD:"#f8d2ff",whipL:"#a838ff"}},thunder:{id:"thunder",label:"Thunder",aura:"volt",sfx:"cyan",pri:[.08,.9,.96],sec:[1,.76,.16],deep:[.05,.32,.56],hot:[1,.99,.88],ink:[.05,.18,.24],hex:{pri:"#24f0ff",sec:"#ffca2c",light:"#c2fcff",deep:"#0e4c86",darkInk:"#091826",sparks:["#24f0ff","#ffca2c","#98f8ff","#ffffff"],ring:"#b8fcff",ringOut:"#1698ff",boltMid:"#c4fbff",boltOut:"#1688ff",boltDark:"#38f2ff",slash:"#1698ff",slashMid:"#ffcf38",cubeRim:"#38f2ff",crest0:"#e2ffff",crest1:"#24dcff",crest2:"#0e58b8"},crystal:{f0D:"#9efcff",f0L:"#62e8ff",f1D:"#18a8f0",f1L:"#1084d8",f2D:"#0d4488",f2L:"#0a3670",f3D:"#07224d",f3L:"#051a3c",f4D:"#1c78c8",f4L:"#1462b0",f5D:"#fff6c4",f5L:"#ffe68c",t0D:"#ffffff",t0L:"#e6fcff",t1D:"#38dcff",t1L:"#18b4f0",t2D:"#0d4288",t2L:"#0a3674",glow:"#28f0ff",glint:"#9ef8ff",runeD:"rgba(196, 250, 255, 0.82)",runeL:"rgba(14, 124, 178, 0.68)",lineD:"rgba(92, 236, 255, 0.56)",lineL:"rgba(14, 148, 198, 0.48)",innerD:"rgba(255, 212, 92, 0.40)",innerL:"rgba(218, 148, 18, 0.38)",nodeD:"rgba(255, 224, 120, 0.78)",nodeL:"rgba(20, 148, 198, 0.65)"},zCleave:{g0:"#ff8c12",g1:"#ffd838",g2:"#ff5c10",glow:"#ffaa18",ink:"#1a0c04",whipD:"#fff6ba",whipL:"#ffae18"}},solar:{id:"solar",label:"Solar",aura:"solar",sfx:"solar",pri:[1,.22,.3],sec:[1,.72,.14],deep:[.48,.04,.14],hot:[1,.96,.84],ink:[.22,.04,.08],hex:{pri:"#ff3454",sec:"#ffbe2e",light:"#ffe0a8",deep:"#7a0c26",darkInk:"#240810",sparks:["#ff3454","#ffbe2e","#ff8c42","#ffffff"],ring:"#ffe0a8",ringOut:"#e8194a",boltMid:"#ffe294",boltOut:"#e8194a",boltDark:"#ff6438",slash:"#e8194a",slashMid:"#ffbe2e",cubeRim:"#ff7040",crest0:"#fff0b8",crest1:"#ff5a30",crest2:"#a80c30"},crystal:{f0D:"#ffcf70",f0L:"#ffb048",f1D:"#ff3856",f1L:"#e62044",f2D:"#8a0e2c",f2L:"#6e0a22",f3D:"#4a0618",f3L:"#3a0412",f4D:"#c81c40",f4L:"#a61432",f5D:"#fff0c2",f5L:"#ffe09a",t0D:"#fff6dc",t0L:"#ffedd0",t1D:"#ff5a3c",t1L:"#e83828",t2D:"#7a0a24",t2L:"#62081c",glow:"#ff4258",glint:"#ffd888",runeD:"rgba(255, 224, 174, 0.82)",runeL:"rgba(196, 32, 64, 0.66)",lineD:"rgba(255, 134, 112, 0.56)",lineL:"rgba(214, 42, 74, 0.48)",innerD:"rgba(255, 198, 78, 0.40)",innerL:"rgba(222, 128, 22, 0.36)",nodeD:"rgba(255, 218, 124, 0.78)",nodeL:"rgba(214, 42, 74, 0.64)"},zCleave:{g0:"#e8194a",g1:"#ffbe2e",g2:"#ff4a18",glow:"#ff5432",ink:"#22060c",whipD:"#ffe8a2",whipL:"#e82848"}}},st=["arcane","thunder","solar"],it="arcane",Bt=new Set;function lt(){return pe[it]||pe.arcane}function Ge(T){let e=pe[T]?T:"arcane";it=e;let o=pe[e];for(let t of Bt)t(o,e);return o}var nt={solar:{top:"#fffef2",mid:"#ffcf33",bot:"#ff2b55",stroke:"#171122",shadow:"#e5134d"},cyan:{top:"#ffffff",mid:"#78f2ff",bot:"#1e78ff",stroke:"#0c1830",shadow:"#1b85f0"},thunder:{top:"#ffffff",mid:"#ffdf5c",bot:"#18c8ff",stroke:"#0d162c",shadow:"#e89614"},spectral:{top:"#f4fffb",mid:"#3cf0b4",bot:"#7b4dff",stroke:"#151930",shadow:"#7b4dff"},arcane:{top:"#ffffff",mid:"#f08cff",bot:"#7822e8",stroke:"#160a2a",shadow:"#c434ff"},impact:{top:"#ffffff",mid:"#ffe478",bot:"#ff1f4a",stroke:"#110c1c",shadow:"#110c1c"},overdrive:{top:"#ffffff",mid:"#fff08a",bot:"#ff2442",stroke:"#120b1c",shadow:"#ff9618"}},Pt=0;function ct(T,{x:e="50%",y:o="14%",palette:t="solar",size:a=30,tilt:l=-11,zIndex:r=20}={}){let c=nt[t]||nt.solar,n="sfx-g-"+ ++Pt,i=[...T],b=Math.max(130,i.length*a*1.12+56),g=a*2.2,s=document.createElement("div");s.className="sfx-pop",Object.assign(s.style,{position:"absolute",left:typeof e=="number"?e+"px":e,top:typeof o=="number"?o+"px":o,width:b+"px",height:g+"px",marginLeft:-b/2+"px",marginTop:-g/2+"px",pointerEvents:"none",zIndex:String(r),transformOrigin:"50% 60%"});let y=i.map((x,h)=>{let u="\u30A1\u30A3\u30A5\u30A7\u30A9\u30C3\u30E3\u30E5\u30E7\u30FB".includes(x),C=x==="!"||x==="\uFF01",d=(h%2===0?-2:2.2)+(u?3.2:0)-(C?2.5:0),f=u?a*.78:C?a*1.16:a*(1+(h===0?.14:0));return`<tspan dx="${(h===0?0:-a*.05).toFixed(1)}" dy="${d.toFixed(1)}" font-size="${f.toFixed(1)}">${x}</tspan>`}).join(""),m=b/2,p=g*.62,k=`font-family="'Noto Sans CJK JP Black', 'Noto Sans CJK JP', 'Noto Sans JP', 'Hiragino Kaku Gothic StdN', ui-sans-serif, system-ui, sans-serif" font-weight="900" font-style="italic" text-anchor="middle"`;return s.innerHTML=`<svg width="${b}" height="${g}" viewBox="0 0 ${b} ${g}" overflow="visible" aria-hidden="true">
    <defs>
      <linearGradient id="${n}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${c.top}"/>
        <stop offset="50%" stop-color="${c.mid}"/>
        <stop offset="100%" stop-color="${c.bot}"/>
      </linearGradient>
    </defs>
    <g transform="translate(${m}, ${p}) skewX(-12) rotate(${l})">
      <text x="5" y="6" ${k} fill="${c.shadow}" stroke="${c.stroke}" stroke-width="${(a*.26).toFixed(1)}" stroke-linejoin="round" paint-order="stroke fill" opacity="0.94">${y}</text>
      <text x="0" y="0" ${k} fill="url(#${n})" stroke="${c.stroke}" stroke-width="${(a*.22).toFixed(1)}" stroke-linejoin="round" paint-order="stroke fill">${y}</text>
    </g>
  </svg>`,s}function pt(T,e,o={}){let{dur:t=780,scale:a=1}=o,l=ct(e,o);T.appendChild(l);let r=l.animate([{opacity:0,transform:`scale(${.35*a}, ${1.55*a}) translateY(10px)`},{opacity:1,transform:`scale(${1.18*a}, ${.88*a}) translateY(-4px)`,offset:.14},{opacity:1,transform:`scale(${.98*a}, ${1.03*a}) translate(-2px, -2px)`,offset:.28},{opacity:1,transform:`scale(${1.02*a}, ${.99*a}) translate(2px, -4px)`,offset:.48},{opacity:1,transform:`scale(${1*a}) translateY(-6px)`,offset:.72},{opacity:0,transform:`scale(${1.12*a}, ${.86*a}) translateY(-16px)`}],{duration:t,easing:"cubic-bezier(0.16, 1, 0.3, 1)",fill:"forwards"});return r.onfinish=()=>l.remove(),l}function ft(T,e,o={}){let{tremble:t=2.2,scale:a=1}=o,l=ct(e,{zIndex:14,...o});T.appendChild(l),l.animate([{opacity:0,transform:`scale(${.4*a}, ${1.5*a}) translateY(12px)`},{opacity:1,transform:`scale(${1.15*a}, ${.92*a}) translateY(-3px)`,offset:.55},{opacity:1,transform:`scale(${a}) translateY(0)`}],{duration:240,easing:"cubic-bezier(0.16, 1, 0.3, 1)",fill:"forwards"});let r=l.animate([{transform:`scale(${a}) translate(${-t}px, ${-t*.6}px)`},{transform:`scale(${a*1.04}) translate(${t}px, ${t*.5}px)`},{transform:`scale(${a*.99}) translate(${-t*.6}px, ${t*.7}px)`},{transform:`scale(${a*1.03}) translate(${t*.8}px, ${-t*.5}px)`}],{duration:190,iterations:1/0,delay:230,easing:"steps(2)"});return{el:l,remove(){r.cancel(),l.remove()}}}var Ft={lv1:"sounds/lv1-ignite.wav",lv2:"sounds/lv2-overclock.wav",lv3:"sounds/lv3-max.wav",lv3Alt:"sounds/lv3-max-alt.wav",aura:"sounds/aura-storm.wav",bolt1:"sounds/bolt-1.wav",bolt2:"sounds/bolt-2.wav",bolt3:"sounds/bolt-3.wav",flash:"sounds/flash-step.wav",beamDeadlock:"sounds/beam-deadlock.wav",beamSweep:"sounds/beam-sweep.wav",beamPush:"sounds/beam-push.wav",beamBreak:"sounds/beam-break.wav",beamBreakAlt:"sounds/beam-break-alt.wav",sealAwake:"sounds/seal-awake.wav",sealImplode:"sounds/seal-implode.wav",sealDetonate:"sounds/seal-detonate.wav",sealEmbers:"sounds/seal-embers.wav",toggleFlashStep:"sounds/toggle-flashstep.wav",toggleBoom:"sounds/toggle-boom.wav",toggleLock:"sounds/toggle-lock.wav",toggleOff:"sounds/toggle-off.wav",parryClang:"sounds/parry-clang.wav",parryCrush:"sounds/parry-crush.wav",parryChain:"sounds/parry-chain.wav",dropHover:"sounds/drop-hover.wav",dropImpact:"sounds/drop-impact.wav",dropVerify:"sounds/drop-verify.wav"},Ve=class{constructor(){this.ctx=null,this.muted=!1,this.noiseBuf=null,this.onEvent=null,this.buffers=new Map,this._loading=!1,this._boltIdx=0}_emit(e,...o){this.onEvent&&this.onEvent(e,...o)}_loadSamples(e){if(!(this._loading||!e||typeof fetch!="function")){this._loading=!0;for(let[o,t]of Object.entries(Ft))fetch(new URL(t.replace(/^sounds\//,""),this.base||new URL("sounds/",document.baseURI))).then(a=>a.ok?a.arrayBuffer():null).then(a=>a?e.decodeAudioData(a):null).then(a=>{a&&this.buffers.set(o,a)}).catch(()=>{})}}_playSample(e,{vol:o=.72,rate:t=1}={}){let a=this.ensure();if(!a)return!1;let l=this.buffers.get(e);if(!l)return!1;let r=a.createBufferSource();r.buffer=l,r.playbackRate.value=t;let c=a.createGain();return c.gain.value=o,r.connect(c).connect(a.destination),r.start(a.currentTime),!0}ensure(){if(this.muted)return null;if(!this.ctx){let e=window.AudioContext||window.webkitAudioContext;if(!e)return null;this.ctx=new e,this._loadSamples(this.ctx)}if(this.ctx.state==="suspended"&&this.ctx.resume().catch(()=>{}),!this.noiseBuf&&this.ctx){let e=this.ctx.sampleRate,o=this.ctx.createBuffer(1,e*1.2,e),t=o.getChannelData(0);for(let a=0;a<t.length;a++)t[a]=Math.random()*2-1;this.noiseBuf=o}return this.ctx}unleash(){if(this._emit("unleash"),this._playSample("lv3Alt",{vol:.72,rate:1.04}))return;let e=this.ensure();if(!e)return;let o=e.currentTime,t=e.createOscillator(),a=e.createGain();t.type="sawtooth",t.frequency.setValueAtTime(175,o),t.frequency.exponentialRampToValueAtTime(34,o+.34),a.gain.setValueAtTime(.28,o),a.gain.exponentialRampToValueAtTime(.001,o+.38);let l=e.createBiquadFilter();l.type="lowpass",l.frequency.setValueAtTime(420,o),t.connect(l).connect(a).connect(e.destination),t.start(o),t.stop(o+.4);let r=e.createBufferSource();r.buffer=this.noiseBuf;let c=e.createBiquadFilter();c.type="bandpass",c.frequency.setValueAtTime(1800,o),c.frequency.exponentialRampToValueAtTime(280,o+.25);let n=e.createGain();n.gain.setValueAtTime(.24,o),n.gain.exponentialRampToValueAtTime(.001,o+.28),r.connect(c).connect(n).connect(e.destination),r.start(o),r.stop(o+.3)}crackle(e=1){this._emit("crackle",e);let o=["bolt1","bolt2","bolt3"],t=o[this._boltIdx++%o.length];if(this._playSample(t,{vol:.36,rate:.94+Math.random()*.14*e}))return;let a=this.ensure();if(!a)return;let l=a.currentTime,r=a.createBufferSource();r.buffer=this.noiseBuf;let c=a.createBiquadFilter();c.type="bandpass",c.frequency.setValueAtTime(2400*e,l),c.Q.value=3.2;let n=a.createGain();n.gain.setValueAtTime(.08,l),n.gain.exponentialRampToValueAtTime(.001,l+.065),r.connect(c).connect(n).connect(a.destination),r.start(l),r.stop(l+.07)}beamSweep(e=1){this._emit("beamSweep",e),!this._playSample("beamSweep",{vol:.44,rate:.92+e*.16})&&this.crackle(e)}beamPush(){this._emit("beamPush"),!this._playSample("beamPush",{vol:.78})&&this.levelUp(2)}beamBreak(){this._emit("beamBreak"),!this._playSample("beamBreak",{vol:.92})&&this.levelUp(3)}sealAwake(){this._emit("sealAwake"),!this._playSample("sealAwake",{vol:.72})&&this.levelUp(1)}sealImplode(){this._emit("sealImplode"),!this._playSample("sealImplode",{vol:.78})&&this.sealPulse(.75)}sealDetonate(){this._emit("sealDetonate"),!this._playSample("sealDetonate",{vol:.94})&&this.unleash()}toggleFlashStep(){this._emit("toggleFlashStep"),!this._playSample("toggleFlashStep",{vol:.78})&&this.flashStep(!0)}toggleBoom(){this._emit("toggleBoom"),!this._playSample("toggleBoom",{vol:.88})&&this.levelUp(2)}toggleOff(){this._emit("toggleOff"),!this._playSample("toggleOff",{vol:.72})&&this.flashStep(!1)}parryClang(){this._emit("parryClang"),!this._playSample("parryClang",{vol:.84})&&this.crackle(1.5)}parryCrush(){this._emit("parryCrush"),!this._playSample("parryCrush",{vol:.9})&&this.shatter()}parryChain(){this._emit("parryChain"),!this._playSample("parryChain",{vol:.94})&&this.levelUp(3)}dropHover(){this._emit("dropHover"),!this._playSample("dropHover",{vol:.78})&&this.sealImplode()}dropImpact(){this._emit("dropImpact"),!this._playSample("dropImpact",{vol:.95})&&this.unleash()}dropVerify(){this._emit("dropVerify"),!this._playSample("dropVerify",{vol:.86})&&this.parryClang()}levelUp(e){if(this._emit("levelUp",e),e===1&&this._playSample("lv1",{vol:.72})||e===2&&this._playSample("lv2",{vol:.8})||e===3&&this._playSample("lv3",{vol:.9}))return;let o=this.ensure();if(!o)return;let t=o.currentTime;(e===1?[523.25,659.25]:e===2?[659.25,880]:[587.33,880,1174.66,1760]).forEach((l,r)=>{let c=o.createOscillator(),n=o.createGain();c.type=e===3?"triangle":"sine",c.frequency.setValueAtTime(l,t+r*.035),e===3&&c.frequency.exponentialRampToValueAtTime(l*1.015,t+.45),n.gain.setValueAtTime(e===3?.12:.09,t+r*.035),n.gain.exponentialRampToValueAtTime(.001,t+(e===3?.55:.22)+r*.035),c.connect(n).connect(o.destination),c.start(t+r*.035),c.stop(t+.65)}),e===3&&this.unleash()}shatter(){let e=this.ensure();if(!e)return;let o=e.currentTime;[1920,2640,3380,4120].forEach((t,a)=>{let l=e.createOscillator(),r=e.createGain();l.type="sine",l.frequency.setValueAtTime(t,o+a*.018),l.frequency.exponentialRampToValueAtTime(t*.72,o+.18+a*.018),r.gain.setValueAtTime(.07,o+a*.018),r.gain.exponentialRampToValueAtTime(.001,o+.2+a*.018),l.connect(r).connect(e.destination),l.start(o+a*.018),l.stop(o+.24)}),this.slash(1.15)}puff(){let e=this.ensure();if(!e)return;let o=e.currentTime,t=e.createBufferSource();t.buffer=this.noiseBuf;let a=e.createBiquadFilter();a.type="lowpass",a.frequency.setValueAtTime(900,o),a.frequency.exponentialRampToValueAtTime(220,o+.22);let l=e.createGain();l.gain.setValueAtTime(.11,o),l.gain.exponentialRampToValueAtTime(.001,o+.24),t.connect(a).connect(l).connect(e.destination),t.start(o),t.stop(o+.25)}flashStep(e){if(this._emit("flashStep",e),this._playSample("flash",{vol:.72,rate:e?1.04:.92}))return;let o=this.ensure();if(!o)return;let t=o.currentTime,a=o.createOscillator(),l=o.createGain();a.type="sine",a.frequency.setValueAtTime(e?540:1280,t),a.frequency.exponentialRampToValueAtTime(e?1960:420,t+.085),l.gain.setValueAtTime(.13,t),l.gain.exponentialRampToValueAtTime(.001,t+.11),a.connect(l).connect(o.destination),a.start(t),a.stop(t+.12),this.crackle(1.4)}slash(e=1){let o=this.ensure();if(!o)return;let t=o.currentTime,a=o.createBufferSource();a.buffer=this.noiseBuf;let l=o.createBiquadFilter();l.type="bandpass",l.Q.value=2.4,l.frequency.setValueAtTime(3600*e,t),l.frequency.exponentialRampToValueAtTime(620*e,t+.14);let r=o.createGain();r.gain.setValueAtTime(.16,t),r.gain.exponentialRampToValueAtTime(.001,t+.16),a.connect(l).connect(r).connect(o.destination),a.start(t),a.stop(t+.18)}homing(){let e=this.ensure();if(!e)return;let o=e.currentTime,t=e.createOscillator(),a=e.createGain();t.type="triangle",t.frequency.setValueAtTime(920,o),t.frequency.exponentialRampToValueAtTime(1640,o+.24),a.gain.setValueAtTime(.08,o),a.gain.exponentialRampToValueAtTime(.001,o+.27),t.connect(a).connect(e.destination),t.start(o),t.stop(o+.28)}jab(){let e=this.ensure();if(!e)return;let o=e.currentTime,t=e.createOscillator(),a=e.createGain();t.type="triangle",t.frequency.setValueAtTime(480+Math.random()*240,o),t.frequency.exponentialRampToValueAtTime(160,o+.04),a.gain.setValueAtTime(.06,o),a.gain.exponentialRampToValueAtTime(.001,o+.045),t.connect(a).connect(e.destination),t.start(o),t.stop(o+.05)}sealPulse(e){let o=this.ensure();if(!o)return;let t=o.currentTime,a=o.createOscillator(),l=o.createGain();a.type="sine";let r=220+e*540;a.frequency.setValueAtTime(r,t),a.frequency.exponentialRampToValueAtTime(r*1.18,t+.09),l.gain.setValueAtTime(.06+e*.05,t),l.gain.exponentialRampToValueAtTime(.001,t+.11),a.connect(l).connect(o.destination),a.start(t),a.stop(t+.12)}cutIn(){let e=this.ensure();if(!e)return;let o=e.currentTime;[440,659.25,1108.73,1760].forEach((t,a)=>{let l=e.createOscillator(),r=e.createGain();l.type="sawtooth";let c=e.createBiquadFilter();c.type="lowpass",c.frequency.value=2600,l.frequency.setValueAtTime(t,o+a*.015),r.gain.setValueAtTime(.055,o+a*.015),r.gain.exponentialRampToValueAtTime(.001,o+.34),l.connect(c).connect(r).connect(e.destination),l.start(o+a*.015),l.stop(o+.36)})}elementShift(e="arcane"){this._emit("elementShift",e);let o=this.ensure();if(!o)return;let t=o.currentTime;if(e==="thunder"){let r=o.createOscillator(),c=o.createGain();r.type="sawtooth";let n=o.createBiquadFilter();n.type="bandpass",n.Q.value=3.2,n.frequency.setValueAtTime(2800,t),n.frequency.exponentialRampToValueAtTime(720,t+.14),r.frequency.setValueAtTime(2180,t),r.frequency.exponentialRampToValueAtTime(340,t+.09),r.frequency.exponentialRampToValueAtTime(1640,t+.22),c.gain.setValueAtTime(.14,t),c.gain.exponentialRampToValueAtTime(.001,t+.26),r.connect(n).connect(c).connect(o.destination),r.start(t),r.stop(t+.28),this.crackle(1.65),setTimeout(()=>this.crackle(1.25),70);return}if(e==="solar"){let r=o.createBufferSource();r.buffer=this.noiseBuf;let c=o.createBiquadFilter();c.type="bandpass",c.Q.value=1.6,c.frequency.setValueAtTime(340,t),c.frequency.exponentialRampToValueAtTime(2150,t+.14),c.frequency.exponentialRampToValueAtTime(520,t+.42);let n=o.createGain();n.gain.setValueAtTime(.001,t),n.gain.linearRampToValueAtTime(.22,t+.07),n.gain.exponentialRampToValueAtTime(.001,t+.44),r.connect(c).connect(n).connect(o.destination),r.start(t),r.stop(t+.46);let i=o.createOscillator(),b=o.createGain();i.type="sine",i.frequency.setValueAtTime(132,t),i.frequency.exponentialRampToValueAtTime(42,t+.3),b.gain.setValueAtTime(.26,t),b.gain.exponentialRampToValueAtTime(.001,t+.34),i.connect(b).connect(o.destination),i.start(t),i.stop(t+.36);return}[587.33,880,1318.51,1760].forEach((r,c)=>{let n=o.createOscillator(),i=o.createGain();n.type=c%2===0?"sine":"triangle",n.frequency.setValueAtTime(r*.996,t+c*.022),n.frequency.exponentialRampToValueAtTime(r*1.012,t+.36),i.gain.setValueAtTime(.001,t+c*.022),i.gain.linearRampToValueAtTime(.068-c*.01,t+c*.022+.035),i.gain.exponentialRampToValueAtTime(.001,t+.44),n.connect(i).connect(o.destination),n.start(t+c*.022),n.stop(t+.46)});let a=o.createOscillator(),l=o.createGain();a.type="sine",a.frequency.setValueAtTime(155,t),a.frequency.exponentialRampToValueAtTime(56,t+.32),l.gain.setValueAtTime(.18,t),l.gain.exponentialRampToValueAtTime(.001,t+.36),a.connect(l).connect(o.destination),a.start(t),a.stop(t+.38)}comboTick(e=1){let o=this.ensure();if(!o)return;let t=o.currentTime,a=[0,2,4,7,9,12,14,16,19,21,24],l=a[Math.min(a.length-1,Math.max(0,(e-1)%a.length))],r=e>11?1.25:1,c=440*Math.pow(2,l/12)*r,n=o.createOscillator(),i=o.createGain();if(n.type="triangle",n.frequency.setValueAtTime(c,t),n.frequency.exponentialRampToValueAtTime(c*1.12,t+.055),i.gain.setValueAtTime(.075,t),i.gain.exponentialRampToValueAtTime(.001,t+.085),n.connect(i).connect(o.destination),n.start(t),n.stop(t+.095),e>0&&e%5===0){let b=o.createOscillator(),g=o.createGain();b.type="sine",b.frequency.setValueAtTime(c*2,t),g.gain.setValueAtTime(.055,t),g.gain.exponentialRampToValueAtTime(.001,t+.16),b.connect(g).connect(o.destination),b.start(t),b.stop(t+.18)}}},oe=new Ve;var qe=`/* Aura Clash UI: the stylesheet every control's shadow root adopts.
   Made once from the original showcase page. .ac-body stands in for the page's <body>, so
   ".ac-body.dark" is Midnight theme and ".ac-body[data-el=thunder]" is the Thunder element. */
:host { display: block; position: relative; }
:host([hidden]) { display: none; }
.ac-body {
  font: 15px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans JP", sans-serif;
  color: var(--ink);
  -webkit-font-smoothing: antialiased;
}
.ac-body *, .ac-body *::before, .ac-body *::after { box-sizing: border-box; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.ac-body {
    --bg: #f6f1e7;
    --bg-grid: rgba(23, 18, 31, 0.035);
    --surface: #ffffff;
    --surface-sub: #efe8da;
    --ink: #17121f;
    --muted: #686074;
    --line: rgba(23, 18, 31, 0.14);
    --crimson: #e8194a;
    --gold: #ffbe2e;
    --gold-hi: #ffe98a;
    --cyan: #1fc8f0;
    --violet: #7b4dff;
    --emerald: #14d898;
    --pill-bg: #171c36;
    --shadow-ink: #17121f;
  }

  .ac-body.dark {
    --bg: #0b0d17;
    --bg-grid: rgba(145, 165, 255, 0.04);
    --surface: #15192b;
    --surface-sub: #101322;
    --ink: #f4f2fc;
    --muted: #9894b2;
    --line: rgba(255, 255, 255, 0.12);
    --pill-bg: #0d1020;
    --shadow-ink: #05060c;
  }

  * { box-sizing: border-box; }

  /* Header */

  /* Main showcase grid */

  .cell {
    position: relative;
    padding: 18px 0 16px;
    min-height: 340px;
    display: flex;
    flex-direction: column;
  }
  .cell.hot { z-index: 6; }
  .cell-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
  }
  .cell h2 {
    margin: 0;
    font-size: 14px;
    font-weight: 800;
    color: var(--ink);
  }
  .cell .move-tag {
    font-size: 11.5px;
    font-weight: 700;
    color: var(--muted);
    letter-spacing: 0.02em;
  }
  .stage {
    position: relative;
    flex: 1;
    display: grid;
    place-items: center;
    min-height: 245px;
  }
  .line {
    margin: 4px 0 0;
    min-height: 2.85em;
    line-height: 1.4;
    font-size: 13.5px;
    color: var(--muted);
    text-align: center;
  }

  /* =====================================================================
     01 \xB7 PRIMARY BUTTON (UNLEASH \u2014 FINISHING IMPACT FLASH)
     ===================================================================== */
  .unleash {
    position: relative;
    z-index: 3;
    font: inherit;
    font-size: 22px;
    font-weight: 900;
    font-style: italic;
    letter-spacing: 0.03em;
    color: #fff;
    background: linear-gradient(180deg, #ff335f 0%, #e5134d 58%, #bd0b3d 100%);
    border: 3px solid var(--shadow-ink);
    border-radius: 14px;
    padding: 14px 40px;
    box-shadow: 0 6px 0 var(--shadow-ink), inset 0 3px 0 rgba(255, 255, 255, 0.34), inset 0 -5px 0 rgba(0, 0, 0, 0.2);
    cursor: pointer;
    overflow: hidden;
    user-select: none;
    transition: transform 95ms cubic-bezier(.2, 1.6, .4, 1), box-shadow 95ms ease;
  }
  .unleash::after {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(112deg, transparent 20%, rgba(255,255,255,0.45) 48%, transparent 70%);
    transform: translateX(-130%);
    pointer-events: none;
  }
  .unleash.sheen::after {
    animation: btn-sheen 420ms ease-out forwards;
  }
  @keyframes btn-sheen {
    from { transform: translateX(-120%); }
    to   { transform: translateX(130%); }
  }
  .unleash.down {
    transform: translateY(5px) scale(1.06, 0.91);
    box-shadow: 0 1px 0 var(--shadow-ink), inset 0 -4px 0 rgba(0, 0, 0, 0.25);
  }
  .unleash.rebound {
    transform: translateY(-3px) scale(0.97, 1.05);
  }
  .unleash:focus-visible { outline: 3px solid var(--cyan); outline-offset: 5px; }

  /* =====================================================================
     02 \xB7 SLIDER (CONCEPT A \xB7 ESCALATING DUAL ENERGY BEAM CLASH)
     ===================================================================== */
  .clash-wrap {
    position: relative;
    width: min(440px, 88vw);
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .clash {
    position: relative;
    width: 100%;
    height: 196px;
    user-select: none;
  }
  .clash .rail {
    position: absolute;
    left: 16px;
    right: 16px;
    top: 98px;
    height: 28px;
    border: 3px solid var(--shadow-ink);
    border-radius: 999px;
    background: var(--pill-bg);
    box-shadow: 0 4.5px 0 var(--shadow-ink);
    z-index: 3;
    transition: box-shadow 160ms ease, border-color 160ms ease;
  }
  .ac-body.dark .clash .rail {
    border-color: rgba(255, 255, 255, 0.28);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.7);
  }
  .clash.ovp-cyan .rail {
    border-color: #78f2ff;
    box-shadow: 0 0 0 2.5px var(--shadow-ink), 0 4.5px 0 var(--shadow-ink), 0 0 26px rgba(40, 224, 255, 0.72);
    animation: clash-hum 0.10s steps(2) infinite;
  }
  .clash.ovp-red .rail {
    border-color: #ffe588;
    box-shadow: 0 0 0 2.5px var(--shadow-ink), 0 4.5px 0 var(--shadow-ink), 0 0 26px rgba(255, 148, 24, 0.75);
    animation: clash-hum 0.10s steps(2) infinite;
  }
  .clash.brk-cyan .rail {
    border-color: #ffffff;
    box-shadow: 0 0 0 3px var(--shadow-ink), 0 5px 0 var(--shadow-ink), 0 0 38px rgba(56, 228, 255, 0.96), 0 0 72px rgba(255, 200, 46, 0.65);
    animation: clash-hum-max 0.065s steps(2) infinite;
  }
  .clash.brk-red .rail {
    border-color: #ffffff;
    box-shadow: 0 0 0 3px var(--shadow-ink), 0 5px 0 var(--shadow-ink), 0 0 38px rgba(255, 190, 46, 0.96), 0 0 72px rgba(232, 25, 74, 0.75);
    animation: clash-hum-max 0.065s steps(2) infinite;
  }
  @keyframes clash-hum {
    0%   { transform: translate(-0.8px, -0.5px); }
    50%  { transform: translate(0.9px, 0.5px); }
    100% { transform: translate(-0.4px, 0.6px); }
  }
  @keyframes clash-hum-max {
    0%   { transform: translate(-1.9px, -1.1px) scale(1.005, 0.995); }
    50%  { transform: translate(1.9px, 1.1px) scale(0.995, 1.006); }
    100% { transform: translate(-1.0px, 1.2px) scale(1.004, 0.996); }
  }
  .clash .thumb {
    position: absolute;
    top: 89px;
    left: 50%;
    width: 15px;
    height: 46px;
    margin-left: -7.5px;
    border-radius: 8px;
    background: linear-gradient(180deg, #323c6e 0%, #171c36 55%, #0c1022 100%);
    border: 3px solid var(--shadow-ink);
    box-shadow: 0 3px 0 var(--shadow-ink), inset 0 2px 0 rgba(255, 255, 255, 0.28);
    z-index: 6;
    pointer-events: none;
    transition: opacity 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
  }
  .ac-body.dark .clash .thumb {
    border-color: rgba(255, 255, 255, 0.45);
    box-shadow: 0 0 12px rgba(56, 228, 255, 0.45);
  }
  .clash.brk-cyan .thumb,
  .clash.brk-red .thumb {
    opacity: 0;
  }
  .clash .val {
    position: absolute;
    z-index: 16;
    top: 28px;
    font-family: "Noto Sans CJK JP Black", "Noto Sans CJK JP", ui-sans-serif, system-ui, sans-serif;
    font-weight: 900;
    font-style: italic;
    font-size: 16px;
    letter-spacing: 0.02em;
    background: var(--surface);
    color: var(--ink);
    border: 2.5px solid var(--shadow-ink);
    border-radius: 9px;
    padding: 2px 10px;
    transform: translateX(-50%) skewX(-10deg);
    box-shadow: 3px 3px 0 var(--cyan);
    pointer-events: none;
    white-space: nowrap;
    transition: box-shadow 120ms ease, background-color 140ms ease, color 140ms ease, font-size 140ms ease;
  }
  .clash .val.red-lead { box-shadow: 3px 3px 0 var(--crimson); }
  .clash.brk-cyan .val,
  .clash.brk-red .val {
    font-size: 20px;
    background: #17121f;
    color: #fff6b8;
    border-color: #ffffff;
    box-shadow: 3px 3px 0 var(--crimson), 0 0 22px rgba(255, 200, 46, 0.9);
  }
  .clash.brk-cyan .val {
    box-shadow: 3px 3px 0 #24dcff, 0 0 24px rgba(56, 228, 255, 0.95);
  }
  .clash input[type="range"] {
    position: absolute;
    left: 6px;
    right: 6px;
    top: 72px;
    height: 78px;
    width: calc(100% - 12px);
    margin: 0;
    opacity: 0;
    cursor: ew-resize;
    touch-action: pan-y;
    z-index: 14;
  }
  .clash:focus-within .rail { outline: 3px solid var(--cyan); outline-offset: 5px; }
  .clash-chips {
    position: relative;
    display: flex;
    gap: 6px;
    margin-top: 2px;
    z-index: 12;
  }

  /* =====================================================================
     03 \xB7 LOADING BAR (SUPER METER \xB7 LV.0 \u2192 LV.3)
     ===================================================================== */
  .meter-wrap {
    position: relative;
    width: min(440px, 88vw);
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .meter {
    position: relative;
    width: 100%;
    height: 220px;
    cursor: pointer;
    user-select: none;
  }
  .meter:focus-visible { outline: 3px solid var(--cyan); outline-offset: 6px; border-radius: 12px; }
  .meter .lv {
    position: absolute;
    left: 6px;
    top: 74px;
    font-family: "Noto Sans CJK JP Black", "Noto Sans CJK JP", "Noto Sans JP", ui-sans-serif, system-ui, sans-serif;
    font-weight: 900;
    font-style: italic;
    font-size: 21px;
    letter-spacing: 0.03em;
    z-index: 11;
    transform-origin: left center;
    paint-order: stroke fill;
    -webkit-text-stroke: 4px var(--bg);
    transition: transform 140ms cubic-bezier(.2, 1.7, .4, 1), color 140ms;
  }
  .meter.l1 .lv {
    font-size: 22px;
    color: #fff2b2;
    -webkit-text-stroke: 4.5px #17121f;
    text-shadow: 2px 2px 0 #d95d00;
  }
  .meter.l2 .lv {
    font-size: 25px;
    color: #fff2a8;
    -webkit-text-stroke: 5px #17121f;
    text-shadow: 2.5px 2.5px 0 #e8194a, 0 0 16px rgba(255, 165, 24, 0.9);
    animation: lv2-pulse 0.32s ease-in-out infinite alternate;
  }
  @keyframes lv2-pulse {
    from { transform: scale(1.0) rotate(-2deg); }
    to   { transform: scale(1.07) rotate(-4.5deg); }
  }
  .meter.l3 .lv {
    font-size: 28px;
    color: #fff8cc;
    -webkit-text-stroke: 6px #17121f;
    text-shadow: 3px 3px 0 #e8194a, 0 0 24px rgba(255, 200, 60, 1), 0 0 44px rgba(56, 228, 255, 0.8);
    animation: lv3-pulse 0.19s ease-in-out infinite alternate;
  }
  @keyframes lv3-pulse {
    from { transform: scale(1.0) rotate(-3deg); }
    to   { transform: scale(1.13) rotate(-6deg); }
  }
  .meter .lv.pop { transform: scale(1.52) rotate(-8deg); }

  .meter .pill {
    position: absolute;
    left: 0;
    right: 0;
    top: 140px;
    height: 36px;
    border: 3px solid var(--shadow-ink);
    border-radius: 18px;
    background: var(--pill-bg);
    overflow: hidden;
    z-index: 3;
    box-shadow: 0 4.5px 0 var(--shadow-ink);
    transition: box-shadow 180ms ease, right 260ms cubic-bezier(.2, 1.2, .35, 1);
  }
  .meter.has-dragon .pill {
    right: 112px;
  }
  .chip.active {
    border-color: var(--crimson);
    color: var(--crimson);
    background: rgba(232, 25, 74, 0.08);
  }
  .ac-body.dark .chip.active {
    border-color: var(--gold);
    color: var(--gold);
    background: rgba(255, 190, 46, 0.12);
  }
  .ac-body.dark .meter .pill {
    border-color: rgba(255, 255, 255, 0.25);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.65);
  }
  .meter.l2 .pill {
    border-color: #ffe588;
    box-shadow:
      0 0 0 2.5px var(--shadow-ink),
      0 4.5px 0 var(--shadow-ink),
      0 0 24px rgba(255, 148, 24, 0.72),
      0 0 44px rgba(232, 25, 74, 0.38);
    animation: pill-hum-l2 0.11s steps(2) infinite;
  }
  @keyframes pill-hum-l2 {
    0%   { transform: translate(-0.9px, -0.5px); }
    50%  { transform: translate(0.9px, 0.5px); }
    100% { transform: translate(-0.4px, 0.6px); }
  }
  .meter.l3 .pill {
    border-color: #ffffff;
    box-shadow:
      0 0 0 3px var(--shadow-ink),
      0 5px 0 var(--shadow-ink),
      0 0 36px rgba(255, 200, 46, 0.98),
      0 0 68px rgba(232, 25, 74, 0.72),
      0 0 96px rgba(56, 228, 255, 0.45);
    animation: pill-hum 0.065s steps(2) infinite;
  }
  @keyframes pill-hum {
    0%   { transform: translate(-2.0px, -1.2px) scale(1.006, 0.994); }
    50%  { transform: translate(2.0px, 1.1px) scale(0.995, 1.008); }
    100% { transform: translate(-1.1px, 1.4px) scale(1.004, 0.996); }
  }

  .meter .fill {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 0%;
    border-right: 2.5px solid var(--shadow-ink);
    background:
      linear-gradient(108deg, transparent 0 38%, rgba(255, 255, 255, 0.65) 47%, rgba(255, 255, 255, 0) 56%) 0 0 / 160px 100% repeat-x,
      linear-gradient(180deg, #fff09e 0%, #ffc42c 44%, #f2880a 100%);
    box-shadow: inset 0 6px 0 rgba(255, 255, 230, 0.62), inset 0 -5px 0 rgba(205, 74, 0, 0.45);
    animation: meter-sheen 1.1s linear infinite;
  }
  @keyframes meter-sheen {
    from { background-position: 0 0, 0 0; }
    to   { background-position: 160px 0, 0 0; }
  }
  .meter.l2 .fill {
    background:
      linear-gradient(108deg, transparent 0 34%, rgba(255, 255, 255, 0.78) 46%, rgba(255, 255, 255, 0) 58%) 0 0 / 135px 100% repeat-x,
      linear-gradient(180deg, #fff7c2 0%, #ffd23a 42%, #ff7d14 100%);
  }
  .meter.l3 .fill {
    border-right: 0;
    background:
      linear-gradient(108deg, transparent 0 30%, rgba(255, 255, 255, 0.9) 45%, rgba(255, 255, 255, 0) 58%) 0 0 / 110px 100% repeat-x,
      linear-gradient(180deg, #ffffff 0%, #ffef8a 34%, #ffaa1e 76%, #ff4e26 100%);
    animation-duration: 0.65s;
  }
  .meter .seg {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2.5px;
    background: var(--shadow-ink);
    opacity: 0.6;
    z-index: 2;
  }
  .meter .num {
    position: absolute;
    top: 50%;
    transform: translate(-50%, -50%);
    font-size: 13px;
    font-weight: 900;
    font-style: italic;
    color: #eef0ff;
    mix-blend-mode: difference;
    z-index: 3;
    pointer-events: none;
  }
  .meter-chips {
    position: relative;
    display: flex;
    gap: 6px;
    margin-top: 2px;
    z-index: 12;
  }
  .chip {
    font: inherit;
    font-size: 11px;
    font-weight: 800;
    padding: 3px 9px;
    border-radius: 999px;
    border: 2px solid var(--line);
    background: var(--surface);
    color: var(--muted);
    cursor: pointer;
    transition: border-color 140ms, color 140ms, transform 90ms;
  }
  .chip:hover { border-color: var(--ink); color: var(--ink); transform: translateY(-1px); }

  /* =====================================================================
     04 \xB7 CHECKBOXES (CONCEPT F \xB7 PERFECT PARRY / GUARD CRUSH / 3x CHAIN)
     ===================================================================== */
  .parry-wrap {
    position: relative;
    width: min(372px, 86vw);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 34px 18px 18px;
  }
  .parry-list {
    position: relative;
    z-index: 4;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 11px;
  }
  .parry-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 16px 10px 12px;
    border-radius: 14px;
    background: linear-gradient(180deg, #1b243f 0%, #101628 100%);
    border: 2.5px solid #0b0e18;
    box-shadow: 0 4px 0 rgba(14, 10, 24, 0.85), inset 0 1px 0 rgba(160, 210, 255, 0.16);
    color: #eef5ff;
    cursor: pointer;
    user-select: none;
    transition: transform 130ms cubic-bezier(.2, 1.6, .4, 1), border-color 180ms, box-shadow 180ms;
  }
  .ac-body.dark .parry-row {
    background: linear-gradient(180deg, #19213c 0%, #0d1224 100%);
    border-color: rgba(118, 178, 255, 0.28);
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(180, 232, 255, 0.18);
  }
  .parry-row:hover {
    border-color: #38e4ff;
    box-shadow: 0 4px 0 rgba(14, 10, 24, 0.85), 0 0 16px rgba(56, 228, 255, 0.35);
  }
  .parry-row.checked {
    border-color: #38e4ff;
    box-shadow: 0 4px 0 rgba(14, 10, 24, 0.85), 0 0 18px rgba(56, 228, 255, 0.32), inset 0 0 18px rgba(56, 228, 255, 0.12);
  }
  .parry-row.crushed.checked {
    border-color: #ffcf38;
    box-shadow: 0 4px 0 rgba(14, 10, 24, 0.85), 0 0 20px rgba(255, 207, 56, 0.38), inset 0 0 18px rgba(255, 190, 46, 0.14);
  }
  .parry-row.chained {
    border-color: #ffe278;
    box-shadow: 0 4px 0 rgba(14, 10, 24, 0.85), 0 0 24px rgba(56, 228, 255, 0.45), 0 0 12px rgba(255, 207, 56, 0.42);
  }
  .parry-row input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .parry-row .box {
    position: relative;
    z-index: 4;
    width: 30px;
    height: 30px;
    border-radius: 8px;
    border: 2.5px solid rgba(118, 220, 255, 0.62);
    background: #0b1020;
    box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.7);
    flex: none;
    transition: transform 130ms cubic-bezier(.2, 1.7, .4, 1), border-color 160ms, background-color 160ms, box-shadow 160ms;
  }
  .parry-row .box.on {
    background: #102438;
    border-color: #58ecff;
    box-shadow: 0 0 14px rgba(56, 228, 255, 0.65), inset 0 0 10px rgba(56, 228, 255, 0.25);
  }
  .parry-row.crushed .box.on {
    background: #221c14;
    border-color: #ffcf38;
    box-shadow: 0 0 16px rgba(255, 207, 56, 0.72), inset 0 0 10px rgba(255, 207, 56, 0.28);
  }
  .parry-row .box.punch { transform: scale(1.28) rotate(-5deg); }
  .parry-row input:focus-visible + .box { outline: 3px solid var(--cyan); outline-offset: 4px; }
  .parry-row .box svg {
    position: absolute;
    left: -7px;
    top: -12px;
    width: 44px;
    height: 44px;
    overflow: visible;
    pointer-events: none;
    filter: drop-shadow(0 0 6px rgba(56, 232, 255, 0.75));
  }
  .parry-row.crushed .box svg {
    left: -9px;
    top: -16px;
    width: 52px;
    height: 52px;
    filter: drop-shadow(0 0 8px rgba(255, 207, 56, 0.85)) drop-shadow(0 0 14px rgba(232, 25, 74, 0.55));
  }
  .parry-row .box path {
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 76;
    stroke-dashoffset: 76;
  }
  .parry-row .box .ink  { stroke: #0d0a16; stroke-width: 9.2; }
  .parry-row .box .hot  { stroke: #24dcff; stroke-width: 5.8; }
  .parry-row .box .core { stroke: #f2ffff; stroke-width: 2.2; }
  .parry-row.crushed .box .hot  { stroke: #ffbe2e; stroke-width: 6.4; }
  .parry-row.crushed .box .core { stroke: #fffde6; stroke-width: 2.6; }
  .parry-row .word {
    position: relative;
    z-index: 3;
    font-size: 16.5px;
    font-weight: 800;
    letter-spacing: -0.005em;
    color: #f3f7ff;
    white-space: nowrap;
  }
  .parry-row.checked .word {
    color: #ffffff;
    text-shadow: 0 0 10px rgba(88, 236, 255, 0.35);
  }
  .parry-tag {
    margin-left: auto;
    font-size: 10px;
    font-weight: 900;
    letter-spacing: 0.11em;
    text-transform: uppercase;
    padding: 3px 8px;
    border-radius: 999px;
    opacity: 0;
    transform: scale(0.75) translateX(6px);
    transition: opacity 140ms ease, transform 180ms cubic-bezier(.2, 1.8, .4, 1);
    pointer-events: none;
    white-space: nowrap;
  }
  .parry-tag.show { opacity: 1; transform: scale(1) translateX(0); }
  .parry-tag.t-parry {
    background: linear-gradient(135deg, #18d4ff, #2660ff);
    color: #ffffff;
    border: 1.5px solid #0b0e18;
    box-shadow: 0 0 12px rgba(36, 220, 255, 0.65);
  }
  .parry-tag.t-crush {
    background: linear-gradient(135deg, #ffbe2e, #e8194a);
    color: #ffffff;
    border: 1.5px solid #0b0e18;
    box-shadow: 0 0 14px rgba(255, 160, 32, 0.7);
  }
  .parry-tag.t-chain {
    background: linear-gradient(135deg, #ffe268, #24dcff);
    color: #0b0e18;
    border: 1.5px solid #0b0e18;
    box-shadow: 0 0 16px rgba(255, 224, 104, 0.78);
  }
  .all-clear-pill {
    position: absolute;
    top: -6px;
    right: 12px;
    z-index: 14;
    padding: 5px 13px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 900;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    background: linear-gradient(135deg, #fff4a8 0%, #ffbe2e 48%, #24dcff 100%);
    color: #0d0c18;
    border: 2.5px solid #0e0b18;
    box-shadow: 0 4px 18px rgba(255, 196, 46, 0.62), 0 0 18px rgba(36, 220, 255, 0.55);
    opacity: 0;
    transform: scale(0.6) rotate(-4deg);
    pointer-events: none;
    transition: opacity 180ms ease, transform 240ms cubic-bezier(.2, 1.85, .4, 1);
  }
  .all-clear-pill.show { opacity: 1; transform: scale(1) rotate(-3deg); }
  .parry-chips {
    position: relative;
    z-index: 8;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin-top: 16px;
  }

  /* =====================================================================
     05 \xB7 TOGGLE SWITCH (CONCEPT E \xB7 FLASH-STEP & SONIC BOOM)
     ===================================================================== */
  .tp-wrap {
    position: relative;
    width: min(360px, 86vw);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 36px 24px 16px;
  }
  .tp-row {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 28px 54px;
  }
  .tp-cap {
    position: relative;
    z-index: 5;
    font-size: 12px;
    font-weight: 900;
    letter-spacing: 0.20em;
    text-transform: uppercase;
    color: var(--ink);
    opacity: 0.72;
    transition: color 180ms, opacity 180ms, text-shadow 180ms;
  }
  .ac-body.dark .tp-cap { color: #b8c6ea; }
  .tp-row.on .tp-cap {
    opacity: 0;
  }
  .tp-row.dashing .tp-cap {
    opacity: 0.85;
    transform: translateY(0);
    color: #1698d8;
  }
  .ac-body.dark .tp-row.dashing .tp-cap {
    color: #66f0ff;
    text-shadow: 0 0 12px rgba(56, 232, 255, 0.65);
  }
  .tp {
    position: relative;
    z-index: 4;
    width: 148px;
    height: 68px;
    border-radius: 999px;
    border: 2.5px solid #161d36;
    background: linear-gradient(180deg, #19213c 0%, #0d1224 100%);
    box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.72), inset 0 -1.5px 0 rgba(130, 185, 255, 0.16);
    cursor: pointer;
    padding: 0;
    transition: background 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
  }
  .ac-body.dark .tp {
    border-color: rgba(140, 198, 255, 0.34);
    box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.85), inset 0 -1px 0 rgba(160, 220, 255, 0.22);
  }
  .tp[aria-checked="true"]:not(.dashing) {
    background: linear-gradient(100deg, #0ea5e9 0%, #2a48d8 48%, #7b35ff 100%);
    border-color: #54ecff;
    box-shadow:
      0 0 24px rgba(36, 220, 255, 0.65),
      0 0 44px rgba(126, 58, 255, 0.45),
      inset 0 2px 10px rgba(205, 250, 255, 0.48);
  }
  .tp:focus-visible { outline: 3px solid var(--cyan); outline-offset: 6px; }
  .tp-on-txt {
    position: absolute;
    left: 22px;
    top: 50%;
    transform: translateY(-50%) scale(0.8);
    font-size: 20px;
    font-weight: 900;
    letter-spacing: 0.08em;
    color: #ffffff;
    text-shadow: 0 0 12px rgba(255, 255, 255, 0.85), 0 0 22px rgba(56, 232, 255, 0.9);
    opacity: 0;
    pointer-events: none;
    transition: opacity 140ms ease, transform 200ms cubic-bezier(.2, 1.7, .4, 1);
  }
  .tp[aria-checked="true"]:not(.dashing) .tp-on-txt { opacity: 1; transform: translateY(-50%) scale(1); }
  .tp .k,
  .tp .ghost {
    position: absolute;
    top: 6px;
    width: 51px;
    height: 51px;
    border-radius: 50%;
    pointer-events: none;
  }
  .tp .k {
    left: 7px;
    z-index: 4;
    border: 2.5px solid #16182c;
    background: radial-gradient(circle at 38% 34%, #ffffff 0%, #f0f9ff 62%, #bfeaff 100%);
    box-shadow: 0 0 14px rgba(200, 245, 255, 0.7);
  }
  .tp[aria-checked="true"] .k {
    left: 84px;
    border-color: #e8fcff;
    box-shadow: 0 0 22px #ffffff, 0 0 36px rgba(56, 232, 255, 0.98);
  }
  .tp .ghost {
    display: none;
    z-index: 2;
    background: rgba(56, 232, 255, 0.55);
    border: 2.5px solid rgba(56, 232, 255, 0.85);
  }
  .tp-chips {
    position: relative;
    z-index: 8;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin-top: 12px;
  }

  /* =====================================================================
     06 \xB7 TABS (TAG-IN ENERGY SLASH + STANCE KI AURA)
     ===================================================================== */
  .tabs-wrap {
    position: relative;
    padding: 46px 20px 12px;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .tabs {
    position: relative;
    z-index: 3;
    display: flex;
    border-bottom: 3px solid var(--shadow-ink);
  }
  .ac-body.dark .tabs { border-bottom-color: rgba(255, 255, 255, 0.28); }
  .tabs button {
    position: relative;
    z-index: 2;
    font: inherit;
    font-weight: 900;
    font-size: 16px;
    padding: 10px 22px;
    min-width: 108px;
    background: var(--surface);
    color: var(--muted);
    border: 3px solid var(--shadow-ink);
    border-bottom: 0;
    margin-right: -3px;
    border-radius: 11px 11px 0 0;
    cursor: pointer;
    transition: transform 150ms cubic-bezier(.2, 1.6, .4, 1), background-color 140ms, color 140ms;
  }
  .ac-body.dark .tabs button { border-color: rgba(255, 255, 255, 0.25); }
  .tabs button[aria-selected="true"] {
    z-index: 4;
    color: var(--ink);
    background: #fff8df;
    transform: translateY(-5px);
    box-shadow: inset 0 -4px 0 var(--gold);
  }
  .ac-body.dark .tabs button[aria-selected="true"] {
    background: #222842;
    color: #fff;
  }
  .tabs button[data-stance="volt"][aria-selected="true"] {
    box-shadow: inset 0 -4px 0 var(--cyan);
  }
  .tabs button[data-stance="void"][aria-selected="true"] {
    box-shadow: inset 0 -4px 0 var(--violet);
  }
  .tabs button:focus-visible { outline: 3px solid var(--cyan); outline-offset: 2px; }
  .tabpanel {
    margin-top: 14px;
    font-weight: 800;
    font-size: 14.5px;
    text-align: center;
    min-height: 1.4em;
  }

  /* =====================================================================
     07 \xB7 TEXT INPUT (KI AURA POWER CHARGE + LEVITATING PEBBLES)
     ===================================================================== */
  .ki {
    position: relative;
    width: min(350px, 84vw);
    padding: 44px 18px 22px;
  }
  .ki input {
    position: relative;
    z-index: 4;
    width: 100%;
    font: inherit;
    font-size: 17px;
    font-weight: 700;
    padding: 13px 16px;
    border: 3px solid var(--shadow-ink);
    border-radius: 12px;
    background: var(--surface);
    color: var(--ink);
    box-shadow: 0 4.5px 0 var(--shadow-ink);
    caret-color: var(--crimson);
    transition: border-color 160ms, box-shadow 160ms;
  }
  .ac-body.dark .ki input { border-color: rgba(255, 255, 255, 0.28); }
  .ki input:focus {
    outline: none;
    border-color: #d97800;
    box-shadow: 0 4.5px 0 var(--shadow-ink), 0 0 18px rgba(255, 190, 46, 0.42);
  }
  .ac-body.dark .ki input:focus {
    border-color: var(--gold);
    box-shadow: 0 0 22px rgba(255, 190, 46, 0.55);
  }
  .ki input::placeholder { color: var(--muted); opacity: 0.72; }

  /* =====================================================================
     08 \xB7 RADIO GROUP (HOMING KI-BOLT LOCK-ON)
     ===================================================================== */
  .radio-wrap {
    position: relative;
    width: min(320px, 84vw);
    padding: 20px 10px 20px 88px;
  }
  .radio {
    position: relative;
    z-index: 3;
    border: 0;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 15px;
  }
  .radio label {
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: 20px;
    font-weight: 900;
    cursor: pointer;
    user-select: none;
  }
  .radio input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .radio .dot {
    position: relative;
    z-index: 3;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: 3px solid var(--shadow-ink);
    background: var(--surface);
    box-shadow: 2.5px 2.5px 0 var(--shadow-ink);
    flex: none;
    transition: transform 140ms cubic-bezier(.2, 1.7, .4, 1);
  }
  .ac-body.dark .radio .dot { border-color: rgba(255, 255, 255, 0.34); }
  .radio .dot::after {
    content: "";
    position: absolute;
    inset: 4.5px;
    border-radius: 50%;
    background: var(--crimson);
    transform: scale(0);
    transition: transform 180ms cubic-bezier(.2, 1.8, .4, 1);
  }
  .radio label[data-el="Volt"] .dot::after { background: #1e7eff; }
  .radio label[data-el="Gale"] .dot::after { background: #12c48c; }
  .radio label.lit .dot::after { transform: scale(1); }
  .radio label.hit .dot { transform: scale(1.24); }
  .radio input:focus-visible + .dot { outline: 3px solid var(--cyan); outline-offset: 4px; }

  /* =====================================================================
     09 \xB7 HOLD TO CONFIRM (CONCEPT B \xB7 SELF-CONTAINED SINGULARITY HOLD)
     ===================================================================== */
  .seal-wrap {
    position: relative;
    width: min(440px, 88vw);
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .seal {
    position: relative;
    width: 100%;
    height: 316px;
    display: flex;
    align-items: center;
    justify-content: center;
    touch-action: none;
    user-select: none;
  }
  .seal-btn {
    position: relative;
    z-index: 5;
    width: 230px;
    height: 56px;
    border-radius: 999px;
    border: 3px solid var(--shadow-ink);
    background: linear-gradient(180deg, #2d3766 0%, #171c36 52%, #0c1022 100%);
    color: #ffffff;
    box-shadow:
      0 5px 0 var(--shadow-ink),
      inset 0 2px 0 rgba(210, 228, 255, 0.25),
      inset 0 -4px 8px rgba(0, 0, 0, 0.55);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin-top: -16px;
    overflow: hidden;
    transition: transform 110ms ease, box-shadow 160ms ease, border-color 160ms ease;
    -webkit-tap-highlight-color: transparent;
  }
  .ac-body.dark .seal-btn {
    border-color: rgba(185, 200, 255, 0.42);
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.78), inset 0 2px 0 rgba(210, 228, 255, 0.24);
  }
  .seal-btn:focus-visible { outline: 3px solid var(--cyan); outline-offset: 6px; }
  .seal-btn .seal-fill {
    position: absolute;
    inset: 0;
    width: 0%;
    background: linear-gradient(90deg, rgba(255, 190, 46, 0.24) 0%, rgba(168, 85, 247, 0.36) 58%, rgba(56, 228, 255, 0.56) 94%, rgba(255, 255, 255, 0.85) 100%);
    box-shadow: 0 0 14px rgba(100, 232, 255, 0.55);
    pointer-events: none;
    z-index: 0;
    transition: opacity 260ms ease;
  }
  .seal-btn.done .seal-fill { opacity: 0; }
  .seal-btn .en {
    position: relative;
    z-index: 2;
    font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
    font-size: 16px;
    font-weight: 900;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    text-shadow: 0 2px 0 #090a16;
    white-space: nowrap;
  }
  .seal-btn.charging {
    border-color: #ffcf48;
    box-shadow: 0 3px 0 var(--shadow-ink), 0 0 22px rgba(255, 180, 46, 0.65);
  }
  .seal-btn.imploding {
    border-color: #78f2ff;
    box-shadow:
      0 0 0 2.5px var(--shadow-ink),
      0 3px 0 var(--shadow-ink),
      0 0 28px rgba(155, 86, 255, 0.85),
      0 0 48px rgba(56, 228, 255, 0.55);
  }
  .seal-btn.done {
    background: linear-gradient(180deg, #283058 0%, #151932 55%, #0c1022 100%);
    border-color: #58ecff;
    transform: translateY(-5px);
    box-shadow:
      0 5px 0 var(--shadow-ink),
      0 0 22px rgba(56, 228, 255, 0.45),
      inset 0 2px 0 rgba(160, 245, 255, 0.32);
  }
  .seal-btn.done .en {
    color: #d6fbff;
    text-shadow: 0 0 12px rgba(56, 228, 255, 0.65);
  }
  .seal-chips {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin-top: -10px;
    z-index: 12;
  }

  /* =====================================================================
     10 \xB7 NOTIFICATION (SUPER CUT-IN & KATANA BISECT DISMISS)
     ===================================================================== */
  .nm-outer {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: min(440px, 88vw);
  }
  .nm {
    position: relative;
    width: 100%;
    height: 268px;
    border: 3px solid var(--shadow-ink);
    border-radius: 18px;
    background: var(--surface-sub);
    overflow: hidden;
    box-shadow: inset 0 2px 10px rgba(0,0,0,0.06);
  }
  .ac-body.dark .nm {
    border-color: rgba(255, 255, 255, 0.22);
    background: #0f1221;
  }
  .nm .dim {
    position: absolute;
    inset: 0;
    background: #0c0f22;
    opacity: 0;
    pointer-events: none;
    z-index: 3;
  }
  /* Slanted Super Cut-In Strip (pure crisp CSS + SVG vector art) */
  .nm .cutin {
    position: absolute;
    left: -18%;
    right: -18%;
    top: 34%;
    height: 76px;
    background: linear-gradient(90deg, #0b0e20 0%, #1d1545 45%, #e8194a 85%, #ffbe2e 100%);
    border-top: 3px solid #fff;
    border-bottom: 3px solid #34d8ff;
    transform: rotate(-7deg) translateX(-115%);
    opacity: 0;
    z-index: 5;
    pointer-events: none;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    box-shadow: 0 0 28px rgba(232, 25, 74, 0.65);
  }
  .nm .cutin svg {
    width: 100%;
    height: 100%;
  }

  .nm .toast-slot {
    position: absolute;
    left: 18px;
    right: 18px;
    top: 66px;
    z-index: 7;
  }
  .nm .toast {
    position: relative;
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 13px 42px 13px 14px;
    background: linear-gradient(180deg, #1f2547 0%, #141831 100%);
    color: #fff;
    border: 3px solid #090b18;
    border-radius: 14px;
    box-shadow: 0 0 0 2px var(--crimson), 0 6px 0 #090b18;
    opacity: 0;
    pointer-events: none;
  }
  .nm .toast.up { pointer-events: auto; }
  .nm .toast .ico {
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: linear-gradient(180deg, #ff3860, #cf1042);
    border: 2.5px solid #090b18;
    display: grid;
    place-items: center;
    font-weight: 900;
    font-size: 18px;
    box-shadow: 0 0 12px rgba(232, 25, 74, 0.6);
  }
  .nm .toast b {
    display: block;
    font-size: 16px;
    font-style: italic;
    font-weight: 900;
    letter-spacing: 0.04em;
    transform: skewX(-8deg);
    text-shadow: 2px 2px 0 var(--crimson);
  }
  .nm .toast .msg {
    display: block;
    font-size: 13.5px;
    color: #d7dcf5;
  }
  .nm .toast .x {
    position: absolute;
    right: 8px;
    top: 8px;
    width: 30px;
    height: 30px;
    border: 0;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.08);
    color: #fff;
    font-size: 19px;
    font-weight: 800;
    cursor: pointer;
    transition: background-color 120ms, transform 120ms;
  }
  .nm .toast .x:hover { background: var(--crimson); transform: scale(1.08); }
  .nm .toast .x:focus-visible { outline: 3px solid var(--cyan); outline-offset: 2px; }

  .nm .half {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 8;
  }
  .nm-send {
    margin-top: 14px;
    font: inherit;
    font-weight: 900;
    font-size: 14px;
    padding: 9px 18px;
    border: 3px solid var(--shadow-ink);
    border-radius: 11px;
    background: var(--surface);
    color: var(--ink);
    box-shadow: 0 3.5px 0 var(--shadow-ink);
    cursor: pointer;
    transition: transform 90ms, box-shadow 90ms;
  }
  .ac-body.dark .nm-send { border-color: rgba(255, 255, 255, 0.3); }
  .nm-send:hover { transform: translateY(-1px); box-shadow: 0 4.5px 0 var(--shadow-ink); }
  .nm-send:active { transform: translateY(2px); box-shadow: 0 1px 0 var(--shadow-ink); }
  .nm-send:focus-visible { outline: 3px solid var(--cyan); outline-offset: 3px; }

  /* Solo inspection mode (?only=meter etc.) */

  /* Studio X-video showcase stage (?only=meter&x=1) \u2014 clean 16:9 hero framing */

  /* =====================================================================
     11 \xB7 METEOR FILE DROPZONE (CONCEPT G \xB7 INK FLAME HOVER, CEL SMOKE & PILLAR)
     ===================================================================== */
  .drop-wrap {
    position: relative;
    width: min(400px, 88vw);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 58px 20px 18px;
  }
  .drop-stage {
    position: relative;
    width: 260px;
    height: 172px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .drop-zone {
    position: relative;
    z-index: 4;
    width: 242px;
    height: 152px;
    border-radius: 18px;
    background: linear-gradient(155deg, #1b223d 0%, #0e1326 100%);
    border: 2.5px solid #12172c;
    box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(160, 198, 255, 0.14);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    color: #eef4ff;
    cursor: pointer;
    user-select: none;
    transition: transform 220ms cubic-bezier(.2, 1.45, .35, 1), border-color 180ms ease, box-shadow 180ms ease, opacity 160ms ease;
  }
  .ac-body.dark .drop-zone {
    border-color: rgba(145, 185, 255, 0.28);
    box-shadow: inset 0 2px 14px rgba(0, 0, 0, 0.84), inset 0 1px 0 rgba(180, 220, 255, 0.18);
  }
  .drop-zone::before {
    content: "";
    position: absolute;
    inset: 8px;
    border-radius: 12px;
    border: 1.8px dashed rgba(168, 134, 255, 0.45);
    pointer-events: none;
    transition: border-color 180ms ease;
  }
  .drop-zone:hover,
  .drop-zone.hover {
    border-color: #b458ff;
    box-shadow: 0 0 26px rgba(168, 72, 255, 0.52), inset 0 0 22px rgba(152, 58, 255, 0.24);
  }
  .drop-zone.hover {
    transform: rotate(-5deg) scale(1.02);
  }
  .drop-zone.locking {
    border-color: #e478ff;
    box-shadow: 0 0 38px rgba(196, 76, 255, 0.78), inset 0 0 32px rgba(176, 62, 255, 0.44);
    transform: scale(0.98);
  }
  .drop-zone.hover::before { border-color: rgba(212, 160, 255, 0.85); }
  .drop-zone.locking::before { border-color: rgba(255, 220, 255, 0.95); }
  .drop-zone.hidden {
    opacity: 0;
    transform: scale(0.76);
    pointer-events: none;
  }
  .drop-zone svg {
    width: 28px;
    height: 28px;
    stroke: #9b82ff;
    fill: none;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: stroke 180ms, transform 180ms, opacity 160ms ease;
  }
  .drop-zone.hover svg {
    stroke: #e4b4ff;
    transform: translateY(-2px);
  }
  .drop-zone .dz-lbl {
    font-size: 15px;
    font-weight: 800;
    letter-spacing: 0.01em;
    color: rgba(238, 244, 255, 0.88);
    transition: opacity 160ms ease;
  }
  .drop-zone.hover .dz-lbl,
  .drop-zone.hover svg,
  .drop-zone.locking .dz-lbl,
  .drop-zone.locking svg {
    opacity: 0;
  }
  .drop-file {
    position: absolute;
    z-index: 12;
    top: 50%;
    left: 50%;
    width: 86px;
    height: 98px;
    margin-left: -43px;
    margin-top: -49px;
    border-radius: 6px 15px 6px 15px;
    background: linear-gradient(155deg, #273156 0%, #11172c 100%);
    border: 2.2px solid #b86eff;
    box-shadow: 0 0 18px rgba(164, 72, 255, 0.44), inset 0 1px 0 rgba(255, 255, 255, 0.22);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 8px 6px;
    color: #ffffff;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.01em;
    cursor: grab;
    user-select: none;
    touch-action: none;
    opacity: 1;
    transform: translate(var(--fx, -142px), var(--fy, -118px)) rotate(var(--frot, -7deg)) scale(var(--fsc, 1));
    transition: box-shadow 180ms ease, border-color 180ms ease, opacity 140ms ease;
  }
  .drop-file:hover {
    border-color: #df9eff;
    box-shadow: 0 0 26px rgba(196, 86, 255, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.28);
  }
  .drop-file.dragging {
    cursor: grabbing;
    border-color: #eebcff;
    box-shadow: 0 0 32px rgba(208, 92, 255, 0.88), inset 0 0 16px rgba(186, 72, 255, 0.35);
  }
  .drop-file.dissolving {
    pointer-events: none;
    border-color: #ffffff;
    background: linear-gradient(155deg, #d878ff 0%, #6c1eff 100%);
    box-shadow: 0 0 42px rgba(216, 98, 255, 0.96), inset 0 0 22px rgba(255, 255, 255, 0.85);
  }
  .drop-file.gone {
    opacity: 0;
    pointer-events: none;
  }
  .drop-file .df-ico {
    width: 22px;
    height: 22px;
    stroke: #d2a4ff;
    fill: none;
    stroke-width: 2;
    margin-bottom: 2px;
  }
  .drop-file .df-hint {
    font-size: 8.5px;
    font-weight: 900;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #c692ff;
    opacity: 0.9;
  }
  .drop-file.dragging .df-hint,
  .drop-file.dissolving .df-hint { opacity: 0; }
  .drop-file::after {
    content: "";
    position: absolute;
    left: 12px;
    right: 12px;
    top: 6px;
    height: 2.5px;
    border-radius: 99px;
    background: var(--el-grad);
    opacity: 0.85;
    box-shadow: 0 0 8px var(--el-glow);
    pointer-events: none;
  }
  .drop-cursor {
    position: absolute;
    z-index: 18;
    top: 50%;
    left: 50%;
    width: 26px;
    height: 26px;
    margin-left: -4px;
    margin-top: -4px;
    pointer-events: none;
    opacity: 0;
    transform: translate(var(--cx, -142px), var(--cy, -118px));
    transition: opacity 150ms ease;
    filter: drop-shadow(0 2px 6px rgba(10, 6, 22, 0.55));
  }
  .drop-cursor.show { opacity: 1; }
  .drop-verified {
    position: absolute;
    z-index: 10;
    display: inline-flex;
    align-items: center;
    gap: 11px;
    padding: 11px 22px 11px 13px;
    border-radius: 999px;
    background: linear-gradient(180deg, #1b1631 0%, #0d0a1a 100%);
    border: 2px solid #9d5cff;
    box-shadow: 0 0 24px rgba(164, 72, 255, 0.48), inset 0 1px 0 rgba(236, 206, 255, 0.24);
    color: #f8f4ff;
    font-size: 15.5px;
    font-weight: 800;
    letter-spacing: 0.01em;
    white-space: nowrap;
    opacity: 0;
    pointer-events: none;
    cursor: pointer;
    transform: scale(0.72);
    transition: opacity 220ms ease, transform 280ms cubic-bezier(.2, 1.7, .4, 1);
  }
  .drop-verified.show {
    opacity: 1;
    pointer-events: auto;
    transform: scale(1);
  }
  .drop-verified .dv-crest {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    display: block;
    filter: drop-shadow(0 0 8px rgba(196, 98, 255, 0.85));
  }
  .drop-verified .dv-meta {
    color: rgba(206, 184, 240, 0.78);
    font-weight: 700;
  }
  .drop-chips {
    position: relative;
    z-index: 8;
    margin-top: 26px;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin-top: 16px;
  }

  /* =====================================================================
     12 \xB7 THUNDERCLAP COPY BAR (CONCEPT H \xB7 GROUND ARCS + LIGHTNING FLASH)
     ===================================================================== */
  .copy-wrap {
    position: relative;
    width: min(420px, 90vw);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 58px 14px 20px;
  }
  .copy-stage {
    position: relative;
    width: min(392px, 86vw);
    height: 62px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .copy-bar {
    position: relative;
    z-index: 5;
    width: 100%;
    height: 60px;
    padding: 0 9px 0 22px;
    border-radius: 15px;
    background: linear-gradient(155deg, #171f38 0%, #0d1224 100%);
    border: 2px solid #243054;
    box-shadow: inset 0 1px 0 rgba(168, 212, 255, 0.14), inset 0 -2px 8px rgba(0, 0, 0, 0.52);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    transition: transform 150ms cubic-bezier(.2, 1.5, .4, 1), border-color 180ms ease, box-shadow 180ms ease;
  }
  .ac-body.dark .copy-bar {
    background: linear-gradient(155deg, rgba(22, 30, 56, 0.92) 0%, rgba(12, 16, 32, 0.94) 100%);
    border-color: rgba(132, 178, 240, 0.28);
  }
  .copy-bar.stance {
    border-color: #2ceeff;
    transform: translateY(1.5px) scale(0.994);
    box-shadow: 0 0 24px rgba(36, 236, 255, 0.36), inset 0 0 18px rgba(36, 236, 255, 0.14);
  }
  .copy-bar.cleaving {
    border-color: #ffe26a;
    transform: scale(1.015);
    box-shadow: 0 0 34px rgba(255, 198, 42, 0.65), 0 0 20px rgba(36, 244, 255, 0.55);
  }
  .copy-bar.copied {
    border-color: rgba(96, 236, 224, 0.48);
    box-shadow: 0 0 18px rgba(72, 232, 218, 0.22), inset 0 1px 0 rgba(196, 255, 244, 0.16);
  }
  .copy-code {
    font-family: 'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 14.5px;
    font-weight: 700;
    letter-spacing: 0.01em;
    color: #eef5ff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    user-select: all;
  }
  .copy-code .cc-cmd { color: #54e8d4; }
  .copy-code .cc-pkg { color: #f6fbff; }
  .copy-code .cc-arg { color: #b8c9ee; }
  .copy-btn {
    position: relative;
    flex-shrink: 0;
    min-width: 102px;
    height: 40px;
    padding: 0 16px;
    border-radius: 999px;
    border: 1.8px solid rgba(154, 188, 244, 0.34);
    background: linear-gradient(180deg, #253055 0%, #141b33 100%);
    color: #f4f8ff;
    font-family: inherit;
    font-size: 12.5px;
    font-weight: 900;
    letter-spacing: 0.10em;
    text-transform: uppercase;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    cursor: pointer;
    transition: transform 140ms cubic-bezier(.2, 1.6, .4, 1), background 180ms ease, border-color 180ms ease, color 180ms ease, box-shadow 180ms ease;
  }
  .copy-btn:hover,
  .copy-bar.stance .copy-btn {
    border-color: #46f6ff;
    background: linear-gradient(180deg, #1b3656 0%, #10203a 100%);
    color: #ffffff;
    box-shadow: 0 0 18px rgba(56, 244, 255, 0.48), inset 0 0 12px rgba(64, 244, 255, 0.22);
  }
  .copy-btn.copied {
    border-color: #ffe28a;
    background: linear-gradient(180deg, #d8fff8 0%, #98f2e8 100%);
    color: #0b1929;
    box-shadow: 0 0 22px rgba(130, 255, 236, 0.65), 0 0 14px rgba(255, 214, 102, 0.55);
  }
  .ac-body.dark .copy-btn.copied {
    border-color: #ffe89a;
    background: linear-gradient(180deg, rgba(64, 148, 152, 0.82) 0%, rgba(34, 86, 98, 0.88) 100%);
    color: #ffffff;
    box-shadow: 0 0 24px rgba(84, 248, 236, 0.58), 0 0 14px rgba(255, 224, 128, 0.50), inset 0 0 12px rgba(176, 255, 246, 0.28);
  }
  .copy-btn .cb-chk {
    display: none;
    font-size: 14px;
    font-weight: 900;
  }
  .copy-btn.copied .cb-chk { display: inline; }
  .copy-cursor {
    position: absolute;
    z-index: 18;
    top: 50%;
    left: 50%;
    width: 24px;
    height: 24px;
    margin-left: -4px;
    margin-top: -4px;
    pointer-events: none;
    opacity: 0;
    transform: translate(var(--cx, 180px), var(--cy, 38px));
    transition: opacity 150ms ease;
    filter: drop-shadow(0 2px 6px rgba(10, 6, 22, 0.55));
  }
  .copy-cursor.show { opacity: 1; }
  .copy-chips {
    position: relative;
    z-index: 8;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin-top: 18px;
  }
  .ac-body.dark .x-top .x-theme {
    background: rgba(255, 255, 255, 0.05);
    border-color: rgba(255, 255, 255, 0.14);
    color: #b8b6d4;
  }
  .ac-body.dark .x-steps span.on[data-st="2"] {
    color: var(--el-sec);
  }
  .ac-body.dark .x-steps span.on[data-st="3"] {
    color: var(--el-pri);
  }

  /* =====================================================================
     UNIFIED DESIGN SYSTEM \xB7 OBSIDIAN GLASS + GLOBAL ELEMENT SWITCHER
    
     ===================================================================== */
  .ac-body,
  .ac-body[data-el="arcane"] {
    --el-pri: #a84dff;
    --el-sec: #f056ff;
    --el-deep: #4c129e;
    --el-hot: #fae8ff;
    --el-glow: rgba(176, 84, 255, 0.52);
    --el-glow-soft: rgba(168, 72, 255, 0.24);
    --el-grad: linear-gradient(100deg, #6e22e8 0%, #a83dff 52%, #e852ff 100%);
    --el-pill-bg: linear-gradient(180deg, #ecd2ff 0%, #c88eff 100%);
    --el-pill-fg: #18082e;
    --el-pill-bg-dark: linear-gradient(180deg, rgba(134, 62, 224, 0.85) 0%, rgba(74, 24, 148, 0.90) 100%);
    --el-tint: #d8a4ff;
    --shell-bg: linear-gradient(155deg, #1a203a 0%, #0d1122 100%);
    --shell-bg-dark: linear-gradient(155deg, rgba(22, 28, 52, 0.94) 0%, rgba(11, 14, 28, 0.96) 100%);
    --shell-border: rgba(154, 178, 236, 0.26);
    --shell-spec: inset 0 1px 0 rgba(226, 236, 255, 0.16), inset 0 -2px 10px rgba(0, 0, 0, 0.56);
  }
  .ac-body[data-el="thunder"] {
    --el-pri: #24f0ff;
    --el-sec: #ffca2c;
    --el-deep: #0e4c86;
    --el-hot: #fffee8;
    --el-glow: rgba(40, 240, 255, 0.48);
    --el-glow-soft: rgba(40, 236, 255, 0.22);
    --el-grad: linear-gradient(100deg, #0ea5e9 0%, #24e4ff 52%, #ffca2c 100%);
    --el-pill-bg: linear-gradient(180deg, #d8fff8 0%, #98f2e8 100%);
    --el-pill-fg: #0b1929;
    --el-pill-bg-dark: linear-gradient(180deg, rgba(58, 146, 154, 0.84) 0%, rgba(30, 82, 98, 0.90) 100%);
    --el-tint: #54f0e0;
  }
  .ac-body[data-el="solar"] {
    --el-pri: #ff3454;
    --el-sec: #ffbe2e;
    --el-deep: #7a0c26;
    --el-hot: #fff6dc;
    --el-glow: rgba(255, 62, 86, 0.50);
    --el-glow-soft: rgba(255, 118, 46, 0.24);
    --el-grad: linear-gradient(100deg, #cf1240 0%, #ff3856 50%, #ffbe2e 100%);
    --el-pill-bg: linear-gradient(180deg, #ffefc2 0%, #ffba66 100%);
    --el-pill-fg: #240810;
    --el-pill-bg-dark: linear-gradient(180deg, rgba(196, 42, 66, 0.86) 0%, rgba(114, 18, 38, 0.92) 100%);
    --el-tint: #ffae68;
  }

  /* Refined Header & Global Element Switcher Pill Rail */

  /* Unified stage jump chips (sleek, zero clunky offset shadows) */
  .chip {
    border: 1.5px solid var(--line);
    box-shadow: none;
    background: var(--surface);
    color: var(--muted);
    transition: border-color 140ms ease, color 140ms ease, box-shadow 140ms ease, transform 100ms ease;
  }
  .chip:hover {
    color: var(--ink);
    border-color: var(--el-pri);
    box-shadow: 0 0 12px var(--el-glow-soft);
    transform: translateY(-1px);
  }
  .chip:active { transform: translateY(0); }

  /* 01 \xB7 Primary Button -> Unified Obsidian Glass Pill with Luminous Element Rim */
  .unleash {
    background: var(--shell-bg);
    border: 2px solid var(--el-pri);
    border-radius: 999px;
    padding: 13px 40px;
    font-size: 18px;
    font-style: normal;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #ffffff;
    box-shadow: 0 0 24px var(--el-glow), var(--shell-spec);
    transition: transform 110ms cubic-bezier(.2, 1.6, .4, 1), box-shadow 160ms ease, border-color 160ms ease;
  }
  .unleash:hover {
    border-color: var(--el-sec);
    box-shadow: 0 0 32px var(--el-glow), inset 0 0 16px var(--el-glow-soft);
    transform: translateY(-1px);
  }
  .unleash.down {
    transform: translateY(2px) scale(0.97);
    box-shadow: 0 0 38px var(--el-glow), inset 0 0 22px var(--el-glow-soft);
  }

  /* 02 \xB7 Beam Clash Slider -> Unified Obsidian Glass Rail & Badge */
  .clash .rail {
    border: 2px solid var(--shell-border);
    background: var(--shell-bg);
    box-shadow: var(--shell-spec);
  }
  .clash .thumb {
    border: 2px solid var(--el-pri);
    box-shadow: 0 0 14px var(--el-glow), inset 0 1px 0 rgba(255, 255, 255, 0.28);
  }
  .clash .val {
    background: var(--shell-bg);
    color: #ffffff;
    border: 1.8px solid var(--el-pri);
    border-radius: 999px;
    padding: 3px 12px;
    font-style: normal;
    font-size: 14px;
    transform: translateX(-50%);
    box-shadow: 0 0 16px var(--el-glow);
  }
  .clash .val.red-lead {
    border-color: var(--el-sec);
    box-shadow: 0 0 18px var(--el-glow);
  }

  /* 04 \xB7 Parry Checkboxes -> Element-Reactive Luminous Rim & Check */
  .parry-row {
    background: var(--shell-bg);
    border: 2px solid var(--shell-border);
    box-shadow: var(--shell-spec);
  }
  .parry-row.checked {
    border-color: var(--el-pri);
    box-shadow: 0 0 22px var(--el-glow-soft), var(--shell-spec);
  }
  .parry-row.crushed {
    border-color: var(--el-sec);
    box-shadow: 0 0 26px var(--el-glow), var(--shell-spec);
  }
  .parry-row .box .hot { stroke: var(--el-pri); }
  .parry-row.crushed .box .hot { stroke: var(--el-sec); }
  .parry-row .box svg { filter: drop-shadow(0 0 7px var(--el-glow)); }
  .parry-tag.t-parry { background: var(--el-grad); border-color: rgba(255, 255, 255, 0.22); box-shadow: 0 0 12px var(--el-glow); }
  .parry-tag.t-crush,
  .parry-tag.t-chain { background: var(--el-pill-bg); color: var(--el-pill-fg); border-color: rgba(255, 255, 255, 0.28); box-shadow: 0 0 14px var(--el-glow); }

  /* 05 \xB7 Flash-Step Toggle -> Element-Reactive Active Track & Thumb */
  .tp {
    border: 2px solid var(--shell-border);
    background: var(--shell-bg);
    box-shadow: var(--shell-spec);
  }
  .tp[aria-checked="true"]:not(.dashing) {
    background: var(--el-grad);
    border-color: var(--el-pri);
    box-shadow: 0 0 26px var(--el-glow), inset 0 1px 10px rgba(255, 255, 255, 0.35);
  }
  .tp[aria-checked="true"] .k {
    box-shadow: 0 0 18px #ffffff, 0 0 30px var(--el-glow);
  }

  /* 06 \xB7 Stance Tabs -> Unified Sleek Obsidian Segmented Rail */
  .tabs {
    border: 2px solid var(--shell-border);
    border-radius: 16px;
    padding: 5px;
    gap: 5px;
    background: var(--shell-bg);
    box-shadow: var(--shell-spec);
  }
  .tabs button {
    font-size: 13.5px;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    padding: 9px 20px;
    min-width: 102px;
    background: transparent;
    color: rgba(214, 224, 248, 0.65);
    border: 1.5px solid transparent;
    margin-right: 0;
    border-radius: 11px;
    transition: transform 140ms ease, background 160ms ease, color 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
  }
  .tabs button:hover { color: #ffffff; }
  .tabs button[aria-selected="true"],
  .ac-body.dark .tabs button[aria-selected="true"],
  .tabs button[data-stance="volt"][aria-selected="true"],
  .tabs button[data-stance="void"][aria-selected="true"] {
    color: #ffffff;
    background: rgba(255, 255, 255, 0.09);
    border-color: var(--el-pri);
    transform: translateY(0);
    box-shadow: 0 0 20px var(--el-glow), inset 0 0 12px var(--el-glow-soft);
  }

  /* 07 \xB7 Command Input -> Unified Obsidian Command Bar */
  .ki input {
    font-size: 15.5px;
    font-weight: 700;
    padding: 14px 18px;
    border: 2px solid var(--shell-border);
    border-radius: 15px;
    background: var(--shell-bg);
    color: #f4f7ff;
    box-shadow: var(--shell-spec);
    caret-color: var(--el-pri);
  }
  .ki input::placeholder { color: rgba(186, 198, 232, 0.56); opacity: 1; }
  .ki input:focus,
  .ac-body.dark .ki input:focus {
    outline: none;
    border-color: var(--el-pri);
    box-shadow: 0 0 24px var(--el-glow), inset 0 0 14px var(--el-glow-soft), var(--shell-spec);
  }

  /* 08 \xB7 Radio Group -> Unified Obsidian Lock-On Option Pills */
  .radio-wrap {
    width: min(350px, 88vw);
    padding: 16px 12px 16px 46px;
  }
  .radio { gap: 10px; }
  .radio label {
    padding: 10px 16px;
    border-radius: 14px;
    background: var(--shell-bg);
    border: 2px solid var(--shell-border);
    box-shadow: var(--shell-spec);
    color: rgba(232, 238, 255, 0.85);
    font-size: 15.5px;
    font-weight: 800;
    transition: border-color 160ms ease, box-shadow 160ms ease, color 160ms ease, transform 120ms ease;
  }
  .radio label.lit {
    border-color: var(--el-pri);
    color: #ffffff;
    box-shadow: 0 0 20px var(--el-glow-soft), var(--shell-spec);
  }
  .radio .dot {
    width: 24px;
    height: 24px;
    border: 2px solid rgba(186, 204, 245, 0.42);
    background: rgba(12, 16, 30, 0.85);
    box-shadow: none;
  }
  .radio label.lit .dot {
    border-color: var(--el-pri);
    box-shadow: 0 0 12px var(--el-glow);
  }
  .radio .dot::after,
  .radio label[data-el="Volt"] .dot::after,
  .radio label[data-el="Gale"] .dot::after {
    inset: 4px;
    background: var(--el-pri);
    box-shadow: 0 0 10px var(--el-glow);
  }

  /* 09 \xB7 Singularity Hold -> Unified Obsidian Pill (zero offset shadow, element rim!) */
  .seal-btn {
    border: 2px solid var(--shell-border);
    background: var(--shell-bg);
    box-shadow: var(--shell-spec);
  }
  .seal-btn .seal-fill {
    background: var(--el-grad);
    opacity: 0.42;
    box-shadow: 0 0 16px var(--el-glow);
  }
  .seal-btn.charging,
  .seal-btn.imploding,
  .seal-btn.done {
    border-color: var(--el-pri);
    box-shadow: 0 0 28px var(--el-glow), var(--shell-spec);
    transform: translateY(-2px);
  }
  .seal-btn.done .en {
    color: var(--el-hot);
    text-shadow: 0 0 12px var(--el-glow);
  }

  /* 10 \xB7 Cut-In Alert -> Unified Obsidian Glass Stage & Toast */
  .nm {
    border: 1.5px solid var(--line);
    border-radius: 18px;
    background: rgba(14, 18, 34, 0.04);
    box-shadow: none;
  }
  .ac-body.dark .nm {
    background: rgba(16, 20, 38, 0.42);
    border-color: rgba(255, 255, 255, 0.10);
  }
  .nm .cutin {
    background: var(--el-grad);
    border-top-color: #ffffff;
    border-bottom-color: var(--el-sec);
    box-shadow: 0 0 28px var(--el-glow);
  }
  .nm .toast {
    background: var(--shell-bg);
    border: 2px solid var(--el-pri);
    border-radius: 16px;
    box-shadow: 0 0 24px var(--el-glow), var(--shell-spec);
  }
  .nm .toast .ico {
    background: var(--el-grad);
    border: 1.5px solid rgba(255, 255, 255, 0.45);
    box-shadow: 0 0 14px var(--el-glow);
  }
  .nm .toast b {
    font-style: normal;
    transform: none;
    text-shadow: 0 0 12px var(--el-glow);
  }
  .nm .toast .x:hover { background: var(--el-pri); }
  .nm-send {
    border: 1.5px solid var(--shell-border);
    border-radius: 999px;
    background: var(--shell-bg);
    color: #f4f7ff;
    padding: 8px 18px;
    font-size: 12.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    box-shadow: var(--shell-spec);
  }
  .nm-send:hover {
    border-color: var(--el-pri);
    box-shadow: 0 0 16px var(--el-glow-soft), var(--shell-spec);
    transform: translateY(-1px);
  }

  /* 11 \xB7 Dropzone -> Dynamic Global Element Bindings */
  .drop-zone {
    background: var(--shell-bg);
    border-color: var(--shell-border);
    box-shadow: var(--shell-spec);
  }
  .drop-zone::before { border-color: var(--el-glow-soft); }
  .drop-zone svg { stroke: var(--el-tint); }
  .drop-zone:hover,
  .drop-zone.hover {
    border-color: var(--el-pri);
    box-shadow: 0 0 26px var(--el-glow), inset 0 0 20px var(--el-glow-soft);
  }
  .drop-zone.hover::before { border-color: var(--el-pri); }
  .drop-zone.locking {
    border-color: var(--el-sec);
    box-shadow: 0 0 38px var(--el-glow), inset 0 0 30px var(--el-glow-soft);
  }
  .drop-file {
    background: var(--shell-bg);
    border-color: var(--el-pri);
    box-shadow: 0 0 18px var(--el-glow-soft), var(--shell-spec);
  }
  .drop-file .df-ico { stroke: var(--el-tint); }
  .drop-file .df-hint { color: var(--el-tint); }
  .drop-file.dragging {
    border-color: var(--el-sec);
    box-shadow: 0 0 30px var(--el-glow), inset 0 0 14px var(--el-glow-soft);
  }
  .drop-file.dissolving {
    background: var(--el-grad);
    box-shadow: 0 0 42px var(--el-glow), inset 0 0 22px rgba(255, 255, 255, 0.85);
  }
  .drop-verified {
    background: var(--shell-bg);
    border-color: var(--el-pri);
    box-shadow: 0 0 24px var(--el-glow), var(--shell-spec);
  }
  .drop-verified .dv-crest {
    filter: drop-shadow(0 0 8px var(--el-glow));
  }

  /* 12 \xB7 Copy Bar -> Dynamic Global Element Bindings */
  .copy-bar {
    background: var(--shell-bg);
    border-color: var(--shell-border);
    box-shadow: var(--shell-spec);
  }
  .copy-code .cc-cmd { color: var(--el-tint); }
  .copy-bar.stance {
    border-color: var(--el-pri);
    box-shadow: 0 0 24px var(--el-glow), inset 0 0 16px var(--el-glow-soft);
  }
  .copy-bar.cleaving {
    border-color: var(--el-sec);
    box-shadow: 0 0 34px var(--el-glow);
  }
  .copy-bar.copied {
    border-color: var(--el-pri);
    box-shadow: 0 0 18px var(--el-glow-soft), var(--shell-spec);
  }
  .copy-btn:hover,
  .copy-bar.stance .copy-btn {
    border-color: var(--el-pri);
    box-shadow: 0 0 18px var(--el-glow), inset 0 0 12px var(--el-glow-soft);
  }
  .copy-btn.copied {
    border-color: var(--el-sec);
    background: var(--el-pill-bg);
    color: var(--el-pill-fg);
    box-shadow: 0 0 22px var(--el-glow);
  }
  .ac-body.dark .copy-btn.copied {
    border-color: var(--el-sec);
    background: var(--el-pill-bg-dark);
    color: #ffffff;
    box-shadow: 0 0 24px var(--el-glow), inset 0 0 12px var(--el-glow-soft);
  }

  /* =====================================================================
     UPGRADE 04 \xB7 UNIFIED WEBGL2 FIELD + REFRACTIVE SMOKED OBSIDIAN GLASS
     ===================================================================== */
  .ac-body.dark {
    --shell-bg: linear-gradient(155deg, rgba(20, 26, 52, 0.68) 0%, rgba(10, 13, 28, 0.78) 100%);
    --shell-border: rgba(186, 206, 255, 0.30);
    --shell-spec: inset 0 1px 0 rgba(242, 248, 255, 0.24), inset 0 -1px 0 rgba(255, 255, 255, 0.06), inset 0 -4px 14px rgba(0, 0, 0, 0.52);
  }
  .unleash,
  .clash .rail,
  .meter .pill,
  .parry-row,
  .tp,
  .tabs,
  .ki input,
  .radio label,
  .seal-btn,
  .nm .toast,
  .drop-zone,
  .drop-verified,
  .copy-bar {
    backdrop-filter: blur(14px) saturate(1.45);
    -webkit-backdrop-filter: blur(14px) saturate(1.45);
  }
  .ac-body.dark .meter .pill {
    background: var(--shell-bg);
    border-color: var(--shell-border);
    box-shadow: var(--shell-spec), 0 0 22px var(--el-glow-soft);
  }
  .meter .fill,
  .meter.l2 .fill,
  .meter.l3 .fill {
    background:
      linear-gradient(108deg, transparent 0 32%, rgba(255, 255, 255, 0.72) 46%, rgba(255, 255, 255, 0) 58%) 0 0 / 128px 100% repeat-x,
      var(--el-grad);
    box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.36), 0 0 20px var(--el-glow);
  }
  .meter .lv {
    color: var(--el-hot);
    text-shadow: 0 2px 0 var(--shadow-ink), 0 0 18px var(--el-glow);
  }
  .meter .num {
    mix-blend-mode: normal;
    font-family: var(--font-anime);
    color: #ffffff;
    text-shadow: var(--ink-stroke-sm), 0 0 8px rgba(0, 0, 0, 0.65);
  }
  .tabs-wrap [role="tabpanel"] {
    position: relative;
    z-index: 4;
    margin-top: 26px;
  }

  /* =====================================================================
     ANIME-EXPRESSIVE KINETIC BLADE SHAPES & DISPLAY TYPOGRAPHY
     Angled fighting-game blade geometry
     + heavy italic outlined arcade lettering fused with Obsidian Glass!
     ===================================================================== */
  .ac-body {
    --font-anime: "Noto Sans CJK JP Black", "Noto Sans JP", "Arial Black", "Impact", ui-sans-serif, system-ui, sans-serif;
    --ink-stroke: -1.5px -1.5px 0 #090612, 1.5px -1.5px 0 #090612, -1.5px 1.5px 0 #090612, 2px 2.5px 0 #090612;
    --ink-stroke-sm: -1px -1px 0 #090612, 1px -1px 0 #090612, -1px 1px 0 #090612, 1.5px 1.8px 0 #090612;
  }

  /* 01 \xB7 UNLEASH \u2014 Sculpted Kinetic Katana-Bevel Super Trigger */
  .unleash {
    font-family: var(--font-anime);
    font-size: 22px;
    font-weight: 900;
    font-style: italic;
    letter-spacing: 0.09em;
    padding: 13px 46px 13px 40px;
    border-radius: 5px 22px 5px 22px;
    transform: skewX(-10deg);
    text-shadow: var(--ink-stroke), 0 0 14px var(--el-glow);
    box-shadow: 0 0 26px var(--el-glow), inset 0 1px 0 rgba(255, 255, 255, 0.34), inset 0 -4px 14px rgba(0, 0, 0, 0.62);
  }
  .unleash::before {
    content: "";
    position: absolute;
    left: 7px;
    top: 7px;
    bottom: 7px;
    width: 4.5px;
    border-radius: 2px;
    background: var(--el-grad);
    box-shadow: 0 0 12px var(--el-glow), 0 0 4px #ffffff;
    pointer-events: none;
  }
  .unleash:hover {
    transform: skewX(-12deg) translateY(-2px) scale(1.03);
    border-color: var(--el-sec);
    box-shadow: 0 0 34px var(--el-glow), inset 0 0 18px var(--el-glow-soft);
  }
  .unleash.down {
    transform: skewX(-14deg) translateY(2px) scale(0.96, 0.92);
    box-shadow: 0 0 42px var(--el-glow), inset 0 0 24px var(--el-glow-soft);
  }
  .unleash.rebound {
    transform: skewX(-7deg) translateY(-4px) scale(1.04, 1.07);
  }

  /* 02 \xB7 Beam Clash Rail \u2014 Recessed Slim Track so Pointed Power Beams Never Show Cropped Bar Behind */
  .clash .rail {
    left: 38px;
    right: 38px;
    top: 107px;
    height: 10px;
    border: 1px solid rgba(154, 178, 236, 0.16);
    background: rgba(10, 14, 28, 0.34);
    box-shadow: none;
    opacity: 0.45;
    transition: opacity 180ms ease;
  }
  .clash.ovp-cyan .rail,
  .clash.ovp-red .rail,
  .clash.brk-cyan .rail,
  .clash.brk-red .rail {
    opacity: 0;
    border-color: transparent;
    box-shadow: none;
    animation: none;
  }

  /* 02 \xB7 Beam Clash Badge \u2014 Kinetic Chamfered Arcade Readout */
  .clash .val {
    font-family: var(--font-anime);
    font-size: 16px;
    font-weight: 900;
    font-style: italic;
    letter-spacing: 0.05em;
    padding: 4px 18px 4px 13px;
    border-radius: 4px 14px 4px 14px;
    border: 2px solid var(--el-pri);
    text-shadow: var(--ink-stroke-sm), 0 0 10px var(--el-glow);
    box-shadow: 0 0 18px var(--el-glow), inset 0 1px 0 rgba(255, 255, 255, 0.28);
  }

  /* 04 \xB7 Checkboxes \u2014 Expressive Fighting-Game Combat Badges & Blade Rows */
  .parry-wrap {
    width: min(418px, 92vw);
    padding: 42px 18px 18px;
  }
  .parry-row {
    border-radius: 4px 16px 4px 16px;
    gap: 12px;
    padding: 10px 16px 10px 13px;
    overflow: hidden;
  }
  .parry-row::before {
    content: "";
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 3.5px;
    background: var(--el-grad);
    opacity: 0;
    transition: opacity 160ms ease;
    pointer-events: none;
  }
  .parry-row.checked::before,
  .parry-row.crushed::before {
    opacity: 1;
    box-shadow: 0 0 10px var(--el-glow);
  }
  .parry-row .box {
    border-radius: 4px 9px 4px 9px;
    transform: skewX(-6deg);
  }
  .parry-row .box.punch {
    transform: skewX(-10deg) scale(1.28) rotate(-4deg);
  }
  .parry-row .word {
    font-weight: 850;
    letter-spacing: 0.01em;
    transition: transform 140ms ease, text-shadow 140ms ease;
  }
  .parry-row.checked .word {
    font-style: italic;
    text-shadow: 0 1px 0 #090612, 0 0 12px var(--el-glow-soft);
  }

  /* Expressive Skewed Katana-Slash Combat Callouts: PARRY! / GUARD CRUSH! / 3x CHAIN (balanced italic padding, zero clipping!) */
  .parry-tag {
    position: relative;
    flex: none;
    overflow: hidden;
    font-family: var(--font-anime);
    font-size: 11px;
    font-weight: 900;
    font-style: italic;
    letter-spacing: 0.07em;
    padding: 4px 16px 4px 13px;
    border-radius: 3px 11px 3px 11px;
    border: 2px solid #0b0816;
    transform: skewX(-12deg) scale(0.75) translateX(8px);
    text-shadow: var(--ink-stroke-sm);
    box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, 0.45), 0 0 14px var(--el-glow);
  }
  .parry-tag::after {
    content: "";
    position: absolute;
    top: -4px;
    bottom: -4px;
    left: -35%;
    width: 34%;
    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.55), transparent);
    transform: skewX(-22deg);
    pointer-events: none;
  }
  .parry-tag.show {
    opacity: 1;
    transform: skewX(-12deg) scale(1) translateX(0);
  }
  .parry-tag.show::after {
    animation: tag-sheen 620ms ease-out 1;
  }
  @keyframes tag-sheen {
    from { left: -40%; }
    to   { left: 125%; }
  }
  .parry-tag.t-parry {
    background: var(--el-grad);
    color: #ffffff;
    border-color: rgba(255, 255, 255, 0.55);
    text-shadow: var(--ink-stroke-sm), 0 0 8px var(--el-glow);
  }
  .parry-tag.t-crush {
    background: linear-gradient(125deg, #ffe670 0%, #ff9818 52%, #e8194a 100%);
    color: #ffffff;
    border-color: #fff2b2;
    text-shadow: var(--ink-stroke-sm);
    box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, 0.55), 0 0 16px rgba(255, 168, 34, 0.72);
  }
  .parry-tag.t-chain {
    background: linear-gradient(125deg, #ffffff 0%, var(--el-sec) 52%, var(--el-pri) 100%);
    color: #ffffff;
    border-color: #ffffff;
    text-shadow: var(--ink-stroke-sm), 0 0 10px var(--el-glow);
    box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, 0.72), 0 0 18px var(--el-glow);
  }

  /* Expressive Fighting-Game KO Banner: ALL CLEAR \xB7 3\xD7 CHAIN (Zero header overlap!) */
  .all-clear-pill {
    top: 4px;
    right: 20px;
    padding: 5px 19px 5px 15px;
    border-radius: 3px 13px 3px 13px;
    font-family: var(--font-anime);
    font-size: 12.5px;
    font-weight: 900;
    font-style: italic;
    letter-spacing: 0.10em;
    color: #ffffff;
    background: linear-gradient(115deg, var(--el-deep) 0%, var(--el-pri) 46%, var(--el-sec) 100%);
    border: 2px solid #ffffff;
    text-shadow: var(--ink-stroke-sm), 0 0 10px var(--el-glow);
    box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.50), 0 0 22px var(--el-glow), 0 0 8px rgba(255, 255, 255, 0.45);
    transform: skewX(-13deg) scale(0.65) rotate(-2deg);
  }
  .all-clear-pill::before {
    content: "\u25B8 ";
    color: var(--el-hot);
  }
  .all-clear-pill::after {
    content: " \u25C2";
    color: var(--el-hot);
  }
  .all-clear-pill.show {
    opacity: 1;
    transform: skewX(-13deg) scale(1) rotate(-2deg);
  }

  /* 06 \xB7 Stance Tabs \u2014 Chamfered Kinetic Stance Blade Rail */
  .tabs {
    border-radius: 6px 18px 6px 18px;
    transform: skewX(-5deg);
  }
  .tabs button {
    font-family: var(--font-anime);
    font-size: 13.5px;
    font-weight: 900;
    font-style: italic;
    letter-spacing: 0.08em;
    border-radius: 4px 12px 4px 12px;
  }
  .tabs button[aria-selected="true"],
  .ac-body.dark .tabs button[aria-selected="true"],
  .tabs button[data-stance="volt"][aria-selected="true"],
  .tabs button[data-stance="void"][aria-selected="true"] {
    text-shadow: var(--ink-stroke-sm), 0 0 12px var(--el-glow);
  }

  /* 08 \xB7 Lock-On Radio \u2014 Chamfered Kinetic Option Blades */
  .radio label {
    border-radius: 4px 16px 4px 16px;
    font-family: var(--font-anime);
    font-style: italic;
    font-weight: 900;
    letter-spacing: 0.04em;
  }
  .radio label.lit {
    transform: skewX(-4deg) translateX(3px);
    text-shadow: var(--ink-stroke-sm), 0 0 10px var(--el-glow);
  }

  /* 09 \xB7 Singularity Hold \u2014 Kinetic Katana Trigger */
  .seal-btn {
    border-radius: 6px 22px 6px 22px;
    transform: skewX(-7deg);
  }
  .seal-btn .en {
    font-family: var(--font-anime);
    font-style: italic;
    font-weight: 900;
    letter-spacing: 0.08em;
    text-shadow: var(--ink-stroke-sm), 0 0 10px var(--el-glow);
  }
  .seal-btn.charging,
  .seal-btn.imploding,
  .seal-btn.done {
    transform: skewX(-10deg) translateY(-2px);
  }

  /* 10 \xB7 Cut-In Trigger & 12 \xB7 Copy Button + Header CTA \u2014 Matching Blade Geometry & Optical Italic Spacing */
  .nm-send {
    font-family: var(--font-anime);
    font-style: italic;
    font-weight: 900;
    letter-spacing: 0.07em;
    padding-left: 16px;
    padding-right: 20px;
    border-radius: 4px 14px 4px 14px;
    transform: skewX(-9deg);
    text-shadow: var(--ink-stroke-sm);
  }
  .nm-send:hover {
    transform: skewX(-11deg) translateY(-1px);
  }
  .copy-btn {
    font-family: var(--font-anime);
    font-style: italic;
    font-weight: 900;
    letter-spacing: 0.09em;
    padding-left: 15px;
    padding-right: 19px;
    border-radius: 4px 12px 4px 12px;
    transform: skewX(-9deg);
    text-shadow: var(--ink-stroke-sm);
  }
  .copy-btn:hover {
    transform: skewX(-11deg) translateY(-1px);
  }
  .copy-btn.copied {
    color: #ffffff;
    background: var(--el-grad);
    border-color: #ffffff;
    text-shadow: var(--ink-stroke-sm), 0 0 10px var(--el-glow);
  }

  /* =====================================================================
     AAA WOW-FACTOR UPGRADE SUITE:
     1) Localized 125ms Chromatic Aberration Impact Recoil (.rgb-hit)
     2) Pointer-Tracked 3D Obsidian Glass Parallax & Live Specular Spotlight
     3) Control 06 Sliding Blade Indicator & flash-step Ghost Afterimages
     4) Control 07 Fighting-Game Typing Combo Counter (.ki-combo)
     5) Control 10 Glowing 14-deg Katana Bisect Seam (.bisect-seam)
     ===================================================================== */
  @keyframes sakuga-rgb-hit {
    0%   { filter: drop-shadow(-3.4px 0 0 rgba(255, 34, 96, 0.94)) drop-shadow(3.4px 0 0 rgba(46, 240, 255, 0.94)) brightness(1.20); }
    38%  { filter: drop-shadow(2.2px -1px 0 rgba(255, 34, 96, 0.75)) drop-shadow(-2.2px 1px 0 rgba(46, 240, 255, 0.75)) brightness(1.08); }
    72%  { filter: drop-shadow(-1.1px 0 0 rgba(255, 34, 96, 0.42)) drop-shadow(1.1px 0 0 rgba(46, 240, 255, 0.42)); }
    100% { filter: none; }
  }
  .rgb-hit {
    animation: sakuga-rgb-hit 130ms steps(3, end) 1;
  }
  .cell {
    transform-style: preserve-3d;
    transform: rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg));
    transition: transform 240ms cubic-bezier(0.2, 0.85, 0.3, 1), border-color 180ms ease, box-shadow 220ms ease;
    will-change: transform;
  }
  .cell::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    z-index: 1;
    opacity: var(--glint, 0);
    background: radial-gradient(
      290px circle at var(--mx, 50%) var(--my, 50%),
      rgba(255, 255, 255, 0.14) 0%,
      var(--el-glow-soft) 28%,
      transparent 66%
    );
    transition: opacity 220ms ease;
  }
  .ac-body:not(.dark) .cell::after {
    background: radial-gradient(
      270px circle at var(--mx, 50%) var(--my, 50%),
      rgba(255, 255, 255, 0.52) 0%,
      var(--el-glow-soft) 26%,
      transparent 64%
    );
  }
  .cell > * {
    position: relative;
    z-index: 2;
  }

  /* 06 \xB7 Stance Tabs \u2014 Sliding Glowing Blade Slider & Chromatic Afterimages */
  .tabs {
    position: relative;
    overflow: visible;
  }
  .tabs .tab-slider {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 4px;
    width: 96px;
    z-index: 1;
    border-radius: 4px 12px 4px 12px;
    background: var(--el-grad);
    border: 1.5px solid rgba(255, 255, 255, 0.72);
    box-shadow: 0 0 22px var(--el-glow), inset 0 1.5px 0 rgba(255, 255, 255, 0.55);
    pointer-events: none;
    transition:
      left 240ms cubic-bezier(0.18, 1.48, 0.34, 1),
      width 240ms cubic-bezier(0.18, 1.48, 0.34, 1),
      box-shadow 180ms ease;
  }
  .tabs .tab-ghost {
    position: absolute;
    top: 4px;
    bottom: 4px;
    z-index: 0;
    border-radius: 4px 12px 4px 12px;
    pointer-events: none;
    mix-blend-mode: screen;
  }
  .tabs button {
    position: relative;
    z-index: 3;
    background: transparent !important;
    border-color: transparent !important;
    box-shadow: none !important;
  }
  .tabs button[aria-selected="true"],
  .ac-body.dark .tabs button[aria-selected="true"],
  .tabs button[data-stance="volt"][aria-selected="true"],
  .tabs button[data-stance="void"][aria-selected="true"] {
    background: transparent !important;
    color: #ffffff !important;
    transform: translateY(-1px);
    box-shadow: none !important;
    text-shadow: var(--ink-stroke-sm), 0 0 14px var(--el-glow);
  }

  /* 07 \xB7 Command Input \u2014 Slanted Arcade Fighting-Game Typing Combo Counter */
  .ki-combo {
    position: absolute;
    top: -4px;
    right: 16px;
    z-index: 10;
    display: flex;
    align-items: baseline;
    gap: 5px;
    padding: 4px 17px 4px 12px;
    border-radius: 3px 12px 3px 12px;
    background: linear-gradient(125deg, rgba(16, 14, 34, 0.90) 0%, var(--el-deep) 65%, var(--el-pri) 100%);
    border: 2px solid rgba(255, 255, 255, 0.72);
    box-shadow: 0 0 20px var(--el-glow), inset 0 1px 0 rgba(255, 255, 255, 0.45);
    transform: skewX(-13deg) scale(0.55) translateY(8px);
    opacity: 0;
    pointer-events: none;
    transition: opacity 150ms ease, transform 180ms cubic-bezier(0.2, 1.85, 0.35, 1), box-shadow 180ms ease;
  }
  .ki-combo.show {
    opacity: 1;
    transform: skewX(-13deg) scale(1) translateY(0);
  }
  .ki-combo.pop {
    transform: skewX(-16deg) scale(1.22, 0.90) translateY(-3px);
    box-shadow: 0 0 32px var(--el-glow), 0 0 12px #ffffff;
  }
  .ki-combo.finisher {
    background: linear-gradient(120deg, #ffffff 0%, var(--el-hot) 28%, var(--el-sec) 72%, var(--el-pri) 100%);
    border-color: #ffffff;
    box-shadow: 0 0 36px var(--el-glow), 0 0 18px #ffffff;
  }
  .ki-combo .kc-lbl {
    font-family: var(--font-anime);
    font-style: italic;
    font-size: 10px;
    font-weight: 900;
    letter-spacing: 0.12em;
    color: var(--el-hot);
    text-shadow: var(--ink-stroke-sm);
  }
  .ki-combo .kc-num {
    font-family: var(--font-anime);
    font-style: italic;
    font-size: 24px;
    line-height: 1;
    font-weight: 900;
    color: #ffffff;
    text-shadow: var(--ink-stroke), 0 0 14px var(--el-glow);
  }
  .ki-combo .kc-hits {
    font-family: var(--font-anime);
    font-style: italic;
    font-size: 11px;
    font-weight: 900;
    letter-spacing: 0.08em;
    color: #ffffff;
    text-shadow: var(--ink-stroke-sm);
  }

  /* 10 \xB7 Cut-In Alert \u2014 Molten 14-deg Diagonal Katana Bisect Seam Flash */
  .nm .bisect-seam {
    position: absolute;
    left: -14%;
    right: -14%;
    top: 50%;
    height: 5px;
    z-index: 12;
    pointer-events: none;
    border-radius: 999px;
    background: linear-gradient(90deg, transparent 0%, var(--el-pri) 12%, #ffffff 48%, var(--el-sec) 86%, transparent 100%);
    box-shadow: 0 0 16px #ffffff, 0 0 30px var(--el-glow), 0 0 48px var(--el-pri);
    transform: translateY(-50%) rotate(-10.5deg) scaleX(0);
    opacity: 0;
  }
  .nm .toast.half {
    box-shadow: 0 0 22px var(--el-glow), inset 0 1px 0 rgba(255, 255, 255, 0.36);
  }

/* \u2500\u2500 drop-in overrides: a control is just its stage, no gallery card \u2500\u2500 */
.ac-body .cell { padding: 0; min-height: 0; transform: none; will-change: auto; }
.ac-body .cell::after { display: none; }
.ac-body .cell-head { display: none; }
.ac-body .line { display: none; }
:host([status]) .ac-body .line { display: block; }

/* demo-only parts: the gallery's preset buttons, and the dropzone's pretend file */
:host(:not([demo])) .ac-body :is(.meter-chips, .clash-chips, .seal-chips, .tp-chips, .parry-chips, .drop-chips, .copy-chips) { display: none !important; }
:host(:not([demo])) .ac-body .drop-file { visibility: hidden; pointer-events: none; }
:host(:not([demo])) .ac-body .nm-send { display: none; }
`;var Ot="../sounds/";function It(){let T=document.documentElement,e={dark:T.dataset.auraTheme==="dark",stepped:T.dataset.auraMotion==="twos",el:pe[T.dataset.auraElement]?T.dataset.auraElement:"arcane"},o=new Set,t=new Set,a=null;oe.base=new URL(Ot,import.meta.url),Ge(e.el),document.head.append(Object.assign(document.createElement("style"),{textContent:":where(html, body){overflow-x:clip}"}));let l=null,r=p=>{p.adoptedStyleSheets!==void 0&&typeof CSSStyleSheet=="function"&&"replaceSync"in CSSStyleSheet.prototype?(l||(l=new CSSStyleSheet,l.replaceSync(qe)),p.adoptedStyleSheets=[l]):p.prepend(Object.assign(document.createElement("style"),{textContent:qe}))},c=p=>p==="thunder"?1:p==="solar"?2:0,n=()=>{for(let p of t)p({...e})};function i(p){e.dark=p==="dark"||p===!0;for(let k of o)k._applyTheme();a?.setTheme(e.dark),n()}function b(p){e.stepped=p==="twos"||p===!0;for(let k of o)k._applyMotion();a&&(a.stepped=e.stepped),n()}function g(p,{wave:k=!1}={}){let x=pe[e.el],h=Ge(p);e.el=h.id;for(let u of o)u._applyElement(h);return a?.setElement(h,{wave:k&&x.id!==h.id}),x.id!==h.id&&oe.elementShift?.(h.id),n(),h.id}let s=".unleash, .meter .pill, .tp, .tabs, .ki input, .seal-btn, .toast, .drop-zone, .drop-verified, .copy-bar";function y(){a&&a.trackPills([...o].flatMap(p=>[...p.shadowRoot.querySelectorAll(s)]))}function m(p=!0){return p&&!a?(a=new Le,a.setSolo(!1),a.setTheme(e.dark),a.stepped=e.stepped,a.setElement(pe[e.el]),y()):!p&&a&&(a.cv?.remove(),a.ok=!1,a=null),!!a}return addEventListener("resize",()=>{for(let p of o)p._layout();a&&(a.rectsDirty=!0)}),{version:"1.0.0",ELEMENTS:pe,ELEMENT_KEYS:st,state:e,sound:oe,instances:o,adopt:r,elStyleIdx:c,trackPills:y,setTheme:i,setMotion:b,setElement:g,get theme(){return e.dark?"dark":"paper"},get motion(){return e.stepped?"twos":"smooth"},get element(){return e.el},get muted(){return oe.muted},set muted(p){oe.muted=!!p,n()},field:m,get fieldOn(){return!!a},get glass(){return a},sounds(p){oe.base=new URL(p,document.baseURI),oe._loading=!1,oe.buffers?.clear?.(),oe.ctx&&oe._loadSamples(oe.ctx)},on(p){return t.add(p),()=>t.delete(p)},AuraLayer:Ce,registerAura:et,VfxCanvas:Me,spawnSfx:pt,mountLiveSfx:ft,getElement:lt}}var I=window.AuraClash||=It();function _t(T){return new Proxy(document,{get(e,o){if(o==="getElementById")return a=>T.getElementById(a);if(o==="querySelector")return a=>T.querySelector(a);if(o==="querySelectorAll")return a=>T.querySelectorAll(a);let t=Reflect.get(e,o);return typeof t=="function"?t.bind(e):t}})}var De=class extends HTMLElement{connectedCallback(){if(this._built){I.instances.add(this),I.trackPills();return}this._built=!0;let e=this.constructor,o=this.attachShadow({mode:"open"});I.adopt(o);let t=this._body=document.createElement("div");t.className="ac-body",t.innerHTML=`<section class="cell" data-k="${e.key}">${e.markup}</section><p class="sr" aria-live="polite"></p>`,o.append(t),this._cell=t.firstElementChild,this._live=t.lastElementChild,this._auras=[],this._fxs=[],this._layouts=[],I.instances.add(this),this._applyTheme(),this._applyMotion(),t.dataset.el=I.state.el;let a={},l=this,r={root:o,body:t,cell:this._cell,host:this,document:_t(o),soloKey:this.hasAttribute("featured")?e.key:null,state:I.state,ELEMENTS:I.ELEMENTS,getElement:I.getElement,elStyleIdx:I.elStyleIdx,sound:I.sound,spawnSfx:I.spawnSfx,mountLiveSfx:I.mountLiveSfx,layoutCallbacks:this._layouts,api:new Proxy(a,{set(n,i,b){n[i]=b;for(let[g,s]of Object.entries(Object.getOwnPropertyDescriptors(b)))g in e.prototype&&!(g in HTMLElement.prototype)||g in HTMLElement.prototype&&g!=="focus"&&g!=="blur"||Object.defineProperty(l,g,{...s,configurable:!0});return!0}}),makeAura:(n,i)=>{let b=I.registerAura(new I.AuraLayer(n,i));return b.dark=I.state.dark,b.stepped=I.state.stepped,b._followEl=i?.followElement!==!1,b._followEl&&I.ELEMENTS[I.state.el]&&b.setPalette(I.ELEMENTS[I.state.el].aura),i?.mode==="brushRibbon"&&(b.p2=I.elStyleIdx(I.state.el)),this._auras.push(b),b},makeFx:(n,i)=>{let b=new I.VfxCanvas(n,i);return b.dark=I.state.dark,b.stepped=I.state.stepped,this._fxs.push(b),b},shake(n,i=6,b=260){n?.animate([{transform:`translate(${i}px, ${-i*.7}px)`},{transform:`translate(${-i*.9}px, ${i*.6}px)`},{transform:`translate(${i*.65}px, ${i*.4}px)`},{transform:`translate(${-i*.4}px, ${-i*.3}px)`},{transform:"translate(0, 0)"}],{duration:b,easing:"linear"})},flashHot:(n,i=900)=>{n?.classList.add("hot"),this.classList.add("aura-hot"),this.style.zIndex="6",clearTimeout(this._hotTimer),this._hotTimer=setTimeout(()=>{n?.classList.remove("hot"),this.classList.remove("aura-hot"),this.style.zIndex=""},i)},rgbRecoil(n){n&&(n.classList.remove("rgb-hit"),n.offsetWidth,n.classList.add("rgb-hit"),clearTimeout(n._rgbTimer),n._rgbTimer=setTimeout(()=>n.classList.remove("rgb-hit"),155))},emit:(n,i)=>this.dispatchEvent(new CustomEvent(n,{detail:i,bubbles:!0,composed:!0})),announce:n=>{this._live.textContent="",requestAnimationFrame(()=>{this._live.textContent=n})}};this._ctx=r;let c=this._cell.querySelector(".line");c&&new MutationObserver(()=>this.dispatchEvent(new CustomEvent("aura-status",{detail:c.textContent,bubbles:!0,composed:!0}))).observe(c,{childList:!0,characterData:!0,subtree:!0}),this.setup(r),this.bridge?.(r),new ResizeObserver(()=>this._layout()).observe(this),I.trackPills()}disconnectedCallback(){I.instances.delete(this),I.trackPills()}_layout(){cancelAnimationFrame(this._lr),this._lr=requestAnimationFrame(()=>{for(let e of this._layouts)e();I.glass&&(I.glass.rectsDirty=!0)})}_applyTheme(){this._body?.classList.toggle("dark",I.state.dark);for(let e of this._auras||[])e.dark=I.state.dark;for(let e of this._fxs||[])e.dark=I.state.dark}_applyMotion(){for(let e of this._auras||[])e.stepped=I.state.stepped;for(let e of this._fxs||[])e.stepped=I.state.stepped}_applyElement(e){if(!this._body)return;this._body.dataset.el=e.id;for(let t of this._auras)t._followEl!==!1&&t.setPalette(e.aura),t.mode===8&&(t.p2=I.elStyleIdx(e.id));let o=["dv-cr-0","dv-cr-1","dv-cr-2"].map(t=>this.shadowRoot.getElementById(t));[e.hex.crest0,e.hex.crest1,e.hex.crest2].forEach((t,a)=>o[a]?.setAttribute("stop-color",t)),this.onElement?.(e)}};function dt(T,e){return customElements.get(T)||customElements.define(T,e),e}var Be=`#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID & 1) * 2 - 1, (gl_VertexID & 2) - 1);
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}`,Ut=`#version 300 es
precision highp float;
in vec2 vUv;
layout(location = 0) out vec4 oScene;
layout(location = 1) out vec4 oGlow;

uniform vec2 uRes;
uniform float uTime;
uniform float uDark;
uniform float uStanceA;
uniform float uCleaveU;
uniform float uCopiedA;

uniform int uBoltCount;
uniform int uFlareCount;
uniform sampler2D uBoltTex;
uniform sampler2D uFlareTex;
uniform vec3 uElPri;
uniform vec3 uElSec;
uniform vec3 uElDeep;
uniform vec3 uElHot;
uniform vec3 uElInk;
uniform vec3 uElArc;

// --- Fast 2D Simplex Noise + FBM ---
vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
float fbm2(vec2 p) {
  float v = 0.0, a = 0.55;
  mat2 r = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 2; i++) {
    v += a * (0.5 + 0.5 * snoise(p));
    p = r * p * 2.04 + vec2(9.2, 4.7);
    a *= 0.5;
  }
  return v;
}
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
vec2 rot2(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}
float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(0.0001, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h);
}
float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Porter-Duff safe blend onto sc (never darkens transparent Warm Paper toward black!)
void overMix(inout vec4 sc, vec3 col, float a) {
  if (a <= 0.001) return;
  float ac = clamp(a, 0.0, 1.0);
  sc.rgb = mix(sc.a > 0.001 ? sc.rgb : col, col, ac);
  sc.a = max(sc.a, ac);
}

// Evaluate GPU HDR SDF Lightning segments (layer 0: cyan ground-arc, layer 1: fine gold forks)
vec3 evalBolts(vec2 p, float layerFilter, float tStep, bool includeFlares) {
  if (uBoltCount <= 0 && (!includeFlares || uFlareCount <= 0)) return vec3(0.0);
  vec2 warp = vec2(
    snoise(p * 0.064 + vec2(tStep * 3.7, tStep * 1.9)),
    snoise(p * 0.064 + vec2(-tStep * 2.9 + 19.3, tStep * 4.1))
  );
  vec2 pw = p + warp * 1.5;

  float coreAcc = 0.0;
  float sheathAcc = 0.0;
  float auraAcc = 0.0;

  for (int i = 0; i < 96; i++) {
    if (i >= uBoltCount) break;
    vec4 ab = texelFetch(uBoltTex, ivec2(i, 0), 0);
    vec4 pr = texelFetch(uBoltTex, ivec2(i, 1), 0);
    if (abs(pr.w - layerFilter) > 0.25) continue;

    vec2 a = ab.xy;
    vec2 b = ab.zw;
    vec2 lo = min(a, b) - 96.0;
    vec2 hi = max(a, b) + 96.0;
    if (p.x < lo.x || p.x > hi.x || p.y < lo.y || p.y > hi.y) continue;

    vec2 ba = b - a;
    float ba2 = max(dot(ba, ba), 0.001);
    float hu = clamp(dot(p - a, ba) / ba2, 0.0, 1.0);
    float du = length((p - a) - ba * hu);
    float hw0 = clamp(dot(pw - a, ba) / ba2, 0.0, 1.0);
    float dw = length((pw - a) - ba * hw0);

    float w = mix(pr.x, pr.y, hu);
    float tipPin = smoothstep(0.0, 1.35, w);
    float df = mix(du, dw, tipPin * 0.65);
    float inten = pr.z;

    float hw = max(0.22, w * 0.5);
    float cVal = smoothstep(hw * 0.96 + 0.42, hw * 0.14, df) * inten * smoothstep(0.04, 0.55, w + 0.12);
    float sRad = hw * 1.24 + mix(2.2, 2.8, uDark);
    float sVal = smoothstep(sRad + 1.15, hw * 0.55, df) * inten;
    float radFade = smoothstep(88.0, 16.0, df);
    float aVal = (1.0 / (1.0 + pow(df / (hw * 1.4 + 3.6), 1.8))) * radFade * inten * smoothstep(0.04, 1.0, w + 0.35);

    coreAcc += cVal;
    sheathAcc = max(sheathAcc, sVal) + sVal * 0.14;
    auraAcc += aVal * 0.52;
  }

  if (includeFlares) {
    for (int j = 0; j < 16; j++) {
      if (j >= uFlareCount) break;
      vec4 fl = texelFetch(uFlareTex, ivec2(j, 0), 0);
      if (fl.w <= 0.01) continue;
      vec2 q = p - fl.xy;
      float r = max(2.0, fl.z);
      float dist = length(q);
      if (dist > r * 4.5) continue;
      float fFade = smoothstep(r * 4.2, r * 1.15, dist);
      float starH = exp(-abs(q.y) / (r * 0.09 + 0.35)) * exp(-abs(q.x) / (r * 0.88));
      float starV = exp(-abs(q.x) / (r * 0.09 + 0.35)) * exp(-abs(q.y) / (r * 0.88));
      float orb = exp(-(dist * dist) / (r * r * 0.25));
      coreAcc += (orb * 1.15 + (starH + starV) * 0.56) * fFade * fl.w;
      sheathAcc += (orb * 0.95 + (starH + starV) * 0.86) * fFade * fl.w;
      auraAcc += exp(-dist / (r * 0.72)) * fFade * fl.w * 0.74;
    }
  }

  return vec3(coreAcc, sheathAcc, auraAcc);
}

void compositeBoltLayer(vec3 lf, vec3 coreCol, vec3 outCol, vec3 glowCol, vec3 inkCol, float alphaMask, inout vec4 sc, inout vec3 glw) {
  if (alphaMask <= 0.005) return;
  float cE = lf.x * alphaMask;
  float sE = lf.y * alphaMask;
  float aE = lf.z * alphaMask;
  if (cE + sE + aE < 0.004) return;

  if (uDark > 0.5) {
    vec3 hdr = coreCol * (cE * 4.0) + outCol * (sE * 2.1) + glowCol * (aE * 0.95);
    float cov = clamp(max(cE * 1.35, sE * 0.96) + aE * 0.28, 0.0, 1.0);
    sc.rgb = mix(sc.rgb, hdr, cov) + hdr * 0.38 * alphaMask;
    sc.a = max(sc.a, cov);
    glw += coreCol * (cE * 1.8) + outCol * (sE * 1.35) + glowCol * (aE * 0.92);
  } else {
    float auraCov = clamp(aE * 0.32, 0.0, 0.44);
    float inkCov  = clamp(smoothstep(0.14, 0.42, sE), 0.0, 0.92);
    float outCov  = clamp(smoothstep(0.32, 0.76, sE) * 1.15, 0.0, 1.0);
    float coreCov = clamp(cE * 1.34, 0.0, 1.0);
    overMix(sc, glowCol * 1.06, auraCov * (1.0 - inkCov));
    overMix(sc, inkCol, inkCov * (1.0 - outCov));
    overMix(sc, outCol * 1.10, outCov);
    overMix(sc, coreCol * 1.32, coreCov);
    glw += outCol * (sE * 0.72 + aE * 0.44) + coreCol * (cE * 0.32);
  }
}

void main() {
  vec2 p = (vUv - 0.5) * uRes;
  p.y = -p.y;

  vec2 edgeD = (uRes * 0.5 - abs(p)) / 36.0;
  float edgeMask = smoothstep(0.0, 1.0, min(edgeD.x, edgeD.y));

  vec4 sc = vec4(0.0);
  vec3 glw = vec3(0.0);
  float t = uTime;
  float tStep = floor(t * 14.0);

  // =========================================================================
  // STAGE 01 \xB7 THUNDERCLAP STANCE (CONCENTRIC CYAN FLOOR RING + GROUND-ARC BOLTS!)
  // =========================================================================
  if (uStanceA > 0.01) {
    float st = uStanceA;
    vec2 fc = vec2(-22.0, 96.0);
    vec2 fq = p - fc;

    // 1. Soft upward volumetric element floor bounce tightly localized above the floor ring!
    float vUp = exp(-pow(fq.x / 88.0, 2.0)) * (1.0 - smoothstep(-8.0, 14.0, fq.y)) * smoothstep(-96.0, -10.0, fq.y) * st;
    if (vUp > 0.004) {
      vec3 bC = mix(uElPri, mix(uElPri, uElHot, 0.14), uDark);
      if (uDark > 0.5) {
        sc.rgb += bC * (vUp * 0.34);
        sc.a = max(sc.a, clamp(vUp * 0.38, 0.0, 1.0));
        glw += bC * (vUp * 0.65);
      } else {
        overMix(sc, bC, vUp * 0.14);
        glw += bC * (vUp * 0.18);
      }
    }

    // 2. Three nested 3D perspective electric floor rings (5:1 foreshortened, strictly bounded!)
    float pulse = 0.97 + 0.03 * sin(t * 12.0);
    vec2 rOuter = vec2(114.0, 22.5) * pulse;
    vec2 rMid   = vec2( 76.0, 15.0) * pulse;
    vec2 rInner = vec2( 36.0,  7.2) * (0.95 + 0.05 * cos(t * 15.0));

    float ellNorm = length(fq / rOuter);
    if (ellNorm < 1.65) {
      float ringBound = 1.0 - smoothstep(1.12, 1.60, ellNorm);
      float dR1 = abs(length(fq / rOuter) - 1.0) * (1.0 / max(0.0001, length(fq / (rOuter * rOuter))));
      float dR2 = abs(length(fq / rMid)   - 1.0) * (1.0 / max(0.0001, length(fq / (rMid * rMid))));
      float dR3 = abs(length(fq / rInner) - 1.0) * (1.0 / max(0.0001, length(fq / (rInner * rInner))));

      float r1 = (1.0 - smoothstep(1.0, 4.2, dR1)) * ringBound * st;
      float r2 = (1.0 - smoothstep(0.9, 3.4, dR2)) * ringBound * st;
      float r3 = (1.0 - smoothstep(0.7, 2.6, dR3)) * ringBound * st;
      float rCore = max(1.0 - smoothstep(0.3, 1.9, dR1), max(1.0 - smoothstep(0.25, 1.5, dR2), 1.0 - smoothstep(0.2, 1.3, dR3))) * ringBound * st;
      float rAll = max(r1, max(r2, r3));
      float dMin = min(dR1, min(dR2, dR3));
      float rHalo = exp(-dMin / 8.5) * (1.0 - smoothstep(6.0, 34.0, dMin)) * ringBound * st;

      if (rAll > 0.005 || rHalo > 0.005) {
        vec3 ringCol = mix(uElPri * 0.94, mix(uElPri, uElHot, 0.16), uDark);
        if (uDark > 0.5) {
          sc.rgb += ringCol * (rHalo * 0.65 + rAll * 1.85) + (uElHot * 3.2) * rCore;
          sc.a = max(sc.a, clamp(rAll * 0.96 + rHalo * 0.42, 0.0, 1.0));
          glw += ringCol * (rHalo * 1.15 + rAll * 1.75) + mix(uElPri, uElHot, 0.55) * (rCore * 2.1);
        } else {
          float inkRing = (1.0 - smoothstep(3.2, 5.2, dMin)) * ringBound * st * 0.62;
          overMix(sc, uElDeep * 1.1, inkRing);
          overMix(sc, ringCol * 1.08, clamp(rAll * 0.96, 0.0, 1.0));
          overMix(sc, uElHot * 1.32, clamp(rCore * 0.92, 0.0, 1.0));
          glw += ringCol * (rAll * 0.68 + rHalo * 0.32);
        }
      }
    }

    // 3. Layer 0: Hero primary lightning grounding from above into floor ring!
    vec3 lfCyan = evalBolts(p, 0.0, tStep, true);
    vec3 cCore = uElHot;
    vec3 cOut  = uDark > 0.5 ? mix(uElPri, uElHot, 0.12) : uElPri * 0.92;
    vec3 cGlow = uDark > 0.5 ? uElPri : mix(uElPri, uElHot, 0.14);
    vec3 cInk  = uElInk;
    compositeBoltLayer(lfCyan, cCore, cOut, cGlow, cInk, st, sc, glw);

    // 4. Layer 1: Secondary razor-thin accent lightning forks!
    vec3 lfGold = evalBolts(p, 1.0, tStep, false);
    vec3 gCore = uElHot;
    vec3 gOut  = uDark > 0.5 ? mix(uElSec, uElHot, 0.10) : uElSec * 0.92;
    vec3 gGlow = uElSec;
    vec3 gInk  = uElInk;
    compositeBoltLayer(lfGold, gCore, gOut, gGlow, gInk, st, sc, glw);
  }

  // =========================================================================
  // STAGE 02 \xB7 THUNDERCLAP FLASH-CLEAVE (HORIZONTAL LASER SMEAR + ORBITAL SLASH ARCS + Z-CLEAVE!)
  // =========================================================================
  if (uCleaveU >= 0.0 && uCleaveU < 1.0) {
    float u = uCleaveU;
    float env = (u < 0.06) ? (u / 0.06) : (1.0 - pow(max(0.0, (u - 0.52) / 0.48), 1.55));
    float sweepEase = 1.0 - pow(1.0 - min(1.0, u * 3.8), 3.0);

    // --- PASS 2A: BLINDING HORIZONTAL LASER SPEED-SMEAR ACROSS COPY BAR! ---
    float smEnv = (u < 0.045) ? (u / 0.045) : (1.0 - pow(max(0.0, (u - 0.36) / 0.64), 1.4));
    if (smEnv > 0.01 && abs(p.y) < 42.0) {
      float halfLen = mix(110.0, 295.0, sweepEase);
      float xNorm = abs(p.x + 12.0) / max(1.0, halfLen);
      float taper = pow(max(0.0, 1.0 - xNorm), 1.35);
      float f0 = exp(-pow(p.y / (5.2 * taper + 0.55), 2.0));
      float f1 = exp(-pow((p.y + 8.5) / (2.4 * taper + 0.35), 2.0)) * 0.72;
      float f2 = exp(-pow((p.y - 8.0) / (2.5 * taper + 0.35), 2.0)) * 0.76;
      float f3 = exp(-pow((p.y + 15.5) / (1.5 * taper + 0.28), 2.0)) * 0.46;
      float f4 = exp(-pow((p.y - 14.5) / (1.5 * taper + 0.28), 2.0)) * 0.46;
      float streak = clamp((f0 * 1.25 + f1 + f2 + f3 + f4) * taper * smEnv, 0.0, 1.4);
      float coreH = clamp(exp(-pow(p.y / (2.2 * taper + 0.3), 2.0)) * taper * smEnv, 0.0, 1.0);
      if (streak > 0.005) {
        vec3 sCol = uDark > 0.5 ? mix(uElPri, uElHot, 0.14) : uElPri * 0.94;
        if (uDark > 0.5) {
          sc.rgb += sCol * (streak * 1.95) + (uElHot * 3.8) * coreH;
          sc.a = max(sc.a, clamp(streak * 0.94, 0.0, 1.0));
          glw += sCol * (streak * 1.85) + mix(uElPri, uElHot, 0.55) * (coreH * 2.8);
        } else {
          overMix(sc, sCol * 1.08, clamp(streak * 0.90, 0.0, 0.96));
          overMix(sc, uElHot * 1.38, clamp(coreH * 0.95, 0.0, 1.0));
          glw += sCol * (streak * 0.72 + coreH * 0.45);
        }
      }
    }

    // --- PASS 2B: DUAL COUNTER-CURVED ANIME CEL-SHADED ORBITAL SLASH RIBBONS! ---
    if (env > 0.01) {
      float arcSpin = u * 0.85;
      vec2 ap = rot2(p - vec2(4.0, 2.0), 0.38 - arcSpin * 0.30);
      vec2 eR1 = vec2(196.0, 96.0) * (0.82 + 0.22 * sweepEase);
      vec2 eR2 = vec2(170.0, 74.0) * (0.84 + 0.20 * sweepEase);

      float eNorm1 = length(ap / eR1);
      float eNorm2 = length(ap / eR2);
      if (eNorm1 < 1.45 && eNorm2 > 0.55) {
        float eAng = atan(ap.y / eR1.y, ap.x / eR1.x);
        float sD1 = (eNorm1 - 1.0) / max(0.0001, length(ap / (eR1 * eR1)));
        float sD2 = (eNorm2 - 1.0) / max(0.0001, length(ap / (eR2 * eR2)));
        float flk = snoise(vec2(eAng * 5.0 + u * 6.0, 2.3)) * 2.2;

        float a1 = mod(eAng + 3.05 + 6.283185, 6.283185);
        float span1 = smoothstep(0.0, 0.55, a1) * (1.0 - smoothstep(1.95, 2.85, a1));
        float w1 = (11.0 * pow(span1, 0.72) + 0.15) * env;

        float a2 = mod(eAng - 0.12 + 6.283185, 6.283185);
        float span2 = smoothstep(0.0, 0.55, a2) * (1.0 - smoothstep(1.90, 2.80, a2));
        float w2 = (10.5 * pow(span2, 0.72) + 0.15) * env;

        float a3 = mod(eAng - 0.55 + 6.283185, 6.283185);
        float span3 = smoothstep(0.0, 0.40, a3) * (1.0 - smoothstep(1.30, 2.05, a3));
        float w3 = (4.2 * pow(span3, 0.75) + 0.15) * env;

        float d1 = abs(sD1 + flk * 0.35);
        float d2 = abs(sD2 - flk * 0.35);
        float d3 = abs(sD1 - 13.5);

        float m1 = (1.0 - smoothstep(max(0.2, w1 * 0.72), w1 + 1.2, d1)) * step(0.015, span1);
        float m2 = (1.0 - smoothstep(max(0.2, w2 * 0.72), w2 + 1.2, d2)) * step(0.015, span2);
        float m3 = (1.0 - smoothstep(max(0.2, w3 * 0.65), w3 + 1.1, d3)) * step(0.015, span3);

        float lead1 = smoothstep(w1 * 0.35, -w1 * 0.55, sD1) * m1;
        float lead2 = smoothstep(w2 * 0.35, -w2 * 0.55, sD2) * m2;
        float arcM = max(m1, max(m2, m3));
        float leadM = max(lead1, lead2);

        if (arcM > 0.005) {
          vec3 backC = uElArc;
          vec3 leadC = uElSec;
          vec3 hotC  = uElHot;
          if (uDark > 0.5) {
            vec3 aCol = mix(backC, leadC, clamp(leadM * 1.15, 0.0, 1.0));
            sc.rgb = mix(sc.rgb, aCol * 1.95, clamp(arcM * 0.92, 0.0, 1.0)) + hotC * (pow(leadM, 2.2) * 1.6);
            sc.a = max(sc.a, clamp(arcM * 0.96, 0.0, 1.0));
            glw += mix(backC, leadC, leadM) * (arcM * 1.35) + hotC * (pow(leadM, 2.0) * 0.95);
          } else {
            float backInk1 = smoothstep(w1 * 0.35, w1 * 0.75, sD1) * (1.0 - smoothstep(w1 + 0.5, w1 + 3.2, sD1)) * step(0.04, span1);
            float backInk2 = smoothstep(w2 * 0.35, w2 * 0.75, sD2) * (1.0 - smoothstep(w2 + 0.5, w2 + 3.2, sD2)) * step(0.04, span2);
            float thinIn1  = (1.0 - smoothstep(0.0, 1.5, abs(sD1 + w1 * 0.85))) * step(0.08, span1);
            float thinIn2  = (1.0 - smoothstep(0.0, 1.5, abs(sD2 + w2 * 0.85))) * step(0.08, span2);
            vec3 celFill = mix(backC, leadC, smoothstep(0.28, 0.55, leadM));
            celFill = mix(celFill, hotC * 1.18, smoothstep(0.72, 0.92, leadM));
            overMix(sc, celFill, clamp(arcM * 0.96, 0.0, 1.0));
            overMix(sc, uElInk * 0.65, clamp(max(max(backInk1, backInk2), max(thinIn1, thinIn2) * 0.75), 0.0, 0.96));
            glw += leadC * (arcM * 0.42 + leadM * 0.28);
          }
        }
      }
    }

    // --- PASS 2C: BLAZING HDR Z-LIGHTNING CLEAVE AURA & ANAMORPHIC FLARE! ---
    if (env > 0.01) {
      float zSc = 0.74 + 0.32 * sweepEase;
      vec2 z0 = vec2(-64.0, -48.0) * zSc;
      vec2 z1 = vec2( 78.0, -78.0) * zSc;
      vec2 z2 = vec2(-78.0,  78.0) * zSc;
      vec2 z3 = vec2( 62.0,  46.0) * zSc;

      float dZ1 = sdSegment(p, z0, z1);
      float dZ2 = sdSegment(p, z1, z2);
      float dZ3 = sdSegment(p, z2, z3);
      float dZ = min(dZ2 * 0.88, min(dZ1, dZ3));

      float zGlow = exp(-dZ / 15.0) * (1.0 - smoothstep(10.0, 74.0, dZ)) * env;
      float zHot  = (1.0 - smoothstep(1.5, 10.5, dZ)) * env;

      vec2 fp = p;
      float fH = exp(-abs(fp.y) / 3.0) * exp(-abs(fp.x) / (118.0 * env + 1.0)) * (1.0 - smoothstep(85.0, 260.0, abs(fp.x)));
      float fC = exp(-dot(fp, fp) / 620.0);
      float fl = (fH * 1.15 + fC * 1.30) * env;

      if (uDark > 0.5) {
        sc.rgb += uElSec * (zGlow * 1.35) + (uElHot * 3.8) * (zHot * 0.82 + fC * 0.90);
        sc.a = max(sc.a, clamp(zHot * 0.90 + zGlow * 0.50 + fl * 0.58, 0.0, 1.0));
        glw += uElSec * (zGlow * 1.70 + zHot * 2.0) + (uElHot * 2.5) * fl;
      } else {
        overMix(sc, uElSec, clamp(zGlow * 0.40, 0.0, 0.48));
        overMix(sc, uElHot * 1.32, clamp(zHot * 0.72, 0.0, 0.82));
        glw += uElSec * (zGlow * 0.58 + zHot * 0.78 + fl * 0.50);
      }
    }

    // --- PASS 2D: 16 FLYING SPARK NEEDLES BURSTING OFF THE CLEAVE! ---
    if (env > 0.02) {
      for (int k = 0; k < 16; k++) {
        float fk = float(k);
        float sa = hash11(fk * 13.7 + 1.2) * 6.283185;
        float dist0 = 32.0 + hash11(fk * 23.1) * 38.0;
        float dist1 = dist0 + (82.0 + hash11(fk * 31.7) * 76.0) * sweepEase;
        vec2 sp = vec2(cos(sa) * dist1 * 1.28, sin(sa) * dist1 * 0.58);
        vec2 dq = rot2(p - sp, -sa);
        float sLen = 8.0 + hash11(fk * 41.3) * 10.0;
        float sWid = 1.7 + hash11(fk * 19.9) * 1.1;
        if (abs(dq.x) > sLen * 1.8 || abs(dq.y) > sWid * 3.5) continue;
        float sm = exp(-pow(dq.x / sLen, 2.0)) * exp(-pow(dq.y / sWid, 2.0)) * env;
        if (sm > 0.01) {
          vec3 sCol = mix(uElArc, uElHot * 1.25, sm);
          if (uDark > 0.5) {
            sc.rgb += sCol * (sm * 2.2);
            sc.a = max(sc.a, clamp(sm * 0.95, 0.0, 1.0));
            glw += uElSec * (sm * 1.6);
          } else {
            overMix(sc, sCol, clamp(sm * 0.92, 0.0, 1.0));
            glw += uElSec * (sm * 0.55);
          }
        }
      }
    }
  }

  // =========================================================================
  // STAGE 03 \xB7 COPIED \xB7 EMBER AFTERGLOW (WHISPER-THIN HEAT-HAZE + BACKLIT ELEMENT BOKEH!)
  // =========================================================================
  if (uCopiedA > 0.01) {
    float ca = uCopiedA;

    if (p.y < -4.0 && p.y > -172.0 && abs(p.x - 24.0) < 190.0) {
      vec2 hp = vec2((p.x - 24.0) * 0.020, p.y * 0.018 + t * 0.46);
      float w1 = fbm2(hp + vec2(fbm2(hp * 1.55 + vec2(3.4, t * 0.28)), 0.0) * 1.05);
      float w2 = fbm2(hp * 1.40 - vec2(4.2, -t * 0.38));
      float hEnv = (1.0 - smoothstep(-28.0, -6.0, p.y)) * smoothstep(-168.0, -56.0, p.y) * (1.0 - smoothstep(52.0, 185.0, abs(p.x - 24.0)));
      float biasR = 0.45 + 0.55 * smoothstep(-75.0, 95.0, p.x);
      float haze = smoothstep(0.32, 0.74, w1 * 0.65 + w2 * 0.35) * hEnv * biasR * ca;
      if (haze > 0.004) {
        vec3 hCol = uDark > 0.5 ? mix(vec3(0.42, 0.46, 0.62), uElPri, 0.24) : mix(vec3(0.76, 0.66, 0.62), uElSec, 0.18);
        if (uDark > 0.5) {
          sc.rgb += hCol * (haze * 0.46);
          sc.a = max(sc.a, clamp(haze * 0.48, 0.0, 1.0));
        } else {
          overMix(sc, hCol, haze * 0.30);
        }
      }
    }

    for (int i = 0; i < 24; i++) {
      float fi = float(i);
      float x0 = (hash11(fi * 17.3 + 1.1) - 0.44) * 310.0;
      float spd = 0.12 + hash11(fi * 23.7 + 2.3) * 0.18;
      float lift = fract(hash11(fi * 31.1 + 3.7) + t * spd);
      float sway = sin(t * 2.1 + fi * 1.9) * (6.0 + hash11(fi * 11.3) * 12.0);
      vec2 bp = vec2(x0 + sway, -14.0 - lift * 150.0);
      float br = (3.4 + hash11(fi * 41.9) * 9.2) * (0.72 + 0.36 * sin(lift * 3.14159));
      float bd = length(p - bp);
      if (bd > br * 2.5) continue;
      float bFade = 1.0 - smoothstep(br * 0.55, br * 2.4, bd);
      float lifeF = sin(lift * 3.14159) * ca * bFade;
      float kind = mod(fi, 3.0);
      float softDisc = exp(-(bd * bd) / (br * br * 0.54));
      float hotCore  = exp(-(bd * bd) / (br * br * 0.14));
      float orb = (softDisc * 0.66 + hotCore * 0.62) * lifeF;
      vec3 bCol = kind < 1.0 ? uElSec : (kind < 2.0 ? uElArc : mix(uElSec, uElHot, 0.45));
      vec3 bHot = uElHot * 1.32;
      vec3 orbCol = mix(bCol, bHot, hotCore);
      if (uDark > 0.5) {
        sc.rgb += orbCol * (orb * 0.86);
        sc.a = max(sc.a, clamp(orb * 0.86, 0.0, 1.0));
        glw += bCol * (orb * 1.05);
      } else {
        overMix(sc, orbCol, clamp(orb * 0.68, 0.0, 0.84));
        glw += bCol * (orb * 0.36);
      }
    }

    for (int s = 0; s < 8; s++) {
      float fs = float(s);
      float lift = fract(hash11(fs * 29.3 + 4.1) + t * (0.28 + hash11(fs * 9.7) * 0.22));
      float sx = 64.0 + (hash11(fs * 13.1) - 0.35) * 138.0 + lift * 22.0;
      float sy = -18.0 - lift * 96.0;
      vec2 dq = rot2(p - vec2(sx, sy), -1.18);
      if (abs(dq.x) > 14.0 || abs(dq.y) > 4.0) continue;
      float sm = exp(-pow(dq.x / 7.5, 2.0)) * exp(-pow(dq.y / 1.15, 2.0)) * sin(lift * 3.14159) * ca;
      if (sm > 0.01) {
        vec3 sc2 = mix(uElSec, uElHot, 0.45) * 1.25;
        if (uDark > 0.5) {
          sc.rgb += sc2 * (sm * 1.9);
          sc.a = max(sc.a, clamp(sm * 0.92, 0.0, 1.0));
          glw += uElSec * (sm * 1.3);
        } else {
          overMix(sc, uElSec, clamp(sm * 0.85, 0.0, 0.94));
          glw += uElSec * (sm * 0.45);
        }
      }
    }
  }

  sc *= edgeMask;
  glw *= edgeMask;

  oScene = vec4(sc.rgb * sc.a, sc.a);
  oGlow = vec4(glw, 1.0);
}`,Ht=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uOff;
void main() {
  vec2 o = uTexel * uOff;
  vec4 c = texture(uTex, vUv) * 0.36;
  c += texture(uTex, vUv + vec2( o.x,  o.y)) * 0.16;
  c += texture(uTex, vUv + vec2(-o.x,  o.y)) * 0.16;
  c += texture(uTex, vUv + vec2( o.x, -o.y)) * 0.16;
  c += texture(uTex, vUv + vec2(-o.x, -o.y)) * 0.16;
  fragColor = c;
}`,Nt=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
vec3 hotSample(vec2 uv) {
  vec3 c = texture(uTex, uv).rgb;
  float peak = max(c.r, max(c.g, c.b));
  float keep = smoothstep(1.30, 2.50, peak);
  return c * keep;
}
void main() {
  vec3 acc = hotSample(vUv) * 0.22;
  float w[6] = float[6](0.17, 0.13, 0.09, 0.055, 0.03, 0.015);
  for (int i = 1; i <= 6; i++) {
    float dx = float(i) * 3.2 * uTexel.x;
    acc += (hotSample(vUv + vec2(dx, 0.0)) + hotSample(vUv - vec2(dx, 0.0))) * w[i - 1];
  }
  fragColor = vec4(acc, 1.0);
}`,Gt=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uScene;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform sampler2D uBloom3;
uniform sampler2D uBloom4;
uniform sampler2D uStreak;
uniform vec2 uRes;
uniform float uDark;
uniform float uShockU;

vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec2 uv = vUv;
  vec2 dCenter = uv - 0.5;
  float r = length(dCenter);
  vec2 dir = r > 0.0001 ? dCenter / r : vec2(0.0);

  float ca = 0.0;
  if (uShockU > 0.001 && uShockU < 1.0) {
    float waveR = uShockU * 0.44;
    float band = exp(-pow((r - waveR) / 0.06, 2.0)) * (1.0 - uShockU);
    uv -= dir * band * 0.009;
    ca = band * 0.0055;
  }

  vec4 sc;
  if (ca > 0.0002) {
    vec4 scR = texture(uScene, uv + dir * ca);
    vec4 scG = texture(uScene, uv);
    vec4 scB = texture(uScene, uv - dir * ca);
    sc = vec4(scR.r, scG.g, scB.b, max(scG.a, max(scR.a, scB.a)));
  } else {
    sc = texture(uScene, uv);
  }

  vec3 b1 = texture(uBloom1, uv).rgb;
  vec3 b2 = texture(uBloom2, uv).rgb;
  vec3 b3 = texture(uBloom3, uv).rgb;
  vec3 b4 = texture(uBloom4, uv).rgb;
  vec3 st = texture(uStreak, uv).rgb;

  vec3 bloom = uDark > 0.5
    ? (b1 * 0.48 + b2 * 0.36 + b3 * 0.24 + b4 * 0.14 + st * 0.28)
    : (b1 * 0.42 + b2 * 0.24 + b3 * 0.12 + b4 * 0.05 + st * 0.18);

  vec2 eDist = (0.5 - abs(vUv - 0.5)) / 0.10;
  float eFade = smoothstep(0.0, 1.0, min(eDist.x, eDist.y));
  bloom *= eFade;

  if (uDark > 0.5) {
    vec3 hdr = sc.rgb + bloom * 0.90;
    float bLum = max(bloom.r, max(bloom.g, bloom.b));
    float outA = clamp(max(sc.a, 1.0 - exp(-bLum * 1.12)), 0.0, 1.0);
    vec3 col = aces(hdr);
    fragColor = vec4(col, outA);
  } else {
    vec3 unpre = sc.a > 0.001 ? sc.rgb / sc.a : vec3(0.0);
    vec3 scTone = clamp(unpre / (1.0 + max(vec3(0.0), unpre - 1.0) * 0.55), 0.0, 1.0);
    float bPeak = max(bloom.r, max(bloom.g, bloom.b));
    vec3 bNorm = bPeak > 0.001 ? bloom / bPeak : vec3(0.0);
    float bAlpha = clamp(1.0 - exp(-bPeak * 0.62), 0.0, 0.66) * (1.0 - sc.a * 0.80);
    vec3 bTone = clamp(bNorm * 1.06, 0.0, 1.0);
    vec3 premul = scTone * sc.a + bTone * bAlpha * (1.0 - sc.a);
    float outA = clamp(sc.a + bAlpha * (1.0 - sc.a), 0.0, 1.0);
    float hot = max(0.0, max(unpre.r, max(unpre.g, unpre.b)) - 1.12) * sc.a;
    premul = clamp(premul + vec3(hot * 0.42), 0.0, outA);
    fragColor = vec4(premul, outA);
  }
}`;function ht(T,e,o){let t=T.createShader(e);if(T.shaderSource(t,o),T.compileShader(t),!T.getShaderParameter(t,T.COMPILE_STATUS))throw new Error("ThunderCopyGL shader error: "+T.getShaderInfoLog(t));return t}function Pe(T,e,o){let t=T.createProgram();if(T.attachShader(t,ht(T,T.VERTEX_SHADER,e)),T.attachShader(t,ht(T,T.FRAGMENT_SHADER,o)),T.linkProgram(t),!T.getProgramParameter(t,T.LINK_STATUS))throw new Error("ThunderCopyGL link error: "+T.getProgramInfoLog(t));return t}var Fe=class{constructor(e,{z:o=9,bleedX:t=240,bleedY:a=200}={}){this.host=e,this.bleedX=t,this.bleedY=a,this.cv=document.createElement("canvas"),Object.assign(this.cv.style,{position:"absolute",left:-t+"px",top:-a+"px",pointerEvents:"none",zIndex:String(o)}),e.appendChild(this.cv);let l=this.cv.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1,depth:!1,stencil:!1,powerPreference:"high-performance"});if(this.gl=l,!l){this.ok=!1;return}this.hasFloatFBO=!!l.getExtension("EXT_color_buffer_float"),l.getExtension("OES_texture_float_linear"),this.ok=!0,this.progScene=Pe(l,Be,Ut),this.progKawase=Pe(l,Be,Ht),this.progStreak=Pe(l,Be,Nt),this.progComp=Pe(l,Be,Gt),this.uS=this._uniforms(this.progScene,["uRes","uTime","uDark","uStanceA","uCleaveU","uCopiedA","uBoltCount","uFlareCount","uBoltTex","uFlareTex","uElPri","uElSec","uElDeep","uElHot","uElInk","uElArc"]),this.uK=this._uniforms(this.progKawase,["uTex","uTexel","uOff"]),this.uSt=this._uniforms(this.progStreak,["uTex","uTexel"]),this.uC=this._uniforms(this.progComp,["uScene","uBloom1","uBloom2","uBloom3","uBloom4","uStreak","uRes","uDark","uShockU"]),this.vao=l.createVertexArray(),this.boltData=new Float32Array(96*2*4),this.flareData=new Float32Array(16*4),this.boltTex=this._createDataTex(96,2),this.flareTex=this._createDataTex(16,1),this.cssW=0,this.cssH=0,this.pw=0,this.ph=0,this.fbos=null,this.resize()}_uniforms(e,o){let t={};for(let a of o)t[a]=this.gl.getUniformLocation(e,a);return t}_createDataTex(e,o){let t=this.gl,a=t.createTexture();return t.bindTexture(t.TEXTURE_2D,a),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.NEAREST),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.NEAREST),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texImage2D(t.TEXTURE_2D,0,t.RGBA32F,e,o,0,t.RGBA,t.FLOAT,null),a}_createRT(e,o,t=!1){let a=this.gl,l=this.hasFloatFBO?a.RGBA16F:a.RGBA8,r=this.hasFloatFBO?a.HALF_FLOAT:a.UNSIGNED_BYTE,c=()=>{let g=a.createTexture();return a.bindTexture(a.TEXTURE_2D,g),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.LINEAR),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MAG_FILTER,a.LINEAR),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_S,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE),a.texImage2D(a.TEXTURE_2D,0,l,e,o,0,a.RGBA,r,null),g},n=a.createFramebuffer();a.bindFramebuffer(a.FRAMEBUFFER,n);let i=c();a.framebufferTexture2D(a.FRAMEBUFFER,a.COLOR_ATTACHMENT0,a.TEXTURE_2D,i,0);let b=null;return t?(b=c(),a.framebufferTexture2D(a.FRAMEBUFFER,a.COLOR_ATTACHMENT1,a.TEXTURE_2D,b,0),a.drawBuffers([a.COLOR_ATTACHMENT0,a.COLOR_ATTACHMENT1])):a.drawBuffers([a.COLOR_ATTACHMENT0]),a.bindFramebuffer(a.FRAMEBUFFER,null),{fbo:n,tex0:i,tex1:b,w:e,h:o}}_disposeRTs(){if(!this.fbos)return;let e=this.gl;for(let o of Object.values(this.fbos))o&&(o.tex0&&e.deleteTexture(o.tex0),o.tex1&&e.deleteTexture(o.tex1),o.fbo&&e.deleteFramebuffer(o.fbo));this.fbos=null}resize(){if(!this.ok)return;let e=(this.host.clientWidth||400)+this.bleedX*2,o=(this.host.clientHeight||64)+this.bleedY*2,t=Math.min(2,window.devicePixelRatio||1),a=Math.max(2,Math.round(e*t)),l=Math.max(2,Math.round(o*t));if(a===this.pw&&l===this.ph&&e===this.cssW&&o===this.cssH)return;this.cssW=e,this.cssH=o,this.pw=a,this.ph=l,this.cv.width=a,this.cv.height=l,this.cv.style.width=e+"px",this.cv.style.height=o+"px",this._disposeRTs();let r=Math.max(2,a>>1),c=Math.max(2,l>>1),n=Math.max(2,a>>2),i=Math.max(2,l>>2),b=Math.max(2,a>>3),g=Math.max(2,l>>3),s=Math.max(2,a>>4),y=Math.max(2,l>>4);this.fbos={scene:this._createRT(a,l,!0),b1:this._createRT(r,c),b2:this._createRT(n,i),b3:this._createRT(b,g),b4:this._createRT(s,y),streakA:this._createRT(n,i),streakB:this._createRT(n,i)}}render({timeSec:e,dark:o,stanceA:t,cleaveU:a,copiedA:l,segments:r,flares:c,el:n}){if(!this.ok)return;this.resize();let i=this.gl;if(!(t>.005||a>=0&&a<1||l>.005)){i.bindFramebuffer(i.FRAMEBUFFER,null),i.viewport(0,0,this.pw,this.ph),i.clearColor(0,0,0,0),i.clear(i.COLOR_BUFFER_BIT);return}let g=Math.min(96,r?r.length:0),s=this.boltData;for(let d=0;d<g;d++){let f=r[d],E=d*4;s[E]=f.ax,s[E+1]=f.ay,s[E+2]=f.bx,s[E+3]=f.by;let w=(96+d)*4;s[w]=f.wA,s[w+1]=f.wB,s[w+2]=f.inten,s[w+3]=f.layer}i.activeTexture(i.TEXTURE0),i.bindTexture(i.TEXTURE_2D,this.boltTex),g>0&&i.texSubImage2D(i.TEXTURE_2D,0,0,0,96,2,i.RGBA,i.FLOAT,s);let y=Math.min(16,c?c.length:0),m=this.flareData;for(let d=0;d<y;d++){let f=c[d],E=d*4;m[E]=f.x,m[E+1]=f.y,m[E+2]=f.r,m[E+3]=f.inten}i.activeTexture(i.TEXTURE1),i.bindTexture(i.TEXTURE_2D,this.flareTex),y>0&&i.texSubImage2D(i.TEXTURE_2D,0,0,0,16,1,i.RGBA,i.FLOAT,m),i.bindVertexArray(this.vao),i.disable(i.BLEND);let p=this.fbos.scene;i.bindFramebuffer(i.FRAMEBUFFER,p.fbo),i.viewport(0,0,p.w,p.h),i.useProgram(this.progScene),i.uniform2f(this.uS.uRes,this.cssW,this.cssH),i.uniform1f(this.uS.uTime,e),i.uniform1f(this.uS.uDark,o?1:0),i.uniform1f(this.uS.uStanceA,t),i.uniform1f(this.uS.uCleaveU,a),i.uniform1f(this.uS.uCopiedA,l),i.uniform1i(this.uS.uBoltCount,g),i.uniform1i(this.uS.uFlareCount,y),i.uniform1i(this.uS.uBoltTex,0),i.uniform1i(this.uS.uFlareTex,1);let k=n?.id==="arcane"?[.58,.12,1]:n?.id==="solar"?[1,.16,.22]:[.98,.24,.06];i.uniform3fv(this.uS.uElPri,n?.pri||[.08,.9,.96]),i.uniform3fv(this.uS.uElSec,n?.sec||[1,.76,.16]),i.uniform3fv(this.uS.uElDeep,n?.deep||[.05,.32,.56]),i.uniform3fv(this.uS.uElHot,n?.hot||[1,.99,.88]),i.uniform3fv(this.uS.uElInk,n?.ink||[.05,.18,.24]),i.uniform3fv(this.uS.uElArc,k),i.drawArrays(i.TRIANGLE_STRIP,0,4);let x=(d,f,E,w,R)=>{i.bindFramebuffer(i.FRAMEBUFFER,w.fbo),i.viewport(0,0,w.w,w.h),i.useProgram(this.progKawase),i.activeTexture(i.TEXTURE0),i.bindTexture(i.TEXTURE_2D,d),i.uniform1i(this.uK.uTex,0),i.uniform2f(this.uK.uTexel,1/f,1/E),i.uniform1f(this.uK.uOff,R),i.drawArrays(i.TRIANGLE_STRIP,0,4)};x(p.tex1,p.w,p.h,this.fbos.b1,1),x(this.fbos.b1.tex0,this.fbos.b1.w,this.fbos.b1.h,this.fbos.b2,1.5),x(this.fbos.b2.tex0,this.fbos.b2.w,this.fbos.b2.h,this.fbos.b3,2.2),x(this.fbos.b3.tex0,this.fbos.b3.w,this.fbos.b3.h,this.fbos.b4,2.8);let h=(d,f,E,w)=>{i.bindFramebuffer(i.FRAMEBUFFER,w.fbo),i.viewport(0,0,w.w,w.h),i.useProgram(this.progStreak),i.activeTexture(i.TEXTURE0),i.bindTexture(i.TEXTURE_2D,d),i.uniform1i(this.uSt.uTex,0),i.uniform2f(this.uSt.uTexel,1/f,1/E),i.drawArrays(i.TRIANGLE_STRIP,0,4)};h(this.fbos.b2.tex0,this.fbos.b2.w,this.fbos.b2.h,this.fbos.streakA),h(this.fbos.streakA.tex0,this.fbos.streakA.w,this.fbos.streakA.h,this.fbos.streakB),i.bindFramebuffer(i.FRAMEBUFFER,null),i.viewport(0,0,this.pw,this.ph),i.useProgram(this.progComp);let u=(d,f,E)=>{i.activeTexture(i.TEXTURE0+d),i.bindTexture(i.TEXTURE_2D,f),i.uniform1i(E,d)};u(0,p.tex0,this.uC.uScene),u(1,this.fbos.b1.tex0,this.uC.uBloom1),u(2,this.fbos.b2.tex0,this.uC.uBloom2),u(3,this.fbos.b3.tex0,this.uC.uBloom3),u(4,this.fbos.b4.tex0,this.uC.uBloom4),u(5,this.fbos.streakB.tex0,this.uC.uStreak),i.uniform2f(this.uC.uRes,this.cssW,this.cssH),i.uniform1f(this.uC.uDark,o?1:0);let C=a>=0&&a<.36?a/.36:0;i.uniform1f(this.uC.uShockU,C),i.drawArrays(i.TRIANGLE_STRIP,0,4)}};var Vt=`
<div class="stage" id="s-copy">
  <div class="copy-wrap">
    <div class="copy-stage">
      <div class="copy-bar" data-text="gh repo clone finktheartist/aura-clash-ui">
        <code class="copy-code"><span class="cc-cmd">gh</span> <span class="cc-pkg">repo</span> <span class="cc-arg">clone finktheartist/aura-clash-ui</span></code>
        <button class="copy-btn" type="button" aria-label="Copy gh repo clone finktheartist/aura-clash-ui">
          <span class="cb-chk" aria-hidden="true">\u2713</span>
          <span class="cb-lbl">COPY</span>
        </button>
      </div>
      <svg class="copy-cursor" viewBox="0 0 28 28" aria-hidden="true">
        <path d="M5 3 L5 21 L10.2 16.2 L14 24 L16.8 22.6 L13.1 15 L19.8 15 Z" fill="#ffffff" stroke="#160d28" stroke-width="2" stroke-linejoin="round"/>
      </svg>
    </div>
    <div class="copy-chips" aria-label="Jump to thunderclap copy bar stage">
      <button class="chip" type="button" data-cp="demo">Replay Flash</button>
      <button class="chip" type="button" data-cp="stance">01 Stance</button>
      <button class="chip" type="button" data-cp="cleave">02 Flash-Cleave</button>
      <button class="chip" type="button" data-cp="copied">03 Copied</button>
      <button class="chip" type="button" data-cp="reset">Reset</button>
    </div>
  </div>
</div>
<p class="line" id="l-copy">Hover COPY to enter Thunderclap Stance, then click to cleave and copy it!</p>
`,Xe=class extends De{static key="copy";static markup=Vt;setup(e){let{document:o,soloKey:t,state:a,ELEMENTS:l,getElement:r,elStyleIdx:c,sound:n,spawnSfx:i,mountLiveSfx:b,layoutCallbacks:g,api:s,makeAura:y,makeFx:m,shake:p,flashHot:k,rgbRecoil:x,announce:h}=e;(()=>{let u=o.getElementById("s-copy");if(!u)return;let C=u.closest(".cell"),d=u.querySelector(".copy-wrap"),f=d.querySelector(".copy-stage"),E=f.querySelector(".copy-bar"),w=f.querySelector(".copy-btn"),R=w.querySelector(".cb-lbl"),v=f.querySelector(".copy-cursor"),S=o.getElementById("l-copy"),L=new Fe(f,{z:9,bleedX:240,bleedY:200}),F=m(f,{z:11,bleed:240});L.ok&&g.push(()=>L.resize());let D="rest",z=0,_=-1,U=1420,X=0,W=[],fe=[],be=[],de=-1,ye=360;function ge(A){if(t!=="copy")return;let M=o.getElementById("x-steps");M&&M.querySelectorAll("span").forEach(P=>P.classList.toggle("on",Number(P.dataset.st)===A))}function ie(){for(let A of W)A.remove();W=[]}function ke(A,M){W.push(b(f,A,M))}function Te(){return[f.clientWidth*.5,f.clientHeight*.5]}function ze(A){let M=(A|0)^2654435769;return()=>{M=M+1831565813|0;let P=Math.imul(M^M>>>15,1|M);return P=P+Math.imul(P^P>>>7,61|P)^P,((P^P>>>14)>>>0)/4294967296}}function he(A,M,P,N,O,q,G,H){let K=(A+P)*.5,Y=(M+N)*.5,$=P-A,j=N-M,ae=Math.hypot($,j)||1,Z=-j/ae,ee=$/ae,me=K+Z*O,ne=Y+ee*O,te=[[A,M],[me,ne],[P,N]];for(let V=0;V<G;V++){let re=[te[0]],ce=q*Math.pow(.56,V);for(let J=0;J<te.length-1;J++){let se=te[J],xe=te[J+1],Ke=.32+H()*.36,gt=se[0]+(xe[0]-se[0])*Ke,vt=se[1]+(xe[1]-se[1])*Ke,Ye=xe[0]-se[0],$e=xe[1]-se[1],Ie=Math.hypot(Ye,$e)||1,wt=-$e/Ie,yt=Ye/Ie,je=(H()-.5)*2*Ie*ce;re.push([gt+wt*je,vt+yt*je]),re.push(xe)}te=re}return te}function le(A,M,P,N,O,q){let G=M.length-1;for(let H=0;H<G;H++){if(A.length>=96)return;let K=H/G,Y=(H+1)/G;A.push({ax:M[H][0],ay:M[H][1],bx:M[H+1][0],by:M[H+1][1],wA:P+(N-P)*K,wB:P+(N-P)*Y,inten:O,layer:q})}}function ut(A){let M=[],P=[],N=Math.floor(A/86),O=ze(4109+N*97),q=-24+(O()-.5)*34,G=112+(O()-.5)*24,H=-2+(O()-.5)*18,K=-22+(O()-.5)*16,Y=95,$=he(q,-138,G,H,-46+(O()-.5)*24,.36,3,O),j=he(G,H,K,Y,34+(O()-.5)*20,.34,3,O),ae=$.slice(0,3),Z=$.slice(2);le(M,ae,.4,7.2,1.25,0),le(M,Z,7.2,5.4,1.25,0),le(M,j,5.8,1.8,1.25,0);let ee=$[Math.floor($.length*.45)],me=he(ee[0],ee[1],144+(O()-.5)*20,-68+(O()-.5)*24,-18,.38,2,O);le(M,me,4.4,.2,1.1,0);let ne=j[Math.floor(j.length*.52)],te=he(ne[0],ne[1],-88+(O()-.5)*30,88+(O()-.5)*14,-22,.35,2,O);le(M,te,4.8,.3,1.05,0);let V=$[Math.floor($.length*.28)],re=he(V[0],V[1],V[0]-68,V[1]-24,-16,.42,2,O);le(M,re,2.8,.15,1.25,1);let ce=he(62,-44,158,22,28,.4,2,O);le(M,ce,3,.2,1.2,1);let J=he(44,24,-12+(O()-.5)*26,94,-18,.38,2,O);le(M,J,3.2,.2,1.25,1);let se=he(-44,52,48,86,18,.4,2,O);return le(M,se,2.4,.15,1.15,1),P.push({x:K,y:Y,r:14,inten:1.25}),P.push({x:G,y:H,r:10,inten:1.05}),{segs:M,flares:P}}function mt(A,M,P,N,O,q){if(O||q<=.04)return;let G=M-22,H=P+96,K=Math.floor(N/90),Y=ze(733+K*31);A.save(),A.translate(G,H),A.globalAlpha=q*.72,A.strokeStyle="#121826",A.lineCap="round";for(let $=0;$<28;$++){let j=$/28*Math.PI*2+(Y()-.5)*.08,ae=Math.abs(Math.cos(j))*28+(Math.sin(j)<0?18:0),Z=1.04+Y()*.08,ee=1.24+Y()*.38,me=Math.cos(j)*116*Z,ne=Math.sin(j)*24*Z,te=Math.cos(j)*(116*ee+ae),V=Math.sin(j)*(24*ee+ae*.42)-(Math.sin(j)<0?ae*.55:0);A.lineWidth=.8+Y()*.9,A.beginPath(),A.moveTo(me,ne),A.lineTo(te,V),A.stroke()}A.restore()}function xt(A,M,P,N,O,q){if(q<0||q>=1)return;let G=q<.06?q/.06:1-Math.pow(Math.max(0,(q-.52)/.48),1.55);if(G<=.01)return;let K=.72+.34*(1-Math.pow(1-Math.min(1,q*3.8),3)),Y=Math.sin(N*.09)*1.4;A.save(),A.translate(M,P),A.scale(K,K),A.globalAlpha=G;let $=[[-68,-44],[84,-82],[56,-42],[-26,42],[66,42],[-84,82],[-56,42],[26,-42]],j=[[-50,-46],[66,-70],[44,-44],[-40,46],[48,46],[-66,70],[-44,44],[40,-46]],ae=(V,re=0,ce=0)=>{A.beginPath(),A.moveTo(V[0][0]+re,V[0][1]+ce);for(let J=1;J<V.length;J++)A.lineTo(V[J][0]+re,V[J][1]+ce);A.closePath()},Z=r().zCleave;O&&(A.shadowColor=Z.glow,A.shadowBlur=24);let ee=A.createLinearGradient(-70,-70,70,70);ee.addColorStop(0,Z.g0),ee.addColorStop(.5,Z.g1),ee.addColorStop(1,Z.g2),ae($,Y*.4,-Y*.3),A.fillStyle=ee,A.fill(),O||(A.strokeStyle=Z.ink,A.lineWidth=2.4,A.lineJoin="miter",A.stroke()),A.shadowBlur=0,ae(j,Y*.2,0),A.fillStyle="#fffef2",A.fill();let me=Math.floor(N/68),ne=ze(9201+me*47);A.strokeStyle=O?Z.whipD:Z.whipL,A.lineWidth=O?2:2.2,A.lineCap="round";let te=[[88,-82,118,-104],[-88,84,-122,102],[42,-30,88,-22],[-40,28,-86,22]];for(let[V,re,ce,J]of te){let se=(V+ce)*.5+(ne()-.5)*18,xe=(re+J)*.5+(ne()-.5)*18;A.beginPath(),A.moveTo(V,re),A.lineTo(se,xe),A.lineTo(ce,J),A.stroke()}A.restore()}F.addPersistent((A,M,P)=>{let N=M*.001,[O,q]=Te();if(de>=0&&v){let H=Math.min(1,(M-de)/ye),K=H<.5?2*H*H:1-Math.pow(-2*H+2,2)/2,Y=195+-57*K,$=52+-46*K;v.style.setProperty("--cx",`${Y.toFixed(1)}px`),v.style.setProperty("--cy",`${$.toFixed(1)}px`),H>=1&&(de=-1)}z+=((D==="stance"?1:0)-z)*.22,X+=((D==="copied"?1:0)-X)*.14;let G=-1;if(_>=0&&(G=(M-_)/U,G>=1&&(_=-1,G=-1)),L.ok){let H=[],K=[];z>.02&&({segs:H,flares:K}=ut(M)),L.render({timeSec:N,dark:P,stanceA:z,cleaveU:G,copiedA:X,segments:H,flares:K,el:r()})}z>.04&&mt(A,O,q,M,P,z),G>=0&&G<1&&xt(A,O,q,M,P,G)});function Ee(){be.forEach(A=>clearTimeout(A)),be=[]}function Re(){fe.forEach(A=>clearTimeout(A)),fe=[]}function bt(){Re(),Ee()}function we(){if(D==="stance"||D==="cleave")return;Ee(),D="stance",_=-1,ge(1),E.classList.remove("cleaving","copied"),E.classList.add("stance"),w.classList.remove("copied"),R.textContent="COPY",k(C,1400),n.crackle(1.25);let[A,M]=Te(),P=r();ie(),ke("\u30D4\u30AD\u30A3\u30F3!",{x:A+98,y:M-92,palette:P.sfx,size:28,tilt:-9,tremble:1.5,zIndex:20}),S.textContent="01 THUNDERCLAP STANCE \u2014 ground-arc electric ring grounding under the bar. Click COPY to flash!",h("Thunderclap stance charged")}async function Se(A=1280){Ee(),D="cleave",_=performance.now(),ge(2),v&&v.classList.remove("show"),E.classList.remove("stance","copied"),E.classList.add("cleaving"),w.classList.remove("copied"),R.textContent="COPY";try{if(!navigator.clipboard?.writeText)throw new Error("Clipboard unavailable");await navigator.clipboard.writeText(E.dataset.text);e.emit("aura-copy-success",E.dataset.text)}catch{e.emit("aura-copy-error",E.dataset.text);return}k(C,1500),p(d,12,300),x(E),n.flashStep(!0),n.crackle(1.9);let[M,P]=Te(),N=r(),O=N.id==="thunder"?"solar":N.sfx;F.impactFrame(M,P,{rMax:132,spikes:28,dur:460,colors:[N.hex.pri,N.hex.sec,N.hex.light,"#ffffff"]}),ie(),ke("\u9739\u9742\u4E00\u9583!!",{x:M+10,y:P-102,palette:O,size:33,tilt:-7,tremble:2.2,zIndex:20}),ke("\u30BA\u30D0\u30C3!",{x:M+114,y:P+84,palette:O,size:29,tilt:-11,tremble:1.8,zIndex:20}),S.textContent="02 THUNDERCLAP FLASH-CLEAVE \u2014 Horizontal cyan smear + golden Z-bolt cleaving command to clipboard!",h("Thunderclap flash cleave executed"),A>0&&be.push(setTimeout(()=>Oe(),A))}function Oe(){Ee(),D="copied",_=-1,ge(3),v&&v.classList.remove("show"),E.classList.remove("stance","cleaving"),E.classList.add("copied"),w.classList.add("copied"),R.textContent="COPIED",k(C,900),n.parryClang();let[A,M]=Te(),P=r(),N=P.id==="thunder"?"solar":P.sfx;ie(),ke("\u30B3\u30D4\u30FC\u5B8C\u4E86!",{x:A+112,y:M-82,palette:N,size:26,tilt:-7,tremble:.8,zIndex:20}),S.textContent=`03 COPIED \xB7 EMBER AFTERGLOW \u2014 ${E.dataset.text} is in your clipboard. Click \u2713 COPIED to reset.`,h(`Copied ${E.dataset.text} to the clipboard`)}function ue(){bt(),D="rest",z=0,_=-1,X=0,de=-1,ge(0),ie(),v&&(v.classList.remove("show"),v.style.setProperty("--cx","195px"),v.style.setProperty("--cy","52px")),E.classList.remove("stance","cleaving","copied"),w.classList.remove("copied"),R.textContent="COPY",S.textContent="Hover COPY to enter Thunderclap Stance, then click to cleave and copy it!"}function We(){ue(),fe.push(setTimeout(()=>{v&&v.classList.add("show"),de=performance.now()},120)),fe.push(setTimeout(()=>{we()},450)),fe.push(setTimeout(()=>{Se(1300)},1850))}w.addEventListener("pointerenter",()=>{D==="rest"&&(Re(),we())}),w.addEventListener("pointerleave",()=>{D==="stance"&&ue()}),w.addEventListener("focus",()=>{D==="rest"&&we()}),w.addEventListener("blur",()=>{D==="stance"&&ue()}),w.addEventListener("click",()=>{Re(),D==="copied"?ue():Se(1300)}),u.querySelectorAll(".copy-chips .chip[data-cp]").forEach(A=>{A.addEventListener("click",()=>{let M=A.dataset.cp;Re(),M==="demo"?We():M==="stance"?we():M==="cleave"?Se(1300):M==="copied"?(ue(),Oe()):M==="reset"&&ue()})}),ue(),s.copy={demo:We,stance:we,cleave:Se,copied:Oe,reset:ue}})()}bridge({root:e}){let o=this.getAttribute("text")||this.textContent.trim()||"gh repo clone finktheartist/aura-clash-ui";this.text=o}get text(){return this._text}set text(e){this._text=String(e);let o=this.shadowRoot;if(!o)return;o.querySelector(".copy-bar").dataset.text=this._text;let[t="",a="",...l]=this._text.split(" "),r=c=>c.replace(/[&<>]/g,n=>({"&":"&amp;","<":"&lt;",">":"&gt;"})[n]);o.querySelector(".copy-code").innerHTML=`<span class="cc-cmd">${r(t)}</span> <span class="cc-pkg">${r(a)}</span> <span class="cc-arg">${r(l.join(" "))}</span>`,o.querySelector(".copy-btn").setAttribute("aria-label","Copy "+this._text)}};dt("aura-copy",Xe);export{Xe as AuraCopy};
