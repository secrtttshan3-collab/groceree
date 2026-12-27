# Launching Groceree

This covers Task 14, steps 3 to 8, of the build plan. Web facts were checked on **25 December 2026** by searching the official sites. The pages themselves could not be opened, so glance at each price before you pay, and expect some menu names to differ a little. **[not confirmed]** marks what could not be checked.

File, table and setting names below were checked against the finished code on 25 December 2026.

**Who does what**

- **OWNER ONLY**: needs your account, money, knowledge or decision. Nobody else should do it for you.
- **Helper**: a developer or Claude can do it with you. You sign in yourself. Never send anyone your passwords.

Before you start, the app must pass its own checks (`npm run check`, then `npm run build`; this is step 1).

## Step 3. Accounts and purchases (OWNER ONLY)

Use one email address you will keep, a different password for each service, and turn on two-step sign-in.

### 3a. Supabase (holds the shared prices and handles sign-in)

1. Create an account at supabase.com and accept its terms.
2. Create a **new project**. **Project name:** Groceree. **Database password:** make a strong one and keep it in a password manager, because it is not shown again. **Region:** Singapore, the usual closest choice to the Philippines. [not confirmed that it is still offered under that name]

### 3b. Web address

The easiest place to buy it is **Cloudflare Registrar** (cloudflare.com), because Cloudflare also publishes the site. Create the Cloudflare account, search for the name, and pay. Cloudflare says it sells at cost, with no markup.

- A **.com** is supported.
- A **.ph**: an old Cloudflare announcement says it is supported. [not confirmed today] If it is not offered, buy from dot.ph and ask your helper to connect it to Cloudflare.
- The price of either name [not confirmed]. Check it on screen, including the yearly renewal price.
- Turn on **automatic renewal** [menu name not confirmed]. If the name lapses, the poster and the sign-in emails stop working.

Choose carefully: it is printed on the poster.

### 3c. Email service (sends the 6-digit sign-in codes)

Suggested: **Resend** (resend.com).

| Plan | Price | Limit |
|---|---|---|
| Free | $0 | 3,000 emails a month, **100 a day** |
| Paid | from $20 a month | no daily limit |

Every sign-in code is one email, so the free plan allows about 100 sign-ins a day. The day resets at 8 am Manila time (midnight UTC).

### 3d. Database plan

| | Free | Pro |
|---|---|---|
| Price | $0 | from $25 a month |
| Database | 500 MB | 8 GB disk |
| Active users a month | 50,000 | 100,000 |
| Pauses when quiet | **Yes, after about 1 week of low activity** | No |
| Daily backups | [not confirmed] | Yes, kept 7 days |

Extra usage or extra projects on Pro cost more.

**Suggestion:** stay free while building and testing. Move to Pro when you put up the poster, because a paused database means the app stops updating and nobody can sign in. It is your money, so it is your decision.

## Step 4. Set up the database and sign-in (Helper)

### 4a. Create the tables

In the Supabase project, open **SQL Editor** [menu name not confirmed].

1. Paste all of `supabase/migrations/001_init.sql` and press **Run**.
2. Then paste all of `supabase/seed.sql` and press **Run**.

This order matters. The seed adds the starter items and a made-up "Test Public Market", which you replace in step 5.

### 4b. Sign-in code settings

| Where | Setting | Value |
|---|---|---|
| Authentication > Sign In / Providers > Email | Email provider | On |
| same screen | **Email OTP length** (the code length) | **6** [not confirmed that the field is on this screen] |
| same screen | Email OTP expiration | leave at 1 hour (3600 seconds) |
| same screen, or nearby | Allow new users to sign up | On [name not confirmed] |
| Authentication > Email templates > **Magic link** | message body | must include `{{ .Token }}` |
| Authentication > Email templates > **Confirm sign up** | message body | must include `{{ .Token }}` |

`{{ .Token }}` is where the 6-digit code appears. Both templates need it: first-time shoppers get "Confirm sign up", returning ones get "Magic link". Example body:

> Your Groceree code is {{ .Token }}. It works for 1 hour.

Remove the clickable link from both templates, so people only type the code.

### 4c. Connect the email service

In **Resend**:

1. Add your web address as a **domain**.
2. Resend shows some DNS records (SPF and DKIM; they prove the address is yours). Copy them exactly into Cloudflare, under your domain's **DNS** settings.
3. Wait until Resend says **verified**. Adding the DMARC record it recommends is also a good idea.
4. Turn **link and open tracking off** [menu name not confirmed].
5. Create an **API key**. Treat it like a password.

In **Supabase**, under **Authentication > Emails > SMTP Settings** (under "Notifications"):

