import type { SmartHomeDeviceView } from '../types'
import type {
  AcMap,
  CurtainMap,
  FloorplanData,
  GenericDeviceMap,
  LightingMap,
  ScenePresetId,
} from './types'

export const BACKEND_ROOM_TO_DIORAMA: Record<string, string> = {
  living_room: 'living',
  dining_room: 'dining',
  kitchen: 'kitchen',
  master_bedroom: 'master_bed',
  south_bedroom: 'bed_sm',
  north_mid_bedroom: 'bed_nm',
  esports_study: 'bed_nw',
  master_bathroom: 'master_bath',
  guest_bathroom: 'guest_bath',
  entryway: 'entry',
  terrace: 'terrace',
}

export const CONTROL_FILTER_TO_DIORAMA: Record<string, string> = {
  ...BACKEND_ROOM_TO_DIORAMA,
  other_bedrooms: 'bed_nm',
  bathrooms: 'master_bath',
  entry_terrace: 'entry',
}

export const LIGHT_ID_TO_DEVICE_KEY: Record<string, string> = {
  living_main: 'living_main_light',
  living_strip: 'living_main_light',
  dining_pendant: 'dining_light',
  master_bed: 'master_bed_light',
  bed_nw: 'study_esports_light',
  bed_nm: 'north_mid_light',
  bed_sm: 'south_bed_light',
  kitchen: 'kitchen_light',
  master_bath: 'master_bath_switch',
  guest_bath: 'guest_bath_switch',
  entry: 'entry_light',
}

export const DEVICE_ID_TO_BACKEND_KEY: Record<string, string> = {
  ac_living: 'living_ac',
  ac_master: 'master_bed_ac',
  ac_bed_nw: 'study_ac',
  curtain_living: 'living_curtain',
  curtain_master: 'master_bed_curtain',
  curtain_bed_nw: 'study_curtain',
  lock_entry: 'front_door_lock',
  app_washer: 'terrace_washer',
}

export const DIORAMA_SCENE_TO_BACKEND_KEY: Partial<Record<ScenePresetId, string>> = {
  home: 'home_arrive',
  cinema: 'cinema_mode',
  sleep: 'sleep_mode',
  all_off: 'all_off',
}

export function isBackendDeviceOn(dev: SmartHomeDeviceView): boolean {
  return Boolean(dev.state?.power ?? dev.state?.on)
}

function normalizeAcMode(raw: unknown): 'cool' | 'heat' | 'fan' {
  const s = String(raw ?? 'cool').toLowerCase()
  if (s === 'heat') return 'heat'
  if (s === 'fan') return 'fan'
  return 'cool'
}

export function findBackendDeviceForLight(
  lightId: string,
  floorplan: FloorplanData,
  devices: SmartHomeDeviceView[],
): SmartHomeDeviceView | undefined {
  if (!devices.length) return undefined

  const mappedKey = LIGHT_ID_TO_DEVICE_KEY[lightId]
  if (mappedKey) {
    const exact = devices.find((d) => d.deviceKey === mappedKey)
    if (exact) return exact
  }

  const byKey = devices.find((d) => d.deviceKey === lightId)
  if (byKey) return byKey

  const room = floorplan.rooms.find((r) => r.lights.some((l) => l.id === lightId))
  if (!room) return undefined

  const byRoomLight = devices.find(
    (d) =>
      BACKEND_ROOM_TO_DIORAMA[d.roomCode] === room.id &&
      (d.deviceType === 'LIGHT' ||
        ((room.id === 'master_bath' || room.id === 'guest_bath') && d.deviceType === 'SWITCH')),
  )
  return byRoomLight
}

export function findBackendDeviceForDioramaDevice(
  devId: string,
  floorplan: FloorplanData,
  devices: SmartHomeDeviceView[],
): SmartHomeDeviceView | undefined {
  if (!devices.length) return undefined

  const mappedKey = DEVICE_ID_TO_BACKEND_KEY[devId]
  if (mappedKey) {
    const exact = devices.find((d) => d.deviceKey === mappedKey)
    if (exact) return exact
  }

  const byKey = devices.find((d) => d.deviceKey === devId)
  if (byKey) return byKey

  const spec = (floorplan.devices ?? []).find((d) => d.id === devId)
  if (!spec) return undefined

  if (spec.kind === 'lock') {
    return devices.find((d) => d.deviceType === 'DOOR_LOCK')
  }
  if (spec.kind === 'light' && spec.lightId) {
    return findBackendDeviceForLight(spec.lightId, floorplan, devices)
  }
  if (spec.kind === 'ac') {
    return devices.find(
      (d) => d.deviceType === 'AC' && BACKEND_ROOM_TO_DIORAMA[d.roomCode] === spec.roomId,
    )
  }
  if (spec.kind === 'curtain') {
    return devices.find(
      (d) => d.deviceType === 'CURTAIN' && BACKEND_ROOM_TO_DIORAMA[d.roomCode] === spec.roomId,
    )
  }
  if (spec.id === 'app_washer') {
    return devices.find((d) => d.deviceType === 'WASHER')
  }
  return undefined
}

