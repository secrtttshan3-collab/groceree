# Brands: design

Date: 26 December 2026
Status: approved by the owner on 26 December 2026 ("Yes, build it")
Builds on: [adding foods and translations](2026-12-26-add-foods-and-translations-design.md)

**[owner]** marks what the owner asked for or chose. Everything else is **[my call]**.

## What this is and why

"If I want to add Ganador, which is a brand of rice, I can pick rice after it" **[owner]**.

The app could already store this as a kind of rice, but the only way in was a button about cuts of meat. "Packaged goods" looked right instead, and made Ganador a product of its own that never compares with other rice.

## Approaches

| Approach | Good | Trade-off |
|---|---|---|
| **A. The brand takes the kind's place: "Rice, Ganador" (chosen by the owner)** | One extra tap; no database change; comparing, tips, trips and the owner page work as they are | A brand and a kind are not recorded separately, so a brand's own types are typed in full: "Ganador Brown" |
| B. Brand and kind recorded separately | More exact | One more question for each item, a database change, and prices split into smaller groups |

## What a shopper sees

- A new name can also be "A brand of something". Then: "What is “Ganador” a brand of?"
- Foods that look like part of the name come first, then all packaged goods. Typing finds any other food.
- "Ganador rice" as a brand of Rice is saved as "Ganador". Later, both "Ganador" and "Ganador rice" find it.
- A similar brand or kind of that food is shown first, as for kinds.
- It works wherever a food is picked: the list, shopping, Prices and a store's page. It shows as "Rice, Ganador". A list line is titled "Rice", with the brand in the box beside it, as kinds already are.
- A brand used for one food can be added to another.
- A brand has the same name in all three languages, so nobody is asked to translate it.
- "Kind" on a list line becomes "Kind or brand", and so do the notices that say what others can see.

## Not in this version

A ready-made list of brands, a page for each brand, and adding a brand from the "Kind or brand" box.

## Known limit

A brand whose name starts or ends with the food's own name loses that word: "Coffee Mate" as a brand of Coffee becomes "Mate". The owner can rename it.
