# Shopper App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A website that turns a shopping list into the best trip around one public market, and turns that trip into a personal receipt that feeds shared prices.

**Architecture:** All rules (units, prices, trips, receipts) are plain functions in `src/core`, with no browser or network code. The phone keeps everything in one saved state object, and a sync step exchanges it with Supabase when there is a signal. The database gives nobody direct table access: every read and write goes through a short list of SQL functions.

**Tech Stack:** TypeScript 7, React 19, Vite 8, vite-plugin-pwa 2, Vitest 5, Testing Library, Supabase (Postgres and email codes), PGlite (in-memory Postgres for tests), Leaflet 1.9, Cloudflare Workers static hosting.

**Spec:** `docs/superpowers/specs/2026-12-25-shopper-app-design.md`

## Global Constraints

- Node 22.22 or newer (this computer has 26.13). No Docker here, so never use `supabase start`.
- Money is a whole number of **centavos** everywhere in code and database. Pesos (₱) appear only on screen.
- "Today" is always the date in `Asia/Manila`, as `YYYY-MM-DD`, on the phone and on the server.
- Languages: `en`, `fil`, `ceb`. Every visible word comes from `src/i18n`; none is typed into a screen.
- Prices expire after 7 days (fresh), 30 (packaged), 90 (service). Shops within 3,000 m of the market. 100 shared prices per person per day. 2 different reporters hide a price. Usual price needs 3 current prices.
- Text at least 18px, buttons at least 48px high, contrast at least 7:1, and never colour alone.
- The shopper's location stays in React state. It is never put in `AppState`, `localStorage` or a request.
- Names typed by shoppers are shown only through React. Never pass them to Leaflet popups or `innerHTML`.
- No libraries beyond those in Task 1. No router, state library or UI kit.
- Commits stay on this computer. Nothing is pushed, deployed or signed up for before Task 14.
- Installing is slow on this connection. Install once, in the background. `npm run check` runs the type check and all tests at the same time.

## Review Focus

1. **Shopping early in the morning.** 7 am in Manila is still yesterday in UTC. The receipt must carry today's date. (Task 2)
2. **A second person signs in on the same phone.** The first person's receipts must never reach the second person's account, and unsent ones must not vanish without a warning. (Task 8)
3. **Money typed as "₱438" or "1,250.50".** It must be read correctly. Unclear input asks again and never saves zero. (Task 2)
4. **The owner merges an item while someone has it on an offline list.** The receipt must still save, and its price must count for the merged item. (Tasks 7 and 8)
5. **The phone's storage is full or blocked.** The app keeps working and says it could not save. (Task 1)

## Files

```
data/starter-items.csv          about 100 items the owner can edit in Excel
scripts/check.mjs               type check and tests, side by side
scripts/seed.mjs                CSV -> supabase/seed.sql and src/store/devCatalog.json
supabase/migrations/001_init.sql  tables, price view, functions, permissions
src/types.ts                    shared types
src/config.ts                   limits, map tile address, contact address
src/i18n/{en,fil,ceb,index}.ts  wording
src/core/{units,dates,names,prices,geo,trips,receipts}.ts
src/store/local.ts              saved state on the phone
src/store/remote.ts             Remote interface and Supabase version
src/store/fakeRemote.ts         in-memory Remote for tests and `npm run dev`
src/store/sync.ts               send, fetch, sign in, sign out
src/screens/*.tsx               one file per screen
src/components/{ItemPicker,PlacePicker}.tsx
src/install.ts                  home screen and in-app browser detection
tests/                          mirrors src, plus tests/db and tests/make.ts
```

---

### Task 1: App shell, languages and phone storage

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `.env.example`, `scripts/check.mjs`, `src/main.tsx`, `src/App.tsx`, `src/styles.css`, `src/types.ts`, `src/config.ts`, `src/i18n/*`, `src/store/local.ts`, `tests/make.ts`, `tests/i18n.test.ts`, `tests/store/local.test.ts`

**Interfaces — Produces** (`src/types.ts`, used by every later task):

```ts
export type Lang = 'en' | 'fil' | 'ceb';
export type Names = Partial<Record<Lang, string>>;            // at least one is set
export type UnitType = 'kilo' | 'litre' | 'piece' | 'bundle' | 'pile' | 'visit';
export type Unit = 'kg' | 'g' | 'guhit' | 'L' | 'mL' | 'piece' | 'dozen' | 'bundle' | 'pile' | 'visit';
export type ItemType = 'fresh' | 'packaged' | 'service';
export interface LatLng { lat: number; lng: number }
interface Shared { id: string; mergedInto: string | null; hidden: boolean }
export interface Item extends Shared { names: Names; aliases: string[]; type: ItemType; usualUnit: Unit }
export interface Kind extends Shared { itemId: string; names: Names }
export interface Place extends Shared { type: 'stall' | 'shop'; label: string; section: string | null; lat: number | null; lng: number | null }
export interface Market extends LatLng { name: string; sections: string[] }
export interface Line { id: string; itemId: string; kindId: string | null; wanted: number; unit: Unit;
  bought: number | null; paid: number | null; placeId: string | null; ticked: boolean }   // unit covers wanted and bought
export interface ShoppingList { id: string; date: string; shared: boolean; finished: boolean; lines: Line[]; updatedAt: string; dirty: boolean }
export interface Price { lineId: string; itemId: string; kindId: string | null; placeId: string; amount: number; unit: Unit; paid: number; date: string }
export interface Catalog { market: Market; items: Item[]; kinds: Kind[]; places: Place[]; prices: Price[] }
export interface AppState { lang: Lang; accountId: string | null; catalog: Catalog | null; catalogAt: string | null;
  lists: ShoppingList[]; newItems: Item[]; newKinds: Kind[]; newPlaces: Place[]; deletedListIds: string[];
  askToShare: boolean; heldCount: number }                    // heldCount: prices kept back by the daily limit
```

- `src/store/local.ts`: `getState(): AppState`, `update(fn: (s: AppState) => AppState): void`, `useStore<T>(pick: (s: AppState) => T): T`, `saveFailed(): boolean`, `reset(): void` (tests only)
- `src/i18n/index.ts`: `detectLang(preferred: readonly string[]): Lang`, `t(lang: Lang, key: Key, vars?: Record<string, string | number>): string`, `useT(): (key: Key, vars?) => string`
- `tests/make.ts`: `item(o?)`, `kind(o?)`, `stall(o?)`, `shop(o?)`, `line(o?)`, `list(o?)`, `price(o?)`, each taking a partial and filling in valid defaults

