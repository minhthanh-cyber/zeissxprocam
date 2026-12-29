/* ZEISS PRO v1.3.0 ? Optics Profile (#1), OIS+EIS+Cinema Stabilizer (#5), Gallery Popup (#3), In-App Updater (#4) */
(function () {
  // === #1: HO SO QUANG HOC CHUAN HANG THEO MODEL MAY (KHONG DUNG IP) ===
  const DEVICE_OPTICS_DB = {
    "XQ-BC72": { brand: "Sony Xperia 1 III", uw: { mm: 16, f: 2.2 }, wide: { mm: 24, f: 1.7, mp: 12 }, tele: { mm: 70, f: 2.3, mp: 12 } },
    "XQ-CT72": { brand: "Sony Xperia 1 IV", uw: { mm: 16, f: 2.2 }, wide: { mm: 24, f: 1.7, mp: 12 }, tele: { mm: 85, f: 2.3, mp: 12 } },
    "XQ-DQ72": { brand: "Sony Xperia 1 V", uw: { mm: 16, f: 2.2 }, wide: { mm: 24, f: 1.9, mp: 48 }, tele: { mm: 85, f: 2.3, mp: 12 } },
    "XQ-EC72": { brand: "Sony Xperia 1 VI", uw: { mm: 16, f: 2.2 }, wide: { mm: 24, f: 1.9, mp: 48 }, tele: { mm: 85, f: 2.3, mp: 12 } },
    "V2324A":  { brand: "vivo X100 Pro", uw: { mm: 15, f: 2.0 }, wide: { mm: 23, f: 1.75, mp: 50 }, tele: { mm: 100, f: 2.5, mp: 50 } },
    "V2405A":  { brand: "vivo X200 Pro", uw: { mm: 15, f: 2.0 }, wide: { mm: 23, f: 1.57, mp: 50 }, tele: { mm: 85, f: 2.67, mp: 200 } },
    "24030PN60G": { brand: "Xiaomi 14 Ultra", uw: { mm: 12, f: 1.8 }, wide: { mm: 23, f: 1.63, mp: 50 }, tele: { mm: 75, f: 1.8, mp: 50 } },
    "SM-S928B": { brand: "Galaxy S24 Ultra", uw: { mm: 13, f: 2.2 }, wide: { mm: 23, f: 1.7, mp: 200 }, tele: { mm: 67, f: 2.4, mp: 10 } }
  };

  function getDeviceOpticsProfile() {
    try {
      if (window.ZeissNative && typeof window.ZeissNative.getDeviceInfo === "function") {
        const raw = window.ZeissNative.getDeviceInfo();
        const info = typeof raw === "string" ? JSON.parse(raw) : raw;
        const model = String((info && info.model) || "").toUpperCase();
        for (const k of Object.keys(DEVICE_OPTICS_DB)) {
          if (model.includes(k)) return Object.assign({ model }, DEVICE_OPTICS_DB[k]);
        }
        return { model: model || "Android Device", uw: { mm: 14, f: 2.2 }, wide: { mm: 24, f: 1.8, mp: 12 }, tele: { mm: 70, f: 2.4, mp: 12 } };
      }
    } catch (e) {}
    return { model: navigator.platform || "Mobile", uw: { mm: 14, f: 2.2 }, wide: { mm: 24, f: 1.8, mp: 12 }, tele: { mm: 70, f: 2.4, mp: 12 } };
  }

  function computeLensDigitalCrop(stop, physicalLenses) {
    if (!stop) return 1.0;
    if (stop.role === "ultrawide") return 1.0;
    if (stop.role === "wide") {
      if (stop.mm === 28) return 28 / 24;
      if (stop.mm === 35) return 35 / 24;
      return 1.0;
    }
    if (stop.role === "tele") {
      if (physicalLenses && physicalLenses.tele) {
        return stop.mm === 85 ? (85 / 70) : 1.0;
      }
      return Math.max(1.0, Number(stop.zoom || 2.9));
    }
    return 1.0;
  }

  window.ZeissOptics = {
    getProfile: getDeviceOpticsProfile,
    computeLensDigitalCrop
  };

  // === #5: DONG CO CHONG RUNG 3 TANG (OIS + EIS + CINEMA GYRO 60FPS) ===
  const STAB_KEY = "zeiss_stab_mode_v1";
  const STAB_MODES = ["off", "ois", "hybrid", "cinema"];
  const STAB_LABELS = {
    off: "Ch\u1ED1ng rung: T\u1EAFt",
    ois: "OIS Ti\u00EAu chu\u1EA9n",
    hybrid: "OIS + EIS",
    cinema: "Cinema Active"
  };
  const STAB_SHORT = {
    off: "STAB OFF",
    ois: "OIS",
    hybrid: "OIS+EIS",
    cinema: "CINEMA STAB"
  };

  let stabMode = localStorage.getItem(STAB_KEY) || "hybrid";
  if (!STAB_MODES.includes(stabMode)) stabMode = "hybrid";

  let tx = 0, ty = 0, rot = 0;
  let targetTx = 0, targetTy = 0, targetRot = 0;
  let rafId = 0;
  let gyroBound = false;

  function applyNativeStabilization() {
    try {
      if (window.ZeissNative && typeof window.ZeissNative.setStabilizationMode === "function") {
        window.ZeissNative.setStabilizationMode(stabMode);
      }
    } catch (e) {}
  }

  function onDeviceMotion(e) {
    if (document.hidden || (stabMode !== "hybrid" && stabMode !== "cinema")) return;
    const rr = e.rotationRate || {};
    const gx = Number(rr.beta || 0);
    const gy = Number(rr.alpha || 0);
    const gz = Number(rr.gamma || 0);
    const strength = stabMode === "cinema" ? 0.14 : 0.065;
    const maxShift = stabMode === "cinema" ? 18 : 8;
    const maxRot = stabMode === "cinema" ? 1.9 : 0.8;

    targetTx = Math.max(-maxShift, Math.min(maxShift, -gy * strength));
    targetTy = Math.max(-maxShift, Math.min(maxShift, -gx * strength));
    targetRot = Math.max(-maxRot, Math.min(maxRot, -gz * (strength * 0.45)));
  }

  function tickGyro() {
    if (document.hidden || (stabMode !== "hybrid" && stabMode !== "cinema")) {
      tx = ty = rot = targetTx = targetTy = targetRot = 0;
      rafId = 0;
      return;
    }
    const smooth = stabMode === "cinema" ? 0.18 : 0.24;
    tx += (targetTx - tx) * smooth;
    ty += (targetTy - ty) * smooth;
    rot += (targetRot - rot) * smooth;
    targetTx *= 0.88;
    targetTy *= 0.88;
    targetRot *= 0.88;

    if (typeof window.__zeissReapplyZoom === "function") {
      try { window.__zeissReapplyZoom(); } catch (e) {}
    }
    rafId = requestAnimationFrame(tickGyro);
  }

  function ensureGyroLoop() {
    applyNativeStabilization();
    if ((stabMode === "hybrid" || stabMode === "cinema") && !gyroBound) {
      gyroBound = true;
      window.addEventListener("devicemotion", onDeviceMotion, { passive: true });
    }
    if ((stabMode === "hybrid" || stabMode === "cinema") && !rafId) {
      rafId = requestAnimationFrame(tickGyro);
    } else if (stabMode === "off" || stabMode === "ois") {
      tx = ty = rot = 0;
      if (typeof window.__zeissReapplyZoom === "function") {
        try { window.__zeissReapplyZoom(); } catch (e) {}
      }
    }
    updateStabUi();
  }

  function updateStabUi() {
    document.querySelectorAll(".zeiss-stab-pill").forEach((btn) => {
      btn.setAttribute("data-level", stabMode);
      btn.textContent = STAB_SHORT[stabMode];
      btn.title = STAB_LABELS[stabMode];
    });
  }

  function mountStabPill() {
    if (document.getElementById("zeissStabPillTop")) return;
    const host = document.getElementById("ppTopStatus") || document.getElementById("cpTopBar");
    if (!host) return;
    const btn = document.createElement("button");
    btn.id = "zeissStabPillTop";
    btn.type = "button";
    btn.className = "zeiss-stab-pill";
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
        DeviceMotionEvent.requestPermission().catch(() => {});
      }
      cycleStabMode();
    });
    host.appendChild(btn);
    updateStabUi();
  }

  function cycleStabMode() {
    const idx = (STAB_MODES.indexOf(stabMode) + 1) % STAB_MODES.length;
    stabMode = STAB_MODES[idx];
    localStorage.setItem(STAB_KEY, stabMode);
    ensureGyroLoop();
    const toast = document.getElementById("toastBar");
    if (toast) {
      toast.textContent = STAB_LABELS[stabMode];
      toast.classList.add("show");
      clearTimeout(window.__zeissStabToast);
      window.__zeissStabToast = setTimeout(() => toast.classList.remove("show"), 1800);
    }
    return stabMode;
  }

  window.ZeissStabilizer = {
    getMode: () => stabMode,
    getLabel: () => STAB_LABELS[stabMode],
    cycleMode: cycleStabMode,
    getMotionTransform: () => {
      if (stabMode === "cinema") return { overscan: 1.11, tx, ty, rot };
      if (stabMode === "hybrid") return { overscan: 1.05, tx, ty, rot };
      return { overscan: 1.0, tx: 0, ty: 0, rot: 0 };
    }
  };

  // === #3: POPUP XEM TRUOC & MO THANG THU VIEN ANH ===
  let popupEl = null;
  let popupTimer = null;
  let lastPayload = null;

  function ensurePopup() {
    if (popupEl) return popupEl;
    popupEl = document.createElement("div");
    popupEl.id = "zeissCapturePopup";
    popupEl.className = "zeiss-capture-popup";
    popupEl.innerHTML =
      '<img id="zeissCapThumb" alt="Preview" />' +
      '<div class="zeiss-capture-popup-body">' +
      '<div id="zeissCapTitle" class="zeiss-capture-popup-title"></div>' +
      '<div id="zeissCapMeta" class="zeiss-capture-popup-meta"></div>' +
      '<div class="zeiss-capture-popup-cta">Ch\u1EA1m \u0111\u1EC3 m\u1EDF Th\u01B0 vi\u1EC7n \u203A</div>' +
      "</div>";
    popupEl.addEventListener("click", () => {
      if (!lastPayload) return;
      popupEl.classList.remove("show");
      // 1. Uu tien mo thang vao Thu vien goc Android qua Native Bridge
      try {
        if (window.ZeissNative && typeof window.ZeissNative.openInSystemGallery === "function") {
          window.ZeissNative.openInSystemGallery(
            lastPayload.nativeUri || "",
            lastPayload.mimeType || "image/jpeg"
          );
          return;
        }
      } catch (e) {}
      // 2. Fallback mo Gallery trong app hoac Chia se/Luu tren iOS/Web
      const thumbBtn = document.getElementById("ppGalleryBtn") || document.querySelector(".pp-gallery-thumb");
      if (thumbBtn) thumbBtn.click();
    });
    document.body.appendChild(popupEl);
    return popupEl;
  }

  window.ZeissCapturePopup = {
    show(payload) {
      if (!payload || !payload.url) return;
      lastPayload = payload;
      const el = ensurePopup();
      const img = el.querySelector("#zeissCapThumb");
      const title = el.querySelector("#zeissCapTitle");
      const meta = el.querySelector("#zeissCapMeta");
      if (img) img.src = payload.url;
      if (title) title.textContent = payload.kind === "video"
        ? "\u0110\u00E3 l\u01B0u video v\u00E0o Th\u01B0 vi\u1EC7n"
        : "\u0110\u00E3 l\u01B0u \u1EA3nh v\u00E0o Th\u01B0 vi\u1EC7n";
      if (meta) meta.textContent = payload.meta || "";
      el.classList.add("show");
      clearTimeout(popupTimer);
      popupTimer = setTimeout(() => el.classList.remove("show"), 3800);
    }
  };

  // === #4: DIEU PHOI CAP NHAT TRUC TIEP TRONG APP (KHONG DAY SANG CHROME/SAFARI) ===
  function showInAppUpdateBar(text, pct, actionLabel, onAction) {
    let bar = document.getElementById("zeissInAppUpdBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "zeissInAppUpdBar";
      bar.innerHTML =
        '<div class="zeiss-upd-row"><span id="zeissUpdText"></span><button id="zeissUpdAct" type="button" class="zeiss-tour-btn primary" style="display:none;"></button></div>' +
        '<div class="zeiss-upd-progress"><i id="zeissUpdFill"></i></div>';
      document.body.appendChild(bar);
    }
    const txt = bar.querySelector("#zeissUpdText");
    const act = bar.querySelector("#zeissUpdAct");
    const fill = bar.querySelector("#zeissUpdFill");
    if (txt) txt.textContent = text;
    if (fill) fill.style.width = Math.max(0, Math.min(100, Number(pct || 0))) + "%";
    if (act) {
      if (actionLabel && typeof onAction === "function") {
        act.textContent = actionLabel;
        act.style.display = "inline-block";
        act.onclick = onAction;
      } else {
        act.style.display = "none";
      }
    }
    bar.classList.add("show");
  }

  window.ZeissInAppUpdater = {
    showProgress: showInAppUpdateBar,
    hide: () => {
      const bar = document.getElementById("zeissInAppUpdBar");
      if (bar) bar.classList.remove("show");
    },
    startApkDownload(apkUrl, sha256) {
      if (window.ZeissNative && typeof window.ZeissNative.downloadAndInstallApk === "function") {
        showInAppUpdateBar("\u0110ang t\u1EA3i b\u1EA3n c\u1EADp nh\u1EADt trong \u1EE9ng d\u1EE5ng...", 8);
        window.ZeissNative.downloadAndInstallApk(apkUrl, sha256 || "");
        return true;
      }
      return false;
    }
  };

  // Callback tu Native Java bao % tai APK trong app
  window.__zeissApkProgress = function (pct, statusText) {
    showInAppUpdateBar(
      statusText || ("\u0110ang t\u1EA3i b\u1EA3n c\u1EADt nh\u1EADt: " + Math.round(pct) + "%"),
      pct
    );
    if (pct >= 100) {
      setTimeout(() => window.ZeissInAppUpdater.hide(), 2200);
    }
  };

  // Tu dong phat hien ban cap nhat PWA/iOS qua Service Worker va ap dung tai cho khong mo Safari
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.ready.then((reg) => {
      reg.addEventListener("updatefound", () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener("statechange", () => {
          if (nw.state === "installed" && navigator.serviceWorker.controller) {
            showInAppUpdateBar(
              "\u0110\u00E3 t\u1EA3i xong b\u1EA3n c\u1EADp nh\u1EADt m\u1EDBi",
              100,
              "\u00C1p d\u1EE5ng ngay",
              () => window.location.reload()
            );
          }
        });
      });
    }).catch(() => {});
  }

  document.addEventListener("DOMContentLoaded", () => {
    mountStabPill();
    ensureGyroLoop();
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) ensureGyroLoop();
    });
  });
})();
/* === ZEISS_V131_INAPP_INTERCEPT_START === */
(function () {
  function canInstallInApp() {
    return !!(window.ZeissNative && typeof window.ZeissNative.downloadAndInstallApk === "function");
  }

  function isApkUrl(u) {
    if (typeof u !== "string") return false;
    const clean = u.split("?")[0].split("#")[0].trim().toLowerCase();
    return clean.endsWith(".apk");
  }

  function fetchLatestShaAndInstall(fallbackUrl) {
    const ts = Date.now();
    fetch("https://minhthanh-cyber.github.io/zeissxprocam/version.json?t=" + ts, { cache: "no-store" })
      .then((r) => r.json())
      .then((v) => {
        const targetUrl = (v && (v.apkUrl || v.releaseApkUrl)) || fallbackUrl;
        const sha = (v && v.apkSha256) || "";
        window.ZeissInAppUpdater.startApkDownload(targetUrl, sha);
      })
      .catch(() => {
        window.ZeissInAppUpdater.startApkDownload(fallbackUrl, "");
      });
  }

  const origOpen = window.open;
  window.open = function (url) {
    if (canInstallInApp() && isApkUrl(url)) {
      fetchLatestShaAndInstall(url);
      return null;
    }
    return origOpen.apply(window, arguments);
  };

  document.addEventListener("click", function (ev) {
    if (!canInstallInApp()) return;
    const a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
    if (!a) return;
    const href = a.getAttribute("href") || "";
    if (isApkUrl(href)) {
      ev.preventDefault();
      ev.stopPropagation();
      fetchLatestShaAndInstall(a.href || href);
    }
  }, true);

  if (window.ZeissNative && typeof window.ZeissNative.getPhysicalLensesV2 === "function") {
    try {
      window.__zeissPhysicalLensesV2 = JSON.parse(window.ZeissNative.getPhysicalLensesV2() || "[]");
    } catch (e) {}
  }
})();
/* === ZEISS_V131_INAPP_INTERCEPT_END === */
