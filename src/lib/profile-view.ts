import { cdnUrl } from "./cdn";

export const formatCount = (n: unknown): string => {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  if (v < 1000) return String(v);
  if (v < 1_000_000) return `${(v / 1000).toFixed(v < 10_000 ? 1 : 0).replace(/\.0$/, "")}K`;
  return `${(v / 1_000_000).toFixed(v < 10_000_000 ? 1 : 0).replace(/\.0$/, "")}M`;
};

/** Profile images are stored as keys (avatars/…, banners/…); absolute https URLs from older rows pass through. */
export const profileImageUrl = (v: string | null | undefined): string | null => {
  if (!v) return null;
  if (/^https:\/\//.test(v)) return v;
  if (/^(avatars|banners)\//.test(v)) return cdnUrl(v);
  return null;
};

export const joinedLabel = (iso: string | null | undefined): string => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";
};

export const PROFILE_TABS = ["overview", "comics", "activity", "lists", "favourites", "about"] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];
export const parseTab = (v: unknown, isCreator: boolean): ProfileTab => {
  const t = PROFILE_TABS.find((x) => x === v) ?? "overview";
  return t === "comics" && !isCreator ? "overview" : t;
};

export const initials = (name: string): string => (name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("") || "?").toUpperCase();
