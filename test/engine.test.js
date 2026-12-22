const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
const E = vm.runInNewContext(`var window = globalThis; ${read('geo.js')}\n${read('engine.js')}\n;({ CFG, schedule, optimise, locate, parseRows, mh, hm, place, LEGS, legKey })`, { Date, console });
const plain = x => JSON.parse(JSON.stringify(x));
const drv = (id, o) => ({ id, start: 540, end: 1080, cap: 20, ...o });
const job = (id, near, o) => { const p = E.place(near); return { id, lat: p.lat, lng: p.lng, status: 'open', at: {}, type: 'delivery', from: 540, to: 1080, service: 5, load: 1, ...o }; };
const plan = (drivers, jobs, o) => E.optimise({ drivers, routes: {}, jobs, cfg: { ...E.CFG, raw: true }, now: null, goal: 'short', ...o });

test('postal codes and landmarks resolve to a place; unknown text does not', () => {
  assert.equal(E.locate('Blk 1 Tampines Ave 520001').name, 'near Tampines'); assert.equal(E.locate('Bedok MRT').name, 'Bedok'); assert.equal(E.locate('nowhere at all'), null); assert.equal(E.locate('Postal 999999'), null);
});
test('times are read in the formats people type', () => { assert.deepEqual(plain(['7pm', '07:30', '1430', '12am', '25:00', 'soon'].map(E.mh)), [1140, 450, 870, 0, null, null]); assert.equal(E.hm(1140), '19:00'); });
test('CSV handles quoted commas and tabs', () => { assert.deepEqual(plain(E.parseRows('a,b\n"Acme, ""Ltd""",2')), [['a', 'b'], ['Acme, "Ltd"', '2']]); assert.deepEqual(plain(E.parseRows('a\tb\n1\t2')), [['a', 'b'], ['1', '2']]); });
test('every plan keeps to time windows, capacity and shifts, and loses no job', () => {
  const at = ['Bugis', 'Orchard', 'Bishan', 'Bedok', 'Tampines', 'Clementi', 'Jurong East', 'Punggol', 'Novena', 'Queenstown', 'Serangoon', 'Yishun'];
  const jobs = at.map((p, i) => job('j' + i, p, { load: 1 + i % 4, from: 540 + (i % 3) * 90, to: 780 + (i % 3) * 90 })), ds = [drv('a'), drv('b', { cap: 14 })], r = plan(ds, jobs);
  const ids = [...ds.flatMap(d => r.routes[d.id]), ...r.left].map(j => j.id).sort(); assert.deepEqual(ids, jobs.map(j => j.id).sort());
  for (const d of ds) { const s = E.schedule(d, r.routes[d.id], E.CFG, null); assert.equal(s.late, 0); assert.equal(s.over, false); assert.equal(s.overtime, 0); }
});
test('a job that cannot be met on time is left unplanned', () => { const r = plan([drv('a')], [job('ok', 'Bugis'), job('no', 'Tuas', { from: 540, to: 541 })]); assert.deepEqual(plain(r.left.map(j => j.id)), ['no']); });
test('goods over capacity are left unplanned', () => { assert.equal(plan([drv('a', { cap: 5 })], [job('big', 'Bugis', { load: 6 })]).left.length, 1); });
test('a stop already under way stays first', () => { const go = job('go', 'Tampines', { status: 'enroute', at: { enroute: 545 } }), r = plan([drv('a')], [job('x', 'Bugis')], { routes: { a: [go] } }); assert.equal(r.routes.a[0].id, 'go'); });
test('a Google leg time replaces the estimate', () => { const j = job('g', 'Bugis'); E.LEGS.set(E.legKey(E.CFG.depot, j), { min: 40, km: 9, t: Date.now() }); const s = E.schedule(drv('a'), [j], { ...E.CFG, end: false }, null); assert.equal(s.stops[0].eta, 540 + 42); assert.equal(s.dist, 9); });
