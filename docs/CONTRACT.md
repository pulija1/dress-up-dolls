# Dress-Up Dolls: build contract

A toddler-friendly (age 5) dress-up game. Plain HTML, CSS and ES modules in `public/`, no build step,
no downloads, works offline, published from `public/` to GitHub Pages. Same style as the
family meal planner (pulija1/Pottapuja).

## Who owns which file (edit only your own; ask the lead for anything else)

| File | Owner | What it holds |
|---|---|---|
| `public/index.html`, `public/style.css`, `public/js/main.js` | FE-1 (layout) | Page layout, stage, category bar, item tray, boot code that wires the modules together |
| `public/js/drag.js` | FE-2 (interaction) | Drag and drop with pointer events (mouse + touch), tap-to-wear, drag-off-to-remove |
| `public/js/fx.js` | FE-3 (delight) | Sparkles, sounds (Web Audio, synthesized), wiggle/celebrate animations, mute |
| `public/js/catalog.js` | ART (images) | The doll SVG and every item's SVG art, category icons |
| `public/js/outfit.js`, `public/js/storage.js`, `docs/BACKEND.md` | BACKEND | Outfit state + rules; saving to localStorage; the decision on whether a server is needed |
| `tests/**` | TEST-5 and TEST-15 | Unit tests (node:test) and browser tests (Playwright) |

## No trademarks

Never write Barbie, Elsa, Anna, Disney, Frozen, Ariel, Belle, Moana, Rapunzel, Cinderella, Aurora,
Jasmine, Mattel or any other brand/character name anywhere in the repo (code, comments, names, tests, docs).
Our doll is an original character. Outfits use *colour palettes reminiscent of* fairy-tale princesses,
with generic names: "Ice Queen Gown", "Snow Sister Dress", "Sea Princess", "Golden Ballroom", etc.

## Coordinate system

Everything on the doll is drawn in ONE SVG coordinate space: `viewBox="0 0 300 600"`.
Anchors (ART must keep these so items line up):

| Body part | Where |
|---|---|
| Head | circle centre (150, 92), radius ~46; hair around it |
| Eyes | y ≈ 95, x ≈ 133 and 167 (sunglasses sit here, ~90 wide) |
| Top of head | y ≈ 40 (hats sit here; crowns ~y 30–55) |
| Neck | x 140–160, y 136–162 (necklaces hang from y ≈ 165, pendant ~y 200) |
| Shoulders | y ≈ 172, x 100–200 |
| Waist | y ≈ 285, x 122–178 |
| Dress hem | from y ≈ 380 (short) to y ≈ 470 (long gown) |
| Hands | ≈ (88, 330) and (212, 330) (bags hang from the right hand) |
| Feet | ≈ (125, 560) and (175, 560), soles at y ≈ 578 (shoes cover y 540–582) |

High-level body only: simple, friendly, cartoon, fully covered by a plain light-pink
"slip" (base clothing) so the doll is never bare. Big eyes, small smile, rosy cheeks.

## Data shapes (`public/js/catalog.js`)

```js
export const DOLL = { viewBox: "0 0 300 600", back: "<svg fragment: hair behind body>", body: "<svg fragment: body, base slip, face, front hair>" };

export const CATEGORIES = [ // order = order of buttons in the bar
  { id: "dresses",   label: "Dresses",    icon: "<svg fragment in 0 0 100 100>", color: "#ff5fa2" },
  { id: "hats",      label: "Hats",       icon: "...", color: "..." },
  { id: "glasses",   label: "Sunglasses", icon: "...", color: "..." },
  { id: "necklaces", label: "Necklaces",  icon: "...", color: "..." },
  { id: "shoes",     label: "Shoes",      icon: "...", color: "..." },
  { id: "bags",      label: "Bags",       icon: "...", color: "..." },
];

export const ITEMS = [
  { id: "dress-ice-queen", category: "dresses", name: "Ice Queen Gown",
    svg: "<svg fragment drawn in the doll's 0 0 300 600 space>",
    thumb: [x, y, w, h] },   // viewBox crop used for the tray thumbnail (square-ish)
  ...
];
export const LAYER_ORDER = ["shoes", "dresses", "necklaces", "bags", "glasses", "hats"]; // back to front
```

