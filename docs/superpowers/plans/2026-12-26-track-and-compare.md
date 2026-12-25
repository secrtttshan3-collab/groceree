# Track and Compare Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Present SearchMy as a grocery and errands list that tracks spending, and let a shopper compare receipts, see monthly totals, repeat a shop and see what others paid for the same or a similar item.

**Architecture:** The rules are plain functions in `src/core`, tested without a browser. `ReceiptsScreen` shows the results, with the comparison in its own component. Everything comes from receipts and prices already on the phone: no new state, request or SQL.

**Tech Stack:** TypeScript, React 19, Vite, Vitest with Testing Library. Nothing to install.

**Spec:** `docs/superpowers/specs/2026-12-26-track-and-compare-design.md`

## Global Constraints

- Money is whole **centavos** in code. Pesos appear only through `formatPesos`.
- "Today" comes from `today()` in `src/core/dates.ts` (Manila time), as `YYYY-MM-DD`.
- Every visible word goes in `en.ts`, `fil.ts` and `ceb.ts`. `tests/i18n.test.ts` fails if one is missing or its blanks differ.
- Follow merged ids with `resolve` before comparing items, kinds or places.
- Item names contain commas, so join several with `'; '`, as `TripsScreen` does.
- Text at least 18px, buttons at least 48px high, nothing shown by colour alone. The existing classes already do this.
- No new dependency, no change to `AppState`, no change under `supabase/`.
- Commit on the current branch. Do not push.

## Review Focus

1. **"Buy these again" tapped in the middle of a shop.** Ticked items and typed prices must stay as they are. (Task 3)
2. **"Buy these again" tapped twice.** Nothing is added the second time. (Task 3)
3. **Two receipts on the same day.** The one saved earlier is the earlier one. (Task 2)
4. **The receipt being compared with is deleted.** The comparison falls back to the one just before. (Task 2)
5. **The first days of a new year.** "This month" is January, at ₱0 if nothing was bought, and December shows with its year. (Task 3)

## Files

```
src/core/runs.ts                 new: compareRuns
src/core/receipts.ts             earlierReceipts, monthTotals, buyAgain
src/core/prices.ts               cheaperPrice
src/core/units.ts                sizeVaries
src/components/CompareRuns.tsx   new: the picker and the comparison
src/screens/ReceiptsScreen.tsx   months, comparison, button, tip, sign-in line
src/App.tsx, index.html, vite.config.ts, docs/launch.md   the pitch
src/i18n/{en,fil,ceb}.ts         wording, added by each task
tests/core/runs.test.ts, tests/screens/track.test.tsx     new
```

---

### Task 1: The pitch

**Files:** Modify `src/App.tsx`, `index.html`, `vite.config.ts`, `docs/launch.md`, `src/i18n/*.ts`. Test: `tests/app.test.tsx`, `tests/i18n.test.ts`

- [ ] **Step 1: Write the failing tests**

`tests/app.test.tsx` (also import `act`, and `line`, `list` from `./make`):

```tsx
test('a new visitor reads what the app is for, until something is on a list', () => {
  update(s => ({ ...s, lang: 'en' }));
  render(<App remote={fakeRemote()} />);
  expect(screen.getByText(en.pitch)).toBeTruthy();
  act(() => update(s => ({ ...s, lists: [list({ lines: [line()] })] })));
  expect(screen.queryByText(en.pitch)).toBeNull();
});
```

`tests/i18n.test.ts` (import `readFileSync` from `node:fs`):

```ts
test('link previews carry the pitch', () => {
  const html = readFileSync('index.html', 'utf8');
  expect(html.split(`content="${en.pitch} ${en.pitchMore}"`)).toHaveLength(3); // description and og:description
});
```

- [ ] **Step 2:** Run `npx vitest run tests/app.test.tsx tests/i18n.test.ts`. Expected: both new tests FAIL.

- [ ] **Step 3: Add the wording**

