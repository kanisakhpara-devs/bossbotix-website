# BossBotix website

Team website for BossBotix, FTC #33829. Plain HTML, CSS and JavaScript with no build step, hosted on Cloudflare Workers (static assets) at bossbotix.org. One small Worker script runs only the `/admin` editor's back end.

## What's in this folder

| Path | What it is |
|---|---|
| `index.html` | Home page with the scroll-driven robot film |
| `robot.html` | 3D robot viewer (drag to spin, slider to explode, buttons to isolate a part, graphics level picker) |
| `team.html`, `season.html`, `outreach.html`, `news.html`, `sponsors.html`, `contact.html` | The other pages |
| `404.html` | Shown for any address that doesn't exist |
| `admin/` | The website editor at bossbotix.org/admin (log in page, news writer, page editor) |
| `worker/index.js` | The editor's back end: passwords, who has full access (`OWNERS`), who's online, the change history, saving to GitHub |
| `wrangler.jsonc` | Cloudflare settings: serve the folder, run the worker only for `/admin/api/*` and `/api/city` |
| `.assetsignore` | Files Cloudflare must never serve (worker code, settings, tools, secrets) |
| `assets/css/style.css` | All styling. The palette is at the top under `:root` |
| `assets/js/site.js` | Smooth scroll, reveals, headlines, page transitions, live FTCScout stats |
| `assets/js/robot3d.js` | The 3D robot: parts list, `COLOURS`, alliance plates, explode directions, shadows |
| `assets/js/quality.js` | Picks low / medium / high / ultra graphics for each visitor's device |
| `assets/js/wear.js` | The surface wear shader (brushed aluminium, powder coat, scratches) for high and ultra |
| `assets/js/home.js` | The home page film: the `KEYS` shot list |
| `assets/js/strip.js` | The yellow tape strip across the top of the home page that announces BossingYourBot. To see it again after closing it, delete `bbx-app-strip` from the browser's local storage |
| `assets/js/viewer.js` | Robot page viewer controls |
| `assets/js/reach.js` | The outreach map: pins, dragging, zooming |
| `assets/js/streets.js` | The street layer of that map: colours, roads, names |
| `assets/vendor/` | three.js, GSAP, Lenis and MapLibre, stored locally so the site never depends on a CDN |
| `assets/fonts/` | Barlow, Barlow Condensed, Permanent Marker |
| `assets/img/` | Logos, the school crest, and `uploads/` for photos added through the editor |
| `assets/models/` | The robot from Onshape: `apotheosis.glb` for computers, `apotheosis-phone.glb` for phones and weak devices |
| `tools/process-model.mjs` | Turns a new Onshape export into those two files |
| `featuretest/` | Experiments that are not linked from the site |
| `_headers` | Cache and security headers |

## Running it on your computer

The pages use JavaScript modules, so double-clicking `index.html` will not work. Start a small local server from this folder instead:

```
python -m http.server 8000
```

Then open http://localhost:8000. The editor at `/admin` needs the Worker, so it only works on the real site (or with `npx wrangler dev`, see "Testing the editor locally").

## The website editor (bossbotix.org/admin)

Teammates log in with their own password and land on a dashboard. There are two access levels:

- **Everyone** (Ariv, Shreyansh, Kairav, and anyone added later) sees two widgets to edit, **News** and **Outreach map**, and a download count for **BossingYourBot**. Each shows what's there now (post count and the latest post; pin count by type) and opens instantly, because the dashboard has already loaded the data.
  - **News:** a form with four numbered steps: title, date, optional photo, and the post itself. There's a "See how it will look" preview and a Publish button. Phone photos are shrunk automatically. Text pasted from Word or Google Docs loses its formatting, so posts always match the site. Drafts are saved on that computer as they type. They can also edit or remove existing posts. The server builds the post HTML itself and strips anything that isn't plain formatting, so a news writer cannot change any other part of the site, even by tampering with the page.
  - **Outreach map:** search for a place (city, school or address; the search is OpenStreetMap), pick the right result and a pin drops there. Drag the pin to put it exactly in the right spot, choose its kind (team connect, team we mentored, workshop or visit, app download), and give it a name, a place name and an optional date. Existing pins can be edited or removed from the list. The pins are stored in `assets/data/reach-pins.json`, and the server checks every field before saving.
  - **BossingYourBot:** how many times the simulator's installer was downloaded. GitHub does the counting, so nothing extra is stored, and downloading an update counts again.
- **Kanishq, Rishi and Jaden** also get:
  - **New app users:** a queue, oldest first, of the cities BossingYourBot users typed on the download page or in the app. It sits at the top of the Outreach map screen. Click one: the editor finds the city and fills in a green "App download" pin. Check it and save, and that person is ticked off. **Remove** drops a joke or a typo without a pin. The queue holds only the text they typed, where they typed it and when, in a Durable Object called `Cities`; it's never in GitHub. The pin on the public map shows only the city and the date.
  - **Website pages:** a button for every page (Home, Robot, Team, Season, Outreach, News, Sponsor us, Contact and the 404 page). Each opens a Word-style editor showing the real page: click any text and type. There's a toolbar for bold, italic, headings, lists, links and images, and Ctrl+S saves. On the News page the posts sit between two hidden markers; if they get deleted, the save is refused, so the news form keeps working.
