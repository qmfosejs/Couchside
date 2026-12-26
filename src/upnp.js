'use strict';
// Asks the home router to let friends reach this PC on one port, for as long as a watch party runs.
const dgram = require('dgram'), http = require('http'), os = require('os');
const get = (url, opts = {}, body) => new Promise((ok, no) => { const r = http.request(url, { timeout: 5000, ...opts }, s => { let t = ''; s.setEncoding('utf8'); s.on('data', d => { t += d; if (t.length > 3e5) r.destroy(); }); s.on('end', () => ok({ status: s.statusCode, text: t })); }); r.on('error', no); r.on('timeout', () => r.destroy(new Error('timeout'))); r.end(body); });
const near = a => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a), shared = a => /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a);
function find(local, ms = 3500, port = 1900, group = '239.255.255.250') {
  return new Promise(ok => {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true }), got = new Set(), end = () => { try { s.close(); } catch { } ok([...got]); }, t = setTimeout(end, ms);
    s.on('error', () => { clearTimeout(t); end(); }); s.on('message', (m, from) => { const u = /^location:\s*(http:\/\/\S+)/im.exec(m.toString())?.[1]; try { if (u && new URL(u).hostname === from.address) got.add(u); } catch { } }); // a router speaks for itself only
    s.bind(0, local, () => { for (const st of ['urn:schemas-upnp-org:device:InternetGatewayDevice:1', 'urn:schemas-upnp-org:device:InternetGatewayDevice:2', 'urn:schemas-upnp-org:service:WANIPConnection:1']) s.send(`M-SEARCH * HTTP/1.1\r\nHOST: ${group}:${port}\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`, port, group, () => { }); });
  });
}
async function service(url) { const { text } = await get(url), base = /<URLBase>([^<]+)</i.exec(text)?.[1] || url; for (const m of text.matchAll(/<service>([\s\S]*?)<\/service>/gi)) { const type = /<serviceType>\s*(urn:schemas-upnp-org:service:WAN(?:IP|PPP)Connection:\d)\s*</i.exec(m[1])?.[1], ctl = /<controlURL>\s*([^<\s]+)/i.exec(m[1])?.[1]; if (type && ctl) { const c = new URL(ctl, base); if (c.hostname === new URL(url).hostname) return { type, url: c.href }; } } return null; }
async function soap(s, action, args = {}) { const body = `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${s.type}">${Object.entries(args).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</u:${action}></s:Body></s:Envelope>`; const r = await get(s.url, { method: 'POST', headers: { 'content-type': 'text/xml; charset="utf-8"', soapaction: `"${s.type}#${action}"`, 'content-length': Buffer.byteLength(body) } }, body); if (r.status !== 200) throw new Error(/<errorCode>(\d+)/.exec(r.text)?.[1] || `HTTP ${r.status}`); return r.text; }

class Door {
  // Opens the port. Resolves with { address } others can use, or throws a plain reason
  async open(port, local, how = {}) {
    this.port = port; const urls = await find(local, how.ms, how.port, how.group); if (!urls.length) throw new Error('router-silent'); let why = 'router-refused';
    for (const u of urls) try {
      const s = await service(u); if (!s) continue; const args = { NewRemoteHost: '', NewExternalPort: port, NewProtocol: 'TCP', NewInternalPort: port, NewInternalClient: local, NewEnabled: 1, NewPortMappingDescription: 'Couchside watch party' };
      try { await soap(s, 'AddPortMapping', { ...args, NewLeaseDuration: 7200 }); this.lease = true; } catch (e) { if (e.message !== '725') throw e; await soap(s, 'AddPortMapping', { ...args, NewLeaseDuration: 0 }); this.lease = false; } // some routers only do lasting ones
      this.s = s; this.args = args; const address = /<NewExternalIPAddress>([^<]*)/.exec(await soap(s, 'GetExternalIPAddress'))?.[1] || ''; if (!address || near(address) || shared(address) || address === '0.0.0.0') { await this.close(); why = 'provider-blocks'; continue; }
      this.timer = setInterval(() => { if (this.lease) soap(s, 'AddPortMapping', { ...args, NewLeaseDuration: 7200 }).catch(() => { }); }, 3600e3); this.timer.unref?.(); return { address };
    } catch { /* another router, or the reason below */ } throw new Error(why);
  }
  async close() { clearInterval(this.timer); const s = this.s; this.s = null; if (s) await soap(s, 'DeletePortMapping', { NewRemoteHost: '', NewExternalPort: this.port, NewProtocol: 'TCP' }).catch(() => { }); }
}
module.exports = { Door, find, service };
