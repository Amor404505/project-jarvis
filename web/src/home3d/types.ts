export type VisualStylePresetId =
  | 'cinema_dark'
  | 'modern_warm'
  | 'realistic_minimal'
  | 'stylized_3d'
  | 'digital_twin_tech'

export interface VisualStylePreset {
  id: VisualStylePresetId
  label: string
  description: string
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
  wallColor: number
  wallCapColor: number
  baseboardColor: number
  trimColor: number
  woodTone: number
  marbleTone: number
  tileTone: number
  terraceTone: number
  accentGlow: number
  showGrid: boolean
  gridColor: number
  wallOpacity: number
  glassWall: boolean
  isDarkBackdrop: boolean
  exposure: number
  enableBloom: boolean
  bloomStrength: number
  bloomThreshold: number
  roomLightBoost: number
}

export interface FloorRoomDef {
  code: string
  name: string
  roomType: string
  x: number
  z: number
  w: number
  d: number
  floorStyle: 'wood' | 'marble' | 'tile' | 'terrace' | 'study'
  cameraOffset: [number, number, number]
  interiorCam?: {
    pos: [number, number, number]
    look: [number, number, number]
  }
}

export interface WallOpeningDef {
  type: 'door' | 'window' | 'glass_door'
  offset: number
  width: number
  height?: number
  sillHeight?: number
}

export interface WallSegmentDef {
  x1: number
  z1: number
  x2: number
  z2: number
  thickness: number
  exterior?: boolean
  openings?: WallOpeningDef[]
}

export type FurnitureKind =
  | 'bed_double'
  | 'bed_single'
  | 'wardrobe'
  | 'open_closet'
  | 'l_sofa'
  | 'coffee_table'
  | 'tv_console'
  | 'rug'
  | 'rug_round'
  | 'dining_table'
  | 'kitchen_counter'
  | 'kitchen_island'
  | 'fridge'
  | 'shoe_cabinet'
  | 'coat_rack'
  | 'esports_desk'
  | 'gaming_chair'
  | 'bookshelf'
  | 'sideboard'
  | 'nightstand_lamp'
  | 'wall_art'
  | 'toilet'
  | 'vanity'
  | 'shower'
  | 'plant'
  | 'outdoor_bench'

export interface FurnitureSpec {
  id: string
  kind: FurnitureKind
  roomCode: string
  x: number
  z: number
  y?: number
  rotY: number
  w: number
  d: number
  h: number
  color?: number
  variant?: number
  assetKey?: string
}

export interface DeviceAnchorDef {
  deviceKey: string
  roomCode: string
  x: number
  y: number
  z: number
  rotY: number
  mountType: 'ceiling' | 'wall' | 'floor' | 'desk' | 'window' | 'door'
  assetKey?: string
}

export interface FloorPlanLayout {
  widthMeters: number
  depthMeters: number
  wallHeight: number
  rooms: FloorRoomDef[]
  walls: WallSegmentDef[]
  furniture: FurnitureSpec[]
  deviceAnchors: DeviceAnchorDef[]
}

export interface ProjectedDevicePin {
  deviceKey: string
  x: number
  y: number
  visible: boolean
}
