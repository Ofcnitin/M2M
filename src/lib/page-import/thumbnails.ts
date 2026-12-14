/** Small preview of an image blob (browser only). The full image is dropped as soon as the thumbnail exists. */
export async function makeThumbnail(blob: Blob, width = 160): Promise<string> {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(blob, { resizeWidth: width, resizeQuality: "low" }); }
  catch { try { bmp = await createImageBitmap(blob); } catch { throw new Error("This file is not a readable image."); } }
  try {
    const scale = Math.min(1, width / bmp.width);
    const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(bmp.width * scale)); canvas.height = Math.max(1, Math.round(bmp.height * scale));
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.7));
    canvas.width = 0; canvas.height = 0;
    if (!out) throw new Error("Preview failed.");
    return URL.createObjectURL(out);
  } finally { bmp.close(); }
}
