// Home page: the strip of tape across the top that announces BossingYourBot.
// It unrolls after the page loads, and the X peels it off. Closed once, it stays away in that browser.
(function () {
  "use strict";

  const KEY = "bbx-app-strip";
  const strip = document.querySelector(".strip");
  const seen = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const remember = () => { try { localStorage.setItem(KEY, "1"); } catch {} };
  if (!strip || seen()) return;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;
  const tape = strip.querySelector(".strip-tape");
  const flap = strip.querySelector(".strip-flap");

  // off: how much of the tape is off the page, 0 to 100 % from the right. curl: the widest the loose end gets, px.
  const s = { off: 100, curl: 22 };
  // torn ends, with the right one cut back to where the tape is still stuck
  const TORN = [0, 5, 1, 7, 2, 6, 0];
  const draw = () => {
    const stuck = 100 - s.off;
    const row = (i) => `${(i * 100) / (TORN.length - 1)}%`;
    const right = TORN.map((d, i) => `${s.off > 0 ? `${stuck}%` : `calc(100% - ${d}px)`} ${row(i)}`);
    const left = TORN.map((d, i) => `${d}px ${row(i)}`).reverse();
    tape.style.clipPath = `polygon(${[...right, ...left].join(",")})`;
    flap.style.width = `min(${s.off}%, ${stuck}%, ${s.curl}px)`;
    flap.style.right = `${s.off}%`;
  };

  function show() {
    strip.hidden = false;
    root.classList.add("strip-on");
    if (reduced) { s.off = 0; draw(); return; }
    draw();
    gsap.to(s, { off: 0, duration: 1.1, delay: 0.25, ease: "power2.inOut", onUpdate: draw });
  }
  function close() {
    remember();
    const done = () => { strip.hidden = true; root.classList.remove("strip-on"); };
    if (reduced) return done();
    strip.inert = true;
    gsap.killTweensOf(s);
    s.curl = 170;
    gsap.timeline({ onComplete: done })
      .to(s, { off: 82, duration: 0.75, ease: "power2.in", onUpdate: draw })
      // the last bit lets go and drops
      .to(strip, { y: innerHeight, x: 60, rotation: 24, transformOrigin: "10% 50%", duration: 0.8, ease: "power2.in" });
  }

  strip.querySelector(".strip-close").addEventListener("click", close);
  strip.querySelector("a").addEventListener("click", remember);
  setTimeout(show, 1200); // let the headline play first
})();
