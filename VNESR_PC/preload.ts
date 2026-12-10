import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('vnesrBridge', {
  storage: {
    save: (gameId: string, key: string, val: string) => ipcRenderer.invoke('vnesr:storage-save', gameId, key, val),
    load: (gameId: string, key: string) => ipcRenderer.invoke('vnesr:storage-load', gameId, key),
    remove: (gameId: string, key: string) => ipcRenderer.invoke('vnesr:storage-remove', gameId, key),
    keys: (gameId: string) => ipcRenderer.invoke('vnesr:storage-keys', gameId),
    clear: (gameId: string) => ipcRenderer.invoke('vnesr:storage-clear', gameId),
  },
  workbench: {
    selectProject: () => ipcRenderer.invoke('vnesr:select-project'),
    getTree: () => ipcRenderer.invoke('vnesr:get-tree'),
    readFile: (rel: string) => ipcRenderer.invoke('vnesr:read-file', rel),
    writeFile: (rel: string, content: string) => ipcRenderer.invoke('vnesr:write-file', rel, content),
    compileCard: () => ipcRenderer.invoke('vnesr:compile-card'),
    pushLog: (level: string, msg: string) => ipcRenderer.invoke('vnesr:push-log', level, msg),
    getMcpUrl: () => ipcRenderer.invoke('vnesr:get-mcp-url'),
    getMcpSkill: () => ipcRenderer.invoke('vnesr:get-mcp-skill'),
    exportMcpConfig: () => ipcRenderer.invoke('vnesr:export-mcp-config'),
    onHotReload: (cb: (bytes: number[]) => void) => {
      ipcRenderer.on('vnesr:hot-reload', (_e, bytes: number[]) => cb(bytes));
    },
    onTreeUpdated: (cb: () => void) => {
      ipcRenderer.on('vnesr:tree-updated', () => cb());
    },
    onRequestCanvasRect: (cb: () => { x: number; y: number; width: number; height: number }) => {
      ipcRenderer.on('vnesr:request-canvas-rect', () => {
        const rect = cb();
        ipcRenderer.send('vnesr:canvas-rect-reply', rect);
      });
    },
    saveHexGenBlueprint: (name: string, jsonText: string) =>
      ipcRenderer.invoke('vnesr:save-hexgen-blueprint', name, jsonText),
    getHgeUrl: () => ipcRenderer.invoke('vnesr:get-hge-url'),
  },
  net: {
    host: (port?: number) => ipcRenderer.invoke('vnesr:net-host', port),
    join: (host: string, port?: number) => ipcRenderer.invoke('vnesr:net-join', host, port),
    send: (data: unknown, targetIndex?: number) => ipcRenderer.invoke('vnesr:net-send', data, targetIndex),
    leave: () => ipcRenderer.invoke('vnesr:net-leave'),
    onClosed: (cb: () => void) => {
      const listener = () => cb();
      ipcRenderer.on('vnesr:net-closed', listener);
      return () => ipcRenderer.removeListener('vnesr:net-closed', listener);
    },
    onMessage: (cb: (fromIndex: number, data: unknown) => void) => {
      const listener = (_e: unknown, fromIndex: number, data: unknown) => cb(fromIndex, data);
      ipcRenderer.on('vnesr:net-message', listener);
      return () => ipcRenderer.removeListener('vnesr:net-message', listener);
    },
    onPeerChange: (cb: (peerCount: number) => void) => {
      const listener = (_e: unknown, count: number) => cb(count);
      ipcRenderer.on('vnesr:net-peer-change', listener);
      return () => ipcRenderer.removeListener('vnesr:net-peer-change', listener);
    },
  },
});
