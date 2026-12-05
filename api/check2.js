module.exports = async function handler(req, res) {
  const apiKey = process.env.PI_API_KEY || '';
  const out = {};
  try {
    const r = await fetch('https://api.minepi.com/v2/payments', {
      method: 'POST',
      headers: { Authorization: 'Key ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ payment: { amount: 0.01, memo: 'diag', metadata: {}, uid: 'diag-check-1' } })
    });
    out.status = r.status;
    out.body = (await r.text()).slice(0, 400);
  } catch (e) {
    out.status = 'ERR';
    out.body = (e && e.message) || null;
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json(out);
};
