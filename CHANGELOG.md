# Changelog

All notable changes to Crate Compass, grouped by the phase in [PLAN.md](PLAN.md) that built them.

## Fix round 3.3

- One tempo rule for one step, shared by the matcher and the bridge search: a step is only offered when the pitch the
  DJ has to set to run the two tracks together fits inside their fader. The pitch tip used to be offered at "key jump
  plus a little", which could ask for 7.1% on a fader of 6.
- The bridge search no longer adds pitch percentages when it looks ahead: two hops of 16% carry a tempo 34.6% up, not
  32%, and the old sum pruned away real routes. It also picks the tracks of a key that sit nearest the tempo the step
  is aiming for, instead of the first ones in the file, and lets every path that already fits the end track through to
  the finish. Measured against a full search of the demo library: 0 false "no route" on all five pitch ranges at
  length 3 and 4 (the round before: 10 and 11 at plus or minus 6, 5 and 5 at plus or minus 16). At six tracks the beam
  still loses some: 6 of 135, down from 17.
- Honest words when nothing is found: "No route found with this length", with what helps, and no claim about how big
  a library is. A start or end track without a key is told plainly that no length will work. Changing the length drops
  the answer that belonged to the old one instead of relabelling it.
- Printing gives the set list from every tab, in light and in dark mode, and says the set is empty instead of printing
  a blank page. Proved by reading the text back out of a real PDF, per tab and per mode.
- Entering the name of a record no longer overwrites the album from the file, and no longer merges two different
  records that happen to share a name like "Untitled": the release id the file gave stays.
- rekordbox XML writes a line break or a tab inside a title, artist or playlist name as a character reference, so it
  is not silently turned into a space.

## Fix round 3.2

- Printing works again, in light and in dark mode. The print rules hid every ancestor of the set list as well, which
  collapsed it to height 0 and printed an empty page; only the siblings are hidden now. Proved by a test that prints
  to a real PDF and reads the set list back out of it.
- The bridge from A to B no longer says "no route" where one exists. It steers on tempo as well as key, prunes with
  the same edge rule the matcher uses (pitch tips included), and always picks its last intermediate track from the
  tracks that already fit into the end track. Measured against a full search of the demo library: 0 false "no route"
  at length 3 and 4, where the round before had 76 and 41. A track without a BPM no longer acts as a tempo joker
  inside a route. When the search does come up empty it now says so honestly instead of claiming none exists.
- The set health check no longer calls a set clean while tracks in it are missing from the library.
- The pitch range and the key notation are remembered between sessions; the range now includes plus or minus 8%, and
  a narrower range clamps a pitch that was set on a wider one.
- Quick entry for vinyl: side, position and the record a track sits on, keyboard first, with the records already in
  the library offered as suggestions so two tracks land on the same one.
- M3U8: the location line can no longer be broken by a newline in the path or in the artist and title the fallback
  name is built from. CSV quotes a lone carriage return.
- Smaller: "no key lock" names both keys when the pitch lands more than a quarter tone between them; manual BPM entry
  refuses hex and exponent notation; the import report counts what you entered yourself.

## Fix round 3.1

- Every track gets a stable id, so a saved set no longer points at a different track after another import; the set
  view names the tracks it cannot find, and discarding work asks first.
- The bridge search steers towards the end key through a 24-key graph instead of flooding its beam with same-key
  steps, respects the BPM tolerance on the final hop, and went from 5.2 seconds to well under 300 ms at 10,000
  tracks.
- Health check: a missing key is reported calmly instead of as a clash, and a single clash is reported too.
- Export and print: an explicit artist line in M3U8 and no stray newlines in labels, a path column and a guard for
  formula-like cells in CSV, a Windows path that round trips in rekordbox XML, and hidden content that no longer
  leaves a blank trailing page.

## Phase 4a - vinyl and release preparation

- Vinyl fields on a track: format (LP, 12", 7") and the record (release) it belongs to, so several tracks can share
  one record; the Discogs collection CSV import now fills the release id, format and year.
- Quick manual entry: correct a track's key or BPM in the next track panel, keyboard first, with the same key
  notations the app reads elsewhere; the track is marked "entered by you" and the flags that said it was missing or
  guessed fall away.
- A pitch-fader range setting (6%, 10%, 16% or wide), used everywhere the pitch tip and BPM tolerance appear.
- "No key lock" mode on the next track panel: shows the key a record lands in at a chosen pitch, and switches the
  suggestions to that shifted key.
- A records view: vinyl tracks grouped by record, with side, position and RPM.
- The set builder adds a gentle note between two vinyl transitions ("flip to side B", "change record"), never an
  error: a missing key on vinyl was already calm ("key unknown") since phase 3.
- README rewritten with what is actually built and current screenshots; this changelog; a disabled GitHub Pages
  workflow, ready for the owner to turn on.

## Phase 3 - sets

- Set builder: add tracks, reorder by mouse or keyboard, see the fit and reason for each transition and an energy
  curve over the set.
- Bridge from A to B: a beam search over the compatibility graph for a smooth route of a chosen length between two
  tracks, with alternatives.
- Set health check: two clashing transitions in a row, a tempo jump beyond the pitch range, a sharp energy dip, the
  same artist twice in a row, and duplicate tracks.
- Export to rekordbox XML, M3U8, CSV, and a printable set list.

## Phase 2 - library, next track and the key wheel

- A virtualised library view with instant search and filters (BPM, key, energy, genre, rating, playlist, flags),
  built to stay smooth at 10,000 tracks.
- Next track panel: ranked suggestions with the reason for each, and "safe only", "energy up" and "energy down"
  filters.
- The key wheel, redesigned without the cable mess: one arc per key-to-key relation at library level, the best few
  connections for a selected track, and a zoom into a key segment for the individual tracks.

## Phase 1 - the foundation

- Project setup: Vite, Preact, TypeScript strict, Vitest, Playwright, ESLint and CI.
- Smart import by content, not file name: rekordbox XML, Traktor NML, VirtualDJ database XML, CSV (with guessed
  column mapping), Discogs collection CSV, M3U and M3U8.
- Key normalisation across number + letter, Open Key and musical notations, with a table test of at least 60 inputs.
- Import report: totals, tracks without key or BPM, likely half or double BPM, duplicates, unreadable rows.
- Matcher with a reason and a score per relation, BPM tolerance including half and double time, and energy delta.
- Pitch tip: the key a track lands in at a pitch change without key lock, and when that fits.
- A seeded, fully fictional demo library of about 300 tracks.
