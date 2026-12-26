// BossBotix site worker.
import { DurableObject } from "cloudflare:workers";

// Serves the static site, and runs the /admin editor's API:
//   POST /admin/api/login    check a password, set a session cookie
//   POST /admin/api/logout
//   GET  /admin/api/me       who is logged in, and what they may edit
//   GET  /admin/api/news     list news posts
//   POST /admin/api/news     add a post            (everyone)
//   PUT  /admin/api/news     change a post         (everyone)
//   DELETE /admin/api/news?id=...  remove a post   (everyone)
//   GET  /admin/api/page     read a page's HTML    (full access only)
//   PUT  /admin/api/page     save a page's <main>  (full access only)
//   POST /admin/api/upload   add an image to assets/img/uploads/
//   GET  /admin/api/pins     the outreach map pins
//   PUT  /admin/api/pins     save all the pins       (everyone)
//   GET  /admin/api/downloads  how often the BossingYourBot installer was downloaded (everyone)
//   GET  /admin/api/cities   cities BossingYourBot users sent, waiting for a pin (full access only)
//   DELETE /admin/api/cities?id=...  drop one without a pin                      (full access only)
//   POST /admin/api/ping     "I'm here, on this screen" (everyone, every minute)
//   POST /admin/api/leave    "I closed the editor"
//   GET  /admin/api/online   who is online now and when everyone was last on (owners only)
//   GET  /admin/api/activity who changed what and when, from GitHub's history (owners only)
//
// And one address anyone can use:
//   POST /api/city           {"city","from"} from the BossingYourBot download page ("web") or the app ("app")
//
// Access: OWNERS (Kanishq, Rishi) can do everything, including seeing who's online and the
// change history. PAGE_EDITORS (the owners plus Jaden) can also edit whole pages. Everyone else
// can write news posts and edit the outreach map. The worker writes the post HTML itself, so a news
// editor can't change anything else. The access word in ADMIN_USERS is no longer used.
//
// Secrets (Cloudflare dashboard > this Worker > Settings > Variables and Secrets):
//   ADMIN_USERS     name:sha256(password)[:anything],...
//   SESSION_SECRET  any long random string
//   GITHUB_TOKEN    fine-grained token, this repo only, Contents: read and write
// Optional: GITHUB_REPO (default kanisakhpara-devs/bossbotix-website), GITHUB_BRANCH (default main)

const PAGES = ["index.html", "robot.html", "team.html", "season.html", "outreach.html", "news.html", "sponsors.html", "contact.html", "404.html"];
// Matched to the names in ADMIN_USERS (any capitals).
const OWNERS = ["kanishq", "rishi"];               // everything, plus who's online and the change history
const PAGE_EDITORS = [...OWNERS, "jaden"];         // can edit whole pages
const low = (name) => String(name || "").toLowerCase();
const isOwner = (name) => OWNERS.includes(low(name));
const canEditPages = (name) => PAGE_EDITORS.includes(low(name));
const ONLINE_MS = 150e3; // seen in the last 2.5 minutes counts as online
const COOKIE = "bbx_admin";
const SESSION_HOURS = 12;
const enc = new TextEncoder();

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/city") return cityRoute(request, env);
    if (!url.pathname.startsWith("/admin/api/")) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, url);
    } catch (err) {
      return json({ error: err.message || "Something went wrong." }, err.status || 500);
    }
  },
};

