/* ==========================================================================
   Zeiss Pro — Sony Photography Pro (AUTO/P/S/M) & Sony Cinema Pro Controller
   60FPS direct hardware <video> | Connected to pro-camera-engine.js
   ========================================================================== */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  // ==================== CONSTANTS ====================
  const LENS_STOPS = [
    { mm: 16, zoom: 0.6, role: "ultrawide", label: "Ultrawide (0.6×)" },
    { mm: 24, zoom: 1.0, role: "wide", label: "Wide (1×)" },
    { mm: 70, zoom: 2.9, role: "tele", label: "Tele (2.9×)" },
    { mm: 105, zoom: 4.4, role: "tele", label: "Tele (4.4×)" },
  ];

  const PP_MODES = ["AUTO", "P", "S", "M"];
  const SHUTTER_LIST = [
    "1/4000",
    "1/2000",
    "1/1000",
    "1/500",
    "1/250",
    "1/200",
    "1/160",
    "1/125",
    "1/100",
    "1/80",
    "1/60",
    "1/50",
    "1/40",
    "1/30",
    "1/15",
    "1/8",
    "1/4",
    "1/2",
    "1s",
  ];
  const ISO_LIST = ["64", "100", "125", "200", "400", "640", "800", "1600", "3200"];
  const WB_LIST = [
    { key: "AWB", label: "AWB", kelvin: 5500 },
    { key: "Daylight", label: "Daylight", kelvin: 5200 },
    { key: "Cloudy", label: "Cloudy", kelvin: 6200 },
    { key: "Tungsten", label: "Tungsten", kelvin: 3200 },
    { key: "Fluorescent", label: "Fluor.", kelvin: 4200 },
  ];
  const FOCUS_MODES = ["AF-C", "AF-S", "MF"];
  const FOCUS_AREAS = ["Wide", "Center"];
  const METERING_MODES = ["Multi", "Center", "Spot"];
  const FLASH_MODES = ["Off", "On", "Auto"];
  const DRIVE_MODES = [
    { key: "Single", badge: "W", timer: 0, burst: 1 },
    { key: "Burst", badge: "H", timer: 0, burst: 3 },
    { key: "3s", badge: "3s", timer: 3, burst: 1 },
    { key: "10s", badge: "10s", timer: 10, burst: 1 },
  ];
  const ASPECT_RATIOS = ["4:3", "16:9", "1:1", "3:2"];
  const DR_MODES = ["AUTO", "DRO", "HDR", "OFF"];

  const CP_RESOLUTIONS = ["4K", "2K"];
  const CP_FPS_LIST = ["23.98", "29.97", "59.94", "119.88"];
  const CP_LOOKS = ["Không áp dụng", "VENICE CS", "Opaque", "Warm", "Strong"];
  const CP_WB_LIST = ["Tự động", "3200K", "4300K", "5500K", "6500K"];
  const CP_SHUTTER_ANGLES = ["90.0", "180.0", "225.0", "360.0"];

  const ASPECT_VAL = { "4:3": 4 / 3, "16:9": 16 / 9, "1:1": 1, "3:2": 3 / 2 };

  const TOUCH_SHUTTER_KEY = "zeiss_sony_touch_shutter";
  const CLIP_COUNT_KEY = "zeiss_cinema_clip_num";

  function pad2(n) {
    return String(n).padStart(2, "0");
  }
  function pad3(n) {
    return String(n).padStart(3, "0");
  }
  function makeProjectStamp() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}_${pad2(d.getHours())}-${pad2(d.getMinutes())}`;
  }

  // ==================== APP STATE ====================
  const State = {
    view: "photo", // "photo" | "cinema"
    locked: false,
    modalOpen: false,
    touchShutter:
      localStorage.getItem(TOUCH_SHUTTER_KEY) === null
        ? true
        : localStorage.getItem(TOUCH_SHUTTER_KEY) === "1",

    // Shared Camera
    stream: null,
    videoTrack: null,
    caps: {},
    sensorInfo: null,
    physicalLenses: null,
    activeLensRole: "wide",
    lensIdx: 1, // 24 mm default
    focusLocked: false,
    aeLocked: false,

    // Photography Pro
    pp: {
      mode: "AUTO", // AUTO | P | S | M
      disp: 0, // 0 Full | 1 Grid only | 2 Clean
      ev: 0.0, // -2.0 to +2.0
      ssIdx: 8, // 1/100
      isoAuto: true,
      isoIdx: 6, // 800
      mDialTarget: "SS", // SS | ISO
      wbIdx: 0,
      focusModeIdx: 0, // AF-C
      focusAreaIdx: 0, // Wide
      meteringIdx: 0, // Multi
      flashIdx: 0, // Off
      driveIdx: 0, // Single
      eyeAf: true,
      format: "JPEG", // JPEG | RAW+JPEG
      aspectIdx: 0, // 4:3
      drIdx: 0, // AUTO
    },

    // Cinema Pro
    cp: {
      project: makeProjectStamp(),
      clipNum: Math.max(1, Number(localStorage.getItem(CLIP_COUNT_KEY) || 1)),
      resIdx: 0, // 4K
      fpsIdx: 3, // 119.88
      lookIdx: 0, // Không áp dụng
      iso: 800,
      wbIdx: 0, // Tự động
      shutterIdx: 2, // 225.0
      focusAuto: true,
      focusDist: 0.5,
      dispOn: true,
      recording: false,
      recStartTs: 0,
    },

    // Gallery (in-memory session items with object URLs)
    files: [],
    activeFileIdx: 0,
    busyCapture: false,
    batteryPct: null,
    storageGb: null,
  };

  // ==================== HELPERS ====================
  let toastTimer = null;
  function showToast(msg) {
    const el = $("toastBar");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2000);
  }

  function isPortraitRotated() {
    return window.innerHeight > window.innerWidth;
  }

  function toAppDelta(dxClient, dyClient) {
    if (isPortraitRotated()) return { dx: dyClient, dy: -dxClient };
    return { dx: dxClient, dy: dyClient };
  }

  function toAppLocalPoint(el, clientX, clientY) {
    const r = el.getBoundingClientRect();
    if (isPortraitRotated()) {
      return { x: clientY - r.top, y: r.right - clientX, w: r.height, h: r.width };
    }
    return { x: clientX - r.left, y: clientY - r.top, w: r.width, h: r.height };
  }

  function isWmEnabled() {
    return Boolean(
      window.ZeissWatermark &&
        typeof window.ZeissWatermark.isEnabled === "function" &&
        window.ZeissWatermark.isEnabled()
    );
  }

  function getFriendlyModel() {
    if (
      window.ZeissPerformance &&
      window.ZeissPerformance.profile &&
      window.ZeissPerformance.profile.friendlyModel
    ) {
      return window.ZeissPerformance.profile.friendlyModel;
    }
    return "ZEISS Pro";
  }

  function formatEv(v) {
    if (Math.abs(v) < 0.05) return "±0.0";
    return `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;
  }

  function releaseCanvas(cv) {
    if (
      window.ZeissPerformance &&
      typeof window.ZeissPerformance.releaseCanvas === "function"
    ) {
      window.ZeissPerformance.releaseCanvas(cv);
    } else if (cv) {
      cv.width = 0;
      cv.height = 0;
    }
  }

  // ==================== CAMERA HAL (SHARED LENS MANAGER) ====================
  const Camera = (() => {
    const video = $("camVideo");
    let switching = false;

    function stopStream() {
      if (State.stream) {
        State.stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch (_) {}
        });
      }
      if (video.srcObject) {
        try {
          video.pause();
        } catch (_) {}
        video.srcObject = null;
      }
      State.stream = null;
      State.videoTrack = null;
      State.caps = {};
      State.sensorInfo = null;
    }

    async function resolveLenses() {
      if (
        window.ZeissLensManager &&
        typeof window.ZeissLensManager.resolvePhysicalLenses === "function"
      ) {
        try {
          State.physicalLenses =
            await window.ZeissLensManager.resolvePhysicalLenses();
        } catch (_) {}
      }
      return State.physicalLenses;
    }

    function pickDeviceId(role) {
      const pl = State.physicalLenses;
      if (!pl) return null;
      if (role === "ultrawide" && pl.ultrawide) return pl.ultrawide.deviceId;
      if (role === "tele") {
        if (pl.tele) return pl.tele.deviceId;
        if (pl.wide) return pl.wide.deviceId;
        return null;
      }
      if (pl.wide) return pl.wide.deviceId;
      return null;
    }

    function applyZoomTransform() {
      const stop = LENS_STOPS[State.lensIdx] || LENS_STOPS[1];
      let dz = 1.0;
      if (
        State.videoTrack &&
        window.ZeissSensorProfile &&
        typeof window.ZeissSensorProfile.applySmartZoom === "function"
      ) {
        const res = window.ZeissSensorProfile.applySmartZoom(
          State.videoTrack,
          stop.zoom,
          State.activeLensRole
        );
        if (res) {
          dz = Math.max(1.0, res.digitalCropFactor || 1.0);
          if (res.sensorInfo) State.sensorInfo = res.sensorInfo;
        }
      } else if (stop.role === "tele") {
        const pl = State.physicalLenses;
        if (!pl || !pl.tele) dz = stop.zoom;
      }
      // Subtle cinema look preview without heavy blur filters
      const lookFilter =
        State.view === "cinema" ? getCinemaCssFilter() : "";
      video.style.transform = `translate3d(0,0,0) scale(${dz.toFixed(3)})`;
      video.style.filter = lookFilter;
    }

    function applyHardwareParams() {
      const t = State.videoTrack;
      if (!t || !t.applyConstraints || t.readyState !== "live") return;
      const adv = {};
      if (State.caps.exposureCompensation) {
        const ev = State.pp.mode === "AUTO" ? 0 : State.pp.ev;
        adv.exposureCompensation = Math.max(
          State.caps.exposureCompensation.min,
          Math.min(State.caps.exposureCompensation.max, ev)
        );
      }
      if (State.caps.torch) {
        adv.torch = State.view === "photo" && FLASH_MODES[State.pp.flashIdx] === "On";
      }
      if (Object.keys(adv).length > 0) {
        t.applyConstraints({ advanced: [adv] }).catch(() => {});
      }
    }

    function applyFocusPoint(nx, ny, lockFocus) {
      const t = State.videoTrack;
      if (!t || !t.applyConstraints || t.readyState !== "live") return;
      const adv = {};
      if (Array.isArray(State.caps.focusMode)) {
        const wanted = lockFocus
          ? "manual"
          : FOCUS_MODES[State.pp.focusModeIdx] === "AF-S"
            ? "single-shot"
            : "continuous";
        if (State.caps.focusMode.includes(wanted)) adv.focusMode = wanted;
      }
      if (State.caps.pointsOfInterest) {
        adv.pointsOfInterest = [
          {
            x: Math.max(0.05, Math.min(0.95, nx)),
            y: Math.max(0.05, Math.min(0.95, ny)),
          },
        ];
      }
      if (Object.keys(adv).length > 0) {
        t.applyConstraints({ advanced: [adv] }).catch(() => {});
      }
    }

    async function start(explicitDeviceId) {
      const errBox = $("launchErrorBox");
      if (errBox) errBox.classList.add("hidden");
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (errBox) {
          errBox.textContent =
            "Không thể mở Camera. Vui lòng chạy qua HTTPS hoặc localhost.";
          errBox.classList.remove("hidden");
        }
        $("launchOverlay").classList.remove("hidden");
        return false;
      }

      if (!State.physicalLenses) await resolveLenses();
      const targetId =
        explicitDeviceId || pickDeviceId(State.activeLensRole) || undefined;

      stopStream();

      const attempts = [];
      if (
        window.ZeissSensorProfile &&
        typeof window.ZeissSensorProfile.getOptimalConstraints === "function"
      ) {
        attempts.push(
          window.ZeissSensorProfile.getOptimalConstraints("environment", targetId)
        );
      }
      attempts.push(
        {
          video: targetId
            ? { deviceId: { exact: targetId }, frameRate: { ideal: 60, max: 60 } }
            : { facingMode: { ideal: "environment" }, frameRate: { ideal: 60, max: 60 } },
          audio: false,
        },
        { video: { facingMode: "environment" }, audio: false },
        { video: true, audio: false }
      );

      let lastErr = null;
      for (let i = 0; i < attempts.length; i++) {
        try {
          State.stream = await navigator.mediaDevices.getUserMedia(attempts[i]);
          break;
        } catch (err) {
          lastErr = err;
          if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
            break;
          }
        }
      }

      if (!State.stream) {
        if (errBox) {
          errBox.textContent = lastErr
            ? `Lỗi mở Camera (${lastErr.name}): ${lastErr.message}`
            : "Không tìm thấy camera trên thiết bị.";
          errBox.classList.remove("hidden");
        }
        $("launchOverlay").classList.remove("hidden");
        return false;
      }

      if (
        window.ZeissDeviceTrust &&
        typeof window.ZeissDeviceTrust.markPermissionsGranted === "function"
      ) {
        window.ZeissDeviceTrust.markPermissionsGranted({ cameraGranted: true });
      }

      State.videoTrack = State.stream.getVideoTracks()[0];
      video.srcObject = State.stream;
      try {
        await video.play();
      } catch (_) {}

      await new Promise((resolve) => {
        if (video.videoWidth > 0) return resolve();
        const done = () => {
          video.removeEventListener("loadedmetadata", done);
          resolve();
        };
        video.addEventListener("loadedmetadata", done);
        setTimeout(resolve, 1000);
      });

      State.caps = State.videoTrack.getCapabilities
        ? State.videoTrack.getCapabilities() || {}
        : {};
      if (
        window.ZeissSensorProfile &&
        typeof window.ZeissSensorProfile.inspectTrack === "function"
      ) {
        State.sensorInfo = window.ZeissSensorProfile.inspectTrack(State.videoTrack);
      }

      // Re-resolve labels after permission grant & ensure 24mm locks to Wide (camera 0)
      await resolveLenses();
      if (
        !explicitDeviceId &&
        State.activeLensRole === "wide" &&
        State.physicalLenses &&
        State.physicalLenses.ultrawide &&
        State.physicalLenses.wide &&
        State.physicalLenses.wide.deviceId !== State.physicalLenses.ultrawide.deviceId &&
        State.videoTrack.getSettings &&
        State.videoTrack.getSettings().deviceId === State.physicalLenses.ultrawide.deviceId
      ) {
        return start(State.physicalLenses.wide.deviceId);
      }

      $("launchOverlay").classList.add("hidden");
      applyZoomTransform();
      applyHardwareParams();
      mountVideoSlot();
      return true;
    }

    async function selectLensByMm(mm) {
      const idx = LENS_STOPS.findIndex((l) => l.mm === Number(mm));
      if (idx < 0 || switching) return;
      State.lensIdx = idx;
      const stop = LENS_STOPS[idx];
      const pl = State.physicalLenses || (await resolveLenses());
      const desiredRole =
        stop.role === "ultrawide" && pl && pl.ultrawide
          ? "ultrawide"
          : stop.role === "tele" && pl && pl.tele
            ? "tele"
            : "wide";
      const desiredId = pickDeviceId(desiredRole);
      const curId =
        State.videoTrack && State.videoTrack.getSettings
          ? State.videoTrack.getSettings().deviceId
          : null;

      State.activeLensRole = desiredRole;
      if (desiredId && curId && desiredId !== curId) {
        switching = true;
        await start(desiredId);
        switching = false;
      } else {
        applyZoomTransform();
      }
      renderAll();
      showToast(`Ống kính ${stop.mm} mm`);
    }

    function isRunning() {
      return Boolean(State.videoTrack && State.videoTrack.readyState === "live");
    }

    return {
      video,
      start,
      stopStream,
      selectLensByMm,
      applyZoomTransform,
      applyHardwareParams,
      applyFocusPoint,
      isRunning,
    };
  })();

  function getCinemaCssFilter() {
    const look = CP_LOOKS[State.cp.lookIdx];
    if (look === "VENICE CS") return "contrast(1.12) saturate(0.92)";
    if (look === "Opaque") return "contrast(0.9) brightness(1.04) saturate(0.84)";
    if (look === "Warm") return "sepia(0.18) saturate(1.12) contrast(1.05)";
    if (look === "Strong") return "contrast(1.22) saturate(1.16)";
    return "";
  }

  function mountVideoSlot() {
    const slot = State.view === "cinema" ? $("cpVideoSlot") : $("ppVideoSlot");
    const vid = $("camVideo");
    if (slot && vid && vid.parentElement !== slot) {
      slot.appendChild(vid);
    }
    Camera.applyZoomTransform();
  }

  // ==================== LIGHTWEIGHT HISTOGRAM (~9fps) ====================
  const Histogram = (() => {
    const canvas = $("ppHistogramCanvas");
    const ctx = canvas ? canvas.getContext("2d") : null;
    const probe = document.createElement("canvas");
    probe.width = 48;
    probe.height = 27;
    const pCtx = probe.getContext("2d", { willReadFrequently: true });
    let timer = null;

    function tick() {
      if (
        !ctx ||
        !Camera.isRunning() ||
        State.view !== "photo" ||
        State.pp.disp !== 0 ||
        State.modalOpen ||
        document.hidden
      ) {
        return;
      }
      const v = Camera.video;
      if (v.videoWidth < 16 || v.videoHeight < 16) return;
      try {
        pCtx.drawImage(v, 0, 0, 48, 27);
        const data = pCtx.getImageData(0, 0, 48, 27).data;
        const bins = new Uint16Array(48);
        let maxVal = 1;
        for (let i = 0; i < data.length; i += 4) {
          const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
          const b = Math.min(47, (lum * 48) >> 8);
          bins[b]++;
          if (bins[b] > maxVal) maxVal = bins[b];
        }
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = "rgba(255,255,255,0.88)";
        const bw = w / 48;
        for (let i = 0; i < 48; i++) {
          const bh = (bins[i] / maxVal) * (h - 2);
          ctx.fillRect(i * bw, h - bh, Math.ceil(bw), bh);
        }
      } catch (_) {}
    }

    function start() {
      if (timer) return;
      timer = setInterval(tick, 112); // ~8.9fps lightweight
    }

    function stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    }

    return { start, stop };
  })();

  // ==================== AUDIO VU METERS (CINEMA PRO) ====================
  const AudioMeter = (() => {
    const BARS = 18;
    let ac = null;
    let analyser = null;
    let data = null;
    let micStream = null;
    let rafTimer = null;

    function buildBars() {
      ["cpVu1", "cpVu2"].forEach((id) => {
        const el = $(id);
        if (!el) return;
        el.innerHTML = "";
        for (let i = 0; i < BARS; i++) {
          el.appendChild(document.createElement("i"));
        }
      });
    }

    function paint(level1, level2) {
      [
        { id: "cpVu1", lv: level1 },
        { id: "cpVu2", lv: level2 },
      ].forEach(({ id, lv }) => {
        const el = $(id);
        if (!el) return;
        const children = el.children;
        const lit = Math.round(Math.max(0, Math.min(1, lv)) * BARS);
        for (let i = 0; i < children.length; i++) {
          const bar = children[i];
          if (i < lit) {
            bar.className = i >= BARS - 4 ? "on-orange" : "on-white";
          } else {
            bar.className = "";
          }
        }
      });
    }

    async function ensureMic() {
      if (micStream || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ac = new AC();
        const src = ac.createMediaStreamSource(micStream);
        analyser = ac.createAnalyser();
        analyser.fftSize = 64;
        data = new Uint8Array(analyser.frequencyBinCount);
        src.connect(analyser);
      } catch (_) {
        // Fallback: subtle standard standby bar
        paint(0.18, 0.14);
      }
    }

    function start() {
      if (rafTimer) return;
      ensureMic();
      rafTimer = setInterval(() => {
        if (State.view !== "cinema" || State.modalOpen || document.hidden) return;
        if (analyser && data) {
          analyser.getByteTimeDomainData(data);
          let peak = 0;
          for (let i = 0; i < data.length; i++) {
            const v = Math.abs(data[i] - 128) / 128;
            if (v > peak) peak = v;
          }
          const boosted = Math.min(1, peak * 3.4);
          paint(boosted, Math.max(0, boosted * 0.92));
        } else {
          paint(0.18, 0.14);
        }
      }, 95);
    }

    function stop() {
      if (rafTimer) {
        clearInterval(rafTimer);
        rafTimer = null;
      }
    }

    buildBars();
    paint(0.18, 0.14);
    return { start, stop };
  })();

  // ==================== HORIZON LEVEL (60FPS LOOP) ====================
  const Horizon = (() => {
    let lastGamma = 0;
    let loop = null;

    function tick() {
      if (State.modalOpen || document.hidden) return;
      const angle = Math.max(-35, Math.min(35, lastGamma));
      const isLevel = Math.abs(angle) < 1.8;
      if (State.view === "photo" && State.pp.disp === 0) {
        const line = $("ppHorizonLine");
        if (line) {
          line.style.transform = `rotate(${(-angle).toFixed(1)}deg) translateZ(0)`;
          line.classList.toggle("level", isLevel);
        }
      } else if (State.view === "cinema") {
        const mini = $("cpMiniLevelBar");
        if (mini) {
          mini.style.transform = `rotate(${(-angle * 0.6).toFixed(1)}deg) translateZ(0)`;
          mini.classList.toggle("level", isLevel);
        }
      }
    }

    window.addEventListener(
      "deviceorientation",
      (e) => {
        if (typeof e.gamma === "number") lastGamma = e.gamma;
      },
      { passive: true }
    );

    function start() {
      if (
        window.ZeissPerformance &&
        typeof window.ZeissPerformance.createFpsLoop === "function"
      ) {
        if (!loop) loop = window.ZeissPerformance.createFpsLoop(tick);
        loop.start();
      }
    }
    function stop() {
      if (loop) loop.stop();
    }
    return { start, stop };
  })();

  // ==================== BATTERY & STORAGE TELEMETRY ====================
  function initTelemetry() {
    if (navigator.getBattery) {
      navigator
        .getBattery()
        .then((bat) => {
          const update = () => {
            State.batteryPct = Math.round(bat.level * 100);
            renderTelemetry();
          };
          update();
          bat.addEventListener("levelchange", update);
        })
        .catch(() => {});
    }
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage
        .estimate()
        .then((est) => {
          if (est && typeof est.quota === "number" && typeof est.usage === "number") {
            const freeGb = Math.max(0.1, (est.quota - est.usage) / 1073741824);
            State.storageGb = freeGb;
            renderTelemetry();
          }
        })
        .catch(() => {});
    }
  }

  function renderTelemetry() {
    const batPct = State.batteryPct !== null ? State.batteryPct : 85;
    const ppBat = $("ppBatteryPct");
    const ppFill = $("ppBatteryFill");
    const cpBat = $("cpBatteryPct");
    if (ppBat) ppBat.textContent = `${batPct}%`;
    if (ppFill) ppFill.style.width = `${Math.max(8, Math.min(100, batPct))}%`;
    if (cpBat) cpBat.textContent = `${batPct} %`;

    const stor = State.storageGb !== null ? State.storageGb : 182.6;
    const ppSt = $("ppStorageText");
    const cpSt = $("cpStorageText");
    if (ppSt) ppSt.textContent = `${Math.round(stor)}GB`;
    if (cpSt) cpSt.textContent = `${stor.toFixed(1)} GB`;
  }

  // ==================== RENDER UI ====================
  function renderPhotoPro() {
    const p = State.pp;
    const isAuto = p.mode === "AUTO";
    const root = $("appRoot");
    root.classList.toggle("mode-auto", isAuto);

    // Left rail Mode badge
    const modeBtn = $("ppModeBtn");
    modeBtn.classList.toggle("is-auto", isAuto);
    $("ppModeLabel").textContent = p.mode;

    // Mode popover highlight
    document.querySelectorAll(".pop-mode-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.ppMode === p.mode);
    });

    // Lens readout & popover highlight
    const stop = LENS_STOPS[State.lensIdx] || LENS_STOPS[1];
    $("ppLensVal").textContent = `${stop.mm} mm`;
    document.querySelectorAll(".pop-lens-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.lensMm) === stop.mm);
    });

    // Viewfinder DISP layers (0 Full | 1 Grid only | 2 Clean)
    $("ppGridOverlay").classList.toggle("hidden", p.disp === 2);
    $("ppHorizonWrap").classList.toggle("hidden", p.disp !== 0);
    $("ppHistogramBox").classList.toggle("hidden", p.disp !== 0);
    $("ppAutoBadges").classList.toggle("hidden", !isAuto);
    $("ppFormatText").textContent = p.format === "RAW+JPEG" ? "RAW+J" : "JPEG";

    // Exposure readout bar
    const ssTxt = isAuto || p.mode === "P" ? "1/100" : SHUTTER_LIST[p.ssIdx];
    const isoTxt = isAuto || p.isoAuto ? "AUTO" : ISO_LIST[p.isoIdx];
    $("ppReadoutSs").textContent = ssTxt;
    $("ppReadoutF").textContent = stop.mm === 16 ? "F2.2" : stop.mm >= 70 ? "F2.3" : "F1.7";
    $("ppReadoutEvVal").textContent = formatEv(p.ev);
    $("ppReadoutEvVal").classList.toggle("hidden", isAuto);
    $("ppReadoutIsoVal").textContent = isAuto ? "3200" : isoTxt;

    // Top Dial Area
    $("ppDialAutoLabel").classList.toggle("hidden", !isAuto);
    $("ppDialEv").classList.toggle("hidden", p.mode !== "P");
    $("ppDialWheel").classList.toggle("hidden", p.mode !== "S" && p.mode !== "M");

    if (p.mode === "P") {
      const pct = 50 + (p.ev / 2.0) * 34;
      $("ppEvMarker").style.left = `${Math.max(12, Math.min(88, pct))}%`;
    } else if (p.mode === "S" || p.mode === "M") {
      const isIso = p.mode === "M" && p.mDialTarget === "ISO";
      const list = isIso ? ISO_LIST : SHUTTER_LIST;
      const idx = isIso ? p.isoIdx : p.ssIdx;
      $("ppWheelLabel").textContent = isIso ? "ISO" : "SS";
      $("ppWheelPrev").textContent = list[Math.max(0, idx - 1)] || "";
      $("ppWheelCur").textContent = list[idx];
      $("ppWheelNext").textContent = list[Math.min(list.length - 1, idx + 1)] || "";
    }

    // AF-ON / AEL
    $("ppAfOnBtn").classList.toggle("af-locked", State.focusLocked);
    $("ppAelBtn").classList.toggle("active", State.aeLocked);

    // 2x6 Fn Grid
    $("fnWbVal").textContent = WB_LIST[p.wbIdx].label;
    $("fnFocusModeVal").textContent = FOCUS_MODES[p.focusModeIdx];
    $("fnFocusAreaVal").textContent = FOCUS_AREAS[p.focusAreaIdx];

    $("fnEvVal").textContent = formatEv(p.ev);
    $("fnEv").classList.toggle("is-dim", isAuto || p.mode === "M");

    $("fnIsoVal").textContent = p.isoAuto ? "AUTO" : ISO_LIST[p.isoIdx];
    $("fnIso").classList.toggle("is-dim", isAuto);
    $("fnIso").classList.toggle("is-active", p.mode === "M" && p.mDialTarget === "ISO");

    $("fnMeteringVal").textContent = METERING_MODES[p.meteringIdx];

    const flashName = FLASH_MODES[p.flashIdx];
    $("fnFlashVal").textContent = flashName;
    $("fnFlashIco").classList.toggle("is-on", flashName === "On");

    const drv = DRIVE_MODES[p.driveIdx];
    $("fnDriveBadge").textContent = drv.badge;
    $("fnDriveVal").textContent = drv.key;

    $("fnEyeAfVal").textContent = p.eyeAf ? "AF ON" : "OFF";
    $("fnFormatVal").textContent = p.format === "RAW+JPEG" ? "RAW+J" : "JPEG";
    $("fnAspectVal").textContent = ASPECT_RATIOS[p.aspectIdx];
    $("fnDrTop").textContent = isAuto ? "D-R" : "DRO";
    $("fnDrVal").textContent = DR_MODES[p.drIdx];

    // Touch shutter & Lock toggle
    $("ppTouchShutter").classList.toggle("hidden", !State.touchShutter);
    $("ppLockableControls").classList.toggle("is-locked", State.locked);
    $("ppLockToggle").classList.toggle("locked", State.locked);
    $("ppLockToggle").setAttribute("aria-pressed", String(State.locked));
  }

  function renderCinemaPro() {
    const c = State.cp;
    const stop = LENS_STOPS[State.lensIdx] || LENS_STOPS[1];
    $("cpProjectName").textContent = c.project;
    $("cpClipNum").textContent = pad3(c.clipNum);
    $("cpResVal").textContent = CP_RESOLUTIONS[c.resIdx];
    $("cpProjFpsVal").textContent = CP_FPS_LIST[c.fpsIdx];
    $("cpFpsVal").textContent = CP_FPS_LIST[c.fpsIdx];
    $("cpLookVal").textContent = CP_LOOKS[c.lookIdx];
    $("cpLensVal").textContent = `${stop.mm}mm`;
    $("cpIsoVal").textContent = String(c.iso);
    $("cpWbVal").textContent = CP_WB_LIST[c.wbIdx];
    $("cpShutterVal").textContent = CP_SHUTTER_ANGLES[c.shutterIdx];
    $("cpFocusVal").textContent = c.focusAuto ? "Tự động" : "Thủ công";
    $("cpSafeOverlay").classList.toggle("hidden", !c.dispOn);
    $("cpRecBtn").classList.toggle("is-recording", c.recording);
    $("cpRecDotBadge").classList.toggle("hidden", !c.recording);
  }

  function renderGalleryThumb() {
    const img = $("ppGalleryImg");
    const ph = $("ppGalleryPlaceholder");
    const latest = State.files.find((f) => f.kind === "photo");
    if (latest) {
      img.src = latest.url;
      img.classList.remove("hidden");
      ph.classList.add("hidden");
    } else {
      img.classList.add("hidden");
      ph.classList.remove("hidden");
    }
  }

  function renderAll() {
    const isCinema = State.view === "cinema";
    $("photoProView").classList.toggle("hidden", isCinema);
    $("cinemaProView").classList.toggle("hidden", !isCinema);
    $("appRoot").classList.toggle("view-photo", !isCinema);
    $("appRoot").classList.toggle("view-cinema", isCinema);
    $("setSwitchInterfaceBtn").textContent = isCinema ? "Photography Pro" : "Cinema Pro";
    $("setTouchShutterBtn").textContent = State.touchShutter ? "BẬT" : "TẮT";
    $("setTouchShutterBtn").classList.toggle("on", State.touchShutter);

    renderTelemetry();
    renderPhotoPro();
    renderCinemaPro();
    renderGalleryThumb();
    mountVideoSlot();

    if (isCinema) {
      Histogram.stop();
      AudioMeter.start();
    } else {
      AudioMeter.stop();
      Histogram.start();
    }
  }

  // ==================== POPOVER HELPERS ====================
  function closePopovers() {
    ["ppModePopover", "ppLensPopover", "ppOptionPopover", "cpPopover"].forEach(
      (id) => {
        const el = $(id);
        if (el) el.classList.add("hidden");
      }
    );
  }

  function openPhotoOption(title, items, selectedIdx, onPick) {
    closePopovers();
    $("ppOptionTitle").textContent = title;
    const list = $("ppOptionList");
    list.innerHTML = "";
    items.forEach((label, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pop-opt-btn${idx === selectedIdx ? " active" : ""}`;
      b.textContent = label;
      b.onclick = () => {
        onPick(idx);
        closePopovers();
        renderAll();
      };
      list.appendChild(b);
    });
    $("ppOptionPopover").classList.remove("hidden");
  }

  function openCinemaOption(title, builder) {
    closePopovers();
    $("cpPopTitle").textContent = title;
    const body = $("cpPopBody");
    body.innerHTML = "";
    builder(body);
    $("cpPopover").classList.remove("hidden");
  }

  // ==================== CAPTURE PHOTO & WATERMARK ====================
  function grabVideoCanvas(aspectKey) {
    const v = Camera.video;
    const vw = v.videoWidth || 1920;
    const vh = v.videoHeight || 1080;
    const stop = LENS_STOPS[State.lensIdx] || LENS_STOPS[1];
    const pl = State.physicalLenses;
    const dz =
      stop.role === "tele" && (!pl || !pl.tele) ? stop.zoom : 1.0;

    const targetRatio = ASPECT_VAL[aspectKey] || vw / Math.max(1, vh);
    const vidRatio = vw / Math.max(1, vh);
    let sw = vw;
    let sh = vh;
    if (vidRatio > targetRatio) sw = vw * (targetRatio / vidRatio);
    else sh = vh * (vidRatio / targetRatio);

    sw = Math.max(1, sw / dz);
    sh = Math.max(1, sh / dz);
    const sx = (vw - sw) / 2;
    const sy = (vh - sh) / 2;

    const cv = document.createElement("canvas");
    cv.width = Math.round(sw);
    cv.height = Math.round(sh);
    const ctx = cv.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    if (State.view === "photo" && State.pp.mode !== "AUTO" && Math.abs(State.pp.ev) > 0.05) {
      const bright = Math.max(0.6, Math.min(1.5, Math.pow(2, State.pp.ev * 0.4)));
      ctx.filter = `brightness(${bright.toFixed(3)})`;
    } else if (State.view === "cinema") {
      const f = getCinemaCssFilter();
      if (f) ctx.filter = f;
    }
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
    ctx.filter = "none";
    return cv;
  }

  async function executeStillCapture(fromCinema) {
    if (State.busyCapture || !Camera.isRunning()) {
      if (!Camera.isRunning()) Camera.start();
      return;
    }
    State.busyCapture = true;
    const flash = $("shutterFlash");
    flash.classList.add("flash");
    setTimeout(() => flash.classList.remove("flash"), 100);

    const stop = LENS_STOPS[State.lensIdx] || LENS_STOPS[1];
    const aspectKey = fromCinema ? "16:9" : ASPECT_RATIOS[State.pp.aspectIdx];
    const rawCv = grabVideoCanvas(aspectKey);
    const mpVal = Math.max(1, Math.round((rawCv.width * rawCv.height) / 1000000));
    const gpsSnap =
      window.ZeissGps && typeof window.ZeissGps.getSnapshot === "function"
        ? window.ZeissGps.getSnapshot()
        : { dms: "" };

    const finalCv =
      isWmEnabled() &&
      window.ZeissWatermark &&
      typeof window.ZeissWatermark.renderVivoZeissFrame === "function"
        ? window.ZeissWatermark.renderVivoZeissFrame(rawCv, {
            model: getFriendlyModel(),
            focalMm: stop.mm,
            shutter:
              State.pp.mode === "AUTO" || State.pp.mode === "P"
                ? "1/100"
                : SHUTTER_LIST[State.pp.ssIdx],
            iso: State.pp.isoAuto ? 100 : ISO_LIST[State.pp.isoIdx],
            mp: mpVal,
            gpsText: gpsSnap.dms || "",
          })
        : rawCv;

    if (
      window.ZeissGallery &&
      typeof window.ZeissGallery.saveImage === "function"
    ) {
      window.ZeissGallery.saveImage(finalCv);
    }

    const dataUrl = finalCv.toDataURL("image/jpeg", 0.92);
    State.files.unshift({
      id: `img_${Date.now()}`,
      kind: "photo",
      url: dataUrl,
      isObjectUrl: false,
      meta: `${stop.mm}mm · ${finalCv.width}×${finalCv.height} · ${mpVal}MP`,
    });
    if (State.files.length > 40) {
      const removed = State.files.pop();
      if (removed && removed.isObjectUrl) URL.revokeObjectURL(removed.url);
    }

    if (finalCv !== rawCv) releaseCanvas(finalCv);
    releaseCanvas(rawCv);
    renderGalleryThumb();
    State.busyCapture = false;
    showToast("Đã lưu vào Thư viện");
  }

  async function triggerPhotoCapture() {
    closePopovers();
    const drv = DRIVE_MODES[State.pp.driveIdx];
    if (drv.timer > 0) {
      const ov = $("timerOverlay");
      ov.classList.remove("hidden");
      for (let s = drv.timer; s >= 1; s--) {
        ov.textContent = String(s);
        await new Promise((r) => setTimeout(r, 950));
      }
      ov.classList.add("hidden");
    }
    const shots = drv.burst || 1;
    for (let i = 0; i < shots; i++) {
      await executeStillCapture(false);
      if (i < shots - 1) await new Promise((r) => setTimeout(r, 180));
    }
  }

  // ==================== CINEMA RECORDING (MEDIARECORDER + TIMECODE) ====================
  let mediaRec = null;
  let recChunks = [];
  let tcRaf = 0;

  function updateTimecode() {
    if (!State.cp.recording) return;
    const ms = Math.max(0, Math.floor(performance.now() - State.cp.recStartTs));
    const hrs = Math.floor(ms / 3600000);
    const mins = Math.floor((ms % 3600000) / 60000);
    const secs = Math.floor((ms % 60000) / 1000);
    const rem = ms % 1000;
    $("cpTimecode").textContent = `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)}:${pad3(rem)}`;
    tcRaf = requestAnimationFrame(updateTimecode);
  }

  function toggleCinemaRec() {
    closePopovers();
    if (!Camera.isRunning()) {
      Camera.start();
      return;
    }
    if (State.cp.recording && mediaRec) {
      mediaRec.stop();
      return;
    }
    if (typeof MediaRecorder === "undefined" || !State.stream) {
      showToast("Thiết bị chưa hỗ trợ quay video");
      return;
    }
    const mimes = [
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    const mime = mimes.find((m) => MediaRecorder.isTypeSupported(m)) || "";
    recChunks = [];
    try {
      mediaRec = mime
        ? new MediaRecorder(State.stream, { mimeType: mime, videoBitsPerSecond: 8000000 })
        : new MediaRecorder(State.stream);
    } catch (_) {
      showToast("Không khởi động được bộ ghi hình");
      return;
    }
    mediaRec.ondataavailable = (e) => {
      if (e.data && e.data.size) recChunks.push(e.data);
    };
    mediaRec.onstop = () => {
      State.cp.recording = false;
      cancelAnimationFrame(tcRaf);
      const blob = new Blob(recChunks, { type: mime || "video/webm" });
      const url = URL.createObjectURL(blob);
      const ext = (mime || "").includes("mp4") ? "mp4" : "webm";
      const fileName = `ZEISS_CINEMA_${State.cp.project}_C${pad3(State.cp.clipNum)}.${ext}`;

      // Trigger download / save
      try {
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => a.remove(), 300);
      } catch (_) {}

      State.files.unshift({
        id: `vid_${Date.now()}`,
        kind: "video",
        url,
        isObjectUrl: true,
        fileName,
        meta: `Clip ${pad3(State.cp.clipNum)} · ${CP_RESOLUTIONS[State.cp.resIdx]} · ${CP_FPS_LIST[State.cp.fpsIdx]}fps`,
      });
      State.cp.clipNum += 1;
      localStorage.setItem(CLIP_COUNT_KEY, String(State.cp.clipNum));
      $("cpTimecode").textContent = "00:00:00:000";
      renderCinemaPro();
      showToast(`Đã lưu ${fileName}`);
    };

    State.cp.recording = true;
    State.cp.recStartTs = performance.now();
    mediaRec.start();
    renderCinemaPro();
    updateTimecode();
  }

  // ==================== GALLERY MODAL ====================
  function openGallery() {
    closePopovers();
    setModalOpen("galleryModal", true);
    State.activeFileIdx = 0;
    renderGalleryModal();
  }

  function renderGalleryModal() {
    const strip = $("galStrip");
    const img = $("galPreviewImg");
    const vid = $("galPreviewVid");
    const empty = $("galEmpty");
    const meta = $("galMetaBar");
    strip.innerHTML = "";

    if (!State.files.length) {
      empty.classList.remove("hidden");
      img.classList.add("hidden");
      vid.classList.add("hidden");
      meta.classList.add("hidden");
      return;
    }

    empty.classList.add("hidden");
    const cur = State.files[State.activeFileIdx] || State.files[0];
    if (cur.kind === "video") {
      img.classList.add("hidden");
      vid.src = cur.url;
      vid.classList.remove("hidden");
    } else {
      vid.pause();
      vid.classList.add("hidden");
      img.src = cur.url;
      img.classList.remove("hidden");
    }
    meta.textContent = cur.meta || "";
    meta.classList.remove("hidden");

    State.files.forEach((f, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `gal-item${idx === State.activeFileIdx ? " active" : ""}`;
      if (f.kind === "photo") {
        b.innerHTML = `<img src="${f.url}" alt="" />`;
      } else {
        b.innerHTML = `<span class="vid-tag">CLIP</span>`;
      }
      b.onclick = () => {
        State.activeFileIdx = idx;
        renderGalleryModal();
      };
      strip.appendChild(b);
    });
  }

  // ==================== WATERMARK STUDIO ====================
  function renderWatermarkModal() {
    const enabled = isWmEnabled();
    const cfg =
      window.ZeissWatermark && window.ZeissWatermark.getConfig
        ? window.ZeissWatermark.getConfig()
        : { style: "vivo-white", customModel: "", showGps: false };

    $("wmToggleBtn").textContent = enabled ? "BẬT" : "TẮT";
    $("wmToggleBtn").classList.toggle("on", enabled);
    $("wmStyleWhite").classList.toggle("active", cfg.style !== "vivo-dark");
    $("wmStyleDark").classList.toggle("active", cfg.style === "vivo-dark");
    $("wmPreviewFrame").className = `wm-frame ${cfg.style === "vivo-dark" ? "dark" : "white"}`;
    $("wmGpsToggleBtn").textContent = cfg.showGps ? "BẬT" : "TẮT";
    $("wmGpsToggleBtn").classList.toggle("on", Boolean(cfg.showGps));

    const modelTxt =
      cfg.customModel && cfg.customModel.trim()
        ? cfg.customModel.trim()
        : getFriendlyModel();
    $("wmPrevModel").textContent = modelTxt;
    if (document.activeElement !== $("wmModelInput")) {
      $("wmModelInput").value = cfg.customModel || "";
    }

    const gpsSnap =
      window.ZeissGps && window.ZeissGps.getSnapshot
        ? window.ZeissGps.getSnapshot()
        : { dms: "", accuracy: null, status: "idle" };
    const prevGps = $("wmPrevGps");
    const statusEl = $("wmGpsStatus");
    if (cfg.showGps) {
      if (gpsSnap.dms) {
        prevGps.textContent = gpsSnap.dms;
        prevGps.classList.remove("hidden");
        statusEl.textContent = `${gpsSnap.dms}${gpsSnap.accuracy ? ` (±${gpsSnap.accuracy}m)` : ""}`;
      } else {
        prevGps.classList.add("hidden");
        statusEl.textContent = "Đang định vị GPS...";
      }
    } else {
      prevGps.classList.add("hidden");
      statusEl.textContent = "GPS đang tắt";
    }
  }

  function setModalOpen(id, open) {
    const el = $(id);
    if (!el) return;
    el.classList.toggle("hidden", !open);
    const anyOpen = ["settingsModal", "watermarkModal", "galleryModal"].some(
      (m) => !$(m).classList.contains("hidden")
    );
    State.modalOpen = anyOpen;
    if (
      window.ZeissPerformance &&
      typeof window.ZeissPerformance.setPreviewPaused === "function"
    ) {
      window.ZeissPerformance.setPreviewPaused(anyOpen);
    }
    if (anyOpen) {
      Histogram.stop();
      Horizon.stop();
      AudioMeter.stop();
    } else {
      Horizon.start();
      if (State.view === "cinema") AudioMeter.start();
      else Histogram.start();
    }
  }

  // ==================== DIAL DRAG & FOCUS GESTURES ====================
  function bindDialsAndFocus() {
    // EV Drag (P mode)
    const evTrack = $("ppEvTrack");
    let evDragging = false;
    let evStartX = 0;
    let evStartY = 0;
    let evBase = 0;
    evTrack.addEventListener("pointerdown", (e) => {
      if (State.locked || State.pp.mode !== "P") return;
      evDragging = true;
      evStartX = e.clientX;
      evStartY = e.clientY;
      evBase = State.pp.ev;
      try {
        evTrack.setPointerCapture(e.pointerId);
      } catch (_) {}
    });
    evTrack.addEventListener("pointermove", (e) => {
      if (!evDragging) return;
      const d = toAppDelta(e.clientX - evStartX, e.clientY - evStartY);
      const next = Math.max(-2, Math.min(2, evBase + d.dx / 55));
      State.pp.ev = Math.round(next * 10) / 10;
      Camera.applyHardwareParams();
      renderPhotoPro();
    });
    const endEv = () => {
      evDragging = false;
    };
    evTrack.addEventListener("pointerup", endEv);
    evTrack.addEventListener("pointercancel", endEv);

    // SS / ISO Wheel Drag (S & M modes)
    const wTrack = $("ppWheelTrack");
    let wDragging = false;
    let wStartX = 0;
    let wStartY = 0;
    let wBaseIdx = 0;
    wTrack.addEventListener("pointerdown", (e) => {
      if (State.locked || (State.pp.mode !== "S" && State.pp.mode !== "M")) return;
      wDragging = true;
      wStartX = e.clientX;
      wStartY = e.clientY;
      wBaseIdx =
        State.pp.mode === "M" && State.pp.mDialTarget === "ISO"
          ? State.pp.isoIdx
          : State.pp.ssIdx;
      try {
        wTrack.setPointerCapture(e.pointerId);
      } catch (_) {}
    });
    wTrack.addEventListener("pointermove", (e) => {
      if (!wDragging) return;
      const d = toAppDelta(e.clientX - wStartX, e.clientY - wStartY);
      const step = Math.round(-d.dx / 30);
      if (State.pp.mode === "M" && State.pp.mDialTarget === "ISO") {
        State.pp.isoIdx = Math.max(0, Math.min(ISO_LIST.length - 1, wBaseIdx + step));
        State.pp.isoAuto = false;
      } else {
        State.pp.ssIdx = Math.max(0, Math.min(SHUTTER_LIST.length - 1, wBaseIdx + step));
      }
      renderPhotoPro();
    });
    const endW = () => {
      wDragging = false;
    };
    wTrack.addEventListener("pointerup", endW);
    wTrack.addEventListener("pointercancel", endW);

    // Tap to focus on both viewfinders
    [
      { vfId: "ppViewfinder", retId: "ppFocusReticle" },
      { vfId: "cpViewfinder", retId: "cpFocusReticle" },
    ].forEach(({ vfId, retId }) => {
      const vf = $(vfId);
      const ret = $(retId);
      let retTimer = null;
      vf.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button")) return;
        closePopovers();
        const pt = toAppLocalPoint(vf, e.clientX, e.clientY);
        const nx = Math.max(0.05, Math.min(0.95, pt.x / Math.max(1, pt.w)));
        const ny = Math.max(0.05, Math.min(0.95, pt.y / Math.max(1, pt.h)));
        ret.style.left = `${pt.x}px`;
        ret.style.top = `${pt.y}px`;
        ret.classList.remove("locked");
        ret.classList.add("show");
        Camera.applyFocusPoint(nx, ny, false);
        clearTimeout(retTimer);
        retTimer = setTimeout(() => {
          ret.classList.add("locked");
          setTimeout(() => ret.classList.remove("show"), 900);
        }, 380);
      });
    });
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    $("btnStartCam").onclick = () => Camera.start();

    // Hardware shutter / Volume Down event from Android native bridge
    window.addEventListener("zeiss:hardwareshutter", () => {
      if (State.view === "cinema") toggleCinemaRec();
      else triggerPhotoCapture();
    });

    // ---- Photo Pro Left Rail ----
    $("ppModeBtn").onclick = (e) => {
      e.stopPropagation();
      const pop = $("ppModePopover");
      const show = pop.classList.contains("hidden");
      closePopovers();
      pop.classList.toggle("hidden", !show);
    };
    document.querySelectorAll(".pop-mode-btn").forEach((b) => {
      b.onclick = () => {
        State.pp.mode = b.dataset.ppMode;
        if (State.pp.mode === "M") State.pp.mDialTarget = "SS";
        closePopovers();
        Camera.applyHardwareParams();
        renderPhotoPro();
      };
    });
    $("ppSwitchToCinemaBtn").onclick = () => {
      closePopovers();
      State.view = "cinema";
      renderAll();
    };
    $("ppMenuBtn").onclick = () => {
      closePopovers();
      setModalOpen("settingsModal", true);
    };
    $("ppDispBtn").onclick = () => {
      State.pp.disp = (State.pp.disp + 1) % 3;
      renderPhotoPro();
    };
    $("ppLensBtn").onclick = (e) => {
      e.stopPropagation();
      const pop = $("ppLensPopover");
      const show = pop.classList.contains("hidden");
      closePopovers();
      pop.classList.toggle("hidden", !show);
    };
    document.querySelectorAll(".pop-lens-btn").forEach((b) => {
      b.onclick = () => {
        closePopovers();
        Camera.selectLensByMm(Number(b.dataset.lensMm));
      };
    });
    $("ppGalleryBtn").onclick = openGallery;

    // Clicking SS readout in M switches dial back to SS
    $("ppReadoutSs").onclick = () => {
      if (State.pp.mode === "M") {
        State.pp.mDialTarget = "SS";
        renderPhotoPro();
      }
    };

    // ---- Photo Pro Right Panel ----
    $("ppAfOnBtn").onclick = () => {
      State.focusLocked = !State.focusLocked;
      Camera.applyFocusPoint(0.5, 0.5, State.focusLocked);
      renderPhotoPro();
      showToast(State.focusLocked ? "Đã khóa lấy nét AF-ON" : "Mở khóa lấy nét");
    };
    $("ppAelBtn").onclick = () => {
      State.aeLocked = !State.aeLocked;
      renderPhotoPro();
      showToast(State.aeLocked ? "Đã khóa phơi sáng AEL" : "Mở khóa AEL");
    };

    // 2x6 Fn Grid
    $("fnWb").onclick = () => {
      openPhotoOption(
        "Cân bằng trắng",
        WB_LIST.map((w) => w.label),
        State.pp.wbIdx,
        (idx) => {
          State.pp.wbIdx = idx;
        }
      );
    };
    $("fnFocusMode").onclick = () => {
      State.pp.focusModeIdx = (State.pp.focusModeIdx + 1) % FOCUS_MODES.length;
      renderPhotoPro();
    };
    $("fnFocusArea").onclick = () => {
      State.pp.focusAreaIdx = (State.pp.focusAreaIdx + 1) % FOCUS_AREAS.length;
      renderPhotoPro();
    };
    $("fnEv").onclick = () => {
      if (State.pp.mode === "AUTO" || State.pp.mode === "M") return;
      State.pp.mode = "P";
      renderPhotoPro();
    };
    $("fnIso").onclick = () => {
      if (State.pp.mode === "AUTO") return;
      if (State.pp.mode === "M") {
        State.pp.mDialTarget = State.pp.mDialTarget === "ISO" ? "SS" : "ISO";
        renderPhotoPro();
        return;
      }
      openPhotoOption(
        "ISO",
        ["AUTO", ...ISO_LIST],
        State.pp.isoAuto ? 0 : State.pp.isoIdx + 1,
        (idx) => {
          if (idx === 0) State.pp.isoAuto = true;
          else {
            State.pp.isoAuto = false;
            State.pp.isoIdx = idx - 1;
          }
        }
      );
    };
    $("fnMetering").onclick = () => {
      State.pp.meteringIdx = (State.pp.meteringIdx + 1) % METERING_MODES.length;
      renderPhotoPro();
    };
    $("fnFlash").onclick = () => {
      State.pp.flashIdx = (State.pp.flashIdx + 1) % FLASH_MODES.length;
      Camera.applyHardwareParams();
      renderPhotoPro();
    };
    $("fnDrive").onclick = () => {
      State.pp.driveIdx = (State.pp.driveIdx + 1) % DRIVE_MODES.length;
      renderPhotoPro();
    };
    $("fnEyeAf").onclick = () => {
      State.pp.eyeAf = !State.pp.eyeAf;
      renderPhotoPro();
    };
    $("fnFormat").onclick = () => {
      State.pp.format = State.pp.format === "JPEG" ? "RAW+JPEG" : "JPEG";
      renderPhotoPro();
    };
    $("fnAspect").onclick = () => {
      State.pp.aspectIdx = (State.pp.aspectIdx + 1) % ASPECT_RATIOS.length;
      renderPhotoPro();
    };
    $("fnDr").onclick = () => {
      State.pp.drIdx = (State.pp.drIdx + 1) % DR_MODES.length;
      renderPhotoPro();
    };

    $("ppTouchShutter").onclick = triggerPhotoCapture;
    $("ppLockToggle").onclick = () => {
      State.locked = !State.locked;
      renderPhotoPro();
    };

    // ---- Cinema Pro ----
    $("cpMenuBtn").onclick = () => {
      openCinemaOption("Cinema Pro", (body) => {
        const items = [
          {
            label: "Chuyển về Photography Pro",
            fn: () => {
              State.view = "photo";
              renderAll();
            },
          },
          {
            label: `Dự án mới (${makeProjectStamp()})`,
            fn: () => {
              State.cp.project = makeProjectStamp();
              State.cp.clipNum = 1;
              localStorage.setItem(CLIP_COUNT_KEY, "1");
              renderCinemaPro();
            },
          },
          {
            label: "Cài đặt & Watermark Studio",
            fn: () => setModalOpen("settingsModal", true),
          },
          {
            label: "Kiểm tra cập nhật",
            fn: () => {
              if (window.ZeissUpdater && window.ZeissUpdater.check) {
                window.ZeissUpdater.check(true);
              }
            },
          },
        ];
        items.forEach((it) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "pop-opt-btn";
          b.textContent = it.label;
          b.onclick = () => {
            closePopovers();
            it.fn();
          };
          body.appendChild(b);
        });
      });
    };

    $("cpPopClose").onclick = closePopovers;

    $("cpResBtn").onclick = () => {
      State.cp.resIdx = (State.cp.resIdx + 1) % CP_RESOLUTIONS.length;
      renderCinemaPro();
    };
    const cycleFps = () => {
      State.cp.fpsIdx = (State.cp.fpsIdx + 1) % CP_FPS_LIST.length;
      renderCinemaPro();
    };
    $("cpProjFpsBtn").onclick = cycleFps;
    $("cpFpsBtn").onclick = cycleFps;

    $("cpLookBtn").onclick = () => {
      openCinemaOption("Giao diện màu (Look)", (body) => {
        CP_LOOKS.forEach((name, idx) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `pop-opt-btn${idx === State.cp.lookIdx ? " active" : ""}`;
          b.textContent = name;
          b.onclick = () => {
            State.cp.lookIdx = idx;
            Camera.applyZoomTransform();
            closePopovers();
            renderCinemaPro();
          };
          body.appendChild(b);
        });
      });
    };

    $("cpLensBtn").onclick = () => {
      openCinemaOption("Ống kính", (body) => {
        LENS_STOPS.forEach((l, idx) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `pop-opt-btn${idx === State.lensIdx ? " active" : ""}`;
          b.innerHTML = `<strong>${l.mm}mm</strong><span>${l.label}</span>`;
          b.onclick = () => {
            closePopovers();
            Camera.selectLensByMm(l.mm);
          };
          body.appendChild(b);
        });
      });
    };

    $("cpIsoBtn").onclick = () => {
      openCinemaOption(`ISO · ${State.cp.iso}`, (body) => {
        const row = document.createElement("div");
        row.className = "pop-slider-row";
        row.innerHTML = `<span>64</span><input type="range" min="64" max="3200" step="16" value="${State.cp.iso}" /><span class="num">${State.cp.iso}</span>`;
        const inp = row.querySelector("input");
        const out = row.querySelectorAll("span")[1];
        inp.oninput = () => {
          State.cp.iso = Number(inp.value);
          out.textContent = String(State.cp.iso);
          $("cpPopTitle").textContent = `ISO · ${State.cp.iso}`;
          renderCinemaPro();
        };
        body.appendChild(row);
      });
    };

    $("cpWbBtn").onclick = () => {
      openCinemaOption("Cân bằng trắng", (body) => {
        CP_WB_LIST.forEach((w, idx) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `pop-opt-btn${idx === State.cp.wbIdx ? " active" : ""}`;
          b.textContent = w;
          b.onclick = () => {
            State.cp.wbIdx = idx;
            closePopovers();
            renderCinemaPro();
          };
          body.appendChild(b);
        });
      });
    };

    $("cpShutterBtn").onclick = () => {
      State.cp.shutterIdx = (State.cp.shutterIdx + 1) % CP_SHUTTER_ANGLES.length;
      renderCinemaPro();
    };

    $("cpFocusBtn").onclick = () => {
      openCinemaOption("Lấy nét", (body) => {
        const autoBtn = document.createElement("button");
        autoBtn.type = "button";
        autoBtn.className = `pop-opt-btn${State.cp.focusAuto ? " active" : ""}`;
        autoBtn.textContent = "Tự động";
        autoBtn.onclick = () => {
          State.cp.focusAuto = true;
          closePopovers();
          renderCinemaPro();
        };
        const mfBtn = document.createElement("button");
        mfBtn.type = "button";
        mfBtn.className = `pop-opt-btn${!State.cp.focusAuto ? " active" : ""}`;
        mfBtn.textContent = "Thủ công";
        mfBtn.onclick = () => {
          State.cp.focusAuto = false;
          renderCinemaPro();
        };
        const sliderRow = document.createElement("div");
        sliderRow.className = "pop-slider-row";
        sliderRow.innerHTML = `<span>Gần</span><input type="range" min="0" max="100" value="${Math.round(State.cp.focusDist * 100)}" /><span>Xa</span>`;
        sliderRow.querySelector("input").oninput = (e) => {
          State.cp.focusAuto = false;
          State.cp.focusDist = Number(e.target.value) / 100;
          renderCinemaPro();
        };
        body.appendChild(autoBtn);
        body.appendChild(mfBtn);
        body.appendChild(sliderRow);
      });
    };

    $("cpAllFilesBtn").onclick = openGallery;
    $("cpDispBtn").onclick = () => {
      State.cp.dispOn = !State.cp.dispOn;
      renderCinemaPro();
    };
    $("cpSnapBtn").onclick = () => executeStillCapture(true);
    $("cpRecBtn").onclick = toggleCinemaRec;

    // ---- Shared Modals ----
    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.onclick = () => setModalOpen(btn.dataset.close, false);
    });

    $("setSwitchInterfaceBtn").onclick = () => {
      State.view = State.view === "cinema" ? "photo" : "cinema";
      setModalOpen("settingsModal", false);
      renderAll();
    };
    $("setTouchShutterBtn").onclick = () => {
      State.touchShutter = !State.touchShutter;
      localStorage.setItem(TOUCH_SHUTTER_KEY, State.touchShutter ? "1" : "0");
      renderAll();
    };
    $("setOpenWmBtn").onclick = () => {
      setModalOpen("settingsModal", false);
      setModalOpen("watermarkModal", true);
      renderWatermarkModal();
    };
    $("setCheckUpdateBtn").onclick = () => {
      if (window.ZeissUpdater && typeof window.ZeissUpdater.check === "function") {
        showToast("Đang kiểm tra cập nhật...");
        window.ZeissUpdater.check(true);
      } else {
        showToast("Không kết nối được trình cập nhật");
      }
    };

    // Watermark Studio controls
    $("wmToggleBtn").onclick = () => {
      if (window.ZeissWatermark && window.ZeissWatermark.toggle) {
        window.ZeissWatermark.toggle();
      }
      renderWatermarkModal();
    };
    $("wmStyleWhite").onclick = () => {
      if (window.ZeissWatermark && window.ZeissWatermark.saveConfig) {
        window.ZeissWatermark.saveConfig({ style: "vivo-white" });
      }
      renderWatermarkModal();
    };
    $("wmStyleDark").onclick = () => {
      if (window.ZeissWatermark && window.ZeissWatermark.saveConfig) {
        window.ZeissWatermark.saveConfig({ style: "vivo-dark" });
      }
      renderWatermarkModal();
    };
    $("wmGpsToggleBtn").onclick = () => {
      if (window.ZeissWatermark && window.ZeissWatermark.getConfig) {
        const next = !window.ZeissWatermark.getConfig().showGps;
        window.ZeissWatermark.saveConfig({ showGps: next });
        if (next && window.ZeissGps && window.ZeissGps.start) {
          window.ZeissGps.start();
        }
      }
      renderWatermarkModal();
    };
    $("wmModelInput").oninput = (e) => {
      if (window.ZeissWatermark && window.ZeissWatermark.saveConfig) {
        window.ZeissWatermark.saveConfig({ customModel: e.target.value });
      }
      renderWatermarkModal();
    };
    window.addEventListener("zeiss:gpsupdate", () => {
      if (!$("watermarkModal").classList.contains("hidden")) {
        renderWatermarkModal();
      }
    });

    // Gallery actions
    $("galSaveBtn").onclick = () => {
      const cur = State.files[State.activeFileIdx];
      if (!cur) return;
      if (cur.kind === "photo" && window.ZeissGallery && window.ZeissGallery.saveImage) {
        window.ZeissGallery.saveImage(cur.url);
        showToast("Đã lưu ảnh");
      } else {
        const a = document.createElement("a");
        a.href = cur.url;
        a.download = cur.fileName || `ZEISS_PRO_${Date.now()}`;
        a.click();
      }
    };
    $("galDeleteBtn").onclick = () => {
      const cur = State.files[State.activeFileIdx];
      if (!cur) return;
      if (cur.isObjectUrl) URL.revokeObjectURL(cur.url);
      State.files.splice(State.activeFileIdx, 1);
      State.activeFileIdx = Math.max(0, State.activeFileIdx - 1);
      renderGalleryModal();
      renderGalleryThumb();
    };

    // Lifecycle cleanup
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        Histogram.stop();
        Horizon.stop();
        AudioMeter.stop();
      } else if (!State.modalOpen) {
        Horizon.start();
        if (State.view === "cinema") AudioMeter.start();
        else Histogram.start();
      }
    });
    window.addEventListener("pagehide", () => {
      Histogram.stop();
      Horizon.stop();
      AudioMeter.stop();
      Camera.stopStream();
      State.files.forEach((f) => {
        if (f.isObjectUrl) URL.revokeObjectURL(f.url);
      });
    });
  }

  // ==================== BOOTSTRAP ====================
  function init() {
    if (window.ZeissUpdater && typeof window.ZeissUpdater.getVersion === "function") {
      $("setVersionText").textContent = `v${window.ZeissUpdater.getVersion()}`;
    }
    bindEvents();
    bindDialsAndFocus();
    initTelemetry();
    renderAll();
    Horizon.start();

    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      });
    }

    // Auto-start immediately if device was already trusted
    if (
      window.ZeissDeviceTrust &&
      typeof window.ZeissDeviceTrust.isTrusted === "function" &&
      window.ZeissDeviceTrust.isTrusted()
    ) {
      $("launchOverlay").classList.add("hidden");
      Camera.start();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
/* === ZEISS_ASPECT_OPTIMIZER_START === */
(function () {
  function syncAspectTier() {
    var vv = window.visualViewport;
    var w = Math.round(vv ? vv.width : window.innerWidth);
    var h = Math.round(vv ? vv.height : window.innerHeight);
    var longEdge = Math.max(w, h);
    var shortEdge = Math.max(1, Math.min(w, h));
    var ratio = longEdge / shortEdge;

    var tier = "19-5-9";
    if (ratio >= 2.26) tier = "21-5-9";
    else if (ratio < 2.02) tier = "compact";

    var root = document.documentElement;
    root.setAttribute("data-aspect-tier", tier);
    root.setAttribute("data-screen-ratio", ratio.toFixed(2));
    root.style.setProperty("--app-long", longEdge + "px");
    root.style.setProperty("--app-short", shortEdge + "px");
  }

  syncAspectTier();
  window.addEventListener("resize", syncAspectTier, { passive: true });
  window.addEventListener("orientationchange", function () {
    setTimeout(syncAspectTier, 120);
    setTimeout(syncAspectTier, 380);
  }, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncAspectTier, { passive: true });
  }
})();
/* === ZEISS_ASPECT_OPTIMIZER_END === */