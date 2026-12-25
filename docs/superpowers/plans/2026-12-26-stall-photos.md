# Stall Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A shopper can photograph the stall they bought from and see it the next time, on their phone only. A store can add its own photo, public once the owner approves that exact photo.

**Architecture:** Shoppers' photos live in IndexedDB behind a small `PhotoDisk` interface and are held in memory while the app is open. Stores' photos are rows in a new `store_photos` table that hangs off the store's row in `lists`, so closing a store or deleting an account removes them. The catalogue names each public photo by its own id, and phones fetch and keep the pictures they need.

**Tech Stack:** TypeScript, React 19, Vite, Vitest with Testing Library, PGlite for the database tests. Nothing to install.

**Spec:** `docs/superpowers/specs/2026-12-26-stall-photos-design.md` (approved)

## Global Constraints

- A shopper's photo is never sent in any request.
- A store's id (`lists.id`) never reaches anyone but that store and the owner: its approval code comes from it. Photos have their own random id, and a new one each time.
- Pictures are base64 JPEG **without** the `data:` prefix everywhere in code. At most 800 px on the longest side and 150 KB (153,600 bytes) before base64.
- Every visible word goes in `en.ts`, `fil.ts` and `ceb.ts`. `tests/i18n.test.ts` fails if one is missing or its blanks differ.
- Buttons at least 48 px, nothing shown by colour alone, no drawing in place of a missing photo.
- No new dependency. Database changes go into `001_init.sql`, because nothing is live yet.
- Every SQL function is `security definer set search_path = ''` with `public.` names, and is granted explicitly at the end of the file. `tests/db/privacy.test.ts` checks this.
- Work on a branch, not `main`. Do not push.

## Review Focus

1. **A new photo fails to save because the phone is full.** The old photo of that stall is still there. (Task 2)
2. **A store is removed while its photo is downloading.** The photo is not kept. (Task 2)
3. **The first picture could not be read, and the same one is picked again.** It is tried again. (Task 3)
4. **The place is changed after taking the photo.** The line shows the new place's photo, or the buttons. The photo stays with the first stall. (Task 3)
5. **The waiting photo has not loaded on the owner's screen.** It cannot be approved unseen. (Task 5)

## Files

```
supabase/migrations/001_init.sql   store_photos, its functions, catalog, my_store, owner_queue, owner_set_store
src/types.ts                       Photo, PhotoInfo, Catalog.photos
src/config.ts                      PHOTO_MAX_SIDE, PHOTO_MAX_BYTES
src/store/remote.ts, fakeRemote.ts five new or changed calls
src/core/photos.ts                 new: which photo belongs to a place
src/shrink.ts                      new: any picture to a small JPEG
src/store/photos.ts                new: photos on this phone
src/components/PhotoInputs.tsx     new: "take" and "choose", with their errors
src/components/StallPhoto.tsx      new: thumbnail, large view, offer to take one
src/components/RemotePhoto.tsx     new: a photo straight from the server, never kept
src/screens/{Shop,List,Trips,Account,Store,Owner,Privacy}Screen.tsx, src/App.tsx, src/main.tsx, src/store/sync.ts, src/styles.css
src/i18n/{en,fil,ceb}.ts           wording, added by each task
tests/photos.ts                    new: memoryDisk, dialog stand-in
tests/db/photos.test.ts, tests/core/photos.test.ts, tests/store/photos.test.ts, tests/screens/photos.test.tsx   new
docs/launch.md                     new checks
```

---

### Task 1: Stores' photos on the server

**Files:**
- Modify: `supabase/migrations/001_init.sql`, `src/types.ts`, `src/store/remote.ts`, `src/store/fakeRemote.ts`, `tests/make.ts`
- Test: `tests/db/photos.test.ts` (new), `tests/db/stores.test.ts`, `tests/db/privacy.test.ts`, `tests/store/remote.test.ts`

**Interfaces — Produces:**

```ts
// types.ts
export interface PhotoInfo { id: string; date: string } // date: YYYY-MM-DD, the day it was added
// Catalog gains, optional because phones may hold an older copy:
photos?: (PhotoInfo & { placeId: string })[] // approved photos of stores, one for each place at most

// remote.ts: Store gains, and so do the stores in OwnerQueue
photo: PhotoInfo | null; waitingPhoto: PhotoInfo | null

// Remote gains
storePhoto(id: string): Promise<string | null>;           // base64 JPEG, null when gone or not allowed
saveStorePhoto(jpeg: string): Promise<void>;              // replaces the waiting one
removeStorePhoto(): Promise<void>;                        // the public and the waiting one
ownerSetPhoto(id: string, approved: boolean): Promise<void>; // false removes it
// and changes
ownerSetStore(id: string, approved: boolean, photoId?: string | null): Promise<void>; // photoId: the waiting photo the owner saw

export const PHOTO_CHANGED = 'the photo changed'; // the message of the refusal, from both servers

// tests/make.ts
export const jpeg = (fill = 'a', bytes = 12): string => btoa('\xff\xd8\xff' + fill.repeat(bytes - 3));
```

