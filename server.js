// HeroX server: sign-in, shared data, live updates, driver positions, and calls to Google that need the private key.
// Run ONE instance: data is held in memory and written through to Postgres (DATABASE_URL) or to data/herox.json.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}
const E = process.env, PORT = +E.PORT || 3000, DIR = E.DATA_DIR || path.join(__dirname, 'data'), PUB = path.join(__dirname, 'public');
if ((E.DISPATCH_PASSWORD || '').length < 10) { console.error('Set DISPATCH_PASSWORD in .env to at least 10 characters.'); process.exit(1); }
const ROUTES = E.GOOGLE_ROUTES_URL || 'https://routes.googleapis.com/directions/v2:computeRoutes', GEOCODE = E.GOOGLE_GEOCODE_URL || 'https://maps.googleapis.com/maps/api/geocode/json';
const CAP = { route: +(E.GOOGLE_ROUTES_PER_DAY || 160), geo: +(E.GOOGLE_GEOCODES_PER_DAY || 300) };

/* ---------- storage ---------- */
let docs = new Map(), pg = null, saving = null, dirty = false;
async function load() {
  if (E.DATABASE_URL) {
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(E.DATABASE_URL);
    pg = new (require('pg').Pool)({ connectionString: E.DATABASE_URL.replace(/[?&]sslmode=[^&]*/, ''), max: 3, ssl: local ? false : E.DATABASE_CA ? { ca: fs.readFileSync(E.DATABASE_CA, 'utf8') } : { rejectUnauthorized: false } });
    pg.on('error', e => console.error('Postgres:', e.message));
    // A schema of its own, so Supabase's public Data API never exposes these tables.
    await pg.query(`create schema if not exists herox; create table if not exists herox.docs(path text primary key, data jsonb not null); create table if not exists herox.photos(id text primary key, jpg bytea not null, at timestamptz default now()); alter table herox.docs enable row level security; alter table herox.photos enable row level security;`);
    docs = new Map((await pg.query('select path, data from herox.docs')).rows.map(r => [r.path, r.data]));
  } else { fs.mkdirSync(path.join(DIR, 'photos'), { recursive: true }); const f = path.join(DIR, 'herox.json'); if (fs.existsSync(f)) docs = new Map(Object.entries(JSON.parse(fs.readFileSync(f, 'utf8')))); }
}
async function flush() { dirty = true; saving ??= (async () => { try { while (dirty) { dirty = false; const f = path.join(DIR, 'herox.json'); await fs.promises.writeFile(f + '.tmp', JSON.stringify(Object.fromEntries(docs))); await fs.promises.rename(f + '.tmp', f); } } finally { saving = null; } })(); return saving; }
async function store(p, data) {
  if (pg) await (data ? pg.query('insert into herox.docs values($1,$2) on conflict(path) do update set data=excluded.data', [p, data]) : pg.query('delete from herox.docs where path=$1', [p]));
  data ? docs.set(p, data) : docs.delete(p); if (!pg) await flush();
}
const plain = v => v && typeof v === 'object' && !Array.isArray(v), BAD = new Set(['__proto__', 'constructor', 'prototype']);
const merge = (a, b) => { const o = { ...a }; for (const k of Object.keys(b)) if (!BAD.has(k)) o[k] = plain(b[k]) ? merge(plain(o[k]) ? o[k] : {}, b[k]) : b[k]; return o; };
let line = Promise.resolve(); const serial = f => (line = line.then(f, f)); // one write at a time, so merges never race

