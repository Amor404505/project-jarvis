import type { HomeFloorPlanView, SmartHomeDeviceView } from '../types.ts'
import { pointInPolygon, solveClosedRoomRegions, type SolvedPolygonRegion } from './roomPolygonSolver.ts'
import { SAMPLE_FLOOR_PLAN_LAYOUT } from './sampleFloorPlan.ts'
import type { FloorPlanLayout } from './types.ts'
import type {
  UnifiedDeviceBinding,
  UnifiedHouseFurniture,
  UnifiedHouseModel,
  UnifiedHouseRoom,
  UnifiedHouseStruct,
  UnifiedHouseWall,
  UnifiedOpeningType,
  UnifiedWallOpening,
} from './unifiedHouseSchema.ts'

export interface HouseSpecRaw {
  name?: string
  height?: number
  north?: number
  walls?: Array<{
    a: [number, number]
    b: [number, number]
    t?: number
    bearing?: boolean
    openings?: Array<{
      type?: string
      from: number
      to: number
      sill?: number
      head?: number
      hinge?: 'from' | 'to'
      into?: [number, number]
      entry?: boolean
    }>
  }>
  rooms?: Array<{
    at: [number, number]
    name?: string
    mat?: string
    wallMat?: string
    area?: number
    tile?: Record<string, unknown>
    ceil?: Record<string, unknown>
  }>
  structs?: Array<{
    kind?: string
    at: [number, number]
    w?: number
    d?: number
    rot?: number
  }>
  furniture?: Array<{
    id?: string
    key: string
    at: [number, number]
    rot?: number
    w?: number
    d?: number
    h?: number
    z?: number
    color?: string
    kit?: Record<string, unknown>
    cab?: Record<string, unknown>
    opt?: Record<string, unknown>
  }>
}

export interface PlanV2Raw {
  version: number
  name?: string
  height?: number
  north?: number
  nodes: Array<{ id: string; x: number; y: number }>
  walls: Array<{ id?: string; a: string; b: string; t?: number; bearing?: boolean; status?: string }>
  openings?: Array<{
    id?: string
    wall: string
    type?: string
    s?: number
    e?: number
    w?: number
    at?: number
    sill?: number
    head?: number
    hinge?: 'from' | 'to'
    entry?: boolean
  }>
  rooms?: Array<{
    id?: string
    x: number
    y: number
    name?: string
    mat?: string
    wallMat?: string
    tile?: Record<string, unknown>
    ceil?: Record<string, unknown>
  }>
  structs?: Array<{ id?: string; kind?: string; x: number; y: number; w?: number; d?: number; rot?: number }>
  furniture?: Array<{
    id?: string
    key?: string
    type?: string
    x: number
    y: number
    z?: number
    rot?: number
    w?: number
    d?: number
    h?: number
    color?: string
    kit?: Record<string, unknown>
    cab?: Record<string, unknown>
    opt?: Record<string, unknown>
  }>
}

const DEFAULT_FURNITURE_DIMS_MM: Record<string, { w: number; d: number; h: number }> = {
  bed18: { w: 1800, d: 2100, h: 1080 },
  bed15: { w: 1500, d: 2050, h: 1050 },
  bed12: { w: 1200, d: 2000, h: 1000 },
  bed20: { w: 2000, d: 2200, h: 1100 },
  nightstand: { w: 500, d: 420, h: 520 },
  wardrobe: { w: 2000, d: 600, h: 2200 },
  cabWardrobe: { w: 2000, d: 600, h: 2200 },
  cabSlide: { w: 2000, d: 650, h: 2200 },
  sofa: { w: 2400, d: 950, h: 820 },
  lSofa: { w: 2800, d: 1750, h: 820 },
  armchair: { w: 850, d: 850, h: 820 },
  coffeeTable: { w: 1300, d: 720, h: 420 },
  roundCoffee: { w: 900, d: 900, h: 420 },
  tvCabinet: { w: 2200, d: 420, h: 520 },
  cabTV: { w: 2200, d: 400, h: 480 },
  diningTable: { w: 1600, d: 900, h: 760 },
  roundTable: { w: 1300, d: 1300, h: 760 },
  chair: { w: 460, d: 520, h: 820 },
  sideboard: { w: 1600, d: 420, h: 880 },
  kitchenIsland: { w: 1800, d: 900, h: 900 },
  barStool: { w: 400, d: 400, h: 680 },
  counter: { w: 2100, d: 600, h: 860 },
  lCounter: { w: 2200, d: 1700, h: 860 },
  uCounter: { w: 2700, d: 2100, h: 860 },
  fridge: { w: 700, d: 700, h: 1820 },
  fridgeDouble: { w: 910, d: 720, h: 1850 },
  shoeCabinet: { w: 1400, d: 380, h: 1120 },
  rug: { w: 2600, d: 1900, h: 20 },
  roundRug: { w: 2000, d: 2000, h: 20 },
  curtain: { w: 2400, d: 160, h: 2350 },
  sheer: { w: 2400, d: 120, h: 2350 },
  toilet: { w: 420, d: 700, h: 780 },
  vanity: { w: 950, d: 480, h: 820 },
  doubleVanity: { w: 1400, d: 550, h: 820 },
  shower: { w: 950, d: 950, h: 2100 },
  showerSet: { w: 700, d: 220, h: 1950 },
  bathtub: { w: 1650, d: 780, h: 580 },
  freeTub: { w: 1700, d: 800, h: 600 },
  washer: { w: 600, d: 600, h: 860 },
  dryer: { w: 600, d: 620, h: 860 },
  acWall: { w: 920, d: 240, h: 300 },
  acFloor: { w: 460, d: 420, h: 1740 },
  acOutdoor: { w: 850, d: 320, h: 620 },
  gasHeater: { w: 380, d: 200, h: 620 },
  waterHeater: { w: 800, d: 450, h: 450 },
  bathHeater: { w: 340, d: 340, h: 120 },
  plant: { w: 520, d: 520, h: 1250 },
  bigPlant: { w: 720, d: 720, h: 1550 },
  smallPlant: { w: 300, d: 300, h: 480 },
  desk: { w: 1400, d: 650, h: 750 },
  lDesk: { w: 1600, d: 1400, h: 750 },
  officeChair: { w: 600, d: 600, h: 980 },
  gamingChair: { w: 660, d: 660, h: 1220 },
  bookshelf: { w: 1200, d: 360, h: 1850 },
  outdoorSet: { w: 1600, d: 1200, h: 750 },
  outdoorBench: { w: 1400, d: 520, h: 820 },
}

