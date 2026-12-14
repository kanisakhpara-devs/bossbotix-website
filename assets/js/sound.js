// BossBotix sound: real UI samples (Kenney, CC0) and a quiet generative score made with Tone.js.
// Nothing loads until someone turns sound on. Browsers only allow audio after a click or key
// press on each page, so after a page change the sound wakes up on the first click.
window.createBBXSound = function createSound({ store, button }) {
  const SAMPLES = {
    hover: { v: -20 }, click: { v: -10 }, tick: { v: -14 }, notch: { v: -16 }, ready: { v: -10 },
    toggle: { v: -8 }, focus: { v: -12 }, open: { v: -12 }, clunk: { v: -8 }, lens: { v: -12 },
  };
  let on = store.get("bbx-sound") === "on";
  let T = null;            // the Tone module, once loaded
  let ready = false, loading = null;
  let players, master, music = null;
  let lastHover = 0;

  function loadTone() {
    if (window.Tone) return Promise.resolve(window.Tone);
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "assets/vendor/tone.min.js";
      s.onload = () => resolve(window.Tone);
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  // Must be called from a click or key press.
  function wake() {
    if (!on) return Promise.resolve(false);
    if (ready) { if (T.getContext().state !== "running") T.start(); return Promise.resolve(true); }
    if (loading) return loading;
    loading = loadTone().then(async (Tone) => {
      T = Tone;
      await T.start();
      master = new T.Volume(-2).connect(new T.Limiter(-3).toDestination());
      const urls = {};
      for (const k in SAMPLES) urls[k] = `assets/audio/${k}.mp3`;
      players = new T.Players(urls).connect(master);
      await T.loaded();
      for (const k in SAMPLES) players.player(k).volume.value = SAMPLES[k].v;
      music = makeMusic(T, master);
      ready = true;
      return true;
    }).catch(() => { loading = null; return false; });
    return loading;
  }

  function play(name, { rate = 1, vol = 0 } = {}) {
    if (!on || !ready) return;
    const p = players.player(name);
    p.playbackRate = rate;
    const base = SAMPLES[name].v;
    p.volume.value = base + vol;
    try { p.start(T.now()); } catch {}
  }
  const vary = () => 0.94 + Math.random() * 0.12; // tiny pitch wobble so repeats don't sound robotic

  /* ---------- the score ----------
     A slow pad in D minor (Dm9, Bbmaj7, Fmaj7, C6), a low drone, and a sparse plucked arpeggio.
     Scrolling opens the filter and makes the arpeggio busier; standing still lets it settle. */
  function makeMusic(T, out) {
    const bus = new T.Volume(-60).connect(out);   // starts silent, fades in
    const lowCut = new T.Filter({ frequency: 90, type: "highpass", rolloff: -24 }).connect(bus); // no rumble on headphones
    const reverb = new T.Reverb({ decay: 7, wet: 0.45 }).connect(lowCut);
    const filter = new T.Filter({ frequency: 700, type: "lowpass", rolloff: -24 }).connect(reverb);

    const pad = new T.PolySynth(T.AMSynth, {
      harmonicity: 1.5,
      oscillator: { type: "fatsine", spread: 18, count: 3 },
      envelope: { attack: 2.5, decay: 1, sustain: 0.8, release: 4 },
      modulation: { type: "sine" },
      modulationEnvelope: { attack: 3, decay: 0, sustain: 1, release: 4 },
      volume: -22,
    }).connect(filter);

    const drone = new T.Oscillator({ type: "sine", frequency: "D3", volume: -52 }).connect(new T.Filter(320, "lowpass").connect(reverb));
    const sub = new T.LFO({ frequency: 0.07, min: -56, max: -48 }).connect(drone.volume);

    const delay = new T.PingPongDelay({ delayTime: "8n.", feedback: 0.35, wet: 0.35 }).connect(reverb);
    const pluck = new T.Synth({
      oscillator: { type: "triangle" },
      envelope: { attack: 0.005, decay: 0.35, sustain: 0, release: 0.4 },
      volume: -24,
    }).connect(delay);

    const chords = [["D3", "F3", "A3", "C4", "E4"], ["A#2", "D3", "F3", "A3"], ["F2", "A3", "C4", "E4"], ["C3", "E3", "G3", "A3", "D4"]];
    const notes = [["D4", "F4", "A4", "E5"], ["D4", "F4", "A4", "C5"], ["C4", "E4", "A4", "G4"], ["E4", "G4", "A4", "D5"]];
    let bar = 0, energy = 0;

    T.getTransport().bpm.value = 76;
    new T.Loop((time) => {
      pad.triggerAttackRelease(chords[bar % 4], "1m", time, 0.5);
      bar++;
    }, "1m").start(0);
    new T.Loop((time) => {
      // more scrolling, more notes
      if (Math.random() < 0.08 + energy * 0.7) {
        const set = notes[(bar + 3) % 4];
        pluck.triggerAttackRelease(set[Math.floor(Math.random() * set.length)], "16n", time, 0.3 + energy * 0.4);
      }
    }, "8n").start("1m");

    let started = false;
    return {
      start() {
        if (started) return;
        started = true;
        drone.start(); sub.start();
        T.getTransport().start("+0.05");
        bus.volume.rampTo(-20, 3);
      },
      stop() {
        bus.volume.rampTo(-60, 0.6);
        setTimeout(() => { if (!on) { T.getTransport().pause(); drone.stop(); sub.stop(); started = false; } }, 700);
      },
      // progress 0..1 down the page, speed in px per frame
      scroll(progress, speed) {
        energy += (Math.min(1, Math.abs(speed) / 40) - energy) * 0.15;
        filter.frequency.rampTo(500 + progress * 1400 + energy * 1600, 0.3);
      },
      settle() { energy *= 0.9; },
    };
  }

  /* ---------- button ---------- */
  function sync() {
    if (!button) return;
    button.setAttribute("aria-pressed", String(on));
    button.setAttribute("aria-label", on ? "Turn sound off" : "Turn sound on");
    button.querySelector(".label").textContent = on ? "Sound on" : "Sound off";
  }
  button?.addEventListener("click", async () => {
    on = !on;
    store.set("bbx-sound", on ? "on" : "off");
    sync();
    if (on) { if (await wake()) { play("toggle"); music.start(); } }
    else if (ready) music.stop();
  });
  sync();

  // After a page change the sound is "on" but asleep until the first click or key.
  const firstGesture = () => { if (on) wake().then((ok) => ok && music.start()); };
  ["pointerdown", "keydown", "touchend"].forEach((ev) => addEventListener(ev, firstGesture, { once: true, capture: true }));
  setInterval(() => music && music.settle(), 200);

  return {
    get on() { return on; },
    hover() { const t = performance.now(); if (t - lastHover > 70) { lastHover = t; play("hover", { rate: vary() }); } },
    click: () => play("click", { rate: vary() }),
    tick: () => play("tick", { rate: vary() }),
    notch: () => play("notch", { rate: vary(), vol: -2 }),
    focus: () => play("focus"),
    lens: () => play("lens"),
    clunk: (back) => play("clunk", { rate: back ? 1.15 : 0.85 }),
    boot: () => play("ready"),
    whoosh() {
      if (!on || !ready) return;
      play("open", { rate: 0.8 });
      const n = new T.Noise("pink");
      const f = new T.Filter({ frequency: 300, type: "bandpass", Q: 1.4 });
      const g = new T.Gain(0).connect(master);
      n.connect(f); f.connect(g);
      const now = T.now();
      f.frequency.setValueAtTime(300, now); f.frequency.exponentialRampToValueAtTime(3200, now + 0.45);
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.09, now + 0.12); g.gain.linearRampToValueAtTime(0, now + 0.5);
      n.start(now); n.stop(now + 0.55);
      setTimeout(() => { n.dispose(); f.dispose(); g.dispose(); }, 900);
    },
    scroll(progress, speed) { if (ready && on && music) music.scroll(progress, speed); },
  };
};
