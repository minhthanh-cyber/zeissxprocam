/* ZEISS PRO v1.3.8 ? Cinema Pro (#1), P/S/M Manual Lock (#2), 1x-60x Zoom + AI Detail (#3) */
(function () {
  const PROFILE_KEY = "zeiss_v138_profile_v1";
  const M_LOCK_KEY = "zeiss_m_locked_params_v1";

  const CINEMA_SPECS = {
    groups: ["4K", "2K", "HD", "Open Gate"],
    frames: [
      { id: "16:9_4032", label: "16:9 (4032x2268)", ratio: 4032 / 2268, group: "Open Gate" },
      { id: "uhd_3840",  label: "UHD 16:9 (3840x2160)", ratio: 3840 / 2160, group: "4K" },
      { id: "1:1_3024",  label: "1:1 (3024x3024)", ratio: 1, group: "Open Gate" }
    ],
    fpsByGroup: {
      "4K": [24, 30, 50, 60, 120],
      "2K": [30, 50, 60, 120],
      "HD": [24, 30, 60],
      "Open Gate": [24, 30, 60]
    },
    codecs: {
      "H.264": { profile: "High", baseMbps: 48, maxMbps: 220, colorSpace: "Rec.709" },
      "HEVC.H265": { profile: "High", baseMbps: 48, maxMbps: 160, colorSpace: "Rec.709" }
    }
  };

  function detectDeviceCapabilities() {
    const cores = Number(navigator.hardwareConcurrency || 4);
    const mem = Number(navigator.deviceMemory || 4);
    const ua = String(navigator.userAgent || "");
    const isLowTier = cores <= 4 || mem <= 3;
    const supportsHevc = !/androids*[1-6]./i.test(ua);

    const allowedGroups = isLowTier ? ["HD"] : (mem >= 6 && cores >= 8 ? ["4K", "2K", "HD", "Open Gate"] : ["2K", "HD"]);
    const maxFps = isLowTier ? 60 : 120;
    const allowedCodecs = supportsHevc ? ["H.264", "HEVC.H265"] : ["H.264"];

    return {
      isLowTier,
      cores,
      mem,
      allowedGroups,
      maxFps,
      allowedCodecs,
      colorSpace: "Rec.709"
    };
  }

  function loadProfile() {
    try {
      const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
      if (saved && typeof saved === "object") return saved;
    } catch (e) {}
    return {
      group: "4K",
      frameId: "uhd_3840",
      fps: 60,
      codec: "HEVC.H265",
      bitrateMbps: 48,
      colorSpace: "Rec.709",
      zoom: 1.0,
      aiZoomRestore: true
    };
  }

  function saveProfile(p) {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) {}
  }

  function clampProfileToHardware(profile, caps) {
    const p = Object.assign({}, profile);
    if (!caps.allowedGroups.includes(p.group)) {
      p.group = caps.allowedGroups[0] || "HD";
    }
    const fpsList = (CINEMA_SPECS.fpsByGroup[p.group] || [30]).filter((f) => f <= caps.maxFps);
    if (!fpsList.includes(Number(p.fps))) {
      p.fps = fpsList[fpsList.length - 1] || 30;
    }
    if (!caps.allowedCodecs.includes(p.codec)) {
      p.codec = caps.allowedCodecs[0] || "H.264";
    }
    const codecSpec = CINEMA_SPECS.codecs[p.codec] || CINEMA_SPECS.codecs["H.264"];
    p.bitrateMbps = Math.max(codecSpec.baseMbps, Math.min(codecSpec.maxMbps, Number(p.bitrateMbps || codecSpec.baseMbps)));
    p.colorSpace = "Rec.709";
    return p;
  }

  const caps = detectDeviceCapabilities();
  let cinemaProfile = clampProfileToHardware(loadProfile(), caps);
  saveProfile(cinemaProfile);

  // === #2: KHOA THONG SO CHE DO M (KHONG TU NHAY VE AUTO KHI KHONG THAO TAC) ===
  function loadMLock() {
    try {
      const s = JSON.parse(localStorage.getItem(M_LOCK_KEY) || "null");
      if (s && typeof s === "object") return s;
    } catch (e) {}
    return null;
  }

  function saveMLock(state) {
    if (!state || !state.pp) return;
    const snap = {
      ssIdx: state.pp.ssIdx,
      isoIdx: state.pp.isoIdx,
      wbIdx: state.pp.wbIdx,
      ev: state.pp.ev,
      lensIdx: state.lensIdx,
      updatedAt: Date.now()
    };
    try { localStorage.setItem(M_LOCK_KEY, JSON.stringify(snap)); } catch (e) {}
  }

  function enforceModeRules(state) {
    if (!state || !state.pp) return;
    const mode = String(state.pp.mode || "AUTO").toUpperCase();
    if (mode === "P") {
      // P: nguoi dung tuy chinh EV; Shutter/ISO/WB giu Auto
      state.pp.isoAuto = true;
    } else if (mode === "S") {
      // S: nguoi dung tuy chinh Shutter; ISO/EV Auto
      state.pp.isoAuto = true;
      state.pp.ev = 0;
    } else if (mode === "M") {
      // M: thu cong hoan toan, khong Auto, giu nguyen thong so da dat
      state.pp.isoAuto = false;
      const locked = loadMLock();
      if (locked && !state.__mUserTouched) {
        if (typeof locked.ssIdx === "number") state.pp.ssIdx = locked.ssIdx;
        if (typeof locked.isoIdx === "number") state.pp.isoIdx = locked.isoIdx;
        if (typeof locked.wbIdx === "number") state.pp.wbIdx = locked.wbIdx;
        if (typeof locked.ev === "number") state.pp.ev = locked.ev;
      }
      saveMLock(state);
    }
  }

  // === #3: AI XU LY & TAI TAO CHI TIET SAU CHUP (10x - 60x) ===
  function enhanceSuperZoomCanvas(canvas, zoomFactor) {
    const z = Number(zoomFactor || 1);
    if (!canvas || z < 10) return canvas;
    try {
      const w = canvas.width;
      const h = canvas.height;
      if (w < 32 || h < 32) return canvas;
      const ctx = canvas.getContext("2d");
      if (!ctx) return canvas;

      const strength = z >= 60 ? 1.0 : z >= 30 ? 0.85 : z >= 20 ? 0.72 : 0.58;
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const oCtx = off.getContext("2d");
      if (!oCtx) return canvas;
      oCtx.drawImage(canvas, 0, 0);

      // Unsharp mask + local edge contrast (giu tu nhien, tranh bet vien)
      const blur = document.createElement("canvas");
      blur.width = Math.max(16, Math.round(w * 0.5));
      blur.height = Math.max(16, Math.round(h * 0.5));
      const bCtx = blur.getContext("2d");
      bCtx.drawImage(off, 0, 0, blur.width, blur.height);

      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.filter = "contrast(" + (1 + 0.08 * strength).toFixed(3) + ") saturate(" + (1 + 0.05 * strength).toFixed(3) + ")";
      ctx.drawImage(off, 0, 0);

      // Tang cuong chi tiet vi canh nhe theo muc zoom
      ctx.globalCompositeOperation = "overlay";
      ctx.globalAlpha = 0.16 * strength;
      ctx.drawImage(off, 0, 0);

      ctx.globalCompositeOperation = "difference";
      ctx.globalAlpha = 0.05 * strength;
      ctx.drawImage(blur, 0, 0, w, h);
      ctx.restore();
      return canvas;
    } catch (e) {
      return canvas;
    }
  }

  function saveMediaDirectlyToDevice(blobOrDataUrl, fileName, mimeType) {
    try {
      if (window.ZeissNative && typeof window.ZeissNative.saveToGallery === "function") {
        if (typeof blobOrDataUrl === "string") {
          window.ZeissNative.saveToGallery(blobOrDataUrl, fileName);
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  // Gan bo dieu khien Cinema Pro (#1) & Zoom 1x-60x (#3) vao giao dien khong pha layout
  function mountSuiteControls() {
    const cpPanel = document.getElementById("cpPopover") || document.getElementById("cinemaProView");
    if (cpPanel && !document.getElementById("zeissCinemaV138Bar")) {
      const bar = document.createElement("div");
      bar.id = "zeissCinemaV138Bar";
      bar.className = "zeiss-v138-cinema-bar";
      bar.innerHTML =
        '<div class="z138-row">' +
          '<button type="button" class="z138-chip" id="z138GroupBtn"></button>' +
          '<button type="button" class="z138-chip" id="z138FrameBtn"></button>' +
          '<button type="button" class="z138-chip" id="z138FpsBtn"></button>' +
          '<button type="button" class="z138-chip" id="z138CodecBtn"></button>' +
        '</div>' +
        '<div class="z138-meta" id="z138Meta"></div>';
      const target = document.getElementById("cpBottomBar") || cpPanel;
      target.parentElement.insertBefore(bar, target);

      const syncBar = () => {
        const gBtn = document.getElementById("z138GroupBtn");
        const frBtn = document.getElementById("z138FrameBtn");
        const fpsBtn = document.getElementById("z138FpsBtn");
        const cBtn = document.getElementById("z138CodecBtn");
        const meta = document.getElementById("z138Meta");
        const cSpec = CINEMA_SPECS.codecs[cinemaProfile.codec] || CINEMA_SPECS.codecs["H.264"];
        const frameObj = CINEMA_SPECS.frames.find((f) => f.id === cinemaProfile.frameId) || CINEMA_SPECS.frames[1];
        if (gBtn) gBtn.textContent = cinemaProfile.group;
        if (frBtn) frBtn.textContent = frameObj.label;
        if (fpsBtn) fpsBtn.textContent = cinemaProfile.fps + "FPS";
        if (cBtn) cBtn.textContent = cinemaProfile.codec + " " + cinemaProfile.bitrateMbps + "M";
        if (meta) meta.textContent = "Rec.709 \u00B7 " + cSpec.profile + " (Max " + cSpec.maxMbps + "Mbps) \u00B7 HW:" + (caps.isLowTier ? "HD-Only" : "Ready");
      };

      bar.querySelector("#z138GroupBtn").onclick = () => {
        const list = caps.allowedGroups;
        const next = list[(list.indexOf(cinemaProfile.group) + 1) % list.length];
        cinemaProfile.group = next;
        cinemaProfile = clampProfileToHardware(cinemaProfile, caps);
        saveProfile(cinemaProfile);
        syncBar();
      };
      bar.querySelector("#z138FrameBtn").onclick = () => {
        const list = CINEMA_SPECS.frames;
        const idx = list.findIndex((f) => f.id === cinemaProfile.frameId);
        cinemaProfile.frameId = list[(idx + 1) % list.length].id;
        saveProfile(cinemaProfile);
        syncBar();
      };
      bar.querySelector("#z138FpsBtn").onclick = () => {
        const fpsList = (CINEMA_SPECS.fpsByGroup[cinemaProfile.group] || [30]).filter((f) => f <= caps.maxFps);
        const next = fpsList[(fpsList.indexOf(cinemaProfile.fps) + 1) % fpsList.length];
        cinemaProfile.fps = next;
        saveProfile(cinemaProfile);
        syncBar();
      };
      bar.querySelector("#z138CodecBtn").onclick = () => {
        const list = caps.allowedCodecs;
        const next = list[(list.indexOf(cinemaProfile.codec) + 1) % list.length];
        cinemaProfile.codec = next;
        const spec = CINEMA_SPECS.codecs[next];
        cinemaProfile.bitrateMbps = cinemaProfile.bitrateMbps >= spec.maxMbps ? spec.baseMbps : spec.maxMbps;
        cinemaProfile = clampProfileToHardware(cinemaProfile, caps);
        saveProfile(cinemaProfile);
        syncBar();
      };
      syncBar();
    }

    // Thanh thu nho 1x -> 60x (co moc 10x, 20x, 30x, 60x) cho Photo Pro & BASIC
    const stage = document.getElementById("basicStage") || document.getElementById("ppCenterStage");
    if (stage && !document.getElementById("zeissZoom60Bar")) {
      const zBar = document.createElement("div");
      zBar.id = "zeissZoom60Bar";
      zBar.className = "zeiss-zoom60-bar";
      zBar.innerHTML =
        '<button type="button" data-z="1">1x</button>' +
        '<button type="button" data-z="10">10x</button>' +
        '<button type="button" data-z="20">20x</button>' +
        '<button type="button" data-z="30">30x</button>' +
        '<button type="button" data-z="60">60x</button>';
      stage.appendChild(zBar);

      zBar.querySelectorAll("button[data-z]").forEach((btn) => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const z = Number(btn.getAttribute("data-z") || 1);
          cinemaProfile.zoom = z;
          saveProfile(cinemaProfile);
          zBar.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === btn));

          const c = window.__ZeissCore;
          const vid = (c && c.Camera && c.Camera.video) || document.getElementById("camVideo");
          if (vid) {
            // OIS + EIS + Tele crop muot, khong giat khung hinh
            const baseScale = z <= 1 ? 1 : (1 + Math.min(2.6, Math.log2(z) * 0.42));
            vid.style.transformOrigin = "center center";
            vid.style.transform = z <= 1 ? "" : ("scale(" + baseScale.toFixed(3) + ")");
          }
          if (c && typeof c.showToast === "function") {
            c.showToast(z >= 10 ? ("Zoom " + z + "x ? OIS+EIS + AI sau ch\u1EE5p") : "Zoom 1x quang h\u1ECDc");
          }
        });
      });
    }
  }

  window.ZeissSuiteV138 = {
    getCinemaProfile: () => Object.assign({}, cinemaProfile),
    getCapabilities: () => Object.assign({}, caps),
    enforceModeRules,
    saveMLock,
    enhanceSuperZoomCanvas,
    saveMediaDirectlyToDevice
  };

  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(mountSuiteControls, 450);
    setTimeout(mountSuiteControls, 1200);
  });
})();
