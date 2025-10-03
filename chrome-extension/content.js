(function () {
  console.log("[ADL EXT] content bridge injected on", location.href);

  // Announce readiness repeatedly for late listeners (~6s)
  let ticks = 0;
  const readyTimer = setInterval(() => {
    try { window.postMessage({ type: "ADL_EXTENSION_BRIDGE_READY" }, "*"); } catch { }
    if (++ticks >= 12) clearInterval(readyTimer);
  }, 500);

  function sendMessageSafe(payload, onOk, onErr) {
    try {
      if (!chrome?.runtime?.id) {
        onErr?.(new Error("runtime-id-missing"));
        return;
      }
      chrome.runtime.sendMessage(payload, (resp) => {
        const err = chrome.runtime.lastError;
        if (err) onErr?.(new Error(err.message || "runtime-error"));
        else onOk?.(resp);
      });
    } catch (e) {
      onErr?.(e);
    }
  }

  window.addEventListener("message", (ev) => {
    const data = ev?.data || {};
    if (data.type === "ADL_PING") {
      try { window.postMessage({ type: "ADL_PONG" }, "*"); } catch { }
      return;
    }

    if (data.type === "ADL_GET_STREAM_ID") {
      sendMessageSafe(
        { type: "ADL_GET_STREAM_ID" },
        (resp) => {
          if (!resp || !resp.ok || !resp.streamId) {
            window.postMessage(
              { type: "ADL_STREAM_ID_ERROR", error: resp?.error || "no-stream-id", errorCode: resp?.errorCode },
              "*"
            );
          } else {
            window.postMessage({ type: "ADL_STREAM_ID", streamId: resp.streamId }, "*");
          }
        },
        (err) => {
          window.postMessage(
            { type: "ADL_STREAM_ID_ERROR", error: "context-invalidated: " + (err?.message || err) },
            "*"
          );
        }
      );
    }
  });

  window.addEventListener("pagehide", () => clearInterval(readyTimer));
  window.addEventListener("beforeunload", () => clearInterval(readyTimer));
})();