At least: 12 dresses, 6 hats, 6 sunglasses, 6 necklaces, 6 shoes, 5 bags.
Ids are kebab-case, unique, prefixed with their category's singular (`dress-`, `hat-`, `glasses-`, `necklace-`, `shoes-`, `bag-`).

## Outfit state (`public/js/outfit.js`)

```js
export function createOutfit(items = ITEMS) // returns:
{
  wear(itemId) -> boolean,       // puts item on; replaces the one in the same category
  remove(category) -> boolean,
  toggle(itemId),                // wear, or remove if already worn
  clear(),
  worn() -> { [category]: itemId },   // plain object copy
  isWorn(itemId) -> boolean,
  load({ [category]: itemId }),   // ignores unknown ids/categories
  onChange(fn) -> unsubscribe,    // fn(worn, change) where change = {type:"wear"|"remove"|"clear"|"load", category, itemId}
}
```
Pure JS, no DOM: unit-testable in node.

## Storage (`public/js/storage.js`)

```js
export function createStorage(backend = globalThis.localStorage) // returns:
{ saveCurrent(worn), loadCurrent() -> worn|null,
  listLooks() -> [{id, worn, savedAt}], saveLook(worn) -> look, deleteLook(id) }
```
Never throws (storage blocked/full/private mode → in-memory fallback). Key prefix `dressup.v1.`. Max 8 saved looks.

## DOM contract (`index.html`, built by FE-1; used by FE-2, FE-3 and the testers)

- `#stage` — wraps `<svg id="doll" viewBox="0 0 300 600">` containing, in order:
  `<g id="doll-back">`, `<g id="doll-body">`, then one `<g class="slot" data-slot="<category>">` per LAYER_ORDER entry.
  A worn item is rendered as `<g class="worn-item" data-item-id="...">` inside its slot.
- `#categories` — one `<button class="cat-btn" data-category="<id>" aria-pressed="true|false" aria-label="<label>">` per category.
- `#tray` — shows ONLY the selected category's items: `<button class="item" data-item-id="..." data-category="..." aria-label="<name>">` with a thumbnail `<svg>`. Worn items get `class="item is-worn"`.
- Action buttons (big icons): `#btn-surprise` (random outfit), `#btn-reset` (take everything off), `#btn-save` (save look), `#btn-looks` (open saved looks), `#btn-sound` (mute toggle, `aria-pressed`).
- `#looks-panel` dialog (hidden by default) listing saved looks as mini dolls, tap to put on, ✕ to delete.

Events: `main.js` creates `outfit`, `storage`, then calls
`initDrag({ stage, tray, outfit, items })` from drag.js and `initFx({ stage, outfit })` from fx.js.
fx.js also exports `sparkleAt(x, y)`, `playSound(name)` with names `pick`, `drop`, `remove`, `pop`, `tada`, `click`, and `setMuted(bool)`, `isMuted()`.
drag.js dispatches `CustomEvent`s on `document`: `dressup:pick` (detail {itemId}), `dressup:drop` (detail {itemId, onDoll, x, y}), `dressup:dragout` (detail {category}).

## Toddler rules (everyone)

- No reading required: every control is a big picture (labels only for screen readers / tooltips).
- Touch targets ≥ 64 px, works on a phone and an iPad in portrait and landscape, and on desktop with a mouse.
- Tapping an item also puts it on (dragging is hard for small hands); tapping a worn item on the doll or dragging it off takes it off.
- No failure states, no timers, no scores, no ads, no links out, no text input, nothing scary or loud.
- Drag never scrolls or zooms the page; no long-press menus or text selection.
- Honors `prefers-reduced-motion`. Light, candy colours.

---

# Part 2: Pulijala Games (round 2)

The repo is now a small games collection. GitHub Pages serves `public/`:

