export interface HealthStatusSnapshot {
  online: boolean
  checkedAt: string
  latencyMs: number
  detail: string
}

export type HealthFetcher = (url: string) => Promise<{ ok: boolean; status: number; detail?: string }>

export async function defaultHealthFetcher(url: string): Promise<{ ok: boolean; status: number; detail?: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 3500)
  try {
    const resp = await fetch(url, { method: 'GET', signal: controller.signal })
    return { ok: resp.ok, status: resp.status, detail: resp.ok ? '家庭服务器连接正常' : `HTTP ${resp.status}` }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      detail: err instanceof Error ? err.message : '无法连接家庭服务器',
    }
  } finally {
    clearTimeout(timer)
  }
}

export class ServerHealthMonitor {
  private timer: NodeJS.Timeout | null = null
  private lastOnline: boolean | null = null
  private lastSnapshot: HealthStatusSnapshot = {
    online: false,
    checkedAt: new Date(0).toISOString(),
    latencyMs: 0,
    detail: '尚未检测',
  }

  private readonly getHealthUrl: () => string
  private readonly fetcher: HealthFetcher
  private readonly onTransition: (snap: HealthStatusSnapshot, previousOnline: boolean | null) => void

  constructor(
    getHealthUrl: () => string,
    onTransition: (snap: HealthStatusSnapshot, previousOnline: boolean | null) => void,
    fetcher: HealthFetcher = defaultHealthFetcher,
  ) {
    this.getHealthUrl = getHealthUrl
    this.onTransition = onTransition
    this.fetcher = fetcher
  }

  getLatest(): HealthStatusSnapshot {
    return this.lastSnapshot
  }

  async checkOnce(): Promise<HealthStatusSnapshot> {
    const started = Date.now()
    const res = await this.fetcher(this.getHealthUrl())
    const snap: HealthStatusSnapshot = {
      online: res.ok,
      checkedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
      detail: res.detail ?? (res.ok ? '正常' : `HTTP ${res.status}`),
    }
    const prev = this.lastOnline
    this.lastOnline = snap.online
    this.lastSnapshot = snap
    if (prev === null || prev !== snap.online) {
      this.onTransition(snap, prev)
    }
    return snap
  }

  start(intervalMs = 10000): void {
    this.stop()
    void this.checkOnce()
    this.timer = setInterval(() => {
      void this.checkOnce()
    }, intervalMs)
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }
}
