# Changelog

All notable changes to Crate Compass.

## 1.2.1 - 2026-12-01

- **The footer sentence no longer breaks early on a phone.** "Your library stays in this browser. Nothing is uploaded." had
  a strip of 96px reserved at its right for the floating Legend button, so it broke after "Nothing is" with room to spare. The
  room for the button is now below the text, and the sentence has the whole width. When it has to break, it breaks between its
  two sentences, never in the middle of one.
- **No lone word on the second line of a heading.** Headings of the third level, such as "Between two tracks in the Set
  builder" in the Legend, no longer end on a single word.
- **Picking a track with the keyboard no longer drops the focus for a moment.** After Enter on a row of the Library, the
  focus sat on the page itself until the next paint, before it moved into the Dig screen. It now moves in the same step
  as the switch. A test (`e2e/keyboard.spec.ts`) reads the focus at the moment the Dig tab is selected.
- Tests (`e2e/shortText.spec.ts`) measure that the footer sentence has the full width of the footer and breaks only between its two sentences, from 320px up.

## 1.2.0 - 2026-11-30

- **The app fits the window.** The whole app, header, work area, footer and the Legend button, stands inside the window
  with a little room all round, at 1920x1080, 1366x768 and 1280x720, in the light and the dark theme, with the demo and
  with a library of 750 tracks or more. The Legend button is now the right end of the footer, in the frame of the app,
  and its card opens on the same edge. The page itself never scrolls: the Report and the Records scroll inside their own
  surface, like the lists of the other tabs, so nothing shifts sideways when you open them.
- **Keys fit in every notation.** In "Musical (A minor)" the key of a track no longer runs off the edge of the track list
  or against its scrollbar: the key column is as wide as the longest key of the notation in use, and the Report has room
  for it too.
- **A cleaner key wheel.** The rings are further apart, so the bars no longer run under the labels of the inner ring.
  The ring round the selected key is a box round its label instead of a circle through it, and a hovered key is
  outlined without growing. The line "selected, the wheel shows what mixes from it" is gone.
- **A tidier header.** The buttons on the right (Key notation, Pitch range, Light) stand on the line under the menu,
  as tall as the menu row, with no gap above the line.

## 1.1.0 - 2026-11-30

- **An offline package.** One file, "Crate Compass.html", that opens by double-click from your disk, in Chrome, Edge and
  Firefox: no install, no server and no internet. The script, the styles and the typefaces are inside it, the import
  runs in the background as before, and the page refuses every request to the outside. It comes in a zip with the
  licences and a short read me. Your collection and sets stay in the browser you use, on that computer.
- **A calm note when a browser will not keep data** (a private window, or site data blocked): the footer says that the
  library is gone when the tab closes, and the app keeps working for the session.

## 1.0.0 - 2026-11-30

The first stable release. Crate Compass is now one app: every tab is built from the same parts, and Dig, the main
screen, shows every track that fits after the selected one at once, in five columns. What follows is everything that
changed since 0.9.0.

- **Dig in five columns.** The piles are gone. Under a slim bar for the selected track (the key mark at about 32px, then
  title, artist, BPM, genre and "Edit key and BPM" on one line) five columns stand side by side in the order of the wheel:
  -1 down, same key, +1 up, +2 boost, relative. A head has the mark, the name, the key the jump lands in and the counter
  ("28 in tempo of 37") in the colour of the jump, and says in its tooltip what the jump does. The cards of a column are
  all on screen at once, compact, with title, artist, BPM and the tempo line, in tempo first, then by the smallest pitch,
  the ones off tempo last with a dashed edge, and the dot for the ones not met yet. A column with more cards than fit
  scrolls on its own with the wheel, in a thin scrollbar. A hovered card lifts and lights its edge in the colour of its
  column, a click makes it the selected track with a short flight to the bar, and the arrow keys move between the cards
  and the columns with Enter to select. The sleeves have a spine and a second edge, and never overlap.
- **"Per column"** replaces "per pile" and starts at 10; "all" stays possible. The kind pills stand in the order of the
  columns and still switch a kind off, and its column leaves and the others widen. A saved depth of 8, the old default,
  moves to the new one. A note at the foot of a column says how many cards the depth left off.
- **Dig on a phone** shows one column at a time: swipe sideways or tap a pill to switch, with the bar for the selected
  track kept on top while the column scrolls.
