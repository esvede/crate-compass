# Crate Compass

A free, open source harmonic mixing assistant for DJs. Drop in your library export and see what fits after this track,
and how to get from one track to another. Everything runs in your browser: nothing is uploaded, no accounts, no tracking.

Status: being rebuilt. Phase 1 (import, key normalisation, matcher, pitch tip, demo library), phase 2 (library view,
next track panel, key wheel) and phase 3 (set builder, bridge from A to B, set health check, export) are done. See
[PLAN.md](PLAN.md) for what is coming.

- Imports rekordbox XML, Traktor NML, VirtualDJ XML, CSV, M3U and Discogs collection CSV.
- A virtualised library view with search and filters, built to stay smooth at 10,000 tracks.
- Next-track suggestions with the reason for each one.
- A key wheel that stays clean on large libraries.
- A set builder: order tracks by mouse or keyboard, see the fit and the energy curve as you go.
- Bridge from A to B: a graph search for a route between two tracks, with alternatives.
- A set health check, and export to rekordbox XML, M3U8, CSV or a printable set list.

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
