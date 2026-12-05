const PiNetwork = require('pi-backend').default;
const ALLOWED = ['https://mb016427.github.io', 'https://zoox-minnet.vercel.app'];

module.exports = async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (ALLOWED.includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method' });

  const apiKey = process.env.PI_API_KEY, seed = process.env.PI_WALLET_SEED;
  if (!apiKey || !seed) return res.status(500).json({ ok: false, error: 'server_not_configured' });

  let token = req.body && req.body.accessToken;
  if (typeof token !== 'string' || token.length < 10) return res.status(400).json({ ok: false, error: 'no_token' });

  let me;
  try {
    const r = await fetch('https://api.minepi.com/v2/me', { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) return res.status(401).json({ ok: false, error: 'bad_token' });
    me = await r.json();
  } catch (e) { return res.status(502).json({ ok: false, error: 'pi_unreachable' }); }
  if (!me.uid) return res.status(401).json({ ok: false, error: 'bad_token' });
  if (!me.wallet_address) return res.status(403).json({ ok: false, error: 'no_wallet_address' });

  const amount = Number(process.env.A2U_AMOUNT || 0.01);
  try {
    const pi = new PiNetwork(apiKey, seed);
    const paymentId = await pi.createPayment({ amount, memo: 'ZOOX test payment', metadata: { kind: 'a2u-test' }, uid: me.uid });
    const txid = await pi.submitPayment(paymentId);
    await pi.completePayment(paymentId, txid);
    return res.status(200).json({ ok: true, paymentId, txid });
  } catch (e) {
    const code = (e && e.code) || 'a2u_failed';
    console.error('a2u error', code, e && e.message);
    return res.status(500).json({ ok: false, error: code });
  }
};
