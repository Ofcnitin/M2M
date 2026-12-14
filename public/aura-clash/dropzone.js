// Aura Clash UI · <aura-dropzone> · MIT · https://github.com/finktheartist/aura-clash-ui
// Built from src/ by tools/build.mjs. Edit src/, not this file.
var bt=`#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`,lo=`#version 300 es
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
}`,no=`#version 300 es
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
}`,po=`#version 300 es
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
}`,rt=_=>[parseInt(_.slice(1,3),16)/255,parseInt(_.slice(3,5),16)/255,parseInt(_.slice(5,7),16)/255],co={solar:{outer:"#e8194a",mid:"#ff9e18",core:"#fff5b8",rim:"#2a0610"},overdrive:{outer:"#ff2442",mid:"#ffb420",core:"#fff5a8",rim:"#2e0812"},spectral:{outer:"#7b4dff",mid:"#14e09e",core:"#e6fff6",rim:"#160d34"},volt:{outer:"#0ea5e9",mid:"#28f2ff",core:"#fffad0",rim:"#07182c"},arcane:{outer:"#6e24f4",mid:"#e84aff",core:"#fff2ff",rim:"#16072c"},gale:{outer:"#0fa880",mid:"#48f2b8",core:"#ecfff8",rim:"#092a22"},plasma:{outer:"#7e3aff",mid:"#1ad8ff",core:"#ecfeff",rim:"#140b34"},parryGold:{outer:"#14bfff",mid:"#ffcb30",core:"#fffbe0",rim:"#140e28"}},fo={flameBar:0,spectralRing:1,kiAura:2,beamClash:3,sealVortex:4,burstFlare:5,celKiFlame:6,brushRibbon:8},gt=class{constructor(){if(this.cv=document.createElement("canvas"),this.gl=this.cv.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1,depth:!1,stencil:!1,powerPreference:"high-performance"}),!this.gl)return;let t=this.gl;this.halfFloat=!!t.getExtension("EXT_color_buffer_float"),this.internalFmt=this.halfFloat?t.RGBA16F:t.RGBA8,this.texType=this.halfFloat?t.HALF_FLOAT:t.UNSIGNED_BYTE;let a=(s,d)=>{let p=t.createShader(s);if(t.shaderSource(p,d),t.compileShader(p),!t.getShaderParameter(p,t.COMPILE_STATUS))throw new Error("AuraGL shader error: "+t.getShaderInfoLog(p));return p},o=(s,d)=>{let p=t.createProgram();if(t.attachShader(p,a(t.VERTEX_SHADER,s)),t.attachShader(p,a(t.FRAGMENT_SHADER,d)),t.linkProgram(p),!t.getProgramParameter(p,t.LINK_STATUS))throw new Error("AuraGL link error: "+t.getProgramInfoLog(p));return p};this.pr=o(bt,lo),this.prKawase=o(bt,no),this.prComp=o(bt,po);let r=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,r),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),t.STATIC_DRAW),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,2,t.FLOAT,!1,0,0);let l=(s,d)=>{let p={};for(let h of d)p[h]=t.getUniformLocation(s,h);return p};this.u=l(this.pr,["uRes","uTime","uDpr","uDark","uMode","uBox","uRad","uLit","uLevel","uHeight","uSpeed","uParam1","uParam2","uParam3","uOuter","uMid","uCore","uRim"]),this.uKawase=l(this.prKawase,["uTex","uTexel","uUvMax","uOff"]),this.uComp=l(this.prComp,["uScene","uB1","uB2","uScMax","uB1Max","uB2Max","uScTexel","uB1Texel","uB2Texel","uDark"]),this.w=0,this.h=0,this.targets=null}_makeTex(t,a){let o=this.gl,r=o.createTexture();return o.bindTexture(o.TEXTURE_2D,r),o.texImage2D(o.TEXTURE_2D,0,this.internalFmt,t,a,0,o.RGBA,this.texType,null),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MIN_FILTER,o.LINEAR),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MAG_FILTER,o.LINEAR),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_WRAP_S,o.CLAMP_TO_EDGE),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_WRAP_T,o.CLAMP_TO_EDGE),r}_makeFbo(t){let a=this.gl,o=a.createFramebuffer();a.bindFramebuffer(a.FRAMEBUFFER,o);let r=[];return t.forEach((l,s)=>{a.framebufferTexture2D(a.FRAMEBUFFER,a.COLOR_ATTACHMENT0+s,a.TEXTURE_2D,l,0),r.push(a.COLOR_ATTACHMENT0+s)}),a.drawBuffers(r),a.bindFramebuffer(a.FRAMEBUFFER,null),o}_ensureTargets(t,a){if(this.w>=t&&this.h>=a&&this.targets)return;let o=this.gl;if(this.targets)for(let i of Object.keys(this.targets)){let c=this.targets[i];c.fbo&&o.deleteFramebuffer(c.fbo),c.tex&&o.deleteTexture(c.tex),c.tex2&&o.deleteTexture(c.tex2)}this.w=Math.max(this.w,t),this.h=Math.max(this.h,a),this.cv.width=this.w,this.cv.height=this.h;let r=this._makeTex(this.w,this.h),l=this._makeTex(this.w,this.h),s=Math.max(4,this.w>>1),d=Math.max(4,this.h>>1),p=Math.max(4,this.w>>2),h=Math.max(4,this.h>>2),F=this._makeTex(s,d),z=this._makeTex(p,h);this.targets={scene:{fbo:this._makeFbo([r,l]),tex:r,tex2:l,w:this.w,h:this.h},b1:{fbo:this._makeFbo([F]),tex:F,w:s,h:d},b2:{fbo:this._makeFbo([z]),tex:z,w:p,h}}}renderTo(t,a,o,r,l){let s=this.gl;if(!s)return;this._ensureTargets(a,o);let d=this.targets,p=Math.max(2,a>>1),h=Math.max(2,o>>1),F=Math.max(2,a>>2),z=Math.max(2,o>>2);s.disable(s.BLEND),s.enable(s.SCISSOR_TEST),s.bindFramebuffer(s.FRAMEBUFFER,d.scene.fbo),s.viewport(0,0,a,o),s.scissor(0,0,a,o),s.clearColor(0,0,0,0),s.clear(s.COLOR_BUFFER_BIT),s.useProgram(this.pr);let i=this.u;s.uniform2f(i.uRes,a,o),s.uniform1f(i.uTime,l.time),s.uniform1f(i.uDpr,r),s.uniform1f(i.uDark,l.dark?1:0),s.uniform1i(i.uMode,l.mode),s.uniform4f(i.uBox,l.box.cx,l.box.cy,l.box.hw,l.box.hh),s.uniform1f(i.uRad,l.box.r??12),s.uniform1f(i.uLit,l.lit),s.uniform1f(i.uLevel,l.level),s.uniform1f(i.uHeight,l.height),s.uniform1f(i.uSpeed,l.speed),s.uniform1f(i.uParam1,l.p1??0),s.uniform1f(i.uParam2,l.p2??0),s.uniform1f(i.uParam3,l.p3??0),s.uniform3fv(i.uOuter,l.pal.outer),s.uniform3fv(i.uMid,l.pal.mid),s.uniform3fv(i.uCore,l.pal.core),s.uniform3fv(i.uRim,l.pal.rim),s.drawArrays(s.TRIANGLES,0,3),s.bindFramebuffer(s.FRAMEBUFFER,d.b1.fbo),s.viewport(0,0,p,h),s.scissor(0,0,p,h),s.useProgram(this.prKawase),s.activeTexture(s.TEXTURE0),s.bindTexture(s.TEXTURE_2D,d.scene.tex2),s.uniform1i(this.uKawase.uTex,0),s.uniform2f(this.uKawase.uTexel,1/d.scene.w,1/d.scene.h),s.uniform2f(this.uKawase.uUvMax,a/d.scene.w,o/d.scene.h),s.uniform1f(this.uKawase.uOff,1.35),s.drawArrays(s.TRIANGLES,0,3),s.bindFramebuffer(s.FRAMEBUFFER,d.b2.fbo),s.viewport(0,0,F,z),s.scissor(0,0,F,z),s.activeTexture(s.TEXTURE0),s.bindTexture(s.TEXTURE_2D,d.b1.tex),s.uniform2f(this.uKawase.uTexel,1/d.b1.w,1/d.b1.h),s.uniform2f(this.uKawase.uUvMax,p/d.b1.w,h/d.b1.h),s.uniform1f(this.uKawase.uOff,1.95),s.drawArrays(s.TRIANGLES,0,3),s.bindFramebuffer(s.FRAMEBUFFER,null),s.viewport(0,0,a,o),s.scissor(0,0,a,o),s.clearColor(0,0,0,0),s.clear(s.COLOR_BUFFER_BIT),s.useProgram(this.prComp),s.activeTexture(s.TEXTURE0),s.bindTexture(s.TEXTURE_2D,d.scene.tex),s.uniform1i(this.uComp.uScene,0),s.activeTexture(s.TEXTURE1),s.bindTexture(s.TEXTURE_2D,d.b1.tex),s.uniform1i(this.uComp.uB1,1),s.activeTexture(s.TEXTURE2),s.bindTexture(s.TEXTURE_2D,d.b2.tex),s.uniform1i(this.uComp.uB2,2),s.uniform2f(this.uComp.uScMax,a/d.scene.w,o/d.scene.h),s.uniform2f(this.uComp.uB1Max,p/d.b1.w,h/d.b1.h),s.uniform2f(this.uComp.uB2Max,F/d.b2.w,z/d.b2.h),s.uniform2f(this.uComp.uScTexel,1/d.scene.w,1/d.scene.h),s.uniform2f(this.uComp.uB1Texel,1/d.b1.w,1/d.b1.h),s.uniform2f(this.uComp.uB2Texel,1/d.b2.w,1/d.b2.h),s.uniform1f(this.uComp.uDark,l.dark?1:0),s.drawArrays(s.TRIANGLES,0,3),s.disable(s.SCISSOR_TEST),t.clearRect(0,0,a,o),t.drawImage(this.cv,0,this.h-o,a,o,0,0,a,o)}},ho=null,uo=()=>ho||=new gt,st=class{constructor(t,{mode:a="flameBar",palette:o="solar",height:r=34,speed:l=1.15,z:s=1,quality:d=1}={}){this.cv=document.createElement("canvas"),Object.assign(this.cv.style,{position:"absolute",pointerEvents:"none",zIndex:String(s),opacity:"0"}),t.appendChild(this.cv),this.ctx=this.cv.getContext("2d"),this.mode=typeof a=="number"?a:fo[a],this.height=r,this.speed=l,this.quality=d,this.setPalette(o),this.x=0,this.y=0,this.w=0,this.h=0,this.box=null,this.lit=0,this.target=0,this.level=1,this.p1=0,this.p2=0,this.p3=0,this.visible=!0,this.dirty=!1,this.t0=performance.now(),this.stepped=!1,this.dark=!1,typeof IntersectionObserver<"u"&&new IntersectionObserver(p=>{this.visible=p[0]?.isIntersecting??!0},{rootMargin:"80px"}).observe(this.cv)}setPalette(t){let a=typeof t=="string"?co[t]:t;this.pal={outer:rt(a.outer),mid:rt(a.mid),core:rt(a.core),rim:rt(a.rim)}}place(t,a,o,r,l){this.x=t,this.y=a,this.w=o,this.h=r,this.box=l,Object.assign(this.cv.style,{left:t+"px",top:a+"px",width:o+"px",height:r+"px"})}set on(t){this.target=t?1:0}snap(t){this.lit=this.target=t}render(t,a){if(!this.box||this.w<2||this.h<2)return;let o=Math.min(1,a*10.5);if(this.lit+=(this.target-this.lit)*o,this.lit<.008&&this.target===0){this.lit=0,this.dirty&&(this.cv.style.opacity="0",this.ctx.clearRect(0,0,this.cv.width,this.cv.height),this.dirty=!1);return}if(!this.visible)return;this.cv.style.opacity="1",this.dirty=!0;let r=uo(),l=Math.min(2,(window.devicePixelRatio||1)*this.quality),s=Math.max(2,Math.round(this.w*l)),d=Math.max(2,Math.round(this.h*l));(this.cv.width!==s||this.cv.height!==d)&&(this.cv.width=s,this.cv.height=d);let p=(t-this.t0)/1e3;this.stepped&&(p=Math.floor(p*12)/12),r.renderTo(this.ctx,s,d,l,{time:p,dark:this.dark,mode:this.mode,box:this.box,lit:Math.min(1,this.lit),level:this.level,height:this.height,speed:this.speed,p1:this.p1,p2:this.p2,p3:this.p3,pal:this.pal})}},Dt=new Set,vt=performance.now(),Lt=!1;function Bt(_){let t=Math.min(.05,Math.max(.001,(_-vt)/1e3));vt=_;for(let a of Dt)a.render(_,t);requestAnimationFrame(Bt)}function Ft(_){return Dt.add(_),Lt||(Lt=!0,vt=performance.now(),requestAnimationFrame(Bt)),_}var J=(_,t)=>_+Math.random()*(t-_),ue=(_,t,a)=>Math.max(t,Math.min(a,_));function Ke(_,t,a,o,r,l=0){_.save(),_.translate(t,a),_.rotate(l),_.beginPath(),_.moveTo(0,-o),_.quadraticCurveTo(0,0,r,0),_.quadraticCurveTo(0,0,0,o),_.quadraticCurveTo(0,0,-r,0),_.quadraticCurveTo(0,0,0,-o),_.closePath(),_.restore()}function It(_,t,a,o,r=.24,l=5){let s=Math.hypot(a-_,o-t)||1,d=[],p=0;function h(z,i,c,L,g,O,B,y){if(O<=0){B.push([c,L]);return}let T=c-z,N=L-i,A=Math.hypot(T,N)||1,u=-N/A,q=T/A,I=(Math.random()-.5)*g,M=.42+Math.random()*.16,D=z+T*M+u*I,S=i+N*M+q*I;if(h(z,i,D,S,g*.54,O-1,B,y),y<2&&O>=2&&p<l&&Math.random()<(y===0?.34:.22)){p++;let X=Math.atan2(L-i,c-z)+(Math.random()<.5?-1:1)*J(.32,.88),Q=A*J(.55,1.05)*(y===0?.85:.65),Z=D+Math.cos(X)*Q,re=S+Math.sin(X)*Q,oe=[[D,S]];h(D,S,Z,re,g*.58,Math.max(2,O-1),oe,y+1),d.push({pts:oe,level:y+1})}h(D,S,c,L,g*.54,O-1,B,y)}let F=[[_,t]];return h(_,t,a,o,s*r*1.15,5,F,0),[{pts:F,level:0},...d]}var Ot=new Set,zt=!1;function _t(_){for(let t of Ot)t.frame(_);requestAnimationFrame(_t)}var it=class{constructor(t,{z:a=6,bleed:o=0}={}){this.host=t,this.bleed=o,this.cv=document.createElement("canvas"),Object.assign(this.cv.style,{position:"absolute",left:-o+"px",top:-o+"px",pointerEvents:"none",zIndex:String(a)}),t.appendChild(this.cv),this.ctx=this.cv.getContext("2d"),this.items=[],this.persistent=[],this.stepped=!1,this.dark=!1,this.dirty=!1,this.visible=!0,typeof IntersectionObserver<"u"&&new IntersectionObserver(r=>{this.visible=r[0]?.isIntersecting??!0},{rootMargin:"120px"}).observe(this.cv),Ot.add(this),zt||(zt=!0,requestAnimationFrame(_t))}size(){let t=this.host.clientWidth+this.bleed*2,a=this.host.clientHeight+this.bleed*2,o=Math.min(2,window.devicePixelRatio||1),r=Math.max(2,Math.round(t*o)),l=Math.max(2,Math.round(a*o));(this.cv.width!==r||this.cv.height!==l)&&(this.cv.width=r,this.cv.height=l,this.cv.style.width=t+"px",this.cv.style.height=a+"px"),this.ctx.setTransform(o,0,0,o,this.bleed*o,this.bleed*o)}add(t){return t.t0=performance.now()+(t.delay||0),this.items.push(t),t}addPersistent(t){return this.persistent.push(t),()=>{let a=this.persistent.indexOf(t);a>=0&&this.persistent.splice(a,1)}}clear(){this.items.length=0,this.dirty=!0}frame(t){if(!(this.items.length>0||this.persistent.length>0)){this.dirty&&(this.size(),this.ctx.clearRect(-this.bleed,-this.bleed,this.host.clientWidth+this.bleed*2,this.host.clientHeight+this.bleed*2),this.dirty=!1);return}if(!this.visible&&this.items.length===0)return;this.size(),this.dirty=!0;let o=this.ctx;o.clearRect(-this.bleed,-this.bleed,this.host.clientWidth+this.bleed*2,this.host.clientHeight+this.bleed*2);let r=this.stepped?Math.floor(t/83.33)*83.33:t;for(let l of this.persistent)l(o,r,this.dark);this.items=this.items.filter(l=>{let s=(r-l.t0)/l.dur;return s>=1?(l.onDone&&!l._done&&(l._done=!0,l.onDone()),!1):(s>=0&&(o.save(),l.draw(o,ue(s,0,1),r,this.dark),o.restore()),!0)})}bolt(t,a,o,r,{dur:l=270,width:s=2.6,jag:d=.22,coreColor:p="#ffffff",midColor:h="#66e4ff",outerColor:F="#2542e8",outerColorDark:z="#3a86ff",anchorFlare:i=!0,taper:c="both",delay:L=0}={}){let g=It(t,a,o,r,d,5),O=0,B=y=>y<.14?1:y<.25?.28:y<.4?.96:y<.56?.42:y<.66?.78:Math.max(0,(1-(y-.66)/.34)*.72);return this.add({dur:l,delay:L,draw(y,T,N,A){N-O>72&&T>.22&&T<.72&&Math.random()<.65&&(g=It(t,a,o,r,d*1.08,4),O=N);let u=B(T);if(u<=.01)return;y.lineCap="round",y.lineJoin="round";let q=(I,M,D,S="source-over")=>{y.save(),y.globalCompositeOperation=S,y.strokeStyle=I;for(let{pts:V,level:X}of g){let Q=V.length-1,Z=X===0?1:X===1?.52:.3;for(let re=0;re<Q;re++){let oe=(re+.5)/Q,fe=1;X>0||c==="tip"?fe=Math.max(.18,1-oe*.85):c==="both"&&(fe=.58+.52*Math.sin(oe*Math.PI));let $=Math.max(.45,s*Z*fe*M);y.globalAlpha=ue(u*D*(X===0?1:.82),0,1),y.lineWidth=$,y.beginPath(),y.moveTo(V[re][0],V[re][1]),y.lineTo(V[re+1][0],V[re+1][1]),y.stroke()}}y.restore()};if(A?(q(z,4.6,.17,"lighter"),q(h,2,.56,"lighter"),q(p,.72,1,"lighter")):(q(F,3.6,.11,"source-over"),q(F,1.65,.72,"source-over"),q(h,1.05,.94,"source-over"),q(p,.48,1,"source-over")),i&&T<.65){let I=(1-T/.65)*u,M=[[t,a],[o,r]];for(let[D,S]of M)y.save(),y.globalCompositeOperation=A?"lighter":"source-over",y.globalAlpha=I*.65,y.fillStyle=A?h:F,Ke(y,D,S,9*I+3,2.2*I+.8,.2),y.fill(),y.globalAlpha=I,y.fillStyle="#ffffff",Ke(y,D,S,5.5*I+2,1.3*I+.5,.2),y.fill(),y.restore()}}})}slash(t,a,o,r,{dur:l=280,bend:s=-28,width:d=16,color:p="#e8194a",midColor:h="#ffbe2e",coreColor:F="#ffffff",inkColor:z="#2a0918",delay:i=0}={}){let c=(t+o)/2,L=(a+r)/2,g=o-t,O=r-a,B=Math.hypot(g,O)||1,y=-O/B,T=g/B,N=c+y*s,A=L+T*s,u=M=>{let D=1-M;return[D*D*t+2*D*M*N+M*M*o,D*D*a+2*D*M*A+M*M*r]},q=M=>{let D=2*(1-M)*(N-t)+2*M*(o-N),S=2*(1-M)*(A-a)+2*M*(r-A),V=Math.hypot(D,S)||1;return[-S/V,D/V]},I=(M,D,S,V,X)=>{let Z=[],re=[];for(let oe=0;oe<=18;oe++){let fe=oe/18,$=D+(S-D)*fe,[ke,ge]=u($),[xe,Oe]=q($),ve=Math.pow(Math.sin(fe*Math.PI),.72)*(.65+.55*fe),Pe=V*ve*.5;Z.push([ke+xe*Pe,ge+Oe*Pe]),re.push([ke-xe*Pe,ge-Oe*Pe])}M.beginPath(),M.moveTo(Z[0][0],Z[0][1]);for(let oe=1;oe<Z.length;oe++)M.lineTo(Z[oe][0],Z[oe][1]);for(let oe=re.length-1;oe>=0;oe--)M.lineTo(re[oe][0],re[oe][1]);M.closePath(),M.fillStyle=X,M.fill()};return this.add({dur:l,delay:i,draw(M,D,S,V){let X=ue(Math.pow(D*1.45,.55),0,1),Q=ue((D-.16)/.84,0,1),Z=D<.6?1:1-(D-.6)/.4;if(X-Q<.02)return;let re=d*(1-D*.45);M.save(),V?(M.globalCompositeOperation="lighter",M.globalAlpha=Z*.35,I(M,Q,X,re*2.1,p)):(M.globalAlpha=Z*.25,I(M,Q,X,re*1.75,p),M.globalAlpha=Z*.75,I(M,Q,X,re*1.15,z)),M.globalAlpha=Z*.96,I(M,Q,X,re,p),M.globalAlpha=Z,I(M,Q,X,re*.62,h),I(M,Q,X,re*.32,F),M.restore()}})}hexShatter(t,a,o=34,{dur:r=580,delay:l=0}={}){let s=[];for(let h=0;h<14;h++){let F=h/14*Math.PI*2+J(-.1,.1),z=F+J(.28,.56),i=J(.15,.48)*o,c=J(.75,1.12)*o,L=(F+z)/2,g=(i+c)*.5,O=Math.cos(L)*g,B=Math.sin(L)*g,y=[[Math.cos(F)*i-O,Math.sin(F)*i-B],[Math.cos(F)*c-O,Math.sin(F)*c-B],[Math.cos(z)*c-O,Math.sin(z)*c-B],[Math.cos(z)*i-O,Math.sin(z)*i-B]];s.push({px0:O,py0:B,poly:y,vx:Math.cos(L)*J(110,235),vy:Math.sin(L)*J(110,235)-J(20,65),rotSpd:J(-11,11),flipSpd:J(5,13),tint:h%3===0?"#a8f8ff":h%3===1?"#3ee0ff":"#c4a8ff"})}let p=[...Array(7)].map((h,F)=>{let z=F/7*Math.PI*2+J(-.2,.2),i=[[0,0]],c=0;for(let L=1;L<=3;L++){c=L/3*o;let g=z+J(-.22,.22);i.push([Math.cos(g)*c,Math.sin(g)*c])}return i});return this.add({dur:r,delay:l,draw(h,F,z,i){if(F<.24){let B=F/.24;h.save(),h.translate(t,a),h.beginPath();for(let y=0;y<6;y++){let T=y/6*Math.PI*2-Math.PI/6,N=Math.cos(T)*o*(.94+.1*B),A=Math.sin(T)*o*(.94+.1*B);y===0?h.moveTo(N,A):h.lineTo(N,A)}h.closePath(),h.fillStyle=i?"rgba(56, 224, 255, 0.24)":"rgba(32, 190, 240, 0.22)",h.fill(),h.strokeStyle=i?"#7ef4ff":"#1680c8",h.lineWidth=2.6,h.stroke(),h.strokeStyle="#ffffff",h.lineWidth=2.2;for(let y of p){h.beginPath(),h.moveTo(y[0][0],y[0][1]);for(let T=1;T<y.length;T++)h.lineTo(y[T][0]*(.4+.65*B),y[T][1]*(.4+.65*B));h.stroke()}h.restore();return}let c=(F-.24)/.76,L=c*(r*.76)/1e3,g=c<.55?1:1-(c-.55)/.45,O=(1-Math.exp(-L*3.8))/3.8;for(let B of s){let y=t+B.px0+B.vx*O,T=a+B.py0+B.vy*O+220*L*L,N=B.rotSpd*L,A=.28+.72*Math.abs(Math.cos(B.flipSpd*L));h.save(),h.translate(y,T),h.rotate(N),h.scale(1,A),h.globalAlpha=g*.92,h.beginPath(),h.moveTo(B.poly[0][0],B.poly[0][1]);for(let u=1;u<B.poly.length;u++)h.lineTo(B.poly[u][0],B.poly[u][1]);h.closePath(),h.fillStyle=B.tint,h.fill(),h.strokeStyle=i?"#ffffff":"#1b3b72",h.lineWidth=1.4,h.stroke(),h.restore()}}})}impactFrame(t,a,{rMax:o=136,spikes:r=28,dur:l=480,colors:s=["#24f0ff","#a84dff","#ffca2c","#ffffff"],delay:d=0}={}){let p=[...Array(r)].map((i,c)=>({a:c/r*Math.PI*2+J(-.08,.08),len:J(.56,1.06),w:J(.028,.074),col:s[c%s.length]})),h=[...Array(56)].map((i,c)=>({a:c/56*Math.PI*2+J(-.025,.025),inR:J(.32,.62),w:J(.01,.036)})),F=[...Array(4)].map((i,c)=>{let L=c*(Math.PI*.5)+J(-.35,.35),g=[];for(let O=0;O<=6;O++){let B=O/6,y=L+(O>0&&O<6?J(-.22,.22):0);g.push({a:y,r:B*.96})}return g}),z=[...Array(14)].map(()=>({a:J(0,Math.PI*2),dist0:J(.28,.62),dist1:J(.88,1.28),sz:J(2.2,5.2),col:s[Math.floor(J(0,s.length))]}));return this.add({dur:l,delay:d,draw(i,c,L,g){let O=s[0]||"#24f0ff",B=s[1]||"#a84dff",y=s[2]||"#ffca2c";if(c<.24){let I=c<.12,M=.84+.2*(c/.24),D=o*M;i.save(),i.translate(t,a),i.beginPath(),i.arc(0,0,D,0,Math.PI*2),i.clip(),i.fillStyle=I?"#ffffff":"#0b0a14",i.fillRect(-D,-D,D*2,D*2),i.fillStyle=I?"#090812":"#ffffff";for(let S of h){let V=D*S.inR;i.beginPath(),i.moveTo(Math.cos(S.a-S.w)*(D*1.05),Math.sin(S.a-S.w)*(D*1.05)),i.lineTo(Math.cos(S.a)*V,Math.sin(S.a)*V),i.lineTo(Math.cos(S.a+S.w)*(D*1.05),Math.sin(S.a+S.w)*(D*1.05)),i.closePath(),i.fill()}i.beginPath();for(let S=0;S<r;S++){let V=p[S],X=D*V.len*.88,Q=D*(S%2===0?.24:.34),Z=V.a+Math.PI/r,re=Math.cos(V.a)*X,oe=Math.sin(V.a)*X,fe=Math.cos(Z)*Q,$=Math.sin(Z)*Q;S===0?i.moveTo(re,oe):i.lineTo(re,oe),i.lineTo(fe,$)}i.closePath(),i.fillStyle=I?"#090812":"#ffffff",i.fill(),i.beginPath(),i.arc(0,0,D*(I?.28:.22),0,Math.PI*2),i.fillStyle=I?"#ffffff":"#090812",i.fill(),i.save(),i.strokeStyle=O,i.lineWidth=6.5,i.shadowColor=O,i.shadowBlur=22,i.beginPath(),i.arc(0,0,D*.62,0,Math.PI*2),i.stroke(),i.strokeStyle="#ffffff",i.lineWidth=2,i.stroke(),i.restore(),i.save(),i.strokeStyle="#ffffff",i.shadowColor=O,i.shadowBlur=12,i.lineWidth=2.6,i.lineJoin="miter";for(let S of F){i.beginPath();for(let V=0;V<S.length;V++){let X=Math.cos(S[V].a)*D*S[V].r,Q=Math.sin(S[V].a)*D*S[V].r;V===0?i.moveTo(X,Q):i.lineTo(X,Q)}i.stroke()}i.restore(),i.restore();return}let T=(c-.24)/.76,N=1-Math.pow(1-T,3),A=Math.pow(1-T,1.25),u=o*(.44+.72*N);if(i.save(),i.translate(t,a),A>.08){i.save(),i.beginPath(),i.arc(0,0,u,0,Math.PI*2),i.clip();let I=i.createRadialGradient(0,0,u*.52,0,0,u);I.addColorStop(0,"rgba(255,255,255,0)"),I.addColorStop(.76,g?"rgba(255,255,255,0.03)":"rgba(20,16,38,0.02)"),I.addColorStop(.94,O),I.addColorStop(1,"rgba(255,255,255,0)"),i.globalAlpha=A*(g?.24:.14),i.fillStyle=I,i.fillRect(-u,-u,u*2,u*2),i.strokeStyle=g?"rgba(180, 232, 255, 0.22)":"rgba(40, 32, 68, 0.12)",i.lineWidth=1,i.globalAlpha=A*(1-T*.5);let M=Math.max(18,u*.26);for(let S=-u;S<=u;S+=M){let V=S/u*u*.22*(1-T*.4);i.beginPath(),i.moveTo(-u,S),i.quadraticCurveTo(0,S+V,u,S),i.stroke(),i.beginPath(),i.moveTo(S,-u),i.quadraticCurveTo(S+V,0,S,u),i.stroke()}i.save(),i.rotate(-.62);let D=i.createLinearGradient(-u,0,u,0);D.addColorStop(0,"rgba(255,255,255,0)"),D.addColorStop(.5,g?"rgba(220,235,255,0.28)":"rgba(60,55,88,0.14)"),D.addColorStop(1,"rgba(255,255,255,0)"),i.globalAlpha=A*.65,i.fillStyle=D,i.beginPath(),i.ellipse(u*.15*T,-u*.08,u*.85,11*(1-T*.4),0,0,Math.PI*2),i.fill(),i.restore(),i.restore()}g&&(i.globalCompositeOperation="lighter");let q=Math.max(1.2,7.5-5.5*T);if(i.globalAlpha=A*(g?.72:.48),i.strokeStyle=B,i.lineWidth=q*.85,i.beginPath(),i.arc(2.4*(1-T*.5),1.6*(1-T*.5),Math.max(2,u-2.2),0,Math.PI*2),i.stroke(),i.globalAlpha=A*(g?.92:.72),i.strokeStyle=O,i.lineWidth=q,g&&(i.shadowColor=O,i.shadowBlur=14),i.beginPath(),i.arc(0,0,u,0,Math.PI*2),i.stroke(),i.shadowBlur=0,i.globalAlpha=A*.88,i.strokeStyle="#ffffff",i.lineWidth=Math.max(1,q*.36),i.beginPath(),i.arc(0,0,u-.5,-Math.PI*.82,-Math.PI*.24),i.stroke(),i.beginPath(),i.arc(0,0,u-.5,Math.PI*.16,Math.PI*.64),i.stroke(),T<.55){let I=T/.55;for(let M=0;M<p.length;M+=2){let D=p[M],S=o*(.22+.48*I),V=o*D.len*(.68+.38*I),X=D.w*(1-I*.75);i.globalAlpha=(1-I)*.68,i.beginPath(),i.moveTo(Math.cos(D.a-X)*S,Math.sin(D.a-X)*S),i.lineTo(Math.cos(D.a)*V,Math.sin(D.a)*V),i.lineTo(Math.cos(D.a+X)*S,Math.sin(D.a+X)*S),i.closePath(),i.fillStyle=D.col,i.fill()}}for(let I of z){let M=o*(I.dist0+(I.dist1-I.dist0)*N),D=Math.cos(I.a)*M,S=Math.sin(I.a)*M-T*14;i.save(),i.translate(D,S),i.rotate(I.a),i.globalAlpha=A*.92,i.fillStyle=I.col,i.beginPath(),i.ellipse(0,0,I.sz*1.45,I.sz*.58,0,0,Math.PI*2),i.fill(),i.fillStyle="#ffffff",i.beginPath(),i.ellipse(0,0,I.sz*.65,I.sz*.25,0,0,Math.PI*2),i.fill(),i.restore()}i.restore()}})}compressRings(t,a,{hw:o=74,hh:r=26,dur:l=360,pri:s="#24f0ff",sec:d="#a84dff",delay:p=0}={}){return this.add({dur:l,delay:p,draw(h,F,z,i){let c=1-Math.pow(F,1.5),L=Math.sin(F*Math.PI)*(i?.82:.62);if(!(L<=.01)){h.save(),h.translate(t,a),i&&(h.globalCompositeOperation="lighter");for(let g=0;g<3;g++){let O=(12+g*16)*(.28+.72*c),B=o+O,y=r+O*.85;h.globalAlpha=L*(1-g*.25),h.strokeStyle=g%2===0?s:d,h.lineWidth=Math.max(1.1,2.4-g*.5),h.beginPath(),h.ellipse(0,0,B,y,0,Math.PI*.64,Math.PI*1.36),h.stroke(),h.beginPath(),h.ellipse(0,0,B,y,0,-Math.PI*.36,Math.PI*.36),h.stroke()}h.restore()}}})}ring(t,a,{r0:o=12,r1:r=96,dur:l=380,color:s="#ffbe2e",outerColor:d="#e8194a",width:p=8,aspect:h=1,tilt:F=0,delay:z=0}={}){return this.add({dur:l,delay:z,draw(i,c,L,g){let O=1-Math.pow(1-c,3),B=o+(r-o)*O,y=Math.max(.8,p*(1-c*.88)),T=1-c*c;i.save(),i.translate(t,a),i.rotate(F),i.scale(1,h),g&&(i.globalCompositeOperation="lighter"),i.beginPath(),i.arc(0,0,B,0,Math.PI*2);let N=g?1:.68;i.strokeStyle=d,i.globalAlpha=T*(g?.34:.2),i.lineWidth=y*2.4*N,i.stroke(),i.strokeStyle=s,i.globalAlpha=T*(g?.94:.85),i.lineWidth=y*1.05*N,i.stroke(),i.strokeStyle="#ffffff",i.globalAlpha=T,i.lineWidth=Math.max(.8,y*.36*N),i.stroke(),i.restore()}})}sparks(t,a,{n:o=16,speed:r=240,dur:l=520,colors:s=["#ffbe2e","#ff2855","#34d8ff","#ffffff"],dir:d=0,spread:p=Math.PI*2,size:h=4.5,gravity:F=190,debris:z=!1,delay:i=0}={}){let c=[...Array(o)].map((L,g)=>{let O=d+J(-p/2,p/2),B=r*J(.38,1.15);return{vx:Math.cos(O)*B,vy:Math.sin(O)*B,col:s[g%s.length],sz:h*J(.65,1.35),rot:J(0,Math.PI*2),rotV:J(-10,10),isCube:z&&g%3===0}});return this.add({dur:l,delay:i,draw(L,g,O,B){let y=g*l/1e3,T=3.4,N=(1-Math.exp(-y*T))/T,A=Math.exp(-y*T),u=g<.55?1:1-(g-.55)/.45;L.save();for(let q of c){let I=t+q.vx*N,M=a+q.vy*N+.5*F*y*y;if(q.isCube){let Z=q.sz*1.45*(1-g*.55);L.save(),L.translate(I,M),L.rotate(q.rot+q.rotV*y),L.globalAlpha=u,L.fillStyle=B?"#2a3048":"#262033",L.fillRect(-Z*.5,-Z*.5,Z,Z*.72),L.fillStyle=q.col,L.fillRect(-Z*.5,-Z*.5,Z,Z*.26),L.restore();continue}let D=q.vx*A,S=q.vy*A+F*y,V=.042,X=I-D*V,Q=M-S*V;L.save(),B&&(L.globalCompositeOperation="lighter"),L.lineCap="round",L.strokeStyle=q.col,L.globalAlpha=u*(B?.5:.4),L.lineWidth=q.sz*1.65*(1-g*.5),L.beginPath(),L.moveTo(X,Q),L.lineTo(I,M),L.stroke(),L.globalAlpha=u*.95,L.lineWidth=q.sz*.85*(1-g*.5),L.stroke(),L.strokeStyle="#ffffff",L.globalAlpha=u,L.lineWidth=Math.max(.8,q.sz*.38*(1-g*.5)),L.beginPath(),L.moveTo((X+I)*.5,(Q+M)*.5),L.lineTo(I,M),L.stroke(),L.restore()}L.restore()}})}smoke(t,a,{n:o=8,dur:r=760,r:l=14,spread:s=24,rise:d=44,tint:p="cool",delay:h=0}={}){let F=[...Array(o)].map((z,i)=>{let c=i/o*Math.PI*2+J(-.35,.35);return{ox:Math.cos(c)*J(.25,1)*s,oy:Math.sin(c)*J(.2,.8)*s*.6,vx:Math.cos(c)*J(18,52),vy:-J(d*.55,d*1.25),r:l*J(.75,1.38),phase:J(0,6.28)}});return this.add({dur:r,delay:h,draw(z,i,c,L){let g=i*r/1e3,O=i<.28?.45+i/.28*.72:1.17+(i-.28)*.32,B=i<.32?i/.32:Math.pow(1-(i-.32)/.68,1.35);for(let y of F){let T=t+y.ox+y.vx*g*.75+Math.sin(g*4+y.phase)*3,N=a+y.oy+y.vy*g,A=y.r*O,u=z.createRadialGradient(T-A*.25,N-A*.28,A*.08,T,N,A);if(L){let q=p==="spectral"?`rgba(180, 245, 225, ${.55*B})`:`rgba(210, 206, 232, ${.52*B})`,I=p==="spectral"?`rgba(92, 74, 155, ${.28*B})`:`rgba(108, 102, 134, ${.26*B})`;u.addColorStop(0,q),u.addColorStop(.62,I),u.addColorStop(1,"rgba(80, 76, 110, 0)")}else{let q=p==="spectral"?`rgba(145, 210, 194, ${.65*B})`:`rgba(220, 214, 228, ${.72*B})`,I=p==="spectral"?`rgba(96, 84, 136, ${.42*B})`:`rgba(132, 124, 148, ${.42*B})`;u.addColorStop(0,q),u.addColorStop(.65,I),u.addColorStop(1,"rgba(120, 112, 138, 0)")}z.fillStyle=u,z.beginPath(),z.arc(T,N,A,0,Math.PI*2),z.fill()}}})}homingBolt(t,a,o,r,{dur:l=300,bend:s=55,color:d="#ff2454",midColor:p="#ffbe2e",onHit:h=null,delay:F=0}={}){let z=o-t,i=r-a,c=Math.hypot(z,i)||1,L=-i/c,g=z/c,O=t+z*.28+L*s,B=a+i*.28+g*s,y=t+z*.72+L*(s*.55),T=a+i*.72+g*(s*.55),N=A=>{let u=1-A;return[u*u*u*t+3*u*u*A*O+3*u*A*A*y+A*A*A*o,u*u*u*a+3*u*u*A*B+3*u*A*A*T+A*A*A*r]};return this.add({dur:l,delay:F,onDone:h,draw(A,u,q,I){let M=ue(Math.pow(u,.78),0,1),D=ue(M-.44,0,1),S=16;A.save(),I&&(A.globalCompositeOperation="lighter"),A.lineCap="round";for(let Q=0;Q<S;Q++){let Z=D+(M-D)*Q/S,re=D+(M-D)*(Q+1)/S,oe=N(Z),fe=N(re),$=(Q+1)/S;A.strokeStyle=d,A.globalAlpha=$*(I?.55:.42),A.lineWidth=$*12,A.beginPath(),A.moveTo(oe[0],oe[1]),A.lineTo(fe[0],fe[1]),A.stroke(),A.strokeStyle=p,A.globalAlpha=$*.95,A.lineWidth=$*5.5,A.stroke(),A.strokeStyle="#ffffff",A.globalAlpha=$,A.lineWidth=Math.max(1,$*2.4),A.stroke()}let[V,X]=N(M);A.fillStyle="#ffffff",A.globalAlpha=1,Ke(A,V,X,11,3.4,M*4),A.fill(),A.restore()}})}speedLines(t,a,o,r,{n:l=9,spreadY:s=22,dur:d=240,color:p="#24d8ff",delay:h=0}={}){let F=[...Array(l)].map(()=>({oy:J(-s,s),s0:J(0,.25),s1:J(.75,1.08),w:J(1.2,2.8)}));return this.add({dur:d,delay:h,draw(z,i,c,L){let g=1-i;z.save(),L&&(z.globalCompositeOperation="lighter");for(let O of F){let B=O.s0+(O.s1-O.s0)*ue(i*.9,0,1),y=ue(O.s1+i*.15,0,1.15),T=t+(o-t)*B,N=a+(r-a)*B+O.oy,A=t+(o-t)*y,u=a+(r-a)*y+O.oy,q=z.createLinearGradient(T,N,A,u);q.addColorStop(0,"rgba(36, 216, 255, 0)"),q.addColorStop(.6,p),q.addColorStop(1,"#ffffff"),z.strokeStyle=q,z.globalAlpha=g*(L?.95:.85),z.lineWidth=O.w*(1-i*.4),z.beginPath(),z.moveTo(T,N),z.lineTo(A,u),z.stroke()}z.restore()}})}glint(t,a,{r:o=24,dur:r=240,color:l="#ffbe2e",rot:s=.25,delay:d=0}={}){return this.add({dur:r,delay:d,draw(p,h,F,z){let i=h<.35?h/.35:1-(h-.35)/.65;p.save(),z&&(p.globalCompositeOperation="lighter"),p.globalAlpha=i*.85,p.fillStyle=l,Ke(p,t,a,o*i*1.25,o*.22*i,s+h*.35),p.fill(),p.globalAlpha=i,p.fillStyle="#ffffff",Ke(p,t,a,o*i*.85,o*.12*i,s+h*.35),p.fill(),p.restore()}})}drawPentagram(t,a,o,r,l,s,d){if(l<=.01)return;let p=ue(l,0,1);t.save(),t.translate(a,o),d&&(t.globalCompositeOperation="lighter");let h=d?"#7c3aed":"#4a26d4",F=d?"#c084fc":"#8b3dff",z="#eefaff",i=(O,B)=>{t.lineCap="round",t.lineJoin="round",t.strokeStyle=h,t.globalAlpha=(d?.32:.24)*Math.min(1,p*2.2),t.lineWidth=B*4.2,t.beginPath(),O(),t.stroke(),t.strokeStyle=F,t.globalAlpha=.88*Math.min(1,p*2),t.lineWidth=B*1.7,t.beginPath(),O(),t.stroke(),t.strokeStyle=z,t.globalAlpha=.96*Math.min(1,p*2),t.lineWidth=Math.max(1,B*.68),t.beginPath(),O(),t.stroke()},c=Math.PI*2*ue(p*1.25,0,1),L=s*(.45+p*.9);if(i(()=>{t.arc(0,0,r,-Math.PI/2+L*.35,-Math.PI/2+L*.35+c)},2.4),p>.12){let O=Math.PI*2*ue((p-.12)*1.3,0,1);i(()=>{t.arc(0,0,r*.86,Math.PI/2-L*.5,Math.PI/2-L*.5+O)},1.5)}if(p>.22){let B=Math.floor(24*ue((p-.22)/.68,0,1));t.save(),t.rotate(L*.25),i(()=>{for(let y=0;y<B;y++){let T=y/24*Math.PI*2,N=r*(y%4===0?.82:.87),A=r*(y%4===0?1.03:.98);t.moveTo(Math.cos(T)*N,Math.sin(T)*N),t.lineTo(Math.cos(T)*A,Math.sin(T)*A)}},1.2),t.restore()}let g=ue((p-.15)/.8,0,1);if(g>0){let O=[0,2,4,1,3,0],B=[...Array(5)].map((N,A)=>{let u=-Math.PI/2+A*Math.PI*2/5+L*.15;return[Math.cos(u)*r*.84,Math.sin(u)*r*.84]}),y=5,T=g*y;i(()=>{for(let N=0;N<y;N++){let A=ue(T-N,0,1);if(A<=0)break;let u=B[O[N]],q=B[O[N+1]];t.moveTo(u[0],u[1]),t.lineTo(u[0]+(q[0]-u[0])*A,u[1]+(q[1]-u[1])*A)}},2.6);for(let N=0;N<5;N++)if(T>=N+.25){let[A,u]=B[O[N]];t.save(),t.globalAlpha=.95,t.fillStyle="#ffffff",Ke(t,A,u,9+p*6,2.5+p*1.5,s*2),t.fill(),t.restore()}}t.restore()}drawCrater(t,a,o,r,l,s){if(l<=.01)return;t.save(),t.translate(a,o),t.globalAlpha=l;let d=t.createRadialGradient(0,0,r*.35,0,0,r*1.12);s?(d.addColorStop(0,"rgba(6, 5, 14, 0.8)"),d.addColorStop(.58,"rgba(34, 26, 62, 0.42)"),d.addColorStop(1,"rgba(18, 14, 34, 0)")):(d.addColorStop(0,"rgba(36, 28, 48, 0.32)"),d.addColorStop(.55,"rgba(72, 62, 86, 0.16)"),d.addColorStop(1,"rgba(72, 62, 86, 0)")),t.fillStyle=d,t.beginPath(),t.arc(0,0,r*1.12,0,Math.PI*2),t.fill();let p=[{a:.18,len:1.02,w:5,kinks:[.06,-.09,.07,-.04],fork:.42},{a:.92,len:.88,w:4.2,kinks:[-.08,.11,-.05,.03],fork:-.48},{a:1.62,len:1.08,w:5.4,kinks:[.09,-.07,.08,-.06],fork:.38},{a:2.38,len:.82,w:3.8,kinks:[-.07,-.05,.1,-.03],fork:0},{a:3.04,len:1.04,w:4.8,kinks:[.05,.09,-.1,.05],fork:-.4},{a:3.82,len:.9,w:4.2,kinks:[-.09,.06,-.08,.04],fork:.46},{a:4.62,len:1,w:5,kinks:[.08,-.1,.06,-.05],fork:-.44},{a:5.42,len:.86,w:3.6,kinks:[-.06,.08,-.04,.03],fork:0}],h=s?"#7e76a8":"#241c30",F=s?"rgba(180,170,230,0.35)":"rgba(255,250,242,0.55)";for(let i of p){let c=r*.46,L=r*i.len*.68,g=[[Math.cos(i.a)*c,Math.sin(i.a)*c]],O=i.a;for(let T=0;T<i.kinks.length;T++){O+=i.kinks[T];let N=c+L*(T+1)/i.kinks.length;g.push([Math.cos(O)*N,Math.sin(O)*N])}let B=[],y=[];for(let T=0;T<g.length;T++){let N=T/(g.length-1),A=i.w*Math.pow(1-N,1.35)*.5,u=g[T],q=g[Math.min(g.length-1,T+1)],I=g[Math.max(0,T-1)],M=q[0]-I[0],D=q[1]-I[1],S=Math.hypot(M,D)||1,V=-D/S,X=M/S;B.push([u[0]+V*A,u[1]+X*A]),y.push([u[0]-V*A,u[1]-X*A])}t.strokeStyle=F,t.lineWidth=1.1,t.beginPath(),t.moveTo(B[0][0]+.8,B[0][1]+.8);for(let T=1;T<B.length;T++)t.lineTo(B[T][0]+.8,B[T][1]+.8);t.stroke(),t.fillStyle=h,t.beginPath(),t.moveTo(B[0][0],B[0][1]);for(let T=1;T<B.length;T++)t.lineTo(B[T][0],B[T][1]);for(let T=y.length-1;T>=0;T--)t.lineTo(y[T][0],y[T][1]);if(t.closePath(),t.fill(),i.fork){let T=g[2],N=i.a+i.fork,A=r*.24,u=T[0]+Math.cos(N+.08)*A*.5,q=T[1]+Math.sin(N+.08)*A*.5,I=T[0]+Math.cos(N-.06)*A,M=T[1]+Math.sin(N-.06)*A,D=-Math.sin(N),S=Math.cos(N);t.beginPath(),t.moveTo(T[0]+D*1.4,T[1]+S*1.4),t.lineTo(u+D*.7,q+S*.7),t.lineTo(I,M),t.lineTo(u-D*.7,q-S*.7),t.lineTo(T[0]-D*1.4,T[1]-S*1.4),t.closePath(),t.fill()}}t.strokeStyle=s?"rgba(130, 118, 172, 0.45)":"rgba(32, 24, 44, 0.5)",t.lineWidth=2;for(let i=0;i<5;i++){let c=i*1.26+.15;t.beginPath(),t.arc(0,0,r*.68,c,c+.65),t.stroke()}let z=[[.78,-.32,11,7,.4],[-.76,.36,12,8,-.5],[.4,.8,10,7,1.1],[-.52,-.72,11,7,.8],[.68,.58,8,5,-.2],[-.82,-.2,8,5,.5],[.14,-.82,9,6,-.9],[-.22,.82,8,5,.3]];for(let[i,c,L,g,O]of z)t.save(),t.translate(i*r*.9,c*r*.9),t.rotate(O),t.fillStyle=s?"#383254":"#554c66",t.strokeStyle=s?"#110e1c":"#1b1526",t.lineWidth=1.5,t.beginPath(),t.moveTo(-L*.55,g*.32),t.lineTo(-L*.22,-g*.58),t.lineTo(L*.52,-g*.22),t.lineTo(L*.36,g*.52),t.closePath(),t.fill(),t.fillStyle=s?"#5b5282":"#857b98",t.beginPath(),t.moveTo(-L*.52,g*.1),t.lineTo(-L*.22,-g*.56),t.lineTo(L*.48,-g*.22),t.lineTo(0,-g*.05),t.closePath(),t.fill(),t.stroke(),t.restore();t.restore()}};var wt=`#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`,mo=`#version 300 es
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
}`,xo=`#version 300 es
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
}`,bo=`#version 300 es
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
}`,lt=class{constructor(){if(this.cv=document.createElement("canvas"),this.cv.id="glass-field-gl",this.cv.setAttribute("aria-hidden","true"),Object.assign(this.cv.style,{position:"fixed",inset:"0",width:"100vw",height:"100vh",pointerEvents:"none",zIndex:"0"}),document.body.prepend(this.cv),this.gl=this.cv.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1,depth:!1,stencil:!1,powerPreference:"high-performance"}),this.ok=!1,!this.gl)return;let t=this.gl;this.halfFloat=!!t.getExtension("EXT_color_buffer_float"),this.internalFmt=this.halfFloat?t.RGBA16F:t.RGBA8,this.texType=this.halfFloat?t.HALF_FLOAT:t.UNSIGNED_BYTE;let a=(s,d)=>{let p=t.createShader(s);if(t.shaderSource(p,d),t.compileShader(p),!t.getShaderParameter(p,t.COMPILE_STATUS))throw new Error("GlassFieldGL shader error: "+t.getShaderInfoLog(p));return p},o=(s,d)=>{let p=t.createProgram();if(t.attachShader(p,a(t.VERTEX_SHADER,s)),t.attachShader(p,a(t.FRAGMENT_SHADER,d)),t.linkProgram(p),!t.getProgramParameter(p,t.LINK_STATUS))throw new Error("GlassFieldGL link error: "+t.getProgramInfoLog(p));return p};this.prScene=o(wt,mo),this.prKawase=o(wt,xo),this.prComp=o(wt,bo),this.vao=t.createVertexArray(),t.bindVertexArray(this.vao);let r=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,r),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),t.STATIC_DRAW),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,2,t.FLOAT,!1,0,0),t.bindVertexArray(null);let l=(s,d)=>{let p={};for(let h of d)p[h]=t.getUniformLocation(s,h);return p};this.uScene=l(this.prScene,["uRes","uTime","uDark","uSolo","uElPri","uElSec","uElDeep","uElHot","uWaveU","uPrevPri","uPrevSec","uPrevDeep","uPillCount"]),this.uScene.uPills=t.getUniformLocation(this.prScene,"uPills[0]"),this.uScene.uPillMeta=t.getUniformLocation(this.prScene,"uPillMeta[0]"),this.uKawase=l(this.prKawase,["uTex","uTexel","uOff"]),this.uComp=l(this.prComp,["uScene","uB1","uB2","uB3","uDark"]),this.dark=!1,this.solo=!1,this.stepped=!1,this.el={id:"arcane",pri:[.64,.22,1],sec:[.95,.34,1],deep:[.3,.06,.64],hot:[1,.94,1]},this.prevEl={pri:[...this.el.pri],sec:[...this.el.sec],deep:[...this.el.deep]},this.waveStart=-1,this.waveDur=580,this.waveFreeze=null,this.pillData=new Float32Array(16*4),this.pillMeta=new Float32Array(16*4),this.pillCount=0,this.pillNodes=[],this.rectsDirty=!0,this.w=0,this.h=0,this.cssW=1,this.cssH=1,this.targets=null,this.t0=performance.now(),this.ok=!0,this._bindEvents(),this._resize(),this._start()}_bindEvents(){let t=()=>{this.rectsDirty=!0};window.addEventListener("scroll",t,{passive:!0}),window.addEventListener("resize",()=>{this._resize(),this.rectsDirty=!0},{passive:!0})}trackPills(t){this.pillNodes=[...t].filter(Boolean),this.rectsDirty=!0}setElement(t,{wave:a=!1}={}){t&&(a&&this.el&&t.id!==this.el.id&&(this.prevEl={pri:[...this.el.pri],sec:[...this.el.sec],deep:[...this.el.deep]},this.waveStart=performance.now(),this.waveFreeze=null,this.rectsDirty=!0),this.el=t)}triggerWave(t=null,a=null){t&&(this.prevEl={pri:[...t.pri],sec:[...t.sec],deep:[...t.deep]}),this.waveFreeze=typeof a=="number"?a:null,this.waveStart=performance.now(),this.rectsDirty=!0}setTheme(t){this.dark=!!t}setSolo(t){this.solo=!!t}_makeTex(t,a){let o=this.gl,r=o.createTexture();return o.bindTexture(o.TEXTURE_2D,r),o.texImage2D(o.TEXTURE_2D,0,this.internalFmt,t,a,0,o.RGBA,this.texType,null),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MIN_FILTER,o.LINEAR),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MAG_FILTER,o.LINEAR),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_WRAP_S,o.CLAMP_TO_EDGE),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_WRAP_T,o.CLAMP_TO_EDGE),r}_makeFbo(t){let a=this.gl,o=a.createFramebuffer();a.bindFramebuffer(a.FRAMEBUFFER,o);let r=[];return t.forEach((l,s)=>{a.framebufferTexture2D(a.FRAMEBUFFER,a.COLOR_ATTACHMENT0+s,a.TEXTURE_2D,l,0),r.push(a.COLOR_ATTACHMENT0+s)}),a.drawBuffers(r),a.bindFramebuffer(a.FRAMEBUFFER,null),o}_destroyTargets(){if(!this.targets)return;let t=this.gl;for(let a of Object.keys(this.targets)){let o=this.targets[a];o.fbo&&t.deleteFramebuffer(o.fbo),o.tex&&t.deleteTexture(o.tex),o.tex2&&t.deleteTexture(o.tex2)}this.targets=null}_resize(){if(!this.ok)return;this.cssW=Math.max(1,window.innerWidth),this.cssH=Math.max(1,window.innerHeight);let t=Math.min(1,window.devicePixelRatio||1),a=Math.max(64,Math.round(this.cssW*t)),o=Math.max(64,Math.round(this.cssH*t));if(a===this.w&&o===this.h&&this.targets)return;this.w=a,this.h=o,this.cv.width=a,this.cv.height=o,this._destroyTargets();let r=this._makeTex(a,o),l=this._makeTex(a,o),s=Math.max(16,a>>1),d=Math.max(16,o>>1),p=Math.max(8,a>>2),h=Math.max(8,o>>2),F=Math.max(4,a>>3),z=Math.max(4,o>>3),i=this._makeTex(s,d),c=this._makeTex(p,h),L=this._makeTex(F,z);this.targets={scene:{fbo:this._makeFbo([r,l]),tex:r,tex2:l,w:a,h:o},b1:{fbo:this._makeFbo([i]),tex:i,w:s,h:d},b2:{fbo:this._makeFbo([c]),tex:c,w:p,h},b3:{fbo:this._makeFbo([L]),tex:L,w:F,h:z}}}_syncPills(){if(!this.rectsDirty)return;this.rectsDirty=!1;let t=0,a=this.cssH,o=this.cssW;for(let r=0;r<this.pillNodes.length&&t<16;r++){let l=this.pillNodes[r];if(!l||!l.isConnected)continue;let s=l.getBoundingClientRect();if(s.width<12||s.height<10||s.bottom<-40||s.top>a+40||s.right<-40||s.left>o+40)continue;let d=t*4;this.pillData[d]=s.left+s.width*.5,this.pillData[d+1]=s.top+s.height*.5,this.pillData[d+2]=s.width*.5,this.pillData[d+3]=s.height*.5;let p=Math.min(s.height*.5,Number(l.dataset.glassRad)||18),h=l.classList.contains("on")||l.classList.contains("lit")||l.classList.contains("checked")||l.classList.contains("charging")?1:.45;this.pillMeta[d]=p,this.pillMeta[d+1]=h,this.pillMeta[d+2]=1,this.pillMeta[d+3]=0,t++}this.pillCount=t}_kawasePass(t,a,o,r,l){let s=this.gl;s.bindFramebuffer(s.FRAMEBUFFER,a.fbo),s.viewport(0,0,a.w,a.h),s.useProgram(this.prKawase),s.activeTexture(s.TEXTURE0),s.bindTexture(s.TEXTURE_2D,t),s.uniform1i(this.uKawase.uTex,0),s.uniform2f(this.uKawase.uTexel,1/o,1/r),s.uniform1f(this.uKawase.uOff,l),s.drawArrays(s.TRIANGLES,0,3)}_render(t){if(!this.ok||!this.targets||document.hidden)return;this._syncPills();let a=this.gl,o=this.targets,r=(t-this.t0)*.001;this.stepped&&(r=Math.floor(r*12)/12),a.bindVertexArray(this.vao),a.disable(a.BLEND),a.bindFramebuffer(a.FRAMEBUFFER,o.scene.fbo),a.viewport(0,0,o.scene.w,o.scene.h),a.useProgram(this.prScene);let l=this.uScene;a.uniform2f(l.uRes,this.cssW,this.cssH),a.uniform1f(l.uTime,r),a.uniform1f(l.uDark,this.dark?1:0),a.uniform1f(l.uSolo,this.solo?1:0),a.uniform3fv(l.uElPri,this.el.pri),a.uniform3fv(l.uElSec,this.el.sec),a.uniform3fv(l.uElDeep,this.el.deep),a.uniform3fv(l.uElHot,this.el.hot);let s=-1;if(typeof this.waveFreeze=="number")s=this.waveFreeze;else if(this.waveStart>=0){let d=(t-this.waveStart)/this.waveDur;d>=1?this.waveStart=-1:d>=0&&(s=1-Math.pow(1-d,2.2))}a.uniform1f(l.uWaveU,s),a.uniform3fv(l.uPrevPri,this.prevEl.pri),a.uniform3fv(l.uPrevSec,this.prevEl.sec),a.uniform3fv(l.uPrevDeep,this.prevEl.deep),a.uniform1i(l.uPillCount,this.pillCount),a.uniform4fv(l.uPills,this.pillData),a.uniform4fv(l.uPillMeta,this.pillMeta),a.drawArrays(a.TRIANGLES,0,3),this._kawasePass(o.scene.tex2,o.b1,o.scene.w,o.scene.h,1.25),this._kawasePass(o.b1.tex,o.b2,o.b1.w,o.b1.h,1.75),this._kawasePass(o.b2.tex,o.b3,o.b2.w,o.b2.h,2.25),a.bindFramebuffer(a.FRAMEBUFFER,null),a.viewport(0,0,this.w,this.h),a.clearColor(0,0,0,0),a.clear(a.COLOR_BUFFER_BIT),a.useProgram(this.prComp),a.activeTexture(a.TEXTURE0),a.bindTexture(a.TEXTURE_2D,o.scene.tex),a.uniform1i(this.uComp.uScene,0),a.activeTexture(a.TEXTURE1),a.bindTexture(a.TEXTURE_2D,o.b1.tex),a.uniform1i(this.uComp.uB1,1),a.activeTexture(a.TEXTURE2),a.bindTexture(a.TEXTURE_2D,o.b2.tex),a.uniform1i(this.uComp.uB2,2),a.activeTexture(a.TEXTURE3),a.bindTexture(a.TEXTURE_2D,o.b3.tex),a.uniform1i(this.uComp.uB3,3),a.uniform1f(this.uComp.uDark,this.dark?1:0),a.drawArrays(a.TRIANGLES,0,3),a.bindVertexArray(null)}_start(){let t=0,a=o=>{o-t>450&&(this.rectsDirty=!0,t=o),this._render(o),requestAnimationFrame(a)};requestAnimationFrame(a)}};var Ae={arcane:{id:"arcane",label:"Arcane",aura:"arcane",sfx:"arcane",pri:[.64,.22,1],sec:[.95,.34,1],deep:[.3,.06,.64],hot:[1,.94,1],ink:[.16,.05,.28],hex:{pri:"#a84dff",sec:"#f056ff",light:"#f0c4ff",deep:"#4c129e",darkInk:"#18082e",sparks:["#a84dff","#f056ff","#e4b6ff","#ffffff"],ring:"#f0c4ff",ringOut:"#9c2eff",boltMid:"#e8b6ff",boltOut:"#7e22ff",boltDark:"#d874ff",slash:"#a83dff",slashMid:"#f486ff",cubeRim:"#d874ff",crest0:"#f2c4ff",crest1:"#a83dff",crest2:"#5812b8"},crystal:{f0D:"#df8cff",f0L:"#cc66ff",f1D:"#9a36f0",f1L:"#8020d8",f2D:"#4c1288",f2L:"#3a0c6e",f3D:"#2d0a56",f3L:"#240748",f4D:"#6e20c4",f4L:"#5814a8",f5D:"#f8dcff",f5L:"#efc6ff",t0D:"#fff2ff",t0L:"#f7d8ff",t1D:"#b850ff",t1L:"#9c34f2",t2D:"#4c1494",t2L:"#400e7e",glow:"#d45cff",glint:"#e69cff",runeD:"rgba(238, 198, 255, 0.78)",runeL:"rgba(138, 52, 214, 0.62)",lineD:"rgba(212, 152, 255, 0.54)",lineL:"rgba(148, 62, 224, 0.46)",innerD:"rgba(196, 128, 255, 0.36)",innerL:"rgba(156, 76, 228, 0.34)",nodeD:"rgba(236, 196, 255, 0.70)",nodeL:"rgba(154, 62, 232, 0.60)"},zCleave:{g0:"#9c28ff",g1:"#f062ff",g2:"#6a12d8",glow:"#d454ff",ink:"#1a062c",whipD:"#f8d2ff",whipL:"#a838ff"}},thunder:{id:"thunder",label:"Thunder",aura:"volt",sfx:"cyan",pri:[.08,.9,.96],sec:[1,.76,.16],deep:[.05,.32,.56],hot:[1,.99,.88],ink:[.05,.18,.24],hex:{pri:"#24f0ff",sec:"#ffca2c",light:"#c2fcff",deep:"#0e4c86",darkInk:"#091826",sparks:["#24f0ff","#ffca2c","#98f8ff","#ffffff"],ring:"#b8fcff",ringOut:"#1698ff",boltMid:"#c4fbff",boltOut:"#1688ff",boltDark:"#38f2ff",slash:"#1698ff",slashMid:"#ffcf38",cubeRim:"#38f2ff",crest0:"#e2ffff",crest1:"#24dcff",crest2:"#0e58b8"},crystal:{f0D:"#9efcff",f0L:"#62e8ff",f1D:"#18a8f0",f1L:"#1084d8",f2D:"#0d4488",f2L:"#0a3670",f3D:"#07224d",f3L:"#051a3c",f4D:"#1c78c8",f4L:"#1462b0",f5D:"#fff6c4",f5L:"#ffe68c",t0D:"#ffffff",t0L:"#e6fcff",t1D:"#38dcff",t1L:"#18b4f0",t2D:"#0d4288",t2L:"#0a3674",glow:"#28f0ff",glint:"#9ef8ff",runeD:"rgba(196, 250, 255, 0.82)",runeL:"rgba(14, 124, 178, 0.68)",lineD:"rgba(92, 236, 255, 0.56)",lineL:"rgba(14, 148, 198, 0.48)",innerD:"rgba(255, 212, 92, 0.40)",innerL:"rgba(218, 148, 18, 0.38)",nodeD:"rgba(255, 224, 120, 0.78)",nodeL:"rgba(20, 148, 198, 0.65)"},zCleave:{g0:"#ff8c12",g1:"#ffd838",g2:"#ff5c10",glow:"#ffaa18",ink:"#1a0c04",whipD:"#fff6ba",whipL:"#ffae18"}},solar:{id:"solar",label:"Solar",aura:"solar",sfx:"solar",pri:[1,.22,.3],sec:[1,.72,.14],deep:[.48,.04,.14],hot:[1,.96,.84],ink:[.22,.04,.08],hex:{pri:"#ff3454",sec:"#ffbe2e",light:"#ffe0a8",deep:"#7a0c26",darkInk:"#240810",sparks:["#ff3454","#ffbe2e","#ff8c42","#ffffff"],ring:"#ffe0a8",ringOut:"#e8194a",boltMid:"#ffe294",boltOut:"#e8194a",boltDark:"#ff6438",slash:"#e8194a",slashMid:"#ffbe2e",cubeRim:"#ff7040",crest0:"#fff0b8",crest1:"#ff5a30",crest2:"#a80c30"},crystal:{f0D:"#ffcf70",f0L:"#ffb048",f1D:"#ff3856",f1L:"#e62044",f2D:"#8a0e2c",f2L:"#6e0a22",f3D:"#4a0618",f3L:"#3a0412",f4D:"#c81c40",f4L:"#a61432",f5D:"#fff0c2",f5L:"#ffe09a",t0D:"#fff6dc",t0L:"#ffedd0",t1D:"#ff5a3c",t1L:"#e83828",t2D:"#7a0a24",t2L:"#62081c",glow:"#ff4258",glint:"#ffd888",runeD:"rgba(255, 224, 174, 0.82)",runeL:"rgba(196, 32, 64, 0.66)",lineD:"rgba(255, 134, 112, 0.56)",lineL:"rgba(214, 42, 74, 0.48)",innerD:"rgba(255, 198, 78, 0.40)",innerL:"rgba(222, 128, 22, 0.36)",nodeD:"rgba(255, 218, 124, 0.78)",nodeL:"rgba(214, 42, 74, 0.64)"},zCleave:{g0:"#e8194a",g1:"#ffbe2e",g2:"#ff4a18",glow:"#ff5432",ink:"#22060c",whipD:"#ffe8a2",whipL:"#e82848"}}},Nt=["arcane","thunder","solar"],Ut="arcane",go=new Set;function Ht(){return Ae[Ut]||Ae.arcane}function yt(_){let t=Ae[_]?_:"arcane";Ut=t;let a=Ae[t];for(let o of go)o(a,t);return a}var Gt={solar:{top:"#fffef2",mid:"#ffcf33",bot:"#ff2b55",stroke:"#171122",shadow:"#e5134d"},cyan:{top:"#ffffff",mid:"#78f2ff",bot:"#1e78ff",stroke:"#0c1830",shadow:"#1b85f0"},thunder:{top:"#ffffff",mid:"#ffdf5c",bot:"#18c8ff",stroke:"#0d162c",shadow:"#e89614"},spectral:{top:"#f4fffb",mid:"#3cf0b4",bot:"#7b4dff",stroke:"#151930",shadow:"#7b4dff"},arcane:{top:"#ffffff",mid:"#f08cff",bot:"#7822e8",stroke:"#160a2a",shadow:"#c434ff"},impact:{top:"#ffffff",mid:"#ffe478",bot:"#ff1f4a",stroke:"#110c1c",shadow:"#110c1c"},overdrive:{top:"#ffffff",mid:"#fff08a",bot:"#ff2442",stroke:"#120b1c",shadow:"#ff9618"}},vo=0;function qt(_,{x:t="50%",y:a="14%",palette:o="solar",size:r=30,tilt:l=-11,zIndex:s=20}={}){let d=Gt[o]||Gt.solar,p="sfx-g-"+ ++vo,h=[..._],F=Math.max(130,h.length*r*1.12+56),z=r*2.2,i=document.createElement("div");i.className="sfx-pop",Object.assign(i.style,{position:"absolute",left:typeof t=="number"?t+"px":t,top:typeof a=="number"?a+"px":a,width:F+"px",height:z+"px",marginLeft:-F/2+"px",marginTop:-z/2+"px",pointerEvents:"none",zIndex:String(s),transformOrigin:"50% 60%"});let c=h.map((B,y)=>{let T="\u30A1\u30A3\u30A5\u30A7\u30A9\u30C3\u30E3\u30E5\u30E7\u30FB".includes(B),N=B==="!"||B==="\uFF01",A=(y%2===0?-2:2.2)+(T?3.2:0)-(N?2.5:0),u=T?r*.78:N?r*1.16:r*(1+(y===0?.14:0));return`<tspan dx="${(y===0?0:-r*.05).toFixed(1)}" dy="${A.toFixed(1)}" font-size="${u.toFixed(1)}">${B}</tspan>`}).join(""),L=F/2,g=z*.62,O=`font-family="'Noto Sans CJK JP Black', 'Noto Sans CJK JP', 'Noto Sans JP', 'Hiragino Kaku Gothic StdN', ui-sans-serif, system-ui, sans-serif" font-weight="900" font-style="italic" text-anchor="middle"`;return i.innerHTML=`<svg width="${F}" height="${z}" viewBox="0 0 ${F} ${z}" overflow="visible" aria-hidden="true">
    <defs>
      <linearGradient id="${p}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${d.top}"/>
        <stop offset="50%" stop-color="${d.mid}"/>
        <stop offset="100%" stop-color="${d.bot}"/>
      </linearGradient>
    </defs>
    <g transform="translate(${L}, ${g}) skewX(-12) rotate(${l})">
      <text x="5" y="6" ${O} fill="${d.shadow}" stroke="${d.stroke}" stroke-width="${(r*.26).toFixed(1)}" stroke-linejoin="round" paint-order="stroke fill" opacity="0.94">${c}</text>
      <text x="0" y="0" ${O} fill="url(#${p})" stroke="${d.stroke}" stroke-width="${(r*.22).toFixed(1)}" stroke-linejoin="round" paint-order="stroke fill">${c}</text>
    </g>
  </svg>`,i}function Vt(_,t,a={}){let{dur:o=780,scale:r=1}=a,l=qt(t,a);_.appendChild(l);let s=l.animate([{opacity:0,transform:`scale(${.35*r}, ${1.55*r}) translateY(10px)`},{opacity:1,transform:`scale(${1.18*r}, ${.88*r}) translateY(-4px)`,offset:.14},{opacity:1,transform:`scale(${.98*r}, ${1.03*r}) translate(-2px, -2px)`,offset:.28},{opacity:1,transform:`scale(${1.02*r}, ${.99*r}) translate(2px, -4px)`,offset:.48},{opacity:1,transform:`scale(${1*r}) translateY(-6px)`,offset:.72},{opacity:0,transform:`scale(${1.12*r}, ${.86*r}) translateY(-16px)`}],{duration:o,easing:"cubic-bezier(0.16, 1, 0.3, 1)",fill:"forwards"});return s.onfinish=()=>l.remove(),l}function Wt(_,t,a={}){let{tremble:o=2.2,scale:r=1}=a,l=qt(t,{zIndex:14,...a});_.appendChild(l),l.animate([{opacity:0,transform:`scale(${.4*r}, ${1.5*r}) translateY(12px)`},{opacity:1,transform:`scale(${1.15*r}, ${.92*r}) translateY(-3px)`,offset:.55},{opacity:1,transform:`scale(${r}) translateY(0)`}],{duration:240,easing:"cubic-bezier(0.16, 1, 0.3, 1)",fill:"forwards"});let s=l.animate([{transform:`scale(${r}) translate(${-o}px, ${-o*.6}px)`},{transform:`scale(${r*1.04}) translate(${o}px, ${o*.5}px)`},{transform:`scale(${r*.99}) translate(${-o*.6}px, ${o*.7}px)`},{transform:`scale(${r*1.03}) translate(${o*.8}px, ${-o*.5}px)`}],{duration:190,iterations:1/0,delay:230,easing:"steps(2)"});return{el:l,remove(){s.cancel(),l.remove()}}}var wo={lv1:"sounds/lv1-ignite.wav",lv2:"sounds/lv2-overclock.wav",lv3:"sounds/lv3-max.wav",lv3Alt:"sounds/lv3-max-alt.wav",aura:"sounds/aura-storm.wav",bolt1:"sounds/bolt-1.wav",bolt2:"sounds/bolt-2.wav",bolt3:"sounds/bolt-3.wav",flash:"sounds/flash-step.wav",beamDeadlock:"sounds/beam-deadlock.wav",beamSweep:"sounds/beam-sweep.wav",beamPush:"sounds/beam-push.wav",beamBreak:"sounds/beam-break.wav",beamBreakAlt:"sounds/beam-break-alt.wav",sealAwake:"sounds/seal-awake.wav",sealImplode:"sounds/seal-implode.wav",sealDetonate:"sounds/seal-detonate.wav",sealEmbers:"sounds/seal-embers.wav",toggleFlashStep:"sounds/toggle-flashstep.wav",toggleBoom:"sounds/toggle-boom.wav",toggleLock:"sounds/toggle-lock.wav",toggleOff:"sounds/toggle-off.wav",parryClang:"sounds/parry-clang.wav",parryCrush:"sounds/parry-crush.wav",parryChain:"sounds/parry-chain.wav",dropHover:"sounds/drop-hover.wav",dropImpact:"sounds/drop-impact.wav",dropVerify:"sounds/drop-verify.wav"},kt=class{constructor(){this.ctx=null,this.muted=!1,this.noiseBuf=null,this.onEvent=null,this.buffers=new Map,this._loading=!1,this._boltIdx=0}_emit(t,...a){this.onEvent&&this.onEvent(t,...a)}_loadSamples(t){if(!(this._loading||!t||typeof fetch!="function")){this._loading=!0;for(let[a,o]of Object.entries(wo))fetch(new URL(o.replace(/^sounds\//,""),this.base||new URL("sounds/",document.baseURI))).then(r=>r.ok?r.arrayBuffer():null).then(r=>r?t.decodeAudioData(r):null).then(r=>{r&&this.buffers.set(a,r)}).catch(()=>{})}}_playSample(t,{vol:a=.72,rate:o=1}={}){let r=this.ensure();if(!r)return!1;let l=this.buffers.get(t);if(!l)return!1;let s=r.createBufferSource();s.buffer=l,s.playbackRate.value=o;let d=r.createGain();return d.gain.value=a,s.connect(d).connect(r.destination),s.start(r.currentTime),!0}ensure(){if(this.muted)return null;if(!this.ctx){let t=window.AudioContext||window.webkitAudioContext;if(!t)return null;this.ctx=new t,this._loadSamples(this.ctx)}if(this.ctx.state==="suspended"&&this.ctx.resume().catch(()=>{}),!this.noiseBuf&&this.ctx){let t=this.ctx.sampleRate,a=this.ctx.createBuffer(1,t*1.2,t),o=a.getChannelData(0);for(let r=0;r<o.length;r++)o[r]=Math.random()*2-1;this.noiseBuf=a}return this.ctx}unleash(){if(this._emit("unleash"),this._playSample("lv3Alt",{vol:.72,rate:1.04}))return;let t=this.ensure();if(!t)return;let a=t.currentTime,o=t.createOscillator(),r=t.createGain();o.type="sawtooth",o.frequency.setValueAtTime(175,a),o.frequency.exponentialRampToValueAtTime(34,a+.34),r.gain.setValueAtTime(.28,a),r.gain.exponentialRampToValueAtTime(.001,a+.38);let l=t.createBiquadFilter();l.type="lowpass",l.frequency.setValueAtTime(420,a),o.connect(l).connect(r).connect(t.destination),o.start(a),o.stop(a+.4);let s=t.createBufferSource();s.buffer=this.noiseBuf;let d=t.createBiquadFilter();d.type="bandpass",d.frequency.setValueAtTime(1800,a),d.frequency.exponentialRampToValueAtTime(280,a+.25);let p=t.createGain();p.gain.setValueAtTime(.24,a),p.gain.exponentialRampToValueAtTime(.001,a+.28),s.connect(d).connect(p).connect(t.destination),s.start(a),s.stop(a+.3)}crackle(t=1){this._emit("crackle",t);let a=["bolt1","bolt2","bolt3"],o=a[this._boltIdx++%a.length];if(this._playSample(o,{vol:.36,rate:.94+Math.random()*.14*t}))return;let r=this.ensure();if(!r)return;let l=r.currentTime,s=r.createBufferSource();s.buffer=this.noiseBuf;let d=r.createBiquadFilter();d.type="bandpass",d.frequency.setValueAtTime(2400*t,l),d.Q.value=3.2;let p=r.createGain();p.gain.setValueAtTime(.08,l),p.gain.exponentialRampToValueAtTime(.001,l+.065),s.connect(d).connect(p).connect(r.destination),s.start(l),s.stop(l+.07)}beamSweep(t=1){this._emit("beamSweep",t),!this._playSample("beamSweep",{vol:.44,rate:.92+t*.16})&&this.crackle(t)}beamPush(){this._emit("beamPush"),!this._playSample("beamPush",{vol:.78})&&this.levelUp(2)}beamBreak(){this._emit("beamBreak"),!this._playSample("beamBreak",{vol:.92})&&this.levelUp(3)}sealAwake(){this._emit("sealAwake"),!this._playSample("sealAwake",{vol:.72})&&this.levelUp(1)}sealImplode(){this._emit("sealImplode"),!this._playSample("sealImplode",{vol:.78})&&this.sealPulse(.75)}sealDetonate(){this._emit("sealDetonate"),!this._playSample("sealDetonate",{vol:.94})&&this.unleash()}toggleFlashStep(){this._emit("toggleFlashStep"),!this._playSample("toggleFlashStep",{vol:.78})&&this.flashStep(!0)}toggleBoom(){this._emit("toggleBoom"),!this._playSample("toggleBoom",{vol:.88})&&this.levelUp(2)}toggleOff(){this._emit("toggleOff"),!this._playSample("toggleOff",{vol:.72})&&this.flashStep(!1)}parryClang(){this._emit("parryClang"),!this._playSample("parryClang",{vol:.84})&&this.crackle(1.5)}parryCrush(){this._emit("parryCrush"),!this._playSample("parryCrush",{vol:.9})&&this.shatter()}parryChain(){this._emit("parryChain"),!this._playSample("parryChain",{vol:.94})&&this.levelUp(3)}dropHover(){this._emit("dropHover"),!this._playSample("dropHover",{vol:.78})&&this.sealImplode()}dropImpact(){this._emit("dropImpact"),!this._playSample("dropImpact",{vol:.95})&&this.unleash()}dropVerify(){this._emit("dropVerify"),!this._playSample("dropVerify",{vol:.86})&&this.parryClang()}levelUp(t){if(this._emit("levelUp",t),t===1&&this._playSample("lv1",{vol:.72})||t===2&&this._playSample("lv2",{vol:.8})||t===3&&this._playSample("lv3",{vol:.9}))return;let a=this.ensure();if(!a)return;let o=a.currentTime;(t===1?[523.25,659.25]:t===2?[659.25,880]:[587.33,880,1174.66,1760]).forEach((l,s)=>{let d=a.createOscillator(),p=a.createGain();d.type=t===3?"triangle":"sine",d.frequency.setValueAtTime(l,o+s*.035),t===3&&d.frequency.exponentialRampToValueAtTime(l*1.015,o+.45),p.gain.setValueAtTime(t===3?.12:.09,o+s*.035),p.gain.exponentialRampToValueAtTime(.001,o+(t===3?.55:.22)+s*.035),d.connect(p).connect(a.destination),d.start(o+s*.035),d.stop(o+.65)}),t===3&&this.unleash()}shatter(){let t=this.ensure();if(!t)return;let a=t.currentTime;[1920,2640,3380,4120].forEach((o,r)=>{let l=t.createOscillator(),s=t.createGain();l.type="sine",l.frequency.setValueAtTime(o,a+r*.018),l.frequency.exponentialRampToValueAtTime(o*.72,a+.18+r*.018),s.gain.setValueAtTime(.07,a+r*.018),s.gain.exponentialRampToValueAtTime(.001,a+.2+r*.018),l.connect(s).connect(t.destination),l.start(a+r*.018),l.stop(a+.24)}),this.slash(1.15)}puff(){let t=this.ensure();if(!t)return;let a=t.currentTime,o=t.createBufferSource();o.buffer=this.noiseBuf;let r=t.createBiquadFilter();r.type="lowpass",r.frequency.setValueAtTime(900,a),r.frequency.exponentialRampToValueAtTime(220,a+.22);let l=t.createGain();l.gain.setValueAtTime(.11,a),l.gain.exponentialRampToValueAtTime(.001,a+.24),o.connect(r).connect(l).connect(t.destination),o.start(a),o.stop(a+.25)}flashStep(t){if(this._emit("flashStep",t),this._playSample("flash",{vol:.72,rate:t?1.04:.92}))return;let a=this.ensure();if(!a)return;let o=a.currentTime,r=a.createOscillator(),l=a.createGain();r.type="sine",r.frequency.setValueAtTime(t?540:1280,o),r.frequency.exponentialRampToValueAtTime(t?1960:420,o+.085),l.gain.setValueAtTime(.13,o),l.gain.exponentialRampToValueAtTime(.001,o+.11),r.connect(l).connect(a.destination),r.start(o),r.stop(o+.12),this.crackle(1.4)}slash(t=1){let a=this.ensure();if(!a)return;let o=a.currentTime,r=a.createBufferSource();r.buffer=this.noiseBuf;let l=a.createBiquadFilter();l.type="bandpass",l.Q.value=2.4,l.frequency.setValueAtTime(3600*t,o),l.frequency.exponentialRampToValueAtTime(620*t,o+.14);let s=a.createGain();s.gain.setValueAtTime(.16,o),s.gain.exponentialRampToValueAtTime(.001,o+.16),r.connect(l).connect(s).connect(a.destination),r.start(o),r.stop(o+.18)}homing(){let t=this.ensure();if(!t)return;let a=t.currentTime,o=t.createOscillator(),r=t.createGain();o.type="triangle",o.frequency.setValueAtTime(920,a),o.frequency.exponentialRampToValueAtTime(1640,a+.24),r.gain.setValueAtTime(.08,a),r.gain.exponentialRampToValueAtTime(.001,a+.27),o.connect(r).connect(t.destination),o.start(a),o.stop(a+.28)}jab(){let t=this.ensure();if(!t)return;let a=t.currentTime,o=t.createOscillator(),r=t.createGain();o.type="triangle",o.frequency.setValueAtTime(480+Math.random()*240,a),o.frequency.exponentialRampToValueAtTime(160,a+.04),r.gain.setValueAtTime(.06,a),r.gain.exponentialRampToValueAtTime(.001,a+.045),o.connect(r).connect(t.destination),o.start(a),o.stop(a+.05)}sealPulse(t){let a=this.ensure();if(!a)return;let o=a.currentTime,r=a.createOscillator(),l=a.createGain();r.type="sine";let s=220+t*540;r.frequency.setValueAtTime(s,o),r.frequency.exponentialRampToValueAtTime(s*1.18,o+.09),l.gain.setValueAtTime(.06+t*.05,o),l.gain.exponentialRampToValueAtTime(.001,o+.11),r.connect(l).connect(a.destination),r.start(o),r.stop(o+.12)}cutIn(){let t=this.ensure();if(!t)return;let a=t.currentTime;[440,659.25,1108.73,1760].forEach((o,r)=>{let l=t.createOscillator(),s=t.createGain();l.type="sawtooth";let d=t.createBiquadFilter();d.type="lowpass",d.frequency.value=2600,l.frequency.setValueAtTime(o,a+r*.015),s.gain.setValueAtTime(.055,a+r*.015),s.gain.exponentialRampToValueAtTime(.001,a+.34),l.connect(d).connect(s).connect(t.destination),l.start(a+r*.015),l.stop(a+.36)})}elementShift(t="arcane"){this._emit("elementShift",t);let a=this.ensure();if(!a)return;let o=a.currentTime;if(t==="thunder"){let s=a.createOscillator(),d=a.createGain();s.type="sawtooth";let p=a.createBiquadFilter();p.type="bandpass",p.Q.value=3.2,p.frequency.setValueAtTime(2800,o),p.frequency.exponentialRampToValueAtTime(720,o+.14),s.frequency.setValueAtTime(2180,o),s.frequency.exponentialRampToValueAtTime(340,o+.09),s.frequency.exponentialRampToValueAtTime(1640,o+.22),d.gain.setValueAtTime(.14,o),d.gain.exponentialRampToValueAtTime(.001,o+.26),s.connect(p).connect(d).connect(a.destination),s.start(o),s.stop(o+.28),this.crackle(1.65),setTimeout(()=>this.crackle(1.25),70);return}if(t==="solar"){let s=a.createBufferSource();s.buffer=this.noiseBuf;let d=a.createBiquadFilter();d.type="bandpass",d.Q.value=1.6,d.frequency.setValueAtTime(340,o),d.frequency.exponentialRampToValueAtTime(2150,o+.14),d.frequency.exponentialRampToValueAtTime(520,o+.42);let p=a.createGain();p.gain.setValueAtTime(.001,o),p.gain.linearRampToValueAtTime(.22,o+.07),p.gain.exponentialRampToValueAtTime(.001,o+.44),s.connect(d).connect(p).connect(a.destination),s.start(o),s.stop(o+.46);let h=a.createOscillator(),F=a.createGain();h.type="sine",h.frequency.setValueAtTime(132,o),h.frequency.exponentialRampToValueAtTime(42,o+.3),F.gain.setValueAtTime(.26,o),F.gain.exponentialRampToValueAtTime(.001,o+.34),h.connect(F).connect(a.destination),h.start(o),h.stop(o+.36);return}[587.33,880,1318.51,1760].forEach((s,d)=>{let p=a.createOscillator(),h=a.createGain();p.type=d%2===0?"sine":"triangle",p.frequency.setValueAtTime(s*.996,o+d*.022),p.frequency.exponentialRampToValueAtTime(s*1.012,o+.36),h.gain.setValueAtTime(.001,o+d*.022),h.gain.linearRampToValueAtTime(.068-d*.01,o+d*.022+.035),h.gain.exponentialRampToValueAtTime(.001,o+.44),p.connect(h).connect(a.destination),p.start(o+d*.022),p.stop(o+.46)});let r=a.createOscillator(),l=a.createGain();r.type="sine",r.frequency.setValueAtTime(155,o),r.frequency.exponentialRampToValueAtTime(56,o+.32),l.gain.setValueAtTime(.18,o),l.gain.exponentialRampToValueAtTime(.001,o+.36),r.connect(l).connect(a.destination),r.start(o),r.stop(o+.38)}comboTick(t=1){let a=this.ensure();if(!a)return;let o=a.currentTime,r=[0,2,4,7,9,12,14,16,19,21,24],l=r[Math.min(r.length-1,Math.max(0,(t-1)%r.length))],s=t>11?1.25:1,d=440*Math.pow(2,l/12)*s,p=a.createOscillator(),h=a.createGain();if(p.type="triangle",p.frequency.setValueAtTime(d,o),p.frequency.exponentialRampToValueAtTime(d*1.12,o+.055),h.gain.setValueAtTime(.075,o),h.gain.exponentialRampToValueAtTime(.001,o+.085),p.connect(h).connect(a.destination),p.start(o),p.stop(o+.095),t>0&&t%5===0){let F=a.createOscillator(),z=a.createGain();F.type="sine",F.frequency.setValueAtTime(d*2,o),z.gain.setValueAtTime(.055,o),z.gain.exponentialRampToValueAtTime(.001,o+.16),F.connect(z).connect(a.destination),F.start(o),F.stop(o+.18)}}},be=new kt;var Tt=`/* Aura Clash UI: the stylesheet every control's shadow root adopts.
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
`;var ko="../sounds/";function To(){let _=document.documentElement,t={dark:_.dataset.auraTheme==="dark",stepped:_.dataset.auraMotion==="twos",el:Ae[_.dataset.auraElement]?_.dataset.auraElement:"arcane"},a=new Set,o=new Set,r=null;be.base=new URL(ko,import.meta.url),yt(t.el),document.head.append(Object.assign(document.createElement("style"),{textContent:":where(html, body){overflow-x:clip}"}));let l=null,s=g=>{g.adoptedStyleSheets!==void 0&&typeof CSSStyleSheet=="function"&&"replaceSync"in CSSStyleSheet.prototype?(l||(l=new CSSStyleSheet,l.replaceSync(Tt)),g.adoptedStyleSheets=[l]):g.prepend(Object.assign(document.createElement("style"),{textContent:Tt}))},d=g=>g==="thunder"?1:g==="solar"?2:0,p=()=>{for(let g of o)g({...t})};function h(g){t.dark=g==="dark"||g===!0;for(let O of a)O._applyTheme();r?.setTheme(t.dark),p()}function F(g){t.stepped=g==="twos"||g===!0;for(let O of a)O._applyMotion();r&&(r.stepped=t.stepped),p()}function z(g,{wave:O=!1}={}){let B=Ae[t.el],y=yt(g);t.el=y.id;for(let T of a)T._applyElement(y);return r?.setElement(y,{wave:O&&B.id!==y.id}),B.id!==y.id&&be.elementShift?.(y.id),p(),y.id}let i=".unleash, .meter .pill, .tp, .tabs, .ki input, .seal-btn, .toast, .drop-zone, .drop-verified, .copy-bar";function c(){r&&r.trackPills([...a].flatMap(g=>[...g.shadowRoot.querySelectorAll(i)]))}function L(g=!0){return g&&!r?(r=new lt,r.setSolo(!1),r.setTheme(t.dark),r.stepped=t.stepped,r.setElement(Ae[t.el]),c()):!g&&r&&(r.cv?.remove(),r.ok=!1,r=null),!!r}return addEventListener("resize",()=>{for(let g of a)g._layout();r&&(r.rectsDirty=!0)}),{version:"1.0.0",ELEMENTS:Ae,ELEMENT_KEYS:Nt,state:t,sound:be,instances:a,adopt:s,elStyleIdx:d,trackPills:c,setTheme:h,setMotion:F,setElement:z,get theme(){return t.dark?"dark":"paper"},get motion(){return t.stepped?"twos":"smooth"},get element(){return t.el},get muted(){return be.muted},set muted(g){be.muted=!!g,p()},field:L,get fieldOn(){return!!r},get glass(){return r},sounds(g){be.base=new URL(g,document.baseURI),be._loading=!1,be.buffers?.clear?.(),be.ctx&&be._loadSamples(be.ctx)},on(g){return o.add(g),()=>o.delete(g)},AuraLayer:st,registerAura:Ft,VfxCanvas:it,spawnSfx:Vt,mountLiveSfx:Wt,getElement:Ht}}var te=window.AuraClash||=To();function Eo(_){return new Proxy(document,{get(t,a){if(a==="getElementById")return r=>_.getElementById(r);if(a==="querySelector")return r=>_.querySelector(r);if(a==="querySelectorAll")return r=>_.querySelectorAll(r);let o=Reflect.get(t,a);return typeof o=="function"?o.bind(t):o}})}var nt=class extends HTMLElement{connectedCallback(){if(this._built){te.instances.add(this),te.trackPills();return}this._built=!0;let t=this.constructor,a=this.attachShadow({mode:"open"});te.adopt(a);let o=this._body=document.createElement("div");o.className="ac-body",o.innerHTML=`<section class="cell" data-k="${t.key}">${t.markup}</section><p class="sr" aria-live="polite"></p>`,a.append(o),this._cell=o.firstElementChild,this._live=o.lastElementChild,this._auras=[],this._fxs=[],this._layouts=[],te.instances.add(this),this._applyTheme(),this._applyMotion(),o.dataset.el=te.state.el;let r={},l=this,s={root:a,body:o,cell:this._cell,host:this,document:Eo(a),soloKey:this.hasAttribute("featured")?t.key:null,state:te.state,ELEMENTS:te.ELEMENTS,getElement:te.getElement,elStyleIdx:te.elStyleIdx,sound:te.sound,spawnSfx:te.spawnSfx,mountLiveSfx:te.mountLiveSfx,layoutCallbacks:this._layouts,api:new Proxy(r,{set(p,h,F){p[h]=F;for(let[z,i]of Object.entries(Object.getOwnPropertyDescriptors(F)))z in t.prototype&&!(z in HTMLElement.prototype)||z in HTMLElement.prototype&&z!=="focus"&&z!=="blur"||Object.defineProperty(l,z,{...i,configurable:!0});return!0}}),makeAura:(p,h)=>{let F=te.registerAura(new te.AuraLayer(p,h));return F.dark=te.state.dark,F.stepped=te.state.stepped,F._followEl=h?.followElement!==!1,F._followEl&&te.ELEMENTS[te.state.el]&&F.setPalette(te.ELEMENTS[te.state.el].aura),h?.mode==="brushRibbon"&&(F.p2=te.elStyleIdx(te.state.el)),this._auras.push(F),F},makeFx:(p,h)=>{let F=new te.VfxCanvas(p,h);return F.dark=te.state.dark,F.stepped=te.state.stepped,this._fxs.push(F),F},shake(p,h=6,F=260){p?.animate([{transform:`translate(${h}px, ${-h*.7}px)`},{transform:`translate(${-h*.9}px, ${h*.6}px)`},{transform:`translate(${h*.65}px, ${h*.4}px)`},{transform:`translate(${-h*.4}px, ${-h*.3}px)`},{transform:"translate(0, 0)"}],{duration:F,easing:"linear"})},flashHot:(p,h=900)=>{p?.classList.add("hot"),this.classList.add("aura-hot"),this.style.zIndex="6",clearTimeout(this._hotTimer),this._hotTimer=setTimeout(()=>{p?.classList.remove("hot"),this.classList.remove("aura-hot"),this.style.zIndex=""},h)},rgbRecoil(p){p&&(p.classList.remove("rgb-hit"),p.offsetWidth,p.classList.add("rgb-hit"),clearTimeout(p._rgbTimer),p._rgbTimer=setTimeout(()=>p.classList.remove("rgb-hit"),155))},emit:(p,h)=>this.dispatchEvent(new CustomEvent(p,{detail:h,bubbles:!0,composed:!0})),announce:p=>{this._live.textContent="",requestAnimationFrame(()=>{this._live.textContent=p})}};this._ctx=s;let d=this._cell.querySelector(".line");d&&new MutationObserver(()=>this.dispatchEvent(new CustomEvent("aura-status",{detail:d.textContent,bubbles:!0,composed:!0}))).observe(d,{childList:!0,characterData:!0,subtree:!0}),this.setup(s),this.bridge?.(s),new ResizeObserver(()=>this._layout()).observe(this),te.trackPills()}disconnectedCallback(){te.instances.delete(this),te.trackPills()}_layout(){cancelAnimationFrame(this._lr),this._lr=requestAnimationFrame(()=>{for(let t of this._layouts)t();te.glass&&(te.glass.rectsDirty=!0)})}_applyTheme(){this._body?.classList.toggle("dark",te.state.dark);for(let t of this._auras||[])t.dark=te.state.dark;for(let t of this._fxs||[])t.dark=te.state.dark}_applyMotion(){for(let t of this._auras||[])t.stepped=te.state.stepped;for(let t of this._fxs||[])t.stepped=te.state.stepped}_applyElement(t){if(!this._body)return;this._body.dataset.el=t.id;for(let o of this._auras)o._followEl!==!1&&o.setPalette(t.aura),o.mode===8&&(o.p2=te.elStyleIdx(t.id));let a=["dv-cr-0","dv-cr-1","dv-cr-2"].map(o=>this.shadowRoot.getElementById(o));[t.hex.crest0,t.hex.crest1,t.hex.crest2].forEach((o,r)=>a[r]?.setAttribute("stop-color",o)),this.onElement?.(t)}};function Xt(_,t){return customElements.get(_)||customElements.define(_,t),t}var pt=`#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`,So=`#version 300 es
precision highp float;

in vec2 vUv;
layout(location = 0) out vec4 oScene;
layout(location = 1) out vec4 oGlow;

uniform vec2 uRes;           // CSS pixels of GL canvas
uniform float uTime;         // seconds
uniform float uDark;         // 0.0 = Warm Paper, 1.0 = Midnight Dojo
uniform float uHoverA;       // 0..1 Stage 01 Drag-Over Glyph Activation
uniform float uLockU;        // -1 or 0..1 Stage 02A Purple Laser Lock & File Dissolve
uniform float uImpactU;      // -1 or 0..1 Stage 02B Purple Spell-Cast Blast & Flames
uniform float uVerifyA;      // 0..1 Stage 03 Uploaded & Verified
uniform vec4 uGlyphA;        // glyph 0..3 lit intensities (0..1)
uniform float uGlyph4;       // glyph 4 lit intensity (0..1)
uniform int uBoltCount;      // active lightning + laser segments in uBoltTex
uniform int uFlareCount;     // active electric/laser node flares in uFlareTex
uniform sampler2D uBoltTex;  // 96x2 RGBA32F: y=0 (ax,ay,bx,by), y=1 (wA,wB,inten,layer)
uniform sampler2D uFlareTex; // 16x1 RGBA32F: (x,y,r,inten)
uniform vec3 uBoltCore;
uniform vec3 uBoltOut;
uniform vec3 uBoltGlow;
uniform vec3 uElPri;
uniform vec3 uElSec;
uniform vec3 uElDeep;
uniform vec3 uElHot;
uniform vec3 uElInk;
uniform vec2 uMouse;

// --- Clean 2D Simplex Noise ---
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
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

const mat2 M2 = mat2(0.80, 0.60, -0.60, 0.80);

float fbm2(vec2 p) {
  float f = 0.62 * (snoise(p) * 0.5 + 0.5);
  p = M2 * p * 2.03 + vec2(13.1, 7.7);
  f += 0.38 * (snoise(p) * 0.5 + 0.5);
  return f;
}

float fbm3(vec2 p) {
  float f = 0.54 * (snoise(p) * 0.5 + 0.5);
  p = M2 * p * 2.04 + vec2(17.3, 9.2);
  f += 0.30 * (snoise(p) * 0.5 + 0.5);
  p = M2 * p * 2.08 + vec2(5.7, 13.4);
  f += 0.16 * (snoise(p) * 0.5 + 0.5);
  return f;
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
  return length(pa - ba * h);
}

vec2 rot2(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// Delaunay / Voronoi crystal facet generator returning vec3(f1, edgeDist, cellHash)
// Inspired by CJT-Jackton/URP-Anime-Crystal-Shader
vec3 voronoiCrystal(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  vec2 mg = vec2(0.0), mr = vec2(0.0);
  float md = 8.0;
  float cid = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
        cid = fract(o.x * 13.7 + o.y * 29.3);
      }
    }
  }
  float edge = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 0.0001) {
        edge = min(edge, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }
  return vec3(sqrt(md), edge, cid);
}

// Signed distance to a 6-vertex convex polygon (CCW or CW auto-handled via edge normals)
float sdCrystalPoly(vec2 p, vec2 v0, vec2 v1, vec2 v2, vec2 v3, vec2 v4, vec2 v5) {
  vec2 pts[6];
  pts[0] = v0; pts[1] = v1; pts[2] = v2; pts[3] = v3; pts[4] = v4; pts[5] = v5;
  float d = dot(p - pts[0], p - pts[0]);
  float s = 1.0;
  for (int i = 0; i < 6; i++) {
    vec2 a = pts[i];
    vec2 b = pts[(i + 1) % 6];
    vec2 e = b - a;
    vec2 w = p - a;
    vec2 q = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-5), 0.0, 1.0);
    d = min(d, dot(q, q));
    bvec3 cond = bvec3(p.y >= a.y, p.y < b.y, e.x * w.y > e.y * w.x);
    if (all(cond) || all(not(cond))) s *= -1.0;
  }
  return s * sqrt(d);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// 5 exact pentagon glyph vertex coordinates around the dropbox (centered CSS px, Y-down!)
vec2 pentVertex(int k) {
  if (k == 0) return vec2(   0.0, -144.0);
  if (k == 1) return vec2( 166.0,  -46.0);
  if (k == 2) return vec2( 104.0,  122.0);
  if (k == 3) return vec2(-104.0,  122.0);
  return vec2(-166.0, -46.0);
}

float glyphVal(int k) {
  if (k == 0) return uGlyphA.x;
  if (k == 1) return uGlyphA.y;
  if (k == 2) return uGlyphA.z;
  if (k == 3) return uGlyphA.w;
  return uGlyph4;
}

// Sculpted pointed translucent lotus spellfire petal ring SDF (Concept 1 \xB7 Arcane Alchemy Transmutation!)
// Returns vec3(dPetal, contourRim, centerVein)
vec3 lotusPetalLayer(vec2 q, float nPetals, float rMax, float rMin, float swirlAmt, float twist) {
  float rad = length(q);
  float ang = atan(q.y, q.x) + twist + swirlAmt * pow(min(1.2, rad / max(1.0, rMax)), 1.35);
  float sector = 6.2831853 / nPetals;
  float a = mod(ang + sector * 0.5, sector) - sector * 0.5;
  float uA = abs(a) / (sector * 0.5); // 0 along petal ridge, 1 at crease between petals
  // Elegant pointed ogive lotus petal silhouette (crisp tip at uA=0, tucked valley at uA=1)
  float ogive = pow(max(0.0, 1.0 - pow(uA, 1.15)), 0.62);
  float belly = sin(clamp((rad - rMin * 0.6) / max(1.0, rMax - rMin * 0.6), 0.0, 1.0) * 3.14159);
  float petalR = mix(rMin, rMax, ogive) + belly * 7.5 * (1.0 - uA);
  float d = rad - petalR;
  float rim = smoothstep(2.6, 0.35, abs(d)) * smoothstep(rMin * 0.55, rMin * 0.95, rad);
  float vein = exp(-pow(uA * 8.0, 2.0)) * smoothstep(rMax, rMin * 0.65, rad) * smoothstep(rMin * 0.5, rMin * 0.9, rad);
  return vec3(d, rim, vein);
}

// Smooth crisp 4-point anime star sparkle SDF (zero bounding-box clipping!)
float starSparkle(vec2 q, float r) {
  float dist = length(q);
  if (dist > r * 3.6) return 0.0;
  float fade = 1.0 - smoothstep(r * 0.85, r * 3.4, dist);
  float h = exp(-abs(q.y) / (r * 0.12 + 0.35)) * exp(-abs(q.x) / (r * 0.92));
  float v = exp(-abs(q.x) / (r * 0.12 + 0.35)) * exp(-abs(q.y) / (r * 0.92));
  float c = exp(-(dist * dist) / (r * r * 0.18));
  return clamp((h + v) * 0.92 + c * 1.15, 0.0, 1.6) * fade;
}

// =========================================================================
// TRUE ANALYTICAL 3D RAYTRACED 18-FACET PRISMATIC ANIME CRYSTAL
// Exact convex hexagonal brilliant-cut double-bipyramid polyhedron:
//  - 6 upper crown spire planes + 6 staggered diamond waist planes + 6 lower pavilion planes
//  - Real Snell internal refraction tracing back-wall facets + refracted inner star core
//  - True Beer-Lambert jewel depth absorption + fiery RGB rainbow diamond dispersion
//  - Exact 3D facet bevel ridge detection + razor hand-inked outer anime silhouette
//  - 4 depth-sorted orbiting mini 3D crystal shards!
// =========================================================================
void crystalPlane(int i, out vec3 n, out float d) {
  if (i < 6) {
    float a = float(i) * 1.04719755;
    n = vec3(cos(a) * 0.892, 0.452, sin(a) * 0.892);
    d = 0.56;
  } else if (i < 12) {
    float a = float(i - 6) * 1.04719755 + 0.52359878;
    n = vec3(cos(a) * 0.9968, 0.080, sin(a) * 0.9968);
    d = 0.525;
  } else {
    float a = float(i - 12) * 1.04719755;
    n = vec3(cos(a) * 0.864, -0.503, sin(a) * 0.864);
    d = 0.54;
  }
}

void traceCrystal18(
  vec3 ro, vec3 rd,
  out float tNear, out float tFar,
  out vec3 nNear, out vec3 nFar,
  out int idNear, out int idFar
) {
  tNear = -1e5;
  tFar = 1e5;
  nNear = vec3(0.0, 0.0, 1.0);
  nFar = vec3(0.0, 0.0, -1.0);
  idNear = 0;
  idFar = 0;
  for (int i = 0; i < 18; i++) {
    vec3 pn;
    float pd;
    crystalPlane(i, pn, pd);
    float denom = dot(rd, pn);
    float dist = dot(ro, pn) - pd;
    if (abs(denom) < 1e-6) {
      if (dist > 0.0) { tNear = 1e5; tFar = -1e5; return; }
    } else {
      float th = -dist / denom;
      if (denom < 0.0) {
        if (th > tNear) { tNear = th; nNear = pn; idNear = i; }
      } else {
        if (th < tFar) { tFar = th; nFar = pn; idFar = i; }
      }
    }
  }
}

float crystalEdgeDist(vec3 p3, int skipId) {
  float maxSd = -1e5;
  for (int i = 0; i < 18; i++) {
    if (i == skipId) continue;
    vec3 pn;
    float pd;
    crystalPlane(i, pn, pd);
    maxSd = max(maxSd, dot(p3, pn) - pd);
  }
  return max(0.0, -maxSd);
}

mat3 crystalRot(float yaw, float pitch, float roll) {
  float cy = cos(yaw), sy = sin(yaw);
  float cp = cos(pitch), sp = sin(pitch);
  float cr = cos(roll), sr = sin(roll);
  mat3 my = mat3(cy, 0.0, sy, 0.0, 1.0, 0.0, -sy, 0.0, cy);
  mat3 mx = mat3(1.0, 0.0, 0.0, 0.0, cp, -sp, 0.0, sp, cp);
  mat3 mz = mat3(cr, -sr, 0.0, sr, cr, 0.0, 0.0, 0.0, 1.0);
  return mz * mx * my;
}

void drawMiniShard(vec2 q, vec2 pos, float sz, float rotA, float alpha, inout vec4 sc, inout vec3 glw) {
  vec2 d = rot2(q - pos, rotA);
  // Crisp faceted kite-diamond crystal shard SDF
  vec2 s = vec2(abs(d.x) / (sz * 0.56), (d.y < 0.0 ? -d.y / (sz * 1.15) : d.y / (sz * 0.85)));
  float dist = (s.x + s.y - 1.0) * sz * 0.48;
  float mask = (1.0 - smoothstep(-0.015, 0.015, dist)) * alpha;
  if (mask <= 0.005) return;
  float leftFacet = smoothstep(-0.01, 0.01, d.x);
  float topFacet = 1.0 - smoothstep(-0.01, 0.01, d.y);
  vec3 col = mix(uElDeep * 0.72, uElPri * 1.12, leftFacet);
  col = mix(col, mix(uElSec, uElHot, 0.65), topFacet * (0.45 + 0.55 * (1.0 - leftFacet)));
  float ridge = 1.0 - smoothstep(0.005, 0.025, abs(d.x));
  col = mix(col, vec3(1.0), ridge * 0.65);
  float rim = 1.0 - smoothstep(0.012, 0.036, abs(dist));
  col = mix(col, mix(uElInk * 0.35, vec3(0.05, 0.02, 0.10), uDark), rim * 0.90);
  sc.rgb = mix(sc.a > 0.001 ? sc.rgb : col, col, mask);
  sc.a = max(sc.a, mask);
  glw += mix(uElSec, uElHot, 0.5) * (mask * (0.35 + 0.65 * topFacet) * mix(0.28, 0.85, uDark));
}

void renderPrismaticCrystal3D(vec2 qPx, float scalePx, float alpha, float t, float darkBackdrop, inout vec4 sc, inout vec3 glw) {
  if (alpha <= 0.01 || scalePx < 4.0) return;
  vec2 q = qPx / scalePx;
  float qLen = length(q);
  if (qLen > 2.35) return;

  // 1. Deep velvet jewel-box contrast pool behind crystal so shadow facets & rainbow fire POP
  if (darkBackdrop > 0.01 && uDark > 0.5) {
    float vig = exp(-dot(q * vec2(0.95, 0.72), q * vec2(0.95, 0.72)) * 1.15) * alpha * darkBackdrop;
    sc.rgb = mix(sc.rgb, uElInk * 0.14, vig * 0.86);
    sc.a = max(sc.a, vig * 0.65);
    glw *= (1.0 - vig * 0.92);
  }

  // 2. Orbiting mini 3D crystal shards \u2014 REAR PASS (behind main crystal)
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float oa = fk * 1.5708 + 0.45 + t * (0.85 + 0.14 * fk);
    float zOrb = sin(oa);
    if (zOrb < 0.0) {
      vec2 sp = vec2(cos(oa) * (0.94 + 0.16 * mod(fk, 2.0)), sin(oa) * 0.28 + (fk - 1.5) * 0.30);
      drawMiniShard(q, sp, 0.15 + 0.04 * mod(fk, 2.0), sin(t * 2.2 + fk) * 0.35, alpha * 0.90, sc, glw);
    }
  }

  // 3. Exact 18-Plane Analytical Raytracing of Hero Brilliant-Cut Anime Crystal!
  if (qLen < 1.62) {
    float yaw   = t * 0.58 + uMouse.x * 0.85 + 0.36;
    float pitch = 0.15 + uMouse.y * 0.42 + sin(t * 1.4) * 0.05;
    float roll  = -0.05 + cos(t * 1.1) * 0.04;
    mat3 R = crystalRot(yaw, pitch, roll);

    // Camera ray (CSS Y-down -> 3D +Y up so tall crown spire points UP!)
    vec3 roW = vec3(q.x * 0.96, -q.y * 0.96, 3.65);
    vec3 rdW = normalize(vec3(q.x * 0.20, -q.y * 0.20, -1.0));
    vec3 ro = R * roW;
    vec3 rd = R * rdW;

    float tNear, tFar;
    vec3 nNear, nFar;
    int idNear, idFar;
    traceCrystal18(ro, rd, tNear, tFar, nNear, nFar, idNear, idFar);

    if (tNear < tFar && tFar > 0.0) {
      vec3 P = ro + rd * tNear;
      vec3 N = nNear;
      float thickness = max(0.0, tFar - tNear);

      // Exact 3D front bevel ridge edge distance
      float fEdge = crystalEdgeDist(P, idNear);
      float ridgeLine = 1.0 - smoothstep(0.006, 0.026, fEdge);

      // Real Snell Internal Refraction -> exact 3D back-wall exit facet & refracted internal ridges!
      vec3 rdIn = refract(rd, N, 1.0 / 1.62);
      if (length(rdIn) < 0.01) rdIn = rd;
      float tIn0, tExit;
      vec3 nIn0, nBack;
      int idIn0, idBack;
      traceCrystal18(P + rdIn * 0.004, rdIn, tIn0, tExit, nIn0, nBack, idIn0, idBack);
      vec3 Pback = P + rdIn * max(0.01, tExit);
      float bEdge = crystalEdgeDist(Pback, idBack);
      float backRidge = (1.0 - smoothstep(0.007, 0.032, bEdge)) * 0.58;

      // Internal Delaunay crystalline micro-facets refracted across back facets!
      vec2 vorUv1 = Pback.xy * 3.1 + Pback.zy * 2.0 + uMouse * 0.35 + vec2(t * 0.06, -t * 0.05);
      vec2 vorUv2 = rot2(Pback.xy * 4.6 - Pback.xz * 2.5, 0.55) + vec2(-t * 0.04, t * 0.06);
      vec3 vor1 = voronoiCrystal(vorUv1);
      vec3 vor2 = voronoiCrystal(vorUv2);
      float facetStep = floor(vor1.z * 5.0) / 4.0;
      float subStep   = floor(vor2.z * 4.0) / 3.0;
      float causticNet = (1.0 - smoothstep(0.015, 0.080, vor1.y)) * 0.45
                       + (1.0 - smoothstep(0.012, 0.068, vor2.y)) * 0.30;

      // Per-facet distinct jewel identity so adjacent flat planes SNAP with dramatic anime contrast!
      float fIdRand = hash11(float(idNear) * 17.3 + 2.1);
      float bIdRand = hash11(float(idBack) * 23.7 + 4.3);

      // World key & rim lights transformed into crystal local space (tracking uMouse live!)
      vec3 L1 = R * normalize(vec3(-0.56 + uMouse.x * 0.32, 0.72 - uMouse.y * 0.25, 0.56));
      vec3 L2 = R * normalize(vec3( 0.72, -0.45, 0.38));
      float ndl = dot(N, L1) * 0.5 + 0.5;
      float ndl2 = dot(N, L2) * 0.5 + 0.5;
      float celBand = smoothstep(0.38, 0.43, ndl) * 0.46 + smoothstep(0.70, 0.75, ndl) * 0.54;
      float backLit = clamp(dot(-nBack, L1) * 0.5 + 0.5, 0.0, 1.0);
      float fres = pow(1.0 - clamp(dot(-rd, N), 0.0, 1.0), 2.35);
      float absorb = exp(-max(0.0, tExit) * 0.78);

      // RICH DEEP-JEWEL HIGH-CONTRAST ANIME PALETTE (deep saturated amethyst/sapphire/ruby facets vs diamond fire!)
      vec3 abyssal   = mix(uElInk * 0.16, uElDeep * 0.34, 0.52);
      vec3 richGem   = mix(uElDeep * 0.96, uElPri * 1.18, 0.35 + 0.65 * fIdRand);
      vec3 vividGem  = mix(uElPri * 1.12, uElSec * 1.05, 0.30 + 0.70 * bIdRand);
      vec3 gem = mix(abyssal, richGem, clamp(celBand * 0.58 + facetStep * 0.28 + backLit * 0.16 * absorb, 0.0, 1.0));
      gem = mix(gem, vividGem, smoothstep(0.54, 0.88, celBand * 0.52 + subStep * 0.34 + bIdRand * 0.28) * 0.68);
      // Translucent jewel sparkle toward upper spire & lower point
      gem += uElPri * (smoothstep(0.58, 1.24, abs(P.y)) * 0.36 * absorb);

      // Fiery Saturated Prismatic RGB Spectral Dispersion (iconic rainbow cyan/emerald/magenta/gold fire!)
      float dispPhase = dot(rdIn, nBack) * 7.2 + Pback.x * 5.6 - Pback.y * 4.8 + vor1.z * 4.2 + uMouse.x * 1.6;
      vec3 rainbow = vec3(
        0.50 + 0.50 * sin(dispPhase),
        0.50 + 0.50 * sin(dispPhase + 2.094),
        0.50 + 0.50 * sin(dispPhase + 4.188)
      );
      rainbow = pow(clamp(rainbow, 0.0, 1.0), vec3(1.85)) * 1.55;
      float dispZone = clamp(
        smoothstep(-0.18, 0.62, -P.y * 0.82 + P.x * 0.50 + fres * 0.70) * (0.45 + 0.55 * fres),
        0.0, 1.0
      );
      gem = mix(gem, rainbow, clamp(dispZone * mix(0.48, 0.78, uDark), 0.0, 0.82));

      // Tight, Piercing 3D Refracted Inner Star Heart (pinpoint diamond heart \u2014 preserves vivid jewel facet colors!)
      vec3 toHeart = vec3(0.0, 0.05, 0.0) - P;
      float hProj = dot(toHeart, rdIn);
      float heartD = length(toHeart - rdIn * hProj);
      float coreTight = exp(-heartD * heartD * 96.0);
      float coreMid   = exp(-heartD * heartD * 24.0);
      gem += mix(uElPri, uElSec, 0.62) * (coreMid * 0.55) + vec3(1.0, 0.98, 1.0) * (coreTight * mix(0.90, 1.45, uDark));

      // Razor Diamond Mirror Specular ONLY on tightly angled facing planes + subtle rim catchlight
      float spec1 = pow(max(0.0, dot(reflect(rd, N), L1)), 54.0);
      float spec2 = pow(max(0.0, dot(reflect(rd, N), L2)), 24.0);
      gem += vec3(1.0, 0.99, 1.0) * (spec1 * 1.15) + mix(uElSec, vec3(1.0), 0.35) * (spec2 * 0.42);

      // Crisp 3D Front Facet Ridges + Refracted Back-Wall Wireframe + Subtle Caustic Net!
      vec3 ridgeCol = mix(uElHot, vec3(1.0), 0.72);
      gem = mix(gem, ridgeCol, clamp(ridgeLine * 0.78 + backRidge * 0.42 + causticNet * 0.20, 0.0, 0.86));

      // Crisp Inner White Rim Highlight on lit silhouette edge + Bold Dark-Ink Anime Silhouette!
      float innerRim = (1.0 - smoothstep(0.06, 0.18, thickness)) * smoothstep(0.36, 0.80, ndl + ndl2 * 0.35);
      gem = mix(gem, vec3(1.0), innerRim * 0.70);
      float outerEdge = 1.0 - smoothstep(0.0, 0.12, thickness);
      vec3 inkCol = mix(uElInk * 0.32, vec3(0.03, 0.01, 0.08), uDark);
      gem = mix(gem, inkCol, outerEdge * 0.96);

      sc.rgb = mix(sc.a > 0.001 ? sc.rgb : gem, gem, alpha);
      sc.a = max(sc.a, alpha);
      // Completely clear background bloom under the crystal + emit selective HDR sparkle ONLY on heart, speculars & rainbow!
      glw *= (1.0 - alpha * 0.98);
      glw += (mix(uElPri, uElSec, 0.55) * (coreMid * 0.36 + ridgeLine * 0.18 + fres * 0.22)
           + rainbow * (dispZone * 0.34)
           + uElHot * (coreTight * 0.92 + spec1 * 0.72)) * alpha * mix(0.24, 0.65, uDark);
    } else {
      // Bold Hand-Inked Outer Anime Silhouette Contour + Subtle Elemental Rim Aura right outside the crystal!
      float missGap = tNear - tFar;
      float inkMask = (1.0 - smoothstep(0.0, 0.105, missGap)) * alpha;
      float auraRim = (1.0 - smoothstep(0.02, 0.34, missGap)) * alpha;
      if (auraRim > 0.005) {
        vec3 rimC = mix(uElPri, uElSec, 0.55);
        sc.rgb += rimC * (auraRim * mix(0.16, 0.36, uDark));
        sc.a = max(sc.a, auraRim * mix(0.18, 0.40, uDark));
        glw += rimC * (auraRim * mix(0.22, 0.65, uDark));
      }
      if (inkMask > 0.005) {
        vec3 inkCol = mix(uElInk * 0.38, vec3(0.04, 0.015, 0.09), uDark);
        sc.rgb = mix(sc.a > 0.001 ? sc.rgb : inkCol, inkCol, inkMask * 0.95);
        sc.a = max(sc.a, inkMask * 0.96);
      }
    }
  }

  // 4. Orbiting mini 3D crystal shards \u2014 FRONT PASS (in front of main crystal!)
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float oa = fk * 1.5708 + 0.45 + t * (0.85 + 0.14 * fk);
    float zOrb = sin(oa);
    if (zOrb >= 0.0) {
      vec2 sp = vec2(cos(oa) * (0.94 + 0.16 * mod(fk, 2.0)), sin(oa) * 0.28 + (fk - 1.5) * 0.30);
      drawMiniShard(q, sp, 0.16 + 0.04 * mod(fk, 2.0), sin(t * 2.2 + fk) * 0.35, alpha * 0.96, sc, glw);
    }
  }

  // 5. Crisp 4-Point Gem Sparkles on Crown Shoulder & Lower Pavilion Facet!
  float twA = 0.72 + 0.28 * sin(t * 7.8);
  float twB = 0.65 + 0.35 * cos(t * 6.5 + 1.4);
  float glA = starSparkle(qPx - vec2(-0.34, -0.64) * scalePx, scalePx * 0.18 * twA) * alpha;
  float glB = starSparkle(qPx - vec2( 0.34,  0.46) * scalePx, scalePx * 0.14 * twB) * alpha;
  float glTot = clamp(glA + glB, 0.0, 1.0);
  if (glTot > 0.01) {
    vec3 gCol = uDark > 0.5 ? (vec3(1.0) * 1.9) : vec3(1.0);
    sc.rgb = mix(sc.rgb, gCol, glTot);
    sc.a = max(sc.a, glTot);
    glw += mix(uElSec, uElHot, 0.6) * (glTot * mix(0.35, 0.92, uDark));
  }
}

// Evaluate GPU HDR SDF Lightning (layer 0, 1: turbulent electric plasma) OR Laser Beams (layer 2: razor-straight!)
vec3 evalEnergySegments(vec2 p, float layerFilter, float tStep, bool includeFlares) {
  if (uBoltCount <= 0 && (!includeFlares || uFlareCount <= 0)) return vec3(0.0);
  vec2 warp = vec2(
    snoise(p * 0.068 + vec2(tStep * 3.7, tStep * 1.9)),
    snoise(p * 0.068 + vec2(-tStep * 2.9 + 19.3, tStep * 4.1))
  );
  vec2 pw = p + warp * 1.45;

  float coreAcc = 0.0;
  float sheathAcc = 0.0;
  float auraAcc = 0.0;

  for (int i = 0; i < 96; i++) {
    if (i >= uBoltCount) break;
    vec4 ab = texelFetch(uBoltTex, ivec2(i, 0), 0);
    vec4 pr = texelFetch(uBoltTex, ivec2(i, 1), 0);
    if (layerFilter >= 0.0 && abs(pr.w - layerFilter) > 0.25) continue;

    vec2 a = ab.xy;
    vec2 b = ab.zw;
    vec2 lo = min(a, b) - 96.0;
    vec2 hi = max(a, b) + 96.0;
    if (p.x < lo.x || p.x > hi.x || p.y < lo.y || p.y > hi.y) continue;

    bool isLaser = (pr.w > 1.5);
    vec2 ba = b - a;
    float ba2 = max(dot(ba, ba), 0.001);
    float hu = clamp(dot(p - a, ba) / ba2, 0.0, 1.0);
    float du = length((p - a) - ba * hu);

    float w = mix(pr.x, pr.y, hu);
    float df = du;
    if (!isLaser) {
      float hw0 = clamp(dot(pw - a, ba) / ba2, 0.0, 1.0);
      float dw = length((pw - a) - ba * hw0);
      float tipPin = smoothstep(0.0, 1.3, w);
      df = mix(du, dw, tipPin * 0.68);
    }
    float inten = pr.z;

    float hw = max(0.20, w * 0.5);
    float cVal = smoothstep(hw * 0.98 + 0.42, hw * 0.14, df) * inten * smoothstep(0.04, 0.55, w + 0.12);
    float sRad = hw * (isLaser ? 1.35 : 1.12) + mix(isLaser ? 2.4 : 2.05, isLaser ? 3.2 : 2.55, uDark);
    float sVal = smoothstep(sRad + 1.15, hw * 0.55, df) * inten;
    float radFade = smoothstep(88.0, 16.0, df);
    float aVal = (1.0 / (1.0 + pow(df / (hw * 1.35 + (isLaser ? 4.4 : 3.2)), 1.8))) * radFade * inten * smoothstep(0.04, 1.0, w + 0.35);

    coreAcc += cVal * (isLaser ? 1.25 : 1.0);
    sheathAcc = max(sheathAcc, sVal) + sVal * (isLaser ? 0.20 : 0.14);
    auraAcc += aVal * (isLaser ? 0.62 : 0.48);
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
      float starH = exp(-abs(q.y) / (r * 0.085 + 0.35)) * exp(-abs(q.x) / (r * 0.88));
      float starV = exp(-abs(q.x) / (r * 0.085 + 0.35)) * exp(-abs(q.y) / (r * 0.88));
      float orb = exp(-(dist * dist) / (r * r * 0.25));
      coreAcc += (orb * 1.15 + (starH + starV) * 0.56) * fFade * fl.w;
      sheathAcc += (orb * 0.95 + (starH + starV) * 0.88) * fFade * fl.w;
      auraAcc += exp(-dist / (r * 0.72)) * fFade * fl.w * 0.74;
    }
  }

  return vec3(coreAcc, sheathAcc, auraAcc);
}