const DEFAULT_ELEVATION_MM: Record<string, number> = {
  acWall: 2100,
  gasHeater: 1450,
  waterHeater: 1850,
  bathHeater: 2450,
  wallTV: 950,
  mirrorCabinet: 1250,
  curtain: 0,
  sheer: 0,
}

export function inferRoomSemantic(name: string, idx: number, x: number, z: number, totalW: number, totalD: number): {
  roomCode: string
  roomType: string
  defaultFloor: string
} {
  const n = name.trim()
  if (/客厅/.test(n)) return { roomCode: 'living_room', roomType: 'living', defaultFloor: 'marble' }
  if (/餐厅/.test(n)) return { roomCode: 'dining_room', roomType: 'dining', defaultFloor: 'marble' }
  if (/厨房/.test(n)) return { roomCode: 'kitchen', roomType: 'kitchen', defaultFloor: 'bath' }
  if (/玄关|门厅/.test(n)) return { roomCode: 'entryway', roomType: 'entryway', defaultFloor: 'marble' }
  if (/露台|阳台/.test(n)) return { roomCode: 'terrace', roomType: 'terrace', defaultFloor: 'deck' }
  if (/主卫/.test(n)) return { roomCode: 'master_bathroom', roomType: 'bathroom', defaultFloor: 'bath' }
  if (/客卫|公卫|卫/.test(n)) {
    const code = /淋浴/.test(n) ? 'guest_bathroom_shower' : 'guest_bathroom'
    return { roomCode: code, roomType: 'bathroom', defaultFloor: 'bath' }
  }
  if (/主卧/.test(n)) return { roomCode: 'master_bedroom', roomType: 'bedroom', defaultFloor: 'walnut' }
  if (/书房|电竞/.test(n)) return { roomCode: 'esports_study', roomType: 'study', defaultFloor: 'oak' }
  if (/次卧.*西北|西北.*次卧/.test(n)) return { roomCode: 'esports_study', roomType: 'study', defaultFloor: 'oak' }
  if (/次卧.*北中|北中.*次卧|北卧/.test(n)) return { roomCode: 'north_mid_bedroom', roomType: 'bedroom', defaultFloor: 'oak' }
  if (/次卧.*南中|南中.*次卧|南次卧/.test(n)) return { roomCode: 'south_bedroom', roomType: 'bedroom', defaultFloor: 'oak' }
  if (/次卧|卧室/.test(n)) {
    if (z < totalD * 0.45 && x < totalW * 0.35) return { roomCode: 'esports_study', roomType: 'bedroom', defaultFloor: 'oak' }
    if (z < totalD * 0.45) return { roomCode: 'north_mid_bedroom', roomType: 'bedroom', defaultFloor: 'oak' }
    return { roomCode: 'south_bedroom', roomType: 'bedroom', defaultFloor: 'oak' }
  }
  return { roomCode: `room_${idx + 1}`, roomType: 'room', defaultFloor: 'oak' }
}

function mapOpeningType(rawType?: string): UnifiedOpeningType {
  switch ((rawType || 'door').trim()) {
    case 'double':
    case 'double_door':
      return 'double_door'
    case 'sliding':
    case 'folding':
    case 'pocket':
    case 'sliding_door':
      return 'sliding_door'
    case 'hole':
    case 'opening':
      return 'opening'
    case 'floorWindow':
    case 'floor_window':
      return 'floor_window'
    case 'highWindow':
    case 'high_window':
      return 'high_window'
    case 'bay':
    case 'bayInner':
    case 'bay_window':
      return 'bay_window'
    case 'glassWall':
    case 'glass_wall':
      return 'glass_wall'
    case 'window':
    case 'slideWindow':
      return 'window'
    default:
      return 'door'
  }
}

