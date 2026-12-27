(function () {
  const CURRENT_VERSION = "1.0.4";
  const CURRENT_VERSION_CODE = 5;
  const VERSION_URL = "https://raw.githubusercontent.com/minhthanh-cyber/zeissxprocam/main/version.json";
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);

  // Go Service Worker cu ben trong Android APK de giao dien moi luon hien thi ngay
  if (window.ZeissNative && "serviceWorker" in navigator) {
    navigator.serviceWorker.getRegistrations().then(function (rs) {
      rs.forEach(function (r) { r.unregister(); });
    }).catch(function () {});
    if ("caches" in window) {
      caches.keys().then(function (ks) { ks.forEach(function (k) { caches.delete(k); }); }).catch(function () {});
    }
  }

  var COPY = {
    vi: {
      title: "\u0110\u00e3 c\u00f3 phi\u00ean b\u1ea3n m\u1edbi",
      current: "Phi\u00ean b\u1ea3n hi\u1ec7n t\u1ea1i:",
      whatsNew: "\u0110i\u1ec3m m\u1edbi trong b\u1ea3n n\u00e0y:",
      later: "\u0110\u1ec3 sau",
      updateNow: "C\u1eadp nh\u1eadt ngay",
      updating: "\u0110ang c\u1eadp nh\u1eadt tr\u1ef1c ti\u1ebfp...",
      otaNote: "C\u1eadp nh\u1eadt tr\u1ef1c ti\u1ebfp trong \u1ee9ng d\u1ee5ng (~200KB), kh\u00f4ng t\u1ea3i th\u00eam APK.",
      upToDate: "B\u1ea1n \u0111ang d\u00f9ng phi\u00ean b\u1ea3n m\u1edbi nh\u1ea5t",
      otaErr: "Kh\u00f4ng th\u1ec3 t\u1ea3i g\u00f3i c\u1eadp nh\u1eadt, vui l\u00f2ng th\u1eed l\u1ea1i.",
      iosTitle: "C\u00e0i Zeiss Pro l\u00ean iPhone",
      iosBody: "B\u1ea5m <strong>Chia s\u1ebb</strong> &rarr; <strong>Th\u00eam v\u00e0o M\u00e0n h\u00ecnh ch\u00ednh</strong> \u0111\u1ec3 ch\u1ee5p to\u00e0n m\u00e0n h\u00ecnh."
    },
    en: {
      title: "New Version Available",
      current: "Current version:",
      whatsNew: "What is new:",
      later: "Later",
      updateNow: "Update Now",
      updating: "Updating in-app...",
      otaNote: "Direct in-app update (~200KB), no extra APK download.",
      upToDate: "You are on the latest version",
      otaErr: "Update failed, please try again.",
      iosTitle: "Install Zeiss Pro on iPhone",
      iosBody: "Tap <strong>Share</strong> &rarr; <strong>Add to Home Screen</strong> for full-screen camera."
    },
    zh: {
      title: "\u53d1\u73b0\u65b0\u7248\u672c",
      current: "\u5f53\u524d\u7248\u672c:",
      whatsNew: "\u66f4\u65b0\u5185\u5bb9:",
      later: "\u7a0d\u540e",
      updateNow: "\u7acb\u5373\u66f4\u65b0",
      updating: "\u6b63\u5728\u5e94\u7528\u5185\u76f4\u63a5\u66f4\u65b0...",
      otaNote: "\u5e94\u7528\u5185\u70ed\u66f4\u65b0 (~200KB)\uff0c\u65e0\u9700\u91cd\u65b0\u4e0b\u8f7d APK\u3002",
      upToDate: "\u5df2\u662f\u6700\u65b0\u7248\u672c",
      otaErr: "\u66f4\u65b0\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5\u3002",
      iosTitle: "\u5b89\u88c5 Zeiss Pro \u5230 iPhone",
      iosBody: "\u70b9\u51fb <strong>\u5206\u4eab</strong> &rarr; <strong>\u6dfb\u52a0\u5230\u4e3b\u5c4f\u5e55</strong> \u5373\u53ef\u5168\u5c4f\u62cd\u6444\u3002"
    }
  };

  function getLang() {
    if (window.ZeissSystem && window.ZeissSystem.getLang) return window.ZeissSystem.getLang();
    var l = String(navigator.language || "en").toLowerCase();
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
        var ov = window.ZeissNative.getOtaVersion();
        if (ov) return ov;
      }
    } catch (e) {}
    return CURRENT_VERSION;
  }

  function canDirectOta(data) {
    return Boolean(window.ZeissNative && typeof window.ZeissNative.applyOtaUpdate === "function" && data && data.otaUrl && !data.requiresApk);
  }

  function isNewer(remote, local) {
    var a = String(remote || "0").split(".").map(Number);
    var b = String(local || "0").split(".").map(Number);
    for (var i = 0; i < Math.max(a.length, b.length); i++) {
      var x = a[i] || 0;
      var y = b[i] || 0;
      if (x > y) return true;
      if (x < y) return false;
    }
    return false;
  }

  function reloadWebApp() {
    var tasks = [];
    if ("caches" in window) {
      tasks.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
    }
    if ("serviceWorker" in navigator) {
      tasks.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.update(); })); }));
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
    var lang = getLang();
    var t = COPY[lang] || COPY.en;
    var light = isLight();
    var installed = getInstalledVersion();
    var useOta = canDirectOta(data);
    var bgCard = light ? "#ffffff" : "#111216";
    var fgMain = light ? "#111216" : "#ffffff";
    var fgSub = light ? "#52525b" : "#a1a1aa";
    var boxBg = light ? "rgba(15,23,42,0.04)" : "rgba(255,255,255,0.04)";
    var border = light ? "rgba(15,23,42,0.14)" : "rgba(255,255,255,0.16)";
    var priBg = light ? "#111216" : "#ffffff";
    var priFg = light ? "#ffffff" : "#000000";

    var overlay = document.createElement("div");
    overlay.id = "zeiss-update-overlay";
    overlay.style.cssText = "position:fixed;inset:0;z-index:999999;background:rgba(0,0,0,0.62);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;";

    var list = pickChangelog(data, lang);
    var items = list.map(function (item) {
      return "<li style=\"margin:6px 0;color:" + fgSub + ";font-size:13px;line-height:1.45;\">" + String(item).replace(/</g, "&lt;") + "</li>";
    }).join("");

    var laterBtn = data.forceUpdate ? "" : "<button id=\"zeiss-update-later\" type=\"button\" style=\"flex:1;padding:11px 14px;border-radius:10px;border:1px solid " + border + ";background:transparent;color:" + fgMain + ";font-size:13px;font-weight:600;cursor:pointer;\">" + t.later + "</button>";
    var actionBtn = (useOta || isIOS)
      ? "<button id=\"zeiss-update-action-btn\" type=\"button\" style=\"flex:1.4;padding:11px 14px;border-radius:10px;border:none;background:" + priBg + ";color:" + priFg + ";font-size:13px;font-weight:700;cursor:pointer;\">" + t.updateNow + "</button>"
      : "<a href=\"" + data.apkUrl + "\" target=\"_blank\" rel=\"noopener noreferrer\" style=\"flex:1.4;text-align:center;text-decoration:none;padding:11px 14px;border-radius:10px;background:" + priBg + ";color:" + priFg + ";font-size:13px;font-weight:700;\">" + t.updateNow + "</a>";

    overlay.innerHTML = "<div style=\"width:min(92vw,360px);background:" + bgCard + ";border:1px solid " + border + ";border-radius:18px;padding:20px;color:" + fgMain + ";box-shadow:0 24px 60px rgba(0,0,0,0.45);\">" +
      "<div style=\"display:inline-block;padding:3px 9px;border-radius:6px;background:#0050b3;color:#fff;font-size:11px;font-weight:700;letter-spacing:0.6px;margin-bottom:10px;\">ZEISS PRO</div>" +
      "<div style=\"font-size:18px;font-weight:700;margin-bottom:4px;\">" + t.title + "</div>" +
      "<div style=\"font-size:12px;color:" + fgSub + ";margin-bottom:12px;\">" + t.current + " v" + installed + " &rarr; <strong style=\"color:" + fgMain + ";\">v" + data.version + "</strong></div>" +
      (items ? "<div style=\"background:" + boxBg + ";border:1px solid " + border + ";border-radius:12px;padding:10px 14px;margin-bottom:12px;\"><div style=\"font-size:12px;font-weight:600;color:" + fgMain + ";margin-bottom:6px;\">" + t.whatsNew + "</div><ul style=\"margin:0;padding-left:16px;\">" + items + "</ul></div>" : "") +
      (useOta ? "<div id=\"zeiss-ota-status\" style=\"font-size:11px;color:" + fgSub + ";margin-bottom:12px;\">" + t.otaNote + "</div>" : "<div id=\"zeiss-ota-status\" style=\"font-size:11px;color:" + fgSub + ";margin-bottom:10px;display:none;\"></div>") +
      "<div style=\"display:flex;gap:10px;\">" + laterBtn + actionBtn + "</div>" +
      "</div>";

    document.body.appendChild(overlay);
    var closeBtn = document.getElementById("zeiss-update-later");
    if (closeBtn) closeBtn.addEventListener("click", function () { overlay.remove(); });

    var actBtn = document.getElementById("zeiss-update-action-btn");
    if (actBtn) {
      actBtn.addEventListener("click", function () {
        if (useOta) {
          actBtn.disabled = true;
          actBtn.textContent = t.updating;
          var stEl = document.getElementById("zeiss-ota-status");
          if (stEl) { stEl.style.display = "block"; stEl.textContent = t.updating; }
          var onErr = function (ev) {
            window.removeEventListener("zeiss:otaresult", onErr);
            actBtn.disabled = false;
            actBtn.textContent = t.updateNow;
            if (stEl) stEl.textContent = t.otaErr + " (" + String(ev.detail || "") + ")";
          };
          window.addEventListener("zeiss:otaresult", onErr);
          window.ZeissNative.applyOtaUpdate(data.otaUrl + "?t=" + Date.now(), String(data.version), Number(data.versionCode || (CURRENT_VERSION_CODE + 1)));
        } else {
          reloadWebApp();
        }
      });
    }
  }

  function showIOSInstallHint() {
    if (!isIOS || isStandalone || sessionStorage.getItem("zeiss_ios_hint_closed")) return;
    if (document.getElementById("zeiss-ios-hint")) return;
    var t = COPY[getLang()] || COPY.en;
    var light = isLight();
    var bgBar = light ? "rgba(255,255,255,0.94)" : "rgba(17,18,22,0.92)";
    var fgBar = light ? "#111216" : "#ffffff";
    var subBar = light ? "#3f3f46" : "#e4e4e7";
    var border = light ? "rgba(15,23,42,0.14)" : "rgba(255,255,255,0.18)";
    var closeBg = light ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.12)";

    var bar = document.createElement("div");
    bar.id = "zeiss-ios-hint";
    bar.style.cssText = "position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:999998;background:" + bgBar + ";backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid " + border + ";border-radius:14px;padding:12px 14px;color:" + fgBar + ";display:flex;align-items:center;gap:10px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,0.28);";
    bar.innerHTML = "<img src=\"./icon-192.png\" alt=\"\" style=\"width:36px;height:36px;border-radius:8px;flex-shrink:0;object-fit:cover;\" />" +
      "<div style=\"flex:1;font-size:12px;line-height:1.4;color:" + subBar + ";\"><strong style=\"color:" + fgBar + ";display:block;margin-bottom:2px;\">" + t.iosTitle + "</strong>" + t.iosBody + "</div>" +
      "<button id=\"zeiss-ios-hint-close\" type=\"button\" style=\"background:" + closeBg + ";border:none;color:" + fgBar + ";width:26px;height:26px;border-radius:50%;font-size:16px;line-height:1;cursor:pointer;\">&times;</button>";
    document.body.appendChild(bar);
    var btn = document.getElementById("zeiss-ios-hint-close");
    if (btn) btn.addEventListener("click", function () {
      sessionStorage.setItem("zeiss_ios_hint_closed", "1");
      bar.remove();
    });
  }

  function checkUpdate(manual) {
    var installed = getInstalledVersion();
    fetch(VERSION_URL + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (data && data.version && isNewer(data.version, installed)) {
          showPopup(data);
        } else if (manual) {
          var t = COPY[getLang()] || COPY.en;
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
