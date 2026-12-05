const PiNetwork = require('pi-backend').default;
module.exports = async function handler(req, res) {
  const apiKey = process.env.PI_API_KEY || '';
  const seed = process.env.PI_WALLET_SEED || '';
  const out = { keyLen: apiKey.length, keyHead: apiKey.slice(0, 4), keyTail: apiKey.slice(-2) };
  try {
    const pi = new PiNetwork(apiKey, seed);
    out.hasCreate = typeof pi.createPayment === 'function';
    const id = await pi.createPayment({ amount: 0.01, memo: 'diag', metadata: {}, uid: 'diag-check-1' });
    out.ok = true;
    out.id = id;
  } catch (e) {
    out.err = (e && e.message) || null;
    out.status = (e && e.response && e.response.status) || null;
    out.data = (e && e.response && e.response.data) || null;
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json(out);
};
