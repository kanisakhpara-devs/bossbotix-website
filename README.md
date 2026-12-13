# BossBotix website

Team website for BossBotix, FTC #33829. Plain HTML, CSS and JavaScript with no build step, hosted on Cloudflare Pages at bossbotix.org.

## What's in this folder

| Path | What it is |
|---|---|
| `index.html` | Home page with the scroll-driven exploded robot |
| `robot.html` | 3D robot viewer (drag to spin, slider to explode, buttons to isolate a part) |
| `team.html`, `season.html`, `outreach.html`, `news.html`, `sponsors.html`, `contact.html` | The other pages |
| `404.html` | Shown for any address that doesn't exist |
| `assets/css/style.css` | All styling. Colours and fonts are at the top under `:root` |
| `assets/js/site.js` | Smooth scroll, reveals, kinetic headlines, cursor, boot intro, page transitions, sound, live FTCScout stats |
| `assets/js/robot3d.js` | The 3D robot: parts list, names, descriptions, explode directions |
| `assets/js/home.js` | Home page scroll choreography |
| `assets/js/viewer.js` | Robot page viewer controls |
| `assets/vendor/` | three.js, GSAP, ScrollTrigger and Lenis, stored locally so the site never depends on a CDN |
| `assets/fonts/` | Archivo (headings and body) and IBM Plex Mono (labels) |
| `assets/img/` | Logos and the school crest |
| `assets/models/` | Put the real robot model here (see the README in that folder) |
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
- **Team photo:** put the photo in `assets/img/team/` and in `team.html` replace the initials inside `<div class="photo">KS</div>` with `<img src="assets/img/team/kanishq.jpg" alt="Kanishq Sakhpara">`. Use portrait photos, same wall and lighting for everyone.
- **Roles:** in `team.html`, the line under each name.
- **Robot parts text:** the `PARTS` list at the top of `assets/js/robot3d.js`. It feeds both the home page callouts and the robot page buttons.
- **Season results:** `season.html`, and the four numbers in the stats strip on `index.html`.
- **Sponsor tiers:** `sponsors.html`. When you get sponsors, add a logo row there and on the home page.

Anything with `data-reveal` fades up on scroll. Anything with `data-split` gets the letter-by-letter headline animation. Anything with `data-count="238"` counts up to that number. Buttons with the class `magnetic` follow the cursor.

## Live stats

The home page OPR and world rank come from the FTCScout API (`api.ftcscout.org`) when the page loads, cached in the visitor's browser for 6 hours. If FTCScout is down, the numbers already written in `index.html` stay on screen. The team number is set near the bottom of `assets/js/site.js` (`const TEAM = 33829`). Until BossBotix plays its first 2026–27 event, it shows the 2025–26 numbers and the browser console logs one harmless 404 from the 2026 lookup.

## Things that are on purpose

- **Boot intro** plays once per browser session. Click it to skip.
- **Sound** is off by default. Visitors turn it on with the button in the header, and the choice is remembered.
- **Custom cursor** only appears on computers with a mouse, never on phones.
- **Reduced motion:** visitors who turn on reduced motion in their system settings get no smooth scroll, no explode animation and no transitions.
- **Page transitions** use the browser's own view transitions in Chrome, Edge and Safari 18.2+, and a gold wipe everywhere else.

## The 3D robot is a stand-in

The robot on the site is a simplified model built in code. It has the right layout (Swyft Drive modules, turret, flywheel shooter, Limelight, intake, hubs, battery) but it is not the real CAD. Replace it with the Onshape export before you show the site to sponsors. Steps are in `assets/models/README.md`.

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
