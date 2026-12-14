import { paintBackdrop } from "./glass-backdrop";

/**
 * Liquid Glass for the bottom dock (and only the dock): a WebGL2 lens that refracts a live snapshot of the page behind it.
 *  - Shape: rounded-rectangle signed-distance field with a convex squircle bezel, so the rim bends light and the middle is a flat, gently magnifying plate.
 *  - Optics: Snell's law (glass index 1.5) on the bezel normal moves where each pixel samples the backdrop; the plate magnifies a few percent.
 *  - Colour: none is added. The backdrop is mixed toward neutral smoke, capped to a smoky luminance (white labels stay readable), and lit with
 *    white/silver (R = G = B) reflections from two edge lights plus a Fresnel rim. There is no dispersion and no tint, so a grey backdrop stays grey.
 * Rendering is event driven (scroll, resize, theme, content changes): nothing runs while the page is still.
 */
const VERT = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uBackdrop;
uniform vec2 uSize;      // dock size, CSS px
uniform float uRadius;   // corner radius, CSS px
uniform float uPad;      // backdrop padding around the dock, CSS px
uniform float uDpr;

const float BEZEL = 15.0;   // width of the curved lens edge, CSS px
const float THICK = 22.0;   // glass thickness at the plateau, CSS px
const float IOR = 1.5;
const float MAG = 1.08;     // subtle magnification of the flat middle
const float SMOKE = 0.30;   // how far the backdrop is mixed toward neutral smoke
const float CAP = 0.38;     // smoky ceiling for luminance (keeps white labels >= 4.5:1)

