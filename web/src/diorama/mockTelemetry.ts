import type { WeatherCondition } from './types'

/**
 * 参考视频同款演示遥测数据（UI 中明确标识为“模拟演示数据”，
 * 已预留清晰接口，后续可直连 Home Assistant / JARVIS 后端实时接口）。
 */

export interface HourlyWeatherItem {
  time: string
  temp: number
  icon: 'moon' | 'cloud' | 'snow' | 'rain' | 'sun'
}

export interface DailyForecastItem {
  day: string
  date: string
  cond: string
  icon: 'moon' | 'cloud' | 'snow' | 'rain' | 'sun'
  high: number
  low: number
  pop: number
}

export const DEMO_WEATHER = {
  city: '本地气象（模拟）',
  temp: 4.2,
  feelsLike: 1.5,
  humidity: 82,
  windMs: 3.2,
  windDir: '东北风',
  precipMm: 0.4,
  aqi: 38,
  sunrise: '07:18',
  sunset: '17:04',
  summary: '微雪 · 室内恒温舒适',
  hourly: [
    { time: '现在', temp: 4, icon: 'snow' },
    { time: '22时', temp: 3, icon: 'snow' },
    { time: '23时', temp: 2, icon: 'cloud' },
    { time: '00时', temp: 1, icon: 'moon' },
    { time: '01时', temp: 1, icon: 'moon' },
    { time: '02时', temp: 0, icon: 'cloud' },
  ] as HourlyWeatherItem[],
  weekly: [
    { day: '今天', date: '12/19', cond: '小雪', icon: 'snow', high: 6, low: 0, pop: 65 },
    { day: '周日', date: '12/20', cond: '多云', icon: 'cloud', high: 7, low: -1, pop: 20 },
    { day: '周一', date: '12/21', cond: '晴朗', icon: 'sun', high: 9, low: 1, pop: 5 },
    { day: '周二', date: '12/22', cond: '晴转多云', icon: 'cloud', high: 8, low: 2, pop: 15 },
    { day: '周三', date: '12/23', cond: '小雨', icon: 'rain', high: 7, low: 3, pop: 70 },
    { day: '周四', date: '12/24', cond: '多云', icon: 'cloud', high: 6, low: 0, pop: 25 },
    { day: '周五', date: '12/25', cond: '晴', icon: 'sun', high: 8, low: -1, pop: 10 },
  ] as DailyForecastItem[],
}

export const WEATHER_OPTIONS: Array<{ id: WeatherCondition; label: string }> = [
  { id: 'clear_night', label: '明月' },
  { id: 'cloudy', label: '多云' },
  { id: 'snow', label: '小雪' },
  { id: 'rain', label: '小雨' },
  { id: 'sunny', label: '晴朗' },
]

export const DEMO_ENERGY = {
  todayKwh: 13.98,
  yesterdayKwh: 12.64,
  powerWatts: 642,
  monthKwh: 160.18,
  monthTierLimit: 180.0,
  monthCostYuan: 89.7,
  tierLabel: '第一阶梯（0.56元/度）',
  hourlySeries: [0.32, 0.28, 0.24, 0.22, 0.25, 0.44, 0.88, 1.05, 0.72, 0.61, 0.58, 0.64, 0.82, 0.91, 0.78, 0.85, 1.12, 1.35, 1.28, 1.02, 0.86, 0.64],
  monthly: [
    { month: '1月', kwh: 248.4, cost: 142.8 },
    { month: '2月', kwh: 215.2, cost: 121.6 },
    { month: '3月', kwh: 176.8, cost: 98.4 },
    { month: '4月', kwh: 158.1, cost: 87.9 },
    { month: '5月', kwh: 169.5, cost: 94.2 },
    { month: '6月', kwh: 234.7, cost: 135.1 },
    { month: '7月', kwh: 326.8, cost: 198.4 },
    { month: '8月', kwh: 342.1, cost: 210.6 },
    { month: '9月', kwh: 205.3, cost: 116.2 },
    { month: '10月', kwh: 164.0, cost: 91.5 },
    { month: '11月', kwh: 180.18, cost: 100.9 },
    { month: '12月', kwh: 160.18, cost: 89.7 },
  ],
}

export const DEMO_NETWORK = {
  downKbs: 409,
  upKbs: 165,
  latencyMs: 14,
  downSeries: [120, 180, 260, 195, 340, 410, 290, 220, 380, 460, 320, 290, 409, 365, 425, 388, 409],
  upSeries: [42, 68, 95, 80, 110, 145, 130, 88, 120, 180, 152, 136, 165, 140, 178, 155, 165],
}

export interface ComputeHostSpec {
  id: 'nas' | 'win' | 'mac'
  name: string
  model: string
  ip: string
  uptime: string
  cpuPct: number
  memUsedGb: number
  memTotalGb: number
  tempC: number
  powerW: number
  freqGhz: number
  downKbs: number
  upKbs: number
  cpuSeries: number[]
  memSeries: number[]
  disks: Array<{ name: string; usedTb: number; totalTb: number; tempC: number; status: string }>
}

