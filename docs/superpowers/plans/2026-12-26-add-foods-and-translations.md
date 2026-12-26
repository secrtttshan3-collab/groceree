# Adding Foods and Translations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every food search says how to add a missing food, and anyone can fill in a missing English, Filipino or Bisaya name of a food or kind.

**Architecture:** One SQL function, `add_names`, fills blanks and puts the row back in the owner's queue. The phone keeps unsent names in `AppState.newNames`, shows them through `withOwn`, sends them in `sync` after new items and kinds, and drops them once the loaded catalogue has those languages. The Prices page uses `ItemPicker` in place of its own search.

**Tech Stack:** TypeScript, React 19, Vitest with Testing Library, PGlite. Nothing to install.

**Spec:** `docs/superpowers/specs/2026-12-26-add-foods-and-translations-design.md` (approved)

## Global Constraints

- No new dependency. Database changes go into `001_init.sql`; every function is `security definer set search_path = ''`, uses `public.` names and is granted at the end.
- Every visible word goes in `en.ts`, `fil.ts` and `ceb.ts`. Buttons at least 48 px, nothing by colour alone.
- Ids can change when a name is sent (`movedIds`) and when it is merged. Unsent names follow both.
- Work on this branch. Do not merge or push.

## Review Focus

1. The food was already known under another id: the translation goes to that one. (Task 2)
2. The food was merged while the phone was offline: the translation follows it. (Tasks 1 and 2)
3. Someone else gave that language first, or the owner hid the food: the phone stops trying, and signing out is not held up. (Task 2)
4. The signal drops after sending: the name stays readable and is not added twice. (Task 2)
5. A new kind is added on the Prices page: the focus goes to its price page, not back to the search box. (Task 3)

---

### Task 1: The database fills in missing names

**Files:** `supabase/migrations/001_init.sql`; tests `tests/db/rules.test.ts`, `tests/db/owner.test.ts`, `tests/db/privacy.test.ts`

**Produces:** `add_names(p_type text, p_id uuid, p_names jsonb) returns void`, for `authenticated` only.

- [x] Tests, seen to fail: fills only blanks and tidies them; a second name for a language is ignored; works for kinds; refuses visitors, places, unknown languages and names over 60 letters; follows a merge; leaves a hidden item alone; a checked item is back in the owner's queue, but not when nothing changed.
- [x] Write it: `signed_in()`, lock 1, `names = new || names`, `reviewed = false`, only `where not hidden and new || names <> names`.
- [x] `npx vitest run tests/db` passes. Commit.

### Task 2: The phone keeps and sends them

**Files:** `src/types.ts`, `src/core/names.ts`, `src/store/{local,remote,fakeRemote,sync}.ts`, `tests/make.ts`; tests `tests/core/names.test.ts`, `tests/store/{sync,remote}.test.ts`

**Produces:** `interface NewName { type: 'item' | 'kind'; id: string; names: Names }`; `AppState.newNames: NewName[]`; `Remote.addNames(type, id, names): Promise<void>`; `withOwn(c, own)` where `own` also has `newNames`.

- [x] Tests, seen to fail: `withOwn` fills blanks and never replaces a name; a visitor's names stay and show; names are sent after their new item and follow its new id; they follow a merge; they are dropped when the language is taken or the food hidden; they survive a lost catalogue; they count as unsent; clearing the phone drops them; `add_names` matches the migration.
- [x] Write it. `takeCatalog` drops languages the loaded row has, and everything for a hidden row.
- [x] `npx vitest run tests/core tests/store` passes. Commit.

### Task 3: The screens

**Files:** create `src/components/NamesForm.tsx` (from `Rename` in the owner page) and `src/components/AddNames.tsx`; modify `ItemPicker.tsx`, `ListScreen.tsx`, `PricesScreen.tsx`, `StoreScreen.tsx`, `OwnerScreen.tsx`, `src/i18n/*`; tests `tests/screens/{errand,prices,account}.test.tsx`

**Produces:** `NamesForm({ fields, start, note?, busy?, onSave, onCancel })`; `AddNames({ itemId, kindId })`; `ItemPicker({ label, onPick, children? })`, whose children show while nothing is typed (replaces `common`).

- [x] Tests, seen to fail: the hint is there before typing; a food and a kind can be added on the Prices page, which then opens with the focus on its heading and an unchanged list; a translation given on the list shows in that language and in search; only missing languages are asked; saving nothing asks for a name; cancelling returns the focus; the message depends on being signed in; the owner sees each name with its language.
- [x] Write it, with the new words in three languages.
- [x] `npm run check` passes. Try it at 375 px in three languages. Commit.