function normalizeMaterialName(mat?: string, fallback = 'oak'): string {
  if (!mat) return fallback
  return mat.trim()
}

function computePolygonBounds(walls: Array<{ x1: number; z1: number; x2: number; z2: number }>) {
  let minX = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxZ = -Infinity
  for (const w of walls) {
    minX = Math.min(minX, w.x1, w.x2)
    minZ = Math.min(minZ, w.z1, w.z2)
    maxX = Math.max(maxX, w.x1, w.x2)
    maxZ = Math.max(maxZ, w.z1, w.z2)
  }
  if (!Number.isFinite(minX)) return { minX: 0, minZ: 0, maxX: 12, maxZ: 12 }
  return { minX, minZ, maxX, maxZ }
}

function assignRoomForPoint(
  x: number,
  z: number,
  rooms: UnifiedHouseRoom[],
): { roomId: string; roomCode: string } {
  for (const rm of rooms) {
    if (rm.polygon.length >= 3 && pointInPolygon(x, z, rm.polygon)) {
      // 若多个标签同属同一开放区域，取中心距离最近者
      const candidates = rooms.filter((r) => r.polygon.length >= 3 && pointInPolygon(x, z, r.polygon))
      if (candidates.length <= 1) return { roomId: rm.roomId, roomCode: rm.roomCode }
      let best = candidates[0]
      let bestD = Infinity
      for (const c of candidates) {
        const d = Math.hypot(x - c.center.x, z - c.center.z)
        if (d < bestD) {
          bestD = d
          best = c
        }
      }
      return { roomId: best.roomId, roomCode: best.roomCode }
    }
  }
  let best = rooms[0]
  let bestD = Infinity
  for (const r of rooms) {
    const d = Math.hypot(x - r.center.x, z - r.center.z)
    if (d < bestD) {
      bestD = d
      best = r
    }
  }
  return best ? { roomId: best.roomId, roomCode: best.roomCode } : { roomId: 'living_room', roomCode: 'living_room' }
}

function matchFurnitureForDevice(
  dev: SmartHomeDeviceView,
  furniture: UnifiedHouseFurniture[],
): UnifiedHouseFurniture | undefined {
  const t = dev.deviceType.toUpperCase()
  const roomFurn = furniture.filter((f) => f.roomCode === dev.roomCode || dev.roomCode.startsWith(f.roomCode))
  const pool = roomFurn.length > 0 ? roomFurn : furniture
  if (t === 'AC') return pool.find((f) => f.modelKey === 'acWall' || f.modelKey === 'acFloor')
  if (t === 'TV') return pool.find((f) => f.modelKey === 'tvCabinet' || f.modelKey === 'wallTV')
  if (t === 'WASHER') return pool.find((f) => f.modelKey === 'washer' || f.modelKey === 'dryer')
  if (t === 'CURTAIN') return pool.find((f) => f.modelKey === 'curtain' || f.modelKey === 'sheer')
  return undefined
}

