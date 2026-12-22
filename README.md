# HeroX

Delivery planning, dispatch and live driver tracking for a small fleet in Singapore. One Node server, no build step.

## Status: phase 1

A working build, not a production service. It ships with made-up sample data and has no live customers.

- **Built:** route planning by time window, capacity and shift; dispatcher board; driver screen with signature and photo proof; live GPS; Google map, traffic times and address lookup; role-based access; Postgres or file storage.
- **Tested:** the full dispatcher-to-driver flow in two browsers, on file storage and Postgres, with Google's services simulated.
- **Not yet tested:** real Google keys, physical phones, or a hosted deployment.
- **Next:** automated tests in this repo, a native driver app for background tracking, and customer tracking links.

HeroX is a working name. This project is not affiliated with HeroX PBC or herox.com.

## 1. Try it on your PC

1. Install Node 20.12 or newer.
2. Double-click `start.bat` (or run `npm ci`, copy `.env.example` to `.env`, then `npm start`).
3. Set `DISPATCH_PASSWORD` (10+ characters) in `.env` and start it again.
4. Open http://localhost:3000 and sign in.

It works before you add Google keys: you get the built-in map and estimated times.

## 2. Turn on Google Maps

In Google Cloud, create a project with billing, then:

1. Enable **Maps JavaScript API**, **Routes API** and **Geocoding API**.
2. Create a **browser key**. Restrict it to your website address and `http://localhost:3000/*`, and to the Maps JavaScript API. This key is visible to anyone using the site, so the restriction is what protects it.
3. Create a **server key**. Restrict it to the Routes and Geocoding APIs. It never leaves the server.
4. Create a **map ID** (Map Management, type JavaScript).
5. Put all three in `.env`. Set a budget alert and daily quotas in Google Cloud as well.

## 3. Put it online for drivers

Phones only share GPS with HTTPS sites, so drivers need a hosted copy.

1. Fork or push this repo to your own GitHub account. `.env` is ignored; never commit it.
2. In Render, choose New > Blueprint and pick the repo. `render.yaml` sets it up in Singapore. Any host that runs one always-on Node process works too; a `Dockerfile` is included.
3. Set `DATABASE_URL` to a Postgres connection string, such as Supabase's session pooler. Without it, most hosts erase your data on every deploy.
4. Add the site's address to the browser key's restriction.
5. In HeroX, open Fleet > Sign-in link and send each driver theirs.

Use a plan that doesn't sleep when idle, and run one instance only.

## How it behaves

- **Tracking:** the driver presses Share location. The position goes out when they move, at most every 5 seconds, while HeroX is on screen. Only the latest position is kept, in memory, for up to an hour.
- **Navigation:** opens Google Maps. Phones pause HeroX while another app is in front, so tracking pauses too and resumes on return. Continuous background tracking needs a native app.
- **Arrival times:** Auto-plan orders stops using straight-line estimates. Google then gives each route its real roads and traffic, and refreshes the route about every 10 minutes while a driver is moving.
- **Access:** dispatchers share one password. A driver's link opens only their own released stops. Replacing the link signs out their old phones.
- **Google coordinates:** cleared after 29 days, because Google limits how long they may be stored. The job record stays.

## Before real customers

- Tell drivers what is tracked and when, and get their agreement. Singapore's PDPA covers customer and driver data.
- Set up database backups.
- With `DATABASE_CA` unset, the database connection is encrypted but the server's certificate isn't checked. Download the CA file from your provider and set its path.

## Files

`server.js` sign-in, data, live updates, Google calls. `public/engine.js` scheduling and route planning. `public/app.js` screens. `public/gmap.js` Google map. `public/host.js` connects the screens to the server. `public/geo.js` built-in map (planning areas: data.gov.sg; rail: cheeaun/sgraildata).
