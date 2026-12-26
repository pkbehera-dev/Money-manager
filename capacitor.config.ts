import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'in.pkbehera.moneymanager',
  appName: 'Money Manager',
  webDir: 'dist',
  backgroundColor: '#FAF8F5',
  android: {
    backgroundColor: '#FAF8F5',
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: 'LIGHT',
      backgroundColor: '#FAF8F5',
    },
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#FAF8F5',
      showSpinner: false,
    },
    Keyboard: {
      resizeOnFullScreen: true,
    },
  },
};

export default config;
