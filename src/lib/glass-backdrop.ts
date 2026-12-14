/**
 * Backdrop for the Liquid Glass dock. A browser cannot hand a page's live pixels to WebGL, so this paints a simplified copy of the
 * region behind the dock into a 2D canvas: page colour, element backgrounds and borders, images and the actual text characters.
 * liquid-glass.ts uploads that canvas as a texture and refracts it. Not painted: gradients, shadows, SVG, canvas, video and iframes.
 */
export type Region = { left: number; top: number; width: number; height: number };

const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "HEAD", "META", "LINK", "TEMPLATE", "CANVAS", "VIDEO", "IFRAME", "SVG", "PATH"]);
const GRID_X = 24, GRID_Y = 8;          // sample points used to find what lies behind the region
const MAX_CHARS_PER_NODE = 1500;

const isClear = (c: string) => !c || c === "transparent" || /^rgba\([^)]*,\s*0(\.0+)?\)$/.test(c) || /\/\s*0(\.0+)?%?\)$/.test(c);

/** The colour the page itself is painted with (body, else html, else the light theme background). */
function pageColour(): string {
  const body = getComputedStyle(document.body).backgroundColor, html = getComputedStyle(document.documentElement).backgroundColor;
  return !isClear(body) ? body : !isClear(html) ? html : "#e8eef6";
}

function radius(v: string, w: number, h: number): number {
  const n = parseFloat(v); if (!Number.isFinite(n)) return 0;
  const px = v.trim().endsWith("%") ? (n / 100) * Math.min(w, h) : n;
  return Math.max(0, Math.min(px, Math.min(w, h) / 2));
}

function path(ctx: CanvasRenderingContext2D, r: DOMRect, cs: CSSStyleDeclaration) {
  const tl = radius(cs.borderTopLeftRadius, r.width, r.height), tr = radius(cs.borderTopRightRadius, r.width, r.height);
  const br = radius(cs.borderBottomRightRadius, r.width, r.height), bl = radius(cs.borderBottomLeftRadius, r.width, r.height);
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(r.left, r.top, r.width, r.height, [tl, tr, br, bl]); else ctx.rect(r.left, r.top, r.width, r.height);
}

/** Cross-origin pixels would taint the canvas and make the WebGL upload throw, so only same-origin, data: and CORS-enabled images are drawn. */
function drawable(img: HTMLImageElement): boolean {
  if (!img.complete || !img.naturalWidth) return false;
  try {
    const u = new URL(img.currentSrc || img.src, location.href);
    return u.origin === location.origin || u.protocol === "data:" || u.protocol === "blob:" || img.crossOrigin !== null;
  } catch { return false; }
}

function paintImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, r: DOMRect, cs: CSSStyleDeclaration) {
  ctx.save(); path(ctx, r, cs); ctx.clip();
  if (!drawable(img)) { ctx.fillStyle = "rgba(128,128,128,0.55)"; ctx.fillRect(r.left, r.top, r.width, r.height); ctx.restore(); return; }
  const nw = img.naturalWidth, nh = img.naturalHeight, fit = cs.objectFit;
  let sx = 0, sy = 0, sw = nw, sh = nh, dx = r.left, dy = r.top, dw = r.width, dh = r.height;
  if (fit === "cover") {
    const k = Math.max(r.width / nw, r.height / nh); sw = r.width / k; sh = r.height / k; sx = (nw - sw) / 2; sy = (nh - sh) / 2;
  } else if (fit === "contain" || fit === "scale-down") {
    const k = Math.min(r.width / nw, r.height / nh); dw = nw * k; dh = nh * k; dx = r.left + (r.width - dw) / 2; dy = r.top + (r.height - dh) / 2;
  }
  try { ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh); } catch { /* undecodable: leave the background */ }
  ctx.restore();
}

