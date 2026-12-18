# FoodLoop

**Smart food rescue and redistribution platform.** Rescue food. Reduce waste. Redistribute hope.

CSC336 Web Technologies semester project, COMSATS University Islamabad.
Haseeb Jahangir (FA24-BCS-035), Muhammad Abdullah Khan (FA24-BCS-053), Ahmad Khan (FA24-BCS-055).

Restaurants, bakeries and shops in Islamabad list surplus food as a **free donation** (welfare organizations get first pick) or a **rescue deal** (at least 50% off, cash at pickup). Individuals and organizations reserve portions. Volunteers collect for organizations, and both sides confirm the handover with a 6-digit code. Admins verify providers and organizations and watch the impact dashboard.

## Run it

You need **Node.js 20 or newer** (tested on 24). You do **not** need to install PostgreSQL: a real PostgreSQL 18 server is installed through npm (`embedded-postgres`) and stores its data in `apps/api/.pgdata`.

Terminal 1:

```powershell
npm install
npm run db
```

Leave it running. Then, in terminal 2:

```powershell
npm run setup
```

`npm run setup` creates `apps/api/.env`, applies the migrations and loads demo data. Run it again any time to reset the demo.

After setup, stop terminal 1 (Ctrl+C) and start everything with one command:

```powershell
npm run dev
```

- Web app: http://localhost:5173
- API: http://localhost:4000/api/v1

Using your own PostgreSQL instead? Skip `npm run db` and put your connection string in `DATABASE_URL` in `apps/api/.env`.

### Demo accounts

Every account uses the password **`foodloop123`**. In development the login page lists them, and the **Demo** button (bottom right) switches accounts in one click.

| Role | Email |
|---|---|
| Admin | admin@foodloop.test |
| Provider (restaurant) | karachigrill@foodloop.test |
| Provider (bakery with a nightly template) | crust@foodloop.test |
| Provider (supermarket) | freshmart@foodloop.test |
| Provider awaiting approval | pending.hotel@foodloop.test |
| Welfare organizations | rizq@foodloop.test, hope@foodloop.test |
| Organization awaiting approval | pending.ngo@foodloop.test |
| Individuals | ayesha@foodloop.test, hamza@foodloop.test, omar@foodloop.test (2 strikes), zainab@foodloop.test (blocked) |
| Volunteers | volunteer@foodloop.test, maryam@foodloop.test |

### Built-in demo cases

Times are relative to when the demo data was loaded. The **Demo** button can move the server clock forward (+15 min, +1 h, +4 h) and reset the data. Both are disabled in production. The clock offset lives in memory, so restarting the API puts it back to real time.

| Case | Where |
|---|---|
| Priority window and weighted allocation | "Chicken biryani" is a donation still in its organizations-only window, with Hope and Rizq queued. Individuals see when it opens. Skip +1 h: Rizq (same area) is served first, Hope gets the rest. |
| Hold timer | Ayesha holds 2 "Whole-wheat bread loaves" (a rescue deal) and must confirm within 15 minutes. |
| Handover with a code | Ayesha's 2 "Mixed chicken sandwiches" have code **482913**. Log in as Karachi Grill, type it in, then as Ayesha tap "I received it". |
| Expiry | "Daal chawal" expires 12 minutes after loading. |
| Conflicting requests | "Butter croissants" has 2 left. Two people reserving at once: one wins, the other is told why. |
| Volunteer pickup | Hope's "Chicken pulao (large trays)" waits for a volunteer. Ahmad (volunteer@) already has an accepted pickup. |
| The 3 a.m. problem | Crust & Crumb's nightly template has posted tonight's "End-of-day bread" as a draft. Publish it from the provider dashboard. |
| Strikes | Omar has 2 no-shows. Zainab has 3 and is blocked for 7 days; an admin can clear her strikes under Users. |
| Verification and reports | One hotel and one NGO wait for approval; one listing has a "not as described" report. |
| Daily limit | Ayesha has used 2 of her 3 free portions today. |

To reset from the command line instead: `npm run db:seed -w apps/api`.

### The live map and Live Night

The home page is a live map of Islamabad (Leaflet and OpenStreetMap). Open it on two devices or two browser tabs: whatever happens on one shows on the other within a second.

- **Restaurants light up** when they post food, **organizations pulse** when they join a queue, and a **volunteer dot travels** along the route from the restaurant to the shelter.
- The **impact counter** (meals saved, kg kept out of the bin, kg CO₂e avoided, money saved by families) climbs as food is handed over. "How we count" explains every number.
- **Live Night**: open the **Demo** button and press **Play**. It acts out a whole evening in about two minutes, using the real services as the demo accounts: food is posted, organizations queue, the allocation is decided (with its reasons on screen), a volunteer delivers, food expires. Watch it from a second tab or phone.
- **Live popups** in the corner tell other people what just happened ("Karachi Grill posted 40 portions of chicken biryani").

### Other showcase features