- **Gone with the piles:** flipping a card to the back, the wheel accumulator, the counter on a pile ("3 / 8"), the list
  panel of a pile and its sheet on a phone, and their code, specs and legend lines. The first-run tips and the legend now
  speak of columns.
- **Dig fits the window.** The columns take the height that is left, so the page does not scroll at 1920x950, 1920x1080,
  1440x900 or 1366x768, with the tips open or closed and the legend open; at 1366 the columns are about 190 to 200px
  wide and titles are cut with an ellipsis. The first-run tips are one small card at a time over the columns, can be
  hidden for good, and come back one at a time behind the "?" button.
- **A legend on every tab.** A button at the bottom right opens a card that explains the five jumps (mark, colour, name,
  sentence), the key marks, the tempo lines ("same tempo", "pitch +x%", "beyond ±N%"), the fit marks in the lists, the
  dots, and the marks between two tracks in the Set builder. Esc, the button or a click elsewhere closes it.
- **Tab order:** Dig, Key wheel, Library, Records, Set builder, Report.
- The BPM column of the track lists has room for a decimal BPM.

- **One page frame for every tab.** The app fills the window exactly (header, tabs, work area, footer), on 100dvh. The
  work area takes whatever is left, and the page scrolls only when a tab really needs more than that: no guessed
  heights. A phone keeps normal page scrolling.
- **No default scrollbars inside boxes.** Where a list scrolls inside its box it has a thin scrollbar in the colours of
  the page, and no list scrolls sideways: long titles are cut with an ellipsis.
- **One track list, on the left of Dig, Key wheel and Set builder.** Search, the Samples switch, the count, and rows with
  the key mark, BPM, and the tag and colour of the column a track falls in, measured from the selected track. A click digs
  on Dig, selects the track on the Key wheel and adds it on the Set builder (also with the + on the row, or by dragging
  the row into the set). What is typed in the list stays when the tab changes.
- **The selected track is always clear.** The Key wheel and the Set builder open with the same facts as the bar on Dig:
  the key at the one focal size, then title, artist, BPM and genre, sliding in when the selection changes.
- **Key wheel.** The boxes that stayed on the wheel are gone: a hovered or selected segment fills and glows in the colour
  of its jump from the selected track and lifts slightly, and clears when the pointer leaves. The ring around the
  selected key glides to the next one, the centre fades in, and the list of a key fades in when it is chosen. The tracks
  of a key are cards with the key mark, BPM, artist on its own line and the tempo line ("same tempo", "pitch +2.1%") in
  the colour of the jump. All motion is off under reduced motion.
- **Set builder.** Added tracks slide into place and a reorder animates. The jump between two tracks has the mark, colour
  and name of the Dig column it would be (a fit that needs a pitch change and a clash have marks of their own) with the
  score and the reasons, the selected track is marked, a dragged track shows where it will land, and the energy curve is
  drawn again as the set changes. Keyboard reordering is unchanged.
- **Dig: the trail is one line.** The last five steps are chips of one width, each with the key mark in the colour of the
  jump into it and the title cut with an ellipsis; the current track is the last chip and marked. Older steps fold into a
  "+N" chip that opens a list, and a click there jumps back. A track picked from the list starts a new trail, a card
  of a column extends it, and the same track twice in a row is no step.

- Works when served over plain http (a LAN, a private network): ids for a library and a set no longer need
  `crypto.randomUUID`, which a browser only offers on https or localhost. Before, the demo and every import stopped
  with an error there.

## 0.9.0 - crate digging

- **A new main screen, Dig**, and it is where an import lands: the track you click sits in the middle with its key at
  the one focal size, and everything that fits after it falls into five piles, one per kind of jump (same key, +1 up,
  +2 boost, relative, -1 down). Each pile stands where that jump sits around the wheel, says in one sentence what the
  jump does, counts how many of its tracks are in tempo, and shows the edges of the cards under the front one.
- Flipping a pile is the digging: the mouse wheel, a drag or the arrow keys lift the front card and send it to the
  back in about 450ms. Hovering a pile with a mouse fans it open so the cards behind are readable, the card under the
  pointer comes to the top and glows in its colour (a slow sweep up or down reaches every card), and clicking one flies it to the middle while the old middle steps
  back into the trail at the top (one click, or Backspace, to walk back). The trail stays when you look at another tab.