export function buildDioramaMapsFromBackend(
  floorplan: FloorplanData,
  devices: SmartHomeDeviceView[],
  fallback?: {
    lightingMap?: LightingMap
    acMap?: AcMap
    curtainMap?: CurtainMap
    genericMap?: GenericDeviceMap
  },
): {
  lightingMap: LightingMap
  acMap: AcMap
  curtainMap: CurtainMap
  genericMap: GenericDeviceMap
} {
  const lightingMap: LightingMap = {}
  for (const r of floorplan.rooms) {
    for (const l of r.lights) {
      const fb = fallback?.lightingMap?.[l.id] ?? {
        on: l.defaultOn,
        brightness: l.defaultBrightness,
      }
      const match = findBackendDeviceForLight(l.id, floorplan, devices)
      if (match) {
        const on = isBackendDeviceOn(match)
        const rawBrightness =
          match.deviceType === 'SWITCH'
            ? on
              ? 85
              : 0
            : Number(match.state?.brightness ?? fb.brightness)
        lightingMap[l.id] = {
          on,
          brightness: Number.isFinite(rawBrightness)
            ? Math.max(0, Math.min(100, Math.round(rawBrightness)))
            : fb.brightness,
        }
      } else {
        lightingMap[l.id] = fb
      }
    }
  }

  const acMap: AcMap = {}
  const curtainMap: CurtainMap = {}
  const genericMap: GenericDeviceMap = {}

  for (const d of floorplan.devices ?? []) {
    if (d.kind === 'ac') {
      const fb = fallback?.acMap?.[d.id] ?? {
        on: Boolean(d.defaultOn),
        temp: d.defaultTemp ?? 25,
        mode: 'cool' as const,
      }
      const match = findBackendDeviceForDioramaDevice(d.id, floorplan, devices)
      if (match) {
        const rawTemp = Number(match.state?.targetTemp ?? fb.temp)
        acMap[d.id] = {
          on: isBackendDeviceOn(match),
          temp: Number.isFinite(rawTemp) ? Math.max(16, Math.min(30, Math.round(rawTemp))) : fb.temp,
          mode: normalizeAcMode(match.state?.mode),
        }
      } else {
        acMap[d.id] = fb
      }
    } else if (d.kind === 'curtain') {
      const fb = fallback?.curtainMap?.[d.id] ?? { position: d.defaultPosition ?? 40 }
      const match = findBackendDeviceForDioramaDevice(d.id, floorplan, devices)
      if (match) {
        const rawPos = Number(match.state?.position ?? fb.position)
        curtainMap[d.id] = {
          position: Number.isFinite(rawPos) ? Math.max(0, Math.min(100, Math.round(rawPos))) : fb.position,
        }
      } else {
        curtainMap[d.id] = fb
      }
    } else if (d.kind === 'lock') {
      const fb = fallback?.genericMap?.[d.id] ?? { on: false, locked: true }
      const match = findBackendDeviceForDioramaDevice(d.id, floorplan, devices)
      if (match) {
        const locked = Boolean(match.state?.locked ?? true)
        genericMap[d.id] = { on: !locked, locked }
      } else {
        genericMap[d.id] = fb
      }
    } else if (d.kind === 'appliance' || d.kind === 'speaker' || d.kind === 'camera') {
      const fb = fallback?.genericMap?.[d.id] ?? { on: Boolean(d.defaultOn) }
      const match = findBackendDeviceForDioramaDevice(d.id, floorplan, devices)
      if (match) {
        genericMap[d.id] = { on: isBackendDeviceOn(match) }
      } else {
        genericMap[d.id] = fb
      }
    }
  }

  return { lightingMap, acMap, curtainMap, genericMap }
}

export function getUniqueBackendLightDevices(
  floorplan: FloorplanData,
  devices: SmartHomeDeviceView[],
): SmartHomeDeviceView[] {
  const seen = new Set<string>()
  const out: SmartHomeDeviceView[] = []
  for (const r of floorplan.rooms) {
    for (const l of r.lights) {
      const dev = findBackendDeviceForLight(l.id, floorplan, devices)
      if (dev && !seen.has(dev.deviceKey)) {
        seen.add(dev.deviceKey)
        out.push(dev)
      }
    }
  }
  return out
}
