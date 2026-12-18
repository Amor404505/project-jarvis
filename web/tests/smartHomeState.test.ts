import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyOptimisticDeviceCommand,
  formatCountdown,
  mergeDeviceIntoOverview,
} from '../src/utils/smartHomeState.ts'
import type { SmartHomeDeviceView, SmartHomeOverviewView } from '../src/types.ts'

function makeDevice(overrides: Partial<SmartHomeDeviceView> = {}): SmartHomeDeviceView {
  return {
    id: 1,
    deviceKey: 'living_main_light',
    name: '客厅主吸顶灯',
    deviceType: 'LIGHT',
    roomCode: 'living_room',
    adapterType: 'VIRTUAL',
    isVirtual: true,
    haEntityId: null,
    online: true,
    powerWatts: 24,
    sensitiveControl: false,
    enabled: true,
    state: { power: true, brightness: 80 },
    capabilities: { power: true },
    position3d: {},
    updatedAt: '2026-12-17T12:00:00Z',
    ...overrides,
  }
}

function makeOverview(): SmartHomeOverviewView {
  const d1 = makeDevice()
  const d2 = makeDevice({
    id: 2,
    deviceKey: 'living_ac',
    name: '客厅空调',
    deviceType: 'AC',
    powerWatts: 760,
    state: { power: true, targetTemp: 24 },
  })
  const d3 = makeDevice({
    id: 3,
    deviceKey: 'front_door_lock',
    name: '入户门锁',
    deviceType: 'DOOR_LOCK',
    powerWatts: 0.2,
    sensitiveControl: true,
    state: { locked: true },
  })
  return {
    rooms: [],
    devices: [d1, d2, d3],
    scenes: [],
    energy: {
      totalPowerWatts: 784.2,
      estimatedDailyKwh: 6.7,
      estimatedMonthlyCostRmb: 112.6,
      onlineDeviceCount: 3,
      virtualDeviceCount: 3,
      haDeviceCount: 0,
      byRoom: [],
      topDevices: [],
      anomalies: [],
      recentLogs: [],
    },
    activeFloorPlan: null,
    haConfig: {
      baseUrl: '',
      hasToken: false,
      tokenMask: null,
      enabled: false,
      verifySsl: true,
      syncIntervalSec: 30,
      lastSyncStatus: 'NOT_CONFIGURED',
      lastSyncMessage: null,
      lastSyncedAt: null,
      updatedAt: null,
    },
  }
}

test('applyOptimisticDeviceCommand updates target device without mutating siblings or sensitive devices', () => {
  const ov = makeOverview()
  const next = applyOptimisticDeviceCommand(ov, 'living_main_light', { power: false })
  assert.ok(next)
  assert.equal(next.devices[0].state.power, false)
  assert.equal(next.devices[1], ov.devices[1]) // untouched reference
  assert.ok(next.energy.totalPowerWatts < ov.energy.totalPowerWatts)

  // Sensitive device should not optimistically change state
  const sensitiveNext = applyOptimisticDeviceCommand(ov, 'front_door_lock', { locked: false })
  assert.equal(sensitiveNext, ov)
})

test('mergeDeviceIntoOverview replaces single authoritative device and recalculates total power', () => {
  const ov = makeOverview()
  const updated = makeDevice({ state: { power: false, brightness: 80 }, powerWatts: 0.4 })
  const merged = mergeDeviceIntoOverview(ov, updated)
  assert.ok(merged)
  assert.equal(merged.devices[0].state.power, false)
  assert.equal(merged.devices[1], ov.devices[1])
  assert.equal(merged.energy.totalPowerWatts, 760.6)
})

test('formatCountdown renders minutes and seconds cleanly', () => {
  const now = Date.parse('2026-12-17T12:00:00Z')
  assert.equal(formatCountdown('2026-12-17T12:05:30Z', now), '05分30秒')
  assert.equal(formatCountdown('2026-12-17T13:15:00Z', now), '1小时15分')
})
