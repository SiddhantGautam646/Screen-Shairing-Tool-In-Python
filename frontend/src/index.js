import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import './adl-helper'; // ⬅️ NEW: helper core load

createRoot(document.getElementById('root')).render(<App />);

// (optional) ping, as before
window.dispatchEvent(new Event('adl:helper-ready'));
