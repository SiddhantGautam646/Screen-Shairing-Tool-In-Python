import React, { useEffect, useState } from 'react';

export default function Sharer({ roomId, mode }) {
  const [incomingRequest, setIncomingRequest] = useState(null);
  const [bridgeReady, setBridgeReady] = useState(false);     // extension content.js
  const [helperCoreReady, setHelperCoreReady] = useState(false); // adl-helper.js loaded

  useEffect(() => {
    // EXT bridge readiness
    const onMsg = (ev) => {
      const d = ev.data || {};
      if (d.type === 'ADL_PONG' || d.type === 'ADL_EXTENSION_BRIDGE_READY') {
        if (!bridgeReady) {
          console.log('[ADL] extension bridge detected');
          setBridgeReady(true);
        }
      }
    };
    window.addEventListener('message', onMsg);

    // Ping loop to wake bridge
    let tries = 0;
    const t = setInterval(() => {
      if (bridgeReady) return;
      tries += 1;
      console.log('[ADL] ping helper', tries);
      window.postMessage({ type: 'ADL_PING' }, '*');
      if (tries > 40) clearInterval(t);
    }, 250);

    return () => {
      window.removeEventListener('message', onMsg);
      clearInterval(t);
    };
  }, [bridgeReady]);

  useEffect(() => {
    // HELPER core readiness
    if (window.__ADL_HELPER_CORE) setHelperCoreReady(true);
    const onCore = () => {
      console.log('[ADL] helper core loaded');
      setHelperCoreReady(true);
    };
    window.addEventListener('adl:helper-core-ready', onCore);
    return () => window.removeEventListener('adl:helper-core-ready', onCore);
  }, []);

  useEffect(() => {
    const ws = new WebSocket('ws://localhost:8888');
    ws.onopen = () => ws.send(JSON.stringify({ type: 'join', room: roomId }));
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'request-share') setIncomingRequest(msg.payload);
    };
    return () => ws.close();
  }, [roomId]);

  const acceptAndShare = async () => {
    if (!bridgeReady || !helperCoreReady) {
      alert('Helper not loaded yet. Wait a second and try again.');
      return;
    }
    console.log('[ADL] posting ADL_START to helper');
    window.postMessage({ type: 'ADL_START', roomId, mode }, '*');
  };

  const readyBoth = bridgeReady && helperCoreReady;

  return (
    <div>
      <div><strong>Sharer (accept & share)</strong></div>

      {!readyBoth && (
        <div className="note">
          Waiting for helper… {bridgeReady ? '(bridge OK)' : '(bridge not ready)'} {helperCoreReady ? '(core OK)' : '(core not ready)'}
        </div>
      )}

      <div style={{ marginTop: 8 }}>
        {incomingRequest ? (
          <div>
            <div>Incoming request — Mode: <strong>{incomingRequest.mode}</strong></div>
            <div className="controls" style={{ marginTop: 8 }}>
              <button className="button" disabled={!readyBoth} onClick={acceptAndShare}>
                {readyBoth ? 'Accept & Start Share' : 'Preparing…'}
              </button>
            </div>
          </div>
        ) : (
          <div>No incoming requests yet. Waiting...</div>
        )}
      </div>

      <div id="app-root" style={{ marginTop: 14, padding: 8, border: '1px solid #ddd', background: '#fff' }}>
        <div><strong>Your React App UI (Sharer)</strong></div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button onClick={() => alert('Button A clicked!')}>Button A</button>
          <button onClick={() => alert('Button B clicked!')}>Button B</button>
        </div>
        <div style={{ marginTop: 8 }}>
          <textarea placeholder="Type here..." rows={4} style={{ width: '100%' }} />
        </div>
      </div>
    </div>
  );
}
