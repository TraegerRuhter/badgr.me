# Handoff

For someone starting cold. Read this, then `docs/plans/badgr-2.md` for why it is built this way.

## Where things stand

badgr.me 2 merged two apps: badgr.me (this repo) and Alarmed (a private rebuild of a discontinued iPhone
app). The four old UIs are gone. `apps/badgr` is one Expo app for iPhone and web, and `packages/core`
makes every decision for both. `docs/parity.md` says where each old feature went.

## Rules that keep it honest

1. **One engine.** The list, previews, ringing screen, the iPhone's queue and the push queue all call
   `itemAlerts`. Don't work out a time anywhere else.
2. **Settings live in `settings/registry.ts` and nowhere else.** A new one won't compile until
   `wired.test.ts` has a probe that shows it changes something.
3. **Platform code is a pair**: `thing.ts` for the phone, `thing.web.ts` for the browser, same exports.
4. **Old data is read, never written.** `alarmed.v1`, `alarmed.tasks` and `alarmed.settings` stay put until someone
   types ERASE.
5. **Undo, don't ask**, unless it can't be undone.
6. **Save what changed, not what you were holding.** Editors and undo go through `rebase` and `carry` in `doc.ts`, because
   the row may have rung, been finished or been edited on another device since.
7. **Newest stamp wins, so stamps only go forward**: use `stampAfter`, never `iso(now)`, on anything that syncs. What was
   thrown away for good is remembered in `doc.gone`, or an old device brings it back.

## The sealed format

- Plan and threat model: `docs/plans/portable-sync-build-plan.md`. Comments cite its section numbers.
- **A failing `vectors.test.ts` means the bytes changed.** Don't paste in new ones. Bump
  `FORMAT_VERSION`, or, for a new optional key, read `due-parity-build-plan.md` §9.4 and add a case to
  `compat.test.ts`.
- Argon2id was picked over scrypt because it peaks at 23 MB instead of 132.
- The browser uses WebCrypto so its key can't be read out; the phone uses `@noble`. A test proves they
  write the same bytes.
- `gzipSync(..., { mtime: 0 })` matters: without it the same data seals differently every time.
- Exporting saves the new number **before** handing over the file. Importing checks the number again
  **after** decrypting. Keep both orders.
- Clearing site data also clears the browser's rollback memory. The phone keeps its own in the Keychain.
- Tests use `TEST_KDF`. The real one takes most of a second each time.

## The look

- Everything goes through `packages/core/src/theme.ts` (colours, sizes, letters) and `apps/badgr/src/ui/kit.tsx`. Keys that
  belong together go in a `Strip`; one of a list is a `Choice`; along the bottom of a sheet, `Foot` makes a key the whole width.
- Amber means it will ring. Nothing else is amber but the one big button. What's chosen flips black for white.
- `packages/core/src/tape.ts` says what is on a stretch of time, from `itemAlerts`, and `ui/Tape.tsx` draws it twice: along the
  top of the list, and as the ruler in an editor.
- On a desktop the panel's room is always kept (from 1,400 px), so opening something never moves the list; empty, it shows `screens/Board.tsx`.
  What the page itself opens goes through `page.edit`, `page.open` and so on: beside a list that replaces whatever was open,
  unless its sheet says it is `half` written. From inside a sheet use the plain ones, which stack.
- When it's crowded, take something away. Don't make everything smaller.

## Checking your work

```bash
pnpm install
pnpm -r typecheck && pnpm -r lint && pnpm -r test
pnpm --filter @alarmed/badgr build:web && pnpm --filter @alarmed/badgr e2e
```

`e2e` takes `chromium` or `webkit`, then part of a test's name. The iPhone workflow builds the app,
drives it in a simulator with `e2e/iphone.yaml`, then opens every drawer, panel and page with
`e2e/iphone-tour.yaml`, and keeps the screenshots. Look at them. Anything new that opens gets a line in the tour. The other
`e2e/iphone-*.yaml` go somewhere and back, bring something over from Reminders, sync with a home server, set a real alarm, and turn the
phone's text size up.