- [ ] **Step 1: Set up the repository.** `git init -b main`. Set `user.name` and `user.email` for this repository only, using the owner's account email. Commit `docs/` first.
- [ ] **Step 2: Install in the background, once.** Runtime: `react react-dom @supabase/supabase-js leaflet`. Dev: `typescript vite @vitejs/plugin-react vite-plugin-pwa workbox-build workbox-window vitest jsdom @testing-library/react @testing-library/dom @testing-library/user-event @electric-sql/pglite @types/react @types/react-dom @types/leaflet`. Scripts: `dev`, `build` (`tsc --noEmit && vite build`), `check` (`node scripts/check.mjs`, which starts `tsc --noEmit` and `vitest run` together and fails if either fails).
- [ ] **Step 3: Write the failing tests**

```ts
// tests/i18n.test.ts
test('picks the phone language, else English', () => {
  expect(detectLang(['fil-PH', 'en'])).toBe('fil');
  expect(detectLang(['tl'])).toBe('fil');
  expect(detectLang(['ceb-PH'])).toBe('ceb');
  expect(detectLang(['fr-FR'])).toBe('en');
});
test('every language has every phrase, with the same blanks', () => {
  const blanks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
  for (const other of [fil, ceb]) for (const k of Object.keys(en) as Key[]) {
    expect(other[k].trim()).not.toBe('');
    expect(blanks(other[k])).toEqual(blanks(en[k]));
  }
});
// tests/store/local.test.ts  (jsdom)
test('state survives a reload', async () => {
  update(s => ({ ...s, lang: 'ceb' }));
  vi.resetModules();
  expect((await import('../../src/store/local')).getState().lang).toBe('ceb');
});
test('unreadable saved data starts fresh instead of crashing', async () => {
  localStorage.setItem('searchmy', '{broken'); vi.resetModules();
  expect((await import('../../src/store/local')).getState().lists).toEqual([]);
});
test('full storage keeps working and reports it', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  update(s => ({ ...s, lang: 'fil' }));
  expect(getState().lang).toBe('fil');
  expect(saveFailed()).toBe(true);
});
```

- [ ] **Step 4: Run `npm run check`.** Expected: FAIL, modules not found.
- [ ] **Step 5: Implement.** `local.ts` keeps one JSON value under the `localStorage` key `searchmy`, uses `useSyncExternalStore`, and reloads on the `storage` event so two open tabs agree. Comment: `shortcut: localStorage holds about 5 MB, move to IndexedDB if the price list outgrows it`. `fil.ts` and `ceb.ts` are typed `Record<Key, string>`, so a missing phrase fails the type check. `App.tsx` has four tabs driven by `location.hash` (List, Prices, Map, Receipts), an account button, an always-visible language switch, and a banner when `saveFailed()`. Set `<html lang>` to the chosen language.
- [ ] **Step 6: Run `npm run check`.** Expected: PASS. Open `npm run dev`, switch language, reload: the language stays.
- [ ] **Step 7: Commit** `feat: app shell with three languages and phone storage`

---

### Task 2: Units, money and dates

**Files:** Create `src/core/units.ts`, `src/core/dates.ts`; Test `tests/core/units.test.ts`, `tests/core/dates.test.ts`

**Interfaces — Produces:** `toBase(amount: number, unit: Unit): { type: UnitType; amount: number }`, `unitType(unit: Unit): UnitType`, `parseMoney(text: string): number | null` (centavos), `parseAmount(text: string): number | null`, `formatPesos(centavos: number): string`, `today(now?: Date): string`, `daysBetween(from: string, to: string): number`, `weekStart(date: string): string` (Monday)

- [ ] **Step 1: Write the failing tests**

```ts
test.each([[500, 'g', 'kilo', 0.5], [3, 'guhit', 'kilo', 0.3], [750, 'mL', 'litre', 0.75], [2, 'dozen', 'piece', 24],
  [1, 'bundle', 'bundle', 1], [1, 'pile', 'pile', 1], [1, 'visit', 'visit', 1]] as const)('%s %s', (n, u, type, amount) => {
  const b = toBase(n, u); expect(b.type).toBe(type); expect(b.amount).toBeCloseTo(amount);
});
test.each([['438', 43800], ['₱438', 43800], ['1,250.50', 125050], [' 38 ', 3800], ['0.5', 50]])('money %s', (s, c) => expect(parseMoney(s)).toBe(c));
test.each(['', '0', '-5', 'abc', '1,5', '12.345', '1000001'])('refuses money %s', s => expect(parseMoney(s)).toBeNull());
test.each(['', '0', '-1', '1,2', 'x'])('refuses amount %s', s => expect(parseAmount(s)).toBeNull());
test('formats pesos', () => { expect(formatPesos(124000)).toBe('₱1,240'); expect(formatPesos(3850)).toBe('₱38.50'); });
test('early morning in Manila is already today', () => expect(today(new Date('2026-12-24T23:00:00Z'))).toBe('2026-12-25'));
test('counts days and finds Monday', () => {
  expect(daysBetween('2026-12-18', '2026-12-25')).toBe(7);
  expect(weekStart('2026-12-25')).toBe('2026-12-21');
  expect(weekStart('2026-12-27')).toBe('2026-12-21');
});
```

