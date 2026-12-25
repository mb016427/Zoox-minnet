import { createClient as cc } from 'npm:@supabase/supabase-js@2';
const C = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const j = (s, b)=>new Response(JSON.stringify(b), {
    status: s,
    headers: {
      ...C,
      'Content-Type': 'application/json'
    }
  });
const f = (s, c, h, m)=>j(s, {
    code: c,
    message: m || c,
    hint: h
  });
const U = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const s = (v)=>v === undefined || v === null ? '' : String(v).trim();
const n = (v)=>{
  const x = Number(v);
  return isFinite(x) ? x : 0;
};
const one = (v, a)=>a.indexOf(v) >= 0;
const BP = '/storage/v1/object/public/listing-images/';
const IMG = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,199}$/;
function imgs(v) {
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v) || v.length > 6) throw new Error('p_images');
  const out = [];
  for (const x of v){
    let t = String(x === null || x === undefined ? '' : x).trim();
    const i = t.indexOf(BP);
    if (i >= 0) t = t.slice(i + BP.length);
    t = t.split('?')[0];
    if (!IMG.test(t) || t.indexOf('..') >= 0) throw new Error('p_images');
    out.push(t);
  }
  return out;
}
const ACT = [
  'create',
  'update',
  'remove',
  'mine',
  'profile',
  'msg-send',
  'msg-threads',
  'msg-list',
  'msg-unread',
  'boost-approve',
  'boost-complete',
  'sale-quote',
  'sale-approve',
  'sale-complete',
  'sale-abandon',
  'feature-quote',
  'feature-approve',
  'feature-complete',
  'feature-abandon',
  'verify-quote',
  'verify-approve',
  'verify-complete',
  'verify-abandon',
  'report-create',
  'report-list',
  'report-action',
  'fee-settle-quote',
  'fee-settle-approve',
  'fee-settle-complete',
  'offer-create',
  'offer-respond',
  'offer-withdraw',
  'offers-list',
  'review-create',
  'review-seller',
  'view-count',
  'search-save',
  'search-list',
  'search-delete',
  'sale-buyers',
  'sale-confirm-receipt',
  'vreq-create',
  'vreq-mine',
  'vreq-list',
  'vreq-review'
];
const MSGMAX = 1000;
const MSGRATE = 60;
const BOOST_PI = 5;
const BOOST_DAYS = 7;
const BOOST_MEMO = 'Boost 7 days';
const SALE_PCT = 1;
const SALE_MIN = 0.01;
function saleFee(price) {
  const r = Math.round(price * SALE_PCT) / 100;
  return r < SALE_MIN ? SALE_MIN : r;
}
const FEATURE_PCT = 5;
const FEATURE_DAYS = 30;
function featureFee(price) {
  const r = Math.round(price * FEATURE_PCT) / 100;
  return r < SALE_MIN ? SALE_MIN : r;
}
const VERIFY_FEE = 1;
const VERIFY_DAYS = 365;
function verifyMemo() {
  return 'ZOOX membership · 1 π a year';
}
function featureMemo(t) {
  const x = s(t);
  return 'ZOOX 5% · ' + (x.length > 26 ? x.slice(0, 26) + '…' : x);
}
function saleMemo(t) {
  const x = s(t);
  return 'ZOOX 1% · ' + (x.length > 26 ? x.slice(0, 26) + '…' : x);
}
async function paymentPathAvailable(db) {
  try {
    const cfg = await db.from('app_secrets').select('value').eq('name', 'PAYMENTS_ENABLED').limit(1);
    if (!cfg.error && cfg.data && cfg.data.length && s(cfg.data[0].value) === '0') return false;
    const done = await db.from('sale_fees').select('payment_id').eq('status', 'completed').limit(20);
    if (done.error || !done.data) return false;
    for (const x of done.data){
      const pid = String(x.payment_id || '');
      if (pid && pid.indexOf('owed-') !== 0) return true;
    }
    return false;
  } catch (e) {
    return false;
  }
}
async function ownerUid(db) {
  try {
    const r = await db.from('app_secrets').select('value').eq('name', 'OWNER_UID').limit(1);
    if (!r.error && r.data && r.data.length) return s(r.data[0].value);
  } catch (e) {}
  return '';
}
async function owedFee(db, sid) {
  try {
    const r = await db.from('sale_fees').select('id,listing_id,fee_pi,sale_price_pi,status').eq('seller_id', sid).eq('status', 'owed').order('created_at', {
      ascending: true
    }).limit(1);
    if (!r.error && r.data && r.data.length) return r.data[0];
  } catch (e) {}
  return null;
}
async function basePrice(db, lid, price) {
  try {
    const r = await db.from('offers').select('amount_pi').eq('listing_id', lid).eq('status', 'accepted').limit(1);
    if (!r.error && r.data && r.data.length) {
      const a = Number(r.data[0].amount_pi);
      if (a > 0) return {
        price: a
      };
    }
  } catch (e) {}
  return {
    price: price
  };
}
async function buyerFromThread(db, lid, sellerSid, buyerRaw) {
  if (!buyerRaw) return {
    ok: true,
    buyer: ''
  };
  if (!U.test(buyerRaw)) return {
    ok: false,
    res: f(400, 'BAD_FIELD', 'p_buyer_id must be a user id.')
  };
  if (buyerRaw === sellerSid) return {
    ok: false,
    res: f(400, 'BAD_FIELD', 'The buyer cannot be the seller.')
  };
  const m = await db.from('messages').select('id').eq('listing_id', lid).eq('from_id', buyerRaw).eq('to_id', sellerSid).limit(1);
  if (m.error) return {
    ok: false,
    res: f(500, 'SERVER_ERROR', 'messages read: ' + m.error.message, 'SERVER_ERROR_MESSAGE')
  };
  if (!m.data || !m.data.length) return {
    ok: false,
    res: f(400, 'NOT_A_BUYER', 'Pick someone who messaged you about this listing.')
  };
  return {
    ok: true,
    buyer: buyerRaw
  };
}
async function oweSale(db, sid, uid, lid, buyerRaw) {
  const lr = await db.from('listings').select('id,seller_id,status,kind,title,price_pi').eq('id', lid).limit(1);
  if (lr.error) return {
    ok: false,
    res: f(500, 'SERVER_ERROR', 'listings read: ' + lr.error.message, 'SERVER_ERROR_LISTING')
  };
  if (!lr.data || !lr.data.length) return {
    ok: false,
    res: f(404, 'LISTING_NOT_FOUND', 'That listing does not exist.')
  };
  const L = lr.data[0];
  if (String(L.seller_id) !== sid) return {
    ok: false,
    res: f(403, 'NOT_YOUR_LISTING', 'Only the seller can complete the sale.')
  };
  if (String(L.kind) !== 'sale') return {
    ok: false,
    res: f(400, 'NOT_A_SALE', 'Adoption listings are free and carry no fee.')
  };
  const price = Number(L.price_pi) || 0;
  if (price <= 0) return {
    ok: false,
    res: f(400, 'PRICE_REQUIRED', 'Set a price above 0 Pi before marking it sold.')
  };
  const done = await db.from('sale_fees').select('id').eq('listing_id', lid).eq('status', 'completed').limit(1);
  if (done.error) return {
    ok: false,
    res: f(500, 'SERVER_ERROR', 'sale_fees read: ' + done.error.message, 'SERVER_ERROR_SALE')
  };
  if (done.data && done.data.length) return {
    ok: false,
    res: f(409, 'ALREADY_SOLD', 'This listing is already sold.')
  };
  if (String(L.status) !== 'active') return {
    ok: false,
    res: f(409, 'LISTING_NOT_ACTIVE', 'That listing is no longer active.')
  };
  const bp = await basePrice(db, lid, price);
  const fee = saleFee(bp.price);
  const bvO = await buyerFromThread(db, lid, sid, buyerRaw);
  if (!bvO.ok) return bvO;
  const now = new Date().toISOString();
  const up = await db.from('listings').update({
    status: 'sold',
    updated_at: now
  }).eq('id', lid).eq('seller_id', sid).eq('status', 'active').select('id').limit(1);
  if (up.error) return {
    ok: false,
    res: f(500, 'SERVER_ERROR', 'listings update: ' + up.error.message, 'SERVER_ERROR_LISTING')
  };
  if (!up.data || !up.data.length) return {
    ok: false,
    res: f(409, 'LISTING_NOT_ACTIVE', 'That listing is no longer active.')
  };
  const ins = await db.from('sale_fees').insert({
    listing_id: lid,
    seller_id: sid,
    seller_uid: uid,
    sale_price_pi: bp.price,
    fee_pct: SALE_PCT,
    fee_pi: fee,
    buyer_id: bvO.buyer || null,
    payment_id: 'owed-' + crypto.randomUUID(),
    status: 'owed',
    memo: saleMemo(L.title)
  }).select('id').limit(1);
  if (ins.error) return {
    ok: false,
    res: f(500, 'SERVER_ERROR', 'sale_fees insert: ' + ins.error.message, 'SERVER_ERROR_SALE')
  };
  return {
    ok: true,
    price: bp.price,
    fee: fee
  };
}
function near(a, b) {
  return Math.abs(a - b) < 1e-9;
}
function ph(v) {
  if (v === undefined) return undefined;
  const raw = s(v);
  if (!raw) return null;
  const t = raw.replace(/[\s-]/g, '');
  const plus = t.charAt(0) === '+';
  const d = plus ? t.slice(1) : t;
  if (!/^[0-9]{8,15}$/.test(d)) throw new Error('p_contact_phone');
  return (plus ? '+' : '') + d;
}
function k() {
  const r = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (r) {
    try {
      const o = JSON.parse(r);
      if (o.default) return String(o.default);
      const v = Object.values(o)[0];
      if (v) return String(v);
    } catch  {}
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}
const MAXB = 1024 * 1024;
const MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp'
];
async function up(q, ct) {
  if (MIMES.indexOf(ct) < 0) {
    try {
      await q.arrayBuffer();
    } catch  {}
    return f(415, 'BAD_TYPE', 'Send image/jpeg, image/png or image/webp.');
  }
  const cl = Number(q.headers.get('content-length') || 0);
  if (cl > 4 * MAXB) {
    try {
      await q.arrayBuffer();
    } catch  {}
    return f(413, 'TOO_LARGE', 'Max 1 MB per photo.');
  }
  let buf;
  try {
    buf = new Uint8Array(await q.arrayBuffer());
  } catch  {
    return f(400, 'BAD_FILE', 'Could not read the file.');
  }
  const tk = s(q.headers.get('x-pi-token'));
  if (tk.length < 20) return f(400, 'PI_TOKEN_REQUIRED', 'Sign in with Pi inside Pi Browser first.');
  if (buf.byteLength > MAXB) return f(413, 'TOO_LARGE', 'Max 1 MB per photo.');
  let m;
  try {
    const r = await fetch('https://api.minepi.com/v2/me', {
      headers: {
        Authorization: 'Bearer ' + tk
      },
      signal: AbortSignal.timeout(8000)
    });
    if (r.status === 401 || r.status === 403) return f(401, 'PI_TOKEN_INVALID', 'Sign in with Pi again inside Pi Browser.');
    if (!r.ok) return f(502, 'PI_VERIFY_BAD_RESPONSE', 'Pi answered HTTP ' + r.status + '.');
    m = await r.json();
  } catch (e) {
    return f(502, 'PI_VERIFY_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
  }
  const uid = s(m && m.uid);
  if (!U.test(uid)) return f(502, 'PI_VERIFY_BAD_RESPONSE', 'Pi returned no usable uid.');
  const sk = k(), url = Deno.env.get('SUPABASE_URL');
  if (!sk || !url) return f(500, 'SERVER_ERROR', 'Function is missing its keys.', 'SERVER_ERROR_CONFIG');
  const A = {
    'Authorization': 'Bearer ' + sk,
    apikey: sk
  };
  try {
    const lr = await fetch(url + '/storage/v1/object/list/listing-images', {
      method: 'POST',
      headers: {
        ...A,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        prefix: uid + '/',
        limit: 100
      }),
      signal: AbortSignal.timeout(6000)
    });
    if (lr.ok) {
      const ls = await lr.json();
      const cut = Date.now() - 36e5;
      const n = (Array.isArray(ls) ? ls : []).filter((o)=>new Date(o.updated_at || o.created_at || 0).getTime() > cut).length;
      if (n >= 30) return f(429, 'TOO_MANY_UPLOADS', 'Too many photos uploaded this hour, try again later.');
    }
  } catch  {}
  if (buf.byteLength < 64) return f(400, 'BAD_FILE', 'That file looks empty.');
  const ext = ct === 'image/png' ? 'png' : ct === 'image/webp' ? 'webp' : 'jpg';
  const path = uid + '/' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
  try {
    const r = await fetch(url + '/storage/v1/object/listing-images/' + path, {
      method: 'POST',
      headers: {
        ...A,
        'Content-Type': ct,
        'x-upsert': 'false',
        'cache-control': '3600'
      },
      body: buf,
      signal: AbortSignal.timeout(20000)
    });
    if (!r.ok) {
      const t = await r.text();
      return f(502, 'UPLOAD_FAILED', 'Storage answered ' + r.status + ': ' + t.slice(0, 120));
    }
  } catch (e) {
    return f(502, 'UPLOAD_FAILED', 'Storage unreachable: ' + (e instanceof Error ? e.message : String(e)));
  }
  return j(200, {
    ok: true,
    path,
    url: url + '/storage/v1/object/public/listing-images/' + path
  });
}
Deno.serve(async (q)=>{
  if (q.method === 'OPTIONS') return new Response('ok', {
    headers: C
  });
  if (q.method !== 'POST') return f(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  const ct0 = (q.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (ct0 !== 'application/json') return await up(q, ct0);
  let p;
  try {
    p = await q.json();
  } catch  {
    return f(400, 'BAD_BODY', 'Send a JSON object.');
  }
  if (!p || typeof p !== 'object' || Array.isArray(p)) return f(400, 'BAD_BODY', 'Send a JSON object.');
  const act = s(p.p_action) || 'create';
  if (!one(act, ACT)) return f(400, 'BAD_ACTION', 'p_action must be create, update, remove, mine, profile, msg-send, msg-threads, msg-list, msg-unread, boost-approve, boost-complete, sale-quote, sale-approve, sale-complete, sale-abandon, feature-quote, feature-approve, feature-complete, feature-abandon, verify-quote, verify-approve, verify-complete or verify-abandon.');
  const tk = s(p.p_token), ti = s(p.p_title), ci = s(p.p_city), co = s(p.p_country) || 'EG';
  if (act === 'create' && !ti) return f(400, 'TITLE_REQUIRED', 'The listing needs a title.');
  if (act === 'create' && (s(p.p_kind) || 'sale') === 'sale' && Math.max(0, n(p.p_price)) <= 0) return f(400, 'PRICE_REQUIRED', 'Set a price above 0 Pi, or publish as adoption.');
  let cph;
  try {
    cph = ph(p.p_contact_phone);
  } catch  {
    return f(400, 'BAD_FIELD', 'p_contact_phone: digits only after spaces and dashes are removed, 8 to 15 digits, optional leading +.');
  }
  let pf = null;
  if (act === 'profile') {
    const g1 = (a, b)=>p[a] !== undefined ? p[a] : p[b];
    pf = {};
    if (g1('display_name', 'p_display_name') !== undefined) {
      const v = s(g1('display_name', 'p_display_name'));
      if (v.length < 1 || v.length > 40) return f(400, 'BAD_FIELD', 'display_name: 1 to 40 characters.');
      pf.display_name = v;
    }
    if (g1('city', 'p_city') !== undefined) {
      const v = s(g1('city', 'p_city'));
      if (v.length > 40) return f(400, 'BAD_FIELD', 'city: up to 40 characters.');
      pf.city = v;
    }
    if (g1('country', 'p_country') !== undefined) {
      const v = s(g1('country', 'p_country'));
      if (v.length < 2 || v.length > 40) return f(400, 'BAD_FIELD', 'country: 2 to 40 characters.');
      pf.country = v;
    }
  }
  let im = null;
  try {
    im = imgs(p.p_images);
  } catch  {
    return f(400, 'BAD_FIELD', 'p_images: at most 6 paths or public URLs from the listing-images bucket.');
  }
  if (tk.length < 20) return f(400, 'PI_TOKEN_REQUIRED', 'Sign in with Pi inside Pi Browser first.');
  let m;
  try {
    const r = await fetch('https://api.minepi.com/v2/me', {
      headers: {
        Authorization: 'Bearer ' + tk
      },
      signal: AbortSignal.timeout(8000)
    });
    if (r.status === 401 || r.status === 403) return f(401, 'PI_TOKEN_INVALID', 'Sign in with Pi again inside Pi Browser.');
    if (!r.ok) return f(502, 'PI_VERIFY_BAD_RESPONSE', 'Pi answered HTTP ' + r.status + '.');
    m = await r.json();
  } catch (e) {
    return f(502, 'PI_VERIFY_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
  }
  const uid = s(m && m.uid), un = s(m && m.username) || uid;
  if (!U.test(uid)) return f(502, 'PI_VERIFY_BAD_RESPONSE', 'Pi returned no usable uid.');
  const sk = k(), url = Deno.env.get('SUPABASE_URL');
  if (!sk || !url) return f(500, 'SERVER_ERROR', 'Function is missing its keys.', 'SERVER_ERROR_CONFIG');
  const db = cc(url, sk, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
  try {
    await db.from('pi_users').upsert({
      uid,
      username: un,
      last_seen: new Date().toISOString()
    }, {
      onConflict: 'uid'
    });
    let sid = null;
    const a = await db.from('profiles').select('id').eq('pi_uid', uid).limit(1);
    if (a.error) return f(500, 'SERVER_ERROR', 'profiles read: ' + a.error.message, 'SERVER_ERROR_PROFILE');
    if (a.data && a.data.length) sid = String(a.data[0].id);
    if (!sid) {
      if (act === 'mine') return j(200, {
        ok: true,
        listings: []
      });
      if (act === 'msg-threads') return j(200, {
        ok: true,
        threads: []
      });
      if (act === 'msg-unread') return j(200, {
        ok: true,
        unread: 0
      });
      if (act === 'msg-send' || act === 'msg-list') return f(404, 'NOT_FOUND', 'No profile for this Pi account yet.');
      if (act === 'boost-approve' || act === 'boost-complete' || act === 'sale-quote' || act === 'sale-approve' || act === 'sale-complete' || act === 'sale-abandon' || act === 'feature-quote' || act === 'feature-approve' || act === 'feature-complete' || act === 'feature-abandon' || act === 'verify-quote' || act === 'verify-approve' || act === 'verify-complete' || act === 'verify-abandon' || act === 'report-create' || act === 'report-list' || act === 'report-action' || act === 'fee-settle-quote' || act === 'fee-settle-approve' || act === 'fee-settle-complete' || act === 'offer-create' || act === 'offer-respond' || act === 'offer-withdraw' || act === 'offers-list' || act === 'review-create' || act === 'review-seller' || act === 'view-count' || act === 'search-save' || act === 'search-list' || act === 'search-delete' || act === 'sale-buyers' || act === 'sale-confirm-receipt') return f(404, 'NOT_FOUND', 'No profile for this Pi account yet.');
      if (act !== 'create' && act !== 'profile') return f(404, 'NOT_FOUND', 'No listing of yours matches that id.');
      const b = await db.from('profiles').insert({
        pi_uid: uid,
        username: un,
        display_name: un,
        city: ci,
        country: co
      }).select('id').limit(1);
      if (b.error || !b.data || !b.data.length) {
        const c2 = await db.from('profiles').select('id').eq('pi_uid', uid).limit(1);
        if (c2.error || !c2.data || !c2.data.length) return f(500, 'SERVER_ERROR', 'profiles insert: ' + (b.error ? b.error.message : 'no row back'), 'SERVER_ERROR_PROFILE');
        sid = String(c2.data[0].id);
      } else sid = String(b.data[0].id);
    }
    if (act === 'profile') {
      if (!Object.keys(pf).length) {
        const rd = await db.from('profiles').select('id,username,display_name,city,country,verified,verified_until,verification_status,rating,reviews_count,created_at').eq('id', sid).limit(1);
        if (rd.error) return f(500, 'SERVER_ERROR', 'profiles read: ' + rd.error.message, 'SERVER_ERROR_PROFILE');
        if (!rd.data || !rd.data.length) return f(404, 'NOT_FOUND', 'No profile.');
        return j(200, {
          ok: true,
          profile: rd.data[0]
        });
      }
      const u1 = await db.from('profiles').update(pf).eq('id', sid).select('id,username,display_name,city,country,verified,verified_until,verification_status,rating,reviews_count,created_at').limit(1);
      if (u1.error) return f(500, 'SERVER_ERROR', 'profiles update: ' + u1.error.message, 'SERVER_ERROR_PROFILE');
      if (!u1.data || !u1.data.length) return f(404, 'NOT_FOUND', 'No profile.');
      return j(200, {
        ok: true,
        profile: u1.data[0]
      });
    }
    if (act === 'msg-send') {
      const lid = s(p.p_listing_id), bd = s(p.p_body);
      if (!U.test(lid)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
      if (!bd || bd.length > MSGMAX) return f(400, 'BAD_FIELD', 'p_body: 1 to 1000 characters.');
      const lr = await db.from('listings').select('id,seller_id,status').eq('id', lid).limit(1);
      if (lr.error) return f(500, 'SERVER_ERROR', 'listings read: ' + lr.error.message, 'SERVER_ERROR_LISTING');
      if (!lr.data || !lr.data.length) return f(404, 'LISTING_NOT_FOUND', 'That listing does not exist.');
      const L = lr.data[0];
      if (String(L.status) !== 'active') return f(409, 'LISTING_NOT_ACTIVE', 'That listing is no longer active.');
      const to = String(L.seller_id);
      if (to === sid) return f(400, 'SELF_MESSAGE', 'You cannot message yourself about your own listing.');
      const rc = await db.from('messages').select('id').eq('from_id', sid).gte('created_at', new Date(Date.now() - 36e5).toISOString()).limit(MSGRATE + 1);
      if (rc.error) return f(500, 'SERVER_ERROR', 'messages read: ' + rc.error.message, 'SERVER_ERROR_MESSAGE');
      if (rc.data && rc.data.length > MSGRATE) return f(429, 'TOO_MANY_MESSAGES', 'Too many messages this hour, try again later.');
      const ins = await db.from('messages').insert({
        listing_id: lid,
        from_id: sid,
        to_id: to,
        body: bd
      }).select('id,listing_id,from_id,to_id,body,created_at,read_at').limit(1);
      if (ins.error) return f(500, 'SERVER_ERROR', 'messages insert: ' + ins.error.message, 'SERVER_ERROR_MESSAGE');
      const M = ins.data && ins.data.length ? ins.data[0] : null;
      if (!M) return f(500, 'SERVER_ERROR', 'No message row back.', 'SERVER_ERROR_MESSAGE');
      return j(200, {
        ok: true,
        message: M
      });
    }
    if (act === 'msg-threads') {
      const mm = await db.from('messages').select('id,listing_id,from_id,to_id,body,created_at,read_at').or('from_id.eq.' + sid + ',to_id.eq.' + sid).order('created_at', {
        ascending: false
      }).limit(400);
      if (mm.error) return f(500, 'SERVER_ERROR', 'messages read: ' + mm.error.message, 'SERVER_ERROR_MESSAGE');
      const rows = mm.data || [];
      const map = new Map();
      for (const r of rows){
        const other = String(r.from_id) === sid ? String(r.to_id) : String(r.from_id);
        const key = String(r.listing_id) + '|' + other;
        let t = map.get(key);
        if (!t) {
          t = {
            listing_id: String(r.listing_id),
            other_id: other,
            last_message: String(r.body),
            last_at: r.created_at,
            last_from_me: String(r.from_id) === sid,
            unread: 0
          };
          map.set(key, t);
        }
        if (String(r.to_id) === sid && !r.read_at) t.unread++;
      }
      const threads = Array.from(map.values()).slice(0, 50);
      const lids = Array.from(new Set(threads.map((t)=>t.listing_id))), oids = Array.from(new Set(threads.map((t)=>t.other_id)));
      const titles = {}, names = {};
      if (lids.length) {
        const q1 = await db.from('listings').select('id,title,status').in('id', lids).limit(50);
        if (!q1.error && q1.data) for (const x of q1.data)titles[String(x.id)] = {
          title: x.title,
          status: x.status
        };
      }
      if (oids.length) {
        const q2 = await db.from('profiles').select('id,display_name,username').in('id', oids).limit(50);
        if (!q2.error && q2.data) for (const x of q2.data)names[String(x.id)] = s(x.display_name) || s(x.username) || '';
      }
      for (const t of threads){
        const L = titles[t.listing_id] || {};
        t.listing_title = L.title || '';
        t.listing_status = L.status || '';
        t.other_name = names[t.other_id] || '';
      }
      return j(200, {
        ok: true,
        threads
      });
    }
    if (act === 'msg-list') {
      const lid = s(p.p_listing_id), oth = s(p.p_other_id);
      if (!U.test(lid)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
      if (!U.test(oth)) return f(400, 'BAD_FIELD', 'Send p_other_id.');
      const lim = Math.min(50, Math.max(1, Math.trunc(n(p.p_limit)) || 30));
      let qq = db.from('messages').select('id,listing_id,from_id,to_id,body,created_at,read_at').eq('listing_id', lid).or('and(from_id.eq.' + sid + ',to_id.eq.' + oth + '),and(from_id.eq.' + oth + ',to_id.eq.' + sid + ')').order('created_at', {
        ascending: false
      }).limit(lim + 1);
      const bef = s(p.p_before);
      if (bef) qq = qq.lt('created_at', bef);
      const g = await qq;
      if (g.error) return f(500, 'SERVER_ERROR', 'messages read: ' + g.error.message, 'SERVER_ERROR_MESSAGE');
      let list = g.data || [];
      const has = list.length > lim;
      if (has) list = list.slice(0, lim);
      const msgs = list.map((r)=>({
          id: r.id,
          from_id: r.from_id,
          to_id: r.to_id,
          body: r.body,
          created_at: r.created_at,
          read_at: r.read_at,
          mine: String(r.from_id) === sid
        })).reverse();
      const u = await db.from('messages').update({
        read_at: new Date().toISOString()
      }).eq('listing_id', lid).eq('from_id', oth).eq('to_id', sid).is('read_at', null);
      if (u.error) return f(500, 'SERVER_ERROR', 'messages update: ' + u.error.message, 'SERVER_ERROR_MESSAGE');
      return j(200, {
        ok: true,
        listing_id: lid,
        other_id: oth,
        messages: msgs,
        has_more: has,
        next_before: has && list.length ? list[list.length - 1].created_at : null
      });
    }
    if (act === 'msg-unread') {
      const c = await db.from('messages').select('id').eq('to_id', sid).is('read_at', null).limit(1000);
      if (c.error) return f(500, 'SERVER_ERROR', 'messages read: ' + c.error.message, 'SERVER_ERROR_MESSAGE');
      return j(200, {
        ok: true,
        unread: (c.data || []).length
      });
    }
    if (act === 'feature-quote' || act === 'feature-approve' || act === 'feature-complete' || act === 'feature-abandon') {
      const lid1 = s(p.p_listing_id), pid1 = s(p.p_payment_id);
      if (act === 'feature-abandon') {
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(pid1)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
        const ab1 = await db.from('feature_fees').update({
          status: 'cancelled',
          updated_at: new Date().toISOString()
        }).eq('payment_id', pid1).eq('seller_id', sid).eq('status', 'approved').select('payment_id').limit(1);
        if (ab1.error) return f(500, 'SERVER_ERROR', 'feature_fees update: ' + ab1.error.message, 'SERVER_ERROR_FEATURE');
        return j(200, {
          ok: true,
          payment_id: pid1,
          cancelled: !!(ab1.data && ab1.data.length)
        });
      }
      if (!U.test(lid1)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
      const lr1 = await db.from('listings').select('id,seller_id,status,kind,title,price_pi,boosted_until').eq('id', lid1).limit(1);
      if (lr1.error) return f(500, 'SERVER_ERROR', 'listings read: ' + lr1.error.message, 'SERVER_ERROR_LISTING');
      if (!lr1.data || !lr1.data.length) return f(404, 'LISTING_NOT_FOUND', 'That listing does not exist.');
      const L1 = lr1.data[0];
      if (String(L1.seller_id) !== sid) return f(403, 'NOT_YOUR_LISTING', 'Only the seller can feature this listing.');
      if (String(L1.kind) !== 'sale') return f(400, 'NOT_A_SALE', 'Adoption listings carry no price, so there is no 5% amount to charge.');
      const price1 = Number(L1.price_pi) || 0;
      if (price1 <= 0) return f(400, 'PRICE_REQUIRED', 'Set a price above 0 Pi before featuring it.');
      const fee1 = featureFee(price1);
      const until1 = L1.boosted_until && new Date(L1.boosted_until).getTime() > Date.now() ? new Date(L1.boosted_until).toISOString() : null;
      if (act === 'feature-quote') {
        const owf = await owedFee(db, sid);
        if (owf) return f(409, 'FEE_OWED', 'Settle the owed sale fee of ' + String(owf.fee_pi) + ' Pi on listing ' + String(owf.listing_id) + ' before featuring a listing.');
        if (String(L1.status) !== 'active') return f(409, 'LISTING_NOT_ACTIVE', 'That listing is no longer active.');
        const cl1 = await db.from('feature_fees').update({
          status: 'cancelled',
          updated_at: new Date().toISOString()
        }).eq('listing_id', lid1).eq('status', 'approved').lt('created_at', new Date(Date.now() - 36e5).toISOString());
        if (cl1.error) return f(500, 'SERVER_ERROR', 'feature_fees update: ' + cl1.error.message, 'SERVER_ERROR_FEATURE');
        return j(200, {
          ok: true,
          listing_id: lid1,
          title: s(L1.title),
          price_pi: price1,
          fee_pct: FEATURE_PCT,
          fee_pi: fee1,
          days: FEATURE_DAYS,
          memo: featureMemo(L1.title),
          featured_until: until1
        });
      }
      if (act === 'feature-approve') {
        const owf = await owedFee(db, sid);
        if (owf) return f(409, 'FEE_OWED', 'Settle the owed sale fee of ' + String(owf.fee_pi) + ' Pi on listing ' + String(owf.listing_id) + ' before featuring a listing.');
        if (String(L1.status) !== 'active') return f(409, 'LISTING_NOT_ACTIVE', 'That listing is no longer active.');
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(pid1)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
        const ex1 = await db.from('feature_fees').select('payment_id,listing_id,status,fee_pi').eq('payment_id', pid1).limit(1);
        if (ex1.error) return f(500, 'SERVER_ERROR', 'feature_fees read: ' + ex1.error.message, 'SERVER_ERROR_FEATURE');
        if (ex1.data && ex1.data.length) {
          const E1 = ex1.data[0];
          if (String(E1.listing_id) !== lid1) return f(409, 'PAYMENT_IN_USE', 'That payment belongs to another listing.');
          if (String(E1.status) === 'cancelled') return f(409, 'PAYMENT_CANCELLED', 'That payment was cancelled.');
          return j(200, {
            ok: true,
            already: true,
            payment_id: pid1,
            listing_id: lid1,
            status: String(E1.status),
            fee_pi: Number(E1.fee_pi),
            price_pi: price1
          });
        }
        const br2 = await db.rpc('pi_api_key');
        if (br2.error || !br2.data) return f(500, 'SERVER_ERROR', 'pi_api_key: ' + (br2.error ? br2.error.message : 'empty'), 'SERVER_ERROR_CONFIG');
        const KEY2 = String(br2.data);
        const PA2 = 'https://api.minepi.com/v2/payments/' + pid1;
        let dto1 = null;
        try {
          const r = await fetch(PA2, {
            headers: {
              Authorization: 'Key ' + KEY2
            },
            signal: AbortSignal.timeout(8000)
          });
          if (r.status === 404) return f(404, 'PAYMENT_NOT_FOUND', 'Pi does not know that payment.');
          if (!r.ok) return f(502, 'PI_PAYMENT_BAD_RESPONSE', 'Pi answered HTTP ' + r.status + '.');
          dto1 = await r.json();
        } catch (e) {
          return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
        }
        const amt1 = Number(dto1 && dto1.amount);
        if (!near(amt1, fee1)) return f(400, 'AMOUNT_MISMATCH', 'This payment is ' + String(amt1) + ' Pi; the 5% feature fee on ' + String(price1) + ' Pi is ' + String(fee1) + ' Pi.');
        const md1 = dto1 && dto1.metadata || {};
        if (s(md1.kind) !== 'feature' || s(md1.listing_id) !== lid1) return f(400, 'METADATA_MISMATCH', 'That payment was not created for featuring this listing.');
        if (dto1 && dto1.user_uid && String(dto1.user_uid) !== uid) return f(403, 'NOT_YOUR_PAYMENT', 'That payment belongs to another pioneer.');
        const st1 = dto1 && dto1.status || {};
        if (st1.cancelled || st1.user_cancelled) return f(409, 'PAYMENT_CANCELLED', 'That payment was cancelled.');
        try {
          const r2 = await fetch(PA2 + '/approve', {
            method: 'POST',
            headers: {
              Authorization: 'Key ' + KEY2,
              'Content-Type': 'application/json'
            },
            body: '{}',
            signal: AbortSignal.timeout(8000)
          });
          if (!r2.ok) {
            const t = await r2.text();
            return f(502, 'PI_APPROVE_FAILED', 'Pi refused the approval (' + r2.status + '): ' + t.slice(0, 120));
          }
        } catch (e) {
          return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
        }
        const ins1 = await db.from('feature_fees').insert({
          listing_id: lid1,
          seller_id: sid,
          seller_uid: uid,
          listing_price_pi: price1,
          fee_pct: FEATURE_PCT,
          fee_pi: fee1,
          days: FEATURE_DAYS,
          payment_id: pid1,
          status: 'approved',
          memo: featureMemo(L1.title)
        }).select('payment_id').limit(1);
        if (ins1.error) return f(500, 'SERVER_ERROR', 'feature_fees insert: ' + ins1.error.message, 'SERVER_ERROR_FEATURE');
        return j(200, {
          ok: true,
          payment_id: pid1,
          listing_id: lid1,
          price_pi: price1,
          fee_pi: fee1,
          fee_pct: FEATURE_PCT,
          days: FEATURE_DAYS,
          status: 'approved'
        });
      }
      const tx1 = s(p.p_txid);
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(pid1)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
      if (!tx1) return f(400, 'TXID_REQUIRED', 'Send p_txid.');
      const pr1 = await db.from('feature_fees').select('payment_id,listing_id,seller_id,status,fee_pi,listing_price_pi').eq('payment_id', pid1).limit(1);
      if (pr1.error) return f(500, 'SERVER_ERROR', 'feature_fees read: ' + pr1.error.message, 'SERVER_ERROR_FEATURE');
      if (!pr1.data || !pr1.data.length) return f(404, 'PAYMENT_NOT_FOUND', 'Approve the payment first.');
      const P1 = pr1.data[0];
      if (String(P1.seller_id) !== sid) return f(403, 'NOT_YOUR_PAYMENT', 'That payment belongs to another pioneer.');
      const lidF = String(P1.listing_id);
      if (String(P1.status) === 'completed') {
        const lr7 = await db.from('listings').select('boosted_until').eq('id', lidF).limit(1);
        return j(200, {
          ok: true,
          already: true,
          payment_id: pid1,
          listing_id: lidF,
          fee_pi: Number(P1.fee_pi),
          price_pi: Number(P1.listing_price_pi),
          featured_until: lr7.data && lr7.data.length ? lr7.data[0].boosted_until : null
        });
      }
      if (String(P1.status) !== 'approved') return f(409, 'PAYMENT_STATE', 'That fee is ' + String(P1.status) + ', it cannot be completed.');
      const br3 = await db.rpc('pi_api_key');
      if (br3.error || !br3.data) return f(500, 'SERVER_ERROR', 'pi_api_key: ' + (br3.error ? br3.error.message : 'empty'), 'SERVER_ERROR_CONFIG');
      const KEY3 = String(br3.data);
      const PA3 = 'https://api.minepi.com/v2/payments/' + pid1;
      try {
        const r3 = await fetch(PA3 + '/complete', {
          method: 'POST',
          headers: {
            Authorization: 'Key ' + KEY3,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            txid: tx1
          }),
          signal: AbortSignal.timeout(8000)
        });
        if (!r3.ok) {
          const t = await r3.text();
          return f(502, 'PI_COMPLETE_FAILED', 'Pi refused the completion (' + r3.status + '): ' + t.slice(0, 120));
        }
      } catch (e) {
        return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
      }
      const lr5 = await db.from('listings').select('boosted_until').eq('id', lidF).limit(1);
      if (lr5.error) return f(500, 'SERVER_ERROR', 'listings read: ' + lr5.error.message, 'SERVER_ERROR_LISTING');
      const cur1 = lr5.data && lr5.data.length && lr5.data[0].boosted_until ? new Date(lr5.data[0].boosted_until).getTime() : 0;
      const until2 = new Date(Math.max(Date.now(), cur1) + FEATURE_DAYS * 864e5).toISOString();
      const now2 = new Date().toISOString();
      const cl2 = await db.from('feature_fees').update({
        status: 'completed',
        txid: tx1,
        featured_until: until2,
        completed_at: now2,
        updated_at: now2
      }).eq('payment_id', pid1).eq('status', 'approved').select('payment_id').limit(1);
      if (cl2.error) return f(500, 'SERVER_ERROR', 'feature_fees update: ' + cl2.error.message, 'SERVER_ERROR_FEATURE');
      if (!cl2.data || !cl2.data.length) {
        const again1 = await db.from('feature_fees').select('status,featured_until').eq('payment_id', pid1).limit(1);
        if (again1.data && again1.data.length && String(again1.data[0].status) === 'completed') return j(200, {
          ok: true,
          already: true,
          payment_id: pid1,
          listing_id: lidF,
          fee_pi: Number(P1.fee_pi),
          price_pi: Number(P1.listing_price_pi),
          featured_until: again1.data[0].featured_until
        });
        return f(409, 'PAYMENT_STATE', 'The fee could not be marked completed.');
      }
      const up1 = await db.from('listings').update({
        boosted_until: until2,
        updated_at: now2
      }).eq('id', lidF).eq('seller_id', sid).select('id,boosted_until').limit(1);
      if (up1.error) return f(500, 'SERVER_ERROR', 'listings update: ' + up1.error.message, 'SERVER_ERROR_LISTING');
      return j(200, {
        ok: true,
        payment_id: pid1,
        listing_id: lidF,
        price_pi: Number(P1.listing_price_pi),
        fee_pi: Number(P1.fee_pi),
        status: 'completed',
        featured: true,
        featured_until: until2
      });
    }
    if (act === 'verify-quote' || act === 'verify-approve' || act === 'verify-complete' || act === 'verify-abandon') {
      const pidV = s(p.p_payment_id);
      const curV = await db.from('profiles').select('verified,verified_until').eq('id', sid).limit(1);
      if (curV.error) return f(500, 'SERVER_ERROR', 'profiles read: ' + curV.error.message, 'SERVER_ERROR_VERIFY');
      const rawV = curV.data && curV.data.length ? curV.data[0].verified_until : null;
      const untilV0 = rawV && new Date(rawV).getTime() > Date.now() ? new Date(rawV).toISOString() : null;
      if (act === 'verify-abandon') {
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(pidV)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
        const abV = await db.from('pi_payments').update({
          status: 'cancelled',
          updated_at: new Date().toISOString()
        }).eq('payment_id', pidV).eq('seller_id', sid).eq('status', 'approved').select('payment_id').limit(1);
        if (abV.error) return f(500, 'SERVER_ERROR', 'pi_payments update: ' + abV.error.message, 'SERVER_ERROR_VERIFY');
        return j(200, {
          ok: true,
          payment_id: pidV,
          cancelled: !!(abV.data && abV.data.length)
        });
      }
      if (act === 'verify-quote') return j(200, {
        ok: true,
        price_pi: VERIFY_FEE,
        fee_pct: 0,
        fee_pi: VERIFY_FEE,
        days: VERIFY_DAYS,
        memo: verifyMemo(),
        verified_until: untilV0
      });
      if (act === 'verify-approve') {
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(pidV)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
        const exV = await db.from('pi_payments').select('payment_id,status,amount_pi').eq('payment_id', pidV).limit(1);
        if (exV.error) return f(500, 'SERVER_ERROR', 'pi_payments read: ' + exV.error.message, 'SERVER_ERROR_VERIFY');
        if (exV.data && exV.data.length) {
          const EV = exV.data[0];
          if (String(EV.status) === 'cancelled') return f(409, 'PAYMENT_CANCELLED', 'That payment was cancelled.');
          return j(200, {
            ok: true,
            already: true,
            payment_id: pidV,
            fee_pi: Number(EV.amount_pi) || VERIFY_FEE,
            verified_until: untilV0
          });
        }
        const brV = await db.rpc('pi_api_key');
        if (brV.error || !brV.data) return f(500, 'SERVER_ERROR', 'pi_api_key: ' + (brV.error ? brV.error.message : 'empty'), 'SERVER_ERROR_CONFIG');
        const KEYV = String(brV.data);
        const PAV = 'https://api.minepi.com/v2/payments/' + pidV;
        let dtoV = null;
        try {
          const r = await fetch(PAV, {
            headers: {
              Authorization: 'Key ' + KEYV
            },
            signal: AbortSignal.timeout(8000)
          });
          if (r.status === 404) return f(404, 'PAYMENT_NOT_FOUND', 'Pi does not know that payment.');
          if (!r.ok) return f(502, 'PI_PAYMENT_BAD_RESPONSE', 'Pi answered HTTP ' + r.status + '.');
          dtoV = await r.json();
        } catch (e) {
          return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
        }
        const amtV = Number(dtoV && dtoV.amount);
        if (!near(amtV, VERIFY_FEE)) return f(400, 'AMOUNT_MISMATCH', 'This payment is ' + String(amtV) + ' Pi; membership costs ' + String(VERIFY_FEE) + ' Pi a year.');
        const mdV = dtoV && dtoV.metadata || {};
        if (s(mdV.kind) !== 'verification') return f(400, 'METADATA_MISMATCH', 'That payment was not created for account verification.');
        if (dtoV && dtoV.user_uid && String(dtoV.user_uid) !== uid) return f(403, 'NOT_YOUR_PAYMENT', 'That payment belongs to another pioneer.');
        const stV = dtoV && dtoV.status || {};
        if (stV.cancelled || stV.user_cancelled) return f(409, 'PAYMENT_CANCELLED', 'That payment was cancelled.');
        try {
          const r2 = await fetch(PAV + '/approve', {
            method: 'POST',
            headers: {
              Authorization: 'Key ' + KEYV,
              'Content-Type': 'application/json'
            },
            body: '{}',
            signal: AbortSignal.timeout(8000)
          });
          if (!r2.ok) {
            const t = await r2.text();
            return f(502, 'PI_APPROVE_FAILED', 'Pi refused the approval (' + r2.status + '): ' + t.slice(0, 120));
          }
        } catch (e) {
          return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
        }
        const insV = await db.from('pi_payments').insert({
          payment_id: pidV,
          listing_id: null,
          listing_title: 'Account verification',
          seller_id: sid,
          buyer_uid: uid,
          amount_pi: VERIFY_FEE,
          status: 'approved',
          memo: verifyMemo()
        }).select('payment_id').limit(1);
        if (insV.error) return f(500, 'SERVER_ERROR', 'pi_payments insert: ' + insV.error.message, 'SERVER_ERROR_VERIFY');
        return j(200, {
          ok: true,
          payment_id: pidV,
          fee_pi: VERIFY_FEE,
          fee_pct: 0,
          days: VERIFY_DAYS,
          status: 'approved',
          verified_until: untilV0
        });
      }
      const txV = s(p.p_txid);
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(pidV)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
      if (!txV) return f(400, 'TXID_REQUIRED', 'Send p_txid.');
      const prV = await db.from('pi_payments').select('payment_id,seller_id,status,amount_pi').eq('payment_id', pidV).limit(1);
      if (prV.error) return f(500, 'SERVER_ERROR', 'pi_payments read: ' + prV.error.message, 'SERVER_ERROR_VERIFY');
      if (!prV.data || !prV.data.length) return f(404, 'PAYMENT_NOT_FOUND', 'Approve the payment first.');
      const PV = prV.data[0];
      if (String(PV.seller_id) !== sid) return f(403, 'NOT_YOUR_PAYMENT', 'That payment belongs to another pioneer.');
      if (String(PV.status) === 'completed') return j(200, {
        ok: true,
        already: true,
        payment_id: pidV,
        fee_pi: Number(PV.amount_pi) || VERIFY_FEE,
        verified: true,
        verified_until: untilV0
      });
      if (String(PV.status) !== 'approved') return f(409, 'PAYMENT_STATE', 'That fee is ' + String(PV.status) + ', it cannot be completed.');
      const brV2 = await db.rpc('pi_api_key');
      if (brV2.error || !brV2.data) return f(500, 'SERVER_ERROR', 'pi_api_key: ' + (brV2.error ? brV2.error.message : 'empty'), 'SERVER_ERROR_CONFIG');
      const KEYV2 = String(brV2.data);
      const PAV2 = 'https://api.minepi.com/v2/payments/' + pidV;
      try {
        const r3 = await fetch(PAV2 + '/complete', {
          method: 'POST',
          headers: {
            Authorization: 'Key ' + KEYV2,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            txid: txV
          }),
          signal: AbortSignal.timeout(8000)
        });
        if (!r3.ok) {
          const t = await r3.text();
          return f(502, 'PI_COMPLETE_FAILED', 'Pi refused the completion (' + r3.status + '): ' + t.slice(0, 120));
        }
      } catch (e) {
        return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
      }
      const baseV = untilV0 ? new Date(untilV0).getTime() : Date.now();
      const untilV = new Date(Math.max(Date.now(), baseV) + VERIFY_DAYS * 864e5).toISOString();
      const nowV = new Date().toISOString();
      const upV = await db.from('profiles').update({
        verified: true,
        verified_until: untilV
      }).eq('id', sid).select('id,verified,verified_until').limit(1);
      if (upV.error) return f(500, 'SERVER_ERROR', 'profiles update: ' + upV.error.message, 'SERVER_ERROR_VERIFY');
      const clV = await db.from('pi_payments').update({
        status: 'completed',
        txid: txV,
        updated_at: nowV
      }).eq('payment_id', pidV).eq('status', 'approved').select('payment_id').limit(1);
      if (clV.error) return f(500, 'SERVER_ERROR', 'pi_payments update: ' + clV.error.message, 'SERVER_ERROR_VERIFY');
      return j(200, {
        ok: true,
        payment_id: pidV,
        fee_pi: Number(PV.amount_pi) || VERIFY_FEE,
        status: 'completed',
        verified: true,
        verified_until: untilV
      });
    }
    if (act === 'sale-quote' || act === 'sale-approve' || act === 'sale-complete' || act === 'sale-abandon') {
      const lid0 = s(p.p_listing_id), pid0 = s(p.p_payment_id);
      if (act === 'sale-abandon') {
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(pid0)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
        const ab = await db.from('sale_fees').update({
          status: 'cancelled',
          updated_at: new Date().toISOString()
        }).eq('payment_id', pid0).eq('seller_id', sid).eq('status', 'approved').select('payment_id').limit(1);
        if (ab.error) return f(500, 'SERVER_ERROR', 'sale_fees update: ' + ab.error.message, 'SERVER_ERROR_SALE');
        return j(200, {
          ok: true,
          payment_id: pid0,
          cancelled: !!(ab.data && ab.data.length)
        });
      }
      if (!U.test(lid0)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
      const lr0 = await db.from('listings').select('id,seller_id,status,kind,title,price_pi').eq('id', lid0).limit(1);
      if (lr0.error) return f(500, 'SERVER_ERROR', 'listings read: ' + lr0.error.message, 'SERVER_ERROR_LISTING');
      if (!lr0.data || !lr0.data.length) return f(404, 'LISTING_NOT_FOUND', 'That listing does not exist.');
      const L0 = lr0.data[0];
      if (String(L0.seller_id) !== sid) return f(403, 'NOT_YOUR_LISTING', 'Only the seller can complete the sale.');
      if (String(L0.kind) !== 'sale') return f(400, 'NOT_A_SALE', 'Adoption listings are free and carry no fee.');
      const price0 = Number(L0.price_pi) || 0;
      if (price0 <= 0) return f(400, 'PRICE_REQUIRED', 'Set a price above 0 Pi before marking it sold.');
      const bp0 = await basePrice(db, lid0, price0);
      const sp0 = bp0.price;
      const fee0 = saleFee(sp0);
      const bvA = await buyerFromThread(db, lid0, sid, s(p.p_buyer_id));
      if (!bvA.ok) return bvA.res;
      if (act === 'sale-quote') {
        const cl = await db.from('sale_fees').update({
          status: 'cancelled',
          updated_at: new Date().toISOString()
        }).eq('listing_id', lid0).eq('status', 'approved').lt('created_at', new Date(Date.now() - 36e5).toISOString());
        if (cl.error) return f(500, 'SERVER_ERROR', 'sale_fees update: ' + cl.error.message, 'SERVER_ERROR_SALE');
        const done = await db.from('sale_fees').select('id').eq('listing_id', lid0).eq('status', 'completed').limit(1);
        if (done.error) return f(500, 'SERVER_ERROR', 'sale_fees read: ' + done.error.message, 'SERVER_ERROR_SALE');
        if (done.data && done.data.length) return f(409, 'ALREADY_SOLD', 'This listing is already sold.');
        if (String(L0.status) !== 'active') return f(409, 'LISTING_NOT_ACTIVE', 'That listing is no longer active.');
        return j(200, {
          ok: true,
          listing_id: lid0,
          title: s(L0.title),
          price_pi: sp0,
          fee_pct: SALE_PCT,
          fee_pi: fee0,
          memo: saleMemo(L0.title)
        });
      }
      if (act === 'sale-approve') {
        if (String(L0.status) !== 'active') return f(409, 'LISTING_NOT_ACTIVE', 'That listing is no longer active.');
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(pid0)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
        const ex0 = await db.from('sale_fees').select('payment_id,listing_id,status,fee_pi').eq('payment_id', pid0).limit(1);
        if (ex0.error) return f(500, 'SERVER_ERROR', 'sale_fees read: ' + ex0.error.message, 'SERVER_ERROR_SALE');
        if (ex0.data && ex0.data.length) {
          const E0 = ex0.data[0];
          if (String(E0.listing_id) !== lid0) return f(409, 'PAYMENT_IN_USE', 'That payment belongs to another listing.');
          if (String(E0.status) === 'cancelled') return f(409, 'PAYMENT_CANCELLED', 'That payment was cancelled.');
          return j(200, {
            ok: true,
            already: true,
            payment_id: pid0,
            listing_id: lid0,
            status: String(E0.status),
            fee_pi: Number(E0.fee_pi),
            price_pi: sp0
          });
        }
        const br0 = await db.rpc('pi_api_key');
        if (br0.error || !br0.data) return f(500, 'SERVER_ERROR', 'pi_api_key: ' + (br0.error ? br0.error.message : 'empty'), 'SERVER_ERROR_CONFIG');
        const KEY0 = String(br0.data);
        const PA0 = 'https://api.minepi.com/v2/payments/' + pid0;
        let dto0 = null;
        try {
          const r = await fetch(PA0, {
            headers: {
              Authorization: 'Key ' + KEY0
            },
            signal: AbortSignal.timeout(8000)
          });
          if (r.status === 404) return f(404, 'PAYMENT_NOT_FOUND', 'Pi does not know that payment.');
          if (!r.ok) return f(502, 'PI_PAYMENT_BAD_RESPONSE', 'Pi answered HTTP ' + r.status + '.');
          dto0 = await r.json();
        } catch (e) {
          return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
        }
        const amt0 = Number(dto0 && dto0.amount);
        if (!near(amt0, fee0)) return f(400, 'AMOUNT_MISMATCH', 'This payment is ' + String(amt0) + ' Pi; the 1% fee on ' + String(sp0) + ' Pi is ' + String(fee0) + ' Pi.');
        const md0 = dto0 && dto0.metadata || {};
        if (s(md0.kind) !== 'sale_fee' || s(md0.listing_id) !== lid0) return f(400, 'METADATA_MISMATCH', 'That payment was not created for this sale.');
        if (dto0 && dto0.user_uid && String(dto0.user_uid) !== uid) return f(403, 'NOT_YOUR_PAYMENT', 'That payment belongs to another pioneer.');
        const st0 = dto0 && dto0.status || {};
        if (st0.cancelled || st0.user_cancelled) return f(409, 'PAYMENT_CANCELLED', 'That payment was cancelled.');
        try {
          const r2 = await fetch(PA0 + '/approve', {
            method: 'POST',
            headers: {
              Authorization: 'Key ' + KEY0,
              'Content-Type': 'application/json'
            },
            body: '{}',
            signal: AbortSignal.timeout(8000)
          });
          if (!r2.ok) {
            const t = await r2.text();
            return f(502, 'PI_APPROVE_FAILED', 'Pi refused the approval (' + r2.status + '): ' + t.slice(0, 120));
          }
        } catch (e) {
          return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
        }
        const ins0 = await db.from('sale_fees').insert({
          listing_id: lid0,
          seller_id: sid,
          seller_uid: uid,
          sale_price_pi: sp0,
          fee_pct: SALE_PCT,
          fee_pi: fee0,
          buyer_id: bvA.buyer || null,
          payment_id: pid0,
          status: 'approved',
          memo: saleMemo(L0.title)
        }).select('payment_id').limit(1);
        if (ins0.error) return f(500, 'SERVER_ERROR', 'sale_fees insert: ' + ins0.error.message, 'SERVER_ERROR_SALE');
        return j(200, {
          ok: true,
          payment_id: pid0,
          listing_id: lid0,
          price_pi: sp0,
          fee_pi: fee0,
          fee_pct: SALE_PCT,
          status: 'approved'
        });
      }
      const tx0 = s(p.p_txid);
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(pid0)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
      if (!tx0) return f(400, 'TXID_REQUIRED', 'Send p_txid.');
      const pr0 = await db.from('sale_fees').select('payment_id,listing_id,seller_id,status,fee_pi,sale_price_pi').eq('payment_id', pid0).limit(1);
      if (pr0.error) return f(500, 'SERVER_ERROR', 'sale_fees read: ' + pr0.error.message, 'SERVER_ERROR_SALE');
      if (!pr0.data || !pr0.data.length) return f(404, 'PAYMENT_NOT_FOUND', 'Approve the payment first.');
      const P0 = pr0.data[0];
      if (String(P0.seller_id) !== sid) return f(403, 'NOT_YOUR_PAYMENT', 'That payment belongs to another pioneer.');
      const lidP = String(P0.listing_id);
      if (String(P0.status) === 'completed') {
        const lr9 = await db.from('listings').select('status').eq('id', lidP).limit(1);
        return j(200, {
          ok: true,
          already: true,
          sold: true,
          payment_id: pid0,
          listing_id: lidP,
          fee_pi: Number(P0.fee_pi),
          price_pi: Number(P0.sale_price_pi),
          listing_status: lr9.data && lr9.data.length ? String(lr9.data[0].status) : ''
        });
      }
      if (String(P0.status) !== 'approved') return f(409, 'PAYMENT_STATE', 'That fee is ' + String(P0.status) + ', it cannot be completed.');
      const br1 = await db.rpc('pi_api_key');
      if (br1.error || !br1.data) return f(500, 'SERVER_ERROR', 'pi_api_key: ' + (br1.error ? br1.error.message : 'empty'), 'SERVER_ERROR_CONFIG');
      const KEY1 = String(br1.data);
      const PA1 = 'https://api.minepi.com/v2/payments/' + pid0;
      try {
        const r3 = await fetch(PA1 + '/complete', {
          method: 'POST',
          headers: {
            Authorization: 'Key ' + KEY1,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            txid: tx0
          }),
          signal: AbortSignal.timeout(8000)
        });
        if (!r3.ok) {
          const t = await r3.text();
          return f(502, 'PI_COMPLETE_FAILED', 'Pi refused the completion (' + r3.status + '): ' + t.slice(0, 120));
        }
      } catch (e) {
        return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
      }
      const now1 = new Date().toISOString();
      const cl0 = await db.from('sale_fees').update({
        status: 'completed',
        txid: tx0,
        completed_at: now1,
        updated_at: now1
      }).eq('payment_id', pid0).eq('status', 'approved').select('payment_id').limit(1);
      if (cl0.error) return f(500, 'SERVER_ERROR', 'sale_fees update: ' + cl0.error.message, 'SERVER_ERROR_SALE');
      if (!cl0.data || !cl0.data.length) {
        const again = await db.from('sale_fees').select('status').eq('payment_id', pid0).limit(1);
        if (again.data && again.data.length && String(again.data[0].status) === 'completed') {
          const lr8 = await db.from('listings').select('status').eq('id', lidP).limit(1);
          return j(200, {
            ok: true,
            already: true,
            sold: true,
            payment_id: pid0,
            listing_id: lidP,
            fee_pi: Number(P0.fee_pi),
            price_pi: Number(P0.sale_price_pi),
            listing_status: lr8.data && lr8.data.length ? String(lr8.data[0].status) : ''
          });
        }
        return f(409, 'PAYMENT_STATE', 'The fee could not be marked completed.');
      }
      const sold0 = await db.from('listings').update({
        status: 'sold',
        updated_at: now1
      }).eq('id', lidP).eq('seller_id', sid).eq('status', 'active').select('id').limit(1);
      if (sold0.error) return f(500, 'SERVER_ERROR', 'listings update: ' + sold0.error.message, 'SERVER_ERROR_LISTING');
      const isSold = !!(sold0.data && sold0.data.length);
      return j(200, {
        ok: true,
        payment_id: pid0,
        listing_id: lidP,
        price_pi: Number(P0.sale_price_pi),
        fee_pi: Number(P0.fee_pi),
        status: 'completed',
        sold: isSold,
        listing_status: isSold ? 'sold' : 'not_active'
      });
    }
    if (act === 'boost-approve' || act === 'boost-complete') {
      const pid = s(p.p_payment_id);
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(pid)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
      const br = await db.rpc('pi_api_key');
      if (br.error || !br.data) return f(500, 'SERVER_ERROR', 'pi_api_key: ' + (br.error ? br.error.message : 'empty'), 'SERVER_ERROR_CONFIG');
      const KEY = String(br.data);
      const PA = 'https://api.minepi.com/v2/payments/' + pid;
      if (act === 'boost-approve') {
        const lid = s(p.p_listing_id);
        if (!U.test(lid)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
        const lr = await db.from('listings').select('id,seller_id,status,title,boosted_until').eq('id', lid).limit(1);
        if (lr.error) return f(500, 'SERVER_ERROR', 'listings read: ' + lr.error.message, 'SERVER_ERROR_LISTING');
        if (!lr.data || !lr.data.length) return f(404, 'LISTING_NOT_FOUND', 'That listing does not exist.');
        const L = lr.data[0];
        if (String(L.seller_id) !== sid) return f(403, 'NOT_YOUR_LISTING', 'Only the seller can boost this listing.');
        if (String(L.status) !== 'active') return f(409, 'LISTING_NOT_ACTIVE', 'That listing is no longer active.');
        const ex = await db.from('pi_payments').select('payment_id,listing_id,status').eq('payment_id', pid).limit(1);
        if (ex.error) return f(500, 'SERVER_ERROR', 'pi_payments read: ' + ex.error.message, 'SERVER_ERROR_PAYMENT');
        if (ex.data && ex.data.length) {
          const E = ex.data[0];
          if (String(E.listing_id) !== lid) return f(409, 'PAYMENT_IN_USE', 'That payment belongs to another listing.');
          return j(200, {
            ok: true,
            already: true,
            payment_id: pid,
            listing_id: lid,
            status: String(E.status),
            amount_pi: BOOST_PI
          });
        }
        let dto = null;
        try {
          const r = await fetch(PA, {
            headers: {
              Authorization: 'Key ' + KEY
            },
            signal: AbortSignal.timeout(8000)
          });
          if (r.status === 404) return f(404, 'PAYMENT_NOT_FOUND', 'Pi does not know that payment.');
          if (!r.ok) return f(502, 'PI_PAYMENT_BAD_RESPONSE', 'Pi answered HTTP ' + r.status + '.');
          dto = await r.json();
        } catch (e) {
          return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
        }
        const amt = Number(dto && dto.amount);
        if (!(amt === BOOST_PI)) return f(400, 'AMOUNT_MISMATCH', 'This payment is ' + String(amt) + ' Pi, the boost costs ' + BOOST_PI + ' Pi.');
        const md = dto && dto.metadata || {};
        if (s(md.listing_id) !== lid) return f(400, 'METADATA_MISMATCH', 'That payment was not created for this listing.');
        if (dto && dto.user_uid && String(dto.user_uid) !== uid) return f(403, 'NOT_YOUR_PAYMENT', 'That payment belongs to another pioneer.');
        const stt = dto && dto.status || {};
        if (stt.cancelled || stt.user_cancelled) return f(409, 'PAYMENT_CANCELLED', 'That payment was cancelled.');
        try {
          const r2 = await fetch(PA + '/approve', {
            method: 'POST',
            headers: {
              Authorization: 'Key ' + KEY,
              'Content-Type': 'application/json'
            },
            body: '{}',
            signal: AbortSignal.timeout(8000)
          });
          if (!r2.ok) {
            const t = await r2.text();
            return f(502, 'PI_APPROVE_FAILED', 'Pi refused the approval (' + r2.status + '): ' + t.slice(0, 120));
          }
        } catch (e) {
          return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
        }
        const ins = await db.from('pi_payments').insert({
          payment_id: pid,
          listing_id: lid,
          listing_title: s(L.title),
          seller_id: sid,
          buyer_uid: uid,
          amount_pi: BOOST_PI,
          status: 'approved',
          memo: BOOST_MEMO
        }).select('payment_id').limit(1);
        if (ins.error) return f(500, 'SERVER_ERROR', 'pi_payments insert: ' + ins.error.message, 'SERVER_ERROR_PAYMENT');
        return j(200, {
          ok: true,
          payment_id: pid,
          listing_id: lid,
          amount_pi: BOOST_PI,
          status: 'approved'
        });
      }
      const tx = s(p.p_txid);
      if (!tx) return f(400, 'TXID_REQUIRED', 'Send p_txid.');
      const pr = await db.from('pi_payments').select('payment_id,listing_id,seller_id,status').eq('payment_id', pid).limit(1);
      if (pr.error) return f(500, 'SERVER_ERROR', 'pi_payments read: ' + pr.error.message, 'SERVER_ERROR_PAYMENT');
      if (!pr.data || !pr.data.length) return f(404, 'PAYMENT_NOT_FOUND', 'Approve the payment first.');
      const P = pr.data[0];
      if (String(P.seller_id) !== sid) return f(403, 'NOT_YOUR_PAYMENT', 'That payment belongs to another pioneer.');
      if (String(P.status) === 'completed') {
        const lr2 = await db.from('listings').select('boosted_until').eq('id', String(P.listing_id)).limit(1);
        return j(200, {
          ok: true,
          already: true,
          payment_id: pid,
          listing_id: String(P.listing_id),
          boosted_until: lr2.data && lr2.data.length ? lr2.data[0].boosted_until : null
        });
      }
      if (String(P.status) !== 'approved') return f(409, 'PAYMENT_STATE', 'That payment is ' + String(P.status) + ', it cannot be completed.');
      try {
        const r3 = await fetch(PA + '/complete', {
          method: 'POST',
          headers: {
            Authorization: 'Key ' + KEY,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            txid: tx
          }),
          signal: AbortSignal.timeout(8000)
        });
        if (!r3.ok) {
          const t = await r3.text();
          return f(502, 'PI_COMPLETE_FAILED', 'Pi refused the completion (' + r3.status + '): ' + t.slice(0, 120));
        }
      } catch (e) {
        return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
      }
      const cl = await db.from('pi_payments').update({
        status: 'completed',
        txid: tx
      }).eq('payment_id', pid).eq('status', 'approved').select('payment_id').limit(1);
      if (cl.error) return f(500, 'SERVER_ERROR', 'pi_payments update: ' + cl.error.message, 'SERVER_ERROR_PAYMENT');
      if (!cl.data || !cl.data.length) {
        const lr3 = await db.from('listings').select('boosted_until').eq('id', String(P.listing_id)).limit(1);
        return j(200, {
          ok: true,
          already: true,
          payment_id: pid,
          listing_id: String(P.listing_id),
          boosted_until: lr3.data && lr3.data.length ? lr3.data[0].boosted_until : null
        });
      }
      const lr4 = await db.from('listings').select('boosted_until').eq('id', String(P.listing_id)).limit(1);
      const cur = lr4.data && lr4.data.length && lr4.data[0].boosted_until ? new Date(lr4.data[0].boosted_until).getTime() : 0;
      const base = Math.max(Date.now(), cur);
      const until = new Date(base + BOOST_DAYS * 864e5).toISOString();
      const up = await db.from('listings').update({
        boosted_until: until
      }).eq('id', String(P.listing_id)).select('id,boosted_until').limit(1);
      if (up.error) return f(500, 'SERVER_ERROR', 'listings update: ' + up.error.message, 'SERVER_ERROR_LISTING');
      return j(200, {
        ok: true,
        payment_id: pid,
        listing_id: String(P.listing_id),
        boosted_until: until
      });
    }
    if (act === 'report-create') {
      const tk = s(p.p_target_kind), tidR = s(p.p_target_id), rs = s(p.p_reason);
      if (!one(tk, [
        'listing',
        'seller',
        'thread'
      ])) return f(400, 'BAD_FIELD', 'p_target_kind must be listing, seller or thread.');
      if (!U.test(tidR)) return f(400, 'BAD_FIELD', 'Send p_target_id.');
      if (!one(rs, [
        'fake',
        'welfare',
        'outside_payment',
        'harassment',
        'other'
      ])) return f(400, 'BAD_FIELD', 'p_reason');
      const noteR = s(p.p_note).slice(0, 500);
      let lidR = null;
      if (tk === 'listing') lidR = tidR;
      if (tk === 'thread') {
        lidR = s(p.p_listing_id);
        if (!U.test(lidR)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
      }
      const exR = await db.from('reports').select('id').eq('reporter_id', sid).eq('target_kind', tk).eq('target_id', tidR).eq('status', 'open').limit(1);
      if (!exR.error && exR.data && exR.data.length) return j(200, {
        ok: true,
        already: true,
        status: 'open'
      });
      const insR = await db.from('reports').insert({
        reporter_id: sid,
        reporter_uid: uid,
        target_kind: tk,
        target_id: tidR,
        listing_id: lidR,
        reason: rs,
        note: noteR || null,
        status: 'open'
      }).select('id').limit(1);
      if (insR.error) return f(500, 'SERVER_ERROR', 'reports insert: ' + insR.error.message, 'SERVER_ERROR_REPORT');
      return j(200, {
        ok: true,
        id: insR.data && insR.data.length ? insR.data[0].id : null,
        status: 'open'
      });
    }
    if (act === 'report-list' || act === 'report-action') {
      const ownR = await ownerUid(db);
      if (!ownR || String(ownR) !== String(uid)) return f(403, 'NOT_OWNER', 'Only the app owner can open reports.');
      if (act === 'report-list') {
        const want = s(p.p_status) || 'open';
        const rr = await db.from('reports').select('id,target_kind,target_id,listing_id,reason,note,status,created_at,reporter_uid').eq('status', want).order('created_at', {
          ascending: false
        }).limit(100);
        if (rr.error) return f(500, 'SERVER_ERROR', 'reports read: ' + rr.error.message, 'SERVER_ERROR_REPORT');
        const rowsR = rr.data || [];
        const lidsR = Array.from(new Set(rowsR.map((x)=>String(x.listing_id || '')).filter((x)=>U.test(x))));
        const titlesR = {};
        if (lidsR.length) {
          const tq = await db.from('listings').select('id,title,status').in('id', lidsR).limit(50);
          if (!tq.error && tq.data) for (const x of tq.data)titlesR[String(x.id)] = {
            title: x.title,
            status: x.status
          };
        }
        return j(200, {
          ok: true,
          reports: rowsR.map((x)=>({
              id: x.id,
              target_kind: x.target_kind,
              target_id: x.target_id,
              listing_id: x.listing_id,
              reason: x.reason,
              note: x.note,
              status: x.status,
              created_at: x.created_at,
              reporter_uid: x.reporter_uid,
              listing_title: (titlesR[String(x.listing_id || '')] || {}).title || '',
              listing_status: (titlesR[String(x.listing_id || '')] || {}).status || ''
            }))
        });
      }
      const rid = s(p.p_report_id), dec = s(p.p_decision);
      if (!U.test(rid)) return f(400, 'BAD_FIELD', 'Send p_report_id.');
      if (!one(dec, [
        'actioned',
        'dismissed'
      ])) return f(400, 'BAD_FIELD', 'p_decision must be actioned or dismissed.');
      const r0R = await db.from('reports').select('id,target_kind,target_id,listing_id,status').eq('id', rid).limit(1);
      if (r0R.error) return f(500, 'SERVER_ERROR', 'reports read: ' + r0R.error.message, 'SERVER_ERROR_REPORT');
      if (!r0R.data || !r0R.data.length) return f(404, 'NOT_FOUND', 'No such report.');
      const R0 = r0R.data[0];
      const nowR = new Date().toISOString();
      const urR = await db.from('reports').update({
        status: dec,
        actioned_at: nowR
      }).eq('id', rid).select('id').limit(1);
      if (urR.error) return f(500, 'SERVER_ERROR', 'reports update: ' + urR.error.message, 'SERVER_ERROR_REPORT');
      let hiddenR = false;
      if (dec === 'actioned' && p.p_hide === true) {
        if (R0.listing_id) {
          const hl = await db.from('listings').update({
            status: 'hidden',
            updated_at: nowR
          }).eq('id', String(R0.listing_id)).select('id').limit(1);
          hiddenR = !!(hl.data && hl.data.length);
        }
        if (R0.target_kind === 'seller') {
          const hs = await db.from('listings').update({
            status: 'hidden',
            updated_at: nowR
          }).eq('seller_id', String(R0.target_id)).eq('status', 'active').select('id');
          hiddenR = !!(hs.data && hs.data.length);
        }
      }
      return j(200, {
        ok: true,
        id: rid,
        status: dec,
        hidden: hiddenR
      });
    }
    if (act === 'vreq-create') {
      let vph;
      try {
        vph = ph(p.p_phone);
      } catch  {
        return f(400, 'BAD_FIELD', 'p_phone: 8 to 15 digits, optional leading +.');
      }
      if (!vph) return f(400, 'BAD_FIELD', 'Send the WhatsApp number a seller can be reached on.');
      const pr0 = await db.from('profiles').select('verification_status').eq('id', sid).limit(1);
      if (pr0.error) return f(500, 'SERVER_ERROR', 'profiles read: ' + pr0.error.message, 'SERVER_ERROR_PROFILE');
      /* profiles speak passed / failed; requests speak approved / rejected.
         either word means this seller is already verified - never reset them. */
      const cur = s(pr0.data && pr0.data[0] ? pr0.data[0].verification_status : '');
      if (cur === 'passed' || cur === 'approved') return j(200, {
        ok: true,
        already: true,
        status: 'passed'
      });
      const lastV = await db.from('verification_requests').select('id,status').eq('user_id', sid).order('created_at', {
        ascending: false
      }).limit(1);
      if (lastV.error) return f(500, 'SERVER_ERROR', 'verification read: ' + lastV.error.message, 'SERVER_ERROR_VERIFY');
      const L0 = lastV.data && lastV.data.length ? lastV.data[0] : null;
      if (L0 && s(L0.status) === 'pending') {
        const upV = await db.from('verification_requests').update({
          phone: vph
        }).eq('id', String(L0.id)).select('id').limit(1);
        if (upV.error) return f(500, 'SERVER_ERROR', 'verification update: ' + upV.error.message, 'SERVER_ERROR_VERIFY');
        return j(200, {
          ok: true,
          already: true,
          status: 'pending',
          id: L0.id,
          updated: true
        });
      }
      const insV = await db.from('verification_requests').insert({
        user_id: sid,
        phone: vph,
        status: 'pending'
      }).select('id,created_at').limit(1);
      if (insV.error) return f(500, 'SERVER_ERROR', 'verification insert: ' + insV.error.message, 'SERVER_ERROR_VERIFY');
      const upP = await db.from('profiles').update({
        verification_status: 'pending'
      }).eq('id', sid).select('id').limit(1);
      if (upP.error) return f(500, 'SERVER_ERROR', 'profiles update: ' + upP.error.message, 'SERVER_ERROR_PROFILE');
      const rowV = insV.data && insV.data.length ? insV.data[0] : null;
      return j(200, {
        ok: true,
        status: 'pending',
        id: rowV ? rowV.id : null,
        created_at: rowV ? rowV.created_at : new Date().toISOString()
      });
    }
    if (act === 'vreq-mine') {
      const pr1 = await db.from('profiles').select('verification_status').eq('id', sid).limit(1);
      if (pr1.error) return f(500, 'SERVER_ERROR', 'profiles read: ' + pr1.error.message, 'SERVER_ERROR_PROFILE');
      const rq = await db.from('verification_requests').select('id,phone,status,created_at,reviewed_at,note').eq('user_id', sid).order('created_at', {
        ascending: false
      }).limit(1);
      if (rq.error) return f(500, 'SERVER_ERROR', 'verification read: ' + rq.error.message, 'SERVER_ERROR_VERIFY');
      const st1 = s(pr1.data && pr1.data[0] ? pr1.data[0].verification_status : '') || 'not_started';
      return j(200, {
        ok: true,
        status: st1,
        request: rq.data && rq.data.length ? rq.data[0] : null
      });
    }
    if (act === 'vreq-list' || act === 'vreq-review') {
      const ownV = await ownerUid(db);
      if (!ownV || String(ownV) !== String(uid)) return f(403, 'NOT_OWNER', 'Only the app owner can review seller verification.');
      if (act === 'vreq-list') {
        const want = one(s(p.p_status), [
          'pending',
          'approved',
          'rejected'
        ]) ? s(p.p_status) : 'pending';
        const lrV = await db.from('verification_requests').select('id,user_id,phone,status,created_at,reviewed_at,reviewed_by,note').eq('status', want).order('created_at', {
          ascending: want === 'pending'
        }).limit(100);
        if (lrV.error) return f(500, 'SERVER_ERROR', 'verification read: ' + lrV.error.message, 'SERVER_ERROR_VERIFY');
        const rowsV = lrV.data || [];
        const idsV = Array.from(new Set(rowsV.map((x)=>String(x.user_id || '')).filter((x)=>U.test(x))));
        const profV = {};
        if (idsV.length) {
          const pqV = await db.from('profiles').select('id,username,display_name,city,created_at').in('id', idsV).limit(100);
          if (!pqV.error && pqV.data) for (const x of pqV.data)profV[String(x.id)] = x;
        }
        const cntV = {};
        if (idsV.length) {
          const lqV = await db.from('listings').select('seller_id').in('seller_id', idsV).eq('status', 'active').limit(500);
          if (!lqV.error && lqV.data) for (const x of lqV.data)cntV[String(x.seller_id)] = (cntV[String(x.seller_id)] || 0) + 1;
        }
        const countsV = {};
        for (const stV of [
          'pending',
          'approved',
          'rejected'
        ]){
          const cqV = await db.from('verification_requests').select('id', {
            count: 'exact',
            head: true
          }).eq('status', stV);
          countsV[stV] = cqV.count || 0;
        }
        return j(200, {
          ok: true,
          requests: rowsV.map((x)=>({
              id: x.id,
              status: x.status,
              phone: x.phone,
              created_at: x.created_at,
              reviewed_at: x.reviewed_at,
              reviewed_by: x.reviewed_by,
              note: x.note,
              seller_id: x.user_id,
              username: (profV[String(x.user_id)] || {}).username || '',
              display_name: (profV[String(x.user_id)] || {}).display_name || '',
              city: (profV[String(x.user_id)] || {}).city || '',
              member_since: (profV[String(x.user_id)] || {}).created_at || '',
              active_listings: cntV[String(x.user_id)] || 0
            })),
          counts: countsV
        });
      }
      const ridV = s(p.p_request_id), decV = s(p.p_decision), noteV = s(p.p_note).slice(0, 200);
      if (!U.test(ridV)) return f(400, 'BAD_FIELD', 'Send p_request_id.');
      if (!one(decV, [
        'approved',
        'rejected'
      ])) return f(400, 'BAD_FIELD', 'p_decision must be approved or rejected.');
      const r0V = await db.from('verification_requests').select('id,user_id,status').eq('id', ridV).limit(1);
      if (r0V.error) return f(500, 'SERVER_ERROR', 'verification read: ' + r0V.error.message, 'SERVER_ERROR_VERIFY');
      if (!r0V.data || !r0V.data.length) return f(404, 'NOT_FOUND', 'No such verification request.');
      const R0V = r0V.data[0];
      let byV = '';
      try {
        const oqV = await db.from('profiles').select('username').eq('pi_uid', ownV).limit(1);
        if (!oqV.error && oqV.data && oqV.data.length) byV = s(oqV.data[0].username);
      } catch  {}
      const nowV = new Date().toISOString();
      const upV2 = await db.from('verification_requests').update({
        status: decV,
        reviewed_at: nowV,
        reviewed_by: byV || 'owner',
        note: noteV || null
      }).eq('id', ridV).select('id').limit(1);
      if (upV2.error) return f(500, 'SERVER_ERROR', 'verification update: ' + upV2.error.message, 'SERVER_ERROR_VERIFY');
      /* profiles.verification_status has its own vocabulary: passed / failed */
      const upP2 = await db.from('profiles').update({
        verification_status: decV === 'approved' ? 'passed' : 'failed'
      }).eq('id', String(R0V.user_id)).select('id').limit(1);
      if (upP2.error) return f(500, 'SERVER_ERROR', 'profiles update: ' + upP2.error.message, 'SERVER_ERROR_PROFILE');
      return j(200, {
        ok: true,
        id: ridV,
        status: decV,
        reviewed_by: byV || 'owner',
        reviewed_at: nowV
      });
    }
    if (act === 'fee-settle-quote' || act === 'fee-settle-approve' || act === 'fee-settle-complete') {
      const lidS = s(p.p_listing_id);
      if (!U.test(lidS)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
      if (act !== 'fee-settle-complete') {
        const orS = await db.from('sale_fees').select('id,listing_id,seller_id,fee_pi,sale_price_pi,status,payment_id,created_at').eq('listing_id', lidS).eq('seller_id', sid).eq('status', 'owed').limit(1);
        if (orS.error) return f(500, 'SERVER_ERROR', 'sale_fees read: ' + orS.error.message, 'SERVER_ERROR_SALE');
        if (!orS.data || !orS.data.length) return f(404, 'NOTHING_OWED', 'That listing has no owed fee.');
        const O = orS.data[0];
        const feeO = Number(O.fee_pi);
        if (act === 'fee-settle-quote') return j(200, {
          ok: true,
          listing_id: lidS,
          fee_pi: feeO,
          sale_price_pi: Number(O.sale_price_pi),
          fee_pct: SALE_PCT,
          memo: 'ZOOX 1% settle · ' + lidS.slice(0, 8)
        });
        const pidA = s(p.p_payment_id);
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(pidA)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
        const brA = await db.rpc('pi_api_key');
        if (brA.error || !brA.data) return f(500, 'SERVER_ERROR', 'pi_api_key: ' + (brA.error ? brA.error.message : 'empty'), 'SERVER_ERROR_CONFIG');
        const KEYA = String(brA.data);
        const PAA = 'https://api.minepi.com/v2/payments/' + pidA;
        let dtoA = null;
        try {
          const rsA = await fetch(PAA, {
            headers: {
              Authorization: 'Key ' + KEYA
            },
            signal: AbortSignal.timeout(8000)
          });
          if (rsA.status === 404) return f(404, 'PAYMENT_NOT_FOUND', 'Pi does not know that payment.');
          if (!rsA.ok) return f(502, 'PI_PAYMENT_BAD_RESPONSE', 'Pi answered HTTP ' + rsA.status + '.');
          dtoA = await rsA.json();
        } catch (e) {
          return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
        }
        const amtA = Number(dtoA && dtoA.amount);
        if (!near(amtA, feeO)) return f(400, 'AMOUNT_MISMATCH', 'This payment is ' + String(amtA) + ' Pi; the owed fee is ' + String(feeO) + ' Pi.');
        const mdA = dtoA && dtoA.metadata || {};
        if (s(mdA.kind) !== 'sale_fee_settle' || s(mdA.listing_id) !== lidS) return f(400, 'METADATA_MISMATCH', 'That payment was not created to settle this fee.');
        if (dtoA && dtoA.user_uid && String(dtoA.user_uid) !== uid) return f(403, 'NOT_YOUR_PAYMENT', 'That payment belongs to another pioneer.');
        const stA = dtoA && dtoA.status || {};
        if (stA.cancelled || stA.user_cancelled) return f(409, 'PAYMENT_CANCELLED', 'That payment was cancelled.');
        try {
          const rs2 = await fetch(PAA + '/approve', {
            method: 'POST',
            headers: {
              Authorization: 'Key ' + KEYA,
              'Content-Type': 'application/json'
            },
            body: '{}',
            signal: AbortSignal.timeout(8000)
          });
          if (!rs2.ok) {
            const tA = await rs2.text();
            return f(502, 'PI_APPROVE_FAILED', 'Pi refused the approval (' + rs2.status + '): ' + tA.slice(0, 120));
          }
        } catch (e) {
          return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
        }
        const usA = await db.from('sale_fees').update({
          payment_id: pidA,
          status: 'approved',
          updated_at: new Date().toISOString()
        }).eq('id', String(O.id)).eq('status', 'owed').select('id').limit(1);
        if (usA.error) return f(500, 'SERVER_ERROR', 'sale_fees update: ' + usA.error.message, 'SERVER_ERROR_SALE');
        return j(200, {
          ok: true,
          payment_id: pidA,
          listing_id: lidS,
          fee_pi: feeO,
          status: 'approved',
          sale_date: O.created_at
        });
      }
      const pidC = s(p.p_payment_id);
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(pidC)) return f(400, 'PAYMENT_REQUIRED', 'Send p_payment_id.');
      const txC = s(p.p_txid);
      if (!txC) return f(400, 'TXID_REQUIRED', 'Send p_txid.');
      const prC = await db.from('sale_fees').select('id,status,fee_pi,listing_id,created_at').eq('payment_id', pidC).eq('seller_id', sid).limit(1);
      if (prC.error) return f(500, 'SERVER_ERROR', 'sale_fees read: ' + prC.error.message, 'SERVER_ERROR_SALE');
      if (!prC.data || !prC.data.length) return f(404, 'PAYMENT_NOT_FOUND', 'Approve the settlement payment first.');
      const PC = prC.data[0];
      if (String(PC.status) === 'completed') return j(200, {
        ok: true,
        already: true,
        payment_id: pidC,
        listing_id: String(PC.listing_id),
        fee_pi: Number(PC.fee_pi),
        status: 'completed',
        settled: true,
        sale_date: PC.created_at
      });
      if (String(PC.status) !== 'approved') return f(409, 'PAYMENT_STATE', 'That settlement is ' + String(PC.status) + '.');
      const brC = await db.rpc('pi_api_key');
      if (brC.error || !brC.data) return f(500, 'SERVER_ERROR', 'pi_api_key: ' + (brC.error ? brC.error.message : 'empty'), 'SERVER_ERROR_CONFIG');
      const KEYC = String(brC.data);
      try {
        const rs3 = await fetch('https://api.minepi.com/v2/payments/' + pidC + '/complete', {
          method: 'POST',
          headers: {
            Authorization: 'Key ' + KEYC,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            txid: txC
          }),
          signal: AbortSignal.timeout(8000)
        });
        if (!rs3.ok) {
          const tC = await rs3.text();
          return f(502, 'PI_COMPLETE_FAILED', 'Pi refused the completion (' + rs3.status + '): ' + tC.slice(0, 120));
        }
      } catch (e) {
        return f(502, 'PI_UNREACHABLE', 'Could not reach Pi: ' + (e instanceof Error ? e.message : String(e)));
      }
      const nowC = new Date().toISOString();
      const ucC = await db.from('sale_fees').update({
        status: 'completed',
        txid: txC,
        completed_at: nowC,
        updated_at: nowC
      }).eq('payment_id', pidC).eq('status', 'approved').select('id').limit(1);
      if (ucC.error) return f(500, 'SERVER_ERROR', 'sale_fees update: ' + ucC.error.message, 'SERVER_ERROR_SALE');
      return j(200, {
        ok: true,
        payment_id: pidC,
        listing_id: String(PC.listing_id),
        fee_pi: Number(PC.fee_pi),
        status: 'completed',
        settled: true,
        sale_date: PC.created_at
      });
    }
    async function notify(db, userId, type, title, body, data) {
      try {
        await db.from('notifications').insert({
          user_id: userId,
          type: type,
          title: title,
          body: body,
          data: data || {}
        });
      } catch (e) {}
    }
    async function matchAlerts(db, lid, row, sellerSid) {
      try {
        const ss = await db.from('saved_searches').select('id,user_id,label,query').eq('alerts_enabled', true).limit(200);
        if (ss.error || !ss.data) return;
        for (const x of ss.data){
          if (String(x.user_id) === sellerSid) continue;
          const q = x.query && typeof x.query === 'object' ? x.query : {};
          if (q.type && String(q.type) !== String(row.animal_type)) continue;
          if (q.kind && String(q.kind) !== String(row.kind)) continue;
          if (q.city && String(q.city) !== String(row.city)) continue;
          await notify(db, String(x.user_id), 'saved_search', 'إعلان جديد يطابق بحثك', String(row.title || ''), {
            listing_id: lid,
            search_id: x.id
          });
        }
      } catch (e) {}
    }
    if (act === 'offer-create' || act === 'offer-respond' || act === 'offer-withdraw' || act === 'offers-list') {
      const lidO = s(p.p_listing_id);
      if (!U.test(lidO)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
      const lrO = await db.from('listings').select('id,seller_id,status,kind,title,price_pi').eq('id', lidO).limit(1);
      if (lrO.error) return f(500, 'SERVER_ERROR', 'listings read: ' + lrO.error.message, 'SERVER_ERROR_LISTING');
      if (!lrO.data || !lrO.data.length) return f(404, 'LISTING_NOT_FOUND', 'That listing does not exist.');
      const LO = lrO.data[0];
      const isSellerO = String(LO.seller_id) === sid;
      if (act === 'offers-list') {
        let qO = db.from('offers').select('id,listing_id,buyer_id,seller_id,amount_pi,status,note,created_at,responded_at').eq('listing_id', lidO).order('created_at', {
          ascending: false
        }).limit(50);
        if (!isSellerO) qO = qO.eq('buyer_id', sid);
        const ro = await qO;
        if (ro.error) return f(500, 'SERVER_ERROR', 'offers read: ' + ro.error.message, 'SERVER_ERROR_OFFER');
        const rowsO = ro.data || [];
        const bidsO = Array.from(new Set(rowsO.map((x)=>String(x.buyer_id))));
        const namesO = {};
        if (bidsO.length) {
          const pn = await db.from('profiles').select('id,display_name,username').in('id', bidsO).limit(50);
          if (!pn.error && pn.data) for (const x of pn.data)namesO[String(x.id)] = s(x.display_name) || s(x.username) || '';
        }
        return j(200, {
          ok: true,
          offers: rowsO.map((x)=>({
              id: x.id,
              amount_pi: Number(x.amount_pi),
              status: x.status,
              note: x.note,
              created_at: x.created_at,
              responded_at: x.responded_at,
              buyer_name: namesO[String(x.buyer_id)] || '',
              mine: String(x.buyer_id) === sid,
              can_answer: isSellerO && String(x.status) === 'pending'
            }))
        });
      }
      if (act === 'offer-create') {
        if (isSellerO) return f(400, 'OWN_LISTING', 'You cannot make an offer on your own listing.');
        if (String(LO.kind) !== 'sale') return f(400, 'NOT_A_SALE', 'Adoption listings have no price to offer on.');
        if (String(LO.status) !== 'active') return f(409, 'LISTING_NOT_ACTIVE', 'That listing is no longer active.');
        const amtO = Math.round(Math.max(0, n(p.p_amount)) * 100) / 100;
        const priceO = Number(LO.price_pi) || 0;
        if (!(amtO > 0)) return f(400, 'AMOUNT_REQUIRED', 'Enter an amount above 0 Pi.');
        if (priceO > 0 && amtO > priceO) return f(400, 'ABOVE_PRICE', 'An offer cannot be above the asking price.');
        const noteO = s(p.p_note).slice(0, 300);
        const pendO = await db.from('offers').select('id').eq('listing_id', lidO).eq('buyer_id', sid).eq('status', 'pending').limit(1);
        if (pendO.error) return f(500, 'SERVER_ERROR', 'offers read: ' + pendO.error.message, 'SERVER_ERROR_OFFER');
        if (pendO.data && pendO.data.length) return f(409, 'OFFER_PENDING', 'You already have a pending offer on this listing.');
        const insO = await db.from('offers').insert({
          listing_id: lidO,
          buyer_id: sid,
          seller_id: String(LO.seller_id),
          amount_pi: amtO,
          status: 'pending',
          note: noteO || null
        }).select('id').limit(1);
        if (insO.error) return f(500, 'SERVER_ERROR', 'offers insert: ' + insO.error.message, 'SERVER_ERROR_OFFER');
        await notify(db, String(LO.seller_id), 'offer', 'عرض جديد على ' + s(LO.title), String(amtO) + ' π', {
          listing_id: lidO
        });
        return j(200, {
          ok: true,
          id: insO.data && insO.data.length ? insO.data[0].id : null,
          amount_pi: amtO,
          status: 'pending'
        });
      }
      if (act === 'offer-withdraw') {
        const oidO = s(p.p_offer_id);
        if (!U.test(oidO)) return f(400, 'BAD_FIELD', 'Send p_offer_id.');
        const uw = await db.from('offers').update({
          status: 'withdrawn',
          updated_at: new Date().toISOString()
        }).eq('id', oidO).eq('buyer_id', sid).eq('status', 'pending').select('id').limit(1);
        if (uw.error) return f(500, 'SERVER_ERROR', 'offers update: ' + uw.error.message, 'SERVER_ERROR_OFFER');
        if (!uw.data || !uw.data.length) return f(409, 'OFFER_STATE', 'That offer is not pending.');
        return j(200, {
          ok: true,
          id: oidO,
          status: 'withdrawn'
        });
      }
      if (!isSellerO) return f(403, 'NOT_YOUR_LISTING', 'Only the seller can answer an offer.');
      const oidR = s(p.p_offer_id), decO = s(p.p_decision);
      if (!U.test(oidR)) return f(400, 'BAD_FIELD', 'Send p_offer_id.');
      if (!one(decO, [
        'accepted',
        'declined'
      ])) return f(400, 'BAD_FIELD', 'p_decision must be accepted or declined.');
      const orO = await db.from('offers').select('id,listing_id,buyer_id,amount_pi,status').eq('id', oidR).eq('listing_id', lidO).limit(1);
      if (orO.error) return f(500, 'SERVER_ERROR', 'offers read: ' + orO.error.message, 'SERVER_ERROR_OFFER');
      if (!orO.data || !orO.data.length) return f(404, 'OFFER_NOT_FOUND', 'No such offer on this listing.');
      const OO = orO.data[0];
      if (String(OO.status) !== 'pending') return f(409, 'OFFER_STATE', 'That offer is ' + String(OO.status) + '.');
      const nowO = new Date().toISOString();
      const uo = await db.from('offers').update({
        status: decO,
        updated_at: nowO,
        responded_at: nowO
      }).eq('id', oidR).eq('status', 'pending').select('id').limit(1);
      if (uo.error) return f(500, 'SERVER_ERROR', 'offers update: ' + uo.error.message, 'SERVER_ERROR_OFFER');
      if (!uo.data || !uo.data.length) return f(409, 'OFFER_STATE', 'That offer was already answered.');
      if (decO === 'accepted') {
        const othersO = await db.from('offers').select('id').eq('listing_id', lidO).eq('status', 'pending');
        if (!othersO.error && othersO.data) for (const x of othersO.data)await db.from('offers').update({
          status: 'declined',
          updated_at: nowO,
          responded_at: nowO
        }).eq('id', String(x.id)).eq('status', 'pending');
        await notify(db, String(OO.buyer_id), 'offer_accepted', 'عرضك اتقبل على ' + s(LO.title), String(Number(OO.amount_pi)) + ' π', {
          listing_id: lidO
        });
      } else await notify(db, String(OO.buyer_id), 'offer_declined', 'عرضك اترفض على ' + s(LO.title), '', {
        listing_id: lidO
      });
      return j(200, {
        ok: true,
        id: oidR,
        status: decO,
        amount_pi: Number(OO.amount_pi)
      });
    }
    if (act === 'review-create') {
      const lidV = s(p.p_listing_id);
      if (!U.test(lidV)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
      const rt = Math.trunc(n(p.p_rating));
      if (!(rt >= 1 && rt <= 5)) return f(400, 'BAD_FIELD', 'p_rating must be 1 to 5.');
      const bodyV = s(p.p_body).slice(0, 600);
      const sf = await db.from('sale_fees').select('id,listing_id,seller_id,status,buyer_id,buyer_confirmed_at').eq('listing_id', lidV).in('status', [
        'completed',
        'owed'
      ]).limit(1);
      if (sf.error) return f(500, 'SERVER_ERROR', 'sale_fees read: ' + sf.error.message, 'SERVER_ERROR_SALE');
      if (!sf.data || !sf.data.length) return f(409, 'SALE_REQUIRED', 'Reviews open after a completed sale.');
      const ofr = await db.from('offers').select('buyer_id,amount_pi').eq('listing_id', lidV).eq('status', 'accepted').limit(1);
      if (ofr.error) return f(500, 'SERVER_ERROR', 'offers read: ' + ofr.error.message, 'SERVER_ERROR_OFFER');
      const offerBuyer = ofr.data && ofr.data.length ? String(ofr.data[0].buyer_id) : '';
      const feeBuyer = String(sf.data[0].buyer_id || '');
      const buyerV = feeBuyer || offerBuyer;
      if (!buyerV) return f(409, 'NO_BUYER', 'This sale has no recorded buyer to review.');
      if (!sf.data[0].buyer_confirmed_at && !offerBuyer) return f(409, 'RECEIPT_REQUIRED', 'The buyer has to confirm they received the animal first.');
      const sellerV = String(sf.data[0].seller_id);
      let reviewee = '';
      if (sid === sellerV) reviewee = buyerV;
      else if (sid === buyerV) reviewee = sellerV;
      else return f(403, 'NOT_PARTY', 'Only the two sides of the sale can review each other.');
      const dupV = await db.from('reviews').select('id').eq('listing_id', lidV).eq('reviewer_id', sid).limit(1);
      if (!dupV.error && dupV.data && dupV.data.length) return f(409, 'ALREADY_REVIEWED', 'You already reviewed this sale.');
      const insV = await db.from('reviews').insert({
        listing_id: lidV,
        seller_id: reviewee,
        reviewer_id: sid,
        rating: rt,
        body: bodyV || null
      }).select('id').limit(1);
      if (insV.error) return f(500, 'SERVER_ERROR', 'reviews insert: ' + insV.error.message, 'SERVER_ERROR_REVIEW');
      const allV = await db.from('reviews').select('rating').eq('seller_id', reviewee).limit(1000);
      let sumV = 0, cntV = 0;
      if (!allV.error && allV.data) for (const x of allV.data){
        sumV += Number(x.rating) || 0;
        cntV++;
      }
      const avgV = cntV ? Math.round(sumV / cntV * 100) / 100 : 0;
      if (cntV > 0) await db.from('profiles').update({
        rating: avgV,
        reviews_count: cntV
      }).eq('id', reviewee);
      await notify(db, reviewee, 'review', 'تقييم جديد', '★' + String(rt), {
        listing_id: lidV
      });
      return j(200, {
        ok: true,
        id: insV.data && insV.data.length ? insV.data[0].id : null,
        rating: rt,
        reviewee: reviewee,
        reviews_count: cntV,
        avg: avgV
      });
    }
    if (act === 'review-seller') {
      const svR = s(p.p_seller_id);
      if (!U.test(svR)) return f(400, 'BAD_FIELD', 'Send p_seller_id.');
      const rtR = Math.trunc(n(p.p_rating));
      if (!(rtR >= 1 && rtR <= 5)) return f(400, 'BAD_FIELD', 'p_rating must be 1 to 5.');
      if (svR === sid) return f(403, 'SELF_RATING', 'You cannot rate yourself.');
      const bodyR = s(p.p_body).slice(0, 600);
      const prR = await db.from('profiles').select('id,username').eq('id', svR).limit(1);
      if (prR.error) return f(500, 'SERVER_ERROR', 'profiles read: ' + prR.error.message, 'SERVER_ERROR_PROFILE');
      if (!prR.data || !prR.data.length) return f(404, 'SELLER_NOT_FOUND', 'No such seller.');
      const dupR = await db.from('reviews').select('id,rating').eq('seller_id', svR).eq('reviewer_id', sid).limit(1);
      if (dupR.error) return f(500, 'SERVER_ERROR', 'reviews read: ' + dupR.error.message, 'SERVER_ERROR_REVIEW');
      if (dupR.data && dupR.data.length) return f(409, 'ALREADY_RATED', 'You already rated this seller.');
      const insR = await db.from('reviews').insert({
        listing_id: null,
        seller_id: svR,
        reviewer_id: sid,
        rating: rtR,
        body: bodyR || null
      }).select('id').limit(1);
      if (insR.error) {
        const msgR = (String(insR.error.message || '') + ' ' + String(insR.error.code || '')).toLowerCase();
        if (msgR.indexOf('duplicate') >= 0 || msgR.indexOf('23505') >= 0) return f(409, 'ALREADY_RATED', 'You already rated this seller.');
        if (msgR.indexOf('reviews_check') >= 0) return f(403, 'SELF_RATING', 'You cannot rate yourself.');
        return f(500, 'SERVER_ERROR', 'reviews insert: ' + insR.error.message, 'SERVER_ERROR_REVIEW');
      }
      const allR = await db.from('reviews').select('rating').eq('seller_id', svR).limit(1000);
      let sumR = 0, cntR = 0;
      if (!allR.error && allR.data) for (const x of allR.data){
        sumR += Number(x.rating) || 0;
        cntR++;
      }
      const avgR = cntR ? Math.round(sumR / cntR * 100) / 100 : 0;
      if (cntR > 0) await db.from('profiles').update({
        rating: avgR,
        reviews_count: cntR
      }).eq('id', svR);
      await notify(db, svR, 'review', 'تقييم جديد', '★' + String(rtR), {
        listing_id: null
      });
      return j(200, {
        ok: true,
        id: insR.data && insR.data.length ? insR.data[0].id : null,
        rating: rtR,
        seller_id: svR,
        avg: avgR,
        count: cntR
      });
    }
    if (act === 'view-count') {
      const lidW = s(p.p_listing_id);
      if (!U.test(lidW)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
      const lw = await db.from('listings').select('id,seller_id,views').eq('id', lidW).limit(1);
      if (lw.error) return f(500, 'SERVER_ERROR', 'listings read: ' + lw.error.message, 'SERVER_ERROR_LISTING');
      if (!lw.data || !lw.data.length) return f(404, 'LISTING_NOT_FOUND', 'That listing does not exist.');
      const curW = Number(lw.data[0].views) || 0;
      if (String(lw.data[0].seller_id) === sid) return j(200, {
        ok: true,
        counted: false,
        views: curW
      });
      const dayW = new Date().toISOString().slice(0, 10);
      const insW = await db.from('listing_views').insert({
        listing_id: lidW,
        viewer_id: sid,
        day: dayW
      }).select('listing_id').limit(1);
      if (insW.error) {
        const msgW = String(insW.error.message || '') + ' ' + String(insW.error.code || '');
        if (msgW.indexOf('duplicate') < 0 && msgW.indexOf('23505') < 0) return f(500, 'SERVER_ERROR', 'listing_views insert: ' + String(insW.error.message), 'SERVER_ERROR_VIEW');
        return j(200, {
          ok: true,
          counted: false,
          views: curW
        });
      }
      const nvW = curW + 1;
      const upW = await db.from('listings').update({
        views: nvW
      }).eq('id', lidW);
      if (upW.error) return f(500, 'SERVER_ERROR', 'listings update: ' + upW.error.message, 'SERVER_ERROR_LISTING');
      return j(200, {
        ok: true,
        counted: true,
        views: nvW
      });
    }
    if (act === 'search-save' || act === 'search-list' || act === 'search-delete') {
      if (act === 'search-list') {
        const sl = await db.from('saved_searches').select('id,label,query,alerts_enabled,created_at').eq('user_id', sid).order('created_at', {
          ascending: false
        }).limit(30);
        if (sl.error) return f(500, 'SERVER_ERROR', 'saved_searches read: ' + sl.error.message, 'SERVER_ERROR_SEARCH');
        return j(200, {
          ok: true,
          searches: sl.data || []
        });
      }
      if (act === 'search-delete') {
        const sidD = s(p.p_search_id);
        if (!U.test(sidD)) return f(400, 'BAD_FIELD', 'Send p_search_id.');
        const sd = await db.from('saved_searches').select('id').eq('id', sidD).eq('user_id', sid).limit(1);
        if (sd.error) return f(500, 'SERVER_ERROR', 'saved_searches read: ' + sd.error.message, 'SERVER_ERROR_SEARCH');
        if (!sd.data || !sd.data.length) return f(404, 'NOT_FOUND', 'No such saved search.');
        await db.from('saved_searches').delete().eq('id', sidD).eq('user_id', sid);
        return j(200, {
          ok: true,
          id: sidD,
          deleted: true
        });
      }
      const qv = p.p_query;
      if (!qv || typeof qv !== 'object' || Array.isArray(qv)) return f(400, 'BAD_FIELD', 'Send p_query as an object.');
      const labV = s(p.p_label).slice(0, 60);
      const cntS = await db.from('saved_searches').select('id').eq('user_id', sid).limit(50);
      if (!cntS.error && cntS.data && cntS.data.length >= 20) return f(409, 'TOO_MANY', 'You already have 20 saved searches.');
      const insS = await db.from('saved_searches').insert({
        user_id: sid,
        label: labV,
        query: qv,
        alerts_enabled: true
      }).select('id').limit(1);
      if (insS.error) return f(500, 'SERVER_ERROR', 'saved_searches insert: ' + insS.error.message, 'SERVER_ERROR_SEARCH');
      return j(200, {
        ok: true,
        id: insS.data && insS.data.length ? insS.data[0].id : null,
        label: labV
      });
    }
    if (act === 'sale-buyers') {
      const lidB = s(p.p_listing_id);
      if (!U.test(lidB)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
      const lb = await db.from('listings').select('id,seller_id').eq('id', lidB).limit(1);
      if (lb.error) return f(500, 'SERVER_ERROR', 'listings read: ' + lb.error.message, 'SERVER_ERROR_LISTING');
      if (!lb.data || !lb.data.length) return f(404, 'LISTING_NOT_FOUND', 'That listing does not exist.');
      if (String(lb.data[0].seller_id) !== sid) return f(403, 'NOT_YOUR_LISTING', 'Only the seller can see the buyers.');
      const mb = await db.from('messages').select('from_id,to_id').eq('listing_id', lidB).limit(200);
      if (mb.error) return f(500, 'SERVER_ERROR', 'messages read: ' + mb.error.message, 'SERVER_ERROR_MESSAGE');
      const idsB = Array.from(new Set((mb.data || []).map((x)=>String(x.from_id) === sid ? String(x.to_id) : String(x.from_id)).filter((x)=>!!x && x !== sid)));
      const namesB = {};
      if (idsB.length) {
        const pn = await db.from('profiles').select('id,display_name,username').in('id', idsB).limit(50);
        if (!pn.error && pn.data) for (const x of pn.data)namesB[String(x.id)] = s(x.display_name) || s(x.username) || '';
      }
      return j(200, {
        ok: true,
        buyers: idsB.map((id)=>({
            id: id,
            name: namesB[id] || ''
          }))
      });
    }
    if (act === 'sale-confirm-receipt') {
      const lidC = s(p.p_listing_id);
      if (!U.test(lidC)) return f(400, 'LISTING_REQUIRED', 'Send p_listing_id.');
      const rc = await db.from('sale_fees').select('id,listing_id,seller_id,buyer_id,status,buyer_confirmed_at').eq('listing_id', lidC).eq('buyer_id', sid).limit(1);
      if (rc.error) return f(500, 'SERVER_ERROR', 'sale_fees read: ' + rc.error.message, 'SERVER_ERROR_SALE');
      if (!rc.data || !rc.data.length) return f(403, 'NOT_THE_BUYER', 'Only the buyer recorded on this sale can confirm it.');
      const RC = rc.data[0];
      if (RC.buyer_confirmed_at) return j(200, {
        ok: true,
        already: true,
        listing_id: lidC
      });
      const nowC2 = new Date().toISOString();
      const ucr = await db.from('sale_fees').update({
        buyer_confirmed_at: nowC2,
        updated_at: nowC2
      }).eq('id', String(RC.id)).select('id').limit(1);
      if (ucr.error) return f(500, 'SERVER_ERROR', 'sale_fees update: ' + ucr.error.message, 'SERVER_ERROR_SALE');
      await notify(db, String(RC.seller_id), 'receipt', 'المشتري أكد إنه استلم', '', {
        listing_id: lidC
      });
      const cntS = await db.from('sale_fees').select('buyer_confirmed_at').eq('seller_id', String(RC.seller_id)).limit(1000);
      let soldC = 0;
      if (!cntS.error && cntS.data) {
        for (const x of cntS.data)if (x.buyer_confirmed_at) soldC++;
      }
      return j(200, {
        ok: true,
        listing_id: lidC,
        confirmed: true,
        sold_count: soldC
      });
    }
    if (act === 'mine') {
      const l = await db.from('listings').select('id,title,kind,status,animal_type,breed,city,country,price_pi,age_months,gender,vaccinated,description,images,contact_phone,boosted_until,created_at,views').eq('seller_id', sid).order('created_at', {
        ascending: false
      }).limit(100);
      if (l.error) return f(500, 'SERVER_ERROR', 'listings read: ' + l.error.message, 'SERVER_ERROR_LISTING');
      const ow = await db.from('sale_fees').select('listing_id,fee_pi').eq('seller_id', sid).eq('status', 'owed').limit(50);
      const owedRows = !ow.error && ow.data ? ow.data : [];
      const sc = await db.from('sale_fees').select('buyer_confirmed_at').eq('seller_id', sid).limit(1000);
      let soldCount = 0;
      if (!sc.error && sc.data) {
        for (const x of sc.data)if (x.buyer_confirmed_at) soldCount++;
      }
      return j(200, {
        ok: true,
        listings: l.data || [],
        owed: owedRows.map((x)=>({
            listing_id: String(x.listing_id),
            fee_pi: Number(x.fee_pi)
          })),
        sold_count: soldCount
      });
    }
    if (act === 'create') {
      const owc = await owedFee(db, sid);
      if (im === null || im.length < 1) return f(400, 'PHOTO_REQUIRED', 'Add at least one real photo of the animal. A listing without an uploaded photo is not published.');
      if (owc) {
        const payOk = await paymentPathAvailable(db);
        if (payOk) return f(409, 'FEE_OWED', 'Settle the owed sale fee of ' + String(owc.fee_pi) + ' Pi on listing ' + String(owc.listing_id) + ' before publishing a new listing.');
      }
      const g = await db.from('listings').select('id').eq('seller_id', sid).gte('created_at', new Date(Date.now() - 2e4).toISOString()).limit(1);
      if (g.error) return f(500, 'SERVER_ERROR', 'listings read: ' + g.error.message, 'SERVER_ERROR_LISTING');
      if (g.data && g.data.length) return f(429, 'TOO_FAST', 'Too soon, wait a few seconds.');
      const age = Math.min(400, Math.max(0, Math.trunc(n(p.p_age_months))));
      const row = {
        seller_id: sid,
        kind: s(p.p_kind) || 'sale',
        status: 'active',
        title: ti,
        animal_type: s(p.p_animal_type) || 'cat',
        breed: s(p.p_breed),
        city: ci,
        country: co,
        price_pi: Math.max(0, n(p.p_price)),
        age_months: age,
        gender: s(p.p_gender) || 'male',
        vaccinated: !!p.p_vaccinated,
        description: s(p.p_description)
      };
      if (im !== null) row.images = im;
      if (cph !== undefined) row.contact_phone = cph;
      const i = await db.from('listings').insert(row).select('id').limit(1);
      if (i.error) return f(500, 'SERVER_ERROR', 'listings insert: ' + i.error.message, 'SERVER_ERROR_LISTING');
      const id = i.data && i.data.length ? i.data[0].id : null;
      if (!id) return f(500, 'SERVER_ERROR', 'No listing id.', 'SERVER_ERROR_LISTING');
      await matchAlerts(db, String(id), row, sid);
      return j(200, {
        ok: true,
        id,
        status: 'active'
      });
    }
    const lid = s(p.p_id);
    if (!lid) return f(400, 'LISTING_REQUIRED', 'Send p_id.');
    if (act === 'remove') {
      const r1 = await db.from('listings').update({
        status: 'removed'
      }).eq('id', lid).eq('seller_id', sid).select('id,status').limit(1);
      if (r1.error) return f(500, 'SERVER_ERROR', 'listings update: ' + r1.error.message, 'SERVER_ERROR_LISTING');
      if (!r1.data || !r1.data.length) return f(404, 'NOT_FOUND', 'No listing of yours matches that id.');
      return j(200, {
        ok: true,
        id: r1.data[0].id,
        status: r1.data[0].status
      });
    }
    if (p.p_price !== undefined || p.p_kind !== undefined && s(p.p_kind) === 'sale') {
      const cur = await db.from('listings').select('kind,price_pi').eq('id', lid).eq('seller_id', sid).limit(1);
      if (cur.error) return f(500, 'SERVER_ERROR', 'listings read: ' + cur.error.message, 'SERVER_ERROR_LISTING');
      if (!cur.data || !cur.data.length) return f(404, 'NOT_FOUND', 'No listing of yours matches that id.');
      const ek = p.p_kind !== undefined ? s(p.p_kind) : String(cur.data[0].kind);
      const ep = p.p_price !== undefined ? Math.max(0, n(p.p_price)) : Number(cur.data[0].price_pi) || 0;
      if (ek === 'sale' && ep <= 0) return f(400, 'PRICE_REQUIRED', 'Set a price above 0 Pi, or publish as adoption.');
    }
    const pat = {};
    if (p.p_title !== undefined) {
      const v = s(p.p_title);
      if (!v) return f(400, 'TITLE_REQUIRED', 'The listing needs a title.');
      pat.title = v;
    }
    if (p.p_kind !== undefined) {
      const v = s(p.p_kind);
      if (!one(v, [
        'sale',
        'adoption'
      ])) return f(400, 'BAD_FIELD', 'p_kind');
      pat.kind = v;
    }
    if (p.p_animal_type !== undefined) {
      const v = s(p.p_animal_type);
      if (!one(v, [
        'dog',
        'cat',
        'bird',
        'rabbit',
        'other'
      ])) return f(400, 'BAD_FIELD', 'p_animal_type');
      pat.animal_type = v;
    }
    if (p.p_gender !== undefined) {
      const v = s(p.p_gender);
      if (!one(v, [
        'male',
        'female'
      ])) return f(400, 'BAD_FIELD', 'p_gender');
      pat.gender = v;
    }
    if (p.p_status !== undefined) {
      const v = s(p.p_status);
      if (one(v, [
        'active',
        'hidden'
      ])) pat.status = v;
      else if (v === 'sold') {
        const ow = await oweSale(db, sid, uid, lid, s(p.p_buyer_id));
        if (!ow.ok) return ow.res;
        return j(200, {
          ok: true,
          id: lid,
          status: 'sold',
          owed: true,
          sale_price_pi: ow.price,
          fee_pi: ow.fee,
          fee_pct: SALE_PCT,
          owes_fee: true
        });
      } else return f(409, 'BAD_STATUS', 'p_status can only be active, hidden or sold.');
    }
    if (p.p_price !== undefined) pat.price_pi = Math.max(0, n(p.p_price));
    if (p.p_age_months !== undefined) pat.age_months = Math.min(400, Math.max(0, Math.trunc(n(p.p_age_months))));
    if (p.p_breed !== undefined) pat.breed = s(p.p_breed);
    if (p.p_city !== undefined) pat.city = s(p.p_city);
    if (p.p_country !== undefined) pat.country = s(p.p_country);
    if (p.p_description !== undefined) pat.description = s(p.p_description);
    if (p.p_vaccinated !== undefined) pat.vaccinated = !!p.p_vaccinated;
    if (p.p_images !== undefined && im !== null) pat.images = im;
    if (p.p_contact_phone !== undefined) pat.contact_phone = cph === undefined ? null : cph;
    if (!Object.keys(pat).length) return f(400, 'BAD_FIELD', 'Nothing to update.');
    const r2 = await db.from('listings').update(pat).eq('id', lid).eq('seller_id', sid).select('id,status').limit(1);
    if (r2.error) return f(500, 'SERVER_ERROR', 'listings update: ' + r2.error.message, 'SERVER_ERROR_LISTING');
    if (!r2.data || !r2.data.length) return f(404, 'NOT_FOUND', 'No listing of yours matches that id.');
    return j(200, {
      ok: true,
      id: r2.data[0].id,
      status: r2.data[0].status
    });
  } catch (e) {
    return f(500, 'SERVER_ERROR', e instanceof Error ? e.message : String(e), 'SERVER_ERROR_UNKNOWN');
  }
});
