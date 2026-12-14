/** Tiny dependency-free text helpers shared by the guard, retrieval and redaction layers. */
export const STOP = new Set("a an the and or but if then so of to in on at for from with by about is are was were be been am do does did can could should would will my me i you your it its this that these those there here what how why when where which who please help need want like just really very get got have has had not no yes".split(" "));
export const norm = (s: string): string => s.normalize("NFKC").toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9+'\s/_-]/g, " ").replace(/\s+/g, " ").trim();
export const stem = (w: string): string => w.replace(/'s$/, "").replace(/(ing|ed|es|s)$/, (m, _x, off: number) => (off >= 3 ? "" : m));
export const tokens = (s: string): string[] => norm(s).split(" ").map((w) => w.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "")).filter((w) => w && !STOP.has(w)).map(stem);
