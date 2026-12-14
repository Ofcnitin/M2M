#!/usr/bin/env node
// Optional PDF import: copies the self-hosted pdf.js build into public/vendor/pdfjs (served same-origin, no CDN).
//   npm install pdfjs-dist@^4.10.38 --save   # updates package.json AND package-lock.json (do this once, commit both)
//   npm run vendor:pdfjs                     # copies pdf.min.mjs + pdf.worker.min.mjs; commit public/vendor/pdfjs
// Without these files the importer reports "PDF import is not installed" and ZIP/image upload keep working.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "pdfjs-dist", "build"), dst = join(root, "public", "vendor", "pdfjs");
const files = ["pdf.min.mjs", "pdf.worker.min.mjs"];
if (!files.every((f) => existsSync(join(src, f)))) { console.error("pdfjs-dist is not installed (or its build files moved). Run: npm install pdfjs-dist@^4.10.38 --save"); process.exit(1); }
mkdirSync(dst, { recursive: true });
for (const f of files) copyFileSync(join(src, f), join(dst, f));
console.log(`Copied ${files.join(", ")} to public/vendor/pdfjs`);
