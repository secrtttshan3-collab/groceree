# Photos of stalls and shops: design

Date: 26 December 2026
Status: approved by the owner on 26 December 2026 ("Approve and build"). The approach and the four screens were approved in conversation on 26 December 2026.
Builds on: [the shopper app](2026-12-25-shopper-app-design.md) and [stores and points](2026-12-25-stores-and-points-design.md), whose rules on privacy, languages and approval all still hold.

**[owner]** marks what the owner decided. Everything else is **[my call]**.

## What this is and why

A stall is only words in the app today, like "Meat, Stall 9". The owner wants shoppers to take a picture of where they bought something, "to easily recognize the store the next time we buy the product" **[owner]**. A store can also add its own photo when it applies **[owner]**.

Voice input was asked for at the same time. It is a separate piece of work and comes after this one.

## Goals

1. Someone who bought at a stall once can spot it the next time.
2. Taking the photo is one tap at the moment of buying, and never in the way.
3. Someone who has never been to an approved store can see what it looks like.

## Not in this version

- Sharing shoppers' photos, or keeping a copy in their account.
- Photos of products or paper receipts, or more than one photo for each stall.
- Photos on the Prices page or the map.
- Cropping, and a way for shoppers to report a store's photo. The owner can remove one.

## What would make it a failure

- A shopper's photo leaves their phone.
- A photo from a store is public before the owner has seen that exact photo.
- Someone loses their photos without being told first.
- A photo problem stops someone from finishing their shopping.

## Approaches considered

**Shoppers' own photos**

| Approach | Good | Trade-off |
|---|---|---|
| **A. On the phone only (chosen by the owner)** | Nobody else can ever see them; no signal or server cost | Lost with the phone or the browser's data; retaking one takes seconds |
| B. Also in the shopper's private account | Come back on a new phone | Pictures of strangers on the server, which the owner could look up; more storage and work |

**Stores' photos**

| Approach | Good | Trade-off |
|---|---|---|
| **A. In the database, with the store's entry (chosen, my call)** | Uses the approval and deletion rules already there; nothing new to set up | Only suits small pictures, which these are |
| B. In a separate file service | Better for many large pictures | A second set of access rules, and photos could be left behind when a store closes |

## How it works for a shopper

1. **Right after buying.** Under the price of a ticked item is its stall, with **Take a photo of this stall** and "Only you will see it." This opens the camera. A smaller **Choose a picture** beside it uses one already on the phone.
2. **The next time.** The photo sits beside the stall's name while shopping, on the list and in the trip steps. Under it is "Your photo" or "Photo from the store".
3. **Tapping a photo** opens it large, with its date. The shopper can take a new one, remove it or close it.

**Choose a picture** is not in the approved drawing. Some Android phones leave the camera out when a website asks for any picture, so camera and pictures need a button each.

### Rules

- One photo for each stall or shop. With several items from one stall, the buttons show only on the first ticked one, and the photo shows on all.
- No buttons when no place is chosen, or when the stall already has a photo. When only the store has one, opening it offers **Take my own**.
- The shopper's own photo comes before the store's. Removing their own shows the store's again.
- It works without an account and without a signal.
- If two stalls are merged, the photo follows. If both had one, the newer is kept.
- If a picture cannot be read, or the phone is full, the app says so. Everything else keeps working.

### Losing photos

Photos cannot come back, so the app always asks first:

- **Signing out** deletes them, as it already does with lists and receipts. If there are any, the app says how many and needs a second tap.
- **Deleting the account** says the same in the text already shown there.
- **Another person signing in** on the same phone clears it. Today this happens without asking when everything is saved to the first account. With photos on the phone, the question already used for unsaved receipts appears.

On iPhones, Safari may clear a website's data after about a week of use without opening that site. When the first photo is saved, the app asks the phone to keep its data. The advice to add the app to the home screen stays.

## How it works for a store

1. On **My store**, before or after approval, the store can add a photo in the same two ways. The page says "Everyone can see this photo once your store is approved" and asks them to leave people's faces out.
2. The owner page shows the photo above **Approve**. Approving the store approves that photo.
3. A photo added or changed later waits for the owner. The old one stays up until then. The owner page has **Approve photo** and **Remove photo**, and neither closes the store.
4. The store can remove its photo at any time.

### Rules

- **An approval is for the exact photo the owner saw.** If the store changes it in between, the approval is refused and the page shows the new one.
- A store has at most one public photo and one waiting.
- A waiting photo can be seen only by the store and the owner.
- Closing or removing the store, or deleting the account, deletes both photos.
- No photo is shown for a hidden place. A merged place keeps its store's photo; if both places had an approved store, the photo approved last is shown.
- Adding a photo needs a signal, like the rest of **My store**.
- Phones fetch the photos for stalls on the open list and in the trips shown, then keep them, so they still show in the market without a signal. One that is no longer public is deleted at the next update.

## The pictures themselves

- Shrunk on the phone to at most 800 pixels on the longest side and 150 KB, as a JPEG.
- Redrawing the picture also drops its hidden details, such as where it was taken.
- The server refuses anything larger or not a JPEG.

## Privacy notice

It must say, in all three languages:

- Your photos of stalls stay on your phone. They are never sent to us.
- A store's photo is kept until the store changes or removes it, closes, or deletes its account. Everyone can see it once it is approved. Backups may still hold older copies.

## Constraints

- No new packages, and it must work on an old phone.
- The plain, professional look stays: photos are information here, not decoration. No drawings stand in for a missing photo.
- Every photo button is at least 48 px. A photo's description for screen readers names the stall and whose photo it is.
- All wording is in English, Filipino and Bisaya. Claude drafts it, and a fluent speaker checks it before launch.

## For the builder

- Shoppers' photos go in IndexedDB. The app's own state is in localStorage, which holds about 5 MB and is already used for prices.
- A store's id must never reach other people, because its approval code comes from it. A photo therefore needs its own random id, and a new one each time it changes.
- The price list each phone downloads carries only which place has which photo id. The picture is fetched separately.
- A place added on the phone can get another id once sent (`movedIds`), and places can be merged. Photos must follow both.
- Nothing is live yet, so the database change goes into `001_init.sql`, as earlier ones did.
- The practice server (`fakeRemote.ts`) needs the same features, so that this can be tried without an account.
- `docs/launch.md` needs the new checks: the photo rules in step 7, the camera on real phones in step 8, and looking at photos before approving.

Left to the builder: file structure, exact sizes on screen, and wording beyond what is quoted here.

## What must be tested

- A shopper's photo is never sent in any request.
- A waiting photo is refused to visitors, other shoppers and other stores.
- Approving a photo that has since changed is refused.
- Photos go when the store closes, the owner removes it, or the account is deleted.
- A file that is too large or not a JPEG is refused by the server.
- One stall with several items offers the buttons once and shows the photo on all.
- A photo follows a new id and a merge.
- Signing out, and another person signing in, ask before photos are lost.
- A picture that cannot be read, or a full phone, does not stop **Finish**.
- By hand, on a real Android phone and iPhone: camera, choosing a picture, which way up it is, and that it is still there after closing the app.
