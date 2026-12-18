# The Last Frequency: pitch deck

A web pitch deck for a ~5-minute pitch plus a live demo. Plain HTML/CSS/JS with no framework and no internet needed.

## Open it
- **Any laptop:** unzip `pitch-deck.zip` and double-click `index.html` (Chrome or Edge).
- **GitHub Pages:** serve the `pitch/` folder; `index.html` is the entry.
- `index.html#5` opens slide 5.

## Keys
| Key | Action |
| --- | --- |
| → ↓ Space Enter PageDown, click | next slide |
| ← ↑ Backspace PageUp, click on the left edge | previous slide |
| Home / End | first / last slide |
| F | fullscreen on/off |
| N | speaker notes on/off |

Videos play muted and loop only while their slide is visible.

## Files
- `clips/NN-*.mp4` + `.jpg`: 14 gameplay clips (10–12: cold open, hiding in a locker, a grab QTE, from the mentor round; 13–14: Ending A and Ending B, cut from the cutscene recordings; 07 boss re-recorded with the amber crystals) (1280x720 H.264, ≤3 MB each) and their posters. Re-record them with
  `npm run build && node scripts/capture.mjs` (`ONLY=2,4` for some clips). The script uses the game's debug-only `?capture` mode.
- `qr-itch.svg`, `qr-github.svg`: made locally by `node scripts/pitch-qr.mjs`.
- `fonts/`: Rajdhani (SIL OFL), copied from `@fontsource/rajdhani`.
- Check: `node scripts/pitch-shots.mjs [--prefix=deck]` screenshots every slide to `reports/16P-slide-*.png` (or `reports/deck-*.png`) and checks the videos, text overlap, text size, F and N.
