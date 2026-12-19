export type Vec2 = [number, number]
export type Vec3 = [number, number, number]

export type FloorMaterialType = 'wood' | 'wood-warm' | 'tile' | 'microcement' | 'deck'

export type OpeningType =
  | 'window'
  | 'highWindow'
  | 'floorWindow'
  | 'sliding'
  | 'door'
  | 'hole'

export interface OpeningSpec {
  id: string
  type: OpeningType
  from: number
  to: number
  sill: number
  head: number
  hinge?: 'from' | 'to'
  swingSign?: 1 | -1
  swingAngleDeg?: number
  isEntry?: boolean
}

export interface WallSpec {
  id: string
  start: Vec2
  end: Vec2
  thickness: number
  height?: number
  isExterior?: boolean
  isParapet?: boolean
  openings?: OpeningSpec[]
}

export interface FloorZoneSpec {
  id: string
  name: string
  material: FloorMaterialType
  polygon: Vec2[]
  elevation?: number
}

export interface StructureSpec {
  id: string
  kind: 'flue' | 'column'
  center: Vec2
  width: number
  depth: number
  height: number
}

export interface RugSpec {
  id: string
  center: Vec2
  width: number
  depth: number
  rotDeg?: number
  color: string
  borderColor: string
}

export type FurnitureType =
  | 'bed'
  | 'nightstand'
  | 'wardrobe'
  | 'sofa'
  | 'coffeeTable'
  | 'tvCabinet'
  | 'diningTable'
  | 'diningChair'
  | 'kitchenCounterL'
  | 'fridge'
  | 'shoeCabinet'
  | 'toilet'
  | 'vanity'
  | 'shower'
  | 'washer'
  | 'curtain'
  | 'plant'
  | 'acWall'
  | 'acFloor'

export interface FurnitureSpec {
  id: string
  type: FurnitureType
  position: Vec2
  rotDeg: number
  size: [number, number, number]
  variant?: string
  accentColor?: string
}

export type FixtureType =
  | 'ring_chandelier'
  | 'led_strip'
  | 'linear_pendant'
  | 'halo_dome'
  | 'panel_light'
  | 'vanity_light'
  | 'entry_spot'
  | 'wall_sconce'

export interface LightChannelSpec {
  id: string
  roomId: string
  name: string
  shortName: string
  fixtureType: FixtureType
  lightKind: 'point' | 'spot'
  position: Vec3
  hotspotPosition?: Vec3
  targetOffset?: Vec3
  color: string
  colorTempLabel: string
  intensityMax: number
  distance: number
  decay: number
  castShadow?: boolean
  defaultOn: boolean
  defaultBrightness: number
  rotDeg?: number
  stripSize?: Vec3
  accentGlowSize?: Vec2
}

export type DeviceCategory =
  | 'all'
  | 'lighting'
  | 'climate'
  | 'curtain'
  | 'security'
  | 'power'
  | 'media'
  | 'appliance'

export interface SmartDeviceSpec {
  id: string
  roomId: string
  name: string
  shortName: string
  category: Exclude<DeviceCategory, 'all'>
  kind: 'light' | 'ac' | 'curtain' | 'lock' | 'speaker' | 'appliance' | 'compute' | 'camera' | 'sensor'
  position: Vec3
  lightId?: string
  hostId?: 'nas' | 'win' | 'mac'
  defaultOn?: boolean
  defaultTemp?: number
  defaultPosition?: number
  defaultLabel?: string
  powerWatts?: number
}

export interface RoomCameraFocus {
  target: Vec3
  azimuthDeg: number
  elevationDeg: number
  zoom: number
}

export interface RoomSpec {
  id: string
  name: string
  labelPos: Vec2
  focus?: RoomCameraFocus
  temperature?: number
  humidity?: number
  lights: LightChannelSpec[]
}

export interface FloorplanMeta {
  name: string
  subtitle?: string
  units: 'm'
  wallHeight: number
  baseboardHeight: number
  slabThickness: number
  bounds: {
    minX: number
    maxX: number
    minZ: number
    maxZ: number
    width: number
    depth: number
    centerX: number
    centerZ: number
  }
  camera: {
    zoom: number
    azimuthDeg: number
    elevationDeg: number
    targetOffset?: Vec3
  }
  colors: {
    wallSide: string
    wallCap: string
    slabSide: string
    baseboard: string
    windowFrame: string
    doorWood: string
    glass: string
    cream: string
    oak: string
    morandiGrey: string
  }
}

export interface FloorplanData {
  version: string
  meta: FloorplanMeta
  floors: FloorZoneSpec[]
  walls: WallSpec[]
  structures: StructureSpec[]
  rugs: RugSpec[]
  furniture: FurnitureSpec[]
  rooms: RoomSpec[]
  devices?: SmartDeviceSpec[]
}

export interface LightRuntimeState {
  on: boolean
  brightness: number
}

export interface AcRuntimeState {
  on: boolean
  temp: number
  mode: 'cool' | 'heat' | 'fan'
}

export interface CurtainRuntimeState {
  position: number // 0 closed .. 100 open
}

export interface GenericDeviceRuntimeState {
  on: boolean
  locked?: boolean
}

export type LightingMap = Record<string, LightRuntimeState>
export type AcMap = Record<string, AcRuntimeState>
export type CurtainMap = Record<string, CurtainRuntimeState>
export type GenericDeviceMap = Record<string, GenericDeviceRuntimeState>

export type DioramaThemeMode = 'night' | 'day'
export type WeatherCondition = 'clear_night' | 'cloudy' | 'snow' | 'rain' | 'sunny'
export type ScenePresetId = 'all_on' | 'all_off' | 'home' | 'cinema' | 'sleep'
export type ModalId = null | 'energy' | 'weather' | 'compute' | 'music' | 'monitor'
export type CameraViewMode = 'iso' | 'top'

export interface Model3DSettings {
  cutawayEnabled: boolean
  lightsMasterOn: boolean
  wallHeight: number // 1.0 .. 2.75m
  wallOpacity: number // 0 .. 80%
  showLabels: boolean
  showGrid: boolean
  viewMode: CameraViewMode
  weather: WeatherCondition
}
