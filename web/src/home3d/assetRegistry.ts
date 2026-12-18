import type * as THREE from 'three'
import type { SmartHomeDeviceView } from '../types'
import { buildDeviceVisual, buildFurnitureMesh, type DeviceVisualHandle } from './furnitureBuilder'
import type { ProceduralMaterialLibrary } from './materials'
import type { DeviceAnchorDef, FurnitureSpec, VisualStylePreset } from './types'

export type CustomFurnitureBuilder = (
  spec: FurnitureSpec,
  mats: ProceduralMaterialLibrary,
  preset: VisualStylePreset,
) => THREE.Group

export type CustomDeviceBuilder = (
  device: SmartHomeDeviceView,
  anchor: DeviceAnchorDef,
  mats: ProceduralMaterialLibrary,
  allowPointLight?: boolean,
) => DeviceVisualHandle

/**
 * 可替换 3D 资产注册表：
 * 支持未来外部 GLTF/GLB 模型或定制化家具构建器按 assetKey 热插拔替换，
 * 严禁将任何设备控制业务或 Home Assistant 请求写入渲染资产层。
 */
class Home3DAssetRegistry {
  private readonly furnitureOverrides = new Map<string, CustomFurnitureBuilder>()
  private readonly deviceOverrides = new Map<string, CustomDeviceBuilder>()

  registerFurnitureAsset(assetKey: string, builder: CustomFurnitureBuilder) {
    this.furnitureOverrides.set(assetKey, builder)
  }

  registerDeviceAsset(assetKey: string, builder: CustomDeviceBuilder) {
    this.deviceOverrides.set(assetKey, builder)
  }

  createFurniture(spec: FurnitureSpec, mats: ProceduralMaterialLibrary, preset: VisualStylePreset): THREE.Group {
    const custom = spec.assetKey ? this.furnitureOverrides.get(spec.assetKey) : undefined
    return custom ? custom(spec, mats, preset) : buildFurnitureMesh(spec, mats, preset)
  }

  createDevice(
    device: SmartHomeDeviceView,
    anchor: DeviceAnchorDef,
    mats: ProceduralMaterialLibrary,
    allowPointLight = true,
  ): DeviceVisualHandle {
    const custom = anchor.assetKey ? this.deviceOverrides.get(anchor.assetKey) : undefined
    return custom ? custom(device, anchor, mats, allowPointLight) : buildDeviceVisual(device, anchor, mats, allowPointLight)
  }
}

export const home3dAssetRegistry = new Home3DAssetRegistry()
