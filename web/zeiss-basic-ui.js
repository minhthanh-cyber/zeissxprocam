/* ZEISS PRO v1.3.3 ? Normal BASIC Camera Interface (Portrait & Landscape, zero impact on Pro modes) */
(function () {
  const BASIC_INIT_KEY = "zeiss_basic_v133_init";
  const ASPECT_LIST = ["4:3", "16:9", "1:1", "3:2"];
  const DRIVE_LABELS = ["OFF", "BURST", "3s", "10s"];
  const FLASH_LABELS = ["OFF", "AUTO", "ON", "TORCH"];

  let captureTab = "photo"; // "photo" | "video"
  let bokehOn = false;
  let evOpen = false;
  let basicRec = null;
  let basicRecChunks = [];
  let basicRecStart = 0;
  let basicRecTimer = null;
  let recBusy = false;

  function core() {
    return window.__ZeissCore || null;
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function buildBasicDom() {
    if (document.getElementById("basicView")) return;
    const root = document.getElementById("appRoot") || document.body;
    const view = document.createElement("section");
    view.id = "basicView";
    view.className = "basic-view";
    view.innerHTML =
      // Top Bar
      '<div class="basic-top-bar">' +
        '<div class="basic-top-left">' +
          '<button type="button" class="basic-text-btn" id="basicMoreBtn">KH\u00C1C</button>' +
          '<button type="button" class="basic-icon-circle" id="basicGridBtn" title="L\u01B0\u1EDBi &amp; Ch\u1ED1ng rung">' +
            '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="4"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/></svg>' +
          '</button>' +
        '</div>' +
        '<div class="basic-top-right">' +
          '<button type="button" class="basic-text-btn" id="basicMenuBtn">MENU</button>' +
          '<button type="button" class="basic-mode-pill" id="basicModeBtn">BASIC</button>' +
        '</div>' +
      '</div>' +

      // Center Viewfinder
      '<div class="basic-stage">' +
        '<div class="basic-viewfinder" id="basicViewfinder" data-aspect="4:3">' +
          '<div id="basicVideoSlot" class="basic-video-slot"></div>' +
          '<div id="basicGridOverlay" class="basic-grid-overlay">' +
            '<span></span><span></span><span></span><span></span>' +
          '</div>' +
          '<div class="basic-vf-top">' +
            '<div class="basic-vf-left-tag" id="basicSceneBadge">24mm \u00B7 12MP</div>' +
            '<button type="button" class="basic-hdr-pill" id="basicHdrBtn">HDR</button>' +
            '<div class="basic-rec-pill" id="basicRecPill">\u25CF 00:00</div>' +
          '</div>' +
          '<div id="basicFocusReticle" class="basic-focus-reticle"></div>' +
        '</div>' +
      '</div>' +

      // Bottom Control Deck
      '<div class="basic-controls">' +
        // Optional EV Slider Drawer
        '<div class="basic-ev-drawer" id="basicEvDrawer">' +
          '<span class="basic-ev-tag" id="basicEvVal">EV 0.0</span>' +
          '<input type="range" id="basicEvRange" min="-2" max="2" step="0.3" value="0" />' +
        '</div>' +

        // Lens Row (#1: 0.6x / 1x [24->28->35] / 2.9x / 3.7x)
        '<div class="basic-lens-row" id="basicLensRow">' +
          '<button type="button" class="basic-lens-dot" data-mm="14">x0,6</button>' +
          '<button type="button" class="basic-lens-dot active" data-mm="24">x1,0</button>' +
          '<button type="button" class="basic-lens-dot" data-mm="70">x2,9</button>' +
          '<button type="button" class="basic-lens-dot" data-mm="85">x3,7</button>' +
        '</div>' +

        // 5 Quick Action Icons Row
        '<div class="basic-quick-row">' +
          '<button type="button" class="basic-q-btn" id="basicEvBtn" title="\u0110\u1ED9 s\u00E1ng EV">' +
            '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>' +
          '</button>' +
          '<button type="button" class="basic-q-btn" id="basicBokehBtn" title="X\u00F3a ph\u00F4ng Bokeh">' +
            '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="14" r="5" fill="currentColor"/><circle cx="16" cy="9" r="3.5" opacity="0.55"/></svg>' +
          '</button>' +
          '<button type="button" class="basic-q-btn" id="basicDriveBtn" title="H\u1EB9n gi\u1EDD / Ch\u1EE5p li\u00EAn ti\u1EBFp">' +
            '<span class="basic-q-badge" id="basicDriveLbl">OFF</span>' +
          '</button>' +
          '<button type="button" class="basic-q-btn" id="basicFlashBtn" title="\u0110\u00E8n Flash">' +
            '<span class="basic-flash-ring" id="basicFlashLbl">\u26A1</span>' +
          '</button>' +
          '<button type="button" class="basic-q-btn" id="basicAspectBtn" title="T\u1EC9 l\u1EC7 khung h\u00ECnh">' +
            '<span class="basic-aspect-box" id="basicAspectLbl">4:3</span>' +
          '</button>' +
        '</div>' +

        // Bottom Capture Bar
        '<div class="basic-shutter-bar">' +
          '<button type="button" class="basic-thumb-btn" id="basicGalleryBtn" title="Th\u01B0 vi\u1EC7n">' +
            '<img id="basicGalleryImg" alt="" />' +
            '<span id="basicGalleryEmpty" class="basic-thumb-empty"></span>' +
          '</button>' +

          '<button type="button" class="basic-pv-pill" id="basicPvToggle" title="Chuy\u1EC3n \u1EA2nh / Video">' +
            '<span class="basic-pv-ico active" id="basicPvPhoto">\uD83D\uDCF7</span>' +
            '<span class="basic-pv-sep">/</span>' +
            '<span class="basic-pv-ico" id="basicPvVideo">\uD83C\uDFA5</span>' +
          '</button>' +

          '<button type="button" class="basic-shutter-btn" id="basicShutterBtn" aria-label="Ch\u1EE5p / Quay">' +
            '<span class="basic-shutter-core"></span>' +
          '</button>' +

          '<button type="button" class="basic-flip-btn" id="basicFlipBtn" title="\u0110\u1ED5i camera tr\u01B0\u1EDBc / sau">' +
            '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 7h-3.2l-1.5-2H8.7L7.2 7H4a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/><path d="M9 13a3 3 0 0 1 5.2-2l.8.8"/><path d="M15 13a3 3 0 0 1-5.2 2l-.8-.8"/></svg>' +
          '</button>' +
        '</div>' +
      '</div>' +

      // Mode Picker Sheet (BASIC / AUTO / P / S / M / Cinema Pro)
      '<div class="basic-sheet hidden" id="basicModeSheet">' +
        '<div class="basic-sheet-card">' +
          '<div class="basic-sheet-title">Ch\u1ECDn ch\u1EBF \u0111\u1ED9 m\u00E1y \u1EA3nh</div>' +
          '<div class="basic-mode-grid">' +
            '<button type="button" class="basic-mode-opt is-basic" data-target="BASIC"><b>BASIC</b><span>Giao di\u1EC7n th\u01B0\u1EDDng</span></button>' +
            '<button type="button" class="basic-mode-opt" data-target="AUTO"><b>AUTO</b><span>T\u1EF1 \u0111\u1ED9ng Pro</span></button>' +
            '<button type="button" class="basic-mode-opt" data-target="P"><b>P</b><span>L\u1EADp tr\u00ECnh</span></button>' +
            '<button type="button" class="basic-mode-opt" data-target="S"><b>S</b><span>\u01AFu ti\u00EAn t\u1ED1c \u0111\u1ED9</span></button>' +
            '<button type="button" class="basic-mode-opt" data-target="M"><b>M</b><span>Ch\u1EC9nh tay ho\u00E0n to\u00E0n</span></button>' +
            '<button type="button" class="basic-mode-opt is-cinema" data-target="CINEMA"><b>CINEMA</b><span>Quay phim Pro</span></button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      // More Sheet ("KHAC")
      '<div class="basic-sheet hidden" id="basicMoreSheet">' +
        '<div class="basic-sheet-card">' +
          '<div class="basic-sheet-title">T\u00EDnh n\u0103ng kh\u00E1c</div>' +
          '<div class="basic-more-list">' +
            '<button type="button" class="basic-more-item" id="bmCinema">Quay phim Cinema Pro</button>' +
            '<button type="button" class="basic-more-item" id="bmWatermark">Khung Watermark ZEISS</button>' +
            '<button type="button" class="basic-more-item" id="bmStab">Ch\u1ED1ng rung: <b id="bmStabVal"></b></button>' +
            '<button type="button" class="basic-more-item" id="bmSfx">\u00C2m m\u00E0n tr\u1EADp: <b id="bmSfxVal"></b></button>' +
            '<button type="button" class="basic-more-item" id="bmGuide">H\u01B0\u1EDBng d\u1EABn s\u1EED d\u1EE5ng</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    root.appendChild(view);
    injectBasicBtnIntoProModePopover();
    bindBasicEvents();
  }

  function injectBasicBtnIntoProModePopover() {
    const pop = document.getElementById("ppModePopover");
    if (!pop || document.getElementById("ppSwitchToBasicBtn")) return;
    const btn = document.createElement("button");
    btn.id = "ppSwitchToBasicBtn";
    btn.type = "button";
    btn.className = "pp-mode-opt basic-return-btn";
    btn.innerHTML = '<strong>BASIC</strong> <span>Giao di\u1EC7n th\u01B0\u1EDDng</span>';
    btn.addEventListener("click", () => switchToMode("BASIC"));
    pop.insertBefore(btn, pop.firstChild);
  }

  function stopBasicRecIfActive() {
    if (basicRec && basicRec.state === "recording") {
      try { basicRec.stop(); } catch (e) {}
    }
  }

  function switchToMode(target) {
    const c = core();
    if (!c) return;
    stopBasicRecIfActive();
    closeSheets();
    c.closePopovers();

    if (target === "BASIC") {
      c.State.view = "basic";
      c.State.pp.mode = "AUTO";
    } else if (target === "CINEMA") {
      c.State.view = "cinema";
      c.State.facing = "environment";
    } else {
      c.State.view = "photo";
      c.State.pp.mode = target;
      c.State.facing = "environment";
    }
    c.mountVideoSlot();
    c.syncParamsAndSession();
    c.renderAll();
    if (typeof window.__zeissReapplyZoom === "function") {
      setTimeout(() => window.__zeissReapplyZoom(), 40);
    }
  }

  function closeSheets() {
    const ms = document.getElementById("basicModeSheet");
    const mrs = document.getElementById("basicMoreSheet");
    if (ms) ms.classList.add("hidden");
    if (mrs) mrs.classList.add("hidden");
  }

  async function toggleFacingCamera() {
    const c = core();
    if (!c || !c.Camera) return;
    stopBasicRecIfActive();
    const nextFacing = c.State.facing === "user" ? "environment" : "user";
    c.State.facing = nextFacing;

    if (nextFacing === "user") {
      let frontId = null;
      try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const front = devs.find((d) => d.kind === "videoinput" && /front|user|face|tr\u01B0\u1EDBc/i.test(d.label || ""));
        if (front) frontId = front.deviceId;
      } catch (e) {}
      await c.Camera.start(frontId || undefined);
      c.showToast("Camera tr\u01B0\u1EDBc");
    } else {
      await c.Camera.selectLensByMm(24, true);
      if (!c.Camera.isRunning()) await c.Camera.start();
      c.showToast("Camera sau");
    }
    syncBasicUi();
  }

  function toggleBasicRec() {
    const c = core();
    if (!c || !c.State || !c.State.stream || recBusy) return;

    if (basicRec && basicRec.state === "recording") {
      recBusy = true;
      if (window.ZeissSfx) window.ZeissSfx.playRec(false);
      try { basicRec.stop(); } catch (e) { recBusy = false; }
      return;
    }

    if (typeof MediaRecorder === "undefined") {
      c.showToast("Thi\u1EBFt b\u1ECB kh\u00F4ng h\u1ED7 tr\u1EE3 quay video tr\u00EAn WebView");
      return;
    }

    try {
      const mimeTypes = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
      let picked = "";
      for (const mt of mimeTypes) {
        if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(mt)) {
          picked = mt;
          break;
        }
      }
      basicRecChunks = [];
      basicRec = picked ? new MediaRecorder(c.State.stream, { mimeType: picked }) : new MediaRecorder(c.State.stream);
      basicRec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) basicRecChunks.push(ev.data);
      };
      basicRec.onstop = () => {
        clearInterval(basicRecTimer);
        basicRecTimer = null;
        recBusy = false;
        const recPill = document.getElementById("basicRecPill");
        const shutBtn = document.getElementById("basicShutterBtn");
        if (recPill) recPill.classList.remove("show");
        if (shutBtn) shutBtn.classList.remove("recording");

        const blob = new Blob(basicRecChunks, { type: picked || "video/webm" });
        const url = URL.createObjectURL(blob);
        const durSec = Math.max(1, Math.round((Date.now() - basicRecStart) / 1000));
        const meta = "Video " + pad2(Math.floor(durSec / 60)) + ":" + pad2(durSec % 60);

        c.State.files.unshift({
          id: "vid_" + Date.now(),
          kind: "video",
          url,
          isObjectUrl: true,
          meta
        });
        c.renderAll();

        // Chup nhanh 1 khung hinh lam thumbnail popup
        let thumbUrl = "";
        try {
          const v = c.Camera.video;
          if (v && v.videoWidth > 0) {
            const cv = document.createElement("canvas");
            cv.width = 240;
            cv.height = Math.round((240 * v.videoHeight) / v.videoWidth);
            cv.getContext("2d").drawImage(v, 0, 0, cv.width, cv.height);
            thumbUrl = cv.toDataURL("image/jpeg", 0.8);
          }
        } catch (e) {}

        if (window.ZeissCapturePopup && thumbUrl) {
          window.ZeissCapturePopup.show({
            kind: "video",
            url: thumbUrl,
            meta,
            mimeType: picked || "video/mp4",
            nativeUri: ""
          });
        }
        c.showToast("\u0110\u00E3 l\u01B0u video (" + meta + ")");
      };

      basicRecStart = Date.now();
      basicRec.start(400);
      if (window.ZeissSfx) window.ZeissSfx.playRec(true);

      const recPill = document.getElementById("basicRecPill");
      const shutBtn = document.getElementById("basicShutterBtn");
      if (recPill) {
        recPill.textContent = "\u25CF 00:00";
        recPill.classList.add("show");
      }
      if (shutBtn) shutBtn.classList.add("recording");
      basicRecTimer = setInterval(() => {
        const sec = Math.floor((Date.now() - basicRecStart) / 1000);
        if (recPill) recPill.textContent = "\u25CF " + pad2(Math.floor(sec / 60)) + ":" + pad2(sec % 60);
      }, 500);
    } catch (err) {
      recBusy = false;
      c.showToast("Kh\u00F4ng th\u1EC3 b\u1EAFt \u0111\u1EA7u quay video");
    }
  }

  function bindBasicEvents() {
    const view = document.getElementById("basicView");
    if (!view) return;

    // Top bar
    view.querySelector("#basicMenuBtn").addEventListener("click", () => {
      const c = core();
      if (c) c.setModalOpen("settingsModal", true);
    });

    view.querySelector("#basicModeBtn").addEventListener("click", () => {
      const ms = document.getElementById("basicModeSheet");
      if (ms) ms.classList.toggle("hidden");
    });

    view.querySelector("#basicMoreBtn").addEventListener("click", () => {
      const mrs = document.getElementById("basicMoreSheet");
      if (!mrs) return;
      const sv = mrs.querySelector("#bmStabVal");
      const sfv = mrs.querySelector("#bmSfxVal");
      if (sv && window.ZeissStabilizer) sv.textContent = window.ZeissStabilizer.getLabel();
      if (sfv && window.ZeissSfx) sfv.textContent = window.ZeissSfx.getLabel();
      mrs.classList.toggle("hidden");
    });

    view.querySelector("#basicGridBtn").addEventListener("click", () => {
      const g = document.getElementById("basicGridOverlay");
      if (!g) return;
      g.classList.toggle("hidden");
      const c = core();
      if (c) c.showToast(g.classList.contains("hidden") ? "\u0110\u00E3 t\u1EAFt l\u01B0\u1EDBi 3\u00D73" : "\u0110\u00E3 b\u1EADt l\u01B0\u1EDBi 3\u00D73");
    });

    // HDR Pill
    view.querySelector("#basicHdrBtn").addEventListener("click", (ev) => {
      ev.stopPropagation();
      const c = core();
      if (!c) return;
      c.State.pp.drIdx = (c.State.pp.drIdx + 1) % 4;
      c.syncParamsAndSession();
      syncBasicUi();
    });

    // Tap to focus in BASIC viewfinder
    view.querySelector("#basicViewfinder").addEventListener("click", (ev) => {
      if (ev.target.closest("button")) return;
      const c = core();
      if (!c || !c.Camera) return;
      const vf = ev.currentTarget;
      const r = vf.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const nx = Math.max(0.05, Math.min(0.95, (ev.clientX - r.left) / r.width));
      const ny = Math.max(0.05, Math.min(0.95, (ev.clientY - r.top) / r.height));
      c.Camera.applyFocusPoint(nx, ny, false);

      const ret = document.getElementById("basicFocusReticle");
      if (ret) {
        ret.style.left = (nx * 100) + "%";
        ret.style.top = (ny * 100) + "%";
        ret.classList.remove("show");
        void ret.offsetWidth;
        ret.classList.add("show");
      }
    });

    // Lens Row
    view.querySelectorAll(".basic-lens-dot").forEach((btn) => {
      btn.addEventListener("click", () => {
        const c = core();
        if (!c || !c.Camera) return;
        c.State.facing = "environment";
        const mm = Number(btn.getAttribute("data-mm") || 24);
        c.Camera.selectLensByMm(mm, false);
      });
    });

    // 5 Quick Action Icons
    view.querySelector("#basicEvBtn").addEventListener("click", () => {
      evOpen = !evOpen;
      const d = document.getElementById("basicEvDrawer");
      if (d) d.classList.toggle("show", evOpen);
      view.querySelector("#basicEvBtn").classList.toggle("active", evOpen);
    });

    view.querySelector("#basicEvRange").addEventListener("input", (ev) => {
      const c = core();
      if (!c) return;
      c.State.pp.ev = Number(ev.target.value || 0);
      c.syncParamsAndSession();
      syncBasicUi();
    });

    view.querySelector("#basicBokehBtn").addEventListener("click", () => {
      bokehOn = !bokehOn;
      view.querySelector("#basicBokehBtn").classList.toggle("active", bokehOn);
      const vf = document.getElementById("basicViewfinder");
      if (vf) vf.classList.toggle("bokeh-on", bokehOn);
      const c = core();
      if (c) c.showToast(bokehOn ? "X\u00F3a ph\u00F4ng n\u1EC1n: B\u1EADt" : "X\u00F3a ph\u00F4ng n\u1EC1n: T\u1EAFt");
    });

    view.querySelector("#basicDriveBtn").addEventListener("click", () => {
      const c = core();
      if (!c) return;
      c.State.pp.driveIdx = (c.State.pp.driveIdx + 1) % DRIVE_LABELS.length;
      c.syncParamsAndSession();
      syncBasicUi();
      c.showToast("Ch\u1EBF \u0111\u1ED9 ch\u1EE5p: " + DRIVE_LABELS[c.State.pp.driveIdx]);
    });

    view.querySelector("#basicFlashBtn").addEventListener("click", () => {
      const c = core();
      if (!c) return;
      c.State.pp.flashIdx = (c.State.pp.flashIdx + 1) % FLASH_LABELS.length;
      c.syncParamsAndSession();
      syncBasicUi();
      c.showToast("Flash: " + FLASH_LABELS[c.State.pp.flashIdx]);
    });

    view.querySelector("#basicAspectBtn").addEventListener("click", () => {
      const c = core();
      if (!c) return;
      c.State.pp.aspectIdx = (c.State.pp.aspectIdx + 1) % ASPECT_LIST.length;
      c.syncParamsAndSession();
      syncBasicUi();
    });

    // Bottom Capture Bar
    view.querySelector("#basicGalleryBtn").addEventListener("click", () => {
      const c = core();
      if (c) c.openGallery();
    });

    view.querySelector("#basicPvToggle").addEventListener("click", () => {
      stopBasicRecIfActive();
      captureTab = captureTab === "photo" ? "video" : "photo";
      syncBasicUi();
    });

    view.querySelector("#basicShutterBtn").addEventListener("click", () => {
      const c = core();
      if (!c) return;
      if (captureTab === "video") toggleBasicRec();
      else c.triggerPhotoCapture();
    });

    view.querySelector("#basicFlipBtn").addEventListener("click", () => {
      toggleFacingCamera();
    });

    // Mode Sheet
    const modeSheet = view.querySelector("#basicModeSheet");
    modeSheet.addEventListener("click", (ev) => {
      if (ev.target === modeSheet) closeSheets();
    });
    modeSheet.querySelectorAll(".basic-mode-opt").forEach((btn) => {
      btn.addEventListener("click", () => switchToMode(btn.getAttribute("data-target")));
    });

    // More Sheet
    const moreSheet = view.querySelector("#basicMoreSheet");
    moreSheet.addEventListener("click", (ev) => {
      if (ev.target === moreSheet) closeSheets();
    });
    moreSheet.querySelector("#bmCinema").addEventListener("click", () => switchToMode("CINEMA"));
    moreSheet.querySelector("#bmWatermark").addEventListener("click", () => {
      closeSheets();
      const c = core();
      if (c) c.setModalOpen("watermarkModal", true);
    });
    moreSheet.querySelector("#bmStab").addEventListener("click", () => {
      if (window.ZeissStabilizer) {
        window.ZeissStabilizer.cycleMode();
        const sv = moreSheet.querySelector("#bmStabVal");
        if (sv) sv.textContent = window.ZeissStabilizer.getLabel();
      }
    });
    moreSheet.querySelector("#bmSfx").addEventListener("click", () => {
      if (window.ZeissSfx) {
        window.ZeissSfx.cycleMode();
        const sfv = moreSheet.querySelector("#bmSfxVal");
        if (sfv) sfv.textContent = window.ZeissSfx.getLabel();
      }
    });
    moreSheet.querySelector("#bmGuide").addEventListener("click", () => {
      closeSheets();
      if (window.ZeissIntroTour) window.ZeissIntroTour.startTour();
    });
  }

  function syncBasicUi() {
    const c = core();
    const view = document.getElementById("basicView");
    if (!c || !view) return;

    const st = c.State;
    document.documentElement.dataset.zeissView = st.view;
    document.documentElement.dataset.zeissMode = st.pp.mode;

    // Aspect ratio
    const ar = ASPECT_LIST[st.pp.aspectIdx] || "4:3";
    const vf = document.getElementById("basicViewfinder");
    const arLbl = document.getElementById("basicAspectLbl");
    if (vf) vf.setAttribute("data-aspect", ar);
    if (arLbl) arLbl.textContent = ar;

    // Lens active states
    const stop = (c.LENS_STOPS && c.LENS_STOPS[st.lensIdx]) || { mm: 24, role: "wide" };
    view.querySelectorAll(".basic-lens-dot").forEach((btn) => {
      const mm = Number(btn.getAttribute("data-mm"));
      let active = false;
      if (mm === 24) {
        active = stop.role === "wide";
        btn.textContent = active && stop.mm !== 24 ? (stop.mm + "mm") : "x1,0";
      } else {
        active = stop.mm === mm;
      }
      btn.classList.toggle("active", active);
    });

    // Scene badge
    const badge = document.getElementById("basicSceneBadge");
    if (badge) {
      badge.textContent = st.facing === "user"
        ? "Camera tr\u01B0\u1EDBc"
        : (stop.mm + "mm \u00B7 " + (st.activeMpLabel || "12 MP"));
    }

    // HDR badge
    const hdrBtn = document.getElementById("basicHdrBtn");
    if (hdrBtn) {
      const drNames = ["AUTO", "DRO", "HDR", "OFF"];
      const curDr = drNames[st.pp.drIdx] || "AUTO";
      hdrBtn.textContent = curDr === "AUTO" ? "HDR" : curDr;
      hdrBtn.classList.toggle("dim", curDr === "OFF");
    }

    // EV
    const evVal = document.getElementById("basicEvVal");
    const evRange = document.getElementById("basicEvRange");
    const evNum = Number(st.pp.ev || 0);
    if (evVal) evVal.textContent = "EV " + (evNum > 0 ? "+" : "") + evNum.toFixed(1);
    if (evRange) evRange.value = String(evNum);

    // Drive & Flash
    const drvLbl = document.getElementById("basicDriveLbl");
    if (drvLbl) drvLbl.textContent = DRIVE_LABELS[st.pp.driveIdx] || "OFF";
    const flLbl = document.getElementById("basicFlashLbl");
    if (flLbl) {
      const fm = FLASH_LABELS[st.pp.flashIdx] || "OFF";
      flLbl.textContent = fm === "OFF" ? "\u26A1" : ("\u26A1" + (fm === "AUTO" ? "A" : fm === "TORCH" ? "T" : ""));
      flLbl.classList.toggle("on", fm !== "OFF");
    }

    // Photo / Video toggle
    const pIco = document.getElementById("basicPvPhoto");
    const vIco = document.getElementById("basicPvVideo");
    const sBtn = document.getElementById("basicShutterBtn");
    if (pIco) pIco.classList.toggle("active", captureTab === "photo");
    if (vIco) vIco.classList.toggle("active", captureTab === "video");
    if (sBtn) sBtn.classList.toggle("is-video", captureTab === "video");

    // Gallery thumbnail
    const img = document.getElementById("basicGalleryImg");
    const empty = document.getElementById("basicGalleryEmpty");
    const first = st.files && st.files[0];
    if (img && empty) {
      if (first && first.url && first.kind === "photo") {
        img.src = first.url;
        img.style.display = "block";
        empty.style.display = "none";
      } else {
        img.style.display = "none";
        empty.style.display = "block";
      }
    }
  }

  window.__zeissBasicSync = syncBasicUi;

  function bootBasic() {
    buildBasicDom();
    const c = core();
    if (!c) {
      setTimeout(bootBasic, 120);
      return;
    }
    if (!localStorage.getItem(BASIC_INIT_KEY)) {
      localStorage.setItem(BASIC_INIT_KEY, "1");
      c.State.view = "basic";
      c.mountVideoSlot();
      c.saveLastSession();
      c.renderAll();
    } else {
      syncBasicUi();
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(bootBasic, 60);
  });
})();
