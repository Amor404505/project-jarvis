import { computeReconnectDelayMs } from '../platform/lifecycle.ts'

export interface MobileAuthSession {
  token: string
  refreshToken: string | null
  sessionId: number | null
  user: {
    id: number
    username: string
    displayName: string
    role: string
  }
}

export interface MobileDevice {
  deviceKey: string
  name: string
  roomCode: string
  deviceType: string
  online: boolean
  state: Record<string, unknown>
  adapterType: string
}

export interface MobileScene {
  sceneKey: string
  name: string
  description: string
  enabled: boolean
}

export interface FetchLikeResponse {
  ok: boolean
  status: number
  json: () => Promise<any>
  text: () => Promise<string>
}

export type FetchFn = (url: string, init?: RequestInit) => Promise<FetchLikeResponse>

/**
 * Unified JARVIS Mobile API client connecting to the family backend server.
 * Zero local AI core logic: shares auth, chat, voice status, smart home, KB and family APIs.
 */
export class JarvisMobileClient {
  private baseUrl: string
  private deviceId: string
  private platform: 'ANDROID' | 'IOS' | 'WEB' | 'TABLET'
  private session: MobileAuthSession | null = null
  private fetchImpl: FetchFn

  constructor(opts: {
    baseUrl: string
    deviceId: string
    platform: 'ANDROID' | 'IOS' | 'WEB' | 'TABLET'
    session?: MobileAuthSession | null
    fetchImpl?: FetchFn
  }) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '')
    this.deviceId = opts.deviceId
    this.platform = opts.platform
    this.session = opts.session ?? null
    this.fetchImpl =
      opts.fetchImpl ?? ((url, init) => fetch(url, init) as Promise<FetchLikeResponse>)
  }

  getSession(): MobileAuthSession | null {
    return this.session
  }

  setBaseUrl(nextUrl: string) {
    this.baseUrl = nextUrl.replace(/\/+$/, '')
  }

  async login(username: string, password: string): Promise<MobileAuthSession> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        password,
        deviceId: this.deviceId,
        deviceName: `JARVIS ${this.platform}`,
        platform: this.platform,
        appVersion: '0.5.0',
      }),
    })
    if (!res.ok) {
      throw new Error(`登录失败 (HTTP ${res.status})`)
    }
    this.session = (await res.json()) as MobileAuthSession
    return this.session
  }

  async refreshAccessToken(): Promise<MobileAuthSession> {
    if (!this.session?.refreshToken) {
      throw new Error('无可用刷新令牌，请重新登录')
    }
    const res = await this.fetchImpl(`${this.baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        refreshToken: this.session.refreshToken,
        deviceId: this.deviceId,
      }),
    })
    if (!res.ok) {
      throw new Error(`令牌刷新失败 (HTTP ${res.status})`)
    }
    this.session = (await res.json()) as MobileAuthSession
    return this.session
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const run = async (token?: string) => {
      const headers = new Headers(init.headers)
      if (!headers.has('Content-Type') && init.body) {
        headers.set('Content-Type', 'application/json')
      }
      if (token) {
        headers.set('Authorization', `Bearer ${token}`)
      }
      return this.fetchImpl(`${this.baseUrl}${path}`, { ...init, headers })
    }

    let res = await run(this.session?.token)
    if ((res.status === 401 || res.status === 403) && this.session?.refreshToken) {
      await this.refreshAccessToken()
      res = await run(this.session?.token)
    }
    if (!res.ok) {
      throw new Error(`请求失败: ${path} (HTTP ${res.status})`)
    }
    return (await res.json()) as T
  }

  async healthWithReconnect(maxAttempts = 2): Promise<{ ok: boolean; attempts: number }> {
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const res = await this.fetchImpl(`${this.baseUrl}/api/health`)
        if (res.ok) return { ok: true, attempts: i + 1 }
      } catch {
        // retry with bounded delay
      }
      if (i + 1 < maxAttempts) {
        await new Promise((r) => setTimeout(r, Math.min(200, computeReconnectDelayMs(i))))
      }
    }
    return { ok: false, attempts: maxAttempts }
  }
}
