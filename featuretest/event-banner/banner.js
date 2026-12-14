// Competition banner. Add one line to any page:
//   <script type="module" src="/featuretest/event-banner/banner.js"></script>
// It looks up BossBotix's events on FTCScout and shows a strip above the header:
//   during an event:     "Competing now at <event>, <city>"  with a link to live results
//   up to 30 days before: "Next: <event> in 12 days"
//   otherwise:            nothing
// No dates to type in and nothing to remove afterwards.
// For testing, add ?banner=live or ?banner=soon to the address.
const TEAM = 33829, API = "https://api.ftcscout.org/rest/v1";
const SOON_DAYS = 30;

const css = `
.bbx-banner { position: relative; z-index: 60; display: flex; justify-content: center; align-items: center; gap: 12px; flex-wrap: wrap;
  padding: 10px 16px; font: 600 15px "Barlow", system-ui, sans-serif; color: #2a2e33; background: #ffd83d; text-align: center; }
.bbx-banner.live { background: #d22630; color: #fff; }
.bbx-banner .dot { width: 9px; height: 9px; border-radius: 50%; background: currentColor; animation: bbx-pulse 1.2s ease-in-out infinite; }
.bbx-banner a { color: inherit; text-underline-offset: 3px; }
.bbx-banner .count { font: 800 18px "Barlow Condensed", sans-serif; font-variant-numeric: tabular-nums; }
.bbx-banner button { all: unset; cursor: pointer; padding: 0 6px; font-size: 18px; line-height: 1; opacity: 0.7; }
.bbx-banner button:focus-visible { outline: 2px solid currentColor; }
@keyframes bbx-pulse { 50% { opacity: 0.25; } }
@media (prefers-reduced-motion: reduce) { .bbx-banner .dot { animation: none; } }`;

function today() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function day(iso) { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); }
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function get(path) {
  const key = "ftcscout:" + path;
  try { const c = JSON.parse(localStorage.getItem(key) || "null"); if (c && Date.now() - c.t < 3 * 3600e3) return c.d; } catch {}
  const r = await fetch(API + path); if (!r.ok) throw new Error(r.status);
  const d = await r.json();
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d })); } catch {}
  return d;
}

async function findEvent() {
  const test = new URLSearchParams(location.search).get("banner");
  if (test === "live") return { mode: "live", name: "C. V. Raman West India Regional", city: "Mumbai", code: "INPUQ", season: 2025, start: today(), end: today() };
  if (test === "soon") { const s = today(); s.setDate(s.getDate() + 12); return { mode: "soon", name: "India Championship", city: "Gurugram", code: "INCMP", season: 2025, start: s, end: s }; }
  const now = today(), y = now.getFullYear(), season = now.getMonth() >= 8 ? y : y - 1;
  let list = [];
  for (const s of [season, season + 1]) {
    try {
      const evs = await get(`/teams/${TEAM}/events/${s}`);
      const infos = await Promise.all(evs.map((e) => get(`/events/${s}/${e.eventCode}`).catch(() => null)));
      list.push(...infos.filter(Boolean).map((i) => ({ name: i.name, city: i.city, code: i.code, season: s, start: day(i.start), end: day(i.end) })));
    } catch {}
  }
  const live = list.find((e) => e.start <= now && now <= e.end);
  if (live) return { ...live, mode: "live" };
  const next = list.filter((e) => e.start > now).sort((a, b) => a.start - b.start)[0];
  if (next && (next.start - now) / 864e5 <= SOON_DAYS) return { ...next, mode: "soon" };
  return null;
}

(async () => {
  const ev = await findEvent().catch(() => null);
  if (!ev) return;
  const key = `bbx-banner-hide:${ev.code}:${ev.mode}`;
  try { if (sessionStorage.getItem(key)) return; } catch {}
  const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
  const bar = document.createElement("div");
  bar.className = "bbx-banner" + (ev.mode === "live" ? " live" : "");
  bar.setAttribute("role", "status");
  const link = `https://ftcscout.org/events/${ev.season}/${encodeURIComponent(ev.code)}`;
  if (ev.mode === "live") {
    bar.innerHTML = `<span class="dot" aria-hidden="true"></span><span>We're competing right now at <b>${esc(ev.name)}</b>, ${esc(ev.city)}.</span><a href="${link}" target="_blank" rel="noopener">Follow live results</a>`;
  } else {
    const days = Math.round((ev.start - today()) / 864e5);
    bar.innerHTML = `<span>Next competition: <b>${esc(ev.name)}</b>, ${esc(ev.city)}</span><span class="count">${days === 1 ? "tomorrow" : `in ${days} days`}</span>`;
  }
  const close = document.createElement("button");
  close.type = "button"; close.setAttribute("aria-label", "Hide this message"); close.textContent = "×";
  close.addEventListener("click", () => { bar.remove(); try { sessionStorage.setItem(key, "1"); } catch {} });
  bar.appendChild(close);
  document.body.prepend(bar);
})();
