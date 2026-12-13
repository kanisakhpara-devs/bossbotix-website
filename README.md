# BossBotix website

Team website for BossBotix, FTC #33829. Plain HTML, CSS and JavaScript with no build step, hosted on Cloudflare Pages at bossbotix.org.

## What's in this folder

| Path | What it is |
|---|---|
| `index.html` | Home page with the scroll-driven exploded robot |
| `robot.html` | 3D robot viewer (drag to spin, slider to explode, buttons to isolate a part) |
| `team.html`, `season.html`, `outreach.html`, `news.html`, `sponsors.html`, `contact.html` | The other pages |
| `404.html` | Shown for any address that doesn't exist |
| `assets/css/style.css` | All styling. The palette is at the top under `:root`: field-tile grey, plate steel, number-plate blue, tape yellow |
| `assets/js/site.js` | Smooth scroll, reveals, kinetic headlines, cursor, boot intro, page transitions, sound, live FTCScout stats |
| `assets/js/robot3d.js` | The 3D robot: parts list and descriptions, `COLOURS` (one per part type), alliance plate colours, explode directions |
| `assets/js/home.js` | The home page film: the `KEYS` shot list (where the camera is at each point of the scroll) |
| `assets/js/viewer.js` | Robot page viewer controls |
| `assets/vendor/` | three.js, GSAP, ScrollTrigger and Lenis, stored locally so the site never depends on a CDN |
| `assets/fonts/` | Barlow (body), Barlow Condensed (headlines), Permanent Marker (tape labels only) |
| `assets/img/` | Logos and the school crest |
| `assets/models/` | The robot from Onshape: `apotheosis.glb` for computers, `apotheosis-phone.glb` for phones |
| `tools/process-model.mjs` | Turns a new Onshape export into those two files |
| `_headers` | Cache and security headers for Cloudflare |

## Running it on your computer

The pages use JavaScript modules, so double-clicking `index.html` will not work. Start a small local server from this folder instead:

```
python -m http.server 8000
```

Then open http://localhost:8000. Any other static server works too (`npx serve` for example).

## Editing

Text lives directly in each HTML file. Search for the sentence you want to change and edit it.

- **News post:** in `news.html`, copy the whole `<article class="post">` block, paste it above the existing one, and change the date and text.
- **Team photo:** put the photo in `assets/img/team/` and in `team.html` replace the tape label inside `<div class="photo">...</div>` with `<img src="assets/img/team/kanishq.jpg" alt="Kanishq Sakhpara">`. Use portrait photos, same wall and lighting for everyone.
- **Roles:** in `team.html`, the line under each name.
- **Robot parts text:** the `PARTS` list at the top of `assets/js/robot3d.js`. It feeds both the home page callouts and the robot page buttons.
- **Season results:** `season.html`, and the four numbers in the stats strip on `index.html`.
- **Sponsor tiers:** `sponsors.html`. When you get sponsors, add a logo row there and on the home page.

Anything with `data-split` gets the letter-by-letter headline animation (keep it to page titles). Anything with `data-count="238"` counts up to that number. Add `data-cursor="Word"` to a link to show that word on tape next to the cursor. For a handwritten tape label, use `<span class="tape">text</span>`; use them sparingly or they stop meaning anything.

## Live stats

The home page OPR and world rank come from the FTCScout API (`api.ftcscout.org`) when the page loads, cached in the visitor's browser for 6 hours. If FTCScout is down, the numbers already written in `index.html` stay on screen. The team number is set near the bottom of `assets/js/site.js` (`const TEAM = 33829`). Until BossBotix plays its first 2026–27 event, it shows the 2025–26 numbers and the browser console logs one harmless 404 from the 2026 lookup.

## Updating the model files

After replacing `apotheosis.glb` or `apotheosis-phone.glb`, raise `MODEL_VERSION` near the top of `assets/js/robot3d.js` by one. Otherwise some visitors keep seeing the old model.

## Things that are on purpose

