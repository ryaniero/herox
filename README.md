<img src="public/logo.png" width="96" height="96" alt="HeroX logo">

# HeroX

[![Tests](https://github.com/ryaniero/herox/actions/workflows/test.yml/badge.svg)](https://github.com/ryaniero/herox/actions/workflows/test.yml)

Delivery planning, dispatch and live driver tracking for a small fleet in Singapore. One Node server, no build step.

**[Try the live demo](https://herox-demo.onrender.com)**: no sign-up, and you get your own private board. It sleeps when nobody is using it, so the first load can take about a minute.

![Planning board: jobs on the left, two drivers' routes on a map of Singapore, and stop times on the right](docs/plan.png)

| Driver's phone | Results |
| --- | --- |
| <img src="docs/driver.png" width="260" alt="Driver screen with the next stop and its actions"> | <img src="docs/results.png" width="560" alt="Results page with on-time rate, totals by driver and an activity log"> |

Screenshots use the sample day: a real 24-stop list with every name, address and contact detail removed. Only the general area of each stop is kept; time windows, loads and drivers are made up. The street map is OpenFreeMap, which needs no key. Map data © OpenStreetMap contributors, tiles © OpenMapTiles.

## Status: phase 2 in progress

A working build, not a production service. It ships with an anonymised sample day and has no live customers.

- **Built:** route planning by time window, capacity and shift; dispatcher board; driver screen with signature and photo proof; live GPS; street map; optional Google traffic times and address lookup; role-based access; Postgres or file storage.
- **Tested on every push:** route planning rules, access control, and the full dispatcher-to-driver flow in two browsers, on file storage and Postgres. Google's services are simulated.
- **Not yet tested:** real Google keys or physical phones.

**Phase 2**

- [x] Screenshots
- [x] Automated tests on every push
- [x] Free street map by default, Google optional
- [ ] Trial with real Google keys and a physical phone
- [x] Public demo mode, with a private board for every visitor
- [x] [Demo online](https://herox-demo.onrender.com)

**Later:** a native driver app for background tracking, a queue for updates made without signal, and customer tracking links.

HeroX is a working name. This project is not affiliated with HeroX PBC or herox.com.

## Demo

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/ryaniero/herox)

`npm ci`, then `npm run demo`, opens a version anyone can try without a password (on Windows, set `DEMO_MODE=1` in `.env` and run `npm start`). `render.yaml` puts the same demo online.

- Every visitor gets a separate board with the 24-stop day loaded. Boards are held in memory only and deleted after an hour without use.
- The demo has no database, password, Google keys or photo uploads, so there is nothing real behind it to reach.
- Its clock starts at 10:00 on every new board, so the day makes sense whenever someone visits.
- Limits: 200 boards at once and about 1 MB each. Boards also reset when the server restarts or sleeps.

## 1. Try it on your PC

1. Install Node 20.12 or newer.
2. Double-click `start.bat` (or run `npm ci`, copy `.env.example` to `.env`, then `npm start`).
3. Set `DISPATCH_PASSWORD` (10+ characters) in `.env` and start it again.
4. Open http://localhost:3000 and sign in.

No map key is needed. You get a full street map from OpenFreeMap, with estimated travel times.

### Your own jobs

Plan > Import takes a CSV, or rows pasted from a spreadsheet. A plain contact list works: `Title`, `Name`, `Address Line 1`, `Address Line 2`, `Postal Code`. Add `from`, `to`, `load`, `phone` and `notes` columns if you have them. Keep customer lists out of this repo; `.gitignore` blocks spreadsheets.

## 2. Optional: Google Maps

HeroX picks its map in this order:

| Map | When | Adds |
| --- | --- | --- |
| Google Maps | Both Google keys are set | Live traffic, road routes and times, address lookup |
| OpenFreeMap | Default | Street map with no key, bill or usage cap |
| Built-in outline map | Neither can load | Keeps the board usable |

Google's routes and times are only used with Google's own map. OpenFreeMap's public server is free but comes with no uptime guarantee; set `MAP_STYLE_URL` to use your own. Visitors' browsers fetch tiles from it directly, so it sees their IP address and the area they view, but no job or customer details.

To turn on Google:

In Google Cloud, create a project with billing, then:

1. Enable **Maps JavaScript API**, **Routes API** and **Geocoding API**.
2. Create a **browser key**. Restrict it to your website address and `http://localhost:3000/*`, and to the Maps JavaScript API. This key is visible to anyone using the site, so the restriction is what protects it.
3. Create a **server key**. Restrict it to the Routes and Geocoding APIs. It never leaves the server.
4. Create a **map ID** (Map Management, type JavaScript).
5. Put all three in `.env`. Set a budget alert and daily quotas in Google Cloud as well.

Run `npm run check:google` to confirm the server key works with the Routes and Geocoding APIs.

## 3. Put it online for drivers

Phones only share GPS with HTTPS sites, so drivers need a hosted copy.

1. Fork or push this repo to your own GitHub account. `.env` is ignored; never commit it.
2. In Render, choose New > Blueprint and pick the repo. Set the Blueprint path to `render.private.yaml` (plain `render.yaml` is the public demo). It sets the app up in Singapore. Any host that runs one always-on Node process works too; a `Dockerfile` is included.
3. Set `DATABASE_URL` to a Postgres connection string, such as Supabase's session pooler. Without it, most hosts erase your data on every deploy.
4. Add the site's address to the browser key's restriction.
5. In HeroX, open Fleet > Sign-in link and send each driver theirs.

Use a plan that doesn't sleep when idle, and run one instance only.

## How it behaves

- **Tracking:** the driver presses Share location. The position goes out when they move, at most every 5 seconds, while HeroX is on screen. Only the latest position is kept, in memory, for up to an hour.
- **Navigation:** opens Google Maps. Phones pause HeroX while another app is in front, so tracking pauses too and resumes on return. Continuous background tracking needs a native app.
- **Arrival times:** Auto-plan orders stops using straight-line estimates. With Google on, each route then gets its real roads and traffic, and refreshes the route about every 10 minutes while a driver is moving.
- **Access:** dispatchers share one password. A driver's link opens only their own released stops. Replacing the link signs out their old phones.
- **Google coordinates:** cleared after 29 days, because Google limits how long they may be stored. The job record stays.

## Before real customers

- Tell drivers what is tracked and when, and get their agreement. Singapore's PDPA covers customer and driver data.
- Set up database backups.
- With `DATABASE_CA` unset, the database connection is encrypted but the server's certificate isn't checked. Download the CA file from your provider and set its path.

## Tests

```
npm ci
npx playwright install chromium
npm test
```

Set `TEST_DATABASE_URL` to test against Postgres. Use a throwaway database: the tests delete the `herox` schema. `npm run screenshots` regenerates the images above.

## Files

`server.js` sign-in, data, live updates, Google calls. `public/engine.js` scheduling and route planning. `public/app.js` screens. `public/omap.js` street map and choice of map. `public/gmap.js` Google map. `public/host.js` connects the screens to the server. `public/geo.js` built-in map (planning areas: data.gov.sg; rail: cheeaun/sgraildata).
