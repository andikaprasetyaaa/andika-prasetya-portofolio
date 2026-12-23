import { createRoot } from 'react-dom/client';
import { Story } from './Story';
import './story.css';

createRoot(document.getElementById('story')!).render(<Story />);
