# Deployment Runbook

Use `docs/PRODUCTION_DEPLOYMENT.md` as the canonical deployment procedure. This short file is retained for discoverability; it intentionally does not duplicate environment or infrastructure instructions.

Current architecture:
- Application: Cloudflare Worker `m2m-web` built with vinext.
- Processor: Cloudflare Worker `m2m-processor`, scheduled polling.
- Database/auth: Supabase.
- Media: Backblaze B2 public-read bucket for ordinary assets and private bucket for restricted assets.

Do not follow older R2 bucket-binding or queue instructions. `docs/PRODUCTION_DEPLOYMENT.md` and `docs/WORKER_DEPLOYMENT.md` are the deployment sources of truth. Deploy through staging first and keep mature content disabled.
