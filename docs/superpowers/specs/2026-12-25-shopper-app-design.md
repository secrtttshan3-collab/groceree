# Shopper app: design (part 1 of 3)

Date: 25 December 2026
Status: approved by the owner on 25 December 2026
Working name: SearchMy (taken from the project folder; easy to change)

**[my call]** marks a choice Claude made that the owner hasn't discussed yet. On a heading, it covers the whole section except where noted. All prices in the examples are made up.

## What this is and why

Before an errand, a shopper wants to know the best way to buy a list of things: where each item is cheapest, and whether the stops are close enough together to be worth it. Online stores make this easy. Local markets don't, because the prices aren't published anywhere.

This app is a Waze for local markets. Shoppers record what they paid, and those records become the prices everyone else can compare.

It starts in one place: the owner's town public market and the shops around it. Shoppers post the first prices. What makes them bother is their own record: the list they shopped from becomes their receipt.

## Goals

1. A shopper can turn a list into a trip, choosing between price and number of stops.
2. A shopper gets a useful personal receipt even if nobody else uses the app.
3. Every shared receipt adds to the prices with no extra typing.
4. Someone can go from scanning a poster to seeing prices without making an account.

**How we'll know it works [my call]:** within a month of launch, at least 20 shoppers have posted prices, and most items on the owner's own weekly list have a recent price.

## Not in this version

- Stores posting their own products. This is part 2: see [stores and points](2026-12-25-stores-and-points-design.md). Making money is not built.
- Points and ranks. This is part 3, in the same document.
- Paying, ordering, delivery, or hiring someone to run an errand.
- More than one market.
- Reading paper receipts with the camera, alerts, and sharing a receipt with someone else.

## What would make it a failure

- It sends someone across town for a price that is no longer true.
- Entering what you paid is so slow that people stop doing it.
- One shopper can see what another shopper bought.

## Approaches considered

| Approach | Good | Trade-off |
|---|---|---|
| **A. Website that works like an app (chosen)** | Opens from a link or QR code; one version for Android and iPhone; shared prices from day one | Not in the app stores; more limited alerts on iPhone |
| B. App from the app stores | Looks more official; better alerts and background features | Every shopper must install it first; store fees and reviews |
| C. Private notebook first, sharing later | Smallest to build; no accounts | Only compares your own prices, which loses the point of the idea |

The owner chose A. The first challenge is getting shoppers in one market to try it, and scanning a code is easier than installing an app.

## How it works for a shopper

### 1. Make a list

Type an item and pick it from the suggestions, then set how much. Each item is either **any kind** ("pork") or **a specific kind** ("pork belly"). Any kind is the starting choice. There is one open list at a time **[my call]**.

### 2. See trip options

A **stop** is either the whole public market or one shop **[my call]**. Going to three stalls inside the market is still one stop, because they are a short walk apart. Inside the market, the app names the cheapest stall for each item.

```
Pork belly 1 kg, rice 5 kg, eggs 12, laundry soap 1

ONE STOP     Public market                    766
TWO STOPS    Market + Shop A, about 300 m     739   saves 27
CHEAPEST     Market + Shop A + Shop B         727   saves 39
```

Tapping an option shows the stops in order and what to buy at each one. Inside the market, things are in walking order: by section, in the order of the owner's section names, then by stall. Tapping a stop opens directions in the phone's own map app.

When nothing on the list has a price yet, the page says so and leads on to shopping, so the shopper's own prices become the first ones.

### 3. Shop and tick things off

```
PUBLIC MARKET
[x] Pork belly   1.2 kg   paid 438   Meat, Stall 9     365 per kilo
[ ] Eggs         12       paid ___   Dry goods, Stall 22
```

The stall is already filled in from the trip and can be changed. The shopper enters how much they bought and the total they paid, after any haggling. The app works out the price per kilo. Items that weren't on the list can be added.

The price to expect stays in sight before and while the shopper types what they paid, so they know what to haggle for. How much is paid so far, and about how much the rest will cost, stays at the top of the screen. Each thing bought folds into one line when the next one is ticked. The kind stays next to the price, because "pork" for 380 tells others little without the cut.

The price can be left blank; that item stays on the receipt but isn't shared. The date is today unless the shopper changes it to an earlier one. When they finish, anything not ticked moves to a new list **[my call]**.

### 4. Get the receipt

```
25 Dec   Public market, Shop A
Pork belly     1.2 kg    438    365 per kilo   (last time 380)
Rice           5 kg      240     48 per kilo
Eggs           12         96      8 each
Laundry soap   1          38
TOTAL                    812          This week: 1,240
Personal record, not an official receipt
```

Past receipts are listed by date with weekly totals. A shopper can fix or delete a receipt, and the shared prices from it change to match.

### 5. Look around without a list