```
public/index.html          hub: "Pulijala Games" splash + game picker      (HUB)
public/hub.css, hub.js                                                     (HUB)
public/shared/brand.css    shared look: tokens, fonts, .home-btn            (HUB)
public/shared/brand.js     export LOGO_SVG (string), HOME_ICON_SVG          (HUB)
public/dress-up/...        game 1, everything from Part 1 moved here (paths inside unchanged)
public/color-me/index.html, style.css, js/app.js                           (COLOR-APP)
public/color-me/js/pages.js                                                (COLOR-ART)
```

Banned names now also include Bluey and Bingo (and anything Disney, Mattel, BBC/Ludo). No drawing may look like
any known character, whatever its name or colours. Everything is original.

## Hub (`public/index.html`)
- Opens with a short (≤ 2.5 s, skippable by any tap) animated splash of the **Pulijala Games** logo, then the picker.
  Logo: an original wordmark "Pulijala Games" with a playful mark (e.g. a smiling star/heart/game-pad mascot), candy colours.
- Picker: big round "bubble" buttons in order: **1. Dress-Up** (`<button class="game" data-game="dress-up">`) and
  **2. Color Me** (`data-game="color-me"`). Each circle shows a picture (inline SVG). A tap goes to `dress-up/` or `color-me/`.
  Name under each circle for grown-ups. No reading needed.
- The splash is shown once per browser session (sessionStorage `pulijala.splashSeen`, try/catch); returning from a game skips it.

## Getting home from a game
Each game has `<button id="btn-home" class="home-btn" aria-label="Home">` (house icon, HOME_ICON_SVG) top-left that does
`location.href = '../'`. Use a button, not `<a href>`. Each game links `../shared/brand.css` (or `../../shared` from js).

## Dress-Up round 2
- `catalog.js` (DRESS-ART): 5 more items in every category (19 dresses, 12 hats, 11 sunglasses, 11 necklaces, 12 shoes,
  10 bags). Same rules and anchors as Part 1. `DOLL` stays exported (the first friend).
- `characters.js` (FRIENDS-ART, new):
  ```js
  export const CHARACTERS = [ { id: "rosie", name: "Rosie", back, body, swatch: "#f6d2b8", hair: "#f2c14e" }, ...3 total ];
  export const DEFAULT_CHARACTER = "rosie";
  ```
  The first entry re-uses `DOLL` from catalog.js. Two new ORIGINAL friends with EXACTLY the same body outline and
  anchors (every outfit fits all three), different skin tones, hair styles and colours, eye colours. Hair must leave
  the hat zone (above y≈40) and the eye zone clear in the same way as the first doll.
- UI (DRESS-UI): `main.js`, `index.html`, `style.css`, and now also `storage.js` if needed. A "pick your friend" control
  (`#friends`, buttons `.friend-btn[data-character]` showing each face) swaps `#doll-back`/`#doll-body`; the outfit stays on.
  Selected friend saved in localStorage `dressup.v1.character`. Plus a home button and an overall UI upgrade.

## Color Me (game 2)
- `pages.js` (COLOR-ART):
  ```js
  export const PAGES = [ { id: "page-castle", name: "Ice Castle", viewBox: "0 0 600 600",
      regions: "<svg fragment: closed shapes, each <path|circle|ellipse|rect|polygon class=\"region\" data-region=\"<id>\" fill=\"#fff\"/>>",
      lines:   "<svg fragment: the black outlines, drawn ON TOP, no fills>",
      sample:  { "<region id>": "#hex", ... } },   // a nice finished colouring, for the gallery thumbnail
    ... 15 pages ];
  ```
  Region ids unique within a page. Regions tile the drawing (including a background region `bg`) so every tap
  inside the picture hits exactly one region. Lines: dark (#3b2a4a-ish), 4–6 units, round caps/joins.
- `app.js` (COLOR-APP): gallery of pages → colouring screen. Tap a region to fill it with the selected colour
  (`data-region` → `fill`). Palette of 16–20 big crayon colours + special fills (rainbow gradient, glitter pattern,
  stripes/dots). Undo, clear, "all done!" celebration, progress saved per page in localStorage `colorme.v1.<pageId>`.
  Sounds/sparkles: `import { playSound, sparkleAt, setMuted, isMuted } from '../../dress-up/js/fx.js'`.