async function api(request, env, url) {
  const route = url.pathname.replace("/admin/api/", "");
  const method = request.method;

  if (route === "login" && method === "POST") {
    const { password } = await request.json().catch(() => ({}));
    const user = await checkPassword(env, String(password || ""));
    if (!user) {
      await new Promise((r) => setTimeout(r, 900)); // slow down guessing
      return json({ error: "That password isn't right." }, 401);
    }
    const token = await makeToken(env, user);
    return json({ user: user.name, access: user.access }, 200, { "Set-Cookie": `${COOKIE}=${token}; Path=/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}` });
  }

  if (route === "logout" && method === "POST") {
    return json({ ok: true }, 200, { "Set-Cookie": `${COOKIE}=; Path=/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
  }

  // everything below needs a session
  const session = await readSession(request, env);
  if (!session) return json({ error: "Please log in again." }, 401);
  const user = session.name, full = session.access === "all";
  // "leave" is sent with sendBeacon as the tab closes, which can't add headers; it only marks the person offline
  if (route === "leave" && method === "POST") { await presence(env)?.leave(user); return json({ ok: true }); }
  if (method !== "GET" && request.headers.get("X-BBX") !== "1") return json({ error: "Bad request." }, 400);

  if (route === "me") return json({ user, access: session.access, owner: isOwner(user), pages: full ? PAGES : [] });

  if (route === "ping" && method === "POST") {
    const { where } = await request.json().catch(() => ({}));
    await presence(env)?.ping(user, String(where || "").replace(/[<>]/g, "").slice(0, 60));
    return json({ ok: true });
  }
  if ((route === "online" || route === "activity") && !isOwner(user)) return json({ error: "Only Kanishq and Rishi can see this." }, 403);
  if (route === "online") {
    const p = presence(env);
    if (!p) return json({ setup: false, people: [], visits: [] });
    const data = await p.list();
    const now = Date.now();
    const names = userNames(env);
    const byName = Object.fromEntries(data.people.map((x) => [x.name, x]));
    const people = names.map((name) => {
      const x = byName[name] || {};
      return { name, online: !!x.seen && !x.left && now - x.seen < ONLINE_MS, seen: x.seen || null, since: x.since || null, where: x.where || "" };
    });
    return json({ setup: true, now, people, visits: data.visits });
  }
  if (route === "activity") return json({ changes: await activity(env) });

  if (route === "news") return news(request, env, url, user);
  if (route === "pins") return pinsRoute(request, env, user, full);
  if (route === "downloads") return json(await downloads(env));
  if (route === "cities") {
    if (!full) return json({ error: "Only Kanishq, Rishi and Jaden can see this." }, 403);
    if (method === "GET") return json(await cities(env).list());
    if (method === "DELETE") { await cities(env).remove(Number(url.searchParams.get("id"))); return json({ ok: true }); }
  }
  if (route === "page" && !full) return json({ error: "Your login can write news and edit the outreach map. Ask Kanishq, Rishi or Jaden to change other pages." }, 403);

  if (route === "page" && method === "GET") {
    const path = cleanPage(url.searchParams.get("path"));
    const file = await ghGet(env, path);
    return json({ path, html: file.text, sha: file.sha });
  }

  if (route === "page" && method === "PUT") {
    const body = await request.json();
    const path = cleanPage(body.path);
    if (typeof body.main !== "string" || body.main.length > 400000) throw httpError(400, "That page is too big to save.");
    const file = await ghGet(env, path);
    if (body.sha && body.sha !== file.sha) throw httpError(409, "Someone else saved this page while you were editing. Reload it and make your change again.");
    const start = file.text.indexOf("<main>"), end = file.text.lastIndexOf("</main>");
    if (start < 0 || end < 0) throw httpError(500, "This page has no <main> section to replace.");
    if (path === "news.html" && !(body.main.includes(START) && body.main.includes(END))) throw httpError(400, "The hidden markers that hold the news posts were deleted, so this can't be saved. Reload the page and try again, and use the news form to change posts.");
    const next = file.text.slice(0, start + 6) + "\n" + body.main.trim() + "\n" + file.text.slice(end);
    const saved = await ghPut(env, path, b64encodeText(next), `Edit ${path} in the website editor (${user})`, file.sha, user);
    return json({ ok: true, sha: saved.content.sha });
  }

  if (route === "upload" && method === "POST") {
    const { filename, data } = await request.json();
    const ext = (String(filename).toLowerCase().match(/\.(png|jpe?g|webp|gif)$/) || [])[1];
    if (!ext) throw httpError(400, "Images must be PNG, JPG, WebP or GIF.");
    if (!data || data.length > 4_500_000) throw httpError(400, "Images must be under 3 MB.");
    const safe = String(filename).toLowerCase().replace(/\.[a-z]+$/, "").replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "image";
    const path = `assets/img/uploads/${Date.now()}-${safe}.${ext === "jpeg" ? "jpg" : ext}`;
    await ghPut(env, path, data, `Add image ${path} in the website editor (${user})`, undefined, user);
    return json({ ok: true, url: "/" + path });
  }

  return json({ error: "Not found." }, 404);
}

/* ---------- outreach map pins ---------- */
const PINS_FILE = "assets/data/reach-pins.json";
async function pinsRoute(request, env, user, full) {
  const file = await ghGet(env, PINS_FILE);
  if (request.method === "GET") return json({ pins: JSON.parse(file.text || "[]"), sha: file.sha });
  if (request.method !== "PUT") throw httpError(405, "Not allowed.");
  const body = await request.json().catch(() => ({}));
  if (body.sha && body.sha !== file.sha) throw httpError(409, "Someone else changed the map while you were editing. Reload the page and make your change again.");
  if (!Array.isArray(body.pins) || body.pins.length > 3000) throw httpError(400, "Those pins can't be saved.");
  const text = (v, max) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);
  const seen = new Set();
  const pins = body.pins.map((p, i) => {
    const lat = Number(p.lat), lon = Number(p.lon);
    if (!["c", "m", "w", "a"].includes(p.k)) throw httpError(400, `Pin ${i + 1} needs a type.`);
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw httpError(400, `Pin ${i + 1} has no place on the map.`);
    const name = text(p.name, 80);
    if (!name) throw httpError(400, `Pin ${i + 1} needs a name.`);
    let id = text(p.id, 24).replace(/[^a-z0-9-]/gi, "") || "p" + Date.now().toString(36) + i;
    while (seen.has(id)) id += "x";
    seen.add(id);
    return { id, k: p.k, name, place: text(p.place, 80), date: text(p.date, 40), lat: +lat.toFixed(5), lon: +lon.toFixed(5) };
  });
  const what = text(body.message, 120) || "Update the outreach map";
  const saved = await ghPut(env, PINS_FILE, b64encodeText(JSON.stringify(pins, null, 1) + "\n"), `${what} (${user})`, file.sha, user);
  // this pin came from the queue of app users: tick that person off
  if (full && body.city) await cities(env).remove(Number(body.city));
  return json({ ok: true, pins, sha: saved.content.sha });
}

/* ---------- cities of BossingYourBot users ---------- */
// Holds only what someone typed, where they typed it and when. No name, no address, nothing about their computer.
function cities(env) { return env.CITIES.get(env.CITIES.idFromName("queue")); }
async function cityRoute(request, env) {
  // the download page and the app are on other addresses; nothing here uses cookies
  const open = { "Access-Control-Allow-Origin": "*" };
  if (request.method !== "POST") return json({ error: "Not allowed." }, 405, open);
  const { success } = await env.CITY_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "none" });
  if (!success) return json({ error: "Too many at once. Try again in a minute." }, 429, open);
  const text = await request.text();
  let body = null;
  try { body = text.length < 1000 && JSON.parse(text); } catch {}
  const city = String(body?.city ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!/\p{L}[\p{L}\p{M}]/u.test(city)) return json({ error: "Type the name of your city." }, 400, open);
  const saved = await cities(env).add(city, body.from === "app" ? "app" : "web");
  return saved ? json({ ok: true }, 200, open) : json({ error: "The list is full right now." }, 503, open);
}
export class Cities extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS queue (id INTEGER PRIMARY KEY AUTOINCREMENT, city TEXT NOT NULL, via TEXT NOT NULL, at INTEGER NOT NULL)");
  }
  waiting() { return this.sql.exec("SELECT COUNT(*) AS n FROM queue").one().n; }
  add(city, via) {
    if (this.waiting() >= 5000) return false; // someone is flooding it
    this.sql.exec("INSERT INTO queue (city, via, at) VALUES (?, ?, ?)", city, via, Date.now());
    return true;
  }
  // oldest first
  list() { return { waiting: this.waiting(), cities: this.sql.exec("SELECT * FROM queue ORDER BY id LIMIT 200").toArray() }; }
  remove(id) { this.sql.exec("DELETE FROM queue WHERE id = ?", id); }
}

/* ---------- news posts ---------- */
const START = "<!-- POSTS:START -->", END = "<!-- POSTS:END -->";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

async function news(request, env, url, user) {
  const method = request.method;
  const file = await ghGet(env, "news.html");
  const a = file.text.indexOf(START), b = file.text.indexOf(END);
  if (a < 0 || b < 0) throw httpError(500, "The news page is missing its POSTS markers.");
  const inner = file.text.slice(a + START.length, b);
  const posts = [...inner.matchAll(/<article class="post"[\s\S]*?<\/article>/g)].map((m) => parsePost(m[0]));

  if (method === "GET") return json({ posts, sha: file.sha });

  const save = async (list, message) => {
    const body = "\n" + list.map((p) => "      " + p.html).join("\n") + "\n      ";
    const next = file.text.slice(0, a + START.length) + body + file.text.slice(b);
    const r = await ghPut(env, "news.html", b64encodeText(next), message, file.sha, user);
    return json({ ok: true, sha: r.content.sha });
  };

  if (method === "DELETE") {
    const id = url.searchParams.get("id");
    const keep = posts.filter((p) => p.id !== id);
    if (keep.length === posts.length) throw httpError(404, "That post is already gone.");
    return save(keep, `Remove news post ${id} (${user})`);
  }

  const input = await request.json();
  const post = await buildPost(input);
  if (method === "POST") {
    if (posts.some((p) => p.id === post.id)) post.id += "-" + Date.now().toString(36).slice(-4), post.html = post.html.replace(/id="post-[^"]+"/, `id="post-${post.id}"`);
    return save([post, ...posts].sort(byDate), `News: ${input.title} (${user})`);
  }
  if (method === "PUT") {
    const i = posts.findIndex((p) => p.id === input.id);
    if (i < 0) throw httpError(404, "That post was removed while you were editing it.");
    post.id = input.id; post.html = post.html.replace(/id="post-[^"]+"/, `id="post-${input.id}"`);
    posts[i] = post;
    return save(posts.sort(byDate), `Edit news post: ${input.title} (${user})`);
  }
  throw httpError(405, "Not allowed.");
}
function byDate(x, y) { return (y.date || "").localeCompare(x.date || ""); }

function parsePost(html) {
  const get = (re) => (html.match(re) || [])[1] || "";
  return {
    id: get(/id="post-([^"]+)"/),
    date: get(/datetime="([^"]+)"/),
    title: unescapeHTML(get(/<h2>([\s\S]*?)<\/h2>/)),
    image: get(/<img class="post-photo" src="([^"]+)"/),
    alt: unescapeHTML(get(/<img class="post-photo"[^>]*alt="([^"]*)"/)),
    body: get(/<div class="post-body">([\s\S]*?)<\/div>\s*<\/div>\s*<\/article>/),
    html,
  };
}

async function buildPost({ title, date, body, image, alt }) {
  title = String(title || "").trim();
  if (!title) throw httpError(400, "Give the post a title.");
  if (title.length > 140) throw httpError(400, "Keep the title under 140 characters.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw httpError(400, "Pick a date for the post.");
  const clean = await sanitize(String(body || ""));
  if (!clean.replace(/<[^>]+>/g, "").trim()) throw httpError(400, "Write something in the post.");
  if (clean.length > 60000) throw httpError(400, "That post is too long.");
  const img = image && /^\/assets\/img\/uploads\/[a-z0-9.-]+$/.test(image) ? image : "";
  const [y, m, d] = date.split("-").map(Number);
  const id = (date + "-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-")).replace(/^-|-$/g, "").slice(0, 60);
  const html = `<article class="post" id="post-${id}">
        <time datetime="${date}">${d} ${MONTHS[m - 1]} ${y}</time>
        <div>
          <h2>${escapeHTML(title)}</h2>${img ? `\n          <img class="post-photo" src="${img}" alt="${escapeHTML(String(alt || ""))}" loading="lazy">` : ""}
          <div class="post-body">${clean}</div>
        </div>
      </article>`;
  return { id, date, title, image: img, body: clean, html };
}

// Keep only simple formatting: paragraphs, bold, italic, underline, lists, links.
const ALLOWED = new Set(["p", "br", "b", "strong", "i", "em", "u", "ul", "ol", "li", "a"]);
async function sanitize(html) {
  const rw = new HTMLRewriter().on("*", {
    element(el) {
      const tag = el.tagName.toLowerCase();
      if (["script", "style", "iframe", "object", "embed", "form", "input", "button", "svg", "math", "template", "noscript"].includes(tag)) { el.remove(); return; }
      if (!ALLOWED.has(tag)) {
        if (tag === "div") { el.tagName = "p"; } else { el.removeAndKeepContent(); return; }
      }
      const href = tag === "a" ? (el.getAttribute("href") || "").trim() : "";
      for (const [name] of [...el.attributes]) el.removeAttribute(name);
      if (tag === "a") {
        if (/^(https?:\/\/|mailto:|\/)/i.test(href) && !/^\/\//.test(href)) {
          el.setAttribute("href", href);
          if (/^https?:/i.test(href)) { el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener"); }
        } else el.removeAndKeepContent();
      }
    },
    comments(c) { c.remove(); },
  });
  const out = await rw.transform(new Response(html, { headers: { "Content-Type": "text/html" } })).text();
  return out.replace(/<p>\s*<\/p>/g, "").trim();
}
function escapeHTML(t) { return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function unescapeHTML(t) { return t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&"); }

/* ---------- passwords and sessions ---------- */
async function sha256hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function checkPassword(env, password) {
  if (!env.ADMIN_USERS) throw httpError(500, "The editor isn't set up yet: the ADMIN_USERS secret is missing in Cloudflare (README, step 7).");
  if (!password) return null;
  const hash = await sha256hex(password);
  let found = null;
  // forgiving: entries may be separated by commas, spaces or new lines, and the whole value may be wrapped in quotes
  const entries = String(env.ADMIN_USERS).replace(/["'`\\]/g, "").split(/[\s,]+/).filter(Boolean);
  for (const entry of entries) {
    const [name, h] = entry.trim().split(":");
    if (name && h && safeEqual(h.toLowerCase(), hash)) found = { name, access: canEditPages(name) ? "all" : "news" };
  }
  return found;
}
async function hmac(env, message) {
  if (!env.SESSION_SECRET) throw httpError(500, "The editor isn't set up yet (SESSION_SECRET is missing).");
  const key = await crypto.subtle.importKey("raw", enc.encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return b64url(new Uint8Array(sig));
}
async function makeToken(env, user) {
  const payload = b64url(enc.encode(JSON.stringify({ u: user.name, a: user.access, exp: Date.now() + SESSION_HOURS * 3600e3 })));
  return `${payload}.${await hmac(env, payload)}`;
}
async function readSession(request, env) {
  const cookie = request.headers.get("Cookie") || "";
  const m = cookie.match(new RegExp(`${COOKIE}=([^;]+)`));
  if (!m) return null;
  const [payload, sig] = m[1].split(".");
  if (!payload || !sig || !safeEqual(sig, await hmac(env, payload))) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload)));
    // access comes from the name every time, so changing the lists above takes effect without logging anyone out
    return data.exp > Date.now() ? { name: data.u, access: canEditPages(data.u) ? "all" : "news" } : null;
  } catch { return null; }
}

