# FoodLoop showcase upgrade: design

Date: 15 Dec 2026. Status: draft for team approval.
Source list: [docs/IMPROVEMENT-QUEUE.md](../../IMPROVEMENT-QUEUE.md).

## 1. Intent

FoodLoop's real strengths are invisible: the weighted allocation engine, overbooking protection, hold timers, handover codes and strikes all happen on the server. On screen it looks like a list of text cards. Classmates call it basic.

The aim is that within **the first minute of the demo** the teacher sees the platform working: a live map of Islamabad where food appears, gets claimed and travels, with the positive impact counting up. The aim is also that every hidden rule can be shown and explained on demand.

Audience: the CSC336 teacher at the demo and viva, and classmates.

## 2. Goals, non-goals, anti-goals

**Goals**
- A live Leaflet + OpenStreetMap map that reacts instantly to what happens on the platform.
- An impact counter computed from real platform data.
- Allocation decisions explained in plain words.
- A one-button "Live Night" demo that shows a whole evening in about 90 seconds.
- Listings that look real (photos), plus the fixes and polish in the queue.

**Non-goals**
- Real GPS tracking of volunteers. Movement is estimated from task status and timestamps.
- Real road routing. Routes are drawn as smooth arcs, because routing services are third-party.
- Multi-server scaling. One API process is enough for this project.
- Payments, SMS or email.

**Anti-goals** (failure even if it technically works)
- **The demo dies when something is off.** A dropped internet connection, an empty database or expired listings must never leave a blank or empty screen. The map must still show pins and movement when tiles fail to load.
- **Invented numbers.** Every impact figure must come from the database through a stated formula. The teacher may ask how it was calculated.
- **Breaking what works.** The existing 52 API tests must keep passing, and the existing pages and flows keep working.
- **Exposing individuals.** Public live views never show an individual recipient's name. They show "A neighbour".
- **Motion sickness.** All animation is switched off when the device asks for reduced motion.

## 3. Constraints

- The proposal says "no third-party APIs" (CP4). OpenStreetMap tiles are the single exception the team accepts, with the required attribution shown on the map. Confirm this with the teacher.
- Stack stays as is: Express + Prisma + PostgreSQL (embedded), React 18 + Vite + Tailwind 4, plain JavaScript, npm workspaces.
- Demo-only features (clock skip, reset, Live Night) stay disabled in production, as today.
- Camera scanning and installing as an app only work on HTTPS or `localhost`. On a phone over plain `http://` on the LAN, the browser blocks them (see §7, open question).
- In production the API serves the web app with helmet's security headers. The Content-Security-Policy must allow images from `tile.openstreetmap.org`.

## 4. Approaches considered

**Map.** Google Maps or Leaflet + OpenStreetMap. Both allow custom pins, pulses and animated routes. Google needs a billing account with a card, an API key and the teacher's OK under CP4. **Leaflet + OSM was picked by the team**: same result, free, no key.

**Live updates**
- (a) Keep polling every few seconds. Simple, but the map would lag and stutter.
- (b) WebSockets with a library such as socket.io. Two-way, but it adds a dependency and its own server setup.
- (c) **Server-Sent Events. Chosen.** It's built into browsers and Express, and one-way server → browser is exactly what the map and counter need. Ordinary API calls stay as they are.

**Live Night**
- (a) Fake it in the browser with animation only. The numbers wouldn't be real, which breaks the "no invented numbers" anti-goal.
- (b) **A scripted scenario on the server. Chosen.** It calls the real service functions and the demo clock, so the real allocation engine runs and the real events stream to the map.

**Map component.** The `react-leaflet` wrapper or plain Leaflet inside one React component. **Plain Leaflet, chosen.** The custom animated layers are easier to control directly, and it's one dependency instead of two.

## 5. What gets built

Items are numbered as in the queue. The order of work is in §6.

### 5.1 Coordinates (prerequisite for the map)
- Add nullable `lat` and `lng` to the provider, organization and volunteer profiles, the three models that store `area` today.
- Add a centre point for each of the 9 areas in `AREAS` to the shared package. This is the fallback when a profile has no exact point.
- Registration and profile editing get a small map where the user taps their location. It starts centred on the chosen area.
- Seed: give each demo business a point inside its sector. These are fictional businesses, so the points are generic locations in the sector, not real addresses.