- [ ] **Step 2: Run `npx vitest run tests/core`.** Expected: FAIL.
- [ ] **Step 3: Implement.** A guhit is 100 g. `parseMoney` accepts digits with correct thousands commas and up to 2 decimals, above 0 and up to ₱1,000,000. `today` uses `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' })`.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: units, pesos and Manila dates`

---

### Task 3: Names, search and the starter list

**Files:** Create `src/core/names.ts`, `data/starter-items.csv`, `scripts/seed.mjs`; Generate `supabase/seed.sql`, `src/store/devCatalog.json`; Test `tests/core/names.test.ts`, `tests/seed.test.ts`

**Interfaces — Produces:** `nameOf(names: Names, lang: Lang): string` (chosen language, else English, else any), `searchItems(query: string, items: Item[]): Item[]`, `similar(name: string, existing: { id: string; texts: string[] }[]): string[]` (ids), `resolve(id: string, all: { id: string; mergedInto: string | null }[]): string` (follows merges)

- [ ] **Step 1: Write the failing tests**

```ts
const rice = item({ id: 'r', names: { en: 'Rice', fil: 'Bigas', ceb: 'Bugas' } });
const garlic = item({ id: 'g', names: { en: 'Garlic', fil: 'Bawang', ceb: 'Ahos' } });
test.each(['rice', 'BIGAS', 'bug'])('%s finds rice', q => expect(searchItems(q, [garlic, rice])[0].id).toBe('r'));
test('hidden and merged items are not suggested', () =>
  expect(searchItems('rice', [{ ...rice, hidden: true }, { ...rice, id: 'x', mergedInto: 'r' }])).toEqual([]));
test('similar catches small typos and longer versions', () => {
  const have = [{ id: 'r', texts: ['Rice', 'Bigas', 'Bugas'] }, { id: 'p', texts: ['Pork'] }];
  expect(similar('Bigass', have)).toEqual(['r']);
  expect(similar('Pork meat', have)).toEqual(['p']);
  expect(similar('Soap', have)).toEqual([]);
});
test('falls back when a language is missing', () => expect(nameOf({ ceb: 'Tupi' }, 'en')).toBe('Tupi'));
test('follows merges', () => expect(resolve('a', [{ id: 'a', mergedInto: 'b' }, { id: 'b', mergedInto: null }])).toBe('b'));
// tests/seed.test.ts reads the generated devCatalog.json
test('starter list is complete', () => {
  expect(cat.items.length).toBeGreaterThanOrEqual(95);
  for (const i of cat.items) expect([i.names.en, i.names.fil, i.names.ceb].every(Boolean)).toBe(true);
  expect(new Set(cat.items.map(i => i.names.en!.toLowerCase())).size).toBe(cat.items.length);
});
```

- [ ] **Step 2: Run the two test files.** Expected: FAIL.
- [ ] **Step 3: Implement `names.ts`.** Compare lowercase with accents removed. Names starting with the query rank above names containing it. `similar` means one name contains the other, or an edit distance of 1 (2 for names of 7 letters or more).
- [ ] **Step 4: Write the CSV and `seed.mjs`.** Columns: `item_en,item_fil,item_ceb,kind_en,kind_fil,kind_ceb,type,unit`. A row with a kind belongs to the item with the same `item_en`. Cover rice, meat cuts, fish, vegetables, fruit, eggs, cooking basics, household goods and common services, starting from:

```
Rice,Bigas,Bugas,,,,packaged,kg
Garlic,Bawang,Ahos,,,,fresh,kg
Pork,Baboy,Baboy,,,,fresh,kg
Pork,,,Belly,Liempo,Liempo,fresh,kg
Haircut,Gupit,Tupi,,,,service,visit
```

Save it as UTF-8 with a byte-order mark so Excel keeps "ñ"; the script removes the mark. Ids come from a hash of the English name, so running it again updates items instead of duplicating them. Seeded rows are `reviewed = true`. Both outputs get a made-up "Test Public Market" with sections Meat, Fish, Vegetables and Dry goods; in SQL it is `on conflict do nothing`, so it can never replace the owner's real market. Only the dev catalogue also gets 6 stalls, 3 shops and about 40 prices, dated relative to the day it loads.
- [ ] **Step 5: Run `node scripts/seed.mjs`, then the tests.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: trilingual item search and starter list`

---

### Task 4: Which price counts

**Files:** Create `src/core/prices.ts`; Test `tests/core/prices.test.ts`

