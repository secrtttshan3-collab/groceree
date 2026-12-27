# The Price board look: design

Date: 27 December 2026
Status: built, waiting for the owner's opinion.
Replaces: [the Bayong look](2026-12-26-bayong-look-design.md), and a "Wallet" look that was built the same day and rejected: "the design is bad. very AI slop. check apps with better, sleek, and professional and learn from it".

## What was learned from real apps

Looked at the App Store screens of 15 apps, among them Trolley, GasBuddy, Instacart, Picnic, Wise, Monzo, Mercury, Things 3, AnyList, Citymapper, Flighty and Grab.

| They do | Wallet did | Now |
|---|---|---|
| Rows straight on the page, close together (Things, Trolley) | A rounded white card round everything | No cards. A thin line between rows, a thick grey rule between parts of a page |
| Prices in one column, with the unit small under them (Trolley, GasBuddy) | Amounts in different places | Every amount ends at the right edge |
| One owned colour, as a solid block (Grab, Monzo) | Bright blue on buttons, text and a gradient | Aubergine: the header with its search, and the one button to press next |
| Lowest, highest and how far apart (GasBuddy) | A list only | A scale over an item's prices, with a dot for each |
| A price on every row of a list (Trolley, Instacart) | None on the shopping list | "from ₱360 per kilo" under each thing on the list |
| A flat bar of tabs from edge to edge, and a small page title (all) | A floating dark pill, and a 34 px title | Both as in those apps |

## The look

The app is the **price board** of a public market.

- **Aubergine** `#4a1942`, **mango** `#ffcd38`, black, white, and greys `#595959`, `#e0e0e0`, `#f0f0f0`.
- **Mango marks only what costs less:** the lowest price, or what is saved. Never decoration, and always beside a word or at the top of the list.
- **Amounts** are narrow and heavy, with a small raised ₱, as on a stall's price card.
- **Corners:** 8 px for what is pressed or typed in, 3 px for a price card, none for bars. The only shadows are on the map.
- **The app icon** is a mango price card with a ₱ on aubergine.
- **"Looks wrong"** is a flag, and "Remove" a cross. Both keep their names for screen readers.
- **Lettering:** Archivo, which has a real ₱ and a narrow width for prices. It comes with the app (176 KB, SIL Open Font License), so it works offline.

## Pieces from the market

Added the same day, when the owner asked: "add element designs that elevates the look". Each one tells the shopper something, except the woven edge.

- **Woven edge**, as on a banig: where the block of colour ends. A weave behind the whole block was tried and dropped, because it ran behind words.
- **Price card** with a hole for the string: the lowest price, and what is saved.
- **Weighing beam** over an item's prices: a dot for each price, marks at round amounts, and a pointer under the usual price, which needs three prices.
- **Route:** the stops of a trip as numbered points on a line.
- **Paper receipt:** torn ends, and dots from each thing to its price.
- **Month columns:** the last six months, once two of them have shopping. The amounts are in the list that unfolds.

## Rules kept

Strong contrast, 48 px to tap, nothing shown by colour alone, no cartoons or photos of food, all three languages, works offline. Only the progress bar moves.