| Setting | Value |
|---|---|
| Enable custom SMTP | On |
| Sender email | for example `codes@yourdomain` (must be on the verified domain) |
| Sender name | Groceree |
| Host | `smtp.resend.com` |
| Port number | `465` |
| Username | `resend` |
| Password | the Resend API key |

Then open **Authentication > Rate Limits**. With your own email service, Supabase starts at **30 emails an hour**. Raise it before the poster goes up (for example to 100), and remember Resend's daily limit still applies.

Without your own email service, Supabase's built-in one sends only to your own team, 2 an hour, so shoppers could not sign in.

### 4d. Make yourself the owner

This gives your account the private owner page. It needs your **user id**, which exists only after you have signed in once. So do this **after step 6**:

1. Sign in on the live site with your own email.
2. In Supabase, open **Authentication > Users** and copy your **User UID** [names not confirmed].
3. In **SQL Editor**, run this, with your id between the quotes:

```sql
insert into app_owner values ('YOUR-USER-UID');
```

The table is `app_owner` and its one column is `user_id`. The **Account** page then shows an **Owner page** button.

## Step 5. Your market and your checks (OWNER ONLY)

Give your helper:

1. **Market name.**
2. **Map pin:** in a phone map app, press and hold on the market and copy the two numbers (latitude and longitude). Shops can only be added within 3 km of this pin, so get it right.
3. **Section names**, for example Meat, Fish, Vegetables, Dry goods. Put them **in the order people walk past them**: the shopping page follows this order.
4. **A contact email** for the privacy notice and for shoppers whose app stops working (it goes in `src/config.ts`). It will be public.

Your helper puts 1 to 3 into the single row of the `market` table in Supabase (**Table Editor** [menu name not confirmed]): columns `name`, `lat`, `lng` and `sections` (a list such as `["Meat","Fish"]`). Leave `only_row` as it is.

**Item 4 must be done before the app is published:** in `src/config.ts`, replace `CHANGE-ME@example.com` in `CONTACT` with your real address. `npm run build` stops with an error until this is done. Running the seed again will not change the market.

Then check:

