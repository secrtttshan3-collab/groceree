# Inviting Design Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make SearchMy inviting to a newcomer and make posting a price quick and visible.

**Architecture:** Change the existing screens in place. What to show after moving between pages travels in the address: `#prices/<itemId>`, `#shop/<lineId>`, `#receipts/<listId>`. No new stored state, so sync and the database do not change.

**Tech Stack:** React 19, plain CSS, Vitest with Testing Library. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-25-inviting-design.md`

## Global Constraints

- Text contrast 4.5:1 or more; buttons at least 48 px; nothing shown by colour alone.
- No new packages, fonts or downloaded pictures; opens offline.
- Every phrase in `en`, `fil` and `ceb`, with the same blanks.
- A price is shared only after the shopper says yes, and only with an amount, a total and a place.

## Review Focus

- No prices exist at all (launch day): Home and Prices invite the first price instead of showing an empty heading. (Task 2)
- `#prices/<id>` for an item that is gone or merged: the page opens without crashing. (Task 2)
- Finishing is blocked by a box inside the closed "Change details": it opens and gets focus. (Task 3)
- A receipt with no shareable price: the thank-you does not offer to share. (Task 4)
- Paid more than last time: no "saved" claim. (Task 4)

### Task 1: Look and header

**Files:** Modify `src/styles.css`, `src/App.tsx`, `index.html`, `vite.config.ts`, `scripts/icons.mjs`; create `src/components/Icon.tsx`; test `tests/app.test.tsx`.

**Interfaces:** Produces `Icon({ name }: { name: IconName })`; CSS classes `primary`, `tag`, `hero`, `chips`, `thanks`.

- [ ] Tests: the language is a `combobox` named `Language`; picking `Filipino` changes the words and `<html lang>`.
- [ ] Colours as tokens on `:root`; one-row header; tabs with icons. Icons redrawn in green with `node scripts/icons.mjs`.

### Task 2: Home, latest prices and "Add a price you paid"

**Files:** Create `src/components/LatestPrices.tsx`; modify `ItemPicker.tsx`, `ListScreen.tsx`, `PricesScreen.tsx`, `App.tsx`, `store/local.ts`, `core/receipts.ts`, `core/prices.ts`; test `tests/screens/home.test.tsx`, `tests/core/prices.test.ts`.

**Interfaces:**
- `latest(prices: Price[], isFresh: (p: Price) => boolean): Price[]`: one per item, newest first, cheapest on the same day.
- `isListEmpty(s: AppState): boolean`
- `addLine(...)` returns the new line's id.
- `LatestPrices({ limit, onPick }: { limit?: number; onPick: (itemId: string) => void })`

- [ ] Tests: Home shows the promise and current prices only; with none it invites the first; a common item goes on the list once; tapping a price opens that item; "Add a price you paid" on an item ticks it in Shopping and focuses its price box; an unknown item in the address does not crash.

### Task 3: Shopping asks for the price first

**Files:** Modify `Bought.tsx`, `ShopScreen.tsx`; test `tests/screens/errand.test.tsx`.

- [ ] Tests: the price box comes before the amount; details start closed with a known place and open without one; a blocked finish opens them; "1 of 2 bought".

### Task 4: Thank-you and sharing

**Files:** Modify `ReceiptsScreen.tsx`, `ShopScreen.tsx`, `AccountScreen.tsx`, `core/receipts.ts`; test `tests/core/receipts.test.ts`, `tests/screens/errand.test.tsx`, `tests/screens/account.test.tsx`.

**Interfaces:** `savedSinceLast(receipts: ShoppingList[], r: ShoppingList): number`: centavos, over lines with an earlier price; can be negative.

- [ ] Tests: without an account the thank-you links to Account and shares nothing; signed in it says how many are shared; no shareable price, no offer; the saving is right and never claimed when more was paid.

### Task 5: Check

- [ ] `npm run check` passes, and `vite build` with a placeholder address succeeds.
- [ ] Every screen seen at 375 px and on a wide window, in all three languages; contrast measured.
