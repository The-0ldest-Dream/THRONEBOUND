import { createRoot } from 'react-dom/client';
import '../shared/fonts.css';
import '../ui/theme';
import '../ui/ui.css';
import './app.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