- Every card has one tempo line, in pitch on your fader: "same tempo", "pitch -6.6%", "half time, pitch +2.9%", or
  "beyond ±10%" when the pitch range picked in the header does not reach. Next to it stands the card's own BPM, never a
  BPM difference. In tempo means the same as everywhere else in the app: the fader reaches it.
- One tint per kind of jump, on the border, the label, the mark and the glow, with the label always present so colour
  is never the only carrier. Every one of them measured against both page backgrounds at WCAG AA or better
  (`scripts/contrast.mjs`, lowest 4.59:1).
- No lines at rest; one soft line from the middle to the pile under the pointer.
- A card met for the first time gets a short ring in its colour, and the board keeps a quiet "uncovered" count.
- Settings that are remembered across reloads (localStorage): which jumps are on, how deep a pile goes, playing without
  key lock, and a Reset. How strict the tempo is, is the pitch range in the header, which the in-tempo counter names.
  The three counters (matches, in tempo, off tempo) also work as a quick filter.
- No key lock moved onto the Dig screen: type a pitch (a minus sign and a decimal comma both work, the arrow keys step
  it), the middle says which key the record lands in (or which two it sits between), and the piles are dug around that
  key and tempo. A card whose pitch moves its key says where it lands ("lands in 1A") or "between keys".
- Edit the key, the BPM or the place on a record of the track in the middle, in a small dialog under it; a track you
  corrected is marked "entered by you".
- The Next track tab is gone. What only it offered lives on the Dig screen now: no key lock and the edit dialog, the
  tempo pitch on every card and the key a record lands in without key lock, and picking the next track is a click on
  a card. Its "safe only" and "energy up or down" filters did not come along; the kinds of jump on the Dig screen take
  their place. Neither did its suggestion to pitch into another key on purpose.
- Samples and one-shots (no key, plus a sampler folder, a name like SNARE9 or CLAP, or a length under 30 seconds) are
  recognised and hidden behind a visible count with a pill to show them. A record with no key and no BPM, as in every
  Discogs collection and most M3U playlists, is not a sample.
- On a screen lower than 900px, such as a laptop at 1366x768, all five piles fit without a scroll, hints open
  included: every pile fans downward there, and the board above the table packs tighter.
- On a phone: the middle on top and scrolled into view when you tap a track, one pile at a time, a pill row or a swipe
  to change kind, a tap on the header to fan a pile open and another to close it, and the sliders under a Settings
  button. A tap never fans a pile on its own, so it always lands on the card you tapped.
- Three hints for the first ten seconds, each dismissed by doing the thing it describes, worded for a mouse or for a
  finger, and a "?" that brings all three back.
- `prefers-reduced-motion`: every transition and animation on the page is off, and everything still works.

### Fixes in the same release

- A light and dark toggle on the tab bar (`html[data-theme]`), following the system until you pick, then remembered.
- 44px touch targets on a phone, in both directions, for every control on every tab: tabs, selects, inputs, pills,
  list rows, the text buttons such as "Hide" and "Clear my data", and the expandable lists in the report. At that size
  a pill's radius is half its height, so the round end stays a true semicircle.
- The key column in the Report and Records tables took `display: inline-flex` from the shared `.key` class and broke
  the table rows; that class is now scoped to the key label itself.
- `text-wrap: pretty` on paragraphs, list items and subheadings, and no width that could break a short line.
- The "Playlist or tag" filter only matched anything on a Discogs import; it is now shown only when the library
  actually carries tags.
- The fans of the bottom row stay on the table instead of running over the footer, and the "rel" mark stays inside
  its circle on the Relative pill.
- The key wheel is interactive in the same language as the Dig board: hovering a key lights it and fills the list
  beside it, clicking keeps that list. The arcs between keys are gone: they ran straight over the labels.
- The repository holds only the product: the old `legacy/` prototype is removed, and `docs/screenshots` holds just the
  six images the README uses, regenerated for this release.

## Before 0.9.0

### The look

- The whole app restyled: black, white and one signal green for "this fits"; no cards or per-key
  tints, hierarchy carried by line, size and weight; the current track at the one focal size,
  everything else small.
- Archivo (text) and Geist Mono (BPM, key, energy, rank, every other number, with tabular figures)
  as self-hosted woff2 files under `public/fonts`, both SIL Open Font License, fetched from Google
  Fonts' and Vercel's own serving infrastructure.
