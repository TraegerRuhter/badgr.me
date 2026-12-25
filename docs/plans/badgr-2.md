# badgr.me 2 — the merge

**What this is.** badgr.me and the Alarmed rebuild become one app. One Expo codebase
(`apps/badgr`) produces the iPhone app and the web app; one tested engine
(`packages/core`) decides everything. Nothing either app could do is dropped.

## 1. Why one codebase

There were four UIs (badgr.me web, badgr.me mobile, Alarmed web, Alarmed iPhone) and three
schedulers. They had already drifted: the same reminder fired differently depending
on where you opened it. One UI means parity by construction, and it means the real
screens can be rendered and tested in a browser here, which the old mobile app never was.

## 2. Audit — defects found by reading the old code

Every one of these has a regression test in the new engine (`packages/core/src/regressions.test.ts`)
or is designed out.

| # | Where | Defect | What the user saw |
| --- | --- | --- | --- |
| A1 | Alarmed, both | Snooze overwrote the due time | Snooze a daily 9:00 for 15 min and it is a daily 9:15 forever |
| A2 | Alarmed, both; badgr.me | Monthly clamps and forgets | The 31st becomes the 28th after February, for good |
| A3 | Alarmed web | `inside` map updated inside the per-reminder loop | Two reminders at one place: only the first ever fires |
| A4 | Alarmed web | Overlay keeps only the last alert of a tick | Three alarms at 9:00, two vanish |
| A5 | Alarmed web | Anything >90 s late is marked fired, silently | Laptop asleep at alarm time: no alarm, no trace |
| A6 | Alarmed web | Pruned `fired` keys merged straight back in | Grows forever |
| A7 | Alarmed, both | `+1m` rewrites the timer's own length | Reset no longer goes back to what you set |
| A8 | Alarmed, both | Queue steps restart at "now" when noticed | A queue in the background runs late by however long you were away |
| A9 | Alarmed iPhone | Timers only finish on the Timers tab | Finish on another tab: no in-app alert |
| A10 | Alarmed iPhone | AutoComplete repeats plan one occurrence | A daily auto reminder rings once, then never until you open the app |
| A11 | Alarmed iPhone | Cancel-all then re-add on every edit | Kill the app at the wrong moment and nothing is scheduled |
| A12 | Alarmed iPhone | Geofences restarted on every edit | iOS re-reports "inside", so "when I get home" rings while you edit at home |
| A13 | Alarmed iPhone | Location alerts use a button set only registered by timed reminders | Place alerts with no Done or Snooze buttons |
| A14 | Alarmed iPhone | Apple import pins unknown places to downtown Portland | Geofence in the wrong city |
| A15 | Alarmed iPhone | Import has no memory | Auto-import duplicates your list on every launch |
| A16 | Alarmed, both | Restore accepts any JSON with a `reminders` array | A bad backup bricks the app |
| A17 | Alarmed, both | Dead switches: Rotation, iCloud Sync, Nag-Me for places, Nag-Me for timers, all import options on web | Settings that do nothing |
| A18 | Alarmed, both | Delete is immediate and permanent | One wrong tap |
| A19 | Alarmed web | Two tabs both write the whole file | Last tab wins, edits lost, alarms double-ring |
| A20 | Alarmed iPhone | One nag-until-done reminder can take all 64 notification slots | Tomorrow's alarms are never scheduled |
| B1 | badgr.me | Snoozes count against the nag cap, including the main alarm | Snooze a "Just once" reminder and it never rings again |
| B2 | badgr.me | No Rounds "after I finish" mode | Specified, never built |
| B3 | badgr.me | `taskSchema` missing lead time and rounds fields | Validation would drop them |
| B4 | badgr.me | Vault carries tasks only | Settings and everything else never sync |

## 3. What decides what

- `packages/core` — pure. Model, time, the alert engine, timers, settings registry, voices,
  quick-add parser, migration, merge. No React, no platform calls.
- **One engine** (`engine.ts`). The list, the editor preview, the in-page alarm, the iPhone's
  64 scheduled notifications and the push server's queue all call the same function. If a
  preview says 9:05, 9:05 is when it rings, because it is the same number.
- `apps/badgr` — draws what core decided. Platform differences live in `*.web.ts` / `*.ts` pairs.

## 4. Settings: the burrow

Five depths, on one page that keeps going down rather than five menus deep. NN/g's finding is
that people get lost past two levels of *navigation*, so there is only ever one: the page, and
the deeper layers you have dug to. Search reaches every layer.

1. Basic
2. A bit more
3. Woah, still more
4. Are you sure?
5. Come on dude, this is too much

Every setting is an entry in `settings/registry.ts`. Two tests keep it honest:
`wired.test.ts` changes each one and requires the code that uses it to behave differently, and
fails to compile if a setting has no probe; the browser suite then drives the real screen.

## 5. Vocabulary

badgr.me's words win; the old Alarmed names work in search, and one setting switches the labels back.

| badgr.me | Alarmed |
| --- | --- |
| Nag | Nag-Me |
| Rounds | DayMinder |
| Heads-up | Pre-Alarm / Lead Time |
| Snooze | Actionable Snooze |
| Sound | Melody |
| Queue | Timer Queue |
| Places | Location reminders |

Design research and the rules taken from it: `docs/design/research.md`.
Feature-by-feature parity ledger: `docs/parity.md`.
