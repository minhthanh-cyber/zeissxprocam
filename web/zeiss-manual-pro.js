/* ZEISS PRO v1.3.7 ? Verified Hardware + Instant 0ms Photometric ISO/EV/SS & 7 ZEISS Color Filters (#2) */
(function () {
  const FILTER_KEY = "zeiss_active_filter_v1";
  const FILTERS = [
    { id: "natural",  label: "G\u1ED1c (ZEISS Natural)", css: "" },
    { id: "vivid",    label: "ZEISS Vivid", css: "contrast(1.1) saturate(1.26)" },
    { id: "textured", label: "ZEISS Textured", css: "contrast(1.18) saturate(0.9) brightness(0.97)" },
    { id: "kodak",    label: "Phim Kodak Gold", css: "contrast(1.07) saturate(1.16) sepia(0.18) hue-rotate(-4deg)" },
    { id: "bw",       label: "\u0110en tr\u1EAFng Leica", css: "grayscale(1) contrast(1.24) brightness(1.02)" },
    { id: "cine",     label: "\u0110i\u1EC7n \u1EA3nh Cine", css: "contrast(1.13) saturate(0.86) hue-rotate(-9deg)" },
    { id: "warm",     label: "N\u1EAFng \u1EA5m Sunset", css: "contrast(1.06) saturate(1.2) sepia(0.24)" }
  ];

  let activeFilterId = localStorage.getItem(FILTER_KEY) || "natural";
  if (!FILTERS.some((f) => f.id === activeFilterId)) activeFilterId = "natural";

  function getActiveFilterObj() {
    return FILTERS.find((f) => f.id === activeFilterId) || FILTERS[0];
  }

  function triggerVisualRefresh() {
    const c = window.__ZeissCore;
    if (!c) return;
    if (c.Camera && typeof c.Camera.applyHardwareParams === "function") {
      c.Camera.applyHardwareParams();
    } else if (typeof c.syncParamsAndSession === "function") {
      c.syncParamsAndSession();
    }
  }

  window.ZeissFilterEngine = {
    list: () => FILTERS.slice(),
    getActiveId: () => activeFilterId,
    getActiveLabel: () => getActiveFilterObj().label,
    getActiveCssFilter: () => getActiveFilterObj().css,
    setFilter(id) {
      if (!FILTERS.some((f) => f.id === id)) return;
      activeFilterId = id;
      localStorage.setItem(FILTER_KEY, id);
      triggerVisualRefresh();
    },
    cycleFilter() {
      const idx = (FILTERS.findIndex((f) => f.id === activeFilterId) + 1) % FILTERS.length;
      activeFilterId = FILTERS[idx].id;
      localStorage.setItem(FILTER_KEY, activeFilterId);
      triggerVisualRefresh();
      const c = window.__ZeissCore;
      if (c && typeof c.showToast === "function") {
        c.showToast("B\u1ED9 l\u1ECDc: " + FILTERS[idx].label);
      }
      return FILTERS[idx];
    }
  };

  const trackStateMap = new WeakMap();
  let applySeq = 0;

  function getTrackState(track) {
    if (!track) return { failed: {}, verified: {}, caps: {} };
    let st = trackStateMap.get(track);
    if (!st) {
      let caps = {};
      try {
        caps = typeof track.getCapabilities === "function" ? (track.getCapabilities() || {}) : {};
      } catch (e) { caps = {}; }
      st = { failed: {}, verified: {}, caps, inFlight: false, queued: null };
      trackStateMap.set(track, st);
    }
    return st;
  }

  function parseShutterSeconds(shutterStr) {
    const raw = String(shutterStr || "1/100").trim();
    if (raw.includes("/")) {
      const parts = raw.split("/");
      const a = Number(parts[0]);
      const b = Number(parts[1]);
      if (a > 0 && b > 0) return a / b;
    }
    const clean = raw.replace(/["'sS]/g, "").trim();
    const num = Number(clean);
    return (num > 0 && isFinite(num)) ? num : 0.01;
  }

  function clampStep(val, cap) {
    if (!cap || typeof cap.min !== "number" || typeof cap.max !== "number") return val;
    let v = Math.max(cap.min, Math.min(cap.max, val));
    if (typeof cap.step === "number" && cap.step > 0) {
      v = cap.min + Math.round((v - cap.min) / cap.step) * cap.step;
      v = Math.max(cap.min, Math.min(cap.max, v));
    }
    return Number(v.toFixed(4));
  }

  function toHardwareExposureTime(sec, cap) {
    if (!cap || typeof cap.min !== "number" || typeof cap.max !== "number") return null;
    const raw = cap.max <= 35 ? sec : (sec * 10000);
    return clampStep(raw, cap);
  }

  function evaluateVerifiedHw(st) {
    const v = (st && st.verified) || {};
    const f = (st && st.failed) || {};
    return {
      iso: Boolean(v.iso && !f.iso),
      shutter: Boolean(v.shutter && !f.shutter),
      ev: Boolean(v.ev && !f.ev),
      wb: Boolean(v.wb && !f.wb),
      focus: Boolean(v.focus && !f.focus)
    };
  }

  function computePhotometricFilter(p, hw) {
    const params = p || {};
    const mode = String(params.mode || "AUTO").toUpperCase();
    const isCinema = Boolean(params.isCinema || params.view === "cinema");
    const isBasic = Boolean(params.view === "basic");

    let stopDelta = 0;
    let contrast = 1.0;
    let saturate = 1.0;
    let sepia = 0;
    let hue = 0;

    // 1. EV hoat dong o ca BASIC, AUTO, P, S
    const ev = Number(params.ev || 0);
    if (!hw.ev && Math.abs(ev) >= 0.05 && (isBasic || (mode !== "M" && !isCinema))) {
      stopDelta += ev * 0.72;
    }

    // 2. ISO tay (hoat dong o Photo Pro P/S/M & Cinema Pro)
    const useManualIso = !isBasic && !params.isoAuto && Number(params.iso) > 0 && (mode !== "AUTO" || isCinema);
    if (!hw.iso && useManualIso) {
      const isoVal = Math.max(50, Number(params.iso) || 200);
      stopDelta += Math.log2(isoVal / 200) * 0.48;
      if (isoVal >= 1600) {
        contrast *= isoVal >= 3200 ? 1.08 : 1.04;
        saturate *= 0.95;
      }
    }

    // 3. Man trap SS (S / M / Cinema Pro)
    const useManualShutter = !isBasic && (mode === "S" || mode === "M" || isCinema) && Boolean(params.shutter);
    if (!hw.shutter && useManualShutter) {
      const sec = parseShutterSeconds(params.shutter);
      const ssStops = Math.max(-2.6, Math.min(2.6, Math.log2(sec / 0.01)));
      stopDelta += ssStops * 0.38;
      if (sec <= 1 / 1000) contrast *= 1.03;
    }

    // 4. Can bang trang Kelvin
    if (!hw.wb && params.wbKelvin && !params.wbAuto) {
      const k = Number(params.wbKelvin) || 5500;
      const diff = (k - 5500) / 1000;
      if (diff > 0) {
        sepia = Math.min(0.32, diff * 0.095);
        saturate *= (1 + Math.min(0.16, diff * 0.045));
      } else if (diff < 0) {
        hue = Math.max(-16, diff * 5.0);
        saturate *= (1 + Math.min(0.12, Math.abs(diff) * 0.03));
      }
    }

    const clampedStops = Math.max(-2.4, Math.min(2.4, stopDelta));
    const brightness = Math.max(0.28, Math.min(2.35, Math.pow(1.36, clampedStops)));
    if (clampedStops > 0.9) contrast *= 0.96;
    if (clampedStops < -0.9) contrast *= 1.04;

    const parts = [];
    if (Math.abs(brightness - 1) > 0.012) parts.push("brightness(" + brightness.toFixed(3) + ")");
    if (Math.abs(contrast - 1) > 0.01) parts.push("contrast(" + contrast.toFixed(3) + ")");
    if (Math.abs(saturate - 1) > 0.01) parts.push("saturate(" + saturate.toFixed(3) + ")");
    if (sepia > 0.008) parts.push("sepia(" + sepia.toFixed(3) + ")");
    if (Math.abs(hue) > 0.4) parts.push("hue-rotate(" + hue.toFixed(1) + "deg)");

    return parts.join(" ");
  }

  function refreshVideoFilterLive(st, params) {
    const c = window.__ZeissCore;
    if (!c || !c.State) return;
    const hwNow = evaluateVerifiedHw(st);
    c.State.manualFilter = computePhotometricFilter(params, hwNow);
    const vid = (c.Camera && c.Camera.video) || document.getElementById("camVideo");
    if (vid) {
      const parts = [];
      if (c.State.manualFilter) parts.push(c.State.manualFilter);
      const fCss = window.ZeissFilterEngine ? window.ZeissFilterEngine.getActiveCssFilter() : "";
      if (fCss) parts.push(fCss);
      vid.style.filter = parts.join(" ") || "none";
    }
  }

  async function runHardwareSteps(track, st, steps, seq, params) {
    if (!track || track.readyState !== "live" || typeof track.applyConstraints !== "function") return;
    st.inFlight = true;
    let verificationChanged = false;

    try {
      for (let i = 0; i < steps.length; i++) {
        if (seq !== applySeq) break;
        const item = steps[i];
        try {
          await track.applyConstraints({ advanced: [item.adv] });
          if (item.verifyProp && typeof track.getSettings === "function") {
            const cur = track.getSettings() || {};
            const actual = cur[item.verifyProp];
            const req = item.adv[item.verifyProp];
            if (typeof actual === "number" && typeof req === "number") {
              const moved = Math.abs(actual - req) <= (item.tol || 0.25);
              if (Boolean(st.verified[item.key]) !== moved) {
                st.verified[item.key] = moved;
                verificationChanged = true;
              }
            } else if (st.verified[item.key]) {
              st.verified[item.key] = false;
              verificationChanged = true;
            }
          }
        } catch (err) {
          if (item.key) {
            st.failed[item.key] = true;
            if (st.verified[item.key]) {
              st.verified[item.key] = false;
              verificationChanged = true;
            }
          }
        }
      }
    } finally {
      st.inFlight = false;
      if (st.queued) {
        const next = st.queued;
        st.queued = null;
        runHardwareSteps(next.track, st, next.steps, next.seq, next.params);
        return;
      }
      if (verificationChanged) refreshVideoFilterLive(st, params);
    }
  }

  function applyManualControlsPro(track, p) {
    const params = Object.assign({}, p || {});
    if (window.__ZeissCore && window.__ZeissCore.State) {
      const S = window.__ZeissCore.State;
      params.view = S.view;
      params.isCinema = S.view === "cinema";
      params.ev = Number(S.pp.ev || 0);
      if (S.view !== "cinema") {
        params.mode = S.pp.mode;
        params.isoAuto = Boolean(S.pp.isoAuto);
      }
    }

    const st = getTrackState(track);
    const caps = st.caps || {};
    const failed = st.failed || {};
    const mode = String(params.mode || "AUTO").toUpperCase();
    const isCinema = Boolean(params.isCinema);
    const isBasic = Boolean(params.view === "basic");

    const wantManualIso = !isBasic && !params.isoAuto && Number(params.iso) > 0 && (mode !== "AUTO" || isCinema);
    const wantManualShutter = !isBasic && (mode === "S" || mode === "M" || isCinema) && Boolean(params.shutter);
    const wantManualExp = wantManualShutter || (wantManualIso && (mode === "M" || isCinema));
    const wantEv = isBasic || (mode !== "M" && !isCinema);

    const steps = [];
    const expModes = Array.isArray(caps.exposureMode) ? caps.exposureMode : [];

    if (wantManualExp) {
      const manualAdv = {};
      if (expModes.includes("manual") && !failed.exposureMode) manualAdv.exposureMode = "manual";
      if (wantManualShutter && caps.exposureTime && typeof caps.exposureTime.min === "number" && !failed.shutter) {
        const et = toHardwareExposureTime(parseShutterSeconds(params.shutter), caps.exposureTime);
        if (et !== null) {
          steps.push({ key: "shutter", verifyProp: "exposureTime", tol: Math.max(5, Math.abs(et) * 0.25), adv: Object.assign({}, manualAdv, { exposureTime: et }) });
        }
      }
      if (wantManualIso && caps.iso && typeof caps.iso.min === "number" && !failed.iso) {
        const isoVal = clampStep(Number(params.iso), caps.iso);
        steps.push({ key: "iso", verifyProp: "iso", tol: Math.max(30, isoVal * 0.25), adv: Object.assign({}, manualAdv, { iso: isoVal }) });
      }
    } else {
      if (expModes.includes("continuous") && !failed.exposureMode) {
        steps.push({ key: "exposureMode", adv: { exposureMode: "continuous" } });
      }
      if (wantEv && caps.exposureCompensation && typeof caps.exposureCompensation.min === "number" && !failed.ev) {
        const evVal = clampStep(Number(params.ev || 0), caps.exposureCompensation);
        steps.push({ key: "ev", verifyProp: "exposureCompensation", tol: 0.25, adv: { exposureCompensation: evVal } });
      }
      if (wantManualIso && caps.iso && typeof caps.iso.min === "number" && !failed.iso) {
        const isoVal = clampStep(Number(params.iso), caps.iso);
        steps.push({ key: "iso", verifyProp: "iso", tol: Math.max(30, isoVal * 0.25), adv: { iso: isoVal } });
      }
    }

    const wbModes = Array.isArray(caps.whiteBalanceMode) ? caps.whiteBalanceMode : [];
    if (params.wbAuto) {
      if (wbModes.includes("continuous") && !failed.wb) steps.push({ key: "wbAuto", adv: { whiteBalanceMode: "continuous" } });
    } else if (params.wbKelvin && caps.colorTemperature && typeof caps.colorTemperature.min === "number" && !failed.wb) {
      const ct = clampStep(Number(params.wbKelvin), caps.colorTemperature);
      const wbAdv = { colorTemperature: ct };
      if (wbModes.includes("manual")) wbAdv.whiteBalanceMode = "manual";
      steps.push({ key: "wb", verifyProp: "colorTemperature", tol: 350, adv: wbAdv });
    }

    const focusModes = Array.isArray(caps.focusMode) ? caps.focusMode : [];
    if (params.focusManual && caps.focusDistance && typeof caps.focusDistance.min === "number" && !failed.focus) {
      const fNorm = Math.max(0, Math.min(1, Number(params.focusDist != null ? params.focusDist : 0.5)));
      const fVal = clampStep(caps.focusDistance.min + (caps.focusDistance.max - caps.focusDistance.min) * fNorm, caps.focusDistance);
      const fAdv = { focusDistance: fVal };
      if (focusModes.includes("manual")) fAdv.focusMode = "manual";
      steps.push({ key: "focus", adv: fAdv });
    } else if (!params.focusManual && focusModes.includes("continuous")) {
      steps.push({ key: "focusAuto", adv: { focusMode: "continuous" } });
    }

    if (caps.torch && typeof params.torch === "boolean") {
      steps.push({ key: "torch", adv: { torch: params.torch } });
    }

    if (track && steps.length) {
      applySeq++;
      const mySeq = applySeq;
      if (st.inFlight) st.queued = { track, steps, seq: mySeq, params };
      else runHardwareSteps(track, st, steps, mySeq, params);
    }

    const hwApplied = evaluateVerifiedHw(st);
    const cssFilter = computePhotometricFilter(params, hwApplied);
    return { hwApplied, cssFilter };
  }

  window.ZeissManualControl = {
    applyToTrack: applyManualControlsPro,
    buildVisualFilter: computePhotometricFilter
  };

  function syncFilterLabels() {
    const lbl = window.ZeissFilterEngine.getActiveLabel();
    const a = document.getElementById("bmFilterVal");
    const b = document.getElementById("zpFilterBtn");
    if (a) a.textContent = lbl;
    if (b) b.textContent = lbl;
  }

  function mountFilterMenuRow() {
    const proBox = document.getElementById("zeissProQuickBox");
    if (proBox && !document.getElementById("zpFilterBtn")) {
      const row = document.createElement("div");
      row.className = "zeiss-pro-quick-row";
      row.innerHTML = '<span>B\u1ED9 l\u1ECDc m\u00E0u</span><button type="button" class="zeiss-pro-quick-btn" id="zpFilterBtn"></button>';
      proBox.insertBefore(row, proBox.firstChild);
      row.querySelector("#zpFilterBtn").addEventListener("click", () => {
        window.ZeissFilterEngine.cycleFilter();
        syncFilterLabels();
      });
    }
    syncFilterLabels();
  }

  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(mountFilterMenuRow, 600);
    setTimeout(mountFilterMenuRow, 1300);

    const ssEl = document.getElementById("ppReadoutSs");
    const isoEl = document.getElementById("ppReadoutIso");
    if (ssEl) {
      ssEl.style.cursor = "pointer";
      ssEl.addEventListener("click", () => {
        const c = window.__ZeissCore;
        if (!c || !c.State || c.State.view !== "photo") return;
        if (c.State.pp.mode === "M") {
          c.State.pp.mDialTarget = "SS";
          c.renderAll();
          c.showToast("V\u00F2ng xoay: T\u1ED1c \u0111\u1ED9 m\u00E0n tr\u1EADp (SS)");
        } else if (c.State.pp.mode === "P" || c.State.pp.mode === "AUTO") {
          c.State.pp.mode = "S";
          c.syncParamsAndSession();
          c.renderAll();
        }
      });
    }
    if (isoEl) {
      isoEl.style.cursor = "pointer";
      isoEl.addEventListener("click", () => {
        const c = window.__ZeissCore;
        if (!c || !c.State || c.State.view !== "photo") return;
        if (c.State.pp.mode === "M") {
          c.State.pp.mDialTarget = "ISO";
          c.State.pp.isoAuto = false;
          c.syncParamsAndSession();
          c.renderAll();
          c.showToast("V\u00F2ng xoay: Ch\u1EC9nh tay ISO");
        } else if (c.State.pp.mode !== "AUTO") {
          const fnIso = document.getElementById("fnIso");
          if (fnIso) fnIso.click();
        }
      });
    }
  });
})();
