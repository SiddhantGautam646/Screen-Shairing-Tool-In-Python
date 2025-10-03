// Service worker: return tabCapture streamId for the sender tab (no chooser).
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === "ADL_GET_STREAM_ID") {
    const tabId = sender?.tab?.id;
    if (!tabId) {
      console.warn("[ADL BG] no sender tab");
      sendResponse({ ok: false, error: "no-sender-tab" });
      return;
    }
    chrome.tabCapture.getMediaStreamId({ consumerTabId: tabId }, (streamId) => {
      const err = chrome.runtime.lastError;
      if (err) {
        const m = err.message || "";
        console.error("[ADL BG] tabCapture error:", m);
        // Map the common Chrome message to a friendly code
        if (m.includes("not been invoked")) {
          sendResponse({ ok: false, errorCode: "need_invoke", error: m });
        } else {
          sendResponse({ ok: false, error: m });
        }
      } else if (!streamId) {
        console.error("[ADL BG] empty streamId!");
        sendResponse({ ok: false, error: "empty-stream-id" });
      } else {
        console.log("[ADL BG] got streamId:", streamId);
        sendResponse({ ok: true, streamId });
      }
    });
    return true; // async
  }
});