SQL functions, with these argument names: `store_photo(p_id uuid) returns text`, `save_store_photo(p_jpeg text)`, `remove_store_photo()`, `owner_set_photo(p_id uuid, p_approved boolean)`, `owner_set_store(p_id uuid, p_approved boolean, p_photo uuid default null)`.

- [ ] **Step 1: Write the failing database tests** in `tests/db/photos.test.ts`

Setup as in `stores.test.ts` (`OWNER`, `SELLER`, `A`, a stall, `delete from lists` before each), with `RIVAL` and `otherPlace` for a second store. Helpers:

```ts
const mine = (who = SELLER) => rpc(who, 'my_store');
const publicPhotos = async () => (await rpc(null, 'catalog')).photos;
const add = async (fill = 'a', who = SELLER) => { await rpc(who, 'save_store_photo', jpeg(fill)); return (await mine(who)).waitingPhoto.id as string; };
async function open(who = SELLER, at = placeId) { await rpc(who, 'open_store', at); return (await mine(who)).id as string; }
```

```ts
test('a photo is public once the owner approves the store with it', async () => {
  const store = await open(), photo = await add();
  expect(await publicPhotos()).toEqual([]);
  expect((await rpc(OWNER, 'owner_queue')).stores).toMatchObject([{ id: store, photo: null, waitingPhoto: { id: photo, date: today() } }]);
  await rpc(OWNER, 'owner_set_store', store, true, photo);
  expect(await publicPhotos()).toEqual([{ id: photo, placeId, date: today() }]); // and nothing that gives the store's id away
  expect(await rpc(null, 'store_photo', photo)).toBe(jpeg('a'));
  expect(await mine()).toMatchObject({ approved: true, photo: { id: photo }, waitingPhoto: null });
});

test('approving a photo that has changed since is refused, and approves nothing', async () => {
  const store = await open(), seen = await add('a');
  await add('b');
  for (const photo of [seen, null]) await expect(rpc(OWNER, 'owner_set_store', store, true, photo)).rejects.toThrow('the photo changed');
  await expect(rpc(OWNER, 'owner_set_photo', seen, true)).rejects.toThrow('the photo changed');
  expect(await mine()).toMatchObject({ approved: false, photo: null });
});

test('a later photo waits, and the old one stays up until then', async () => {
  const store = await open(), first = await add('a');
  await rpc(OWNER, 'owner_set_store', store, true, first);
  const second = await add('b');
  expect(await publicPhotos()).toMatchObject([{ id: first }]);
  await rpc(OWNER, 'owner_set_photo', second, true);
  expect(await publicPhotos()).toMatchObject([{ id: second }]);
  expect(await rpc(null, 'store_photo', first)).toBeNull();
});

test('a waiting photo is only for its store and the owner', async () => {
  await open();
  await open(RIVAL, otherPlace);
  const photo = await add();
  for (const who of [null, A, RIVAL]) expect(await rpc(who, 'store_photo', photo)).toBeNull();
  for (const who of [SELLER, OWNER]) expect(await rpc(who, 'store_photo', photo)).toBe(jpeg('a'));
  await expect(rpc(A, 'save_store_photo', jpeg())).rejects.toThrow('no store');
  await expect(rpc(A, 'owner_set_photo', photo, true)).rejects.toThrow('owner only');
});

test('only a JPEG of up to 150 KB is taken', async () => {
  await open();
  await rpc(SELLER, 'save_store_photo', jpeg('a', 153_600));
  for (const bad of [jpeg('a', 153_601), btoa('\x89PNG and more'), '%%%']) await expect(rpc(SELLER, 'save_store_photo', bad)).rejects.toThrow();
  expect((await mine()).waitingPhoto).not.toBeNull(); // the good one is still there
});
```

Two more, each asserting `select count(*)::int as n from store_photos`:
- `test.each` named `'both photos go when %s'`: the store removes them (`remove_store_photo`, the store itself stays), the store closes (`delete_list`), the owner removes the store (`owner_set_store` with `false`), the account is deleted (`delete_account`, with a new `user()` each time). Each starts with one public and one waiting photo and ends with 0.
- `'a hidden place shows no photo, and of two merged stores the last approved is shown'`: hiding the place with `owner_set_hidden` empties `publicPhotos()` and makes `store_photo` null for a visitor. After showing it again and merging a second approved store's place into it, `publicPhotos()` is one row: the photo approved last, with the merged `placeId`.

