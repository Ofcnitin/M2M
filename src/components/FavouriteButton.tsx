"use client";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { notifyM2M } from "@/components/SakugaControls";

/** Adds/removes a series from the caller's favourites (RLS: own rows only; capped at 100 in the database). */
export function FavouriteButton({ seriesId }: { seriesId: string }) {
  const [uid, setUid] = useState<string | null>(null);
  const [fav, setFav] = useState(false);
  const busy = useRef(false);
  useEffect(() => { (async () => {
    const sb = supabaseBrowser();
    const { data: { user } } = await sb.auth.getUser(); if (!user) return; setUid(user.id);
    const { data } = await sb.from("favourite_series").select("series_id").eq("series_id", seriesId).maybeSingle(); setFav(!!data);
  })(); }, [seriesId]);
  if (!uid) return null;
  async function toggle() {
    if (busy.current || !uid) return;
    busy.current = true;
    const sb = supabaseBrowser();
    const r = fav ? await sb.from("favourite_series").delete().eq("series_id", seriesId).eq("user_id", uid)
                  : await sb.from("favourite_series").insert({ user_id: uid, series_id: seriesId });
    busy.current = false;
    if (r.error) { notifyM2M(r.error.code === "54000" ? "You have reached the favourites limit" : "Could not update favourites"); return; }
    setFav(!fav);
    notifyM2M(fav ? "Removed from favourites" : "Added to favourites");
  }
  return <button type="button" className="btn" aria-pressed={fav} onClick={toggle}>{fav ? "♥ Favourited" : "♡ Favourite"}</button>;
}
