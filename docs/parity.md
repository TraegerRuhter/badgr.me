# Parity ledger

Everything either old app could do, and where it is now. "Tested" means a unit or browser test would fail if it broke.

## Reminders

| Old | From | Now |
| --- | --- | --- |
| Time-based reminders: past, today, tomorrow, future, undated | both | List sections, plus "Next 7 days" (`list.week`) and other groupings (`list.group`) |
| Collapsible sections, Mark All Done | Alarmed | Same; "All done" undoes |
| Active / Done, tap a done one to recycle | Alarmed | Done view, "Put it back" |
| Search | both | One search box in the header, plus one that reaches every setting |
| −5m −1h −1d +5m +1h +1d drawer | Alarmed | The row's drawer; choose the buttons with `list.nudges` |
| Edit, Notes, Copy (Clone), Share, Delete, Pause | both | The row's drawer; also pick many and act on all |
| Swipe actions, swap directions, turn off | both | `swipe.*`: choose what each side does |
| Repeat hourly to yearly, every N, weekdays | both | Same; month by date or weekday, counted from the calendar or from when you finish |
| Repeat end: forever, now, on a date, after a count | Alarmed | Never, This one, On a day, After |
| AutoComplete | Alarmed | Same, for repeats and for Rounds |
| Nag-Me: interval, count, until done | both | Badgrs; also escalation, shrinking gaps, and a day to give up |
| DayMinder / Rounds: every N, by count, by length, until the end of the day, live preview | both | Rounds; also "after I finish", which badgr.me specified and never built |
| Pre-Alarm / Lead Time, with its own melody, sound and message | both | Heads-up |
| Actionable Snooze, per reminder | both | Same, plus next hour, tonight, tomorrow, your own lengths, and any time you slide to |
| Alert Message and Sound per reminder, 19 melodies | Alarmed | Same, 21 sounds |
| Checklists and notes, auto-reset, auto-view from an alert | Alarmed | Same |
| Categories with colours | Alarmed | Same |
| Quick add | badgr.me | Understands dates, repeats, badgrs and places as you type |
| Voices, tones and AI rewrites | badgr.me | Six voices plus lines you wrote, three speeds of losing patience; AI through your own server |

## Places

| Old | From | Now |
| --- | --- | --- |
| Arrive or leave, radius, map, address search, use where I am | Alarmed | Same |
| Background geofences on the iPhone (20 at most) | Alarmed | Same; the nearest 20 when there are more |

## Timers

| Old | From | Now |
| --- | --- | --- |
| Countdown, count up (from a past date), queue | Alarmed | Same; queue steps can be moved, copied and looped |
| Quick adjust, reset, All / Active | Alarmed | Same; +1m no longer changes what Reset goes back to |
| Lock-screen alert when one ends | Alarmed iPhone | Same, each queue step included |

## Data

| Old | From | Now |
| --- | --- | --- |
| Local snapshots, JSON export and import | Alarmed | Backups: automatic, checked before they are restored, undoable |
| Apple Reminders import with its five options | Alarmed iPhone | Same, and it remembers what it already brought in |
| Move everything to another device, once, with a code | new | Sealed on the way; needs the home server. Settings, Move |
| Encrypted portable file, passphrase, recovery sheet, rollback guard | badgr.me | Same format; it now carries everything, not just tasks |
| Old data on the web | both | Read once from either old app at the same address, snapshots included; the originals are never written to or removed |
| Old data on the iPhone | both | badgr.me 2 installs beside the old app. Export JSON from Alarmed, then Backups → Open a file |

## Settings

Every old setting is still there, and most have company: 145 in all, 138 on the web and the rest iPhone only.

| Depth | Settings |
| --- | --- |
| Basic | 12 |
| A bit more | 33 |
| Woah, still more | 39 |
| Are you sure? | 33 |
| Come on dude, this is too much | 25 |

`wired.test.ts` changes each one and requires something real to behave differently.
`settings.e2e.mjs` changes and resets each web one from the screen.

## Deliberately different

- **Supabase sync is not connected.** It kept a readable copy in the cloud under an anonymous login per
  browser, so two devices never shared one list. Encrypted sync, through the home server or a file,
  replaces it. The package and migrations are still in the repo.
- **The iCloud Sync switch is gone.** It never did anything: a free Apple ID can't use CloudKit.
  The same encrypted sync takes its place.
- **Notification buttons open the iPhone app.** Expo drops an action that arrives while the app is
  closed, unless the action opens it. A Done that might be lost is worse than one that opens the app.