| Key | en | fil | ceb |
|---|---|---|---|
| `pitch` | Your grocery and errands list that tracks what you spend. | Ang listahan mo sa grocery at mga lakad na nagtatala ng gastos mo. | Ang imong listahan sa grocery ug mga lakaw nga nagtala sa imong gasto. |
| `pitchMore` | Compare your shopping runs, and see what others paid for similar items. | Ihambing ang mga pamimili mo, at tingnan ang binayaran ng iba sa mga katulad na bilihin. | Itandi ang imong mga pagpamalit, ug tan-awa ang gibayad sa uban sa susamang mga palitonon. |

- [ ] **Step 4: Show it**
  - `App.tsx`: on the `list` page, above `InstallHint`, a `<p><strong>` with `pitch` and a `<p>` with `pitchMore`, only while every list in the state has no lines. It must also show before the catalogue has loaded.
  - `index.html`: `<meta name="description">`, plus `og:title` (SearchMy), `og:description` and `og:type` (website). No `og:image`, because it needs the final web address.
  - `vite.config.ts`: manifest `description`, built from the two `en` phrases.
  - `docs/launch.md`, step 8: before "Then print the poster", give the two English sentences as the poster's words.

- [ ] **Step 5:** Run the same command. Expected: PASS.

- [ ] **Step 6:** Commit: `feat: say what the app is for`

---

### Task 2: Compare with an earlier receipt

**Files:** Create `src/core/runs.ts`, `src/components/CompareRuns.tsx`, `tests/core/runs.test.ts`, `tests/screens/track.test.tsx`. Modify `src/core/units.ts`, `src/core/receipts.ts`, `src/i18n/*.ts`, `src/screens/ReceiptsScreen.tsx`

**Interfaces — Produces:**

```ts
// core/units.ts: true for bundle and pile. sizeText in i18n/units.ts now uses it too.
export const sizeVaries = (unit: Unit): boolean

// core/receipts.ts: finished receipts before this one, newest first, by date and then updatedAt.
// Taken out of lastPaid, which now calls it.
export const earlierReceipts = (receipts: ShoppingList[], before: ShoppingList): ShoppingList[]

// core/runs.ts
export interface RunItem { itemId: string; kindId: string | null }                     // merged ids followed
export interface RunChange extends RunItem { unit: Unit; now: number; before: number } // centavos per kilo, litre, piece...
export interface RunComparison {
  counted: boolean;                                              // false when blank prices leave nothing to compare
  diff: number; amounts: number; items: number; prices: number;  // centavos; the last three add up to diff
  changed: RunChange[];                                          // on both, and the price differs by a centavo or more
  onlyNow: RunItem[]; onlyBefore: RunItem[]; notCounted: RunItem[];
}
export function compareRuns(now: ShoppingList, before: ShoppingList, c: Pick<Catalog, 'items' | 'kinds'>): RunComparison

// components/CompareRuns.tsx: `earlier` is never empty
export function CompareRuns(props: { receipt: ShoppingList; earlier: ShoppingList[] })
```

- [ ] **Step 1: Write the failing rule tests** in `tests/core/runs.test.ts`

