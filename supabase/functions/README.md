# Supabase edge functions

A version-controlled copy of the deployed edge functions behind the ZOOX app.
This folder is a record of what is live, not a deploy pipeline.

| Function | Project | Deployed | Captured |
| --- | --- | --- | --- |
| `zoo-post-listing` | `ywcutotzsaewwfaoqykj` | v28, ACTIVE | 2026-12-21 |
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