- **Prices:** search for an item and see every kind and place, cheapest first, with how long ago each was bought.
- **Map:** the market and nearby shops as pins. Tapping one shows its latest prices.

## The rules that matter

### Comparing prices

- Items compare by **general name**, with the kind underneath: "pork" covers ribs and belly. Services work the same way: "haircut" covers men's and kids'.
- All prices are in Philippine pesos (₱).
- Prices are converted to one kilo, one litre, one piece, one bundle (tali), one pile (tumpok), or one visit. Only prices in the same type of unit are compared. Bundles and piles can't be converted to kilos or to each other, so the app labels them "sizes vary".
- Shoppers can enter amounts the way the market says them, and the app converts: a guhit is 100 grams, a dozen is 12 pieces **[my call, owner to confirm]**, a lapad is 375 mL **[owner confirmed]**.
- Each price also shows the size it came from ("5 kg for 240"), because a sack price may not apply to one kilo.
- A price posted without a kind counts for "any kind" but never for a specific one.

### Languages [the three languages are the owner's; the details are my call]

- The app is in **English, Filipino and Bisaya**. It opens in the phone's language if that is one of the three, otherwise in English. A language switch is always visible.
- **One item has one record with a name in each language.** Rice, bigas and bugas are the same item, so their prices are compared together. So are garlic, bawang and ahos.
- Search finds an item by its name in any of the three languages, whichever one the app is showing.
- An item added by a shopper has just the name they typed, shown to everyone, until the owner adds the other names. If the item already existed under another language, the owner merges the two.
- Stall names, shop names and kinds are shown as typed and not translated. The starter list's kinds are the exception and have all three names.

### Which price counts [my call]

- For each item, kind, unit type and place, the price with the newest bought date is the one used.
- Prices expire for trip planning after **7 days for fresh food, 30 days for packaged goods, and 90 days for services**. Expired prices still appear under Prices, greyed out and marked "old".
- Each price says how long ago it was bought. Shoppers are the only source in this version.

### Planning trips [my call on the details]

- **One stop** is the stop that has the most items on the list. If several tie, the lowest total wins, counting a ride if the shopper allows location and the stop is too far to walk.
- **Two stops** uses the same rule for pairs; if totals also tie, the closer pair wins. It appears only if it saves more than the ride there, or finds more items than one stop.
- **Cheapest** buys every item at its lowest price, whatever the number of stops, but leaves out a stop that saves less than the ride there. If prices tie, it uses a stop already on the trip. It is hidden if it matches an option above.
- **A ride** is counted between stops more than 500 m apart, at ₱20. It only decides which trips are shown and is never added to a total.
- A price for 10 kilos, 10 litres or 24 pieces or more counts only for someone who wants at least as much, because one kilo cannot be bought at a sack's price.
- A price under half the usual one is taken for a mistake and not planned with, once there are at least three current prices.
- When a line is for any kind, the trip says which kind its total uses.
- An item is offered only in the units it is sold in: fresh food by weight, piece, bundle or pile; packaged goods by weight, volume, piece or bundle; services by visit.
- Items with no current price anywhere are listed as "no price yet" and left out of every total. The app never guesses a price.
- If an option is missing items another one has, it says which ones, and no saving is shown, because the totals aren't comparable.
- Distances are straight lines and labelled "about". They start from the shopper if they allow location, or from the first stop if they don't.

### Keeping shared data clean [my call]

- Adding an item, kind, stall or shop shows similar existing names first, so duplicates are less likely.
- A stall needs a section plus a name or number. A shop needs a name and a pin, set by "I'm here now" or by tapping the map. Shops must be within 3 km of the market.
- Once an item and kind has at least three current prices, the app compares each new one with the middle price. If it is less than half or more than double, the app asks "Is that right?" before saving. This catches typing mistakes.
- The server checks again, so tapping "yes" is not enough. A price under half or over double the usual one is not shown to others until someone else pays about the same there, or the owner says it is right. The price before it at that stall stays up meanwhile. "Usual" is the middle of what each person last paid, one each, among at least four people. With fewer, nothing is held back, and an odd price can still get through. When prices really change, the new ones show once half the people pay them.
- Prices a store posts itself are not held back like this, because the owner approved the store.
- Anyone signed in can mark a price "looks wrong". Two different people doing so hides it from everyone else until the owner checks it, unless it is close to the usual price. Then it stays up, and the owner still hears of it.
- One person can share up to 100 prices a day.
- The owner gets one private page showing new names, new places, reported prices and prices held back, with buttons to rename, merge, hide or restore. Without it, duplicate names would slowly break the comparisons.

### Accounts and privacy [my call, except that looking is open and posting needs sign-in]

