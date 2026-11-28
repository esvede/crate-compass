# Crate Compass

A free, open source harmonic mixing assistant for DJs. Drop in your library export and see what fits after this track,
and how to get from one track to another, for a digital library, a vinyl crate, or both. Everything runs in your
browser: nothing is uploaded, no accounts, no tracking.

Status: phase 1 (import, key normalisation, matcher, pitch tip, demo library), phase 2 (library view, next track panel,
key wheel), phase 3 (set builder, bridge from A to B, set health check, export), phase 4a (vinyl fields, quick key
and BPM entry, pitch-fader range, no key lock, the records view) and phase 4b (the "Signaal" visual look, self-hosted
fonts, two rounds of polish) are done.

- Imports rekordbox XML, Traktor NML, VirtualDJ XML, CSV, M3U and Discogs collection CSV.
- A virtualised library view with search and filters, built to stay smooth at 10,000 tracks.
- Next-track suggestions with the reason for each one.
- A key wheel that stays clean on large libraries.
- A set builder: order tracks by mouse or keyboard, see the fit and the energy curve as you go.
- Bridge from A to B: a graph search for a route between two tracks, with alternatives.
- A set health check, and export to rekordbox XML, M3U8, CSV or a printable set list.
- For vinyl: side, position, RPM and record fields; quick entry for key, BPM, side, position and which record a track
  sits on, keyboard first; a pitch-fader range setting (6%, 8%, 10%, 16% or wide) that is remembered; a "no key lock"
  mode that shows the key a record lands in at a chosen pitch, or the two keys it lands between; a records view
  grouped by the record a track is on, and gentle set builder notes to flip a record or change it.

## What it looks like

| Library | Next track | Key wheel |
| --- | --- | --- |
| ![Library view](docs/screenshots/phase2-library-1366-light.png) | ![Next track panel](docs/screenshots/phase2-next-track-1366-light.png) | ![Key wheel](docs/screenshots/phase2-wheel-1366-light.png) |

| Set builder | Records | No key lock |
| --- | --- | --- |
| ![Set builder](docs/screenshots/phase3-set-builder-1366-light.png) | ![Records view](docs/screenshots/phase4-records-1366-light.png) | ![No key lock](docs/screenshots/phase4-no-key-lock-1366-light.png) |

More screenshots, both themes and a few screen sizes, live in [`docs/screenshots`](docs/screenshots).

## Development

Needs Node 22.

```bash
npm ci
npm run dev        # local dev server
npm test           # unit tests (Vitest)
npm run test:e2e   # browser tests (Playwright)
npm run lint
npm run typecheck
```

Licensed under the MIT License.
