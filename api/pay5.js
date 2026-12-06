const PiNetwork = require('pi-backend').default;

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method' });

  const apiKey = process.env.PI_API_KEY || '';
  const seed = process.env.PI_WALLET_SEED || '';
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const token = body && body.accessToken;
  if (typeof token !== 'string' || token.length < 10) return res.status(200).json({ ok: false, error: 'no_token' });

  const out = {};
  try {
    const r = await fetch('https://api.minepi.com/v2/me', { headers: { Authorization: 'Bearer ' + token } });
    const me = await r.json();
    if (!me || !me.uid) return res.status(200).json({ ok: false, step: 'auth', meStatus: r.status });
    out.user = me.username || null;

    const pi = new PiNetwork(apiKey, seed);

    let id = null;
    try {
      id = await pi.createPayment({ amount: 0.01, memo: 'ZOOX test payment', metadata: { kind: 'a2u-test' }, uid: me.uid });
      out.created = true;
    } catch (e) {
      const d = e && e.response && e.response.data;
      if (d && d.error === 'ongoing_payment_found' && d.payment && d.payment.identifier) {
        id = d.payment.identifier;
        out.created = false;
      } else {
        return res.status(200).json({ ok: false, step: 'create', err: e.message, status: (e.response && e.response.status) || null, data: d || null });
      }
    }
    out.paymentId = id;

    let txid = null;
    try {
      txid = await pi.submitPayment(id);
      out.txid = typeof txid === 'string' ? txid : String(txid);
    } catch (e) {
      return res.status(200).json({ ok: false, step: 'submit', err: e.message, status: (e.response && e.response.status) || null, data: (e.response && e.response.data) || null, paymentId: id });
    }

    try {
      const done = await pi.completePayment(id, txid);
      out.completed = true;
      out.completeData = done || null;
    } catch (e) {
      return res.status(200).json({ ok: false, step: 'complete', err: e.message, status: (e.response && e.response.status) || null, data: (e.response && e.response.data) || null, paymentId: id, txid: out.txid });
    }

    return res.status(200).json(Object.assign({ ok: true }, out));
  } catch (e) {
    return res.status(200).json({ ok: false, step: 'outer', err: (e && e.message) || null });
  }
};
