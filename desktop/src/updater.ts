export interface UpdateCheckResult {
  currentVersion: string
  latestVersion: string
  updateAvailable: boolean
  downloadUrl: string | null
  releaseNotes: string
  status: 'UP_TO_DATE' | 'UPDATE_AVAILABLE' | 'UNAVAILABLE'
}

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0)
  const pa = parse(a)
  const pb = parse(b)
  const len = Math.max(pa.length, pb.length, 3)
  for (let i = 0; i < len; i++) {
    const na = pa[i] ?? 0
    const nb = pb[i] ?? 0
    if (na > nb) return 1
    if (na < nb) return -1
  }
  return 0
}

export async function checkDesktopUpdate(
  currentVersion: string,
  manifestUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<UpdateCheckResult> {
  try {
    const resp = await fetcher(manifestUrl, { method: 'GET' })
    if (!resp.ok) {
      return {
        currentVersion,
        latestVersion: currentVersion,
        updateAvailable: false,
        downloadUrl: null,
        releaseNotes: `版本清单接口返回 HTTP ${resp.status}（更新接口已预留）`,
        status: 'UNAVAILABLE',
      }
    }
    const data = (await resp.json()) as Record<string, unknown>
    const latest = String(
      data.desktopLatestVersion ?? data.latestVersion ?? data.version ?? currentVersion,
    ).trim()
    const updateAvailable = compareSemver(latest, currentVersion) > 0
    return {
      currentVersion,
      latestVersion: latest,
      updateAvailable,
      downloadUrl: typeof data.desktopDownloadUrl === 'string' ? data.desktopDownloadUrl : null,
      releaseNotes:
        typeof data.releaseNotes === 'string'
          ? data.releaseNotes
          : updateAvailable
            ? `发现新版本 ${latest}`
            : '当前已是最新版本',
      status: updateAvailable ? 'UPDATE_AVAILABLE' : 'UP_TO_DATE',
    }
  } catch {
    return {
      currentVersion,
      latestVersion: currentVersion,
      updateAvailable: false,
      downloadUrl: null,
      releaseNotes: '暂未连接到版本更新中心（更新接口已预留）',
      status: 'UNAVAILABLE',
    }
  }
}
