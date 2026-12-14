import { KB, type KbEntry } from "./kb";
import { norm, tokens } from "./text";

/** Layer 3 — knowledge-base retrieval. Keyword phrase hits weigh most, then token overlap with title/text. */
export type Hit = { entry: KbEntry; score: number };
const INDEX = KB.map((e) => ({ e, title: new Set(tokens(e.title)), body: new Set(tokens(e.text)), kw: new Set(e.keywords.flatMap((k) => tokens(k))) }));
export const MIN_SCORE = 3;

export function retrieve(query: string, limit = 3): Hit[] {
  const n = ` ${norm(query)} `; const q = new Set(tokens(query));
  const hits: Hit[] = [];
  for (const { e, title, body, kw } of INDEX) {
    let score = 0;
    for (const k of e.keywords) if (n.includes(` ${norm(k)} `) || (norm(k).length > 4 && n.includes(norm(k)))) score += 3;
    for (const t of q) { if (kw.has(t)) score += 1; if (title.has(t)) score += 1; else if (body.has(t)) score += 0.25; }
    if (score >= MIN_SCORE) hits.push({ entry: e, score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
