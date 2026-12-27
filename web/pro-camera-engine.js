(function () {
  const WM_KEY = "zeiss_watermark_enabled";
  if (localStorage.getItem(WM_KEY) === null) localStorage.setItem(WM_KEY, "false");

  // 1. CSS khoa khung hinh va xoay rieng icon muot ma
  function injectProStyle() {
    if (document.getElementById("zeiss-pro-engine-style")) return;
    var st = document.createElement("style");
    st.id = "zeiss-pro-engine-style";
    st.textContent = [
      ":root{--zeiss-icon-rot:0deg;}",
      "[data-rotate-icon]{transition:transform 0.28s cubic-bezier(0.22,1,0.36,1);transform:rotate(var(--zeiss-icon-rot,0deg));will-change:transform;}"
    ].join("");
    document.head.appendChild(st);
  }
  injectProStyle();

  // 2. Xoay rieng icon theo goc cam bien dien thoai (giu nguyen bo cuc khung hinh)
  var currentAngle = 0;
  function setIconAngle(deg) {
    if (deg === currentAngle) return;
    currentAngle = deg;
    document.documentElement.style.setProperty("--zeiss-icon-rot", deg + "deg");
    document.documentElement.setAttribute("data-device-angle", String(deg));
    window.dispatchEvent(new CustomEvent("zeiss:iconrotate", { detail: { angle: deg } }));
  }

  function handleOrientation(e) {
    if (typeof e.gamma !== "number" || typeof e.beta !== "number") return;
    var g = e.gamma;
    var b = e.beta;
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

  // 3. Doc model may & tuong thich cam bien de chong vo/nhoe anh
  function getDeviceProfile() {
    var nativeInfo = {};
    try {
      if (window.ZeissNative && typeof window.ZeissNative.getDeviceInfo === "function") {
        nativeInfo = JSON.parse(window.ZeissNative.getDeviceInfo() || "{}");
      }
    } catch (e) {}
    var ua = navigator.userAgent || "";
    var label = ((nativeInfo.manufacturer || "") + " " + (nativeInfo.model || "")).trim();
    if (!label) {
      if (/iPhone|iPad/i.test(ua)) label = "Apple iPhone";
      else if (/Sony|XQ-|SO-/i.test(ua)) label = "Sony Xperia";
      else if (/vivo|V2\d{3}/i.test(ua)) label = "Vivo ZEISS";
      else if (/Xiaomi|Redmi|POCO|2\d{3}/i.test(ua)) label = "Xiaomi";
      else if (/SM-|Samsung/i.test(ua)) label = "Samsung Galaxy";
      else label = "Android Camera";
    }
    var mem = Number(navigator.deviceMemory || 6);
    var isFlagship = /Xperia|XQ-|Ultra|Pro|iPhone|vivo|S2[3-7]|Pixel/i.test(label + " " + ua) || mem >= 8;
    var isLowRam = mem <= 4;
    return {
      label: label,
      manufacturer: nativeInfo.manufacturer || "",
      model: nativeInfo.model || "",
      ramGB: mem,
      isFlagship: isFlagship,
      idealWidth: isFlagship ? 4032 : (isLowRam ? 1920 : 2560),
      idealHeight: isFlagship ? 3024 : (isLowRam ? 1440 : 1920),
      jpegQuality: isLowRam ? 0.94 : 0.97,
      maxSafeDigitalCrop: isFlagship ? 6.0 : (isLowRam ? 3.5 : 4.5)
    };
  }

  var deviceProfile = getDeviceProfile();

  function getOptimalConstraints(facingMode) {
    return {
      audio: false,
      video: {
        facingMode: { ideal: facingMode || "environment" },
        width: { ideal: deviceProfile.idealWidth },
        height: { ideal: deviceProfile.idealHeight },
        frameRate: { ideal: 30, max: 60 }
      }
    };
  }

  function inspectTrack(track) {
    var caps = (track && typeof track.getCapabilities === "function") ? track.getCapabilities() : {};
    var settings = (track && typeof track.getSettings === "function") ? track.getSettings() : {};
    var hwMin = (caps.zoom && typeof caps.zoom.min === "number") ? caps.zoom.min : 1.0;
    var hwMax = (caps.zoom && typeof caps.zoom.max === "number") ? caps.zoom.max : 1.0;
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

  function applySmartZoom(track, requestedZoom) {
    var info = inspectTrack(track);
    var z = Math.max(0.6, Number(requestedZoom || 1.0));
    var hwZoom = z;
    var cropFactor = 1.0;
    if (info.supportsHardwareZoom) {
      hwZoom = Math.min(Math.max(z, info.hwZoomMin), info.hwZoomMax);
      cropFactor = z > info.hwZoomMax ? (z / info.hwZoomMax) : 1.0;
      try {
        track.applyConstraints({ advanced: [{ zoom: hwZoom }] }).catch(function () {});
      } catch (e) {}
    } else {
      hwZoom = 1.0;
      cropFactor = z > 1.0 ? z : 1.0;
    }
    return { requestedZoom: z, hardwareZoom: hwZoom, digitalCropFactor: cropFactor, sensorInfo: info };
  }

  // 4. Luu anh truc tiep vao Thu vien may (Android Native MediaStore + fallback Web/iOS)
  function saveImage(canvasOrDataUrl, customName) {
    var now = new Date();
    var pad = function (n) { return String(n).padStart(2, "0"); };
    var stamp = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + "_" + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
    var fileName = customName || ("ZEISS_PRO_" + stamp + ".jpg");
    var dataUrl = (typeof canvasOrDataUrl === "string")
      ? canvasOrDataUrl
      : canvasOrDataUrl.toDataURL("image/jpeg", deviceProfile.jpegQuality);

    if (window.ZeissNative && typeof window.ZeissNative.saveToGallery === "function") {
      var res = window.ZeissNative.saveToGallery(dataUrl, fileName);
      return { ok: String(res).indexOf("OK:") === 0, mode: "android-gallery", fileName: fileName, raw: res };
    }
    try {
      var a = document.createElement("a");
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

  // 5. Quan ly Watermark (mac dinh TAT, nguoi dung tu bat/tat)
  var WatermarkAPI = {
    isEnabled: function () { return localStorage.getItem(WM_KEY) === "true"; },
    setEnabled: function (val) {
      var next = Boolean(val);
      localStorage.setItem(WM_KEY, next ? "true" : "false");
      window.dispatchEvent(new CustomEvent("zeiss:watermarkchange", { detail: { enabled: next } }));
      return next;
    },
    toggle: function () { return WatermarkAPI.setEnabled(!WatermarkAPI.isEnabled()); }
  };

  // 6. Bang tieu cu chuan cho che do Anh (Photo)
  window.ZEISS_PHOTO_ZOOMS = [
    { id: "0.6x", label: "0.6x", stops: [{ zoom: 0.6, mm: 14 }] },
    { id: "1x",   label: "1x",   stops: [{ zoom: 1.0, mm: 24 }, { zoom: 1.17, mm: 28 }, { zoom: 1.46, mm: 35 }] },
    { id: "2.9x", label: "2.9x", stops: [{ zoom: 2.9, mm: 70 }, { zoom: 3.54, mm: 85 }] },
    { id: "4.4x", label: "4.4x", stops: [{ zoom: 4.4, mm: 105 }, { zoom: 5.0, mm: 120 }, { zoom: 5.63, mm: 135 }] }
  ];

  window.ZeissOrientation = { getAngle: function () { return currentAngle; }, setAngle: setIconAngle };
  window.ZeissSensorProfile = {
    profile: deviceProfile,
    getOptimalConstraints: getOptimalConstraints,
    inspectTrack: inspectTrack,
    applySmartZoom: applySmartZoom
  };
  window.ZeissGallery = { saveImage: saveImage };
  window.ZeissWatermark = WatermarkAPI;
})();