export function reconcileDeviceBindings(
  rooms: UnifiedHouseRoom[],
  furniture: UnifiedHouseFurniture[],
  devices: SmartHomeDeviceView[],
  prevBindings: UnifiedDeviceBinding[] = [],
): UnifiedDeviceBinding[] {
  const prevMap = new Map(prevBindings.map((b) => [b.deviceKey, b]))
  const furnMap = new Map(furniture.map((f) => [f.furnitureId, f]))
  const roomByCode = new Map<string, UnifiedHouseRoom>()
  for (const r of rooms) {
    if (!roomByCode.has(r.roomCode)) roomByCode.set(r.roomCode, r)
  }

  return devices.map((dev) => {
    const prev = prevMap.get(dev.deviceKey)
    const matchedRoom =
      roomByCode.get(dev.roomCode) ??
      rooms.find((r) => r.roomCode.startsWith(dev.roomCode) || dev.roomCode.startsWith(r.roomCode)) ??
      rooms[0]

    // 1. 若设备关联了具体家具实例且家具仍在，设备坐标严格跟随家具位置变化（场景 A: 移动家具/家电）
    const linkedFurn = prev?.furnitureId ? furnMap.get(prev.furnitureId) : matchFurnitureForDevice(dev, furniture)
    if (linkedFurn) {
      const t = dev.deviceType.toUpperCase()
      const yOffset =
        t === 'CURTAIN'
          ? 2.25
          : t === 'TV'
            ? 1.05
            : t === 'WASHER'
              ? 0.45
              : linkedFurn.modelKey === 'acWall'
                ? 2.15
                : linkedFurn.modelKey === 'acFloor'
                  ? 0.9
                  : linkedFurn.position.y + 0.5
      return {
        deviceKey: dev.deviceKey,
        homeAssistantEntityId: dev.haEntityId,
        deviceType: dev.deviceType,
        roomCode: matchedRoom?.roomCode ?? dev.roomCode,
        roomId: matchedRoom?.roomId ?? dev.roomCode,
        furnitureId: linkedFurn.furnitureId,
        position: {
          x: Math.round(linkedFurn.position.x * 1000) / 1000,
          y: Math.round(yOffset * 1000) / 1000,
          z: Math.round(linkedFurn.position.z * 1000) / 1000,
          rotY: linkedFurn.rotationY,
        },
        mountType:
          (dev.position3d?.mountType as UnifiedDeviceBinding['mountType'] | undefined) ??
          (t === 'CURTAIN' ? 'window' : t === 'WASHER' ? 'floor' : 'wall'),
        assetKey: typeof dev.position3d?.assetKey === 'string' ? dev.position3d.assetKey : undefined,
        displayConfig: prev?.displayConfig ?? { showPin: true },
      }
    }

    // 2. 其余设备（吸顶灯、门锁、传感器等）：优先保留房间语义中心或既有有效坐标
    const t = dev.deviceType.toUpperCase()
    const mountType =
      (dev.position3d?.mountType as UnifiedDeviceBinding['mountType'] | undefined) ??
      (t === 'LIGHT' ? 'ceiling' : t === 'DOOR_LOCK' ? 'door' : 'wall')

    const devX = typeof dev.position3d?.x === 'number' ? dev.position3d.x : undefined
    const devZ = typeof dev.position3d?.z === 'number' ? dev.position3d.z : undefined
    const inRoomBounds =
      matchedRoom &&
      devX !== undefined &&
      devZ !== undefined &&
      devX >= matchedRoom.bounds.x - 0.5 &&
      devX <= matchedRoom.bounds.x + matchedRoom.bounds.w + 0.5 &&
      devZ >= matchedRoom.bounds.z - 0.5 &&
      devZ <= matchedRoom.bounds.z + matchedRoom.bounds.d + 0.5

    const rx = inRoomBounds && devX !== undefined ? devX : (matchedRoom?.center.x ?? prev?.position.x ?? 4)
    const rz = inRoomBounds && devZ !== undefined ? devZ : (matchedRoom?.center.z ?? prev?.position.z ?? 4)
    const ry =
      typeof dev.position3d?.y === 'number'
        ? dev.position3d.y
        : t === 'LIGHT'
          ? 2.48
          : t === 'DOOR_LOCK'
            ? 1.15
            : t === 'CAMERA'
              ? 2.35
              : 1.3

    return {
      deviceKey: dev.deviceKey,
      homeAssistantEntityId: dev.haEntityId,
      deviceType: dev.deviceType,
      roomCode: matchedRoom?.roomCode ?? dev.roomCode,
      roomId: matchedRoom?.roomId ?? dev.roomCode,
      furnitureId: null,
      position: {
        x: Math.round(rx * 1000) / 1000,
        y: Math.round(ry * 1000) / 1000,
        z: Math.round(rz * 1000) / 1000,
        rotY: typeof dev.position3d?.rotY === 'number' ? dev.position3d.rotY : 0,
      },
      mountType,
      assetKey: typeof dev.position3d?.assetKey === 'string' ? dev.position3d.assetKey : undefined,
      displayConfig: prev?.displayConfig ?? { showPin: true },
    }
  })
}