```ts
import { expect, test } from 'vitest';
import { earlierReceipts } from '../../src/core/receipts';
import { compareRuns } from '../../src/core/runs';
import type { Line } from '../../src/types';
import { item, line, list } from '../make';

const c = { items: [item({ id: 'pork' }), item({ id: 'baboy', mergedInto: 'pork' })], kinds: [] };
const got = (itemId: string, bought: number, paid: number | null, o: Partial<Line> = {}) =>
  line({ itemId, bought, paid, ticked: true, ...o });
const run = (...lines: Line[]) => list({ finished: true, lines });
const piece = { unit: 'piece' as const };
const ids = (rows: { itemId: string }[]) => rows.map(r => r.itemId);

test('matches the design example', () => {
  const r = compareRuns(
    run(got('pork', 1.2, 43800), got('rice', 5, 24000), got('eggs', 12, 9600, piece), got('soap', 1, 3800, piece)),
    run(got('pork', 1, 38000), got('rice', 5, 23000), got('eggs', 12, 9600, piece), got('onions', 0.5, 3400)), c);
  expect(r).toMatchObject({ counted: true, diff: 7200, amounts: 7600, items: 400, prices: -800, notCounted: [] });
  expect(r.changed.map(x => [x.itemId, Math.round(x.now), Math.round(x.before)])).toEqual([['pork', 36500, 38000], ['rice', 4800, 4600]]);
  expect([ids(r.onlyNow), ids(r.onlyBefore)]).toEqual([['soap'], ['onions']]);
});

test('buying more at the same price is not a price change', () => {
  expect(compareRuns(run(got('rice', 10, 48000)), run(got('rice', 5, 24000)), c)).toMatchObject({ diff: 24000, amounts: 24000, prices: 0, changed: [] });
});

test('the parts add up when prices do not divide evenly', () => {
  const r = compareRuns(run(got('a', 3, 10000), got('b', 7, 9999)), run(got('a', 7, 20001), got('b', 3, 5000)), c);
  expect(r.amounts + r.items + r.prices).toBe(r.diff);
  expect([r.amounts, r.prices].every(Number.isInteger)).toBe(true);
});

test('a blank price on either receipt leaves the item out, and names it once', () => {
  const r = compareRuns(run(got('pork', 1, null), got('rice', 1, 5000)), run(got('pork', 1, 38000), got('rice', 1, 4800)), c);
  expect(r).toMatchObject({ counted: true, diff: 200 });
  expect(ids(r.notCounted)).toEqual(['pork']);
  expect(compareRuns(run(got('pork', 1, null)), run(got('pork', 1, 38000)), c)).toMatchObject({ counted: false, diff: 0 });
});

test('an item bought twice is one item at the average price', () => {
  const r = compareRuns(run(got('pork', 1, 36000), got('pork', 1, 40000)), run(got('pork', 2, 76000)), c);
  expect(r).toMatchObject({ diff: 0, amounts: 0, prices: 0, changed: [] });
});

test('merged names and other units of the same type match; other types and kinds do not', () => {
  expect(compareRuns(run(got('baboy', 500, 19000, { unit: 'g' })), run(got('pork', 0.5, 19000)), c)).toMatchObject({ onlyNow: [], onlyBefore: [], changed: [] });
  expect(ids(compareRuns(run(got('eggs', 1, 20000)), run(got('eggs', 12, 9600, piece)), c).onlyNow)).toEqual(['eggs']);
  expect(ids(compareRuns(run(got('pork', 1, 100, { kindId: 'ribs' })), run(got('pork', 1, 100)), c).onlyNow)).toEqual(['pork']);
});

test('on the same day, the receipt saved first is the earlier one', () => {
  const at = (id: string, time: string) => list({ id, finished: true, updatedAt: `2026-12-25T${time}:00Z` });
  const all = [at('noon', '12:00'), at('six', '06:00'), at('nine', '09:00')];
  expect(earlierReceipts(all, all[0]).map(r => r.id)).toEqual(['nine', 'six']);
  expect(earlierReceipts(all, all[1])).toEqual([]);
});
```

- [ ] **Step 2:** Run `npx vitest run tests/core/runs.test.ts`. Expected: FAIL, `runs` not found.

- [ ] **Step 3: Implement the rules.** Group each receipt's lines by item, kind and unit type, adding up `toBase` amounts and centavos. A group is blank if any of its lines has no `bought` or no `paid`. For a group on both receipts, `prices` gets `Math.round((unit price now − before) × amount now)` and `amounts` gets the rest of its difference, so the parts always add up.

- [ ] **Step 4:** Run `npx vitest run tests/core`. Expected: PASS, including the old `lastPaid` tests.

- [ ] **Step 5: Write the failing screen tests** in `tests/screens/track.test.tsx`. Start it with `// @vitest-environment jsdom`, an `open(page, state)` helper and an `afterEach` like those in `errand.test.tsx`, and a catalogue with Pork (kind Belly), Rice, Eggs, Laundry soap, Onions, and stalls `s1` "Meat, Stall 9" and `s2` "Dry goods, Stall 22".

