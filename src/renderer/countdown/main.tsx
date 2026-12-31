import { createRoot } from 'react-dom/client';
import { Overlay } from './Overlay';
import '../shared/fonts.css';
import './overlay.css';

createRoot(document.getElementById('root')!).render(<Overlay />);
