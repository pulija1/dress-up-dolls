# Dress-Up Dolls

A dress-up game made for a 5-year-old. Pick a picture at the side (dresses, hats, sunglasses,
necklaces, shoes, bags), then tap a piece or drag it onto the doll. Tap it on the doll, or drag it
off, to take it off. No reading, no scores, no ads, no links out, works offline.

- **The doll and the clothes** are original drawings (inline SVG in `public/js/catalog.js`): 14 dresses
  in fairy-tale princess colours (an icy blue gown with a snowflake cape, a teal-and-magenta snow sister dress,
  a sea-green mermaid skirt, a golden ballroom gown, and more), 7 hats and crowns, 6 sunglasses,
  6 necklaces, 7 pairs of shoes and 5 bags. Nothing is downloaded.
- **Made for small hands**: every button is a big picture (at least 64 px); a tap puts things on, so
  dragging is optional; drops near the doll still count; swiping the clothes tray scrolls it; the page
  never scrolls or zooms by accident; a press-and-hold still works; no long-press menus.
- **Fun**: sparkles, a happy hop and a soft chime when something goes on, a twirl for a new dress,
  confetti for a full outfit, and a gentle sway when nobody is playing. All sounds are made in the
  browser and are quiet; the speaker button mutes them.
- **Buttons at the top**: magic wand (surprise outfit), hanger (take everything off), camera (save
  the look), photo album (saved looks: tap one to put it on; the ✕ needs two taps to delete), speaker.
- **Saving**: the outfit, up to 8 saved looks and the mute setting stay in the browser. There is no
  server, no account and nothing personal is collected. See [docs/BACKEND.md](docs/BACKEND.md).

## Files

| File | What it does |
|---|---|
| `public/index.html`, `public/style.css`, `public/js/main.js` | Layout, stage, category bar, tray, buttons, saved looks |
| `public/js/drag.js` | Tap and drag (mouse, touch, pen), drag off to remove |
| `public/js/fx.js` | Sparkles, sounds, celebrations, mute |
| `public/js/catalog.js` | The doll and every item's art |
| `public/js/outfit.js`, `public/js/storage.js` | Outfit rules and saving |
| `docs/CONTRACT.md` | How the pieces fit together |

## Run it

```bash
npm start              # http://localhost:3000
npm test               # unit tests (node:test)
npm run test:e2e       # browser tests as a 5-year-old and a 15-year-old (Playwright, Chromium)
```

Every push to `main` publishes `public/` to GitHub Pages (Settings > Pages > Source: "GitHub Actions").
