// Runs HeroX's own engine.js on the app's sample day. engine.js and geo.js are unmodified copies from the main branch.
(() => {
  const DEMO = 'https://herox-demo.onrender.com', COLORS = ['#0b6e99', '#b3361a', '#5b4bb5'], NOW = 600, FIRST = 615, LAST = 1080;
  const $ = s => document.querySelector(s), svg = $('#map');
  // The same 24 stops and time windows that the demo loads at 10:00 (see sample() in app.js).
  const AREAS = ['Orchard Boulevard', 'Napier', 'Holland Village', 'Napier', 'Orchard Boulevard', 'Napier', 'Holland Village', 'Farrer Road', 'Napier', 'Holland Village', 'Farrer Road', 'Farrer Road', 'King Albert Park', 'King Albert Park', 'Beauty World', 'Sixth Avenue', 'Sixth Avenue', 'Sixth Avenue', 'Novena', 'Sixth Avenue', 'Novena', 'Somerset', 'Orchard', 'Bugis'];
  const jobs = AREAS.map((p, i) => {
    const q = place(p), room = LAST - FIRST, from = FIRST + Math.round(room * [0, .1, .2, .35][i % 4] / 15) * 15, r = (i * 7) % 5, u = i % 3 - 1;
    return { id: 's' + i, from, to: Math.min(LAST, from + Math.max(105, Math.round(room * .45 / 15) * 15)), service: 5, load: 1, type: 'delivery', status: 'open', at: {}, lat: +(q.lat + (r - 2) * .0022 + u * .0012).toFixed(5), lng: +(q.lng + (2 - r) * .0016 + u * .0034).toFixed(5) };
  });
  const cfg = { ...CFG, raw: true }, pick = n => +$(`input[name=${n}]:checked`).value;
  let result = null, fresh = false;

  function plan() {
    const vans = Array.from({ length: pick('v') }, (_, i) => ({ id: 'v' + i, cap: pick('c'), start: 540, end: 1430 })), t = performance.now();
    const r = optimise({ drivers: vans, routes: {}, jobs, cfg, now: NOW, goal: 'short' }), ms = Math.max(1, Math.round(performance.now() - t));
    result = { ms, left: r.left, runs: vans.map((v, i) => ({ i, ...schedule(v, r.routes[v.id], cfg, NOW) })) }; fresh = true;
    say(); draw();
  }
  function say() {
    const { runs, left, ms } = result, km = runs.reduce((a, s) => a + s.dist, 0), late = runs.reduce((a, s) => a + s.late, 0), n = 24 - left.length;
    $('#out').innerHTML = `<p><b>${n} of 24 stops planned</b> in ${ms} ms, ${km.toFixed(1)} km, ${late ? late + ' late' : 'none late'}.${left.length ? ` ${left.length} don’t fit. Add a van or carry more.` : ''}</p><ul>${runs.map(s => `<li><i style="background:${COLORS[s.i]}"></i><span>Van ${s.i + 1}: ${s.stops.length ? `${s.stops.length} stops, ${s.dist.toFixed(1)} km, back at ${hm(s.finish)}` : 'not needed'}</span></li>`).join('')}</ul>`;
  }
  function draw() {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
    const pad = W < 600 ? 22 : 60, box = [177, 133, 273, 185], k = Math.min((W - pad * 2) / (box[2] - box[0]), (H - pad * 2) / (box[3] - box[1]));
    const ox = W / 2 - k * (box[0] + box[2]) / 2, oy = H / 2 - k * (box[1] + box[3]) / 2, px = p => { const [x, y] = toXY(p); return [x * k + ox, y * k + oy]; };
    const R = W < 600 ? 9 : 14, small = W < 600, depot = px(CFG.depot);
    // Nudge overlapping pins apart; positions are only approximate to begin with.
    const at = new Map(jobs.map(j => [j.id, px(j)])), pts = [...at.values()];
    for (let n = 0; n < 60; n++) for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) {
      const dx = pts[b][0] - pts[a][0] || .1, dy = pts[b][1] - pts[a][1], d = Math.hypot(dx, dy), gap = (R * 2 + 2 - d) / 2;
      if (gap > 0) { pts[a][0] -= dx / d * gap; pts[a][1] -= dy / d * gap; pts[b][0] += dx / d * gap; pts[b][1] += dy / d * gap; } }
    let o = `<g transform="translate(${ox} ${oy}) scale(${k})"><g fill="var(--land)" stroke="var(--edge)" stroke-linejoin="round">${GEO.areas.map(a => `<path vector-effect="non-scaling-stroke" d="${a[4]}"/>`).join('')}</g><path d="${GEO.rail}" fill="none" stroke="var(--edge)" stroke-width="${small ? 1.5 : 2.5}" vector-effect="non-scaling-stroke"/></g>`;
    for (const a of GEO.areas) if (a[3] * k > a[0].length * (small ? 9 : 10)) o += `<text class="area" x="${a[1] * k + ox}" y="${a[2] * k + oy}" font-size="${small ? 11 : 14}">${a[0]}</text>`;
    const pin = (p, fill, label, delay) => `<g class="pin" style="animation-delay:${fresh ? delay : 0}ms"><circle cx="${p[0]}" cy="${p[1]}" r="${R}" fill="${fill}" stroke="#fff" stroke-width="2"/><text x="${p[0]}" y="${p[1] + R * .36}" font-size="${R * .98}" font-weight="700" fill="#fff">${label}</text></g>`;
    if (result) for (const s of result.runs) if (s.stops.length) {
      const line = [depot, ...s.stops.map(x => at.get(x.j.id)), depot].map(p => p.map(n => n.toFixed(1)).join(' ')).join('L');
      o += `<path class="route" pathLength="1" d="M${line}" stroke="${COLORS[s.i]}" stroke-width="${small ? 2.5 : 4}"${fresh ? '' : ' style="animation:none"'}/>`; }
    if (result) { for (const s of result.runs) s.stops.forEach((x, i) => o += pin(at.get(x.j.id), COLORS[s.i], i + 1, 1100 * (i + 1) / (s.stops.length + 1))); result.left.forEach(j => o += pin(at.get(j.id), '#14262b', '?', 0)); }
    else for (const j of jobs) o += pin(at.get(j.id), '#14262b', '', 0);
    const dw = small ? 24 : 34; o += `<rect x="${depot[0] - dw}" y="${depot[1] - R}" width="${dw * 2}" height="${R * 2}" rx="${R}" fill="#14262b" stroke="#fff" stroke-width="2"/><text x="${depot[0]}" y="${depot[1] + R * .36}" font-size="${small ? 11 : 15}" font-weight="700" fill="#fff">Depot</text>`;
    svg.innerHTML = o;
    svg.setAttribute('aria-label', result ? `Map of central Singapore with ${24 - result.left.length} stops joined into ${result.runs.filter(s => s.stops.length).length} van routes from the Kallang depot` : 'Map of central Singapore showing 24 delivery stops and the Kallang depot');
    fresh = false;
  }
  $('#go').onclick = plan;
  document.querySelectorAll('.seg input').forEach(i => i.onchange = () => { if (result) plan(); });
  new ResizeObserver(draw).observe(svg);

  // The full demo sleeps when idle. Loading its icon wakes it while the visitor reads, and only succeeds once the app itself is up.
  const wake = $('#wake'), base = 'No sign-up. You get your own private board.', began = Date.now();
  const slow = setTimeout(() => { wake.textContent = 'The demo server is waking up, usually in under a minute. ' + base; }, 1500);
  (function knock() {
    const img = new Image(), again = setTimeout(next, 15000); let over = false;
    function next() { if (over) return; over = true; clearTimeout(again); img.onload = img.onerror = null; if (Date.now() - began < 12e4) setTimeout(knock, 3000); else { clearTimeout(slow); wake.textContent = 'The demo server is slow to answer. You can still open it and wait. ' + base; } }
    img.onload = () => { over = true; clearTimeout(again); clearTimeout(slow); wake.textContent = 'The demo is awake and ready. ' + base; };
    img.onerror = next; img.src = DEMO + '/icon-180.png?t=' + Date.now();
  })();
})();
