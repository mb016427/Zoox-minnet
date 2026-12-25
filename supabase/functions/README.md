# Supabase edge functions

A version-controlled copy of the deployed edge functions behind the ZOOX app.
This folder is a record of what is live, not a deploy pipeline.

| Function | Project | Deployed | Captured |
| --- | --- | --- | --- |
| `zoo-post-listing` | `ywcutotzsaewwfaoqykj` | v29, ACTIVE | 2026-12-25 |
| `verify-demo` | `ywcutotzsaewwfaoqykj` | v2, ACTIVE, `verify_jwt` false | 2026-12-23 |
| `pi-auth` | not deployed in this project | - | not captured, see below |

## zoo-post-listing

`zoo-post-listing/index.ts` is the deployed entry module, recovered byte for byte
from the deployment artifact (`GET /v1/projects/<ref>/functions/zoo-post-listing/body`)
through the Supabase Management API. Supabase keeps the bundled module that actually
runs, so this is that module: same behaviour, as-built formatting, TypeScript types
already stripped. It is not the original hand-written source, and the original cannot
be recovered from the project.

It takes its configuration from the function's environment (`SUPABASE_URL`,
`SUPABASE_SECRET_KEYS` or `SUPABASE_SERVICE_ROLE_KEY`) and reads the Pi key through
the `pi_api_key` database function. No credentials are in this file.

## pi-auth

Not captured: no function with that slug is deployed in project
`ywcutotzsaewwfaoqykj`. The management API answers 404 for its body, and the live
endpoint `https://ywcutotzsaewwfaoqykj.supabase.co/functions/v1/pi-auth` answers
`{"code":"NOT_FOUND","message":"Requested function was not found"}`. The app keeps
that URL in `CFG.AUTH_URL` but never calls it; sign-in goes through the Pi SDK
directly. If the function lives in another Supabase project, that project's ref is
what is needed to fetch it.

## Deploying is a separate, deliberate step

Nothing here deploys. A deploy replaces what is live:

    supabase functions deploy zoo-post-listing --project-ref ywcutotzsaewwfaoqykj

Run it only when you mean to change production.

## verify-demo

Sandbox-only demo endpoint for the seller-verification trial (`verify-demo.html` at the
repo root). It is deliberately separate from `zoo-post-listing` and touches no app data:
no profiles, no listings, no payments. Its only job is to create and read PiVerify
*sandbox* KYC sessions.

    POST {action:"create", external_user_id, idempotency_key?}
    GET|POST {action:"status", session_id}      (?session_id= for GET)
    GET {action:"health"}

The PiVerify sandbox key is never in the browser. It is read, in order, from the function
environment (`PIVERIFY_SANDBOX_KEY`) and, when that secret is not set, from Supabase Vault
through the security-definer RPC `verify_demo_piverify_key()` (execute granted to
`service_role` only). The Vault route exists because the deploy token used in December 2026
could deploy functions but had no edge-function-secrets permission. Setting the function
secret later overrides the Vault copy with no code change.

`Access-Control-Allow-Origin: *` is intentional: the endpoint holds no credentials and can
only create free, simulated sandbox sessions.

When production access lands this function and `verify-demo.html` are throwaway. Real
verification belongs in `zoo-post-listing` (or a successor) with a webhook, a `live_` key,
and `verification_status` written to the seller's profile.

## Seller verification (manual, owner-reviewed)

Added in v29. The app no longer waits for PiVerify: a seller asks to be verified,
the owner checks the seller himself on the phone number the seller gives, and
approves or rejects from inside the app. No ID documents are collected or stored.

Actions on `zoo-post-listing` (all require the Pi access token, `p_token`):

| Action | Who | What |
| --- | --- | --- |
| `vreq-create` | any signed-in seller | `p_phone` (8-15 digits). Creates a `verification_requests` row with `status='pending'` and sets `profiles.verification_status='pending'`. Re-sending while pending updates the phone on the open request. |
| `vreq-mine` | any signed-in seller | Returns `profiles.verification_status` and the seller's newest request (phone, status, created_at, reviewed_at, note). |
| `vreq-list` | owner only (`app_secrets.OWNER_UID`) | `p_status` = pending / approved / rejected. Returns requests joined with the seller's name, city, active listing count, plus counts per status. |
| `vreq-review` | owner only | `p_request_id`, `p_decision` (approved / rejected), `p_note`. Writes `status`, `reviewed_at`, `reviewed_by` (owner username) on the request and mirrors the decision into `profiles.verification_status`. |

The badge in the app (`vChip`) shows موثّق only when `profiles.verification_status = 'approved'`;
anything else shows غير موثّق. `profiles.verified` / `verified_until` remain the separate
paid-membership flag and are untouched by this flow.

`verification_requests` is service-role only: RLS is on with no policies, and the table
holds the phone number, so the browser never reads it directly. The public status is
`profiles.verification_status` (readable through the existing `profiles` read policy).

### Grants the function needs

`verification_requests` and `app_secrets` were created without table grants for
`service_role`, so every read from the function answered `permission denied for table`.
Both need:

    grant select, insert, update, delete on public.verification_requests to service_role;
    grant select on public.app_secrets to service_role;
    revoke all on public.verification_requests from anon, authenticated;

Without the `app_secrets` grant the owner check in `ownerUid()` silently reads nothing and
every owner-only action answers NOT_OWNER, including to the owner himself.
