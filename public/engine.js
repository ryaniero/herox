// Pure planning logic: geography, schedules and route optimisation. No DOM.
const SECTORS = {}; // Singapore postal sector (first two digits) -> nearby landmark
[['Raffles Place','01 04 05 06'],['Marina Bay','02 03'],['Tanjong Pagar','07 08'],['HarbourFront','09'],['Telok Blangah','10'],['Haw Par Villa','11'],['Clementi','12'],['Buona Vista','13'],['Queenstown','14'],['Redhill','15'],['Tiong Bahru','16'],['City Hall','17'],['Bugis','18'],['Nicoll Highway','19'],['Little India','20'],['Farrer Park','21'],['Somerset','22'],['Orchard','23'],['Orchard Boulevard','24'],['Napier','25'],['Farrer Road','26'],['Holland Village','27'],['Sixth Avenue','28'],['Newton','29'],['Novena','30'],['Toa Payoh','31'],['Boon Keng','32'],['Bendemeer','33'],['Potong Pasir','34'],['Woodleigh','35'],['Tai Seng','36'],['MacPherson','37'],['Aljunied','38'],['Mountbatten','39'],['Paya Lebar','40'],['Eunos','41'],['Marine Parade','42'],['Tanjong Katong','43'],['Marine Terrace','44'],['Siglap','45'],['Bedok','46'],['Bedok Reservoir','47'],['Tanah Merah','48'],['Upper Changi','49'],['Changi Village','50'],['Pasir Ris','51'],['Tampines','52'],['Hougang','53'],['Sengkang','54'],['Serangoon','55'],['Ang Mo Kio','56'],['Bishan','57'],['Beauty World','58'],['King Albert Park','59'],['Jurong East','60'],['Lakeside','61'],['Pioneer','62'],['Joo Koon','63'],['Boon Lay','64'],['Bukit Batok','65'],['Hillview','66'],['Bukit Panjang','67'],['Choa Chu Kang','68'],['Tengah','69'],['Western Water Catchment','70'],['Lim Chu Kang','71'],['Kranji','72'],['Woodlands','73'],['Sembawang','75'],['Yishun','76'],['Springleaf','77'],['Lentor','78'],['Fernvale','79'],['Seletar','80'],['Changi Airport','81'],['Punggol','82']]
  .forEach(([p, s]) => s.split(' ').forEach(k => SECTORS[k] = p));
const splice = (a, i, n, ...x) => [...a.slice(0, i), ...x, ...a.slice(i + n)];
const toXY = p => [(p.lng - 103.6) * 1000, (1.48 - p.lat) * 1000];
const toLL = (x, y) => ({ lng: +(103.6 + x / 1000).toFixed(5), lat: +(1.48 - y / 1000).toFixed(5) });
const PLACES = new Map();
GEO.areas.forEach(a => PLACES.set(a[0].toLowerCase(), { name: a[0], ...toLL(a[1], a[2]) }));
GEO.stations.forEach(s => PLACES.set(s[0].toLowerCase(), { name: s[0], ...toLL(s[1], s[2]) }));
PLACES.set('changi village', { name: 'Changi Village', lat: 1.389, lng: 103.987 });
const place = n => PLACES.get(String(n || '').trim().toLowerCase().replace(/ mrt$/, ''));
function locate(text) { // six-digit postal code or landmark name -> approximate point
  const s = String(text || '').trim(), m = s.match(/(?:^|\D)(\d{6})(?!\d)/);
  if (m) { const k = SECTORS[m[1].slice(0, 2)], p = k && place(k); return p ? { ...p, name: 'near ' + p.name, postal: m[1] } : null; }
  return place(s) || null;
}
const km = (a, b) => Math.hypot((a.lng - b.lng) * 111.3, (a.lat - b.lat) * 110.6);
const CFG = { depot: { name: 'Kallang (default)', ...toLL(...(() => { const s = GEO.stations.find(x => x[0] === 'Kallang'); return [s[1], s[2]]; })()) }, speed: 32, detour: 1.35, end: true };
const LEGS = new Map(), LIVE = new Map(), legKey = (a, b) => [a.lat, a.lng, b.lat, b.lng].map(n => (+n).toFixed(5)).join(); // filled by the hosted version from Google
const leg = (a, b, c) => { if (c.raw) return null; const l = LEGS.get(legKey(a, b)); return l && Date.now() - l.t < 72e5 ? l : null; };
const roadKm = (a, b, c) => leg(a, b, c)?.km ?? km(a, b) * c.detour;
const mins = (a, b, c) => { const g = leg(a, b, c); if (g) return g.min + 2; const k = roadKm(a, b, c); return k < .05 ? 0 : 3 + k / c.speed * 60; }; // +3 min parking and turning
const closed = t => t.status === 'done' || t.status === 'failed';
const active = t => t.status === 'enroute' || t.status === 'arrived';