- **Kanishq and Rishi** also get:
  - **Who's online:** everyone on the team, with a green dot for anyone using the editor right now, what they're on ("writing a news post", "editing the Team page") and since when. Everyone else shows when they were last on. Below that, the last few visits with start and end times. It updates every 30 seconds. The editor tells the server "still here" once a minute while its tab is open and visible, so someone counts as offline about two minutes after closing it or switching away.
  - **Recent changes:** the last 25 saves to the website, newest first, with who made each one, what it was and when, and a link to the exact change on GitHub. Changes pushed from a computer with GitHub Desktop show up too, marked "from a computer, not the editor". This list comes straight from GitHub's history, so nothing extra is stored.

Access is decided by two lists near the top of `worker/index.js`, not by the password secret, so the word after each password hash in `ADMIN_USERS` no longer matters: `OWNERS` (`["kanishq", "rishi"]`) see everything, and `PAGE_EDITORS` (the owners plus `"jaden"`) can edit pages. To change who can do what, edit those lists (names in lowercase, as they appear in `ADMIN_USERS`).

`/api/city` is the one address that works without logging in, because the download page and the app send to it. It accepts only a short piece of text and allows 30 a minute from one internet address.

The online list is kept in one small Cloudflare Durable Object called `Presence`, set up in `wrangler.jsonc`. Cloudflare creates it on the first deploy; there's nothing to do in the dashboard. It only holds names, times and which screen people were on.

The URL shows where you are (`/admin/#news`, `/admin/#map`, `/admin/#pages/team.html`), so the browser's Back button works and you can bookmark a screen.

Every save is a commit to GitHub with the person's name on it, and Cloudflare redeploys the site in about a minute. If two people edit the same page at once, the second save is refused with a message to reload, so nobody overwrites anyone. A wrong password waits about a second before answering, to slow down guessing.

The passwords are not in this repository. Only their SHA-256 hashes are stored, in a Cloudflare secret.

### Changing passwords or who has access

The `ADMIN_USERS` secret is a comma-separated list of `Name:sha256-of-password` (an old `:all` or `:news` on the end is fine and ignored; access comes from `OWNERS` and `PAGE_EDITORS` in `worker/index.js`). To get the hash of a new password, run this in a terminal:

```
python -c "import hashlib;print(hashlib.sha256(b'newpassword').hexdigest())"
```

Then edit the secret in Cloudflare (step 7 below). Changing `SESSION_SECRET` logs everyone out.

### Testing the editor locally

Create a file called `.dev.vars` in this folder (it is ignored by git and never served) with `ADMIN_USERS`, `SESSION_SECRET`, `GITHUB_TOKEN`, and optionally `GITHUB_REPO` / `GITHUB_BRANCH`, then run `npx wrangler dev`. Careful: with a real token, saves go to the real repository.

## Editing by hand

Text lives directly in each HTML file. Search for the sentence you want to change and edit it.

- **News post:** use the editor. By hand: in `news.html`, posts sit between the `POSTS:START` and `POSTS:END` comments, newest first. Keep both comments, the editor needs them.
- **Team photo:** use the page editor (click the photo box, then Image), or put the photo in `assets/img/team/` and replace the tape label inside `<div class="photo">...</div>` with an `<img>`.
- **Robot parts text:** the `PARTS` list at the top of `assets/js/robot3d.js`.
- **Season results:** `season.html`, and the stats strip on `index.html`.

`data-split` gives the letter-by-letter headline animation, `data-count="238"` counts up to that number, and `<span class="tape">text</span>` is a handwritten tape label.

## The outreach map

Zoomed out, the map is our own land shapes (`assets/data/reach-land.json`). Zoomed in, a real street map fades in under the pins, down to single buildings. The streets are OpenStreetMap data from OpenFreeMap (free, no key or account), drawn by MapLibre in the site's colours. Both load only when someone zooms in. The credit line in the corner is required by the licence, so keep it.

If OpenFreeMap is down or the device can't draw it, the map falls back to the land shapes and stops zooming earlier. Country borders are left off the street layer on purpose, because OpenStreetMap doesn't draw India's official ones. Colours are in `C` at the top of `streets.js`; zoom limits are the `STREETS_` lines in `reach.js`.

## Graphics levels

Every visitor's device gets one of four levels, picked as the page loads from the graphics chip the browser reports (and the device type), then checked against real frame times. If the device can't hold about 40 frames a second, it steps down a level by itself.