export function importHouseSpecToUnified(
  spec: HouseSpecRaw,
  devices: SmartHomeDeviceView[] = [],
  prevBindings: UnifiedDeviceBinding[] = [],
): UnifiedHouseModel {
  const rawWalls = spec.walls ?? []
  const wallHeight = Math.max(2.2, (spec.height ?? 2800) / 1000)

  // 计算整体坐标偏移，归一化左上角到 (0, 0)
  let minMmX = Infinity
  let minMmY = Infinity
  let maxMmX = -Infinity
  let maxMmY = -Infinity
  for (const w of rawWalls) {
    minMmX = Math.min(minMmX, w.a[0], w.b[0])
    minMmY = Math.min(minMmY, w.a[1], w.b[1])
    maxMmX = Math.max(maxMmX, w.a[0], w.b[0])
    maxMmY = Math.max(maxMmY, w.a[1], w.b[1])
  }
  if (!Number.isFinite(minMmX)) {
    minMmX = 0
    minMmY = 0
    maxMmX = 12000
    maxMmY = 12000
  }
  const ox = minMmX / 1000
  const oz = minMmY / 1000
  const widthMeters = Math.round(((maxMmX - minMmX) / 1000) * 1000) / 1000
  const depthMeters = Math.round(((maxMmY - minMmY) / 1000) * 1000) / 1000

  const walls: UnifiedHouseWall[] = rawWalls.map((w, idx) => {
    const x1 = Math.round((w.a[0] / 1000 - ox) * 1000) / 1000
    const z1 = Math.round((w.a[1] / 1000 - oz) * 1000) / 1000
    const x2 = Math.round((w.b[0] / 1000 - ox) * 1000) / 1000
    const z2 = Math.round((w.b[1] / 1000 - oz) * 1000) / 1000
    const dx = x2 - x1
    const dz = z2 - z1
    const len = Math.hypot(dx, dz)
    const isHorizontal = Math.abs(dx) >= Math.abs(dz)
    const baseCoord = isHorizontal ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1])
    const thickness = Math.max(0.08, (w.t ?? 120) / 1000)

    let parapetHeight: number | undefined
    const openings: UnifiedWallOpening[] = []
    for (let oi = 0; oi < (w.openings ?? []).length; oi++) {
      const op = w.openings![oi]
      const mappedType = mapOpeningType(op.type)
      const sillM = Math.max(0, (op.sill ?? (mappedType === 'window' ? 900 : mappedType === 'high_window' ? 1400 : 0)) / 1000)
      const headM = Math.min(wallHeight, (op.head ?? (mappedType.includes('door') ? 2150 : 2400)) / 1000)
      const opStartMm = Math.min(op.from, op.to)
      const opEndMm = Math.max(op.from, op.to)
      const rawOffset = (opStartMm - baseCoord) / 1000
      const opWidth = Math.max(0.25, (opEndMm - opStartMm) / 1000)

      // 处理露台/栏板洞口（hole + sill >= 0.9）
      if (mappedType === 'opening' && sillM >= 0.9 && opWidth >= len * 0.72) {
        parapetHeight = sillM
        continue
      }

      // 将反向墙的 offset 对齐到从 (x1,z1) 到 (x2,z2) 的起点
      const wallForward = isHorizontal ? w.b[0] >= w.a[0] : w.b[1] >= w.a[1]
      const offset = wallForward ? Math.max(0, rawOffset) : Math.max(0, len - rawOffset - opWidth)

      openings.push({
        id: `op_${idx}_${oi}`,
        type: mappedType,
        offset: Math.round(offset * 1000) / 1000,
        width: Math.round(opWidth * 1000) / 1000,
        height: Math.max(0.4, Math.round((headM - sillM) * 1000) / 1000),
        sillHeight: Math.round(sillM * 1000) / 1000,
        hinge: op.hinge ?? 'from',
        entry: Boolean(op.entry),
      })
    }

    return {
      wallId: `wall_${idx + 1}`,
      floorId: 'f1',
      x1,
      z1,
      x2,
      z2,
      height: wallHeight,
      thickness,
      bearing: w.bearing ?? thickness >= 0.18,
      exterior: thickness >= 0.18,
      material: 'latexWhite',
      parapetHeight,
      openings,
    }
  })

  // 求解闭合房间多边形
  const solvedRegions: SolvedPolygonRegion[] = solveClosedRoomRegions(walls)
  const regionFloorOwner = new Set<number>()

  const rawRooms = spec.rooms ?? []
  const rooms: UnifiedHouseRoom[] = rawRooms.map((rm, idx) => {
    const px = rm.at[0] / 1000 - ox
    const pz = rm.at[1] / 1000 - oz
    const name = (rm.name || `房间 ${idx + 1}`).trim()
    const semantic = inferRoomSemantic(name, idx, px, pz, widthMeters, depthMeters)

    // 在最小匹配区域中选面积最小的闭合环（最贴合该房间，而不是外包大环）
    let matchedIdx = -1
    let bestArea = Infinity
    for (let ri = 0; ri < solvedRegions.length; ri++) {
      if (pointInPolygon(px, pz, solvedRegions[ri].polygon) && solvedRegions[ri].areaSqm < bestArea) {
        bestArea = solvedRegions[ri].areaSqm
        matchedIdx = ri
      }
    }

    const region = matchedIdx >= 0 ? solvedRegions[matchedIdx] : null
    const renderFloor = matchedIdx >= 0 ? !regionFloorOwner.has(matchedIdx) : true
    if (matchedIdx >= 0) regionFloorOwner.add(matchedIdx)

    const fallbackW = 2.8
    const fallbackD = 2.8
    const bounds = region
      ? region.bounds
      : { x: Math.max(0, px - fallbackW / 2), z: Math.max(0, pz - fallbackD / 2), w: fallbackW, d: fallbackD }
    const poly: Array<[number, number]> = region
      ? region.polygon
      : [
          [bounds.x, bounds.z],
          [bounds.x + bounds.w, bounds.z],
          [bounds.x + bounds.w, bounds.z + bounds.d],
          [bounds.x, bounds.z + bounds.d],
        ]

    return {
      roomId: `${semantic.roomCode}_${idx + 1}`,
      roomCode: semantic.roomCode,
      name,
      roomType: semantic.roomType,
      floorId: 'f1',
      areaSqm: rm.area ?? (region ? region.areaSqm : Math.round(bounds.w * bounds.d * 100) / 100),
      center: { x: Math.round(px * 1000) / 1000, z: Math.round(pz * 1000) / 1000 },
      bounds,
      polygon: poly,
      renderFloor,
      floorMaterial: normalizeMaterialName(rm.mat, semantic.defaultFloor),
      wallMaterial: normalizeMaterialName(rm.wallMat, 'latexWhite'),
      tileConfig: rm.tile,
      ceilingConfig: rm.ceil,
      cameraOffset: [Math.max(1.8, bounds.w * 0.45), Math.max(3.8, Math.max(bounds.w, bounds.d) * 0.95), Math.max(2.6, bounds.d * 0.6)],
    }
  })

  // 如果存在未标记但闭合的走廊/小区域，不丢失地板
  for (let ri = 0; ri < solvedRegions.length; ri++) {
    if (regionFloorOwner.has(ri)) continue
    const reg = solvedRegions[ri]
    if (reg.areaSqm < 0.8) continue
    rooms.push({
      roomId: `hall_${ri + 1}`,
      roomCode: `hall_${ri + 1}`,
      name: '过道',
      roomType: 'hallway',
      floorId: 'f1',
      areaSqm: reg.areaSqm,
      center: { x: Math.round(reg.centroid.x * 1000) / 1000, z: Math.round(reg.centroid.z * 1000) / 1000 },
      bounds: reg.bounds,
      polygon: reg.polygon,
      renderFloor: true,
      floorMaterial: 'marble',
      wallMaterial: 'latexWhite',
      cameraOffset: [2.2, 4.2, 4.2],
    })
  }

  const furniture: UnifiedHouseFurniture[] = (spec.furniture ?? []).map((f, idx) => {
    const fx = Math.round((f.at[0] / 1000 - ox) * 1000) / 1000
    const fz = Math.round((f.at[1] / 1000 - oz) * 1000) / 1000
    const defDim = DEFAULT_FURNITURE_DIMS_MM[f.key] ?? { w: 800, d: 600, h: 800 }
    const w = Math.max(0.08, (f.w ?? defDim.w) / 1000)
    const d = Math.max(0.08, (f.d ?? defDim.d) / 1000)
    const h = Math.max(0.02, (f.h ?? defDim.h) / 1000)
    const y = Math.max(0, (f.z ?? DEFAULT_ELEVATION_MM[f.key] ?? 0) / 1000)
    // spec 约定 rot 0 = 背面朝北 (-z)，顺时针度数 90 = 背面朝东 (+x) -> Three.js Y 轴逆时针为正，故 rotY = -rot * PI / 180
    const rotY = -((f.rot ?? 0) * Math.PI) / 180
    const assigned = assignRoomForPoint(fx, fz, rooms)

    return {
      furnitureId: f.id || `furn_${idx + 1}_${f.key}`,
      roomId: assigned.roomId,
      roomCode: assigned.roomCode,
      modelKey: f.key,
      position: { x: fx, y, z: fz },
      rotationY: rotY,
      dimensions: { w, d, h },
      color: f.color,
      meta: {
        ...(f.kit ? { kit: f.kit } : {}),
        ...(f.cab ? { cab: f.cab } : {}),
        ...(f.opt ? { opt: f.opt } : {}),
      },
    }
  })

  const structs: UnifiedHouseStruct[] = (spec.structs ?? []).map((s, idx) => ({
    id: `struct_${idx + 1}`,
    kind: (s.kind as UnifiedHouseStruct['kind']) || 'column',
    x: Math.round((s.at[0] / 1000 - ox) * 1000) / 1000,
    z: Math.round((s.at[1] / 1000 - oz) * 1000) / 1000,
    w: Math.max(0.1, (s.w ?? 350) / 1000),
    d: Math.max(0.1, (s.d ?? 350) / 1000),
    rotY: -((s.rot ?? 0) * Math.PI) / 180,
  }))

  // 统计净面积（同一多边形只计入一次）
  const uniqueFloorArea = rooms.filter((r) => r.renderFloor).reduce((sum, r) => sum + r.areaSqm, 0)
  const deviceBindings = reconcileDeviceBindings(rooms, furniture, devices, prevBindings)

  return {
    schemaVersion: 'jarvis.house.v2',
    house: {
      houseId: 'house_spec_imported',
      name: spec.name || '导入户型方案',
      dimensions: {
        widthMeters: Math.max(4, widthMeters),
        depthMeters: Math.max(4, depthMeters),
        wallHeightMeters: wallHeight,
      },
      totalAreaSqm: Math.round(uniqueFloorArea * 10) / 10,
      northDeg: spec.north ?? 0,
      floors: [{ floorId: 'f1', name: '1F', elevationMeters: 0, heightMeters: wallHeight }],
    },
    rooms,
    walls,
    furniture,
    structs,
    deviceBindings,
    designerPayload: {
      format: 'house_spec',
      data: spec as unknown as Record<string, unknown>,
    },
  }
}

