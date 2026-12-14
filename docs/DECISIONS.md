# FoodLoop — Design decisions (locked 14 Dec 2026)

Deadline: submission in 3 days (17 Dec 2026). Language: plain JavaScript. Pilot: Islamabad (Asia/Karachi).

## D-1. The flaw in the proposal: "free or affordable food" for "the general public"

**The flaw.** The proposal says food is "free or affordable" and that any member of the public can register freely and reserve it. Taken together that has three holes:

1. **No rule for who deserves free food.** If anyone can claim free food, the fastest people win, which may be resellers or people who don't need it, while the people the platform is for lose out.
2. **No reason for providers to take part.** Free donations give a restaurant nothing back except effort, so many providers would just throw food away as before.
3. **"Affordable" is undefined.** Nobody decides the price, how payment works, or whether the platform handles money (which would mean a payment gateway and much more scope).

**The resolution: two listing types, each with its own recipients.**

| | **Donation** (free) | **Rescue deal** (discounted) |
|---|---|---|
| Price | Free | Provider sets a price at least 50% below normal |
| Payment | None | Cash at pickup. FoodLoop never handles money. |
| Who can reserve | **Priority window (first 60 min or until 25% of time-to-deadline, whichever is sooner): verified organizations only**, allocated by weighted score. After the window: verified orgs, plus individuals capped at **3 portions per day** across all donations. | Any registered user, capped per request (max 30% of what is left, lifted in the last 25% of time-to-deadline). |
| Why | Organizations (food banks, welfare trusts, community kitchens) already verify need on the ground, so FoodLoop leans on them rather than pretending it can verify need itself. The daily cap stops hoarding. | Gives providers a reason to list: they recover some cost. Gives the public cheap food without abusing donations. |

**Provider incentive for donations:** a public impact record (portions donated, meals saved) shown on their profile and in their dashboard.

**Abuse controls (both types):** a no-show (reserved but not collected by the deadline) gives a strike; **3 strikes in 30 days blocks reserving for 7 days**. Users can report listings; admins review.

**How this answers "whom are we giving to?"**: donations go first to verified organizations, which redistribute to people in need, and then in small capped amounts to individuals. Rescue deals go to anyone who pays the reduced price at pickup.

## D-2. "Nobody at 3 a.m. is updating their inventory"

Providers will not babysit the app, so FoodLoop keeps itself correct:

- **Quantities are never edited by hand after posting.** Reservations, cancellations and expired holds move portions automatically.
- **Recurring listings.** A provider saves a template such as "every day, 22:00, ~20 bread loaves, pickup until 23:30". It posts itself as a *draft* at the set time; the provider only has to confirm or adjust it. Unconfirmed drafts never go public.
- **Auto-close.** At the deadline, the listing closes and anything left is recorded as expired, with no action needed.
- **No-show release.** A confirmed reservation not handed over by the deadline is marked a no-show and counts as a strike.
- **Quick repost.** "Post again" copies a previous listing so posting takes about 20 seconds.

## D-3. Scope cuts for the 3-day deadline

Kept: everything in the proposal's MVP line, plus D-1 and D-2.
Cut / stretch: QR codes (a 6-digit code is used instead), maps, websockets, email/SMS, image upload beyond one optional photo.
