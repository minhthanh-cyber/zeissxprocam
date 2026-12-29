/* ZEISS PRO v1.3.7 ? Gravity Horizon Level (Portrait & Landscape, Photo & Video) + UI Position Lock (#2) */
(function () {
  const LEVEL_KEY = "zeiss_level_on_v1";
  const isIOS = /iP(hone|ad|od)/i.test(navigator.userAgent || "");
  const gSign = isIOS ? -1 : 1;

  let levelEnabled = localStorage.getItem(LEVEL_KEY) !== "0";
  let hasAccel = false;
  let smoothAngle = 0;
  let snapOrient = 0; // 0 (doc), 90 (ngang trai), -90 (ngang phai), 180
  let tiltDeg = 0;
  let isFlat = false;
  let rafPending = false;
  let permRequested = false;

  function normAngle(deg) {
    let a = deg % 360;
    if (a > 180) a -= 360;
    if (a < -180) a += 360;
    return a;
  }

  function shortestDelta(from, to) {
    return normAngle(to - from);
  }

  function updateSnapWithHysteresis(a) {
    const d = Math.abs(shortestDelta(snapOrient, a));
    if (d <= 56) return;
    if (a >= -45 && a < 45) snapOrient = 0;
    else if (a >= 45 && a < 135) snapOrient = 90;
    else if (a <= -45 && a > -135) snapOrient = -90;
    else snapOrient = 180;
  }

  function applyLevelToDom() {
    rafPending = false;
    const balanced = !isFlat && Math.abs(tiltDeg) <= 1.6;
    const uiRot = snapOrient === 180 ? 0 : snapOrient;

    // Chi xoay bieu tuong ben trong nut, giu co dinh 100% vi tri khung & nut
    document.documentElement.style.setProperty("--zeiss-ui-rot", uiRot + "deg");
    document.documentElement.dataset.zeissHoldOrient = String(uiRot);

    const bWrap = document.getElementById("basicHorizonWrap");
    const bLine = document.getElementById("basicHorizonLine");
    const bDeg = document.getElementById("basicHorizonDeg");
    if (bWrap && bLine) {
      bWrap.classList.toggle("hidden", !levelEnabled || isFlat);
      bWrap.classList.toggle("is-level", balanced);
      bWrap.style.transform = "translate(-50%, -50%) rotate(" + uiRot + "deg)";
      const clampedTilt = Math.max(-35, Math.min(35, tiltDeg));
      bLine.style.transform = "rotate(" + (balanced ? 0 : clampedTilt).toFixed(2) + "deg)";
      if (bDeg) bDeg.textContent = balanced ? "0\u00B0" : (Math.round(Math.abs(tiltDeg)) + "\u00B0");
    }

    const ppLine = document.getElementById("ppHorizonLine");
    const ppWrap = document.getElementById("ppHorizonWrap");
    if (ppLine) {
      const clamped = Math.max(-35, Math.min(35, tiltDeg));
      ppLine.style.transform = "rotate(" + (balanced ? 0 : clamped).toFixed(2) + "deg)";
      ppLine.style.background = balanced ? "#34c759" : "";
      ppLine.style.boxShadow = balanced ? "0 0 8px rgba(52,199,89,0.85)" : "";
      if (ppWrap) ppWrap.classList.toggle("is-level", balanced);
    }

    const cpBar = document.getElementById("cpMiniLevelBar");
    if (cpBar) {
      const clamped = Math.max(-30, Math.min(30, tiltDeg));
      cpBar.style.transform = "rotate(" + (balanced ? 0 : clamped).toFixed(2) + "deg)";
      cpBar.style.background = balanced ? "#34c759" : "";
    }
  }

  function scheduleRender() {
    if (!rafPending) {
      rafPending = true;
      requestAnimationFrame(applyLevelToDom);
    }
  }

  function feedRawAngle(rawDeg, flatNow) {
    isFlat = flatNow;
    if (!flatNow) {
      const delta = shortestDelta(smoothAngle, rawDeg);
      smoothAngle = normAngle(smoothAngle + delta * 0.25);
      updateSnapWithHysteresis(smoothAngle);
      tiltDeg = shortestDelta(snapOrient, smoothAngle);
    }
    scheduleRender();
  }

  function onDeviceMotion(e) {
    const acc = e.accelerationIncludingGravity;
    if (!acc || (acc.x == null && acc.y == null)) return;
    const gx = Number(acc.x || 0) * gSign;
    const gy = Number(acc.y || 0) * gSign;
    const gz = Number(acc.z || 0) * gSign;
    if (Math.hypot(gx, gy, gz) < 2.0) return;
    hasAccel = true;

    const xyMag = Math.hypot(gx, gy);
    const flatNow = xyMag < 2.5;
    const rawDeg = (Math.atan2(gx, gy) * 180) / Math.PI;
    feedRawAngle(rawDeg, flatNow);
  }

  function onDeviceOrientation(e) {
    if (hasAccel) return;
    if (e.beta == null && e.gamma == null) return;
    const beta = Number(e.beta || 0);
    const gamma = Number(e.gamma || 0);
    const flatNow = Math.abs(beta) < 15 && Math.abs(gamma) < 15;
    let rawDeg = 0;
    if (Math.abs(gamma) > Math.abs(beta) * 0.85) {
      rawDeg = gamma > 0 ? (90 - beta * 0.6) : (-90 + beta * 0.6);
    } else {
      rawDeg = -gamma;
    }
    feedRawAngle(normAngle(rawDeg), flatNow);
  }

  function lockPortraitOrientation() {
    try {
      if (screen.orientation && typeof screen.orientation.lock === "function") {
        screen.orientation.lock("portrait").catch(() => {});
      }
    } catch (e) {}
  }

  function requestSensorsOnce() {
    if (permRequested) return;
    permRequested = true;
    try {
      if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
        DeviceMotionEvent.requestPermission().catch(() => {});
      }
      if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
        DeviceOrientationEvent.requestPermission().catch(() => {});
      }
    } catch (e) {}
    lockPortraitOrientation();
  }

  function setEnabled(on) {
    levelEnabled = Boolean(on);
    localStorage.setItem(LEVEL_KEY, levelEnabled ? "1" : "0");
    scheduleRender();
    return levelEnabled;
  }

  window.ZeissHorizon = {
    getCaptureRotationDeg: () => (snapOrient === 90 ? -90 : snapOrient === -90 ? 90 : 0),
    getHoldOrient: () => snapOrient,
    getTiltDeg: () => tiltDeg,
    isEnabled: () => levelEnabled,
    toggleEnabled: () => setEnabled(!levelEnabled),
    lockPortrait: lockPortraitOrientation
  };

  window.addEventListener("devicemotion", onDeviceMotion, { passive: true });
  window.addEventListener("deviceorientationabsolute", onDeviceOrientation, { passive: true });
  window.addEventListener("deviceorientation", onDeviceOrientation, { passive: true });
  ["pointerdown", "touchstart", "click"].forEach((ev) => {
    window.addEventListener(ev, requestSensorsOnce, { once: true, passive: true });
  });

  document.addEventListener("DOMContentLoaded", () => {
    lockPortraitOrientation();
    scheduleRender();
  });
})();