export function importDesignerPlanV2ToUnified(
  plan: PlanV2Raw,
  devices: SmartHomeDeviceView[] = [],
  prevBindings: UnifiedDeviceBinding[] = [],
): UnifiedHouseModel {
  const nodeMap = new Map((plan.nodes ?? []).map((n) => [n.id, n]))
  const openingByWall = new Map<string, NonNullable<PlanV2Raw['openings']>>()
  for (const op of plan.openings ?? []) {
    if (!openingByWall.has(op.wall)) openingByWall.set(op.wall, [])
    openingByWall.get(op.wall)!.push(op)
  }

  const wallsSpec: NonNullable<HouseSpecRaw['walls']> = []
  for (const w of plan.walls ?? []) {
    if (w.status === 'removed') continue
    const na = nodeMap.get(w.a)
    const nb = nodeMap.get(w.b)
    if (!na || !nb) continue
    const wallOpenings = (w.id ? openingByWall.get(w.id) : undefined) ?? []
    const isHorizontal = Math.abs(nb.x - na.x) >= Math.abs(nb.y - na.y)
    const mappedOpenings: NonNullable<NonNullable<HouseSpecRaw['walls']>[number]['openings']> = []
    for (const op of wallOpenings) {
      const lenMm = Math.hypot(nb.x - na.x, nb.y - na.y)
      const sMm = op.s ?? (op.at !== undefined ? op.at - (op.w ?? 900) / 2 : 0)
      const eMm = op.e ?? (op.at !== undefined ? op.at + (op.w ?? 900) / 2 : Math.min(lenMm, sMm + (op.w ?? 900)))
      const baseStart = isHorizontal ? Math.min(na.x, nb.x) : Math.min(na.y, nb.y)
      mappedOpenings.push({
        type: op.type,
        from: baseStart + sMm,
        to: baseStart + eMm,
        sill: op.sill,
        head: op.head,
        hinge: op.hinge,
        entry: op.entry,
      })
    }
    wallsSpec.push({
      a: [na.x, na.y],
      b: [nb.x, nb.y],
      t: w.t ?? 120,
      bearing: w.bearing,
      openings: mappedOpenings,
    })
  }

  const specLike: HouseSpecRaw = {
    name: plan.name || '设计器导出户型',
    height: plan.height ?? 2800,
    north: plan.north ?? 0,
    walls: wallsSpec,
    rooms: (plan.rooms ?? []).map((r) => ({
      at: [r.x, r.y],
      name: r.name,
      mat: r.mat,
      wallMat: r.wallMat,
      tile: r.tile,
      ceil: r.ceil,
    })),
    structs: (plan.structs ?? []).map((s) => ({
      kind: s.kind,
      at: [s.x, s.y],
      w: s.w,
      d: s.d,
      rot: s.rot,
    })),
    furniture: (plan.furniture ?? []).map((f) => ({
      id: f.id,
      key: f.key || f.type || 'box',
      at: [f.x, f.y],
      z: f.z,
      rot: f.rot,
      w: f.w,
      d: f.d,
      h: f.h,
      color: f.color,
      kit: f.kit,
      cab: f.cab,
      opt: f.opt,
    })),
  }

  const model = importHouseSpecToUnified(specLike, devices, prevBindings)
  model.designerPayload = {
    format: 'plan_v2',
    data: plan as unknown as Record<string, unknown>,
  }
  return model
}