- **Starter items:** open `data/starter-items.csv` in Excel, correct the names in all three languages, kinds and units, and save as **CSV UTF-8**. Your helper runs `node scripts/seed.mjs` and runs the new `supabase/seed.sql` in Supabase. Keep the first line of the file as it is. Do this **before launch**.

  **Warning:** running `supabase/seed.sql` again **overwrites your renames of starter items and kinds** (it also resets their type and unit to what the file says). After launch, copy any rename into the CSV first.

  Changing the **English** name of an item or kind creates a second one (changing an item's also copies its kinds). The owner page cannot remove the old starter entry, so your helper sets `hidden` to true on it in Table Editor (`items` or `kinds`). The script also stops with an error if you remove or rename, in English, something its test prices use (such as Pork); your helper then edits `samples` in `scripts/seed.mjs`.
- **Filipino and Bisaya wording:** have fluent speakers read `src/i18n/fil.ts` and `src/i18n/ceb.ts`.
- **Guhit:** the app treats 1 guhit as **100 grams**. Confirm this is what your market means.
- **Data Privacy Act of 2012:** the app keeps email addresses and shopping records. Ask a lawyer or the National Privacy Commission (privacy.gov.ph) what you must do. Ask about **NPC Circular 2022-04**: it requires registration in some cases (250 or more employees, sensitive information on 1,000 or more people, or processing likely to put people at risk). Otherwise it appears to expect a notarized sworn declaration instead. [not confirmed that this is current or how it applies to you] Also ask whether you need to name a Data Protection Officer, and whether storing data outside the Philippines matters. Read the privacy notice in the app before you approve it.
- **Old copies:** the privacy notice says backups and the sign-in log may still hold deleted data, including email addresses. Check in Supabase how long your plan keeps **logs** and **backups**, and write the answer down for when someone asks.

## Step 6. Publish (OWNER ONLY approves; Helper does)

Nothing goes online until you say yes.

### 6a. Two settings the app is built with

Your helper creates a file called `.env.local` in the project folder:

| Setting | Value | Where to find it in Supabase |
|---|---|---|
| `VITE_SUPABASE_URL` | the **Project URL** | the project's **Connect** button or settings [location not confirmed] |
| `VITE_SUPABASE_ANON_KEY` | the **publishable key** (`sb_publishable_...`) | **Settings > API Keys** |

The older "anon" key also works for now, but Supabase plans to retire it in early 2027, so use the publishable key.

**Never** put the **secret** key (`sb_secret_...`) or the old `service_role` key in the app. They open the whole database to anyone.

These two values are built into the site, so after changing them you must build and publish again.

### 6b. Cloudflare settings (`wrangler.jsonc`)

The file is already in the project folder. It names the site `groceree`, sets `compatibility_date`, and publishes the `./dist` folder. There is no server code.

To connect your web address, your helper adds a comma after the `"assets"` line, removes the `//` in front of `"routes"`, and replaces `yourdomain.com`.

### 6c. Publish

1. `npm run build` (always build again here: a build made for testing has made-up Supabase values in it)
2. `npx wrangler login` (opens a browser; you sign in to Cloudflare yourself) [not confirmed in the search results]
3. `npx wrangler deploy`

The `routes` line connects your web address. It can also be done by hand: **Workers & Pages** > your project > **Settings > Domains & Routes > Add > Custom Domain**. If it fails, look for an old **CNAME** record on that address under DNS and remove it.

**Cost:** Cloudflare says requests for a plain site like this are free and unlimited. The free plan allows 20,000 files, each up to 25 MiB, far more than this app needs.

**The map:** it uses OpenStreetMap's free map images, which are not meant for heavy use. Keep the credit visible. If the app gets busy, your helper changes `TILE_URL` and `TILE_CREDIT` in `src/config.ts` to a paid map service, and the map company named in the privacy notice (`privacySeenHelpers` in `en.ts`, `fil.ts` and `ceb.ts` in `src/i18n`).

Now do **step 4d**.

## Step 7. Check the live site with two test accounts (Helper, with you)

Use two email addresses you own, and two phones or two different browsers. Call them A and B.

- [ ] A signs in. The code arrives, has 6 digits, and works.
- [ ] A finishes a list with a place and a price, leaving it shared.
- [ ] B signs in and **cannot see** A's receipt.
- [ ] A browser that is **not signed in** can see A's price, with no name or other items.
- [ ] A deletes the account. A disappears from **Authentication > Users**, the receipt no longer belongs to anyone, and the shared price remains.
- [ ] Your own account shows the owner page. B does not.
- [ ] B asks for a store (on **Account**, "Do you run a stall or shop?") and types a price. A browser that is not signed in **cannot see** that price. You tap **Approve** on the owner page, and now it can, marked as posted by the store. Then B closes the store, and the price is gone.
- [ ] B asks for a store again, types a price and adds a photo of the store. A browser that is not signed in **cannot see** it until you approve it: put the thing with that price on a list, and choose that store under **Ways to buy your list**. B changes the photo, and the old one stays until you approve the new one. When B closes the store, the photo is gone.
- [ ] A takes a photo of a stall. B, and A on another phone, **cannot see** it.
- [ ] B's **Account** page shows B's points, and no names of other people.
- [ ] Remove the test prices: B taps **Looks wrong** on each, then you tap **Hide** on the owner page (it lists only reported prices and ones far from the usual price). Hide any test names and places there too.

If any privacy check fails, **stop and do not announce the app**.

## Step 8. A real errand, then the poster (OWNER ONLY, with help)

Do this on a **real Android phone and a real iPhone**.

- [ ] Open the link from a **Messenger group chat**. The app should explain how to open it in the normal browser.
- [ ] **Add it to the home screen.** Do you need to sign in again? Are your receipts there?
- [ ] Make a list, choose a trip, shop, and finish it at the market.
- [ ] Turn **mobile data and Wi-Fi off**, close and reopen the app, and add a price. Turn them on and check it arrives **once**.
- [ ] Take a photo of a stall, and choose one from the phone. Is it the right way up? After opening the camera, are the ticked items and typed prices still there? Close and reopen the app: is the photo still there?
- [ ] Try all three languages. Is the text readable outdoors?

Have your helper fix what fails and repeat. The poster's words:

> **Your grocery and errands list that tracks what you spend.**
> Compare your shopping runs, and see what others paid for similar items.

Then print the poster with the web address and a **QR code**, and scan the printed QR code yourself before making copies.

## After launch

- Accounts must be deleted through the app, not the Supabase dashboard, which would leave private lists behind.
- Visit the owner page often: merge duplicate names, check the prices listed there, and look for stores waiting for you. Prices far from the usual one stay hidden from others until you tap **The price is right** or someone else pays about the same.
- **Before you approve a store, visit the stall.** Ask them to open **My store** and compare the 4-character code on their phone with the one on your owner page. Approve only if they are the same. The code is your only proof that the account belongs to that stall. If a stall changes hands, remove the store.
- **Look at its photo too.** It should show the stall, and nobody’s face. A photo that a store adds or changes later also waits for you on the owner page.
- Watch the limits: sign-in emails (Resend) and database size (Supabase).
- Renew the web address, and Pro if you chose it.