- [ ] **Step 2: Update the tests that list everything**
  - `stores.test.ts` lines 31, 35 and 36 use `toEqual`: add `photo: null, waitingPhoto: null`.
  - `privacy.test.ts`: visitors can call `['catalog', 'store_photo']`; add `owner_set_photo`, `remove_store_photo`, `save_store_photo` and `store_photo` to the signed-in list, in alphabetical order.
  - `remote.test.ts`: also call the four new methods, `ownerSetStore('x', true)`, `myStore()`, `openStore('x')`, `saveStorePrice(...)`, `removeStorePrice('x')` and `confirmStorePrices()`; `toHaveLength(24)`. It reads argument names from the SQL, so `ownerSetStore` must always send `p_photo` (`photoId ?? null`).

- [ ] **Step 3:** Run `npx vitest run tests/db tests/store/remote.test.ts`. Expected: FAIL, `store_photo` does not exist.

- [ ] **Step 4: Write the SQL.** This table was tried in PGlite on 26 December 2026: the size, the type, the one-public-one-waiting index and the cascade all behave as the tests expect.

```sql
-- A store's photos. The id is all others get: the list's own id is the store's secret code.
create table store_photos (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references lists on delete cascade,
  jpeg bytea not null check (octet_length(jpeg) <= 153600 and substring(jpeg from 1 for 3) = '\xffd8ff'),
  added_on date not null default manila_today(),
  approved_at timestamptz -- null while it waits for the owner
);
create unique index on store_photos (list_id, (approved_at is null)); -- one public and one waiting
```

  - Turn row security on beside the other tables.
  - A view `public_photos (id, place_id, added_on, jpeg)`: approved photos of approved stores at places that are not hidden, `distinct on (store_place)` with the latest `approved_at`. `catalog()` lists it without `jpeg`. `store_photo` reads it, or the table when the caller is that store or the owner.
  - Read with `replace(encode(jpeg, 'base64'), e'\n', '')`, because Postgres breaks base64 into lines. Write with `decode(p_jpeg, 'base64')`.
  - `save_store_photo` takes the same per-person lock as `save_store_price` and raises `no store` the same way. It deletes the waiting row and inserts a new one.
  - Approving a photo: raise `the photo changed` unless a waiting row has that id, then delete the store's public row, then set `approved_at = now()`. In that order, or the index refuses it. `owner_set_store` first raises `the photo changed` if the waiting photo's id `is distinct from p_photo`, then does this when `p_photo` is given.
  - `owner_set_photo(id, false)` deletes that row, public or waiting, and raises the same when there is none.
  - Grants: `store_photo(uuid)` to both roles, the rest to `authenticated`. Update `owner_set_store(uuid, boolean, uuid)` there.

- [ ] **Step 5: Add the calls to `remote.ts` and `fakeRemote.ts`.** The fake keeps pictures in a `Map` by id, applies the same rules (waiting until approved, `PHOTO_CHANGED`, who may read), and puts `photos` in its catalogue. It does not check the size or type.

- [ ] **Step 6:** Run `npm run check`. Expected: PASS.

- [ ] **Step 7: Commit** `feat: a store can have a photo that the owner approves`

---

### Task 2: Photos on the phone

**Files:**
- Create: `src/core/photos.ts`, `src/shrink.ts`, `src/store/photos.ts`, `tests/photos.ts`
- Modify: `src/types.ts`, `src/config.ts`, `src/main.tsx`
- Test: `tests/core/photos.test.ts`, `tests/store/photos.test.ts`

**Interfaces:**
- Consumes: `Remote.storePhoto`, `Catalog.photos`, `jpeg()` from Task 1.
- Produces:

```ts
// types.ts
export interface Photo { id: string; placeId: string; mine: boolean; at: string; jpeg: string } // at: when it was taken; for a store's, the day it was added

// config.ts
export const PHOTO_MAX_SIDE = 800;
export const PHOTO_MAX_BYTES = 150 * 1024; // the server refuses more

// core/photos.ts
placeKey(s: AppState, placeId: string): string                         // follows movedIds, then merges
photoFor(s: AppState, photos: Photo[], placeId: string): Photo | null  // the newest own one, else the store's

// shrink.ts
fitWithin(width: number, height: number, max: number): { width: number; height: number } // never enlarges, whole pixels, at least 1
shrink(file: Blob): Promise<string>                                    // rejects when it is not a picture

// store/photos.ts
export interface PhotoDisk { all(): Promise<Photo[]>; put(p: Photo): Promise<void>; remove(ids: string[]): Promise<void> }
export const indexedDbDisk: PhotoDisk
loadPhotos(disk?: PhotoDisk): Promise<void>  // main.tsx calls it once; tests pass their own disk
getPhotos(): Photo[]
usePhotos(): Photo[]
ownPhotoCount(): Promise<number>             // waits for loading to finish
saveOwnPhoto(placeId: string, jpeg: string): Promise<void>
removeOwnPhoto(placeId: string): Promise<void>
clearOwnPhotos(): Promise<void>
fetchStorePhotos(r: Remote, placeIds: string[]): Promise<void>

// tests/photos.ts
memoryDisk(start?: Photo[]): PhotoDisk & { rows: Map<string, Photo>; full: boolean } // full: put rejects
```