export function importLegacyFloorPlanToUnified(
  legacy: FloorPlanLayout,
  devices: SmartHomeDeviceView[] = [],
): UnifiedHouseModel {
  const rooms: UnifiedHouseRoom[] = legacy.rooms.map((r) => ({
    roomId: r.code,
    roomCode: r.code,
    name: r.name,
    roomType: r.roomType,
    floorId: 'f1',
    areaSqm: Math.round(r.w * r.d * 10) / 10,
    center: { x: r.x + r.w / 2, z: r.z + r.d / 2 },
    bounds: { x: r.x, z: r.z, w: r.w, d: r.d },
    polygon: [
      [r.x, r.z],
      [r.x + r.w, r.z],
      [r.x + r.w, r.z + r.d],
      [r.x, r.z + r.d],
    ],
    renderFloor: true,
    floorMaterial: r.floorStyle === 'wood' ? 'walnut' : r.floorStyle === 'study' ? 'oak' : r.floorStyle === 'terrace' ? 'deck' : r.floorStyle,
    wallMaterial: 'latexWhite',
    cameraOffset: r.cameraOffset,
    interiorCam: r.interiorCam,
  }))

  const legacyKindMap: Record<string, string> = {
    bed_double: 'bed18',
    bed_single: 'bed15',
    open_closet: 'open_closet',
    l_sofa: 'lSofa',
    coffee_table: 'coffeeTable',
    tv_console: 'tvCabinet',
    dining_table: 'diningTable',
    kitchen_counter: 'lCounter',
    kitchen_island: 'kitchenIsland',
    shoe_cabinet: 'shoeCabinet',
    esports_desk: 'esports_desk',
    gaming_chair: 'gamingChair',
    nightstand_lamp: 'nightstand',
    wall_art: 'wallArt',
    rug_round: 'roundRug',
    outdoor_bench: 'outdoorBench',
    coat_rack: 'coat_rack',
  }

  const furniture: UnifiedHouseFurniture[] = legacy.furniture.map((f) => ({
    furnitureId: f.id,
    roomId: f.roomCode,
    roomCode: f.roomCode,
    modelKey: legacyKindMap[f.kind] ?? f.kind,
    position: { x: f.x, y: f.y ?? 0, z: f.z },
    rotationY: f.rotY,
    dimensions: { w: f.w, d: f.d, h: f.h },
    meta: f.variant !== undefined ? { variant: f.variant } : undefined,
  }))

  const walls: UnifiedHouseWall[] = legacy.walls.map((w, idx) => ({
    wallId: `legacy_w_${idx + 1}`,
    floorId: 'f1',
    x1: w.x1,
    z1: w.z1,
    x2: w.x2,
    z2: w.z2,
    height: legacy.wallHeight,
    thickness: w.thickness,
    bearing: Boolean(w.exterior),
    exterior: Boolean(w.exterior),
    material: 'latexWhite',
    openings: (w.openings ?? []).map((op, oi) => ({
      id: `legacy_op_${idx}_${oi}`,
      type: op.type === 'glass_door' ? 'sliding_door' : op.type,
      offset: op.offset,
      width: op.width,
      height: op.height ?? (op.type === 'window' ? 1.45 : 2.1),
      sillHeight: op.sillHeight ?? (op.type === 'window' ? 0.78 : 0),
    })),
  }))

  const deviceBindings = reconcileDeviceBindings(
    rooms,
    furniture,
    devices,
    legacy.deviceAnchors.map((a) => ({
      deviceKey: a.deviceKey,
      deviceType: 'UNKNOWN',
      roomCode: a.roomCode,
      roomId: a.roomCode,
      position: { x: a.x, y: a.y, z: a.z, rotY: a.rotY },
      mountType: a.mountType,
      assetKey: a.assetKey,
    })),
  )

  const bounds = computePolygonBounds(walls)

  return {
    schemaVersion: 'jarvis.house.v2',
    house: {
      houseId: 'sample_legacy',
      name: '示例户型（基于 docs/test.jpg）',
      dimensions: {
        widthMeters: Math.max(legacy.widthMeters, bounds.maxX - bounds.minX),
        depthMeters: Math.max(legacy.depthMeters, bounds.maxZ - bounds.minZ),
        wallHeightMeters: legacy.wallHeight,
      },
      totalAreaSqm: Math.round(rooms.reduce((s, r) => s + r.areaSqm, 0) * 10) / 10,
      northDeg: 0,
      floors: [{ floorId: 'f1', name: '1F', elevationMeters: 0, heightMeters: legacy.wallHeight }],
    },
    rooms,
    walls,
    furniture,
    structs: [],
    deviceBindings,
    designerPayload: {
      format: 'legacy_layout',
      data: legacy as unknown as Record<string, unknown>,
    },
  }
}

