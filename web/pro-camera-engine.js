(function () {
  const WM_KEY = "zeiss_watermark_enabled";
  const TRUST_KEY = "zeiss_device_trust_v1";
  if (localStorage.getItem(WM_KEY) === null) localStorage.setItem(WM_KEY, "false");

  // 1. CSS khoa khung hinh doc + xoay rieng icon + che do ha nhiet ngam Thermal Guard (#1, #4)
  function injectProStyle() {
    if (document.getElementById("zeiss-pro-engine-style")) return;
    const st = document.createElement("style");
    st.id = "zeiss-pro-engine-style";
    st.textContent = [
      ":root{--zeiss-icon-rot:0deg;}",
      "[data-rotate-icon]{transition:transform 0.24s cubic-bezier(0.22,1,0.36,1);transform:rotate(var(--zeiss-icon-rot,0deg));will-change:transform;}",
      'html[data-thermal-guard="1"] *{backdrop-filter:none !important;-webkit-backdrop-filter:none !important;}'
    ].join("");
    document.head.appendChild(st);
  }
  injectProStyle();

  // 2. Xoay rieng icon khi quay ngang (#1)
  let currentAngle = 0;
  function setIconAngle(deg) {
    if (deg === currentAngle) return;
    currentAngle = deg;
    document.documentElement.style.setProperty("--zeiss-icon-rot", deg + "deg");
    document.documentElement.setAttribute("data-device-angle", String(deg));
    window.dispatchEvent(new CustomEvent("zeiss:iconrotate", { detail: { angle: deg } }));
  }

  function handleOrientation(e) {
    if (typeof e.gamma !== "number" || typeof e.beta !== "number") return;
    const g = e.gamma;
    const b = e.beta;
    if (Math.abs(b) < 55) {
      if (g > 42) { setIconAngle(-90); return; }
      if (g < -42) { setIconAngle(90); return; }
    }
    if (b < -50) { setIconAngle(180); return; }
    if (Math.abs(g) < 30 && b > 20) { setIconAngle(0); }
  }
  if (window.DeviceOrientationEvent) {
    window.addEventListener("deviceorientation", handleOrientation, true);
  }
  if (screen.orientation && screen.orientation.lock) {
    screen.orientation.lock("portrait").catch(function () {});
  }

  // 3. Ho so phan cung & Toi uu ngam 60Hz / 60FPS / Nhiet do cho Android 12+ & iOS 15+ (#4)
  const ua = navigator.userAgent || "";
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  function readNativeInfo() {
    try {
      if (window.ZeissNative && typeof window.ZeissNative.getDeviceInfo === "function") {
        return JSON.parse(window.ZeissNative.getDeviceInfo() || "{}");
      }
    } catch (e) {}
    return {};
  }

  function buildDeviceProfile() {
    const nativeInfo = readNativeInfo();
    const label = ((nativeInfo.manufacturer || "") + " " + (nativeInfo.model || "")).trim() || (
      isIOS ? "Apple iPhone" :
      /Sony|XQ-|SO-/i.test(ua) ? "Sony Xperia" :
      /vivo|V2\d{3}/i.test(ua) ? "Vivo ZEISS" :
      /Xiaomi|Redmi|POCO|2\d{3}/i.test(ua) ? "Xiaomi" :
      /SM-|Samsung/i.test(ua) ? "Samsung Galaxy" : "Android Camera"
    );

    const ramGB = Number(nativeInfo.ramGb || navigator.deviceMemory || (isIOS ? 4 : 8));
    const soc = String(nativeInfo.soc || "");
    const highAndroidChip = /SM8|SD8|870|888|8Gen|MT6878|MT689|MT698|7300|8200|8300|9000|9200|9300|9400|Tensor|Exynos/i.test(soc + " " + label);
    const tier = isIOS
      ? (ramGB >= 6 ? "ios-high" : "ios-4gb")
      : (highAndroidChip || ramGB > 8 ? "android-high" : "android-standard");

    return {
      label: label,
      manufacturer: nativeInfo.manufacturer || (isIOS ? "Apple" : ""),
      model: nativeInfo.model || label,
      soc: soc,
      sdk: Number(nativeInfo.sdk || 0),
      ramGB: ramGB,
      isIOS: isIOS,
      tier: tier,
      targetFps: 60,
      targetHz: 60,
      maxPreviewDpr: isIOS ? Math.min(window.devicePixelRatio || 2, 2) : Math.min(window.devicePixelRatio || 2, tier === "android-high" ? 2.5 : 2),
      idealWidth: (tier === "android-high" || tier === "ios-high") ? 4032 : (isIOS ? 3024 : 2560),
      idealHeight: (tier === "android-high" || tier === "ios-high") ? 3024 : (isIOS ? 2268 : 1920),
      jpegQuality: isIOS ? 0.94 : 0.96,
      maxSafeDigitalCrop: tier === "android-high" ? 6.0 : (isIOS ? 4.5 : 4.0)
    };
  }

  const deviceProfile = buildDeviceProfile();

  // Bo giam sat nhiet do & khung hinh 60FPS chay ngam 100% (#4)
  let thermalGuardActive = false;
  let slowFrameStreak = 0;
  let lastFrameTs = 0;
  let previewPaused = false;

  function setThermalGuard(on) {
    if (thermalGuardActive === on) return;
    thermalGuardActive = on;
    document.documentElement.setAttribute("data-thermal-guard", on ? "1" : "0");
    window.dispatchEvent(new CustomEvent("zeiss:thermalchange", { detail: { active: on } }));
  }

  function monitorPerformanceLoop(ts) {
    if (!previewPaused && lastFrameTs > 0) {
      const dt = ts - lastFrameTs;
      if (dt > 24) {
        slowFrameStreak = Math.min(slowFrameStreak + 1, 60);
      } else if (dt < 19) {
        slowFrameStreak = Math.max(slowFrameStreak - 1, 0);
      }
      if (slowFrameStreak >= 28) setThermalGuard(true);
      else if (slowFrameStreak === 0 && thermalGuardActive) {
        const nativeThermal = (window.ZeissNative && window.ZeissNative.getThermalStatus) ? Number(window.ZeissNative.getThermalStatus()) : 0;
        if (nativeThermal < 2) setThermalGuard(false);
      }
    }
    lastFrameTs = ts;
    requestAnimationFrame(monitorPerformanceLoop);
  }
  requestAnimationFrame(monitorPerformanceLoop);

  if (window.ZeissNative && typeof window.ZeissNative.getThermalStatus === "function") {
    setInterval(function () {
      try {
        const st = Number(window.ZeissNative.getThermalStatus());
        if (st >= 2) setThermalGuard(true);
        else if (st <= 1 && slowFrameStreak < 10) setThermalGuard(false);
      } catch (e) {}
    }, 8000);
  }

  function releaseCanvas(canvas) {
    if (!canvas) return;
    try {
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
    } catch (e) {}
  }

  // 4. Tach bach camera vat ly Ultrawide (0.6x) / Wide (1x - camera 0) / Tele (#2, #5)
  function getNativePhysicalLenses() {
    try {
      if (window.ZeissNative && typeof window.ZeissNative.getPhysicalLenses === "function") {
        const parsed = JSON.parse(window.ZeissNative.getPhysicalLenses() || "[]");
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  }

  function extractCameraNum(label) {
    const m = String(label || "").match(/camera\s*(\d+)/i);
    return m ? Number(m[1]) : 999;
  }

  async function resolvePhysicalLenses() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return { all: [], wide: null, ultrawide: null, tele: null, front: null };
    }
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
    const nativeLenses = getNativePhysicalLenses();
    const nativeById = {};
    nativeLenses.forEach((n) => { nativeById[String(n.id)] = n; });

    const enriched = devices.map((d, idx) => {
      const rawLabel = d.label || ("Camera " + idx);
      const camNum = extractCameraNum(rawLabel);
      const isFront = /front|trước|selfie|camera\s*1\b/i.test(rawLabel) && !/back|sau/i.test(rawLabel);
      const nat = nativeById[String(camNum)] || null;
      let role = isFront ? "front" : "unknown";
      let eq35 = nat ? Number(nat.eq35Mm || 0) : 0;
      let aperture = nat ? Number(nat.aperture || 0) : 0;

      if (!isFront) {
        if (nat && nat.role) {
          role = nat.role;
        } else if (/ultra|0\.5|0\.6|wide\s*angle|super\s*wide/i.test(rawLabel)) {
          role = "ultrawide";
        } else if (/tele|periscope|zoom/i.test(rawLabel)) {
          role = "tele";
        } else if (camNum === 0 || /main|primary|camera2\s*0/i.test(rawLabel)) {
          role = "wide";
        }
      }

      return {
        deviceId: d.deviceId,
        rawLabel: rawLabel,
        camNum: camNum,
        facing: isFront ? "front" : "back",
        role: role,
        eq35Mm: eq35,
        aperture: aperture
      };
    });

    const backs = enriched.filter((c) => c.facing === "back").sort((a, b) => a.camNum - b.camNum);
    const front = enriched.find((c) => c.facing === "front") || null;

    // Khoa Wide (1x) uu tien cung camera 0 / vai tro wide, TUYET DOI khong chon ultrawide
    let wide = backs.find((c) => c.camNum === 0 && c.role !== "ultrawide")
      || backs.find((c) => c.role === "wide")
      || backs.find((c) => c.role !== "ultrawide" && c.role !== "tele")
      || backs[0]
      || null;

    let ultrawide = backs.find((c) => c.role === "ultrawide" && (!wide || c.deviceId !== wide.deviceId))
      || backs.find((c) => c.camNum >= 2 && (!wide || c.deviceId !== wide.deviceId) && c.role !== "tele")
      || null;

    let tele = backs.find((c) => c.role === "tele" && (!wide || c.deviceId !== wide.deviceId))
      || backs.find((c) => (!wide || c.deviceId !== wide.deviceId) && (!ultrawide || c.deviceId !== ultrawide.deviceId))
      || null;

    if (wide) wide.role = "wide";
    if (ultrawide) ultrawide.role = "ultrawide";
    if (tele) tele.role = "tele";

    const labeled = enriched.map((c) => {
      const fStr = c.eq35Mm ? (" · " + Math.round(c.eq35Mm) + "mm") : "";
      const aStr = c.aperture ? (" f/" + Number(c.aperture).toFixed(1)) : "";
      let displayName = c.rawLabel;
      if (c === wide) displayName = "Wide (1x) — Ống kính chính" + fStr + aStr;
      else if (c === ultrawide) displayName = "Ultrawide (0.6x) — Góc siêu rộng" + fStr + aStr;
      else if (c === tele) displayName = "Tele (Zoom quang)" + fStr + aStr;
      else if (c === front) displayName = "Camera trước (Selfie)";
      else if (c.facing === "back") displayName = "Ống kính phụ (ID: camera " + (c.camNum < 999 ? c.camNum : "?") + ")";
      return Object.assign({}, c, { displayName: displayName });
    });

    // Sap xep gon: Wide (1x) -> Ultrawide (0.6x) -> Tele -> Phu -> Truoc
    const order = { wide: 1, ultrawide: 2, tele: 3, unknown: 4, front: 5 };
    labeled.sort((a, b) => (order[a.role] || 9) - (order[b.role] || 9));

    return { all: labeled, wide: wide, ultrawide: ultrawide, tele: tele, front: front };
  }

  function getOptimalConstraints(facingMode, explicitDeviceId) {
    const video = {
      width: { ideal: deviceProfile.idealWidth },
      height: { ideal: deviceProfile.idealHeight },
      frameRate: { ideal: 60, max: 60 }
    };
    if (explicitDeviceId) {
      video.deviceId = { exact: explicitDeviceId };
    } else {
      video.facingMode = { ideal: facingMode || "environment" };
    }
    return { audio: false, video: video };
  }

  function inspectTrack(track) {
    const caps = (track && typeof track.getCapabilities === "function") ? track.getCapabilities() : {};
    const settings = (track && typeof track.getSettings === "function") ? track.getSettings() : {};
    const hwMin = (caps.zoom && typeof caps.zoom.min === "number") ? caps.zoom.min : 1.0;
    const hwMax = (caps.zoom && typeof caps.zoom.max === "number") ? caps.zoom.max : 1.0;
    return {
      device: deviceProfile,
      nativeWidth: settings.width || deviceProfile.idealWidth,
      nativeHeight: settings.height || deviceProfile.idealHeight,
      hwZoomMin: hwMin,
      hwZoomMax: hwMax,
      supportsHardwareZoom: hwMax > hwMin,
      maxSharpZoom: Math.max(hwMax, deviceProfile.maxSafeDigitalCrop)
    };
  }

  function applySmartZoom(track, requestedZoom, activeLensRole) {
    const info = inspectTrack(track);
    const z = Math.max(0.6, Number(requestedZoom || 1.0));
    // Neu dang mo rieng ong kinh Ultrawide (0.6x) thi khong ep zoom so them o muc 0.6x
    if (activeLensRole === "ultrawide" && z <= 0.8) {
      return { requestedZoom: z, hardwareZoom: 1.0, digitalCropFactor: 1.0, sensorInfo: info };
    }
    let hwZoom = 1.0;
    let cropFactor = 1.0;
    if (info.supportsHardwareZoom) {
      hwZoom = Math.min(Math.max(z, info.hwZoomMin), info.hwZoomMax);
      cropFactor = z > info.hwZoomMax ? (z / info.hwZoomMax) : 1.0;
      try {
        track.applyConstraints({ advanced: [{ zoom: hwZoom }] }).catch(function () {});
      } catch (e) {}
    } else {
      cropFactor = z > 1.0 ? z : 1.0;
    }
    return { requestedZoom: z, hardwareZoom: hwZoom, digitalCropFactor: cropFactor, sensorInfo: info };
  }

  // 5. Ho so tin cay thiet bi: IP + Ma model + Quyen & Cap nhat (#6)
  function loadLocalTrust() {
    try {
      return JSON.parse(localStorage.getItem(TRUST_KEY) || "{}");
    } catch (e) {
      return {};
    }
  }

  function getTrustProfile() {
    const local = loadLocalTrust();
    let nativeTrust = {};
    try {
      if (window.ZeissNative && typeof window.ZeissNative.getDeviceTrustState === "function") {
        nativeTrust = JSON.parse(window.ZeissNative.getDeviceTrustState() || "{}");
      }
    } catch (e) {}

    const deviceId = nativeTrust.deviceId || local.deviceId || ("web_" + Math.abs((ua + screen.width + "x" + screen.height).split("").reduce((a, b) => ((a << 5) - a + b.charCodeAt(0)) | 0, 0)));
    const modelCode = nativeTrust.modelCode || local.modelCode || deviceProfile.label;
    const merged = {
      deviceId: deviceId,
      modelCode: modelCode,
      localIp: nativeTrust.localIp || local.localIp || "",
      publicIp: nativeTrust.publicIp || local.publicIp || "",
      permissionsGranted: Boolean(nativeTrust.permissionsGranted || local.permissionsGranted),
      cameraGranted: Boolean(nativeTrust.cameraGranted || local.cameraGranted),
      locationGranted: Boolean(nativeTrust.locationGranted || local.locationGranted),
      acceptedVersion: nativeTrust.acceptedVersion || local.acceptedVersion || "",
      acceptedVersionCode: Number(nativeTrust.acceptedVersionCode || local.acceptedVersionCode || 0),
      updatedAt: local.updatedAt || Date.now()
    };
    return merged;
  }

  function saveTrustPatch(patch) {
    const cur = Object.assign({}, getTrustProfile(), patch || {}, { updatedAt: Date.now() });
    try {
      localStorage.setItem(TRUST_KEY, JSON.stringify(cur));
    } catch (e) {}
    try {
      if (window.ZeissNative && typeof window.ZeissNative.saveDeviceTrustState === "function") {
        window.ZeissNative.saveDeviceTrustState(JSON.stringify(cur));
      }
    } catch (e) {}
    return cur;
  }

  function syncDeviceIpSilent() {
    const cur = getTrustProfile();
    // Chi cap nhat IP cong khai toi da 1 lan / 6 gio de tiet kiem pin & khong cham khoi dong
    if (cur.publicIp && cur.ipFetchedAt && (Date.now() - cur.ipFetchedAt) < 21600000) return;
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 2500) : null;
    fetch("https://api.ipify.org?format=json", ctrl ? { signal: ctrl.signal, cache: "no-store" } : { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.ip) saveTrustPatch({ publicIp: String(d.ip), ipFetchedAt: Date.now() });
      })
      .catch(function () {})
      .finally(function () { if (timer) clearTimeout(timer); });
  }
  setTimeout(syncDeviceIpSilent, 1800);

  // 6. Luu anh truc tiep vao Thu vien + giai phong bo nho ngay sau khi luu (#4)
  function saveImage(canvasOrDataUrl, customName) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + "_" + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
    const fileName = customName || ("ZEISS_PRO_" + stamp + ".jpg");
    const dataUrl = (typeof canvasOrDataUrl === "string")
      ? canvasOrDataUrl
      : canvasOrDataUrl.toDataURL("image/jpeg", deviceProfile.jpegQuality);

    if (window.ZeissNative && typeof window.ZeissNative.saveToGallery === "function") {
      const res = window.ZeissNative.saveToGallery(dataUrl, fileName);
      return { ok: String(res).indexOf("OK:") === 0, mode: "android-gallery", fileName: fileName, raw: res };
    }
    try {
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { a.remove(); }, 300);
      return { ok: true, mode: "web-download", fileName: fileName };
    } catch (e) {
      return { ok: false, mode: "error", error: String(e) };
    }
  }

  // 7. Quan ly Watermark (mac dinh TAT)
  const WatermarkAPI = {
    isEnabled: function () { return localStorage.getItem(WM_KEY) === "true"; },
    setEnabled: function (val) {
      const next = Boolean(val);
      localStorage.setItem(WM_KEY, next ? "true" : "false");
      window.dispatchEvent(new CustomEvent("zeiss:watermarkchange", { detail: { enabled: next } }));
      return next;
    },
    toggle: function () { return WatermarkAPI.setEnabled(!WatermarkAPI.isEnabled()); }
  };

  // 8. Chuan hoa thong so zoom che do Anh: Ultrawide 0.6x & Wide 1x (#1, #5)
  window.ZEISS_PHOTO_ZOOMS = [
    { id: "0.6x", label: "0.6x", role: "ultrawide", lensName: "Ultrawide", stops: [{ zoom: 0.6, mm: 14 }] },
    { id: "1x",   label: "1x",   role: "wide",      lensName: "Wide",      stops: [{ zoom: 1.0, mm: 24 }, { zoom: 1.17, mm: 28 }, { zoom: 1.46, mm: 35 }] },
    { id: "2.9x", label: "2.9x", role: "tele",      lensName: "Tele",      stops: [{ zoom: 2.9, mm: 70 }, { zoom: 3.54, mm: 85 }] },
    { id: "4.4x", label: "4.4x", role: "tele",      lensName: "Tele",      stops: [{ zoom: 4.4, mm: 105 }, { zoom: 5.0, mm: 120 }, { zoom: 5.63, mm: 135 }] }
  ];

  window.ZeissOrientation = { getAngle: function () { return currentAngle; }, setAngle: setIconAngle };
  window.ZeissLensManager = { resolvePhysicalLenses: resolvePhysicalLenses };
  window.ZeissPerformance = {
    profile: deviceProfile,
    isThermalGuardActive: function () { return thermalGuardActive; },
    setPreviewPaused: function (p) { previewPaused = Boolean(p); },
    releaseCanvas: releaseCanvas
  };
  window.ZeissDeviceTrust = {
    getProfile: getTrustProfile,
    isTrusted: function () {
      const p = getTrustProfile();
      return Boolean(p.permissionsGranted && p.modelCode);
    },
    markPermissionsGranted: function (extra) {
      return saveTrustPatch(Object.assign({ permissionsGranted: true, cameraGranted: true }, extra || {}));
    },
    markVersionAccepted: function (ver, code) {
      return saveTrustPatch({ acceptedVersion: String(ver || ""), acceptedVersionCode: Number(code || 0) });
    },
    syncIp: syncDeviceIpSilent
  };
  window.ZeissSensorProfile = {
    profile: deviceProfile,
    getOptimalConstraints: getOptimalConstraints,
    inspectTrack: inspectTrack,
    applySmartZoom: applySmartZoom
  };
  window.ZeissGallery = { saveImage: saveImage };
  window.ZeissWatermark = WatermarkAPI;
})();