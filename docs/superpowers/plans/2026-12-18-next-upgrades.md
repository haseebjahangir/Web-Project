# Next Upgrades Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build every item from the 2026-12-18 brainstorm: the review leftovers, speed, deploy and phone prep, the style across all pages, dark mode, motion, accessibility, alerts, favourites, directions, ratings, chat, waitlist, reports, leaderboard, badges, faster posting, presenter mode, the story of a meal, a heatmap, browser tests, a status page, and Urdu.

**Architecture:** Same monorepo: Express 5 + Prisma 6 + PostgreSQL API, React 18 + Vite 6 + Tailwind 4 web app, shared package. New data goes in new Prisma models. New live changes travel the existing SSE bus (`publish` after commit, through `announce.js`). The style comes from the existing `nb`/`nb-press` classes and the shared `ui.jsx` components.

**Tech stack additions:** `web-push` (API), `canvas-confetti` (web, lazy), `@playwright/test` (dev, using the installed Microsoft Edge with `channel: 'msedge'`, so no browser download), `@vitejs/plugin-basic-ssl` (dev, phone HTTPS).

**Spec:** the brainstorm list in the conversation of 2026-12-18. The user said "implement these all" and opted out of questions. The calls below are the implementer's and are recorded as rulings.

## Global Constraints

- Work stays on `feature/next-upgrades`; never push or merge without asking.
- Public views and the live stream never expose an individual's name, email or exact location. Individuals appear as "A neighbour" or "A volunteer".
- Every new endpoint checks auth and role on the server, and validates input with Zod.
- Every animation respects `prefers-reduced-motion`.
- Light theme stays the default. Dark mode is opt-in, or follows the system.
- No accounts are created and no credentials entered for outside services. Deployment stops at config plus a guide.
- Urdu text ships labelled as needing the team's review.

## Calls this plan makes

- The weekly report is a printable page (save as PDF from the browser), not an email.
- "Category from photo" becomes a category suggested from the title words (keyword rules), not image recognition.
- Alerts reach the phone as Web Push (VAPID keys generated locally into `.env`) on top of the existing in-app notifications. "Nearby" means within 3 km of the user's point (pin, else sector centre).
- Chat is per reservation, between the requester, the provider, and the volunteer if any. It polls plus live events, text only, 500 characters, admins can read.
- Ratings: after COLLECTED, the requester rates 1–5 plus "as described" yes/no. The provider sees its average. Nothing public names the rater.
- Waitlist: when a listing has 0 available, a requester can join. When portions return, the first waiter is notified (not auto-reserved).
- Badges are computed, not stored: First rescue, 10 / 50 / 100 meals, Night owl (a collection after 22:00), Zero waste (a listing fully collected), Reliable (10 pickups, no strikes).
- The leaderboard ranks providers by meals given this month, organizations by meals received, and volunteers by deliveries. Individual recipients are never ranked.
- Presenter mode is a full-screen `/present` page: the map, counters, ticker, decision cards and a QR code to join from a phone.
- The heatmap uses collected kg by sector and by hour, from history; no new library (circles sized by kg on Leaflet).

## Review Focus

