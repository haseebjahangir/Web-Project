# FoodLoop — Complete Build Roadmap

> Source: proposal `FA24-BCS-035,053,055.pdf` (CSC336 Web Technologies, submitted 18 Nov 2026).
> Team: Haseeb (back-end/DB), Abdullah (front-end/UX), Ahmad (allocation, workflow, analytics, testing).
> Status (14 Dec 2026): back end built and tested (`apps/api`, 43 tests). Front end in progress (`apps/web`).
>
> **Simplified during the build** (it's a semester project): plain JavaScript instead of TypeScript; one 7-day httpOnly JWT cookie instead of access and refresh tokens; PostgreSQL installed through npm (`embedded-postgres`) instead of Docker; the scoring weights changed to fairness / reliability / capacity / type (see [allocation.md](allocation.md)). **Added:** recurring surplus schedules, "Only N left" / "All gone", automatic pausing of ghost listings, and no-show tracking, so providers never have to update stock at closing time.

---

## 0. How to read this roadmap

- **Phases 0–7** map onto the proposal's 12-week plan (§16), with one extra "Phase 0" for decisions that must be locked before code.
- Every phase ends with a **demo-able exit gate** — if the gate fails, the next phase doesn't start.
- **MVP line** (from proposal §15): auth + roles, provider verification, listings, browse + reserve, allocation with overbooking prevention, collection tasks, handover confirmation, basic admin dashboard. Everything marked *(stretch)* is only built if the MVP gate is green.
- **Timing note:** today is 14 Dec 2026, ~4 weeks after proposal submission. If your 12-week clock started at submission, you are already at week 4 with no code — use the **compressed schedule in §9**.

---

## 1. Decisions to lock first (Phase 0, ~2–3 days)

These are the open questions the proposal leaves; settle them before writing code because they shape the schema.

| # | Decision | Recommendation | Why |
|---|---|---|---|
| D1 | Front-end build tool | **Vite + React 18 + React Router 6 + Tailwind** | Proposal says React; Vite is the standard non-Next setup, fast HMR. |
| D2 | Data fetching | **TanStack Query** on top of `fetch` | Caching, refetch-on-focus and mutation invalidation make "quantity left" stay fresh without hand-rolled state. Still uses Fetch API as proposed. |
| D3 | Validation | **Zod** schemas in a `shared/` package used by both client and server | One source of truth satisfies NFR4 (client + server validation) with no duplication. |
| D4 | Session tokens | **Short-lived access JWT (15 min) + httpOnly refresh cookie (7 days)** | Satisfies NFR2; avoids storing JWT in localStorage (XSS risk). |
| D5 | Concurrency strategy | **Atomic conditional UPDATE inside a Prisma `$transaction`** (+ `SELECT … FOR UPDATE` for batch allocation) | See §4. Correct, simple, explainable in viva. |
| D6 | Allocation model | **Two-stage: a short "fair-share window" scored by weights, then first-come with a per-request cap** | Resolves the contradiction between "weighted allocation" and "instant reservation" — see §4.2. |
| D7 | Time zones | Store `timestamptz` UTC; each listing stores an IANA `timezone` string (e.g. `Asia/Karachi`); render with `Intl.DateTimeFormat` | NFR7. Server clock is the only authority. |
| D8 | Images | Local disk via `multer` in dev, behind a `StorageService` interface | No third-party API (proposal CP4 = No). Swap to S3/Cloudinary later without touching routes. |
| D9 | Repo layout | Single **monorepo** with npm workspaces: `apps/web`, `apps/api`, `packages/shared` | One clone, one README, shared Zod types. |
| D10 | Testing | **Vitest** (unit, both sides) + **Supertest** (API) + **Playwright** (3–4 end-to-end demo flows) | Vitest works for Vite and Node alike — one test runner to learn. |

**Skills for Phase 0**
- `superpowers:brainstorming` — walk the team through D1–D10 and capture the agreed answers as a spec.
- `mattpocock-skills:domain-modeling` — write `CONTEXT.md` defining the vocabulary: *listing, portion, hold, reservation, collection task, handover, collection code*. Everyone (and Claude) uses the same words in code, UI and viva.
- `mattpocock-skills:grilling` — stress-test the allocation design (§4) before you commit to it; it's the part examiners will push on.
- `init` — create `CLAUDE.md` once the repo exists so future Claude sessions know the stack, commands and conventions.

---

## 2. System architecture

```
┌──────────────────────── apps/web (React + Vite) ───────────────────────┐
│  Public pages  │ Recipient/Org │ Provider │ Volunteer │ Admin           │
│  TanStack Query ── fetch ── /api/v1/*  (JWT in memory, refresh cookie) │
└────────────────────────────────┬───────────────────────────────────────┘
                                 │ HTTPS / JSON
┌────────────────────────────────▼───────────────────────────────────────┐
│ apps/api (Express)                                                     │
│  helmet · cors · rate-limit · requestId · zod validate · auth · rbac   │
│  ┌──────────┐ ┌───────────┐ ┌────────────┐ ┌───────────┐ ┌──────────┐ │
│  │ M1 auth/ │ │ M2 listing│ │ M3 alloc.  │ │ M4 tasks/ │ │ M6 stats │ │
│  │ users    │ │ service   │ │ engine     │ │ handover  │ │ service  │ │
│  └──────────┘ └───────────┘ └────────────┘ └───────────┘ └──────────┘ │
│  M5 safety rules (deadline guard, reports) used by M2/M3               │
│  audit.log()  ← called by every state change (NFR6)                    │
│  node-cron: expireListings() · releaseHolds() · closeWindows() (FR8)   │
└────────────────────────────────┬───────────────────────────────────────┘
                                 │ Prisma
                        ┌────────▼────────┐
                        │  PostgreSQL 16  │
                        └─────────────────┘
```

**Rule:** routes are thin (parse → validate → call service → respond). All business rules live in services so they can be unit-tested without HTTP. This is also what makes the viva easy: "the overbooking guarantee lives in `reservation.service.ts`, line X."

### Folder structure

```
foodloop/
├─ apps/
│  ├─ api/
│  │  ├─ prisma/ schema.prisma · migrations/ · seed.ts
│  │  ├─ src/
│  │  │  ├─ app.ts  server.ts  config.ts
│  │  │  ├─ middleware/ auth.ts rbac.ts validate.ts error.ts rateLimit.ts
│  │  │  ├─ modules/
│  │  │  │  ├─ auth/        routes · service · tests
│  │  │  │  ├─ users/       (profiles, verification)
│  │  │  │  ├─ listings/
│  │  │  │  ├─ allocation/  scoring.ts · reservation.service.ts · tests
│  │  │  │  ├─ tasks/       (collection tasks + handover)
│  │  │  │  ├─ reports/
│  │  │  │  ├─ notifications/
│  │  │  │  └─ analytics/
│  │  │  ├─ jobs/ expiry.job.ts  holds.job.ts
│  │  │  └─ lib/ audit.ts clock.ts storage.ts codes.ts
│  │  └─ test/ (supertest integration, concurrency test)
│  └─ web/
│     └─ src/
│        ├─ app/ router.tsx  providers.tsx  queryClient.ts
│        ├─ design/ tokens.css  components/ (Button, Field, DeadlineTag, …)
│        ├─ features/ auth · listings · reserve · tasks · handover · admin
│        ├─ pages/ (one per route, thin)
│        └─ lib/ api.ts  time.ts
├─ packages/shared/ zod schemas · enums · types
├─ e2e/ playwright specs
├─ docs/ ROADMAP.md  CONTEXT.md  allocation-justification.md  ERD.png  api.md
└─ README.md  docker-compose.yml (postgres)  .env.example
```

`lib/clock.ts` exports `now()` — every deadline check calls it, never `new Date()` directly. Tests freeze it, which is how you'll demo and test the expiry case.

---

## 3. Data model (Prisma) — refinements to proposal §14

The proposal's entities are right. Additions needed to actually satisfy the FRs/NFRs:

| Entity | Add / change | Reason |
|---|---|---|
| `User` | `status` (`ACTIVE`/`SUSPENDED`), `createdAt` | Admin account management (FR2, stakeholders). |
| `FoodProvider`, `Organization` | `verificationStatus` enum `PENDING/APPROVED/REJECTED`, `verifiedById`, `verifiedAt`, `rejectionReason` | FR2 + audit. |
| `Volunteer` | `capacityKg` or `maxPortionsPerTrip`, `area` | Allocation weight "collection capacity". |
| `FoodListing` | `quantityReserved`, `quantityCollected`, `quantityExpired`, `unit` (portions/kg/items), `timezone`, `city`/`area`, `lat`/`lng` (nullable, future maps), `pickupWindowStart`, `fairShareEndsAt`, `maxPerRequest`, `version` | Track all four quantity buckets (M2); simple area filter instead of maps. |
| `Reservation` | `requesterType` (`INDIVIDUAL`/`ORGANIZATION`), `score`, `status` enum `PENDING_WINDOW/HELD/CONFIRMED/COLLECTED/CANCELLED/EXPIRED/REJECTED`, `needsVolunteer` bool | Supports two-stage allocation. |
| | **DB check constraint** `quantity_available >= 0` and `quantity_reserved <= quantity_total` (raw SQL in migration) | Defence in depth: even buggy code can't overbook. |
| | **Partial unique index** on `(listingId, requesterId)` where status in active states | "No duplicate reservations" (NFR5). |
| `CollectionTask` | `status` enum `OPEN/ACCEPTED/PICKED_UP/DELIVERED/CANCELLED`, `acceptedAt`, `pickedUpAt`, `deliveredAt` | FR6. |
| `HandoverRecord` | store `collectionCodeHash` (not plain code), `attempts` | Code is a secret; rate-limit guessing. |
| **`AuditLog`** (new) | `id, actorId, action, entity, entityId, before JSONB, after JSONB, at` | NFR6 — missing from proposal's entity list. |
| `Notification` | `type`, `link` | In-app only (no email/SMS → no third-party API). |
| `FeedbackReport` | `resolvedById`, `resolution`, `action` (`DISMISSED/LISTING_REMOVED/PROVIDER_WARNED`) | FR9 admin review. |

Indexes: `FoodListing(status, deadline)`, `FoodListing(area, status)`, `Reservation(status, expiresAt)`, `Reservation(listingId, status)`, `CollectionTask(status, volunteerId)`.

**State machines** — draw these in the docs; examiners love them, and they become your enum transitions:

```
Listing:      DRAFT → ACTIVE → (FULLY_RESERVED ⇄ ACTIVE) → CLOSED | EXPIRED | REMOVED
Reservation:  PENDING_WINDOW → HELD → CONFIRMED → COLLECTED
                      ↘ REJECTED   ↘ EXPIRED/CANCELLED (quantity returned)
Task:         OPEN → ACCEPTED → PICKED_UP → DELIVERED   (or CANCELLED)
```

---

## 4. The allocation engine (the part the viva will focus on)

### 4.1 Overbooking guarantee (Objective 2, NFR5)

Every reservation path ends in one atomic statement inside a transaction:

```sql
UPDATE "FoodListing"
SET    quantity_available = quantity_available - $q,
       quantity_reserved  = quantity_reserved  + $q
WHERE  id = $listingId
  AND  status = 'ACTIVE'
  AND  deadline > now()          -- server clock, NFR7
  AND  quantity_available >= $q
RETURNING *;
```

0 rows returned → reject with `409 NOT_ENOUGH_LEFT` or `410 LISTING_EXPIRED`. PostgreSQL row-locks the listing for the duration, so two simultaneous requests for the last portions serialize; one wins, one gets 409. The `CHECK` constraint is the second net.

Release path (cancel / hold expiry / reject) is the mirror UPDATE, also in a transaction, plus an `AuditLog` row.

### 4.2 Weighted fair allocation without breaking "instant" reservations

The proposal wants both weighted scoring *and* immediate reservations — those conflict, because a score only matters when you compare several requests. Resolve it with a two-stage model:

1. **Fair-share window** (default 10 min after a listing goes live, or until 25% of time-to-deadline has passed, whichever is shorter). Requests are recorded as `PENDING_WINDOW`, nothing is reserved yet.
2. **Window close** (cron every minute, or on demand): lock the listing `FOR UPDATE`, score all pending requests, allocate in score order, partially filling the last one if allowed. Winners → `HELD`, losers → `REJECTED` with a reason, everyone notified.
3. **After the window**: open first-come-first-served, but each request is capped at `maxPerRequest` (e.g. 30% of remaining) until the final 25% of time-to-deadline, when the cap lifts to minimise waste.

Score (document each weight in `docs/allocation-justification.md`):

```
score = 0.35·urgencyFit + 0.25·fairness + 0.25·capacityFit + 0.15·typeWeight

urgencyFit   = can this requester collect before the deadline? (1 if pickup ETA ≤ deadline, decays otherwise)
fairness     = 1 − (portions this requester received in last 7 days / cap)   ← stops repeat winners
capacityFit  = min(1, requesterCapacity / requestedQty)                     ← big asks need big capacity
typeWeight   = ORGANIZATION 1.0 · INDIVIDUAL 0.8   (orgs redistribute to many people)
```

Write `scoring.ts` as a **pure function** `scoreRequest(request, listing, history, now) → number`. Pure = trivially unit-tested and you can show a table of inputs/outputs in the report.

For CP3 ("depth of analysis"), compare 5 strategies — FCFS, urgency-only, priority-only, capacity-aware, weighted — by running all five over the same seeded scenario and reporting: portions wasted, Gini coefficient of portions per requester, % of orgs served. A small script `scripts/compare-strategies.ts` produces the table. That turns a design claim into evidence.

### 4.3 Holds

`HELD` reservations get `expiresAt = min(now + 15 min, listing.deadline)`. Requester must press **Confirm pickup** (and choose "I'll collect" or "Need a volunteer") before expiry. `releaseHolds` cron runs every minute and returns quantity. Confirm → `CONFIRMED` → creates a `CollectionTask` (FR6) and a `HandoverRecord` with a 6-digit code.

### 4.4 Handover (FR7)

Provider sees "Enter collection code"; recipient/volunteer sees the code. Provider enters it → `providerConfirmed`. Recipient taps "Received" → `recipientConfirmed`. Both true → reservation `COLLECTED`, listing `quantityCollected += q`. Max 5 code attempts, then lock and notify admin. *(Stretch: render the code as a QR with a client-side QR library.)*

### 4.5 Required tests for this module (Ahmad owns)

- 50 parallel requests for a listing with 10 portions → exactly 10 reserved, 40 get 409, DB invariant holds. (Run against real Postgres, not mocks.)
- Request 1 second after deadline (frozen clock) → 410.
- Hold expires → quantity returns, task never created.
- Same user requests twice → second rejected (unique index).
- Window close with 3 requests > supply → allocated in score order, partial fill correct.
- Scoring function table tests (each weight in isolation).

---

## 5. API surface (REST, `/api/v1`)

| Area | Endpoints (role) |
|---|---|
| Auth | `POST /auth/register` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · `GET /me` |
| Profiles | `PATCH /me/profile` · `POST /me/provider-profile` · `POST /me/organization-profile` · `POST /me/volunteer-profile` |
| Admin – verification | `GET /admin/verifications?status=PENDING` · `POST /admin/verifications/:id/approve` · `…/reject` · `PATCH /admin/users/:id/status` |
| Listings | `GET /listings?area=&category=&dietary=&sort=deadline` (public) · `GET /listings/:id` · `POST /listings` (verified provider) · `PATCH /listings/:id` · `DELETE /listings/:id` (soft remove; blocked if active reservations unless cancelled) · `POST /listings/:id/image` |
| Reservations | `POST /listings/:id/reservations` (recipient/org) · `GET /me/reservations` · `POST /reservations/:id/confirm` · `POST /reservations/:id/cancel` · `GET /listings/:id/reservations` (owner provider) |
| Tasks | `GET /tasks?status=OPEN` (volunteer) · `POST /tasks/:id/accept` · `POST /tasks/:id/picked-up` · `POST /tasks/:id/delivered` · `GET /me/tasks` |
| Handover | `POST /handovers/:id/verify-code` (provider) · `POST /handovers/:id/confirm` (recipient/volunteer) |
| Reports | `POST /listings/:id/reports` · `GET /admin/reports` · `POST /admin/reports/:id/resolve` |
| Notifications | `GET /me/notifications` · `POST /me/notifications/read` |
| Analytics | `GET /admin/stats/summary?from=&to=` · `GET /admin/stats/timeseries?metric=&bucket=day` · `GET /admin/stats/volunteers` · `GET /me/impact` (provider) |

Error format everywhere: `{ "error": { "code": "NOT_ENOUGH_LEFT", "message": "Only 3 portions are left.", "details": {...} } }`. Codes are stable strings the UI maps to friendly copy.

Postman collection lives in `docs/postman/` and is exported at the end of every phase (proposal lists Postman).

---

## 6. Front-end and design direction

### 6.1 Design brief (from the `frontend-design` skill pass)

- **Subject:** surplus-food rescue — time-boxed, physical, local.
- **Audience:** members of the public on phones (recipients, volunteers) + small-business staff at a counter (providers) + one admin at a laptop.
- **Primary job of the UI:** answer *"What's left, where, and how long do I have?"* in one glance, then get a reservation done in two taps.

**The one memorable element: the deadline tag.** Borrowed from the vernacular of food rescue itself — the bright "reduced / use by" sticker slapped on supermarket items. Every listing carries a tag showing portions left and a live countdown; its colour shifts as the deadline approaches (fresh → soon → urgent → gone). It appears on cards, the listing page, the reservation hold timer and the volunteer task — it *is* the brand. Everything else stays quiet.

**Tokens**

| Token | Hex | Use |
|---|---|---|
| `--basil` | `#1E4D3B` | Primary actions, header, provider brand |
| `--leaf` | `#DCEBD5` | Subtle surfaces, selected filters |
| `--crate` | `#F3F5F2` | Page background (cool, cold-chain white — deliberately not cream) |
| `--ink` | `#16201C` | Text |
| `--sticker` | `#FFCE3A` | Deadline tag "soon", highlights |
| `--tomato` | `#D33A2C` | Urgent/expired, destructive actions |

Tag states: fresh = `--leaf` bg/`--basil` text · soon = `--sticker` · urgent (< 30 min) = `--tomato` with white text · expired = grey strike-through. Never colour alone — each state also has an icon and words ("2 h left", "Expires in 18 min", "Expired") for accessibility.

**Type**
- **Bricolage Grotesque** (Google Fonts) — headings and the deadline tag numerals; slightly irregular, friendly, food-market signage feel.
- **Atkinson Hyperlegible** — body and forms; designed for legibility, fits a public, mixed-literacy audience.
- Scale (1.25 ratio): 14 / 16 / 20 / 25 / 31 / 39 px. Tabular numerals for quantities and countdowns.

**Layout**
```
Mobile browse (default)            Desktop browse
┌──────────────────────┐   ┌──────────┬─────────────────────────────┐
│ FoodLoop   [area ▾]  │   │ Filters  │  [tag] Chicken biryani      │
│ [Veg][Halal][Bakery] │   │ □ Veg    │  Karachi Grill · 1.2 km     │
│┌────────────────────┐│   │ □ Halal  │  12 left · 1h 40m           │
││[12 left · 1h40m]   ││   │ Category │─────────────────────────────│
││Chicken biryani     ││   │ Area     │  [tag] Bread loaves …       │
││Karachi Grill · G-9 ││   │ Sort:    │                             │
││[Reserve]           ││   │ deadline │                             │
│└────────────────────┘│   └──────────┴─────────────────────────────┘
└──────────────────────┘
```
Left-aligned throughout; list rows rather than a grid of identical cards (deadline order *is* the information, a list reads it top-down). Cards only where items are genuinely separate objects (volunteer tasks). Rounded corners only on the tag and buttons, not on every surface.

**Motion:** one moment only — when a reservation succeeds, the tag "peels" onto the user's reservation (≈300 ms), showing where it went. Respect `prefers-reduced-motion`.

**Copy rules:** plain verbs, sentence case. Buttons say what happens: "Reserve 4 portions", "Confirm pickup", "Mark as picked up". Errors direct: "Only 3 portions are left. Reserve 3 instead?" Empty states invite action: "No food listed near G-9 right now. Turn on alerts for this area." (alerts = stretch).

Review against the generic default: the first instinct was a green SaaS dashboard with stat cards and a gradient hero. Replaced with the sticker/tag system and list-first layout because they come from the subject's own world and directly serve the "how long do I have" question.

### 6.2 Screens by role (Abdullah owns, ~22 screens)

| Role | Screens |
|---|---|
| Public | Landing (live listing preview + how it works) · Browse · Listing detail · Login · Register (role picker) |
| Recipient / Org | My reservations (with hold timer) · Confirm pickup (self / volunteer) · Handover code · Report listing · Org: request history + received totals |
| Provider | Pending-verification screen · Dashboard (today's listings + reservations) · Create/edit listing (multi-step on mobile) · Listing reservations · Enter collection code · My impact |
| Volunteer | Open tasks (sorted by deadline) · Task detail with status stepper · My tasks |
| Admin | Verification queue · Users · Reports queue · Analytics dashboard · Audit log viewer |

Shared components to build first: `Button`, `Field` (label + error + hint), `Select`, `QuantityStepper`, `DeadlineTag`, `StatusPill`, `EmptyState`, `Toast`, `ConfirmDialog`, `RoleGuard`, `Page` layout.

### 6.3 Front-end rules
- Routes guarded by role (`<RoleGuard roles={['PROVIDER']}>`) — cosmetic only; server enforces (NFR3).
- All timestamps rendered via `lib/time.ts` → `formatInListingTz(iso, tz)` and `countdown(deadlineIso, serverNowOffset)`. Compute `serverNowOffset` from the `Date` response header so the countdown follows the server clock, not the device (NFR7).
- Poll listing quantity every 15 s on detail pages (TanStack Query `refetchInterval`) — cheap substitute for websockets.
- Forms: `react-hook-form` + shared Zod schema resolver.

---

## 7. Phased delivery plan

Each phase: write a short plan with `superpowers:writing-plans` → build test-first with `superpowers:test-driven-development` → review with `superpowers:requesting-code-review` / `code-review` → `superpowers:verification-before-completion` before calling it done → merge via `superpowers:finishing-a-development-branch`. Use one git branch (or `superpowers:using-git-worktrees` worktree) per feature.

### Phase 0 — Decisions & setup (Weeks 1–2 in proposal)
| Who | Tasks |
|---|---|
| Haseeb | Monorepo + npm workspaces; Express skeleton with helmet/cors/error middleware; `docker-compose.yml` for Postgres; Prisma schema v1 (all entities from §3); first migration incl. CHECK constraints; `.env.example` |
| Abdullah | Vite + Tailwind + Router; design tokens (`tokens.css`), fonts, base components (`Button`, `Field`, `DeadlineTag` static) |
| Ahmad | `CONTEXT.md`, ERD diagram, test plan, Vitest + Supertest config, GitHub Actions CI (lint + test on PR) |
| All | Agree D1–D10; branch rules (PR + 1 reviewer); `CLAUDE.md` |

**Exit gate:** `npm run dev` starts web + api + db from a fresh clone; CI green; ERD approved.

### Phase 1 — Auth, roles, verification (M1) — Weeks 1–2
- Register/login/refresh/logout, bcrypt (cost 12), JWT access + refresh cookie, `auth` + `rbac(...roles)` middleware.
- Role-specific profile creation; providers/orgs start `PENDING`.
- Admin verification queue (approve/reject with reason); `requireVerified` middleware on provider/org actions.
- Audit log helper wired into these actions.
- UI: login, register with role picker, pending screen, admin verification queue.
- Tests: wrong role → 403; pending provider can't create listing; tokens expire.

**Exit gate:** each of the 5 roles can sign up; admin approves a provider; pending provider is blocked server-side.

### Phase 2 — Listings & browsing (M2 + M5 part) — Weeks 3–4
- Listing CRUD, image upload (size/type limits), soft delete, status transitions.
- Deadline guard: deadline must be > now + 15 min and ≤ 48 h (configurable); listing in the past can't be created/edited.
- Public browse with filters (area, category, dietary/allergen, sort by deadline) + pagination.
- Report a listing (FR9) — create side only.
- UI: browse list, listing detail, create/edit listing, provider dashboard. `DeadlineTag` gets live countdown.
- Seed script v1: 3 providers, 25 listings across categories with staggered deadlines.

**Exit gate:** provider posts a listing with photo; it appears in browse with a live tag; filter by "Vegetarian" works on mobile width.

### Phase 3 — Reservation & allocation engine (M3) — Weeks 5–6 ⚠ highest risk
- `reservation.service.ts` with atomic UPDATE (§4.1); holds with `expiresAt`; confirm/cancel.
- `scoring.ts` pure function + fair-share window + `closeWindows` job (§4.2).
- `releaseHolds` cron; per-request cap logic.
- Concurrency test (50 parallel requests) in CI against real Postgres.
- `compare-strategies.ts` + `docs/allocation-justification.md` draft.
- UI: quantity stepper + reserve flow, "You're in the queue — allocation at 14:20" state, hold countdown, my reservations.

**Exit gate:** live demo — two browsers race for the last 2 portions, exactly one succeeds, the other sees a clear message; DB totals reconcile.

### Phase 4 — Collection tasks, volunteers, handover (M4) — Weeks 7–8
- Confirm reservation → create task (if volunteer needed) + handover record with hashed 6-digit code.
- Volunteer open-task feed (filter by area), accept (atomic — one volunteer per task), status stepper.
- Handover verify/confirm with attempt limit; on completion update listing collected quantity.
- In-app notifications for: reservation result, hold expiring (5 min), task accepted, handover complete.
- UI: volunteer task list + detail, provider "enter code" screen, recipient code screen, notifications bell.

**Exit gate:** full loop — provider lists → org reserves → volunteer accepts → picks up → provider enters code → org confirms → counted as collected.

### Phase 5 — Expiry, safety, admin, analytics (M5 + M6) — Weeks 9–10
- `expireListings` cron: listings past deadline → `EXPIRED`, remaining quantity → `quantityExpired`, active holds expired.
- Admin reports queue with resolutions; user suspend/reactivate; audit log viewer (filter by entity).
- Analytics SQL (Prisma `groupBy` / raw SQL): totals listed/reserved/collected/expired, rescue rate, daily time series, top providers, active volunteers, avg time-to-collection.
- Charts with **Recharts**; provider "My impact" page.
- Seed v2: 30 days of historical data so charts have shape.

**Skills:** `dataviz` before building any chart (palette, axis, stat-tile rules) — map its palette to the FoodLoop tokens.

**Exit gate:** admin dashboard matches a hand-counted SQL query for the seeded data; expiry case demo works with frozen clock.

### Phase 6 — Hardening, testing, accessibility (Weeks 11–12, part 1)
- Security pass: rate-limit login/register/code-verify, Helmet CSP, CORS whitelist, input size limits, no stack traces in prod responses, IDOR checks (can user X read reservation Y?).
- Playwright e2e for 4 flows: register+verify, reserve race, full handover, expiry.
- Accessibility: keyboard nav, focus rings, labels, contrast, screen-reader names on `DeadlineTag`.
- Responsive check at 360 / 768 / 1280.

**Skills:** `security-review`, `audit-suite:audit-as-backend-eng`, `audit-suite:audit-as-a11y-eng`, `audit-suite:web-design-guidelines`, `audit-suite:make-interfaces-feel-better`, `audit-suite:vercel-react-best-practices` (the React parts apply even without Next), `superpowers:systematic-debugging` for any flaky test.

**Exit gate:** all CI green, zero high-severity findings open, Lighthouse a11y ≥ 95 on browse + listing pages.

### Phase 7 — Documentation, demo, viva (Weeks 11–12, part 2)
- README: prerequisites, `docker compose up -d`, `npm install`, `npm run db:reset` (migrate + seed), `npm run dev`, demo accounts table (NFR8).
- Technical doc: architecture, ERD, state machines, API reference, allocation justification with strategy-comparison table, CP-attribute mapping with evidence links, test report.
- Demo script (10 min): (1) admin approves provider, (2) provider lists food, (3) race for last portions, (4) volunteer handover with code, (5) expiry case with clock skip, (6) dashboard.
- Viva prep: each member explains one module they *didn't* build (proposal §2 promise).

**Skills:** `anthropic-skills:docx` for the technical report, `anthropic-skills:pptx` for the viva deck, `artifact-diagramming` for ERD/state diagrams, `mattpocock-skills:grilling` to rehearse viva questions.

**Exit gate:** a teammate who didn't write the setup clones on a clean machine and runs the demo from the README alone.

### Stretch (only after MVP gate)
QR handover codes · area-based alerts · map view (Leaflet + OpenStreetMap — note this adds a third-party dependency, revisit CP4) · PWA install · websocket live quantities · email notifications.

---

## 8. Cross-cutting checklists

**Security (NFR2, NFR3, NFR4)**
- [ ] bcrypt cost ≥ 12; password min 8 chars
- [ ] Access JWT in memory, refresh in httpOnly + SameSite=Strict cookie
- [ ] `rbac()` on every non-public route; ownership checks in services
- [ ] Zod validation on body, params and query for every route
- [ ] Rate limits on auth + code verification
- [ ] Uploads: mime sniff, 2 MB limit, random filenames, served from a static dir with no execution
- [ ] No secrets in repo; `.env.example` only

**Time (NFR7)**
- [ ] DB columns `timestamptz`; server uses `clock.now()`
- [ ] Every claim/confirm re-checks deadline server-side
- [ ] UI shows times in listing timezone with the zone label

**Audit (NFR6)** — logged actions: register, verify/reject, listing create/update/remove/expire, reservation create/hold/confirm/cancel/expire/reject, task accept/status change, handover confirm, report resolve, user suspend.

**Seed data (NFR8)** — demo accounts per role, a pilot area (e.g. Islamabad sectors G-9, F-7, I-8), one listing expiring 3 min after seed (expiry demo), one listing with 2 portions left (race demo), one pending provider (verification demo).

---

## 9. Compressed schedule (if the clock started at proposal submission)

If the deadline is ~12 weeks after 18 Nov 2026 (≈ 10 Feb 2027), ~8 weeks remain:

| Week (from 15 Dec) | Phases |
|---|---|
| 1 | Phase 0 + Phase 1 |
| 2 | Phase 2 |
| 3–4 | Phase 3 (protect this time — it's the graded core) |
| 5 | Phase 4 |
| 6 | Phase 5 |
| 7 | Phase 6 |
| 8 | Phase 7 + buffer |

Parallelism that makes this work: Abdullah builds UI against a **mocked API** (MSW or a JSON fixtures layer) one phase ahead of the back end, using the shared Zod types as the contract. Ahmad writes the allocation tests in Phase 2 so Phase 3 starts red-to-green immediately.

---

## 10. Risk register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Concurrency bug in reservations | Med | High (core objective) | Atomic UPDATE + CHECK constraint + 50-request CI test |
| Weighted allocation too complex to finish | Med | Med | Ship FCFS-with-cap first (Phase 3 week 1), add window+scoring in week 2; both are valid demo states |
| Front-end blocked on API | High | Med | Mock API layer from shared Zod types |
| Time-zone bugs in demo | Med | Med | One `lib/time.ts`; frozen-clock tests; seed uses relative times |
| Scope creep (maps, QR, websockets) | High | Med | Stretch list is locked until MVP gate passes |
| "Only one person understands module X" at viva | Med | High | Rotate code reviewers; viva drill in Phase 7 |

---

## 11. Skill map — which Claude skill to reach for, when

| When | Skill |
|---|---|
| Starting any feature | `superpowers:brainstorming` → `superpowers:writing-plans` |
| Naming things / glossary | `mattpocock-skills:domain-modeling` |
| Stress-testing a design | `mattpocock-skills:grilling` |
| Any UI screen | `frontend-design:frontend-design` (use the tokens in §6.1) |
| Writing code | `superpowers:test-driven-development` |
| Independent tasks in parallel | `superpowers:dispatching-parallel-agents` / `superpowers:subagent-driven-development` |
| Feature branches | `superpowers:using-git-worktrees` → `superpowers:finishing-a-development-branch` |
| Bugs / flaky tests | `superpowers:systematic-debugging` |
| Before merging | `code-review`, `superpowers:requesting-code-review`, `superpowers:verification-before-completion` |
| Charts | `dataviz` |
| Security / quality audits | `security-review`, `audit-suite:*` lenses (backend, a11y, UX, perf, prod-readiness) |
| Docs & viva | `anthropic-skills:docx`, `anthropic-skills:pptx`, `artifact-diagramming` |
| Project memory for Claude | `init` (CLAUDE.md), `claude-md-management:revise-claude-md` after each phase |
