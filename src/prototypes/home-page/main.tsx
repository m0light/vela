import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/index.css';
import { setActiveLanguage } from '@/lib/i18n';
import { PrototypePicker } from './PrototypePicker';
import './prototype.css';
import './picker.css';

setActiveLanguage('en');

const container = document.getElementById('root');
if (!container) throw new Error('Root element missing');

createRoot(container).render(
  <StrictMode>
    <PrototypePicker />
  </StrictMode>,
);