| Feature | Where |
|---|---|
| Why this decision | Every allocated reservation has a **Why?** panel that explains, in plain sentences, who was served first and why. See My reservations (Hope) or Manage listing (Karachi Grill). |
| QR handover | The person collecting shows a QR code; the provider taps **Scan** on Manage listing. Typing the 6-digit code still works if there is no camera. |
| Food photos | Providers can add a photo when posting. Listings without one show drawn category art. Photos for the demo food go in `apps/api/prisma/seed-photos/` (see the README there). |
| Personal impact | My reservations, the provider dashboard and Pickups show "You've rescued N meals this month". Providers can download a square impact card to share. |
| Distances | Signed-in users see how far each listing is, and can sort by **Nearest** or use their phone's location. Each listing has a small map. |
| Installable app | In Chrome or Edge on a phone, "Add to Home screen" installs FoodLoop as an app (needs `npm run build` and `npm run preview -w apps/web`, or a deployed copy). |

## On phones and online

- **Phones on the same Wi-Fi:** `npm run dev:phone`, then open the `https://192.168…:5173`
  address it prints (accept the one-time certificate warning). HTTPS lets the camera
  (QR scanning) and location work.
- **Online:** `render.yaml` sets up the site and its database on Render. Step-by-step
  guide: [docs/DEPLOY.md](docs/DEPLOY.md).

## Languages

The **اردو / English** button in the header switches the header, footer, home, log-in and browse
pages to Urdu and lays them out right to left; the choice is remembered. Any text not yet
translated stays in English. The Urdu text in `apps/web/src/locales/ur.js` is a first draft
marked `REVIEW_NEEDED`: have a fluent speaker check it before showing it off.

`/status` shows whether the API, database, live updates and scheduled jobs are working.

## Tests

With the database running (`npm run db` or `npm run dev`):

```powershell
npm test
npm test -w apps/web
```

`npm test` runs the API tests (102): unit tests for the priority window, caps, scoring, allocation, validation, time zones and templates, plus API tests against a real PostgreSQL test database. They include 30 simultaneous requests for 10 portions, organizations-first allocation by score, the daily free-portion limit, deadline rejection, hold expiry, the strike block, the full volunteer handover, drafts that stay private, ghost-listing pauses, role checks, analytics, the live event stream, Live Night, impact maths, allocation reasons and photo uploads. `npm test -w apps/web` runs the front-end tests (36): the map's state, live messages, chart ticks, QR codes, distances and the event connection.

Browser walkthroughs (Playwright, using the Chrome already installed; set `E2E_CHANNEL=msedge` to use Edge):

```powershell
npm run e2e
```

They reset the demo data, then check the home page, browse filters, a full reserve, confirm, code check and "I received it" between two browsers, Live Night started on one page showing on another, and the dark theme.

## Project structure

```
apps/
  api/                Express 5 REST API (plain JavaScript, ES modules)
    prisma/           schema.prisma, migrations (with CHECK constraints), seed.js
    src/
      app.js          middleware + routes;  server.js starts it and the jobs
      middleware/     auth (JWT cookie), role checks, Zod validation, errors
      modules/        auth, listings, allocation (the engine + reservations),
                      tasks, templates, notifications, analytics, admin, demo
                      views.js turns database rows into the JSON the web app uses
      jobs/           runs every 30 s: post template drafts, lapse old drafts,
                      allocate priority windows, release holds, expire listings,
                      mark no-shows and block repeat offenders
      lib/            prisma, clock (server time), audit log, notifications, time zones
    test/             Vitest + Supertest
    scripts/db.js     local PostgreSQL through npm
  web/                React 18 + Vite + Tailwind front end
    src/lib/api.js    the only file that talks to the API
    src/mocks/        in-browser mock of the API (VITE_USE_MOCK=true), for showing the UI without a database
packages/
  shared/             Zod schemas and constants used by both API and web
docs/
  ROADMAP.md          full build plan
  allocation.md       how food is shared out, and why (design justification)
  DECISIONS.md        the product decisions the rules follow
```

## Main design decisions

- **No overbooking:** one conditional `UPDATE … WHERE quantityAvailable >= n` per reservation, plus database CHECK constraints and a partial unique index. See [docs/allocation.md](docs/allocation.md).
- **Fair allocation:** donations go to verified organizations first, scored by distance, fairness, capacity and reliability. After that, first come first served with a per-request cap that lifts near the deadline, and a 3-a-day limit on free food for individuals.
- **Providers never babysit inventory:** nightly templates post drafts the provider only has to publish, "Post again" copies an earlier listing, expiry and hold release are automatic, and ghost listings pause themselves after credible reports.
- **No-shows have consequences:** 3 missed pickups in 30 days block reserving for 7 days.
- **Server time only:** all deadlines are checked against the server clock and stored as UTC. Times are shown in the listing's time zone.
- **Security:** bcrypt (cost 12), JWT in an httpOnly cookie, role checks on every route on the server, Zod validation on every input, rate-limited login, Helmet headers, random upload filenames with type and size limits, and an audit log of every important action.

## Tech stack

React 18, React Router 6, Tailwind CSS 4, lucide-react, Leaflet + OpenStreetMap, vite-plugin-pwa, qrcode + jsQR · Node.js, Express 5, Zod, Server-Sent Events · PostgreSQL 18, Prisma 6 · JWT, bcrypt · node-cron · Vitest, Supertest.