void addEnergyToOut(vec3 lf, vec3 coreCol, vec3 outCol, vec3 glowCol, float alphaMask, inout vec4 sc, inout vec3 glw) {
  if (alphaMask <= 0.005) return;
  float cE = lf.x * alphaMask;
  float sE = lf.y * alphaMask;
  float aE = lf.z * alphaMask;
  if (cE + sE + aE < 0.004) return;

  if (uDark > 0.5) {
    vec3 hdr = coreCol * (cE * 4.1) + outCol * (sE * 2.15) + glowCol * (aE * 0.98);
    float cov = clamp(max(cE * 1.35, sE * 0.96) + aE * 0.28, 0.0, 1.0);
    sc.rgb = mix(sc.rgb, hdr, clamp(cov, 0.0, 1.0)) + hdr * 0.42 * alphaMask;
    sc.a = max(sc.a, cov);
    glw += coreCol * (cE * 1.9) + outCol * (sE * 1.4) + glowCol * (aE * 0.96);
  } else {
    float outCov = clamp(sE * 1.14, 0.0, 1.0);
    float coreCov = clamp(cE * 1.32, 0.0, 1.0);
    float auraCov = clamp(aE * 0.38, 0.0, 0.56);
    sc.rgb = mix(sc.rgb, glowCol * 1.12, auraCov * (1.0 - outCov));
    sc.a = max(sc.a, auraCov * 0.68);
    sc.rgb = mix(sc.rgb, outCol * 1.16, outCov);
    sc.a = max(sc.a, outCov);
    sc.rgb = mix(sc.rgb, vec3(1.48), coreCov);
    sc.a = max(sc.a, coreCov);
    glw += outCol * (sE * 0.88 + aE * 0.52) + coreCol * (cE * 0.40);
  }
}