```tsx
const before = () => list({ id: 'before', finished: true, date: addDays(DAY, -5), updatedAt: '2026-12-20T00:00:00.000Z', lines: [
  line({ itemId: 'pork', kindId: 'belly', bought: 1, paid: 38000 }), line({ itemId: 'onions', bought: 0.5, paid: 3400 })] });
const latest = () => list({ id: 'now', finished: true, date: DAY, updatedAt: '2026-12-25T00:00:00.000Z', lines: [
  line({ itemId: 'pork', kindId: 'belly', bought: 1.2, paid: 43800 }), line({ itemId: 'soap', unit: 'piece', bought: 1, paid: 3800 })] });

test('the newest receipt is compared with the one before', async () => {
  await open('receipts', { lists: [before(), latest()] });
  expect(screen.getByText('This time you spent ₱62 more.')).toBeTruthy();
  for (const text of ['How much you bought: ₱76 more', 'Different items: ₱4 more', 'Prices: ₱18 less',
    'Pork, Belly: ₱365 per kilo, was ₱380 per kilo', 'Only on this receipt: Laundry soap', 'Only on the earlier receipt: Onions'])
    expect(screen.getByText(text)).toBeTruthy();
});

test('another earlier receipt can be picked, and deleting it goes back to the one before', async () => {
  const oldest = list({ id: 'oldest', finished: true, date: addDays(DAY, -9), updatedAt: '2026-12-16T00:00:00.000Z',
    lines: [line({ itemId: 'rice', bought: 1, paid: 47600 })] });
  const user = await open('receipts', { lists: [oldest, before(), latest()] });
  await user.selectOptions(screen.getByRole('combobox', { name: 'Compare with' }), 'oldest');
  expect(screen.getByText('You spent the same both times.')).toBeTruthy();
  act(() => update(s => ({ ...s, lists: s.lists.filter(l => l.id !== 'oldest') })));
  expect(screen.getByText('This time you spent ₱62 more.')).toBeTruthy();
});

test('a first receipt has nothing to compare with', async () => {
  await open('receipts', { lists: [latest()] });
  expect(screen.queryByText(/Compare with/)).toBeNull();
});
```

- [ ] **Step 6:** Run `npx vitest run tests/screens/track.test.tsx`. Expected: the first two FAIL.

- [ ] **Step 7: Add the wording**

| Key | en | fil | ceb |
|---|---|---|---|
| `compareRuns` | Compare with an earlier receipt | Ihambing sa naunang resibo | Itandi sa mas naunang resibo |
| `compareWith` | Compare with | Ihambing sa | Itandi sa |
| `spentMore` | This time you spent {amount} more. | Mas malaki ng {amount} ang gastos sa resibong ito. | Mas dako og {amount} ang gasto niining resibo. |
| `spentLess` | This time you spent {amount} less. | Mas maliit ng {amount} ang gastos sa resibong ito. | Mas gamay og {amount} ang gasto niining resibo. |
| `spentSame` | You spent the same both times. | Pareho ang gastos sa dalawang resibo. | Parehas ang gasto sa duha ka resibo. |
| `byAmounts` | How much you bought: {change} | Dami ng binili: {change} | Kadaghanon sa gipalit: {change} |
| `byItems` | Different items: {change} | Magkaibang bilihin: {change} | Lahi nga palitonon: {change} |
| `byPrices` | Prices: {change} | Mga presyo: {change} | Mga presyo: {change} |
| `moreBy` | {amount} more | mas malaki ng {amount} | mas dako og {amount} |
| `lessBy` | {amount} less | mas maliit ng {amount} | mas gamay og {amount} |
| `priceWas` | {name}: {price}, was {before} | {name}: {price}, dating {before} | {name}: {price}, kaniadto {before} |
| `onlyNow` | Only on this receipt: {names} | Sa resibong ito lang: {names} | Niining resibo lang: {names} |
| `onlyBefore` | Only on the earlier receipt: {names} | Sa naunang resibo lang: {names} | Sa mas naunang resibo lang: {names} |
| `notCounted` | Not counted, because a price is blank: {names} | Hindi ibinilang, dahil may blangkong presyo: {names} | Wala maapil, kay naay blangko nga presyo: {names} |

