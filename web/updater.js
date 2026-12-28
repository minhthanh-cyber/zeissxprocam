(function () {
  const CURRENT_VERSION = "1.2.0";
  const CURRENT_VERSION_CODE = 13;
  const VERSION_URL = "https://raw.githubusercontent.com/minhthanh-cyber/zeissxprocam/main/version.json";
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);

  if (window.ZeissNative && "serviceWorker" in navigator) {
    navigator.serviceWorker.getRegistrations().then(function (rs) {
      rs.forEach(function (r) { r.unregister(); });
    }).catch(function () {});
    if ("caches" in window) {
      caches.keys().then(function (ks) { ks.forEach(function (k) { caches.delete(k); }); }).catch(function () {});
    }
  }

  const COPY = {
    vi: {
      title: "Đã có phiên bản mới",
      current: "Phiên bản hiện tại:",
      whatsNew: "Điểm mới trong bản này:",
      later: "Để sau",
      updateNow: "Cập nhật ngay",
      updating: "Đang cập nhật trực tiếp...",
      otaNote: "Cập nhật trực tiếp trong ứng dụng (~200KB), không tải thêm APK.",
      apkNote: "Bản nâng cấp này có cải tiến phần cứng Camera2 & 60Hz nên cần cài đè APK 1 lần.",
      upToDate: "Bạn đang dùng phiên bản mới nhất",
      otaErr: "Không thể tải gói cập nhật, vui lòng thử lại.",
      iosTitle: "Cài Zeiss Pro lên iPhone",
      iosBody: "Bấm <strong>Chia sẻ</strong> &rarr; <strong>Thêm vào Màn hình chính</strong> để chụp toàn màn hình."
    },
    en: {
      title: "New Version Available",
      current: "Current version:",
      whatsNew: "What is new:",
      later: "Later",
      updateNow: "Update Now",
      updating: "Updating in-app...",
      otaNote: "Direct in-app update (~200KB), no extra APK download.",
      apkNote: "Includes Camera2 & 60Hz native engine upgrade (one-time APK update).",
      upToDate: "You are on the latest version",
      otaErr: "Update failed, please try again.",
      iosTitle: "Install Zeiss Pro on iPhone",
      iosBody: "Tap <strong>Share</strong> &rarr; <strong>Add to Home Screen</strong> for full-screen camera."
    },
    zh: {
      title: "发现新版本",
      current: "当前版本:",
      whatsNew: "更新内容:",
      later: "稍后",
      updateNow: "立即更新",
      updating: "正在应用内直接更新...",
      otaNote: "应用内热更新 (~200KB)，无需重新下载 APK。",
      apkNote: "包含 Camera2 与 60Hz 原生引擎升级（仅需覆盖安装一次 APK）。",
      upToDate: "已是最新版本",
      otaErr: "更新失败，请重试。",
      iosTitle: "安装 Zeiss Pro 到 iPhone",
      iosBody: "点击 <strong>分享</strong> &rarr; <strong>添加到主屏幕</strong> 即可全屏拍摄。"
    }
  };

  function getLang() {
    if (window.ZeissSystem && window.ZeissSystem.getLang) return window.ZeissSystem.getLang();
    const l = String(navigator.language || "en").toLowerCase();
    if (l.indexOf("vi") === 0) return "vi";
    if (l.indexOf("zh") === 0) return "zh";
    return "en";
  }

  function isLight() {
    if (window.ZeissSystem && window.ZeissSystem.getTheme) return window.ZeissSystem.getTheme() === "light";
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
  }

  function getInstalledVersion() {
    try {
      if (window.ZeissNative && typeof window.ZeissNative.getOtaVersion === "function") {
        const ov = window.ZeissNative.getOtaVersion();
        if (ov) return ov;
      }
    } catch (e) {}
    return CURRENT_VERSION;
  }

  function isNewer(remote, local) {
    const a = String(remote || "0").split(".").map(Number);
    const b = String(local || "0").split(".").map(Number);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const x = a[i] || 0;
      const y = b[i] || 0;
      if (x > y) return true;
      if (x < y) return false;
    }
    return false;
  }

  function canDirectOta(data) {
    const minNative = Number(data.minNativeVersionCode || 0);
    const nativeOk = !data.requiresApk && (CURRENT_VERSION_CODE >= minNative);
    return Boolean(window.ZeissNative && typeof window.ZeissNative.applyOtaUpdate === "function" && data && data.otaUrl && nativeOk);
  }

  function reloadWebApp(data) {
    if (window.ZeissDeviceTrust && data && data.version) {
      window.ZeissDeviceTrust.markVersionAccepted(data.version, Number(data.versionCode || CURRENT_VERSION_CODE));
    }
    const tasks = [];
    if ("caches" in window) {
      tasks.push(caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))));
    }
    if ("serviceWorker" in navigator) {
      tasks.push(navigator.serviceWorker.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.update()))));
    }
    Promise.all(tasks).finally(function () {
      window.location.href = window.location.pathname + "?v=" + Date.now();
    });
  }

  function pickChangelog(data, lang) {
    if (data.changelogI18n && data.changelogI18n[lang]) return data.changelogI18n[lang];
    if (data.changelogI18n && data.changelogI18n.en) return data.changelogI18n.en;
    return data.changelog || [];
  }

  function showPopup(data) {
    if (document.getElementById("zeiss-update-overlay")) return;
    const lang = getLang();
    const t = COPY[lang] || COPY.en;
    const light = isLight();
    const installed = getInstalledVersion();
    const useOta = canDirectOta(data);
    const bgCard = light ? "#ffffff" : "#111216";
    const fgMain = light ? "#111216" : "#ffffff";
    const fgSub = light ? "#52525b" : "#a1a1aa";
    const boxBg = light ? "rgba(15,23,42,0.04)" : "rgba(255,255,255,0.04)";
    const border = light ? "rgba(15,23,42,0.16)" : "rgba(255,255,255,0.2)";
    const priBg = light ? "#111216" : "#ffffff";
    const priFg = light ? "#ffffff" : "#000000";

    const overlay = document.createElement("div");
    overlay.id = "zeiss-update-overlay";
    overlay.style.cssText = "position:fixed;inset:0;z-index:999999;background:rgba(0,0,0,0.68);display:flex;align-items:center;justify-content:center;padding:20px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;";

    const items = pickChangelog(data, lang).map(function (item) {
      return '<li style="margin:6px 0;color:' + fgSub + ';font-size:13px;line-height:1.45;">' + String(item).replace(/</g, "&lt;") + "</li>";
    }).join("");

    const laterBtn = data.forceUpdate ? "" : '<button id="zeiss-update-later" type="button" style="flex:1;padding:10px 14px;border-radius:4px;border:1px solid ' + border + ';background:transparent;color:' + fgMain + ';font-size:13px;font-weight:600;cursor:pointer;">' + t.later + "</button>";
    const actionBtn = (useOta || isIOS)
      ? '<button id="zeiss-update-action-btn" type="button" style="flex:1.4;padding:10px 14px;border-radius:4px;border:none;background:' + priBg + ';color:' + priFg + ';font-size:13px;font-weight:700;cursor:pointer;">' + t.updateNow + "</button>"
      : '<a id="zeiss-update-apk-link" href="' + data.apkUrl + '" target="_blank" rel="noopener noreferrer" style="flex:1.4;text-align:center;text-decoration:none;padding:10px 14px;border-radius:4px;background:' + priBg + ';color:' + priFg + ';font-size:13px;font-weight:700;">' + t.updateNow + "</a>";

    const noteText = useOta ? t.otaNote : (!isIOS && data.requiresApk ? t.apkNote : "");

    overlay.innerHTML = '<div style="width:min(92vw,360px);background:' + bgCard + ';border:1px solid ' + border + ';border-radius:6px;padding:20px;color:' + fgMain + ';">' +
      '<div style="display:inline-block;padding:3px 8px;border-radius:3px;background:#0050b3;color:#fff;font-size:11px;font-weight:700;letter-spacing:0.6px;margin-bottom:10px;">ZEISS PRO</div>' +
      '<div style="font-size:18px;font-weight:700;margin-bottom:4px;">' + t.title + "</div>" +
      '<div style="font-size:12px;color:' + fgSub + ';margin-bottom:12px;">' + t.current + " v" + installed + ' &rarr; <strong style="color:' + fgMain + ';">v' + data.version + "</strong></div>" +
      (items ? '<div style="background:' + boxBg + ';border:1px solid ' + border + ';border-radius:4px;padding:10px 14px;margin-bottom:12px;"><div style="font-size:12px;font-weight:600;color:' + fgMain + ';margin-bottom:6px;">' + t.whatsNew + '</div><ul style="margin:0;padding-left:16px;">' + items + "</ul></div>" : "") +
      (noteText ? '<div id="zeiss-ota-status" style="font-size:11px;color:' + fgSub + ';margin-bottom:12px;">' + noteText + "</div>" : '<div id="zeiss-ota-status" style="font-size:11px;color:' + fgSub + ';margin-bottom:10px;display:none;"></div>') +
      '<div style="display:flex;gap:10px;">' + laterBtn + actionBtn + "</div>" +
      "</div>";

    document.body.appendChild(overlay);
    const closeBtn = document.getElementById("zeiss-update-later");
    if (closeBtn) closeBtn.addEventListener("click", function () {
      if (window.ZeissDeviceTrust) window.ZeissDeviceTrust.markVersionAccepted(data.version, Number(data.versionCode || 0));
      overlay.remove();
    });

    const apkLink = document.getElementById("zeiss-update-apk-link");
    if (apkLink) apkLink.addEventListener("click", function () {
      if (window.ZeissDeviceTrust) window.ZeissDeviceTrust.markVersionAccepted(data.version, Number(data.versionCode || 0));
    });

    const actBtn = document.getElementById("zeiss-update-action-btn");
    if (actBtn) {
      actBtn.addEventListener("click", function () {
        if (useOta) {
          actBtn.disabled = true;
          actBtn.textContent = t.updating;
          const stEl = document.getElementById("zeiss-ota-status");
          if (stEl) { stEl.style.display = "block"; stEl.textContent = t.updating; }
          const onErr = function (ev) {
            window.removeEventListener("zeiss:otaresult", onErr);
            actBtn.disabled = false;
            actBtn.textContent = t.updateNow;
            if (stEl) stEl.textContent = t.otaErr + " (" + String(ev.detail || "") + ")";
          };
          window.addEventListener("zeiss:otaresult", onErr);
          window.ZeissNative.applyOtaUpdate(data.otaUrl + "?t=" + Date.now(), String(data.version), Number(data.versionCode || (CURRENT_VERSION_CODE + 1)));
        } else {
          reloadWebApp(data);
        }
      });
    }
  }

  function showIOSInstallHint() {
    if (!isIOS || isStandalone || localStorage.getItem("zeiss_ios_hint_done")) return;
    if (document.getElementById("zeiss-ios-hint")) return;
    const t = COPY[getLang()] || COPY.en;
    const light = isLight();
    const bgBar = light ? "rgba(255,255,255,0.95)" : "rgba(17,18,22,0.95)";
    const fgBar = light ? "#111216" : "#ffffff";
    const subBar = light ? "#3f3f46" : "#e4e4e7";
    const border = light ? "rgba(15,23,42,0.16)" : "rgba(255,255,255,0.2)";
    const closeBg = light ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.12)";

    const bar = document.createElement("div");
    bar.id = "zeiss-ios-hint";
    bar.style.cssText = "position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:999998;background:" + bgBar + ";border:1px solid " + border + ";border-radius:6px;padding:12px 14px;color:" + fgBar + ";display:flex;align-items:center;gap:10px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;";
    bar.innerHTML = '<img src="./icon-192.png" alt="" style="width:36px;height:36px;border-radius:4px;flex-shrink:0;object-fit:cover;" />' +
      '<div style="flex:1;font-size:12px;line-height:1.4;color:' + subBar + ';"><strong style="color:' + fgBar + ';display:block;margin-bottom:2px;">' + t.iosTitle + "</strong>" + t.iosBody + "</div>" +
      '<button id="zeiss-ios-hint-close" type="button" style="background:' + closeBg + ';border:none;color:' + fgBar + ';width:26px;height:26px;border-radius:4px;font-size:16px;line-height:1;cursor:pointer;">&times;</button>';
    document.body.appendChild(bar);
    const btn = document.getElementById("zeiss-ios-hint-close");
    if (btn) btn.addEventListener("click", function () {
      localStorage.setItem("zeiss_ios_hint_done", "1");
      bar.remove();
    });
  }

  function checkUpdate(manual) {
    const installed = getInstalledVersion();
    const trust = window.ZeissDeviceTrust ? window.ZeissDeviceTrust.getProfile() : {};
    // Tu dong luu nhan ban da cai cho model + IP hien tai (#6)
    if (window.ZeissDeviceTrust && (!trust.acceptedVersion || isNewer(installed, trust.acceptedVersion))) {
      window.ZeissDeviceTrust.markVersionAccepted(installed, CURRENT_VERSION_CODE);
    }

    fetch(VERSION_URL + "?t=" + Date.now(), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(function (data) {
        if (!data || !data.version) return;
        const newerThanInstalled = isNewer(data.version, installed);
        const alreadyDismissedOnDevice = !manual && !data.forceUpdate && trust.acceptedVersion === data.version && trust.modelCode;
        if (newerThanInstalled && !alreadyDismissedOnDevice) {
          showPopup(data);
        } else if (manual) {
          const t = COPY[getLang()] || COPY.en;
          alert(t.upToDate + " (v" + installed + ")");
        }
      })
      .catch(function () {});
  }

  window.ZeissUpdater = {
    check: checkUpdate,
    getVersion: getInstalledVersion,
    showIOSHint: showIOSInstallHint
  };

  window.addEventListener("load", function () {
    setTimeout(function () { checkUpdate(false); }, 1200);
    setTimeout(showIOSInstallHint, 2000);
  });
})();