- `packages/core/src/year.test.ts` works out two years of repeats in nine time zones a second, slower way and compares.
- `e2e/rough.e2e.mjs` is every bug that once got through: double taps, two tabs, Back, stale editors, junk in storage.
- `e2e/access.e2e.mjs` runs axe on every screen, dark and light, phone and desktop.
- `e2e/monkey.e2e.mjs` presses things at random. Run it for longer after a big change:
  `MONKEY=1200 SEED=1,2,3 pnpm --filter @alarmed/badgr e2e chromium monkey`.

## Traps

- If CI and your machine disagree about types, try a clean clone first. A half-finished install both
  invents errors and hides them.
- `@types/node` is held to one version in the root `package.json`. Two copies give errors about
  `AbortSignal` not being assignable to `AbortSignal`.
- iPhones hold 64 waiting notifications per app. The engine shares them out so one relentless nag
  can't use up tomorrow's alarms.
- Notification buttons open the app on purpose. Expo loses the tap if the app was closed.
- `.gitignore` anchors `ios/` to the app folder. Unanchored, it hides the Swift in `modules/real-alarm`.
- Don't rebuild `dist` while the browser tests are running.
- A push message holds 4 KB and the server used to refuse a whole list for one that didn't fit. Anything that ends up in
  a notification goes through `brief`.
- `history.go` takes a moment. Only `device/history.web.ts` may touch the browser's history; a sheet that closes as another
  opens is why.
- A browser scrolls the whole page to whatever takes the focus, even something still sliding into place. `Field` focuses without it,
  and `#root` is clipped.
- An `<input>` is as wide as twenty letters unless it's told `minWidth: 0`. It pushed the button beside it off the screen.
- Inside a box with no height, a browser gives things their own height and a phone gives them none. For a while nothing that folds
  open did so on the iPhone, with every browser test passing. `Fold` keeps its contents out of the flow until it's open.
- iOS says each crossing of a place once, and a browser says nothing more about someone who stands still. So a report from iOS is always
  believed (`crossings(…, once)`), the last position is looked at again every minute, and what was known about a place is forgotten when
  nothing waits on it any more.
- Text is never scaled by the phone itself (`allowFontScaling={false}`): `useTextScale` does it for the whole theme, so columns and keys grow too.
- On its side, an iPhone hides about 59 points at each end. Pages, sheets, messages and the ringing screen each keep clear of `inset.left` and
  `inset.right`; the coloured bars don't.
- A real alarm (AlarmKit) sounds whether or not the app is open, so the app stays quiet for that one (`phoneRings`) and stops it when it's answered (`hushPhone`).
- What the first picture shows (`public/index.html`) is drawn from what `device/first.web.ts` measured last time. Move the badger or the
  big button and they follow by themselves; give them a different shape and the script needs telling.
- Something added and pocketed at once only rings if it was handed over before the page went to sleep. `handOver` in `state/watch.ts`
  goes without waiting when the app is put away, and again when the network is back.
- iPhones cut the top off letters whose `lineHeight` is under their size. Browsers don't.
- The web build leaves out the source text of animations (`babel.config.js`) and turns on Expo's tree shaking (`scripts/build-web.mjs`).
  If something works in development and not in the build, look there first.
- On a phone, pressing Save doesn't leave the box you're typing in, so `onBlur` hasn't happened yet.

## Not proven yet

- Nothing has been through real phone hardware: sideloaded install, geofences, real alarms through
  silent mode, or how long unlocking a vault takes.
- Web push is proven from the page, through the home server and Mozilla's service, to a notification in Firefox with the page
  closed. Apple's and Google's services answer, but nobody has yet watched a phone ring through them.
- Android builds from the same code in principle. Nobody has tried.
