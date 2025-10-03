import React, { useState } from 'react';
import Viewer from './Viewer';
import Sharer from './Sharer';
import { v4 as uuidv4 } from 'uuid';

export default function Home() {
  const [role, setRole] = useState(null);
  const [room, setRoom] = useState('');
  const [mode, setMode] = useState('read');
  const [started, setStarted] = useState(false);

  const createRoom = () => setRoom(uuidv4().slice(0, 8));
  const join = () => {
    if (!room) { alert('Enter room id or create one'); return; }
    setStarted(true);
  };

  if (!started) {
    return (
      <div>
        <div className='bg-success text-center p-3 mb-4 text-white fw-bold mb-3'>
          <h4>Screen Share Tool</h4>
        </div>
        <div className='px-5'>
          <div style={{ marginBottom: 8 }}>
            <button className="button" onClick={createRoom}>Create Room</button>
          </div>
          <div style={{ marginBottom: 8 }}>
            Room ID: <input value={room} onChange={e => setRoom(e.target.value)} placeholder="room id" />
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <label><input type="radio" checked={mode === 'read'} onChange={() => setMode('read')} /> Read</label>
            <label><input type="radio" checked={mode === 'write'} onChange={() => setMode('write')} /> Write</label>
          </div>

          <div className="controls">
            <button className="button" onClick={() => { setRole('viewer'); join(); }}>I am Viewer (Request Share)</button>
            <button className="button" onClick={() => { setRole('sharer'); join(); }}>I am Sharer (Accept Share)</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className='bg-success text-center p-3 text-white fw-bold mb-3'>
        <h4>Screen Share Tool</h4>
      </div>
      <div className='mb-2'>Room: <strong>{room}</strong> | Mode: <strong>{mode}</strong></div>
      {role === 'viewer' ? <Viewer roomId={room} mode={mode} /> : <Sharer roomId={room} mode={mode} />}
    </div>
  );
}
