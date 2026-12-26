{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = ['#0b6e99', '#b3361a', '#5b4bb5', '#1b7a4b', '#a4286a', '#8a5a00', '#3b5163', '#007a7a'];
const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const clock = () => H?.demo ? midnight(H.demo.date) + 36e6 + Date.now() - H.demo.born : Date.now(); // the demo's day always starts at 10:00
const today = () => ymd(new Date(clock()));
const shift = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
const midnight = s => { const [y, m, d] = s.split('-').map(Number); return +new Date(y, m - 1, d); };
const mouse = matchMedia('(hover:hover) and (pointer:fine)').matches, phone = matchMedia('(max-width:600px)');
const H = window.HX || null, POS = new Map(); // H is set only on a self-hosted server
if (H?.demo) H.demo.born = Date.now() - H.demo.age;
const S = { view: 'plan', date: today(), jobs: new Map(), drivers: new Map(), plan: { routes: {}, sent: {} }, cfg: CFG, sel: null, me: ls.get('hd-me'), ready: false, mode: 'wait', undo: [], pin: null, drag: null };
const stamp = () => Math.round((clock() - midnight(S.date)) / 6000) / 10; // minutes since midnight of the open date
const nowMin = () => S.date === today() ? stamp() : null;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const money = n => '$' + Number(n || 0).toFixed(2);

/* ---------- storage: the shared database, or this page's memory when there is none ---------- */
let db = null, assets = null, dl = null, subs = []; const chain = {}, wait = ms => new Promise(r => setTimeout(r, ms));
function write(path, op, data) {
  const run = async () => {
    if (!db) { local(path, op, data); return true; }
    for (let i = 0; ; i++) try { await (op === 'delete' ? db.doc(path).delete() : db.doc(path)[op](data)); return true; }
      catch (e) { if (i < 4 && (e.code === 'unavailable' || e.code === 'resource_exhausted')) { await wait(500 * 2 ** i + Math.random() * 300); continue; }
        toast(e.code === 'invalid_argument' ? 'Not saved. Your access may be view-only; ask the owner for Contributor access.' : e.code === 'quota_exceeded' ? 'Not saved. Storage is full; delete old jobs first.' : 'Not saved. The connection dropped; try again.'); return false; }
  };
  return chain[path] = (chain[path] || Promise.resolve()).then(run, run);
}
const mem = {};
const deep = (a, b) => { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? deep(o[k] && typeof o[k] === 'object' ? o[k] : {}, b[k]) : b[k]; return o; };
function local(p, op, d) { if (op === 'delete') delete mem[p]; else mem[p] = op === 'set' ? d : deep(mem[p] || {}, d); pull(); }
function pull() { const of = c => Object.keys(mem).filter(k => k.startsWith(c + '/')).map(k => [k.split('/')[1], mem[k]]);
  S.jobs = new Map(of('jobs').filter(([, d]) => d.date === S.date).map(([id, d]) => [id, fixJob(id, d)])); S.drivers = new Map(of('drivers').map(([id, d]) => [id, fixDrv(id, d)]));
  S.plan = fixPlan(mem['plans/' + S.date]); S.cfg = { ...CFG, ...mem['settings/main'] }; S.ready = true; render(); }
const num = (v, d) => Number.isFinite(+v) && v !== null && v !== '' ? +v : d;
const fixJob = (id, d) => ({ customer: '', address: '', phone: '', notes: '', ref: '', status: 'open', type: 'delivery', ...d, id, lat: num(d.lat, 1.35), lng: num(d.lng, 103.82), from: num(d.from, 540), to: num(d.to, 1080), service: num(d.service, 5), load: num(d.load, 1), cod: num(d.cod, 0), at: d.at || {}, proof: d.proof || null });
const fixDrv = (id, d) => ({ name: 'Driver', vehicle: '', phone: '', on: true, ...d, id, cap: num(d.cap, 20), start: num(d.start, 540), end: num(d.end, 1080), color: COLORS.includes(d.color) ? d.color : COLORS[0] });
const fixPlan = d => ({ routes: d?.routes || {}, sent: d?.sent || {}, exists: !!d });
function status(mode, text) { S.mode = mode; $('#live').className = mode === 'on' ? 'on' : ''; $('#live span').textContent = text; }
let timer;
function arm() { clearTimeout(timer); timer = setTimeout(() => { status('wait', 'Not reaching the server'); if (!S.ready) { $('#jl').innerHTML = '<div class="empty"><p>Your jobs can’t be reached yet. This page keeps trying.</p></div>'; } }, 10000); }
const dead = e => { clearTimeout(timer); status('off', 'Offline, reload to reconnect'); console.warn(e); };
function live(meta) { if (!meta.fromCache) { clearTimeout(timer); status('on', 'Live'); } }
function openDay() {
  subs.forEach(f => f()); subs = []; S.undo = []; $('#date').value = S.date;
  if (!db) { if (S.mode === 'mem') pull(); return; }
  S.jobs = new Map(); S.plan = fixPlan(); S.ready = false; arm(); const d = S.date;
  subs.push(db.collection('jobs').where('date', '==', d).onSnapshot(q => { S.jobs = new Map(q.docs.map(x => [x.id, fixJob(x.id, x.data())])); S.ready = S.ready || !q.metadata.fromCache || q.size > 0; live(q.metadata); render(); }, dead),
    db.doc('plans/' + d).onSnapshot(x => { S.plan = fixPlan(x.exists ? x.data() : null); render(); }, dead));
}
async function boot() {
  const use = n => window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
  db = await use('db');
  if (!db) { status('mem', 'Preview, nothing is saved'); pull(); }
  else {
    db.collection('drivers').onSnapshot(q => { S.drivers = new Map(q.docs.map(x => [x.id, fixDrv(x.id, x.data())])); render(); }, dead);
    db.doc('settings/main').onSnapshot(x => { S.cfg = { ...CFG, ...(x.exists ? x.data() : {}) }; render(); }, dead);
    openDay();
  }
  if (H?.demo && H.role === 'dispatch') Promise.all(['jobs', 'drivers'].map(p => H.api('/api/get?path=' + p))).then(r => { if (r.every(x => !x.docs.length)) sample(); }).catch(() => {});
  if (H?.role === 'driver' && share.on) startShare(); assets = await use('assets'); dl = await use('downloads'); render();
}

/* ---------- derived state ---------- */
let D = {}; const ROUTE = new Map();
function derive() {
  const seen = new Set(), by = {}, info = new Map(); const now = nowMin();
  const ds = [...S.drivers.values()].sort((a, b) => a.name.localeCompare(b.name));
  for (const d of ds) {
    const ts = (S.plan.routes[d.id] || []).filter(id => S.jobs.has(id) && !seen.has(id) && seen.add(id)).map(id => S.jobs.get(id));
    by[d.id] = schedule(d, ts, S.cfg, now); by[d.id].stops.forEach((s, i) => info.set(s.j.id, { ...s, d, n: i + 1 }));
  }
  D = { ds, by, info, now, un: [...S.jobs.values()].filter(j => !seen.has(j.id)) };
}
const ST = { open: 'Planned', enroute: 'On the way', arrived: 'Arrived', done: 'Delivered', failed: 'Failed' };
const stText = j => j.status === 'done' && j.type === 'pickup' ? 'Collected' : j.status === 'open' && !D.info.has(j.id) ? 'Unplanned' : ST[j.status] || j.status;
const win = j => hm(j.from) + '–' + hm(j.to);
const routesNow = () => Object.fromEntries(D.ds.map(d => [d.id, D.by[d.id].stops.map(s => s.j.id)]));
async function savePlan(next, keep = true) {
  if (keep) S.undo.push(routesNow());
  const changed = {}, cur = S.plan.routes; for (const k in next) if (JSON.stringify(next[k]) !== JSON.stringify(cur[k] || [])) changed[k] = next[k];
  if (!Object.keys(changed).length) return true;
  return write('plans/' + S.date, S.plan.exists ? 'update' : 'set', S.plan.exists ? { routes: changed } : { routes: next, sent: {} });
}
function moveJob(id, drv, before) {
  const j = S.jobs.get(id); if (!j || closed(j) || active(j)) return toast('That stop is already under way.');
  const r = routesNow(); for (const k in r) r[k] = r[k].filter(x => x !== id);
  if (drv) { const i = before && before !== id ? r[drv].indexOf(before) : -1; const min = D.by[drv].stops.filter(s => closed(s.j) || active(s.j)).length; r[drv].splice(i < 0 ? r[drv].length : Math.max(i, min), 0, id); }
  savePlan(r);
}
function autoPlan() {
  derive(); const ds = D.ds.filter(d => d.on); if (!ds.length) return toast('Add a driver who is on shift first, under Fleet.');
  const all = $('#scope').value === 'all', routes = {}, jobs = D.un.filter(j => j.status === 'open');
  for (const d of ds) { routes[d.id] = D.by[d.id].stops.map(s => s.j).filter(j => !all || closed(j) || active(j) || (jobs.push(j), false)); }
  if (!jobs.length) return toast('Every job is already on a route.');
  const res = optimise({ drivers: ds, routes, jobs, cfg: { ...S.cfg, raw: true }, now: D.now, goal: $('#goal').value });
  const next = routesNow(); for (const k in res.routes) next[k] = res.routes[k].map(j => j.id); savePlan(next);
  toast(`${jobs.length - res.left.length} of ${jobs.length} jobs planned.` + (res.left.length ? ` ${res.left.length} can’t be met on time with the drivers on shift, so they stay unplanned.` : ''));
}

/* ---------- drawing ---------- */
const put = (el, h) => { if (el._h !== h) { const f = document.activeElement, k = el.contains(f) && f.dataset.k; el.innerHTML = h; el._h = h; if (k) el.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus(); } };
function render() {
  if (S.drag) return; derive(); prune(); if (H) { clearTimeout(S.tt); S.tt = setTimeout(traffic, 1200); }
  $$('nav button').forEach(b => b.dataset.v === S.view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  for (const v of ['plan', 'drive', 'results', 'fleet']) $('#' + v).hidden = v !== S.view;
  ({ plan: drawPlan, drive: drawDrive, results: drawResults, fleet: drawFleet })[S.view](); drawDriveMap();
  if (dlg.open && S.show) { const f = document.activeElement; if (!(f?.tagName === 'SELECT' && dlg.contains(f))) S.jobs.has(S.show) ? put(dlg, detail(S.show)) : closeDlg(); }
}
function drawPlan() {
  if (!S.ready) return;
  const q = $('#q').value.toLowerCase(), f = $('#flt').value, all = [...S.jobs.values()];
  const list = all.filter(j => (f === 'all' || (f === 'un' && !D.info.has(j.id)) || (f === 'go' && D.info.has(j.id) && !closed(j)) || (f === 'late' && D.info.get(j.id)?.late && !closed(j)) || f === j.status) && (!q || [j.customer, j.address, j.ref, j.phone, j.notes].join(' ').toLowerCase().includes(q))).sort((a, b) => a.from - b.from || a.to - b.to);
  $('#jh').textContent = all.length === 1 ? '1 job' : all.length + ' jobs';
  put($('#jl'), !all.length ? `<div class="empty"><h3>No jobs on this day yet</h3><p>Add a job, import a CSV, or load a sample day to see the whole flow: plan, release, drive, proof.</p><button class="p" data-a="sample">Load a sample day</button><p class="m">Expected to see jobs? The owner may need to give you Contributor access.</p></div>`
    : list.map(j => { const i = D.info.get(j.id); return `<button class="job${S.sel === j.id ? ' sel' : ''}" data-j="${esc(j.id)}" data-k="j${esc(j.id)}" ${closed(j) || active(j) || !mouse ? '' : 'draggable="true"'}><span class="t">${hm(j.from)}<br>${hm(j.to)}</span><span><b>${esc(j.customer)}</b><br><span class="m">${j.type === 'pickup' ? 'Pickup, ' : ''}${esc(j.address)}</span><br><span class="tag ${i?.late ? 'late' : j.status === 'done' ? 'good' : j.status === 'failed' ? 'late' : ''}">${esc(stText(j))}${i ? ', ' + esc(i.d.name) : ''}${i?.late && !closed(j) ? `, ${Math.ceil(i.late)} min late` : ''}</span></span></button>`; }).join('')
      || `<div class="empty"><p>${f === 'un' && !q ? 'Everything is on a route.' : 'No jobs match.'}</p>${f !== 'all' || q ? '<button data-a="showall">Show all jobs</button>' : ''}</div>`);
  put($('#rl'), D.ds.map(d => { const r = D.by[d.id], sent = S.plan.sent[d.id], n = r.stops.length;
    return !d.on && !n ? '' : `<div class="rt" data-d="${esc(d.id)}"><div class="rh" style="background:${d.color}"><div class="row"><h3>${esc(d.name)}</h3>${n ? sent ? '<span class="tag">Released</span>' : `<button data-a="send" data-d="${esc(d.id)}">Release</button>` : ''}</div><span style="font-size:14px">${n ? `${n} stops, ${r.dist.toFixed(1)} km, back ${hm(r.finish)}` : esc(d.vehicle) + ', ' + hm(d.start) + '–' + hm(d.end)}</span><span style="font-size:14px">Load ${r.peak} of ${d.cap}${r.over ? ', <b>over capacity</b>' : ''}${r.late ? `, <b>${r.late} late</b>` : ''}${r.overtime ? `, <b>${Math.ceil(r.overtime)} min past shift</b>` : ''}</span></div>${r.stops.map((s, i) => stopRow(s, i, d)).join('') || `<p class="m" style="padding:12px 14px">${mouse ? 'Drag jobs here, or use Auto-plan.' : 'Tap a job to assign it, or use Auto-plan.'}</p>`}</div>`; }).join('')
    || '<div class="empty"><h3>No drivers yet</h3><p>Add who is driving, their vehicle capacity and shift.</p><button data-a="newdrv">Add driver</button></div>');
  const tot = D.ds.reduce((s, d) => s + D.by[d.id].dist, 0), late = [...D.info.values()].filter(i => i.late && !closed(i.j)).length;
  $('#sum').textContent = `${D.info.size} planned, ${D.un.length} unplanned, ${tot.toFixed(1)} km` + (late ? `, ${late} at risk of late` : ''); $('#undo').disabled = !S.undo.length; if (H?.google) $('#sum').textContent += S.gnote ? '. ' + S.gnote : '. Times use Google traffic.';
  $$('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === $('#plan').dataset.tab)); drawMap();
}
const stopRow = (s, i, d) => { const j = s.j; return `<button class="stop${S.sel === j.id ? ' sel' : ''}" data-j="${esc(j.id)}" data-k="s${esc(j.id)}" ${closed(j) || active(j) || !mouse ? '' : 'draggable="true"'}><span class="n" style="background:${closed(j) ? 'var(--mute)' : d.color}">${j.status === 'done' ? '✓' : j.status === 'failed' ? '✕' : i + 1}</span><span><b>${esc(j.customer)}</b><br><span class="m">${esc(stText(j))}, window ${win(j)}</span></span><span class="e ${s.late ? 'late' : ''}">${hm(s.eta)}${s.late ? `<br><span class="tag">+${Math.ceil(s.late)} min</span>` : ''}</span></button>`; };

/* ---------- map ---------- */
const map = $('#map'), NS = 'http://www.w3.org/2000/svg'; let vb = { x: 0, y: 0, w: 450 };
$('#base').innerHTML = `<g fill="var(--land)" stroke="var(--edge)" stroke-width="1" stroke-linejoin="round">${GEO.areas.map(a => `<path vector-effect="non-scaling-stroke" d="${a[4]}"/>`).join('')}</g><path d="${GEO.rail}" fill="none" stroke="var(--edge)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`;
const size = () => { const r = map.getBoundingClientRect(); return [r.width || 1, r.height || 1, r]; };
const px = () => vb.w / size()[0];
function fit() { if (gm?.ready) return gm.fit([...S.jobs.values(), S.cfg.depot]); const [w, h] = size(), pts = [...S.jobs.values(), S.cfg.depot].map(toXY); let a = [12, 445, 10, 268];
  if (pts.length > 1) { const X = pts.map(p => p[0]), Y = pts.map(p => p[1]); a = [Math.min(...X) - 14, Math.max(...X) + 14, Math.min(...Y) - 14, Math.max(...Y) + 14]; }
  const W = Math.max(a[1] - a[0], (a[3] - a[2]) * w / h, 40); vb = { w: W, x: (a[0] + a[1] - W) / 2, y: (a[2] + a[3] - W * h / w) / 2 }; drawMap(); }
function zoom(f, cx, cy) { const [w, h] = size(), W = Math.min(700, Math.max(12, vb.w * f)), k = vb.w / w, X = vb.x + (cx ?? w / 2) * k, Y = vb.y + (cy ?? h / 2) * k; vb = { w: W, x: X - (cx ?? w / 2) * W / w, y: Y - (cy ?? h / 2) * W / w }; drawMap(); }
const gps = id => { const p = POS.get(id); return p && Date.now() - p.ts < 36e5 ? p : null; };
function van(d) { const r = D.by[d.id]; if (D.now == null) return null; const g = gps(d.id); if (g) return g; const cur = r.stops.find(s => active(s.j)), dn = r.stops.filter(s => closed(s.j)).at(-1);
  if (cur?.j.status === 'arrived') return cur.j; if (cur) { const f = Math.min(.95, Math.max(0, (D.now - cur.j.at.enroute) / Math.max(1, mins(cur.from, cur.j, S.cfg)))); return { lat: cur.from.lat + (cur.j.lat - cur.from.lat) * f, lng: cur.from.lng + (cur.j.lng - cur.from.lng) * f }; } return dn?.j; }
const gm = window.HXMap ? new HXMap.View($('#gmap'), { mark: id => S.pin ? null : showJob(id), click: ll => { if (S.pin) { const f = S.pin; S.pin = null; pinUI(); unpin(); f(ll); } } }) : null;
const shortName = n => /^\S+ \d+$/.test(n) ? n : n.split(' ')[0];
const vanOf = d => { const v = van(d); if (!v) return []; const g = gps(d.id), m = g ? Math.floor((Date.now() - g.ts) / 6e4) : 0; return [{ id: d.id, name: shortName(d.name), color: d.color, lat: v.lat, lng: v.lng, live: !!g && m < 2, note: !H ? '' : !g ? 'estimated' : m < 2 ? '' : m + ' min ago' }]; };
const model = ds => ({ depot: S.cfg.depot, vans: ds.flatMap(vanOf), routes: ds.filter(d => D.by[d.id].stops.length).map(d => ({ id: d.id, color: d.color, poly: ROUTE.get(d.id)?.poly, pts: [S.cfg.depot, ...D.by[d.id].stops.map(s => s.j), ...(S.cfg.end ? [S.cfg.depot] : [])] })),
  marks: [...(ds.length === 1 && S.view === 'drive' ? [] : D.un.map(j => ({ id: j.id, lat: j.lat, lng: j.lng, color: '#14262b', text: j.type === 'pickup' ? 'P' : '?', title: j.customer, sel: S.sel === j.id }))), ...[...D.info.values()].filter(s => ds.includes(s.d)).map(s => ({ id: s.j.id, lat: s.j.lat, lng: s.j.lng, color: closed(s.j) ? '#6d7f83' : s.d.color, text: s.j.status === 'done' ? '✓' : s.j.status === 'failed' ? '✕' : String(s.n), title: s.j.customer + ', ' + win(s.j), sel: S.sel === s.j.id }))] });
function drawMap() {
  if ($('#plan').hidden) return; if (gm?.ready) { map.style.display = 'none'; $('#zi').hidden = $('#zo').hidden = !gm.zoom; return gm.draw(model(D.ds)); } map.style.display = ''; $('#zi').hidden = $('#zo').hidden = false; const [w, h] = size(), k = vb.w / w; map.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.w * h / w}`);
  const T = (x, y, t, s, a = '') => `<text x="${x}" y="${y}" font-size="${s * k}" text-anchor="middle" ${a}>${esc(t)}</text>`; let o = '';
  for (const a of GEO.areas) if (a[3] / k > a[0].length * 8.5) o += T(a[1], a[2], a[0], 13, 'fill="var(--mute)"');
  for (const d of D.ds) { const p = [S.cfg.depot, ...D.by[d.id].stops.map(s => s.j)]; if (p.length < 2) continue; if (S.cfg.end) p.push(S.cfg.depot);
    o += `<polyline points="${p.map(q => toXY(q).join()).join(' ')}" fill="none" stroke="${d.color}" stroke-width="${3 * k}" stroke-linejoin="round" opacity=".85"/>`; }
  const [dx, dy] = toXY(S.cfg.depot); o += `<rect x="${dx - 9 * k}" y="${dy - 9 * k}" width="${18 * k}" height="${18 * k}" fill="var(--ink)" stroke="var(--bg)" stroke-width="${2 * k}"><title>Depot: ${esc(S.cfg.depot.name)}</title></rect>` + T(dx, dy + 24 * k, 'Depot', 13, `font-weight="700" fill="var(--ink)" stroke="var(--land)" stroke-width="${3 * k}" paint-order="stroke"`);
  const mark = (j, c, t) => { const [x, y] = toXY(j), R = (S.sel === j.id ? 15 : 11) * k; return `<g data-j="${esc(j.id)}" style="cursor:pointer"><circle cx="${x}" cy="${y}" r="${R}" fill="${c}" stroke="${S.sel === j.id ? 'var(--ink)' : '#fff'}" stroke-width="${2 * k}"/>${T(x, y + 4.5 * k, t, 13, `font-weight="700" fill="#fff"`)}<title>${esc(j.customer)}, ${win(j)}</title></g>`; };
  for (const j of D.un) o += mark(j, '#14262b', j.type === 'pickup' ? 'P' : '?'); for (const s of D.info.values()) o += mark(s.j, closed(s.j) ? '#6d7f83' : s.d.color, s.j.status === 'done' ? '✓' : s.j.status === 'failed' ? '✕' : s.n);
  for (const d of D.ds) { const v = van(d); if (v) { const [x, y] = toXY(v), n = shortName(d.name), W = (n.length * 8 + 16) * k; o += `<rect x="${x - W / 2}" y="${y - 38 * k}" width="${W}" height="${22 * k}" rx="${4 * k}" fill="${d.color}" stroke="#fff" stroke-width="${2 * k}"/>` + T(x, y - 22.5 * k, n, 13, 'font-weight="700" fill="#fff"'); } }
  $('#over').innerHTML = o;
}
const ptr = new Map(); let moved = 0;
map.addEventListener('pointerdown', e => { ptr.set(e.pointerId, [e.clientX, e.clientY]); if (ptr.size === 1) moved = 0; });
addEventListener('pointermove', e => { const p = ptr.get(e.pointerId); if (!p) return; const q = [e.clientX, e.clientY];
  if (ptr.size === 2) { const o = [...ptr].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(q[0] - o[0], q[1] - o[1]), r = size()[2]; if (b > 5) zoom(a / b, (q[0] + o[0]) / 2 - r.left, (q[1] + o[1]) / 2 - r.top); moved = 99; }
  else { const k = px(); moved += Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]); if (moved > 5) { vb.x -= (q[0] - p[0]) * k; vb.y -= (q[1] - p[1]) * k; drawMap(); } } ptr.set(e.pointerId, q); });
addEventListener('pointercancel', e => ptr.delete(e.pointerId));
addEventListener('pointerup', e => { if (!ptr.delete(e.pointerId) || moved > 5) return;
  if (S.pin) { const r = size()[2], k = px(), done = S.pin; S.pin = null; pinUI(); unpin(); done(toLL(vb.x + (e.clientX - r.left) * k, vb.y + (e.clientY - r.top) * k)); return; }
  const g = document.elementFromPoint(e.clientX, e.clientY)?.closest('#map [data-j]'); if (g) showJob(g.dataset.j); });
map.addEventListener('wheel', e => { e.preventDefault(); const r = size()[2]; zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) / 250), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
$('#zi').onclick = () => gm?.ready ? gm.zoom(1) : zoom(.7); $('#zo').onclick = () => gm?.ready ? gm.zoom(-1) : zoom(1.4); $('#zf').onclick = fit;
const ro = new ResizeObserver(() => drawMap()); ro.observe($('#mapbox'));
const unpin = () => { if (S.tab) { $('#plan').dataset.tab = S.tab; S.tab = null; render(); } };
const pinUI = () => { $('#pinbar').hidden = !S.pin; map.classList.toggle('pin', !!S.pin); };
$('#pincancel').onclick = () => { const f = S.pin; S.pin = null; pinUI(); unpin(); f?.(null); };

/* ---------- Google routes and GPS (self-hosted only) ---------- */
let busy = false; const tried = new Map();
async function traffic() {
  if (!H?.google || busy || document.hidden) return; busy = true;
  try { for (const d of D.ds) {
    const r = D.by[d.id], todo = r.stops.filter(s => !closed(s.j)); if (!todo.length || todo[0].j.status === 'arrived' && todo.length === 1 && !S.cfg.end) continue; if (S.date < today()) continue;
    const go = todo[0].j.status === 'enroute', here = todo[0].j.status === 'arrived', g = go && gps(d.id), fresh = g && Date.now() - g.ts < 3e5, list = here ? todo.slice(1) : todo, from = here ? todo[0].j : fresh ? g : todo[0].from, stops = [...list.map(s => s.j), ...(S.cfg.end ? [S.cfg.depot] : [])].slice(0, 26); if (!stops.length) continue;
    const kind = S.date + (go ? 'go' + (fresh ? 'g' : '') : 'p'), sig = kind + stops.map(p => p.lat + ',' + p.lng).join('|') + (fresh ? '' : from.lat + ',' + from.lng), last = tried.get(d.id), age = last ? Date.now() - last.t : 1e12; if (last?.sig === sig && age < (go ? 6e5 : 3.6e6)) continue; if (age < 5000) continue;
    tried.set(d.id, { sig, t: Date.now() }); const depart = midnight(S.date) + Math.max(d.start, D.now ?? 0) * 6e4;
    const x = await H.api('/api/route', { driver: d.id, kind, origin: { lat: from.lat, lng: from.lng }, stops: stops.map(p => ({ lat: p.lat, lng: p.lng })), departAt: go || here ? 0 : depart }).catch(() => null);
    if (!x?.legs) { if (x?.capped) S.gnote = 'Today’s Google route limit is used up. Times are estimates again.'; else if (x?.error) S.gnote = 'Google couldn’t route this: ' + x.error; continue; } S.gnote = ''; x.t = Date.now() - (x.age || 0);
    let p = from; stops.forEach((q, i) => { const l = x.legs[i]; if (!l) return; if (i || !fresh) LEGS.set(legKey(p, q), { ...l, t: x.t }); p = q; });
    if (fresh) LIVE.set(d.id, { job: todo[0].j.id, eta: (x.t - midnight(S.date)) / 6e4 + x.legs[0].min }); else LIVE.delete(d.id);
    ROUTE.set(d.id, { poly: x.poly, sig }); busy = 2; } } finally { const again = busy === 2; busy = false; if (again) render(); }
}
const prune = () => { for (const d of D.ds) { const t = ROUTE.get(d.id); if (t && t.ids !== undefined && t.ids !== ids(d)) ROUTE.delete(d.id); else if (t) t.ids = ids(d); } };
const ids = d => S.date + D.by[d.id].stops.filter(s => !closed(s.j)).map(s => s.j.id).join();
let watch = null, lock = null, sentAt = 0, lastFix = null; const share = { on: ls.get('hx-share') === '1', msg: '' };
async function awake() { try { if (share.on && !document.hidden) lock = await navigator.wakeLock?.request('screen'); } catch {} }
function startShare() {
  if (watch != null) return; if (!navigator.geolocation) { share.msg = 'This phone doesn’t offer location here.'; share.on = false; return render(); }
  share.on = true; share.msg = 'Finding your position'; ls.set('hx-share', '1'); awake();
  watch = navigator.geolocation.watchPosition(p => { const c = p.coords, me = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, head: c.heading }; POS.set(S.me, { ...me, ts: Date.now() }); const t = Date.now(), far = lastFix ? km(lastFix, me) * 1000 : 1e9; if (t - sentAt > 25000 || (t - sentAt > 5000 && far > 25)) { sentAt = t; lastFix = me; H.api('/api/pos', me).then(() => { share.msg = 'Sharing, accurate to ' + Math.round(c.accuracy) + ' m'; }, () => { share.msg = 'No signal. Position not sent.'; }).then(() => drawDriveMap()); } },
    e => { if (e.code === 1) { stopShare(); share.msg = 'Location is blocked. Allow it for this site in your browser settings, then try again.'; } else share.msg = 'Waiting for a GPS signal'; render(); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }); render();
}
function stopShare() { if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; share.on = false; share.msg = ''; ls.set('hx-share', '0'); lock?.release?.(); lock = null; POS.delete(S.me); H.api('/api/pos', { stop: true }).catch(() => {}); render(); }
let dm = null, dsig = '';
function drawDriveMap() {
  if (H?.role !== 'driver') return; const d = S.drivers.get(S.me), box = $('#dbox'), r = d && D.by[d.id], live = !!(d && S.plan.sent[d.id] && r.stops.length); box.hidden = !live || S.view !== 'drive'; if (!live) return;
  put($('#dgps'), `<div class="g"><b>${share.on ? 'Your location is on' : 'Your location is off'}</b><br><span class="m">${esc(share.on ? share.msg : share.msg || 'Your dispatcher sees where you are only while this is on.')}</span></div><button data-a="share" data-k="share" class="${share.on ? '' : 'p'}">${share.on ? 'Stop sharing' : 'Share location'}</button>`);
  if (window.HXMap && !HXMap.failed) { dm ??= new HXMap.View($('#dmap'), {}); if (dm.ready) { dm.draw(model([d])); const s = ids(d); if (s !== dsig) { dsig = s; const n = r.stops.find(x => !closed(x.j)); dm.fit([gps(d.id) || n?.from || S.cfg.depot, n?.j || S.cfg.depot]); } } }
}
if (H) {
  H.onstate = up => status(up ? 'on' : 'off', up ? 'Live' : 'Reconnecting'); let wasGoogle = !!window.HXMap?.google; H.onmap = () => { if (wasGoogle && !HXMap.google) { wasGoogle = false; H.google = false; ROUTE.clear(); LEGS.clear(); LIVE.clear(); toast('Google Maps refused the key, so HeroX switched to the free street map. Check the key’s website restriction.'); } render(); if (S.view === 'plan') fit(); };
  let pt; H.onpos = p => { if (p.gone) POS.delete(p.driver); else POS.set(p.driver, p); clearTimeout(pt); pt = setTimeout(() => { if (S.view === 'plan') { if (!S.drag) drawMap(); } }, 300); };
  if (H.role === 'driver') { S.me = H.driver; S.view = 'drive'; document.body.classList.add('driver'); }
  $('#ppl').innerHTML = '<button data-a="signout">' + (H.demo ? 'Leave demo' : 'Sign out') + '</button>';
  if (H.demo) { $('#demo').hidden = false; $('#demo').innerHTML = H.role === 'driver' ? '<span>Demo: you’re the driver. Tap through the stops and watch the planning board change.</span>' : '<span class="wide"><b>Your private demo.</b> Press Auto-plan, release a route, then open the driver screen beside this one.</span><span class="slim"><b>Demo.</b> Routes: Auto-plan, Release. Then tap Driver.</span><a class="wide" href="/#drive" target="_blank">Open driver screen</a><button data-a="restart">Start over</button>'; }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { awake(); if (share.on && watch != null) { navigator.geolocation.clearWatch(watch); watch = null; startShare(); } render(); } });
}
async function driverLink(id, reset) { try { const x = await H.api('/api/link', { driver: id, reset }), u = location.origin + x.path; openDlg(`<div class="dlg"><div class="row"><h2 class="g" id="dt">Sign-in link for ${esc(S.drivers.get(id)?.name)}</h2><button class="q" data-a="close">Close</button></div><p>Send this only to them. Whoever opens it is signed in as this driver for 30 days.</p><input id="lk" readonly value="${esc(u)}"><div class="row"><button class="p" id="lc">Copy link</button><button id="lr">Replace link</button></div><small>Replacing it signs out every phone that used the old one.</small></div>`); $('#lc').onclick = () => navigator.clipboard.writeText(u).then(() => toast('Link copied.'), () => $('#lk').select()); $('#lr').onclick = e => { if (e.target.textContent === 'Replace link') e.target.textContent = 'Confirm replace'; else driverLink(id, true); }; } catch { toast('The link couldn’t be created. Try again.'); } }

/* ---------- dialogs ---------- */
const dlg = $('#dlg'); const openDlg = h => { S.show = null; dlg._h = null; put(dlg, h); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }; const closeDlg = () => { S.show = null; S.form = null; if (dlg.open) dlg.close(); };
dlg.addEventListener('close', () => { if (!S.pin) { S.show = null; S.form = null; } });
let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.hidden = false; if (dlg.open) dlg.append(t); else document.body.append(t); clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 5500); };
function showJob(id) { S.sel = id; openDlg(detail(id)); S.show = id; render(); }
function detail(id) {
  const j = S.jobs.get(id), i = D.info.get(id), free = !closed(j) && !active(j), A = j.at, ev = [['enroute', 'Set off'], ['arrived', 'Arrived'], ['closed', stText(j)]].filter(([k]) => A[k] != null);
  return `<div class="dlg"><div class="row"><h2 class="g" id="dt">${esc(j.customer)}</h2><button class="q" data-a="close">Close</button></div>
<dl><dt>Status</dt><dd>${esc(stText(j))}${j.reason ? ': ' + esc(j.reason) : ''}</dd><dt>Address</dt><dd>${esc(j.address)}${j.approx ? '<br><small>The map pin is approximate, from the postal code or landmark.</small>' : ''}</dd>${j.phone ? `<dt>Phone</dt><dd>${esc(j.phone)}</dd>` : ''}<dt>Window</dt><dd>${win(j)}, ${j.service} min on site</dd>${i ? `<dt>${closed(j) ? 'Arrived' : 'Expected'}</dt><dd class="${i.late ? 'late' : ''}">${hm(i.eta)}${i.late ? `, ${Math.ceil(i.late)} min late` : ''}</dd>` : ''}<dt>Load</dt><dd>${j.load} ${j.type === 'pickup' ? 'to collect' : 'to deliver'}</dd>${j.cod ? `<dt>Cash due</dt><dd>${money(j.cod)}${j.paid ? ', collected' : ''}</dd>` : ''}${j.notes ? `<dt>Notes</dt><dd>${esc(j.notes)}</dd>` : ''}${j.ref ? `<dt>Reference</dt><dd>${esc(j.ref)}</dd>` : ''}${ev.map(([k, t]) => `<dt>${t}</dt><dd>${hm(A[k])}</dd>`).join('')}${j.proof?.name ? `<dt>Received by</dt><dd>${esc(j.proof.name)}</dd>` : ''}</dl>
${j.proof?.sig ? `<svg viewBox="0 0 300 100" style="background:#fff;border:1px solid var(--line);max-height:130px" role="img" aria-label="Signature"><path d="${esc(j.proof.sig)}" fill="none" stroke="#14262b" stroke-width="2"/></svg>` : ''}${/^[\w-]+$/.test(j.proof?.photo || '') ? `<img src="/_blob/${esc(j.proof.photo)}" alt="Delivery photo" style="max-width:100%">` : ''}
${free ? `<label>Driver<select id="asg" data-j="${esc(id)}"><option value="">Unplanned</option>${D.ds.filter(d => d.on || i?.d.id === d.id).map(d => `<option value="${esc(d.id)}" ${i?.d.id === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>${i ? '<div class="row"><button data-a="up">Earlier in route</button><button data-a="down">Later in route</button></div>' : ''}` : ''}
<div class="row">${i && !closed(j) ? '<button data-a="copy">Copy customer update</button>' : ''}${free ? '<button data-a="edit">Edit</button>' : '<button data-a="reopen">Reopen job</button>'}<button data-a="del">Delete</button></div></div>`;
}
const opt = (v, t, c) => `<option value="${v}" ${v === c ? 'selected' : ''}>${t}</option>`;
function jobForm(id, vals) {
  const j = id ? S.jobs.get(id) : { type: 'delivery', from: 600, to: 1080, service: 5, load: 1, cod: 0 }; if (!j) return;
  let pin = vals?.pin || (id ? { lat: j.lat, lng: j.lng, approx: j.approx, ...(j.geo ? { geo: j.geo } : {}) } : null); const v = vals || { ...j, from: hm(j.from), to: hm(j.to), date: S.date };
  openDlg(`<form id="jf"><div class="row"><h2 class="g" id="dt">${id ? 'Edit job' : 'New job'}</h2><button type="button" class="q" data-a="close">Cancel</button></div>
<div class="f2"><label>Customer<input autocomplete="off" autocapitalize="words" name="customer" id="f-customer" required value="${esc(v.customer)}"></label><label>Phone<input type="tel" autocomplete="off" name="phone" id="f-phone" value="${esc(v.phone)}"></label></div>
<label>Address with postal code<input autocomplete="off" name="address" id="f-address" required value="${esc(v.address)}" placeholder="Street, unit, 6-digit postal code"></label>
<div class="row" style="flex-wrap:nowrap"><label class="g">Or nearest landmark<input name="near" id="f-near" list="places" value="${esc(v.near)}" placeholder="MRT station or area"></label><button type="button" id="pinit" style="align-self:end">Pin on map</button></div><small id="loc"></small>
<div class="f2"><label>Type<select name="type" id="f-type">${opt('delivery', 'Delivery', v.type)}${opt('pickup', 'Pickup', v.type)}</select></label><label>Date<input type="date" name="date" id="f-date" required value="${esc(v.date)}"></label><label>From<input type="time" name="from" id="f-from" required value="${esc(v.from)}"></label><label>To<input type="time" name="to" id="f-to" required value="${esc(v.to)}"></label><label>Minutes on site<input type="number" min="0" max="240" inputmode="numeric" name="service" id="f-service" value="${esc(v.service)}"></label><label>Load units<input type="number" min="0" inputmode="numeric" name="load" id="f-load" value="${esc(v.load)}"></label><label>Cash to collect ($)<input type="number" min="0" step="0.01" inputmode="decimal" name="cod" id="f-cod" value="${esc(v.cod)}"></label><label>Reference<input name="ref" id="f-ref" value="${esc(v.ref)}"></label></div>
<label>Notes for driver<textarea name="notes" id="f-notes" rows="2">${esc(v.notes)}</textarea></label><p class="err" id="fe" hidden></p><button class="p">${id ? 'Save job' : 'Add job'}</button></form>`);
  const F = $('#jf'), get = () => Object.fromEntries(new FormData(F));
  const where = () => { const d = get(), p = d.near && place(d.near) || locate(d.address); return pin && (!pin.approx || pin.geo) ? pin : p ? { lat: p.lat, lng: p.lng, approx: true, name: p.name } : pin; };
  const say = () => { const p = where(); $('#loc').textContent = !p ? 'Add a postal code, pick a landmark, or pin the spot.' : p.approx ? `Placed ${p.name ? (/^near/.test(p.name) ? p.name : 'at ' + p.name) : 'approximately'}. Pin it for a tighter route.` : 'Pinned on the map.'; };
  F.oninput = e => { if (e.target.name === 'near' || e.target.name === 'address') { if (!pin || pin.approx || pin.geo || e.target.name === 'near') pin = null; } say(); }; say(); let look = ''; if (H?.google) $('#f-address').addEventListener('change', async () => { const q = $('#f-address').value.trim(); if (q.length < 6 || (pin && !pin.approx && !pin.geo)) return; look = q; $('#loc').textContent = 'Looking up the address'; const g = await H.api('/api/geocode', { address: q }).catch(() => null); if (look !== q || !$('#f-address') || $('#f-address').value.trim() !== q) return; if (g?.lat) pin = { lat: +g.lat.toFixed(5), lng: +g.lng.toFixed(5), approx: !g.exact, geo: 'google', name: g.name }; say(); if (g?.lat && g.exact) $('#loc').textContent = 'Found: ' + g.name; }); S.form = () => ({ id, vals: { ...get(), pin } });
  $('#pinit').onclick = () => { const keep = { ...get(), pin }; if (S.view !== 'plan') go('plan'); S.tab = $('#plan').dataset.tab; if (phone.matches) { $('#plan').dataset.tab = 'map'; render(); requestAnimationFrame(fit); } S.pin = p => jobForm(id, p ? { ...keep, near: '', pin: { ...p, approx: false } } : keep); pinUI(); dlg.close(); };
  F.onsubmit = async e => { e.preventDefault(); const d = get(), p = where(), a = mh(d.from), b = mh(d.to), bad = m => { $('#fe').textContent = m; $('#fe').hidden = false; };
    if (!p) return bad('This address can’t be placed yet. Add a 6-digit postal code, a landmark, or a pin.'); if (b <= a) return bad('The end of the window must be after the start.');
    const o = { customer: d.customer.trim(), phone: d.phone, address: d.address.trim(), type: d.type, date: d.date, from: a, to: b, service: +d.service || 0, load: +d.load || 0, cod: +d.cod || 0, ref: d.ref, notes: d.notes, lat: p.lat, lng: p.lng, approx: !!p.approx, geo: p.geo || null, geoAt: p.geo ? Date.now() : null }, was = id && D.info.get(id);
    closeDlg(); if (id && d.date !== S.date && was) await savePlan(dropFrom(id), false); const ok = await write('jobs/' + (id || uid()), id ? 'update' : 'set', id ? o : { ...o, status: 'open', at: {} }); if (ok) toast(id ? 'Job saved.' : d.date === S.date ? 'Job added.' : 'Job added to ' + d.date + '.'); };
}
const dropFrom = id => { const r = routesNow(); for (const k in r) r[k] = r[k].filter(x => x !== id); return r; };
function driverForm(id) {
  const d = id ? S.drivers.get(id) : { start: 540, end: 1080, cap: 20, on: true, vehicle: 'Van', color: COLORS.find(c => ![...S.drivers.values()].some(x => x.color === c)) || COLORS[S.drivers.size % 8] };
  openDlg(`<form id="df"><div class="row"><h2 class="g" id="dt">${id ? 'Edit driver' : 'New driver'}</h2><button type="button" class="q" data-a="close">Cancel</button></div><div class="f2"><label>Name<input name="name" required value="${esc(d.name)}"></label><label>Phone<input type="tel" autocomplete="off" name="phone" value="${esc(d.phone)}"></label><label>Vehicle<input name="vehicle" value="${esc(d.vehicle)}"></label><label>Capacity in load units<input type="number" min="1" name="cap" required value="${d.cap}"></label><label>Shift starts<input type="time" name="start" required value="${hm(d.start)}"></label><label>Shift ends<input type="time" name="end" required value="${hm(d.end)}"></label><label>Today<select name="on">${opt('1', 'On shift', d.on ? '1' : '0')}${opt('0', 'Off shift', d.on ? '1' : '0')}</select></label></div><p class="err" id="fe" hidden></p><div class="row"><button class="p g">Save driver</button>${id ? '<button type="button" id="dd">Remove</button>' : ''}</div></form>`);
  $('#df').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), a = mh(f.start), b = mh(f.end); if (b <= a) { $('#fe').textContent = 'The shift must end after it starts.'; $('#fe').hidden = false; return; }
    write('drivers/' + (id || uid()), id ? 'update' : 'set', { name: f.name.trim(), phone: f.phone, vehicle: f.vehicle, cap: +f.cap, start: a, end: b, on: f.on === '1', color: d.color }); closeDlg(); };
  if (id) $('#dd').onclick = e => { if (D.by[id].stops.some(s => !closed(s.j))) return toast('Move this driver’s open stops to someone else first.'); if (e.target.textContent === 'Remove') { e.target.textContent = 'Confirm remove'; return; } write('drivers/' + id, 'delete'); closeDlg(); };
}
function cfgForm() { const c = S.cfg;
  openDlg(`<form id="cf"><div class="row"><h2 class="g" id="dt">Depot and driving times</h2><button type="button" class="q" data-a="close">Cancel</button></div><label>Depot name<input name="name" required value="${esc(c.depot.name)}"></label><label>Depot postal code or landmark<input name="near" list="places" placeholder="Leave blank to keep the current spot"></label><div class="f2"><label>Average speed (km/h)<input type="number" min="5" max="90" name="speed" required value="${c.speed}"></label><label>Road distance factor<input type="number" min="1" max="3" step="0.05" name="detour" required value="${c.detour}"></label></div><label>After the last stop<select name="end">${opt('1', 'Return to depot', c.end ? '1' : '0')}${opt('0', 'Finish there', c.end ? '1' : '0')}</select></label><small>Travel time is straight-line distance × the road factor, at the average speed, plus 3 minutes to park. It doesn’t see live traffic.</small><p class="err" id="fe" hidden></p><button class="p">Save</button></form>`);
  $('#cf').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), p = f.near ? locate(f.near) : c.depot; if (!p) { $('#fe').textContent = 'That place isn’t recognised. Try a postal code or MRT station.'; $('#fe').hidden = false; return; } write('settings/main', 'set', { depot: { name: f.name.trim(), lat: p.lat, lng: p.lng }, speed: +f.speed, detour: +f.detour, end: f.end === '1' }); closeDlg(); }; }

