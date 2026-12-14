"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PROFILE_IMAGE_MAX_BYTES, PROFILE_IMAGE_TYPES, type ProfileImageKind, type ProfileImageType } from "@/lib/profile-media";
import { validateUsernameSyntax } from "@/lib/username";

type Img = { kind: ProfileImageKind; current: string | null };

/** Two-step upload with progress: sign (server) -> PUT to R2 (XHR for progress) -> commit (server validates content). */
function ImageField({ kind, current }: Img) {
  const router = useRouter();
  const [url, setUrl] = useState<string | null>(current);
  const [pct, setPct] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const label = kind === "avatar" ? "Profile picture" : "Profile banner";

  async function pick(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    if (!PROFILE_IMAGE_TYPES.includes(file.type as ProfileImageType)) return setMsg({ ok: false, text: "Use a JPEG, PNG or WebP image." });
    if (file.size > PROFILE_IMAGE_MAX_BYTES[kind]) return setMsg({ ok: false, text: `Max ${PROFILE_IMAGE_MAX_BYTES[kind] / 1024 / 1024} MB.` });
    try {
      setPct(0);
      const sign = await fetch("/api/profile/image", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, type: file.type, size: file.size }) });
      const s = await sign.json();
      if (!sign.ok) throw new Error(s.error ?? "Could not start the upload.");
      await new Promise<void>((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open("PUT", s.url);
        x.setRequestHeader("Content-Type", file.type);
        x.setRequestHeader("Cache-Control", "public, max-age=31536000, immutable");
        x.upload.onprogress = (e) => e.lengthComputable && setPct(Math.round((e.loaded / e.total) * 100));
        x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error("Upload failed. Please try again.")));
        x.onerror = () => reject(new Error("Network error during upload."));
        x.send(file);
      });
      const commit = await fetch("/api/profile/image/commit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, key: s.key, type: file.type }) });
      const c = await commit.json();
      if (!commit.ok) throw new Error(c.error ?? "Could not save the image.");
      setUrl(URL.createObjectURL(file));
      setMsg({ ok: true, text: `${label} updated.` });
      router.refresh();
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "Upload failed." }); }
    finally { setPct(null); if (input.current) input.current.value = ""; }
  }
  async function remove() {
    setMsg(null);
    const r = await fetch(`/api/profile/image/commit?kind=${kind}`, { method: "DELETE" });
    if (r.ok) { setUrl(null); setMsg({ ok: true, text: `${label} removed.` }); router.refresh(); } else setMsg({ ok: false, text: "Could not remove the image." });
  }
  return (
    <div id={kind} className="neu-in p-4">
      <p className="font-semibold">{label}</p>
      <div className={`mt-3 overflow-hidden bg-wash ${kind === "avatar" ? "h-24 w-24 rounded-full" : "h-28 w-full rounded-2xl"}`}>
        {url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn" disabled={pct !== null} onClick={() => input.current?.click()}>{pct !== null ? `Uploading ${pct}%` : "Choose image"}</button>
        {url && <button type="button" className="btn" disabled={pct !== null} onClick={remove}>Remove</button>}
        <input ref={input} type="file" hidden accept={PROFILE_IMAGE_TYPES.join(",")} aria-label={`Upload ${label.toLowerCase()}`} onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      {pct !== null && <progress className="mt-2 w-full" max={100} value={pct} aria-label="Upload progress" />}
      <p role="status" aria-live="polite" className={`mt-2 text-sm ${msg?.ok === false ? "text-red-500" : "text-mute"}`}>{msg?.text ?? `JPEG, PNG or WebP, up to ${PROFILE_IMAGE_MAX_BYTES[kind] / 1024 / 1024} MB.`}</p>
    </div>
  );
}

export function ProfileImages({ avatar, banner }: { avatar: string | null; banner: string | null }) {
  return <div className="grid gap-4 sm:grid-cols-[auto_1fr]"><ImageField kind="avatar" current={avatar} /><ImageField kind="banner" current={banner} /></div>;
}

/** Live username availability (debounced, server-checked). The database remains the authority on save. */
export function UsernameField({ current }: { current: string }) {
  const [v, setV] = useState(current);
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (v === current) return setState(null);
    const syn = validateUsernameSyntax(v);
    if (!syn.ok) return setState({ ok: false, text: syn.error });
    setState({ ok: false, text: "Checking…" });
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/username/check?u=${encodeURIComponent(syn.username)}`);
        const j = await r.json();
        setState(r.ok ? { ok: j.verdict === "available", text: j.message } : { ok: false, text: j.error ?? "Could not check." });
      } catch { setState({ ok: false, text: "Could not check right now." }); }
    }, 400);
    return () => clearTimeout(t);
  }, [v, current]);
  return (
    <label className="block">
      <span className="font-semibold">Username</span>
      <div className="mt-1 flex items-center gap-1"><span className="text-mute" aria-hidden>@</span>
        <input name="username" value={v} onChange={(e) => setV(e.target.value)} maxLength={31} autoCapitalize="none" autoCorrect="off" spellCheck={false}
          className="neu-in w-full px-3 py-2" aria-describedby="un-status" /></div>
      <span id="un-status" role="status" aria-live="polite" className={`mt-1 block text-sm ${state ? (state.ok ? "text-green-600" : "text-mute") : "text-mute"}`}>
        {state?.text ?? "Lowercase letters, numbers and underscores. You can change it once every 30 days; your old name is held for 90 days."}</span>
    </label>
  );
}
