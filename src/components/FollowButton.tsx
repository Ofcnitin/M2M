"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { SakugaButton, notifyM2M } from "@/components/SakugaControls";

/** Follow/unfollow through follow_user()/unfollow_user(): idempotent, rate limited and counter-safe in the database. */
export function FollowButton({ creatorId, initialFollowing }: { creatorId: string; initialFollowing?: boolean }) {
  const router = useRouter();
  const [uid, setUid] = useState<string | null>(null);
  const [following, setFollowing] = useState(!!initialFollowing);
  const busy = useRef(false);
  useEffect(() => { (async () => {
    const sb = supabaseBrowser();
    const { data: { user } } = await sb.auth.getUser(); if (!user) return; setUid(user.id);
    if (initialFollowing === undefined) { const { data } = await sb.from("follows").select("creator_id").eq("creator_id", creatorId).maybeSingle(); setFollowing(!!data); }
  })(); }, [creatorId, initialFollowing]);
  if (uid === creatorId) return null;
  async function toggle() {
    if (!uid) { router.push(`/login?next=${encodeURIComponent(location.pathname)}`); return false; }
    if (busy.current) return false;            // duplicate-action guard
    busy.current = true;
    try {
      const sb = supabaseBrowser();
      const { error } = await sb.rpc(following ? "unfollow_user" : "follow_user", { p_target: creatorId });
      if (error) { notifyM2M(error.code === "54000" ? "You are following too quickly. Try again later." : "Could not update your follow"); return false; }
      setFollowing(!following);
      notifyM2M(following ? "You unfollowed this account" : "You are now following this account");
      router.refresh();
      return true;
    } finally { busy.current = false; }
  }
  return <SakugaButton onClick={toggle} variant="secondary">{following ? "Following" : "Follow"}</SakugaButton>;
}
