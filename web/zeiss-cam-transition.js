/* ZEISS PRO v1.3.7 ? Seamless Blur-Freeze Camera Switch & Zero Video Loader (#1) */
(function () {
  const TRANSPARENT_POSTER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  let txSeq = 0;
  let activeWrap = null;
  let safetyTimer = null;

  function hardenVideoElement(video) {
    if (!video) return;
    if (video.getAttribute("poster") !== TRANSPARENT_POSTER) {
      video.setAttribute("poster", TRANSPARENT_POSTER);
    }
    video.controls = false;
    video.muted = true;
    video.playsInline = true;
    try { video.disablePictureInPicture = true; } catch (e) {}
    video.setAttribute("controlsList", "nodownload nofullscreen noremoteplayback");
  }

  function clearOverlayNow() {
    clearTimeout(safetyTimer);
    safetyTimer = null;
    if (activeWrap) {
      try { activeWrap.remove(); } catch (e) {}
      activeWrap = null;
    }
    document.querySelectorAll(".zeiss-cam-tx-wrap").forEach((el) => {
      try { el.remove(); } catch (e) {}
    });
  }

  function captureFreezeOverlay(video) {
    if (!video || !video.parentElement) return null;
    const slot = video.parentElement;
    if (getComputedStyle(slot).position === "static") {
      slot.style.position = "relative";
    }
    if (activeWrap && activeWrap.parentElement === slot) {
      activeWrap.classList.remove("fade-out");
      return activeWrap;
    }

    clearOverlayNow();
    const wrap = document.createElement("div");
    wrap.className = "zeiss-cam-tx-wrap";

    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      try {
        const maxW = 640;
        const scale = Math.min(1, maxW / video.videoWidth);
        const cv = document.createElement("canvas");
        cv.width = Math.max(2, Math.round(video.videoWidth * scale));
        cv.height = Math.max(2, Math.round(video.videoHeight * scale));
        const ctx = cv.getContext("2d");
        if (ctx) {
          ctx.drawImage(video, 0, 0, cv.width, cv.height);
          cv.className = "zeiss-cam-tx-canvas";
          cv.style.position = video.style.position || "";
          cv.style.top = video.style.top || "";
          cv.style.left = video.style.left || "";
          cv.style.width = video.style.width || "100%";
          cv.style.height = video.style.height || "100%";
          cv.style.transform = video.style.transform || "";
          cv.style.filter = video.style.filter || "";
          wrap.appendChild(cv);
        }
      } catch (e) {}
    }

    slot.appendChild(wrap);
    activeWrap = wrap;
    requestAnimationFrame(() => {
      if (activeWrap === wrap) wrap.classList.add("blurring");
    });
    return wrap;
  }

  function waitFirstPaintedFrame(video, onReady) {
    let done = false;
    function fire() {
      if (done) return;
      done = true;
      clearTimeout(maxWait);
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("playing", onLoaded);
      onReady();
    }
    function afterDecoded() {
      if (typeof video.requestVideoFrameCallback === "function") {
        try {
          video.requestVideoFrameCallback(() => requestAnimationFrame(fire));
          return;
        } catch (e) {}
      }
      requestAnimationFrame(() => requestAnimationFrame(fire));
    }
    function onLoaded() {
      if (video.readyState >= 2 && video.videoWidth > 0) afterDecoded();
    }
    const maxWait = setTimeout(fire, 1400);
    if (video.readyState >= 2 && video.videoWidth > 0 && !video.paused) {
      afterDecoded();
    } else {
      video.addEventListener("loadeddata", onLoaded);
      video.addEventListener("playing", onLoaded);
    }
  }

  function begin(video) {
    hardenVideoElement(video);
    txSeq++;
    const token = txSeq;
    captureFreezeOverlay(video);
    if (video) video.classList.add("zeiss-cam-switching");

    clearTimeout(safetyTimer);
    safetyTimer = setTimeout(() => {
      if (token !== txSeq) return;
      if (video) video.classList.remove("zeiss-cam-switching");
      clearOverlayNow();
    }, 2400);
    return token;
  }

  function finish(video, token) {
    if (token !== txSeq) return;
    if (!video) { clearOverlayNow(); return; }
    hardenVideoElement(video);

    waitFirstPaintedFrame(video, () => {
      if (token !== txSeq) return;
      if (typeof window.__zeissReapplyZoom === "function") {
        try { window.__zeissReapplyZoom(); } catch (e) {}
      }
      video.classList.remove("zeiss-cam-switching");
      const wrap = activeWrap;
      clearTimeout(safetyTimer);
      safetyTimer = null;
      if (wrap) {
        requestAnimationFrame(() => {
          wrap.classList.add("fade-out");
          setTimeout(() => {
            if (activeWrap === wrap) activeWrap = null;
            try { wrap.remove(); } catch (e) {}
          }, 240);
        });
      }
    });
  }

  window.ZeissCamTransition = { begin, finish, hardenVideoElement };
  document.addEventListener("DOMContentLoaded", () => {
    hardenVideoElement(document.getElementById("camVideo"));
  });
})();