1. A chat message or rating from someone not part of the reservation must be refused (403), never stored.
2. A push subscription for a user who logs out or is blocked must stop receiving pushes.
3. The waitlist must not notify a blocked user, or one at their daily free-portion cap.
4. Dark mode: every page stays readable (contrast), including the map popups and charts.
5. Presenter mode left open for hours must not leak memory or re-render forever (the review's 4×/s render).

---

## Round 1: leftovers, speed, deploy and phone prep

### Task 1: The review's 13 deferred minors
Files: `LiveMap.jsx`/`mapState.js` (prune expired flashes and delivered tasks in the tick; `busy` from unexpired only), `reservation.service.js` (announce the handover only when `completeHandover` changed it), `announce.js` (`task.delivered` only with a volunteer), `listing.routes.js` (photo upload and auto-pause publish `listing.updated`), `api.js` (`/demo/` is not an own change), `DemoPanel.jsx` (re-fetch on `onReconnect`), `MyImpact.jsx` (show kg when meals are 0), `live.routes.js` (connection cap 500 → 503), `ImpactCard.js` (shrink the name font until it fits in 2 lines), `liveNight.js` (publish the reset step before re-seeding).
Tests: a reducer prune test; double confirmReceived publishes once; a no-volunteer collection publishes no `task.delivered`; an upload publishes `listing.updated`; a `/demo/` request does not stamp; SSE returns 503 over the cap. The other changes are verified in the browser.
Commit: `fix: review leftovers`.

### Task 2: Speed
Lazy-load `LiveMap`/`MiniMap` (React.lazy plus a sized skeleton) so Leaflet leaves the main bundle. Expected: the main chunk is under 300 kB in `npm run build`.
Commit: `perf(web): load the map on demand`.

### Task 3: Deploy and phone prep
`render.yaml` (web service: build the web app, then the API serves `apps/web/dist`, plus Postgres), `docs/DEPLOY.md` (step by step for the team), `npm run dev:phone` (Vite `--host` plus basic-ssl, so phones on the same Wi-Fi get HTTPS for the camera and location), and README notes.
Test: an API test that the production app serves `index.html` for an unknown route and `/api/v1/*` still answers.
Commit: `chore: deploy config and phone testing mode`.

## Round 2: design

### Task 4: The style on every page
`ui.jsx`: Panel, Input, Select, Textarea, Pill, StatusPill, EmptyState, ChipGroup, Field and the tables get the nb outline (inputs get a 2px ink border and a hard focus shadow). Page headers get a mono kicker label. Check every route at 1280 and 375 px.
Commit: `feat(web): neo-brutalist style on every page`.

### Task 5: Dark mode
A theme toggle in the header (system / light / dark, stored in localStorage) and `html.dark` CSS variables for the tokens. The ink outline becomes cream in dark mode; map tiles get a CSS dark filter; charts and popups follow.
Test: `theme.test.js` (resolves system/light/dark and applies the class).
Commit: `feat(web): dark mode`.

### Task 6: Motion and celebrations
Route transition (fade plus 6px rise, 180 ms), and confetti on a completed handover (both sides) and on first rescue. Everything is off under reduced motion.
Commit: `feat(web): page transitions and confetti`.

### Task 7: Accessibility pass
Skip link, landmarks, focus order, aria-live for toasts, labelled icon buttons, contrast of muted text in both themes, and keyboard-only walkthrough of reserve → confirm → handover.
Commit: `fix(web): accessibility pass`.

## Round 3: people features

### Task 8: Directions
"Get directions" on the listing page and the reservation card: a Google Maps URL to the exact provider point (or its address plus sector).
Test: `directionsUrl()` unit test.

### Task 9: Favourites and nearby alerts
Prisma `Follow { userId, providerId? , category? }` and `PushSubscription { userId, endpoint, keys }`. Endpoints: `POST/DELETE /me/follows`, `GET /me/follows`, `POST/DELETE /me/push`, `GET /push/key`. When a listing is posted, notify (in-app plus push) followers of the provider or category, and users whose point is within 3 km (opt-in setting `alertsNearby`). Never notify the provider itself or blocked users. A service worker push handler shows the notification and opens the listing.
Tests: posting notifies a follower and a nearby opted-in user, not a far one or a blocked one; push send is mocked at the module boundary (`push.js`).
Commit: `feat: follow providers and nearby alerts`.

### Task 10: Ratings
Prisma `Rating { reservationId @unique, stars 1-5, asDescribed Boolean, note? }`. `POST /reservations/:id/rating` (requester, COLLECTED only, once). Provider average on the dashboard and in listing views (`provider.rating: { average, count }`).
Tests: only the requester, only after collection, only once; the average is computed.
Commit: `feat: rate a pickup`.

### Task 11: Chat
Prisma `Message { reservationId, senderId, body, createdAt }`. `GET/POST /reservations/:id/messages` (participants only: the requester, the listing's provider, the task's volunteer, and admins can read). A live event `message.new` is sent to participants only. Deliver it by giving the SSE subscriber its userId: events with `to: [userIds]` go only to those connections. UI: a chat drawer on the reservation card and on ManageListing.
Tests: an outsider gets 403; the body is 1–500 characters; the event reaches only participants.
Commit: `feat: chat about a pickup`.

### Task 12: Waitlist
Prisma `WaitlistEntry { listingId, userId, createdAt, notifiedAt? }`. `POST/DELETE /listings/:id/waitlist`, open when `quantityAvailable` is 0. When portions return (cancel, hold expiry, no-show), notify the first eligible waiter. The UI shows "Join the waitlist" in place of Reserve.
Tests: join only when sold out; notified in order; blocked or capped users are skipped.
Commit: `feat: waitlist for sold-out food`.

## Round 4: providers and organizations

### Task 13: Impact report page
`/report` (provider or organization): this week and this month, meals, kg, CO₂e, top items, a by-day chart, and a print stylesheet. A "Save as PDF" button calls `window.print()`.
Commit: `feat(web): printable impact report`.

### Task 14: Leaderboard and badges
`GET /leaderboard?period=month` (public, organizations and businesses only, plus volunteers as "Volunteer #n" unless they opt in to show their first name) and `GET /me/badges`. `/leaderboard` page and a badge strip on MyImpact.
Tests: badges rules; recipients are never ranked; volunteers are anonymous by default.
Commit: `feat: leaderboard and badges`.

### Task 15: Faster posting
Category suggestion from the title (shared `suggestCategory(title)`), "Post again as tonight" on the last 5 listings, and bulk posting (several rows in one form, `POST /listings/bulk`, max 10, all-or-nothing).
Tests: `suggestCategory`; bulk is all-or-nothing and validated per row.
Commit: `feat: faster posting`.

## Round 5: showcase

### Task 16: Presenter mode
`/present`: full screen, the big map, counters, ticker, the latest decision card, a live event feed, a QR code linking to the site, and a keyboard shortcut (P) to Play/Stop Live Night. Hide the header.
Commit: `feat(web): presenter mode`.

### Task 17: The story of a meal
`GET /stories/:reservationId` (public-safe timeline: posted, queued, decided, accepted, picked up, delivered, confirmed, with times and points). `/story/:id` animates it on the map with a timeline scrubber. Linked from the collected reservation and the presenter feed.
Test: the story omits names and exact individual points.
Commit: `feat: story of a meal`.

### Task 18: Heatmap
`GET /analytics/heat?days=30` returns `{ sectors: [{area, lat, lng, kg}], hours: [24 numbers] }`. A heat layer toggle on `/map` (circles sized by kg) and a by-hour strip.
Test: aggregates by sector and hour.
Commit: `feat: rescue heatmap`.

## Round 6: under the hood

### Task 19: Browser tests
Playwright with `channel: 'msedge'`, `npm run e2e`: landing loads, browse filters, reserve → confirm → provider code → received, Live Night plays on a second page, dark mode toggle.
Commit: `test: browser walkthroughs`.

### Task 20: Error log and status page
Prisma `ErrorLog`; the error handler records 5xx (message, route, time; no bodies). `GET /status` (public: API up, database latency, live connections, last job run) and `/status` page; admin "Errors" tab.
Tests: a thrown 500 is logged without request body; status shape.
Commit: `feat: status page and error log`.

### Task 21: Urdu / English
`i18n.jsx` (`LanguageProvider`, `useT`), `locales/en.js`, `locales/ur.js` (marked `REVIEW_NEEDED`), a switch in the header, `<html lang dir>`, and the main pages' strings moved over.
Test: `t()` falls back to English; `dir=rtl` for Urdu.
Commit: `feat(web): Urdu / English`.

## Final
Full suites, `npm run build`, `npm run e2e`, then one fresh whole-branch review on the most capable model, and one fix pass.
