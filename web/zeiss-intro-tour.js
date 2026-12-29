/* ZEISS PRO v1.3.2 ? Safe Brand Intro & Quick Guide Modal (#6) */
(function () {
  const INTRO_SEEN_KEY = "zeiss_intro_seen_v1";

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
      setTimeout(() => ov.remove(), 340);
    }

    const skipBtn = ov.querySelector("#zeissIntroSkip");
    if (skipBtn) skipBtn.addEventListener("click", finish);
    setTimeout(finish, isFirst ? 1500 : 420);
  }

  function showGuideModal() {
    if (document.getElementById("zeissGuideModal")) return;
    const m = document.createElement("div");
    m.id = "zeissGuideModal";
    m.innerHTML =
      '<div class="zeiss-guide-card">' +
      '<h4>H\u01B0\u1EDBng d\u1EABn nhanh ZEISS Pro</h4>' +
      '<ul class="zeiss-guide-list">' +
      '<li><b>3 c\u1EE5m \u1ED1ng k\u00EDnh:</b> 0.6x (14mm g\u00F3c r\u1ED9ng), 1x (24mm b\u1EA5m l\u1EB7p \u0111\u1EC3 xoay v\u00F2ng 28mm &amp; 35mm tr\u00EAn camera ch\u00EDnh), Tele 2.9x (70mm) v\u00E0 3.7x (85mm).</li>' +
      '<li><b>Ch\u1EBF \u0111\u1ED9 AUTO / P / S / M &amp; Cinema Pro:</b> T\u00F9y ch\u1EC9nh tr\u1EF1c ti\u1EBFp ISO, t\u1ED1c \u0111\u1ED9 m\u00E0n tr\u1EADp SS, b\u00F9 s\u00E1ng EV, WB v\u00E0 l\u1EA5y n\u00E9t tay MF.</li>' +
      '<li><b>Ch\u1ED1ng rung &amp; \u00C2m ch\u1EE5p Sony Alpha:</b> Ch\u1ECDn m\u1EE9c ch\u1ED1ng rung (T\u1EAFt / OIS / OIS+EIS / Cinema Active) v\u00E0 ti\u1EBFng m\u00E0n tr\u1EADp c\u01A1 trong MENU.</li>' +
      '<li><b>Popup Th\u01B0 vi\u1EC7n \u1EA3nh:</b> Sau khi ch\u1EE5p/quay, ch\u1EA1m v\u00E0o popup g\u00F3c m\u00E0n h\u00ECnh \u0111\u1EC3 m\u1EDF th\u1EB3ng trong Th\u01B0 vi\u1EC7n m\u00E1y.</li>' +
      '</ul>' +
      '<div style="display:flex;justify-content:flex-end;">' +
      '<button type="button" class="zeiss-tour-btn primary" id="zeissGuideClose">\u0110\u00E3 hi\u1EC3u</button>' +
      '</div></div>';
    m.addEventListener("click", (ev) => {
      if (ev.target === m) m.remove();
    });
    m.querySelector("#zeissGuideClose").onclick = () => m.remove();
    document.body.appendChild(m);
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
    box.querySelector("#zpTourBtn").onclick = () => showGuideModal();
  }

  window.ZeissIntroTour = {
    replayIntro: () => showIntro(true),
    startTour: () => showGuideModal()
  };

  document.addEventListener("DOMContentLoaded", () => {
    showIntro(false);
    setTimeout(injectProSettingsControls, 450);
  });
})();
