import fs from 'node:fs'
import path from 'node:path'
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  screen,
  Tray,
} from 'electron'
import { DesktopConfigStore } from './config'
import { HealthStatusSnapshot, ServerHealthMonitor } from './healthMonitor'
import {
  DEFAULT_PET_SKIN,
  DogPosture,
  JarvisRuntimeState,
  mapJarvisStateToPetReaction,
  PetSkinManifest,
  validatePetSkinManifest,
} from './petState'
import { checkDesktopUpdate } from './updater'

const isSmokeTest = process.argv.includes('--smoke-test')
const gotLock = isSmokeTest ? true : app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

let configStore: DesktopConfigStore
let mainWindow: BrowserWindow | null = null
let petWindow: BrowserWindow | null = null
let floatWindow: BrowserWindow | null = null
let tray: Tray | null = null
let healthMonitor: ServerHealthMonitor | null = null
let isQuitting = false

let currentJarvisState: JarvisRuntimeState = 'idle'
let manualPosture: DogPosture | null = null

function createTrayNativeIcon(): Electron.NativeImage {
  const size = 16
  const buf = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4
      const dx = x - 7.5
      const dy = y - 7.5
      const dist = Math.sqrt(dx * dx + dy * dy)
      if (dist <= 6.8) {
        // 科技蓝圆标 + 白色中心点
        const isCore = dist <= 2.3
        buf[idx] = isCore ? 255 : 37
        buf[idx + 1] = isCore ? 255 : 99
        buf[idx + 2] = isCore ? 255 : 235
        buf[idx + 3] = 255
      } else {
        buf[idx + 3] = 0
      }
    }
  }
  return nativeImage.createFromBuffer(buf, { width: size, height: size })
}

function loadPetSkin(): PetSkinManifest {
  const skinPath = path.resolve(__dirname, '..', 'assets', 'pet-skins', 'default-skin.json')
  try {
    if (fs.existsSync(skinPath)) {
      const raw = JSON.parse(fs.readFileSync(skinPath, 'utf-8')) as unknown
      const checked = validatePetSkinManifest(raw)
      if (checked.valid && checked.manifest) {
        return checked.manifest
      }
    }
  } catch {
    // fallback to built-in default
  }
  return DEFAULT_PET_SKIN
}

function broadcastPetReaction(): void {
  const reaction = mapJarvisStateToPetReaction(currentJarvisState, manualPosture)
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send('pet:reaction', reaction)
  }
  if (floatWindow && !floatWindow.isDestroyed()) {
    floatWindow.webContents.send('jarvis:health-changed', {
      health: healthMonitor?.getLatest(),
      reaction,
      version: app.getVersion(),
    })
  }
}

function showDesktopNotification(title: string, body: string): void {
  if (isSmokeTest) return
  if (Notification.isSupported()) {
    new Notification({ title, body }).show()
  }
}

