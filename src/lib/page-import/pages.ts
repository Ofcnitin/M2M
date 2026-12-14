/** Pure list operations for the review step (reorder / remove / replace) so they can be tested without a browser. */
export function movePage<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list]; next.splice(to, 0, next.splice(from, 1)[0]); return next;
}
export const removePage = <T,>(list: readonly T[], index: number): T[] => list.filter((_, i) => i !== index);
export const replacePage = <T,>(list: readonly T[], index: number, value: T): T[] => list.map((x, i) => (i === index ? value : x));
export function batches<T>(list: readonly T[], size: number): T[][] { const out: T[][] = []; for (let i = 0; i < list.length; i += Math.max(1, size)) out.push(list.slice(i, i + Math.max(1, size))); return out; }
