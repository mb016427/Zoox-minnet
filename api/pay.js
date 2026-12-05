const PiNetwork = require('pi-backend').default;

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method' });

  const apiKey = process.env.PI_API_KEY, seed = process.env.PI_WALLET_SEED;
  if (!apiKey || !seed) return res.status(500).json({ ok: false, error: 'server_not_configured' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const token = body && body.accessToken;
  if (typeof token !== 'string' || token.length < 10) return res.status(400).json({ ok: false, error: 'no_token' });

  let me;
  try {
    const r = await fetch('https://api.minepi.com/v2/me', { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) return res.status(401).json({ ok: false, error: 'bad_token' });
    me = await r.json();
  } catch (e) { return res.status(502).json({ ok: false, error: 'pi_unreachable' }); }
  if (!me || !me.uid) return res.status(401).json({ ok: false, error: 'bad_token' });

  const amount = Number(process.env.A2U_AMOUNT || 0.01);
  try {
    const pi = new PiNetwork(apiKey, seed);
    const paymentId = await pi.createPayment({ amount, memo: 'ZOOX test payment', metadata: { kind: 'a2u-test' }, uid: me.uid });
    const txid = await pi.submitPayment(paymentId);
    await pi.completePayment(paymentId, txid);
    return res.status(200).json({ ok: true, paymentId, txid, uid: me.uid, wallet: me.wallet_address || null });
  } catch (e) {
    const code = (e && e.code) || 'a2u_failed';
    return res.status(500).json({ ok: false, error: code, detail: (e && e.message) || null });
  }
};
