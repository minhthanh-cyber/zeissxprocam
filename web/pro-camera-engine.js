(function () {
  const WM_KEY = "zeiss_watermark_enabled";
  const WM_CFG_KEY = "zeiss_watermark_config_v2";
  const TRUST_KEY = "zeiss_device_trust_v1";
  const LIVE_KEY = "zeiss_live_photo_enabled";

  if (localStorage.getItem(WM_KEY) === null) localStorage.setItem(WM_KEY, "false");
  if (localStorage.getItem(LIVE_KEY) === null) localStorage.setItem(LIVE_KEY, "false");

  ["zeiss_active_lut", "zeiss_film_lut", "zeiss_ai_season", "zeiss_season_mode", "activeLut", "activeSeason"].forEach(function (k) {
    try { localStorage.removeItem(k); } catch (e) {}
  });

  function injectProStyle() {
    if (document.getElementById("zeiss-pro-engine-style")) return;
    const st = document.createElement("style");
    st.id = "zeiss-pro-engine-style";
    st.textContent = [
      ":root{--zeiss-icon-rot:0deg;}",
      "[data-rotate-icon]{transition:transform 0.22s cubic-bezier(0.22,1,0.36,1);transform:rotate(var(--zeiss-icon-rot,0deg)) translateZ(0);will-change:transform;}",
      'html[data-thermal-guard="1"] *{backdrop-filter:none !important;-webkit-backdrop-filter:none !important;box-shadow:none !important;}'
    ].join("");
    document.head.appendChild(st);
  }
  injectProStyle();

  // 1. Cam bien xoay icon (nhe CPU)
  let currentAngle = 0;
  function setIconAngle(deg) {
    if (deg === currentAngle) return;
    currentAngle = deg;
    document.documentElement.style.setProperty("--zeiss-icon-rot", deg + "deg");
    document.documentElement.setAttribute("data-device-angle", String(deg));
    window.dispatchEvent(new CustomEvent("zeiss:iconrotate", { detail: { angle: deg } }));
  }

  let lastOrientCheck = 0;
  function handleOrientation(e) {
    const now = performance.now();
    if (now - lastOrientCheck < 180) return;
    lastOrientCheck = now;
    if (typeof e.gamma !== "number" || typeof e.beta !== "number") return;
    const g = e.gamma, b = e.beta;
    if (Math.abs(b) < 55) {
      if (g > 42) { setIconAngle(-90); return; }
      if (g < -42) { setIconAngle(90); return; }
    }
    if (b < -50) { setIconAngle(180); return; }
    if (Math.abs(g) < 30 && b > 20) setIconAngle(0);
  }
  if (window.DeviceOrientationEvent) {
    window.addEventListener("deviceorientation", handleOrientation, { passive: true });
  }

  // 2. Ho so phan cung & 60FPS Thermal Guard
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

  function formatFriendlyModel(manufacturer, model) {
    const rawMfg = String(manufacturer || "").trim();
    const rawModel = String(model || "").trim();
    const joined = (rawMfg && rawModel && rawModel.toLowerCase().indexOf(rawMfg.toLowerCase()) !== 0)
      ? (rawMfg + " " + rawModel)
      : (rawModel || rawMfg);
    const knownMap = {
      "XQ-BC72": "Sony Xperia 1 III", "XQ-BC62": "Sony Xperia 1 III", "XQ-BC52": "Sony Xperia 1 III",
      "SO-51B": "Sony Xperia 1 III", "SOG03": "Sony Xperia 1 III",
      "XQ-CT72": "Sony Xperia 1 IV", "XQ-DQ72": "Sony Xperia 1 V", "XQ-EC72": "Sony Xperia 1 VI",
      "V2241A": "vivo X90", "V2227A": "vivo X90 Pro+", "V2309A": "vivo X100",
      "V2324A": "vivo X100 Pro", "V2405A": "vivo X200", "V2413A": "vivo X200 Pro"
    };
    const upperModel = rawModel.toUpperCase();
    if (knownMap[upperModel]) return knownMap[upperModel];
    if (joined) {
      return joined.replace(/^sony\b/i, "Sony").replace(/^vivo\b/i, "vivo").replace(/^xiaomi\b/i, "Xiaomi").replace(/^samsung\b/i, "Samsung");
    }
    return isIOS ? "iPhone" : "ZEISS Pro Camera";
  }

  function buildDeviceProfile() {
    const nativeInfo = readNativeInfo();
    const friendlyModel = formatFriendlyModel(nativeInfo.manufacturer, nativeInfo.model);
    const label = friendlyModel || (isIOS ? "iPhone" : "ZEISS Pro");
    const ramGB = Number(nativeInfo.ramGb || navigator.deviceMemory || (isIOS ? 4 : 8));
    const soc = String(nativeInfo.soc || "");
    const highAndroidChip = /SM8|SD8|870|888|8Gen|8Elite|MT6878|MT689|MT698|7300|8200|8300|9000|9200|9300|9400|Tensor|Exynos/i.test(soc + " " + label);
    const tier = isIOS
      ? (ramGB >= 6 ? "ios-high" : "ios-4gb")
      : (highAndroidChip || ramGB > 8 ? "android-high" : "android-standard");

    return {
      label: label,
      manufacturer: nativeInfo.manufacturer || (isIOS ? "Apple" : ""),
      model: nativeInfo.model || label,
      friendlyModel: label,
      soc: soc,
      sdk: Number(nativeInfo.sdk || 0),
      ramGB: ramGB,
      isIOS: isIOS,
      tier: tier,
      targetFps: 60,
      targetHz: 60,
      directVideoPreview: true,
      maxPreviewDpr: isIOS ? Math.min(window.devicePixelRatio || 2, 1.75) : Math.min(window.devicePixelRatio || 2, tier === "android-high" ? 2 : 1.75),
      previewWidth: (tier === "android-high" || tier === "ios-high") ? 1920 : 1440,
      previewHeight: (tier === "android-high" || tier === "ios-high") ? 1440 : 1080,
      idealWidth: (tier === "android-high" || tier === "ios-high") ? 4032 : (isIOS ? 3024 : 2560),
      idealHeight: (tier === "android-high" || tier === "ios-high") ? 3024 : (isIOS ? 2268 : 1920),
      jpegQuality: isIOS ? 0.94 : 0.96,
      maxSafeDigitalCrop: tier === "android-high" ? 6.0 : (isIOS ? 4.5 : 4.0)
    };
  }

  const deviceProfile = buildDeviceProfile();

  let thermalGuardActive = false;
  let previewPaused = false;
  let slowSamples = 0;
  let lastSampleTs = 0;
  let rafId = 0;

  function setThermalGuard(on) {
    if (thermalGuardActive === on) return;
    thermalGuardActive = on;
    document.documentElement.setAttribute("data-thermal-guard", on ? "1" : "0");
    window.dispatchEvent(new CustomEvent("zeiss:thermalchange", { detail: { active: on } }));
  }

  function startFrameMonitor() {
    if (rafId || document.hidden) return;
    lastSampleTs = 0;
    function tick(ts) {
      if (document.hidden) { rafId = 0; return; }
      if (!previewPaused && lastSampleTs > 0) {
        const dt = ts - lastSampleTs;
        if (dt > 23) slowSamples = Math.min(slowSamples + 1, 45);
        else if (dt < 18.5 && slowSamples > 0) slowSamples -= 1;
        if (slowSamples >= 24) setThermalGuard(true);
        else if (slowSamples === 0 && thermalGuardActive) {
          const st = (window.ZeissNative && window.ZeissNative.getThermalStatus) ? Number(window.ZeissNative.getThermalStatus()) : 0;
          if (st < 2) setThermalGuard(false);
        }
      }
      lastSampleTs = ts;
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      stopLiveBuffer();
    } else {
      startFrameMonitor();
      if (liveEnabled && liveSourceEl) startLiveBuffer(liveSourceEl);
    }
  });
  startFrameMonitor();

  function releaseCanvas(canvas) {
    if (!canvas) return;
    try {
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
    } catch (e) {}
  }

  function createFpsLoop(fn) {
    let id = 0, running = false, lastDraw = 0;
    const minInterval = 1000 / 60.5;
    function frame(ts) {
      if (!running) return;
      if (!previewPaused && !document.hidden && (ts - lastDraw >= minInterval)) {
        lastDraw = ts;
        try { fn(ts); } catch (e) {}
      }
      id = requestAnimationFrame(frame);
    }
    return {
      start: function () { if (running) return; running = true; lastDraw = 0; id = requestAnimationFrame(frame); },
      stop: function () { running = false; if (id) { cancelAnimationFrame(id); id = 0; } },
      isRunning: function () { return running; }
    };
  }

  // 3. Tach bach 3 ong kinh vat ly (Ultrawide / Wide 1x / Telephoto) + doc thong so cam bien rieng tung ong kinh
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

      if (!isFront) {
        if (nat && nat.role) role = nat.role;
        else if (/ultra|0\.5|0\.6|wide\s*angle|super\s*wide/i.test(rawLabel)) role = "ultrawide";
        else if (/tele|periscope|zoom/i.test(rawLabel)) role = "tele";
        else if (camNum === 0 || /main|primary|camera2\s*0/i.test(rawLabel)) role = "wide";
      }

      return {
        deviceId: d.deviceId,
        rawLabel: rawLabel,
        camNum: camNum,
        facing: isFront ? "front" : "back",
        role: role,
        eq35Mm: nat ? Number(nat.eq35Mm || 0) : 0,
        aperture: nat ? Number(nat.aperture || 0) : 0,
        sensorW: nat ? Number(nat.sensorW || 0) : 0,
        sensorH: nat ? Number(nat.sensorH || 0) : 0,
        sensorMp: nat ? Number(nat.sensorMp || 0) : 0,
        maxJpegW: nat ? Number(nat.maxJpegW || 0) : 0,
        maxJpegH: nat ? Number(nat.maxJpegH || 0) : 0,
        jpegMp: nat ? Number(nat.jpegMp || 0) : 0,
        maxMp: nat ? Number(nat.maxMp || 0) : 0
      };
    });

    const backs = enriched.filter((c) => c.facing === "back").sort((a, b) => a.camNum - b.camNum);
    const front = enriched.find((c) => c.facing === "front") || null;

    // Uu tien tuyet doi Camera 0 / Wide cho 1x (24mm), tach biet hoan toan voi Ultrawide va Tele
    let wide = backs.find((c) => c.camNum === 0 && c.role !== "ultrawide" && c.role !== "tele")
      || backs.find((c) => c.role === "wide")
      || backs.find((c) => c.eq35Mm >= 21 && c.eq35Mm <= 32)
      || backs.find((c) => c.role !== "ultrawide" && c.role !== "tele")
      || backs[0]
      || null;

    let ultrawide = backs.find((c) => c.role === "ultrawide" && (!wide || c.deviceId !== wide.deviceId))
      || backs.find((c) => c.eq35Mm > 0 && c.eq35Mm < 20 && (!wide || c.deviceId !== wide.deviceId))
      || backs.find((c) => c.camNum >= 2 && (!wide || c.deviceId !== wide.deviceId) && c.role !== "tele")
      || null;

    let tele = backs.find((c) => c.role === "tele" && (!wide || c.deviceId !== wide.deviceId))
      || backs.find((c) => c.eq35Mm >= 35 && (!wide || c.deviceId !== wide.deviceId))
      || backs.find((c) => (!wide || c.deviceId !== wide.deviceId) && (!ultrawide || c.deviceId !== ultrawide.deviceId))
      || null;

    if (wide) wide.role = "wide";
    if (ultrawide) ultrawide.role = "ultrawide";
    if (tele) tele.role = "tele";

    return { all: enriched, wide: wide, ultrawide: ultrawide, tele: tele, front: front };
  }

  function getOptimalConstraints(facingMode, explicitDeviceId, lensInfo) {
    const maxW = (lensInfo && lensInfo.maxJpegW >= 1920) ? Math.min(lensInfo.maxJpegW, deviceProfile.idealWidth) : deviceProfile.idealWidth;
    const maxH = (lensInfo && lensInfo.maxJpegH >= 1080) ? Math.min(lensInfo.maxJpegH, deviceProfile.idealHeight) : deviceProfile.idealHeight;
    const video = {
      width: { ideal: deviceProfile.previewWidth, max: maxW },
      height: { ideal: deviceProfile.previewHeight, max: maxH },
      frameRate: { ideal: 60, min: 30, max: 60 }
    };
    if (explicitDeviceId) video.deviceId = { exact: explicitDeviceId };
    else video.facingMode = { ideal: facingMode || "environment" };
    return { audio: false, video: video };
  }

  function inspectTrack(track) {
    const caps = (track && typeof track.getCapabilities === "function") ? track.getCapabilities() : {};
    const settings = (track && typeof track.getSettings === "function") ? track.getSettings() : {};
    const hwMin = (caps.zoom && typeof caps.zoom.min === "number") ? caps.zoom.min : 1.0;
    const hwMax = (caps.zoom && typeof caps.zoom.max === "number") ? caps.zoom.max : 1.0;
    return {
      device: deviceProfile,
      nativeWidth: settings.width || deviceProfile.previewWidth,
      nativeHeight: settings.height || deviceProfile.previewHeight,
      hwZoomMin: hwMin,
      hwZoomMax: hwMax,
      supportsHardwareZoom: hwMax > hwMin,
      maxSharpZoom: Math.max(hwMax, deviceProfile.maxSafeDigitalCrop)
    };
  }

  function applySmartZoom(track, requestedZoom, activeLensRole) {
    const info = inspectTrack(track);
    const z = Math.max(0.6, Number(requestedZoom || 1.0));
    if (activeLensRole === "ultrawide" && z <= 0.8) {
      return { requestedZoom: z, hardwareZoom: 1.0, digitalCropFactor: 1.0, sensorInfo: info };
    }
    let hwZoom = 1.0, cropFactor = 1.0;
    if (info.supportsHardwareZoom) {
      hwZoom = Math.min(Math.max(z, info.hwZoomMin), info.hwZoomMax);
      cropFactor = z > info.hwZoomMax ? (z / info.hwZoomMax) : 1.0;
      try { track.applyConstraints({ advanced: [{ zoom: hwZoom }] }).catch(function () {}); } catch (e) {}
    } else {
      cropFactor = z > 1.0 ? z : 1.0;
    }
    return { requestedZoom: z, hardwareZoom: hwZoom, digitalCropFactor: cropFactor, sensorInfo: info };
  }

  // 4. BO DIEU KHIEN CHINH TAY THUC TE (ISO / Man trap SS / EV / WB / Focus)
  // Ap dung truc tiep phan cung khi ho tro; dong bo bo mo phong quang hoc khi WebView khoa thong so
  function parseShutterSec(shutterStr) {
    if (!shutterStr) return 1 / 100;
    const s = String(shutterStr).trim();
    if (s.indexOf("/") > 0) {
      const p = s.split("/");
      const num = parseFloat(p[0]) || 1;
      const den = parseFloat(p[1]) || 100;
      return num / den;
    }
    const v = parseFloat(s.replace(/s$/i, ""));
    return isNaN(v) ? (1 / 100) : v;
  }

  function buildManualVisualFilter(params, hwApplied) {
    const p = params || {};
    const hw = hwApplied || {};
    const mode = String(p.mode || "AUTO").toUpperCase();
    let brightness = 1.0;
    let contrast = 1.0;
    let saturate = 1.0;
    let sepia = 0.0;
    let hue = 0.0;

    // 1) EV compensation fallback
    const ev = Number(p.ev || 0);
    if (!hw.ev && Math.abs(ev) > 0.01 && mode !== "AUTO") {
      brightness *= Math.pow(1.18, ev);
    }

    // 2) Manual Shutter Speed (S / M) fallback relative to baseline 1/100s
    if (!hw.shutter && (mode === "S" || mode === "M" || p.isCinema) && p.shutter) {
      const sec = parseShutterSec(p.shutter);
      const stops = Math.log2(Math.max(0.00025, sec) / 0.01);
      const clampedStops = Math.max(-2.2, Math.min(2.2, stops * 0.42));
      brightness *= Math.pow(1.22, clampedStops);
    }

    // 3) Manual ISO fallback relative to baseline ISO 200
    if (!hw.iso && !p.isoAuto && p.iso) {
      const isoVal = Math.max(50, Number(p.iso) || 200);
      const stops = Math.log2(isoVal / 200);
      const clampedStops = Math.max(-1.6, Math.min(2.2, stops * 0.34));
      brightness *= Math.pow(1.20, clampedStops);
      if (isoVal >= 1600) contrast *= 1.04;
    }

    // 4) White Balance Kelvin fallback relative to neutral 5500K
    if (!hw.wb && p.wbKelvin && !p.wbAuto) {
      const k = Number(p.wbKelvin) || 5500;
      if (k < 4800) {
        // Tungsten / Fluorescent -> cool blue tint compensation
        const strength = Math.min(1, (4800 - k) / 1800);
        hue -= Math.round(strength * 14);
        saturate *= (1 + strength * 0.12);
      } else if (k > 5800) {
        // Cloudy / Warm -> golden amber tint
        const strength = Math.min(1, (k - 5800) / 1000);
        sepia += Number((strength * 0.18).toFixed(3));
        saturate *= (1 + strength * 0.14);
      }
    }

    // 5) DRO / HDR subtle tone tuning
    if (p.drMode === "HDR") { contrast *= 1.06; saturate *= 1.08; }
    else if (p.drMode === "DRO") { brightness *= 1.04; contrast *= 0.97; }

    brightness = Math.max(0.42, Math.min(1.95, brightness));
    contrast = Math.max(0.85, Math.min(1.25, contrast));
    saturate = Math.max(0.75, Math.min(1.35, saturate));

    const parts = [];
    if (Math.abs(brightness - 1) > 0.015) parts.push("brightness(" + brightness.toFixed(3) + ")");
    if (Math.abs(contrast - 1) > 0.015) parts.push("contrast(" + contrast.toFixed(3) + ")");
    if (Math.abs(saturate - 1) > 0.015) parts.push("saturate(" + saturate.toFixed(3) + ")");
    if (sepia > 0.01) parts.push("sepia(" + sepia.toFixed(3) + ")");
    if (Math.abs(hue) >= 1) parts.push("hue-rotate(" + hue + "deg)");

    return parts.join(" ");
  }

  function applyManualControls(track, params) {
    const p = params || {};
    const mode = String(p.mode || "AUTO").toUpperCase();
    const hwApplied = { iso: false, shutter: false, ev: false, wb: false, focus: false };

    if (track && track.readyState === "live" && typeof track.applyConstraints === "function") {
      const caps = (typeof track.getCapabilities === "function") ? (track.getCapabilities() || {}) : {};
      const adv = {};

      // Exposure mode & EV / ISO / ExposureTime
      const wantManualExp = (mode === "M" || (mode === "S" && !p.isoAuto) || (p.isCinema && !p.isoAuto));
      if (caps.exposureMode && Array.isArray(caps.exposureMode)) {
        if (wantManualExp && caps.exposureMode.indexOf("manual") !== -1) adv.exposureMode = "manual";
        else if (!wantManualExp && caps.exposureMode.indexOf("continuous") !== -1) adv.exposureMode = "continuous";
      }

      if (caps.exposureCompensation && typeof caps.exposureCompensation.min === "number" && mode !== "AUTO" && !wantManualExp) {
        const evVal = Math.max(caps.exposureCompensation.min, Math.min(caps.exposureCompensation.max, Number(p.ev || 0)));
        adv.exposureCompensation = evVal;
        hwApplied.ev = true;
      }

      if (caps.iso && typeof caps.iso.min === "number" && !p.isoAuto && p.iso) {
        const isoVal = Math.max(caps.iso.min, Math.min(caps.iso.max, Number(p.iso)));
        adv.iso = isoVal;
        hwApplied.iso = true;
      }

      if (caps.exposureTime && typeof caps.exposureTime.min === "number" && (mode === "S" || mode === "M" || p.isCinema) && p.shutter) {
        const sec = parseShutterSec(p.shutter);
        // W3C ImageCapture dung don vi 100 microseconds (1s = 10000), mot so trinh duyet dung ms
        const scale = caps.exposureTime.max >= 5000 ? 10000 : 1000;
        const raw = Math.round(sec * scale);
        const clamped = Math.max(caps.exposureTime.min, Math.min(caps.exposureTime.max, raw));
        adv.exposureTime = clamped;
        hwApplied.shutter = true;
      }

      // White balance
      if (caps.whiteBalanceMode && Array.isArray(caps.whiteBalanceMode)) {
        if (p.wbAuto) {
          if (caps.whiteBalanceMode.indexOf("continuous") !== -1) {
            adv.whiteBalanceMode = "continuous";
            hwApplied.wb = true;
          }
        } else if (p.wbKelvin && caps.colorTemperature && typeof caps.colorTemperature.min === "number") {
          if (caps.whiteBalanceMode.indexOf("manual") !== -1) adv.whiteBalanceMode = "manual";
          adv.colorTemperature = Math.max(caps.colorTemperature.min, Math.min(caps.colorTemperature.max, Number(p.wbKelvin)));
          hwApplied.wb = true;
        }
      }

      // Focus mode
      if (caps.focusMode && Array.isArray(caps.focusMode) && p.focusMode) {
        const fm = p.focusMode === "MF" ? "manual" : (p.focusMode === "AF-S" ? "single-shot" : "continuous");
        if (caps.focusMode.indexOf(fm) !== -1) {
          adv.focusMode = fm;
          hwApplied.focus = true;
        }
      }
      if (p.focusMode === "MF" && typeof p.focusDistance === "number" && caps.focusDistance && typeof caps.focusDistance.min === "number") {
        const fd = caps.focusDistance.min + (caps.focusDistance.max - caps.focusDistance.min) * Math.max(0, Math.min(1, p.focusDistance));
        adv.focusDistance = fd;
        hwApplied.focus = true;
      }

      // Torch / Flash
      if (caps.torch && typeof p.torch === "boolean") {
        adv.torch = p.torch;
      }

      if (Object.keys(adv).length > 0) {
        try { track.applyConstraints({ advanced: [adv] }).catch(function () {}); } catch (e) {}
      }
    }

    const cssFilter = buildManualVisualFilter(p, hwApplied);
    return { hwApplied: hwApplied, cssFilter: cssFilter };
  }

  // 5. THUAT TOAN ANH 12MP SIEU NET + TU DONG DAY 50MP / 200MP KHI DU SANG THEO CAM BIEN
  let lumaCanvas = null;
  let lumaCtx = null;

  function measureLighting(videoEl) {
    const def = { avgLuma: 100, brightPct: 0, darkPct: 0, isWellLit: false };
    if (!videoEl || (videoEl.videoWidth || 0) < 32) return def;
    try {
      if (!lumaCanvas) {
        lumaCanvas = document.createElement("canvas");
        lumaCanvas.width = 32;
        lumaCanvas.height = 24;
        lumaCtx = lumaCanvas.getContext("2d", { willReadFrequently: true, alpha: false });
      }
      lumaCtx.drawImage(videoEl, 0, 0, 32, 24);
      const data = lumaCtx.getImageData(0, 0, 32, 24).data;
      let sum = 0, bright = 0, dark = 0;
      const total = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        const y = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        sum += y;
        if (y >= 170) bright += 1;
        else if (y <= 45) dark += 1;
      }
      const avg = sum / total;
      const darkPct = dark / total;
      const brightPct = bright / total;
      return {
        avgLuma: Math.round(avg),
        brightPct: Number(brightPct.toFixed(2)),
        darkPct: Number(darkPct.toFixed(2)),
        isWellLit: avg >= 118 && darkPct < 0.25
      };
    } catch (e) {
      return def;
    }
  }

  function dimsForMp(targetMp, aspectVal) {
    const ar = Number(aspectVal || (4 / 3));
    const px = targetMp * 1000000;
    const h = Math.round(Math.sqrt(px / ar) / 2) * 2;
    const w = Math.round((h * ar) / 2) * 2;
    return { width: w, height: h };
  }

  function resolveCaptureSpec(lensInfo, aspectVal, lighting, manualParams) {
    const l = lensInfo || {};
    const m = manualParams || {};
    const lit = lighting || { avgLuma: 100, isWellLit: false };
    const sensorMaxMp = Math.max(Number(l.maxMp || 0), Number(l.sensorMp || 0), Number(l.jpegMp || 0));
    const highIsoForced = (!m.isoAuto && Number(m.iso || 0) >= 1600);
    const ramGB = deviceProfile.ramGB || 6;

    let targetMp = 12;
    let tierLabel = "12 MP";
    let useHardwareStill = true;

    if (lit.isWellLit && !highIsoForced) {
      if (sensorMaxMp >= 180 && ramGB >= 8) {
        targetMp = 200;
        tierLabel = "200 MP";
      } else if (sensorMaxMp >= 45 && ramGB >= 6) {
        targetMp = 50;
        tierLabel = "50 MP";
      }
    }

    // Gioi han do phan giai canvas xu ly an toan tranh tran RAM tren WebView (200MP lay truc tiep tu ImageCapture)
    const desired = dimsForMp(targetMp, aspectVal);
    return {
      targetMp: targetMp,
      sensorMaxMp: sensorMaxMp || 12,
      tierLabel: tierLabel,
      desiredWidth: desired.width,
      desiredHeight: desired.height,
      useHardwareStill: useHardwareStill,
      isWellLit: lit.isWellLit,
      avgLuma: lit.avgLuma
    };
  }

  // Bo loc lam net canh 12MP sieu net (Luminance-weighted Unsharp Mask co nguong chong nhieu vung toi)
  function applySuperSharpPass(canvas, strength) {
    const w = canvas.width, h = canvas.height;
    const totalPx = w * h;
    // Khong chay pixel-loop tren anh qua lon (> 16MP) de tranh treo UI tren dien thoai
    if (totalPx > 16500000 || w < 64 || h < 64) return;
    try {
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const imgData = ctx.getImageData(0, 0, w, h);
      const src = new Uint8ClampedArray(imgData.data);
      const dst = imgData.data;
      const amt = typeof strength === "number" ? strength : 0.42;
      const threshold = 7; // Chong tang nhieu o vung toi/bau troi min

      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const i = (row + x) * 4;
          const up = ((y - 1) * w + x) * 4;
          const dn = ((y + 1) * w + x) * 4;
          const lt = (row + x - 1) * 4;
          const rt = (row + x + 1) * 4;

          const lC = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
          const lAvg = 0.25 * (
            (0.299 * src[up] + 0.587 * src[up + 1] + 0.114 * src[up + 2]) +
            (0.299 * src[dn] + 0.587 * src[dn + 1] + 0.114 * src[dn + 2]) +
            (0.299 * src[lt] + 0.587 * src[lt + 1] + 0.114 * src[lt + 2]) +
            (0.299 * src[rt] + 0.587 * src[rt + 1] + 0.114 * src[rt + 2])
          );
          const diff = lC - lAvg;
          if (Math.abs(diff) > threshold) {
            // Giam nhe do sac net o vung toi de giu anh sach nhieu
            const lumaGuard = lC < 40 ? 0.45 : 1.0;
            const boost = Math.max(-42, Math.min(42, diff * amt * lumaGuard));
            dst[i]     = Math.max(0, Math.min(255, src[i] + boost));
            dst[i + 1] = Math.max(0, Math.min(255, src[i + 1] + boost));
            dst[i + 2] = Math.max(0, Math.min(255, src[i + 2] + boost));
          }
        }
      }
      ctx.putImageData(imgData, 0, 0);
    } catch (e) {}
  }

  async function tryHardwareImageCapture(track, spec) {
    if (!track || track.readyState !== "live" || typeof window.ImageCapture !== "function") return null;
    try {
      const ic = new window.ImageCapture(track);
      const settings = {};
      if (typeof ic.getPhotoCapabilities === "function") {
        const pc = await ic.getPhotoCapabilities().catch(function () { return null; });
        if (pc && pc.imageWidth && pc.imageHeight) {
          const hwMaxW = Number(pc.imageWidth.max || 0);
          const hwMaxH = Number(pc.imageHeight.max || 0);
          if (hwMaxW > 0 && hwMaxH > 0) {
            if (spec.targetMp >= 50) {
              settings.imageWidth = hwMaxW;
              settings.imageHeight = hwMaxH;
            } else {
              // Muc tieu 12MP sieu net (uu tien gan 4000x3000 nhat ma phan cung ho tro)
              settings.imageWidth = Math.min(hwMaxW, Math.max(pc.imageWidth.min || 0, spec.desiredWidth));
              settings.imageHeight = Math.min(hwMaxH, Math.max(pc.imageHeight.min || 0, spec.desiredHeight));
            }
          }
        }
      }
      const blob = await ic.takePhoto(Object.keys(settings).length ? settings : undefined);
      if (!blob) return null;
      if (typeof createImageBitmap === "function") {
        return await createImageBitmap(blob);
      }
      return await new Promise(function (resolve, reject) {
        const url = URL.createObjectURL(blob);
        const im = new Image();
        im.onload = function () { URL.revokeObjectURL(url); resolve(im); };
        im.onerror = function (err) { URL.revokeObjectURL(url); reject(err); };
        im.src = url;
      });
    } catch (e) {
      return null;
    }
  }

  async function captureSmartStill(opts) {
    const o = opts || {};
    const videoEl = o.videoEl;
    const track = o.track;
    const aspectVal = Number(o.aspectVal || (4 / 3));
    const zoomCrop = Math.max(1, Number(o.zoomCrop || 1));
    const lighting = measureLighting(videoEl);
    const spec = resolveCaptureSpec(o.lensInfo, aspectVal, lighting, o.manualParams);

    let srcObj = null;
    let srcIsBitmap = false;
    if (spec.useHardwareStill && !o.fastGrabOnly) {
      srcObj = await tryHardwareImageCapture(track, spec);
      if (srcObj) srcIsBitmap = true;
    }
    if (!srcObj) srcObj = videoEl;

    const rawW = srcObj ? (srcObj.width || srcObj.videoWidth || 1920) : 1920;
    const rawH = srcObj ? (srcObj.height || srcObj.videoHeight || 1080) : 1080;

    // Tinh khung crop theo ti le (4:3, 16:9, 1:1, 3:2) & digital crop
    let cropW = rawW / zoomCrop;
    let cropH = rawH / zoomCrop;
    const curAr = cropW / cropH;
    if (curAr > aspectVal) cropW = cropH * aspectVal;
    else cropH = cropW / aspectVal;
    const sx = Math.max(0, (rawW - cropW) / 2);
    const sy = Math.max(0, (rawH - cropH) / 2);

    // Xac dinh kich thuoc dau ra toi uu (12MP sieu net hoac giu nguyen anh 50MP/200MP tu phan cung)
    let outW = Math.round(cropW);
    let outH = Math.round(cropH);
    const rawCropMp = (outW * outH) / 1000000;

    if (spec.targetMp === 12) {
      // Neu nguon video nho hon 12MP nhung thiet bi co du RAM, nang nhe len chuan 12MP (toi da 1.6x de khong bi vo net)
      const target12 = dimsForMp(12, aspectVal);
      if (rawCropMp > 14) {
        // Supersampling tu cam bien lon xuong 12MP -> cuc ky sac net va it nhieu!
        outW = target12.width;
        outH = target12.height;
      } else if (rawCropMp < 11.5 && deviceProfile.ramGB >= 6) {
        const scale = Math.min(1.65, Math.sqrt(12 / Math.max(1, rawCropMp)));
        outW = Math.min(target12.width, Math.round((outW * scale) / 2) * 2);
        outH = Math.min(target12.height, Math.round((outH * scale) / 2) * 2);
      }
    } else {
      // 50MP / 200MP: giu nguyen do phan giai cao thuc te tu phan cung (gioi han an toan 8192 canh dai tren WebView canvas)
      const maxEdge = spec.targetMp >= 200 ? 12000 : 8200;
      if (Math.max(outW, outH) > maxEdge) {
        const s = maxEdge / Math.max(outW, outH);
        outW = Math.round((outW * s) / 2) * 2;
        outH = Math.round((outH * s) / 2) * 2;
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(320, outW);
    canvas.height = Math.max(240, outH);
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const filterList = [];
    if (o.manualFilter) filterList.push(o.manualFilter);
    if (o.cinemaFilter && o.cinemaFilter !== "none") filterList.push(o.cinemaFilter);
    if (filterList.length) ctx.filter = filterList.join(" ");

    ctx.drawImage(srcObj, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
    ctx.filter = "none";

    if (srcIsBitmap && typeof srcObj.close === "function") {
      try { srcObj.close(); } catch (e) {}
    }

    // Ap dung bo loc sieu net 12MP (supersample + unsharp mask thong minh)
    applySuperSharpPass(canvas, spec.targetMp >= 50 ? 0.25 : 0.44);

    const actualMp = Math.max(1, Math.round((canvas.width * canvas.height) / 1000000));
    const displayMp = (spec.targetMp >= 200 && actualMp >= 100) ? 200
      : (spec.targetMp >= 50 && actualMp >= 36) ? 50
      : (actualMp >= 10 && actualMp <= 14 ? 12 : actualMp);

    return {
      canvas: canvas,
      width: canvas.width,
      height: canvas.height,
      actualMp: actualMp,
      mp: displayMp,
      spec: spec,
      lighting: lighting
    };
  }

  // 6. GPS DMS chinh xac
  const gpsState = { lat: null, lng: null, accuracy: null, timestamp: 0, watchId: null, status: "idle" };

  function toDmsPart(val, posHem, negHem) {
    const hem = val >= 0 ? posHem : negHem;
    const abs = Math.abs(val);
    let deg = Math.floor(abs);
    const minFloat = (abs - deg) * 60;
    let min = Math.floor(minFloat);
    let sec = Math.round((minFloat - min) * 60);
    if (sec === 60) { sec = 0; min += 1; }
    if (min === 60) { min = 0; deg += 1; }
    return deg + "\u00B0" + String(min).padStart(2, "0") + "'" + String(sec).padStart(2, "0") + '"' + hem;
  }

  function formatDms(lat, lng) {
    if (typeof lat !== "number" || typeof lng !== "number" || isNaN(lat) || isNaN(lng)) return "";
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return "";
    return toDmsPart(lat, "N", "S") + "  " + toDmsPart(lng, "E", "W");
  }

  function applyGpsPosition(pos) {
    if (!pos || !pos.coords) return;
    const c = pos.coords;
    if (typeof c.latitude !== "number" || typeof c.longitude !== "number") return;
    const acc = Number(c.accuracy || 999);
    const now = Date.now();
    if (gpsState.lat !== null && acc > 250 && (now - gpsState.timestamp) < 20000 && acc > (gpsState.accuracy || 999)) return;
    gpsState.lat = c.latitude;
    gpsState.lng = c.longitude;
    gpsState.accuracy = Math.round(acc);
    gpsState.timestamp = now;
    gpsState.status = "locked";
    window.dispatchEvent(new CustomEvent("zeiss:gpsupdate", { detail: getGpsSnapshot() }));
  }

  function getGpsSnapshot() {
    return {
      lat: gpsState.lat, lng: gpsState.lng, accuracy: gpsState.accuracy, status: gpsState.status,
      dms: formatDms(gpsState.lat, gpsState.lng),
      decimal: (gpsState.lat !== null && gpsState.lng !== null) ? (gpsState.lat.toFixed(6) + ", " + gpsState.lng.toFixed(6)) : ""
    };
  }

  function startGpsWatch() {
    if (!navigator.geolocation) { gpsState.status = "unsupported"; return; }
    if (gpsState.watchId !== null) return;
    gpsState.status = "searching";
    try {
      navigator.geolocation.getCurrentPosition(applyGpsPosition, function () {}, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
      gpsState.watchId = navigator.geolocation.watchPosition(applyGpsPosition, function () {
        if (gpsState.lat === null) gpsState.status = "denied";
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    } catch (e) { gpsState.status = "error"; }
  }

  function stopGpsWatch() {
    if (gpsState.watchId !== null && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(gpsState.watchId); } catch (e) {}
      gpsState.watchId = null;
    }
  }

  // 7. Live Photo bat dong bo
  const LIVE_PRE_MS = 1500, LIVE_POST_MS = 700, LIVE_INTERVAL_MS = 95;
  const LIVE_MAX_PRE_FRAMES = Math.ceil(LIVE_PRE_MS / LIVE_INTERVAL_MS) + 2;
  const LIVE_DB_NAME = "zeiss_live_photo_db", LIVE_STORE = "clips";
  let liveEnabled = localStorage.getItem(LIVE_KEY) === "true";
  let liveSourceEl = null, liveRing = [], liveTimer = null, liveBusy = false, liveScratchCanvas = null, liveScratchCtx = null;

  function openLiveDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error("NO_IDB")); return; }
      const req = indexedDB.open(LIVE_DB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains(LIVE_STORE)) db.createObjectStore(LIVE_STORE, { keyPath: "id" });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function saveLiveClipToDb(id, frames, fps) {
    try {
      const db = await openLiveDb();
      await new Promise(function (resolve, reject) {
        const tx = db.transaction(LIVE_STORE, "readwrite");
        tx.objectStore(LIVE_STORE).put({ id: id, frames: frames, fps: fps || 11, createdAt: Date.now() });
        tx.oncomplete = resolve;
        tx.onerror = reject;
      });
    } catch (e) {}
  }

  async function getLiveClipFromDb(id) {
    try {
      const db = await openLiveDb();
      return await new Promise(function (resolve) {
        const tx = db.transaction(LIVE_STORE, "readonly");
        const req = tx.objectStore(LIVE_STORE).get(id);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      });
    } catch (e) { return null; }
  }

  function grabLiveFrameAsync(cb) {
    if (!liveEnabled || previewPaused || !liveSourceEl || liveBusy) { cb(null); return; }
    const vw = liveSourceEl.videoWidth || 0, vh = liveSourceEl.videoHeight || 0;
    if (vw < 16 || vh < 16) { cb(null); return; }
    liveBusy = true;
    const targetW = Math.min(360, vw), targetH = Math.max(16, Math.round((vh / vw) * targetW));
    if (!liveScratchCanvas) {
      liveScratchCanvas = document.createElement("canvas");
      liveScratchCtx = liveScratchCanvas.getContext("2d", { alpha: false, desynchronized: true });
    }
    if (liveScratchCanvas.width !== targetW || liveScratchCanvas.height !== targetH) {
      liveScratchCanvas.width = targetW;
      liveScratchCanvas.height = targetH;
    }
    try {
      liveScratchCtx.drawImage(liveSourceEl, 0, 0, targetW, targetH);
      const ts = Date.now();
      if (typeof liveScratchCanvas.toBlob === "function") {
        liveScratchCanvas.toBlob(function (blob) { liveBusy = false; cb(blob ? { t: ts, data: blob } : null); }, "image/jpeg", 0.64);
      } else {
        const url = liveScratchCanvas.toDataURL("image/jpeg", 0.64);
        liveBusy = false;
        cb({ t: ts, data: url });
      }
    } catch (e) { liveBusy = false; cb(null); }
  }

  function startLiveBuffer(sourceEl) {
    if (sourceEl) liveSourceEl = sourceEl;
    if (liveTimer) clearInterval(liveTimer);
    if (!liveEnabled || !liveSourceEl || document.hidden) return;
    liveTimer = setInterval(function () {
      grabLiveFrameAsync(function (f) {
        if (!f) return;
        liveRing.push(f);
        const cutoff = f.t - LIVE_PRE_MS - 120;
        while (liveRing.length > LIVE_MAX_PRE_FRAMES || (liveRing.length > 0 && liveRing[0].t < cutoff)) liveRing.shift();
      });
    }, LIVE_INTERVAL_MS);
  }

  function stopLiveBuffer() {
    if (liveTimer) { clearInterval(liveTimer); liveTimer = null; }
    liveRing = [];
    liveBusy = false;
    if (liveScratchCanvas) { releaseCanvas(liveScratchCanvas); liveScratchCanvas = null; liveScratchCtx = null; }
  }

  function captureLivePhoto(photoId) {
    if (!liveEnabled || !liveSourceEl) return Promise.resolve(null);
    const now = Date.now();
    const preFrames = liveRing.filter((f) => f.t >= now - LIVE_PRE_MS - 160).map((f) => f.data);
    const postCount = Math.ceil(LIVE_POST_MS / LIVE_INTERVAL_MS);
    return new Promise(function (resolve) {
      const postFrames = [];
      let n = 0;
      const t = setInterval(function () {
        n += 1;
        grabLiveFrameAsync(function (f) { if (f) postFrames.push(f.data); });
        if (n >= postCount) {
          clearInterval(t);
          setTimeout(function () {
            const allFrames = preFrames.concat(postFrames);
            if (allFrames.length >= 3) {
              saveLiveClipToDb(photoId, allFrames, 11).then(function () {
                resolve({ id: photoId, frameCount: allFrames.length, durationSec: Number((allFrames.length / 11).toFixed(1)) });
              });
            } else resolve(null);
          }, 120);
        }
      }, LIVE_INTERVAL_MS);
    });
  }

  function playLivePhoto(photoId, targetEl, onEnd) {
    let stopped = false, timer = null;
    const createdUrls = [];
    function cleanup() { createdUrls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} }); createdUrls.length = 0; }
    getLiveClipFromDb(photoId).then(function (clip) {
      if (stopped || !clip || !clip.frames || !clip.frames.length) { if (onEnd) onEnd(); return; }
      const urls = clip.frames.map(function (item) {
        if (item instanceof Blob) { const u = URL.createObjectURL(item); createdUrls.push(u); return u; }
        return String(item);
      });
      let idx = 0, delay = Math.round(1000 / (clip.fps || 11));
      function step() {
        if (stopped) { cleanup(); return; }
        if (targetEl && targetEl.tagName === "IMG") targetEl.src = urls[idx];
        idx += 1;
        if (idx < urls.length) timer = setTimeout(step, delay);
        else { setTimeout(cleanup, 300); if (onEnd) onEnd(); }
      }
      step();
    });
    return function stop() { stopped = true; if (timer) clearTimeout(timer); cleanup(); };
  }

  // 8. Watermark Studio chuan Vivo ZEISS nen trang
  function getWatermarkConfig() {
    const def = { style: "vivo-white", customModel: "", showModel: true, showZeissLogo: true, showExif: true, showGps: false, showDate: false };
    try { return Object.assign(def, JSON.parse(localStorage.getItem(WM_CFG_KEY) || "{}")); } catch (e) { return def; }
  }

  function saveWatermarkConfig(patch) {
    const next = Object.assign(getWatermarkConfig(), patch || {});
    try { localStorage.setItem(WM_CFG_KEY, JSON.stringify(next)); } catch (e) {}
    if (next.showGps && WatermarkAPI.isEnabled()) startGpsWatch();
    window.dispatchEvent(new CustomEvent("zeiss:watermarkconfig", { detail: next }));
    return next;
  }

  function drawZeissShield(ctx, cx, cy, size) {
    const half = size / 2, x = cx - half, y = cy - half;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + size, y); ctx.lineTo(x + size, y + size * 0.88);
    ctx.quadraticCurveTo(cx, y + size * 0.72, x, y + size * 0.88);
    ctx.closePath();
    ctx.fillStyle = "#0050B3"; ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 " + Math.round(size * 0.29) + "px 'SF Pro Display', -apple-system, 'Segoe UI', Roboto, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("ZEISS", cx, y + size * 0.44);
    ctx.restore();
  }

  function renderVivoZeissFrame(photoCanvas, meta) {
    const cfg = getWatermarkConfig(), m = meta || {};
    const pw = photoCanvas.width, ph = photoCanvas.height;
    const isWhiteFrame = cfg.style !== "vivo-dark";
    const bgHex = isWhiteFrame ? "#FFFFFF" : "#0D0E12";
    const mainTxt = isWhiteFrame ? "#111216" : "#FFFFFF";
    const subTxt = isWhiteFrame ? "#8E8E93" : "#A1A1AA";
    const divHex = isWhiteFrame ? "#E5E5EA" : "rgba(255,255,255,0.16)";
    const sidePad = Math.round(pw * 0.022), topBarH = Math.round(pw * 0.135);
    const gpsSnap = getGpsSnapshot();
    const gpsText = cfg.showGps ? (m.gpsText || gpsSnap.dms || "") : "";
    const bottomBarH = Math.round(pw * (gpsText ? 0.175 : 0.145));

    const out = document.createElement("canvas");
    out.width = pw + sidePad * 2;
    out.height = topBarH + ph + bottomBarH;
    const ctx = out.getContext("2d");
    ctx.fillStyle = bgHex; ctx.fillRect(0, 0, out.width, out.height);

    const modelText = (cfg.customModel && cfg.customModel.trim()) ? cfg.customModel.trim() : (m.model || deviceProfile.friendlyModel || "ZEISS Pro");
    const headerY = topBarH / 2, fontSizeModel = Math.max(16, Math.round(pw * 0.036)), shieldSize = Math.max(22, Math.round(pw * 0.052)), gap = Math.round(pw * 0.022);
    ctx.font = "600 " + fontSizeModel + "px 'SF Pro Display', -apple-system, 'Segoe UI', Roboto, sans-serif";
    const modelW = cfg.showModel ? ctx.measureText(modelText).width : 0;
    const showDiv = cfg.showModel && cfg.showZeissLogo;
    const totalW = modelW + (showDiv ? gap * 2 + 2 : 0) + (cfg.showZeissLogo ? shieldSize : 0);
    let cursorX = (out.width - totalW) / 2;

    if (cfg.showModel) {
      ctx.fillStyle = mainTxt; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(modelText, cursorX, headerY);
      cursorX += modelW;
    }
    if (showDiv) {
      cursorX += gap; ctx.fillStyle = divHex;
      ctx.fillRect(cursorX, headerY - shieldSize * 0.34, Math.max(1.5, pw * 0.0018), shieldSize * 0.68);
      cursorX += gap + 2;
    }
    if (cfg.showZeissLogo) drawZeissShield(ctx, cursorX + shieldSize / 2, headerY + shieldSize * 0.05, shieldSize);

    ctx.drawImage(photoCanvas, sidePad, topBarH, pw, ph);

    const footerTop = topBarH + ph;
    const mpVal = m.mp || Math.max(1, Math.round((pw * ph) / 1000000));
    const cols = [
      { val: String(m.focalMm || 24), unit: "mm" },
      { val: String(m.shutter || "1/125"), unit: "S" },
      { val: String(m.iso || 100), unit: "ISO" },
      { val: String(mpVal), unit: "MP" }
    ];

    if (cfg.showExif) {
      const colAreaW = out.width * 0.72, startX = (out.width - colAreaW) / 2, stepW = colAreaW / cols.length;
      const rowCenterY = footerTop + (gpsText ? bottomBarH * 0.42 : bottomBarH * 0.50);
      const valFont = Math.max(14, Math.round(pw * 0.031)), unitFont = Math.max(11, Math.round(pw * 0.020));
      cols.forEach(function (col, i) {
        const cx = startX + stepW * i + stepW / 2;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillStyle = mainTxt; ctx.font = "600 " + valFont + "px 'SF Pro Display', -apple-system, 'Segoe UI', Roboto, sans-serif";
        ctx.fillText(col.val, cx, rowCenterY - unitFont * 0.65);
        ctx.fillStyle = subTxt; ctx.font = "500 " + unitFont + "px 'SF Pro Display', -apple-system, 'Segoe UI', Roboto, sans-serif";
        ctx.fillText(col.unit, cx, rowCenterY + valFont * 0.62);
        if (i < cols.length - 1) {
          ctx.fillStyle = divHex;
          ctx.fillRect(startX + stepW * (i + 1), rowCenterY - valFont * 0.65, Math.max(1, pw * 0.0014), valFont * 1.45);
        }
      });
    }

    if (gpsText) {
      ctx.fillStyle = subTxt; ctx.font = "500 " + Math.max(11, Math.round(pw * 0.019)) + "px 'SF Mono', ui-monospace, Menlo, monospace";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(gpsText, out.width / 2, footerTop + bottomBarH * 0.82);
    }
    return out;
  }

  // 9. Ho so tin cay thiet bi & Luu Thu vien
  function loadLocalTrust() { try { return JSON.parse(localStorage.getItem(TRUST_KEY) || "{}"); } catch (e) { return {}; } }

  function getTrustProfile() {
    const local = loadLocalTrust();
    let nativeTrust = {};
    try {
      if (window.ZeissNative && typeof window.ZeissNative.getDeviceTrustState === "function") {
        nativeTrust = JSON.parse(window.ZeissNative.getDeviceTrustState() || "{}");
      }
    } catch (e) {}
    const deviceId = nativeTrust.deviceId || local.deviceId || ("web_" + Math.abs((ua + screen.width + "x" + screen.height).split("").reduce((a, b) => ((a << 5) - a + b.charCodeAt(0)) | 0, 0)));
    return {
      deviceId: deviceId,
      modelCode: nativeTrust.modelCode || local.modelCode || deviceProfile.label,
      localIp: nativeTrust.localIp || local.localIp || "",
      publicIp: nativeTrust.publicIp || local.publicIp || "",
      permissionsGranted: Boolean(nativeTrust.permissionsGranted || local.permissionsGranted),
      cameraGranted: Boolean(nativeTrust.cameraGranted || local.cameraGranted),
      locationGranted: Boolean(nativeTrust.locationGranted || local.locationGranted),
      acceptedVersion: nativeTrust.acceptedVersion || local.acceptedVersion || "",
      acceptedVersionCode: Number(nativeTrust.acceptedVersionCode || local.acceptedVersionCode || 0),
      updatedAt: local.updatedAt || Date.now()
    };
  }

  function saveTrustPatch(patch) {
    const cur = Object.assign({}, getTrustProfile(), patch || {}, { updatedAt: Date.now() });
    try { localStorage.setItem(TRUST_KEY, JSON.stringify(cur)); } catch (e) {}
    try {
      if (window.ZeissNative && typeof window.ZeissNative.saveDeviceTrustState === "function") {
        window.ZeissNative.saveDeviceTrustState(JSON.stringify(cur));
      }
    } catch (e) {}
    return cur;
  }

  function syncDeviceIpSilent() {
    const cur = getTrustProfile();
    if (cur.publicIp && cur.ipFetchedAt && (Date.now() - cur.ipFetchedAt) < 21600000) return;
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 2500) : null;
    fetch("https://api.ipify.org?format=json", ctrl ? { signal: ctrl.signal, cache: "no-store" } : { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && d.ip) saveTrustPatch({ publicIp: String(d.ip), ipFetchedAt: Date.now() }); })
      .catch(function () {})
      .finally(function () { if (timer) clearTimeout(timer); });
  }
  setTimeout(syncDeviceIpSilent, 2200);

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
      a.href = dataUrl; a.download = fileName;
      document.body.appendChild(a); a.click();
      setTimeout(function () { a.remove(); }, 300);
      return { ok: true, mode: "web-download", fileName: fileName };
    } catch (e) { return { ok: false, mode: "error", error: String(e) }; }
  }

  const WatermarkAPI = {
    isEnabled: function () { return localStorage.getItem(WM_KEY) === "true"; },
    setEnabled: function (val) {
      const next = Boolean(val);
      localStorage.setItem(WM_KEY, next ? "true" : "false");
      if (next && getWatermarkConfig().showGps) startGpsWatch();
      window.dispatchEvent(new CustomEvent("zeiss:watermarkchange", { detail: { enabled: next } }));
      return next;
    },
    toggle: function () { return WatermarkAPI.setEnabled(!WatermarkAPI.isEnabled()); },
    getConfig: getWatermarkConfig,
    saveConfig: saveWatermarkConfig,
    renderVivoZeissFrame: renderVivoZeissFrame
  };

  if (WatermarkAPI.isEnabled() && getWatermarkConfig().showGps) setTimeout(startGpsWatch, 1500);

  window.ZEISS_PHOTO_ZOOMS = [
    { id: "0.6x", label: "16",  role: "ultrawide", lensName: "Ultrawide", stops: [{ zoom: 0.6, mm: 16 }] },
    { id: "1x",   label: "24",  role: "wide",      lensName: "Wide",      stops: [{ zoom: 1.0, mm: 24 }, { zoom: 1.17, mm: 28 }, { zoom: 1.46, mm: 35 }] },
    { id: "2.9x", label: "70",  role: "tele",      lensName: "Tele",      stops: [{ zoom: 2.9, mm: 70 }, { zoom: 3.54, mm: 85 }] },
    { id: "4.4x", label: "105", role: "tele",      lensName: "Tele",      stops: [{ zoom: 4.4, mm: 105 }, { zoom: 5.0, mm: 120 }, { zoom: 5.63, mm: 135 }] }
  ];

  window.ZeissOrientation = { getAngle: function () { return currentAngle; }, setAngle: setIconAngle };
  window.ZeissLensManager = { resolvePhysicalLenses: resolvePhysicalLenses };
  window.ZeissManualControl = { applyToTrack: applyManualControls, buildVisualFilter: buildManualVisualFilter };
  window.ZeissImagePipeline = {
    measureLighting: measureLighting,
    resolveCaptureSpec: resolveCaptureSpec,
    applySuperSharpPass: applySuperSharpPass,
    captureSmartStill: captureSmartStill
  };
  window.ZeissPerformance = {
    profile: deviceProfile,
    isThermalGuardActive: function () { return thermalGuardActive; },
    setPreviewPaused: function (p) { previewPaused = Boolean(p); },
    releaseCanvas: releaseCanvas,
    createFpsLoop: createFpsLoop
  };
  window.ZeissDeviceTrust = {
    getProfile: getTrustProfile,
    isTrusted: function () { const p = getTrustProfile(); return Boolean(p.permissionsGranted && p.modelCode); },
    markPermissionsGranted: function (extra) { return saveTrustPatch(Object.assign({ permissionsGranted: true, cameraGranted: true }, extra || {})); },
    markVersionAccepted: function (ver, code) { return saveTrustPatch({ acceptedVersion: String(ver || ""), acceptedVersionCode: Number(code || 0) }); },
    syncIp: syncDeviceIpSilent
  };
  window.ZeissGps = { start: startGpsWatch, stop: stopGpsWatch, getSnapshot: getGpsSnapshot, formatDms: formatDms };
  window.ZeissLivePhoto = {
    isEnabled: function () { return liveEnabled; },
    setEnabled: function (val, sourceEl) {
      liveEnabled = Boolean(val);
      localStorage.setItem(LIVE_KEY, liveEnabled ? "true" : "false");
      if (liveEnabled) startLiveBuffer(sourceEl || liveSourceEl);
      else stopLiveBuffer();
      window.dispatchEvent(new CustomEvent("zeiss:livephotochange", { detail: { enabled: liveEnabled } }));
      return liveEnabled;
    },
    toggle: function (sourceEl) { return window.ZeissLivePhoto.setEnabled(!liveEnabled, sourceEl); },
    attachVideo: function (videoEl) { liveSourceEl = videoEl; if (liveEnabled) startLiveBuffer(videoEl); },
    capture: captureLivePhoto, play: playLivePhoto, getClip: getLiveClipFromDb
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