- [ ] **Step 8: Build `CompareRuns` and place it under a receipt's lines**
  - A labelled `<select>` of `earlier`. Each option is `dateText`, a comma, and `totalIs`. Move `dateText` out of `ReceiptsScreen` into `src/i18n/units.ts` so both can use it.
  - Hold only the picked id in state. If it is no longer in `earlier`, use `earlier[0]`.
  - The spent line has `role="status"`, so a new pick is read out. Leave it out when `counted` is false. Leave out any part that is zero and any empty name list.
  - Use `usePerUnit` for unit prices. For `sizeVaries` units, add `, ` and `sizesVary` to the row.
  - In `Receipt`, show it when `earlierReceipts` is not empty: at once if `startOpen`, otherwise after a `compareRuns` button. Rendering a picker in every old receipt would be slow on older phones.

- [ ] **Step 9:** Run `npx vitest run tests/screens tests/core tests/i18n.test.ts`. Expected: PASS.

- [ ] **Step 10:** Commit: `feat: compare a receipt with an earlier one`

---

### Task 3: Monthly totals and "Buy these again"

**Files:** Modify `src/core/receipts.ts`, `src/screens/ReceiptsScreen.tsx`, `src/i18n/*.ts`. Test: `tests/core/receipts.test.ts`, `tests/screens/track.test.tsx`

**Interfaces — Produces** (`core/receipts.ts`):

```ts
// 'YYYY-MM', newest first. This month is always there, even at 0.
export const monthTotals = (receipts: ShoppingList[], today: string): { month: string; total: number }[]
export function buyAgain(open: ShoppingList, receipt: ShoppingList, c: Pick<Catalog, 'items' | 'kinds' | 'places'>): ShoppingList
```

- [ ] **Step 1: Write the failing rule tests** in `tests/core/receipts.test.ts` (also import `stall` from `../make`)

```ts
test('months are totalled newest first, and this month is there even when empty', () => {
  const all = [receipt('2026-11-30', [bought(1, 100)]), receipt('2026-12-01', [bought(1, 200)]), receipt('2026-12-31', [bought(1, 300)])];
  expect(monthTotals(all, '2027-01-02')).toEqual([{ month: '2027-01', total: 0 }, { month: '2026-12', total: 500 }, { month: '2026-11', total: 100 }]);
});

test('buying again copies what, how much and where, but no price and no tick', () => {
  const c = { items: [], kinds: [], places: [stall({ id: 's1' }), stall({ id: 'gone', hidden: true })] };
  const mid = line({ itemId: 'eggs', ticked: true, bought: 12, paid: 9600, unit: 'piece' });
  const r = receipt('2026-12-25', [bought(1.2, 43800, { id: 'r1', ...belly, placeId: 's1' }), bought(5, 24000, { itemId: 'rice', placeId: 'gone' }),
    bought(6, 5000, { itemId: 'eggs', unit: 'piece' })]);
  const once = buyAgain(list({ lines: [mid] }), r, c);
  expect(once.lines).toMatchObject([mid,
    { ...belly, wanted: 1.2, unit: 'kg', bought: null, paid: null, placeId: 's1', ticked: false },
    { itemId: 'rice', wanted: 5, bought: null, paid: null, placeId: null, ticked: false }]);
  expect(once.lines[1].id).not.toBe('r1');
  expect(buyAgain(once, r, c).lines).toEqual(once.lines);
});
```

- [ ] **Step 2:** Run `npx vitest run tests/core/receipts.test.ts`. Expected: both FAIL.

- [ ] **Step 3: Implement both.** `wanted` is `bought ?? wanted`. A receipt line is skipped only when its item and kind are on the list as it was before the tap, so an item on the receipt twice is copied twice.

- [ ] **Step 4:** Run the same command. Expected: PASS.

- [ ] **Step 5: Write the failing screen tests** in `tests/screens/track.test.tsx`

