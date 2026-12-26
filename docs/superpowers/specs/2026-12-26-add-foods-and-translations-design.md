# Adding foods and translations: design

Date: 26 December 2026
Status: approved by the owner on 26 December 2026 ("Build it this way")
Builds on: [the shopper app](2026-12-25-shopper-app-design.md). Its rules on names, accounts and poor signal still hold, except that shoppers can now add the names the owner used to add alone.

**[owner]** marks what the owner asked for or chose. Everything else is **[my call]**.

## What this is and why

"Add a way to add foods that are not on the list and give the users to add a translation" **[owner]**.

- Adding a food already worked: type a name the app does not know, then choose what it is. Nothing said so before typing, and the Prices page only said "Nothing found".
- A food added by a shopper had one name, shown in all three languages, until the owner added the others.

## Goals

1. Someone who cannot find a food sees how to add it, wherever they search for one.
2. Anyone can give the missing English, Filipino or Bisaya name of a food or a kind.

## Not in this version

- Suggesting a change to a name that is already there.
- Translating the names of stalls and shops.
- Points for translations.

## The rules **[owner, from the choices offered]**

| Question | Answer |
|---|---|
| Who sees a translation, and when? | Everyone, at once, like a new food. The food also goes back to the owner page, to keep or fix. |
| Can people change a name that is there? | No. They fill in a missing language. Only the owner changes names. |
| Is an account needed? | Only for others to see it. Without an account or a signal it stays on the phone, and is sent later. |
| Does it cover kinds? | Yes, in the same way. |
| Two people give different names? | The first one received stays, unless the owner changes it. |

## What a shopper sees

- Under every box that looks for a food: "Not on the list? Type its name to add it."
- The Prices page has the same add buttons as the List page. Adding there opens the price page of the new food, and puts nothing on the list.
- Under a food or kind with a name missing, on the list and on its price page, "Add a translation of “Durian”" opens a box for each missing language. Boxes can be left empty.
- After saving, it says whether others will see it, or that signing in is needed for that.

## What the owner sees

A food with a new translation is under "New items and translations", even if it was checked before. Each name is shown with its language.

## Approaches

| Approach | Good | Trade-off |
|---|---|---|
| **A. Fill in the blank, checked afterwards (chosen)** | Uses the owner page as it is; nobody waits | A wrong word shows until the owner fixes it |
| B. Suggestions that wait for approval | Nothing unseen is public | A new table, screen and queue; every name waits for one person |

Within A, names could be sent straight away or kept on the phone and sent with the next sync. They are kept, because the market has poor signal and visitors may add names too.

## Details

- The database fills only languages that have no name, whatever the phone sends. It ignores a hidden food, and follows a merged one.
- It does not record who gave a translation, so the privacy notice stays true as it is. There is no daily limit: someone can only fill blanks, and the owner sees each one.
- The phone keeps a translation until the names it loads have one for that language, so a dropped reply loses nothing.

## Known limit

A name counts as being in the language the app was showing when it was typed. If someone types "Kinilaw" while the app is in English, only the owner can change the English name.