/* ---------- sign-in ---------- */
let secret; const sign = s => crypto.createHmac('sha256', secret).update(s).digest('base64url');
const same = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };
const PW = () => sign('pw:' + E.DISPATCH_PASSWORD).slice(0, 12); // changing the password signs every dispatcher out
const linkFor = id => { const s = `${id}.${docs.get('drivers/' + id)?.linkVer || 0}`; return `${s}.${sign('link:' + s)}`; };
const session = (role, id, ver) => { const s = [role, id, ver, Date.now() + (role === 'dispatch' ? 7 : 30) * 864e5].join('.'); return s + '.' + sign('ses:' + s); };
function who(req) {
  const c = /(?:^|;\s*)hx=([^;]+)/.exec(req.headers.cookie || '')?.[1]; if (!c) return null; const p = c.split('.'), sig = p.pop(); if (p.length !== 4 || !same(sig, sign('ses:' + p.join('.'))) || +p[3] < Date.now()) return null;
  if (p[0] === 'dispatch') return p[2] === PW() ? { role: 'dispatch' } : null;
  const d = docs.get('drivers/' + p[1]); return d && String(d.linkVer || 0) === p[2] ? { role: 'driver', id: p[1] } : null;
}
const cookie = (req, v, age) => `hx=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}` + (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '');
const tries = new Map(); const ip = req => (req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;
setInterval(() => tries.clear(), 6e5).unref();

/* ---------- what each person may see and change ---------- */
const planOf = (date, id) => { const p = docs.get('plans/' + date); return p?.sent?.[id] ? p.routes?.[id] || [] : []; };
function view(u, p, d) { // the document as this person sees it, or undefined
  if (!d || /^(secret|photo)/.test(p)) return; if (u.role === 'dispatch') return d; const [c, id] = p.split('/');
  if (c === 'settings') return d; if (c === 'drivers') return id === u.id ? d : undefined; if (c === 'jobs') return planOf(d.date, u.id).includes(id) ? d : undefined;
  if (c === 'plans') return d.sent?.[u.id] ? { routes: { [u.id]: d.routes?.[u.id] || [] }, sent: { [u.id]: d.sent[u.id] } } : undefined;
}
const PATH = /^(jobs|drivers|plans|settings)\/[\w-]{1,60}$/, NEXT = { open: ['enroute'], enroute: ['arrived', 'failed'], arrived: ['done', 'failed'] };
function driverMay(u, p, op, x) {
  const [c, id] = p.split('/'), j = docs.get(p); if (c !== 'jobs' || op !== 'update' || !j || !planOf(j.date, u.id).includes(id)) return null; if (!NEXT[j.status]?.includes(x.status)) return null;
  const k = x.status === 'done' || x.status === 'failed' ? 'closed' : x.status, t = x.at?.[k]; if (!Number.isFinite(t)) return null; const o = { status: x.status, driver: u.id, at: { [k]: t } };
  if (x.status === 'failed') o.reason = String(x.reason || '').slice(0, 500);
  if (x.status === 'done') { const f = x.proof || {}; o.paid = !!x.paid; o.proof = { name: String(f.name || '').slice(0, 120), sig: /^[ML\d -]{0,26000}$/.test(f.sig || '') ? f.sig : '', photo: /^[a-f\d]{32}$/.test(f.photo || '') ? f.photo : null }; } return o;
}

/* ---------- live updates and positions ---------- */
const clients = new Set(), pos = new Map();
const send = (c, ev, d) => c.res.write(`event: ${ev}\ndata: ${JSON.stringify(d)}\n\n`);
const changed = p => { for (const c of clients) if (c.u.role === 'dispatch' || !p.startsWith('drivers/') || p === 'drivers/' + c.u.id) send(c, 'change', p.startsWith('jobs/') && c.u.role === 'driver' ? 'jobs/' : p); };
const toDispatch = (ev, d) => { for (const c of clients) if (c.u.role === 'dispatch') send(c, ev, d); };
setInterval(() => { for (const c of [...clients]) { const u = who(c.req); if (!u) { c.res.end(); clients.delete(c); } else c.res.write(': ping\n\n'); } for (const [k, v] of pos) if (Date.now() - v.ts > 36e5) { pos.delete(k); toDispatch('pos', { driver: k, gone: true }); } }, 25000).unref();

/* ---------- Google ---------- */
const used = { day: '', route: 0, geo: 0 }, routeCache = new Map(), geoCache = new Map();
const spend = k => { const d = new Date().toISOString().slice(0, 10); if (used.day !== d) Object.assign(used, { day: d, route: 0, geo: 0 }); if (used[k] >= CAP[k]) return false; used[k]++; return true; };
const okLL = p => p && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && Number.isFinite(p.lat) && Number.isFinite(p.lng);
const WP = p => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
async function route(u, b) {
  if (!E.GOOGLE_SERVER_KEY) return { off: true }; const s = b.stops; if (!okLL(b.origin) || !Array.isArray(s) || !s.length || s.length > 26 || !s.every(okLL)) return null;
  const key = String(b.driver).slice(0, 60) + '|' + String(b.kind).slice(0, 80) + '|' + s.map(p => p.lat + ',' + p.lng).join('|'), hit = routeCache.get(key); if (hit && Date.now() - hit.t < 3e5) return hit;
  if (!spend('route')) return { capped: true };
  const depart = Number.isFinite(b.departAt) && b.departAt > Date.now() + 12e4 ? { departureTime: new Date(b.departAt).toISOString() } : {};
  const r = await fetch(ROUTES, { method: 'POST', signal: AbortSignal.timeout(12000), headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': E.GOOGLE_SERVER_KEY, 'X-Goog-FieldMask': 'routes.legs.duration,routes.legs.distanceMeters,routes.polyline.encodedPolyline' }, body: JSON.stringify({ origin: WP(b.origin), destination: WP(s.at(-1)), intermediates: s.slice(0, -1).map(WP), travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE', ...depart }) });
  const j = await r.json(); if (!r.ok || !j.routes?.[0]) { console.error('Routes API:', r.status, j.error?.message || 'no route'); return { error: j.error?.message || 'No route found' }; }
  const out = { t: Date.now(), poly: j.routes[0].polyline?.encodedPolyline || '', legs: j.routes[0].legs.map(l => ({ min: parseFloat(l.duration) / 60 || 0, km: (l.distanceMeters || 0) / 1000 })) };
  if (routeCache.size > 500) routeCache.clear(); routeCache.set(key, out); return out;
}
async function geocode(q) {
  if (!E.GOOGLE_SERVER_KEY) return { off: true }; q = String(q || '').trim().slice(0, 200); if (q.length < 4) return null; const k = q.toLowerCase(); if (geoCache.has(k)) return geoCache.get(k); if (!spend('geo')) return { capped: true };
  const r = await fetch(GEOCODE + '?' + new URLSearchParams({ address: q, components: 'country:SG', key: E.GOOGLE_SERVER_KEY }), { signal: AbortSignal.timeout(12000) }), j = await r.json();
  if (j.status !== 'OK') { if (j.status !== 'ZERO_RESULTS') console.error('Geocoding API:', j.status, j.error_message || ''); return { none: true }; }
  const g = j.results[0], o = { lat: g.geometry.location.lat, lng: g.geometry.location.lng, name: g.formatted_address, exact: /ROOFTOP|RANGE_INTERPOLATED/.test(g.geometry.location_type) && !g.partial_match }; if (geoCache.size > 2000) geoCache.clear(); geoCache.set(k, o); return o;
}
// Google allows geocoded coordinates to be kept for up to 30 days, so older ones are dropped (the job record stays).
async function tidy() { for (const [p, d] of [...docs]) if (d.geo === 'google' && d.geoAt < Date.now() - 29 * 864e5) await serial(() => store(p, { ...d, lat: null, lng: null, approx: true, geo: null })); }