export function isUnifiedHouseModel(raw: unknown): raw is UnifiedHouseModel {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>
  return obj.schemaVersion === 'jarvis.house.v2' && Array.isArray(obj.rooms) && Array.isArray(obj.walls)
}

export function parseUploadedHouseJson(
  raw: unknown,
  devices: SmartHomeDeviceView[] = [],
  prevBindings: UnifiedDeviceBinding[] = [],
): UnifiedHouseModel {
  if (!raw || typeof raw !== 'object') {
    throw new Error('户型 JSON 内容必须是对象')
  }
  const obj = raw as Record<string, unknown>
  if (isUnifiedHouseModel(obj)) {
    return {
      ...obj,
      deviceBindings: reconcileDeviceBindings(obj.rooms, obj.furniture, devices, obj.deviceBindings ?? prevBindings),
    }
  }
  if (obj.version === 2 && Array.isArray(obj.nodes) && Array.isArray(obj.walls)) {
    return importDesignerPlanV2ToUnified(obj as unknown as PlanV2Raw, devices, prevBindings)
  }
  if (Array.isArray(obj.walls) && Array.isArray(obj.rooms) && obj.walls.length > 0 && 'a' in (obj.walls[0] as object)) {
    return importHouseSpecToUnified(obj as unknown as HouseSpecRaw, devices, prevBindings)
  }
  if (Array.isArray(obj.rooms) && Array.isArray(obj.walls) && Array.isArray(obj.furniture)) {
    return importLegacyFloorPlanToUnified(obj as unknown as FloorPlanLayout, devices)
  }
  throw new Error('不支持的户型 JSON 格式（支持 UnifiedHouseModel v2、HouseSpec spec.json 与设计器导出 Plan v2 .json）')
}

export function resolveActiveHouseModel(
  plan: HomeFloorPlanView | null | undefined,
  devices: SmartHomeDeviceView[] = [],
): UnifiedHouseModel {
  const layout = plan?.layout as Record<string, unknown> | undefined
  if (layout && Object.keys(layout).length > 0) {
    if (isUnifiedHouseModel(layout)) {
      return {
        ...layout,
        house: {
          ...layout.house,
          name: plan?.name || layout.house.name,
        },
        deviceBindings: reconcileDeviceBindings(layout.rooms, layout.furniture, devices, layout.deviceBindings),
      }
    }
    if (Array.isArray(layout.walls) && layout.walls.length > 0) {
      return parseUploadedHouseJson(layout, devices)
    }
  }
  return importLegacyFloorPlanToUnified(SAMPLE_FLOOR_PLAN_LAYOUT, devices)
}
