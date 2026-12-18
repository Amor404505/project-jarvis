import type { SmartHomeDeviceView, SmartHomeOverviewView } from '../types'

function estimateOptimisticWatts(device: SmartHomeDeviceView, nextState: Record<string, unknown>): number {
  const type = device.deviceType.toUpperCase()
  if (type === 'SENSOR' || type === 'DOOR_LOCK' || type === 'POWER_METER') {
    return device.powerWatts
  }
  const power = Boolean(nextState.power)
  if (!power && type !== 'CURTAIN') {
    return type === 'AC' ? 1.5 : 0.4
  }
  switch (type) {
    case 'LIGHT': {
      const b = Number(nextState.brightness ?? 80)
      return Math.round(Math.max(4, Math.min(32, 32 * (b / 100))) * 10) / 10
    }
    case 'AC':
      return 740
    case 'TV':
      return 165
    case 'PC_STATION':
      return 380
    case 'FAN':
      return 35
    case 'WASHER':
      return 480
    case 'CURTAIN':
      return 1.2
    default:
      return 45
  }
}

function recomputeOverviewWithDevices(
  overview: SmartHomeOverviewView,
  nextDevices: SmartHomeDeviceView[],
): SmartHomeOverviewView {
  let totalWatts = 0
  let onlineCount = 0
  for (const d of nextDevices) {
    if (d.online) onlineCount++
    if (d.deviceType.toUpperCase() !== 'POWER_METER') {
      totalWatts += Math.max(0, d.powerWatts)
    }
  }
  const roundedTotal = Math.round(totalWatts * 10) / 10
  const dailyKwh = Math.round(((roundedTotal * 8.5) / 1000) * 10) / 10
  const monthlyCost = Math.round(dailyKwh * 30 * 0.56 * 10) / 10
  return {
    ...overview,
    devices: nextDevices,
    energy: {
      ...overview.energy,
      totalPowerWatts: roundedTotal,
      estimatedDailyKwh: dailyKwh,
      estimatedMonthlyCostRmb: monthlyCost,
      onlineDeviceCount: onlineCount,
    },
  }
}

export function applyOptimisticDeviceCommand(
  overview: SmartHomeOverviewView | null,
  deviceKey: string,
  command: Record<string, unknown>,
): SmartHomeOverviewView | null {
  if (!overview) return overview
  let changed = false
  const nextDevices = overview.devices.map((dev) => {
    if (dev.deviceKey !== deviceKey || dev.sensitiveControl) return dev
    changed = true
    const nextState = { ...dev.state, ...command }
    return {
      ...dev,
      state: nextState,
      powerWatts: estimateOptimisticWatts(dev, nextState),
    }
  })
  return changed ? recomputeOverviewWithDevices(overview, nextDevices) : overview
}

export function mergeDeviceIntoOverview(
  overview: SmartHomeOverviewView | null,
  updatedDevice: SmartHomeDeviceView,
): SmartHomeOverviewView | null {
  if (!overview || !updatedDevice?.deviceKey) return overview
  const exists = overview.devices.some((d) => d.deviceKey === updatedDevice.deviceKey)
  const nextDevices = exists
    ? overview.devices.map((d) => (d.deviceKey === updatedDevice.deviceKey ? updatedDevice : d))
    : [...overview.devices, updatedDevice]
  return recomputeOverviewWithDevices(overview, nextDevices)
}

export function formatCountdown(executeAtIso: string, nowMs: number): string {
  const target = Date.parse(executeAtIso)
  if (!Number.isFinite(target)) return '即将执行'
  const diffSec = Math.max(0, Math.ceil((target - nowMs) / 1000))
  if (diffSec === 0) return '执行中'
  const hours = Math.floor(diffSec / 3600)
  const mins = Math.floor((diffSec % 3600) / 60)
  const secs = diffSec % 60
  if (hours > 0) {
    return `${hours}小时${String(mins).padStart(2, '0')}分`
  }
  return `${String(mins).padStart(2, '0')}分${String(secs).padStart(2, '0')}秒`
}
