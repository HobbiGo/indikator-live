// Legacy browser-side provider streaming is intentionally disabled.
// Provider credentials must never be embedded in client-side JavaScript.
(function () {
  if (typeof window === "undefined") return;
  window.__STREAM_STARTED = true;
  window.__STREAM_STATUS = {
    status: "disabled",
    reason: "Legacy direct-browser provider streaming has been removed."
  };
})();