/* ---------- GitHub ---------- */
function gh(env, path, init = {}) { return ghRepo(env, `contents/${path}`, init); }
function ghRepo(env, sub, init = {}, repo = env.GITHUB_REPO || "kanisakhpara-devs/bossbotix-website") {
  if (!env.GITHUB_TOKEN) throw httpError(500, "The editor isn't set up yet (GITHUB_TOKEN is missing).");
  const api = env.GITHUB_API || "https://api.github.com"; // GITHUB_API only for local testing
  return fetch(`${api}/repos/${repo}/${sub}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "bossbotix-website-editor",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.headers || {}),
    },
  });
}
async function ghGet(env, path) {
  const branch = env.GITHUB_BRANCH || "main";
  const r = await gh(env, `${path}?ref=${branch}`);
  if (!r.ok) throw httpError(502, `Couldn't read ${path} from GitHub (${r.status}).`);
  const j = await r.json();
  return { sha: j.sha, text: b64decodeText(j.content) };
}
async function ghPut(env, path, contentB64, message, sha, user) {
  const branch = env.GITHUB_BRANCH || "main";
  const r = await gh(env, path, {
    method: "PUT",
    body: JSON.stringify({ message, content: contentB64, sha, branch, committer: { name: `${user} (website editor)`, email: "bossbotix@dbis.in" } }),
  });
  if (r.status === 409 || r.status === 422) throw httpError(409, "Someone else saved this page while you were editing. Reload it and make your change again.");
  if (!r.ok) throw httpError(502, `Couldn't save to GitHub (${r.status}).`);
  return r.json();
}

/* ---------- activity: who changed what, from GitHub's commit history ---------- */
async function activity(env) {
  const branch = env.GITHUB_BRANCH || "main";
  const r = await ghRepo(env, `commits?sha=${encodeURIComponent(branch)}&per_page=40`);
  if (!r.ok) throw httpError(502, `Couldn't read the change history from GitHub (${r.status}).`);
  const list = await r.json();
  return list.map((c) => {
    const cm = c.commit || {};
    const viaEditor = (cm.committer?.name || "").match(/^(.*) \(website editor\)$/);
    const who = viaEditor ? viaEditor[1] : cm.author?.name || c.author?.login || "Someone";
    let what = (cm.message || "").split("\n")[0].trim();
    if (viaEditor) what = what.replace(/\s*\([^()]*\)\s*$/, ""); // drop the "(Name)" the editor adds
    return { who, what, at: Date.parse((viaEditor ? cm.committer : cm.author)?.date || cm.committer?.date || "") || null, via: viaEditor ? "editor" : "github", url: c.html_url || "" };
  });
}

/* ---------- BossingYourBot downloads: GitHub counts them for every release ---------- */
async function downloads(env) {
  const r = await ghRepo(env, "releases?per_page=100", {}, "kanisakhpara-devs/BossingYourBot");
  if (!r.ok) throw httpError(502, `Couldn't read the download count from GitHub (${r.status}).`);
  const versions = (await r.json()).filter((v) => !v.draft).map((v) => ({
    version: v.tag_name,
    count: v.assets.filter((a) => a.name.endsWith(".exe")).reduce((n, a) => n + a.download_count, 0),
  }));
  return { total: versions.reduce((n, v) => n + v.count, 0), latest: versions[0] || null };
}

/* ---------- who's online ---------- */
// One Durable Object (named "team") holds when each person was last seen and what they were on.
function presence(env) { return env.PRESENCE ? env.PRESENCE.get(env.PRESENCE.idFromName("team")) : null; }
function userNames(env) {
  return String(env.ADMIN_USERS || "").replace(/["'`\\]/g, "").split(/[\s,]+/).map((e) => e.split(":")[0]).filter(Boolean);
}
export class Presence extends DurableObject {
  async ping(name, where) {
    const now = Date.now();
    const p = (await this.ctx.storage.get("p:" + name)) || null;
    const fresh = !p || p.left || now - p.seen > ONLINE_MS;
    if (fresh && p && !p.left) await this.addVisit(name, p.since, p.seen); // they went quiet without logging out
    await this.ctx.storage.put("p:" + name, { name, seen: now, since: fresh ? now : p.since, where, left: false });
  }
  async leave(name) {
    const p = await this.ctx.storage.get("p:" + name);
    if (!p || p.left) return;
    p.left = true; p.seen = Date.now();
    await this.ctx.storage.put("p:" + name, p);
    await this.addVisit(name, p.since, p.seen);
  }
  async addVisit(name, from, to) {
    const visits = (await this.ctx.storage.get("visits")) || [];
    visits.unshift({ name, from, to });
    await this.ctx.storage.put("visits", visits.slice(0, 40));
  }
  async list() {
    const map = await this.ctx.storage.list({ prefix: "p:" });
    return { people: [...map.values()], visits: (await this.ctx.storage.get("visits")) || [] };
  }
}

/* ---------- helpers ---------- */
function cleanPage(p) {
  const path = String(p || "").replace(/^\//, "");
  if (!PAGES.includes(path)) throw httpError(400, "That page can't be edited here.");
  return path;
}
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
}
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
function b64url(bytes) { let s = ""; bytes.forEach((b) => (s += String.fromCharCode(b))); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function b64urlDecode(s) { const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(bin, (c) => c.charCodeAt(0)); }
function b64encodeText(text) {
  const bytes = enc.encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decodeText(b64) {
  const bin = atob(b64.replace(/\n/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
