import { createRoot } from 'react-dom/client';
import { App } from './App';
import { setupTelegram } from './lib/telegram';
import './styles.css';

setupTelegram();
createRoot(document.getElementById('root')!).render(<App />);
