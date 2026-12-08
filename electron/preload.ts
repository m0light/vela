import { contextBridge, ipcRenderer } from 'electron';

/**
 * The only surface the renderer sees. No Node, no `ipcRenderer`, no channel
 * names: one call, one validated command string.
 */
export interface VelaBridge {
  platform: 'electron';
  invoke(command: string, args?: unknown): Promise<VelaInvokeResult>;
  on(channel: string, listener: (payload: unknown) => void): () => void;
}

export type VelaInvokeResult =
  | { ok: true; value: unknown }
  | { ok: false; error: { code: string; message: string; retryAfter?: number } };

const bridge: VelaBridge = {
  platform: 'electron',
  invoke: (command, args) => ipcRenderer.invoke('vela:invoke', command, args),
  on: (channel, listener) => {
    const wrapped = (_event: unknown, payload: unknown): void => listener(payload);
    ipcRenderer.on(channel, wrapped);
    return () => {
      ipcRenderer.removeListener(channel, wrapped);
    };
  },
};

contextBridge.exposeInMainWorld('vela', bridge);
