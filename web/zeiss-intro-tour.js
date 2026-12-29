/* ZEISS PRO v1.3.0 ? Brand Intro Splash & First-Launch Spotlight Guided Tour (#6) */
(function () {
  const TOUR_DONE_KEY = "zeiss_onboarding_done_v1";
  const INTRO_SEEN_KEY = "zeiss_intro_seen_v1";
  let tourBusy = false;

  function showIntro(forceFull) {
    if (document.getElementById("zeissIntroOverlay")) return;
    const isFirst = forceFull || !localStorage.getItem(INTRO_SEEN_KEY);
    localStorage.setItem(INTRO_SEEN_KEY, "1");

    const ov = document.createElement("div");
    ov.id = "zeissIntroOverlay";
    ov.innerHTML =
      '<button type="button" class="zeiss-intro-skip" id="zeissIntroSkip">B\u1ECF qua</button>' +
      '<img src="./logo-zeiss-pro.png" alt="Zeiss Pro" class="zeiss-intro-logo" />' +
      '<div class="zeiss-intro-brand">ZEISS PRO</div>' +
      '<div class="zeiss-intro-sub">Optical Precision \u00B7 Photo &amp; Cinema</div>';
    document.body.appendChild(ov);

    let closed = false;
    function finish() {
      if (closed) return;
      closed = true;
      ov.classList.add("fade-out");
      setTimeout(() => {
        ov.remove();
        if (!forceFull && !localStorage.getItem(TOUR_DONE_KEY)) {
          setTimeout(() => startTour(false), 650);
        }
      }, 390);
    }

    const skipBtn = ov.querySelector("#zeissIntroSkip");
    if (skipBtn) skipBtn.addEventListener("click", finish);
    setTimeout(finish, isFirst ? 2100 : 580);
  }

  const TOUR_STEPS = [
    {
      sel: ".pp-mode-btn, #ppModeBtn",
      title: "Ch\u1EBF \u0111\u1ED9 ch\u1EE5p AUTO / P / S / M",
      desc: "Ch\u1EBF \u0111\u1ED9 AUTO t\u1EF1 xoay d\u1ECDc & ngang theo c\u00E1ch c\u1EA7m m\u00E1y. Khi chuy\u1EC3n sang P, S, M ho\u1EB7c Cinema Pro, c\u1EE5m ph\u00EDm chuy\u00EAn nghi\u1EC7p lu\u00F4n gi\u1EEF ngang chu\u1EA9n m\u00E1y \u1EA3nh."
    },
    {
      sel: ".pp-lens-btn, #ppLensBtn",
      title: "3 c\u1EE5m \u1ED1ng k\u00EDnh chu\u1EA9n quang h\u1ECDc",
      desc: "0.6x (14mm) kh\u00F3a \u0111\u00FAng camera g\u00F3c r\u1ED9ng; 1x (24mm) b\u1EA5m l\u1EB7p \u0111\u1EC3 xoay v\u00F2ng 24mm \u2192 28mm \u2192 35mm tr\u00EAn camera ch\u00EDnh; Tele 2.9x (70mm) v\u00E0 3.7x (85mm)."
    },
    {
      sel: "#ppFnGrid",
      title: "B\u1EA3ng ph\u00EDm Fn & Ch\u1EC9nh tay nhanh",
      desc: "\u0110i\u1EC1u ch\u1EC9nh tr\u1EF1c ti\u1EBFp ISO, t\u1ED1c \u0111\u1ED9 m\u00E0n tr\u1EADp (SS), b\u00F9 s\u00E1ng EV, c\u00E2n b\u1EB1ng tr\u1EAFng WB, l\u1EA5y n\u00E9t, \u0111o s\u00E1ng v\u00E0 t\u1EC9 l\u1EC7 khung h\u00ECnh ngay b\u00EAn ngo\u00E0i."
    },
    {
      sel: "#zeissStabPillTop",
      title: "Ch\u1ED1ng rung OIS + EIS + Cinema",
      desc: "Ch\u1EA1m \u0111\u1EC3 chuy\u1EC3n gi\u1EEFa 4 m\u1EE9c: T\u1EAFt, OIS Ti\u00EAu chu\u1EA9n, OIS + EIS v\u00E0 Cinema Active gi\u00FAp tri\u1EC7t ti\u00EAu rung l\u1EAFc khi di chuy\u1EC3n."
    },
    {
      sel: "#ppShutterBtn, .shutter-btn",
      title: "Ch\u1EE5p \u1EA3nh ki\u1EC3u Sony Alpha & Popup Th\u01B0 vi\u1EC7n",
      desc: "Hi\u1EC7u \u1EE9ng \u00E2m m\u00E0n tr\u1EADp c\u01A1 2 nh\u1ECBp k\u00E8m rung ph\u1EA3n h\u1ED3i. Ch\u1EE5p ho\u1EB7c quay xong s\u1EBD hi\u1EC7n popup g\u00F3c m\u00E0n h\u00ECnh \u0111\u1EC3 m\u1EDF th\u1EB3ng v\u00E0o Th\u01B0 vi\u1EC7n \u1EA3nh."
    },
    {
      sel: "#ppMenuBtn, [data-action='menu'], .pp-menu-btn",
      title: "MENU, Cinema Pro & C\u1EADp nh\u1EADt trong app",
      desc: "T\u00F9y ch\u1EC9nh \u00E2m m\u00E0n tr\u1EADp, khung Watermark ZEISS, xem l\u1EA1i h\u01B0\u1EDBng d\u1EABn v\u00E0 c\u1EADp nh\u1EADt tr\u1EF1c ti\u1EBFp ngay b\u00EAn trong \u1EE9ng d\u1EE5ng."
    }
  ];

  function startTour(force) {
    if (tourBusy) return;
    if (!force && localStorage.getItem(TOUR_DONE_KEY)) return;
    tourBusy = true;

    const steps = TOUR_STEPS.filter((s) => {
      const el = document.querySelector(s.sel);
      if (!el) return true;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (!steps.length) {
      tourBusy = false;
      return;
    }

    let idx = 0;
    const hl = document.createElement("div");
    hl.id = "zeissTourHighlight";
    const card = document.createElement("div");
    card.className = "zeiss-tour-card";
    document.body.appendChild(hl);
    document.body.appendChild(card);

    function closeTour() {
      localStorage.setItem(TOUR_DONE_KEY, "1");
      hl.remove();
      card.remove();
      tourBusy = false;
    }

    function renderStep() {
      const st = steps[idx];
      const target = document.querySelector(st.sel);
      if (target) {
        const r = target.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          hl.style.display = "block";
          hl.style.left = Math.max(4, r.left - 5) + "px";
          hl.style.top = Math.max(4, r.top - 5) + "px";
          hl.style.width = (r.width + 10) + "px";
          hl.style.height = (r.height + 10) + "px";
        } else {
          hl.style.display = "none";
        }
      } else {
        hl.style.display = "none";
      }

      card.innerHTML =
        '<div class="zeiss-tour-head">' +
        '<span class="zeiss-tour-step">H\u01AF\u1EDANG D\u1EAAN \u00B7 ' + (idx + 1) + "/" + steps.length + "</span>" +
        '<button type="button" class="zeiss-tour-btn" id="ztSkip">B\u1ECF qua</button>' +
        "</div>" +
        '<h4 class="zeiss-tour-title">' + st.title + "</h4>" +
        '<p class="zeiss-tour-desc">' + st.desc + "</p>" +
        '<div class="zeiss-tour-actions">' +
        '<button type="button" class="zeiss-tour-btn" id="ztPrev"' + (idx === 0 ? " disabled style=\"opacity:0.45\"" : "") + ">Quay l\u1EA1i</button>" +
        '<button type="button" class="zeiss-tour-btn primary" id="ztNext">' + (idx === steps.length - 1 ? "B\u1EAFt \u0111\u1EA7u ch\u1EE5p" : "Ti\u1EBFp theo") + "</button>" +
        "</div>";

      card.querySelector("#ztSkip").onclick = closeTour;
      card.querySelector("#ztPrev").onclick = () => {
        if (idx > 0) { idx--; renderStep(); }
      };
      card.querySelector("#ztNext").onclick = () => {
        if (idx < steps.length - 1) { idx++; renderStep(); }
        else closeTour();
      };
    }

    renderStep();
  }

  function injectProSettingsControls() {
    const versionEl = document.getElementById("setVersionText");
    const host = versionEl ? versionEl.closest(".modal-card, .settings-card, .modal-body, section, div") : null;
    if (!host || document.getElementById("zeissProQuickBox")) return;

    const box = document.createElement("div");
    box.id = "zeissProQuickBox";
    box.className = "zeiss-pro-quick-box";
    box.innerHTML =
      '<div class="zeiss-pro-quick-row"><span>\u00C2m m\u00E0n tr\u1EADp</span><button type="button" class="zeiss-pro-quick-btn" id="zpSfxBtn"></button></div>' +
      '<div class="zeiss-pro-quick-row"><span>Ch\u1ED1ng rung</span><button type="button" class="zeiss-pro-quick-btn" id="zpStabBtn"></button></div>' +
      '<div class="zeiss-pro-quick-row"><span>Gi\u1EDBi thi\u1EC7u &amp; H\u01B0\u1EDBng d\u1EABn</span><span style="display:flex;gap:6px;"><button type="button" class="zeiss-pro-quick-btn" id="zpIntroBtn">Intro</button><button type="button" class="zeiss-pro-quick-btn" id="zpTourBtn">H\u01B0\u1EDBng d\u1EABn</button></span></div>';
    host.appendChild(box);

    const sfxBtn = box.querySelector("#zpSfxBtn");
    const stabBtn = box.querySelector("#zpStabBtn");
    function refreshLabels() {
      if (sfxBtn && window.ZeissSfx) sfxBtn.textContent = window.ZeissSfx.getLabel();
      if (stabBtn && window.ZeissStabilizer) stabBtn.textContent = window.ZeissStabilizer.getLabel();
    }
    refreshLabels();

    if (sfxBtn) sfxBtn.onclick = () => { if (window.ZeissSfx) window.ZeissSfx.cycleMode(); refreshLabels(); };
    if (stabBtn) stabBtn.onclick = () => { if (window.ZeissStabilizer) window.ZeissStabilizer.cycleMode(); refreshLabels(); };
    box.querySelector("#zpIntroBtn").onclick = () => showIntro(true);
    box.querySelector("#zpTourBtn").onclick = () => startTour(true);
  }

  window.ZeissIntroTour = {
    replayIntro: () => showIntro(true),
    startTour: () => startTour(true)
  };

  document.addEventListener("DOMContentLoaded", () => {
    showIntro(false);
    setTimeout(injectProSettingsControls, 450);
  });
})();