- **Boot intro** plays once per browser session. Click it to skip.
- **Sound** is off by default. Visitors turn it on with the button in the header, and the choice is remembered.
- **Custom cursor** is a CAD-style crosshair, only on computers with a mouse, never on phones.
- **Reduced motion:** visitors who turn on reduced motion in their system settings get no smooth scroll, no explode animation and no transitions.
- **Page transitions** use the browser's own view transitions in Chrome, Edge and Safari 18.2+, and a blue wipe everywhere else.

## The home page film

Scrolling the home page plays a sequence: a studio backdrop rolls down, the camera pushes in on the Limelight with a wide lens and swings around it, then cranes over the flywheel, looks down on the turret, tracks a Swyft module as it slides out, and stops at the intake. Then it pulls back, the robot comes apart with tape labels, goes back together, and the backdrop rolls up again.

Every shot is one line in the `KEYS` list in `assets/js/home.js`: `p` is how far down the scroll (0 to 1), `at` is the part the camera is near, `cam` and `look` are offsets from that part (x = right side, y = up, z = towards the intake), `fov` is the lens (higher = wider, more fisheye), and `card` is which part's text appears.

While the model downloads, a tape label shows "Loading Apotheosis" with a percentage.

## The 3D robot

The robot is the real Apotheosis assembly ("Iteration 3 Copy 1" in the Bot_CAD (3&4) Onshape document). Computers load `apotheosis.glb` (10 MB, every part including fasteners). Phones load `apotheosis-phone.glb` (4 MB, fasteners removed and fewer triangles). The size is 15 × 12 in. Colours were chosen part by part and live in `COLOURS` in `robot3d.js`. The robot page has a red / blue alliance switch for the number plates. The computer copy had a very light cleanup pass that only removes triangles changing the surface by under about 0.1 mm, because the untouched export was too big for Cloudflare's 25 MiB file limit.

Parts are grouped automatically into drive, chassis, turret, shooter, vision, intake, hubs and battery, using part names and positions. To update the model after a CAD change, see `assets/models/README.md`.

## One-time setup

### 1. Create the GitHub repository (you do this)

1. Turn this folder into a git repository. In a terminal opened in this folder:
   ```
   git init -b main
   git add -A
   git commit -m "New BossBotix site: exploded-view design for Cloudflare Pages"
   ```
2. On github.com, create an empty repository called `bossbotix-website` under the team account (bossbotix@dbis.in). Don't add a README or licence.
3. Connect and push:
   ```
   git remote add origin https://github.com/<account>/bossbotix-website.git
   git push -u origin main
   ```

### 2. Connect Cloudflare Pages

1. Sign up at dash.cloudflare.com with the team email.
2. Go to Workers and Pages, Create, Pages, Connect to Git, and choose `bossbotix-website`.
3. Framework preset: **None**. Build command: leave empty. Build output directory: `/`.
4. Save and deploy. The site goes live at `bossbotix-website.pages.dev`. Every push to `main` redeploys it, up to 500 times a month on the free plan.

### 3. Move bossbotix.org to Cloudflare

1. In Cloudflare, click Add a domain, enter `bossbotix.org`, and pick the **Free** plan.
2. Cloudflare shows two nameservers. In GoDaddy, open the domain, go to DNS, Nameservers, Change nameservers, choose "I'll use my own nameservers", and paste the two Cloudflare nameservers.
3. Wait until Cloudflare says the domain is active (minutes to a few hours).
4. In your Pages project, go to Custom domains and add both `bossbotix.org` and `www.bossbotix.org`. Cloudflare creates the DNS records and HTTPS certificate for you.

### 4. Free team email address

In Cloudflare, open bossbotix.org, then Email, Email Routing. Create `team@bossbotix.org` (or `sponsors@`) and forward it to bossbotix@dbis.in.

### 5. Protect the domain

In GoDaddy: turn on auto-renew, keep the domain locked, and turn on two-step verification for the account. Make sure bossbotix@dbis.in is on the account so the domain doesn't depend on one person.

### 6. Shut down the old Netlify site

Once bossbotix.org loads the new site, delete or pause the old site on Netlify so two versions aren't live.