### 5.2 Live events (#4)
- An in-process event bus in the API. Service functions publish an event **after their transaction commits**, never inside it, so a rolled-back change is never broadcast.
- Events:
  - `listing.posted`
  - `listing.updated` (quantity left changed)
  - `listing.expired`
  - `queue.joined` (an organization joined a priority window)
  - `allocation.decided`, with the plain-language reasons
  - `reservation.made`
  - `task.accepted`
  - `task.picked_up`
  - `task.delivered`
  - `handover.confirmed`
  - `impact.changed`
- `GET /api/v1/live` is a public SSE stream. It sends only public information: business and organization names, area, coordinates and quantities. Individual recipients appear as "A neighbour". It sends a heartbeat every 25 seconds.
- Web: a `useLive()` hook built on `EventSource` that reconnects automatically. `useApi` pages also reload when a relevant event arrives. The existing polling stays as a fallback when the stream is down.

### 5.3 Live map (#1)
`GET /api/v1/map` returns a snapshot: providers with active listings, organizations, and open collection tasks with their pickup and drop-off points. After loading it, the map applies live events.

Layers:
- **Restaurants.** A pin with the provider's initials. It **lights up** with a glow and ripple on `listing.posted`. The pin stays warm while the provider has active food and dims when it runs out.
- **Organizations.** A pin that **pulses** on `queue.joined` and on `allocation.decided`.
- **Volunteers.** A dot that **travels** along an arc:
  - from the volunteer's home area to the restaurant after `task.accepted`
  - from the restaurant to the organization after `task.picked_up`, timed from distance at an assumed 20 km/h
  - it arrives on `task.delivered`

  Positions are estimated, and the map legend says so.
- Base map: OSM standard tiles, toned down with CSS to match the FoodLoop palette, with the attribution visible.
- **If tiles fail to load**, show a plain background with the sector grid drawn from the area centre points. The pins and motion still work.
- Clicking a pin opens a small card: what's available and a link to the listing.