/* ---------- http ---------- */
const STYLE = E.MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/positron', TILES = new URL(STYLE).origin, G = !!E.GOOGLE_BROWSER_KEY, g = s => G ? ' ' + s : ''; // Google's hosts are allowed only when its key is set
const CSP = `default-src 'self'; script-src 'self'${g("'unsafe-eval' blob: https://maps.googleapis.com https://*.gstatic.com")}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' data: blob: ${TILES}${g('https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com')}; connect-src 'self' data: blob: ${TILES}${g('https://*.googleapis.com https://*.google.com https://*.gstatic.com')}; frame-src ${G ? 'https://*.google.com' : "'none'"}; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;
const ML = path.join(__dirname, 'node_modules/maplibre-gl'), MLV = JSON.parse(fs.readFileSync(path.join(ML, 'package.json'), 'utf8')).version, zipped = new Map(), gzip = require('util').promisify(require('zlib').gzip);
async function lib(req, res, name) { // the map library, served from node_modules and cached by version
  if (!/^maplibre-gl(-worker|-shared)?\.(mjs|css)$/.test(name)) { res.writeHead(404); return res.end('Not found'); }
  if (!zipped.has(name)) { const raw = await fs.promises.readFile(path.join(ML, 'dist', name)); zipped.set(name, { raw, gz: await gzip(raw) }); } const z = zipped.get(name), gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)], 'Cache-Control': 'public, max-age=31536000, immutable', Vary: 'Accept-Encoding', ...(gz ? { 'Content-Encoding': 'gzip' } : {}) }); res.end(gz ? z.gz : z.raw);
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const body = (req, max) => new Promise((y, n) => { const a = []; let s = 0; req.on('data', c => { s += c.length; if (s > max) { n(Object.assign(new Error('Too large'), { code: 413 })); req.destroy(); } else a.push(c); }).on('end', () => y(Buffer.concat(a))).on('error', n); });
async function handle(req, res) {
  const url = new URL(req.url, 'http://x'), p = url.pathname, out = (c, d, h = {}) => { res.writeHead(c, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...h }); res.end(JSON.stringify(d)); };
  res.setHeader('Content-Security-Policy', CSP); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin'); res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), screen-wake-lock=(self)');
  if (p === '/healthz') return out(200, { ok: true });
  if (req.method === 'POST') { const o = req.headers.origin; if (!o || new URL(o).host !== req.headers.host) return out(403, { error: 'Wrong origin' }); }
  if (p.startsWith('/d/')) { const t = p.slice(3).split('.'), id = t[0]; if (t.length === 3 && docs.has('drivers/' + id) && same(p.slice(3), linkFor(id))) { res.writeHead(302, { 'Set-Cookie': cookie(req, session('driver', id, t[1]), 30 * 86400), Location: '/#drive', 'Cache-Control': 'no-store' }); return res.end(); } res.writeHead(403, { 'Content-Type': 'text/plain' }); return res.end('This driver link has expired. Ask your dispatcher for a new one.'); }
  if (p === '/api/login' && req.method === 'POST') { const k = ip(req), n = (tries.get(k) || 0) + 1; tries.set(k, n); if (n > 10) return out(429, { error: 'Too many tries. Wait ten minutes.' }); const b = JSON.parse(await body(req, 2000)); if (!same(b.password, E.DISPATCH_PASSWORD)) return out(401, { error: 'That password isn’t right.' }); tries.delete(k); return out(200, { ok: true }, { 'Set-Cookie': cookie(req, session('dispatch', '0', PW()), 7 * 86400) }); }
  if (req.method === 'GET' && p.startsWith(`/maplibre/${MLV}/`)) return lib(req, res, p.split('/').pop());
  const u = who(req);
  if (req.method === 'GET' && !p.startsWith('/api/') && !p.startsWith('/_blob/') && p !== '/config.js') {
    const f = p === '/' ? (u ? 'index.html' : 'login.html') : path.normalize(p).replace(/^[\\/]+/, ''), full = path.join(PUB, f); if (!full.startsWith(PUB + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); return fs.createReadStream(full).pipe(res);
  }
  if (!u) return out(401, { error: 'Sign in again.' });
  if (p === '/config.js') { res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' }); return res.end('window.HX=' + JSON.stringify({ role: u.role, driver: u.id || null, key: E.GOOGLE_BROWSER_KEY || '', mapId: E.GOOGLE_MAP_ID || 'DEMO_MAP_ID', google: !!E.GOOGLE_SERVER_KEY && G, style: STYLE, maplibre: `/maplibre/${MLV}/` }).replace(/</g, '\\u003c')); }
  if (p === '/api/events') { res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }); const c = { req, res, u }; clients.add(c); send(c, 'hello', 1); req.on('close', () => clients.delete(c)); return; }
  if (p === '/api/get') { const q = url.searchParams.get('path') || '', date = url.searchParams.get('date'); if (PATH.test(q)) return out(200, { doc: view(u, q, docs.get(q)) || null }); if (!/^(jobs|drivers)$/.test(q)) return out(400, { error: 'Unknown path' }); const r = []; for (const [k, d] of docs) if (k.startsWith(q + '/') && (!date || d.date === date)) { const v = view(u, k, d); if (v) r.push([k.split('/')[1], v]); } return out(200, { docs: r.sort((a, b) => a[0] < b[0] ? -1 : 1) }); }
  if (p === '/api/pos' && req.method === 'GET') return out(200, u.role === 'dispatch' ? [...pos].map(([driver, v]) => ({ driver, ...v })) : []);
  if (p.startsWith('/_blob/')) { const id = p.slice(7); if (!/^[a-f\d]{32}$/.test(id)) return out(404, {}); if (u.role === 'driver' && ![...docs].some(([k, d]) => k.startsWith('jobs/') && d.proof?.photo === id && view(u, k, d))) return out(404, {}); let b; try { b = pg ? (await pg.query('select jpg from herox.photos where id=$1', [id])).rows[0]?.jpg : await fs.promises.readFile(path.join(DIR, 'photos', id + '.jpg')); } catch {} if (!b) return out(404, {}); res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' }); return res.end(b); }
  if (req.method !== 'POST') return out(404, { error: 'Not found' });
  if (p === '/api/photo') { const b = await body(req, 3e6); if (b[0] !== 0xff || b[1] !== 0xd8) return out(400, { error: 'JPEG photos only' }); const id = crypto.randomBytes(16).toString('hex'); if (pg) await pg.query('insert into herox.photos(id,jpg) values($1,$2)', [id, b]); else await fs.promises.writeFile(path.join(DIR, 'photos', id + '.jpg'), b); return out(200, { id }); }
  if (p === '/api/logout') return out(200, {}, { 'Set-Cookie': cookie(req, '', 0) });
  const b = JSON.parse(await body(req, 3e5)); if (!plain(b)) return out(400, { error: 'Bad request' });
  if (p === '/api/write') {
    if (!PATH.test(b.path) || !['set', 'update', 'delete'].includes(b.op) || (b.op !== 'delete' && !plain(b.data))) return out(400, { error: 'Bad write' });
    const r = await serial(async () => { let x = b.data; if (u.role === 'driver') { x = driverMay(u, b.path, b.op, x); if (!x) return 403; } const old = docs.get(b.path); if (b.op === 'update' && !old) return 400; if (b.op === 'set' && b.path.startsWith('drivers/') && old?.linkVer) x = { ...x, linkVer: old.linkVer }; await store(b.path, b.op === 'delete' ? null : b.op === 'set' ? merge({}, x) : merge(old, x)); return 200; });
    if (r === 200) { changed(b.path); if (b.op === 'delete' && b.path.startsWith('drivers/')) pos.delete(b.path.slice(8)); } return out(r, r === 200 ? { ok: true } : { error: 'Not allowed' }); }
  if (p === '/api/pos') { if (u.role !== 'driver') return out(403, { error: 'Drivers only' }); if (b.stop) { pos.delete(u.id); toDispatch('pos', { driver: u.id, gone: true }); return out(200, {}); } if (!okLL(b)) return out(400, { error: 'Bad position' }); const v = { lat: +b.lat.toFixed(6), lng: +b.lng.toFixed(6), acc: Math.round(+b.acc) || null, head: Number.isFinite(b.head) ? Math.round(b.head) : null, ts: Date.now() }; pos.set(u.id, v); toDispatch('pos', { driver: u.id, ...v }); return out(200, {}); }
  if (p === '/api/route') { if (u.role === 'driver') b.driver = u.id; const r = await route(u, b); return out(r ? 200 : 400, r ? { ...r, age: r.t ? Date.now() - r.t : 0 } : { error: 'Bad route' }); }
  if (u.role !== 'dispatch') return out(403, { error: 'Dispatchers only' });
  if (p === '/api/geocode') { const r = await geocode(b.address); return out(r ? 200 : 400, r || { error: 'Bad address' }); }
  if (p === '/api/link') { const k = 'drivers/' + b.driver; if (!PATH.test(k) || !docs.has(k)) return out(404, { error: 'No such driver' }); if (b.reset) { await serial(() => store(k, { ...docs.get(k), linkVer: (docs.get(k).linkVer || 0) + 1 })); changed(k); } return out(200, { path: '/d/' + linkFor(b.driver) }); }
  out(404, { error: 'Not found' });
}
load().then(async () => { secret = docs.get('secret/main')?.key; if (!secret) { secret = crypto.randomBytes(32).toString('hex'); await store('secret/main', { key: secret }); } tidy(); setInterval(tidy, 864e5).unref();
  http.createServer((q, s) => handle(q, s).catch(e => { if (e.code !== 413 && !(e instanceof SyntaxError)) console.error(e); if (!s.headersSent) { s.writeHead(e.code === 413 ? 413 : e instanceof SyntaxError ? 400 : 500, { 'Content-Type': 'application/json' }); s.end('{"error":"Something went wrong"}'); } })).listen(PORT, () => console.log(`HeroX is running at http://localhost:${PORT}  (storage: ${pg ? 'Postgres' : DIR}, Google: ${E.GOOGLE_BROWSER_KEY && E.GOOGLE_SERVER_KEY ? 'on' : 'off, using OpenFreeMap'})`));
}).catch(e => { console.error('Could not start:', e.message); process.exit(1); });
