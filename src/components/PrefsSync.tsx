"use client";
import { useEffect } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { PREFS_DIRTY_KEY, PREFS_OWNER_KEY, PREFS_TS_KEY } from "@/lib/prefs-events";
import { DEFAULT_PREFS, applyPrefs, collectLocal, decideSync, samePrefs, sanitizePrefs, type Row } from "@/lib/prefs-sync";

const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } };
const del = (k: string) => { try { localStorage.removeItem(k); } catch { /* storage blocked */ } };

/**
 * Keeps theme, reduce-motion, contrast, accent colour, app-name style and reader layout in step across a signed-in user's devices (table user_preferences, RLS: own row).
 * A local change that has not reached the server yet (PREFS_DIRTY_KEY) wins; otherwise the server row is applied. No device/server clock comparison.
 * Values held for a different account on a shared device are never pushed into the new account. Signed-out visitors stay device-local.
 */
export function PrefsSync() {
  useEffect(() => {
    const sb = supabaseBrowser(); let uid: string | null = null, timer: ReturnType<typeof setTimeout> | null = null, busy = false, again = false, dead = false, retryAt = 0;

    async function sync() {
      if (!uid || dead) return;
      if (busy) { again = true; return; }                 // a change arrived mid-flight: run once more afterwards instead of dropping it
      if (Date.now() < retryAt) return;                   // back off after a failure (offline, table missing, RLS) instead of retrying on every focus
      busy = true; const me = uid;
      try {
        const { data: row, error: readError } = await sb.from("user_preferences").select("theme,motion,contrast,accent,brand_font,reader,updated_at").eq("user_id", me).maybeSingle();
        if (readError) throw readError;
        const owner = get(PREFS_OWNER_KEY), foreign = !!owner && owner !== me;
        const remote = row ? sanitizePrefs(row as Row) : null, remoteTs = row?.updated_at ? Date.parse(row.updated_at) : 0, local = collectLocal(localStorage);
        const act = decideSync({ localTs: Number(get(PREFS_TS_KEY)) || 0, remoteTs, hasRemote: !!row, local, remote, dirty: get(PREFS_DIRTY_KEY) !== null, foreign });
        const notify = (p: typeof DEFAULT_PREFS) => { window.dispatchEvent(new CustomEvent("m2m:theme", { detail: p.theme })); window.dispatchEvent(new CustomEvent("m2m:motion", { detail: p.motion })); window.dispatchEvent(new Event("m2m:accent")); window.dispatchEvent(new Event("m2m:brandfont")); };
        if (act === "pull" && remote) {
          applyPrefs(remote, localStorage, document, remoteTs); del(PREFS_DIRTY_KEY); put(PREFS_OWNER_KEY, me); notify(remote);
        } else if (act === "reset") {
          applyPrefs(DEFAULT_PREFS, localStorage, document, 0); del(PREFS_DIRTY_KEY); put(PREFS_OWNER_KEY, me); notify(DEFAULT_PREFS);   // new account on a device that held someone else's choices
        } else if (act === "push") {
          const stamp = get(PREFS_DIRTY_KEY);
          const { data: saved, error } = await sb.from("user_preferences").upsert({ user_id: me, theme: local.theme, motion: local.motion, contrast: local.contrast, accent: local.accent, brand_font: local.brandFont, reader: local.reader }).select("updated_at").single();
          if (error) throw error;
          put(PREFS_OWNER_KEY, me);
          if (get(PREFS_DIRTY_KEY) === stamp) { del(PREFS_DIRTY_KEY); if (saved?.updated_at) put(PREFS_TS_KEY, String(Date.parse(saved.updated_at))); }
          else again = true;                                // changed again while saving: push the newer values too
        } else if (row && remote && samePrefs(local, remote)) { del(PREFS_DIRTY_KEY); put(PREFS_OWNER_KEY, me); }   // already identical: nothing is pending
      } catch { retryAt = Date.now() + 60_000; /* offline or blocked: tried again on a later change or focus */ } finally { busy = false; if (again && !dead) { again = false; later(); } }
    }
    const later = () => { if (timer) clearTimeout(timer); timer = setTimeout(sync, 1000); };
    const onChanged = () => { if (uid) put(PREFS_OWNER_KEY, uid); else del(PREFS_OWNER_KEY); later(); };

    sb.auth.getUser().then(({ data }) => { uid = data.user?.id ?? null; void sync(); }).catch(() => { /* offline: stays device-local */ });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => { uid = s?.user?.id ?? null; if (uid) later(); });
    window.addEventListener("m2m:prefs-changed", onChanged); window.addEventListener("focus", later);
    return () => { dead = true; if (timer) clearTimeout(timer); sub.subscription.unsubscribe(); window.removeEventListener("m2m:prefs-changed", onChanged); window.removeEventListener("focus", later); };
  }, []);
  return null;
}
