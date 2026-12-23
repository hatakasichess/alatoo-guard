import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { installErrorReporting } from './services/errorReporting';
import { installDailyPing } from './services/dailyPing';
import { installTheme } from './utils/theme';
import './index.css';

installErrorReporting();
installTheme();
installDailyPing();

if (!Capacitor.isNativePlatform()) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
