import React, { useEffect, useRef, useState } from 'react';

export default function Viewer({ roomId, mode }) {
  const wsRef = useRef(null);
  const pcRef = useRef(null);
  const dcRef = useRef(null);
  const videoRef = useRef(null);
  const overlayRef = useRef(null);

  const [status, setStatus] = useState('idle');
  const [keysOn, setKeysOn] = useState(false);
  const [loading, setLoading] = useState(true);

  // ---- helpers ----
  const sendDC = (obj) => {
    try {
      if (dcRef.current?.readyState === 'open') {
        dcRef.current.send(JSON.stringify(obj));
      }
    } catch { }
  };
  const sendClick = (nx, ny) => sendDC({ type: 'click', x: nx, y: ny });

  const onKeyDown = (e) => {
    if (!keysOn || mode !== 'write') return;
    if (e.key === 'Escape') { setKeysOn(false); return; }
    e.preventDefault();
    e.stopPropagation();
    sendDC({
      type: 'key',
      key: e.key,
      code: e.code,
      ctrl: e.ctrlKey,
      alt: e.altKey,
      shift: e.shiftKey,
    });
  };

  // ---- signaling (WebSocket) ----
  useEffect(() => {
    const ws = new WebSocket('ws://localhost:8888');
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'join', room: roomId }));
    };

    ws.onmessage = async (ev) => {
      const { type, payload } = JSON.parse(ev.data);

      if (type === 'offer') {
        setStatus('connecting');

        // Close any previous PC/DC cleanly before making a new one
        try { dcRef.current?.close(); } catch { }
        try { pcRef.current?.close(); } catch { }

        const pc = new RTCPeerConnection();
        pcRef.current = pc;

        pc.onicecandidate = (e) => {
          if (e.candidate) {
            ws.send(JSON.stringify({ type: 'ice', room: roomId, payload: e.candidate }));
          }
        };

        pc.ontrack = (e) => {
          const [stream] = e.streams;
          if (videoRef.current && videoRef.current.srcObject !== stream) {
            videoRef.current.srcObject = stream;
            videoRef.current.onloadeddata = () => setLoading(false);
            videoRef.current.autoplay = true;
            videoRef.current.playsInline = true;
            videoRef.current.muted = true;
          }
        };

        pc.ondatachannel = (e) => {
          dcRef.current = e.channel;
          dcRef.current.onopen = () => setStatus('connected');
          dcRef.current.onclose = () => setStatus((s) => (s === 'connected' ? 'disconnected' : s));
        };

        await pc.setRemoteDescription(payload);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        ws.send(JSON.stringify({ type: 'answer', room: roomId, payload: pc.localDescription }));
      } else if (type === 'ice') {
        try {
          await pcRef.current?.addIceCandidate(payload);
        } catch { }
      }
    };

    return () => {
      // cleanup on unmount
      try { ws.close(); } catch { }
      try { dcRef.current?.close(); } catch { }
      try { pcRef.current?.close(); } catch { }
      try {
        if (videoRef.current?.srcObject) {
          videoRef.current.srcObject.getTracks().forEach((t) => t.stop());
          videoRef.current.srcObject = null;
        }
      } catch { }
    };
  }, [roomId]);

  // --- normalized click inside actual displayed video rect (object-fit: contain) ---
  const getNormalizedFromEvent = (e) => {
    const video = videoRef.current;
    if (!video) return null;

    const r = video.getBoundingClientRect();
    const vw = video.videoWidth || 1;
    const vh = video.videoHeight || 1;

    // size of the video content inside the element (contain)
    const scale = Math.min(r.width / vw, r.height / vh);
    const dispW = vw * scale;
    const dispH = vh * scale;

    const offsetX = r.left + (r.width - dispW) / 2;
    const offsetY = r.top + (r.height - dispH) / 2;

    // if clicked in the letterbox area, ignore
    if (
      e.clientX < offsetX || e.clientX > offsetX + dispW ||
      e.clientY < offsetY || e.clientY > offsetY + dispH
    ) {
      return null;
    }

    const nx = (e.clientX - offsetX) / dispW;
    const ny = (e.clientY - offsetY) / dispH;
    return {
      nx: Math.min(1, Math.max(0, nx)),
      ny: Math.min(1, Math.max(0, ny)),
    };
  };

  // ---- UI actions ----
  const sendRequest = () => {
    // keep ws alive to allow multiple requests in one session
    wsRef.current?.send(JSON.stringify({ type: 'request-share', room: roomId, payload: { mode } }));
    setStatus('requested');
  };

  // NEW: stop screen share (close PC/DC, stop tracks, reset UI)
  const stopSharing = () => {
    try {
      // (optional) inform sharer
      try {
        wsRef.current?.send(JSON.stringify({ type: 'stop-view', room: roomId }));
      } catch { }

      // close datachannel
      try { dcRef.current?.close(); } catch { }
      dcRef.current = null;

      // close peer connection
      try { pcRef.current?.close(); } catch { }
      pcRef.current = null;

      // stop and clear remote media
      if (videoRef.current && videoRef.current.srcObject) {
        try {
          const tracks = videoRef.current.srcObject.getTracks();
          tracks.forEach((t) => t.stop());
        } catch { }
        videoRef.current.srcObject = null;
      }

      // reset UI state
      setStatus('idle');
      setLoading(true);
      setKeysOn(false);

      console.log('[Viewer] Screen sharing stopped.');
    } catch (err) {
      console.error('Error stopping share:', err);
    }
  };

  const handleMouseDown = (e) => {
    if (mode !== 'write') return;
    if (!dcRef.current || dcRef.current.readyState !== 'open') return;
    const p = getNormalizedFromEvent(e);
    if (!p) return; // clicked on black bars; ignore
    sendClick(p.nx, p.ny);
    overlayRef.current?.focus({ preventScroll: true });
    setKeysOn(true);
  };

  return (
    <div>
      <div>
        <strong>Viewer</strong> — status: <span>{status}</span>
        {mode === 'write' && (
          <span className="badge" style={{ marginLeft: 8 }}>
            Keyboard → {keysOn ? 'REMOTE (ESC to stop)' : 'click video to start'}
          </span>
        )}
      </div>

      <div
        style={{
          position: 'relative',
          width: 920,
          height: 518,
          background: '#000',
          borderRadius: 6,
          overflow: 'hidden',
          marginTop: 8,
        }}
      >
        <video
          className="video"
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
        />
        {/* Transparent overlay to capture pointer/keys without hiding the video */}
        <div
          ref={overlayRef}
          className="overlay"
          tabIndex={0}
          role="application"
          onKeyDown={onKeyDown}
          onMouseDown={handleMouseDown}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'transparent',
            pointerEvents: 'auto',
            outline: 'none',
          }}
          aria-label="Remote control capture layer"
        />
        {loading && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div className="spinner" />
          </div>
        )}
      </div>

      <div className="controls" style={{ marginTop: 8 }}>
        <button className="button" onClick={sendRequest}>Send Share Request</button>
        <button className="button" onClick={stopSharing}>Stop Screen Share</button>
      </div>
    </div>
  );
}
