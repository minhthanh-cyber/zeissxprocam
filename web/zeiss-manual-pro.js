/* ZEISS PRO v1.3.4 ? Pro ISO, Shutter Speed (SS) & EV Hardware + Photometric Engine (Zero UI change) */
(function () {
  const trackStateMap = new WeakMap();
  let applySeq = 0;

  function getTrackState(track) {
    if (!track) return { failed: {}, caps: null, lastApplied: null };
    let st = trackStateMap.get(track);
    if (!st) {
      let caps = {};
      try {
        caps = typeof track.getCapabilities === "function" ? (track.getCapabilities() || {}) : {};
      } catch (e) {
        caps = {};
      }
      st = { failed: {}, caps, lastApplied: null, inFlight: false, queued: null };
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
    if (num > 0 && isFinite(num)) return num;
    return 0.01;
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
    // W3C ImageCapture / Chromium Android dung don vi 100 micro-giay (1s = 10000)
    const raw = cap.max <= 35 ? sec : (sec * 10000);
    return clampStep(raw, cap);
  }

  function computePhotometricFilter(p, hw) {
    const mode = String((p && p.mode) || "AUTO").toUpperCase();
    const isCinema = Boolean(p && p.isCinema);
    let stopDelta = 0;
    let contrast = 1.0;
    let saturate = 1.0;
    let sepia = 0;
    let hue = 0;

    // 1. Bu sang EV (ho tro ca BASIC / AUTO / P / S)
    const ev = Number((p && p.ev) || 0);
    if (!hw.ev && Math.abs(ev) >= 0.05 && mode !== "M" && !isCinema) {
      stopDelta += ev * 0.65;
    }

    // 2. Bu sang ISO tay khi phan cung khong ap duoc ISO that
    const useManualIso = !p.isoAuto && Number(p.iso) > 0 && (mode !== "AUTO" || isCinema);
    if (!hw.iso && useManualIso) {
      const isoVal = Math.max(50, Number(p.iso) || 200);
      stopDelta += Math.log2(isoVal / 200) * 0.42;
      if (isoVal >= 1600) {
        contrast *= isoVal >= 3200 ? 1.07 : 1.035;
        saturate *= 0.96;
      }
    }

    // 3. Bu sang toc do man trap SS khi phan cung khong ap duoc exposureTime that
    const useManualShutter = (mode === "S" || mode === "M" || isCinema) && Boolean(p && p.shutter);
    if (!hw.shutter && useManualShutter) {
      const sec = parseShutterSeconds(p.shutter);
      const refSec = 0.01; // Moc chuan 1/100s
      const ssStops = Math.max(-2.6, Math.min(2.6, Math.log2(sec / refSec)));
      stopDelta += ssStops * 0.36;
      if (sec <= 1 / 1000) contrast *= 1.03;
    }

    // 4. Can bang trang co ban (se duoc nang cap sau o Buoc 4)
    if (!hw.wb && p && p.wbKelvin && !p.wbAuto) {
      const k = Number(p.wbKelvin) || 5500;
      const diff = (k - 5500) / 1000;
      if (diff > 0) {
        sepia = Math.min(0.28, diff * 0.085);
        saturate *= (1 + Math.min(0.14, diff * 0.04));
      } else if (diff < 0) {
        hue = Math.max(-14, diff * 4.5);
        saturate *= (1 + Math.min(0.12, Math.abs(diff) * 0.03));
      }
    }

    // Chuyen doi stop EV sang duong cong do sang tu nhien (tranh chay trang hoac den kich)
    const clampedStops = Math.max(-2.2, Math.min(2.2, stopDelta));
    const brightness = Math.max(0.32, Math.min(2.15, Math.pow(1.32, clampedStops)));

    // Neu dang phoi sang cao, giam nhe contrast de bao ve vung sang
    if (clampedStops > 0.9) contrast *= 0.96;
    if (clampedStops < -0.9) contrast *= 1.04;

    const parts = [];
    if (Math.abs(brightness - 1) > 0.015) parts.push("brightness(" + brightness.toFixed(3) + ")");
    if (Math.abs(contrast - 1) > 0.012) parts.push("contrast(" + contrast.toFixed(3) + ")");
    if (Math.abs(saturate - 1) > 0.012) parts.push("saturate(" + saturate.toFixed(3) + ")");
    if (sepia > 0.008) parts.push("sepia(" + sepia.toFixed(3) + ")");
    if (Math.abs(hue) > 0.5) parts.push("hue-rotate(" + hue.toFixed(1) + "deg)");

    // Giu tuong thich mo rong mau sac cho Buoc 4
    if (window.ZeissColorBalance && typeof window.ZeissColorBalance.buildCssParts === "function") {
      const extra = window.ZeissColorBalance.buildCssParts(p, hw);
      if (extra) parts.push(extra);
    }

    return parts.join(" ");
  }

  async function runHardwareSteps(track, st, steps, seq, params) {
    if (!track || track.readyState !== "live" || typeof track.applyConstraints !== "function") return;
    st.inFlight = true;
    let changedFallback = false;

    try {
      for (let i = 0; i < steps.length; i++) {
        if (seq !== applySeq) break;
        const item = steps[i];
        try {
          await track.applyConstraints({ advanced: [item.adv] });
        } catch (err) {
          // Ghi nhan phan cung khong ho tro key nay de chuyen ngay sang bu quang hoc muot
          if (item.key) {
            st.failed[item.key] = true;
            changedFallback = true;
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
      // Neu phan cung tu choi ISO/SS/EV, cap nhat ngay bo loc kinh ngam khong doi nguoi dung xoay lai
      if (changedFallback && window.__ZeissCore && window.__ZeissCore.State) {
        const hwNow = evaluateHwFlags(st, params);
        const newFilter = computePhotometricFilter(params, hwNow);
        window.__ZeissCore.State.manualFilter = newFilter;
        const vid = window.__ZeissCore.Camera && window.__ZeissCore.Camera.video;
        if (vid && typeof window.__zeissReapplyZoom === "function") {
          try { window.__zeissReapplyZoom(); } catch (e) {}
        } else if (vid) {
          vid.style.filter = newFilter;
        }
      }
    }
  }

  function evaluateHwFlags(st, p) {
    const caps = st.caps || {};
    const failed = st.failed || {};
    const mode = String((p && p.mode) || "AUTO").toUpperCase();
    const isCinema = Boolean(p && p.isCinema);
    const hasManualIso = !p.isoAuto && Number(p.iso) > 0 && (mode !== "AUTO" || isCinema);
    const hasManualShutter = (mode === "S" || mode === "M" || isCinema) && Boolean(p && p.shutter);
    const hasEv = Math.abs(Number((p && p.ev) || 0)) >= 0.05 && mode !== "M" && !isCinema;

    return {
      iso: Boolean(hasManualIso && caps.iso && typeof caps.iso.min === "number" && !failed.iso),
      shutter: Boolean(hasManualShutter && caps.exposureTime && typeof caps.exposureTime.min === "number" && !failed.shutter),
      ev: Boolean(hasEv && caps.exposureCompensation && typeof caps.exposureCompensation.min === "number" && !failed.ev),
      wb: Boolean(p && !p.wbAuto && p.wbKelvin && caps.colorTemperature && typeof caps.colorTemperature.min === "number" && !failed.wb),
      focus: Boolean(p && p.focusManual && caps.focusDistance && typeof caps.focusDistance.min === "number" && !failed.focus)
    };
  }

  function applyManualControlsPro(track, p) {
    const params = p || {};
    const st = getTrackState(track);
    const caps = st.caps || {};
    const failed = st.failed || {};
    const mode = String(params.mode || "AUTO").toUpperCase();
    const isCinema = Boolean(params.isCinema);

    const wantManualIso = !params.isoAuto && Number(params.iso) > 0 && (mode !== "AUTO" || isCinema);
    const wantManualShutter = (mode === "S" || mode === "M" || isCinema) && Boolean(params.shutter);
    const wantManualExp = (wantManualShutter || (wantManualIso && (mode === "M" || isCinema)));
    const wantEv = mode !== "M" && !isCinema;

    const steps = [];
    const expModes = Array.isArray(caps.exposureMode) ? caps.exposureMode : [];

    // 1. Exposure Mode + Shutter + ISO (tach lop an toan de 1 thong so khong lam hong thong so kia)
    if (wantManualExp) {
      const manualAdv = {};
      if (expModes.includes("manual") && !failed.exposureMode) {
        manualAdv.exposureMode = "manual";
      }
      if (wantManualShutter && caps.exposureTime && typeof caps.exposureTime.min === "number" && !failed.shutter) {
        const sec = parseShutterSeconds(params.shutter);
        const et = toHardwareExposureTime(sec, caps.exposureTime);
        if (et !== null) {
          steps.push({ key: "shutter", adv: Object.assign({}, manualAdv, { exposureTime: et }) });
        }
      }
      if (wantManualIso && caps.iso && typeof caps.iso.min === "number" && !failed.iso) {
        const isoVal = clampStep(Number(params.iso), caps.iso);
        steps.push({ key: "iso", adv: Object.assign({}, manualAdv, { iso: isoVal }) });
      }
    } else {
      // Che do tu dong (BASIC / AUTO / P)
      if (expModes.includes("continuous") && !failed.exposureMode) {
        steps.push({ key: "exposureMode", adv: { exposureMode: "continuous" } });
      }
      if (wantEv && caps.exposureCompensation && typeof caps.exposureCompensation.min === "number" && !failed.ev) {
        const evVal = clampStep(Number(params.ev || 0), caps.exposureCompensation);
        steps.push({ key: "ev", adv: { exposureCompensation: evVal } });
      }
      // P mode chon ISO tay
      if (wantManualIso && caps.iso && typeof caps.iso.min === "number" && !failed.iso) {
        const isoVal = clampStep(Number(params.iso), caps.iso);
        steps.push({ key: "iso", adv: { iso: isoVal } });
      }
    }

    // 2. White Balance (Kelvin)
    const wbModes = Array.isArray(caps.whiteBalanceMode) ? caps.whiteBalanceMode : [];
    if (params.wbAuto) {
      if (wbModes.includes("continuous") && !failed.wb) {
        steps.push({ key: "wbAuto", adv: { whiteBalanceMode: "continuous" } });
      }
    } else if (params.wbKelvin && caps.colorTemperature && typeof caps.colorTemperature.min === "number" && !failed.wb) {
      const wbAdv = { colorTemperature: clampStep(Number(params.wbKelvin), caps.colorTemperature) };
      if (wbModes.includes("manual")) wbAdv.whiteBalanceMode = "manual";
      steps.push({ key: "wb", adv: wbAdv });
    }

    // 3. Focus Distance (MF)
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

    // 4. Flash / Torch
    if (caps.torch && typeof params.torch === "boolean") {
      steps.push({ key: "torch", adv: { torch: params.torch } });
    }

    // Chay hang doi last-write-wins tranh chong lenh khi xoay nhanh
    if (track && steps.length) {
      applySeq++;
      const mySeq = applySeq;
      if (st.inFlight) {
        st.queued = { track, steps, seq: mySeq, params };
      } else {
        runHardwareSteps(track, st, steps, mySeq, params);
      }
    }

    const hwApplied = evaluateHwFlags(st, params);
    st.lastApplied = hwApplied;
    const cssFilter = computePhotometricFilter(params, hwApplied);
    return { hwApplied, cssFilter };
  }

  // Nang cap thang vao window.ZeissManualControl
  window.ZeissManualControl = {
    applyToTrack: applyManualControlsPro,
    buildVisualFilter: computePhotometricFilter
  };

  window.ZeissExposureEngine = {
    parseShutterSeconds,
    getCapabilities(track) {
      return getTrackState(track).caps || {};
    },
    getLiveStatus(track) {
      const st = getTrackState(track);
      const settings = track && typeof track.getSettings === "function" ? (track.getSettings() || {}) : {};
      return {
        caps: st.caps,
        failed: st.failed,
        lastApplied: st.lastApplied,
        settings
      };
    }
  };

  // Cham nhanh truc tiep vao gia tri SS / ISO tren thanh thong so day cua Photo Pro (khong doi giao dien)
  document.addEventListener("DOMContentLoaded", () => {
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
          c.showToast("\u0110\u00E3 chuy\u1EC3n sang ch\u1EBF \u0111\u1ED9 S (\u01AFu ti\u00EAn m\u00E0n tr\u1EADp)");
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
