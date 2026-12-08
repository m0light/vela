import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Mobile shell configuration. The renderer is the same Vite build the desktop
 * app ships; Capacitor only supplies the WebView, the native bridge
 * (`VelaNative`) and the platform storage.
 *
 * Capacitor serves packaged assets from `https://localhost`, so the hash
 * router and the app's relative asset URLs work unchanged. The Android
 * WebView's own navigation policy is hardened in `MainActivity`.
 */
const config: CapacitorConfig = {
  appId: 'app.vela.mobile',
  appName: 'CeeMax',
  webDir: 'dist',
  backgroundColor: '#0d0e10',
  android: {
    // Provider streams are HTTPS. Leaving cleartext off keeps a misconfigured
    // resolver from silently downgrading a playback URL.
    allowMixedContent: false,
    backgroundColor: '#0d0e10',
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    // Vela's own `VelaNative.http` carries provider headers and stays out of
    // the generic Capacitor HTTP plugin, whose cookie and origin handling we
    // do not want in the media path.
    CapacitorHttp: {
      enabled: false,
    },
  },
};

export default config;