// Signed distance to a rounded box (negative inside) and its outward gradient g.
float sdBox(vec2 p, vec2 b, float r, out vec2 g) {
  vec2 q = abs(p) - (b - r);
  vec2 s = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
  if (q.x > 0.0 || q.y > 0.0) {
    vec2 m = max(q, 0.0); float l = length(m);
    g = l > 1e-4 ? s * m / l : (q.x > q.y ? vec2(s.x, 0.0) : vec2(0.0, s.y));
    return l - r;
  }
  g = q.x > q.y ? vec2(s.x, 0.0) : vec2(0.0, s.y);
  return max(q.x, q.y) - r;
}

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uSize;       // CSS px from the top-left corner
  vec2 p = px - 0.5 * uSize;                          // from the centre
  vec2 g; float d = sdBox(p, 0.5 * uSize, uRadius, g);
  float cover = clamp(0.5 - d * uDpr, 0.0, 1.0);      // anti-aliased silhouette
  if (cover <= 0.0) { outColor = vec4(0.0); return; }

  float t = clamp(-d / BEZEL, 0.0, 1.0);              // 0 on the rim, 1 on the plateau
  float u = 1.0 - t;
  float h = pow(1.0 - pow(u, 4.0), 0.25);             // convex squircle height profile
  float dh = pow(u, 3.0) * pow(max(1.0 - pow(u, 4.0), 1e-3), -0.75);
  float slope = min(dh * THICK / BEZEL, 5.0);
  vec3 n = normalize(vec3(g * slope, 1.0));           // surface normal: tilts outward on the bezel

  vec3 R = refract(vec3(0.0, 0.0, -1.0), n, 1.0 / IOR);
  vec2 lateral = R.xy / max(-R.z, 0.25) * (THICK * h + 4.0);
  float ll = length(lateral); if (ll > 28.0) lateral *= 28.0 / ll;
  vec2 src = p / MAG + lateral;                       // magnified plate + bent rim
  vec2 uv = (src + 0.5 * uSize + uPad) / (uSize + 2.0 * uPad);
  vec3 c = texture(uBackdrop, uv).rgb;

  // smoky glass: neutral smoke, luminance ceiling, a little depth shading toward the rim
  c = mix(c, vec3(0.07), SMOKE);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= min(1.0, CAP / max(lum, 1e-4));
  c *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.7, t));

  // reflections: white and silver only
  vec2 L = normalize(vec2(-0.55, -0.83));
  float f1 = max(dot(g, L), 0.0), f2 = max(dot(g, -L), 0.0);
  float rim = 1.0 - smoothstep(0.0, 0.16, t), band = 1.0 - smoothstep(0.0, 0.55, t);
  vec3 spec = vec3(1.00) * pow(f1, 2.5) * (0.85 * rim + 0.22 * band)
            + vec3(0.80) * pow(f2, 2.5) * (0.35 * rim + 0.10 * band);
  float fres = pow(1.0 - n.z, 1.5) * 0.25;
  float gloss = (1.0 - smoothstep(0.0, 0.5, px.y / uSize.y)) * smoothstep(0.0, 0.3, t) * 0.05;
  vec3 col = clamp(c + (spec + vec3(0.88) * fres + vec3(gloss)) * 0.9, 0.0, 1.0);
  outColor = vec4(col * cover, cover);               // premultiplied
}`;

export type Glass = { destroy(): void };
const PAD = 28;                 // CSS px of page captured around the dock so rim refraction has something to sample
const MIN_GAP_MS = 32;          // redraw at most ~30 times a second while scrolling

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type); if (!s) return null;
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn("[liquid-glass] shader:", gl.getShaderInfoLog(s)); gl.deleteShader(s); return null; }
  return s;
}

/** Starts the glass inside `host` (the dock element), drawing on `canvas`. Returns null when WebGL2 is unavailable: the caller keeps its CSS fallback. */
export function startLiquidGlass(host: HTMLElement, canvas: HTMLCanvasElement): Glass | null {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERT), fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return null;
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn("[liquid-glass] link:", gl.getProgramInfoLog(prog)); return null; }
  gl.useProgram(prog);

  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "aPos"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const uSize = U("uSize"), uRadius = U("uRadius"), uPad = U("uPad"), uDpr = U("uDpr");
  gl.uniform1i(U("uBackdrop"), 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const back = document.createElement("canvas"), bctx = back.getContext("2d");
  if (!bctx) return null;

  let raf = 0, timer = 0, last = 0, dead = false;

  function draw() {
    if (dead) return;
    const rect = host.getBoundingClientRect(); if (rect.width < 2 || rect.height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(rect.width * dpr), ch = Math.round(rect.height * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    gl!.viewport(0, 0, cw, ch);

    const region = { left: rect.left - PAD, top: rect.top - PAD, width: rect.width + 2 * PAD, height: rect.height + 2 * PAD };
    const bw = Math.max(2, Math.round(region.width * dpr)), bh = Math.max(2, Math.round(region.height * dpr));
    if (back.width !== bw || back.height !== bh) { back.width = bw; back.height = bh; }
    try { paintBackdrop(bctx!, region, dpr, host); } catch (e) { console.warn("[liquid-glass] snapshot:", e); }
    try { gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, back); }
    catch { /* a tainted canvas cannot be uploaded: keep the previous frame */ return; }

    gl!.uniform2f(uSize, rect.width, rect.height);
    gl!.uniform1f(uRadius, Math.min(parseFloat(getComputedStyle(host).borderTopLeftRadius) || 28, rect.height / 2));
    gl!.uniform1f(uPad, PAD); gl!.uniform1f(uDpr, dpr);
    gl!.clearColor(0, 0, 0, 0); gl!.clear(gl!.COLOR_BUFFER_BIT);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    last = performance.now();
  }
  /** Coalesces requests into one frame, at most every MIN_GAP_MS. */
  function request() {
    if (dead || raf || timer) return;
    const wait = Math.max(0, MIN_GAP_MS - (performance.now() - last));
    const run = () => { timer = 0; raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
    if (wait > 0) timer = window.setTimeout(run, wait); else run();
  }
  const sync = () => { cancelAnimationFrame(raf); clearTimeout(timer); raf = 0; timer = 0; draw(); };   // for tests and theme changes: draw now
  let mutationTimer = 0;
  const onMutation = () => { if (mutationTimer) return; mutationTimer = window.setTimeout(() => { mutationTimer = 0; request(); }, 250); };
  const onTheme = () => window.setTimeout(request, 60);   // CSS variables settle a moment after the event

  const mo = new MutationObserver((records) => { if (records.some((r) => !host.contains(r.target))) onMutation(); });
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "src"], characterData: true });
  const ro = new ResizeObserver(request); ro.observe(host);
  const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
  const lost = (e: Event) => { e.preventDefault(); host.dataset.glass = "css"; };
  window.addEventListener("scroll", request, { passive: true, capture: true });
  window.addEventListener("resize", request); window.addEventListener("orientationchange", request);
  window.addEventListener("load", request, { capture: true });   // images finishing anywhere on the page
  window.addEventListener("m2m:theme", onTheme); window.addEventListener("m2m:accent", onTheme); window.addEventListener("m2m:glass-refresh", sync);
  document.addEventListener("visibilitychange", request); mq?.addEventListener?.("change", onTheme);
  document.fonts?.addEventListener?.("loadingdone", request); document.fonts?.ready.then(request);
  canvas.addEventListener("webglcontextlost", lost);
  request();

  return {
    destroy() {
      dead = true; cancelAnimationFrame(raf); clearTimeout(timer); clearTimeout(mutationTimer);
      mo.disconnect(); ro.disconnect();
      window.removeEventListener("scroll", request, { capture: true }); window.removeEventListener("resize", request); window.removeEventListener("orientationchange", request);
      window.removeEventListener("load", request, { capture: true });
      window.removeEventListener("m2m:theme", onTheme); window.removeEventListener("m2m:accent", onTheme); window.removeEventListener("m2m:glass-refresh", sync);
      document.removeEventListener("visibilitychange", request); mq?.removeEventListener?.("change", onTheme);
      document.fonts?.removeEventListener?.("loadingdone", request); canvas.removeEventListener("webglcontextlost", lost);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
