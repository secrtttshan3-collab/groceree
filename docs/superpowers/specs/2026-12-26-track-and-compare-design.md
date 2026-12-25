# Track and compare your shopping: design

Date: 26 December 2026
Status: approach and design approved by the owner in conversation on 26 December 2026
Builds on: `2026-12-25-shopper-app-design.md`

**[my call]** marks a detail Claude settled that the owner hasn't discussed yet. All prices in the examples are made up.

## What this is and why

The shared prices only work if shoppers record what they bought. Today that takes effort and gives little back: a total, a price per kilo, "last time" and a weekly total.

The owner's framing: an advanced grocery and errands list that tracks spending, where shoppers can also see what others paid for about the same kind of product. Later, store owners can add their own prices to advertise their store.

Tracking and comparing your own runs is useful from the second receipt, even if nobody else uses the app. Shared prices build up as a side effect.

## Goals

1. A new visitor can tell what the app is for from the first screen.
2. A shopper can see why one run cost more or less than an earlier one.
3. A shopper can see what they spend in a month.
4. Recording a regular shop takes less typing.
5. Personal tracking still leads to shared prices.

## Not in this version

- Store owners adding their own prices. This is part 2 of the first design: see [stores and points](2026-12-25-stores-and-points-design.md). A price tip on a receipt says when the store itself posted the price.
- Budgets, charts and spending categories. Wait until people ask.
- Points, ranks and prizes. These are part 3, in the same document.
- Comparing with other people's runs. Receipts are private.
- Counting how many people used someone's price. That would need tracking.

## What would make it a failure

- It says prices went up when the shopper only bought more.
- An old price is shared as if it were new.
- The numbers in a comparison don't add up.

## Approaches considered

| Approach | Good | Trade-off |
|---|---|---|
| **A. Track and compare your own runs (chosen)** | Useful to one person from the second receipt; needs no new data and no server change | Someone can track without ever sharing, so the receipt must also lead to sharing |
| B. A receipt that rates each price against the usual one | Shows the value of shared prices directly | Shows nothing until an item has three current prices, so it is empty at launch |
| C. Points or cash for each price | Easy to explain | Rewards made-up prices, and public ranks would show who is posting |

The owner chose A. One piece of B stays: the price tips on a receipt.

## How it works for a shopper

### 1. The pitch

> **Your grocery and errands list that tracks what you spend.**
> Compare your shopping runs, and see what others paid for similar items.

It is the heading of the List page until something is on a list or receipt; after that, an empty list says "Know the price before you go", from the [inviting design](2026-12-25-inviting-design.md) **[my call]**. It is also in link previews, in the home-screen app's description, and on the poster. "Advanced" is left out of the public wording because it can sound like hard work **[my call]**. "Errands" covers the market, shops and services such as a haircut.

### 2. Compare with an earlier receipt

```
Compare with  [ 20 Dec 2026, Total ₱740  v ]

This time you spent ₱72 more.
  How much you bought: ₱76 more
  Different items: ₱4 more
  Prices: ₱8 less

Pork, Belly: ₱365 per kilo, was ₱380 per kilo
Rice: ₱48 per kilo, was ₱46 per kilo
Only on this receipt: Laundry soap
Only on the earlier receipt: Onions
```

The newest receipt shows this straight away. Older ones show it after tapping "Compare with an earlier receipt" **[my call]**. It starts with the receipt just before, and the shopper can pick any earlier one. The first receipt has nothing to compare with, so it shows nothing.

### 3. Monthly totals

"This month: ₱3,240" sits at the top of Receipts. Tapping it shows earlier months **[my call on the layout]**. Weekly totals stay as they are.

### 4. Buy these again

One button on a receipt puts its items, amounts and places on the open list and opens the List page. Prices are never copied.

### 5. The link to shared prices

- Under an item, when the same kind costs less elsewhere: "Next time: ₱6 less at Dry goods, Stall 22", with the size and age of that price.
- Otherwise, when a similar product costs less: "Similar at Meat, Stall 9: Pork, Ribs, ₱320 per kilo", also with size and age.
- On a receipt kept only on this phone, after "Sign in to keep it": "Once you sign in, you can also share its prices to help other shoppers."

## The rules that matter [my call]

### Comparing two receipts

- Items match when the item, kind and type of unit are the same, after following names the owner has merged. Eggs by the piece and eggs by the kilo count as different items.
- If an item is on a receipt twice, the two are added together and its price is the average paid.
- For an item on both receipts, the price part is the change in unit price times the amount bought this time. The rest of its change is the amount part.
- An item on only one receipt goes under "Different items".
- An item with a blank price on either receipt is left out of the whole comparison and named: "Not counted, because a price is blank". If that leaves nothing to count, no difference is shown.
- The three parts always add up exactly to the difference shown. A part that is zero is hidden.
- Bundles and piles keep the "sizes vary" label.

### Buy these again

- An item already on the open list, with the same kind, is not added twice.
- A place that has been hidden is left blank.
- Nothing arrives ticked, so no shopping day is started.

### The price tips

- **Same kind** means the same item, kind and type of unit. Only this one says how much less it would cost. It never points to the place they just bought from.
- **Similar** means another kind of the same item, in the same type of unit: pork ribs for pork belly, or regular milled rice for well-milled. It names the product and its price and never claims a saving, because a cheaper cut is not the same thing for less. It can be at the same place.
- An item shows one tip at most, and the same kind comes first.
- Neither uses bundles or piles, expired prices, hidden names or places, or a price this shopper marked as wrong.
- Both disappear once the shopper's own price has expired, because comparing an old price with today's would mislead.
- Both are hidden when the difference, for the amount bought, is under ₱1.

To see every kind and place for an item, cheapest first, the shopper uses the Prices page, which already does this.

## Constraints

- Everything is worked out on the phone, so it works without a signal. Nothing new is stored or sent, and the database does not change.
- All wording is in English, Filipino and Bisaya. Claude drafts it, and a fluent speaker checks it before launch.
- The rules from the first design still hold: large text and buttons, nothing shown by colour alone.

## What must be tested

- The example above, to the peso, and that the parts add up when prices don't divide evenly.
- Blank prices, an item bought twice, merged names, different units.
- "Buy these again" copies no price, no tick and no duplicate.
- A saving is only ever shown for the same kind, a similar kind is named, and neither tip uses an expired price.
- The pitch goes away once something is on a list.

## Left to the builder

Layout beyond the sketches, and file structure.
