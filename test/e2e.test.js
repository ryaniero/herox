const { test } = require('node:test'), assert = require('node:assert/strict'), { start, fakeGoogle, PASSWORD } = require('./helpers'), B = require('./browser');
test('a day from planning to proof of delivery, across two devices', { timeout: 120000 }, async t => {
  const g = await fakeGoogle(), s = await start({ GOOGLE_SERVER_KEY: 'test', GOOGLE_BROWSER_KEY: 'test', GOOGLE_ROUTES_URL: g.url, GOOGLE_GEOCODE_URL: g.url }), b = await B.open();
  try {
    const desk = await b.desk(), phone = await b.phone(); await B.signIn(desk, s.url, PASSWORD); await B.planDay(desk); const routes = () => desk.locator('#rl'), live = () => desk.evaluate(() => [...__k].filter(m => m.zIndex === 99 && !m.content.className.includes('old')).map(m => [m.position.lat, m.position.lng]));
    const until = async (f, m) => { for (let i = 0; i < 80; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 100)); } assert.fail(m); };
    await t.test('routes are priced with traffic', () => until(() => g.calls.route[0]?.routingPreference === 'TRAFFIC_AWARE', 'no route request'));
    await phone.goto(await B.driverLink(desk, 'sample0'));
    await t.test('a status change reaches the dispatcher', async () => { await phone.tap('[data-a=enroute]'); await routes().getByText('On the way').first().waitFor(); });
    await t.test('GPS appears on the map and moves', async () => { await phone.tap('[data-a=share]'); await until(async () => String(await live()) === '1.33,103.85', 'no position'); await new Promise(r => setTimeout(r, 5200)); await phone.context().setGeolocation({ latitude: 1.34, longitude: 103.84 }); await until(async () => String(await live()) === '1.34,103.84', 'did not move'); });
    await t.test('navigation opens Google Maps', async () => assert.match(await phone.locator('a.b').first().getAttribute('href'), /^https:\/\/www\.google\.com\/maps\/dir\/\?.*dir_action=navigate/));
    await t.test('proof of delivery reaches the dispatcher', async () => { await B.deliver(phone, { name: 'p.jpg', mimeType: 'image/jpeg', buffer: await phone.screenshot({ type: 'jpeg' }) }); await routes().getByText('Delivered').first().waitFor(); await desk.locator('.stop').first().click(); await until(() => desk.evaluate(() => document.querySelector('#dlg img')?.naturalWidth > 0), 'photo missing'); await desk.click('[data-a=close]'); });
    await t.test('a contact list pasted from a spreadsheet imports as jobs', async () => { await desk.click('#imp'); await desk.fill('#itext', 'Title\tName\tAddress Line 1\tAddress Line 2\tCountry\tPostal Code\nMs\tTest Person\t1 Example Road\t#01-01\tSingapore\t238801'); await desk.click('#igo'); await desk.selectOption('#flt', 'un'); await desk.locator('#jl').getByText('Ms Test Person').waitFor(); await desk.locator('#jl').getByText('1 Example Road 238801').waitFor(); });
    await t.test('stopping sharing clears the position', async () => { await phone.tap('[data-a=share]'); await until(async () => !(await live()).length, 'position still shown'); });
    await t.test('the board reconnects after the server restarts', async () => { await s.down(); await desk.locator('#live').getByText('Reconnecting').waitFor(); await s.up(); await desk.locator('#live').getByText('Live', { exact: true }).waitFor(); });
    await t.test('the free street map takes over if Google refuses the key', async () => { await desk.evaluate(() => gm_authFailure()); await desk.locator('#gmap canvas').waitFor(); await until(() => desk.evaluate(() => document.querySelectorAll('#gmap .maplibregl-marker').length > 24), 'no stops on the street map'); assert.equal(await desk.locator('#map').isVisible(), false); });
    await t.test('the built-in map takes over if the street map is unreachable too', async () => { const p = await b.desk(); await p.context().addCookies(await desk.context().cookies()); await p.route('https://tiles.openfreemap.org/**', r => r.abort()); await p.goto(s.url); await p.waitForSelector('.stop'); await p.evaluate(() => gm_authFailure()); await until(() => p.evaluate(() => HXMap.failed), 'street map did not give up'); await until(() => p.locator('#map').isVisible(), 'built-in map hidden'); });
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); await s.stop(); g.close(); }
});

test('without any keys, HeroX opens on the free street map', { timeout: 60000 }, async () => {
  const s = await start(), b = await B.open();
  try { const p = await b.desk(); await B.signIn(p, s.url, PASSWORD); await B.planDay(p); await p.waitForFunction(() => document.querySelectorAll('#gmap .maplibregl-marker').length === 25); assert.equal(await p.evaluate(() => [...document.scripts].some(x => x.src.includes('google'))), false);
    await p.click('#zf'); await p.locator('#gmap .gp').nth(3).click({ force: true }); await p.locator('#dlg[open]').waitFor(); assert.deepEqual(b.errors, []); }
  finally { await b.close(); await s.stop(); }
});
