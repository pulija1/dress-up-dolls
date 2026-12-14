# Part 3: Story Time (game 3)

The three games now form one journey: **1 Dress-Up** (dress your doll) → **2 Color Me** (colour a picture) →
**3 Story Time** (watch an animated bedtime story of *your* coloured picture, starring *your* dressed doll).
Read docs/CONTRACT.md (Parts 1 and 2) first: toddler rules, no trademark names or lookalikes, no `<a href>`, ≥ 64px
buttons, no build step, works offline, inline SVG / canvas only, nothing downloaded.

## 15 stories, same words, your characters
One story per Color Me page (same order as `PAGES` in `public/color-me/js/pages.js`). The words of each story stay the same;
the **characters change with the child**: the picture uses the child's own colours from Color Me (`colorme.v1.<pageId>`,
falling back to the page's `sample` colours for anything left white), and the child's Dress-Up friend
(`dressup.v1.character`, Rosie/Maya/Zoe) wearing the child's current outfit (`dressup.v1.current`) is the story's guide.
Text uses `{friend}` for her name. Gentle, calm, cosy bedtime tone; ends with everyone falling asleep. 60–90 s each.
Nothing scary, no peril, no villains.

## Files and owners

| File | Owner | What |
|---|---|---|
| `public/story/index.html`, `style.css`, `js/player.js` | STORY-ENGINE | Story shelf, player, canvas renderer, camera, captions, narration, recording, "My Movies" |
| `public/story/js/stories.js` | STORY-WRITER | The 15 scripts (data only) |
| `public/story/js/scenery.js` | STORY-FX | Animated skies and effects drawn on canvas |
| `public/story/js/lullaby.js` | STORY-AUDIO | Synthesized lullaby music + soft chimes, recordable |
| `public/color-me/js/fills.js` | COLOR-APP | `export const SPECIAL_DEFS` (the `<defs>` for `url(#cm-…)` fills) so Story can render special fills |
| `public/index.html`, `hub.css`, `hub.js`, `shared/brand.js` | HUB | third bubble: **3 Story Time** (`data-game="story"`, href `story/`) |

## stories.js (data only, no DOM)
```js
export const STORIES = [
  { id: 'story-ice-castle', pageId: 'page-ice-castle', title: 'The Sleepy Ice Castle',
    sky: 'snowy-night',          // one of SKIES below
    music: 'music-box',          // one of MUSIC below
    beats: [                     // 6–9 beats; the last one is always the goodnight
      { text: '…{friend}…', secs: 9,                 // narration; secs 6–12
        camera: { x: 300, y: 300, zoom: 1 },         // look-at point in the page's 600×600 units; zoom 1–2.2; eased from the previous beat
        picture: 'breathe',                          // whole-picture motion: breathe | sway | bob | float | rock | none
        actors: [ { regions: ['tower-l', 'roof-l'], move: 'bob', pivot: [180, 300], amount: 1 } ],  // optional
        doll: { at: 'left', move: 'walk-in' },       // optional; at: left | right | center | hidden; move below
        effects: ['stars', 'snow'] },                // 0–4 names from EFFECTS
      …
      { text: 'Goodnight, … Sweet dreams.', secs: 10, camera: {x:300,y:300,zoom:1}, picture: 'breathe',
        doll: { at: 'left', move: 'sleep' }, effects: ['stars', 'zzz', 'dim'] } ] },
  … 15 total ];
```
Region ids in `actors` must exist on that page (`data-region` in pages.js). Actor parts are redrawn on top of the picture
and moved by a small amount, so keep motions small and pivots sensible (a wheel spins about its centre; an arm waves about the shoulder).

