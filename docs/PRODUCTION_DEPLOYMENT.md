# Production Deployment

Two separate Cloudflare deployments plus Supabase. Nothing here has been executed
against a real account from this environment — these are the exact steps and the
repository already contains every required configuration file.

```
Browser ──> m2m-web (Worker, vinext) ──> Supabase (Postgres/Auth/RLS)
                    │                        ▲
                    ├── R2 public bucket ────┘ (CDN domain)
                    ├── R2 private bucket  (no public domain)
                    └── signed URLs
Upload ──> public/private bucket ──> object-create ──> m2m-processor (queue + cron)
```

## 1. Supabase

1. Use the existing production project (region **ap-south-1 / Mumbai**).
2. Apply migrations `0001`–`0044` with the staging procedure in
   `DATABASE_MIGRATION_GUIDE.md` (`supabase link` + `supabase db push`). Never `db reset`.
3. Auth settings:
   - Site URL: `https://<your-domain>`
   - Additional redirect URLs: `https://<your-domain>/auth/callback` (and the staging
     host), matching what the app passes in `emailRedirectTo`.
   - Email confirmations: **enabled** in production.
4. Bootstrap the first administrator (out of band, as the project owner), then enrol TOTP on the admin host (`docs/ADMIN_PORTAL.md`):
   ```bash
   SUPABASE_SERVICE_KEY=… NEXT_PUBLIC_SUPABASE_URL=… node scripts/provision-admin.mjs --email staff@yourdomain --role super_admin --label "Your name"
   ```
5. Leave mature content OFF. It is off by default; enabling is a separate, audited
   decision (section 6).
6. Verify RLS by running the suites against staging (see the migration guide).

## 2. R2 buckets

```bash
npx wrangler r2 bucket create m2m-media
npx wrangler r2 bucket create m2m-media-private
npx wrangler r2 bucket create m2m-web-response-store-cache-bodies   # vinext cache
```

- Bind a **public custom domain / CDN route to `m2m-media` only** and set
  `NEXT_PUBLIC_CDN_URL` to it.
- `m2m-media-private` must have **no** public domain, route or CDN in front of it.
- CORS on `m2m-media`: allow `PUT` from the application origin (signed browser uploads).
  The private bucket needs the same CORS rule for direct signed uploads.
- Object-create notifications for **both** buckets:
  ```bash
  npx wrangler r2 bucket notification create m2m-media         --event-type object-create --queue m2m-uploads
  npx wrangler r2 bucket notification create m2m-media-private --event-type object-create --queue m2m-uploads
  ```

## 3. Application Worker (`m2m-web`)

Configuration lives in `cloudflare.config.ts` (Worker name `m2m-web`, entrypoint
`vinext/server/fetch-handler`, response-store cache) and `vite.config.ts`. There is
deliberately no `wrangler.jsonc` for the app — vinext projects use `cloudflare.config.ts`.

```bash
npm ci
npm run lint && npm run typecheck && npm test
npm run build            # Next.js build (local/preview)
npm run build:vinext     # Workers bundle -> dist/
npx cf auth login        # release owner only
npx @vinext/cloudflare deploy --dry-run
npm run deploy:vinext
```

Set the runtime environment variables and secrets (section 5) in the Worker before or
immediately after the first deploy; `NEXT_PUBLIC_*` values are inlined **at build time**,
so they must be present when `build:vinext` runs.

Staging and production are separate Worker names. Keep a second config (for example
`cloudflare.staging.ts` with `worker.name = "m2m-web-staging"`, its own R2 buckets and
Supabase project) and build/deploy it with the staging environment values. Never share
the production private bucket with staging.

Custom domain: attach the Worker to your apex/`www` (Cloudflare dashboard → Workers →
m2m-web → Settings → Domains & Routes). No placeholder URL is stored in the repo.

## 4. Processor Worker

See `WORKER_DEPLOYMENT.md`.

## 5. Secrets

| Where | Names |
|-------|-------|
| Worker build (public, inlined) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_CDN_URL`, `NEXT_PUBLIC_IMAGE_TRANSFORMS` |
| Worker runtime secrets | `SUPABASE_SERVICE_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PRIVATE_BUCKET`, `ANALYTICS_SALT` |
| Processor Worker | `SUPABASE_SERVICE_KEY` (secret), `SUPABASE_URL` (var), `MEDIA`, `MEDIA_PRIVATE` bindings, queues, crons |

Use `wrangler secret put NAME` (or the dashboard). Full inventory:
`ENVIRONMENT_VARIABLES.md`.

## 6. Enabling mature content (only after prerequisites)

1. Legal review completes and the private-media checks below pass.
2. Confirm on the live site: `m2m-media-private` has no public route; a mature cover
   returns 403 to an ineligible account and a ≤300 s signed URL to an eligible one;
   `assert_series_media_private(<mature series id>)` returns no rows.
3. An admin enables it, with a reason:
   ```sql
   select set_mature_content_enabled(true, 'legal review + media privacy verified <date>');
   ```
   The change is written to `admin_audit_log`. Disabling is the same call with `false`.

## 7. Post-deploy smoke test

```bash
curl -sS https://<domain>/api/health | jq          # status ready, booleans only
curl -sSI https://<domain>/ | grep -i content-security-policy
```
Then in a browser: home, discover, series, reader, sign-up with DOB, sign-in/out,
studio onboarding, a chapter upload through the processor, and admin moderation.
`PRELAUNCH_CHECKLIST.md` is the full list.

## 8. Rollback

- Worker: deploy the previous version from the Cloudflare dashboard (Versions → Rollback)
  or re-deploy a tagged commit.
- Database: migrations are forward-only; restore from the PITR backup if a migration must
  be undone (see `BACKUP_RECOVERY_RUNBOOK.md`).


## Supabase Auth throttles (hosted project)
Set Authentication -> Rate Limits in the dashboard (sign-ups/sign-ins per IP, emails per hour) and require email
confirmation. Database triggers (0025/0028) enforce DOB rules and (0029) comment/report limits regardless of these.
