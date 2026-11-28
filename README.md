# Crate Compass

A free, open source harmonic mixing assistant for DJs. Drop in your library export and see what fits after this track,
and how to get from one track to another. Everything runs in your browser: nothing is uploaded, no accounts, no tracking.

Status: being rebuilt. Phase 1 (import, key normalisation, matcher, pitch tip, demo library) and phase 2 (library view,
next track panel, key wheel) are done. See [PLAN.md](PLAN.md) for what is coming.

- Imports rekordbox XML, Traktor NML, VirtualDJ XML, CSV, M3U and Discogs collection CSV.
- A virtualised library view with search and filters, fast at any library size.
- Next-track suggestions with the reason for each one.
- A key wheel that stays clean on large libraries.
- Set builder, route from A to B, and a set health check (planned).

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