- [ ] **Step 1: Write the failing tests**

`tests/core/photos.test.ts`: `photoFor` returns the shopper's own photo before the store's; the newest of two own photos after their stalls are merged; the photo of a place whose id changed through `movedIds`; `null` for another place. `fitWithin(3000, 4000, 800)` is `{ width: 600, height: 800 }`, `fitWithin(300, 200, 800)` is unchanged, `fitWithin(5000, 1, 800)` is `{ width: 800, height: 1 }`.

`tests/store/photos.test.ts` (jsdom; `loadPhotos(memoryDisk())` and `reset()` after each):

```ts
test('a new photo takes the place of the old one, on the disk too', ...)         // one row, the new jpeg
test('when the phone is full, saving rejects and the old photo stays', ...)      // disk.full = true
test('photos are there again after loading', ...)                                // save, loadPhotos(sameDisk)
test('clearing removes own photos and keeps those of stores', ...)
test('photos of stores are fetched once for the places asked, and work without a signal after that', async () => {
  // catalogue with photos for 'nine' and 'ten'; ask for 'nine' twice at the same time
  expect(spy).toHaveBeenCalledTimes(1);
  expect(getPhotos()).toMatchObject([{ id: 'p9', placeId: 'nine', mine: false }]);
});
test('a photo that is no longer in the catalogue is deleted', ...)
test('a photo whose store is removed while it downloads is not kept', ...)       // the catalogue changes before storePhoto resolves
test('no signal is not an error, and the next call tries again', ...)            // rejects with Offline, then resolves
test('a photo of the shopper is never sent', async () => {
  // every method of the remote replaced by a spy; save an own photo, then sync and fetchStorePhotos
  expect(JSON.stringify(calls)).not.toContain(jpeg('secret'));
});
```

- [ ] **Step 2:** Run `npx vitest run tests/core/photos.test.ts tests/store/photos.test.ts`. Expected: FAIL, modules not found.

- [ ] **Step 3: Implement.**
  - `store/photos.ts` keeps one array in memory, read with `useSyncExternalStore` as `local.ts` does. Mark it: `shortcut: every photo is held in memory, load them one at a time past about 200`.
  - Save by putting the new row first and deleting the older ones for the same `placeKey` after, so a failure loses nothing. Memory changes only after the disk has, here and when removing or clearing.
  - `indexedDbDisk` uses database `searchmy-photos`, store `photos`, key `id`. Open a connection for each call and close it after: iPhones drop connections while the app is in the background.
  - Until `loadPhotos` is called there are no photos and nothing to wait for, so existing tests need no change. If the disk cannot be read, log it and start with no photos: the app must still open, and signing out must still work.
  - After the first own photo is saved, call `navigator.storage?.persist?.()` and ignore its answer.
  - Read the disk again when the page becomes visible, so another tab that signed out is followed.
  - `fetchStorePhotos` first deletes kept store photos whose id is not in `catalog.photos`. Then, one at a time, it fetches those missing for `placeIds`, skipping ids already being fetched. Before keeping one it checks the catalogue again. The deleting happens with no `placeIds` too.
  - `shrink` loads the file in an `<img>` through an object URL (browsers then turn it the right way up), draws it on a white canvas at `fitWithin` size, and tries JPEG quality 0.8, 0.6, 0.4. If it is still over `PHOTO_MAX_BYTES`, it halves the size and starts again. Release the object URL in every case.
  - `main.tsx` calls `loadPhotos()` before rendering, without waiting for it.

- [ ] **Step 4:** Run `npm run check`. Expected: PASS. `shrink` and `indexedDbDisk` need a real browser and are checked in Task 6.

- [ ] **Step 5: Commit** `feat: keep photos of stalls on the phone`

---

### Task 3: Shopper screens

**Files:**
- Create: `src/components/PhotoInputs.tsx`, `src/components/StallPhoto.tsx`
- Modify: `src/screens/ShopScreen.tsx`, `src/screens/ListScreen.tsx`, `src/screens/TripsScreen.tsx`, `src/App.tsx`, `src/styles.css`, `src/i18n/{en,fil,ceb}.ts`
- Test: `tests/screens/photos.test.tsx`

**Interfaces:**
- Consumes: Task 2.
- Produces:

```tsx
/** Two labelled file inputs. Shrinks the picture, then hands it over. Shows photoUnreadable, or `failed` when onPick rejects. */
function PhotoInputs(props: { take: Key; failed?: Key; onPick: (jpeg: string) => Promise<void> })
/** The photo of a place, or with `offer` the buttons to take one, or nothing. */
function StallPhoto(props: { placeId: string; offer?: boolean })
```

`TripsScreen` now takes `remote`.

- [ ] **Step 1: Add the wording**

