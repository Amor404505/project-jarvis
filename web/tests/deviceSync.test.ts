import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDioramaMapsFromBackend,
  findBackendDeviceForDioramaDevice,
  findBackendDeviceForLight,
} from '../src/diorama/deviceSync.ts'
import type { FloorplanData } from '../src/diorama/types.ts'
import type { SmartHomeDeviceView } from '../src/types.ts'

function makeDev(overrides: Partial<SmartHomeDeviceView> = {}): SmartHomeDeviceView {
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
    state: { power: false, brightness: 45 },
    capabilities: {},
    position3d: {},
    updatedAt: '2026-12-19T12:00:00Z',
    ...overrides,
  }
}

const sampleFloorplan = {
  version: '1.0.0',
  meta: {
    name: 'test',
    units: 'm',
    wallHeight: 2.3,
    baseboardHeight: 0.1,
    slabThickness: 0.2,
    bounds: { minX: -5, maxX: 5, minZ: -5, maxZ: 5, width: 10, depth: 10, centerX: 0, centerZ: 0 },
    camera: { zoom: 50, azimuthDeg: 35, elevationDeg: 45 },
    colors: {
      wallSide: '#fff',
      wallCap: '#ccc',
      slabSide: '#333',
      baseboard: '#999',
      windowFrame: '#444',
      doorWood: '#888',
      glass: '#aaa',
      cream: '#eee',
      oak: '#bbb',
      morandiGrey: '#777',
    },
  },
  floors: [],
  walls: [],
  structures: [],
  rugs: [],
  furniture: [],
  rooms: [
    {
      id: 'living',
      name: '客厅',
      labelPos: [0, 0],
      lights: [
        {
          id: 'living_main',
          roomId: 'living',
          name: '客厅主灯',
          shortName: '主灯',
          fixtureType: 'ring_chandelier',
          lightKind: 'point',
          position: [0, 2, 0],
          color: '#fff',
          colorTempLabel: '3000K',
          intensityMax: 5,
          distance: 5,
          decay: 2,
          defaultOn: true,
          defaultBrightness: 80,
        },
        {
          id: 'living_strip',
          roomId: 'living',
          name: '客厅灯带',
          shortName: '灯带',
          fixtureType: 'led_strip',
          lightKind: 'point',
          position: [1, 2, 0],
          color: '#fff',
          colorTempLabel: '3000K',
          intensityMax: 4,
          distance: 4,
          decay: 2,
          defaultOn: true,
          defaultBrightness: 75,
        },
      ],
    },
    {
      id: 'bed_nw',
      name: '次卧（西北）',
      labelPos: [0, 0],
      lights: [
        {
          id: 'bed_nw',
          roomId: 'bed_nw',
          name: '次卧-西北',
          shortName: '西北卧',
          fixtureType: 'halo_dome',
          lightKind: 'point',
          position: [0, 2, 0],
          color: '#fff',
          colorTempLabel: '3000K',
          intensityMax: 4,
          distance: 4,
          decay: 2,
          defaultOn: false,
          defaultBrightness: 70,
        },
      ],
    },
    {
      id: 'master_bath',
      name: '主卫',
      labelPos: [0, 0],
      lights: [
        {
          id: 'master_bath',
          roomId: 'master_bath',
          name: '主卫灯',
          shortName: '主卫',
          fixtureType: 'vanity_light',
          lightKind: 'point',
          position: [0, 2, 0],
          color: '#fff',
          colorTempLabel: '3000K',
          intensityMax: 3,
          distance: 3,
          decay: 2,
          defaultOn: false,
          defaultBrightness: 78,
        },
      ],
    },
  ],
  devices: [
    { id: 'ac_living', roomId: 'living', name: '客厅空调', shortName: '客厅空调', category: 'climate', kind: 'ac', position: [0, 1, 0], defaultOn: false, defaultTemp: 25 },
    { id: 'ac_bed_nw', roomId: 'bed_nw', name: '西北空调', shortName: '西北空调', category: 'climate', kind: 'ac', position: [0, 1, 0], defaultOn: false, defaultTemp: 24 },
    { id: 'ac_bed_nm', roomId: 'bed_nm', name: '北中空调', shortName: '北中空调', category: 'climate', kind: 'ac', position: [0, 1, 0], defaultOn: false, defaultTemp: 24 },
    { id: 'curtain_living', roomId: 'living', name: '客厅纱帘', shortName: '客厅窗帘', category: 'curtain', kind: 'curtain', position: [0, 1, 0], defaultPosition: 40 },
    { id: 'lock_entry', roomId: 'entry', name: '入户门锁', shortName: '入户门锁', category: 'security', kind: 'lock', position: [0, 1, 0], defaultOn: true },
    { id: 'app_washer', roomId: 'terrace', name: '滚筒洗衣机', shortName: '洗衣机', category: 'appliance', kind: 'appliance', position: [0, 1, 0], defaultOn: false },
  ],
} as FloorplanData

