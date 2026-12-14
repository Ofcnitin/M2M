/** Natural ordering: page2 < page10, ch1/2.png < ch1/10.png; case-insensitive; leading zeros ignored, deterministic tie-break. */
const chunks = (s: string) => s.toLowerCase().match(/\d+|\D+/g) ?? [];
const isDigits = (s: string) => s.length > 0 && s.charCodeAt(0) >= 48 && s.charCodeAt(0) <= 57;

export function naturalCompare(a: string, b: string): number {
  const ta = chunks(a), tb = chunks(b);
  for (let i = 0; i < Math.min(ta.length, tb.length); i++) {
    const x = ta[i], y = tb[i];
    if (isDigits(x) && isDigits(y)) {
      const nx = x.replace(/^0+(?=\d)/, ""), ny = y.replace(/^0+(?=\d)/, "");
      if (nx.length !== ny.length) return nx.length < ny.length ? -1 : 1;
      if (nx !== ny) return nx < ny ? -1 : 1;
    } else if (x !== y) return x < y ? -1 : 1;
  }
  if (ta.length !== tb.length) return ta.length < tb.length ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Path-aware: compares folder segments first, so every page of "ch2/" follows "ch1/" in natural order. */
export function comparePaths(a: string, b: string): number {
  const pa = a.split("/"), pb = b.split("/");
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const lastA = i === pa.length - 1, lastB = i === pb.length - 1;
    if (lastA !== lastB) return lastA ? 1 : -1;      // at the same level, sub-folders come before loose files (deterministic, not alphabetical across the two kinds)
    const c = naturalCompare(pa[i], pb[i]);
    if (c) return c;
  }
  return pa.length - pb.length;
}
