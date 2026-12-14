export type PageMime = "image/jpeg" | "image/png" | "image/webp";
const EXT: Record<PageMime, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const extForMime = (m: PageMime) => EXT[m];
export const imageExtension = (name: string): boolean => /\.(jpe?g|png|webp)$/i.test(name);

/** Magic bytes decide the type; the file extension and any declared type are never trusted. */
export function sniffImage(b: Uint8Array): PageMime | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (b.length >= 12 && String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" && String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP") return "image/webp";
  return null;
}
export const pageFileName = (index: number, mime: PageMime) => `page-${String(index + 1).padStart(3, "0")}.${EXT[mime]}`;
