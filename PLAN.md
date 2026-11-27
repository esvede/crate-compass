# Crate Compass: build plan

Crate Compass is a free, open source harmonic mixing assistant for DJs. It runs entirely in the browser: a DJ drops in a
library export and gets a calm, fast way to answer one question well: **what fits after this track, and how do I get
from here to there?** Nothing is uploaded to any server. No accounts, no analytics, no tracking.

This file is the brief for whoever builds it (including cloud coding sessions). Read it fully before you start a phase.
Each phase ends with its "done when" checklist measured, tests green, and screenshots taken.

## Who it is for

A DJ with 500 to 10,000 tracks (digital, vinyl, or both) preparing a set. They know what harmonic mixing is, or want to
learn it without music theory. They use rekordbox, Traktor, VirtualDJ, Serato, Engine, a spreadsheet, or a crate of
records.

## Principles

1. **Refined, not bloated.** Every feature must help a DJ decide faster or mix better. If it does not, it does not ship.
2. **Calm interface.** One focal point per screen. Spacing on a 8-16-32-64-128 rhythm. Dark and light themes from tokens.
   Typography carries the hierarchy; colour is reserved for meaning (key compatibility, energy, warnings).
3. **Keyboard first**, mouse friendly, touch acceptable. Every primary action has a shortcut and a visible focus state.
4. **Fast at scale.** 10,000 tracks must stay smooth: virtualised lists, precomputed match indexes, no layout thrash.
5. **Local only.** Data lives in the browser (IndexedDB). Export and import are explicit user actions.
6. **Explain every suggestion.** A suggestion always says why ("same key", "energy +1", "relative minor", "+3% pitch").

## Naming and trademarks (hard rule)

- The product is **Crate Compass**. Never use "rekordbox", "Traktor", "Serato", "Engine DJ" or "VirtualDJ" as part of a
  product or feature name. Describing compatibility is fine: "imports rekordbox XML".
- "Camelot" is a trademark of Mixed In Key. In the UI the wheel is the **key wheel**. Offer key notations as settings:
  "Number + letter (8A)", "Open Key (8m)", and "Musical (A minor)". Do not label the number+letter notation "Camelot".
- The demo library is fully fictional: invented artists and titles. No real artists, labels or track names.

## Stack (approved by the owner, pin exact versions)

TypeScript, Vite, Preact, Vitest, Playwright. No other runtime dependencies without the owner's approval.
Licensing of any added library must be MIT, BSD, Apache 2.0 or similar permissive; never AGPL or GPL.

## Data model (sketch, refine in phase 1)

```
Track   { id, title, artist, album?, genre?, bpm?, key?: KeyCode, energy?: 1..10, rating?, durationSec?,
          source: { format, path?, discogsId? }, vinyl?: { side?, position?, rpm?: 33|45|78 }, tags[], flags[] }
KeyCode { tonic: 0..11, mode: 'major'|'minor' }      // one canonical form; notations are only rendering
Library { id, name, importedAt, tracks[], report }
Set     { id, name, items: [{ trackId, pitchPercent? }] }
```

## Phases

### Phase 1: the foundation
- Project setup (Vite, Preact, TypeScript strict, Vitest, Playwright, lint), CI on GitHub Actions running tests.
- **Smart import** with detection by content, not by file name:
  - rekordbox XML (see `legacy/js/rekordbox-import.js`), Traktor NML, VirtualDJ database XML, CSV, M3U and M3U8.
  - CSV: guess which column is title, artist, BPM, key, genre, energy; show the guess and let the user confirm.
  - Discogs collection CSV export (vinyl users): title, artist, label, catalogue number, year; key and BPM may be empty.
- **Key normalisation**: accept 8A, 08A, 8m, Am, A minor, A min, Traktor notation, and others; store as KeyCode.
- **Import report**: totals, tracks without key or BPM, likely half or double BPM, duplicates, unreadable rows.
- **Matcher** (start from `legacy/js/camelot.js` and `legacy/data/camelot-rules.json`): compatible keys with a reason and
  a score, BPM tolerance including half and double time, energy delta.
- **Pitch tip**: compute the key a track lands in at a given pitch change (no key lock: about 6% per semitone) and suggest
  "with +3% pitch this fits".
- Fictional demo library of about 300 tracks with a realistic spread of keys, BPMs, genres and energy.
- **Done when**: every importer has fixture tests (including a malformed file each), key normalisation has a table test
  of at least 60 inputs, matcher and pitch tip are unit tested, `npm test` green in CI.

### Phase 2: library, next track, and the key wheel
- **Library view**: virtualised table, instant search, filters (BPM range, key, energy, genre, rating, playlist, flags).
- **Next track panel**: choose a track, get a ranked list with the reason per suggestion, and filters for "safe only",
  "energy up", "energy down".
- **Key wheel, redesigned without the cable mess**: the old wheel drew one line per compatible pair, which becomes
  bundles of hundreds of thick lines on large libraries. New design:
  - at library level, draw one arc per key-to-key relation whose weight encodes how many tracks connect, not one line per
    pair;
  - for the selected track, draw only its best few connections, thin and calm;
  - zoom into a key segment to see individual tracks;
  - it must look clean at 50 tracks and at 10,000 tracks (test both with screenshots).
- **Done when**: 10,000-track demo stays smooth (scroll and hover under 16 ms per frame on a mid laptop, measured in
  Playwright traces), screenshots at 1920, 1366 and 390 for library, next track and wheel, both themes.

### Phase 3: sets
- **Set builder**: drag tracks into order; each transition gets a score and a short reason; an energy curve over the set.
- **Bridge from A to B**: pick a start and an end track and a length; find the smoothest route (graph search over the
  compatibility graph, weighted by key, BPM and energy steps). Offer two or three alternatives.
- **Set health check**: two clashing transitions in a row, BPM jumps above the tolerance, energy dips, the same artist
  twice in a row, duplicates.
- **Export**: playlist as rekordbox XML, M3U8, CSV, and a printable set list.
- **Done when**: route search tested on fixtures (including "no route exists"), exports re-import correctly, screenshots.

### Phase 4: vinyl, polish, release
- **For vinyl DJs**: side and position fields, RPM, a pitch-fader range setting (for example plus or minus 8%), and the
  pitch tip in "no key lock" mode so a vinyl DJ sees the key a record lands in at a given pitch. Import from the Discogs
  collection CSV and quick manual key and BPM entry per record.
- **Polish rounds**: at least two rounds of review on feel and on quality, each with a short written list of what changed.
- **README** with screenshots and a 30-second explanation; CHANGELOG; release 1.0.
- **GitHub Pages demo**: prepare the workflow, but going live is the owner's decision.

## Out of scope for 1.0

Audio analysis of files in the browser (BPM and key detection). Possible later, only with a permissive library.
Streaming services, accounts, cloud sync.

## Legacy

`legacy/` holds the code of the first version (a mixer grid and a key wheel, plain JavaScript, about 2800 lines). Use it as
a reference for the rules and the rekordbox import. Do not ship it.

## Working rules

- Never use em dashes or en dashes in code, comments, docs or UI text. Use a hyphen or a colon.
- Commit messages: short, factual, in English.
- No secrets in the repository. No personal data in fixtures.