- Looking at prices, making lists, planning trips and keeping receipts on the phone need no account.
- Sharing prices, reporting a price, adding places or names for everyone, and using a second phone need sign-in. A stall or item typed by someone not signed in stays on their phone until they sign in.
- Sign-in is a **6-digit code sent by email**. Google sign-in is blocked when a link opens inside another app such as Instagram, which is a likely way for people to arrive. Text messages cost money for every code.
- Receipts are private. A shared price shows the item, kind, place, amount, price and date. It **never shows who bought it or what else was on the same receipt**.
- Prices are shared by default once signed in, and any receipt can be switched to private.
- When someone signs in for the first time, the receipts already on their phone are added to their account. The app asks before sharing those older prices.
- The shopper's location is used only on their phone and is never sent or saved. The one exception is a new shop's pin, which the shopper confirms.
- Deleting an account deletes its lists and receipts. Prices already shared stay, with nothing linking them to that person.

### Poor signal and phone storage

- After the first visit, the app opens without a connection and shows the last prices it loaded, with a note saying when that was.
- Lists and receipts save on the phone straight away and are sent when the signal returns. Sending the same receipt twice must never create two.
- Mobile data costs money. A change sends only that change and looks at the open list. All prices and old receipts are fetched again when the app opens, or when those on the phone are more than 5 minutes old.
- If a page stops working, the app says so, offers to try again, and offers an email to the owner with the error already in it. Nothing is reported by itself, and the shopper can read the email before sending it.
- iPhones can erase what a website has saved after about 7 days without a visit, unless it's on the home screen. The home-screen version may also start empty instead of copying what was in the browser. So anyone not signed in sees "This receipt is only on this phone. Sign in to keep it", and sees it again before adding the app to the home screen.
- When the link is opened inside another app, such as from a group chat, the home-screen option may be missing. The app then shows how to open it in the phone's normal browser **[my call]**.

## Constraints

- Runs on ordinary, older Android phones and on iPhones, in a normal browser.
- Readable outdoors and usable with one hand: large text, large buttons, strong contrast, and nothing shown by colour alone.
- Running costs stay close to zero while there is one market **[my call]**.

## How it's built [my call]

- **App:** TypeScript, React and Vite, set up to install on the home screen and open offline. The trip planner runs on the phone, so it works without a signal.
- **Shared data and sign-in:** Supabase (a hosted Postgres database). Its access rules keep receipts private. Public prices come through a view that leaves out the person and the receipt.
- **Map:** Leaflet with OpenStreetMap, including the required credit. Its free map images are not for heavy use, so the source must be easy to swap.
- **Hosting:** a free static host that allows commercial use.

**Needed before launch:**

- A web address of its own. It goes on the printed poster, and the sign-in emails are sent from it.
- A separate email-sending service. Supabase's built-in one only sends to the project's own team, at two emails an hour.
- A decision on the database plan. Supabase pauses free projects after about a week of low activity. That's fine while building, but risky for a quiet launch.
- A short privacy notice in all three languages, saying what is kept and how to delete it. The app stores email addresses and shopping records, so the Philippines' Data Privacy Act of 2012 applies. The owner should confirm what it requires of them.
- A fluent speaker's check of the Filipino and Bisaya wording. Claude drafts it, but shouldn't be the last to read it.

### What gets stored

| Thing | Holds |
|---|---|
| Item | general name in each language, other names for it, type (fresh, packaged, service), usual unit |
| Kind | item, name (in each language for the starter list) |
| Place | stall or shop, name or number, section (stalls), map position (shops) |
| List / receipt | owner, date, private or shared, finished or not. A receipt is a finished list, not a separate copy |
| Line | item, kind or any, amount wanted, amount bought, unit, total paid, place |
| Price report | line, who reported it |

Shared prices are read from the lines of shared, finished receipts, so correcting a receipt corrects the price. When an account is deleted, its shared lines are kept with the owner removed, and everything else is deleted.

## What must be tested

- Trip planning: one stop, two stops, cheapest, ties, missing items, expired prices.
- Unit conversion, and never comparing kilos with bundles or piles.
- Searching "rice", "bigas" or "bugas" finds the same item in every language setting, and no screen is missing a translation.
- One shopper cannot read another's lists or receipts, and shared prices never reveal who posted them or which receipt they came from.
- A receipt saved offline and sent twice appears once.
- A full errand on a real Android phone and a real iPhone, including with the signal off, and adding the app to the home screen.

## Left to the builder

Visual style within the constraints above, screen layout beyond the sketches, wording, animations, file structure, and how data is stored on the phone.

## What the owner sets up before launch

None of this holds up building. Until it's done, the app runs on a made-up test market.

- **The market:** its name, its pin on the map, and the names of its sections. These are settings, so the town isn't fixed in the code.
- **The starter list:** Claude drafts about 100 common items with names in all three languages, and the owner corrects it.