const COLS = { customer: 'customer name recipient', phone: 'phone mobile contact', address: 'address street', postal: 'postal postcode zip', near: 'near landmark area', type: 'type', from: 'from start earliest', to: 'to end latest by', service: 'service minutes', load: 'load qty quantity units', cod: 'cod cash', ref: 'ref reference order', notes: 'notes note remarks' };
const HEAD = 'customer,phone,address,postal,type,from,to,service,load,cod,ref,notes';
function importForm() {
  let ok = [];
  openDlg(`<div class="dlg"><div class="row"><h2 class="g" id="dt">Import jobs</h2><button class="q" data-a="close">Cancel</button></div><p>Choose a CSV, or paste rows from a spreadsheet, with a header row. Customer and address are required; each address needs a postal code or a “near” column. Title and Address Line 2 columns work too.</p><code style="font-size:13px;overflow-wrap:anywhere">${HEAD}</code><input type="file" id="ifile" accept=".csv,.tsv,.txt" aria-label="CSV file"><textarea id="itext" rows="6" aria-label="Rows to import"></textarea><p id="iout" class="m">Jobs are added to ${esc(S.date)}.</p><button class="p" id="igo" disabled>Import</button></div>`);
  const read = () => { const rows = parseRows($('#itext').value); if (!rows.length) return; const h = rows[0].map(x => { if (/address.*2|unit/i.test(x)) return 'line2'; if (/^(title|salutation)$/i.test(x)) return 'title'; const w = x.toLowerCase().split(/[^a-z]+/); return Object.keys(COLS).find(k => w.includes(k)) || Object.keys(COLS).find(k => COLS[k].split(' ').some(c => w.includes(c))); }); const bad = []; ok = [];
    rows.slice(1).forEach((r, n) => { const o = {}; h.forEach((k, i) => { if (k && !o[k]) o[k] = r[i] || ''; }); const p = o.near && place(o.near) || locate(o.postal) || locate(o.address), a = o.from ? mh(o.from) : 540, b = o.to ? mh(o.to) : 1080;
      if (!o.customer || !o.address) bad.push(`Row ${n + 2}: customer or address missing`); else if (!p) bad.push(`Row ${n + 2}: address can’t be placed`); else if (a == null || b == null || b <= a) bad.push(`Row ${n + 2}: time window not understood`);
      else ok.push({ date: S.date, status: 'open', at: {}, customer: (o.title ? o.title + ' ' : '') + o.customer, phone: o.phone || '', address: o.address + (o.postal && !o.address.includes(o.postal) ? ' ' + o.postal : ''), type: /pick|collect/i.test(o.type) ? 'pickup' : 'delivery', from: a, to: b, service: num(o.service, 5), load: num(o.load, 1), cod: num(String(o.cod || '').replace(/[$,]/g, ''), 0), ref: o.ref || '', notes: [o.notes, o.line2 && 'Address line 2: ' + o.line2].filter(Boolean).join('. '), lat: p.lat, lng: p.lng, approx: true }); });
    $('#iout').textContent = `${ok.length} ready to import.` + (bad.length ? ` ${bad.length} skipped. ${bad.slice(0, 4).join('. ')}.` : ''); $('#igo').disabled = !ok.length; $('#igo').textContent = 'Import ' + ok.length; };
  $('#itext').oninput = read; $('#ifile').onchange = async e => { const f = e.target.files[0]; if (f) { $('#itext').value = await f.text(); read(); } };
  $('#igo').onclick = async () => { const n = ok.length; $('#igo').disabled = true; let i = 0; for (const o of ok) { if (H?.google) { const g = await H.api('/api/geocode', { address: o.address }).catch(() => null); if (g?.lat) Object.assign(o, { lat: +g.lat.toFixed(5), lng: +g.lng.toFixed(5), approx: !g.exact, geo: 'google', geoAt: Date.now() }); } if (!await write('jobs/' + uid(), 'set', o)) break; i++; if ($('#igo')) $('#igo').textContent = `${i} of ${n}`; } closeDlg(); toast(`${i} of ${n} jobs imported.`); fit(); };
}

