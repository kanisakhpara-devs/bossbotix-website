# featuretest

Experimental features built overnight (13 to 14 Dec 2026). Nothing in here is linked from the live site. Open `featuretest/index.html` (or bossbotix.org/featuretest/ once pushed) for the gallery.

| Folder | What it is | Uses |
|---|---|---|
| `photo-booth/` | Pose the robot and download a PNG up to 4K, path traced on strong graphics cards | the site's `robot3d.js` (`setRenderSize`, `takePhoto`) |
| `drive/` | Driving and shooting game on a DECODE-style field | the phone model, `paint()` from `robot3d.js` |
| `views/` | Blueprint, X-ray and clay views of the robot | `robot3d.js` with `pathTrace: false` |
| `timeline/` | Season timeline from FTCScout | FTCScout API only |
| `ar/` | Place the robot at real size with a phone camera | Google model-viewer 4.4 (Apache 2.0, in this folder), `apotheosis-ar.glb` (colours baked in, Draco), Draco decoder |
| `sponsor-builder/` | Pick perks, see the tier, send an email | nothing else |
| `event-banner/` | Self-updating "competing now / next event" strip | `banner.js`, FTCScout API |
| `easter-egg/` | ↑↑↓↓←→←→BA victory spin and confetti | `konami.js` |
| `ft.css` | Shared look for these pages | the site's `style.css` |
| `IDEAS.md` | The full brainstorm, built and not built | |

## Moving one onto the real site

- **Banner and secret code:** add their `<script type="module">` line to the pages (the generator's shared head), or move the `.js` file into `assets/js/`.
- **Photo booth, drive, views, AR, sponsor builder:** link the page from the nav or the relevant page, or move its folder to the site root.
- **Timeline:** could replace the hand-written Season page.

## AR model

`ar/apotheosis-ar.glb` is the phone model with the real part colours baked in, so phone AR viewers (which can't run the site's code) show the right colours. If the robot model changes, rebuild it with `node tools/bake-ar.mjs assets/models/apotheosis-phone.glb featuretest/ar/apotheosis-ar.glb` (same setup as `process-model.mjs`, plus `draco3dgltf`).
