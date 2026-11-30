# Crate Compass

A free, open source crate digging assistant for DJs. Drop in a library export, click a track, and everything that fits
after it stands in five columns side by side, one per kind of jump on the key wheel. Every card is on screen at once;
scroll a column to dig deeper, click a card and it becomes the selected track. Everything runs in your browser: nothing
is uploaded, no accounts, no tracking.

![The Dig screen](docs/screenshots/dig.png)

## 🚀 Three ways to use it

**1. Try it now, nothing to install**

Open **[sjoeff.com/tools/crate-compass](https://sjoeff.com/tools/crate-compass/)** in your browser and click
"Try the demo library", or drop in your own library export. It works right away, and your music data never leaves
your computer.

**2. Download it and use it offline**

For the laptop in the booth, without internet:

1. Go to the [latest release](https://github.com/esvede/crate-compass/releases/latest) and download
   `crate-compass-offline-1.1.zip` (under Assets).
2. Unzip it.
3. Double-click **Crate Compass.html**. It opens in your browser (Chrome, Edge or Firefox). No install, no internet.

Your collection and sets are kept by that browser on that computer, so use the same browser each time. Export your sets
now and then from the Set builder as a back-up, and keep your library file.

**3. Build it yourself**

Are you a developer? Skip to [For developers](#for-developers) at the bottom.

## 🎛️ What it does

- **Dig**: click a track and see what fits next, in five columns: one key down, same key, one key up, a two-step boost,
  and the relative key. Tracks in tempo come first, with the pitch you need to get there.
- **Key wheel**: your whole library on the wheel, with the selected track on top. Click a key to see its tracks.
- **Library**: search and filter your collection, smooth even at 10,000 tracks.
- **Records**: for vinyl. Side, position, RPM and record fields, and a view grouped by record.
- **Set builder**: drag tracks in, reorder them, see every key jump and the energy curve, find a bridge from one track
  to another, and export to rekordbox XML, M3U8, CSV or a printable set list.
- **Report**: what came in from your file, and what is missing.

The track list on the left is the same on every screen. A **Legend** button at the bottom right explains every colour
and mark. Light and dark mode follow your system, or your own pick.

<details>
<summary>More detail for the curious</summary>

- The three counters at the top (matches, in tempo, off tempo) double as a quick filter.
- "In tempo" means your pitch fader reaches it, on the range you pick in the header (for example ±8% or ±10%).
- "No key lock" shows the key a record lands in at a given pitch, and digs around that key.
- Samples and one-shots (SNARE9, CLAP) are recognised and kept out of the way.
- The trail at the top shows your last steps; click one to jump back.
- On a phone, Dig shows one column at a time: swipe or tap to switch.
- Missing a key or a BPM? Type it in with "Edit key and BPM" under the selected track.

</details>

| Dig on a phone | The legend | Key wheel |
| --- | --- | --- |
| ![Dig on a phone](docs/screenshots/dig-phone.png) | ![The legend](docs/screenshots/legend.png) | ![Key wheel](docs/screenshots/wheel.png) |

| Library | Set builder | Records |
| --- | --- | --- |
| ![Library view](docs/screenshots/library.png) | ![Set builder](docs/screenshots/set.png) | ![Records view](docs/screenshots/records.png) |

## 📥 Getting your library in

Crate Compass reads the file your DJ software already has. Drop it on the start screen, or pick it with the button.

| Software | What to do |
| --- | --- |
| rekordbox | `File` > `Export Collection in xml format`, then drop the file in. |
| Traktor | No export needed: drop in `collection.nml` from `Documents/Native Instruments/Traktor <version>/`. |
| VirtualDJ | No export needed: drop in `database.xml` from `Documents/VirtualDJ/`. |
| Discogs | On your collection page choose `Export`, download the CSV, drop it in. Your folders become tags. |
| Serato, Engine DJ, iTunes, other | Save a CSV with at least a title and an artist; BPM and key make it useful. You can correct the columns before importing. |
| A playlist | M3U or M3U8 works too, but those only carry file names, so expect to fill in keys. |

## 🔒 Your data stays yours

There is no server behind Crate Compass. Your library is read in your browser and kept in your browser, on your
computer. Nothing is uploaded, there are no accounts, and there is no tracking. "Clear my data" at the bottom removes
everything.

## 💛 Free to use, free to share

Crate Compass is open source under the [MIT License](LICENSE). Download it, use it at home or at a gig, change it, build
on it, or put it in your own project: that is what it is for. Just keep the licence notice with the code.

The idea and the design are by [sjoeff](https://sjoeff.com). A mention or a link back is always appreciated.

<a id="for-developers"></a>
## 🛠️ For developers

Needs Node 22.

```bash
npm ci
npm run dev            # local dev server
npm test               # unit tests (Vitest)
npm run test:e2e       # browser tests (Playwright)
npm run lint
npm run typecheck
npm run build          # the web build in dist/
npm run build:offline  # the one-file offline page and its zip in dist-offline/
```

`node scripts/screenshots.mjs` (after a build) regenerates the images above; `node scripts/contrast.mjs` checks every
colour that carries meaning against WCAG AA in both themes. The [changelog](CHANGELOG.md) lists what each version
brought.
