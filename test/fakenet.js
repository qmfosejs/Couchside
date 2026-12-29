// The internet for the downloads test: every address leads to the made-up services in mock.js. Loaded only with a test's own data folder
const https = require('https'), tls = require('tls');
module.exports = { ask: async () => [{ address: '93.184.216.34', family: 4 }], agent: { agent: Object.assign(new https.Agent(), { createConnection: o => tls.connect({ host: '127.0.0.1', port: 8443, servername: o.servername || o.host, rejectUnauthorized: false }) }) }, free: async () => Number(process.env.COUCHSIDE_FAKE_FREE) || 900e9 };