Vocabulary (the engine implements exactly these; writers use only these):
- SKIES: `night`, `starry-night`, `snowy-night`, `dusk`, `underwater-night`, `dreamy` (pastel night with northern lights)
- MUSIC: `music-box`, `harp`, `celesta`
- picture: `breathe`, `sway`, `bob`, `float`, `rock`, `none`
- actor move: `bob`, `sway`, `wave`, `spin`, `wag`, `flap`, `twinkle`, `pulse`, `float`, `nod`
- doll move: `walk-in`, `walk-out`, `wave`, `dance`, `twirl`, `sit`, `yawn`, `sleep`, `idle`
- EFFECTS: `stars`, `twinkle`, `shooting-star`, `moon`, `moon-rise`, `clouds`, `fireflies`, `snow`, `bubbles`, `sparkles`,
  `sparkle-burst`, `hearts`, `petals`, `northern-lights`, `rainbow-glow`, `lanterns`, `zzz`, `dim`

## scenery.js (canvas 2D, no DOM besides the passed context)
```js
export const SKIES = { night, 'starry-night', … };          // drawSky(ctx, w, h, t, cam) per name
export function createEffect(name, { w, h, seed }) -> { update(dt), draw(ctx, t, cam), done? }   // for every EFFECTS name
export const EFFECT_NAMES = [...]; export const SKY_NAMES = [...];
```
`cam` = `{ x, y, zoom, parallax }` so far layers move less than near ones. Deterministic with `seed` (recordings look the
same every time). Beautiful: soft gradients, glows (shadowBlur / radial gradients), parallax, depth, gentle easing.
Must stay smooth at 60 fps on an iPad (keep particle counts modest; cache static layers to offscreen canvases).

## lullaby.js
```js
export function createLullaby(audioCtx, destination, { style = 'music-box', seed } = {}) -> { start(), stop(), fadeOut(secs) }
export function chime(audioCtx, destination, kind = 'twinkle')   // 'twinkle' | 'page' | 'sleep'
export const MUSIC_NAMES = ['music-box', 'harp', 'celesta'];
```
Soft, slow (60–72 bpm), pentatonic/major lullaby loops synthesized with oscillators + envelopes + a little reverb (convolver
from generated noise). Quiet. `destination` may be the speakers or a MediaStreamAudioDestinationNode (for recording).

## The player (STORY-ENGINE)
- Shelf: 15 story cards (picture thumbnail in the child's colours + a moon badge), plus "My Movies" (saved videos).
  A tap on a card plays. Big buttons: home (`#btn-home` → `../`), back, play/pause, sound (shared mute `dressup.v1.muted`),
  read-aloud on/off, record ("make a movie").
- Player: full-screen 16:9 canvas (letterboxed), devicePixelRatio aware. Layers back-to-front: sky (parallax), far effects,
  the coloured picture (rendered from pages.js regions + lines + the child's fills, special fills via `fills.js`, as an image),
  actor overlays, the doll (rendered from Dress-Up's catalog.js + characters.js, outfit from storage), near effects, vignette,
  captions. Camera eases between beats (ease-in-out), with subtle drift so the frame is never static.
- Narration: captions (big, readable for grown-ups, word-by-word highlight), and read-aloud with `speechSynthesis`
  (rate ~0.85, soft pitch; on by default, toggle; if unavailable, captions only). Music from lullaby.js.
- "Make a movie": records the canvas (`canvas.captureStream(30)`) + music (MediaStreamAudioDestinationNode) with
  `MediaRecorder` (webm, or mp4 on Safari; ~960×540, ~1.5 Mbps). Saves to IndexedDB `pulijala-story` / `movies`:
  `{ id, storyId, title, createdAt, thumb (PNG data URL), blob, mime, snapshot: { fills, friend, outfit } }`. Keep max 10
  (oldest dropped). "My Movies" lists them; tap → plays the saved video. A grown-up "save to device" button
  downloads it (`URL.createObjectURL` + a temporary `<a download>` created in script, not in the HTML). Never throws if
  IndexedDB/MediaRecorder are missing: the record button just hides.
- Bedtime UX: dim, warm, calm; no flashing; reduced motion → gentle cross-fades instead of camera moves.