| Key | English | Filipino | Bisaya |
|---|---|---|---|
| `takeStallPhoto` | Take a photo of this stall | Kunan ng litrato ang puwestong ito | Kuhai og litrato kining puwestoha |
| `takeShopPhoto` | Take a photo of this shop | Kunan ng litrato ang tindahang ito | Kuhai og litrato kining tindahana |
| `choosePhoto` | Choose a picture | Pumili ng litrato | Pagpili og litrato |
| `photoOnlyYou` | Only you will see it. | Ikaw lang ang makakakita nito. | Ikaw ra ang makakita niini. |
| `photoOf` | Photo of {place} | Litrato ng {place} | Litrato sa {place} |
| `photoYours` | Your photo | Litrato mo | Imong litrato |
| `photoFromStore` | Photo from the store | Litrato mula sa tindahan | Litrato gikan sa tindahan |
| `photoYoursOn` | Your photo, {date}. It is only on this phone. | Litrato mo, {date}. Nasa teleponong ito lang ito. | Imong litrato, {date}. Ania ra kini niining teleponoha. |
| `photoFromStoreOn` | Photo from the store, {date} | Litrato mula sa tindahan, {date} | Litrato gikan sa tindahan, {date} |
| `takeNewPhoto` | Take a new one | Kumuha ng bago | Pagkuha og bag-o |
| `takeMyOwn` | Take my own | Kumuha ng sarili kong litrato | Pagkuha og akong kaugalingong litrato |
| `removePhoto` | Remove photo | Alisin ang litrato | Tangtanga ang litrato |
| `close` | Close | Isara | Isira |
| `photoUnreadable` | This picture could not be opened. Try another one. | Hindi mabuksan ang litratong ito. Sumubok ng iba. | Dili maablihan kining litratoha. Sulayi ang lain. |
| `photoNotSaved` | The photo was not saved. This phone may be full. You can still finish your shopping. | Hindi na-save ang litrato. Baka puno na ang teleponong ito. Puwede mo pa ring tapusin ang pamimili mo. | Wala ma-save ang litrato. Basin puno na kining teleponoha. Mahuman gihapon nimo ang imong pagpamalit. |

- [ ] **Step 2: Write the failing tests** in `tests/screens/photos.test.tsx`

Set up like `errand.test.tsx`. `vi.mock('../../src/shrink')` returns `jpeg('new')`. The test browser has no `showModal` or `close` for `<dialog>`, so `tests/photos.ts` also exports `standInDialog()`, which adds both (set `open`; `close` also fires the `close` event). Upload with `user.upload(screen.getByLabelText('Take a photo of this stall'), file)`.

```tsx
test('after ticking, one tap takes a photo, and it is there the next time', ...)
  // unticked: no "Take a photo"; ticked with a place: offered with "Only you will see it."
  // after the upload: a button named "Photo of Meat, Stall 9. Your photo" has the focus, and the offer is gone
  // a new open list with the same place, on #shop and on #list: the same button is there
test('two things from one stall are asked about once, and both show the photo', ...)
test('nothing is offered without a place, or where the store has a photo', ...)
test('changing the place shows the photo of the new place, or offers one', ...)
test('a photo opens large, and can be replaced or removed', ...)
  // dialog named "Meat, Stall 9" with photoYoursOn for today; "Take a new one"; "Remove photo" brings the offer back
test('a photo of a store opens with "Take my own", and the own one then comes first', ...)
  // removing the own one shows the store's again
test('a trip shows the photo at each stall, and at a shop', ...)
test('a picture that cannot be read says so, and the same one can be tried again', ...)
  // shrink rejects once; "Finish and save receipt" is still enabled; the input is empty again (files has length 0); the second upload works
test('a full phone says so, and the receipt can still be finished', ...)
  // disk.full = true; then "Finish and save receipt" makes the receipt
```

- [ ] **Step 3:** Run `npx vitest run tests/screens/photos.test.tsx`. Expected: FAIL.

- [ ] **Step 4: Implement.**
  - `PhotoInputs`: two `<label className="button">`, each around a visually hidden `<input type="file" accept="image/*">`. The first has `capture="environment"`, because some Android phones otherwise offer no camera. The second, `choosePhoto`, is `quiet`. Clear `value` after each pick. Show the focus on the label with `:focus-within`. Use `useAction`'s `run` once for `shrink` and once for `onPick`, so each failure has its own message.
  - `StallPhoto`: the offer says `takeShopPhoto` for a shop and `takeStallPhoto` for a stall, with `photoOnlyYou` under it. A photo is an 84 px square button with the picture. Its name is `photoOf`, then `photoYours` or `photoFromStore`, and that second part is also visible beside it. It opens a `<dialog>` with `showModal()`, labelled by the place's name. Closing goes through `dialog.close()`, so the browser gives the focus back. Dates: `dateText(today(new Date(photo.at)), lang)`. Removing needs no second tap.
  - `ShopScreen`: after `BoughtFields` for a ticked line, with `offer` only on the first ticked line of that `placeKey`; after "Buy at" for an unticked one. `ListScreen`: after "Buy at". `TripsScreen`: under each stall's name, and under the stop's name for a shop.
  - `App` runs `fetchStorePhotos` for the places on the open list, and `TripsScreen` for `price.placeId` of every line in its trips. Both run again when the catalogue or those places change, and not on every key typed.
  - `styles.css`: `.thumb`, `dialog`, `dialog::backdrop`, and a visually hidden input. Pictures in the dialog are at most 60vh high and never cropped.

