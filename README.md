# Crate Compass

A free, open source crate digging assistant for DJs. Drop in a library export, click a track, and everything that fits
after it stands in five columns side by side, one per kind of jump on the key wheel. Every card is on screen at once;
scroll a column to dig deeper, click a card and it becomes the selected track. Everything runs in your browser: nothing
is uploaded, no accounts, no tracking.

This is version 1.1. The [changelog](CHANGELOG.md) lists what it brings.

![The Dig screen](docs/screenshots/dig.png)

## What it does

- **Dig.** The selected track sits in a slim bar on top (key mark, title, artist, BPM, genre, and "Edit key and BPM"),
  and five columns stand under it in the order of the wheel: -1 down, same key, +1 up, +2 boost, relative. A column head
  has the mark, the name, the key that jump lands in and how many of its tracks are in tempo ("28 in tempo of 37"); its
  tooltip says in one sentence what that jump does. The cards are compact sleeves with the title, artist, BPM and the
  tempo line ("same tempo", "pitch +1.6%", "half time", "beyond ±10%") in the colour of the jump: in tempo first, then
  by the smallest pitch a card needs, and the ones off tempo last with a dashed edge. A column with more cards than fit
  scrolls on its own, and "per column" (10 to start, or all) sets how deep each one goes. A hovered card lifts and lights
  up, a click makes it the selected track, and the arrow keys move between the cards and the columns with Enter to
  select. The page never scrolls on Dig. The trail at the top is one line: the last five steps, each with its key mark,
  and the older ones behind a "+N" chip that jumps back to any step. A track picked from the list starts a new trail. On
  a phone one column shows at a time: swipe sideways or tap a pill to switch.
- **One app, one track list.** Dig, Key wheel and Set builder share the track list on the left: search, a Samples
  switch, and every row with its key mark, its BPM and the colour of the column it would land in. What a click does is
  the only difference: dig from the track, select it for the wheel, or add it to the set. Every screen fills the
  window and scrolls only inside its own list. A legend button at the bottom right of every tab explains every colour
  and mark.
- **Your own settings**, remembered: which jumps you want to see, how deep a column goes, and whether you play without
  key lock. In tempo means your pitch fader reaches it, on the range you pick in the header. The three counters at the top (matches, in tempo, off tempo) double as a
  quick filter.
- **Samples and one-shots** are recognised and hidden behind a count, so SNARE9 and CLAP stay out of the way.
- **A library view** with search and filters, built to stay smooth at 10,000 tracks.
- **A key wheel**: a tick per key, its length the number of tracks in it, with the selected track big on top. Hover a
  key and it lights up in the colour of its jump from the selected track; click one to keep the list of its tracks,
  shown as cards with the tempo line of the Dig table.
- **A set builder**: add tracks with a click, the + on a row or by dragging them in, reorder by mouse or keyboard, see
  the jump between every two tracks in the colour and mark of its column and the energy curve as you go, bridge from A to
  B with a graph search, run a health check, and export to rekordbox XML, M3U8, CSV or a printable set list.
- **For vinyl**: side, position, RPM and record fields, a small edit dialog under the track in the middle for a key, a
  BPM or a place on a record the file never had, a pitch-fader range setting, a "no key lock" setting that shows the
  key a record lands in at a given pitch, digs around that key and marks the cards whose key the pitch would move, and a records view grouped by the record a track
  sits on.
- **Light and dark**, following your system until you pick one, and then remembering your pick.

| Dig on a phone | The legend | Key wheel |
| --- | --- | --- |
| ![Dig on a phone](docs/screenshots/dig-phone.png) | ![The legend](docs/screenshots/legend.png) | ![Key wheel](docs/screenshots/wheel.png) |

| Library | Set builder | Records |
| --- | --- | --- |
| ![Library view](docs/screenshots/library.png) | ![Set builder](docs/screenshots/set.png) | ![Records view](docs/screenshots/records.png) |

## Getting your library out, in about 30 seconds

Crate Compass reads rekordbox XML, Traktor NML, VirtualDJ XML, CSV, Discogs collection CSV, M3U and M3U8. Drop the file
on the start screen, or pick it with the button. Nothing leaves your machine.

- **rekordbox**: `File` > `Export Collection in xml format`, save it anywhere, drop it in.
- **Traktor**: no export needed. Take `collection.nml` from
  `Documents/Native Instruments/Traktor <version>/`, drop it in.
- **VirtualDJ**: no export needed. Take `database.xml` from `Documents/VirtualDJ/`, drop it in.
- **Discogs**: on your collection page choose `Export`, wait for the mail or the Exports page, download the CSV,
  drop it in. Your folders come through as tags.
- **Serato, Engine DJ, iTunes or anything else**: export or save a CSV with at least a title and an artist. A BPM and a
  key column make it useful; the column names do not matter, you get a chance to correct the guess before importing.
- **A playlist**: an M3U or M3U8 file works too, though those carry only file names, so expect to fill in keys.

No key or no BPM on a track is not fatal: the import report lists what is missing, and you can type a key or a BPM in
by hand with "Edit key and BPM" under the track in the middle of the Dig screen.

## Offline use

For a DJ without internet on the laptop and without a wish to install anything: `npm run build:offline` makes
`dist-offline/Crate Compass.html`, one file that opens by double-click in Chrome, Edge or Firefox, and a zip around it
(`crate-compass-offline-1.1.zip`) with the licences and a short read me. The page makes no request at all. Your library
and sets are kept by the browser you open it in, on that computer: use the same browser each time, and make a back-up of
your sets with the export buttons. In a private window, or with site data blocked, nothing can be kept and the footer says so.

## Development

Needs Node 22.

```bash
npm ci
npm run dev        # local dev server
npm test           # unit tests (Vitest)
npm run test:e2e   # browser tests (Playwright)
npm run lint
npm run typecheck
npm run build
```

`node scripts/screenshots.mjs` (after a build) regenerates the images above; `node scripts/contrast.mjs` checks every
colour that carries meaning against WCAG AA in both themes.

Licensed under the MIT License.
