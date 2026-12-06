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
  const out = { keyHead: apiKey.slice(0, 4), keyLen: apiKey.length };

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const token = body && body.accessToken;
  if (typeof token !== 'string' || token.length < 10) return res.status(200).json({ ok: false, error: 'no_token' });

  try {
    const r = await fetch('https://api.minepi.com/v2/me', { headers: { Authorization: 'Bearer ' + token } });
    out.meStatus = r.status;
    const me = await r.json();
    out.meFields = Object.keys(me || {});
    out.uid = me && me.uid ? String(me.uid).slice(0, 8) + '...' : null;
    out.username = (me && me.username) || null;
    out.hasWallet = !!(me && me.wallet_address);
    if (!me || !me.uid) return res.status(200).json(out);

    try {
      const pi = new PiNetwork(apiKey, seed);
      const id = await pi.createPayment({ amount: 0.01, memo: 'ZOOX test payment', metadata: { kind: 'a2u-test' }, uid: me.uid });
      out.payOk = true;
      out.paymentId = id;
    } catch (e) {
      out.payOk = false;
      out.payErr = (e && e.message) || null;
      out.payStatus = (e && e.response && e.response.status) || null;
      out.payData = (e && e.response && e.response.data) || null;
    }
  } catch (e) {
    out.meErr = (e && e.message) || null;
  }
  return res.status(200).json(out);
};
