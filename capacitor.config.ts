import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'kg.alatooguard.app',
  appName: 'AlaToo Guard',
  webDir: 'dist',
  backgroundColor: '#0B0F14',
  android: {
    allowMixedContent: false
  }
};

export default config;