```tsx
test('this month is on top, with earlier months inside', async () => {
  await open('receipts', { lists: [latest(), list({ finished: true, date: '2025-11-03', lines: [line({ itemId: 'rice', bought: 1, paid: 5000 })] })] });
  const months = screen.getByText('This month: ₱476').closest('details')!;
  expect(within(months).getByText(/2025: ₱50$/)).toBeTruthy();
});

test('buy these again fills the list and opens it', async () => {
  const user = await open('receipts', { lists: [latest()] });
  await user.click(screen.getByRole('button', { name: 'Buy these again' }));
  expect(await screen.findByRole('group', { name: 'Laundry soap' })).toBeTruthy();
  expect(getState().lists.find(l => !l.finished)!.lines).toMatchObject([{ itemId: 'pork', wanted: 1.2, paid: null }, { itemId: 'soap', paid: null }]);
  expect(getState().shopDate).toBeUndefined();
});
```

- [ ] **Step 6:** Run `npx vitest run tests/screens/track.test.tsx`. Expected: the two new tests FAIL.

- [ ] **Step 7: Add the wording and the screen parts**

| Key | en | fil | ceb |
|---|---|---|---|
| `thisMonth` | This month: {amount} | Ngayong buwan: {amount} | Karong bulana: {amount} |
| `buyAgain` | Buy these again | Bilhin ulit ang mga ito | Paliton kini pag-usab |

  - Months go above the weeks, in a `<details>` with `thisMonth` as its summary and a plain list of earlier months inside, such as "December 2026: ₱500". Use `toLocaleDateString` with a long month, the year and `timeZone: 'UTC'`. With no earlier month, show a `<p>` instead.
  - The button is first in the receipt's actions. It calls `updateOpenList(l => buyAgain(l, r, c))`, then sets `location.hash = 'list'`. It is hidden while the delete question is open.

- [ ] **Step 8:** Run `npx vitest run tests/screens tests/core tests/i18n.test.ts`. Expected: PASS.

- [ ] **Step 9:** Commit: `feat: monthly totals and buying the same things again`

---

### Task 4: The link to shared prices

**Files:** Modify `src/config.ts`, `src/core/prices.ts`, `src/screens/ReceiptsScreen.tsx`, `src/i18n/*.ts`. Test: `tests/core/prices.test.ts`, `tests/screens/track.test.tsx`

**Interfaces**
- Consumes: `sizeVaries` (Task 2), `useShownPrices` from `src/components/PriceRow.tsx`.
- Produces:

```ts
// config.ts
export const TIP_MIN_SAVING = 100; // centavos
// core/prices.ts. The line's ids are already followed; `date` is the receipt's.
// `saves` is whole centavos for the amount bought, or null when the price is for another kind of the same item.
export function cheaperPrice(prices: Price[], l: Line, date: string, type: ItemType, today: string): { price: Price; saves: number | null } | null
```

- [ ] **Step 1: Write the failing rule tests** in `tests/core/prices.test.ts` (add any missing imports from `../make`)

```ts
const mine = (o: Partial<Line> = {}) => line({ itemId: 'item', bought: 2, paid: 80000, placeId: 'here', ...o }); // ₱400 per kilo
const there = (o: Partial<Price> = {}) => price({ placeId: 'there', paid: 38000, ...o });
const tip = (prices: Price[], l = mine(), date = T) => cheaperPrice(prices, l, date, 'fresh', T);

test('the cheapest other place wins, and the saving is for the amount bought', () => {
  const best = there({ placeId: 'best', paid: 37000 });
  expect(tip([there(), best])).toEqual({ price: best, saves: 6000 });
});

test('no tip from the same place, another item, another unit type, an expired price or an equal one', () => {
  for (const p of [there({ placeId: 'here' }), there({ itemId: 'other' }), there({ unit: 'piece' }), there({ date: addDays(T, -8) }), there({ paid: 40000 })])
    expect(tip([p])).toBeNull();
});

test('a cheaper similar kind is offered without a saving, and only after the same kind', () => {
  const ribs = there({ kindId: 'ribs', paid: 32000, placeId: 'here' }); // another kind at the same place is still news
  expect(tip([ribs])).toEqual({ price: ribs, saves: null });
  expect(tip([ribs, there()])).toMatchObject({ saves: 4000 });
  expect(tip([there()], mine({ kindId: 'belly' }))).toMatchObject({ saves: null }); // no kind is not the same kind
  expect(tip([there({ kindId: 'ribs', paid: 41000 })])).toBeNull();
});

test('no tip for a saving under ₱1, a blank price, a bundle, or an old receipt', () => {
  expect(tip([there({ paid: 39951 })])).toBeNull();
  expect(tip([there()], mine({ paid: null }))).toBeNull();
  expect(tip([there({ unit: 'bundle' })], mine({ unit: 'bundle' }))).toBeNull();
  expect(tip([there()], mine(), addDays(T, -8))).toBeNull();
});
```

