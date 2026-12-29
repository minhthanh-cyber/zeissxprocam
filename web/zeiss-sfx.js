/* ZEISS PRO v1.3.0 ? Sony Alpha Mechanical Dual-Curtain Shutter SFX & Haptic (#6) */
(function () {
  const SFX_KEY = "zeiss_sfx_mode_v1";
  const MODES = ["alpha", "soft", "off"];
  const LABELS = {
    alpha: "Sony Alpha c\u01A1 kh\u00ED",
    soft: "\u00CAm nh\u1EB9",
    off: "T\u1EAFt"
  };

  let ctx = null;
  let noiseBuf = null;
  let mode = localStorage.getItem(SFX_KEY) || "alpha";
  if (!MODES.includes(mode)) mode = "alpha";

  function ensureAudio() {
    if (mode === "off") return null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) ctx = new AC();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      if (!noiseBuf && ctx) {
        const len = Math.floor(ctx.sampleRate * 0.08);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.012));
        }
      }
      return ctx;
    } catch (e) {
      return null;
    }
  }

  function triggerNativeSfx(name) {
    try {
      if (window.ZeissNative && typeof window.ZeissNative.playSfx === "function") {
        window.ZeissNative.playSfx(name, mode);
        return true;
      }
    } catch (e) {}
    return false;
  }

  function fireCurtain(ac, when, gainVal, bpFreq, thumpFreq, dur) {
    // Lop click co khi sac
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(bpFreq, when);
    bp.Q.setValueAtTime(2.6, when);
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.001, when);
    ng.gain.exponentialRampToValueAtTime(gainVal, when + 0.003);
    ng.gain.exponentialRampToValueAtTime(0.0008, when + dur);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(ac.destination);
    src.start(when);
    src.stop(when + dur + 0.005);

    // Lop than may co khi tram chac
    const osc = ac.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(thumpFreq, when);
    osc.frequency.exponentialRampToValueAtTime(58, when + dur);
    const og = ac.createGain();
    og.gain.setValueAtTime(gainVal * 0.55, when);
    og.gain.exponentialRampToValueAtTime(0.0008, when + dur);
    osc.connect(og);
    og.connect(ac.destination);
    osc.start(when);
    osc.stop(when + dur + 0.005);
  }

  function playShutter(isBurst) {
    if (mode === "off") return;
    try {
      if (window.ZeissNative && typeof window.ZeissNative.triggerShutterHaptic === "function") { window.ZeissNative.triggerShutterHaptic(mode === "alpha" ? 18 : 10); } else if (navigator.vibrate) { navigator.vibrate(mode === "alpha" ? 16 : 9); }
    } catch (e) {}
    if (triggerNativeSfx(isBurst ? "shutter_burst" : "shutter_single")) return;

    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime + 0.002;
    const g = mode === "alpha" ? 0.62 : 0.24;
    // Nhip 1: Dong rem truoc
    fireCurtain(ac, now, g, mode === "alpha" ? 2350 : 1800, 210, 0.026);
    // Nhip 2: Tra rem sau dac trung Sony Alpha (~50ms sau)
    fireCurtain(ac, now + (isBurst ? 0.036 : 0.052), g * 0.82, mode === "alpha" ? 3600 : 2400, 155, 0.028);
  }

  function playAfBeep() {
    if (mode === "off") return;
    if (triggerNativeSfx("af_beep")) return;
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime + 0.002;
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(2640, now);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(mode === "alpha" ? 0.09 : 0.045, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  function playRec(starting) {
    if (mode === "off") return;
    try {
      if (navigator.vibrate) navigator.vibrate(starting ? 18 : [12, 30, 12]);
    } catch (e) {}
    if (triggerNativeSfx(starting ? "rec_start" : "rec_stop")) return;
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime + 0.002;
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(starting ? 980 : 1240, now);
    osc.frequency.setValueAtTime(starting ? 1320 : 880, now + 0.055);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  function cycleMode() {
    const idx = (MODES.indexOf(mode) + 1) % MODES.length;
    mode = MODES[idx];
    localStorage.setItem(SFX_KEY, mode);
    if (mode !== "off") playAfBeep();
    return mode;
  }

  // Mo khoa AudioContext ngay cu cham dau tien tren iOS/Chrome
  ["pointerdown", "touchstart", "keydown"].forEach((ev) => {
    window.addEventListener(ev, () => { ensureAudio(); }, { once: true, passive: true });
  });

  window.ZeissSfx = {
    playShutter,
    playAfBeep,
    playRec,
    cycleMode,
    getMode: () => mode,
    getLabel: () => LABELS[mode] || LABELS.alpha
  };
})();
