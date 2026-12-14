/* M2M skin for the vendored Sakuga controls (bundles are not edited).
   Sakuga's shadow CSS hard-codes comic-sized type, padding and an ink-coloured border. This adopts a
   small stylesheet into each control's open shadow root so it matches M2M's native .btn / .neu-in:
   same edge colour (--edge), same width (--edge-w, via --sk-bw in globals.css), same type scale. */
(() => {
  const SKINS = {
    "sakuga-button": `.btn{font-family:Sora,system-ui,sans-serif;font-style:normal;font-weight:600;font-size:14px;line-height:1.25;letter-spacing:0;padding:8px 16px}`,
    // 16px keeps iOS Safari from zooming into the field on focus.
    "sakuga-input": `input{font-family:Sora,system-ui,sans-serif;font-weight:400;font-size:16px;padding:8px 14px;border-color:var(--edge,var(--sk-ink))}`,
  };
  const sheets = {};
  const skin = (el) => {
    const css = SKINS[el.localName];
    const root = el.shadowRoot;
    if (!css || !root || el.__m2mSkin) return;
    try {
      sheets[el.localName] ||= Object.assign(new CSSStyleSheet(), {});
      if (!sheets[el.localName].cssRules.length) sheets[el.localName].replaceSync(css);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheets[el.localName]];
      el.__m2mSkin = true;
    } catch { /* no constructable stylesheets: controls keep Sakuga's own look */ }
  };
  const scan = (node) => {
    if (node.nodeType !== 1) return;
    const tags = Object.keys(SKINS);
    if (tags.includes(node.localName)) skin(node);
    node.querySelectorAll?.(tags.join(",")).forEach(skin);
  };
  const start = () => {
    Object.keys(SKINS).forEach((t) => customElements.whenDefined(t).then(() => scan(document.documentElement)));
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(scan))).observe(document.documentElement, { childList: true, subtree: true });
    scan(document.documentElement);
  };
  start();
})();
