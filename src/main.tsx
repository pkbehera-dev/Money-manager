import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { runTopBackHandler } from './utils/backStack';
import { applyAccent, applyTheme, getSavedAccent, getSavedTheme } from './utils/theme';
import './index.css';
import App from './App';

const initialTheme = getSavedTheme();
applyTheme(initialTheme);
applyAccent(getSavedAccent());

if (Capacitor.isNativePlatform()) {
  const initialBg =
    initialTheme === 'amoled' ? '#000000' : initialTheme === 'dark' ? '#0F0E0D' : '#FAF8F5';
  StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
  StatusBar.setStyle({ style: initialTheme === 'light' ? Style.Light : Style.Dark }).catch(() => {});
  StatusBar.setBackgroundColor({ color: initialBg }).catch(() => {});
  CapApp.addListener('backButton', ({ canGoBack }) => {
    if (runTopBackHandler()) return;
    if (canGoBack) {
      window.history.back();
    } else {
      void CapApp.minimizeApp();
    }
  }).catch(() => {});
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
