import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('jarvisDesktop', {
  isDesktop: true,
  reportState: (state: string, detail?: string) => ipcRenderer.send('jarvis:state', { state, detail }),
  getInfo: () => ipcRenderer.invoke('jarvis:info'),
  getConfig: () => ipcRenderer.invoke('jarvis:config:get'),
  updateConfig: (patch: Record<string, unknown>) => ipcRenderer.invoke('jarvis:config:update', patch),
  checkUpdate: () => ipcRenderer.invoke('jarvis:update:check'),
  togglePet: () => ipcRenderer.send('jarvis:pet:toggle'),
  showMain: () => ipcRenderer.send('jarvis:main:show'),
  toggleVoice: () => ipcRenderer.send('jarvis:voice:trigger'),
  onHealthChanged: (cb: (snap: unknown) => void) => {
    const handler = (_ev: unknown, snap: unknown) => cb(snap)
    ipcRenderer.on('jarvis:health-changed', handler)
    return () => ipcRenderer.removeListener('jarvis:health-changed', handler)
  },
})
