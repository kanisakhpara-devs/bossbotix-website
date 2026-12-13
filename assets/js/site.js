// BossBotix site-wide behaviour: smooth scroll, reveals, kinetic headlines,
// custom cursor, boot intro, page transitions, sound, and live FTCScout stats.
(function () {
  "use strict";

  const root = document.documentElement;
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

  /* ---------- Sound (off by default) ---------- */
  const sound = (BBX.sound = (function () {
    let ctx = null;
    let on = store.get("bbx-sound") === "on";
    const btn = document.querySelector("[data-sound-toggle]");
    const ensure = () => {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume();
      return ctx;
    };
    function blip(freq, dur, type, vol) {
      if (!on) return;
      const c = ensure(), o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, c.currentTime);
      o.frequency.exponentialRampToValueAtTime(freq * 0.6, c.currentTime + dur);
      g.gain.setValueAtTime(vol, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + dur);
    }
    function whoosh() {
      if (!on) return;
      const c = ensure(), len = c.sampleRate * 0.5;
      const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      f.type = "bandpass"; f.Q.value = 1.2;
      f.frequency.setValueAtTime(300, c.currentTime);
      f.frequency.exponentialRampToValueAtTime(2600, c.currentTime + 0.4);
      g.gain.value = 0.12;
      src.buffer = buf; src.connect(f).connect(g).connect(c.destination); src.start();
    }
    function sync() {
      if (!btn) return;
      btn.setAttribute("aria-pressed", String(on));
      btn.setAttribute("aria-label", on ? "Turn sound off" : "Turn sound on");
      btn.querySelector(".label").textContent = on ? "Sound on" : "Sound off";
    }
    btn?.addEventListener("click", () => {
      on = !on; store.set("bbx-sound", on ? "on" : "off"); sync();
      if (on) { ensure(); blip(880, 0.12, "sine", 0.05); }
    });
    sync();
    return {
      tick: () => blip(1400, 0.05, "square", 0.015),
      hover: () => blip(2200, 0.03, "sine", 0.012),
      whoosh,
      boot: () => blip(420, 0.25, "triangle", 0.04),
    };
  })());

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
    if (el.hasAttribute("data-split-now")) return; // played after boot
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

  /* ---------- Custom cursor ---------- */
  if (finePointer && !reduced) {
    root.classList.add("has-cursor");
    const ring = Object.assign(document.createElement("div"), { className: "cursor" });
    const dot = Object.assign(document.createElement("div"), { className: "cursor-dot" });
    const label = Object.assign(document.createElement("div"), { className: "cursor-label" });
    document.body.append(ring, dot, label);
    const rx = gsap.quickTo(ring, "x", { duration: 0.45, ease: "power3" });
    const ry = gsap.quickTo(ring, "y", { duration: 0.45, ease: "power3" });
    const lx = gsap.quickTo(label, "x", { duration: 0.45, ease: "power3" });
    const ly = gsap.quickTo(label, "y", { duration: 0.45, ease: "power3" });
    gsap.set([ring, dot], { opacity: 0 });
    let seen = false;
    addEventListener("pointermove", (e) => {
      if (!seen) { seen = true; gsap.to([ring, dot], { opacity: 1, duration: 0.3 }); gsap.set(ring, { x: e.clientX, y: e.clientY }); }
      gsap.set(dot, { x: e.clientX, y: e.clientY });
      rx(e.clientX); ry(e.clientY); lx(e.clientX); ly(e.clientY);
    });
    const hoverables = "a, button, [data-cursor], input[type=range]";
    document.addEventListener("pointerover", (e) => {
      const t = e.target.closest(hoverables);
      if (!t) return;
      ring.classList.add("hover");
      label.innerHTML = t.dataset.cursor ? `<span class="tape">${t.dataset.cursor}</span>` : "";
      label.style.opacity = t.dataset.cursor ? 1 : 0;
      sound.hover();
    });
    document.addEventListener("pointerout", (e) => {
      const t = e.target.closest(hoverables);
      if (!t || (e.relatedTarget && t.contains(e.relatedTarget))) return;
      ring.classList.remove("hover"); label.style.opacity = 0;
    });
    document.addEventListener("pointerleave", () => gsap.to([ring, dot], { opacity: 0 }));
    document.addEventListener("pointerenter", () => gsap.to([ring, dot], { opacity: 1 }));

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
    sound.whoosh();
    if (nativeVT || reduced) return; // the browser animates it, or motion is off
    e.preventDefault();
    gsap.set(wipe, { transformOrigin: "bottom" });
    gsap.to(wipe, {
      scaleY: 1, duration: 0.55, ease: "expo.inOut",
      onComplete: () => { store.sset("bbx-wipe", "1"); location.href = url.href; },
    });
  });
  addEventListener("pageshow", (e) => { if (e.persisted) gsap.set(wipe, { scaleY: 0 }); });

  /* ---------- Boot intro (first visit per browser session) ---------- */
  function playHero() {
    heads.filter((h) => h.hasAttribute("data-split-now")).forEach((h) => h._play && h._play());
  }
  if (root.classList.contains("booting")) {
    store.sset("bbx-booted", "1");
    const boot = document.createElement("div");
    boot.className = "boot";
    boot.setAttribute("aria-hidden", "true");
    boot.innerHTML = `<div class="boot-inner"><span class="plate">33829</span><div class="boot-log"></div><div class="boot-bar"><i></i></div></div>`;
    document.body.appendChild(boot);
    const log = boot.querySelector(".boot-log");
    const lines = ["Battery connected", "Control Hub online", "Limelight sees the AprilTags", "Flywheel spinning up", "Ready to drive"];
    // Timers, not the GSAP ticker, so a slow first frame can't skip the intro.
    const bar = boot.querySelector(".boot-bar i");
    const step = 260, total = lines.length * step;
    const timers = [];
    let done = false;
    bar.style.transition = `width ${total}ms cubic-bezier(0.45, 0, 0.55, 1)`;
    requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.width = "100%")));
    lines.forEach((l, i) => timers.push(setTimeout(() => {
      log.insertAdjacentHTML("beforeend", `<div>${l} <span class="ok">ok</span></div>`);
      sound.tick();
    }, i * step)));
    function finish() {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      root.classList.remove("booting");
      gsap.to(boot, { yPercent: -100, duration: 0.9, ease: "expo.inOut", onComplete: () => boot.remove() });
      sound.boot();
      setTimeout(playHero, 250);
      ScrollTrigger.refresh();
    }
    timers.push(setTimeout(finish, total + 350));
    boot.addEventListener("click", finish);
  } else {
    playHero();
  }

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