- [ ] **Step 5:** Run `npm run check`. Expected: PASS.

- [ ] **Step 6: Commit** `feat: take a photo of a stall and see it the next time`

---

### Task 4: Ask before photos are lost

**Files:**
- Modify: `src/store/sync.ts`, `src/screens/AccountScreen.tsx`, `src/i18n/{en,fil,ceb}.ts`
- Test: `tests/screens/account.test.tsx`, `tests/store/sync.test.ts`

**Interfaces:**
- Consumes: `ownPhotoCount`, `clearOwnPhotos`, `usePhotos`.
- Produces: `hasUnsent(s: AppState): boolean` from `sync.ts`. `clearPhone` stays as it is.

- [ ] **Step 1: Add the wording**

| Key | English | Filipino | Bisaya |
|---|---|---|---|
| `losePhotos` | This also deletes your photos of stalls and shops from this phone for good. Photos: {n}. | Tuluyan ding buburahin nito sa teleponong ito ang mga litrato mo ng mga puwesto at tindahan. Mga litrato: {n}. | Papason na gyod usab niini gikan niining teleponoha ang imong mga litrato sa mga puwesto ug tindahan. Mga litrato: {n}. |
| `signOutLosePhotos` | Sign out and delete them | Mag-sign out at burahin ang mga ito | Mag-sign out ug papason kini |
| `otherPhotosTitle` | Someone else’s photos are on this phone | May mga litrato ng ibang tao sa teleponong ito | Naay mga litrato sa laing tawo niining teleponoha |
| `otherPhotosText` | Another account was used on this phone. If you continue, its photos of stalls and shops are deleted for good. Photos: {n}. | May ibang account na ginamit sa teleponong ito. Kung magpapatuloy ka, tuluyang mabubura ang mga litrato nito ng mga puwesto at tindahan. Mga litrato: {n}. | Naay laing account nga gigamit niining teleponoha. Kon mopadayon ka, mapapas na gyod ang mga litrato niini sa mga puwesto ug tindahan. Mga litrato: {n}. |

- [ ] **Step 2: Write the failing tests** in `account.test.tsx`

```tsx
test('signing out says how many photos are lost, and needs a second tap', ...)
  // two photos: tap signOut -> losePhotos {n: 2}, still signed in; cancel keeps both; signOut, signOutLosePhotos -> signed out, no own photos
test('signing out with photos and unsent receipts asks about both, one after the other', ...)
test('deleting the account names the photos too, and deletes them', ...)
test('another person signing in is asked first when only photos would be lost', ...)
  // a@ signed in, everything sent, one photo; session expires; b@ signs in -> otherPhotosTitle and otherPhotosText {n: 1}, not otherUnsentText
  // "Go back and keep them" keeps the photo; "Remove them and continue" removes it
test('photos taken without an account are kept when signing in', ...)
test('when the photos cannot be deleted, nobody is signed out and it can be tried again', ...)
  // the disk's remove rejects once -> tryAgain, still signed in, lists still there
```

Without photos, all existing tests must pass unchanged: signing out stays one tap.

- [ ] **Step 3:** Run `npx vitest run tests/screens/account.test.tsx tests/store/sync.test.ts`. Expected: the new tests FAIL.

- [ ] **Step 4: Implement.**
  - Delete the photos **before** signing out or clearing the phone, so a failure changes nothing and can be tried again. `clearPhone` itself must stay without waiting: a gap there could lose something just added.
    - `signOut` in `sync.ts`: `await clearOwnPhotos()` after its first `'unsent'` check and before `r.signOut()`.
    - `replaceAccount`: before `clearPhone()`.
    - "Sign out anyway" in `AccountScreen.tsx`: before `remote.signOut()`.
    - `DeleteAccount` is the exception: last, after `clearPhone()`, because a refused deletion must keep everything.
  - `SignOut` asks about photos first when `await ownPhotoCount()` is not 0. After that tap it goes on as today, and may then ask about unsent receipts.
  - `signIn` answers `'otherUnsent'` when there are unsent rows **or** own photos. Wait for `ownPhotoCount()` before it reads the state, not after.
  - `OtherPerson` shows the text about receipts when `hasUnsent`, with `losePhotos` under it if there are photos. With only photos it shows `otherPhotosTitle` and `otherPhotosText`. With neither, today's text. The two buttons stay.

- [ ] **Step 5:** Run `npm run check`. Expected: PASS.

- [ ] **Step 6: Commit** `feat: ask before photos are lost`

