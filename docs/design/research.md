# Design research, and what each piece changed

Ten collections, read in December 2026. Each entry says what it argues and what badgr.me does about it.
A rule that changed nothing isn't listed.

## 1. Apple Human Interface Guidelines
[Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications),
[managing notifications](https://developer.apple.com/design/human-interface-guidelines/managing-notifications),
[settings](https://developer.apple.com/design/human-interface-guidelines/settings),
[materials](https://developer.apple.com/design/human-interface-guidelines/materials),
[haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics),
[pickers](https://developer.apple.com/design/human-interface-guidelines/pickers),
[typography](https://developer.apple.com/design/human-interface-guidelines/typography)

- At most four actions, short and in title case → Done, the default snooze, and at most two more.
- Don't put private text on a lock screen → `alerts.private`.
- A badge is for a count, nothing else → `alerts.badge` counts what's late.
- Translucent material belongs to bars, never content → badgr.me uses none; solid surfaces keep text readable at every contrast setting.
- Haptics are short, match something visible, and can be turned off → `sound.haptics`, `sound.strength`.
- Edit in place rather than sending people to another screen → the date and time pickers open inside the editor.

## 2. Nielsen Norman Group
[Progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/),
[ten heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/),
[toggles](https://www.nngroup.com/articles/toggle-switch-guidelines/),
[customisation](https://www.nngroup.com/articles/customization-features/),
[user mistakes](https://www.nngroup.com/articles/user-mistakes/),
[confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/)

- People get lost past two levels of disclosure → the five depths are **one page that keeps going down**, not five nested menus. There is one place to look.
- Offer undo instead of asking "are you sure?" → finishing, deleting, nudging and bulk edits all undo. Only restoring a backup, erasing everything and similar ask first.
- A switch takes effect at once and is labelled for its "on" state → no Save button anywhere in settings.

## 3. Android settings guidelines
[source.android.com](https://source.android.com/docs/core/settings/settings-guidelines)

- Common things first; hide the rest behind one line that says what's in there → Basic holds 12 settings, and each dig button names what is below it.
- A search result must say where it lives → results show their depth.

## 4. Google's Material 3 Expressive research
[design.google](https://design.google/library/expressive-material-design-google-research)

- 46 studies, 18,000+ participants: size, colour and containment let people spot the main action up to four times faster. It is the vendor's own research, and it warns against breaking familiar patterns → one loud button per screen, ordinary tabs, words on everything that isn't universal.

## 5. WCAG 2.2 and the ARIA Authoring Practices
[What's new in 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/),
[contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html),
[timing](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html),
[switch](https://www.w3.org/WAI/ARIA/apg/patterns/switch/),
[spinbutton](https://www.w3.org/WAI/ARIA/apg/patterns/spinbutton/),
[dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

- Text at 4.5:1 → checked for every coat, in both modes, at every settings depth, by `look.test.ts`.
- Anything you can swipe or drag also has a button → every swipe action is in the row's drawer; queue steps have Up and Down.
- A message that goes away needs adjustable timing → `keep.undo`.
- Real roles, names and keys → `access.e2e.mjs` runs axe on every screen, in dark and light.

## 6. Laws of UX
[lawsofux.com](https://lawsofux.com/)

- Doherty: answer inside 400 ms → everything is local first; sync never blocks a tap.
- Fitts and Hick → big targets near the thumb, few choices at once, the rest behind More.
- Postel: accept messy input → "trash every tue 7pm nag 5m" is understood, and shown back before it is saved.
- Von Restorff → coral means late and nothing else.
- Peak–End → finishing something gets the good sound.

## 7. Vercel Web Interface Guidelines
[github.com/vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines)

- 44 px targets, 16 px inputs so iOS doesn't zoom, tabular digits, safe areas, `color-scheme`, `theme-color`, and an answer for the empty, crowded and broken states of every screen.

## 8. Rauno Freiberg, "Invisible Details of Interaction Design"
[rauno.me](https://rauno.me/craft/interaction-design)

- A swipe that does something serious acts on release, never part-way → `SwipeRow`; pull back to cancel.
- Things you do all day shouldn't perform → no animation on checking off by keyboard or stepping a number.

## 9. Emil Kowalski
[Great animations](https://emilkowal.ski/ui/great-animations),
[You don't need animations](https://emilkowal.ski/ui/you-dont-need-animations)

- Under 300 ms, ease-out, interruptible, and leave by the way you came in → sheets, toasts and drawers. `look.motion` turns it off, and the phone's Reduce Motion is respected.

## 10. Research on reminders themselves
[Weber et al., "Snooze!", MobileHCI 2018](https://www.interruptions.net/literature/Weber-MobileHCI18.pdf),
[Mehrotra et al., "My Phone and Me", CHI 2016](https://pure-oai.bham.ac.uk/ws/files/29196179/Mehrotra_2016_CHI.pdf),
[notification timing](https://pmc.ncbi.nlm.nih.gov/articles/PMC11053777), and App Store reviews of Due

- People snooze by a length (5 min 29%, 1 h 17%, 30 min 15%) or to a point (next full hour 24%, this evening 12%); 79% land the same day → those are the buttons, plus "Tonight", "Tomorrow" and your own.
- 15–24% of alerts are simply missed → the badger comes back, and `Missed` lists what rang while the app was shut.
- Due's users love preset times, auto-snooze and bulk edit, and complain about sync → quick times, nagging by default, select-many, and sync you can see working.

## 11. Things built to show time
[Flighty, Apple's "Behind the Design"](https://developer.apple.com/news/?id=970ncww4),
[Swiss timetables, "making *when* visible"](https://humantransit.org/?p=21943),
[Teenage Engineering, a reading](https://blakecrosley.com/guides/design/teenage-engineering),
[Andy Allen, "No more boring apps"](https://notbor.ing/words/no-more-boring-apps),
[slider accuracy, CHI 2019](https://www.medien.ifi.lmu.de/pubdb/publications/pub/colley2019investigatingthe/colley2019investigatingthe.pdf)

- Departure boards have one line for each thing and the time first, after fifty years of finding out what matters → the list, and headings with a rule under them instead of cards.
- A timetable makes *when* something you can see → the tape, and the ruler.
- A colour is for a meaning, not for decoration → amber is "this will ring". What's chosen flips black for white, like the animal.
- Dragging is quick and not exact → it lands on five minutes, and there is always a tap that does the same: the clock, the usual times, the keyboard.
- When everything has the same soft edges, nothing says what it is → keys that belong together share one frame.

## The look: the Stripe, and the tape

A badger is a stripe with an animal attached. The badger's face sits on a vertical stripe between the
time column and the titles, and **the stripe is now**. Where it crosses the tape along the top, the hours
ahead run off to the right, every ring and every badgr to scale, and what you slept through is scratched
in on the left. In an editor the same tape slides under a needle, and what follows the needle is what you
are letting yourself in for. The stripe turns coral beside anything late. A running timer's stripe is its
progress bar, with a notch for each step of a queue. Settings are the burrow: every depth is a deeper
earth colour, and the badger is at the bottom.

Everything pressed is a cell in a table: square, one line round the lot, one between. Pressed or chosen, it
flips. The big button is the whole width of the screen and says when. "Corner roundness" and "Letters" in
Settings bring back the earlier, softer look.

Type is Sofia Sans, drawn for the street signs of a city, in three widths: wide to read, narrow for
anything you press, narrower still for the time.
