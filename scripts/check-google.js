// Checks the server key in .env against the real Google services: npm run check:google (makes two billable requests)
const path = require('node:path'); try { process.loadEnvFile(path.join(__dirname, '../.env')); } catch {}
const key = process.env.GOOGLE_SERVER_KEY; let bad = false; const say = (ok, n, m) => { bad ||= !ok; console.log(`${ok ? 'OK  ' : 'FAIL'} ${n}: ${m}`); };
const P = (latitude, longitude) => ({ location: { latLng: { latitude, longitude } } });
(async () => {
  if (!key) { console.log('GOOGLE_SERVER_KEY is empty in .env.'); process.exit(1); }
  try { const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'routes.legs.duration,routes.legs.distanceMeters' }, body: JSON.stringify({ origin: P(1.3009, 103.8559), destination: P(1.3525, 103.9447), travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE' }) }), j = await r.json(), l = j.routes?.[0]?.legs?.[0]; say(!!l, 'Routes API', l ? `Bugis to Tampines is ${(l.distanceMeters / 1000).toFixed(1)} km, ${Math.round(parseFloat(l.duration) / 60)} min in traffic now` : j.error?.message || 'no route returned'); } catch (e) { say(false, 'Routes API', e.message); }
  try { const r = await fetch('https://maps.googleapis.com/maps/api/geocode/json?' + new URLSearchParams({ address: '238801', components: 'country:SG', key })), j = await r.json(); say(j.status === 'OK', 'Geocoding API', j.status === 'OK' ? j.results[0].formatted_address : j.error_message || j.status); } catch (e) { say(false, 'Geocoding API', e.message); }
  console.log(process.env.GOOGLE_BROWSER_KEY ? 'The browser key can only be checked in a browser: sign in to HeroX and look for the Google map.' : 'GOOGLE_BROWSER_KEY is empty, so the built-in map will show.'); process.exitCode = bad ? 1 : 0;
})();
