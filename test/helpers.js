// Starts a real HeroX server on a spare port, with Google's two services replaced by a local stand-in.
const { spawn } = require('node:child_process'), http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const PASSWORD = 'correct-horse-9', ROOT = path.join(__dirname, '..');
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
async function fakeGoogle() {
  const calls = { route: [], geo: 0 };
  const s = http.createServer((q, r) => { let b = ''; q.on('data', c => b += c).on('end', () => {
    if (q.method === 'POST') { const j = JSON.parse(b); calls.route.push(j); return r.end(JSON.stringify({ routes: [{ legs: Array(j.intermediates.length + 1).fill({ duration: '600s', distanceMeters: 5000 }), polyline: { encodedPolyline: '_p~iF~ps|U_ulLnnqC' } }] })); }
    calls.geo++; r.end(JSON.stringify({ status: 'OK', results: [{ formatted_address: '1 Mock Rd, Singapore', geometry: { location: { lat: 1.301234, lng: 103.851234 }, location_type: 'ROOFTOP' } }] })); }); });
  const port = await listen(s); return { url: `http://127.0.0.1:${port}`, calls, close: () => { s.closeAllConnections(); s.close(); } };
}
async function start(extra = {}) {
  const t = http.createServer(), port = await listen(t); await new Promise(r => t.close(r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'herox-')), env = { ...process.env, PORT: port, DISPATCH_PASSWORD: PASSWORD, DATA_DIR: dir, DATABASE_URL: process.env.TEST_DATABASE_URL || '', GOOGLE_SERVER_KEY: '', GOOGLE_BROWSER_KEY: '', ...extra };
  if (env.DATABASE_URL) { const { Client } = require('pg'), c = new Client({ connectionString: env.DATABASE_URL }); await c.connect(); await c.query('drop schema if exists herox cascade'); await c.end(); } // TEST_DATABASE_URL must be a throwaway database
  const url = `http://localhost:${port}`; let proc;
  const up = async () => { proc = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'] }); for (let i = 0; i < 100; i++) { try { if ((await fetch(url + '/healthz')).ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error('Server did not start'); };
  const down = () => new Promise(r => { proc.once('exit', r); proc.kill(); }); await up();
  const call = async (p, body, cookie = '') => { const r = await fetch(url + p, { redirect: 'manual', method: body === undefined ? 'GET' : 'POST', headers: { Origin: url, Cookie: cookie, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], json: await r.json().catch(() => null) }; };
  return { url, call, up, down, stop: async () => { await down(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
module.exports = { start, fakeGoogle, PASSWORD, ROOT };