---

### Task 5: My store and the owner page

**Files:**
- Create: `src/components/RemotePhoto.tsx`
- Modify: `src/screens/StoreScreen.tsx`, `src/screens/OwnerScreen.tsx`, `src/i18n/{en,fil,ceb}.ts`
- Test: `tests/screens/stores.test.tsx`

**Interfaces:**
- Consumes: Task 1's calls, `PhotoInputs`.
- Produces: `RemotePhoto(props: { remote: Remote; id: string; alt: string; onShown?: () => void; onReload: () => void })`. It fetches the picture, never keeps it on the phone, and calls `onShown` when the `<img>` has loaded. If the picture cannot be fetched or is gone, it shows `tryAgain` with a `reload` button that calls `onReload`.

- [ ] **Step 1: Add the wording**

| Key | English | Filipino | Bisaya |
|---|---|---|---|
| `storePhotoTitle` | Photo of my store | Litrato ng tindahan ko | Litrato sa akong tindahan |
| `storePhotoHelp` | A photo helps shoppers find you. Show your stall or shop, and leave people’s faces out. | Nakakatulong ang litrato para mahanap ka ng mga mamimili. Ipakita ang puwesto o tindahan mo, at huwag isama ang mukha ng mga tao. | Makatabang ang litrato aron makit-an ka sa mga mamalitay. Ipakita ang imong puwesto o tindahan, ug ayaw iapil ang nawong sa mga tawo. |
| `takeStorePhoto` | Take a photo of my store | Kunan ng litrato ang tindahan ko | Kuhai og litrato ang akong tindahan |
| `storePhotoPublic` | Everyone can see this photo. | Makikita ng lahat ang litratong ito. | Makita sa tanan kining litratoha. |
| `storePhotoLater` | Everyone can see this photo once your store is approved. | Makikita ng lahat ang litratong ito kapag naaprubahan na ang tindahan mo. | Makita sa tanan kining litratoha kon maaprobahan na ang imong tindahan. |
| `storePhotoWaiting` | This new photo is waiting for approval. Others cannot see it yet. | Naghihintay ng pag-apruba ang bagong litratong ito. Hindi pa ito makikita ng iba. | Naghulat sa pag-aprobar kining bag-ong litrato. Dili pa kini makita sa uban. |
| `photoNow` | Photo everyone sees | Litratong nakikita ng lahat | Litrato nga makita sa tanan |
| `photoNew` | Photo waiting for you | Litratong naghihintay sa iyo | Litrato nga naghulat kanimo |
| `approvePhoto` | Approve photo | Aprubahan ang litrato | Aprobahi ang litrato |
| `photoChanged` | The store changed its photo. Check the new one before you approve. | Pinalitan ng tindahan ang litrato nito. Tingnan muna ang bago bago mo aprubahan. | Giilisan sa tindahan ang litrato niini. Tan-awa una ang bag-o sa dili pa nimo aprobahan. |

Two texts that exist already must say that the photo goes too:

| Key | English | Filipino | Bisaya |
|---|---|---|---|
| `closeStoreText` | This removes your store, its prices and its photo for good. Your receipts stay. | Tuluyang aalisin nito ang tindahan mo, ang mga presyo nito at ang litrato nito. Mananatili ang mga resibo mo. | Tangtangon na gyod niini ang imong tindahan, ang mga presyo niini ug ang litrato niini. Magpabilin ang imong mga resibo. |
| `removeStoreText` | This removes the store, all its prices and its photo for good. | Tuluyang aalisin nito ang tindahan, ang lahat ng presyo nito at ang litrato nito. | Tangtangon na gyod niini ang tindahan, ang tanang presyo niini ug ang litrato niini. |

- [ ] **Step 2: Write the failing tests** in `stores.test.tsx` (`shrink` mocked as in Task 3; fire `load` on an image to mark it as shown)

```tsx
test('a store that is applying adds a photo, which waits', ...)       // storePhotoLater; fake.catalog() has no photos
test('an approved store changes its photo, and the old one stays up', ...)   // both shown, storePhotoPublic and storePhotoWaiting
test('a store removes its photo', ...)
test('adding a photo without a signal says so', ...)                  // noSignal
test('the owner approves a store together with the photo shown', ...)
  // Approve is disabled until the image has loaded, then the catalogue has the photo
test('a photo that changed meanwhile is not approved, and the new one is shown', ...)
  // the store saves another photo after the owner's page has loaded; Approve -> photoChanged, the store is still waiting, the new image is on screen
test('the owner approves or removes a later photo without closing the store', ...)
  // inside the group named photoNew: approvePhoto, removePhoto; inside photoNow: removePhoto
```

- [ ] **Step 3:** Run `npx vitest run tests/screens/stores.test.tsx`. Expected: the new tests FAIL.

