import fs from 'node:fs'
import path from 'node:path'

export interface DesktopConfig {
  serverUrl: string
  apiBaseUrl: string
  minimizeToTray: boolean
  autoLaunch: boolean
  petVisible: boolean
  petAlwaysOnTop: boolean
  petPosition: { x: number; y: number } | null
  floatVisible: boolean
  updateManifestUrl: string
  globalShortcuts: {
    toggleMain: string
    toggleVoice: string
    togglePet: string
  }
}

export const DEFAULT_DESKTOP_CONFIG: DesktopConfig = {
  serverUrl: 'http://127.0.0.1:5173',
  apiBaseUrl: 'http://127.0.0.1:8080',
  minimizeToTray: true,
  autoLaunch: false,
  petVisible: true,
  petAlwaysOnTop: true,
  petPosition: null,
  floatVisible: false,
  updateManifestUrl: 'http://127.0.0.1:8080/api/system/version',
  globalShortcuts: {
    toggleMain: 'CommandOrControl+Alt+J',
    toggleVoice: 'CommandOrControl+Alt+V',
    togglePet: 'CommandOrControl+Alt+P',
  },
}

export function normalizeUrl(raw: string, fallback: string): string {
  const trimmed = (raw || '').trim()
  if (!trimmed) return fallback
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return fallback
    }
    return parsed.toString().replace(/\/+$/, '')
  } catch {
    return fallback
  }
}

export class DesktopConfigStore {
  private readonly filePath: string
  private current: DesktopConfig

  constructor(filePath: string) {
    this.filePath = filePath
    this.current = this.loadFromDisk()
  }

  private loadFromDisk(): DesktopConfig {
    try {
      if (!fs.existsSync(this.filePath)) {
        return { ...DEFAULT_DESKTOP_CONFIG, globalShortcuts: { ...DEFAULT_DESKTOP_CONFIG.globalShortcuts } }
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<DesktopConfig>
      return {
        ...DEFAULT_DESKTOP_CONFIG,
        ...parsed,
        serverUrl: normalizeUrl(parsed.serverUrl ?? '', DEFAULT_DESKTOP_CONFIG.serverUrl),
        apiBaseUrl: normalizeUrl(parsed.apiBaseUrl ?? '', DEFAULT_DESKTOP_CONFIG.apiBaseUrl),
        updateManifestUrl: normalizeUrl(
          parsed.updateManifestUrl ?? '',
          DEFAULT_DESKTOP_CONFIG.updateManifestUrl,
        ),
        globalShortcuts: {
          ...DEFAULT_DESKTOP_CONFIG.globalShortcuts,
          ...(parsed.globalShortcuts ?? {}),
        },
      }
    } catch {
      return { ...DEFAULT_DESKTOP_CONFIG, globalShortcuts: { ...DEFAULT_DESKTOP_CONFIG.globalShortcuts } }
    }
  }

  get(): DesktopConfig {
    return {
      ...this.current,
      globalShortcuts: { ...this.current.globalShortcuts },
      petPosition: this.current.petPosition ? { ...this.current.petPosition } : null,
    }
  }

  update(patch: Partial<DesktopConfig>): DesktopConfig {
    const next: DesktopConfig = {
      ...this.current,
      ...patch,
      serverUrl:
        patch.serverUrl !== undefined
          ? normalizeUrl(patch.serverUrl, this.current.serverUrl)
          : this.current.serverUrl,
      apiBaseUrl:
        patch.apiBaseUrl !== undefined
          ? normalizeUrl(patch.apiBaseUrl, this.current.apiBaseUrl)
          : this.current.apiBaseUrl,
      updateManifestUrl:
        patch.updateManifestUrl !== undefined
          ? normalizeUrl(patch.updateManifestUrl, this.current.updateManifestUrl)
          : this.current.updateManifestUrl,
      globalShortcuts: {
        ...this.current.globalShortcuts,
        ...(patch.globalShortcuts ?? {}),
      },
    }
    this.current = next
    this.save()
    return this.get()
  }

  save(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true })
    fs.writeFileSync(this.filePath, JSON.stringify(this.current, null, 2), 'utf-8')
  }
}
