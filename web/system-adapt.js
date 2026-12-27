(function () {
  const THEME_KEY = "zeiss_theme_pref";
  const LANG_KEY = "zeiss_lang_pref";
  const mqLight = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

  function detectLang() {
    var saved = localStorage.getItem(LANG_KEY);
    if (saved && saved !== "auto") return saved;
    var list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || "en"];
    for (var i = 0; i < list.length; i++) {
      var code = String(list[i] || "").toLowerCase();
      if (code.indexOf("vi") === 0) return "vi";
      if (code.indexOf("zh") === 0) return "zh";
      if (code.indexOf("en") === 0) return "en";
    }
    return "en";
  }

  function detectTheme() {
    var saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
    return (mqLight && mqLight.matches) ? "light" : "dark";
  }

  function injectAdaptiveCSS() {
    if (document.getElementById("zeiss-adaptive-style")) return;
    var st = document.createElement("style");
    st.id = "zeiss-adaptive-style";
    st.textContent = [
      ":root{--zeiss-bg:#000000;--zeiss-surface:#111216;--zeiss-surface-2:rgba(255,255,255,0.06);--zeiss-text:#ffffff;--zeiss-muted:#a1a1aa;--zeiss-border:rgba(255,255,255,0.16);--zeiss-btn-bg:#ffffff;--zeiss-btn-text:#000000;}",
      "html[data-theme=\"light\"]{color-scheme:light;--zeiss-bg:#f4f5f8;--zeiss-surface:#ffffff;--zeiss-surface-2:rgba(15,23,42,0.05);--zeiss-text:#111216;--zeiss-muted:#52525b;--zeiss-border:rgba(15,23,42,0.14);--zeiss-btn-bg:#111216;--zeiss-btn-text:#ffffff;}",
      "html[data-theme=\"dark\"]{color-scheme:dark;}",
      "html[data-theme=\"light\"] body{background-color:#f4f5f8;}",
      "html[data-theme=\"light\"] video,html[data-theme=\"light\"] canvas{background:#000000;}",
      "html[data-theme=\"light\"] .modal,html[data-theme=\"light\"] [role=\"dialog\"],html[data-theme=\"light\"] .settings-modal,html[data-theme=\"light\"] .menu-panel,html[data-theme=\"light\"] .sheet,html[data-theme=\"light\"] .drawer{background:rgba(255,255,255,0.94) !important;color:#111216 !important;border-color:rgba(15,23,42,0.14) !important;}",
      "html[data-theme=\"light\"] .modal *,html[data-theme=\"light\"] [role=\"dialog\"] *,html[data-theme=\"light\"] .settings-modal *,html[data-theme=\"light\"] .menu-panel *{border-color:rgba(15,23,42,0.12);}"
    ].join("");
    document.head.appendChild(st);
  }

  function applyTheme(theme) {
    injectAdaptiveCSS();
    document.documentElement.setAttribute("data-theme", theme);
    var meta = document.querySelector("meta[name=\"theme-color\"]");
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    meta.content = theme === "light" ? "#f4f5f8" : "#000000";
    var iosBar = document.querySelector("meta[name=\"apple-mobile-web-app-status-bar-style\"]");
    if (iosBar) iosBar.content = theme === "light" ? "default" : "black-translucent";
    window.dispatchEvent(new CustomEvent("zeiss:themechange", { detail: { theme: theme } }));
  }

  var DICT = [
    ["\u1ea2nh", "Photo", "\u7167\u7247"],
    ["Ch\u00e2n dung", "Portrait", "\u4eba\u50cf"],
    ["Chuy\u00ean nghi\u1ec7p", "Pro", "\u4e13\u4e1a"],
    ["AI 4 M\u00f9a", "4-Season AI", "AI \u56db\u5b63"],
    ["Quay phim", "Video", "\u89c6\u9891"],
    ["Ban \u0111\u00eam", "Night", "\u591c\u666f"],
    ["To\u00e0n c\u1ea3nh", "Panorama", "\u5168\u666f"],
    ["C\u00e0i \u0111\u1eb7t", "Settings", "\u8bbe\u7f6e"],
    ["Ch\u1ed1ng rung", "Stabilization", "\u9632\u6296"],
    ["L\u1ea5y n\u00e9t", "Focus", "\u5bf9\u7126"],
    ["V\u00f9ng l\u1ea5y n\u00e9t", "Focus Area", "\u5bf9\u7126\u533a\u57df"],
    ["\u0110o s\u00e1ng", "Metering", "\u6d4b\u5149"],
    ["C\u00e2n b\u1eb1ng tr\u1eafng", "White Balance", "\u767d\u5e73\u8861"],
    ["\u0110\u1ecbnh d\u1ea1ng", "Format", "\u683c\u5f0f"],
    ["L\u01b0\u1edbi b\u1ed1 c\u1ee5c", "Grid", "\u6784\u56fe\u7f51\u683c"],
    ["C\u00e2n b\u1eb1ng \u0111i\u1ec7n t\u1eed", "Level", "\u6c34\u5e73\u4eea"],
    ["T\u1ec9 l\u1ec7 khung h\u00ecnh", "Aspect Ratio", "\u753b\u9762\u6bd4\u4f8b"],
    ["\u00c2m thanh ch\u1ee5p", "Shutter Sound", "\u5feb\u95e8\u58f0"],
    ["T\u1ef1 \u0111\u1ed9ng", "Auto", "\u81ea\u52a8"],
    ["B\u1eadt", "On", "\u5f00"],
    ["T\u1eaft", "Off", "\u5173"],
    ["\u0110\u00f3ng", "Close", "\u5173\u95ed"],
    ["L\u01b0u", "Save", "\u4fdd\u5b58"],
    ["H\u1ee7y", "Cancel", "\u53d6\u6d88"],
    ["Th\u01b0 vi\u1ec7n", "Gallery", "\u76f8\u518c"],
    ["H\u1eb9n gi\u1edd", "Timer", "\u5b9a\u65f6"],
    ["M\u00f9a Xu\u00e2n", "Spring", "\u6625\u5b63"],
    ["M\u00f9a H\u1ea1", "Summer", "\u590f\u5b63"],
    ["M\u00f9a Thu", "Autumn", "\u79cb\u5b63"],
    ["M\u00f9a \u0110\u00f4ng", "Winter", "\u51ac\u5b63"],
    ["Ti\u00eau c\u1ef1", "Focal Length", "\u7126\u8ddd"],
    ["Kh\u1ea9u \u0111\u1ed9", "Aperture", "\u5149\u5708"],
    ["Ph\u01a1i s\u00e1ng", "Exposure", "\u66dd\u5149"],
    ["B\u1ed9 l\u1ecdc", "Filters", "\u6ee4\u955c"],
    ["B\u1ea3n g\u1ed1c", "Original", "\u539f\u56fe"]
  ];

  var LANG_IDX = { vi: 0, en: 1, zh: 2 };
  var MAP = {};
  DICT.forEach(function (row) {
    row.forEach(function (txt) {
      MAP[txt.toLowerCase()] = row;
    });
  });

  function translateString(raw, lang) {
    if (!raw) return raw;
    var trimmed = raw.trim();
    if (!trimmed) return raw;
    var row = MAP[trimmed.toLowerCase()];
    if (!row) return raw;
    var target = row[LANG_IDX[lang] !== undefined ? LANG_IDX[lang] : 1];
    if (!target || target === trimmed) return raw;
    return raw.replace(trimmed, target);
  }

  var translating = false;
  function translateTree(root, lang) {
    if (!root || translating) return;
    translating = true;
    try {
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = walker.nextNode())) {
        var p = node.parentNode;
        if (!p || p.nodeName === "SCRIPT" || p.nodeName === "STYLE") continue;
        var next = translateString(node.nodeValue, lang);
        if (next !== node.nodeValue) node.nodeValue = next;
      }
      if (root.querySelectorAll) {
        var els = root.querySelectorAll("[title],[aria-label],[placeholder]");
        for (var i = 0; i < els.length; i++) {
          ["title", "aria-label", "placeholder"].forEach(function (attr) {
            var val = els[i].getAttribute(attr);
            var nVal = translateString(val, lang);
            if (val && nVal !== val) els[i].setAttribute(attr, nVal);
          });
        }
      }
    } finally {
      translating = false;
    }
  }

  function applyLang(lang) {
    document.documentElement.lang = lang;
    document.documentElement.setAttribute("data-lang", lang);
    if (document.body) translateTree(document.body, lang);
    window.dispatchEvent(new CustomEvent("zeiss:langchange", { detail: { lang: lang } }));
  }

  var currentTheme = detectTheme();
  var currentLang = detectLang();
  applyTheme(currentTheme);

  if (mqLight) {
    var onSchemeChange = function () {
      var pref = localStorage.getItem(THEME_KEY);
      if (!pref || pref === "auto") {
        currentTheme = detectTheme();
        applyTheme(currentTheme);
      }
    };
    if (mqLight.addEventListener) mqLight.addEventListener("change", onSchemeChange);
    else if (mqLight.addListener) mqLight.addListener(onSchemeChange);
  }

  window.addEventListener("languagechange", function () {
    var pref = localStorage.getItem(LANG_KEY);
    if (!pref || pref === "auto") {
      currentLang = detectLang();
      applyLang(currentLang);
    }
  });

  function boot() {
    applyTheme(detectTheme());
    applyLang(detectLang());
    if (window.MutationObserver && document.body) {
      var mo = new MutationObserver(function (muts) {
        if (translating) return;
        var lang = detectLang();
        for (var i = 0; i < muts.length; i++) {
          var added = muts[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            if (added[j].nodeType === 1) translateTree(added[j], lang);
          }
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.ZeissSystem = {
    getTheme: function () { return detectTheme(); },
    getLang: function () { return detectLang(); },
    setTheme: function (mode) {
      if (mode === "auto") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, mode);
      applyTheme(detectTheme());
    },
    setLang: function (code) {
      if (code === "auto") localStorage.removeItem(LANG_KEY);
      else localStorage.setItem(LANG_KEY, code);
      applyLang(detectLang());
    }
  };
})();
