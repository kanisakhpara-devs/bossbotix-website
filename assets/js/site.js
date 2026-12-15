// BossBotix site-wide behaviour: smooth scroll, reveals, kinetic headlines,
// page transitions and live FTCScout stats.
(function () {
  "use strict";

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const BBX = (window.BBX = window.BBX || {});
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
    sget(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
    sset(k, v) { try { sessionStorage.setItem(k, v); } catch {} },
  };

  gsap.registerPlugin(ScrollTrigger);

  /* ---------- Smooth scroll ---------- */
  let lenis = null;
  if (!reduced) {
    lenis = BBX.lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, smoothWheel: true });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  /* ---------- Header ---------- */
  const header = document.querySelector(".site-header");
  const onScroll = () => header?.classList.toggle("scrolled", scrollY > 30);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  const menuBtn = document.querySelector(".menu-btn");
  const nav = document.querySelector(".nav");
  menuBtn?.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", String(open));
  });

  /* ---------- Kinetic headlines ---------- */
  function split(el) {
    const words = el.textContent.trim().split(/\s+/);
    el.setAttribute("aria-label", el.textContent.trim());
    el.classList.add("split");
    el.innerHTML = words
      .map((w) => `<span class="word" aria-hidden="true">${[...w].map((c) => `<span class="char">${c}</span>`).join("")}</span>`)
      .join(" ");
    return el.querySelectorAll(".char");
  }
  const heads = [...document.querySelectorAll("[data-split]")];
  heads.forEach((el) => {
    if (reduced) return;
    const chars = split(el);
    gsap.set(chars, { yPercent: 115, rotate: 6 });
    el._play = () => gsap.to(chars, { yPercent: 0, rotate: 0, duration: 1.1, ease: "expo.out", stagger: 0.022 });
    if (el.hasAttribute("data-split-now")) return; // played as soon as the page loads, below
    ScrollTrigger.create({ trigger: el, start: "top 88%", once: true, onEnter: el._play });
  });

  /* ---------- Reveals and counters ---------- */
  document.querySelectorAll("[data-reveal]").forEach((el) => {
    if (reduced) return;
    gsap.to(el, {
      opacity: 1, y: 0, duration: 1.1, ease: "expo.out",
      delay: parseFloat(el.dataset.reveal) || 0,
      scrollTrigger: { trigger: el, start: "top 88%", once: true },
    });
  });
  function countUp(el, to) {
    const dec = (String(to).split(".")[1] || "").length;
    if (reduced) { el.textContent = Number(to).toLocaleString("en-IN", { minimumFractionDigits: dec }); return; }
    const o = { v: 0 };
    gsap.to(o, {
      v: Number(to), duration: 1.6, ease: "power3.out",
      onUpdate: () => (el.textContent = o.v.toLocaleString("en-IN", { minimumFractionDigits: dec, maximumFractionDigits: dec })),
    });
  }
  BBX.countUp = countUp;
  document.querySelectorAll("[data-count]").forEach((el) => {
    ScrollTrigger.create({ trigger: el, start: "top 90%", once: true, onEnter: () => countUp(el, el.dataset.count) });
  });

  // Parallax on anything marked data-speed
  if (!reduced) {
    document.querySelectorAll("[data-speed]").forEach((el) => {
      gsap.to(el, { yPercent: -parseFloat(el.dataset.speed) * 30, ease: "none", scrollTrigger: { trigger: el, scrub: true } });
    });
  }

  /* ---------- Magnetic buttons (mouse only) ---------- */
  if (finePointer && !reduced) {
    // Magnetic buttons
    document.querySelectorAll(".magnetic").forEach((el) => {
      const mx = gsap.quickTo(el, "x", { duration: 0.6, ease: "elastic.out(1, 0.4)" });
      const my = gsap.quickTo(el, "y", { duration: 0.6, ease: "elastic.out(1, 0.4)" });
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        mx((e.clientX - r.left - r.width / 2) * 0.35);
        my((e.clientY - r.top - r.height / 2) * 0.35);
      });
      el.addEventListener("pointerleave", () => { mx(0); my(0); });
    });
  }

  /* ---------- Page transitions ---------- */
  const nativeVT = "PageRevealEvent" in window && CSS.supports("view-transition-name: none");
  const wipe = Object.assign(document.createElement("div"), { className: "wipe" });
  document.body.appendChild(wipe);
  if (store.sget("bbx-wipe") === "1" && !reduced) {
    store.sset("bbx-wipe", "0");
    gsap.set(wipe, { scaleY: 1, transformOrigin: "top" });
    gsap.to(wipe, { scaleY: 0, duration: 0.7, ease: "expo.inOut", delay: 0.05 });
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || a.target === "_blank" || a.hasAttribute("download")) return;
    if (url.pathname === location.pathname && url.hash) return;
    if (nativeVT || reduced) return; // the browser animates it, or motion is off
    e.preventDefault();
    gsap.set(wipe, { transformOrigin: "bottom" });
    gsap.to(wipe, {
      scaleY: 1, duration: 0.55, ease: "expo.inOut",
      onComplete: () => { store.sset("bbx-wipe", "1"); location.href = url.href; },
    });
  });
  addEventListener("pageshow", (e) => { if (e.persisted) gsap.set(wipe, { scaleY: 0 }); });

  /* ---------- Hero headline ---------- */
  heads.filter((h) => h.hasAttribute("data-split-now")).forEach((h) => h._play && h._play());

  /* ---------- Live FTC stats from FTCScout ---------- */
  const TEAM = 33829;
  const statEls = document.querySelectorAll("[data-ftc]");
  if (statEls.length) {
    const tag = document.querySelector("[data-ftc-status]");
    const CACHE = "bbx-ftc";
    const fresh = (() => { try { const c = JSON.parse(store.get(CACHE)); return c && Date.now() - c.t < 6 * 3600e3 ? c : null; } catch { return null; } })();
    const apply = (d) => {
      statEls.forEach((el) => {
        const v = d[el.dataset.ftc];
        if (v == null) return;
        el.dataset.count = v;
        if (el.dataset.counted === "1") countUp(el, v);
      });
      if (tag) {
        tag.classList.add("on");
        tag.textContent = `Live from FTCScout, ${d.season}–${String(d.season + 1).slice(2)} season`;
      }
    };
    statEls.forEach((el) => ScrollTrigger.create({ trigger: el, start: "top 90%", once: true, onEnter: () => (el.dataset.counted = "1") }));
    async function quick(season) {
      const r = await fetch(`https://api.ftcscout.org/rest/v1/teams/${TEAM}/quick-stats?season=${season}`);
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      return { season, opr: Math.round(j.tot.value * 10) / 10, rank: j.tot.rank, teams: j.count };
    }
    if (fresh) apply(fresh.d);
    else {
      const now = new Date();
      const season = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1; // FTC seasons start in September
      quick(season).catch(() => quick(season - 1)).then((d) => {
        store.set(CACHE, JSON.stringify({ t: Date.now(), d }));
        apply(d);
      }).catch(() => { /* keep the saved numbers in the page */ });
    }
  }

  document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
  addEventListener("load", () => ScrollTrigger.refresh());
})();
