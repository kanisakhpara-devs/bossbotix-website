// BossBotix website editor.
// Everyone: a dashboard with News and Outreach map; write news with a simple form, edit map pins.
// Kanishq, Rishi and Jaden ("all" access): also edit any page Word-style, and put new app users on the map.
// Kanishq and Rishi (owners): also see who's online and who changed what.
// Saving commits to GitHub through the site's worker; Cloudflare redeploys in about a minute.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const PAGE_NAMES = {
    "index.html": "Home", "robot.html": "Robot", "team.html": "Team", "season.html": "Season",
    "outreach.html": "Outreach", "news.html": "News", "sponsors.html": "Sponsor us", "contact.html": "Contact", "404.html": "Not found (404)",
  };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let me = null;
  const owner = () => me && me.access === "all";   // can edit pages
  const boss = () => !!(me && me.owner);            // also sees who's online and the change history

  /* ---------- server ---------- */
  async function call(path, opts = {}) {
    let r;
    try {
      r = await fetch("/admin/api/" + path, {
        credentials: "same-origin", ...opts,
        headers: { "Content-Type": "application/json", "X-BBX": "1", ...(opts.headers || {}) },
      });
    } catch { const e = new Error("Can't reach the website. Check your internet and try again."); e.status = 0; throw e; }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || `Something went wrong (error ${r.status}). Try again.`); e.status = r.status; throw e; }
    return data;
  }
  function handle(err, where) {
    if (err.status === 401) { showLogin("You were logged out. Log in again; your writing is still here."); return; }
    where.textContent = err.message;
  }

  /* ---------- screens ---------- */
  const SCREENS = ["login", "dash", "news", "compose", "done", "editor", "pins"];
  const WHERE = { dash: "Dashboard", news: "News posts", compose: "Writing a news post", done: "News posts", editor: "Editing pages", pins: "Outreach map" };
  function show(name) {
    SCREENS.forEach((s) => ($(s).hidden = s !== name));
    $("bar").hidden = name === "login";
    scrollTo(0, 0);
    if (name !== "login") here(WHERE[name]);
  }

  // Routes live in the address (#dash, #news, #map, #pages/team.html), so Back works and links open straight there.
  const ROUTES = { dash: () => goDash(), news: () => goNews(), map: () => openPins(), pages: (arg) => openEditor(arg) };
  let route = null;
  const parse = () => { const [name, arg] = location.hash.slice(1).split("/"); return ROUTES[name] && (name !== "pages" || owner()) ? { name, arg } : { name: "dash" }; };
  const key = (r) => r.name + (r.arg ? "/" + r.arg : "");
  function run(r) { route = key(r); if (location.hash.slice(1) !== route) history.replaceState(null, "", "#" + route); ROUTES[r.name](r.arg); }
  function navigate(target) {
    if (location.hash.slice(1) === target) return leaveTo(() => run(parse())); // already there: just reopen it
    location.hash = target; // hashchange does the rest
  }
  addEventListener("hashchange", () => {
    if (!me) return;
    const r = parse();
    if (key(r) === route) return;
    const back = route;
    leaveTo(() => run(r), () => history.replaceState(null, "", "#" + back));
  });
  document.addEventListener("click", (e) => {
    const go = e.target.closest("[data-go]");
    if (go) navigate(go.dataset.go);
  });
  $("bar-home").addEventListener("click", (e) => { e.preventDefault(); navigate("dash"); });
  function leaveTo(fn, cancel = () => {}) {
    if (!$("editor").hidden && pageDirty) {
      return ask("Leave without saving?", "<p>Your changes to this page haven't been saved.</p>", "Leave", "Stay").then((ok) => (ok ? (pageDirty = false, fn()) : cancel()));
    }
    if (!$("pins").hidden && pinDirty()) {
      return ask("Leave without saving?", "<p>Your pin hasn't been saved.</p>", "Leave", "Stay").then((ok) => (ok ? (draft = null, fn()) : cancel()));
    }
    fn();
  }

  /* ---------- "I'm here": tells the server who is online and on which screen ---------- */
  let whereNow = "", lastPing = 0;
  function here(where) {
    if (where === whereNow && Date.now() - lastPing < 20e3) return;
    whereNow = where; ping();
  }
  function ping() {
    if (!me) return;
    lastPing = Date.now();
    call("ping", { method: "POST", body: JSON.stringify({ where: whereNow }) }).catch(() => {});
  }
  setInterval(() => { if (me && document.visibilityState === "visible") ping(); }, 60e3);
  document.addEventListener("visibilitychange", () => { if (me && document.visibilityState === "visible") ping(); });
  addEventListener("pagehide", () => { if (me) navigator.sendBeacon("/admin/api/leave"); });

  /* ---------- modal ---------- */
  function ask(title, html, yes = "OK", no = "Cancel", wide = false) {
    return new Promise((resolve) => {
      $("modal-title").textContent = title;
      $("modal-body").innerHTML = html;
      $("modal-yes").textContent = yes;
      $("modal-no").textContent = no;
      $("modal-no").hidden = !no;
      document.querySelector(".modal-card").classList.toggle("wide", wide);
      $("modal").hidden = false;
      const input = $("modal-body").querySelector("input");
      (input || $("modal-yes")).focus();
      const done = (v) => { $("modal").hidden = true; cleanup(); resolve(v); };
      const yesFn = () => done(input ? input.value : true);
      const noFn = () => done(false);
      const key = (e) => { if (e.key === "Escape") noFn(); if (e.key === "Enter" && input) yesFn(); };
      $("modal-yes").addEventListener("click", yesFn);
      $("modal-no").addEventListener("click", noFn);
      document.addEventListener("keydown", key);
      function cleanup() { $("modal-yes").removeEventListener("click", yesFn); $("modal-no").removeEventListener("click", noFn); document.removeEventListener("keydown", key); }
    });
  }
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  /* ---------- log in ---------- */
  function showLogin(msg) {
    show("login");
    $("login-error").textContent = msg || "";
    $("password").focus();
  }
  $("show-pw").addEventListener("click", () => {
    const p = $("password"); p.type = p.type === "password" ? "text" : "password";
    $("show-pw").textContent = p.type === "password" ? "Show" : "Hide";
  });
  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("login-error").textContent = "";
    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true; btn.textContent = "Checking…";
    try {
      await call("login", { method: "POST", body: JSON.stringify({ password: $("password").value.trim() }) });
      $("password").value = "";
      await enter();
    } catch (err) {
      $("login-error").textContent = err.status === 401 ? "That password isn't right. Check the spelling (it's all lowercase, no spaces)." : err.message;
      $("password").select();
    } finally { btn.disabled = false; btn.textContent = "Log in"; }
  });
  $("logout").addEventListener("click", () => leaveTo(async () => {
    await call("leave", { method: "POST" }).catch(() => {});
    await call("logout", { method: "POST" }).catch(() => {});
    me = null; route = null; news = null; pins = null; cities = null;
    history.replaceState(null, "", location.pathname);
    showLogin();
  }));

  async function enter() {
    me = await call("me");
    $("who").textContent = `Logged in as ${me.user}`;
    $("hello").textContent = `Hi ${me.user}`;
    $("w-pages").hidden = $("w-cities").hidden = $("city-queue").hidden = !owner();
    $("owner-panels").hidden = !boss();
    $("page-chips").innerHTML = (me.pages || []).map((p) => `<a class="chip" href="#pages/${p}">${esc(PAGE_NAMES[p] || p)}</a>`).join("");
    route = null;
    prefetch();
    run(parse());
  }

  /* ---------- data, fetched once and kept so screens open instantly ---------- */
  let news = null, pins = null; // { posts } and { pins, sha }, refreshed in the background
  function loadNews() { return call("news").then((r) => (news = r)); }
  function loadPins() { return call("pins").then((r) => (pins = r)); }
  // cities that BossingYourBot users sent and nobody has put on the map yet, oldest first
  let cities = null; // { waiting, cities: [{ id, city, via, at }] }
  async function loadCities() {
    if (!owner()) return;
    try { cities = await call("cities"); renderCities(); }
    catch (err) { if (!cities) $("w-cities-meta").textContent = err.message; }
  }
  function renderCities() {
    const { waiting, cities: list } = cities;
    $("w-cities-meta").textContent = waiting ? `${waiting} waiting. First in line: ${list[0].city}` : "Nobody is waiting. New ones show up here.";
    $("city-count").textContent = waiting ? `(${waiting})` : "";
    $("city-list").innerHTML = list.length ? list.map((c) => `
      <li>
        <button type="button" class="city" data-city="${c.id}"><span><span class="t">${esc(c.city)}</span><br><span class="d">${c.via === "app" ? "Asked in the app" : "Download page"}, ${ago(c.at)}</span></span></button>
        <button type="button" class="link-btn danger" data-city-del="${c.id}" aria-label="Remove ${esc(c.city)}">Remove</button>
      </li>`).join("") : '<li class="muted">Nobody is waiting.</li>';
  }
  function prefetch() {
    loadCities();
    loadNews().then(fillWidgets).catch(() => {});
    loadPins().then(fillWidgets).catch(() => {});
    import("/assets/js/reach.js").catch(() => {}); // the map code, so the map screen opens without waiting
    fetch("/assets/data/reach-land.json").catch(() => {});
  }

  /* ---------- dashboard ---------- */
  let dashTimer = 0;
  function goDash() {
    show("dash");
    fillWidgets();
    loadNews().then(fillWidgets).catch(() => {});
    loadPins().then(fillWidgets).catch(() => {});
    loadDownloads();
    loadCities();
    clearInterval(dashTimer);
    if (boss()) {
      loadOnline(); loadActivity();
      dashTimer = setInterval(() => { if ($("dash").hidden) return clearInterval(dashTimer); loadOnline(); }, 30e3);
    }
  }
  function fillWidgets() {
    if (news) {
      const n = news.posts.length, last = news.posts[0];
      $("w-news-meta").textContent = n ? `${n} post${n === 1 ? "" : "s"}. Latest: "${last.title}", ${niceDate(last.date)}` : "No posts yet. Write the first one!";
    }
    if (pins) {
      const n = pins.pins.length, counts = { c: 0, m: 0, w: 0, a: 0 };
      pins.pins.forEach((p) => counts[p.k]++);
      const many = (k, one, more) => `${k} ${k === 1 ? one : more}`;
      $("w-map-meta").textContent = `${many(n, "pin", "pins")}: ${many(counts.c, "team connect", "team connects")}, ${counts.m} mentored, ${many(counts.w, "workshop or visit", "workshops and visits")}, ${many(counts.a, "app download", "app downloads")}`;
    }
  }

  const clock = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const dayTime = (t) => { const d = new Date(t), today = new Date(); return (d.toDateString() === today.toDateString() ? "today" : `${d.getDate()} ${MONTHS[d.getMonth()]}`) + ", " + clock(t); };
  function ago(t) {
    const m = Math.round((Date.now() - t) / 60e3);
    if (m < 1) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
    const d = Math.round(h / 24);
    return `${d} day${d === 1 ? "" : "s"} ago`;
  }
  const mins = (a, b) => { const m = Math.max(1, Math.round((b - a) / 60e3)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

  async function loadDownloads() {
    const meta = $("w-downloads-meta");
    try {
      const { total, latest } = await call("downloads");
      meta.textContent = latest ? `${total} download${total === 1 ? "" : "s"}${latest.count < total ? `, ${latest.count} of them the newest version (${latest.version})` : ` of ${latest.version}`}` : "No version has been released yet.";
    } catch (err) { meta.textContent = err.message; }
  }
  async function loadOnline() {
    try {
      const r = await call("online");
      if (!r.setup) { $("people").innerHTML = '<li class="muted">Who\'s online starts working after the next deploy.</li>'; return; }
      const people = r.people.slice().sort((a, b) => b.online - a.online || (b.seen || 0) - (a.seen || 0));
      $("people").innerHTML = people.map((p) => `
        <li class="${p.online ? "on" : ""}">
          <span class="dot" aria-hidden="true"></span>
          <span class="name">${esc(p.name)}${p.name === me.user ? " (you)" : ""}</span>
          <span class="state">${p.online
            ? `Online now${p.where ? ", " + esc(p.where).toLowerCase() : ""}. Since ${clock(p.since)}`
            : p.seen ? `Last on ${ago(p.seen)} <span class="muted">(${dayTime(p.seen)})</span>` : '<span class="muted">Hasn\'t logged in yet</span>'}</span>
        </li>`).join("");
      $("visits").innerHTML = r.visits.length
        ? r.visits.slice(0, 8).map((v) => `<li><b>${esc(v.name)}</b> ${dayTime(v.from)} to ${clock(v.to)} <span class="muted">(${mins(v.from, v.to)})</span></li>`).join("")
        : '<li class="muted">Visits show up here once people log out or go quiet.</li>';
      $("online-updated").textContent = "Updates every 30 seconds";
    } catch (err) { if (err.status === 401) handle(err, $("people")); else $("people").innerHTML = `<li class="error">${esc(err.message)}</li>`; }
  }
  async function loadActivity() {
    $("activity").setAttribute("aria-busy", "true");
    try {
      const { changes } = await call("activity");
      $("activity").innerHTML = changes.length ? changes.slice(0, 25).map((c) => `
        <li>
          <div class="what">${esc(c.what)}</div>
          <div class="meta"><b>${esc(c.who)}</b>${c.via === "github" ? " (from a computer, not the editor)" : ""}, <span title="${c.at ? esc(new Date(c.at).toLocaleString()) : ""}">${c.at ? `${ago(c.at)}, ${dayTime(c.at)}` : ""}</span>
          ${c.url ? ` · <a href="${esc(c.url)}" target="_blank" rel="noopener">See the change</a>` : ""}</div>
        </li>`).join("") : '<li class="muted">No changes yet.</li>';
    } catch (err) { $("activity").innerHTML = `<li class="error">${esc(err.message)}</li>`; }
    $("activity").removeAttribute("aria-busy");
  }
  $("activity-refresh").addEventListener("click", loadActivity);

  /* ---------- news: list posts ---------- */
  let posts = [];
  function goNews() {
    show("news");
    if (news) renderPosts(); else $("post-list").innerHTML = '<li class="muted">Loading posts…</li>';
    loadNews().then(() => { if (!$("news").hidden) renderPosts(); }).catch((err) => {
      if (news) return;
      const list = $("post-list"); list.innerHTML = ""; const li = document.createElement("li"); li.className = "error"; list.append(li); handle(err, li);
    });
  }
  function renderPosts() {
    const list = $("post-list");
    posts = news.posts;
    {
      if (!posts.length) { list.innerHTML = '<li class="muted">No posts yet. Write the first one!</li>'; return; }
      list.innerHTML = posts.map((p, i) => `
        <li class="item">
          <span class="thumb" style="${p.image ? `background-image:url('${esc(p.image)}')` : ""}"></span>
          <div><div class="t">${esc(p.title)}</div><div class="d">${niceDate(p.date)}</div></div>
          <div class="row-actions">
            <button type="button" class="ghost" data-edit="${i}">Edit</button>
            <button type="button" class="ghost" data-del="${i}">Remove</button>
          </div>
        </li>`).join("");
    }
  }
  $("post-list").addEventListener("click", async (e) => {
    const ed = e.target.closest("[data-edit]"), del = e.target.closest("[data-del]");
    if (ed) openCompose(posts[+ed.dataset.edit]);
    if (del) {
      const p = posts[+del.dataset.del];
      const ok = await ask("Remove this post?", `<p><b>${esc(p.title)}</b> will disappear from the website. You can't undo this here.</p>`, "Remove post", "Keep it");
      if (!ok) return;
      del.disabled = true; del.textContent = "Removing…";
      try { await call("news?id=" + encodeURIComponent(p.id), { method: "DELETE" }); news = null; goNews(); }
      catch (err) { del.disabled = false; del.textContent = "Remove"; ask("Couldn't remove it", `<p>${esc(err.message)}</p>`, "OK", ""); }
    }
  });
  $("new-post").addEventListener("click", () => openCompose(null));
  function niceDate(iso) { const [y, m, d] = (iso || "").split("-").map(Number); return y ? `${d} ${MONTHS[m - 1]} ${y}` : ""; }
  function today() { const t = new Date(); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 10); }

  /* ---------- compose ---------- */
  let editing = null;      // post being edited, or null for new
  let photo = null;        // { dataURL } new photo waiting to upload, or { url } existing one
  const DRAFT = "bbx-news-draft";

  function openCompose(post) {
    editing = post;
    $("compose-title").textContent = post ? "Edit post" : "Write a news post";
    $("publish").textContent = post ? "Save changes" : "Publish post";
    $("compose-error").textContent = "";
    $("draft-note").hidden = true;
    let d = post ? { title: post.title, date: post.date, body: post.body, alt: post.alt, image: post.image } : null;
    if (!post) {
      try { const saved = JSON.parse(localStorage.getItem(DRAFT) || "null"); if (saved && (saved.title || textOf(saved.body))) { d = saved; $("draft-note").hidden = false; } } catch {}
    }
    d = d || { title: "", date: today(), body: "", alt: "" };
    $("f-title").value = d.title || "";
    $("f-date").value = d.date || today();
    $("f-body").innerHTML = d.body || "";
    $("f-alt").value = d.alt || "";
    setPhoto(d.photo ? { dataURL: d.photo } : d.image ? { url: d.image } : null);
    show("compose");
    $("f-title").focus();
  }
  $("discard-draft").addEventListener("click", () => {
    try { localStorage.removeItem(DRAFT); } catch {}
    openCompose(null);
    $("draft-note").hidden = true;
  });
  function textOf(html) { const t = document.createElement("div"); t.innerHTML = html || ""; return t.textContent.trim(); }

  function saveDraft() {
    if (editing) return;
    const d = { title: $("f-title").value, date: $("f-date").value, body: $("f-body").innerHTML, alt: $("f-alt").value };
    if (photo?.dataURL && photo.dataURL.length < 1_500_000) d.photo = photo.dataURL;
    try { localStorage.setItem(DRAFT, JSON.stringify(d)); } catch { try { delete d.photo; localStorage.setItem(DRAFT, JSON.stringify(d)); } catch {} }
  }
  ["f-title", "f-date", "f-alt"].forEach((id) => $(id).addEventListener("input", saveDraft));
  $("f-body").addEventListener("input", saveDraft);

  // Body: paste as plain text (so Word / Google Docs styling doesn't come along)
  $("f-body").addEventListener("paste", (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData("text/plain");
    const html = text.split(/\n\s*\n/).map((para) => `<p>${esc(para).replace(/\n/g, "<br>")}</p>`).join("");
    document.execCommand("insertHTML", false, html);
  });
  $("f-body").addEventListener("focus", () => { try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch {} });
  document.querySelector(".mini-bar").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-cmd]");
    if (!b) return;
    const box = $("f-body");
    if (b.dataset.cmd === "link") {
      const sel = getSelection();
      if (!sel.rangeCount || sel.isCollapsed || !box.contains(sel.anchorNode)) {
        ask("Select some words first", "<p>Highlight the words you want to turn into a link, then click Link.</p>", "OK", ""); return;
      }
      const range = sel.getRangeAt(0);
      let url = await ask("Add a link", '<p>Paste the web address:</p><input id="link-url" placeholder="https://…">', "Add link");
      if (!url) return;
      url = url.trim();
      if (!/^(https?:\/\/|mailto:|\/)/i.test(url)) url = "https://" + url;
      box.focus(); sel.removeAllRanges(); sel.addRange(range);
      document.execCommand("createLink", false, url);
    } else { box.focus(); document.execCommand(b.dataset.cmd); }
    saveDraft(); syncMini();
  });
  function syncMini() {
    document.querySelectorAll(".mini-bar button[data-cmd]").forEach((b) => {
      if (b.dataset.cmd !== "link") { try { b.classList.toggle("on", document.queryCommandState(b.dataset.cmd)); } catch {} }
    });
  }
  document.addEventListener("selectionchange", () => { if (!$("compose").hidden) syncMini(); });

  // Photo: drag, drop or click. Big phone photos are shrunk before upload.
  const drop = $("drop");
  drop.addEventListener("click", () => $("photo-file").click());
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("photo-file").click(); } });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) takePhoto(f); });
  $("photo-file").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) takePhoto(f); });
  $("remove-photo").addEventListener("click", () => { setPhoto(null); saveDraft(); });

  async function takePhoto(file) {
    if (!file.type.startsWith("image/")) { $("compose-error").textContent = "That file isn't a photo. Choose a JPG or PNG."; return; }
    $("drop-text").textContent = "Getting the photo ready…";
    try {
      setPhoto({ dataURL: await shrink(file, 1600) });
      $("compose-error").textContent = "";
      saveDraft();
      $("f-alt").focus();
    } catch { $("drop-text").textContent = "Click to add a photo"; $("compose-error").textContent = "That photo couldn't be opened. Try a different one, or take a screenshot of it."; }
  }
  function shrink(file, max) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        resolve(c.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }
  function setPhoto(p) {
    photo = p;
    const src = p ? p.dataURL || p.url : "";
    $("photo-preview").hidden = !p;
    if (p) $("photo-preview").src = src; else $("photo-preview").removeAttribute("src");
    $("drop-text").hidden = !!p;
    $("drop-text").textContent = "Click to add a photo";
    drop.classList.toggle("has-photo", !!p);
    $("photo-tools").hidden = !p;
    if (!p) $("f-alt").value = "";
  }

  function collect() {
    const title = $("f-title").value.trim();
    const body = $("f-body").innerHTML.trim();
    if (!title) return { error: "Give the post a title (step 1).", focus: "f-title" };
    if (!textOf(body)) return { error: "Write something in the post (step 4).", focus: "f-body" };
    if (!$("f-date").value) return { error: "Pick a date (step 2).", focus: "f-date" };
    return { title, date: $("f-date").value, body, alt: $("f-alt").value.trim() };
  }

  $("preview-btn").addEventListener("click", () => {
    const d = collect();
    if (d.error) { $("compose-error").textContent = d.error; $(d.focus).focus(); return; }
    const img = photo ? `<img class="post-photo" src="${esc(photo.dataURL || photo.url)}" alt="">` : "";
    const doc = `<!doctype html><html class="js"><head><base href="/"><link rel="stylesheet" href="/assets/css/style.css"><style>body{padding:30px 0;background:#d6d8db}</style></head><body><div class="wrap"><article class="post"><time>${niceDate(d.date)}</time><div><h2>${esc(d.title)}</h2>${img}<div class="post-body">${d.body}</div></div></article></div></body></html>`;
    ask("This is how it will look", `<iframe sandbox="allow-same-origin" srcdoc="${esc(doc)}"></iframe>`, "Looks good", "", true);
  });

  $("publish").addEventListener("click", async () => {
    const d = collect();
    $("compose-error").textContent = "";
    if (d.error) { $("compose-error").textContent = d.error; $(d.focus).focus(); return; }
    if (photo && !d.alt) { $("compose-error").textContent = "Say what's in the photo (under the photo), so everyone can understand it."; $("f-alt").focus(); return; }
    const ok = await ask(editing ? "Save your changes?" : "Publish this post?", `<p><b>${esc(d.title)}</b> will go on the News page for everyone to see.</p>`, editing ? "Save changes" : "Publish");
    if (!ok) return;
    const btn = $("publish");
    btn.disabled = true;
    try {
      if (photo?.dataURL) {
        btn.textContent = "Uploading photo…";
        const up = await call("upload", { method: "POST", body: JSON.stringify({ filename: "news-photo.jpg", data: photo.dataURL.split(",")[1] }) });
        photo = { url: up.url };
      }
      btn.textContent = editing ? "Saving…" : "Publishing…";
      const payload = { ...d, image: photo?.url || "", id: editing?.id };
      await call("news", { method: editing ? "PUT" : "POST", body: JSON.stringify(payload) });
      if (!editing) { try { localStorage.removeItem(DRAFT); } catch {} }
      news = null; loadNews().catch(() => {});
      $("done-title").textContent = editing ? "Changes saved" : "Published!";
      show("done");
    } catch (err) {
      handle(err, $("compose-error"));
    } finally { btn.disabled = false; btn.textContent = editing ? "Save changes" : "Publish post"; }
  });

  /* ---------- page editor (full access) ---------- */
  const HEADING_CLASS = { h1: "t-page", h2: "t-section", h3: "t-card" };
  let current = null, doc = null, main = null, savedHTML = "", pageDirty = false, selectedImg = null;

  function openEditor(path) {
    if (!owner()) return navigate("dash");
    const sel = $("page");
    sel.innerHTML = me.pages.map((p) => `<option value="${p}">${PAGE_NAMES[p] || p}</option>`).join("");
    if (me.pages.includes(path)) sel.value = path;
    show("editor");
    loadPage(sel.value);
  }
  function setStatus(text, kind) { const s = $("status"); s.textContent = text; s.className = "status" + (kind ? " " + kind : ""); }
  function setDirty(v) { pageDirty = v; $("save").disabled = !v; setStatus(v ? "Unsaved changes" : "All changes saved", v ? "dirty" : ""); }

  $("page").addEventListener("change", async (e) => {
    if (pageDirty && !(await ask("Switch pages?", "<p>Your changes to this page haven't been saved and will be lost.</p>", "Switch", "Stay"))) { e.target.value = current.path; return; }
    pageDirty = false;
    route = "pages/" + e.target.value;
    history.replaceState(null, "", "#" + route);
    loadPage(e.target.value);
  });

  const EDIT_CSS = `
    .explode { height: auto !important; }
    .explode-stage { position: relative !important; height: auto !important; overflow: visible !important; padding: 150px 0 80px; }
    .explode-stage canvas, .callouts, .spec-card, .hero-hint, .backdrop, .vignette, .robot-loading { display: none !important; }
    .hero-copy { position: relative !important; transform: none !important; inset: auto !important; max-width: 680px; margin-left: var(--pad); opacity: 1 !important; }
    .viewer canvas { display: none; }
    .site-header { position: absolute !important; }
    [data-split] *, .reveal { opacity: 1 !important; transform: none !important; }
    main[contenteditable] { outline: none; caret-color: #1f55c9; }
    main p:hover, main h1:hover, main h2:hover, main h3:hover, main li:hover, main td:hover, main th:hover, main a:hover { outline: 1px dashed rgba(31, 85, 201, 0.45); outline-offset: 3px; }
    img.bbx-selected { outline: 3px solid #1f55c9 !important; outline-offset: 2px; }
    a { cursor: text; }`;

  async function loadPage(path) {
    setStatus("Loading…"); $("save").disabled = true;
    try {
      const page = await call("page?path=" + encodeURIComponent(path));
      current = { path, sha: page.sha };
      here("Editing the " + (PAGE_NAMES[path] || path) + " page");
      $("view").href = "/" + (path === "index.html" ? "" : path.replace(/\.html$/, ""));
      const html = page.html
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
        .replace(/<base\b[^>]*>/gi, "")
        .replace(/<head>/i, `<head><base href="/"><style>${EDIT_CSS}</style>`);
      const frame = $("doc");
      frame.onload = () => wireDocument(frame);
      frame.srcdoc = html;
    } catch (e) { setStatus(e.message, "bad"); if (e.status === 401) showLogin("You were logged out. Log in again."); }
  }
  function wireDocument(frame) {
    doc = frame.contentDocument;
    main = doc.querySelector("main");
    if (!main) { setStatus("This page has nothing to edit.", "bad"); return; }
    main.contentEditable = "true";
    try { doc.execCommand("defaultParagraphSeparator", false, "p"); doc.execCommand("styleWithCSS", false, false); } catch {}
    savedHTML = serialize();
    setDirty(false);
    doc.addEventListener("input", () => setDirty(serialize() !== savedHTML));
    doc.addEventListener("keydown", keys);
    doc.addEventListener("click", (e) => {
      if (e.target.closest("a")) e.preventDefault();
      selectImage(e.target.tagName === "IMG" ? e.target : null);
    });
    doc.addEventListener("selectionchange", syncRibbon);
  }
  function selectImage(img) {
    if (selectedImg) selectedImg.classList.remove("bbx-selected");
    selectedImg = img;
    if (img) img.classList.add("bbx-selected");
  }
  function serialize() {
    const clone = main.cloneNode(true);
    clone.querySelectorAll("[contenteditable]").forEach((el) => el.removeAttribute("contenteditable"));
    clone.querySelectorAll("img[data-src]").forEach((img) => { img.setAttribute("src", img.dataset.src); img.removeAttribute("data-src"); });
    clone.querySelectorAll(".bbx-selected").forEach((el) => { el.classList.remove("bbx-selected"); if (!el.className) el.removeAttribute("class"); });
    return clone.innerHTML;
  }
  function exec(cmd, value) {
    if (!doc) return;
    doc.defaultView.focus();
    doc.execCommand(cmd, false, value);
    setDirty(serialize() !== savedHTML);
    syncRibbon();
  }
  document.querySelector(".ribbon").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-ecmd]");
    if (!b) return;
    const cmd = b.dataset.ecmd;
    if (cmd === "link") return pageLink();
    if (cmd === "image") return $("image-file").click();
    exec(cmd);
  });
  $("block").addEventListener("change", (e) => {
    const tag = e.target.value;
    exec("formatBlock", `<${tag}>`);
    const node = doc.getSelection()?.anchorNode;
    const el = node && (node.nodeType === 1 ? node : node.parentElement)?.closest("h1,h2,h3,p");
    if (el && HEADING_CLASS[tag]) el.className = HEADING_CLASS[tag];
    else if (el && tag === "p") el.removeAttribute("class");
    setDirty(serialize() !== savedHTML);
  });
  function syncRibbon() {
    if (!doc) return;
    for (const b of document.querySelectorAll(".ribbon button[data-ecmd]")) {
      if (["bold", "italic", "underline", "insertUnorderedList", "insertOrderedList"].includes(b.dataset.ecmd)) {
        try { b.classList.toggle("on", doc.queryCommandState(b.dataset.ecmd)); } catch {}
      }
    }
    const node = doc.getSelection()?.anchorNode;
    const el = node && (node.nodeType === 1 ? node : node.parentElement)?.closest("h1,h2,h3,p");
    $("block").value = el ? el.tagName.toLowerCase() : "p";
  }
  async function pageLink() {
    const sel = doc?.getSelection();
    if (!sel || sel.isCollapsed) { setStatus("Select some text first, then click Link.", "bad"); return; }
    const range = sel.getRangeAt(0);
    const existing = sel.anchorNode?.parentElement?.closest("a")?.getAttribute("href") || "";
    const url = await ask("Link to", `<p>A web address, or a page like /team:</p><input id="link-url" value="${esc(existing)}" placeholder="https://…">`, "Add link");
    if (!url) return;
    doc.defaultView.focus(); sel.removeAllRanges(); sel.addRange(range);
    exec("createLink", url.trim());
  }
  $("image-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setStatus("Uploading image…");
    try {
      const dataURL = await shrink(file, 2000);
      const { url } = await call("upload", { method: "POST", body: JSON.stringify({ filename: file.name.replace(/\.[^.]+$/, ".jpg"), data: dataURL.split(",")[1] }) });
      const alt = (await ask("Describe the image", '<p>A few words about what is in it:</p><input id="alt-in">', "Add image")) || "";
      if (selectedImg) { selectedImg.src = dataURL; selectedImg.dataset.src = url; selectedImg.alt = alt; }
      else {
        const box = doc.getSelection()?.anchorNode?.parentElement?.closest(".photo");
        const html = `<img src="${dataURL}" data-src="${url}" alt="${esc(alt)}">`;
        if (box) box.innerHTML = html; else exec("insertHTML", html);
      }
      setDirty(true);
      setStatus("Image added. Save to publish it.", "dirty");
    } catch (err) { setStatus(err.message, "bad"); }
  });
  async function savePage() {
    if (!pageDirty || !current) return;
    $("save").disabled = true; setStatus("Saving…");
    try {
      const html = serialize();
      const r = await call("page", { method: "PUT", body: JSON.stringify({ path: current.path, sha: current.sha, main: html }) });
      current.sha = r.sha; savedHTML = html; pageDirty = false;
      setStatus("Saved. Live on the site in about a minute.");
    } catch (e) { setStatus(e.message, "bad"); $("save").disabled = false; if (e.status === 401) showLogin("You were logged out. Log in again."); }
  }
  $("save").addEventListener("click", savePage);
  function keys(e) {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); if (!$("editor").hidden) savePage(); else if (!$("compose").hidden) $("publish").click(); }
    if (mod && e.key.toLowerCase() === "k" && !$("editor").hidden) { e.preventDefault(); pageLink(); }
  }
  document.addEventListener("keydown", keys);
  addEventListener("beforeunload", (e) => { if (pageDirty) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- outreach map pins (everyone) ---------- */
  const KIND_NAMES = { c: "Team connect", m: "Team we mentored", w: "Workshop or visit", a: "App download" };
  let pinMap = null, pinList = [], pinSha = null, draft = null, draftStart = "";
  let draftCity = null; // the app user this new pin is for, ticked off when it is saved
  const pinJSON = (p) => JSON.stringify(p && { k: p.k, name: p.name, place: p.place, date: p.date, lat: p.lat, lon: p.lon });
  const pinDirty = () => !!draft && pinJSON(readForm()) !== draftStart;

  async function openPins() {
    show("pins");
    showPinList();
    loadCities();
    if (!pinMap) {
      const mod = await import("/assets/js/reach.js");
      pinMap = mod.createMap($("pin-map"), {
        fallbackZoom: 1500, // without the street map, still zoom in far enough to place pins
        draggable: (p) => p === draft,
        onSelect: (p, list) => { if (draft) return; if (p) editPin(pinList.find((x) => x.id === p.id)); else if (list) $("pin-list").querySelector(`[data-id="${list[0].id}"]`)?.scrollIntoView({ block: "center" }); },
        onDrag: () => {},
      });
    }
    if (pins) { pinList = pins.pins; pinSha = pins.sha; renderPins(); } // instant, from the dashboard's copy
    else $("pin-list").innerHTML = '<li class="muted">Loading pins…</li>';
    try {
      const r = await loadPins();
      if (draft || $("pins").hidden) return; // don't disturb someone already editing a pin
      pinList = r.pins; pinSha = r.sha;
      renderPins();
    } catch (err) { if (pins) return; $("pin-list").innerHTML = ""; const li = document.createElement("li"); li.className = "error"; $("pin-list").append(li); handle(err, li); }
  }
  function renderPins() {
    pinMap.setPins(draft ? [...pinList.filter((p) => p.id !== draft.id), draft] : pinList);
    if (draft) return;
    const order = { c: 0, m: 1, w: 2, a: 3 };
    const sorted = pinList.slice().sort((a, b) => order[a.k] - order[b.k] || a.name.localeCompare(b.name));
    $("pin-list").innerHTML = sorted.length ? sorted.map((p) => `
      <li class="item" data-id="${esc(p.id)}">
        <span class="rm-chip k-${p.k}" aria-hidden="true"></span>
        <div><div class="t">${esc(p.name)}</div><div class="d">${esc(KIND_NAMES[p.k])}${p.place ? ", " + esc(p.place) : ""}${p.date ? ", " + esc(p.date) : ""}</div></div>
        <div class="row-actions">
          <button type="button" class="ghost" data-pin-edit="${esc(p.id)}">Edit</button>
          <button type="button" class="ghost" data-pin-del="${esc(p.id)}">Remove</button>
        </div>
      </li>`).join("") : '<li class="muted">No pins yet. Search for a place above to add the first one.</li>';
  }
  function showPinList() {
    draft = draftCity = null;
    $("pin-list-view").hidden = false; $("pin-form-view").hidden = true;
    $("results-new").hidden = true; $("pin-search-new").value = "";
    if (pinMap) renderPins();
  }
  $("pin-list").addEventListener("click", async (e) => {
    const ed = e.target.closest("[data-pin-edit]"), del = e.target.closest("[data-pin-del]");
    if (ed) editPin(pinList.find((p) => p.id === ed.dataset.pinEdit));
    if (del) removePin(pinList.find((p) => p.id === del.dataset.pinDel), del);
  });

  // One click on an app user: find their city and fill in the pin, ready to check and save
  $("city-list").addEventListener("click", async (e) => {
    const add = e.target.closest("[data-city]"), del = e.target.closest("[data-city-del]");
    const c = cities.cities.find((x) => x.id === Number(add?.dataset.city || del?.dataset.cityDel));
    if (!c) return;
    if (del) {
      if (!(await ask("Remove this one?", `<p><b>${esc(c.city)}</b> will leave the list without a pin. Use this for jokes and typos.</p>`, "Remove", "Keep it"))) return;
      try { await call("cities?id=" + c.id, { method: "DELETE" }); await loadCities(); }
      catch (err) { ask("Couldn't remove it", `<p>${esc(err.message)}</p>`, "OK", ""); }
      return;
    }
    add.disabled = true;
    const f = (await findPlaces(c.city).catch(() => []))[0];
    add.disabled = false;
    if ($("pins").hidden || draft) return; // they went somewhere else while it searched
    const d = new Date(c.at);
    const pin = { id: "p" + Date.now().toString(36), k: "a", name: "App download", place: f ? placeName(f) : "", date: `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`, lat: f ? +(+f.lat).toFixed(5) : 20, lon: f ? +(+f.lon).toFixed(5) : 78 };
    editPin(pin, true, c);
    if (f) pinMap.focus(pin.lat, pin.lon, zoomFor(f)); else { pinMap.world(); $("pin-search-move").value = c.city; }
    $("pin-from").innerHTML = `They typed: <b>${esc(c.city)}</b><br>${f ? `We found: ${esc(f.display_name)}<br><button type="button" class="primary">Looks right, add it</button>` : "We couldn't find that. Search for a place nearby in step 1, or cancel and remove it."}`;
  });

  $("pin-from").addEventListener("click", (e) => { if (e.target.closest("button")) $("pin-save").click(); }); // saves without scrolling down

  function editPin(p, fresh, city = null) {
    draft = { ...p }; draftCity = city;
    $("pin-from").hidden = !city;
    $("pin-form-title").textContent = fresh ? "New pin" : "Edit pin";
    $("pin-save").textContent = fresh ? "Add pin to the map" : "Save changes";
    $("pin-remove").hidden = !!fresh;
    $("pin-list-view").hidden = true; $("pin-form-view").hidden = false;
    $("results-move").hidden = true; $("pin-search-move").value = "";
    $("pin-error").textContent = "";
    document.querySelectorAll('input[name="pin-k"]').forEach((r) => (r.checked = r.value === draft.k));
    $("pin-name").value = draft.name || "";
    $("pin-place").value = draft.place || "";
    $("pin-date").value = draft.date || "";
    draftStart = fresh ? "" : pinJSON(draft);
    renderPins();
    pinMap.focus(draft.lat, draft.lon, 14);
    (fresh ? $("pin-name") : $("pin-name")).focus({ preventScroll: true });
  }
  function readForm() {
    if (!draft) return null;
    draft.k = document.querySelector('input[name="pin-k"]:checked')?.value || "";
    draft.name = $("pin-name").value.trim();
    draft.place = $("pin-place").value.trim();
    draft.date = $("pin-date").value.trim();
    return draft;
  }
  document.querySelectorAll('input[name="pin-k"]').forEach((r) => r.addEventListener("change", () => { readForm(); renderPins(); }));
  $("pin-cancel").addEventListener("click", async () => {
    if (pinDirty() && !(await ask("Throw away this pin?", "<p>Your changes to this pin haven't been saved.</p>", "Throw away", "Keep editing"))) return;
    showPinList();
  });

  async function savePins(list, message, city) {
    const r = await call("pins", { method: "PUT", body: JSON.stringify({ pins: list, sha: pinSha, message, city }) });
    pinList = r.pins; pinSha = r.sha; pins = { pins: r.pins, sha: r.sha };
  }
  $("pin-save").addEventListener("click", async () => {
    const d = readForm();
    $("pin-error").textContent = "";
    if (!d.k) { $("pin-error").textContent = "Pick what kind of pin this is (step 2)."; return; }
    if (!d.name) { $("pin-error").textContent = "Give the pin a name (step 3)."; $("pin-name").focus(); return; }
    if (!d.place) { $("pin-error").textContent = "Give the place a name (step 4)."; $("pin-place").focus(); return; }
    const isNew = !pinList.some((p) => p.id === d.id);
    const list = isNew ? [...pinList, d] : pinList.map((p) => (p.id === d.id ? d : p));
    const btn = $("pin-save"), label = btn.textContent;
    btn.disabled = true; btn.textContent = "Saving…";
    try {
      const forCity = draftCity;
      await savePins(list, `${isNew ? "Add" : "Edit"} map pin: ${d.name}${forCity ? ", " + d.place : ""}`, forCity?.id);
      showPinList();
      if (forCity) loadCities(); // straight on to the next one
      else ask("Saved", `<p><b>${esc(d.name)}</b> will show on the Outreach map in about a minute.</p>`, "OK", "");
    } catch (err) {
      if (err.status === 409) { $("pin-error").textContent = err.message; }
      else handle(err, $("pin-error"));
    } finally { btn.disabled = false; btn.textContent = label; }
  });
  $("pin-remove").addEventListener("click", () => { const p = pinList.find((x) => x.id === draft?.id); if (p) removePin(p, $("pin-remove")); });
  async function removePin(p, btn) {
    if (!p) return;
    const ok = await ask("Remove this pin?", `<p><b>${esc(p.name)}</b> will disappear from the Outreach map.</p>`, "Remove pin", "Keep it");
    if (!ok) return;
    const label = btn.textContent; btn.disabled = true; btn.textContent = "Removing…";
    try { await savePins(pinList.filter((x) => x.id !== p.id), `Remove map pin: ${p.name}`); showPinList(); }
    catch (err) { ask("Couldn't remove it", `<p>${esc(err.message)}</p>`, "OK", ""); }
    finally { btn.disabled = false; btn.textContent = label; }
  }

  // Place search (OpenStreetMap). Results go in a list; picking one drops or moves the pin there.
  let lastSearch = 0;
  async function findPlaces(q) {
    const wait = 1100 - (Date.now() - lastSearch); // OpenStreetMap asks for at most one search a second
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastSearch = Date.now();
    const r = await fetch("https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q, format: "jsonv2", limit: "6", addressdetails: "1", "accept-language": "en" }));
    if (!r.ok) throw new Error();
    return r.json();
  }
  async function searchPlaces(inputId) {
    const input = $(inputId), out = $(inputId === "pin-search-new" ? "results-new" : "results-move");
    const q = input.value.trim();
    if (q.length < 2) { input.focus(); return; }
    out.hidden = false; out.innerHTML = '<li class="muted">Searching…</li>';
    try {
      const found = await findPlaces(q);
      if (!found.length) { out.innerHTML = '<li class="muted">Nothing found. Try a bigger place nearby, like the city, then drag the pin.</li>'; return; }
      out.innerHTML = found.map((f, i) => `<li><button type="button" data-hit="${i}"><strong>${esc(placeName(f))}</strong><span>${esc(f.display_name)}</span></button></li>`).join("");
      out.onclick = (e) => {
        const b = e.target.closest("[data-hit]");
        if (!b) return;
        const f = found[+b.dataset.hit], lat = +(+f.lat).toFixed(5), lon = +(+f.lon).toFixed(5);
        out.hidden = true;
        if (inputId === "pin-search-new") {
          editPin({ id: "p" + Date.now().toString(36), k: "", name: "", place: placeName(f), date: "", lat, lon }, true);
          pinMap.focus(lat, lon, zoomFor(f));
        } else {
          readForm();
          draft.lat = lat; draft.lon = lon;
          $("pin-place").value = draft.place = placeName(f);
          renderPins();
          pinMap.focus(lat, lon, zoomFor(f));
        }
      };
    } catch { out.innerHTML = '<li class="error">The place search isn\'t answering. Wait a few seconds and try again.</li>'; }
  }
  // How far to zoom for a search result: close for an address, wider for a whole city
  function zoomFor(f) {
    const [s, n, w, e] = (f.boundingbox || []).map(Number);
    const size = Math.max(n - s, e - w);
    return size > 0 ? Math.max(10, Math.min(16, Math.log2(420 / size))) : 14;
  }
  // A short place name for visitors: "Pune", "Matunga, Mumbai", "Astana, Kazakhstan", "Fremont, California, USA"
  function placeName(f) {
    const a = f.address || {};
    const city = a.city || a.town || a.village || a.municipality || a.city_district || a.county || a.state_district || "";
    const local = a.suburb || a.neighbourhood || a.quarter || "";
    const parts = [];
    if (local && city && local !== city) parts.push(local);
    parts.push(city || f.name || (f.display_name || "").split(",")[0]);
    if (a.country_code === "us" && a.state) parts.push(a.state);
    if (a.country_code && a.country_code !== "in") parts.push(a.country_code === "us" ? "USA" : a.country_code === "gb" ? "UK" : a.country);
    return parts.filter(Boolean).join(", ");
  }
  document.querySelectorAll("[data-search]").forEach((b) => b.addEventListener("click", () => searchPlaces(b.dataset.search)));
  document.querySelectorAll(".pin-search").forEach((i) => i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); searchPlaces(i.id); } }));

  /* ---------- start ---------- */
  call("me").then(() => enter()).catch((e) => showLogin(e.status === 401 ? "" : e.message));
})();