- A key glyph next to every key label (a ring, a tick at the key's position, a filled centre dot for
  a minor key): colour is never the only way to tell two keys apart.
- The key wheel no longer fills most of its ring in accent green just because a key holds tracks:
  library-wide weight is neutral grey, green is reserved for the selected track's own key and its
  safe connections.
- Pill buttons and chips follow one formula throughout (icon concentric with the round end, gap and
  edge measured from the type size); the one solid call to action in a suggestion list is a square
  ink block, never a pill.
- A 448 to 480px side column next to the suggestion list, the key wheel's track list and the set
  builder's bridge, health check and export tools, full width otherwise (no more a 960px cap on
  `main`).
- The energy curve in the set builder gained a 1-to-10 axis with labels and a caption, instead of an
  unlabelled line.
- Two rounds of polish, each measured on screen at 1920, 1366 and 390px in both themes: a shared CSS
  class collision that broke the set builder's health check list onto one word per line; the next
  track panel's own filters sat below up to 100 suggestions on a phone instead of above them; the
  page quietly scrolled its own header off screen on open; the tab bar wrapped the key-notation and
  pitch-range pickers onto new lines instead of scrolling sideways; the Records table truncates a
  long title with an ellipsis instead of clipping it with no sign more is there.
- Contrast measured against the actual colour tokens in both themes and fixed where it fell short of
  WCAG AA: a tertiary text colour used for table headers, inactive tabs and axis labels, and the
  light-theme accent green used as text, both raised slightly; input, select and the drop-zone
  border strengthened from a decorative hairline to the full ink tone, so a control's own edge is
  visible at the 3:1 non-text floor.
- `docs/screenshots` and the README images replaced with the new look.

### Tempo rule, bridge search and printing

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

### Printing, bridge search and vinyl entry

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

### Stable track ids, a faster bridge and safer exports

- Every track gets a stable id, so a saved set no longer points at a different track after another import; the set
  view names the tracks it cannot find, and discarding work asks first.
- The bridge search steers towards the end key through a 24-key graph instead of flooding its beam with same-key
  steps, respects the BPM tolerance on the final hop, and went from 5.2 seconds to well under 300 ms at 10,000
  tracks.
- Health check: a missing key is reported calmly instead of as a clash, and a single clash is reported too.
- Export and print: an explicit artist line in M3U8 and no stray newlines in labels, a path column and a guard for
  formula-like cells in CSV, a Windows path that round trips in rekordbox XML, and hidden content that no longer
  leaves a blank trailing page.

### Vinyl and release preparation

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
  error: a missing key on vinyl was already calm ("key unknown") in the set builder.
- README rewritten with what is actually built and current screenshots; this changelog; a disabled GitHub Pages
  workflow, ready to be turned on.

### Sets

- Set builder: add tracks, reorder by mouse or keyboard, see the fit and reason for each transition and an energy
  curve over the set.
- Bridge from A to B: a beam search over the compatibility graph for a smooth route of a chosen length between two
  tracks, with alternatives.
- Set health check: two clashing transitions in a row, a tempo jump beyond the pitch range, a sharp energy dip, the
  same artist twice in a row, and duplicate tracks.
- Export to rekordbox XML, M3U8, CSV, and a printable set list.

### Library, next track and the key wheel

- A virtualised library view with instant search and filters (BPM, key, energy, genre, rating, playlist, flags),
  built to stay smooth at 10,000 tracks.
- Next track panel: ranked suggestions with the reason for each, and "safe only", "energy up" and "energy down"
  filters.
- The key wheel, redesigned without the cable mess: one arc per key-to-key relation at library level, the best few
  connections for a selected track, and a zoom into a key segment for the individual tracks.

### The foundation

- Project setup: Vite, Preact, TypeScript strict, Vitest, Playwright, ESLint and CI.
- Smart import by content, not file name: rekordbox XML, Traktor NML, VirtualDJ database XML, CSV (with guessed
  column mapping), Discogs collection CSV, M3U and M3U8.
- Key normalisation across number + letter, Open Key and musical notations, with a table test of at least 60 inputs.
- Import report: totals, tracks without key or BPM, likely half or double BPM, duplicates, unreadable rows.
- Matcher with a reason and a score per relation, BPM tolerance including half and double time, and energy delta.
- Pitch tip: the key a track lands in at a pitch change without key lock, and when that fits.
- A seeded, fully fictional demo library of about 300 tracks.