| Level | Who gets it | What it adds |
|---|---|---|
| Low | Software graphics, small phones | Lighter model, no shadows |
| Medium | Most phones, laptops with built-in graphics | The standard look |
| High | Gaming laptops, desktops with a graphics card | Real shadows from the key light, and surface wear: brushed grain on aluminium, powder-coat texture and worn edges on black parts, fine scratches, faint handling marks |
| Ultra | Strong graphics cards (RTX 3050 and up, RX 6600 and up, Apple M Pro / Max) | Everything in High at full resolution, with sharper 4096 px shadows |

The robot page has a Graphics menu to force a level, and adding `?quality=low` (or `medium`, `high`, `ultra`, `auto`) to any address does the same. The choice is remembered in that browser.


## No sound, intro or custom cursor

The site used to have sound effects, generated background music, a boot intro and a crosshair cursor. All four were removed in December 2026 to make the site feel less like a tech demo. The old files (`assets/js/sound.js`, `assets/audio/`, `assets/vendor/tone.min.js`) are no longer loaded by any page.

## Live stats

The home page OPR and world rank come from FTCScout (`api.ftcscout.org`) when the page loads, cached for 6 hours. If FTCScout is down, the numbers written in `index.html` stay on screen. Until BossBotix plays its first 2026–27 event it shows the 2025–26 numbers, and the console logs one harmless 404 from the 2026 lookup.

## Updating the model files

After replacing `apotheosis.glb` or `apotheosis-phone.glb`, raise `MODEL_VERSION` near the top of `assets/js/robot3d.js` by one. Otherwise some visitors keep seeing the old model. To re-export from Onshape, see `assets/models/README.md`.

## Things that are on purpose

- **Reduced motion:** visitors who turn on reduced motion get no smooth scroll, no explode animation and no transitions.
- **Page transitions** use the browser's own view transitions where supported, and a blue wipe everywhere else.

## The home page film

Scrolling the home page plays a sequence: a studio backdrop rolls down, the camera pushes in on the Limelight with a wide lens and swings around it, cranes over the flywheel, looks down on the turret as it swings, tracks a Swyft module as it slides out, watches the intake spin, pulls back, the robot comes apart with tape labels, goes back together, and the backdrop rolls up.

Every shot is one line in `KEYS` in `assets/js/home.js`: `p` is how far down the scroll (0 to 1), `at` is the part the camera is near, `cam` and `look` are offsets from that part, `fov` is the lens (higher = wider), and `card` is which part's text appears.

## The 3D robot

The real Apotheosis assembly ("Iteration 3 Copy 1" in the Bot_CAD (3&4) Onshape document), 12 × 17 in. Colours were chosen part by part (`COLOURS` in `robot3d.js`). The 2 mm plate in front of each number plate is clear polycarbonate, with a crisp "33829" decal on the plate itself. The computer copy had a very light cleanup pass that only removes triangles changing the surface by under about 0.1 mm, to fit Cloudflare's 25 MiB file limit.

## One-time setup

Steps 1 to 6 are already done.

1. GitHub repository `kanisakhpara-devs/bossbotix-website`, pushed with GitHub Desktop.
2. Cloudflare Workers project `bossbotix-website`, connected to that repository.
3. bossbotix.org moved to Cloudflare nameservers.
4. Custom domains `bossbotix.org` and `www.bossbotix.org` on the Worker.
5. Email routing (optional): Cloudflare, bossbotix.org, Email, Email Routing. Forward `team@bossbotix.org` to bossbotix@dbis.in.
6. Domain safety: in GoDaddy keep auto-renew on, the domain locked, and two-step verification on.

### 7. Turn on the editor (needed once)

1. **Make a GitHub token** for the editor to save with. On github.com: profile picture, Settings, Developer settings, Personal access tokens, Fine-grained tokens, Generate new token. Name it "bossbotix website editor". Set the expiration as long as allowed and put a reminder in your calendar to renew it. Under Repository access choose "Only select repositories" and pick `bossbotix-website`. Under Permissions, Repository permissions, set **Contents** to **Read and write** (leave everything else at No access). Generate it and copy it straight away; GitHub shows it only once. This token can only change files in this one repository.
2. **Add three secrets in Cloudflare.** Go to dash.cloudflare.com, Workers and Pages, `bossbotix-website`, Settings, Variables and Secrets, Add. For each one choose type **Secret**:
   - `ADMIN_USERS`: the long value Claude gave you (the six names, password hashes and access levels).
   - `SESSION_SECRET`: the random string Claude gave you (or any 40+ random characters).
   - `GITHUB_TOKEN`: the token from step 1.
3. **Check the build settings.** In the same project, Settings, Build: the build command should be empty, and the deploy command should be `npx wrangler deploy` (the default). Cloudflare now reads `wrangler.jsonc` from the repository.
4. Push, wait for the deploy, then open bossbotix.org/admin and log in.

If the editor says "The editor isn't set up yet", one of the three secrets is missing or misspelled.
