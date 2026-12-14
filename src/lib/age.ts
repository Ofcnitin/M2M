import { cookies } from "next/headers";
import { decideMatureEligibility, type EligibilityDecision, type EligibilityProfile } from "./age-core";
import { CURRENT_AGE_POLICY_VERSION } from "./age-policy";

export * from "./age-core";
export { CURRENT_AGE_POLICY_VERSION } from "./age-policy";

// LEGACY UX HINT ONLY: this cookie used to be the whole age gate. It is NOT an
// authorization signal for anything. It may still be set by /api/age so the interface
// can remember that a visitor clicked through an informational notice, but every
// server-side mature-content decision goes through getMatureEligibility() below.
// Changing, deleting or forging this cookie cannot grant access to mature series,
// chapters or media.
export const AGE_COOKIE = "m2m_adult";
export const hasAdultHintCookie = async () => {
  try { return (await cookies()).get(AGE_COOKIE)?.value === "1"; } catch { return false; }
};
/** @deprecated Kept for import compatibility. NOT an authorization check — see getMatureEligibility. */
export const isAdultConfirmed = hasAdultHintCookie;

// Mirrors the row returned by the my_age_status() RPC (migration 0025). date_of_birth
// and the acceptance columns are no longer SELECTable on profiles by clients; this RPC
// returns them only for auth.uid().
type AgeStatusRow = {
  date_of_birth?: string | null;
  suspended?: boolean | null;
  age_policy_version?: string | null;
  age_policy_accepted_at?: string | null;
  mature_eligible?: boolean | null;
  mature_content_enabled?: boolean | null;
} | null;

// Minimal structural type for the RLS Supabase client used by age/discovery code.
type SingleResult = PromiseLike<{ data: unknown; error?: unknown }>;
export type SupabaseLike = {
  auth: { getUser: () => Promise<{ data: { user: { id: string } | null } }> };
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: string) => { maybeSingle: () => SingleResult };
    };
  };
};

export function profileToEligibility(row: AgeStatusRow): EligibilityProfile {
  if (!row) return null;
  return {
    dateOfBirth: row.date_of_birth ?? null,
    suspended: row.suspended ?? null,
    agePolicyVersion: row.age_policy_version ?? null,
    agePolicyAcceptedAt: row.age_policy_accepted_at ?? null,
  };
}

/**
 * The platform-wide mature-content switch (platform_settings, migration 0025).
 * Defaults to FALSE and fails closed on any error: if the setting cannot be read,
 * mature content stays disabled.
 */
export async function isMatureContentEnabled(sb: SupabaseLike): Promise<boolean> {
  try {
    const { data, error } = await sb.rpc("mature_content_enabled");
    return !error && data === true;
  } catch {
    return false;
  }
}

/**
 * Server-side mature-content eligibility for the current request (v9 self-declaration
 * model, migrations 0023 + 0025). Fails closed on any error, missing profile, missing
 * DOB, under-18 DOB, suspension, a missing/stale age-policy acceptance, OR the global
 * switch being disabled.
 *
 * The age columns are read through my_age_status(), because profiles no longer exposes
 * date_of_birth / age_policy_* to client roles at the column-privilege level.
 */
export async function getMatureEligibility(sb: SupabaseLike): Promise<EligibilityDecision> {
  const opts = { currentPolicyVersion: CURRENT_AGE_POLICY_VERSION };
  try {
    const enabled = await isMatureContentEnabled(sb);
    const { data: { user } } = await sb.auth.getUser();
    if (!enabled) return { canAccessMature: false, age: null, reason: "mature_disabled" };
    if (!user) return decideMatureEligibility(null, { signedIn: false, ...opts });
    const { data, error } = await sb.rpc("my_age_status");
    if (error) return decideMatureEligibility(null, { signedIn: false, ...opts });
    const row = (Array.isArray(data) ? data[0] : data) as AgeStatusRow;
    return decideMatureEligibility(profileToEligibility(row), { signedIn: true, ...opts });
  } catch {
    return { canAccessMature: false, age: null, reason: "mature_disabled" };
  }
}

export async function canAccessMature(sb: SupabaseLike): Promise<boolean> {
  return (await getMatureEligibility(sb)).canAccessMature;
}

// Hides mature series from a PostgREST listing query unless the caller is eligible.
// The boolean MUST come from getMatureEligibility()/canAccessMature() (server-side),
// never from a cookie or client state.
export const hideMature = (q: any, eligible: boolean) => (eligible ? q : q.neq("content_rating", "mature"));