// Walk one route. now = minutes since midnight when the date is today, otherwise null.
function schedule(d, ts, c, now) {
  const ord = [...ts.filter(closed).sort((a, b) => a.at.closed - b.at.closed), ...ts.filter(active), ...ts.filter(t => !closed(t) && !active(t))];
  let t = d.start, pos = c.depot, dist = 0, drive = 0, late = 0, lateMin = 0, first = true, wait = 0;
  let load = ts.filter(x => x.type !== 'pickup').reduce((s, x) => s + x.load, 0), peak = load;
  const stops = [];
  for (const j of ord) {
    const mv = mins(pos, j, c), k = roadKm(pos, j, c); let arr;
    if (closed(j)) { arr = j.at.arrived ?? j.at.closed; t = j.at.closed; }
    else {
      if (j.status === 'arrived') arr = j.at.arrived;
      else if (j.status === 'enroute') { const lv = LIVE.get(d.id); arr = Math.max(lv?.job === j.id ? lv.eta : j.at.enroute + mv, now ?? 0); }
      else { if (first && now != null) t = Math.max(t, now); arr = t + mv; }
      first = false;
      const begin = Math.max(arr, j.from); wait += begin - arr; t = begin + j.service;
      if (now != null && j.status === 'arrived') t = Math.max(t, now);
    }
    const l = Math.max(0, arr - j.to); if (l > 0) { late++; lateMin += l; }
    dist += k; drive += mv; load += j.type === 'pickup' ? j.load : -j.load; peak = Math.max(peak, load);
    stops.push({ j, eta: arr, late: l, from: pos }); pos = j;
  }
  if (c.end && ord.length) { dist += roadKm(pos, c.depot, c); drive += mins(pos, c.depot, c); }
  const finish = ord.length ? t + (c.end ? mins(pos, c.depot, c) : 0) : d.start;
  return { stops, dist, drive, late, lateMin, wait, peak, finish, over: peak > d.cap, overtime: Math.max(0, finish - d.end) };
}
// Cheapest insertion, then relocate moves and segment reversal until nothing improves.
function optimise({ drivers, routes, jobs, cfg, now, goal, budget = 900 }) {
  const R = {}, lock = {};
  drivers.forEach(d => { const a = routes[d.id] || []; R[d.id] = [...a]; lock[d.id] = a.filter(t => closed(t) || active(t)).length; R[d.id].sort((x, y) => (closed(x) || active(x) ? 0 : 1) - (closed(y) || active(y) ? 0 : 1)); });
  const cost = (d, a) => {
    const s = schedule(d, a, cfg, now), span = a.length ? s.finish - d.start : 0;
    return s.drive + s.wait * .15 + (goal === 'even' ? span * span / 180 : 0) + s.lateMin * 1000 + s.overtime * 1000 + Math.max(0, s.peak - d.cap) * 1e5;
  };
  const C = {}; drivers.forEach(d => C[d.id] = cost(d, R[d.id]));
  const left = [], t0 = Date.now();
  const tryAll = j => { let best = null;
    for (const d of drivers) for (let i = lock[d.id]; i <= R[d.id].length; i++) {
      const a = splice(R[d.id], i, 0, j), n = cost(d, a), dl = n - C[d.id]; if (!best || dl < best.dl) best = { d, a, n, dl }; }
    return best; };
  const pass = list => { for (const j of list) { const b = tryAll(j); if (b && b.dl < 900) { R[b.d.id] = b.a; C[b.d.id] = b.n; } else left.push(j); } };
  const improve = () => { let go = true;
    while (go && Date.now() - t0 < budget) { go = false;
      for (const d of drivers) {
        for (let i = lock[d.id]; i < R[d.id].length; i++) {
          const j = R[d.id][i], rest = splice(R[d.id], i, 1), rc = cost(d, rest); let best = null;
          for (const e of drivers) { const base = e === d ? rest : R[e.id];
            for (let k = lock[e.id]; k <= base.length; k++) { const a = splice(base, k, 0, j), n = cost(e, a);
              const dl = e === d ? n - C[d.id] : n + rc - C[d.id] - C[e.id]; if (dl < -.01 && (!best || dl < best.dl)) best = { e, a, n, dl }; } }
          if (best) { if (best.e !== d) { R[d.id] = rest; C[d.id] = rc; } R[best.e.id] = best.a; C[best.e.id] = best.n; go = true; }
        }
        for (let i = lock[d.id]; i < R[d.id].length - 1; i++) for (let k = i + 1; k < R[d.id].length; k++) {
          const a = [...R[d.id].slice(0, i), ...R[d.id].slice(i, k + 1).reverse(), ...R[d.id].slice(k + 1)], n = cost(d, a); if (n < C[d.id] - .01) { R[d.id] = a; C[d.id] = n; go = true; } }
      } } };
  pass([...jobs].sort((a, b) => a.to - b.to || km(b, cfg.depot) - km(a, cfg.depot))); improve();
  if (left.length) { const again = left.splice(0); pass(again); improve(); }
  return { routes: R, left };
}
// CSV with quoted fields, or tab-separated rows pasted from a spreadsheet.
function parseRows(s) {
  const sep = s.split('\n')[0].includes('\t') ? '\t' : ',', rows = [[]]; let f = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += c; i++; } else q = false; } else f += c; }
    else if (c === '"' && !f) q = true; else if (c === sep) { rows.at(-1).push(f.trim()); f = ''; }
    else if (c === '\n') { rows.at(-1).push(f.trim()); f = ''; rows.push([]); } else if (c !== '\r') f += c; }
  rows.at(-1).push(f.trim()); return rows.filter(r => r.some(Boolean));
}
const hm = m => { m = Math.round(m); const h = Math.floor(m / 60) % 24; return String(h).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0'); };
const mh = s => { const m = String(s || '').trim().match(/^(\d{1,2})(?::?(\d{2}))?\s*(am|pm)?$/i); if (!m) return null; let h = +m[1], n = +(m[2] || 0); if (m[3]) { if (h > 12) return null; h = h % 12 + (/pm/i.test(m[3]) ? 12 : 0); } return h < 24 && n < 60 ? h * 60 + n : null; };