- [ ] **Step 4: Implement.**
  - `StoreScreen`: a section between the approval text and the prices, for approved and waiting stores. Use the existing `act`, which reloads the store and syncs. Do not use list items there: the existing tests count them.
  - `OwnerScreen`: each photo is a `role="group"` inside the store's row, named `photoNow` or `photoNew`, above the store's own buttons. A store that is not approved yet has no `approvePhoto`: its **Approve** covers both, passes the id of the waiting photo on screen, and stays disabled until `onShown` for that id. `approvePhoto` waits for `onShown` in the same way.
  - On both pages `onReload` loads the store or the queue again, and a photo's `alt` is `photoOf` with the place's name.
  - When a refusal's message is `PHOTO_CHANGED`, reload the queue and show `photoChanged`. Other refusals keep today's messages.

- [ ] **Step 5:** Run `npm run check`. Expected: PASS.

- [ ] **Step 6: Commit** `feat: stores add a photo and the owner approves it`

---

### Task 6: Privacy notice, launch guide and a real browser

**Files:**
- Modify: `src/screens/PrivacyScreen.tsx`, `src/i18n/{en,fil,ceb}.ts`, `docs/launch.md`
- Test: `tests/screens/account.test.tsx`

- [ ] **Step 1: Write the failing test:** the privacy page shows `privacyPhotos` under "What stays on your phone", and `privacyStorePhoto` right after `privacyStore`.

- [ ] **Step 2: Add the wording**

| Key | Text |
|---|---|
| `privacyPhotos` en | Photos you take of stalls and shops stay on this phone, even with an account. They are never sent to us, and they are deleted if you sign out. |
| fil | Nasa teleponong ito lang ang mga litratong kinukuha mo ng mga puwesto at tindahan, kahit may account ka. Hindi kailanman ipinapadala ang mga ito sa amin, at mabubura ang mga ito kapag nag-sign out ka. |
| ceb | Ania ra niining teleponoha ang mga litrato nga imong gikuha sa mga puwesto ug tindahan, bisan naa kay account. Dili gyod kini ipadala kanamo, ug mapapas kini kon mag-sign out ka. |
| `privacyStorePhoto` en | If you add a photo of your store, we keep it until you change or remove it, remove the store or delete your account. Everyone can see it once the owner of SearchMy approves it. Backups may still hold older copies. |
| fil | Kung magdadagdag ka ng litrato ng tindahan mo, itinatago namin ito hanggang palitan o alisin mo ito, alisin mo ang tindahan o burahin mo ang account mo. Makikita ito ng lahat kapag inaprubahan ito ng may-ari ng SearchMy. Maaaring may mga lumang kopya pa sa mga backup. |
| ceb | Kon magdugang ka og litrato sa imong tindahan, among tipigan kini hangtod nga imong ilisan o tangtangon, tangtangon nimo ang tindahan o papason ang imong account. Makita kini sa tanan kon aprobahan na kini sa tag-iya sa SearchMy. Mahimong naa pay mga daan nga kopya sa mga backup. |

- [ ] **Step 3: Add to `docs/launch.md`**
  - Step 7: "B adds a photo of the store. A browser that is not signed in **cannot see** it until you approve it. B changes it, and the old one stays until you approve the new one. When B closes the store, the photo is gone." And: "A takes a photo of a stall. B, and A on another phone, **cannot see** it."
  - Step 8: "Take a photo of a stall, and choose one from the phone. Is it the right way up? After opening the camera, are the ticked items and typed prices still there? Close and reopen the app: is the photo still there?"
  - After launch, under "Before you approve a store": "Look at its photo too. It should show the stall, and nobody's face."

- [ ] **Step 4:** Run `npm run check`, then a build with placeholder values: `VITE_SUPABASE_URL=https://placeholder.supabase.co VITE_SUPABASE_ANON_KEY=placeholder npx vite build --outDir <a temporary folder>`. Expected: both pass.

- [ ] **Step 5: Try it in a real browser** with `npm run dev` (a made-up market; the code is always `123456`), at 375 px wide and on a wide window. The tests cannot cover these:
  - In the page: draw a noisy 3000 × 4000 canvas, `toBlob`, and pass it to `shrink` from `/src/shrink.ts`. The result is a JPEG of at most 153,600 bytes, 600 × 800 or a halving of that. A text file is refused.
  - Tick an item with a place, choose a picture, reload the page: the photo is still there.
  - The large view opens, closes with Escape, and the focus goes back to the photo.
  - As `seller@example.com`, open a store and add a photo; sign in as `owner@example.com` and approve it; it shows beside that stall on the list. Do not reload in between: the practice server forgets.
  - All three languages: nothing is cut off, and nothing scrolls sideways.

- [ ] **Step 6: Commit** `feat: say what happens to photos, and check them at launch`

---

## Not done by this plan

- Trying the camera on a real Android phone and iPhone. It needs the owner, and is in step 8 of the launch guide.
- A fluent speaker's check of the new Filipino and Bisaya wording.
- Voice input, which is designed separately after this.
