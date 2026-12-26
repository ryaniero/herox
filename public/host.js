// Gives the shared app code its database, files and downloads when HeroX runs on your own server.
(() => {
  const api = async (p, b) => { let r; try { r = await fetch(p, b === undefined ? {} : b instanceof Blob ? { method: 'POST', body: b } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); } catch { throw { code: 'unavailable' }; }
    if (r.status === 401) { location.reload(); throw { code: 'revoked' }; } if (!r.ok) throw { code: r.status >= 500 || r.status === 429 ? 'unavailable' : 'invalid_argument', status: r.status }; return r.json(); };
  HX.api = api; const subs = new Set(), meta = { fromCache: false, hasPendingWrites: false };
  const snap = (id, d) => ({ id, exists: !!d, data: () => d || undefined, metadata: meta });
  function sub(hit, url, make, cb) { const s = { hit, on: true, busy: false, again: false, async run() { if (s.busy) { s.again = true; return; } s.busy = true; do { s.again = false; try { const r = await api(url); if (s.on) cb(make(r)); } catch (e) { if (e.code === 'unavailable') { HX.onstate?.(false); await new Promise(r => setTimeout(r, 3000)); s.again = s.on; } } } while (s.again && s.on); s.busy = false; } }; subs.add(s); s.run(); return () => { s.on = false; subs.delete(s); }; }
  const doc = p => ({ id: p.split('/').pop(), path: p, set: d => api('/api/write', { path: p, op: 'set', data: d }), update: d => api('/api/write', { path: p, op: 'update', data: d }), delete: () => api('/api/write', { path: p, op: 'delete' }),
    onSnapshot: cb => sub(x => x === p, '/api/get?path=' + encodeURIComponent(p), r => snap(p.split('/').pop(), r.doc), cb) });
  const col = (c, date) => ({ where: (f, o, v) => col(c, v), onSnapshot: cb => sub(x => x.startsWith(c + '/') || (HX.role === 'driver' && c === 'jobs' && x.startsWith('plans/')), `/api/get?path=${c}` + (date ? '&date=' + encodeURIComponent(date) : ''), r => ({ docs: r.docs.map(([i, d]) => snap(i, d)), size: r.docs.length, metadata: meta }), cb) });
  let es, first = true; const listen = () => { es = new EventSource('/api/events'); es.addEventListener('hello', () => { HX.onstate?.(true); if (!first) subs.forEach(s => s.run()); first = false; if (HX.role === 'dispatch') api('/api/pos').then(l => l.forEach(p => HX.onpos?.(p))).catch(() => {}); });
    es.addEventListener('change', e => { const p = JSON.parse(e.data); subs.forEach(s => s.hit(p) && s.run()); }); es.addEventListener('pos', e => HX.onpos?.(JSON.parse(e.data))); es.onerror = () => { HX.onstate?.(false); if (es.readyState === 2) { api('/api/get?path=settings/main').catch(() => {}); setTimeout(listen, 4000); } }; };
  setTimeout(listen, 0);
  const caps = { db: { doc, collection: c => col(c) }, assets: HX.demo ? null : { upload: b => api('/api/photo', b) }, downloads: { async save({ filename, data }) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + data], { type: 'text/csv' })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } } };
  window.claude = { use: async n => caps[n] || null };
})();
