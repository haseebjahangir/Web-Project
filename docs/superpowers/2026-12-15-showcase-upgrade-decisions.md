# Showcase upgrade: decisions and deferred items

Every call made on the team's behalf while building the showcase upgrade (branch `feature/showcase-upgrade`), in the order it was made, each with what it costs if it was wrong. Then the small issues the final review found and that were left for later.

## Decisions

- - T8 explainAllocation → T3 allocation.decided reasons: T3 publishes allocation.decided before T8 exists. Ruling: T3 publishes results without reasons (reasons: []), T8 fills them — avoids forward dependency — cost if wrong: none.
- Task 2: Ruling: Register.jsx not changed in T2 — the server already falls back to the area centre when no pin is sent, so sending it from the form adds nothing; the picker lands in T5 — cost if wrong: none.
- Task 3: Ruling: added announce.js (one module that loads committed rows and publishes) instead of building payloads inside each service — keeps services small and one place guarantees public-safe shapes — cost if wrong: none.
- Task 3: Ruling: allocation.decided published with reasons: [] until T8 (pre-flight ruling).
- Task 3: Ruling: confirmPickup publishes nothing (quantities unchanged; open tasks not on the map) — cost if wrong: an open-task event could be added later.
- Task 4: Ruling: initials() was already produced in T3's payloads.js, so its test passed on first run (not a RED) — cost if wrong: none.
- Task 5: Ruling: map state uses plain objects keyed by id instead of Map — easier to test and to spread immutably — cost if wrong: none.
- Task 5: Ruling: SectorGrid is a plain function (SectorGrid.js addSectorGrid) not a component; plus DecisionCard.jsx and LiveNightBanner.jsx created here (plan placed the banner in T9, the decision card in T8) since LiveMap renders them — cost if wrong: none.
- Task 5: Ruling: tile-failure fallback not exercised in the browser (Leaflet is module-scoped, so tile URLs can't be swapped from devtools); logic is 4 tileerrors or no tile within 6 s — re-check in T18 — cost if wrong: offline demo shows a blank background with pins.
- Task 6: Ruling: CO2e source recorded as FAO Food Wastage Footprint (2013), 3.3 Gt CO2e / 1.3 Gt food ≈ 2.5 — cost if wrong: team should double-check the citation before the viva.
- Task 6: Ruling: web client method named api.platformImpact (api.impact already exists for the provider endpoint) — cost if wrong: none.
- Task 6: Ruling: ImpactCounter also placed on /map page (above the map) so it's visible before T7's hero — cost if wrong: none.
- Task 7: Ruling: hero map stays inside the page's max-w-6xl container (rounded, viewport-tall) instead of edge-to-edge — 100vw full-bleed causes a sideways scroll from the scrollbar width — cost if wrong: slightly less dramatic on very wide screens.
- Task 7: Ruling: overlay z-indexes lowered to z-10/z-20 and the Leaflet box isolated at z-0, so map overlays never paint over the sticky header (z-30) — cost if wrong: none.
- Task 8: Ruling: two reasons tests had wrong inputs (reliability 1 with 2 strikes; 15 requested above the 60% cap) — fixed the tests, not the code — cost if wrong: none.
- Task 8: Ruling: the map's allocation card (DecisionCard, built in T5) shows the reasons from allocation.decided; no separate WhyPanel on the map — cost if wrong: none.
- Task 9: Ruling: Hope requests 24 biryani, not 30 — organizations may take at most 60% of what is left (24 of 40), so 30 would be refused — cost if wrong: none; the split is still 24/16.
- Task 9: Ruling: Daal chawal deadline 60 min and the expiry beat moves the clock to 1 min past its actual deadline (not a fixed +25) — the priority window is 45 min here (capped at a quarter of the listing's life), so the plan's +20/+25 timings didn't add up — cost if wrong: none.
- Task 9: Ruling: task accept/deliver logic moved out of task.routes.js into task.service.js (acceptTask, setTaskStatus) so Live Night calls the same code as the routes — cost if wrong: none, behaviour identical, suite green.
- Task 9: Ruling: web follows the server clock from every live event's `at` (setServerNow before handlers run) — without it a demo clock jump made the decision card and highlights vanish instantly — cost if wrong: none.
- Task 9: Ruling: on the homepage the Live Night caption sits bottom-left on desktop (hero card is top-left, decision card top-right) — cost if wrong: none.
- Task 10: Ruling: the two upload tests (BAD_IMAGE for a text file; PNG stored) passed on first run — the endpoint already existed — kept as coverage of existing behaviour; seed-photo and slugFor tests failed first — cost if wrong: none.
- Task 10: Ruling: popup HTML builders moved from markers.js into popups.js (re-exported) so they can be tested without Leaflet/window — cost if wrong: none.
- Task 10: Ruling: popup shows a photo only for a plain /uploads/<file> URL; anything else is dropped rather than escaped — cost if wrong: none.
- Task 10: Ruling: photo picker hidden in mock mode (spec: mock mode gets no new features) — cost if wrong: none.
- Task 10: Ruling: a failed upload after a successful save keeps the listing and shows "Listing saved, but the photo was not: <server message>" — cost if wrong: none.
- Task 11: Ruling: added title and unit to reservation.made and handover.confirmed, and title to allocation.decided — the messages need them and Task 3's payloads lacked them (tests extended first) — cost if wrong: none; still no personal data.
- Task 11: Ruling: own-action popups suppressed for 2 s after this tab starts (not finishes) a change — the server publishes before it replies, so stamping on completion let our own post pop up (found in the browser, regression test in api.test.js) — cost if wrong: another device's event within 2 s of our own action is skipped.
- Task 11: Ruling: messages use the singular for 1 and count only organizations that received food ("went to 1 organization") — cost if wrong: none.
- Task 12: Ruling: history collects 82–98% of each listing (was 55–95%) — overall rescue rate now inside 0.85–0.95 — cost if wrong: none.
- Task 12: Ruling: the last entry of the 14-day series is treated as today (platformStats builds it that way); the label next to it is skipped so "today so far" never collides — cost if wrong: none.
- Task 12: Ruling: "Live map" wraps in the admin nav at ~800px — left for Task 16 polish — cost if wrong: cosmetic.
- Task 13: Ruling: the 6-digit rule lives in lib/qr.js (codeFromQr) with a unit test; the components themselves have no unit tests (camera/canvas) and were checked in the browser — cost if wrong: none.
- Task 13: Ruling: qrcode and jsqr are loaded on demand (dynamic import / React.lazy) — they added 160 kB to the main bundle otherwise — cost if wrong: none.
- Task 13: Ruling: live camera scanning NOT verified — the browser pane blocks the camera; only the fallback path and the QR content (decoded back to 482913) were verified. Needs a phone check before the viva — cost if wrong: Scan might fail on a real device; typing still works.
- Task 13: Ruling: main bundle was already 512 kB before Task 13 (Leaflet); left for Task 16 — cost if wrong: slower first load on phones.
- Task 14: Ruling: icons drawn with Pillow from the favicon's own shapes (tag, hole, loop) at 4x and downscaled; maskable icon keeps the mark inside the 80% safe zone on the crate background; added apple-touch-icon 180 — cost if wrong: cosmetic.
- Task 14: Ruling: workbox precaches the app shell only (js/css/html/svg/png/woff2, 3 MB cap for the 515 kB bundle); no runtime caching, so /api, /live and /uploads always hit the network — cost if wrong: photos not available offline (intended).
- Task 14: Ruling: added a "web-preview" entry (port 4173) to .claude/launch.json for checking the built app — cost if wrong: none.
- Task 15: Ruling: wording per role — "Your food fed N meals" (provider), "You've delivered N meals" (volunteer), "You've rescued N meals" (recipient/organization) — cost if wrong: copy only.
- Task 15: Ruling: the provider dashboard's older "Rescued 323 portions" tile counts every unit as a portion while impact meals come from kg (283) — both stay; worth a line in the viva if asked — cost if wrong: a teacher may ask why they differ.
- Task 15: Ruling: optimizeDeps.include ['qrcode','jsqr'] added to vite.config.js — lazily imported deps made the running dev server re-optimize mid-session, leaving two React Router copies ("useNavigate() may be used only in the context of a <Router>"); found in the browser, fixed by pre-bundling + dev server restart — cost if wrong: none.
- Task 15: Ruling: impact card checked by drawing it on the page (not by triggering a browser download) — cost if wrong: the toBlob/download path itself is unverified.
- Task 16: Ruling: the user's point is served as `user.point` from publicUser (map pin, else sector centre); publicUser also goes to admin endpoints, which already see the full profile — no new exposure to other users — cost if wrong: admins see a coordinate they could already infer.
- Task 16: Ruling: `initials` moved from the API's payloads.js into @foodloop/shared/geo (re-exported from payloads.js) so avatar badges and map pins can't drift — cost if wrong: none.
- Task 16: Ruling: "Nearest" sorts on the client (API asked for deadline order); `/browse` now also refreshes on listing.posted/updated/expired live events, not only every 15 s — cost if wrong: nearest order covers only the returned page.
- Task 16: Ruling: nav links, Log out and the display name are `whitespace-nowrap` (fixes "Live map" wrapping in the admin nav, noted in Task 12) — cost if wrong: very narrow md screens may crowd the header.
- Task 16: Ruling: reduced motion checked by reading the CSS (every animation sits under prefers-reduced-motion: no-preference, or is switched off under reduce; the counter is instant via useCountUp), not by emulating the media query — cost if wrong: a JS-driven animation could slip past.
- Task 16: Ruling: "Use my location" (device geolocation) was not exercised in the pane; the profile point path was verified as Ayesha (0.4 / 4.2 / 4.5 km, nearest sort) — cost if wrong: a permission edge case on a phone.
- Task 17: Ruling: skipped (marked optional) — its Step 4 forbids shipping machine-quality Urdu before the team reviews it, and no reviewer is available during this run — cost if wrong: no Urdu/English switch for the demo; can be done as its own task later.
- Task 18: Ruling: restarting the API mid Live Night ends the run (it lives in memory); both tabs reconnected and re-synced, but kept the "Live Night · 7 of 16" caption forever — fixed test-first: /map reports liveNightRunning and reloadMapState keeps the caption only while it is true (live-night.test + mapState.test RED→GREEN, suites 103/103 and 37/37) — cost if wrong: after a finished run, a reconnect clears the closing caption early.
- Task 18: Ruling: 375 px walkthrough found /browse (search row, +95 px) and the listing page (title row squeezed to 99 px, +124 px) wider than the screen — fixed with min-w-0/shrink-0 and a 12rem title basis with break-words; re-measured 0 overflow on /, /browse, /map, /listings/:id, /me/reservations, /admin — cost if wrong: none (CSS only, checked in the browser, no unit test).
- Task 18: Ruling: QR camera scanning not testable in the pane (camera blocked); the typed-code path was run end to end (wrong code 422, right code 200, receipt → COLLECTED, provider 283→285 and recipient 39→41 meals) — cost if wrong: a phone camera quirk shows up only on the day.

## Fixed after the final review

- C1 volunteer home pin on public stream — live.test "starts the route at the volunteer's sector centre" RED→GREEN, suite 110/110
- I1 stream never reconnects after 5xx — live.test (web) "opens a new stream itself and re-syncs" RED→GREEN (+ guard test, + API "retry: 2000" assertion RED→GREEN), web 42/42
- I2 Stop leaves stale caption / Demo panel running — live-night.test "stop tells every map it has stopped" + mapState "a stopped step clears the caption" RED→GREEN
- I3 dots for released/cancelled/no-show pickups — live.test "pickups that will not happen leave the map" (3 tests) RED→GREEN; mapState "task.ended removes the volunteer dot" written after the fix, confirmed RED by removing the fix
- I4 captions named individuals — live-night.test "captions never name an individual person" RED→GREEN
- I5 opening glow wiped by reload — mapState "keeps glows and the decision card that have not run out" RED→GREEN; browser: Karachi Grill stays lit through the reload
- I6 production CSP blocks OSM tiles — headers.test RED→GREEN

## Deferred small issues

- starting db and api together gives 500s for ~20 s while Postgres replays its log after an abrupt stop; the API recovers on its own without a restart.
- main JS bundle is 523 kB (Leaflet is most of it; over Vite's 500 kB warning); lazy-loading the map would cut it.
- logging out in one tab leaves another open tab showing the old name in the header until it reloads.
- LiveMap re-renders 4×/s forever after the first event (flashes/delivered tasks never pruned in the tick)
- double-tap on "I received it" can publish handover.confirmed twice
- phantom volunteer dot when an organization collects an unaccepted volunteer pickup itself
- photo upload and auto-pause from reports publish no listing.updated
- presenter's own first Live Night toast is suppressed (demo start counts as "own change")
- Demo panel does not re-fetch Live Night status after a reconnect
- small rescues show "0 meals" (Math.floor) — consider kg when meals is 0
- public SSE endpoint has no connection cap
- impact card text overlaps for names that wrap to 3+ lines
- Live Night shows the old pins for ~2.8 s while it re-seeds before the first beat