export const DEMO_HOSTS: ComputeHostSpec[] = [
  {
    id: 'nas',
    name: '群晖 NAS',
    model: 'DS923+ · RAID 5',
    ip: '192.168.1.20',
    uptime: '42天 11小时',
    cpuPct: 4.2,
    memUsedGb: 5.4,
    memTotalGb: 16,
    tempC: 37,
    powerW: 28,
    freqGhz: 2.6,
    downKbs: 186,
    upKbs: 94,
    cpuSeries: [4, 5, 3, 6, 4, 8, 5, 4, 3, 5, 4, 4.2],
    memSeries: [32, 32, 33, 33, 34, 34, 33, 33, 34, 34, 34, 33.8],
    disks: [
      { name: '盘位 1 · NVMe 缓存', usedTb: 0.31, totalTb: 1.0, tempC: 35, status: '健康' },
      { name: '盘位 2 · HC550 HDD', usedTb: 6.4, totalTb: 16.0, tempC: 36, status: '健康' },
      { name: '盘位 3 · HC550 HDD', usedTb: 6.4, totalTb: 16.0, tempC: 38, status: '健康' },
      { name: '盘位 4 · HC550 HDD', usedTb: 6.4, totalTb: 16.0, tempC: 37, status: '健康' },
    ],
  },
  {
    id: 'win',
    name: 'Windows 主机',
    model: 'i7-13700K · RX 6600 XT',
    ip: '192.168.1.58',
    uptime: '3天 06小时',
    cpuPct: 6.9,
    memUsedGb: 12.6,
    memTotalGb: 32,
    tempC: 44,
    powerW: 96,
    freqGhz: 4.8,
    downKbs: 142,
    upKbs: 38,
    cpuSeries: [6, 8, 12, 9, 7, 15, 10, 8, 6, 7, 8, 6.9],
    memSeries: [36, 37, 38, 38, 39, 41, 40, 39, 39, 39, 40, 39.4],
    disks: [
      { name: 'C: 系统固态 NVMe', usedTb: 0.42, totalTb: 1.0, tempC: 41, status: '健康' },
      { name: 'D: 工作与素材盘', usedTb: 1.18, totalTb: 2.0, tempC: 39, status: '健康' },
    ],
  },
  {
    id: 'mac',
    name: 'Mac 服务器',
    model: 'Mac mini · Apple M4',
    ip: '192.168.1.88',
    uptime: '18天 22小时',
    cpuPct: 16.8,
    memUsedGb: 14.8,
    memTotalGb: 24,
    tempC: 48,
    powerW: 19,
    freqGhz: 3.5,
    downKbs: 81,
    upKbs: 33,
    cpuSeries: [14, 16, 19, 15, 21, 18, 17, 15, 18, 16, 17, 16.8],
    memSeries: [58, 59, 60, 61, 62, 62, 61, 61, 62, 62, 61, 61.7],
    disks: [
      { name: 'Macintosh HD', usedTb: 0.29, totalTb: 0.512, tempC: 36, status: '健康' },
      { name: 'Thunderbolt 外置 SSD', usedTb: 0.85, totalTb: 2.0, tempC: 34, status: '健康' },
    ],
  },
]

export interface TrackItem {
  id: string
  title: string
  artist: string
  durationSec: number
  coverGradient: string
}

export const DEMO_TRACKS: TrackItem[] = [
  { id: 't1', title: '阿刁 (Live)', artist: '张韶涵', durationSec: 286, coverGradient: 'linear-gradient(135deg, #2B4C7E, #67B8DE)' },
  { id: 't2', title: '夜曲', artist: '周杰伦', durationSec: 226, coverGradient: 'linear-gradient(135deg, #2C3E50, #4CA1AF)' },
  { id: 't3', title: '起风了', artist: '买辣椒也用券', durationSec: 325, coverGradient: 'linear-gradient(135deg, #5F2C82, #49A09D)' },
  { id: 't4', title: '稻香', artist: '周杰伦', durationSec: 223, coverGradient: 'linear-gradient(135deg, #D49A3A, #F3D189)' },
  { id: 't5', title: 'River Flows in You', artist: 'Yiruma', durationSec: 189, coverGradient: 'linear-gradient(135deg, #355C7D, #C06C84)' },
  { id: 't6', title: '光阴的故事', artist: '罗大佑', durationSec: 244, coverGradient: 'linear-gradient(135deg, #3E5151, #DECBA4)' },
]

export const DEMO_MONITOR = {
  title: '智能宠物小屋 · 双路监控',
  tempC: 22.8,
  humidity: 58,
  warmLightOn: true,
  cameras: [
    { id: 'cam1', name: '左舱实时画面（预留 RTSP/WebRTC）', status: '模拟信号 · 1080P 25fps' },
    { id: 'cam2', name: '右舱实时画面（预留 RTSP/WebRTC）', status: '模拟信号 · 1080P 25fps' },
  ],
}
