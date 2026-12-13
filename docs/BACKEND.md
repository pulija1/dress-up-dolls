# Do we need a server? No.

**Decision:** Dress-Up Dolls has no server, no database and no accounts. It is a set of plain files
served by GitHub Pages, and everything runs in the browser on your child's device.

## What is saved, and where

Only three things, all kept in the browser's own storage (`localStorage`) on that one device:

| What | Key |
|---|---|
| The outfit on the doll right now (so it is still on after a reload) | `dressup.v1.current` |
| Up to 8 saved looks (the oldest drops off when a 9th is saved) | `dressup.v1.looks` |
| Sound on/off | kept by the sound code (`public/js/fx.js`), also in `localStorage` |

A saved look is just a list of item names, like `{ dresses: "dress-ice-queen", hats: "hat-sun" }`,
plus the time it was saved. Nothing else.

## Why no server is the right choice for a 5-year-old

- **Privacy:** nothing about your child is collected or sent anywhere. No names, no photos,
  no sign-in, no analytics, no ads, and the game makes no network calls at all.
  That keeps it simple with children's-privacy rules such as COPPA: there is no personal data to protect.
- **Works offline:** once the page has loaded, it keeps working with no internet (car, plane).
- **Free and low-maintenance:** GitHub Pages hosts static files for free; there is nothing to
  keep running, patch or pay for.
- **Nothing to break:** if the browser blocks storage (private browsing, a full disk, an embedded
  frame), the game quietly keeps the looks in memory for that visit instead of showing an error.
  They are then simply gone after the page is closed.

The trade-off: saved looks live on one device and one browser. Clearing browser data erases them.

## If you later want looks shared between devices

For example, a look made on the iPad also showing on a parent's phone. That would need a small
cloud store, like the Firebase setup in the family meal planner (Pottapuja):

- Add Firebase (Google sign-in by a **parent**, never the child) and a Firestore collection of looks,
  with security rules so only that family can read and write them.
- `public/js/storage.js` would keep the same functions (`saveLook`, `listLooks`, ...) and also
  sync with Firestore, so the rest of the game would not change.
- It would add a sign-in step, a privacy notice, and network use, so it is deliberately not built.