void main() {
  vec2 p = (vUv - 0.5) * uRes;
  p.y = -p.y;

  vec2 edgeD = (uRes * 0.5 - abs(p)) / 38.0;
  float edgeMask = smoothstep(0.0, 1.0, min(edgeD.x, edgeD.y));

  vec4 sc = vec4(0.0);
  vec3 glw = vec3(0.0);
  float t = uTime;
  float tStep = floor(t * 14.0);

  // =========================================================================
  // PENTAGON GLYPH HDR AURA HALOS (Active whenever ANY of the 5 glyphs are lit!)
  // =========================================================================
  float maxGlyph = max(max(uGlyphA.x, uGlyphA.y), max(max(uGlyphA.z, uGlyphA.w), uGlyph4));
  if (maxGlyph > 0.01) {
    for (int k = 0; k < 5; k++) {
      float gv = glyphVal(k);
      if (gv <= 0.01) continue;
      vec2 vp = p - pentVertex(k);
      float d = length(vp);
      if (d > 82.0) continue;
      // Glowing outer arcane aura + crisp HDR magic ring behind each glyph medallion!
      float hFade = smoothstep(78.0, 22.0, d);
      float halo = exp(-d / 22.0) * hFade * gv;
      float ring = smoothstep(2.4, 0.4, abs(d - 23.0)) * gv;
      float inner = exp(-(d * d) / 280.0) * gv;
      vec3 gCol = mix(uElPri, mix(uElPri, uElSec, 0.50), uDark);
      vec3 cCol = uElHot;
      if (uDark > 0.5) {
        sc.rgb += gCol * (halo * 0.65 + ring * 2.2) + cCol * (ring * 1.4 + inner * 0.75);
        sc.a = max(sc.a, clamp(ring * 0.95 + halo * 0.52, 0.0, 1.0));
        glw += gCol * (halo * 1.15 + ring * 2.1 + inner * 0.95);
      } else {
        sc.rgb = mix(sc.a > 0.001 ? sc.rgb : gCol * 1.08, gCol * 1.08, clamp(halo * 0.42 + ring * 0.92, 0.0, 0.95));
        sc.a = max(sc.a, clamp(halo * 0.42 + ring * 0.92, 0.0, 0.95));
        glw += gCol * (halo * 0.55 + ring * 0.95);
      }
    }
  }

  // =========================================================================
  // STAGE 01 & 02A \xB7 INK FLAME / SPELL CHARGE FLAMES + PENTAGON LASER LOCK & DISSOLVE!
  // =========================================================================
  float chargeA = max(uHoverA, uLockU >= 0.0 ? 1.0 : 0.0);
  if (chargeA > 0.01) {
    float tiltRad = uLockU >= 0.0 ? 0.0 : 0.087; // slight -5deg hover tilt, straightens on laser lock!
    vec2 pDrop = rot2(p, tiltRad);
    float dBox = sdRoundBox(pDrop, vec2(121.0, 76.0), 18.0);
    float behindMask = smoothstep(-1.5, 2.0, dBox);

    // Sculpted Voronoi-eroded 3-band stepped cel flames hugging the dropbox fire language!)
    float lockBoost = uLockU >= 0.0 ? (1.0 + uLockU * 0.55) : 1.0;
    float rise = clamp((-p.y + 72.0) / 185.0, 0.0, 1.0);
    vec2 curlUv = vec2(p.x * 0.020, p.y * 0.016 + t * (1.85 * lockBoost));
    vec2 cWarp = vec2(
      snoise(curlUv + vec2(3.1, 0.0)),
      snoise(curlUv * 1.25 + vec2(17.4, -t * 1.0))
    );
    float fNoise = fbm3(vec2(p.x * 0.029, p.y * 0.019 + t * 2.45) + cWarp * 0.72);
    float fVor = voronoiCrystal(vec2(p.x * 0.028 + cWarp.x * 0.5, (p.y + t * 88.0 * lockBoost) * 0.022)).x;
    float tongueLick = 0.5 + 0.5 * sin(p.x * 0.072 + cWarp.x * 2.4);

    float reach = mix(16.0, 46.0 * lockBoost, 1.0 - smoothstep(-90.0, 52.0, p.y)) * (0.65 + 0.55 * tongueLick);
    float topCap = smoothstep(-190.0, -125.0, p.y);
    float flameField = (((reach * (0.44 + 0.56 * fNoise + 0.34 * (1.0 - fVor)) - dBox) / max(16.0, reach)) - 0.05) * topCap;

    // Bold dark-ink outer cel silhouette + 3-band stepped element fire interior!
    float outerM = smoothstep(0.03, 0.09, flameField) * behindMask * chargeA;
    float bodyM  = smoothstep(0.13, 0.19, flameField) * behindMask * chargeA;
    float midM   = smoothstep(0.36, 0.42, flameField + (1.0 - rise) * 0.24) * bodyM;
    float hotM   = smoothstep(0.66, 0.72, flameField + exp(-max(0.0, dBox) / 10.0) * 0.42) * bodyM;

    vec3 inkCol  = mix(uElInk * 0.48, uElInk * 0.24, uDark);
    vec3 fCol    = mix(uElPri, uElSec, midM);
    fCol         = mix(fCol, mix(uElHot, vec3(1.0), 0.75), hotM);
    vec3 finalF  = mix(inkCol, fCol * mix(1.06, 1.38, uDark), bodyM);

    sc.rgb = mix(sc.a > 0.001 ? sc.rgb : finalF, finalF, outerM);
    sc.a = max(sc.a, outerM);
    float edgeFire = max(0.0, midM * 0.85 + hotM * 1.15);
    glw += fCol * (edgeFire * mix(0.62, 1.25, uDark) * lockBoost);

    // Stage 02A \xB7 File Dissolve Arcane Vortex & Burning Element Flame Wisps right at the center of the dropbox!
    if (uLockU >= 0.0) {
      float lu = uLockU;
      float dCent = length(p);
      float vortAng = atan(p.y, p.x) + dCent * 0.028 - lu * 7.5;
      float vNoise = fbm2(vec2(vortAng * 2.2, dCent * 0.04 - lu * 4.0));
      float vortR = mix(72.0, 26.0, lu * lu);
      float vMask = smoothstep(vortR + 28.0, vortR * 0.2, dCent) * (0.45 + 0.65 * vNoise) * smoothstep(0.0, 0.22, lu);
      float coreSing = exp(-(dCent * dCent) / (mix(900.0, 260.0, lu))) * pow(lu, 1.4);

      vec3 vCol = mix(uElPri, uElSec, vNoise);
      if (uDark > 0.5) {
        sc.rgb += vCol * (vMask * 1.45) + (uElHot * 4.4) * coreSing;
        sc.a = max(sc.a, clamp(vMask * 0.85 + coreSing, 0.0, 1.0));
        glw += vCol * (vMask * 1.85) + (uElSec * 3.4) * coreSing;
      } else {
        sc.rgb = mix(sc.rgb, vCol * 1.15, clamp(vMask * 0.72, 0.0, 0.82));
        sc.rgb = mix(sc.rgb, uElHot * 1.38, clamp(coreSing * 1.1, 0.0, 1.0));
        sc.a = max(sc.a, clamp(vMask * 0.75 + coreSing, 0.0, 1.0));
        glw += vCol * (vMask * 0.85 + coreSing * 1.5);
      }

      // 26 dissolving element ember sparks tearing upward off the dissolving file card!
      for (int e = 0; e < 26; e++) {
        float fe = float(e);
        float ex0 = (hash11(fe * 13.7 + 1.2) - 0.5) * 82.0;
        float ey0 = (hash11(fe * 19.3 + 2.4) - 0.5) * 90.0;
        float eLag = hash11(fe * 29.1) * 0.35;
        float eu = clamp((lu - eLag) / max(0.25, 1.0 - eLag), 0.0, 1.0);
        if (eu <= 0.01) continue;
        vec2 ep = vec2(
          mix(ex0, ex0 * 0.35 + sin(fe * 4.1 + eu * 8.0) * 18.0, eu),
          ey0 - eu * (58.0 + hash11(fe * 7.7) * 52.0)
        );
        float er = (3.8 + hash11(fe * 37.3) * 4.5) * (1.0 - eu * 0.65);
        float ed = length(p - ep);
        if (ed > er * 2.2) continue;
        float em = exp(-(ed * ed) / (er * er * 0.35)) * sin(eu * 3.14159);
        vec3 ec = mix(uElSec, uElHot * 1.4, exp(-(ed * ed) / (er * er * 0.12)));
        sc.rgb = mix(sc.rgb, ec * mix(1.1, 2.6, uDark), clamp(em, 0.0, 1.0));
        sc.a = max(sc.a, clamp(em * 0.95, 0.0, 1.0));
        glw += uElPri * (em * mix(0.85, 2.0, uDark));
      }
    }

    // Layer 0: Turbulent element ink lightning crackling around dropbox & glyphs
    vec3 lfInk = evalEnergySegments(p, 0.0, tStep, uLockU < 0.0);
    addEnergyToOut(lfInk, uBoltCore, uBoltOut, uBoltGlow, chargeA, sc, glw);

    // Layer 2: RAZOR-STRAIGHT HDR ELEMENT LASER BEAMS connecting the 5 pentagon points + pentagram star!
    if (uLockU >= 0.0) {
      vec3 lfLaser = evalEnergySegments(p, 2.0, tStep, true);
      vec3 lCore = uElHot;
      vec3 lOut  = uDark > 0.5 ? mix(uElPri, uElSec, 0.55) : uElPri * 0.92;
      vec3 lGlow = uDark > 0.5 ? uElPri : mix(uElPri, uElSec, 0.35);
      addEnergyToOut(lfLaser, lCore, lOut, lGlow, 1.0, sc, glw);
    }
  }

  // =========================================================================
  // STAGE 02B \xB7 CONCEPT 1 \xB7 ARCANE ALCHEMY FORGE (LOTUS SPELLFIRE MANDALA + INWARD VORTEX!)
  // (Zero crater smoke cloud! Layered 10-petal translucent violet-magenta lotus spellfire,
  //  swirling inward logarithmic alchemy ribbons, spinning concentric HDR magic circles,
  //  drifting luminous petals & 4-point star sparkles forging the central amethyst crystal!)
  // =========================================================================
  if (uImpactU >= 0.0 && uImpactU < 1.0) {
    float u = uImpactU;
    float rad = length(p);
    float ang = atan(p.y, p.x);

    // Snappy elastic lotus bloom open (0.0 -> 0.24), luminous forge hold, then graceful fold inward (0.76 -> 1.0)!
    float openE  = 1.0 - pow(1.0 - min(1.0, u / 0.24), 3.0);
    float closeE = smoothstep(1.0, 0.72, u);
    float fScale = mix(0.42, 1.03, openE) * mix(0.62, 1.0, closeE);
    float fAlpha = smoothstep(0.0, 0.055, u) * smoothstep(1.0, 0.80, u);
    vec2 qp = p / max(0.05, fScale);
    float qRad = length(qp);

    // --- PASS 0: OPENING TRANSMUTATION 8-POINT RADIANT FLASH & EXPANDING ALCHEMY PULSE RING ---
    if (u < 0.14) {
      float fu = 1.0 - u / 0.14;
      float spk = pow(abs(cos(ang * 4.0)), 6.0);
      float burstR = mix(42.0, 178.0, spk) * (0.65 + 0.55 * (u / 0.14));
      float bM = smoothstep(burstR + 8.0, burstR * 0.25, rad) * fu * fu;
      vec3 fCol = uDark > 0.5 ? (uElHot * 3.8) : mix(uElPri, uElSec, 0.65);
      sc.rgb = mix(sc.rgb, fCol, clamp(bM * 0.85, 0.0, 0.95));
      sc.a = max(sc.a, clamp(bM * 0.85, 0.0, 0.95));
      glw += mix(uElPri, uElSec, 0.5) * bM * mix(0.75, 1.95, uDark);
    }
    if (u < 0.36) {
      float ru = u / 0.36;
      float ringR = mix(36.0, 178.0, 1.0 - pow(1.0 - ru, 2.5));
      float dR = abs(rad - ringR);
      float rFade = (1.0 - ru) * (1.0 - ru);
      float rLine = smoothstep(3.2, 0.5, dR) * rFade;
      if (rLine > 0.005) {
        vec3 rCol = uDark > 0.5 ? mix(uElPri, uElHot, 0.45) * 2.1 : mix(uElPri, uElSec, 0.4);
        float aR = clamp(rLine * 0.85, 0.0, 0.92);
        sc.rgb = mix(sc.a > 0.001 ? sc.rgb : rCol, rCol, aR);
        sc.a = max(sc.a, aR);
        glw += uElPri * (rLine * mix(0.65, 1.45, uDark));
      }
    }

    // --- PASS 1: LAYERED 10-PETAL TRANSLUCENT ELEMENT LOTUS SPELLFIRE MANDALA! ---
    if (fAlpha > 0.01 && qRad < 196.0) {
      float auraW = exp(-max(0.0, qRad - 110.0) / 28.0) * smoothstep(192.0, 118.0, qRad) * fAlpha;
      vec3 auraCol = mix(mix(uElPri, uElHot, 0.28), uElPri, uDark);
      if (uDark > 0.5) {
        sc.rgb += auraCol * (auraW * 0.24);
        sc.a = max(sc.a, clamp(auraW * 0.30, 0.0, 1.0));
        glw += auraCol * (auraW * 0.58);
      } else {
        float aA = clamp(auraW * 0.22, 0.0, 0.26);
        sc.rgb = mix(sc.a > 0.001 ? sc.rgb : auraCol, auraCol, aA);
        sc.a = max(sc.a, aA);
        glw += auraCol * (auraW * 0.24);
      }

      // Layer 1A: Outer 10-petal pointed lotus flower
      float outerSwirl = mix(0.14, 0.44, uDark) + 0.06 * sin(t * 2.8);
      vec3 lpOut = lotusPetalLayer(qp, 10.0, 146.0, 90.0, outerSwirl, t * 0.34);
      float mOut = smoothstep(2.0, -1.5, lpOut.x) * fAlpha;
      if (mOut > 0.005 || lpOut.y > 0.01) {
        float tipGrad = smoothstep(72.0, 144.0, qRad);
        vec3 baseC = mix(uElPri, uElDeep, uDark * 0.72);
        vec3 tipC  = mix(mix(uElPri, uElSec, 0.68), uElSec, uDark);
        vec3 pCol = mix(baseC, tipC, tipGrad) + uElHot * (0.18 * lpOut.z);
        if (uDark > 0.5) {
          sc.rgb = mix(sc.rgb, pCol * 0.96, mOut * 0.68);
          sc.rgb += mix(uElSec, uElHot, 0.30) * (lpOut.y * fAlpha * 0.88);
          sc.a = max(sc.a, clamp(mOut * 0.76 + lpOut.y * fAlpha * 0.72, 0.0, 1.0));
          glw += mix(baseC, tipC, tipGrad) * (mOut * 0.52 + lpOut.y * fAlpha * 0.88);
        } else {
          sc.rgb = mix(sc.a > 0.001 ? sc.rgb : pCol, pCol, mOut * 0.76);
          sc.a = max(sc.a, mOut * 0.78);
          float edgeM = lpOut.y * fAlpha;
          sc.rgb = mix(sc.rgb, uElDeep * 1.15, edgeM * 0.88);
          sc.a = max(sc.a, edgeM * 0.88);
          glw += tipC * (mOut * 0.20 + edgeM * 0.32);
        }
      }

      // Layer 1B: Offset inner 10-petal lotus flower
      float innerSwirl = mix(-0.12, -0.54, uDark) - 0.05 * cos(t * 3.1);
      vec3 lpIn = lotusPetalLayer(qp, 10.0, 120.0, 70.0, innerSwirl, 0.31416 - t * 0.46);
      float mIn = smoothstep(2.0, -1.5, lpIn.x) * fAlpha;
      if (mIn > 0.005 || lpIn.y > 0.01) {
        float tipGrad2 = smoothstep(56.0, 118.0, qRad);
        vec3 inBase = mix(uElPri, uElDeep * 1.25, uDark * 0.45);
        vec3 inTip  = mix(mix(uElSec, uElHot, 0.22), uElSec * 1.08, uDark);
        vec3 pCol2 = mix(inBase, inTip, tipGrad2) + uElHot * (0.22 * lpIn.z);
        if (uDark > 0.5) {
          sc.rgb = mix(sc.rgb, pCol2 * 1.04, mIn * 0.68);
          sc.rgb += mix(uElSec, uElHot, 0.42) * (lpIn.y * fAlpha * 0.92);
          sc.a = max(sc.a, clamp(mIn * 0.80 + lpIn.y * fAlpha * 0.76, 0.0, 1.0));
          glw += inTip * (mIn * 0.56 + lpIn.y * fAlpha * 0.92);
        } else {
          sc.rgb = mix(sc.a > 0.001 ? sc.rgb : pCol2, pCol2, mIn * 0.70);
          sc.a = max(sc.a, mIn * 0.80);
          float edgeM2 = lpIn.y * fAlpha;
          sc.rgb = mix(sc.rgb, uElDeep * 1.35, edgeM2 * 0.82);
          sc.a = max(sc.a, edgeM2 * 0.82);
          glw += inTip * (mIn * 0.24 + edgeM2 * 0.34);
        }
      }
    }

    // --- PASS 2: SWIRLING INWARD LOGARITHMIC ALCHEMY SPELLFIRE VORTEX RIBBONS (r < 112) ---
    if (fAlpha > 0.01 && qRad < 118.0) {
      float vEnv = smoothstep(112.0, 76.0, qRad) * smoothstep(10.0, 32.0, qRad);
      float discM = smoothstep(104.0, 88.0, qRad) * fAlpha;
      vec3 crucCol = uDark > 0.5 ? (uElDeep * 0.24) : (uElDeep * 1.10);
      sc.rgb = mix(sc.rgb, crucCol, discM * mix(0.56, 0.88, uDark));
      sc.a = max(sc.a, discM * mix(0.64, 0.92, uDark));
      if (uDark > 0.5) glw *= (1.0 - discM * 0.55);

      float logR = log(max(12.0, qRad));
      float nW = fbm2(vec2(ang * 2.2 + t * 1.4, qRad * 0.038 - t * 2.6));
      float s1 = pow(0.5 + 0.5 * sin(ang * 5.0 + logR * 5.6 - t * 5.4 + nW * 1.5), 2.5);
      float s2 = pow(0.5 + 0.5 * sin(ang * 3.0 + logR * 4.2 - t * 4.1 - nW * 1.2 + 1.8), 2.9);
      float swirl = clamp((s1 * 0.78 + s2 * 0.56) * vEnv, 0.0, 1.0) * fAlpha;
      vec3 swCol = mix(uElPri, uElSec, clamp(s1 * 0.8 + nW * 0.25, 0.0, 1.0));
      if (uDark > 0.5) {
        sc.rgb += swCol * (swirl * 0.72);
        sc.a = max(sc.a, clamp(swirl * 0.80, 0.0, 1.0));
        glw += swCol * (swirl * 0.42);
      } else {
        sc.rgb = mix(sc.rgb, mix(swCol, uElHot, s2 * 0.5), clamp(swirl * 0.78, 0.0, 0.85));
        sc.a = max(sc.a, clamp(swirl * 0.82, 0.0, 0.92));
        glw += swCol * (swirl * 0.35);
      }
    }

    // --- PASS 3: GLOWING CONCENTRIC HDR ALCHEMY CIRCLES BEHIND CRYSTAL (zero center washout!) ---
    if (fAlpha > 0.01) {
      float cRing1 = smoothstep(2.3, 0.45, abs(qRad - 106.0));
      float cRing2 = smoothstep(1.9, 0.45, abs(qRad - 88.0));
      float ringsM = clamp(max(cRing1, cRing2 * 0.85), 0.0, 1.0) * fAlpha;
      if (ringsM > 0.01) {
        vec3 rCore = uDark > 0.5 ? mix(uElPri, uElHot, 0.55) * 1.45 : uElHot * 1.15;
        sc.rgb = mix(sc.rgb, rCore, clamp(ringsM * 0.86, 0.0, 1.0));
        sc.a = max(sc.a, clamp(ringsM * 0.92, 0.0, 1.0));
        glw += mix(uElPri, uElSec, 0.45) * (ringsM * mix(0.45, 0.72, uDark));
      }
    }

    // --- PASS 4: 12 ORBITING LUMINOUS PETALS + 10 CRISP 4-POINT STAR SPARKLES! ---
    if (fAlpha > 0.01) {
      for (int k = 0; k < 12; k++) {
        float fk = float(k);
        float pAng = fk * 0.5236 + t * (0.62 + hash11(fk * 11.3) * 0.35) * (mod(fk, 2.0) < 0.5 ? 1.0 : -1.0);
        float pDist = (114.0 + hash11(fk * 19.7) * 56.0) * fScale;
        vec2 pp = vec2(cos(pAng), sin(pAng)) * pDist;
        vec2 dq = rot2(p - pp, -pAng - 0.55);
        float pLen = 10.0 + hash11(fk * 29.3) * 7.0;
        float pWid = 4.2 + hash11(fk * 37.1) * 2.4;
        if (abs(dq.x) > pLen * 1.6 || abs(dq.y) > pWid * 2.4) continue;
        float lx = dq.x / pLen;
        float ly = dq.y / (pWid * max(0.08, 1.0 - lx * lx));
        float pm = smoothstep(1.15, 0.45, length(vec2(lx, ly))) * step(abs(lx), 1.0) * fAlpha;
        if (pm > 0.01) {
          vec3 pc = mix(uElSec, uElHot * 1.15, clamp(0.5 - lx * 0.5, 0.0, 1.0));
          sc.rgb = mix(sc.a > 0.001 ? sc.rgb : pc, pc * mix(1.06, 1.75, uDark), pm * 0.90);
          sc.a = max(sc.a, pm * 0.92);
          glw += uElSec * (pm * mix(0.42, 1.35, uDark));
        }
      }

      for (int s = 0; s < 10; s++) {
        float fs = float(s);
        float sAng = fs * 0.6283 + 0.3 + t * 0.25;
        float sDist = (s < 4 ? (34.0 + fs * 7.5) : (102.0 + hash11(fs * 23.1) * 62.0)) * fScale;
        vec2 sp = vec2(cos(sAng), sin(sAng)) * sDist;
        float tw = 0.55 + 0.45 * sin(t * 6.5 + fs * 2.3);
        float sr = (s < 4 ? 11.0 : 8.5) * (0.75 + 0.35 * tw);
        float sm = starSparkle(p - sp, sr) * tw * fAlpha;
        if (sm > 0.01) {
          vec3 sCol = uDark > 0.5 ? (uElHot * 2.8) : mix(uElSec, uElHot, 0.55) * 1.18;
          sc.rgb = mix(sc.a > 0.001 ? sc.rgb : sCol, sCol, clamp(sm, 0.0, 1.0));
          sc.a = max(sc.a, clamp(sm, 0.0, 1.0));
          glw += mix(uElPri, uElSec, 0.5) * (sm * mix(0.48, 1.45, uDark));
        }
      }
    }

    // --- PASS 5: TRUE ANALYTICAL 3D RAYTRACED 18-FACET PRISMATIC ANIME CRYSTAL! ---
    {
      float crysPop = clamp((u - 0.04) / 0.22, 0.0, 1.0);
      float crysEase = crysPop < 1.0
        ? (1.0 - pow(1.0 - crysPop, 3.0) + sin(crysPop * 3.14159265) * 0.14)
        : 1.0;
      float crysFold = u > 0.78 ? max(0.28, 1.0 - (u - 0.78) / 0.22) : 1.0;
      float cSc = crysEase * crysFold * fScale;
      float hoverY = sin(t * 4.4) * 3.8 * fScale;
      renderPrismaticCrystal3D(p - vec2(0.0, hoverY), 108.0 * cSc, fAlpha, t, 1.0, sc, glw);
    }
  }

  // =========================================================================
  // STAGE 03 \xB7 VERIFIED RELIC (COHESIVE GLOBAL ELEMENT AURA!)
  // =========================================================================
  if (uVerifyA > 0.01) {
    float vRad = length(p);

    float ringAura = exp(-abs(vRad - 96.0) / 16.0) * smoothstep(168.0, 108.0, vRad) * uVerifyA;
    float centerGlow = exp(-(vRad * vRad) / 9200.0) * smoothstep(165.0, 75.0, vRad) * uVerifyA;
    vec3 rGlowC = mix(mix(uElPri, uElHot, 0.25), uElPri, uDark);
    if (uDark > 0.5) {
      sc.rgb += rGlowC * (ringAura * 0.24 + centerGlow * 0.26);
      sc.a = max(sc.a, clamp((ringAura * 0.28 + centerGlow * 0.26), 0.0, 1.0));
      glw += rGlowC * (ringAura * 0.65 + centerGlow * 0.55);
    } else {
      float aRg = clamp((ringAura * 0.16 + centerGlow * 0.14), 0.0, 0.24);
      if (aRg > 0.002) {
        sc.rgb = mix(sc.a > 0.001 ? sc.rgb : rGlowC, rGlowC, aRg);
        sc.a = max(sc.a, aRg);
        glw += rGlowC * (ringAura * 0.22);
      }
    }

    if (vRad < 182.0) {
      vec2 wp = vec2(p.x * 0.012 - t * 0.28, p.y * 0.022);
      float wn = fbm2(wp + vec2(fbm2(wp * 1.4 + vec2(0.0, t * 0.22)), 0.0) * 0.85);
      float ribbon1 = exp(-pow((p.y + sin(p.x * 0.019 + t * 1.1) * 26.0 - 6.0) / 22.0, 2.0));
      float ribbon2 = exp(-pow((p.y - cos(p.x * 0.016 - t * 0.9) * 28.0 + 10.0) / 24.0, 2.0));
      float xFade = smoothstep(178.0, 86.0, abs(p.x)) * smoothstep(115.0, 42.0, abs(p.y));
      float wisp = max(ribbon1, ribbon2 * 0.85) * smoothstep(0.34, 0.74, wn) * xFade * uVerifyA;
      if (wisp > 0.005) {
        vec3 wCol = mix(mix(uElPri, uElHot, 0.22), mix(uElSec, uElHot, 0.32), wn);
        if (uDark > 0.5) {
          sc.rgb += wCol * (wisp * 0.52);
          sc.a = max(sc.a, clamp(wisp * 0.54, 0.0, 1.0));
          glw += wCol * (wisp * 0.72);
        } else {
          float aW = clamp(wisp * 0.26, 0.0, 0.30);
          sc.rgb = mix(sc.a > 0.001 ? sc.rgb : wCol, wCol, aW);
          sc.a = max(sc.a, aW);
          glw += wCol * (wisp * 0.20);
        }
      }
    }

    for (int i = 0; i < 24; i++) {
      float fi = float(i);
      float a0 = hash11(fi * 17.3 + 1.1) * 6.283185 + t * (0.08 + hash11(fi * 7.1) * 0.09) * (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0);
      float rBase = 62.0 + hash11(fi * 29.7 + 2.3) * 86.0;
      float lift = fract(hash11(fi * 31.1 + 3.7) + t * (0.08 + hash11(fi * 13.7) * 0.10));
      vec2 bp = vec2(cos(a0) * rBase * 1.18, sin(a0) * rBase * 0.84 - (lift - 0.5) * 34.0);
      float br = (4.0 + hash11(fi * 41.9) * 10.5) * (0.72 + 0.36 * sin(lift * 3.14159));
      float bd = length(p - bp);
      if (bd > br * 2.4) continue;
      float bFade = smoothstep(br * 2.3, br * 0.6, bd);
      float lifeF = sin(lift * 3.14159) * uVerifyA * bFade;
      float kind = mod(fi, 3.0);
      float softDisc = exp(-(bd * bd) / (br * br * 0.55));
      float hotCore  = exp(-(bd * bd) / (br * br * 0.14));
      float orb = (softDisc * 0.68 + hotCore * 0.54) * lifeF;
      vec3 bCol = kind < 1.0 ? uElPri : (kind < 2.0 ? uElSec : mix(uElPri, uElHot, 0.52));
      vec3 bHot = uElHot * 1.32;
      vec3 orbCol = mix(bCol, bHot, hotCore);
      if (uDark > 0.5) {
        sc.rgb += orbCol * (orb * 0.72);
        sc.a = max(sc.a, clamp(orb * 0.74, 0.0, 1.0));
        glw += bCol * (orb * 0.88);
      } else {
        float aO = clamp(orb * 0.58, 0.0, 0.76);
        if (aO > 0.002) {
          sc.rgb = mix(sc.a > 0.001 ? sc.rgb : orbCol, orbCol, aO);
          sc.a = max(sc.a, aO);
          glw += bCol * (orb * 0.28);
        }
      }
    }

    for (int s = 0; s < 10; s++) {
      float fs = float(s);
      float sa = fs * 0.6283 + 0.45 + t * 0.12;
      float sr0 = 84.0 + hash11(fs * 19.3) * 58.0;
      vec2 sp = vec2(cos(sa) * sr0 * 1.15, sin(sa) * sr0 * 0.88);
      float tw = 0.40 + 0.60 * pow(0.5 + 0.5 * sin(t * 3.6 + fs * 2.1), 1.8);
      float sz = (6.5 + hash11(fs * 43.7) * 5.0) * (0.75 + 0.35 * tw);
      float sm = starSparkle(p - sp, sz) * tw * uVerifyA;
      if (sm > 0.01) {
        vec3 sCol = uDark > 0.5 ? (uElHot * 2.4) : mix(uElPri, uElSec, 0.55);
        float aS = clamp(sm * 0.92, 0.0, 1.0);
        sc.rgb = mix(sc.a > 0.001 ? sc.rgb : sCol, sCol, aS);
        sc.a = max(sc.a, aS);
        glw += mix(uElPri, uElSec, 0.5) * (sm * mix(0.42, 1.25, uDark));
      }
    }

    // Living Floating 3D Raytraced Transmuted Relic Crystal hovering cleanly above the Verified Pill!
    if (uImpactU < 0.0 || uImpactU >= 1.0) {
      float relY = -98.0 + sin(t * 2.9) * 4.2;
      renderPrismaticCrystal3D(p - vec2(0.0, relY), 54.0, uVerifyA, t, 0.70, sc, glw);
    }
  }

  sc *= edgeMask;
  glw *= edgeMask;

  oScene = vec4(sc.rgb * sc.a, sc.a);
  oGlow = vec4(glw, 1.0);
}`,Ao=`#version 300 es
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
}`,Ro=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
vec3 hotSample(vec2 uv) {
  vec3 c = texture(uTex, uv).rgb;
  float peak = max(c.r, max(c.g, c.b));
  float keep = smoothstep(1.35, 2.6, peak);
  return c * keep;
}
void main() {
  vec3 acc = hotSample(vUv) * 0.22;
  float w[6] = float[6](0.17, 0.13, 0.09, 0.055, 0.03, 0.015);
  for (int i = 1; i <= 6; i++) {
    float dx = float(i) * 3.0 * uTexel.x;
    acc += (hotSample(vUv + vec2(dx, 0.0)) + hotSample(vUv - vec2(dx, 0.0))) * w[i - 1];
  }
  fragColor = vec4(acc, 1.0);
}`,Co=`#version 300 es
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
uniform float uHoverA;
uniform float uLockA;
uniform float uVerifyA;
uniform float uShockU;

vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec2 rot2(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

void main() {
  vec2 uv = vUv;
  vec2 dCenter = uv - 0.5;
  float r = length(dCenter);
  vec2 dir = r > 0.0001 ? dCenter / r : vec2(0.0);

  float ca = 0.0;
  if (uShockU > 0.001 && uShockU < 1.0) {
    float waveR = uShockU * 0.46;
    float band = exp(-pow((r - waveR) / 0.065, 2.0)) * (1.0 - uShockU);
    uv -= dir * band * 0.011;
    ca = band * 0.0065;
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
    ? (b1 * 0.50 + b2 * 0.38 + b3 * 0.26 + b4 * 0.16 + st * 0.26)
    : (b1 * 0.44 + b2 * 0.26 + b3 * 0.14 + b4 * 0.06 + st * 0.16);

  // Protect DOM card interiors from bloom washout during hover & verified (allow full bloom during laser-lock!)
  vec2 p = (vUv - 0.5) * uRes;
  p.y = -p.y;
  float bloomKeep = 1.0;
  if (uHoverA > 0.02 && uLockA < 0.02) {
    float dBox = sdRoundBox(rot2(p, 0.087), vec2(118.0, 73.0), 16.0);
    float insideCard = smoothstep(8.0, -14.0, dBox);
    bloomKeep *= mix(1.0, 0.12, insideCard * uHoverA);
  }
  if (uVerifyA > 0.02) {
    float dPill = sdRoundBox(p, vec2(106.0, 22.0), 22.0);
    float insidePill = smoothstep(6.0, -10.0, dPill);
    bloomKeep *= mix(1.0, 0.14, insidePill * uVerifyA);
  }
  bloom *= bloomKeep;

  vec2 eDist = (0.5 - abs(vUv - 0.5)) / 0.11;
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
    premul = mix(premul, vec3(outA), clamp(hot * 0.50, 0.0, 0.72));
    fragColor = vec4(clamp(premul, 0.0, 1.0), outA);
  }
}`;function jt(_,t,a){let o=_.createShader(t);if(_.shaderSource(o,a),_.compileShader(o),!_.getShaderParameter(o,_.COMPILE_STATUS))throw new Error("SakugaGL shader error: "+_.getShaderInfoLog(o));return o}function ct(_,t,a){let o=_.createProgram();if(_.attachShader(o,jt(_,_.VERTEX_SHADER,t)),_.attachShader(o,jt(_,_.FRAGMENT_SHADER,a)),_.linkProgram(o),!_.getProgramParameter(o,_.LINK_STATUS))throw new Error("SakugaGL link error: "+_.getProgramInfoLog(o));return o}var ft=class{constructor(t,{z:a=9,bleed:o=220}={}){this.host=t,this.bleed=o,this.cv=document.createElement("canvas"),Object.assign(this.cv.style,{position:"absolute",left:-o+"px",top:-o+"px",pointerEvents:"none",zIndex:String(a)}),t.appendChild(this.cv);let r=this.cv.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1,depth:!1,stencil:!1,powerPreference:"high-performance"});if(this.gl=r,!r){this.ok=!1;return}this.hasFloatFBO=!!r.getExtension("EXT_color_buffer_float"),r.getExtension("OES_texture_float_linear"),this.ok=!0,this.progScene=ct(r,pt,So),this.progKawase=ct(r,pt,Ao),this.progStreak=ct(r,pt,Ro),this.progComp=ct(r,pt,Co),this.uS=this._uniforms(this.progScene,["uRes","uTime","uDark","uHoverA","uLockU","uImpactU","uVerifyA","uGlyphA","uGlyph4","uBoltCount","uFlareCount","uBoltTex","uFlareTex","uBoltCore","uBoltOut","uBoltGlow","uElPri","uElSec","uElDeep","uElHot","uElInk","uMouse"]),this.uK=this._uniforms(this.progKawase,["uTex","uTexel","uOff"]),this.uSt=this._uniforms(this.progStreak,["uTex","uTexel"]),this.uC=this._uniforms(this.progComp,["uScene","uBloom1","uBloom2","uBloom3","uBloom4","uStreak","uRes","uDark","uHoverA","uLockA","uVerifyA","uShockU"]),this.vao=r.createVertexArray(),r.bindVertexArray(this.vao);let l=r.createBuffer();r.bindBuffer(r.ARRAY_BUFFER,l),r.bufferData(r.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),r.STATIC_DRAW);let s=r.getAttribLocation(this.progScene,"aPos");r.enableVertexAttribArray(s),r.vertexAttribPointer(s,2,r.FLOAT,!1,0,0),r.bindVertexArray(null),this.boltData=new Float32Array(96*2*4),this.flareData=new Float32Array(16*4),this.boltTex=this._makeDataTex(96,2),this.flareTex=this._makeDataTex(16,1),this.fbos=null,this.cssW=0,this.cssH=0,this.pixW=0,this.pixH=0}_uniforms(t,a){let o={};for(let r of a)o[r]=this.gl.getUniformLocation(t,r);return o}_makeDataTex(t,a){let o=this.gl,r=o.createTexture();return o.bindTexture(o.TEXTURE_2D,r),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MIN_FILTER,o.NEAREST),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MAG_FILTER,o.NEAREST),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_WRAP_S,o.CLAMP_TO_EDGE),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_WRAP_T,o.CLAMP_TO_EDGE),o.texImage2D(o.TEXTURE_2D,0,o.RGBA32F,t,a,0,o.RGBA,o.FLOAT,null),r}_makeColorTex(t,a){let o=this.gl,r=o.createTexture();return o.bindTexture(o.TEXTURE_2D,r),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MIN_FILTER,o.LINEAR),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MAG_FILTER,o.LINEAR),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_WRAP_S,o.CLAMP_TO_EDGE),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_WRAP_T,o.CLAMP_TO_EDGE),this.hasFloatFBO?o.texImage2D(o.TEXTURE_2D,0,o.RGBA16F,t,a,0,o.RGBA,o.HALF_FLOAT,null):o.texImage2D(o.TEXTURE_2D,0,o.RGBA8,t,a,0,o.RGBA,o.UNSIGNED_BYTE,null),r}_makeFBO(t,a,o=!1){let r=this.gl,l=r.createFramebuffer();r.bindFramebuffer(r.FRAMEBUFFER,l);let s=this._makeColorTex(t,a);r.framebufferTexture2D(r.FRAMEBUFFER,r.COLOR_ATTACHMENT0,r.TEXTURE_2D,s,0);let d=null;return o?(d=this._makeColorTex(t,a),r.framebufferTexture2D(r.FRAMEBUFFER,r.COLOR_ATTACHMENT1,r.TEXTURE_2D,d,0),r.drawBuffers([r.COLOR_ATTACHMENT0,r.COLOR_ATTACHMENT1])):r.drawBuffers([r.COLOR_ATTACHMENT0]),r.bindFramebuffer(r.FRAMEBUFFER,null),{fbo:l,tex0:s,tex1:d,w:t,h:a}}_destroyFBOs(){if(!this.fbos)return;let t=this.gl;for(let a of Object.keys(this.fbos)){let o=this.fbos[a];o.tex0&&t.deleteTexture(o.tex0),o.tex1&&t.deleteTexture(o.tex1),o.fbo&&t.deleteFramebuffer(o.fbo)}this.fbos=null}resize(){if(!this.ok)return;let t=Math.max(64,(this.host.clientWidth||260)+this.bleed*2),a=Math.max(64,(this.host.clientHeight||172)+this.bleed*2),o=Math.min(2,window.devicePixelRatio||1),r=Math.round(t*o),l=Math.round(a*o);r===this.pixW&&l===this.pixH||(this.cssW=t,this.cssH=a,this.pixW=r,this.pixH=l,this.cv.width=r,this.cv.height=l,this.cv.style.width=t+"px",this.cv.style.height=a+"px",this._destroyFBOs(),this.fbos={scene:this._makeFBO(r,l,!0),b1:this._makeFBO(Math.max(16,r>>1),Math.max(16,l>>1)),b2:this._makeFBO(Math.max(16,r>>2),Math.max(16,l>>2)),b3:this._makeFBO(Math.max(8,r>>3),Math.max(8,l>>3)),b4:this._makeFBO(Math.max(8,r>>4),Math.max(8,l>>4)),streak:this._makeFBO(Math.max(16,r>>2),Math.max(8,l>>3))})}render({timeSec:t,dark:a,hoverA:o,lockU:r,impactU:l,verifyA:s,glyphs:d,segments:p,flares:h,boltColors:F,el:z,mouse:i}){if(!this.ok)return;this.resize();let c=this.gl;if(!this.fbos)return;let L=d?.[0]||0,g=d?.[1]||0,O=d?.[2]||0,B=d?.[3]||0,y=d?.[4]||0,T=Math.max(L,g,O,B,y)>.005;if(o<.005&&s<.005&&r<0&&(l<0||l>=1)&&!T){c.bindFramebuffer(c.FRAMEBUFFER,null),c.viewport(0,0,this.pixW,this.pixH),c.clearColor(0,0,0,0),c.clear(c.COLOR_BUFFER_BIT);return}let N=Math.min(96,p?p.length:0);for(let D=0;D<N;D++){let S=p[D],V=D*4,X=(96+D)*4;this.boltData[V]=S.ax,this.boltData[V+1]=S.ay,this.boltData[V+2]=S.bx,this.boltData[V+3]=S.by,this.boltData[X]=S.wA,this.boltData[X+1]=S.wB,this.boltData[X+2]=S.inten,this.boltData[X+3]=S.layer||0}c.bindTexture(c.TEXTURE_2D,this.boltTex),c.texSubImage2D(c.TEXTURE_2D,0,0,0,96,2,c.RGBA,c.FLOAT,this.boltData);let A=Math.min(16,h?h.length:0);for(let D=0;D<A;D++){let S=h[D],V=D*4;this.flareData[V]=S.x,this.flareData[V+1]=S.y,this.flareData[V+2]=S.r,this.flareData[V+3]=S.inten}c.bindTexture(c.TEXTURE_2D,this.flareTex),c.texSubImage2D(c.TEXTURE_2D,0,0,0,16,1,c.RGBA,c.FLOAT,this.flareData),c.bindVertexArray(this.vao),c.disable(c.BLEND);let u=this.fbos;c.bindFramebuffer(c.FRAMEBUFFER,u.scene.fbo),c.viewport(0,0,u.scene.w,u.scene.h),c.useProgram(this.progScene),c.uniform2f(this.uS.uRes,this.cssW,this.cssH),c.uniform1f(this.uS.uTime,t),c.uniform1f(this.uS.uDark,a?1:0),c.uniform1f(this.uS.uHoverA,o),c.uniform1f(this.uS.uLockU,r),c.uniform1f(this.uS.uImpactU,l),c.uniform1f(this.uS.uVerifyA,s),c.uniform4f(this.uS.uGlyphA,L,g,O,B),c.uniform1f(this.uS.uGlyph4,y),c.uniform1i(this.uS.uBoltCount,N),c.uniform1i(this.uS.uFlareCount,A),c.uniform3fv(this.uS.uBoltCore,F.core),c.uniform3fv(this.uS.uBoltOut,F.out),c.uniform3fv(this.uS.uBoltGlow,F.glow),c.uniform3fv(this.uS.uElPri,z?.pri||[.64,.22,1]),c.uniform3fv(this.uS.uElSec,z?.sec||[.95,.34,1]),c.uniform3fv(this.uS.uElDeep,z?.deep||[.3,.06,.64]),c.uniform3fv(this.uS.uElHot,z?.hot||[1,.94,1]),c.uniform3fv(this.uS.uElInk,z?.ink||[.16,.05,.28]),c.uniform2f(this.uS.uMouse,i?i[0]:0,i?i[1]:0),c.activeTexture(c.TEXTURE0),c.bindTexture(c.TEXTURE_2D,this.boltTex),c.uniform1i(this.uS.uBoltTex,0),c.activeTexture(c.TEXTURE1),c.bindTexture(c.TEXTURE_2D,this.flareTex),c.uniform1i(this.uS.uFlareTex,1),c.drawArrays(c.TRIANGLE_STRIP,0,4),c.useProgram(this.progKawase);let q=(D,S,V,X,Q)=>{c.bindFramebuffer(c.FRAMEBUFFER,X.fbo),c.viewport(0,0,X.w,X.h),c.activeTexture(c.TEXTURE0),c.bindTexture(c.TEXTURE_2D,D),c.uniform1i(this.uK.uTex,0),c.uniform2f(this.uK.uTexel,1/S,1/V),c.uniform1f(this.uK.uOff,Q),c.drawArrays(c.TRIANGLE_STRIP,0,4)};q(u.scene.tex1,u.scene.w,u.scene.h,u.b1,1.25),q(u.b1.tex0,u.b1.w,u.b1.h,u.b2,1.85),q(u.b2.tex0,u.b2.w,u.b2.h,u.b3,2.35),q(u.b3.tex0,u.b3.w,u.b3.h,u.b4,2.85),c.bindFramebuffer(c.FRAMEBUFFER,u.streak.fbo),c.viewport(0,0,u.streak.w,u.streak.h),c.useProgram(this.progStreak),c.activeTexture(c.TEXTURE0),c.bindTexture(c.TEXTURE_2D,u.b2.tex0),c.uniform1i(this.uSt.uTex,0),c.uniform2f(this.uSt.uTexel,1/u.b2.w,1/u.b2.h),c.drawArrays(c.TRIANGLE_STRIP,0,4),c.bindFramebuffer(c.FRAMEBUFFER,null),c.viewport(0,0,this.pixW,this.pixH),c.useProgram(this.progComp);let I=(D,S,V)=>{c.activeTexture(c.TEXTURE0+D),c.bindTexture(c.TEXTURE_2D,S),c.uniform1i(V,D)};I(0,u.scene.tex0,this.uC.uScene),I(1,u.b1.tex0,this.uC.uBloom1),I(2,u.b2.tex0,this.uC.uBloom2),I(3,u.b3.tex0,this.uC.uBloom3),I(4,u.b4.tex0,this.uC.uBloom4),I(5,u.streak.tex0,this.uC.uStreak),c.uniform2f(this.uC.uRes,this.cssW,this.cssH),c.uniform1f(this.uC.uDark,a?1:0),c.uniform1f(this.uC.uHoverA,o),c.uniform1f(this.uC.uLockA,r>=0?1:0),c.uniform1f(this.uC.uVerifyA,s);let M=l>=0&&l<.28?l/.28:0;c.uniform1f(this.uC.uShockU,M),c.drawArrays(c.TRIANGLE_STRIP,0,4),c.bindVertexArray(null)}};var Mo=`
<div class="stage" id="s-dropzone">
  <div class="drop-wrap">
    <div class="drop-stage">
      <div class="drop-file" role="button" tabindex="0" aria-label="Drag build-v2.zip into the dropbox">
        <svg class="df-ico" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/>
          <polyline points="13 2 13 9 20 9"/>
        </svg>
        <span>build-v2.zip</span>
        <em class="df-hint">DRAG ME</em>
      </div>
      <svg class="drop-cursor" viewBox="0 0 28 28" aria-hidden="true">
        <path d="M5 3 L5 21 L10.2 16.2 L14 24 L16.8 22.6 L13.1 15 L19.8 15 Z" fill="#ffffff" stroke="#160d28" stroke-width="2" stroke-linejoin="round"/>
      </svg>
      <div class="drop-zone" role="button" tabindex="0" aria-label="Drop file to cast transmutation spell">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 16V4m0 0l-4.5 4.5M12 4l4.5 4.5"/>
          <path d="M4 17v1.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V17"/>
        </svg>
        <span class="dz-lbl">Drop file to deploy</span>
      </div>
      <button class="drop-verified" type="button" aria-label="Transmuted build-v2.zip verified relic \u2014 click to re-arm">
        <svg class="dv-crest" viewBox="0 0 32 32" aria-hidden="true">
          <defs>
            <linearGradient id="dvAmethyst" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop id="dv-cr-0" offset="0%" stop-color="#f2c4ff"/>
              <stop id="dv-cr-1" offset="48%" stop-color="#a83dff"/>
              <stop id="dv-cr-2" offset="100%" stop-color="#5812b8"/>
            </linearGradient>
          </defs>
          <polygon points="16,2.2 29,11.6 24.1,27.2 7.9,27.2 3,11.6" fill="url(#dvAmethyst)" stroke="#f6ddff" stroke-width="1.8" stroke-linejoin="round"/>
          <polygon points="16,5.8 25.4,12.6 21.8,23.8 10.2,23.8 6.6,12.6" fill="none" stroke="rgba(255,255,255,0.34)" stroke-width="1"/>
          <path d="M10.8 16.4 L14.5 20.1 L21.6 12.6" fill="none" stroke="#ffffff" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <span class="dv-name">build-v2.zip</span>
        <span class="dv-meta">\xB7 4.2 MB</span>
      </button>
    </div>
    <div class="drop-chips" aria-label="Jump to arcane alchemy dropzone stage">
      <button class="chip" type="button" data-dz="demo">Replay Spell</button>
      <button class="chip" type="button" data-dz="hover">01 Pentagon Glyphs</button>
      <button class="chip" type="button" data-dz="lock">02 Alchemy Forge</button>
      <button class="chip" type="button" data-dz="verified">03 Verified Relic</button>
      <button class="chip" type="button" data-dz="reset">Reset</button>
    </div>
  </div>
</div>
<p class="line" id="l-dropzone">Grab build-v2.zip and drag it over the dropbox to ignite the pentagon glyphs, then release to transmute!</p>
`,Et=class extends nt{static key="dropzone";static markup=Mo;setup(t){let{document:a,soloKey:o,state:r,ELEMENTS:l,getElement:s,elStyleIdx:d,sound:p,spawnSfx:h,mountLiveSfx:F,layoutCallbacks:z,api:i,makeAura:c,makeFx:L,shake:g,flashHot:O,rgbRecoil:B,announce:y}=t,T={dropMouse:[0,0],dropTarget:[0,0]};addEventListener("pointermove",N=>{let A=a.getElementById("s-dropzone");if(!A)return;let u=A.getBoundingClientRect();T.dropTarget[0]=Math.max(-1,Math.min(1,(N.clientX-(u.left+u.width*.5))/Math.max(120,u.width*.5))),T.dropTarget[1]=Math.max(-1,Math.min(1,(N.clientY-(u.top+u.height*.5))/Math.max(120,u.height*.5)))},{passive:!0}),a.documentElement.addEventListener("pointerleave",()=>{T.dropTarget[0]=0,T.dropTarget[1]=0},{passive:!0}),(()=>{let N=a.getElementById("s-dropzone");if(!N)return;let A=N.closest(".cell"),u=N.querySelector(".drop-wrap"),q=u.querySelector(".drop-stage"),I=q.querySelector(".drop-zone"),M=q.querySelector(".drop-file"),D=M.querySelector("span"),S=q.querySelector(".drop-cursor"),V=q.querySelector(".drop-verified"),X=V.querySelector(".dv-name"),Q=V.querySelector(".dv-meta"),Z=a.getElementById("l-dropzone"),re=L(q,{z:2,bleed:220}),oe=new ft(q,{z:9,bleed:220}),fe=L(q,{z:11,bleed:220});oe.ok&&z.push(()=>oe.resize());let $="rest",ke=0,ge=-1,xe=-1,Oe=480,ve=-1,Pe=1900,Re=0,tt=null,$e=[],ot=[],ie={x:-146,y:-116,rot:-7},K={x:ie.x,y:ie.y,rot:ie.rot,sc:1},Je={x:ie.x,y:ie.y,rot:ie.rot},Ce=!1,_e={x:0,y:0,fx:0,fy:0},Le=-1,Yt=640,we=[{x:0,y:-144,kanji:"\u5C01",delay:0},{x:166,y:-46,kanji:"\u96F7",delay:.08},{x:104,y:122,kanji:"\u7114",delay:.16},{x:-104,y:122,kanji:"\u865A",delay:.24},{x:-166,y:-46,kanji:"\u9663",delay:.32}],Ne=[0,0,0,0,0],Ze=[!1,!1,!1,!1,!1],Kt=[{ox:-46,oy:-48,len:92,w:38,lean:-16,curl:22,ph:.2,spd:4.8},{ox:-12,oy:-60,len:122,w:46,lean:8,curl:-26,ph:1.3,spd:4.4},{ox:22,oy:-58,len:112,w:42,lean:18,curl:-20,ph:2.5,spd:5},{ox:54,oy:-46,len:86,w:34,lean:28,curl:-22,ph:3.6,spd:4.7},{ox:-102,oy:-24,len:88,w:36,lean:-34,curl:26,ph:.9,spd:4.6},{ox:-120,oy:16,len:92,w:38,lean:-44,curl:32,ph:2.1,spd:5.2},{ox:-112,oy:54,len:76,w:34,lean:-40,curl:30,ph:3.3,spd:4.9},{ox:-78,oy:74,len:52,w:28,lean:-28,curl:20,ph:4.4,spd:5.3},{ox:102,oy:-22,len:90,w:36,lean:34,curl:-26,ph:1.7,spd:4.5},{ox:120,oy:18,len:94,w:38,lean:46,curl:-34,ph:2.9,spd:5.3},{ox:110,oy:56,len:78,w:34,lean:40,curl:-28,ph:4.1,spd:4.8},{ox:74,oy:72,len:52,w:28,lean:28,curl:-20,ph:.6,spd:5.1},{ox:-78,oy:-42,len:74,w:34,lean:-24,curl:18,ph:3.9,spd:4.9},{ox:78,oy:-40,len:76,w:34,lean:26,curl:-18,ph:5,spd:5},{ox:0,oy:76,len:38,w:40,lean:0,curl:12,ph:2.2,spd:4.6}],Po=[{ox:-102,oy:64,len:42,w:20,lean:-14,curl:16,ph:1.2,spd:5.4},{ox:94,oy:54,len:46,w:22,lean:16,curl:-18,ph:3.1,spd:5.1}],$t=[{x:-136,y:-38,sz:19,rot:-.25,ph:.3},{x:-146,y:34,sz:12,rot:.4,ph:1.4},{x:132,y:-44,sz:20,rot:.22,ph:2.5},{x:144,y:14,sz:12,rot:-.45,ph:3.6},{x:-74,y:-96,sz:13,rot:.32,ph:4.2},{x:78,y:-88,sz:15,rot:-.18,ph:5.1},{x:-92,y:88,sz:11,rot:.55,ph:1.9},{x:96,y:82,sz:12,rot:-.35,ph:.8}],Ue=[{ox:-78,oy:42,r:34,tier:0},{ox:-42,oy:56,r:39,tier:0},{ox:2,oy:62,r:42,tier:0},{ox:46,oy:54,r:38,tier:0},{ox:78,oy:40,r:33,tier:0},{ox:-96,oy:16,r:34,tier:1},{ox:-62,oy:20,r:44,tier:1},{ox:-16,oy:28,r:46,tier:1},{ox:22,oy:26,r:45,tier:1},{ox:64,oy:16,r:43,tier:1},{ox:96,oy:14,r:33,tier:1},{ox:-102,oy:-4,r:24,tier:1},{ox:102,oy:-4,r:24,tier:1},{ox:-52,oy:42,r:26,tier:0},{ox:54,oy:42,r:26,tier:0},{ox:-72,oy:-18,r:35,tier:2},{ox:-34,oy:-28,r:42,tier:2},{ox:34,oy:-26,r:42,tier:2},{ox:74,oy:-16,r:33,tier:2}],Lo=[{a:-2.82,d:138,sz:23,rot0:.3,rv:-4.2,up:28},{a:-2.42,d:122,sz:14,rot0:1.1,rv:5.4,up:38},{a:-2.12,d:158,sz:18,rot0:.6,rv:-5,up:54},{a:-1.04,d:162,sz:20,rot0:2.1,rv:4.6,up:54},{a:-.76,d:128,sz:15,rot0:.4,rv:-4.8,up:36},{a:-.4,d:142,sz:24,rot0:1.5,rv:3.8,up:26},{a:.16,d:134,sz:13,rot0:2.4,rv:-6.1,up:14},{a:.74,d:128,sz:21,rot0:.8,rv:4.4,up:10},{a:2.36,d:122,sz:16,rot0:1.8,rv:-5.2,up:12},{a:2.9,d:132,sz:12,rot0:.2,rv:5.8,up:18},{a:-1.9,d:104,sz:15,rot0:1.2,rv:-3.5,up:42},{a:-1.24,d:102,sz:19,rot0:2.7,rv:3.9,up:40},{a:-.14,d:114,sz:17,rot0:.9,rv:-4.6,up:22},{a:-2.98,d:116,sz:11,rot0:1.6,rv:6.4,up:20}],Do=[...Array(30)].map((e,n)=>({x:(Math.random()-.5)*280,y:Math.random(),vy:.14+Math.random()*.24,sway:6+Math.random()*14,ph:Math.random()*6.28,r:4.5+Math.random()*11.5,gold:n%2===0,soft:n%3!==0}));function De(e){if(o==="dropzone"){let n=a.getElementById("x-steps");n&&n.querySelectorAll("span[data-st]").forEach(m=>{m.classList.toggle("on",Number(m.dataset.st)===e)})}}function Be(e,n){tt&&(tt.remove(),tt=null),e&&(tt=F(q,e,n))}function He(){return[(q.offsetWidth||260)/2,(q.offsetHeight||172)/2]}function Jt(e,n,m,U,C,E,v,w=1){e.save(),e.translate(n,m),e.rotate(C),e.globalAlpha=w;let k=U*.52,f=U*.56;e.fillStyle=v?"#343248":"#4a455a",e.beginPath(),e.moveTo(0,-k*1.15),e.lineTo(f,-k*.42),e.lineTo(0,k*.22),e.lineTo(-f,-k*.42),e.closePath(),e.fill(),e.fillStyle=v?"#1a1928":"#262232",e.beginPath(),e.moveTo(-f,-k*.42),e.lineTo(0,k*.22),e.lineTo(0,k*1.15),e.lineTo(-f,k*.48),e.closePath(),e.fill(),e.fillStyle=v?"#100f1b":"#191522",e.beginPath(),e.moveTo(f,-k*.42),e.lineTo(0,k*.22),e.lineTo(0,k*1.15),e.lineTo(f,k*.48),e.closePath(),e.fill(),e.strokeStyle=v?E:"#0e0b16",e.lineWidth=v?1.5:1.8,e.beginPath(),e.moveTo(0,-k*1.15),e.lineTo(f,-k*.42),e.lineTo(f,k*.48),e.lineTo(0,k*1.15),e.lineTo(-f,k*.48),e.lineTo(-f,-k*.42),e.closePath(),e.stroke(),e.strokeStyle=E,e.globalAlpha=w*(v?.85:.45),e.lineWidth=1.1,e.beginPath(),e.moveTo(-f*.86,-k*.36),e.lineTo(0,k*.18),e.lineTo(f*.86,-k*.36),e.stroke(),e.restore()}function Bo(e,n,m,U,C,E,v=Kt){if(U<=.02)return;let w=C*.001;e.save(),e.globalAlpha=U;let k=(x,R)=>{let b=n+x.ox,P=m+x.oy,G=.9+.14*Math.sin(w*x.spd+x.ph),H=x.len*G+R*1.4,W=x.w*.5+R,ee=Math.sin(w*(x.spd*1.15)+x.ph)*10,j=x.lean+ee*.6,ae=x.curl+Math.cos(w*(x.spd*.9)+x.ph)*8,he=b+j+ae*.48,ne=P-H,le=b-W*1.28+j*.22,pe=P-H*.36,se=b-W*.18+j*.78-ae*.42,ce=P-H*.74,de=b+W*1.24+j*.24,me=P-H*.34,ye=b+W*.22+j*.82-ae*.28,Ee=P-H*.72;e.beginPath(),e.moveTo(b-W*.92,P+W*.24),e.bezierCurveTo(le,pe,se,ce,he,ne),e.bezierCurveTo(ye,Ee,de,me,b+W*.92,P+W*.24),e.quadraticCurveTo(b,P+W*.62,b-W*.92,P+W*.24),e.closePath()};e.save(),E&&(e.globalCompositeOperation="lighter"),e.shadowColor="#c43eff",e.shadowBlur=E?24:13,e.fillStyle=E?"rgba(184, 52, 255, 0.72)":"rgba(170, 52, 248, 0.50)";for(let x of v)k(x,6.2),e.fill();e.restore();let f=e.createLinearGradient(n,m+80,n,m-170);f.addColorStop(0,"#962eff"),f.addColorStop(.52,"#d845ff"),f.addColorStop(1,"#ff7cf8"),e.fillStyle=f;for(let x of v)k(x,3.8),e.fill();e.fillStyle=E?"#080612":"#120c1e";for(let x of v)k(x,-1.2),e.fill();e.restore()}function Y(e){let n=Math.sin(e*127.1+311.7)*43758.5453123;return n-Math.floor(n)}function Zt(e,n,m=0,U=0){let C=e.length;if(C<2)return null;let E=e;if(U>0){if(E=e.map(([f,x])=>[f,x]),(n[0]??0)<=.16){let f=e[0][0]-e[1][0],x=e[0][1]-e[1][1],R=Math.hypot(f,x)||1;E[0]=[e[0][0]+f/R*U,e[0][1]+x/R*U]}if((n[C-1]??0)<=.16){let f=e[C-1][0]-e[C-2][0],x=e[C-1][1]-e[C-2][1],R=Math.hypot(f,x)||1;E[C-1]=[e[C-1][0]+f/R*U,e[C-1][1]+x/R*U]}}let v=[];for(let f=0;f<C-1;f++){let x=E[f+1][0]-E[f][0],R=E[f+1][1]-E[f][1],b=Math.hypot(x,R)||1;v.push([-R/b,x/b])}let w=[],k=[];for(let f=0;f<C;f++){let x=n[f]??0;if((f===0||f===C-1)&&x<=.16){w.push([E[f][0],E[f][1]]);continue}let R=(x+m)*.5,b,P,G=1;if(f===0)b=v[0][0],P=v[0][1];else if(f===C-1)b=v[C-2][0],P=v[C-2][1];else{let H=v[f-1],W=v[f];b=H[0]+W[0],P=H[1]+W[1];let ee=Math.hypot(b,P);if(ee<.02)b=W[0],P=W[1];else{b/=ee,P/=ee;let j=b*W[0]+P*W[1];G=Math.min(2.05,1/Math.max(.44,Math.abs(j)))}}w.push([E[f][0]+b*R*G,E[f][1]+P*R*G]),k.push([E[f][0]-b*R*G,E[f][1]-P*R*G])}return[...w,...k.reverse()]}function Ge(e,n,m){n&&n.length>=2&&e.push({pts:n,widths:m})}function dt(e,n,m,{seed:U,step:C,depth:E=3,jagAmp:v=.24,grow:w=1}){let k=b=>{let P=b*w,G=1-P;return[G*G*e[0]+2*G*P*n[0]+P*P*m[0],G*G*e[1]+2*G*P*n[1]+P*P*m[1]]},f=[k(0)],x=0;function R(b,P,G,H,W,ee){if(W<=0){f.push(H);return}x++;let j=.36+Y(U*13.7+x*7.3)*.28,ae=b+(P-b)*j,he=k(ae),ne=H[0]-G[0],le=H[1]-G[1],pe=Math.hypot(ne,le)||1,se=-le/pe,ce=ne/pe,de=W>=E?U*29.3+x*11.7:U*29.3+C*17.1+x*11.7,me=Y(de)*2-1,Ee=(me>=0?1:-1)*(.32+Math.abs(me)*.68)*pe*ee,ze=G[0]+ne*j+(he[0]-(G[0]+ne*j))*.65+se*Ee,je=G[1]+le*j+(he[1]-(G[1]+le*j))*.65+ce*Ee,Se=[ze,je];R(b,ae,G,Se,W-1,ee*.56),R(ae,P,Se,H,W-1,ee*.56)}return R(0,1,k(0),k(1),E,v),f}function qe(e,n,m,U,C,{seed:E,microStep:v,u:w,depth:k=3,jagAmp:f=.24,peakW:x=7.4,taperStart:R=!0,taperEnd:b=!0,forks:P=1,splitLoop:G=!1}){if(w<0||w>=1)return;let H=w<.14?1-Math.pow(1-w/.14,2.4):1,W=w>.7?(w-.7)/.3:0,ee=(w<.09?.45+.55*(w/.09):1)*(1-W*.82);if(ee<=.1)return;let j=dt(m,U,C,{seed:E,step:v,depth:k,jagAmp:f,grow:H}),ae=j.length,he=.24+Y(E*9.1)*.32,ne=j.map((le,pe)=>{let se=pe/(ae-1);if(pe===0&&R||pe===ae-1&&b)return 0;let ce=Math.exp(-Math.pow((se-he)/.28,2)),de=.35+.45*Y(E*41.3+pe*7.1),me=(R?Math.min(1,se*4.2):1)*(b?Math.pow(Math.max(0,1-se),.85):1);return(1.2+x*(.28+.72*ce)*de)*me*ee});if(w<.24&&n.push({x:m[0],y:m[1],r:(8+x*1.1)*(1-w/.24)}),W>.18&&ae>=7){let le=Math.floor(ae*(.42+Y(E*5.7)*.18)),pe=j.slice(0,Math.max(3,le-1)),se=ne.slice(0,pe.length);se[0]=0,se[se.length-1]=0,Ge(e,pe,se);let ce=j.slice(Math.min(ae-3,le+1)),de=ne.slice(ae-ce.length);de[0]=0,de[de.length-1]=0,Ge(e,ce,de)}else Ge(e,j,ne);if(G&&W<.2&&ae>=8){let pe=ae-3,se=j[2],ce=j[pe],de=ce[0]-se[0],me=ce[1]-se[1],ye=Math.hypot(de,me)||1,Ee=-me/ye,ze=de/ye,je=Y(E*33.7)<.5?1:-1,Se=[(se[0]+ce[0])*.5+Ee*je*(22+Y(E*39.1)*14),(se[1]+ce[1])*.5+ze*je*(22+Y(E*39.1)*14)],Ye=dt(se,Se,ce,{seed:E+77.7,step:v,depth:2,jagAmp:.22,grow:1}),Pt=Ye.map((mt,xt)=>{let io=xt/(Ye.length-1);return xt===0||xt===Ye.length-1?1.6*ee:(1.2+x*.42*Math.sin(io*Math.PI))*ee});Ge(e,Ye,Pt)}if(P>0&&W<.45&&ae>=6)for(let le=0;le<P;le++){let pe=Math.min(ae-3,Math.max(2,Math.floor(ae*(.34+le*.28)))),se=j[pe],ce=j[pe-1],de=Math.atan2(se[1]-ce[1],se[0]-ce[0]),me=(le+Math.floor(E))%2===0?1:-1,ye=de+me*(.48+Y(E*53.1+le*7.7)*.46),Ee=(28+Y(E*61.3+le*9.3)*32)*H,ze=[se[0]+Math.cos(ye)*Ee,se[1]+Math.sin(ye)*Ee],je=[(se[0]+ze[0])*.5-Math.sin(ye)*me*12,(se[1]+ze[1])*.5+Math.cos(ye)*me*12],Se=dt(se,je,ze,{seed:E+41+le*19,step:v,depth:2,jagAmp:.24,grow:1}),Ye=Se.map((Pt,mt)=>mt===Se.length-1?0:Math.max(.8,x*.4*(1-mt/(Se.length-1))*ee));Ge(e,Se,Ye)}}function Te(e,n,m,U,C,E){let v=Math.cos(U),w=Math.sin(U),k=-w,f=v,x=[[n-v*C*.55,m-w*C*.55],[n-v*C*.08+k*(C*.26),m-w*C*.08+f*(C*.26)],[n+v*C*.22-k*(C*.14),m+w*C*.22-f*(C*.14)],[n+v*C*.6,m+w*C*.6]];Ge(e,x,[0,E,E*.65,0])}function St(e,n,m,{coreCol:U,outlineCol:C,glowCol:E,outlineW:v},w,k){if(!n.length&&!m.length||k<=.02)return;let f=(x,R)=>{for(let b of n){let P=Zt(b.pts,b.widths,x,R);if(!(!P||P.length<3)){e.beginPath(),e.moveTo(P[0][0],P[0][1]);for(let G=1;G<P.length;G++)e.lineTo(P[G][0],P[G][1]);e.closePath(),e.fill()}}};if(e.save(),e.save(),w&&(e.globalCompositeOperation="lighter"),e.globalAlpha=k*(w?.85:.52),e.shadowColor=E,e.shadowBlur=w?28:14,e.fillStyle=E,f(v*2.2+(w?3:1.6),w?9:6),e.restore(),e.save(),e.globalAlpha=k*.98,e.shadowColor=C,e.shadowBlur=w?11:5.5,e.fillStyle=C,f(v*1.45,4.5),e.restore(),e.globalAlpha=k,e.shadowBlur=0,e.fillStyle=U,f(0,0),m.length){e.save(),w&&(e.globalCompositeOperation="lighter");for(let x of m){let R=e.createRadialGradient(x.x,x.y,.5,x.x,x.y,x.r*1.45);R.addColorStop(0,`rgba(255, 255, 255, ${.95*k})`),R.addColorStop(.42,E),R.addColorStop(1,"rgba(0, 0, 0, 0)"),e.globalAlpha=k*(w?.95:.72),e.fillStyle=R,e.beginPath(),e.arc(x.x,x.y,x.r*1.45,0,Math.PI*2),e.fill()}e.restore()}e.restore()}function Fo(e,n,m,U,C,E){if(U<=.02)return;let v=Math.floor(C/74),w=[],k=[],f=[{per:480,ph:30,p0:[n+96,m+4],ctrl:[n+128,m-68],p1:[n+188,m-144],jag:.22,w:8.2,forks:1,split:!0},{per:520,ph:210,p0:[n-88,m+58],ctrl:[n-148,m+42],p1:[n-188,m+98],jag:.23,w:7.4,forks:1,split:!1},{per:430,ph:115,p0:[n-110,m+32],ctrl:[n-160,m-28],p1:[n-102,m-110],jag:.21,w:6.2,forks:1,split:!1},{per:450,ph:300,p0:[n+62,m+74],ctrl:[n+144,m+74],p1:[n+168,m+16],jag:.22,w:6,forks:1,split:!1}];for(let x=0;x<f.length;x++){let R=f[x],b=Math.floor((C+R.ph)/R.per),P=(C+R.ph)%R.per/R.per,G=(x+1)*19.7+b*7.3,H=(Y(G+1.1)-.5)*32,W=(Y(G+2.3)-.5)*32,ee=(Y(G+3.7)-.5)*28,j=(Y(G+4.9)-.5)*28;qe(w,k,R.p0,[R.ctrl[0]+ee,R.ctrl[1]+j],[R.p1[0]+H,R.p1[1]+W],{seed:G,microStep:v,u:P,depth:3,jagAmp:R.jag,peakW:R.w,forks:R.forks,splitLoop:R.split})}Te(w,n+158+(Y(v*3.1)-.5)*22,m-64+(Y(v*5.3)-.5)*18,-.7,22,3),Te(w,n-156+(Y(v*7.1)-.5)*20,m+14+(Y(v*9.3)-.5)*22,2.2,20,2.8),St(e,w,k,{coreCol:"#ffffff",outlineCol:E?"#dc54ff":"#9420ff",glowCol:E?"#b82eff":"#b83eff",outlineW:E?3.2:2.6},E,U)}function Io(e,n,m,U,C,E){let v=U<.08?U/.08:1-Math.pow(Math.max(0,(U-.56)/.44),1.6);if(v<=.02)return;let w=1-Math.pow(1-Math.min(1,U*1.45),3),k=[{y:m-8,rx:76+w*72,ry:20+w*19,w:4.8},{y:m+36,rx:96+w*96,ry:25+w*25,w:6.2}],f=E==="back"?Math.PI:0,x=E==="back"?Math.PI*2:Math.PI,R=E==="back"?Math.PI-.05:-.05,b=E==="back"?Math.PI*2+.05:Math.PI+.05;e.save(),e.globalAlpha=v;for(let P of k)C?(e.save(),e.globalCompositeOperation="lighter",e.shadowColor="#ffffff",e.shadowBlur=18,e.lineCap="round",e.strokeStyle="rgba(214, 244, 255, 0.86)",e.lineWidth=P.w*1.55,e.beginPath(),e.ellipse(n,P.y,P.rx,P.ry,0,R,b),e.stroke(),e.restore()):(e.lineCap="butt",e.strokeStyle="#181224",e.lineWidth=P.w+2.8,e.beginPath(),e.ellipse(n,P.y,P.rx,P.ry,0,f,x),e.stroke()),e.lineCap="round",e.strokeStyle="#ffffff",e.lineWidth=P.w,e.beginPath(),e.ellipse(n,P.y,P.rx,P.ry,0,R,b),e.stroke();e.restore()}function zo(e,n,m,U,C){let E=U<.06?U/.06:1-Math.pow(Math.max(0,(U-.62)/.38),1.65);if(E<=.02)return;let v=.42+.72*(1-Math.pow(1-Math.min(1,U*1.5),2.8)),w=-U*10;e.save(),e.globalAlpha=E,e.fillStyle=C?"#080912":"#16111e";for(let f of Ue){let x=n+f.ox*v,R=m+16+f.oy*v+w,b=f.r*v+3.2;e.beginPath(),e.arc(x,R,b,0,Math.PI*2),e.fill()}e.fillStyle=C?"#2a2d3e":"#70685d";for(let f of Ue){let x=n+f.ox*v,R=m+16+f.oy*v+w,b=f.r*v;e.beginPath(),e.arc(x,R,b,0,Math.PI*2),e.fill()}e.fillStyle=C?"#64687a":"#cfc5ad";for(let f of Ue){if(f.tier===0)continue;let x=n+f.ox*v,R=m+12+f.oy*v+w,b=f.r*v*.94;e.beginPath(),e.arc(x,R,b,0,Math.PI*2),e.fill()}e.fillStyle=C?"#eae2d2":"#f7f2df";for(let f of Ue){if(f.tier<1)continue;let x=n+f.ox*v*.94,R=m+(f.tier===2?7:10)+f.oy*v*.92+w,b=f.r*v*(f.tier===2?.86:.62);e.beginPath(),e.arc(x,R,b,0,Math.PI*2),e.fill()}let k=e.createRadialGradient(n,m+4+w,6,n,m+4+w,62*v);k.addColorStop(0,"rgba(255, 42, 86, 0.36)"),k.addColorStop(1,"rgba(255, 42, 86, 0)"),e.fillStyle=k,e.beginPath(),e.arc(n,m+4+w,62*v,0,Math.PI*2),e.fill(),e.strokeStyle=C?"#161826":"#241d28",e.lineWidth=2,e.lineCap="round";for(let f=5;f<Ue.length;f++){let x=Ue[f],R=n+x.ox*v,b=m+14+x.oy*v+w,P=x.r*v*.78,G=x.ox<0?.35:1.75;e.beginPath(),e.arc(R,b,P,G,G+1.05),e.stroke()}e.restore()}function Oo(e,n,m,U,C){let E=U<.05?U/.05:1-Math.pow(Math.max(0,(U-.5)/.5),1.45);if(E<=.02)return;let w=224*Math.min(1,U*4.5)*(1-Math.max(0,U-.55)*.3),k=42*(1-U*.28)*(.82+.18*Math.sin(U*46)),f=m+32,x=f-w;e.save(),e.globalAlpha=E,C&&(e.globalCompositeOperation="lighter");let R=e.createRadialGradient(n,f-w*.52,8,n,f-w*.52,108);R.addColorStop(0,"rgba(255, 24, 68, 0.56)"),R.addColorStop(.55,"rgba(255, 20, 62, 0.18)"),R.addColorStop(1,"rgba(255, 20, 62, 0)"),e.fillStyle=R,e.beginPath(),e.arc(n,f-w*.52,108,0,Math.PI*2),e.fill();let b=(W,ee)=>{let j=k*W*.5;e.fillStyle=ee,e.beginPath(),e.moveTo(n,x),e.quadraticCurveTo(n+j*.72,f-w*.42,n+j,f),e.lineTo(n-j,f),e.quadraticCurveTo(n-j*.72,f-w*.42,n,x),e.closePath(),e.fill()};b(1.48,"rgba(255, 24, 72, 0.40)"),b(1.06,"#ff1848"),b(.62,"#ff7c9c"),b(.36,"#ffffff"),e.fillStyle="#ff2a58";for(let W=-1;W<=1;W+=2){let ee=n+W*(k*.42),j=w*(.42+.1*Math.sin(U*38+W));e.beginPath(),e.moveTo(ee,f),e.quadraticCurveTo(ee+W*10,f-j*.5,ee+W*4,f-j),e.quadraticCurveTo(ee+W*2,f-j*.45,ee-W*4,f),e.closePath(),e.fill()}let P=x+w*.25,G=104*E,H=38*E;e.fillStyle="rgba(255, 110, 148, 0.45)",e.beginPath(),e.moveTo(n-G*1.15,P),e.quadraticCurveTo(n,P-8,n+G*1.15,P),e.quadraticCurveTo(n,P+8,n-G*1.15,P),e.closePath(),e.fill(),e.fillStyle="#ffffff",e.beginPath(),e.moveTo(n-G,P),e.quadraticCurveTo(n,P-4.5,n+G,P),e.quadraticCurveTo(n,P+4.5,n-G,P),e.closePath(),e.fill(),e.beginPath(),e.moveTo(n,P-H),e.quadraticCurveTo(n+4,P,n,P+H),e.quadraticCurveTo(n-4,P,n,P-H),e.closePath(),e.fill(),e.restore()}function _o(e,n,m,U,C,E,v="back"){if(U<=.02)return;let w=Math.floor(C/70),k=[],f=[];if(v==="back"){let x=[{per:480,ph:25,p0:[n+76,m-10],ctrl:[n+150,m-22],p1:[n+216,m-114],jag:.22,w:8.6,forks:2,split:!0},{per:500,ph:190,p0:[n-76,m+10],ctrl:[n-150,m+24],p1:[n-216,m+112],jag:.22,w:8.4,forks:2,split:!0},{per:420,ph:110,p0:[n-48,m-24],ctrl:[n-144,m-60],p1:[n-196,m-42],jag:.19,w:6.4,forks:1,split:!1},{per:440,ph:270,p0:[n+102,m+0],ctrl:[n+166,m-18],p1:[n+188,m-68],jag:.21,w:5.8,forks:1,split:!1}];for(let R=0;R<x.length;R++){let b=x[R],P=Math.floor((C+b.ph)/b.per),G=(C+b.ph)%b.per/b.per,H=(R+11)*23.1+P*9.7,W=(Y(H+1.1)-.5)*34,ee=(Y(H+2.3)-.5)*30,j=(Y(H+3.7)-.5)*30,ae=(Y(H+4.9)-.5)*26;qe(k,f,b.p0,[b.ctrl[0]+j,b.ctrl[1]+ae],[b.p1[0]+W,b.p1[1]+ee],{seed:H,microStep:w,u:G,depth:3,jagAmp:b.jag,peakW:b.w,forks:b.forks,splitLoop:b.split})}Te(k,n+174+(Y(w*4.1)-.5)*24,m-36+(Y(w*6.3)-.5)*22,-.6,22,3),Te(k,n-172+(Y(w*8.1)-.5)*24,m+32+(Y(w*10.3)-.5)*22,2.4,21,2.8),Te(k,n-142+(Y(w*12.1)-.5)*22,m-64+(Y(w*14.3)-.5)*18,-2.5,17,2.4)}else{let x=[{per:340,ph:60,p0:[n-72,m-29],ctrl:[n+2,m-58],p1:[n+76,m-28],jag:.16,w:3},{per:310,ph:195,p0:[n-102,m-18],ctrl:[n-134,m+4],p1:[n-98,m+24],jag:.16,w:2.8}];for(let R=0;R<x.length;R++){let b=x[R],P=Math.floor((C+b.ph)/b.per),G=(C+b.ph)%b.per/b.per,H=(R+31)*29.3+P*11.1;qe(k,f,b.p0,[b.ctrl[0]+(Y(H+1.5)-.5)*14,b.ctrl[1]+(Y(H+2.7)-.5)*12],b.p1,{seed:H,microStep:w,u:G,depth:2,jagAmp:b.jag,peakW:b.w,forks:0,splitLoop:!1})}}St(e,k,f,{coreCol:"#ffffff",outlineCol:E?"#20f2ff":"#00b4ea",glowCol:E?"#00d4ff":"#18deff",outlineW:v==="back"?E?3.2:2.6:E?2.2:1.9},E,U)}function ht(e,n,m,U,C){for(let E of e){let v=E.pts,w=E.widths;for(let k=0;k<v.length-1;k++){if(C.length>=96)return;C.push({ax:v[k][0]-n,ay:v[k][1]-m,bx:v[k+1][0]-n,by:v[k+1][1]-m,wA:w[k]??0,wB:w[k+1]??0,inten:1,layer:U})}}}function Qt(e,n,m,U){let C=[],E=[],v=w=>{for(let k of w){if(E.length>=16)break;E.push({x:k.x-e,y:k.y-n,r:k.r,inten:1})}};if(U){let w=Math.floor(m/74),k=[],f=[],x=[{per:480,ph:30,p0:[e+96,n+4],ctrl:[e+128,n-68],p1:[e+188,n-144],jag:.22,w:6.2,forks:1,split:!0},{per:520,ph:210,p0:[e-88,n+58],ctrl:[e-148,n+42],p1:[e-188,n+98],jag:.23,w:5.8,forks:1,split:!1},{per:430,ph:115,p0:[e-110,n+32],ctrl:[e-160,n-28],p1:[e-102,n-110],jag:.21,w:4.8,forks:1,split:!1},{per:450,ph:300,p0:[e+62,n+74],ctrl:[e+144,n+74],p1:[e+168,n+16],jag:.22,w:4.6,forks:1,split:!1}];for(let R=0;R<x.length;R++){let b=x[R],P=Math.floor((m+b.ph)/b.per),G=(m+b.ph)%b.per/b.per,H=(R+1)*19.7+P*7.3;qe(k,f,b.p0,[b.ctrl[0]+(Y(H+3.7)-.5)*28,b.ctrl[1]+(Y(H+4.9)-.5)*28],[b.p1[0]+(Y(H+1.1)-.5)*32,b.p1[1]+(Y(H+2.3)-.5)*32],{seed:H,microStep:w,u:G,depth:3,jagAmp:b.jag,peakW:b.w,forks:b.forks,splitLoop:b.split})}Te(k,e+158+(Y(w*3.1)-.5)*22,n-64+(Y(w*5.3)-.5)*18,-.7,20,2.4),Te(k,e-156+(Y(w*7.1)-.5)*20,n+14+(Y(w*9.3)-.5)*22,2.2,18,2.2),ht(k,e,n,0,C),v(f)}else{let w=Math.floor(m/70),k=[],f=[],x=[{per:480,ph:25,p0:[e+76,n-10],ctrl:[e+150,n-22],p1:[e+216,n-114],jag:.22,w:6.4,forks:2,split:!0},{per:500,ph:190,p0:[e-76,n+10],ctrl:[e-150,n+24],p1:[e-216,n+112],jag:.22,w:6.2,forks:2,split:!0},{per:420,ph:110,p0:[e-48,n-24],ctrl:[e-144,n-60],p1:[e-196,n-42],jag:.19,w:5,forks:1,split:!1},{per:440,ph:270,p0:[e+102,n+0],ctrl:[e+166,n-18],p1:[e+188,n-68],jag:.21,w:4.6,forks:1,split:!1}];for(let G=0;G<x.length;G++){let H=x[G],W=Math.floor((m+H.ph)/H.per),ee=(m+H.ph)%H.per/H.per,j=(G+11)*23.1+W*9.7;qe(k,f,H.p0,[H.ctrl[0]+(Y(j+3.7)-.5)*30,H.ctrl[1]+(Y(j+4.9)-.5)*26],[H.p1[0]+(Y(j+1.1)-.5)*34,H.p1[1]+(Y(j+2.3)-.5)*30],{seed:j,microStep:w,u:ee,depth:3,jagAmp:H.jag,peakW:H.w,forks:H.forks,splitLoop:H.split})}Te(k,e+174+(Y(w*4.1)-.5)*24,n-36+(Y(w*6.3)-.5)*22,-.6,20,2.4),Te(k,e-172+(Y(w*8.1)-.5)*24,n+32+(Y(w*10.3)-.5)*22,2.4,19,2.2),ht(k,e,n,0,C),v(f);let R=[],b=[],P=[{per:340,ph:60,p0:[e-72,n-29],ctrl:[e+2,n-58],p1:[e+76,n-28],jag:.16,w:2.6},{per:310,ph:195,p0:[e-102,n-18],ctrl:[e-134,n+4],p1:[e-98,n+24],jag:.16,w:2.4}];for(let G=0;G<P.length;G++){let H=P[G],W=Math.floor((m+H.ph)/H.per),ee=(m+H.ph)%H.per/H.per,j=(G+31)*29.3+W*11.1;qe(R,b,H.p0,[H.ctrl[0]+(Y(j+1.5)-.5)*14,H.ctrl[1]+(Y(j+2.7)-.5)*12],H.p1,{seed:j,microStep:w,u:ee,depth:2,jagAmp:H.jag,peakW:H.w,forks:0,splitLoop:!1})}ht(R,e,n,1,C),v(b)}return{segs:C,glFlares:E}}function eo(e,n,m){let U=.88+.18*Math.sin(m*38),C=(3.4+m*1.8)*U,E=(3+m*2)*U;for(let v=0;v<5;v++){let w=we[v],k=we[(v+1)%5],f=Math.max(0,Math.min(1,(m-v*.065)/.22));if(f>.01&&e.length<96){let x=w.x+(k.x-w.x)*f,R=w.y+(k.y-w.y)*f;e.push({ax:w.x,ay:w.y,bx:x,by:R,wA:C,wB:C*(.85+.15*f),inten:1.22,layer:2}),f<.99&&n.length<16&&n.push({x,y:R,r:10,inten:1.2})}}for(let v=0;v<5;v++){let w=we[v],k=we[(v+2)%5],f=Math.max(0,Math.min(1,(m-.34-v*.05)/.26));if(f>.01&&e.length<96){let x=w.x+(k.x-w.x)*f,R=w.y+(k.y-w.y)*f;e.push({ax:w.x,ay:w.y,bx:x,by:R,wA:E,wB:E*(.85+.15*f),inten:1.3,layer:2})}}for(let v=0;v<5;v++)n.length<16&&n.push({x:we[v].x,y:we[v].y,r:10+m*6,inten:1.05+m*.45});if(m>.45&&n.length<16){let v=(m-.45)/.55;n.push({x:0,y:0,r:12+v*18,inten:1.05+v*1.25})}}function to(e,n,m,U,C,E,v){if($==="verified"&&Re>.6)return;let w=U*.001,k=$==="rest"||$==="hover"||$==="lock",f=v>=0?Math.max(0,1-v*5.2):0,x=k?1:f;if(!(x<=.02)){e.save();for(let R=0;R<5;R++){let b=we[R],P=Math.max(Ne[R],E>=0?1:0,f),G=(.26+.74*P)*x,H=.88+.18*P+(E>=0?Math.sin(E*28+R)*.05:0),W=n+b.x,ee=m+b.y,j=R%2===0?1:-1;e.save(),e.translate(W,ee),e.scale(H,H),e.globalAlpha=G,e.fillStyle=C?P>.15?"rgba(26, 12, 48, 0.86)":"rgba(18, 16, 36, 0.55)":P>.15?"rgba(22, 12, 40, 0.90)":"rgba(28, 22, 48, 0.12)",e.beginPath(),e.arc(0,0,19.5,0,Math.PI*2),e.fill();let ae=s();e.save(),e.rotate(w*(.9+P*1.9)*j+R*.8),e.strokeStyle=P>.15?C?ae.hex.light:ae.hex.pri:C?ae.crystal.lineD:ae.crystal.lineL,e.lineWidth=P>.15?2.2:1.5;for(let he=0;he<4;he++){let ne=he*(Math.PI*.5)+.14,le=ne+Math.PI*.34;e.beginPath(),e.arc(0,0,21.5,ne,le),e.stroke()}for(let he=0;he<4;he++){let ne=he*(Math.PI*.5);e.beginPath(),e.moveTo(Math.cos(ne)*18.5,Math.sin(ne)*18.5),e.lineTo(Math.cos(ne)*25,Math.sin(ne)*25),e.stroke()}e.restore(),e.save(),e.rotate(-w*(.7+P*1.3)*j+Math.PI*.25),e.strokeStyle=P>.15?"#ffffff":C?ae.crystal.innerD:ae.crystal.innerL,e.lineWidth=P>.15?1.5:1.1,e.strokeRect(-11.5,-11.5,23,23),e.restore(),e.font="900 17px 'Noto Sans CJK JP Black', 'Noto Sans CJK JP', 'Noto Sans JP', sans-serif",e.textAlign="center",e.textBaseline="middle",P>.15?(e.shadowColor=ae.hex.pri,e.shadowBlur=C?14:6,e.fillStyle="#ffffff"):e.fillStyle=C?ae.crystal.runeD:ae.crystal.runeL,e.fillText(b.kanji,0,1),e.restore()}e.restore()}}let Ve=["\u5C01","\u932C","\u9663","\u7114","\u865A","\u6676","\u8EE2","\u5370","\u74B0","\u7D50","\u6D44","\u8F1D","\u9B54","\u8853","\u6838","\u7D0B"];function oo(e,n,m,U,C,E){if(E<0||E>=1)return;let v=U*.001,w=1-Math.pow(1-Math.min(1,E/.24),3),k=E>.72?Math.max(0,1-(E-.72)/.28):1,f=(.42+.61*w)*(.62+.38*k),x=Math.min(1,E/.06)*Math.min(1,(1-E)/.18);if(x<=.01)return;e.save(),e.translate(n,m),e.scale(f,f),e.globalAlpha=x;let R=s().crystal;e.save(),e.rotate(v*.36),e.strokeStyle=C?R.runeD:"rgba(255, 250, 255, 0.88)",e.lineWidth=1.4,e.beginPath(),e.arc(0,0,102,0,Math.PI*2),e.stroke(),e.beginPath(),e.arc(0,0,84,0,Math.PI*2),e.stroke(),e.strokeStyle=C?R.lineD:"rgba(255, 240, 255, 0.65)",e.lineWidth=1.1;for(let b=0;b<32;b++){let P=b/32*Math.PI*2,G=b%2===0?102:103.5,H=b%2===0?108:106;e.beginPath(),e.moveTo(Math.cos(P)*G,Math.sin(P)*G),e.lineTo(Math.cos(P)*H,Math.sin(P)*H),e.stroke()}e.font="800 9.5px 'Noto Sans CJK JP', 'Noto Sans JP', sans-serif",e.textAlign="center",e.textBaseline="middle",e.fillStyle=C?R.runeD:"rgba(255, 252, 255, 0.94)";for(let b=0;b<Ve.length;b++){let P=b/Ve.length*Math.PI*2;e.save(),e.rotate(P+Math.PI*.5),e.translate(0,-93),e.fillText(Ve[b],0,0),e.restore()}e.restore(),e.save(),e.rotate(-v*.58),e.strokeStyle=C?R.runeD:"rgba(255, 248, 255, 0.88)",e.lineWidth=1.35;for(let b=0;b<3;b++)e.save(),e.rotate(b*Math.PI/3),e.beginPath(),e.ellipse(0,0,74,52,0,0,Math.PI*2),e.stroke(),e.restore();if(e.restore(),!oe.ok){let b=Math.min(1,Math.max(0,(E-.05)/.22)),P=b<1?1-Math.pow(1-b,3)+Math.sin(b*Math.PI)*.14:1,G=E>.78?Math.max(.25,1-(E-.78)/.22):1,H=P*G,W=Math.sin(v*5.2)*3.4;if(H>.04){e.save(),e.translate(0,W),e.scale(H,H);let ee=s().crystal;e.beginPath(),e.moveTo(0,-47),e.lineTo(25,-15),e.lineTo(20,18),e.lineTo(0,47),e.lineTo(-20,18),e.lineTo(-25,-15),e.closePath(),e.fillStyle=C?ee.f1D:ee.f1L,e.fill(),e.strokeStyle=C?"#ffffff":"#18082e",e.lineWidth=2,e.stroke(),e.restore()}}e.restore()}function ao(e,n,m,U,C,E){if(E<=.02)return;let v=U*.001,w=.86+.14*Math.min(1,E*1.15),k=s().crystal;e.save(),e.translate(n,m),e.scale(w,w),e.globalAlpha=E,e.save(),e.rotate(v*.14),e.strokeStyle=C?k.lineD:k.lineL,e.lineWidth=1.25,e.beginPath(),e.arc(0,0,108,0,Math.PI*2),e.stroke(),e.beginPath(),e.arc(0,0,92,0,Math.PI*2),e.stroke(),e.font="700 8.5px 'Noto Sans CJK JP', 'Noto Sans JP', sans-serif",e.textAlign="center",e.textBaseline="middle",e.fillStyle=C?k.runeD:k.runeL;for(let f=0;f<Ve.length;f++){let x=f/Ve.length*Math.PI*2;e.save(),e.rotate(x+Math.PI*.5),e.translate(0,-100),e.fillText(Ve[f],0,0),e.restore()}e.restore(),e.save(),e.rotate(-v*.19),e.strokeStyle=C?k.innerD:k.innerL,e.lineWidth=1,e.beginPath(),e.arc(0,0,82,0,Math.PI*2),e.stroke(),e.setLineDash([4,6]),e.beginPath(),e.arc(0,0,72,0,Math.PI*2),e.stroke(),e.setLineDash([]),e.fillStyle=C?k.nodeD:k.nodeL;for(let f=0;f<6;f++){let x=f/6*Math.PI*2,R=Math.cos(x)*108,b=Math.sin(x)*108;e.save(),e.translate(R,b),e.rotate(x+Math.PI*.25),e.fillRect(-2.4,-2.4,4.8,4.8),e.restore()}e.restore(),e.restore()}function Me(){M.style.setProperty("--fx",`${K.x.toFixed(1)}px`),M.style.setProperty("--fy",`${K.y.toFixed(1)}px`),M.style.setProperty("--frot",`${K.rot.toFixed(1)}deg`),M.style.setProperty("--fsc",K.sc.toFixed(3))}re.addPersistent((e,n,m)=>{let U=n*.001,[C,E]=He();if(Le>=0){let f=Math.min(1,(n-Le)/Yt),x=f<.5?4*f*f*f:1-Math.pow(-2*f+2,3)/2,R=Math.sin(f*Math.PI)*-28;K.x=ie.x+(0-ie.x)*x,K.y=ie.y+(-4-ie.y)*x+R,K.rot=ie.rot+(5-ie.rot)*x,K.sc=1+Math.sin(f*Math.PI)*.06,Me(),S&&(S.style.setProperty("--cx",`${(K.x+12).toFixed(1)}px`),S.style.setProperty("--cy",`${(K.y+18).toFixed(1)}px`)),f>=1&&(Le=-1)}else if(!Ce&&$==="rest"){let f=Math.sin(U*2.8)*3.2;K.x+=(Je.x-K.x)*.18,K.y+=(Je.y+f-K.y)*.18,K.rot+=(Je.rot-K.rot)*.18,K.sc+=(1-K.sc)*.18,Me()}else if(!Ce&&$==="hover"){let f=Math.sin(U*4.2)*4;K.x+=(0-K.x)*.18,K.y+=(-6+f-K.y)*.18,K.rot+=(5-K.rot)*.18,K.sc+=(1.03-K.sc)*.18,Me(),S&&S.classList.contains("show")&&(S.style.setProperty("--cx",`${(K.x+12).toFixed(1)}px`),S.style.setProperty("--cy",`${(K.y+18).toFixed(1)}px`))}let v=-1;if(xe>=0){v=Math.min(1,(n-xe)/Oe);let f=(1-v)*3.8;K.x=Math.sin(n*.09)*f,K.y=-2+Math.cos(n*.11)*f-v*14,K.rot=Math.sin(n*.07)*5*(1-v),K.sc=Math.max(.35,1.04-v*.62),Me();let x=Math.max(0,1-Math.pow(Math.max(0,(v-.22)/.72),1.4));M.style.opacity=x.toFixed(3),M.style.filter=`brightness(${(1.2+v*1.8).toFixed(2)}) blur(${(v*2.2).toFixed(1)}px)`}let w=ge>=0?(n-ge)*.001:0;for(let f=0;f<5;f++){let x=0;$==="lock"?x=1:$==="hover"&&(x=w>=we[f].delay?1:0,x>.5&&!Ze[f]&&(Ze[f]=!0,fe.ring(C+we[f].x,E+we[f].y,{r0:10,r1:36,dur:260,color:"#f0b8ff",outerColor:"#9c28ff",width:3.4}))),Ne[f]+=(x-Ne[f])*(x>Ne[f]?.26:.16)}ke+=(($==="hover"?1:0)-ke)*.16,Re+=(($==="verified"?1:0)-Re)*.14;let k=-1;if(ve>=0&&(k=(n-ve)/Pe,k>=1&&(ve=-1,k=-1)),Re>.02&&ao(e,C,E,n,m,Re),oe.ok){let f=s(),x=ke>.02&&Re<.5||v>=0,R=[],b=[],P=m?{core:f.hot,out:f.sec,glow:f.pri}:{core:[1,1,1],out:f.pri,glow:f.sec};x&&({segs:R,glFlares:b}=Qt(C,E,n,!0),v>=0&&eo(R,b,v)),T.dropMouse[0]+=(T.dropTarget[0]-T.dropMouse[0])*.14,T.dropMouse[1]+=(T.dropTarget[1]-T.dropMouse[1])*.14,oe.render({timeSec:U,dark:m,hoverA:ke,lockU:v,impactU:k,verifyA:Re,glyphs:Ne,segments:R,flares:b,boltColors:P,el:f,mouse:T.dropMouse})}k>=0&&k<1&&oo(e,C,E,n,m,k)}),fe.addPersistent((e,n,m)=>{let U=n*.001,[C,E]=He(),v=xe>=0?Math.min(1,(n-xe)/Oe):-1,w=ve>=0?(n-ve)/Pe:-1,k=s();to(e,C,E,n,m,v,w);let f=Math.max(ke,v>=0?1:0);if(f>.03)for(let x of $t){let R=Math.sin(U*3.8+x.ph)*7;Jt(e,C+x.x,E+x.y+R,x.sz,x.rot+Math.sin(U*2.4+x.ph)*.18,k.hex.cubeRim,m,f)}});function Qe(){ot.forEach(e=>clearTimeout(e)),ot=[]}function We(){$e.forEach(e=>clearTimeout(e)),$e=[]}function ro(){We(),Qe()}function et(e="build-v2.zip"){if($==="hover")return;Qe(),$="hover",ge=performance.now(),xe=-1,ve=-1;for(let C=0;C<5;C++)Ze[C]=!1;De(1),D&&(D.textContent=e),I.classList.remove("hidden","locking"),I.classList.add("hover"),M.classList.remove("dissolving","gone"),M.style.opacity="",M.style.filter="",V.classList.remove("show"),O(A,1600),p.dropHover();let[n,m]=He(),U=s().sfx;Be("\u30B4\u30B4\u30B4\u30C3!",{x:n-108,y:m-94,palette:U,size:28,tilt:-11,tremble:1.8,zIndex:20}),Z.textContent="01 PENTAGON GLYPHS IGNITED \u2014 Release inside the dropbox to connect the purple lasers!",y("Pentagon glyphs awakened around dropbox")}function Xe(e="build-v2.zip",n="4.2 MB",m=1650){Qe(),$="lock",Le=-1,Ce=!1,xe=performance.now(),ve=-1,De(2),S&&S.classList.remove("show"),D&&(D.textContent=e),X&&(X.textContent=e),Q&&(Q.textContent=`\xB7 ${n}`),I.classList.remove("hover","hidden"),I.classList.add("locking"),M.classList.remove("dragging","gone"),M.classList.add("dissolving"),V.classList.remove("show"),O(A,1800),g(u,5,320),p.crackle(1.8);let[U,C]=He(),E=s().sfx;Be("\u9023\u6210!!",{x:U+92,y:C-108,palette:E,size:29,tilt:-9,tremble:2.2,zIndex:20}),Z.textContent="02 PENTAGON LASER SEAL \u2014 Purple laser lines locking & dissolving file into arcane flame!",y("Pentagon lasers connecting and dissolving file"),ot.push(setTimeout(()=>{At(e,n,m)},Oe))}function At(e="build-v2.zip",n="4.2 MB",m=1650){Qe(),$="impact",xe=-1,ge=-1,De(2),X&&(X.textContent=e),Q&&(Q.textContent=`\xB7 ${n}`),I.classList.remove("hover","locking"),I.classList.add("hidden"),M.classList.remove("dragging","dissolving"),M.classList.add("gone"),M.style.opacity="",M.style.filter="",V.classList.remove("show"),ve=performance.now(),O(A,1800),g(u,7,260),p.dropImpact();let[U,C]=He(),E=s().sfx;Be("\u932C\u6210!!",{x:U+104,y:C-114,palette:E,size:34,tilt:-7,tremble:1.8,zIndex:20}),Z.textContent="02 ALCHEMY FORGE \u2014 Lotus spellfire & concentric rune rings transmuting file into an amethyst relic!",y("Alchemy forge transmuting file into amethyst relic"),m>0&&ot.push(setTimeout(()=>ut(),m))}function ut(){Qe(),$="verified",xe=-1,ge=-1,De(3),S&&S.classList.remove("show"),I.classList.add("hidden"),I.classList.remove("hover","locking"),M.classList.remove("dragging","dissolving"),M.classList.add("gone"),M.style.opacity="",M.style.filter="",V.classList.add("show"),O(A,1100),p.dropVerify();let[e,n]=He(),m=s();fe.ring(e,n,{r0:26,r1:122,dur:420,color:m.hex.ring,outerColor:m.hex.ringOut,width:4.5,aspect:.72}),Be("\u5B8C\u4E86!!",{x:e+104,y:n+72,palette:m.sfx,size:30,tilt:-7,tremble:1,zIndex:20}),Z.textContent="03 VERIFIED RELIC \u2014 Sealed with amethyst pentagon crest & rotating hairline rune rings. Click pill to re-arm.",y("File transmuted and verified")}function Fe(){ro(),$="rest",ke=0,ge=-1,xe=-1,ve=-1,Re=0,Ce=!1,Le=-1;for(let e=0;e<5;e++)Ne[e]=0,Ze[e]=!1;K={x:ie.x,y:ie.y,rot:ie.rot,sc:1},Je={x:ie.x,y:ie.y,rot:ie.rot},Me(),Be(null),De(0),S&&(S.classList.remove("show"),S.style.setProperty("--cx",`${(ie.x+12).toFixed(1)}px`),S.style.setProperty("--cy",`${(ie.y+18).toFixed(1)}px`)),I.classList.remove("hover","locking","hidden"),M.classList.remove("dragging","dissolving","gone"),M.style.opacity="",M.style.filter="",V.classList.remove("show"),Z.textContent="Grab build-v2.zip and drag it over the dropbox to ignite the pentagon glyphs, then release to cast!"}function at(){Fe(),$e.push(setTimeout(()=>{S&&S.classList.add("show"),M.classList.add("dragging"),Le=performance.now()},250)),$e.push(setTimeout(()=>{et("build-v2.zip")},500)),$e.push(setTimeout(()=>{Xe("build-v2.zip","4.2 MB",1670)},1850))}function Rt(e,n){return Math.abs(e)<136&&Math.abs(n)<96}M.addEventListener("pointerdown",e=>{if($==="lock"||$==="impact"||$==="verified")return;e.preventDefault(),We(),Le=-1,S&&S.classList.remove("show"),Ce=!0,M.classList.add("dragging");try{M.setPointerCapture(e.pointerId)}catch{}let m=q.getBoundingClientRect().width/(q.offsetWidth||260);_e={x:e.clientX,y:e.clientY,fx:K.x,fy:K.y,scale:m||1}}),M.addEventListener("pointermove",e=>{if(!Ce)return;let n=_e.scale||1,m=_e.fx+(e.clientX-_e.x)/n,U=_e.fy+(e.clientY-_e.y)/n,C=m-K.x;if(K.x=Math.max(-240,Math.min(240,m)),K.y=Math.max(-190,Math.min(180,U)),K.rot=Math.max(-20,Math.min(20,C*1.4)),K.sc=1.06,Me(),Rt(K.x,K.y))$!=="hover"&&et("build-v2.zip");else if($==="hover"){$="rest",ge=-1,De(0),Be(null),I.classList.remove("hover");for(let E=0;E<5;E++)Ze[E]=!1;Z.textContent="Drag build-v2.zip back over the dropbox to light up the pentagon glyphs!"}});let Ct=e=>{if(Ce){Ce=!1,M.classList.remove("dragging");try{M.releasePointerCapture(e.pointerId)}catch{}Rt(K.x,K.y)?Xe("build-v2.zip","4.2 MB",1650):($="rest",ge=-1,De(0),Be(null),I.classList.remove("hover"),Je={x:ie.x,y:ie.y,rot:ie.rot})}};M.addEventListener("pointerup",Ct),M.addEventListener("pointercancel",Ct),I.addEventListener("dragenter",e=>{e.preventDefault(),We(),$==="rest"&&(K={x:0,y:-6,rot:5,sc:1.03},Me(),et("upload.zip"))}),I.addEventListener("dragover",e=>{e.preventDefault()}),I.addEventListener("dragleave",e=>{!I.contains(e.relatedTarget)&&$==="hover"&&Fe()}),I.addEventListener("drop",e=>{e.preventDefault(),We(),Mt(e.dataTransfer?.files)});let Ie=Object.assign(a.createElement("input"),{type:"file",hidden:!0,tabIndex:-1});N.append(Ie);let so=()=>{Ie.multiple=t.host.hasAttribute("multiple"),Ie.accept=t.host.getAttribute("accept")||""};Ie.addEventListener("change",()=>{Mt(Ie.files),Ie.value=""});function Mt(e){let n=e?.[0],m=n?n.name:"build-v2.zip",U=n?`${Math.max(.1,n.size/1e6).toFixed(1)} MB`:"4.2 MB";Xe(m,U,1650),e?.length&&(t.host.files=e,t.host.dispatchEvent(new CustomEvent("aura-files",{detail:e,bubbles:!0,composed:!0})))}I.addEventListener("click",()=>{if(We(),!t.host.hasAttribute("demo")){$==="rest"&&(so(),Ie.click());return}$==="rest"?at():$==="hover"&&Xe("build-v2.zip","4.2 MB",1650)}),I.addEventListener("keydown",e=>{(e.key==="Enter"||e.key===" ")&&(e.preventDefault(),I.click())}),M.addEventListener("keydown",e=>{(e.key==="Enter"||e.key===" ")&&(e.preventDefault(),at())}),V.addEventListener("click",Fe),N.querySelectorAll(".drop-chips .chip[data-dz]").forEach(e=>{e.addEventListener("click",()=>{let n=e.dataset.dz;We(),n==="demo"?at():n==="hover"?(K={x:0,y:-6,rot:5,sc:1.03},Me(),et("build-v2.zip")):n==="lock"||n==="impact"?Xe("build-v2.zip","4.2 MB",1650):n==="verified"?(Fe(),ut()):n==="reset"&&Fe()})}),Fe(),i.dropzone={demo:at,hover:et,lock:Xe,impact:At,verify:ut,reset:Fe}})()}bridge({root:t}){this.getAttribute("label")&&(t.querySelector(".dz-lbl").textContent=this.getAttribute("label"),t.querySelector(".drop-zone").setAttribute("aria-label",this.getAttribute("label"))),this.files=null}};Xt("aura-dropzone",Et);export{Et as AuraDropzone};
