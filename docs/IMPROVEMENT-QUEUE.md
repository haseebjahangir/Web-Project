# FoodLoop improvement queue

Status: **proposed, not started.** Nothing here is built until the team approves the list.
Goal: the teacher's jaw drops within the first minute of the demo.

Checked on 15 Dec 2026: 52 API tests pass, the web app builds, and mobile layouts hold up.

## Map choice (decide first)

Google Maps does allow custom layers: custom HTML markers, glowing and pulsing pins, animated routes and fully restyled map colours. So it can do everything below. The catches:

- It needs a Google Cloud account **with a card on file** and an API key. The free monthly allowance easily covers a demo.
- The proposal says "no third-party APIs" (CP4). Ask the teacher whether Google Maps is OK.
- The classroom needs working internet, or the map is blank.

The alternative is **Leaflet + OpenStreetMap**: real Islamabad streets, the same custom layers, free, with no key and no card. It also needs internet for map tiles.

Either way, restaurants, organizations and volunteers need real coordinates. Today they only store an area name such as "G-9".

## A. The first minute

1. **Live map of Islamabad** (agreed)
   - Restaurants light up when they post food.
   - Organizations pulse when they join a queue.
   - Volunteer dots travel from restaurant to shelter.
2. **Impact counter** (agreed). Meals saved, kg of food kept out of the bin, CO2 avoided, and rupees saved by families on rescue deals. It counts up live.
3. **Map as the landing page hero.** The first screen the teacher sees is the city, alive, with the counter over it, instead of a text headline.
4. **Live updates pushed from the server.** Today pages poll every few seconds. Push events, using Server-Sent Events with no new library, so the map and counter react the instant something happens.
5. **"Live Night" playback.** One button runs a whole evening in about 90 seconds on the map, using the demo clock that already exists.
6. **"Why this decision" panel.** When the allocation engine splits food, show the reasoning in plain words, for example "Rizq served first: same sector, no missed pickups." This is the strongest answer to "how does allocation work?" in the viva.

## B. Features that make it feel real

7. **Food photos.** The database already has a photo field, but no page ever shows one, so every listing is a text card. Add photo upload and photos for the demo listings. The team must supply the photos, which can be their own.
8. **Live toasts.** For example: "Hope Foundation just reserved 12 portions of biryani."
9. **QR code handover.** The recipient shows a QR code and the provider scans it with the phone camera. Typing the 6-digit code stays as a fallback.
10. **Installable on a phone (PWA).** The teacher can open it on their own phone and add it to the home screen.
11. **Personal impact.** "You've rescued 38 meals this month" on each dashboard, plus a shareable impact card for providers.
12. *(Optional, large)* **Urdu / English switch**, with right-to-left layout.

## C. Fixes

13. **Demo data goes stale.** All listings expire within about 6 hours of loading, which is why the homepage said "Nothing listed". On presentation day that is fatal. Refresh the demo listings automatically when the API starts in development.
14. **The history makes the app look like it fails.** Seeded history shows 282 portions expired against 793 rescued (74% rescue rate). Tune it to about 90%, so the story is positive.
15. **The admin chart's y-axis labels are uneven** (296 at the top). Use round numbers.
16. **Today's bar on the chart looks like a crash** because the day isn't over. Mark it "today so far".
17. **The Demo button covers card text** at the bottom right on phones.
18. **On narrow phones the area name (e.g. "F-7") wraps onto its own line** under the provider name.

## D. UI polish

19. **Distance on cards** ("1.2 km away") and a small map on the listing page, once coordinates exist.
20. **Motion.** Numbers count up, cards slide in, pins pulse. Switched off for people who set "reduce motion".
21. **Provider logos or initials** on cards and on the map pins.

## Suggested order

13 → 4 → 1 → 2 → 3 → 6 → 5 → 7 → 8 → 14–18 → 9 → 10 → 11 → 19–21 → 12 (only if time remains).
