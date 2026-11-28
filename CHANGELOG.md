# Changelog

All notable changes to Crate Compass, grouped by the phase in [PLAN.md](PLAN.md) that built them.

## Phase 4a - vinyl and release preparation

- Vinyl fields on a track: format (LP, 12", 7") and the record (release) it belongs to, so several tracks can share
  one record; the Discogs collection CSV import now fills the release id, format and year.
- Quick manual entry: correct a track's key or BPM in the next track panel, keyboard first, with the same key
  notations the app reads elsewhere; the track is marked "entered by you" and the flags that said it was missing or
  guessed fall away.
- A pitch-fader range setting (+-6%, 10%, 16% or wide), used everywhere the pitch tip and BPM tolerance appear.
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
