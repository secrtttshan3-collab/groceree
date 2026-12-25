# A more inviting SearchMy: design

Date: 25 December 2026
Status: approved by the owner on 25 December 2026 ("Build it"), from the drawing and summary shown to them.
Builds on: [the shopper app design](2026-12-25-shopper-app-design.md), whose rules on prices, privacy and offline use all still hold.

## Why

The app works, but nothing in it makes a newcomer want to stay or to post a price. The aim is the first goal set for launch: 20 shoppers posting prices within a month.

What put people off:
- The first screen was an empty box. No prices, and no word on what the app does.
- A price could only be added by making a list and starting to shop. "No price yet" was a dead end.
- Prices from people without an account were never shared, and nothing said so.
- Two items filled two phone screens while shopping, with the price box last.

## What changes

1. **Home (the List tab)** opens with one promise, a search box, common items to tap, and the latest prices. A list already started comes before the prices. Steps for adding the app to the home screen move to the bottom, after the app has shown what it is for.
2. **"Add a price you paid"** is on Home while the list is empty, and on every item under Prices. It opens Shopping with that item ticked and the price box ready.
3. **Shopping asks for the price first**, with the amount right under it. Kind and place are behind "Change details", which starts open when no place is known, because a price without a place is not shared.
4. **After finishing**, a thank-you says how many prices can be shared, what was saved since last time, and offers "Share my prices". Without an account this leads to sign-in, and the question already asked there is still the one that decides. Nothing is shared before that yes.
5. **A market look:** deep green, and prices on yellow tags like the signs at a stall.

## Rules

- Strong contrast, large text, 48 px buttons, nothing shown by colour alone.
- No new packages, fonts or pictures to download. It must still open offline on an old phone.
- Every new phrase is in English, Filipino and Bisaya. A fluent speaker should check the last two.
- At launch there are no prices at all, so every "latest prices" list needs a good empty state.

## Not in this version

Points and ranks (part 3), receipt photos, and showing how many people a price has helped (nothing measures that).

## Approaches

| Approach | Trade-off |
|---|---|
| **A. Change the screens people already use (chosen)** | Smallest change; the tested rules underneath stay as they are |
| B. A separate welcome page and a separate "add a price" form | A clear pitch, but one more step before any price, and a second way to enter prices to keep correct |
| C. New colours only | Quick, but leaves the reasons people don't post |

## Changed from the drawing

The amount bought stays visible with the price. Someone who planned 1 kg and bought 1.2 kg would otherwise share a wrong price per kilo.

## After the first version: plain and professional

The feedback, in order: "the design is too simple, make it more dynamic and fun"; about a loud market stall, "the design is too much, make it more professional but fun"; about a calm version with drawn goods, "the cartoons make it more childish. use real photos"; about a preview with photos, "let us not use it for now"; and then "I think the cartoons should go and make it plain for now but make it professional". How the app works and all its wording stay the same.

- **No pictures.** No drawings, photos or decoration. The only symbols are the simple line icons.
- **Two colours with one job each.** Green is the app and what can be pressed. Yellow is a price.
- **Lists are one panel with thin lines between the rows:** latest prices, search results. The usual things to buy are an even grid of buttons.
- **Shopping shows a plain progress bar,** and the button to see where to buy stays in sight with the number of things on the list.
- **Only the progress bar moves,** and not for people who ask their phone for less motion.
- Still no receipt photos, new packages or fonts.
