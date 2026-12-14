# How FoodLoop shares out food

This note explains the allocation and reservation design (proposal objectives 2, 3 and 5, CP2 and CP3).
The decisions behind it are recorded in [DECISIONS.md](DECISIONS.md).
The code is in `apps/api/src/modules/allocation/`. The rule values live in `packages/shared/src/constants.js` (`RULES`).

## 1. Two kinds of listing

| | Free donation | Rescue deal |
|---|---|---|
| Price | Free | At least 50% below the normal price, paid in cash at pickup (FoodLoop handles no money) |
| Who can reserve first | Verified welfare organizations, during a priority window | Anyone registered, straight away |
| Limits | Individuals: 3 free portions a day across all donations | No daily limit |
| Per-request cap | 30% of what is left (individuals), 60% (organizations) | 30% of what is left |

The split exists because the two groups need different things. Welfare organizations feed many people and should get first claim on free food. Individuals are better served by cheap food they can always buy than by competing with food banks for free portions.

## 2. The strategies we compared

| Strategy | Fair? | Cuts waste? | Simple? | Problem |
|---|---|---|---|---|
| First come, first served | No: the fastest phone wins every time | Yes | Very | The same regulars take everything |
| Urgency only | n/a, it ranks listings, not people | Yes | Yes | Says nothing about *who* should get food |
| Priority by type only | Partly | Partly | Yes | The same large organization wins every time |
| Capacity-aware only | Partly | Yes | Medium | Ignores who already received food |
| **Organizations-first window scored by weight, then first come first served with a cap** (chosen) | Yes | Yes | Medium | Individuals wait up to an hour for donations |

## 3. Lifecycle of a donation

```
posted ──► priority window ──────────► open to everyone (capped) ──► last 25% (cap lifted) ──► deadline
           organizations only, queued   first come, first served
           (60 min, or 25% of the time to the deadline, whichever is sooner)
```

- **Priority window.** Requests from verified organizations are queued, not served. Individuals see when the listing opens to them.
- **Allocation.** When the window ends (the job checks every 30 seconds), the queued requests are scored and served best-first. The last winner may get part of what it asked for. Anyone not served is told why and can still request what is left.
- **Open stage.** Requests are served immediately, first come first served, within the per-request cap. Individuals also have their 3-a-day limit for free food.
- **Final 25% of the listing's life.** The per-request cap is lifted: anything left would otherwise be thrown away.

Rescue deals have no priority window: they open to everyone with the 30% cap, and the cap lifts in the last 25%.

## 4. The score (priority window only)

```
score = 0.35 × reach + 0.25 × fairness + 0.25 × capacityFit + 0.15 × reliability
```

| Part | Formula | Why this weight |
|---|---|---|
| reach | `1` if the organization is in the pickup's area, otherwise `0.6` | Food that can be collected before the deadline is food that gets eaten. Distance is the biggest risk. |
| fairness | `1 − min(1, portions collected in the last 7 days ÷ 60)` | Spread food across organizations instead of feeding the same one every night. |
| capacityFit | `min(1, capacity ÷ requested)` | An organization asking for more than it can carry risks leaving food behind. |
| reliability | `1 − min(1, no-shows in the last 30 days ÷ 3)` | Food held for someone who never comes is food wasted. |

Ties go to the earlier request. In the demo, Hope Community Food Bank (I-8) asks first for 25 portions of the biryani, and Rizq Community Kitchen (G-9, same area as the restaurant) asks for 20. Rizq scores 0.75, Hope 0.61, so Rizq gets all 20 and Hope gets the remaining 20 of its 25.

## 5. No overbooking, even under simultaneous requests

Every reservation runs one conditional statement inside a transaction:

```sql
UPDATE "FoodListing"
SET "quantityAvailable" = "quantityAvailable" - $qty,
    "quantityReserved"  = "quantityReserved"  + $qty
WHERE id = $id AND status = 'ACTIVE' AND deadline > $now AND "quantityAvailable" >= $qty
```

PostgreSQL locks the row while this runs. If two people ask for the last portions at the same moment, the second statement waits, re-checks `quantityAvailable >= $qty` against the new value, and matches 0 rows. That person gets a clear `409 NOT_ENOUGH_LEFT`. Allocation locks the listing with `SELECT … FOR UPDATE` while it shares out the queue, and the daily donation limit is re-checked under a lock on the person, so two quick requests to different listings cannot slip past it.

Database rules are a second safety net (in the migrations):
- `quantityAvailable + quantityReserved + quantityCollected + quantityExpired = quantityTotal`, and no quantity is negative.
- A rescue deal's price is at most half its normal price.
- A partial unique index allows only one active request per person per listing.

The test *"30 people racing for 10 portions: exactly 10 win"* fires 30 requests at once against the real database.

## 6. Holds, handover, expiry and no-shows

| Situation | What happens (scheduled job, every 30 s) |
|---|---|
| Held but not confirmed within 15 min (never past the deadline) | Hold expires, portions go back on the shelf |
| Confirmed pickup | A 6-digit collection code is issued. The provider types it in; the recipient taps "I received it". Only when both have confirmed is the food counted as collected. Five wrong codes lock the handover and alert an admin. |
| Listing deadline passes | Listing `EXPIRED`, unclaimed portions recorded as expired, queued requests rejected |
| Confirmed pickup not collected 30 min after the deadline | Reservation `NO_SHOW` (a strike), portions recorded as expired |
| 3 strikes in 30 days | Reserving is blocked for 7 days. An admin can clear the strikes after a genuine mistake. |

All deadline checks use the server clock (`lib/clock.js`), never the user's device (NFR7). Every API response carries the server time, so countdowns in the browser follow it too.

## 7. Problems from real life: "nobody updates inventory at 3 a.m."

Providers are busy at closing time. The design never depends on them opening the app at the right moment:

- **Recurring templates post drafts.** A bakery says once: "every night at 22:00 we usually have about 20 loaves". At that time the server posts a *draft* listing in the provider's time zone and notifies them. The provider checks the number and taps Publish. A draft nobody publishes never goes public and lapses at its deadline, so a closed shop never advertises food that isn't there.
- **"Post again".** Any earlier listing can be copied as a new draft in one tap.
- **Counts update themselves.** Reservations, handovers, expiry and no-shows all move portions between buckets. Providers only correct the total ("only 5 left"), and can never go below what is already reserved.
- **Ghost listings pause themselves.** If 2 people who actually reserved report "the food was not there", the listing is paused and the provider is asked to check. Reports from people who never reserved do not count, so nobody can sabotage a listing.
- **Provider not at the counter.** The collection code means whoever is on shift (on the shop's shared FoodLoop login) can hand food over safely without knowing the recipient.
- **No-shows.** Strikes and the 7-day block stop people from reserving food they don't collect.
