import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fulgorchain.fulgorchat',
  appName: 'FulgorChat',
  webDir: 'dist-capacitor',
  // The bundled web app is the static SPA build (`npm run build:capacitor`).
  // No server.url: the app runs from local assets, offline-capable.
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: '#060C18',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0C1118',
    },
  },
};

export default config;
