/** Shared support-ticket rules (mirrors migration 0033; the database remains the authority). */
export const SUPPORT_CATEGORIES = [
  ["account_login", "Account and login"], ["profile", "Profile problems"], ["reading", "Reading issues"], ["creator_tools", "Creator tools"],
  ["publishing", "Publishing problems"], ["image_uploads", "Image uploads"], ["zip_uploads", "ZIP uploads"], ["pdf_uploads", "PDF uploads"],
  ["payments", "Payments and subscriptions"], ["content_reporting", "Content reporting"], ["technical", "Technical issues"], ["other", "Other enquiries"],
] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number][0];

export const SUPPORT_STATUSES = [["open", "Open"], ["in_progress", "In Progress"], ["waiting_for_user", "Waiting for User"], ["resolved", "Resolved"], ["closed", "Closed"]] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number][0];

export const categoryLabel = (c: string) => SUPPORT_CATEGORIES.find(([k]) => k === c)?.[1] ?? "Other enquiries";
export const statusLabel = (s: string) => SUPPORT_STATUSES.find(([k]) => k === s)?.[1] ?? s;
export const isCategory = (v: unknown): v is SupportCategory => SUPPORT_CATEGORIES.some(([k]) => k === v);
export const isStatus = (v: unknown): v is SupportStatus => SUPPORT_STATUSES.some(([k]) => k === v);

export const SUBJECT_MAX = 120, BODY_MIN = 10, BODY_MAX = 5000, REPLY_MAX = 5000;

export function parseTicketInput(category: unknown, subject: unknown, body: unknown): { ok: true; category: SupportCategory; subject: string; body: string } | { ok: false; error: string } {
  if (!isCategory(category)) return { ok: false, error: "Choose a category." };
  const s = String(subject ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  if (s.length < 3) return { ok: false, error: "Add a short subject (at least 3 characters)." };
  if (s.length > SUBJECT_MAX) return { ok: false, error: `Subject must be ${SUBJECT_MAX} characters or fewer.` };
  const b = String(body ?? "").replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (b.length < BODY_MIN) return { ok: false, error: `Please describe the problem (at least ${BODY_MIN} characters).` };
  if (b.length > BODY_MAX) return { ok: false, error: `Description must be ${BODY_MAX} characters or fewer.` };
  return { ok: true, category, subject: s, body: b };
}

export const SUPPORT_FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf", "text/plain"] as const;
export type SupportFileType = (typeof SUPPORT_FILE_TYPES)[number];
export const SUPPORT_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const SUPPORT_FILES_PER_MESSAGE = 5;
const EXT: Record<SupportFileType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf", "text/plain": "txt" };

/** Private-bucket key (restricted/ prefix => private bucket) bound to one ticket. */
export const supportKey = (ticketId: string, uuid: string, type: SupportFileType) => `restricted/support/${ticketId}/${uuid}.${EXT[type]}`;
export const isSupportKeyFor = (ticketId: string, key: unknown): key is string =>
  typeof key === "string" && new RegExp(`^restricted/support/${ticketId}/[0-9a-f-]{36}\\.(jpg|png|webp|pdf|txt)$`).test(key);

export const safeFileName = (n: unknown): string => String(n ?? "file").replace(/[\u0000-\u001F\u007F\\/"]/g, "_").trim().slice(0, 120) || "file";

/** Magic-byte check of the stored object; never trusts the declared type. */
export function sniffSupportFile(b: Uint8Array): SupportFileType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  if (b.length >= 5 && String.fromCharCode(...b.slice(0, 5)) === "%PDF-") return "application/pdf";
  if (b.length >= 1 && !b.some((x) => x === 0 || (x < 9) || (x > 13 && x < 32 && x !== 27))) return "text/plain";   // no NUL/control bytes
  return null;
}

export function validateSupportFile(declared: SupportFileType, size: number, head: Uint8Array): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: "The uploaded file is empty." };
  if (size > SUPPORT_FILE_MAX_BYTES) return { ok: false, error: "Attachments can be at most 10 MB." };
  const real = sniffSupportFile(head);
  if (!real || real !== declared) return { ok: false, error: "The file contents do not match its type." };
  return { ok: true };
}

export const isImageType = (t: string) => t.startsWith("image/");

/** Maps Postgres errors raised by the support RPCs to short UI messages. */
export function supportErrorMessage(err: { code?: string; message?: string } | null | undefined): string {
  const m = err?.message ?? "";
  if (err?.code === "28000") return "Please sign in to contact support.";
  if (err?.code === "54000") return m.includes("open tickets") ? "You have too many open tickets. Close or resolve one first." : "You are sending requests too quickly. Please wait a while.";
  if (m.includes("ticket is closed")) return "This ticket is closed.";
  if (err?.code === "P0002") return "That ticket could not be found.";
  if (err?.code === "22023") return m || "Please check what you entered.";
  if (err?.code === "42501") return "You do not have permission to do that.";
  return "Something went wrong. Please try again.";
}
