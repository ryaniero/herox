// Street map from OpenFreeMap (OpenStreetMap data), drawn with MapLibre. This is the default map.
// Order of preference: Google when its key is set, then OpenFreeMap, then the map built into the page.
(() => {
  const Google = window.HXMap; let lib = null, failed = false, asked = false;
  const fail = why => { if (failed) return; failed = true; console.warn('Street map unavailable:', why); setTimeout(() => HX.onmap?.(), 0); };
  const load = () => { asked = true; const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = HX.maplibre + 'maplibre-gl.css'; document.head.append(css);
    import(HX.maplibre + 'maplibre-gl.mjs').then(m => { m.setWorkerUrl(new URL(HX.maplibre + 'maplibre-gl-worker.mjs', location.href).href); lib = m; HX.onmap?.(); }).catch(e => fail(e.message)); };
  const el = (cls, text, color) => { const w = document.createElement('div'), e = document.createElement('div'); e.className = cls; e.textContent = text; e.style.background = color; w.append(e); return w; };
  class Street {
    constructor(box, on) { this.box = box; this.on = on; this.marks = new Map(); this.map = null; this.up = false; this.lines = ''; }
    get ready() { if (failed) return false; if (!lib) { if (!asked) load(); return false; } if (!this.map) this.make(); return this.up && !failed; }
    make() {
      this.box.hidden = false; let errors = 0;
      try { this.map = new lib.Map({ container: this.box, style: HX.style, center: [103.82, 1.33], zoom: 10.5, attributionControl: { compact: false }, dragRotate: false, pitchWithRotate: false }); } catch (e) { this.map = {}; return fail(e.message); }
      const m = this.map, late = setTimeout(() => this.up || fail('timed out'), 20000); m.touchZoomRotate.disableRotation();
      m.on('error', e => { if (this.up) return; errors++; if (!m.isStyleLoaded() && !m.getStyle?.()?.sources) fail(e.error?.message); });
      m.on('click', e => this.on.click?.({ lat: +e.lngLat.lat.toFixed(5), lng: +e.lngLat.lng.toFixed(5) }));
      m.on('load', () => { clearTimeout(late); if (errors > 3) return fail('tiles did not load');
        m.addSource('hx', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        m.addLayer({ id: 'hx-edge', type: 'line', source: 'hx', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 6, 'line-opacity': .8 } }); m.addLayer({ id: 'hx-line', type: 'line', source: 'hx', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3.5 } });
        this.up = true; HX.onmap?.(); });
    }
    draw(m) {
      const list = [{ k: 'depot', p: m.depot, cls: 'gp', text: 'Depot', color: '#14262b', title: 'Depot: ' + m.depot.name, z: 1 }, ...m.marks.map(j => ({ k: 'j' + j.id, id: j.id, p: j, cls: 'gp' + (j.sel ? ' sel' : ''), text: j.text, color: j.color, title: j.title, z: j.sel ? 50 : 5 })), ...m.vans.map(v => ({ k: 'v' + v.id, p: v, van: true, cls: 'gv' + (v.live ? '' : ' old'), text: v.name + (v.note ? ', ' + v.note : ''), color: v.color, title: v.name, z: 99 }))], seen = new Set();
      for (const x of list) { seen.add(x.k); const sig = [x.cls, x.text, x.color, x.title].join('|'); let o = this.marks.get(x.k); if (o && o.sig !== sig) { o.m.remove(); o = null; }
        if (!o) { const e = el(x.cls, x.text, x.color); e.title = x.title; e.style.zIndex = x.z; if (x.id) { e.style.cursor = 'pointer'; e.addEventListener('click', v => { v.stopPropagation(); this.on.mark?.(x.id); }); } o = { sig, m: new lib.Marker({ element: e, anchor: x.van ? 'bottom' : 'center', offset: x.van ? [0, -15] : [0, 0] }).setLngLat([x.p.lng, x.p.lat]).addTo(this.map) }; this.marks.set(x.k, o); }
        else o.m.setLngLat([x.p.lng, x.p.lat]); }
      for (const [k, o] of this.marks) if (!seen.has(k)) { o.m.remove(); this.marks.delete(k); }
      const f = m.routes.map(r => ({ type: 'Feature', properties: { color: r.color }, geometry: { type: 'LineString', coordinates: r.pts.map(p => [p.lng, p.lat]) } })), s = JSON.stringify(f); if (s !== this.lines) { this.lines = s; this.map.getSource('hx').setData({ type: 'FeatureCollection', features: f }); }
    }
    fit(pts) { if (!this.ready || !pts.length) return; this.map.resize(); const b = new lib.LngLatBounds(); pts.forEach(p => b.extend([p.lng, p.lat])); this.map.fitBounds(b, { padding: { top: 60, bottom: 50, left: 45, right: 70 }, maxZoom: 15, duration: 0 }); }
    zoom(n) { this.map.zoomTo(this.map.getZoom() + n, { duration: 200 }); }
  }
  const usingGoogle = () => !!Google && !Google.failed;
  window.HXMap = { get google() { return usingGoogle(); }, get failed() { return !usingGoogle() && failed; },
    View: class { constructor(box, on) { this.box = box; const part = () => { const d = document.createElement('div'); d.className = 'gfill'; d.hidden = true; box.append(d); return d; }; this.g = Google && new Google.View(part(), on); this.s = new Street(part(), on); }
      get now() { const v = usingGoogle() ? this.g : this.s; this.box.hidden = false; if (this.g && v === this.s) this.g.el.hidden = true; return v; }
      get ready() { const r = this.now.ready; if (!r && window.HXMap.failed) this.box.hidden = true; return r; } draw(m) { this.now.draw(m); } fit(p) { this.now.fit(p); } get zoom() { const v = this.now; return v.zoom ? n => v.zoom(n) : null; } } };
})();
