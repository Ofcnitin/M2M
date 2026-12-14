# Backblaze B2 storage migration plan

Status: design investigation; no production configuration or existing storage code changed.

## Goals

- Keep the public and restricted media classes physically separate.
- Preserve SEC-007: mature assets must never be served from a public bucket or public URL.
- Keep browser uploads signed by the application; never expose application keys.
- Preserve server-side inspection, media validation, cleanup, account purge, and orphan scanning.
- Keep the existing R2 deployment usable until a tested migration is explicitly approved.

## Confirmed B2 S3 compatibility

Backblaze B2's S3-compatible API supports SigV4 and pre-signed GET and PUT URLs. The AWS SDK can use a custom endpoint of the form `https://s3.<region>.backblazeb2.com`.

B2 bucket ACLs are bucket-level only. A bucket is private or public-read; object-level ACLs are not supported. Therefore M2M must use separate buckets:
- public-read bucket for non-restricted media, if public CDN delivery is desired;
- private bucket for restricted media and support attachments.

Do not attempt to make individual objects public/private within one bucket.

## Processor event blocker

The existing processor consumes Cloudflare R2 object-create notifications from Cloudflare Queues. Backblaze documents Event Notifications, but currently says customers must contact Support to request access. These notifications are not a drop-in replacement for Cloudflare R2-to-Queues bindings.

Before implementing the processor integration, choose and test one:
1. Request and confirm Backblaze Event Notifications access and design a secure webhook receiver/forwarder; or
2. Implement a durable polling/reconciliation design that discovers pending chapter uploads and pending covers without relying on an upload event.

Do not deploy a storage-only change while leaving the existing processor dependent on R2 event delivery.

## B2 versioning and deletion

B2 buckets are versioned. Deleting an object by key hides the current version but can leave older versions stored. Account deletion and privacy cleanup therefore need an explicit version-aware deletion design and tests; a simple S3 DeleteObject-by-key is insufficient to prove permanent erasure.

Lifecycle rules must be designed carefully. Do not add a lifecycle rule that permanently removes prior versions until retention and recovery requirements are agreed.

## Proposed application configuration

Use distinct environment variables, with no R2 fallback:
- `B2_REGION`
- `B2_ENDPOINT` (or derive it from region)
- `B2_APPLICATION_KEY_ID`
- `B2_APPLICATION_KEY`
- `B2_PUBLIC_BUCKET`
- `B2_PRIVATE_BUCKET`
- `B2_PUBLIC_BASE_URL` (optional; public bucket only)

Keep all B2 credentials server-side and in Worker secrets. Never prefix secrets with `NEXT_PUBLIC_` or commit them.

## Migration sequence

1. Confirm B2 account region, bucket access level, application-key scope, and event-notification availability.
2. Implement and test the B2 S3 client, signed PUT/GET, object inspection, delete/version cleanup, and profile/support media operations.
3. Implement and test processor delivery (event-driven if enabled; otherwise durable polling/reconciliation).
4. Update public delivery URLs to use the public bucket/base URL; restricted delivery must continue through authenticated API routes and short-lived signed GET URLs.
5. Add integration tests for privacy separation, upload/processor completion, retry/reconciliation, deletion of all versions, and account purge.
6. Run the full repository verification suite on this branch.
7. Open a draft PR. Do not merge or change production credentials/buckets until the user approves.

## Explicit non-goals during this work

- No Supabase schema changes.
- No production R2 bucket deletion or data movement.
- No changes to mature-content enablement.
- No production secrets or credentials are requested or stored in this repository.
