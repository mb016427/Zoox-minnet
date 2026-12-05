module.exports = async function handler(req, res) {
  const apiKey = process.env.PI_API_KEY || '';
  const seed = process.env.PI_WALLET_SEED || '';
  const out = {
    keyLen: apiKey.length,
    keyHead: apiKey.slice(0, 4),
    keyTail: apiKey.slice(-2),
    keyHasSpace: /\s/.test(apiKey),
    seedLen: seed.length,
    seedHead: seed.slice(0, 1),
    seedHasSpace: /\s/.test(seed),
    apiStatus: null,
    apiBody: null
  };
  try {
    const r = await fetch('https://api.minepi.com/v2/payments?limit=1', {
      headers: { Authorization: 'Key ' + apiKey }
    });
    out.apiStatus = r.status;
    const t = await r.text();
    out.apiBody = t.slice(0, 200);
  } catch (e) {
    out.apiStatus = 'ERR';
    out.apiBody = (e && e.message) || null;
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json(out);
};
