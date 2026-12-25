# Stores, and points and ranks: design (parts 2 and 3 of 3)

Date: 25 December 2026
Status: the owner asked for "the remaining stages" and chose the two points marked **[owner]**. Everything else is **[my call]**.
Builds on: [the shopper app design](2026-12-25-shopper-app-design.md), whose rules on prices, privacy and languages all still hold.

## Part 2: stores post their own prices

**Free for stores, with nothing about money built yet [owner].** Nobody pays for something shoppers do not use yet.

### How it works

1. Under **Account**, "Do you run a stall or shop?" opens **My store**. It needs sign-in.
2. The person picks their stall or shop, or adds it, and asks to post for it.
3. The page shows a **4-character code**. The owner of SearchMy visits the stall, sees the same code on the phone there, and taps **Approve** on the owner page. This proves who is behind the counter without collecting a name or phone number.
4. Meanwhile the store can already type its prices. Nobody else sees them until it is approved.
5. "All my prices are still right today" renews every price with one tap, because fresh food prices expire after 7 days.

### Rules

- A store's price is always labelled **"posted by the store"**. A shopper's stays "bought".
- Store prices count in Prices, the map and trips, and expire like any other price.
- For the same item, kind, unit type and place, the newest price is used. **On the same day, what a shopper really paid beats what the store says.**
- Anyone signed in can mark a store's price "looks wrong", with the same effect as for a shopper's price. Changing a price starts it fresh.
- A price less than half or more than double the usual one is asked about before saving, as for shoppers.
- One store for each account, one approved store for each place, and up to 300 prices for each store.
- The owner can remove a store. Removing it, or deleting the account, removes its prices.
- Posting needs a signal. Reading the prices does not.

### How it is stored

A store's price board is a row in `lists` with `store_place` set. There, `shared` means "approved". Its prices are rows in `lines` with `posted_on` set. So reports, hiding, merging and the public view treat both kinds of price the same way.

## Part 3: points and ranks

**Only the person sees their own points and rank [owner].** No names or nicknames are shown to anyone.

- **One point for each shared price that others can see.** The same thing at the same place on the same day counts once. A price that is hidden, made private or marked wrong by two people stops counting.
- Points are counted from the receipts each time, never stored, so they cannot drift from the truth.
- A store's own prices earn nothing.
- **Titles by total:** Newcomer, Price spotter (10), Suki (50), Market expert (200).
- **This month:** "Your place this month: 3 of 24", among people who shared a price this month.
- Shown on **Account**, with a link from the thank-you after shopping.

## Not in this version

- Payments, fees, ads and paid spots.
- Several stores on one account, several people on one store, stock levels and opening hours.
- Photos. These came later: see [photos of stalls and shops](2026-12-26-stall-photos-design.md).
- Public leaderboards, badges, streaks, and extra points for prices that are missing or old.
