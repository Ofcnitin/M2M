"use client";
import { useActionState, useState } from "react";
import { acknowledgePolicy, finishEnroll, startEnroll, verifyLogin, type CodeState, type EnrollStart } from "@/app/portal/mfa/actions";

const codeInput = <input name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoComplete="one-time-code" aria-label="6-digit code" className="neu-in w-full px-3 py-2 text-center text-xl tracking-[0.4em]" />;

export function EnrollForm() {
  const [start, setStart] = useState<EnrollStart | null>(null); const [busy, setBusy] = useState(false);
  const [state, action, pending] = useActionState<CodeState, FormData>(finishEnroll, {});
  if (!start?.factorId) return (
    <div className="neu space-y-4 p-6"><p className="text-sm">Two-factor authentication is mandatory for the admin portal. You will need an authenticator app (TOTP).</p>
      {start?.error && <p role="alert" className="text-sm text-red-500">{start.error}</p>}
      <button className="btn w-full font-semibold" disabled={busy} onClick={async () => { setBusy(true); setStart(await startEnroll()); setBusy(false); }}>{busy ? "Preparing…" : "Set up authenticator"}</button></div>);
  return (
    <form action={action} className="neu space-y-4 p-6"><input type="hidden" name="factorId" value={start.factorId} />
      <p className="text-sm">Scan this code with your authenticator app, then enter the 6-digit code it shows.</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={start.qr} alt="Authenticator QR code" className="mx-auto h-44 w-44 rounded-xl bg-white p-2" />
      <p className="break-all text-center text-xs text-mute">Manual key: <code>{start.secret}</code></p>
      {codeInput}{state.error && <p role="alert" className="text-sm text-red-500">{state.error}</p>}
      <button className="btn w-full font-semibold" type="submit" disabled={pending}>{pending ? "Verifying…" : "Verify and continue"}</button></form>);
}

export function VerifyForm() {
  const [state, action, pending] = useActionState<CodeState, FormData>(verifyLogin, {});
  return (
    <form action={action} className="neu space-y-4 p-6"><p className="text-sm">Enter the 6-digit code from your authenticator app.</p>{codeInput}
      {state.error && <p role="alert" className="text-sm text-red-500">{state.error}</p>}
      <button className="btn w-full font-semibold" type="submit" disabled={pending}>{pending ? "Verifying…" : "Verify"}</button></form>);
}

export function PolicyForm({ points }: { points: readonly string[] }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(acknowledgePolicy, {});
  return (
    <form action={action} className="neu space-y-4 p-6"><ul className="list-disc space-y-2 pl-5 text-sm">{points.map((p) => <li key={p}>{p}</li>)}</ul>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="agree" className="mt-1" /><span>I have read and accept the M2M staff access policy.</span></label>
      {state.error && <p role="alert" className="text-sm text-red-500">{state.error}</p>}
      <button className="btn w-full font-semibold" type="submit" disabled={pending}>{pending ? "Saving…" : "Accept and continue"}</button></form>);
}