**Interfaces**
- Consumes: Task 2 `toBase`, `unitType`, `daysBetween`; Task 3 `resolve`
- Produces: `unitPrice(p: { amount: number; unit: Unit; paid: number }): number` (centavos per base unit), `isCurrent(p: Price, type: ItemType, today: string): boolean`, `newest(prices: Price[]): Price[]` (one per item, kind, unit type and place), `knownPrices(s: AppState): Price[]` (shared prices plus the shopper's own receipts, through `newest`), `usual(prices: Price[], target: { itemId: string; kindId: string | null; unit: Unit }, type: ItemType, today: string): number | null`, `isOdd(unitPrice: number, usual: number | null): boolean`, `compare(itemId: string, prices: Price[], type: ItemType, today: string): { price: Price; perUnit: number; old: boolean }[]`

- [ ] **Step 1: Write the failing tests**

```ts
test('half a kilo for 190 is 380 a kilo', () => expect(unitPrice({ amount: 500, unit: 'g', paid: 19000 })).toBeCloseTo(38000));
test.each([['fresh', 7], ['packaged', 30], ['service', 90]] as const)('%s lasts %i days', (type, d) => {
  expect(isCurrent(price({ date: addDays(T, -d) }), type, T)).toBe(true);
  expect(isCurrent(price({ date: addDays(T, -d - 1) }), type, T)).toBe(false);
});
test('newest bought date wins; kilos and bundles stay separate', () => {
  const r = newest([price({ lineId: 'a', date: '2026-12-20' }), price({ lineId: 'b', date: '2026-12-24' }), price({ lineId: 'c', unit: 'bundle' })]);
  expect(r.map(p => p.lineId).sort()).toEqual(['b', 'c']);
});
test('a shopper without an account can plan from their own receipts', () => {
  const s = stateWith([list({ finished: true, shared: false, lines: [line({ id: 'mine', bought: 1, paid: 36500, placeId: 's9', ticked: true })] })]);
  expect(knownPrices(s).map(p => p.lineId)).toEqual(['mine']);
});
test('usual price is the middle one and needs three', () => {
  const at = (paid: number, placeId: string) => price({ paid, placeId, amount: 1, unit: 'kg' });
  expect(usual([at(300, 'a'), at(400, 'b')], target, 'fresh', T)).toBeNull();
  expect(usual([at(300, 'a'), at(400, 'b'), at(900, 'c')], target, 'fresh', T)).toBe(400);
});
test('odd means under half or over double', () => {
  expect([199, 200, 800, 801].map(p => isOdd(p, 400))).toEqual([true, false, false, true]);
  expect(isOdd(5, null)).toBe(false);
});
test('compare lists current prices cheapest first, then old ones', () => {
  const rows = compare('pork', [price({ itemId: 'pork', lineId: 'old', paid: 100, date: '2026-01-01' }),
    price({ itemId: 'pork', lineId: 'dear', paid: 400, placeId: 'b', date: T }), price({ itemId: 'pork', lineId: 'cheap', paid: 300, placeId: 'c', date: T })], 'fresh', T);
  expect(rows.map(r => [r.price.lineId, r.old])).toEqual([['cheap', false], ['dear', false], ['old', true]]);
});
```

Add to `tests/make.ts`: `T = '2026-12-25'`, `addDays(date, n)`, `stateWith(lists)`, and `target` (the default item, kind and `kg`). `price()` defaults to 1 kg on date `T`.
- [ ] **Step 2: Run `npx vitest run tests/core/prices.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Own receipt lines count only when `bought`, `paid` and `placeId` are all set. If a line is both shared and local, keep the local one. Pass ids through `resolve`.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: price freshness and comparison rules`

---

### Task 5: Trip planner

**Files:** Create `src/core/geo.ts`, `src/core/trips.ts`; Test `tests/core/trips.test.ts`

**Interfaces**
- Consumes: Task 4 `unitPrice`, `isCurrent`
- Produces: `metres(a: LatLng, b: LatLng): number` (haversine), and:

```ts
export interface TripLine { lineId: string; price: Price; cost: number }
export interface TripStop { stopId: string; at: LatLng; lines: TripLine[] }   // stopId is 'market' or a shop's place id
export interface Trip { size: 'one' | 'two' | 'cheapest'; stops: TripStop[]; total: number; missing: string[]; saves: number | null; metres: number | null }
export interface TripPlan { trips: Trip[]; noPrice: string[] }                // missing never repeats a noPrice line
export function planTrips(lines: Line[], prices: Price[], c: Catalog, today: string, from: LatLng | null): TripPlan
export function applyTrip(l: ShoppingList, t: Trip): ShoppingList             // fills in placeId, puts lines in stop order, unpriced lines last
```

**Rules the types don't show**
- For one line at one stop, use the cheapest current matching price; ties go to the newest date, then the place id. Cost is `Math.round(unitPrice * base amount wanted)`. A specific kind matches only itself; any kind matches everything, including prices with no kind.
- **One:** most lines found, then lowest total, then nearest to `from`, then id.
- **Two:** both stops must be used. If some pair finds more lines than One, choose by most lines, then total, then distance apart. Otherwise consider only pairs missing exactly the same lines as One, and show the best only if it is cheaper.
- **Cheapest:** give each line its cheapest stop. Lines with a single cheapest stop go first; tied lines then join a stop already in use, or else the stop that serves the most remaining tied lines. Hide it if its total and missing lines equal those of a trip already shown.
- `saves` is measured against One, and is null unless both miss the same lines.
- Stops are ordered for the shortest straight-line path. Try every order up to 6 stops, then nearest-next. `metres` is null when there is one stop and no `from`.

- [ ] **Step 1: Write the failing tests.** `errand()` is the design's example: belly 1 kg, rice 5 kg, eggs 12, soap 1. Market: 365, 260, 96, 45. Shop A, 0.0027 degrees north of the market: rice 240, soap 38. Shop B: eggs 84. The other helpers live in the same test file and change that fixture as their names say.

```ts
test('matches the design example', () => {
  const { trips } = plan(errand());
  expect(trips.map(t => [t.size, t.total, t.saves])).toEqual([['one', 76600, null], ['two', 73900, 2700], ['cheapest', 72700, 3900]]);
  expect(trips[1].metres).toBeGreaterThan(295); expect(trips[1].metres).toBeLessThan(305);
});
test('several stalls in the market are one stop', () => expect(plan(errand()).trips[0].stops).toHaveLength(1));
test('no price is listed, not guessed', () => {
  const p = plan(withLine(errand(), line({ id: 'fish', itemId: 'fish' })));
  expect(p.noPrice).toEqual(['fish']); expect(p.trips[0].total).toBe(76600); expect(p.trips[0].missing).toEqual([]);
});
test('an expired price is not used', () => expect(plan(expire(errand(), 'belly')).noPrice).toEqual(['belly']));
test('finding more items shows no saving and names what is missing', () => {
  const [one, two] = plan(without(errand(), 'market', 'soap')).trips;      // market finds 3, Shop A finds 2
  expect(one.missing).toEqual(['soap']); expect(two.missing).toEqual([]); expect(two.saves).toBeNull();
});
test('two stops is hidden when it saves nothing', () => expect(plan(marketCheapestForAll()).trips.map(t => t.size)).toEqual(['one']));
test('equal pairs: the closer one wins', () => {                           // ids chosen so that sorting by id would pick "far"
  expect(plan(twinShops({ far: 'a', near: 'b' })).trips[1].stops.map(s => s.stopId)).toContain('b');
});
test('cheapest joins a stop already in use when prices tie', () => {       // errand() plus salt: market 12, Shop B 10, new Shop "0" also 10
  const last = plan(tiedSalt()).trips.at(-1)!;
  expect([last.size, last.total, last.stops.length]).toEqual(['cheapest', 73700, 3]);
});
test('cheapest is hidden when it repeats two stops', () => expect(plan(without(errand(), 'B', 'eggs')).trips.map(t => t.size)).toEqual(['one', 'two']));
test('belly never settles for ribs, any pork does', () => {
  expect(planFor(line({ itemId: 'pork', kindId: 'belly' }), ribs300Belly365()).trips[0].total).toBe(36500);
  expect(planFor(line({ itemId: 'pork', kindId: null }), ribs300Belly365()).trips[0].total).toBe(30000);
});
test('kilos are never planned from bundle prices', () => expect(planFor(line({ unit: 'kg' }), [price({ unit: 'bundle' })]).noPrice).toHaveLength(1));
test('nothing priced gives no trips', () => expect(plan(emptyPrices()).trips).toEqual([]));
test('starting a trip fills in the stalls, in stop order', () => {
  const e = errand(); const l = applyTrip(e.list, plan(e).trips[1]);
  expect(l.lines.every(x => x.placeId)).toBe(true); expect(l.lines.map(x => x.id)).toHaveLength(4);
});
```

- [ ] **Step 2: Run `npx vitest run tests/core/trips.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement both files.**
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: trip planner`

---

### Task 6: Finishing a list into a receipt

**Files:** Create `src/core/receipts.ts`; Test `tests/core/receipts.test.ts`

**Interfaces**
- Consumes: Tasks 2 and 4
- Produces: `openList(s: AppState): ShoppingList` (makes an empty one if needed), `finish(l: ShoppingList, signedIn: boolean, now: Date): { receipt: ShoppingList; next: ShoppingList }`, `total(l: ShoppingList): number`, `weekTotal(receipts: ShoppingList[], date: string): number`, `lastPaid(receipts: ShoppingList[], l: Line, before: ShoppingList): number | null` (per base unit), `mergeOpen(lists: ShoppingList[]): { lists: ShoppingList[]; removedIds: string[] }`

- [ ] **Step 1: Write the failing tests**

```ts
test('ticked lines become the receipt, the rest move to a new list with new ids', () => {
  const { receipt, next } = finish(list({ lines: [line({ id: 'a', ticked: true }), line({ id: 'b' })] }), true, NOW);
  expect(receipt.lines.map(l => l.id)).toEqual(['a']); expect(receipt.finished).toBe(true); expect(receipt.dirty).toBe(true);
  expect(next.lines).toHaveLength(1); expect(next.lines[0].id).not.toBe('b'); expect(next.id).not.toBe(receipt.id);
});
test('shared by default only when signed in', () => {
  const l = list({ lines: [line({ ticked: true })] });
  expect(finish(l, true, NOW).receipt.shared).toBe(true); expect(finish(l, false, NOW).receipt.shared).toBe(false);
});
test('matches the design receipt', () => {                                  // 438 + 240 + 96 + 38, and 428 earlier that week
  const r = designReceipt(); const earlier = list({ finished: true, date: '2026-12-22', lines: [line({ ticked: true, bought: 1, paid: 42800 })] });
  expect(total(r)).toBe(81200); expect(weekTotal([r, earlier], '2026-12-25')).toBe(124000);
});
test('a blank price adds nothing', () => expect(total(list({ lines: [line({ paid: null })] }))).toBe(0));
test('last paid skips other kinds and units', () => {                       // history: belly 380 a kilo, then ribs 300 a kilo, then belly by the bundle
  expect(lastPaid(history(), bellyLine(), designReceipt())).toBeCloseTo(38000);
});
test('two open lists from two phones become one', () => {
  const r = mergeOpen([list({ id: 'old', updatedAt: '2026-12-24T00:00:00Z', lines: [line({ id: 'a' })] }), list({ id: 'new', updatedAt: '2026-12-25T00:00:00Z', lines: [line({ id: 'b' })] })]);
  expect(r.lists).toHaveLength(1); expect(r.lists[0].id).toBe('new'); expect(r.lists[0].lines).toHaveLength(2); expect(r.removedIds).toEqual(['old']);
});
```

- [ ] **Step 2: Run the file.** Expected: FAIL.
- [ ] **Step 3: Implement.** Lines moved between lists always get new ids, because a line id belongs to one list on the server.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: receipts from finished lists`

---

### Task 7: Shared database and privacy

**Files:** Create `supabase/migrations/001_init.sql`, `tests/db/harness.ts`, `tests/db/privacy.test.ts`, `tests/db/rules.test.ts`, `tests/db/owner.test.ts`

**Interfaces — Produces:** SQL functions, called later through `supabase.rpc`. JSON uses the exact field names in `src/types.ts`.

| Function | Who | Does |
|---|---|---|
| `catalog() → jsonb` | anyone | a `Catalog`, including hidden and merged rows (flagged) so old receipts keep their names |
| `my_lists() → jsonb` | signed in | the caller's `ShoppingList[]` |
| `save_list(p jsonb) → jsonb` | signed in | saves list and lines together; returns `{"held": n}`, the number not shared because of the daily limit |
| `delete_list(p_id uuid)` | signed in | caller's own only |
| `add_item(p jsonb, p_lang text)`, `add_kind(p jsonb)`, `add_place(p jsonb)` `→ uuid` | signed in | returns the existing id when the same name exists (ignoring case and spaces), else adds it |
| `report_price(p_line uuid)` | signed in | once per person |
| `delete_account()` | signed in | see the test |
| `is_owner() → boolean` | signed in | |
| `owner_queue() → jsonb` | owner | unreviewed items, kinds and places, plus reported prices |
| `owner_rename(p_type text, p_id uuid, p_names jsonb)`, `owner_merge(p_type text, p_from uuid, p_into uuid)`, `owner_set_hidden(p_type text, p_id uuid, p_hidden boolean)` | owner | types `item`, `kind`, `place`, plus `price` for hiding only. Each marks the row reviewed. Un-hiding a price sets `checked_ok` |

**Tables:** `market` (one row), `items`, `kinds`, `places` (each with `names jsonb` or `label`, `merged_into`, `hidden`, `reviewed`, `added_by`), `lists` (`owner uuid references auth.users on delete set null`), `lines` (`amount`, `unit`, `paid_centavos int check (> 0)`, `shared_on date`, `hidden`, `checked_ok`, `created_at`), `price_reports` (primary key `line_id, reporter`), `app_owner`. Names are 1 to 60 characters.

**The price view, which must never gain a column naming a person or list:**

```sql
create view shared_prices as
select distinct on (l.item_id, l.kind_id, l.place_id, unit_type(l.unit))
  l.id as line_id, l.item_id, l.kind_id, l.place_id, l.amount, l.unit, l.paid_centavos, s.bought_on
from lines l join lists s on s.id = l.list_id join items i on i.id = l.item_id
join places p on p.id = l.place_id left join kinds k on k.id = l.kind_id
where s.finished and s.shared and l.shared_on is not null and not l.hidden
  and not i.hidden and not p.hidden and not coalesce(k.hidden, false)
  and l.amount is not null and l.paid_centavos is not null
  and (l.checked_ok or (select count(*) from price_reports r where r.line_id = l.id) < 2)
order by l.item_id, l.kind_id, l.place_id, unit_type(l.unit), s.bought_on desc, l.created_at desc;
```

**Rules**
- Row-level security is on for every table with **no policies**, and all table, view and function rights are revoked from `public`, `anon` and `authenticated`. Then only the functions above are granted. Every function is `security definer set search_path = ''` and checks `auth.uid()` itself.
- `save_list` replaces future dates with today, follows `merged_into`, and ignores a copy older than the stored one. It sets `shared_on` the first time a priced line becomes public, unless the person already has 100 for today.
- `catalog()` returns one JSON value because Supabase cuts ordinary table reads off at 1,000 rows by default. Comment: `shortcut: sends the whole catalogue, split it past about 5,000 prices`.

- [ ] **Step 1: Write the harness.** It creates PGlite, the roles `anon` and `authenticated`, an `auth.users` table and `auth.uid()`. It also copies Supabase's default of granting everything on new tables and functions to both roles, so a forgotten revoke fails a test. Then it runs the migration and seed. Export `db`, `user(): Promise<string>`, `rpc(uid: string | null, fn: string, ...args): Promise<any>` and `callableBy(role: string): Promise<string[]>` (public functions the role may run). This approach was tried on this computer and takes about 3 seconds per file.
- [ ] **Step 2: Write the failing tests**

```ts
// privacy.test.ts
test('no role can touch any table or view directly', async () => {
  const { rows } = await db.query(`select c.relname, r from pg_class c, unnest(array['anon','authenticated']) r
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v') and has_table_privilege(r, c.oid, 'select,insert,update,delete')`);
  expect(rows).toEqual([]);
});
test('visitors can call only catalog', async () => expect(await callableBy('anon')).toEqual(['catalog']));
test('B cannot read, overwrite or delete A\'s receipt', async () => {
  await rpc(A, 'save_list', receipt); expect(await rpc(B, 'my_lists')).toEqual([]);
  await expect(rpc(B, 'save_list', { ...receipt, lines: [] })).rejects.toThrow();
  await rpc(B, 'delete_list', receipt.id); expect(await rpc(A, 'my_lists')).toHaveLength(1);
});
test('shared prices carry only the agreed fields', async () => {
  const [p] = (await rpc(null, 'catalog')).prices;
  expect(Object.keys(p).sort()).toEqual(['amount', 'date', 'itemId', 'kindId', 'lineId', 'paid', 'placeId', 'unit']);
  const all = JSON.stringify(await rpc(null, 'catalog')); expect(all).not.toContain(A); expect(all).not.toContain(receipt.id);
});
test('deleting an account keeps shared prices and nothing else', async () => {   // starts from an empty database
  await rpc(A, 'save_list', receiptWithOnePricedAndOneBlankLine); await rpc(A, 'save_list', privateReceipt);
  await rpc(A, 'delete_account');
  expect((await db.query('select owner from lists')).rows).toEqual([{ owner: null }]);
  expect((await db.query('select 1 from lines')).rows).toHaveLength(1);
  expect((await db.query('select 1 from auth.users where id = $1', [A])).rows).toEqual([]);
});
// rules.test.ts
test('sending the same receipt twice keeps one', ...)               // 1 list, same line count
test('an older copy never replaces a newer one', ...)               // updatedAt earlier -> stored lines unchanged
test('private and unfinished lists share nothing', ...)             // catalog().prices is []
test('fixing a receipt fixes the price; deleting removes it', ...)  // paid 43800 -> 40000 -> gone
test('a future date becomes today', ...)
test('the 101st price is kept on the receipt but not shared', ...)  // {held: 1}, 100 rows with shared_on, 101 lines in my_lists
test('two people hide a price, one person twice does not', ...)
test('a shop 2,900 m away is accepted, 3,100 m is refused', ...)
test('adding " PORK " returns the existing pork id', ...)
// owner.test.ts
test('others are refused every owner function', ...)                // A calling each owner_* rejects
test('merge moves prices and keeps offline phones working', async () => {
  await rpc(OWNER, 'owner_merge', 'item', bugasId, riceId);
  await rpc(A, 'save_list', receiptFor(bugasId));                   // sent later, with the old id
  expect((await rpc(null, 'catalog')).prices[0].itemId).toBe(riceId);
});
test('merging adds the old names to search', ...)                   // rice.aliases contains the merged item's name
test('restoring a reported price shows it again, for good', ...)    // stays visible after a third report
```

Where a test shows `...`, the comment beside it, or its name, is the exact assertion. The same goes for later tasks.
- [ ] **Step 3: Run `npx vitest run tests/db`.** Expected: FAIL, no migration. The three files run side by side.
- [ ] **Step 4: Write the migration.** Kinds of a merged item move across, and kinds with the same name merge too.
- [ ] **Step 5: Run again.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: shared price database with private receipts`

---

### Task 8: Sync, sign-in and sign-out

**Files:** Create `src/store/remote.ts`, `src/store/fakeRemote.ts`, `src/store/sync.ts`; Test `tests/store/sync.test.ts`

**Interfaces — Produces:**

```ts
export interface Remote {
  userId(): Promise<string | null>; requestCode(email: string): Promise<void>; verifyCode(email: string, code: string): Promise<string>; signOut(): Promise<void>;
  catalog(): Promise<Catalog>; myLists(): Promise<ShoppingList[]>; saveList(l: ShoppingList): Promise<{ held: number }>; deleteList(id: string): Promise<void>;
  addItem(i: Item, lang: Lang): Promise<string>; addKind(k: Kind): Promise<string>; addPlace(p: Place): Promise<string>;
  reportPrice(lineId: string): Promise<void>; deleteAccount(): Promise<void>; isOwner(): Promise<boolean>; ownerQueue(): Promise<OwnerQueue>;
  ownerRename(type: Named, id: string, names: Names): Promise<void>; ownerMerge(type: Named, from: string, into: string): Promise<void>;
  ownerSetHidden(type: Named | 'price', id: string, hidden: boolean): Promise<void>;
}
export type Named = 'item' | 'kind' | 'place';
export interface OwnerQueue { items: Item[]; kinds: Kind[]; places: Place[]; prices: (Price & { reports: number })[] }
```

- `sync.ts`: `sync(r: Remote): Promise<'ok' | 'offline' | 'failed'>`, `signIn(r: Remote, email: string, code: string): Promise<'done' | 'otherUnsent'>`, `replaceAccount(r: Remote): Promise<void>` (the shopper agreed to drop the other person's unsent receipts), `signOut(r: Remote): Promise<'done' | 'unsent'>`, `answerShare(yes: boolean): void`, `startSync(r: Remote): void`

- [ ] **Step 1: Write the failing tests** against `fakeRemote`, which can be told to fail before or after saving:

```ts
test('visitors get prices; nothing of theirs is sent', ...)             // saveList and add* not called, catalogAt set
test('a dropped reply leads to one receipt, not two', async () => {
  fake.failAfterSave(1); expect(await sync(fake)).toBe('offline'); expect(await sync(fake)).toBe('ok');
  expect(await fake.myLists()).toHaveLength(1); expect(getState().lists.every(l => !l.dirty)).toBe(true);
});
test('new names go first, and lines follow the id the server gives back', ...)  // addPlace returns 'existing' -> saved line.placeId is 'existing'
test('an edit made while sending is not lost', ...)                      // changed updatedAt mid-save -> still dirty
test('merged items on an offline list point to the merged one', ...)     // catalog item mergedInto -> local line.itemId updated
test('receipts deleted on another phone disappear; unsent ones stay', ...)
test('first sign-in adds this phone\'s receipts and asks before sharing', async () => {
  seedLocalReceipt({ shared: false }); expect(await signIn(fake, 'a@example.com', '123456')).toBe('done');
  expect(await fake.myLists()).toHaveLength(1); expect((await fake.catalog()).prices).toHaveLength(0); expect(getState().askToShare).toBe(true);
  answerShare(true); await sync(fake); expect((await fake.catalog()).prices).toHaveLength(1);
});
test('a second person never receives the first person\'s receipts, and is warned first', async () => {
  await signIn(fake, 'a@example.com', '123456'); seedLocalReceipt(); fake.expireSession();
  expect(await signIn(fake, 'b@example.com', '123456')).toBe('otherUnsent');
  await sync(fake); expect(await fake.myLists()).toEqual([]); expect(getState().lists.some(l => l.finished)).toBe(true);
  await replaceAccount(fake);
  expect(await fake.myLists()).toEqual([]); expect(getState().lists.some(l => l.finished)).toBe(false);
});
test('an expired session keeps receipts on the phone', ...)              // userId null, accountId set -> lists kept, nothing sent
test('sign-out clears the phone, but refuses while receipts are unsent', ...)   // offline -> 'unsent', lists kept
test('prices over the daily limit are counted for the shopper', ...)     // saveList returns held 2 -> heldCount 2
```

- [ ] **Step 2: Run the file.** Expected: FAIL.
- [ ] **Step 3: Implement.** `sync` sends nothing unless `r.userId()` equals `accountId`. Order: deletions, new items, kinds, places, unsent lists, then fetch the catalogue and `my_lists`, then `mergeOpen`. Clear `dirty` only if `updatedAt` is unchanged since sending. Only one sync runs at a time. `startSync` runs on opening, on `online`, when the page becomes visible, and 2 seconds after a change. The Supabase version uses `signInWithOtp` and `verifyOtp({ email, token, type: 'email' })`. `fakeRemote` is plain storage with no permission rules; those are tested in Task 7. `npm run dev` uses it with `devCatalog.json` when `VITE_SUPABASE_URL` is missing; `npm run build` stops with an error instead.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: offline-first sync and email-code sign-in`

---

### Task 9: List and trip screens

**Files:** Create `src/components/ItemPicker.tsx`, `src/screens/ListScreen.tsx`, `src/screens/TripsScreen.tsx`; Modify `src/App.tsx`; Test `tests/screens/plan.test.tsx`

**Interfaces — Consumes:** `searchItems`, `similar` (Task 3), `knownPrices` (Task 4), `planTrips`, `applyTrip` (Task 5), `openList` (Task 6). **Produces:** `<ItemPicker onPick={(itemId: string, kindId: string | null) => void} />`. "Start shopping" saves `applyTrip` to the open list, so closing the app loses nothing.

- [ ] **Step 1: Write the failing tests** (jsdom, `fakeRemote`, screen in Filipino unless noted)

```tsx
test('type "bugas", add rice, set 5 kg', ...)            // list shows "Bigas", 5, kg; "any kind" selected
test('a new item shows similar ones before it can be added', ...)   // "Bigass" -> Bigas offered above "add new"
test('shows the design trips with savings', ...)         // English: "One stop" ₱766, "saves ₱27", "about 300 m"
test('names missing items and items with no price yet', ...)
test('using my location changes distances and saves nothing', async () => {   // geolocation stubbed at 10.12345
  await user.click(useLocation); expect(JSON.stringify(localStorage)).not.toContain('10.12345');
});
test('a stop links to directions', ...)                  // href starts https://www.google.com/maps/dir/?api=1&destination=
test('opening for the first time with no signal explains itself', ...)       // no catalogue -> message, not a blank screen
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Each trip card shows size, stops, distance, total and saving in words. Opening one lists the stops in order with what to buy and at which stall, plus "Start shopping". Bundle and pile prices say "sizes vary", and each price shows the size it came from and its age.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Look at it at 375 px wide** in `npm run dev`. Text and buttons meet the constraints and nothing scrolls sideways, in all three languages.
- [ ] **Step 6: Commit** `feat: shopping list and trip options`

---

### Task 10: Shopping and receipt screens

**Files:** Create `src/screens/ShopScreen.tsx`, `src/screens/ReceiptsScreen.tsx`, `src/components/PlacePicker.tsx`; Test `tests/screens/errand.test.tsx`

**Interfaces — Consumes:** `finish`, `total`, `weekTotal`, `lastPaid` (Task 6), `usual`, `isOdd` (Task 4), `ItemPicker` (Task 9). **Produces:** `<PlacePicker value={string | null} onPick={(placeId: string) => void} />`, with recent places first; adding a stall needs a section plus a name or number, and shows similar stalls first.

- [ ] **Step 1: Write the failing tests**

```tsx
test('a full errand: list, trip, tick, pay, receipt', ...)
  // belly 1.2 kg paid 438 -> "₱365 per kilo"; stall prefilled; receipt has the total and "Personal record, not an official receipt"
test('an item not on the list can be added while shopping', ...)
test('an odd price asks before saving, and can be kept', ...)          // 3800 against a usual of 380 -> "Is that right?"
test('unclear money shows a message and saves nothing', ...)           // "1,5"
test('a blank price stays on the receipt', ...)
test('unticked items are on the next list', ...)
test('the date can go back but not forward', ...)                      // input max = today
test('editing or deleting a receipt marks it to send', ...)            // dirty true, or id in deletedListIds
test('a signed-in shopper can make a receipt private', ...)            // shared false, dirty true
test('without an account: "only on this phone", and no share switch', ...)
test('what was typed survives closing the page midway', ...)           // remount -> values still there
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Every change is saved as it is typed. Number fields use `inputmode="decimal"`. Finish is disabled until something is ticked. If `heldCount > 0`, say how many prices were not shared because of the daily limit.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Check at 375 px** as in Task 9, then commit `feat: shopping mode and receipts`

---

### Task 11: Prices, places and map

**Files:** Create `src/screens/PricesScreen.tsx`, `src/screens/MapScreen.tsx`; Modify `src/components/PlacePicker.tsx`, `src/config.ts`; Test `tests/screens/prices.test.tsx`

- [ ] **Step 1: Write the failing tests** (Leaflet replaced by a stub)

```tsx
test('pork shows every kind, cheapest first, with age and size', ...)  // "bought yesterday", "5 kg for ₱240"
test('old prices come last and say "old" in words', ...)
test('offline shows when prices were last loaded', ...)
test('"looks wrong" needs sign-in and is sent once', ...)
test('a new shop needs a name and a confirmed pin within 3 km', ...)
test('a shop named <img onerror> appears as plain text', ...)
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `config.ts` holds `TILE_URL` and the credit "© OpenStreetMap contributors", which is always visible. Tapping a pin opens a React panel below the map with that place's latest prices, not a Leaflet popup. The new-shop pin is set by "I'm here now" or by tapping the map, then confirmed. Load Leaflet only when the map opens. Provide the same places as a plain list for screen readers and for when tiles fail to load.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Check at 375 px**, then commit `feat: price search and market map`

---

### Task 12: Account, privacy notice and owner page

**Files:** Create `src/screens/AccountScreen.tsx`, `src/screens/PrivacyScreen.tsx`, `src/screens/OwnerScreen.tsx`; Test `tests/screens/account.test.tsx`

- [ ] **Step 1: Write the failing tests**

```tsx
test('email, then 6-digit code, then signed in', ...)       // privacy link visible before the email is sent
test('a wrong or expired code explains itself and allows another try', ...)
test('asks about sharing earlier receipts, naming how many', ...)
test('warns before dropping another person\'s unsent receipts, and can back out', ...)   // "back out" signs out, receipts kept
test('signing out with unsent receipts warns first', ...)
test('deleting the account says what stays, needs a second tap, then clears the phone', ...)
test('the owner page is hidden from everyone else', ...)
test('the owner can rename in three languages, merge, hide and restore', ...)   // each calls the matching Remote method once
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The code field uses `autocomplete="one-time-code"`. The resend button waits 60 seconds, which is Supabase's limit. Merge shows both names and how many prices will move, then asks for confirmation. The privacy notice covers what is kept, why, who can see it, that location never leaves the phone, how to delete everything, and a contact address from `config.ts`.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: accounts, privacy notice and owner page`

---

### Task 13: Home screen, offline and in-app browsers

**Files:** Create `src/install.ts`, `public/` icons (192, 512, maskable, Apple 180); Modify `vite.config.ts`, `src/App.tsx`; Test `tests/install.test.ts`

**Interfaces — Produces:** `browserKind(userAgent: string, standalone: boolean): 'installed' | 'inApp' | 'ios' | 'other'`

- [ ] **Step 1: Write the failing tests.** Real user-agent strings for the Facebook, Messenger, Instagram and TikTok in-app browsers give `inApp`; iPhone Safari gives `ios`; Android Chrome gives `other`; standalone gives `installed`. A visitor with receipts sees the "only on this phone" message before the install steps.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The service worker saves only the app's own files. It must not save map tiles, whose policy limits bulk copying, or Supabase replies, which `AppState` already keeps. Android uses `beforeinstallprompt`; iPhones get written steps; in-app browsers get "open in your browser" steps.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Check offline.** Run `npm run build` and `npx vite preview` with the env values pointing at a dummy address, load once, stop the server, reload. Expected: the app opens and shows the list.
- [ ] **Step 6: Commit** `feat: installable and works offline`

---

### Task 14: Launch

**Files:** Create `wrangler.jsonc` (`assets.directory: "./dist"`, no server code), `docs/launch.md`

Steps marked **Owner** need the owner's accounts, money or decision. Never create accounts, buy anything or accept terms for them.

- [ ] **Step 1: Run `npm run check`, and `npm run build` with dummy env values.** Expected: everything passes.
- [ ] **Step 2: Write `docs/launch.md`** covering steps 3 to 8 in plain language, with every setting named.
- [ ] **Step 3 (Owner):** create a Supabase project; buy the web address; choose an email-sending service; decide on the free or paid database plan.
- [ ] **Step 4:** Apply the migration and seed. Set the email code length to 6, put `{{ .Token }}` in both the "Magic link" and "Confirm sign up" email templates, and connect the email service. Add the owner's user id to `app_owner`.
- [ ] **Step 5 (Owner):** give the market's name, map pin and sections; correct `starter-items.csv`; have fluent speakers check `fil.ts` and `ceb.ts`; confirm the guhit; confirm what the Data Privacy Act requires.
- [ ] **Step 6 (Owner approves):** publish to Cloudflare on the bought address.
- [ ] **Step 7: Check the live site with two test accounts.** One cannot see the other's receipt, a shared price appears for a visitor, and deleting an account works against the real `auth.users`.
- [ ] **Step 8 (Owner, with help):** do one full errand on a real Android phone and a real iPhone, including with the signal off, opening from a group chat, and adding to the home screen. Fix what fails, then print the poster.
