/**
 * 全站唯一 3D 沙盘视觉风格（严格对齐用户最新上传参考图）：
 * - 浅灰白建筑摄影棚背景 + 极细参考网格 + 柔和日光模型阴影
 * - 干净暖白/米白墙体 + 浅暖灰剖切顶面 + 温润橡木地板
 * - 外围 UI 面板统一采用深炭黑 #0B0D12 现代毛玻璃（Apple Home 质感）
 */
export const UNIFIED_THEME = {
  // Bright architectural studio backdrop matching uploaded screenshot
  sceneBg: '#EDF0F4',
  mistDark: '#E5EAF0',
  mistLight: '#F4F6F9',

  // Clean bright warm-white matte walls (matching screenshot crispness)
  wallSide: '#F1ECE4',
  wallCap: '#DAD2C7',
  slabSide: '#7F8792',
  baseboard: '#CEC6B9',

  // Soft crisp daylight studio rig + delicate warm interior accent contrast
  ambientColor: '#FFFFFF',
  ambientIntensity: 0.56,
  hemiSky: '#FFFFFF',
  hemiGround: '#D4CFC6',
  hemiIntensity: 0.62,
  keyColor: '#FFF8ED',
  keyIntensity: 1.52,
  fillColor: '#DDE8F5',
  fillIntensity: 0.42,
  envIntensity: 0.45,

  // Restrained warm interior pools (visible without blowing out white walls!)
  lightScale: 0.36,
  floorGlowOpacity: 0.22,
  shadowOpacity: 0.24,
  shadowColor: '#5B6675',
  exposure: 0.94,

  // UI accents (deep emerald-teal + warm amber)
  accent: '#2BB686',
  accentActiveBg: '#1E6F57',
  warm: '#F3BA54',
} as const
