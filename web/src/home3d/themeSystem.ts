import type { QualityTier, ResolvedTheme, ThemeMode } from './unifiedHouseSchema.ts'

export interface ThemeLightingProfile {
  theme: ResolvedTheme
  bgHex: number
  studioFloorHex: number
  fogHex: number
  ambientColor: number
  ambientIntensity: number
  hemiSkyColor: number
  hemiGroundColor: number
  hemiIntensity: number
  sunColor: number
  sunIntensity: number
  fillColor: number
  fillIntensity: number
  shadowOpacity: number
  exposure: number
  envIntensity: number
  roomLightBoost: number
  enableIdleBloom: boolean
  bloomStrength: number
  bloomThreshold: number
  wallCapHex: number
  wallBodyHex: number
  baseboardHex: number
  trimHex: number
}

export interface QualityTierProfile {
  tier: QualityTier
  label: string
  maxDpr: number
  interactDpr: number
  shadowMapSize: number
  maxActivePointLights: number
  enablePostProcess: boolean
  enableMicroDetails: boolean
  microDetailZoomThreshold: number
  anisotropy: number
}

export const THEME_MODE_STORAGE_KEY = 'jarvis_h3d_theme_mode'
export const QUALITY_TIER_STORAGE_KEY = 'jarvis_h3d_quality_tier'

/**
 * Light / Dark 仅调整环境光、背景影棚、日光/月光与曝光对比，
 * 严守“房屋墙面、木地板、大理石、家具本身材质颜色不发生非预期漂移”原则。
 */
export const THEME_LIGHTING_PROFILES: Record<ResolvedTheme, ThemeLightingProfile> = {
  light: {
    theme: 'light',
    bgHex: 0xf1ede6,
    studioFloorHex: 0xeae4da,
    fogHex: 0xf1ede6,
    ambientColor: 0xfffaf2,
    ambientIntensity: 0.44,
    hemiSkyColor: 0xfffcf6,
    hemiGroundColor: 0xc9b9a6,
    hemiIntensity: 0.68,
    sunColor: 0xfff2e0,
    sunIntensity: 1.62,
    fillColor: 0xe8f0fe,
    fillIntensity: 0.36,
    shadowOpacity: 0.16,
    exposure: 1.04,
    envIntensity: 0.48,
    roomLightBoost: 0.45,
    enableIdleBloom: false,
    bloomStrength: 0.08,
    bloomThreshold: 0.95,
    wallCapHex: 0xfcfaf6,
    wallBodyHex: 0xf2ede4,
    baseboardHex: 0x7d5e45,
    trimHex: 0x475569,
  },
  dark: {
    theme: 'dark',
    bgHex: 0x0b1220,
    studioFloorHex: 0x09101c,
    fogHex: 0x0b1220,
    ambientColor: 0x7c93b5,
    ambientIntensity: 0.24,
    hemiSkyColor: 0x3b4f6e,
    hemiGroundColor: 0x0f172a,
    hemiIntensity: 0.34,
    sunColor: 0xa5c4f5,
    sunIntensity: 0.48,
    fillColor: 0x60a5fa,
    fillIntensity: 0.22,
    shadowOpacity: 0.34,
    exposure: 1.08,
    envIntensity: 0.24,
    roomLightBoost: 1.05,
    enableIdleBloom: true,
    bloomStrength: 0.14,
    bloomThreshold: 0.93,
    wallCapHex: 0xf4f1ea,
    wallBodyHex: 0xebe5dc,
    baseboardHex: 0x785a42,
    trimHex: 0x475569,
  },
}

export const QUALITY_TIER_PROFILES: Record<QualityTier, QualityTierProfile> = {
  high: {
    tier: 'high',
    label: 'High 高画质',
    maxDpr: 2.0,
    interactDpr: 1.25,
    shadowMapSize: 2048,
    maxActivePointLights: 8,
    enablePostProcess: true,
    enableMicroDetails: true,
    microDetailZoomThreshold: 0.85,
    anisotropy: 4,
  },
  balanced: {
    tier: 'balanced',
    label: 'Balanced 均衡',
    maxDpr: 1.5,
    interactDpr: 1.0,
    shadowMapSize: 1024,
    maxActivePointLights: 6,
    enablePostProcess: false,
    enableMicroDetails: true,
    microDetailZoomThreshold: 1.15,
    anisotropy: 2,
  },
  tablet: {
    tier: 'tablet',
    label: 'Tablet 平板流畅',
    maxDpr: 1.15,
    interactDpr: 0.85,
    shadowMapSize: 512,
    maxActivePointLights: 4,
    enablePostProcess: false,
    enableMicroDetails: true,
    microDetailZoomThreshold: 1.45,
    anisotropy: 1,
  },
}

export function resolveAdaptiveTheme(mode: ThemeMode, now = new Date()): ResolvedTheme {
  if (mode === 'light') return 'light'
  if (mode === 'dark') return 'dark'
  if (typeof document !== 'undefined') {
    const rootTheme = document.documentElement.getAttribute('data-theme')
    if (rootTheme === 'light' || rootTheme === 'dark') return rootTheme
  }
  const minutes = now.getHours() * 60 + now.getMinutes()
  // 白天 06:30 ~ 18:30 自动使用 Light 模式，夜间自动切换 Dark 模式凸显室内暖光
  return minutes >= 390 && minutes < 1110 ? 'light' : 'dark'
}

export function loadSavedThemeMode(): ThemeMode {
  try {
    const val = localStorage.getItem(THEME_MODE_STORAGE_KEY)
    if (val === 'light' || val === 'dark' || val === 'adaptive') return val
  } catch {
    // ignore storage errors
  }
  return 'adaptive'
}

export function saveThemeMode(mode: ThemeMode) {
  try {
    localStorage.setItem(THEME_MODE_STORAGE_KEY, mode)
  } catch {
    // ignore
  }
}

export function detectRecommendedQualityTier(): QualityTier {
  try {
    const saved = localStorage.getItem(QUALITY_TIER_STORAGE_KEY)
    if (saved === 'high' || saved === 'balanced' || saved === 'tablet') return saved
  } catch {
    // ignore
  }
  if (typeof navigator !== 'undefined') {
    const cores = navigator.hardwareConcurrency ?? 4
    const coarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches
    if (coarsePointer || cores <= 4) return 'tablet'
    if (cores >= 8) return 'high'
  }
  return 'balanced'
}

export function saveQualityTier(tier: QualityTier) {
  try {
    localStorage.setItem(QUALITY_TIER_STORAGE_KEY, tier)
  } catch {
    // ignore
  }
}
