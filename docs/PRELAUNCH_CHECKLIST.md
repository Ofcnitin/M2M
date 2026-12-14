# Pre-Launch Checklist

## Release blockers that are NOT code (must be completed by the release owner)

These are honest, unresolved external items. The application is built to fail closed
while they are outstanding.

- [ ] **Qualified Indian legal counsel review** of the Privacy Policy, Terms, Copyright
      policy, content classification, age-assurance model and grievance process. The
      current pages describe the product accurately but are not legal advice and have
      not been approved by counsel.
- [ ] **Operator/legal review**: M2M currently identifies Nick Cartos as the solo-project
      operator and grievance contact (nickcartos@gmail.com; Instagram `@_the.m2m`). The
      operator requests that no postal address be published. Counsel must confirm the
      correct legal operator designation, whether a postal address must be disclosed,
      applicable jurisdiction, grievance handling commitments and whether any extra
      contact channel is needed. The India IT Rules call for publishing the Grievance
      Officer's name and contact details; see the [current MeitY rules](https://www.meity.gov.in/documents/act-and-policies/information-technology-intermediary-guidelines-and-digital-media-ethics-code-rules-2021-it-rules-2021-IjM5QjMtQWa).
- [ ] **Data-protection review** (DPDP Act): lawful basis, notice, children's data,
      retention, access/correction/deletion handling, breach process.
- [ ] **Mature content remains OFF** until counsel approves it and the private-bucket
      checks below are evidenced.
- [ ] Confirm that self-declared age is acceptable; do not describe it as identity
      verification.

## Platform setup

- [ ] Supabase production project in **ap-south-1 (Mumbai)**; migrations `0001`–`0044`
      applied via the documented process.
- [ ] Auth Site URL + allowed redirect URLs set; email confirmation enabled.
- [ ] First admin bootstrapped.
- [ ] R2 public bucket with CDN domain; R2 private bucket with **no** public domain.
- [ ] `R2_PRIVATE_BUCKET` set and different from `R2_BUCKET`.
- [ ] Object-create notifications on **both** buckets; queue + DLQ created.
- [ ] Worker secrets and vars set; both Workers deployed; crons visible in the dashboard.
- [ ] Custom domain attached; no placeholder URLs anywhere in configuration.
- [ ] `/api/health` returns `ready` on the deployed origin.

## Security verification (on staging, then production)

- [ ] Anonymous and signed-in clients cannot read another user's `date_of_birth` or
      age-policy state (`supabase/tests/0025_privacy_killswitch.sql`).
- [ ] Registration without a DOB, with a future DOB, or under 13 is rejected by the
      database (direct Auth call, not just the form).
- [ ] Mature series and chapters are invisible while the switch is off — via the UI and
      via direct PostgREST queries with the anon key.
- [ ] A mature cover/media returns 403 for an ineligible account and a ≤300 s signed URL
      for an eligible one.
- [ ] Restarting/duplicating instances does not multiply rate limits (shared limiter).
- [ ] No secrets in the repository or build output (`git grep` for keys, inspect `dist/`).

## Functional smoke test

- [ ] Home, Discover, series page and reader load on desktop and a mobile viewport.
- [ ] Register (valid DOB) → confirm email → sign in → sign out.
- [ ] Creator onboarding → create series → create chapter → upload images → Worker marks
      them ready → publish → reader shows them.
- [ ] Replace/reorder/remove an image; scheduled publish goes live via cron.
- [ ] Reading progress persists; notifications arrive; comments/ratings work.
- [ ] Report + admin moderation + copyright case workflow.
- [ ] Analytics counters move.

## Operations

- [ ] Backups confirmed; restore point recorded; restore rehearsed at least once.
- [ ] Runbooks (`PRODUCTION_DEPLOYMENT.md`, `WORKER_DEPLOYMENT.md`,
      `BACKUP_RECOVERY_RUNBOOK.md`) reviewed by whoever is on call.
- [ ] `SECURITY_CHECKLIST.md` reviewed sign-off.
- [ ] Release tagged in Git; archive produced without secrets or build output.
