# FoodLoop Showcase Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make FoodLoop's hidden engine visible: a live Leaflet map of Islamabad, a real impact counter, explained allocation decisions and a one-button Live Night, plus photos, popups, QR handover, an installable app, personal impact, fixes and polish, all running on localhost.

**Architecture:**
- **Events.** Service functions publish events to an in-process bus *after* their transaction commits. A public Server-Sent Events stream (`GET /api/v1/live`) fans them out to every open browser.
- **Map state.** The web app loads a map snapshot (`GET /api/v1/map`) and applies live events through a pure reducer, so every device shows the same city.
- **Shared logic.** Formulas (geo, impact, reasons) live in `packages/shared` and are used by both the API and the web app.

**Tech Stack:**
- Existing: Express 4, Prisma 6, PostgreSQL (embedded-postgres), React 18, Vite 6, Tailwind 4, Vitest, Supertest.
- New: `leaflet`, `qrcode`, `jsqr`, `vite-plugin-pwa`.

**Spec:** `docs/superpowers/specs/2026-12-15-showcase-upgrade-design.md` (read §5 for each feature's detail).

## Global Constraints

- **Local first.** Deployment (§5.16) is deferred. Everything runs and is tested on `localhost` in development mode.
- **No invented numbers.** Every impact figure comes from the database through the formulas in `packages/shared/src/impact.js`.
- **No individuals in public data.** Public live data (`/live`, `/map`, `/impact`) never contains an individual recipient's or volunteer's name. Individuals appear as "A neighbour", volunteers as "A volunteer".
- **Reduced motion.** Every animation is disabled under `@media (prefers-reduced-motion: reduce)`.
- **Existing tests.** The existing 52 API tests keep passing after every task.
- **Demo controls.** These stay behind `config.demoMode`, which is true when not production, or when `DEMO_MODE=true`.
- **Time.** All times use the server clock: `now()` from `apps/api/src/lib/clock.js`, and `serverNow()` on the web.
- **Map tiles.** OSM standard tiles, `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`, with the attribution "© OpenStreetMap contributors" visible.
- **Branch.** Work on the `feature/showcase-upgrade` branch and commit after each task.
- **Commands.**
  - API tests: `npm test` from the repo root, with the database running (`npm run db`).
  - Web unit tests: `npm test -w apps/web`, added in Task 3.
  - Build: `npm run build`.

## Calls this plan makes within the spec

- **Meals by unit.** Meals are counted by unit (`KG_PER_UNIT`, then 1 meal = 0.4 kg), not by category; this is simpler to explain in the viva. The spec leaves the factors to the builder.
- **Photo size.** The existing 2 MB photo limit stays, instead of the spec's 3 MB.
- **Photo storage.** Photos stay on disk in `uploads/` for now. Moving them into PostgreSQL belongs to the deferred deployment work (§5.16).

## Review Focus

1. **The API restarts mid-demo.** `node --watch` restarts it on every save; Render can restart it later. The map must reconnect and re-fetch its snapshot instead of freezing on stale pins. Pinned in Task 3 (`live.test.js`: reconnect triggers `onReconnect`).
2. **A provider or organization with no coordinates or no known area.** It falls back to the area centre; with no area at all it gets no pin, and the map must not crash. Pinned in Task 2 (`pointFor` returns null).
3. **A rejected action** (over-reserving, a wrong code). It must publish no event, or the map shows food moving that never moved. Pinned in Task 3 (rolled-back reserve publishes nothing).
4. **Clock jumps** (demo skip, Live Night). Volunteer progress must clamp to between 0 and 1, never fly past the destination. Pinned in Task 2 (`progressBetween` clamps).
5. **An event burst during Live Night.** Toasts are throttled to one every 3 seconds and the rest are dropped. Pinned in Task 11 (`createThrottle`).

---

### Task 1: Fresh demo on start, and a demo-mode switch (#13)

**Files:**
- Modify: `apps/api/src/config.js`
- Modify: `apps/api/src/modules/demo/demo.routes.js`
- Modify: `apps/api/src/server.js`
- Create: `apps/api/src/lib/demoFresh.js`
- Test: `apps/api/test/demo-fresh.test.js`

**Interfaces:**
- Produces: `config.demoMode: boolean`.
- Produces: `ensureFreshDemo(db = prisma): Promise<boolean>`. It returns true when it reseeded.

- [ ] **Step 1:** Create the branch: `git switch -c feature/showcase-upgrade`.
- [ ] **Step 2: Write failing tests** in `demo-fresh.test.js`.
  - `reseeds when no active listing has a future deadline`: after `resetDb()`, `await ensureFreshDemo()` is `true`, and `prisma.foodListing.count({ where: { status: 'ACTIVE', deadline: { gt: now() } } })` is greater than 0.
  - `leaves data alone when a live listing exists`: make a provider and `makeListing(p, { deadlineMinutes: 60 })`; `ensureFreshDemo()` is `false` and the listing count is unchanged.
- [ ] **Step 3:** Run `npm test -- demo-fresh`. Expected: FAIL, module not found.
- [ ] **Step 4: Implement.**
  - `config.demoMode = !isProduction || process.env.DEMO_MODE === 'true'`.
  - The demo router guard uses `!config.demoMode`.
  - `ensureFreshDemo` counts active future listings and calls `seed(db)` from `prisma/seed.js` when there are none.
  - In `server.js`: when `config.demoMode && !config.isTest`, run `await ensureFreshDemo()` before `startJobs()`, and log `Demo data was stale, reloaded it.` when it returns true.
- [ ] **Step 5:** Run `npm test`. Expected: all pass.
- [ ] **Step 6:** Commit: `feat(api): reload stale demo data on start`.

### Task 2: Coordinates and shared geo helpers (§5.1)

**Files:**
- Create: `packages/shared/src/geo.js`
- Modify: `packages/shared/package.json`: add `"exports": { ".": …, "./geo": "./src/geo.js", "./impact": "./src/impact.js", "./reasons": "./src/reasons.js" }`. The last two are filled in by Tasks 6 and 8.
- Modify: `apps/api/prisma/schema.prisma`, plus a new migration `add_coordinates`: `lat Float?` and `lng Float?` on `FoodProvider`, `Organization` and `Volunteer`.
- Modify: `packages/shared/src/schemas.js`: `registerSchema` gets optional `lat` and `lng`, and so does the schema `PATCH /me/volunteer` validates with.
- Modify: `apps/api/src/modules/auth/auth.routes.js`: save them.
- Modify: `apps/api/src/modules/tasks/task.routes.js` (`PATCH /me/volunteer`): save them.
- Modify: `apps/api/prisma/seed.js`: give every provider, organization and volunteer a point.
- Modify: `apps/web/src/pages/Register.jsx`: location picker (built in Task 5; until then, the area centre is sent).
- Test: `apps/api/test/geo.test.js`, plus a case in `api.test.js`.

**Interfaces:**
- Produces, all from `@foodloop/shared/geo`:
  - `AREA_CENTERS: Record<string, {lat:number, lng:number}>`, keyed exactly by the 9 `AREAS`.
  - `ISLAMABAD_BOUNDS = { south: 33.45, west: 72.8, north: 33.9, east: 73.3 }`.
  - `pointFor({lat, lng, area}): {lat, lng, exact:boolean} | null`.
  - `distanceKm(a, b): number` (haversine).
  - `arcPoints(from, to, steps = 32): Array<[lat, lng]>`. A quadratic curve bowed 15% of the distance to the left of the travel direction.
  - `progressBetween(startMs, durationMs, nowMs): number`, clamped to between 0 and 1.
  - `travelMinutes(from, to, kmh = 20): number`.

- [ ] **Step 1: Write failing tests** in `geo.test.js`.
  - `pointFor` returns `{ exact: true }` for a profile with `lat`/`lng`.
  - It returns `AREA_CENTERS['G-9']` with `exact: false` for `{ area: 'G-9' }`.
  - It returns `null` for `{ area: 'Mars' }`.
  - `distanceKm(G-9 centre, F-7 centre)` is between 3 and 6.
  - `arcPoints(a, b, 10)` has length 11, starts at `a` and ends at `b`.
  - `progressBetween(0, 1000, 5000) === 1` and `progressBetween(0, 1000, -5) === 0`.
  - Every `AREAS` entry has a centre inside `ISLAMABAD_BOUNDS`.
- [ ] **Step 2:** Run `npm test -- geo`. Expected: FAIL.
- [ ] **Step 3: Implement `geo.js`.** Starting centres; refine by eye on the map in Task 5:

  | Area | lat | lng |
  |---|---|---|
  | G-9 | 33.6880 | 73.0290 |
  | G-11 | 33.6690 | 72.9990 |
  | F-6 | 33.7290 | 73.0750 |
  | F-7 | 33.7200 | 73.0560 |
  | F-10 | 33.6950 | 73.0130 |
  | I-8 | 33.6680 | 73.0750 |
  | Blue Area | 33.7100 | 73.0600 |
  | E-11 | 33.6980 | 72.9750 |
  | DHA Phase 2 | 33.5300 | 73.1600 |

- [ ] **Step 4: Migration and validation.**
  - Run `npx prisma migrate dev --name add_coordinates -w apps/api`.
  - Schema: `lat: z.coerce.number().min(33.45).max(33.9).optional().nullable()`. `lng` is the same with 72.8 to 73.3.
  - Add an API test `register stores a pin inside Islamabad and rejects one outside`: a `lat` of 40 returns 422 with `details.lat`.
- [ ] **Step 5: Seed.** Add points within about 600 m of each business's sector centre. They are generic points, not real addresses.
- [ ] **Step 6:** Run `npm test`. Expected: all pass.
- [ ] **Step 7:** Commit: `feat: coordinates for providers, organizations and volunteers`.

### Task 3: Live events: bus, stream, web hook (#4)

**Files:**
- Create: `apps/api/src/lib/events.js`
- Create: `apps/api/src/modules/live/live.routes.js`
- Create: `apps/api/src/modules/live/payloads.js`
- Modify: `apps/api/src/app.js` (mount `liveRouter`).
- Modify (publish after commit):
  - `listing.service.js`: `createListing`, `publishListing`, `updateListing`, `removeListing`
  - `reservation.service.js`: `requestPortions`, `allocateQueue`, `confirmPickup`, `cancelReservation`, `expireHold`, `verifyCollectionCode`, `confirmReceived`
  - `jobs/index.js`: `expireListings`
  - `task.routes.js`: accept and status
- Create: `apps/web/src/lib/live.js`
- Modify: `apps/web/src/lib/hooks.js`: add a `useApi` option `liveTypes`.
- Modify: `apps/web/package.json`: add `@foodloop/shared` (workspace), `vitest` (dev), and the script `"test": "vitest run"`.
- Test: `apps/api/test/live.test.js`, `apps/web/src/lib/live.test.js`

**Interfaces:**
- Produces, from `events.js`:
  - `publish(type: string, data: object): void`. It stamps `{ id: <incrementing int>, type, at: now().toISOString(), data }`.
  - `subscribe(fn: (event) => void): () => void`.
- Event types and their `data`, all public-safe:
  - `listing.posted`, `listing.updated`, `listing.expired`: `{ listing: { id, title, category, unit, mode, quantityAvailable, deadline, imageUrl, provider: { id, name, initials, area, lat, lng } } }`
  - `queue.joined`: `{ listingId, organization: { id, name, area, lat, lng }, quantity }`
  - `allocation.decided`: `{ listingId, results: [{ organization: {...}, requested, granted, reasons: string[] }] }`
  - `reservation.made`: `{ listingId, who: 'A neighbour' | orgName, quantity }`
  - `task.accepted`, `task.picked_up`, `task.delivered`: `{ task: { id, status, from:{lat,lng}, to:{lat,lng}, acceptedAt, pickedUpAt, deliveredAt } }`
  - `handover.confirmed`: `{ listingId, quantity, who }`
  - `impact.changed`: `{}`
  - `livenight.step`: `{ index, total, label }` (Task 9)
- Produces, from `payloads.js`: `publicListing(listing)`, `publicOrg(org)`, `actorLabel(user)` (an organization's name, else 'A neighbour'), `publicTask(task)`.
- Produces, on the web, from `live.js`:
  - `subscribeLive(handler, types?: string[]): () => void`, a plain function the tests target
  - `useLive(handler, types?: string[])`, a thin React wrapper around `subscribeLive`
  - `useLiveStatus(): 'connecting' | 'open' | 'down'`
  - `onReconnect(fn): () => void`

  One shared, reference-counted `EventSource('/api/v1/live')`. `onReconnect` fires when it opens again after an error.

- [ ] **Step 1: Write failing API tests** in `live.test.js`, collecting events with `subscribe`.
  - `posting a listing publishes listing.posted with provider coordinates`.
  - `an individual's reservation is published as "A neighbour" and never contains their name or email`: `JSON.stringify(events)` does not contain `recipient.name`.
  - `a rejected reservation publishes nothing`: reserving more than is available returns 409, and no events were captured.
  - `confirmReceived publishes handover.confirmed then impact.changed`.
  - `GET /live streams text/event-stream`: start `app.listen(0)`, `fetch` it, assert the header is `text/event-stream` and the first chunk contains `: connected`, then abort.
- [ ] **Step 2:** Run `npm test -- live`. Expected: FAIL.
- [ ] **Step 3: Implement the bus and the route.**
  - The route sends the headers `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive` and `X-Accel-Buffering: no`.
  - It writes `: connected\n\n`, then each event as `id: <id>\nevent: <type>\ndata: <json>\n\n`.
  - It sends a heartbeat `: ping` every 25 s.
  - It unsubscribes on `req.on('close')`.
- [ ] **Step 4: Publish from the services.** Each call goes *after* the `$transaction` resolves and uses the committed rows. Never publish inside a transaction callback.
- [ ] **Step 5:** Run `npm test`. Expected: all pass, including the existing 52.
- [ ] **Step 6: Web hook, with failing tests first** in `live.test.js`, using a fake `EventSource` on `globalThis`:
  - a `subscribeLive` handler receives only the requested types
  - two subscribers share one connection
  - after `onerror` then `onopen`, the `onReconnect` callbacks run once
- [ ] **Step 7:** Implement `live.js`, and in `useApi` reload silently when an event in `liveTypes` arrives. Run `npm test -w apps/web`. Expected: PASS.
- [ ] **Step 8:** Commit: `feat: live event stream`.

### Task 4: Map snapshot API

**Files:**
- Create: `apps/api/src/modules/live/map.service.js`
- Modify: `live.routes.js`: add `GET /map`.
- Test: `apps/api/test/live.test.js`

**Interfaces:**
- Consumes: `pointFor` (Task 2); `publicListing`, `publicOrg`, `publicTask` (Task 3).
- Produces: `GET /api/v1/map`. It returns:
  - `providers`: `[{ id, name, initials, area, lat, lng, exact, listings: [publicListing…] }]`, only providers with a pin. `listings` holds the provider's ACTIVE listings.
  - `organizations`: `[{ id, name, area, lat, lng, queued: number }]`
  - `tasks`: `[publicTask…]` with status ACCEPTED or PICKED_UP
  - `now`: ISO string
- Produces: `initials(name): string`. The first letters of the first two words, upper case, e.g. "Karachi Grill" gives "KG".

- [ ] **Step 1: Write failing tests.**
  - `map lists providers with active food and their coordinates`.
  - `a provider with an unknown area and no coordinates is left out`.
  - `map contains no individual names`.
  - `initials('Crust & Crumb Bakery') === 'CC'`.
- [ ] **Step 2:** Run, expect FAIL. Implement. Run `npm test`, expect PASS.
- [ ] **Step 3:** Commit: `feat(api): map snapshot`.

### Task 5: Live map (#1)

**Files:**
- Modify: `apps/web/package.json`: add `leaflet`.
- Create:
  - `apps/web/src/components/map/LiveMap.jsx`
  - `apps/web/src/components/map/markers.js`
  - `apps/web/src/components/map/mapState.js`
  - `apps/web/src/components/map/mapState.test.js`
  - `apps/web/src/components/map/SectorGrid.jsx`
  - `apps/web/src/components/map/LocationPicker.jsx`
  - `apps/web/src/pages/MapPage.jsx`
- Modify: `apps/web/src/app/router.jsx` (`/map`), `Layout.jsx` (a "Live map" nav link), `index.css` (marker animations and reduced motion), and `Register.jsx` (`LocationPicker`).

**Interfaces:**
- Consumes: `GET /map`, `useLive`, `onReconnect` and `@foodloop/shared/geo`.
- Produces, from `mapState.js`:
  - `initialMapState(snapshot)`
  - `mapReducer(state, event)`, pure. The state shape is `{ providers: Map, organizations: Map, tasks: Map, flashes: [{ kind: 'provider' | 'org', id, until }] }`.
  - `volunteerPosition(task, nowMs): {lat, lng} | null`
- Produces: `<LiveMap height="..." interactive={bool} onSelect? />` and `<LocationPicker area value onChange />`.

- [ ] **Step 1: Write failing reducer tests.**
  - `listing.posted` adds or updates the provider and pushes a provider flash lasting 4 s.
  - `listing.updated` with 0 left marks the provider `dim`.
  - `queue.joined` pushes an organization flash.
  - `task.picked_up` stores the task.
  - `task.delivered` removes the task after the dot arrives (keeps it with `status: 'DELIVERED'`; the component drops it 2 s later).
  - `volunteerPosition` is at `from` when the task was just picked up, and at `to` once `travelMinutes` has passed.
  - An unknown event type returns the same state object.
- [ ] **Step 2:** Run `npm test -w apps/web`. Expected: FAIL. Implement. Expected: PASS.
- [ ] **Step 3: Build `LiveMap`** with plain Leaflet inside a `useEffect`.
  - Centred on `[33.69, 73.04]`, zoom 12, bounded to `ISLAMABAD_BOUNDS`.
  - OSM tiles with the attribution. The tile layer is toned with CSS (`filter: saturate(.6) brightness(1.05)`) on `.leaflet-tile-pane`.
  - Markers are `L.divIcon`s built in `markers.js`:
    - **Provider**: an initials badge. The `is-lit` class makes a glow and ripple; `is-dim` greys it.
    - **Organization**: a heart or home badge. The `is-pulse` class makes a ring pulse.
    - **Volunteer**: a dot, moved with `requestAnimationFrame` along `arcPoints`, with a dashed arc line.
  - Clicking a provider opens a popup listing its food, each linking to `/listings/:id`.
  - A legend reads "Live · volunteer positions are estimated".
  - A connection badge comes from `useLiveStatus`.
- [ ] **Step 4: Fallback.** After 4 `tileerror`s, or none loaded within 6 s, show `SectorGrid` under the markers. It draws the 9 sectors as labelled rounded squares from `AREA_CENTERS`.
- [ ] **Step 5: Reconnect.** `onReconnect` re-fetches `/map` and calls `initialMapState`.
- [ ] **Step 6: Verify in the browser** (preview server `web`), with `/map` in two tabs.
  - As Karachi Grill, post a listing in tab A. Tab B's pin lights up within 2 s.
  - Block tile requests with `javascript_tool` (set `L.TileLayer.prototype.getTileUrl = () => 'http://127.0.0.1:9/x'`, then reload). The sector grid appears.
- [ ] **Step 7:** Commit: `feat(web): live map`.

### Task 6: Impact counter (#2)

**Files:**
- Create: `packages/shared/src/impact.js`
- Create: `apps/api/src/modules/analytics/impact.service.js`
- Modify: `analytics.routes.js` (`GET /impact`)
- Modify: `reservation.service.js` (`impact.changed` after collected; already published in Task 3, verify).
- Create:
  - `apps/web/src/components/ImpactCounter.jsx`
  - `apps/web/src/lib/useCountUp.js`
  - `apps/web/src/pages/HowWeCount.jsx`
- Modify: `router.jsx` (`/impact/how`).
- Test: `apps/api/test/impact.test.js`

**Interfaces:**
- Produces, from `@foodloop/shared/impact`:
  - `KG_PER_UNIT = { portions: 0.4, items: 0.15, boxes: 2, kg: 1 }`. An unknown unit counts as 0.4.
  - `KG_PER_MEAL = 0.4`
  - `CO2E_PER_KG = 2.5`
  - `impactOf(rows: [{ unit, quantity, mode, price, originalPrice }]): { meals, kg, co2eKg, rupeesSaved }`. `meals` is rounded down, `kg` and `co2eKg` are rounded to 1 decimal, and `rupeesSaved` is the sum of `(originalPrice - price) * quantity` for `RESCUE_DEAL` rows.
- Produces: `eveningStart(now: Date): Date`. That is 16:00 Asia/Karachi of today, or yesterday if `now` is before 16:00.
- Produces: `GET /impact` → `{ tonight: Impact, allTime: Impact, since: ISO }`, built from COLLECTED reservations by `collectedAt`.

- [ ] **Step 1: Write failing tests.**
  - `impactOf([{unit:'portions',quantity:10,mode:'DONATION'}])` gives `{ meals: 10, kg: 4, co2eKg: 10, rupeesSaved: 0 }`.
  - A rescue deal of 2 items at 60, normally 150, gives `rupeesSaved: 180`.
  - `eveningStart` at 15:00 PKT is the previous day at 16:00 PKT; at 20:00 PKT it is the same day at 16:00.
  - `GET /impact` counts a reservation collected tonight in both `tonight` and `allTime`, and one collected yesterday only in `allTime`.
- [ ] **Step 2:** Run, expect FAIL. Implement. Run `npm test`, expect PASS.
- [ ] **Step 3: Web.**
  - `useCountUp(target, ms = 1200)` eases from the previous value to the new one, and returns the target immediately under reduced motion.
  - `ImpactCounter` shows four figures for tonight: meals saved, kg kept out of the bin, kg CO₂e avoided and Rs saved by families. Under them goes one small all-time line, and a link "How we count" to `/impact/how`.
  - It re-fetches on `impact.changed`.
  - `HowWeCount` lists the formulas and the factors from the shared module (render the constants, never retype them). It names the CO₂e factor's source; the implementer records the published source used for 2.5 kg CO₂e per kg of food waste.
- [ ] **Step 4: Verify in the browser.** Confirm a handover as Ayesha (code 482913 flow from the README). Tonight's meals rise without a reload.
- [ ] **Step 5:** Commit: `feat: impact counter`.

### Task 7: Landing hero (#3)

**Files:**
- Modify: `apps/web/src/pages/Landing.jsx`

- [ ] **Step 1: Desktop (≥1024 px).**
  - `LiveMap` fills the first screen (`h-[calc(100vh-64px)]`, non-interactive scroll-wheel zoom).
  - `ImpactCounter` sits in a card over the bottom-left.
  - The headline is at about 60% of its current size, with the existing two buttons in a card at the top-left.
  - The existing "Closing soonest" and "How it works" sections move below.
- [ ] **Step 2: Phones.** The map is `h-[60vh]`; the counter and the headline stack below it.
- [ ] **Step 3: Verify** with screenshots at desktop and at mobile (375×812). No horizontal scroll: `document.documentElement.scrollWidth <= innerWidth`.
- [ ] **Step 4:** Commit: `feat(web): live map hero`.

### Task 8: "Why this decision" (#6)

**Files:**
- Modify: `schema.prisma`, plus a migration `reservation_score_parts`: `scoreParts Json?` on `Reservation`.
- Modify: `reservation.service.js` (`allocateQueue`): store `parts` and `strikes` with the score, and publish `allocation.decided` with reasons.
- Create: `packages/shared/src/reasons.js`
- Modify: `apps/api/src/modules/views.js` (`reservationView`): add `reasons: string[] | null`.
- Create: `apps/web/src/components/WhyPanel.jsx`. Use it in `ManageListing.jsx` (each organization's reservation), `MyReservations.jsx` (the organization's own) and the map popup for `allocation.decided` (a toast-like card over the map for 6 s).
- Test: `apps/api/test/reasons.test.js`, and a case in `api.test.js`.

**Interfaces:**
- Produces: `explainAllocation({ name, parts: {reach, fairness, capacityFit, reliability}, strikes, requested, granted, rank }): string[]`.
  - The first sentence is the outcome:
    - `"Rizq Food Bank was served first and got all 24 portions it asked for."`
    - `"Hope Foundation was served second and got 16 of 30."`
    - `"… got none: the food ran out before its turn."`
  - Then one sentence per factor:
    - reach 1: `"Same sector as the pickup."`; otherwise `"A different sector from the pickup."`
    - fairness ≥ 0.7: `"Has received little food this week."`; ≤ 0.3: `"Has already received a lot this week."`
    - reliability 1: `"No missed pickups."`; otherwise `"${strikes} missed pickup(s) recently."`
    - capacityFit < 1: `"Can carry less than it asked for."`
- Stored `scoreParts` is `{ ...parts, strikes, requested, rank }`.

- [ ] **Step 1: Write failing tests.**
  - The unit cases above, with exact strings.
  - API case `after the priority window closes, each organization's reservation has reasons`: queue 2 organizations on a donation, `advanceClock` past `fairShareEndsAt`, `runAllJobs()`, then `GET /me/reservations` as each. `reasons[0]` mentions "served first" for the higher score.
- [ ] **Step 2:** Run, expect FAIL. Implement, with the migration via `prisma migrate dev`. Run `npm test`, expect PASS.
- [ ] **Step 3:** Web `WhyPanel`: a collapsible "Why?" under the reservation, a list of sentences. Verify on Hope's and Rizq's reservations after Demo → +1 h.
- [ ] **Step 4:** Commit: `feat: explain allocation decisions`.

### Task 9: Live Night (#5)

**Files:**
- Modify: `apps/api/prisma/seed.js`: `seed(prisma, { tonight = true } = {})`. With `tonight: false`, skip the "Live listings" and draft sections. Keep people, the schedule template, history, strikes and the open report.
- Create: `apps/api/src/modules/demo/liveNight.js`
- Modify: `demo.routes.js`: add `POST /demo/live-night/start`, `POST /demo/live-night/stop` and `GET /demo/live-night`.
- Modify: `apps/web/src/components/DemoPanel.jsx`: Play and Stop buttons, plus progress.
- Create: `apps/web/src/components/map/LiveNightBanner.jsx`: shows the current `livenight.step` label over the map.
- Test: `apps/api/test/live-night.test.js`

**Interfaces:**
- Produces:
  - `startLiveNight({ speed = 1 } = {}): Promise<void>`. It resolves when started; the script runs in the background. `speed` divides every wait, so tests use 1000.
  - `stopLiveNight(): void`
  - `liveNightStatus(): { running, index, total, label }`
- Start while running throws `conflict('LIVE_NIGHT_RUNNING', 'Live Night is already playing.')`.
- Each beat publishes `livenight.step`.

**Script.** The beats call the existing service functions as the seeded users. Never write rows directly.

| Time | Beat |
|---|---|
| 0 s | `seed(prisma, { tonight: false })`, then Karachi Grill posts "Chicken biryani", 40 portions, DONATION, deadline +3 h |
| 6 s | Crust & Crumb posts "Butter croissants", 6 items, RESCUE_DEAL Rs 80 (normally 200), deadline +2 h |
| 10 s | Karachi Grill posts "Daal chawal", 30 portions, DONATION, deadline +20 min |
| 16 s | Rizq requests 24 biryani (queued) |
| 20 s | Hope requests 30 biryani (queued) |
| 26 s | `advanceClock` to just past the biryani's `fairShareEndsAt`, then `runAllJobs()` (allocation decided) |
| 34 s | Rizq confirms pickup (no volunteer); Hope confirms with a volunteer |
| 40 s | Ahmad (volunteer@) accepts Hope's task |
| 46 s | Ayesha reserves 2 croissants and confirms |
| 52 s | Karachi Grill verifies Hope's code (`task.picked_up`) |
| 58 s | Crust & Crumb verifies Ayesha's code |
| 62 s | Ayesha taps "I received it" (handover and impact) |
| 70 s | Ahmad marks delivered; Hope taps "I received it" |
| 78 s | Karachi Grill verifies Rizq's code; Rizq taps received |
| 84 s | `advanceClock(25)` and `runAllJobs()` (Daal chawal expires) |
| 90 s | Done: `livenight.step` "That's one night in Islamabad." |

- [ ] **Step 1: Write failing tests**, using `speed: 1000` and awaiting completion by polling `liveNightStatus().running === false`.
  - The run ends with the biryani split between Rizq and Hope (`scoreParts` stored).
  - Hope's task is DELIVERED.
  - "Daal chawal" is EXPIRED.
  - `GET /impact` reports `tonight.meals > 0`.
  - A second start while running returns 409.
  - `stop` ends the run before the last beat.
  - `seed({ tonight: false })` leaves no ACTIVE listings.
- [ ] **Step 2:** Run, expect FAIL. Implement. Run `npm test`, expect PASS.
- [ ] **Step 3: Verify in the browser.** Open `/` in two tabs and press Play in one. Both maps show posts lighting up, the organizations pulsing, the why card, the volunteer dot travelling, the counter climbing and the Daal pin dimming. Take a screenshot at about 70 s.
- [ ] **Step 4:** Commit: `feat: Live Night demo`.

### Task 10: Food photos (#7)

**Files:**
- Modify: `apps/web/src/pages/provider/ListingForm.jsx`: a photo picker. After create or save, POST `multipart/form-data` to the existing `POST /listings/:id/image` (field `image`, JPEG/PNG/WebP, 2 MB). Show a preview and the server's error message.
- Modify: `apps/web/src/lib/api.js`: `api.uploadListingImage(id, file)` using `FormData`, without a JSON content type.
- Create: `apps/web/src/components/CategoryArt.jsx`: one inline SVG illustration per entry in `CATEGORIES` (7), in the FoodLoop palette.
- Modify: `ListingRow.jsx` (a 72 px square photo or art on the left), `ListingDetail.jsx` (a hero image) and the map popup.
- Modify: `apps/api/prisma/seed.js`: if `prisma/seed-photos/<slug>.(jpg|png|webp)` exists for a seeded title (slug = lowercase title with dashes), copy it into `uploads/` and set `imageUrl`. Add `prisma/seed-photos/README.md` saying the team puts its own photos here.
- Test: `apps/api/test/api.test.js`. Add `image upload rejects a text file with BAD_IMAGE` if not already covered.

- [ ] **Step 1:** Write the failing upload-rejection test (skip if one exists). Run it, then implement the web parts.
- [ ] **Step 2: Verify in the browser.** As Karachi Grill, create a listing with a photo. It shows on `/browse`, on the listing page and in the map popup. A listing without a photo shows its category art.
- [ ] **Step 3:** Commit: `feat: food photos`.

### Task 11: Live popups (#8)

**Files:**
- Create: `apps/web/src/lib/liveMessages.js`, `apps/web/src/lib/liveMessages.test.js`, `apps/web/src/components/LiveToasts.jsx`
- Modify: `Layout.jsx` (mount `LiveToasts`), `Toast.jsx` (if it needs a "live" tone).

**Interfaces:**
- `messageFor(event): string | null`:
  - `listing.posted`: `"Karachi Grill just posted 40 portions of Chicken biryani."`
  - `reservation.made`: `"A neighbour just reserved 2 items of Butter croissants."`
  - `allocation.decided`: `"Chicken biryani was shared between 2 organizations."`
  - `task.picked_up`: `"A volunteer is on the way with Hope Foundation's food."`
  - `handover.confirmed`: `"24 portions reached Rizq Food Bank."`
  - anything else: null
- `createThrottle(ms): (fn) => boolean`. It runs `fn` and returns true at most once per `ms`, and drops the rest.

- [ ] **Step 1: Write failing tests.** The exact strings above, using the payloads from Task 3. The throttle allows the 1st call, drops a 2nd at +1 s, and allows a 3rd at +3.1 s (fake timers).
- [ ] **Step 2:** Run, expect FAIL. Implement. Expected: PASS.
- [ ] **Step 3:** Don't show a toast for the user's own action (match `event.data.listingId` and actor against the last action in `api.js`, or skip toasts for 2 s after any mutation). Verify with two tabs.
- [ ] **Step 4:** Commit: `feat(web): live popups`.

### Task 12: Fixes #14–#18

**Files:**
- Modify: `apps/api/prisma/seed.js` (history)
- Modify: `apps/web/src/components/charts.jsx`
- Modify: `apps/web/src/components/DemoPanel.jsx`
- Modify: `apps/web/src/components/Layout.jsx`
- Modify: `apps/web/src/components/ListingRow.jsx`
- Create: `apps/web/src/components/charts.test.js`
- Test: `apps/api/test/seed.test.js`

**Interfaces:**
- `niceTicks(max, count = 4): number[]`, exported from `charts.jsx`. It starts at 0 with even round steps (1, 2, 2.5 or 5 × 10ⁿ). For example `niceTicks(296)` is `[0, 100, 200, 300]`.

- [ ] **Step 1: Write failing tests.**
  - `seed history has a rescue rate between 0.85 and 0.95`: run `seed(prisma)` on the test DB, then `platformStats().totals.rescueRate`.
  - `niceTicks(296)` is `[0,100,200,300]`; `niceTicks(8)` is `[0,2,4,6,8]`.
- [ ] **Step 2:** Run, expect FAIL. Implement:
  - **#14:** tune the history's collected and expired split.
  - **#15:** the y-axis uses `niceTicks`.
  - **#16:** today's bar is drawn at 50% opacity, labelled "today so far", and the table view says the same.
  - **#17:** the Demo button is smaller (icon plus "Demo"), and `Layout`'s main gets `pb-20` while demo controls show.
  - **#18:** in `ListingRow`, the provider name `truncate` and the area `whitespace-nowrap shrink-0`.
- [ ] **Step 3:** Run `npm test` and `npm test -w apps/web`, expect PASS. Take a mobile screenshot of `/browse` (375 px): "F-7" stays on the provider line, and the Demo button covers no text.
- [ ] **Step 4:** Commit: `fix: demo history, chart axis, today's bar, mobile layout`.

### Task 13: QR handover (#9)

**Files:**
- Modify: `apps/web/package.json`: add `qrcode` and `jsqr`.
- Create: `apps/web/src/components/QrCode.jsx`, `apps/web/src/components/QrScanner.jsx`
- Modify: `MyReservations.jsx` (show `QrCode` beside the 6-digit code) and `ManageListing.jsx` (a Scan button beside the code input).

**Interfaces:**
- `<QrCode value: string size=176 />` renders to a canvas with `qrcode`'s `toCanvas`.
- `<QrScanner onCode={(code: string) => void} onClose />` uses `getUserMedia({ video: { facingMode: 'environment' } })`, draws frames to a canvas and runs `jsQR` about 8 times a second. It accepts only `/^\d{6}$/`, stops the camera on unmount, and shows "Camera not available, type the code instead" when it is refused.
- A scanned code fills the existing input and submits it.

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Verify in the browser.** Ayesha's sandwiches reservation shows a QR code of 482913. As Karachi Grill, check that Scan opens the camera prompt on localhost. With no camera in the browser pane, the fallback message appears and typing still works.
- [ ] **Step 3:** Commit: `feat(web): QR code handover`.

### Task 14: Installable app (#10)

**Files:**
- Modify: `apps/web/package.json` (add `vite-plugin-pwa`) and `apps/web/vite.config.js`.
- Create: `apps/web/public/icons/icon-192.png`, `icon-512.png`, `maskable-512.png`, made from the existing logo mark.
- Modify: `apps/web/index.html` (`theme-color`, `apple-touch-icon`).

- [ ] **Step 1: Configure `VitePWA`.**
  - `registerType: 'autoUpdate'`
  - manifest: name "FoodLoop", short_name "FoodLoop", `start_url: '/'`, `display: 'standalone'`, theme and background colours from the existing palette in `index.css`, and the icons above
  - workbox: `navigateFallback: '/index.html'`, and `navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//]`
  - nothing under `/api` is cached
- [ ] **Step 2: Verify.** Run `npm run build`, then `npx vite preview -w apps/web`. In the browser, `navigator.serviceWorker.getRegistration()` resolves, and the manifest at `/manifest.webmanifest` loads with the icons. The live stream still connects.
- [ ] **Step 3:** Commit: `feat(web): installable app`.

### Task 15: Personal impact (#11)

**Files:**
- Modify: `apps/api/src/modules/analytics/impact.service.js` (`personalImpact`) and `analytics.routes.js` (`GET /me/impact`, authenticated).
- Create: `apps/web/src/components/MyImpact.jsx` and `apps/web/src/components/ImpactCard.js`.
- Modify: `MyReservations.jsx`, `ProviderDashboard.jsx` and `VolunteerTasks.jsx`.
- Test: `apps/api/test/impact.test.js`

**Interfaces:**
- `personalImpact(user): { thisMonth: Impact, allTime: Impact }`. The month is in Asia/Karachi. Rows come from COLLECTED reservations, filtered by role:
  - RECIPIENT or ORGANIZATION: `requesterId = user.id`
  - PROVIDER: `listing.providerId = user.provider.id`
  - VOLUNTEER: `task.volunteerId = user.volunteer.id` and the task is DELIVERED
  - ADMIN: 403
- `drawImpactCard(canvas, { name, impact }): void`, 1080×1080. It shows the FoodLoop logo, "{name} rescued {meals} meals with FoodLoop", the kg and CO₂e, and the month.

- [ ] **Step 1: Write failing tests.**
  - A recipient sees only their own collected portions.
  - A provider sees portions collected from their listings.
  - A volunteer sees deliveries they made.
  - An admin gets 403.
- [ ] **Step 2:** Run, expect FAIL. Implement. Run `npm test`, expect PASS.
- [ ] **Step 3: Web.** `MyImpact` shows "You've rescued N meals this month" with all time under it. Providers get a "Download impact card" button (`canvas.toBlob` → a download link). Verify each role in the browser.
- [ ] **Step 4:** Commit: `feat: personal impact`.

### Task 16: Polish #19–#21

**Files:**
- Modify: `apps/api/src/modules/views.js` (`listingView` gets `provider: { lat, lng, exact }` via `pointFor`) and `publicUser` (`lat` and `lng` for the user's own profile).
- Create: `apps/web/src/components/Initials.jsx`, `apps/web/src/lib/useMyPoint.js` and `apps/web/src/components/map/MiniMap.jsx`.
- Modify: `ListingRow.jsx`, `Browse.jsx` (a "Use my location" button and sort by distance), `ListingDetail.jsx` (`MiniMap`) and `index.css` (motion).

**Interfaces:**
- `useMyPoint(): { point: {lat,lng} | null, source: 'profile' | 'device' | null, askDevice(): void }`. The profile point comes from `/me` (an exact point, else the area centre). The device point comes from `navigator.geolocation.getCurrentPosition` only after the button is pressed.
- `formatKm(km): string`. Under 1 km rounds to 100 m ("0.4 km away"); otherwise 1 decimal ("1.2 km away"). It lives in a new `apps/web/src/lib/format.js`, with `format.test.js`.
- `<Initials name size />`: the same initials as the map pins.

- [ ] **Step 1: Write failing `formatKm` tests.** 0.36 gives "0.4 km away", 1.24 gives "1.2 km away", and 12 gives "12.0 km away". Implement until they pass.
- [ ] **Step 2: Implement the rest.**
  - Distance shows on cards when a point is known. Browse sort gets a "Nearest" option, shown only with a point.
  - `MiniMap` is a non-interactive Leaflet map, 200 px tall, with one provider pin.
  - Motion:
    - cards fade and slide 8 px in on mount, staggered 30 ms, capped at 10 cards
    - counters count up
    - pins pulse
    - all under `prefers-reduced-motion: no-preference` only
- [ ] **Step 3: Verify.** Distances on `/browse` as Ayesha. Emulate reduced motion with `javascript_tool`, or check the CSS media query exists, and confirm nothing animates.
- [ ] **Step 4:** Commit: `feat(web): distance, initials, motion`.

### Task 17 (optional, only if time remains): Urdu / English (#12)

**Files:**
- Create: `apps/web/src/lib/i18n.jsx` (`LanguageProvider`, `useT()`, `t(key, vars)`), `apps/web/src/locales/en.js` and `apps/web/src/locales/ur.js`.
- Modify: `Layout.jsx` (a switch) and every page, one commit per page group.

- [ ] **Step 1:** A test that `t('nav.findFood')` is `"Find food"` in en and `"کھانا تلاش کریں"` in ur, and that a missing key falls back to en.
- [ ] **Step 2:** The provider sets `<html lang dir>`: `ur` gets `rtl`. The choice is stored in `localStorage`.
- [ ] **Step 3:** Move the strings page group by page group (public pages, then recipient, provider, volunteer, admin), committing after each.
- [ ] **Step 4:** Have the team review the Urdu text; machine-quality Urdu must not ship unreviewed.

### Task 18: Whole-app check

- [ ] **Step 1:** Run `npm test`, `npm test -w apps/web` and `npm run build`. Expected: all pass, the build succeeds.
- [ ] **Step 2:** Run `npm run db:seed -w apps/api`, restart the preview servers `db`, `api` and `web`, and run the walkthrough with two tabs on `/`:
  - Live Night end to end
  - a manual post, reserve, confirm and handover with QR fallback
  - the why panel
  - personal impact for each role
  - the admin chart
  - mobile at 375 px
- [ ] **Step 3:** Restart the API during Live Night. Both tabs reconnect and the map re-syncs (Review Focus 1).
- [ ] **Step 4:** Update `README.md`: new demo cases (Live Night, map, QR), new commands (`npm test -w apps/web`) and `prisma/seed-photos/`. Commit: `docs: showcase features`.
