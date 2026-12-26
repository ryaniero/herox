// Google map layer. Falls back to the built-in map when there is no key or Google refuses it.
window.HXMap = (() => {
  if (!HX.key) return null; let lib = null, failed = false; const wait = [];
  const s = document.createElement('script'); s.async = true; s.src = 'https://maps.googleapis.com/maps/api/js?' + new URLSearchParams({ key: HX.key, v: 'weekly', loading: 'async', callback: 'hxReady', libraries: 'marker', region: 'SG' });
  const fail = () => { failed = true; lib = null; document.querySelectorAll('.gmap').forEach(e => e.hidden = true); HX.onmap?.(false); }; s.onerror = fail; window.gm_authFailure = fail;
  window.hxReady = async () => { try { const [m, k] = await Promise.all([google.maps.importLibrary('maps'), google.maps.importLibrary('marker')]); lib = { ...m, ...k }; wait.splice(0).forEach(f => f()); HX.onmap?.(true); } catch { fail(); } }; document.head.append(s);
  const decode = t => { const o = []; let i = 0, a = 0, b = 0; const n = () => { let r = 0, s = 0, c; do { c = t.charCodeAt(i++) - 63; r |= (c & 31) << s; s += 5; } while (c >= 32); return r & 1 ? ~(r >> 1) : r >> 1; }; while (i < t.length) { a += n(); b += n(); o.push({ lat: a / 1e5, lng: b / 1e5 }); } return o; };
  const pin = (t, c, sel) => { const e = document.createElement('div'); e.className = 'gp' + (sel ? ' sel' : ''); e.style.background = c; e.textContent = t; return e; };
  const flag = v => { const e = document.createElement('div'); e.className = 'gv' + (v.live ? '' : ' old'); e.style.background = v.color; e.textContent = v.name + (v.note ? ', ' + v.note : ''); return e; };
  class View {
    constructor(el, on) { this.el = el; this.on = on; this.marks = new Map(); this.lines = new Map(); this.map = null; }
    get ready() { if (failed || !lib) return false; if (!this.map) { this.el.hidden = false; this.map = new lib.Map(this.el, { center: { lat: 1.35, lng: 103.82 }, zoom: 11, mapId: HX.mapId, streetViewControl: false, mapTypeControl: false, fullscreenControl: false, gestureHandling: 'greedy', clickableIcons: false }); new google.maps.TrafficLayer({ map: this.map }); this.map.addListener('click', e => this.on.click?.({ lat: +e.latLng.lat().toFixed(5), lng: +e.latLng.lng().toFixed(5) })); } return true; }
    sync(store, list, make, upd, kill) { const seen = new Set(); for (const x of list) { seen.add(x.k); const o = store.get(x.k); if (o && o.sig === x.sig) { upd(o.o, x); continue; } if (o) kill(o.o); store.set(x.k, { o: make(x), sig: x.sig }); } for (const [k, o] of store) if (!seen.has(k)) { kill(o.o); store.delete(k); } }
    draw(m) { const P = p => ({ lat: p.lat, lng: p.lng });
      const list = [{ k: 'depot', p: m.depot, e: () => pin('Depot', '#14262b'), title: 'Depot: ' + m.depot.name, z: 1, sig: m.depot.name }, ...m.marks.map(j => ({ k: 'j' + j.id, p: j, e: () => pin(j.text, j.color, j.sel), title: j.title, z: j.sel ? 50 : 5, id: j.id, sig: [j.text, j.color, j.sel, j.title].join() })), ...m.vans.map(v => ({ k: 'v' + v.id, p: v, e: () => flag(v), title: v.name, z: 99, sig: [v.color, v.live, v.note, v.name].join() }))];
      this.sync(this.marks, list, x => { const o = new lib.AdvancedMarkerElement({ map: this.map, position: P(x.p), content: x.e(), title: x.title, zIndex: x.z, gmpClickable: !!x.id }); if (x.id) o.addListener('click', () => this.on.mark?.(x.id)); return o; }, (o, x) => { const q = o.position; if (!q || q.lat !== x.p.lat || q.lng !== x.p.lng) o.position = P(x.p); }, o => o.map = null);
      this.sync(this.lines, m.routes.flatMap(r => [{ k: r.id, sig: r.color + (r.poly || JSON.stringify(r.pts.map(P))), r }]), x => new lib.Polyline({ map: this.map, path: x.r.poly ? decode(x.r.poly) : x.r.pts.map(P), strokeColor: x.r.color, strokeWeight: x.r.poly ? 5 : 3, strokeOpacity: x.r.poly ? .85 : .5 }), () => {}, o => o.setMap(null)); }
    fit(pts) { if (!this.ready || !pts.length) return; const b = new google.maps.LatLngBounds(); pts.forEach(p => b.extend({ lat: p.lat, lng: p.lng })); this.map.fitBounds(b, 48); if (pts.length === 1) this.map.setZoom(14); }
  }
  return { View, get failed() { return failed; } };
})();
