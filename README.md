# badgr.me

A reminder app that keeps badgering you until you actually deal with it.

One codebase makes the iPhone app and the web app, so they look the same and ring at the same
minute. It works with no account and no server. An optional small home server adds three things:
ringing on the web when the page is closed, moving to another device with a code, and sync the server
can't read.

## What it does

- **Reminders** with badgrs (the rings after the first) that get ruder, repeats that remember they meant the 31st, rounds
  through the day, heads-ups, snooze for a while or slide to any time, checklists, categories, places.
- **Time you can see**: a tape of the hours along the top, a ruler to drag when you set one, and on a big screen what rings next.
- **Quick add** that understands `trash every tue 7pm badgr 5m` and shows you what it understood.
- **Timers**: count down, count up, and queues that stay on time while the app is closed.
- **Places** that ring when you arrive or leave.
- **145 settings**, dug through five depths: Basic, A bit more, Woah still more, Are you sure?, and
  Come on dude, this is too much.
- **Backups, undo, encrypted sync and Move.** Finishing, deleting and nudging can all be undone. Move sends
  everything to another device once, with a ten-letter code.

## Layout

```
apps/badgr/              the app (Expo): iPhone and web
packages/core/           everything it decides: alerts, repeats, timers, settings, voices, parsing. No UI, no platform
packages/crypto/         the sealed file format
packages/portable-sync/  sync over a file or a server, with rollback protection
packages/supabase/       the old cloud sync; not connected to the app any more
services/home/           optional home server: web push and a locked box for sync
services/nag-ai/         optional proxy that keeps an AI key off your devices
docs/                    start with HANDOFF.md
```

## Run it

Node 24 and pnpm.

```bash
pnpm install
pnpm -r typecheck && pnpm -r lint && pnpm -r test

pnpm --filter @alarmed/badgr web          # develop in a browser
pnpm --filter @alarmed/badgr build:web    # build to apps/badgr/dist
pnpm --filter @alarmed/badgr e2e          # drive the build in a real browser
```

Set `BADGR_BASE=/some/path` when building for a site that isn't at the root of its domain.

## On an iPhone

The **iPhone** workflow builds an unsigned `.ipa` on a Mac runner. Download it from the run's
artifacts and install it with SideStore or AltStore, which sign it with your own free Apple ID. On
iOS 26 and later, badgr.me can use real alarms that ring through silent mode.

## On the web

Pushing to `main` builds the site for GitHub Pages. That needs Settings → Pages → Source set to
**GitHub Actions**. To ring while the page is closed you need the [home server](services/home/README.md),
and on an iPhone the page has to be on the Home Screen.