- [ ] **Step 2:** Run `npx vitest run tests/core/prices.test.ts`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement it.** Loosen `isCurrent`'s first parameter to `Pick<Price, 'date'>`, so it can check the receipt's date too.

- [ ] **Step 4:** Run the same command. Expected: PASS.

- [ ] **Step 5: Write the failing screen tests** in `tests/screens/track.test.tsx`. Add to the catalogue: a shared price for Eggs at `s2`, 12 pieces for 9000, dated `DAY`, with line id `eggs-s2`; a kind Ribs of Pork; and a shared price for it at `s1`, 1 kg for 32000, dated `DAY`.

```tsx
const eggs = () => list({ finished: true, date: DAY, lines: [line({ itemId: 'eggs', unit: 'piece', bought: 12, paid: 9600, placeId: 's1' })] });

test('a receipt says where an item costs less', async () => {
  await open('receipts', { lists: [eggs()] });
  expect(screen.getByText(/Next time: ₱6 less at Dry goods, Stall 22/).textContent).toContain('₱90 for 12 pieces, bought today');
});

test('a cheaper similar kind is named, with no saving claimed', async () => {
  await open('receipts', { lists: [latest()] });
  expect(screen.getByText(/Similar at Meat, Stall 9: Pork, Ribs, ₱320 per kilo/).textContent).toContain('₱320 for 1 kg, bought today');
  expect(screen.queryByText(/Next time/)).toBeNull();
});

test('a price this shopper marked as wrong is never a tip', async () => {
  await open('receipts', { lists: [eggs()], reportedIds: ['eggs-s2'] });
  expect(screen.queryByText(/Next time/)).toBeNull();
});

test('signing in is also about helping others', async () => {
  await open('receipts', { lists: [eggs()] });
  expect(screen.getByText(/help other shoppers/).textContent).toContain('only on this phone');
});
```

- [ ] **Step 6:** Run `npx vitest run tests/screens/track.test.tsx`. Expected: the new tests FAIL, except the one about a price marked as wrong.

- [ ] **Step 7: Add the wording and the screen parts**

| Key | en | fil | ceb |
|---|---|---|---|
| `nextTime` | Next time: {amount} less at {place} | Sa susunod: mas mura ng {amount} sa {place} | Sa sunod: mas barato og {amount} sa {place} |
| `similarAt` | Similar at {place}: {name}, {price} | Katulad sa {place}: {name}, {price} | Susama sa {place}: {name}, {price} |
| `signInHelps` | Once you sign in, you can also share its prices to help other shoppers. | Kapag naka-sign in ka na, maaari mo ring ibahagi ang mga presyo nito para makatulong sa ibang mamimili. | Kon maka-sign in na ka, mahimo pud nimong ipaambit ang mga presyo niini aron makatabang sa ubang mamalitay. |

  - Call `useShownPrices` once in `ReceiptsScreen`, drop the ids in `reportedIds`, and pass the result down. Follow the line's item, kind and place with `resolve` before calling `cheaperPrice`.
  - Use `nextTime` when `saves` is a number and `similarAt` when it is null, with the price's own `itemLabel` and `usePerUnit`. After either, in brackets: `sizeText`, a comma, `ageText`.
  - `signInHelps` follows `onlyOnPhone` in the receipt's banner only. `InstallHint` keeps the short text.

- [ ] **Step 8:** Run `npm run check`, then `npm run build`. Expected: both finish without errors.

- [ ] **Step 9: Look at it running.** Start the dev server, finish two shops with different amounts and prices, and check in a phone-sized window, in all three languages: the pitch, the comparison, the months, "Buy these again", and that no text is cut off.

- [ ] **Step 10:** Commit: `feat: show cheaper prices for the same or a similar item, and why to share`
