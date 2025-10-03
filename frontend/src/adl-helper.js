// src/adl-helper.js
(function () {
    const CORE = {
        ws: null,
        pc: null,
        dc: null,
        roomId: null,
        mode: "read",
        stream: null,
        started: false,
    };

    function once(eventName, predicate, timeoutMs = 8000) {
        return new Promise((resolve, reject) => {
            const to = setTimeout(() => {
                window.removeEventListener("message", onMsg);
                reject(new Error("timeout:" + eventName));
            }, timeoutMs);
            function onMsg(ev) {
                try {
                    if (predicate(ev)) {
                        clearTimeout(to);
                        window.removeEventListener("message", onMsg);
                        resolve(ev.data);
                    }
                } catch (e) { }
            }
            window.addEventListener("message", onMsg);
        });
    }

    async function getStreamId() {
        try { window.postMessage({ type: "ADL_PING" }, "*"); } catch { }
        window.postMessage({ type: "ADL_GET_STREAM_ID" }, "*");
        const data = await once(
            "ADL_STREAM_ID",
            (ev) => ev?.data?.type === "ADL_STREAM_ID" || ev?.data?.type === "ADL_STREAM_ID_ERROR"
        );
        if (data.type === "ADL_STREAM_ID_ERROR") {
            throw new Error(data.errorCode || data.error || "stream-id-error");
        }
        return data.streamId;
    }

    async function captureTab() {
        const streamId = await getStreamId();
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
                mandatory: {
                    chromeMediaSource: "tab",
                    chromeMediaSourceId: streamId,
                },
            },
        });
        return stream;
    }

    function wsSend(obj) {
        try { CORE.ws?.send(JSON.stringify(obj)); } catch { }
    }

    function isTextEditable(el) {
        if (!el) return false;
        const tag = (el.tagName || "").toLowerCase();
        if (tag === "textarea") return true;
        if (tag === "input") {
            const t = (el.type || "").toLowerCase();
            return !["button", "checkbox", "radio", "submit", "reset", "color", "file", "image", "range"].includes(t);
        }
        if (el.isContentEditable) return true;
        return false;
    }

    function focusIfPossible(el) {
        try { el?.focus({ preventScroll: true }); } catch { }
    }

    // viewport-aware mapping (zoom/devtools/HiDPR safe)
    function toClientXY(nx, ny) {
        const vv = window.visualViewport;
        const vw = (vv && vv.width) || window.innerWidth;
        const vh = (vv && vv.height) || window.innerHeight; // ✅ FIX
        const x = Math.round(nx * vw);
        const y = Math.round(ny * vh);
        return { x, y };
    }

    function getClickable(el) {
        if (!el) return null;
        const sel = "button, a, [role='button'], input[type='button'], input[type='submit'], [onclick]";
        if (typeof el.closest === "function") {
            return el.closest(sel) || el;
        }
        // very old nodes or text nodes
        return el.nodeType === 1 ? el : el.parentElement || el;
    }

    // --- realistic pointer/mouse sequence with small delay between down/up ---
    function dispatchMouseSequence(el, x, y) {
        if (!el) return;
        const base = {
            bubbles: true,
            cancelable: true,
            composed: true,
            clientX: x,
            clientY: y,
            view: window,
            button: 0,      // left
            buttons: 1,     // pressed during down
            pointerId: 1,
            pointerType: 'mouse',
        };

        const overEvents = [
            ["pointerover", base],
            ["mouseover", base],
            ["pointerenter", { ...base, bubbles: false }], // non-bubbling
            ["mouseenter", { ...base, bubbles: false }],
            ["mousemove", base],
        ];

        for (const [type, opts] of overEvents) {
            const Ctor = type.startsWith("pointer") ? PointerEvent : MouseEvent;
            el.dispatchEvent(new Ctor(type, opts));
        }

        const downEvents = [
            ["pointerdown", base],
            ["mousedown", base],
        ];
        for (const [type, opts] of downEvents) {
            const Ctor = type.startsWith("pointer") ? PointerEvent : MouseEvent;
            el.dispatchEvent(new Ctor(type, opts));
        }

        // next frame: pointer up + click
        const up = { ...base, buttons: 0 };
        requestAnimationFrame(() => {
            const upEvents = [
                ["pointerup", up],
                ["mouseup", up],
                ["click", { ...up, detail: 1 }],
            ];
            for (const [type, opts] of upEvents) {
                const Ctor = type.startsWith("pointer") ? PointerEvent : MouseEvent;
                el.dispatchEvent(new Ctor(type, opts));
            }
        });
    }

    function setValueLikeUser(el, text) {
        if (!el) return;
        if (el.isContentEditable) {
            const sel = window.getSelection();
            if (sel && sel.rangeCount) {
                const r = sel.getRangeAt(0);
                r.deleteContents();
                r.insertNode(document.createTextNode(text));
                r.collapse(false);
            } else {
                el.appendChild(document.createTextNode(text));
            }
            el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
            return;
        }
        if (typeof el.value === "string") {
            const start = el.selectionStart ?? el.value.length;
            const end = el.selectionEnd ?? el.value.length;
            const before = el.value.slice(0, start);
            const after = el.value.slice(end);
            el.value = before + text + after;
            const caret = start + text.length;
            try { el.setSelectionRange(caret, caret); } catch { }
            el.dispatchEvent(new Event("input", { bubbles: true }));
        }
    }

    function handleBackspaceOn(el) {
        if (!el) return;
        if (el.isContentEditable) {
            document.execCommand("delete");
            el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
            return;
        }
        if (typeof el.value === "string") {
            const start = el.selectionStart ?? el.value.length;
            const end = el.selectionEnd ?? el.value.length;
            if (start !== end) {
                const before = el.value.slice(0, start);
                const after = el.value.slice(end);
                el.value = before + after;
                try { el.setSelectionRange(start, start); } catch { }
            } else if (start > 0) {
                const before = el.value.slice(0, start - 1);
                const after = el.value.slice(start);
                el.value = before + after;
                const caret = start - 1;
                try { el.setSelectionRange(caret, caret); } catch { }
            }
            el.dispatchEvent(new Event("input", { bubbles: true }));
        }
    }

    function handleEnterOn(el) {
        if (!el) return;
        if (el.isContentEditable) {
            document.execCommand("insertLineBreak");
            el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertLineBreak" }));
            return;
        }
        if (typeof el.value === "string") {
            setValueLikeUser(el, "\n");
        }
    }

    function onControlMessage(ev) {
        try {
            const msg = JSON.parse(ev.data);
            if (msg.type === "click") {
                const { x, y } = toClientXY(msg.x, msg.y);
                // find top element and prefer clickable ancestor
                const top = document.elementFromPoint(x, y) || document.body;
                const el = getClickable(top);
                focusIfPossible(el);
                dispatchMouseSequence(el, x, y);
            } else if (msg.type === "key") {
                const active = document.activeElement || document.body;
                if (!isTextEditable(active)) {
                    const candidate = document.querySelector("textarea, input:not([type=button]):not([type=checkbox]):not([type=radio]), [contenteditable=''], [contenteditable='true']");
                    if (candidate) { focusIfPossible(candidate); }
                }
                const target = document.activeElement || active;

                if (msg.key === "Backspace") { handleBackspaceOn(target); return; }
                if (msg.key === "Enter") { handleEnterOn(target); return; }
                if (msg.key === "Tab") { setValueLikeUser(target, "\t"); return; }
                if (msg.key === " ") { setValueLikeUser(target, " "); return; }
                if (typeof msg.key === "string" && msg.key.length === 1) {
                    setValueLikeUser(target, msg.key);
                    return;
                }
                const base = { key: msg.key, code: msg.code, ctrlKey: !!msg.ctrl, altKey: !!msg.alt, shiftKey: !!msg.shift, bubbles: true, cancelable: true };
                target.dispatchEvent(new KeyboardEvent("keydown", base));
                target.dispatchEvent(new KeyboardEvent("keypress", base));
                target.dispatchEvent(new KeyboardEvent("keyup", base));
            }
        } catch (e) {
            console.warn("[ADL CORE] control msg parse error", e);
        }
    }

    async function startShare(roomId, mode) {
        if (CORE.started) return;
        CORE.started = true;
        CORE.roomId = roomId;
        CORE.mode = mode;

        // NOTE: aapke project me yahi URL use ho raha hai
        CORE.ws = new WebSocket("ws://localhost:8888");
        await new Promise(res => CORE.ws.addEventListener("open", res));
        wsSend({ type: "join", room: roomId });

        CORE.pc = new RTCPeerConnection();
        CORE.pc.onicecandidate = (e) => {
            if (e.candidate) wsSend({ type: "ice", room: roomId, payload: e.candidate });
        };

        CORE.dc = CORE.pc.createDataChannel("remote-control");
        if (mode === "write") {
            CORE.dc.onmessage = onControlMessage;
        }

        CORE.stream = await captureTab();
        CORE.stream.getTracks().forEach(t => CORE.pc.addTrack(t, CORE.stream));

        const offer = await CORE.pc.createOffer({ offerToReceiveVideo: false, offerToReceiveAudio: false });
        await CORE.pc.setLocalDescription(offer);
        wsSend({ type: "offer", room: roomId, payload: CORE.pc.localDescription });

        CORE.ws.onmessage = async (ev) => {
            const msg = JSON.parse(ev.data);
            if (msg.type === "answer") {
                try { await CORE.pc.setRemoteDescription(msg.payload); } catch (e) { console.warn(e); }
            } else if (msg.type === "ice") {
                try { await CORE.pc.addIceCandidate(msg.payload); } catch (e) { console.warn(e); }
            }
        };

        console.log("[ADL CORE] Share started: room", roomId, "mode", mode);
    }

    // Expose + listen for start command
    window.__ADL_HELPER_CORE = { startShare };

    window.addEventListener("message", (ev) => {
        const d = ev?.data || {};
        if (d.type === "ADL_START" && d.roomId) {
            startShare(d.roomId, d.mode || "read").catch((e) => {
                console.error("[ADL CORE] start error:", e);
                alert("Share start failed: " + e?.message);
            });
        }
    });

    setTimeout(() => {
        window.dispatchEvent(new Event("adl:helper-core-ready"));
    }, 0);
})();
