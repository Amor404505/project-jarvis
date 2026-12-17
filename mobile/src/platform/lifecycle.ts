export type MobilePlatform = 'android' | 'ios' | 'web'
export type LayoutMode = 'phone' | 'tablet'

export interface AppLifecycleState {
  platform: MobilePlatform
  layoutMode: LayoutMode
  inBackground: boolean
  voiceListeningActive: boolean
  pausedBySystem: boolean
  reconnectAttempt: number
  lastStatusMessage: string
}

export function resolveLayoutMode(widthPx: number): LayoutMode {
  return widthPx >= 768 ? 'tablet' : 'phone'
}

export function detectMobilePlatform(userAgent = ''): MobilePlatform {
  const ua = userAgent.toLowerCase()
  if (/iphone|ipad|ipod/.test(ua)) return 'ios'
  if (/android/.test(ua)) return 'android'
  return 'web'
}

/**
 * Compute bounded exponential backoff delay (ms) for LAN reconnects.
 */
export function computeReconnectDelayMs(attempt: number): number {
  const clamped = Math.max(0, Math.min(attempt, 6))
  return Math.min(30000, 1000 * Math.pow(2, clamped))
}

/**
 * Enforce iOS/Android background lifecycle rules:
 * iOS suspends continuous background microphone capture when entering background.
 */
export function applyAppLifecycleTransition(
  prev: AppLifecycleState,
  nextInBackground: boolean
): AppLifecycleState {
  if (nextInBackground && prev.platform === 'ios' && prev.voiceListeningActive) {
    return {
      ...prev,
      inBackground: true,
      voiceListeningActive: false,
      pausedBySystem: true,
      lastStatusMessage: 'iOS 后台限制：已自动暂停持续语音拾音，回到前台可一键恢复',
    }
  }
  if (!nextInBackground && prev.pausedBySystem) {
    return {
      ...prev,
      inBackground: false,
      pausedBySystem: false,
      lastStatusMessage: '已回到前台，可重新连接并恢复语音交互',
    }
  }
  return {
    ...prev,
    inBackground: nextInBackground,
    lastStatusMessage: nextInBackground ? '应用已切至后台' : '应用已激活并在线',
  }
}
