(function () {
  const CURRENT_VERSION = "1.0.0";
  const VERSION_URL = "https://raw.githubusercontent.com/minhthanh-cyber/zeissxprocam/main/version.json";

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

  function showPopup(data) {
    if (document.getElementById("zeiss-update-overlay")) return;
    var overlay = document.createElement("div");
    overlay.id = "zeiss-update-overlay";
    overlay.style.cssText = "position:fixed;inset:0;z-index:999999;background:rgba(0,0,0,0.78);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;";

    var items = (data.changelog || []).map(function (t) {
      return "<li style=\"margin:6px 0;color:#d4d4d8;font-size:13px;line-height:1.45;\">" + String(t).replace(/</g, "&lt;") + "</li>";
    }).join("");

    var laterBtn = data.forceUpdate ? "" : "<button id=\"zeiss-update-later\" type=\"button\" style=\"flex:1;padding:11px 14px;border-radius:10px;border:1px solid rgba(255,255,255,0.22);background:transparent;color:#e4e4e7;font-size:13px;font-weight:600;cursor:pointer;\">\u0110\u1ec3 sau</button>";

    overlay.innerHTML = "<div style=\"width:min(92vw,360px);background:#111216;border:1px solid rgba(255,255,255,0.16);border-radius:18px;padding:20px;color:#fff;box-shadow:0 24px 60px rgba(0,0,0,0.65);\">" +
      "<div style=\"display:inline-block;padding:3px 9px;border-radius:6px;background:#0050b3;color:#fff;font-size:11px;font-weight:700;letter-spacing:0.6px;margin-bottom:10px;\">ZEISSxPROCAM</div>" +
      "<div style=\"font-size:18px;font-weight:700;margin-bottom:4px;\">\u0110\u00e3 c\u00f3 phi\u00ean b\u1ea3n m\u1edbi</div>" +
      "<div style=\"font-size:12px;color:#a1a1aa;margin-bottom:14px;\">Phi\u00ean b\u1ea3n hi\u1ec7n t\u1ea1i: v" + CURRENT_VERSION + " &rarr; <strong style=\"color:#fff;\">v" + data.version + "</strong></div>" +
      (items ? "<div style=\"background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:10px 14px;margin-bottom:16px;\"><div style=\"font-size:12px;font-weight:600;color:#fff;margin-bottom:6px;\">\u0110i\u1ec3m m\u1edbi trong b\u1ea3n n\u00e0y:</div><ul style=\"margin:0;padding-left:16px;\">" + items + "</ul></div>" : "") +
      "<div style=\"display:flex;gap:10px;\">" + laterBtn + "<a href=\"" + data.apkUrl + "\" target=\"_blank\" rel=\"noopener noreferrer\" style=\"flex:1.4;text-align:center;text-decoration:none;padding:11px 14px;border-radius:10px;background:#ffffff;color:#000000;font-size:13px;font-weight:700;\">C\u1eadp nh\u1eadt ngay</a></div>" +
      "</div>";

    document.body.appendChild(overlay);
    var closeBtn = document.getElementById("zeiss-update-later");
    if (closeBtn) closeBtn.addEventListener("click", function () { overlay.remove(); });
  }

  function checkUpdate() {
    fetch(VERSION_URL + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (data && data.version && data.apkUrl && isNewer(data.version, CURRENT_VERSION)) {
          showPopup(data);
        }
      })
      .catch(function () {});
  }

  window.ZeissUpdater = {
    check: checkUpdate,
    preview: function () {
      showPopup({ version: "9.9.9", apkUrl: "https://github.com/minhthanh-cyber/zeissxprocam/releases/latest/download/ZeissxProCam.apk", changelog: ["Th\u1eed nghi\u1ec7m giao di\u1ec7n Popup c\u1eadp nh\u1eadt"] });
    }
  };

  window.addEventListener("load", function () {
    setTimeout(checkUpdate, 1200);
  });
})();
