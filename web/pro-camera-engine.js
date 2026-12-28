(function () {
  const WM_KEY = "zeiss_watermark_enabled";
  const WM_CFG_KEY = "zeiss_watermark_config_v2";
  const TRUST_KEY = "zeiss_device_trust_v1";
  const LIVE_KEY = "zeiss_live_photo_enabled";

  if (localStorage.getItem(WM_KEY) === null) localStorage.setItem(WM_KEY, "false");
  if (localStorage.getItem(LIVE_KEY) === null) localStorage.setItem(LIVE_KEY, "false");

  // #1: Don sach trang thai AI 4 Mua & LUT cu de khong bi ket bo loc mau
  ["zeiss_active_lut", "zeiss_film_lut", "zeiss_ai_season", "zeiss_season_mode", "activeLut", "activeSeason"].forEach(function (k) {
    try { localStorage.removeItem(k); } catch (e) {}
  });

  // 1. CSS khoa khung hinh doc + xoay rieng icon + Thermal Guard (#4 cu)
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

  // 2. Xoay rieng icon khi quay ngang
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

  // 3. Ho so phan cung & Toi uu ngam 60Hz / 60FPS / Nhiet do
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

    // Chuan hoa mot so ma model pho bien sang ten thuong mai truc quan
    const knownMap = {
      "XQ-BC72": "Sony Xperia 1 III",
      "XQ-BC62": "Sony Xperia 1 III",
      "XQ-BC52": "Sony Xperia 1 III",
      "SO-51B": "Sony Xperia 1 III",
      "SOG03": "Sony Xperia 1 III",
      "XQ-CT72": "Sony Xperia 1 IV",
      "XQ-DQ72": "Sony Xperia 1 V",
      "XQ-EC72": "Sony Xperia 1 VI",
      "V2241A": "vivo X90",
      "V2227A": "vivo X90 Pro+",
      "V2309A": "vivo X100",
      "V2324A": "vivo X100 Pro",
      "V2405A": "vivo X200",
      "V2413A": "vivo X200 Pro"
    };
    const upperModel = rawModel.toUpperCase();
    if (knownMap[upperModel]) return knownMap[upperModel];
    if (joined) {
      return joined.replace(/^sony\b/i, "Sony").replace(/^vivo\b/i, "vivo").replace(/^xiaomi\b/i, "Xiaomi").replace(/^samsung\b/i, "Samsung");
    }
    if (isIOS) return "iPhone";
    return "ZEISS Pro Camera";
  }

  function buildDeviceProfile() {
    const nativeInfo = readNativeInfo();
    const friendlyModel = formatFriendlyModel(nativeInfo.manufacturer, nativeInfo.model);
    const label = friendlyModel || (
      isIOS ? "iPhone" :
      /Sony|XQ-|SO-/i.test(ua) ? "Sony Xperia" :
      /vivo|V2\d{3}/i.test(ua) ? "vivo ZEISS" :
      /Xiaomi|Redmi|POCO|2\d{3}/i.test(ua) ? "Xiaomi" :
      /SM-|Samsung/i.test(ua) ? "Samsung Galaxy" : "ZEISS Pro"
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
      friendlyModel: label,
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

  // Giam sat 60FPS & Thermal Guard chay ngam 100%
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
      if (dt > 24) slowFrameStreak = Math.min(slowFrameStreak + 1, 60);
      else if (dt < 19) slowFrameStreak = Math.max(slowFrameStreak - 1, 0);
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

  // 4. Tach bach camera vat ly Ultrawide (0.6x) / Wide (1x - camera 0) / Tele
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
        eq35Mm: eq35,
        aperture: aperture
      };
    });

    const backs = enriched.filter((c) => c.facing === "back").sort((a, b) => a.camNum - b.camNum);
    const front = enriched.find((c) => c.facing === "front") || null;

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

    return { all: enriched, wide: wide, ultrawide: ultrawide, tele: tele, front: front };
  }

  function getOptimalConstraints(facingMode, explicitDeviceId) {
    const video = {
      width: { ideal: deviceProfile.idealWidth },
      height: { ideal: deviceProfile.idealHeight },
      frameRate: { ideal: 60, max: 60 }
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
    if (activeLensRole === "ultrawide" && z <= 0.8) {
      return { requestedZoom: z, hardwareZoom: 1.0, digitalCropFactor: 1.0, sensorInfo: info };
    }
    let hwZoom = 1.0;
    let cropFactor = 1.0;
    if (info.supportsHardwareZoom) {
      hwZoom = Math.min(Math.max(z, info.hwZoomMin), info.hwZoomMax);
      cropFactor = z > info.hwZoomMax ? (z / info.hwZoomMax) : 1.0;
      try { track.applyConstraints({ advanced: [{ zoom: hwZoom }] }).catch(function () {}); } catch (e) {}
    } else {
      cropFactor = z > 1.0 ? z : 1.0;
    }
    return { requestedZoom: z, hardwareZoom: hwZoom, digitalCropFactor: cropFactor, sensorInfo: info };
  }

  // 5. #4 — GPS do chinh xac cao (khong nham lan kinh do/vi do, co loc sai so)
  const gpsState = {
    lat: null,
    lng: null,
    accuracy: null,
    timestamp: 0,
    watchId: null,
    status: "idle"
  };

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
    // Chi nhan vi tri moi neu do chinh xac tot hon hoac ban ghi cu da qua 20 giay
    const acc = Number(c.accuracy || 999);
    const now = Date.now();
    if (gpsState.lat !== null && acc > 250 && (now - gpsState.timestamp) < 20000 && acc > (gpsState.accuracy || 999)) {
      return;
    }
    gpsState.lat = c.latitude;
    gpsState.lng = c.longitude;
    gpsState.accuracy = Math.round(acc);
    gpsState.timestamp = now;
    gpsState.status = "locked";
    window.dispatchEvent(new CustomEvent("zeiss:gpsupdate", { detail: getGpsSnapshot() }));
  }

  function getGpsSnapshot() {
    return {
      lat: gpsState.lat,
      lng: gpsState.lng,
      accuracy: gpsState.accuracy,
      status: gpsState.status,
      dms: formatDms(gpsState.lat, gpsState.lng),
      decimal: (gpsState.lat !== null && gpsState.lng !== null)
        ? (gpsState.lat.toFixed(6) + ", " + gpsState.lng.toFixed(6))
        : ""
    };
  }

  function startGpsWatch() {
    if (!navigator.geolocation) { gpsState.status = "unsupported"; return; }
    if (gpsState.watchId !== null) return;
    gpsState.status = "searching";
    try {
      navigator.geolocation.getCurrentPosition(applyGpsPosition, function () {}, {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0
      });
      gpsState.watchId = navigator.geolocation.watchPosition(applyGpsPosition, function () {
        if (gpsState.lat === null) gpsState.status = "denied";
      }, {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0
      });
    } catch (e) {
      gpsState.status = "error";
    }
  }

  function stopGpsWatch() {
    if (gpsState.watchId !== null && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(gpsState.watchId); } catch (e) {}
      gpsState.watchId = null;
    }
  }

  // 6. #4 — Live Photo Engine (thu truoc 1.5s truoc khi bam chup + 0.7s sau chup, muot & sieu nhe RAM)
  const LIVE_PRE_MS = 1500;
  const LIVE_POST_MS = 700;
  const LIVE_INTERVAL_MS = 67; // ~15fps muot ma, tiet kiem RAM/nhiet
  const LIVE_MAX_PRE_FRAMES = Math.ceil(LIVE_PRE_MS / LIVE_INTERVAL_MS) + 2;
  const LIVE_DB_NAME = "zeiss_live_photo_db";
  const LIVE_STORE = "clips";

  let liveEnabled = localStorage.getItem(LIVE_KEY) === "true";
  let liveSourceEl = null;
  let liveRing = [];
  let liveTimer = null;
  let liveScratchCanvas = null;
  let liveScratchCtx = null;

  function openLiveDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error("NO_IDB")); return; }
      const req = indexedDB.open(LIVE_DB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains(LIVE_STORE)) {
          db.createObjectStore(LIVE_STORE, { keyPath: "id" });
        }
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
        const st = tx.objectStore(LIVE_STORE);
        st.put({ id: id, frames: frames, fps: fps || 15, createdAt: Date.now() });
        tx.oncomplete = resolve;
        tx.onerror = reject;
      });
      // Giu toi da 20 Live Photo gan nhat de khong bao gio day bo nho
      const tx2 = db.transaction(LIVE_STORE, "readwrite");
      const st2 = tx2.objectStore(LIVE_STORE);
      const allReq = st2.getAll();
      allReq.onsuccess = function () {
        const list = (allReq.result || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        list.slice(20).forEach(function (old) { st2.delete(old.id); });
      };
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
    } catch (e) {
      return null;
    }
  }

  function grabLiveFrame() {
    if (!liveEnabled || previewPaused || !liveSourceEl) return null;
    const vw = liveSourceEl.videoWidth || liveSourceEl.width || 0;
    const vh = liveSourceEl.videoHeight || liveSourceEl.height || 0;
    if (vw < 16 || vh < 16) return null;
    const targetW = Math.min(480, vw);
    const targetH = Math.max(16, Math.round((vh / vw) * targetW));
    if (!liveScratchCanvas) {
      liveScratchCanvas = document.createElement("canvas");
      liveScratchCtx = liveScratchCanvas.getContext("2d", { alpha: false });
    }
    if (liveScratchCanvas.width !== targetW || liveScratchCanvas.height !== targetH) {
      liveScratchCanvas.width = targetW;
      liveScratchCanvas.height = targetH;
    }
    try {
      liveScratchCtx.drawImage(liveSourceEl, 0, 0, targetW, targetH);
      return {
        t: Date.now(),
        data: liveScratchCanvas.toDataURL("image/jpeg", 0.72)
      };
    } catch (e) {
      return null;
    }
  }

  function startLiveBuffer(sourceEl) {
    if (sourceEl) liveSourceEl = sourceEl;
    if (liveTimer) clearInterval(liveTimer);
    if (!liveEnabled || !liveSourceEl) return;
    liveTimer = setInterval(function () {
      const f = grabLiveFrame();
      if (!f) return;
      liveRing.push(f);
      const cutoff = f.t - LIVE_PRE_MS - 120;
      while (liveRing.length > LIVE_MAX_PRE_FRAMES || (liveRing.length > 0 && liveRing[0].t < cutoff)) {
        liveRing.shift();
      }
    }, LIVE_INTERVAL_MS);
  }

  function stopLiveBuffer() {
    if (liveTimer) { clearInterval(liveTimer); liveTimer = null; }
    liveRing = [];
    if (liveScratchCanvas) { releaseCanvas(liveScratchCanvas); liveScratchCanvas = null; liveScratchCtx = null; }
  }

  function captureLivePhoto(photoId) {
    if (!liveEnabled || !liveSourceEl) return Promise.resolve(null);
    const now = Date.now();
    // Lay toan bo khung hinh da thu trong 1.5s TRUOC luc bam chup
    const preFrames = liveRing.filter((f) => f.t >= now - LIVE_PRE_MS - 150).map((f) => f.data);
    const postCount = Math.ceil(LIVE_POST_MS / LIVE_INTERVAL_MS);
    return new Promise(function (resolve) {
      const postFrames = [];
      let n = 0;
      const t = setInterval(function () {
        const f = grabLiveFrame();
        if (f) postFrames.push(f.data);
        n += 1;
        if (n >= postCount) {
          clearInterval(t);
          const allFrames = preFrames.concat(postFrames);
          if (allFrames.length >= 4) {
            saveLiveClipToDb(photoId, allFrames, 15).then(function () {
              resolve({ id: photoId, frameCount: allFrames.length, durationSec: Number((allFrames.length / 15).toFixed(1)) });
            });
          } else {
            resolve(null);
          }
        }
      }, LIVE_INTERVAL_MS);
    });
  }

  function playLivePhoto(photoId, targetImgOrCanvas, onEnd) {
    let stopped = false;
    let rafTimer = null;
    getLiveClipFromDb(photoId).then(function (clip) {
      if (stopped || !clip || !clip.frames || !clip.frames.length) {
        if (onEnd) onEnd();
        return;
      }
      let idx = 0;
      const delay = Math.round(1000 / (clip.fps || 15));
      function step() {
        if (stopped) return;
        const src = clip.frames[idx];
        if (targetImgOrCanvas && targetImgOrCanvas.tagName === "IMG") {
          targetImgOrCanvas.src = src;
        } else if (targetImgOrCanvas && targetImgOrCanvas.getContext) {
          const im = new Image();
          im.onload = function () {
            if (stopped) return;
            const ctx = targetImgOrCanvas.getContext("2d");
            if (ctx) ctx.drawImage(im, 0, 0, targetImgOrCanvas.width, targetImgOrCanvas.height);
          };
          im.src = src;
        }
        idx += 1;
        if (idx < clip.frames.length) {
          rafTimer = setTimeout(step, delay);
        } else {
          if (onEnd) onEnd();
        }
      }
      step();
    });
    return function stop() {
      stopped = true;
      if (rafTimer) clearTimeout(rafTimer);
    };
  }

  // 7. #4 — Watermark Studio chuan Vivo ZEISS nen trang (Model + Logo ZEISS | 4 cot mm/S/ISO/MP + GPS)
  function getWatermarkConfig() {
    const def = {
      style: "vivo-white",
      customModel: "",
      showModel: true,
      showZeissLogo: true,
      showExif: true,
      showGps: false,
      showDate: false
    };
    try {
      const saved = JSON.parse(localStorage.getItem(WM_CFG_KEY) || "{}");
      return Object.assign(def, saved);
    } catch (e) {
      return def;
    }
  }

  function saveWatermarkConfig(patch) {
    const next = Object.assign(getWatermarkConfig(), patch || {});
    try { localStorage.setItem(WM_CFG_KEY, JSON.stringify(next)); } catch (e) {}
    if (next.showGps && WatermarkAPI.isEnabled()) startGpsWatch();
    window.dispatchEvent(new CustomEvent("zeiss:watermarkconfig", { detail: next }));
    return next;
  }

  function drawZeissShield(ctx, cx, cy, size) {
    // Logo khien ZEISS xanh dac trung Vivo ZEISS
    const half = size / 2;
    const x = cx - half;
    const y = cy - half;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x + size, y + size * 0.88);
    ctx.quadraticCurveTo(cx, y + size * 0.72, x, y + size * 0.88);
    ctx.closePath();
    ctx.fillStyle = "#0050B3";
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 " + Math.round(size * 0.29) + "px 'SF Pro Display', -apple-system, 'Segoe UI', Roboto, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ZEISS", cx, y + size * 0.44);
    ctx.restore();
  }

  function renderVivoZeissFrame(photoCanvas, meta) {
    const cfg = getWatermarkConfig();
    const m = meta || {};
    const pw = photoCanvas.width;
    const ph = photoCanvas.height;
    const isWhiteFrame = cfg.style !== "vivo-dark";

    const bgHex = isWhiteFrame ? "#FFFFFF" : "#0D0E12";
    const mainTxt = isWhiteFrame ? "#111216" : "#FFFFFF";
    const subTxt = isWhiteFrame ? "#8E8E93" : "#A1A1AA";
    const divHex = isWhiteFrame ? "#E5E5EA" : "rgba(255,255,255,0.16)";

    const sidePad = Math.round(pw * 0.022);
    const topBarH = Math.round(pw * 0.135);
    const gpsSnap = getGpsSnapshot();
    const gpsText = cfg.showGps ? (m.gpsText || gpsSnap.dms || "") : "";
    const bottomBarH = Math.round(pw * (gpsText ? 0.175 : 0.145));

    const out = document.createElement("canvas");
    out.width = pw + sidePad * 2;
    out.height = topBarH + ph + bottomBarH;
    const ctx = out.getContext("2d");

    // Nen khung trang tinh te chuan Vivo
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, out.width, out.height);

    // 1. Thanh tren: [Ten Model may]  |  [Logo ZEISS] can giua
    const modelText = (cfg.customModel && cfg.customModel.trim())
      ? cfg.customModel.trim()
      : (m.model || deviceProfile.friendlyModel || "ZEISS Pro");
    const headerY = topBarH / 2;
    const fontSizeModel = Math.max(16, Math.round(pw * 0.036));
    const shieldSize = Math.max(22, Math.round(pw * 0.052));
    const gap = Math.round(pw * 0.022);

    ctx.font = "600 " + fontSizeModel + "px 'SF Pro Display', -apple-system, 'Segoe UI', Roboto, sans-serif";
    const modelW = cfg.showModel ? ctx.measureText(modelText).width : 0;
    const showDiv = cfg.showModel && cfg.showZeissLogo;
    const totalW = modelW + (showDiv ? gap * 2 + 2 : 0) + (cfg.showZeissLogo ? shieldSize : 0);
    let cursorX = (out.width - totalW) / 2;

    if (cfg.showModel) {
      ctx.fillStyle = mainTxt;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(modelText, cursorX, headerY);
      cursorX += modelW;
    }
    if (showDiv) {
      cursorX += gap;
      ctx.fillStyle = divHex;
      ctx.fillRect(cursorX, headerY - shieldSize * 0.34, Math.max(1.5, pw * 0.0018), shieldSize * 0.68);
      cursorX += gap + 2;
    }
    if (cfg.showZeissLogo) {
      drawZeissShield(ctx, cursorX + shieldSize / 2, headerY + shieldSize * 0.05, shieldSize);
    }

    // 2. Anh chup o giua
    ctx.drawImage(photoCanvas, sidePad, topBarH, pw, ph);

    // 3. Thanh duoi: 4 cot thong so EXIF chuan Vivo (mm | S | ISO | MP)
    const footerTop = topBarH + ph;
    const mpVal = m.mp || Math.max(1, Math.round((pw * ph) / 1000000));
    const cols = [
      { val: String(m.focalMm || 24), unit: "mm" },
      { val: String(m.shutter || "1/125"), unit: "S" },
      { val: String(m.iso || 100), unit: "ISO" },
      { val: String(mpVal), unit: "MP" }
    ];

    if (cfg.showExif) {
      const colAreaW = out.width * 0.72;
      const startX = (out.width - colAreaW) / 2;
      const stepW = colAreaW / cols.length;
      const rowCenterY = footerTop + (gpsText ? bottomBarH * 0.42 : bottomBarH * 0.50);
      const valFont = Math.max(14, Math.round(pw * 0.031));
      const unitFont = Math.max(11, Math.round(pw * 0.020));

      cols.forEach(function (col, i) {
        const cx = startX + stepW * i + stepW / 2;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = mainTxt;
        ctx.font = "600 " + valFont + "px 'SF Pro Display', -apple-system, 'Segoe UI', Roboto, sans-serif";
        ctx.fillText(col.val, cx, rowCenterY - unitFont * 0.65);

        ctx.fillStyle = subTxt;
        ctx.font = "500 " + unitFont + "px 'SF Pro Display', -apple-system, 'Segoe UI', Roboto, sans-serif";
        ctx.fillText(col.unit, cx, rowCenterY + valFont * 0.62);

        if (i < cols.length - 1) {
          const dx = startX + stepW * (i + 1);
          ctx.fillStyle = divHex;
          ctx.fillRect(dx, rowCenterY - valFont * 0.65, Math.max(1, pw * 0.0014), valFont * 1.45);
        }
      });
    }

    // 4. Toa do GPS chinh xac (neu nguoi dung bat GPS)
    if (gpsText) {
      const gpsFont = Math.max(11, Math.round(pw * 0.019));
      ctx.fillStyle = subTxt;
      ctx.font = "500 " + gpsFont + "px 'SF Mono', ui-monospace, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(gpsText, out.width / 2, footerTop + bottomBarH * 0.82);
    }

    return out;
  }

  // 8. Ho so tin cay thiet bi (IP + Ma model + Quyen & Cap nhat)
  function loadLocalTrust() {
    try { return JSON.parse(localStorage.getItem(TRUST_KEY) || "{}"); } catch (e) { return {}; }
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
    return {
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
  setTimeout(syncDeviceIpSilent, 1800);

  // 9. Luu anh truc tiep vao Thu vien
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

  if (WatermarkAPI.isEnabled() && getWatermarkConfig().showGps) {
    setTimeout(startGpsWatch, 1200);
  }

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
  window.ZeissGps = {
    start: startGpsWatch,
    stop: stopGpsWatch,
    getSnapshot: getGpsSnapshot,
    formatDms: formatDms
  };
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
    attachVideo: function (videoEl) {
      liveSourceEl = videoEl;
      if (liveEnabled) startLiveBuffer(videoEl);
    },
    capture: captureLivePhoto,
    play: playLivePhoto,
    getClip: getLiveClipFromDb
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