test('buildDioramaMapsFromBackend syncs lights, switches, AC, curtains, lock, and washer accurately', () => {
  const backendDevices: SmartHomeDeviceView[] = [
    makeDev({ deviceKey: 'living_main_light', roomCode: 'living_room', deviceType: 'LIGHT', state: { power: false, brightness: 35 } }),
    makeDev({ deviceKey: 'study_esports_light', roomCode: 'esports_study', deviceType: 'LIGHT', state: { power: true, brightness: 62 } }),
    makeDev({ deviceKey: 'master_bath_switch', roomCode: 'master_bathroom', deviceType: 'SWITCH', state: { power: true } }),
    makeDev({ deviceKey: 'living_ac', roomCode: 'living_room', deviceType: 'AC', state: { power: true, targetTemp: 22, mode: 'heat' } }),
    makeDev({ deviceKey: 'study_ac', roomCode: 'esports_study', deviceType: 'AC', state: { power: true, targetTemp: 23, mode: 'cool' } }),
    makeDev({ deviceKey: 'living_curtain', roomCode: 'living_room', deviceType: 'CURTAIN', state: { position: 90 } }),
    makeDev({ deviceKey: 'front_door_lock', roomCode: 'entryway', deviceType: 'DOOR_LOCK', sensitiveControl: true, state: { locked: false } }),
    makeDev({ deviceKey: 'terrace_washer', roomCode: 'terrace', deviceType: 'WASHER', state: { power: true } }),
  ]

  const maps = buildDioramaMapsFromBackend(sampleFloorplan, backendDevices)

  assert.deepEqual(maps.lightingMap.living_main, { on: false, brightness: 35 })
  assert.deepEqual(maps.lightingMap.living_strip, { on: false, brightness: 35 })
  assert.deepEqual(maps.lightingMap.bed_nw, { on: true, brightness: 62 })
  assert.deepEqual(maps.lightingMap.master_bath, { on: true, brightness: 85 })
  assert.deepEqual(maps.acMap.ac_living, { on: true, temp: 22, mode: 'heat' })
  assert.deepEqual(maps.acMap.ac_bed_nw, { on: true, temp: 23, mode: 'cool' })
  // Unmapped room AC stays at default and does NOT steal another room's AC
  assert.deepEqual(maps.acMap.ac_bed_nm, { on: false, temp: 24, mode: 'cool' })
  assert.deepEqual(maps.curtainMap.curtain_living, { position: 90 })
  assert.deepEqual(maps.genericMap.lock_entry, { on: true, locked: false })
  assert.deepEqual(maps.genericMap.app_washer, { on: true })

  assert.equal(findBackendDeviceForLight('bed_nw', sampleFloorplan, backendDevices)?.deviceKey, 'study_esports_light')
  assert.equal(findBackendDeviceForLight('master_bath', sampleFloorplan, backendDevices)?.deviceKey, 'master_bath_switch')
  assert.equal(findBackendDeviceForDioramaDevice('curtain_living', sampleFloorplan, backendDevices)?.deviceKey, 'living_curtain')
  assert.equal(findBackendDeviceForDioramaDevice('lock_entry', sampleFloorplan, backendDevices)?.deviceKey, 'front_door_lock')
  assert.equal(findBackendDeviceForDioramaDevice('ac_bed_nm', sampleFloorplan, backendDevices), undefined)
})
