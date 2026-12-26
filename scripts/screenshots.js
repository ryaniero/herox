// Regenerates docs/*.png from the sample day, with the live OpenFreeMap street map: npm run screenshots
const path = require('node:path'), fs = require('node:fs'), { start, PASSWORD, ROOT } = require('../test/helpers'), B = require('../test/browser');
(async () => {
  const css = process.env.FONT_CSS ? fs.readFileSync(process.env.FONT_CSS, 'utf8') : undefined, s = await start(process.env.MAP_STYLE_URL ? { MAP_STYLE_URL: process.env.MAP_STYLE_URL } : {}), b = await B.open({ css, liveMap: !process.env.OFFLINE_MAP }), out = n => path.join(ROOT, 'docs', n + '.png');
  try {
    const desk = await b.desk(), phone = await b.phone(); await B.signIn(desk, s.url, PASSWORD); await B.planDay(desk); await phone.goto(await B.driverLink(desk, 'sample0'));
    for (let i = 0; i < 2; i++) { await phone.tap('[data-a=enroute]'); await B.deliver(phone); } await phone.tap('[data-a=enroute]'); await phone.tap('[data-a=share]'); await new Promise(r => setTimeout(r, 1500));
    await desk.selectOption('#flt', 'all'); await desk.click('#zf'); await desk.evaluate(() => document.querySelector('#toast').hidden = true); await new Promise(r => setTimeout(r, 6000)); if (!process.env.OFFLINE_MAP) { await desk.waitForFunction(() => window.HXMap && !HXMap.failed && document.querySelector('#gmap canvas'), null, { timeout: 30000 }); console.log('street map is live'); } await desk.screenshot({ path: out('plan') }); await phone.evaluate(() => document.querySelector('#toast').hidden = true); await phone.screenshot({ path: out('driver'), scale: 'css' }); if (process.env.PLAN_ONLY) return; await desk.click('nav [data-v=results]'); await desk.screenshot({ path: out('results') });
  } finally { await b.close(); await s.stop(); }
})().catch(e => { console.error(e); process.exit(1); });