function createMainWindow(): void {
  const cfg = configStore.get()
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: !isSmokeTest,
    title: `Project JARVIS v${app.getVersion()}`,
    backgroundColor: '#0b1220',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (isSmokeTest) {
    void mainWindow.loadFile(path.resolve(__dirname, '..', 'renderer', 'float.html'))
  } else {
    void mainWindow.loadURL(cfg.serverUrl).catch(() => {
      void mainWindow?.loadFile(path.resolve(__dirname, '..', 'renderer', 'float.html'))
    })
  }

  mainWindow.webContents.on('did-fail-load', () => {
    if (!mainWindow || mainWindow.isDestroyed() || isSmokeTest) return
    void mainWindow.loadFile(path.resolve(__dirname, '..', 'renderer', 'float.html'))
  })

  mainWindow.on('close', (ev) => {
    if (!isQuitting && configStore.get().minimizeToTray) {
      ev.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function createPetWindow(): void {
  const cfg = configStore.get()
  const workArea = screen.getPrimaryDisplay().workArea
  const width = 184
  const height = 184
  const x = cfg.petPosition?.x ?? workArea.x + workArea.width - width - 24
  const y = cfg.petPosition?.y ?? workArea.y + workArea.height - height - 24

  petWindow = new BrowserWindow({
    width,
    height,
    x,
    y,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: cfg.petAlwaysOnTop,
    hasShadow: false,
    show: !isSmokeTest && cfg.petVisible,
    webPreferences: {
      preload: path.join(__dirname, 'pet-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  void petWindow.loadFile(path.resolve(__dirname, '..', 'renderer', 'pet.html'))
  petWindow.webContents.once('did-finish-load', () => {
    petWindow?.webContents.send('pet:skin', loadPetSkin())
    broadcastPetReaction()
  })

  petWindow.on('closed', () => {
    petWindow = null
  })
}

function toggleFloatWindow(): void {
  if (floatWindow && !floatWindow.isDestroyed()) {
    if (floatWindow.isVisible()) {
      floatWindow.hide()
      configStore.update({ floatVisible: false })
    } else {
      floatWindow.show()
      configStore.update({ floatVisible: true })
    }
    return
  }

  const workArea = screen.getPrimaryDisplay().workArea
  floatWindow = new BrowserWindow({
    width: 340,
    height: 250,
    x: workArea.x + workArea.width - 364,
    y: workArea.y + 42,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  void floatWindow.loadFile(path.resolve(__dirname, '..', 'renderer', 'float.html'))
  floatWindow.webContents.once('did-finish-load', () => {
    broadcastPetReaction()
  })
  floatWindow.on('closed', () => {
    floatWindow = null
  })
  configStore.update({ floatVisible: true })
}

function rebuildTrayMenu(): void {
  if (!tray) return
  const cfg = configStore.get()
  const snap = healthMonitor?.getLatest()
  const connLabel = snap?.online ? `家庭服务器：已连接 (${snap.latencyMs}ms)` : '家庭服务器：未连接/离线'
  const menu = Menu.buildFromTemplate([
    { label: `Project JARVIS v${app.getVersion()}`, enabled: false },
    { label: connLabel, enabled: false },
    { type: 'separator' },
    {
      label: '打开主控制台',
      click: () => {
        mainWindow?.show()
        mainWindow?.focus()
      },
    },
    {
      label: '迷你悬浮状态窗',
      click: () => toggleFloatWindow(),
    },
    {
      label: cfg.petVisible ? '隐藏桌面小狗宠物' : '显示桌面小狗宠物',
      click: () => {
        const nextVisible = !configStore.get().petVisible
        configStore.update({ petVisible: nextVisible })
        if (nextVisible) petWindow?.showInactive()
        else petWindow?.hide()
        rebuildTrayMenu()
      },
    },
    {
      label: '小狗姿态：自然轮换',
      click: () => cyclePetPosture(),
    },
    { type: 'separator' },
    {
      label: '开机自动启动',
      type: 'checkbox',
      checked: cfg.autoLaunch,
      click: (item) => {
        configStore.update({ autoLaunch: item.checked })
        if (!isSmokeTest) {
          app.setLoginItemSettings({ openAtLogin: item.checked })
        }
      },
    },
    {
      label: '最小化到系统托盘',
      type: 'checkbox',
      checked: cfg.minimizeToTray,
      click: (item) => {
        configStore.update({ minimizeToTray: item.checked })
      },
    },
    {
      label: '检查客户端更新',
      click: async () => {
        const res = await checkDesktopUpdate(app.getVersion(), configStore.get().updateManifestUrl)
        showDesktopNotification('Project JARVIS 更新检查', res.releaseNotes)
      },
    },
    { type: 'separator' },
    {
      label: '安全退出 JARVIS',
      click: () => {
        isQuitting = true
        app.quit()
      },
    },
  ])
  tray.setContextMenu(menu)
}

function cyclePetPosture(): void {
  const order: DogPosture[] = ['lying', 'sitting', 'standing']
  const idx = manualPosture ? order.indexOf(manualPosture) : 0
  manualPosture = order[(idx + 1) % order.length]
  broadcastPetReaction()
}

function registerShortcuts(): void {
  const cfg = configStore.get()
  try {
    globalShortcut.register(cfg.globalShortcuts.toggleMain, () => {
      if (!mainWindow) return
      if (mainWindow.isVisible()) mainWindow.hide()
      else {
        mainWindow.show()
        mainWindow.focus()
      }
    })
    globalShortcut.register(cfg.globalShortcuts.toggleVoice, () => {
      if (!mainWindow) return
      mainWindow.show()
      mainWindow.focus()
      void mainWindow.webContents.executeJavaScript(
        'window.dispatchEvent(new CustomEvent("jarvis-voice-toggle"));',
      )
    })
    globalShortcut.register(cfg.globalShortcuts.togglePet, () => {
      const next = !configStore.get().petVisible
      configStore.update({ petVisible: next })
      if (next) petWindow?.showInactive()
      else petWindow?.hide()
      rebuildTrayMenu()
    })
  } catch {
    // ignore shortcut conflict
  }
}

function registerIpcHandlers(): void {
  ipcMain.on('jarvis:state', (_ev, payload: { state?: string }) => {
    const next = (payload?.state || 'idle') as JarvisRuntimeState
    currentJarvisState = next
    manualPosture = null
    broadcastPetReaction()
  })

  ipcMain.handle('jarvis:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    petFrameworkStatus: 'BASE_FRAMEWORK_DONE',
    health: healthMonitor?.getLatest(),
    config: configStore.get(),
  }))

  ipcMain.handle('jarvis:config:get', () => configStore.get())
  ipcMain.handle('jarvis:config:update', (_ev, patch: Record<string, unknown>) => {
    const updated = configStore.update(patch)
    if (typeof patch.autoLaunch === 'boolean' && !isSmokeTest) {
      app.setLoginItemSettings({ openAtLogin: updated.autoLaunch })
    }
    if (typeof patch.petAlwaysOnTop === 'boolean' && petWindow && !petWindow.isDestroyed()) {
      petWindow.setAlwaysOnTop(updated.petAlwaysOnTop)
    }
    rebuildTrayMenu()
    return updated
  })

  ipcMain.handle('jarvis:update:check', async () =>
    checkDesktopUpdate(app.getVersion(), configStore.get().updateManifestUrl),
  )

  ipcMain.on('jarvis:main:show', () => {
    mainWindow?.show()
    mainWindow?.focus()
  })

  ipcMain.on('jarvis:pet:toggle', () => {
    const next = !configStore.get().petVisible
    configStore.update({ petVisible: next })
    if (next) petWindow?.showInactive()
    else petWindow?.hide()
    rebuildTrayMenu()
  })

  ipcMain.on('pet:move-by', (_ev, delta: { dx?: number; dy?: number }) => {
    if (!petWindow || petWindow.isDestroyed()) return
    const [cx, cy] = petWindow.getPosition()
    const nx = Math.round(cx + (delta?.dx ?? 0))
    const ny = Math.round(cy + (delta?.dy ?? 0))
    petWindow.setPosition(nx, ny)
    configStore.update({ petPosition: { x: nx, y: ny } })
  })

  ipcMain.on('pet:cycle-posture', () => cyclePetPosture())

  ipcMain.on('pet:ignore-mouse', (_ev, ignore: boolean) => {
    if (!petWindow || petWindow.isDestroyed()) return
    petWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true })
  })

  ipcMain.on('pet:context-menu', () => {
    if (!petWindow || petWindow.isDestroyed()) return
    const menu = Menu.buildFromTemplate([
      { label: '趴着姿态', click: () => { manualPosture = 'lying'; broadcastPetReaction() } },
      { label: '坐着姿态', click: () => { manualPosture = 'sitting'; broadcastPetReaction() } },
      { label: '站立姿态', click: () => { manualPosture = 'standing'; broadcastPetReaction() } },
      { label: '恢复随 JARVIS 自动联动', click: () => { manualPosture = null; broadcastPetReaction() } },
      { type: 'separator' },
      { label: '打开 JARVIS 主窗', click: () => { mainWindow?.show(); mainWindow?.focus() } },
      { label: '隐藏桌面小狗', click: () => { configStore.update({ petVisible: false }); petWindow?.hide(); rebuildTrayMenu() } },
    ])
    menu.popup({ window: petWindow })
  })
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  }
})

app.whenReady().then(async () => {
  const cfgPath = path.join(app.getPath('userData'), 'jarvis-desktop-config.json')
  configStore = new DesktopConfigStore(cfgPath)

  registerIpcHandlers()
  createMainWindow()
  createPetWindow()

  if (!isSmokeTest) {
    tray = new Tray(createTrayNativeIcon())
    tray.setToolTip('Project JARVIS 桌面端与小狗伙伴')
    tray.on('double-click', () => {
      mainWindow?.show()
      mainWindow?.focus()
    })
    registerShortcuts()
  }

  healthMonitor = new ServerHealthMonitor(
    () => `${configStore.get().apiBaseUrl}/api/health`,
    (snap: HealthStatusSnapshot, prevOnline: boolean | null) => {
      if (!snap.online) {
        currentJarvisState = 'offline'
        broadcastPetReaction()
        if (prevOnline === true) {
          showDesktopNotification('JARVIS 连接中断', '家庭服务器暂时离线，正在后台自动重连...')
        }
      } else {
        if (currentJarvisState === 'offline') {
          currentJarvisState = 'idle'
          broadcastPetReaction()
        }
        if (prevOnline === false) {
          showDesktopNotification('JARVIS 已重连', '家庭服务器连接已恢复。')
          if (mainWindow && !mainWindow.isDestroyed() && !isSmokeTest) {
            void mainWindow.loadURL(configStore.get().serverUrl)
          }
        }
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('jarvis:health-changed', snap)
      }
      rebuildTrayMenu()
    },
  )

  if (isSmokeTest) {
    const states: JarvisRuntimeState[] = [
      'idle',
      'listening',
      'thinking',
      'speaking',
      'task_running',
      'task_success',
      'task_failed',
      'offline',
    ]
    for (const s of states) {
      currentJarvisState = s
      broadcastPetReaction()
    }
    const skin = loadPetSkin()
    console.log(
      JSON.stringify({
        smokeTest: 'PASS',
        version: app.getVersion(),
        skinId: skin.skinId,
        frameworkStatus: skin.frameworkStatus,
        testedStates: states.length,
      }),
    )
    isQuitting = true
    app.quit()
    return
  }

  healthMonitor.start(10000)
  rebuildTrayMenu()
})

app.on('will-quit', () => {
  healthMonitor?.stop()
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  if (isQuitting || isSmokeTest) {
    app.quit()
  }
})
