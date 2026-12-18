/**
 * Project JARVIS 统一户型数据模型（jarvis.house.v2）与主题/画质/性能遥测契约。
 * 纯数据结构模块，零 Three.js 与业务请求依赖，可供 Web 引擎与 Node 单元测试共用。
 */

export type ThemeMode = 'light' | 'dark' | 'adaptive'
export type ResolvedTheme = 'light' | 'dark'
export type QualityTier = 'high' | 'balanced' | 'tablet'

export type UnifiedOpeningType =
  | 'door'
  | 'double_door'
  | 'sliding_door'
  | 'opening'
  | 'window'
  | 'floor_window'
  | 'high_window'
  | 'bay_window'
  | 'glass_wall'

export interface UnifiedHouseRoom {
  roomId: string
  roomCode: string
  name: string
  roomType: string
  floorId: string
  areaSqm: number
  center: { x: number; z: number }
  bounds: { x: number; z: number; w: number; d: number }
  /** 真实闭合多边形顶点（单位：米），避免矩形拼接导致的错位或重叠 */
  polygon: Array<[number, number]>
  /** 多个房间标签共享同一开放空间（如客厅+餐厅）时，仅主标签负责生成多边形地板 */
  renderFloor: boolean
  floorMaterial: string
  wallMaterial: string
  tileConfig?: Record<string, unknown>
  ceilingConfig?: Record<string, unknown>
  cameraOffset: [number, number, number]
  interiorCam?: {
    pos: [number, number, number]
    look: [number, number, number]
  }
}

export interface UnifiedWallOpening {
  id: string
  type: UnifiedOpeningType
  offset: number
  width: number
  height: number
  sillHeight: number
  hinge?: 'from' | 'to'
  swingSign?: 1 | -1
  entry?: boolean
}

export interface UnifiedHouseWall {
  wallId: string
  floorId: string
  x1: number
  z1: number
  x2: number
  z2: number
  height: number
  thickness: number
  bearing: boolean
  exterior: boolean
  material: string
  /** 栏板/女儿墙高度（如露台 1.1m 实墙栏板 + 玻璃护栏） */
  parapetHeight?: number
  openings: UnifiedWallOpening[]
}

export interface UnifiedHouseFurniture {
  furnitureId: string
  roomId: string
  roomCode: string
  modelKey: string
  position: { x: number; y: number; z: number }
  rotationY: number
  dimensions: { w: number; d: number; h: number }
  color?: string
  material?: string
  meta?: Record<string, unknown>
}

export interface UnifiedHouseStruct {
  id: string
  kind: 'column' | 'flue' | 'shaft' | 'drain' | 'sewer'
  x: number
  z: number
  w: number
  d: number
  rotY: number
}

export interface UnifiedDeviceBinding {
  deviceKey: string
  homeAssistantEntityId?: string | null
  deviceType: string
  roomCode: string
  roomId: string
  furnitureId?: string | null
  position: { x: number; y: number; z: number; rotY: number }
  mountType: 'ceiling' | 'wall' | 'floor' | 'desk' | 'window' | 'door'
  assetKey?: string
  displayConfig?: { showPin?: boolean; label?: string }
}

export interface UnifiedHouseModel {
  schemaVersion: 'jarvis.house.v2'
  house: {
    houseId: string
    name: string
    dimensions: { widthMeters: number; depthMeters: number; wallHeightMeters: number }
    totalAreaSqm: number
    northDeg: number
    floors: Array<{ floorId: string; name: string; elevationMeters: number; heightMeters: number }>
  }
  rooms: UnifiedHouseRoom[]
  walls: UnifiedHouseWall[]
  furniture: UnifiedHouseFurniture[]
  structs: UnifiedHouseStruct[]
  deviceBindings: UnifiedDeviceBinding[]
  /** 保留原始导入源摘要（HouseSpec 或 Plan v2），便于无损导出 */
  designerPayload?: {
    format: 'house_spec' | 'plan_v2' | 'legacy_layout'
    data: Record<string, unknown>
  }
}

export interface HouseSectionHashes {
  wallsHash: string
  roomsHash: string
  furnitureHash: string
  devicesHash: string
}

export interface Home3DPerfSnapshot {
  avgFps: number
  p5Fps: number
  maxFrameMs: number
  sampleCount: number
  drawCalls: number
  triangles: number
  geometries: number
  textures: number
  usedJsHeapMb: number | null
  qualityTier: QualityTier
  resolvedTheme: ResolvedTheme
  isInteracting: boolean
  isSleeping: boolean
  raycastSkippedDuringDrag: number
  shadowBakesCount: number
  lastBakeMs: number
}

function fnv1a(input: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

export function computeHouseSectionHashes(model: UnifiedHouseModel): HouseSectionHashes {
  return {
    wallsHash: fnv1a(JSON.stringify({ walls: model.walls, structs: model.structs, h: model.house.dimensions })),
    roomsHash: fnv1a(
      JSON.stringify(
        model.rooms.map((r) => ({
          roomId: r.roomId,
          polygon: r.polygon,
          renderFloor: r.renderFloor,
          floorMaterial: r.floorMaterial,
          wallMaterial: r.wallMaterial,
          tileConfig: r.tileConfig,
        })),
      ),
    ),
    furnitureHash: fnv1a(JSON.stringify(model.furniture)),
    devicesHash: fnv1a(JSON.stringify(model.deviceBindings)),
  }
}