/* ---------- driver ---------- */
const spot = j => j.approx ? j.address + ', Singapore' : j.lat + ',' + j.lng; // mobile browsers accept up to three waypoints plus the destination
const navUrl = l => 'https://www.google.com/maps/dir/?' + new URLSearchParams({ api: 1, destination: spot(l.at(-1)), travelmode: 'driving', dir_action: 'navigate', ...(l.length > 1 ? { waypoints: l.slice(0, -1).map(spot).join('|') } : {}) });
function drawDrive() {
  const el = $('#dbody'), d = S.drivers.get(S.me), pick = H?.role === 'driver' ? `<h2>${esc(d?.name || '')}</h2>` : `<label class="row"><b>Driver</b><select id="me" data-k="me" style="flex:1"><option value="">Choose your name</option>${D.ds.map(x => `<option value="${esc(x.id)}" ${x.id === S.me ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`;
  if (!d) return put(el, `<div class="drv">${pick}<p>${D.ds.length ? 'Pick your name to see your stops.' : 'No drivers yet. Add them under Fleet.'}</p></div>`);
  const r = D.by[d.id], todo = r.stops.filter(s => !closed(s.j)), c = todo[0], n = stamp(), okDay = n >= 0 && n < 2880;
  if (!S.plan.sent[d.id]) return put(el, `<div class="drv">${pick}<div class="now"><div class="hd" style="background:${d.color}"><b>${r.stops.length ? 'Not released yet' : 'No stops'}</b>${r.stops.length ? 'Dispatch is still planning this route. It appears here as soon as they release it.' : 'Nothing is assigned to you on this day.'}</div></div></div>`);
  put(el, `<div class="drv">${pick}${!c ? `<div class="now"><div class="hd" style="background:${d.color}"><b>All stops done</b>${r.stops.length} finished. ${S.cfg.end ? 'Head back to ' + esc(S.cfg.depot.name) + '.' : ''}</div></div>` : `<div class="now"><div class="hd" style="background:${d.color}"><span>Stop ${r.stops.indexOf(c) + 1} of ${r.stops.length}, ${c.j.type}</span><b>${esc(c.j.customer)}</b><span>${esc(c.j.address)}</span></div><div class="big"><dl><dt>Window</dt><dd>${win(c.j)}</dd><dt>Expected</dt><dd class="${c.late ? 'late' : ''}">${hm(c.eta)}${c.late ? `, ${Math.ceil(c.late)} min late` : ''}</dd><dt>Load</dt><dd>${c.j.load}</dd>${c.j.phone ? `<dt>Phone</dt><dd><a href="tel:${esc(c.j.phone.replace(/[^+\d]/g, ''))}" style="color:inherit">${esc(c.j.phone)}</a></dd>` : ''}${c.j.cod ? `<dt>Collect</dt><dd><b>${money(c.j.cod)}</b></dd>` : ''}${c.j.notes ? `<dt>Notes</dt><dd>${esc(c.j.notes)}</dd>` : ''}</dl>
${!okDay ? '<p class="m">This route is for another day. Actions open on the day itself.</p>' : (c.j.status === 'open' ? `<button class="p" data-k="act" data-a="enroute" data-j="${esc(c.j.id)}">Start driving</button>` : c.j.status === 'enroute' ? `<button class="p" data-k="act" data-a="arrived" data-j="${esc(c.j.id)}">I’ve arrived</button>` : `<button class="p" data-k="act" data-a="finish" data-j="${esc(c.j.id)}">${c.j.type === 'pickup' ? 'Collected' : 'Delivered'}</button>`) + (c.j.status !== 'open' ? `<button data-k="fail" data-a="fail" data-j="${esc(c.j.id)}">Can’t complete</button>` : '')}
<a class="b" target="_blank" rel="noopener" href="${esc(navUrl([c.j]))}">Navigate with Google Maps</a>${todo.length > 1 ? `<a class="b" target="_blank" rel="noopener" href="${esc(navUrl(todo.slice(0, 4).map(s => s.j)))}">Navigate next ${Math.min(4, todo.length)} stops</a>` : ''}</div></div>`}
<div class="now">${r.stops.filter(s => s !== c).map(s => stopRow(s, r.stops.indexOf(s), d).replace('draggable="true"', '')).join('') || '<div class="m">No other stops.</div>'}</div></div>`);
}
const mark = (id, st) => write('jobs/' + id, 'update', { status: st, driver: S.me, at: { [st]: stamp() } });
function finish(id) { const j = S.jobs.get(id); let path = '', photo = null;
  openDlg(`<form id="pf"><div class="row"><h2 class="g" id="dt">Proof for ${esc(j.customer)}</h2><button type="button" class="q" data-a="close">Cancel</button></div><label>Received by<input autocomplete="off" autocapitalize="words" name="name" id="p-name" required></label><div class="row"><b class="g">Signature</b><button type="button" id="sc" class="q">Clear</button></div><canvas id="sig" aria-label="Signature pad"></canvas>${assets ? '<label>Photo<input type="file" id="ph" accept="image/*" capture="environment"></label>' : ''}${j.cod ? `<label class="row" style="display:flex"><input type="checkbox" name="paid" style="width:24px;min-height:24px"> ${money(j.cod)} collected</label>` : ''}<p class="err" id="fe" hidden></p><button class="p">Complete stop</button></form>`);
  const c = $('#sig'), r = c.getBoundingClientRect(), x = c.getContext('2d'); const dpr = devicePixelRatio || 1; c.width = r.width * dpr; c.height = r.height * dpr; x.scale(dpr, dpr); x.lineWidth = 2.5; x.lineCap = 'round'; x.strokeStyle = '#14262b'; let on = false; const P = e => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }, Q = p => Math.round(p[0] / r.width * 300) + ' ' + Math.round(p[1] / r.height * 100);
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); on = true; const p = P(e); x.beginPath(); x.moveTo(...p); path += 'M' + Q(p); }; c.onpointermove = e => { if (!on || path.length > 20000) return; const p = P(e); x.lineTo(...p); x.stroke(); path += 'L' + Q(p); }; c.onpointerup = c.onpointercancel = () => on = false;
  $('#sc').onclick = () => { path = ''; x.clearRect(0, 0, c.width, c.height); };
  $('#pf').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target), b = e.target.querySelector('.p'), err = m => { $('#fe').textContent = m; $('#fe').hidden = false; b.disabled = false; }; if (!path.includes('L')) return err('Ask for a signature first.'); if (j.cod && !f.get('paid')) return err('Confirm the cash was collected, or go back and choose Can’t complete.'); b.disabled = true;
    const file = $('#ph')?.files[0]; if (file) try { photo = (await assets.upload(await shrink(file))).id; } catch { return err('The photo didn’t upload. Try again, or remove it to finish without one.'); }
    if (await write('jobs/' + id, 'update', { status: 'done', driver: S.me, paid: !!f.get('paid'), at: { closed: stamp() }, proof: { name: f.get('name').trim(), sig: path, photo } })) closeDlg(); else b.disabled = false; }; }
async function shrink(f) { const i = await createImageBitmap(f), k = Math.min(1, 1200 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return new Promise((y, n) => c.toBlob(b => b ? y(b) : n(), 'image/jpeg', .8)); }
function failForm(id) { openDlg(`<form id="xf"><div class="row"><h2 class="g" id="dt">Why can’t it be completed?</h2><button type="button" class="q" data-a="close">Cancel</button></div><label>Reason<select name="r">${['Nobody available', 'Wrong address', 'Customer refused', 'Damaged goods', 'Payment not made', 'No access to building'].map(x => `<option>${x}</option>`).join('')}</select></label><label>Details<textarea name="n" rows="2"></textarea></label><button class="p">Mark as failed</button></form>`);
  $('#xf').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); if (await write('jobs/' + id, 'update', { status: 'failed', driver: S.me, reason: f.get('r') + (f.get('n') ? ', ' + f.get('n') : ''), at: { closed: stamp() } })) closeDlg(); }; }

/* ---------- results and fleet ---------- */
function drawResults() {
  const J = [...S.jobs.values()], dn = J.filter(j => j.status === 'done'), ot = dn.filter(j => (j.at.arrived ?? j.at.closed) <= j.to), km = D.ds.reduce((s, d) => s + D.by[d.id].dist, 0), cash = dn.filter(j => j.paid).reduce((s, j) => s + j.cod, 0);
  const ev = J.flatMap(j => [['enroute', 'set off to'], ['arrived', 'arrived at'], ['closed', j.status === 'failed' ? 'couldn’t complete' : 'completed']].filter(([k]) => j.at[k] != null).map(([k, t]) => [j.at[k], (S.drivers.get(j.driver)?.name || 'Driver') + ' ' + t + ' ' + j.customer + (k === 'closed' && j.reason ? ': ' + j.reason : '')])).sort((a, b) => b[0] - a[0]);
  put($('#results'), `<div class="row"><h2 class="g" style="font-size:32px">${J.length ? `${dn.length} of ${J.length} jobs completed` : 'No jobs on this day'}</h2>${J.length ? '<button data-a="export" data-k="export">Export CSV</button>' : ''}</div><div class="kp"><div><b>${dn.length ? Math.round(ot.length / dn.length * 100) + '%' : 'None'}</b>${dn.length ? 'on time' : 'completed yet'}</div><div><b>${J.filter(j => j.status === 'failed').length}</b>failed</div><div><b>${km.toFixed(0)}</b>km on routes, estimated</div><div><b>${money(cash)}</b>cash collected</div></div>
<div class="two"><div><h2>By driver</h2><table class="stack"><thead><tr><th>Driver<th>Done<th>Late or at risk<th>Distance<th>Back at</tr></thead><tbody>${D.ds.filter(d => D.by[d.id].stops.length).map(d => { const r = D.by[d.id]; return `<tr><td data-l="Driver"><b>${esc(d.name)}</b><td data-l="Done">${r.stops.filter(s => s.j.status === 'done').length} of ${r.stops.length}<td data-l="Late or at risk" class="${r.late ? 'late' : ''}">${r.late}<td data-l="Distance">${r.dist.toFixed(1)} km<td data-l="Back at">${hm(r.finish)}</tr>`; }).join('') || '<tr><td colspan="5">No routes planned.</tr>'}</tbody></table></div><div><h2>Activity</h2>${ev.slice(0, 80).map(e => `<div class="ev"><b>${hm(e[0])}</b><span>${esc(e[1])}</span></div>`).join('') || '<p class="m" style="padding-block:10px">Driver updates appear here as they happen.</p>'}</div></div>`);
}
function drawFleet() {
  const c = S.cfg, smp = [...S.jobs.values()].some(j => j.sample) || D.ds.some(d => d.sample);
  put($('#fleet'), `<div class="row"><h2 class="g" style="font-size:32px">${D.ds.filter(d => d.on).length} of ${D.ds.length} drivers on shift</h2><button class="p" data-a="newdrv">Add driver</button></div><table class="stack" style="margin-block:14px 30px"><thead><tr><th>Name<th>Vehicle<th>Capacity<th>Shift<th>Status<th></tr></thead><tbody>${D.ds.map(d => `<tr><td data-l="Name"><b style="border-left:14px solid ${d.color};padding-left:10px">${esc(d.name)}</b><td data-l="Vehicle">${esc(d.vehicle)}<td data-l="Capacity">${d.cap}<td data-l="Shift">${hm(d.start)}–${hm(d.end)}<td data-l="Status">${d.on ? 'On shift' : 'Off shift'}<td data-l=""><button data-a="editdrv" data-d="${esc(d.id)}" data-k="d${esc(d.id)}">Edit</button>${H ? ` <button data-a="link" data-d="${esc(d.id)}" data-k="l${esc(d.id)}">Sign-in link</button>` : ''}</tr>`).join('') || '<tr><td colspan="6">No drivers yet.</tr>'}</tbody></table>
<div class="row"><div class="g"><h2>Depot: ${esc(c.depot.name)}</h2><p class="m">Routes ${c.end ? 'start and end' : 'start'} here. ${c.speed} km/h average, road factor ${c.detour}.</p></div><button data-a="cfg" data-k="cfg">Change</button></div>${smp ? '<div class="row" style="margin-top:28px"><div class="g"><h2>Sample data</h2><p class="m">Clears the sample drivers, and the sample jobs on this day.</p></div><button data-a="unsample" data-k="uns">Clear sample</button></div>' : ''}`);
}
async function exportCsv() {
  const q = v => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v) && !/^[+-]?[\d\s.]+$/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const s = [['ref', 'customer', 'phone', 'address', 'type', 'from', 'to', 'load', 'cod', 'cash_collected', 'status', 'reason', 'driver', 'stop', 'arrived_or_expected', 'completed', 'received_by'], ...[...S.jobs.values()].map(j => { const i = D.info.get(j.id); return [j.ref, j.customer, j.phone, j.address, j.type, hm(j.from), hm(j.to), j.load, j.cod, j.paid ? 'yes' : '', stText(j), j.reason, i?.d.name, i?.n, i ? hm(i.eta) : '', j.at.closed != null ? hm(j.at.closed) : '', j.proof?.name]; })].map(r => r.map(q).join(',')).join('\n');
  if (dl) try { await dl.save({ filename: `deliveries-${S.date}.csv`, data: s }); return; } catch (e) { if (/declin|cancel|denied/i.test(e.code || '')) return; }
  try { await navigator.clipboard.writeText(s); toast('CSV copied. Paste it into a spreadsheet.'); } catch { toast('Export isn’t available in this view.'); }
}
async function sample() {
  const all = [], go2 = p => H ? (all.push(p), true) : p; // your own server takes these side by side
  let base = 600; const n = nowMin(); if (n != null) { if (n > 1170) { S.date = shift(S.date, 1); openDay(); await wait(db ? 1500 : 0); } else base = Math.max(570, Math.ceil(n / 15) * 15 + 15); }
  const evening = Math.min(1410, Math.max(1080, base + 270)), room = evening - base;
  if (!S.drivers.size) for (const [i, d] of [['Driver 1', 'Van', 12], ['Driver 2', 'Van', 12], ['Driver 3', 'Motorbike', 6]].entries()) await go2(write('drivers/sample' + i, 'set', { name: d[0], vehicle: d[1], cap: d[2], phone: '', start: 540, end: 1430, on: true, color: COLORS[i], sample: true }));
  const N = ['Orchard Boulevard', 'Napier', 'Holland Village', 'Napier', 'Orchard Boulevard', 'Napier', 'Holland Village', 'Farrer Road', 'Napier', 'Holland Village', 'Farrer Road', 'Farrer Road', 'King Albert Park', 'King Albert Park', 'Beauty World', 'Sixth Avenue', 'Sixth Avenue', 'Sixth Avenue', 'Novena', 'Sixth Avenue', 'Novena', 'Somerset', 'Orchard', 'Bugis']; // a real 24-stop list with every personal detail removed: general area only
  for (const [i, p] of N.entries()) { const q = place(p), s = Math.round(room * [0, .1, .2, .35][i % 4] / 15) * 15, a = base + s, r = (i * 7) % 5, u = i % 3 - 1; if (!await go2(write('jobs/' + uid(), 'set', { date: S.date, customer: 'Stop ' + String(i + 1).padStart(2, '0'), address: `${p} area`, phone: '', type: 'delivery', from: a, to: Math.min(evening, a + Math.max(105, Math.round(room * .45 / 15) * 15)), service: 5, load: 1, cod: 0, ref: '', notes: '', lat: +(q.lat + (r - 2) * .0022 + u * .0012).toFixed(5), lng: +(q.lng + (2 - r) * .0016 + u * .0034).toFixed(5), approx: true, status: 'open', at: {}, sample: true }))) return; }
  if ((await Promise.all(all)).includes(false)) return;
  toast('Sample day loaded. Press Auto-plan.'); fit();
}

/* ---------- actions ---------- */
const go = v => { if (H?.role === 'driver') v = 'drive'; S.view = v; if (location.hash !== '#' + v) location.hash = v; render(); if (v === 'plan') drawMap(); };
const act = {
  share: () => share.on ? stopShare() : startShare(), link: b => driverLink(b.dataset.d), async restart(b) { b.disabled = true; await H.api('/api/demo', { fresh: true }).then(() => location.replace('/'), () => { b.disabled = false; toast('That didn’t work. Try again in a minute.'); }); }, async signout() { if (share.on) stopShare(); await H.api('/api/logout', {}).catch(() => {}); location.replace('/'); },
  close: closeDlg, showall() { $('#flt').value = 'all'; $('#q').value = ''; render(); }, sample(b) { b.disabled = true; sample(); }, newdrv: () => driverForm(), editdrv: b => driverForm(b.dataset.d), cfg: cfgForm, export: exportCsv,
  async send(b) { if (await write('plans/' + S.date, 'update', { sent: { [b.dataset.d]: Date.now() } })) toast(S.drivers.get(b.dataset.d).name + ' can see the route now. Later changes reach them live.'); },
  edit: () => jobForm(S.show), up: () => nudge(-1), down: () => nudge(1),
  async del(b) { const id = S.show; if (b.textContent === 'Delete') { b.textContent = 'Confirm delete'; return; } closeDlg(); if (D.info.has(id)) await savePlan(dropFrom(id), false); write('jobs/' + id, 'delete'); },
  async reopen() { const j = { ...S.jobs.get(S.show) }; delete j.id; delete j.driver; delete j.reason; delete j.paid; await write('jobs/' + S.show, 'set', { ...j, status: 'open', at: {}, proof: null }); },
  async copy() { const j = S.jobs.get(S.show), i = D.info.get(S.show), lo = Math.max(j.from, i.eta - 10), t = `Hi ${j.customer}, your ${j.type} is ${j.status === 'enroute' ? 'on the way' : j.status === 'arrived' ? 'here' : 'scheduled'}${j.status === 'arrived' ? '.' : ` and expected between ${hm(lo)} and ${hm(Math.max(lo, i.eta) + 20)}`}${j.status === 'arrived' ? '' : `. Your driver is ${i.d.name}.`}`; try { await navigator.clipboard.writeText(t); toast('Message copied. Paste it into WhatsApp or SMS.'); } catch { toast(t); } },
  enroute: b => { b.disabled = true; mark(b.dataset.j, 'enroute'); }, arrived: b => { b.disabled = true; mark(b.dataset.j, 'arrived'); }, finish: b => finish(b.dataset.j), fail: b => failForm(b.dataset.j),
  async unsample(b) { if (b.textContent === 'Clear sample') { b.textContent = 'Confirm clear'; return; } b.disabled = true; const js = [...S.jobs.values()].filter(j => j.sample), ds = D.ds.filter(d => d.sample), dead = new Set(js.map(j => j.id)), r = routesNow(); for (const k in r) r[k] = r[k].filter(x => !dead.has(x)); const keep = ds.filter(d => r[d.id].length); await savePlan(r, false); for (const j of js) await write('jobs/' + j.id, 'delete'); for (const d of ds) if (!keep.includes(d)) await write('drivers/' + d.id, 'delete'); S.undo = []; render(); toast(keep.length ? 'Sample jobs cleared. Drivers with your own stops were kept.' : 'Sample data cleared.'); },
};
function nudge(k) { const id = S.show, i = D.info.get(id), a = routesNow(), l = a[i.d.id], p = l.indexOf(id), min = D.by[i.d.id].stops.filter(s => closed(s.j) || active(s.j)).length, q = p + k; if (q < min || q >= l.length) return; l.splice(p, 1); l.splice(q, 0, id); savePlan(a); }
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) return act[b.dataset.a]?.(b); const v = e.target.closest('nav [data-v]'); if (v) return go(v.dataset.v); const t = e.target.closest('[data-t]'); if (t) { $('#plan').dataset.tab = t.dataset.t; render(); if (phone.matches) requestAnimationFrame(fit); return; } const j = e.target.closest('button[data-j]'); if (j) showJob(j.dataset.j); });
document.addEventListener('change', e => { if (e.target.id === 'asg') { const v = e.target.value; e.target.blur(); moveJob(e.target.dataset.j, v || null); } if (e.target.id === 'me') { S.me = e.target.value; ls.set('hd-me', S.me); render(); } if (e.target.id === 'flt') render(); if (e.target.id === 'date' && e.target.value) { S.date = e.target.value; openDay(); } });
$('#q').oninput = () => render(); $('#add').onclick = () => jobForm(); $('#imp').onclick = importForm; $('#auto').onclick = autoPlan; $('#undo').onclick = () => { const r = S.undo.pop(); if (r) { for (const k in r) r[k] = r[k].filter(id => S.jobs.has(id)); for (const d of D.ds) r[d.id] ??= []; savePlan(r, false); render(); } };
for (const [i, n] of [['prev', -1], ['next', 1]]) $('#' + i).onclick = () => { S.date = shift(S.date, n); openDay(); };
const P = $('#plan'), clear = () => $$('.over,.drop').forEach(x => x.classList.remove('over', 'drop'));
P.addEventListener('dragstart', e => { const b = e.target.closest('[draggable][data-j]'); if (!b) return; S.drag = b.dataset.j; e.dataTransfer.setData('text/plain', S.drag); e.dataTransfer.effectAllowed = 'move'; });
P.addEventListener('dragover', e => { if (!S.drag) return; const r = e.target.closest('.rt,#jobs'); clear(); if (r) { e.preventDefault(); if (r.id !== 'jobs') r.classList.add('over'); e.target.closest('.stop')?.classList.add('drop'); } });
P.addEventListener('drop', e => { const id = S.drag; S.drag = null; clear(); if (!id) return; e.preventDefault(); const r = e.target.closest('.rt'); if (r) moveJob(id, r.dataset.d, e.target.closest('.stop')?.dataset.j); else if (e.target.closest('#jobs') && D.info.has(id)) moveJob(id, null); });
P.addEventListener('dragend', () => { S.drag = null; clear(); render(); });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (['plan', 'drive', 'results', 'fleet'].includes(h) && h !== S.view) go(h); });
if (H) $('#note span').textContent = 'Solid name tags are live GPS. Faded ones are estimates.';
$('#places').innerHTML = [...PLACES.values()].map(p => `<option value="${esc(p.name)}">`).join('');
$('#date').value = S.date; const h0 = location.hash.slice(1); if (H?.role === 'driver') S.view = 'drive'; else if (['drive', 'results', 'fleet'].includes(h0)) S.view = h0; else if (phone.matches && S.me) S.view = 'drive';
if (H?.demo) S.me ||= 'sample0';
addEventListener('offline', () => { status('off', 'No signal'); toast('No signal. Updates won’t save until you’re back online.'); }); addEventListener('online', () => { if (db) { status('on', 'Live'); toast('Back online.'); } });
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ view: S.view, date: S.date, form: S.form?.() || null }));
const start = d => { if (d?.view) S.view = d.view; if (d?.date) S.date = d.date; $('#date').value = S.date; render(); let first = true; const r0 = new MutationObserver(() => { if (first && S.jobs.size) { first = false; r0.disconnect(); fit(); } }); r0.observe($('#jl'), { childList: true }); fit(); boot(); if (d?.form && !d.form.id) jobForm(null, d.form.vals); };
hot?.ready ? hot.ready(start) : start(hot?.data);
setInterval(() => { if (!document.hidden && !dlg.open) render(); }, 20000);
}
