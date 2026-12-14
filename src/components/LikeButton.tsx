"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { SakugaButton, notifyM2M } from "@/components/SakugaControls";

export function LikeButton({ type, id }: { type: "series" | "comment"; id: string }) {
  const router = useRouter();
  const [n, setN] = useState(0);
  const [mine, setMine] = useState(false);
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => { (async () => {
    const sb = supabaseBrowser();
    const { data: { user } } = await sb.auth.getUser(); setUid(user?.id ?? null);
    const { data } = await sb.from("likes").select("user_id").eq("target_type", type).eq("target_id", id);
    setN(data?.length ?? 0); setMine(!!user && !!data?.some((l) => l.user_id === user.id));
  })(); }, [type, id]);
  async function toggle() {
    if (!uid) { router.push(`/login?next=${encodeURIComponent(location.pathname)}`); return false; }
    const sb = supabaseBrowser();
    const result = mine
      ? await sb.from("likes").delete().eq("target_type", type).eq("target_id", id)
      : await sb.from("likes").insert({ user_id: uid, target_type: type, target_id: id });
    if (result.error) { notifyM2M("Could not update your like"); return false; }
    setMine(!mine); setN(n + (mine ? -1 : 1));
    notifyM2M(mine ? "Like removed" : "You liked this");
    return true;
  }
  return <SakugaButton onClick={toggle} variant="secondary">{mine ? "Liked" : "Like"} · {n}</SakugaButton>;
}
