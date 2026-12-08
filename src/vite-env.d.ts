/// <reference types="vite/client" />

// Electron's esbuild build inlines these with a text loader; the declaration
// also lets root typechecking follow test imports into electron/migrations.ts.
declare module '*.sql' {
  const content: string;
  export default content;
}

interface ImportMetaEnv {
  /** v4 read access token, compiled in from `.env` (see `.env.example`). */
  readonly VELA_TMDB_READ_TOKEN?: string | undefined;
  /** v3 API key, used when no read token is available. */
  readonly VELA_TMDB_API_KEY?: string | undefined;
  /** Set by the mobile test build so `#/dev/providers` is reachable on-device. */
  readonly VITE_DEV_ROUTES?: string | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Result envelope for the Electron preload bridge. Errors are data, not throws. */
type VelaInvokeResult =
  | { ok: true; value: unknown }
  | { ok: false; error: { code: string; message: string; retryAfter?: number } };

interface VelaBridge {
  platform: 'electron';
  invoke(command: string, args?: unknown): Promise<VelaInvokeResult>;
  on(channel: string, listener: (payload: unknown) => void): () => void;
}

interface Window {
  /** Present only when the renderer runs inside Electron. */
  vela?: VelaBridge;
  /**
   * Set on mobile only. Android asks it to close the top overlay before it
   * navigates WebView history; true means the press was handled.
   */
  __velaHandleBack?: () => boolean;
  /** Injected by Capacitor inside the Android/iOS WebView. */
  Capacitor?: {
    isNativePlatform?(): boolean;
    getPlatform?(): string;
    platform?: string;
  };
}
