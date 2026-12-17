import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('jarvisPetBridge', {
  onReaction: (cb: (reaction: unknown) => void) => {
    const handler = (_ev: unknown, reaction: unknown) => cb(reaction)
    ipcRenderer.on('pet:reaction', handler)
    return () => ipcRenderer.removeListener('pet:reaction', handler)
  },
  onSkin: (cb: (skin: unknown) => void) => {
    const handler = (_ev: unknown, skin: unknown) => cb(skin)
    ipcRenderer.on('pet:skin', handler)
    return () => ipcRenderer.removeListener('pet:skin', handler)
  },
  moveBy: (dx: number, dy: number) => ipcRenderer.send('pet:move-by', { dx, dy }),
  cyclePosture: () => ipcRenderer.send('pet:cycle-posture'),
  openMain: () => ipcRenderer.send('jarvis:main:show'),
  openMenu: () => ipcRenderer.send('pet:context-menu'),
  setIgnoreMouse: (ignore: boolean) => ipcRenderer.send('pet:ignore-mouse', ignore),
})