The map appears on the landing page (#3) and as a full-screen page at `/map`.

### 5.4 Impact counter (#2)
`GET /api/v1/impact` returns totals computed from collected portions. The formulas live in the shared package and are listed on an "How we count" page linked from the counter:
- **Meals saved**: units collected, weighted by category. For example, a cooked-meal portion counts as 1 meal and a bakery item as 0.25 meal.
- **Food kept out of the bin (kg)**: units collected × a kg-per-unit factor for each category.
- **CO₂e avoided (kg)**: kg of food × 2.5. Show the source of the factor on the "How we count" page.
- **Saved by families (Rs)**: (original price − price) × quantity, for collected rescue deals.

The numbers count up when the page loads and step up live on `impact.changed`.

### 5.5 Landing page hero (#3)
The first screen is the live map, full width, with the impact counter laid over it, the headline in smaller type and the two existing buttons. On phones the map takes about 60% of the screen height and the counter sits below it.

### 5.6 "Why this decision" (#6)
- Store the score breakdown, which is already calculated in `scoreRequest`, on the reservation as a new nullable `scoreParts` JSON column next to the existing `score`.
- A shared function turns it into plain sentences, for example "Rizq Food Bank was served first: same sector as the pickup, no missed pickups, and it has received less food this week."
- Shown in three places:
  - the provider's manage-listing page
  - the organization's reservation, e.g. "You got 24 of the 30 you asked for because…"
  - the `allocation.decided` popup on the map

### 5.7 Live Night (#5)
- A **Play Live Night** button in the Demo panel, shown in development only.
- The server resets the demo data, then runs a fixed script over about 90 seconds. It moves the demo clock and calls the real service functions:
  - providers post food
  - organizations queue for the biryani
  - the priority window closes and allocation runs, with the reasons shown
  - an individual reserves croissants
  - a volunteer picks up and delivers
  - the Daal chawal expires
  - a handover is confirmed
- The map, counter and popups react to the real events.
- A **Stop** button ends the script and leaves the data where it is.
- Only one run at a time. A second Play while one is running is refused.

### 5.8 Food photos (#7)
- The listing form gets a photo upload. It uses the existing `imageUrl` column and the existing `uploads/` folder, with type and size checks (JPEG/PNG/WebP, max 3 MB).
- Cards, the listing page and map popups show the photo.
- When a listing has no photo, show a drawn illustration for its category (one SVG per category).
- Demo photos: the team puts its own photos in a seed folder and the seed attaches them.

### 5.9 Live popups (#8)
Small toasts driven by live events, on the map and the dashboards, for example "Hope Foundation just reserved 12 portions of Chicken biryani". At most one every 3 seconds, and the rest are dropped.

### 5.10 QR handover (#9)
- The recipient's reservation shows a QR code of its 6-digit code.
- The provider's handover screen gets a **Scan** button that opens the camera and reads the code.
- Typing the code stays as it is.
- Libraries: one small library to draw the QR code and one to read it from the camera.

### 5.11 Installable app (#10)
A web app manifest, icons and a service worker that caches the app shell, so it can be added to a phone's home screen and opens quickly. Data is not cached offline.

### 5.12 Personal impact (#11)
- `GET /api/v1/me/impact` returns the same measures as §5.4, filtered to the logged-in user, for this month and all time.
- Shown on the recipient, organization, provider and volunteer dashboards.
- Providers can download a shareable impact card as an image, drawn in the browser.

### 5.13 Fixes (#13–#18)
- **#13 Fresh demo.** In development, when the API starts it checks for active listings with a future deadline. If there are none, it reloads the demo data. The Demo panel's reset stays as it is.
- **#14 Seed history.** Tune the 14 days of history to a rescue rate of about 90%.
- **#15 Chart axis.** Round the axis labels to round numbers (0, 100, 200, 300).
- **#16 Today's bar.** Draw today's bar lighter and label it "today so far".
- **#17 Demo button on phones.** Move it so it no longer covers card text: smaller, and with bottom padding on the page.
- **#18 Narrow phones.** Keep the area name on the same line as the provider name, and truncate the provider name instead.

### 5.14 Polish (#19–#21)
- **#19 Distance.** "1.2 km away" on cards, from the user's saved location, or from the browser's location if they allow it. A small map on the listing page.
- **#20 Motion.** Counters count up, cards slide in, pins pulse. All switched off under `prefers-reduced-motion`.
- **#21 Initials.** Provider initials as avatars on cards and pins.

### 5.15 Urdu / English (#12, optional)
- A language switch with all interface text moved into English and Urdu dictionaries. The layout flips right-to-left for Urdu.
- Built only if everything above is done and there is time before the demo.

### 5.16 Going live (deployment)
The team decided FoodLoop goes live on a public HTTPS address. The demo shows several devices at once: a change made on one device appears on the map on the others within a second or two.

- **One always-on Node process plus PostgreSQL.** The API already serves the built web app in production, so it's one service on one address. Serverless hosting (Vercel, Netlify functions) is ruled out: the live stream needs long-lived connections, the jobs run every 30 seconds, and the demo clock lives in memory.
- **Free stack (team wants $0):**
  - **Render free web service** runs the API and the website on one address. Render gives 750 free hours a month, enough for one service running all month, so it must be the only free service in the Render workspace.
  - **Neon free PostgreSQL**, because Render's free database is deleted after 30 days.
  - **A free uptime pinger** (UptimeRobot or cron-job.org) calls `GET /api/v1/health` every 10 minutes so Render never sleeps. That endpoint must not touch the database.
- **Database quiet mode.** Neon's free plan gives 100 compute-hours a month and sleeps after 5 minutes without queries. The background jobs run every 30 seconds, which would keep the database awake all month (about 186 compute-hours) and run out the allowance. So:
  - the jobs run every 30 seconds while anyone has used the API in the last 15 minutes, or Live Night is running
  - otherwise they run every 15 minutes
  - when a request arrives after a quiet spell, the jobs run once immediately, so expired holds and deadlines are caught up before the response
- **Accepted risks of the free stack:**
  - Render may restart the free service at any time, which resets the demo clock and stops a running Live Night.
  - If the pinger stops, the first visitor waits about a minute.
  - Open the site and press Reset a few minutes before the demo.
- **Single instance.** The live event bus and the demo clock are in memory, so the host must run exactly one copy of the API.
- **Demo switch.** A new `DEMO_MODE=true` setting turns on the Demo panel, clock skip, reset and Live Night on the live site, independently of production mode. Without it, all demo controls stay off.
  - With demo mode on, anyone can press reset. Accepted risk for a student demo: turn it off after grading.
  - Live Night and the clock are shared by every device, which is what makes the multi-device demo work.
- **Photos must survive redeploys.** Most hosts wipe the local disk on every deploy, so uploaded photos are stored in PostgreSQL (a new image table, max 3 MB each) and served from `/api/v1/images/:id`, instead of the `uploads/` folder.
- **Live stream behind the host's proxy.** SSE responses send `Cache-Control: no-cache` and `X-Accel-Buffering: no`, plus the 25-second heartbeat, so proxies don't buffer or cut them.
- **Start-up.** On deploy: apply migrations; seed only if the database is empty. The fresh-demo check (#13) also runs when demo mode is on.
- **Settings on the host:**
  - `NODE_ENV=production`
  - `DATABASE_URL`
  - `JWT_SECRET` (long and random)
  - `WEB_ORIGIN` (the public address)
  - `DEMO_MODE`
- **Content-Security-Policy** allows OSM tile images (§3).
- **Deploy guide.** A short `docs/DEPLOY.md` with the exact steps for the chosen host, so any team member can redeploy.
- **Multi-device check.** Before demo day, run Live Night with two phones and a laptop open on the map and confirm all three show the same events.

## 6. Order of work

1. #13 fresh demo
2. §5.1 coordinates
3. #4 live events
4. §5.16 first deploy (demo switch, photos in the database, deploy guide), then redeploy after each later step
5. #1 map
6. #2 impact counter
7. #3 landing hero
8. #6 why panel
9. #5 Live Night
10. #7 photos
11. #8 popups
12. #14–#18 fixes
13. #9 QR handover
14. #10 installable app
15. #11 personal impact
16. #19–#21 polish
17. #12 Urdu, optional

After each step the app still runs and the tests pass, so the team can stop at any point with something demo-able.

## 7. Open questions for the team

- ~~Hosting~~ **Decided:** live on a public HTTPS address, shown on several devices at once (§5.16). Camera scanning and installing on a phone work there.
- ~~Which host~~ **Decided:** the free stack of Render, Neon and an uptime pinger (§5.16). The team creates the three accounts. Vercel was ruled out because FoodLoop needs a server that stays on.
- **Photos.** The team supplies demo photos (§5.8).

## 7a. Calls made after the builder check (team can override)

- **Location editing.** Exact location is set at registration and in the seed. The only editing is through the existing volunteer settings (`PATCH /me/volunteer`), which gets `lat`/`lng`. There is no new profile page for providers or organizations; anyone without a point falls back to the area centre. "Organization dashboard" in §5.12 means the existing `/me/reservations` page.
- **Impact counter scope.** The hero shows **tonight** in large numbers (since 4 pm Islamabad time, by the server clock), with an **all-time** line in small type under it. `/impact` returns both, and "How we count" says what each covers. That way the counter visibly climbs during the demo and Live Night.
- **When food counts.** Impact ticks, and `handover.confirmed` fires, when the food counts as collected: the recipient or organization taps "I received it". The provider's code check fires `task.picked_up`, which starts the volunteer dot moving towards the organization. The dot arrives on `task.delivered`.
- **Live Night's starting point.** Live Night starts from its own "early evening" state: the 14 days of history and the accounts, but **no listings tonight**. Then the script posts everything on the map in front of the audience, including the biryani, croissants and Daal chawal. The normal demo seed stays as it is for hands-on testing. Stop leaves the Live Night state, and Reset returns to the normal seed.
- **The in-browser mock** (`VITE_USE_MOCK=true`) gets no new features. In mock mode the map, counter and Live Night show "needs the real API", and existing pages keep working. The live site runs the real API, so the mock isn't used for the demo.

## 8. Left to the builder

- The exact category factors for meals and kg, within the rules in §5.4. List them on the "How we count" page.
- Event payload field names, pin and colour styling within the existing FoodLoop palette, and animation timings.
- The exact Live Night script timings, within about 90 seconds.
- New API tests for:
  - events published only after commit
  - the impact formulas
  - stored `scoreParts`
  - reason sentences
  - the fresh-demo check
- Which QR and PWA libraries to use: small, maintained, MIT-licensed.
