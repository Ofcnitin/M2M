"use client";
import { useActionState } from "react";
import { loginAction, type LoginState } from "@/app/portal/login/actions";

export function LoginForm({ notice }: { notice?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  return (
    <form action={action} className="neu space-y-4 p-6" autoComplete="off">
      {notice && <p role="status" className="text-sm text-mute">{notice}</p>}
      <label className="block text-sm">Email<input name="email" type="email" required autoComplete="username" className="neu-in mt-1 w-full px-3 py-2" /></label>
      <label className="block text-sm">Password<input name="password" type="password" required autoComplete="current-password" className="neu-in mt-1 w-full px-3 py-2" /></label>
      {state.error && <p role="alert" className="text-sm text-red-500">{state.error}</p>}
      <button className="btn w-full font-semibold" type="submit" disabled={pending}>{pending ? "Checking…" : "Continue"}</button>
      <p className="text-xs text-mute">Authorised staff only. Access is logged. A second factor is required on the next step.</p>
    </form>
  );
}
