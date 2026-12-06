const PiNetwork = require('pi-backend').default;

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const out = {};
  try {
    const pi = new PiNetwork(process.env.PI_API_KEY || '', process.env.PI_WALLET_SEED || '');
    out.seedPub = pi.myKeypair.publicKey();
  } catch (e) {
    out.err = (e && e.message) || null;
  }
  return res.status(200).json(out);
};