function paintText(ctx: CanvasRenderingContext2D, node: Text, cs: CSSStyleDeclaration, region: Region) {
  const text = node.data; if (!text.trim()) return;
  const range = document.createRange(); range.selectNodeContents(node);
  const b = range.getBoundingClientRect();
  if (b.right < region.left || b.left > region.left + region.width || b.bottom < region.top || b.top > region.top + region.height) return;
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; ctx.fillStyle = cs.color; ctx.textBaseline = "middle";
  const upper = cs.textTransform === "uppercase", lower = cs.textTransform === "lowercase";
  const n = Math.min(text.length, MAX_CHARS_PER_NODE);
  for (let i = 0; i < n; i++) {
    const ch = text[i]; if (ch === " " || ch === "\n" || ch === "\t") continue;
    range.setStart(node, i); range.setEnd(node, i + 1);
    const r = range.getClientRects()[0]; if (!r) continue;
    if (r.right < region.left || r.left > region.left + region.width || r.bottom < region.top || r.top > region.top + region.height) continue;
    ctx.fillText(upper ? ch.toUpperCase() : lower ? ch.toLowerCase() : ch, r.left, r.top + r.height / 2);
  }
  range.detach?.();
}

function paintElement(ctx: CanvasRenderingContext2D, el: Element, region: Region) {
  const cs = getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden") return;
  const opacity = parseFloat(cs.opacity); if (opacity === 0) return;
  const r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return;
  if (r.right < region.left || r.left > region.left + region.width || r.bottom < region.top || r.top > region.top + region.height) return;
  ctx.save(); ctx.globalAlpha = Number.isFinite(opacity) ? opacity : 1;
  if (!isClear(cs.backgroundColor)) { path(ctx, r, cs); ctx.fillStyle = cs.backgroundColor; ctx.fill(); }
  const bw = parseFloat(cs.borderTopWidth);
  if (bw > 0 && cs.borderTopStyle !== "none" && !isClear(cs.borderTopColor)) { path(ctx, r, cs); ctx.lineWidth = bw; ctx.strokeStyle = cs.borderTopColor; ctx.stroke(); }
  if (el instanceof HTMLImageElement) paintImage(ctx, el, r, cs);
  for (const child of Array.from(el.childNodes)) if (child.nodeType === Node.TEXT_NODE) paintText(ctx, child as Text, cs, region);
  ctx.restore();
}

/**
 * Every element that can show inside the region, in document order (an approximation of paint order):
 *  1. what is on top at a grid of points (finds positioned and overflowing content), and
 *  2. every element whose box overlaps the region, found by walking down from <body> and pruning subtrees that lie outside it,
 *     so thin elements (small text spans, hairlines) that fall between grid points are not lost.
 */
const MAX_WALK = 4000;
function collect(region: Region, ignore: Element): Element[] {
  const found = new Set<Element>();
  const skip = (el: Element) => SKIP.has(el.tagName.toUpperCase()) || el === ignore;
  for (let i = 0; i < GRID_X; i++) for (let j = 0; j < GRID_Y; j++) {
    const x = region.left + ((i + 0.5) * region.width) / GRID_X, y = region.top + ((j + 0.5) * region.height) / GRID_Y;
    for (const el of document.elementsFromPoint(x, y)) if (!skip(el) && !ignore.contains(el)) found.add(el);
  }
  let visited = 0;
  const walk = (el: Element) => {
    if (skip(el) || ++visited > MAX_WALK) return;
    const r = el.getBoundingClientRect();
    if (r.right < region.left || r.left > region.left + region.width || r.bottom < region.top || r.top > region.top + region.height) return;
    found.add(el);
    for (const child of Array.from(el.children)) walk(child);
  };
  walk(document.body);
  return Array.from(found).sort((a, b) => (a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

/** Paints `region` (viewport CSS pixels) into `ctx`, whose backing store is `scale` device pixels per CSS pixel. `ignore` (the dock) is left out. */
export function paintBackdrop(ctx: CanvasRenderingContext2D, region: Region, scale: number, ignore: Element): void {
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, -region.left * scale, -region.top * scale);
  ctx.beginPath(); ctx.rect(region.left, region.top, region.width, region.height); ctx.clip();
  ctx.fillStyle = pageColour(); ctx.fillRect(region.left, region.top, region.width, region.height);
  for (const el of collect(region, ignore)) paintElement(ctx, el, region);
  ctx.restore();
}
