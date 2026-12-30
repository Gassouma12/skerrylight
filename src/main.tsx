import { createRoot } from 'react-dom/client';
import { sound } from './audio/audio.ts';
import { App } from './ui/App.tsx';
import './ui/styles.css';

sound.arm();
createRoot(document.getElementById('root')!).render(<App />);
