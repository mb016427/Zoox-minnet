// verify-demo — sandbox-only demo endpoint for the ZOOX seller verification trial.
//
// Deliberately separate from zoo-post-listing: this function never reads or writes
// app data (no profiles, no listings, no payments). It only creates and reads
// PiVerify *sandbox* KYC sessions, whose results are simulated and cost nothing.
//
// The sandbox API key never reaches the browser. It is read, in order, from:
//   1. the function environment (PIVERIFY_SANDBOX_KEY), when that secret is set;
//   2. Supabase Vault, through the security-definer RPC verify_demo_piverify_key(),
//      because the deploy token used here has no edge-function-secrets permission.
// Setting the function secret later overrides the Vault copy with no code change.
//
// Actions
//   POST {action:"create", external_user_id, idempotency_key?}
//        -> {ok, id, status, hosted_flow_url, external_user_id, created_at}
//   GET|POST {action:"status", session_id}      (GET also accepts ?session_id=)
//        -> {ok, id, status, rejection_reason, allowed_action, created_at, updated_at}
//   GET|POST {action:"health"}
//        -> {ok, sandbox:true, base, key_source, key_configured}

const PIVERIFY_BASE = "https://backend.piverify-hh38otvo0013zm9d.piappengine.com";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const USER_RE = /^[A-Za-z0-9._:-]{1,64}$/;
const SESSION_RE = /^ks_[A-Za-z0-9]{6,64}$/;

let cache: { key: string; source: string } | null = null;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function loadKey(): Promise<{ key: string; source: string }> {
  if (cache && cache.key) return cache;

  const env = (Deno.env.get("PIVERIFY_SANDBOX_KEY") ?? "").trim();
  if (env) {
    cache = { key: env, source: "env" };
    return cache;
  }

  const url = (Deno.env.get("SUPABASE_URL") ?? "").trim();
  const sr = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  if (!url || !sr) return { key: "", source: "none" };

  try {
    const r = await fetch(url + "/rest/v1/rpc/verify_demo_piverify_key", {
      method: "POST",
      headers: {
        apikey: sr,
        Authorization: "Bearer " + sr,
        "Content-Type": "application/json",
      },
      body: "{}",
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return { key: "", source: "vault_error_" + r.status };
    const v = await r.json();
    const key = typeof v === "string" ? v.trim() : "";
    if (!key) return { key: "", source: "vault_empty" };
    cache = { key, source: "vault" };
    return cache;
  } catch (_e) {
    return { key: "", source: "vault_unreachable" };
  }
}

async function pi(path: string, init: RequestInit, key: string): Promise<Response> {
  return await fetch(PIVERIFY_BASE + path, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(15000),
  });
}

async function readJson(r: Response): Promise<Record<string, unknown> | null> {
  try {
    const d = await r.json();
    return d && typeof d === "object" ? (d as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const url = new URL(req.url);
  let body: Record<string, unknown> = {};
  if (req.method === "POST") {
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
    } catch {
      body = {};
    }
  }

  const action = String(body.action ?? url.searchParams.get("action") ?? "").trim();
  const { key, source } = await loadKey();

  if (action === "health") {
    return json(200, {
      ok: true,
      sandbox: true,
      base: PIVERIFY_BASE,
      key_configured: key.length > 0,
      key_source: source,
    });
  }

  if (!key) {
    return json(500, {
      ok: false,
      error: "SANDBOX_KEY_MISSING",
      key_source: source,
      message: "No PiVerify sandbox key available to this function.",
    });
  }

  if (action === "create") {
    const uid = String(body.external_user_id ?? "").trim();
    if (!USER_RE.test(uid)) {
      return json(400, {
        ok: false,
        error: "BAD_USER_ID",
        message: "external_user_id must be 1-64 characters of A-Z a-z 0-9 . _ : -",
      });
    }
    const idem = String(body.idempotency_key ?? "").trim() ||
      "zoox-demo-" + uid + "-" + Date.now() + "-" + crypto.randomUUID().slice(0, 8);

    let r: Response;
    try {
      r = await pi("/api/v1/kyc_sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ external_user_id: uid, idempotency_key: idem }),
      }, key);
    } catch (e) {
      return json(502, {
        ok: false,
        error: "PIVERIFY_UNREACHABLE",
        message: e instanceof Error ? e.message : String(e),
      });
    }
    const d = await readJson(r);
    if (!r.ok || !d || !d.id || !d.hosted_flow_url) {
      return json(502, {
        ok: false,
        error: "PIVERIFY_CREATE_FAILED",
        upstream_status: r.status,
        upstream: d,
      });
    }
    return json(200, {
      ok: true,
      id: d.id,
      status: d.status,
      hosted_flow_url: d.hosted_flow_url,
      external_user_id: d.external_user_id,
      created_at: d.created_at,
    });
  }

  if (action === "status") {
    const sid = String(body.session_id ?? url.searchParams.get("session_id") ?? "").trim();
    if (!SESSION_RE.test(sid)) {
      return json(400, {
        ok: false,
        error: "BAD_SESSION_ID",
        message: "session_id must look like ks_xxxxxxxx",
      });
    }
    let r: Response;
    try {
      r = await pi("/api/v1/kyc_sessions/" + encodeURIComponent(sid), { method: "GET" }, key);
    } catch (e) {
      return json(502, {
        ok: false,
        error: "PIVERIFY_UNREACHABLE",
        message: e instanceof Error ? e.message : String(e),
      });
    }
    const d = await readJson(r);
    if (!r.ok || !d) {
      return json(502, {
        ok: false,
        error: "PIVERIFY_STATUS_FAILED",
        upstream_status: r.status,
        upstream: d,
      });
    }
    return json(200, {
      ok: true,
      id: d.id,
      status: d.status,
      rejection_reason: d.rejection_reason ?? null,
      allowed_action: d.allowed_action ?? null,
      external_user_id: d.external_user_id ?? null,
      created_at: d.created_at ?? null,
      updated_at: d.updated_at ?? null,
    });
  }

  return json(400, {
    ok: false,
    error: "BAD_ACTION",
    message: "action must be create, status or health",
  });
});
