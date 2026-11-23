import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { startEngine } from './engine.js';
import './styles.css';
import { useStore } from './store.js';
import * as ops from './ops.js';
import { handleFiles } from './ui/files.js';

// ganchos de depuração/automação: abra com ?debug
if (new URLSearchParams(location.search).has('debug')) window.__pf = { useStore, ops, handleFiles };

startEngine();
createRoot(document.getElementById('root')).render(<App />);
