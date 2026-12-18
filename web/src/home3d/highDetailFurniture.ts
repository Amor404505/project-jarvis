import * as THREE from 'three'
import type { GeometryPool } from './geometryPool.ts'
import type { ProceduralMaterialLibrary } from './materials.ts'
import type { UnifiedHouseFurniture } from './unifiedHouseSchema.ts'

export interface BuiltFurnitureResult {
  group: THREE.Group
  microDetailGroup: THREE.Group
}

function makeToiletLathePoints(): THREE.Vector2[] {
  return [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.14, 0.0),
    new THREE.Vector2(0.15, 0.16),
    new THREE.Vector2(0.19, 0.34),
    new THREE.Vector2(0.2, 0.4),
    new THREE.Vector2(0.17, 0.41),
    new THREE.Vector2(0.02, 0.36),
  ]
}

function makeVaseLathePoints(): THREE.Vector2[] {
  return [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.055, 0.0),
    new THREE.Vector2(0.078, 0.07),
    new THREE.Vector2(0.045, 0.16),
    new THREE.Vector2(0.055, 0.21),
    new THREE.Vector2(0.042, 0.21),
  ]
}

function makeTubLathePoints(): THREE.Vector2[] {
  return [
    new THREE.Vector2(0.0, 0.02),
    new THREE.Vector2(0.28, 0.03),
    new THREE.Vector2(0.36, 0.24),
    new THREE.Vector2(0.39, 0.52),
    new THREE.Vector2(0.35, 0.55),
    new THREE.Vector2(0.31, 0.5),
    new THREE.Vector2(0.25, 0.09),
    new THREE.Vector2(0.0, 0.08),
  ]
}

/**
 * 写实家装高精度家具构建器（基于共享 GeometryPool + RoundedBoxGeometry + 2 级 LOD 细节分层）。
 * 重点家具拥有真实圆角轮廓、软包分层与材质细节；次要微件放入 microDetailGroup，
 * 供拖拽态或远景时动态关闭以保障 50–60 FPS。
 */
export interface FurnitureBuildOptions {
  boundDeviceTypes?: Set<string>
}

export function buildHighDetailFurniture(
  item: UnifiedHouseFurniture,
  pool: GeometryPool,
  mats: ProceduralMaterialLibrary,
  isDarkMode: boolean,
  options?: FurnitureBuildOptions,
): BuiltFurnitureResult {
  const group = new THREE.Group()
  const microDetailGroup = new THREE.Group()
  group.add(microDetailGroup)

  group.position.set(item.position.x, item.position.y, item.position.z)
  group.rotation.y = item.rotationY
  group.userData.furnitureId = item.furnitureId
  group.userData.roomCode = item.roomCode

  const { w, d, h } = item.dimensions
  const key = item.modelKey

  // 共享真实材质库（绝不因 Light/Dark 模式篡改本色）
  const oakMat = mats.getSharedStandard('furn:oak', { color: 0xc2915f, roughness: 0.5, metalness: 0.03 })
  const walnutMat = mats.getSharedStandard('furn:walnut', { color: 0x6b4b35, roughness: 0.48, metalness: 0.04 })
  const darkWoodMat = mats.getSharedStandard('furn:darkWood', { color: 0x453224, roughness: 0.52 })
  const linenMat = mats.getSharedStandard('furn:linen', { color: 0xe4ddd2, roughness: 0.9 })
  const oatmealMat = mats.getSharedStandard('furn:oatmeal', { color: 0xd5cbbd, roughness: 0.92 })
  const camelLeatherMat = mats.getSharedStandard('furn:camel', { color: 0xb08359, roughness: 0.72 })
  const throwBlanketMat = mats.getSharedStandard('furn:throw', { color: 0x9b8268, roughness: 0.92 })
  const accentPillowMat = mats.getSharedStandard('furn:pillowAccent', { color: 0xc47b53, roughness: 0.88 })
  const slatePillowMat = mats.getSharedStandard('furn:pillowSlate', { color: 0x64748b, roughness: 0.88 })
  const whiteCeramicMat = mats.getSharedStandard('furn:ceramic', { color: 0xf8f6f2, roughness: 0.24, metalness: 0.05 })
  const matteWhiteMat = mats.getSharedStandard('furn:matteWhite', { color: 0xf3f0ea, roughness: 0.42 })
  const marbleTopMat = mats.getSharedStandard('furn:marbleTop', { color: 0xeee9df, roughness: 0.2, metalness: 0.04 })
  const darkMetalMat = mats.getSharedStandard('furn:darkMetal', { color: 0x263040, roughness: 0.34, metalness: 0.72 })
  const chromeMat = mats.getSharedStandard('furn:chrome', { color: 0xd8e0e8, roughness: 0.16, metalness: 0.88 })
  const brassMat = mats.getSharedStandard('furn:brass', { color: 0xc9a35f, roughness: 0.28, metalness: 0.82 })
  const blackGlassMat = mats.getSharedStandard('furn:blackGlass', { color: 0x0f172a, roughness: 0.14, metalness: 0.25 })
  const glassMat = mats.getSharedGlass('furn:glass', 0xcbe8ff, 0.28)

  const addMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    target: THREE.Group = group,
    castShadow = true,
    receiveShadow = true,
  ) => {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.castShadow = castShadow
    mesh.receiveShadow = receiveShadow
    target.add(mesh)
    return mesh
  }

  const addInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    transforms: Array<{ pos: [number, number, number]; scale?: [number, number, number] }>,
    target: THREE.Group = group,
    castShadow = true,
    receiveShadow = true,
  ) => {
    if (transforms.length === 0) return
    const inst = new THREE.InstancedMesh(geo, mat, transforms.length)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3(1, 1, 1)
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i]
      p.set(t.pos[0], t.pos[1], t.pos[2])
      if (t.scale) s.set(t.scale[0], t.scale[1], t.scale[2])
      else s.set(1, 1, 1)
      m.compose(p, q, s)
      inst.setMatrixAt(i, m)
    }
    inst.instanceMatrix.needsUpdate = true
    inst.castShadow = castShadow
    inst.receiveShadow = receiveShadow
    target.add(inst)
  }

  const addContactShadow = (sw: number, sd: number) => {
    const cs = new THREE.Mesh(pool.plane(sw * 1.12, sd * 1.12), mats.createContactShadowMaterial())
    cs.rotation.x = -Math.PI / 2
    cs.position.set(0, 0.018, 0)
    cs.receiveShadow = false
    group.add(cs)
  }

  switch (key) {
    case 'bed18':
    case 'bed15':
    case 'bed12':
    case 'bed20': {
      addContactShadow(w, d)
      // 实木床框 + 4 根内缩床脚
      addMesh(pool.roundedBox(w, 0.17, d, 2, 0.025), walnutMat, 0, 0.165, 0)
      for (const [lx, lz] of [
        [-w / 2 + 0.1, -d / 2 + 0.1],
        [w / 2 - 0.1, -d / 2 + 0.1],
        [-w / 2 + 0.1, d / 2 - 0.1],
        [w / 2 - 0.1, d / 2 - 0.1],
      ]) {
        addMesh(pool.cylinder(0.028, 0.02, 0.09, 10), walnutMat, lx, 0.045, lz, group, false, false)
      }
      // 分格软包高背床头板（对齐参考图 1 竖向软包床头）
      const hbH = Math.max(1.05, h)
      addMesh(pool.roundedBox(w + 0.06, hbH, 0.09, 2, 0.02), walnutMat, 0, hbH / 2, -d / 2 + 0.045)
      const panels = 4
      const pw = (w - 0.14) / panels
      for (let i = 0; i < panels; i++) {
        const px = -w / 2 + 0.07 + pw * (i + 0.5)
        addMesh(pool.roundedBox(pw - 0.02, hbH - 0.16, 0.06, 2, 0.025), oatmealMat, px, hbH / 2 + 0.04, -d / 2 + 0.09)
      }
      // 圆角厚床垫
      addMesh(pool.roundedBox(w - 0.08, 0.21, d - 0.14, 2, 0.045), whiteCeramicMat, 0, 0.34, 0.04)
      // 蓬松折叠被褥 + 翻折被边 + 床尾搭毯
      addMesh(pool.roundedBox(w - 0.04, 0.11, d * 0.6, 2, 0.045), linenMat, 0, 0.46, d * 0.16)
      addMesh(pool.roundedBox(w - 0.03, 0.055, d * 0.14, 2, 0.025), oatmealMat, 0, 0.505, -d * 0.09)
      addMesh(pool.roundedBox(w - 0.02, 0.048, d * 0.21, 2, 0.02), throwBlanketMat, 0, 0.525, d * 0.34)
      // 4 只饱满圆角枕头
      const pillW = w * 0.36
      addMesh(pool.roundedBox(pillW, 0.095, 0.34, 2, 0.04), whiteCeramicMat, -w * 0.22, 0.495, -d * 0.31)
      addMesh(pool.roundedBox(pillW, 0.095, 0.34, 2, 0.04), whiteCeramicMat, w * 0.22, 0.495, -d * 0.31)
      addMesh(pool.roundedBox(pillW * 0.78, 0.085, 0.22, 2, 0.035), throwBlanketMat, -w * 0.21, 0.525, -d * 0.22, microDetailGroup)
      addMesh(pool.roundedBox(pillW * 0.78, 0.085, 0.22, 2, 0.035), throwBlanketMat, w * 0.21, 0.525, -d * 0.22, microDetailGroup)
      break
    }

    case 'nightstand': {
      addContactShadow(w, d)
      addMesh(pool.roundedBox(w, 0.42, d, 2, 0.02), walnutMat, 0, 0.25, 0)
      addMesh(pool.roundedBox(w - 0.04, 0.16, 0.025, 2, 0.01), linenMat, 0, 0.34, d / 2 + 0.008)
      addMesh(pool.roundedBox(w - 0.04, 0.16, 0.025, 2, 0.01), linenMat, 0, 0.15, d / 2 + 0.008)
      addMesh(pool.box(0.09, 0.016, 0.02), brassMat, 0, 0.34, d / 2 + 0.02, microDetailGroup, false)
      addMesh(pool.box(0.09, 0.016, 0.02), brassMat, 0, 0.15, d / 2 + 0.02, microDetailGroup, false)
      // 暖光台灯
      addMesh(pool.cylinder(0.055, 0.075, 0.04, 14), darkMetalMat, 0, 0.48, 0, group, false)
      addMesh(pool.cylinder(0.012, 0.012, 0.14, 10), brassMat, 0, 0.56, 0, microDetailGroup, false)
      const lampShadeMat = mats.getSharedStandard(`furn:lampShade:${isDarkMode ? 'd' : 'l'}`, {
        color: 0xfff3de,
        emissive: 0xffb96b,
        emissiveIntensity: isDarkMode ? 1.25 : 0.35,
        roughness: 0.42,
      })
      addMesh(pool.cylinder(0.095, 0.135, 0.16, 16), lampShadeMat, 0, 0.67, 0, group, false)
      break
    }

    case 'cabWardrobe':
    case 'wardrobe':
    case 'cabSlide': {
      addContactShadow(w, d)
      const cabH = Math.min(2.35, h)
      addMesh(pool.roundedBox(w, cabH, d, 2, 0.018), oakMat, 0, cabH / 2, 0)
      const doors = Math.max(2, Math.round(w / 0.52))
      const dw = (w - 0.06) / doors
      for (let i = 0; i < doors; i++) {
        const dx = -w / 2 + 0.03 + dw * (i + 0.5)
        addMesh(pool.roundedBox(dw - 0.018, cabH - 0.1, 0.024, 2, 0.008), matteWhiteMat, dx, cabH / 2 + 0.02, d / 2 + 0.01)
        const hx = dx + (i % 2 === 0 ? dw * 0.34 : -dw * 0.34)
        addMesh(pool.box(0.016, 0.36, 0.024), darkMetalMat, hx, 1.08, d / 2 + 0.026, microDetailGroup, false)
      }
      break
    }

    case 'open_closet': {
      addContactShadow(w, d)
      const cabH = Math.min(2.3, h)
      addMesh(pool.box(w, cabH, 0.04), walnutMat, 0, cabH / 2, -d / 2 + 0.02)
      addMesh(pool.box(0.04, cabH, d), walnutMat, -w / 2 + 0.02, cabH / 2, 0)
      addMesh(pool.box(0.04, cabH, d), walnutMat, w / 2 - 0.02, cabH / 2, 0)
      addMesh(pool.box(w, 0.04, d), walnutMat, 0, cabH - 0.02, 0)
      addMesh(pool.box(w - 0.08, 0.035, d - 0.05), oakMat, 0, 0.55, 0)
      addMesh(pool.box(w - 0.08, 0.035, d - 0.05), oakMat, 0, 1.65, 0)
      addMesh(pool.cylinder(0.012, 0.012, w - 0.12, 8), chromeMat, 0, 1.56, 0, microDetailGroup, false).rotation.z = Math.PI / 2
      const clothColors = [0x475569, 0xe2e8f0, 0x94a3b8, 0xd4a373, 0x3b82f6]
      for (let i = 0; i < 6; i++) {
        const cx = -w * 0.34 + i * (w * 0.13)
        const cMat = mats.getSharedStandard(`furn:cloth:${i}`, { color: clothColors[i % clothColors.length], roughness: 0.85 })
        addMesh(pool.roundedBox(0.048, 0.72, 0.38, 2, 0.015), cMat, cx, 1.15, 0.02)
      }
      break
    }

    case 'sofa':
    case 'lSofa':
    case 'armchair': {
      addContactShadow(w, d)
      const isL = key === 'lSofa'
      const bodyW = w
      const mainD = isL ? Math.min(0.95, d * 0.55) : d
      const backZ = -d / 2 + mainD / 2
      const sofaMat = key === 'sofa' ? camelLeatherMat : oatmealMat

      // 胡桃木底框 + 4 细脚
      addMesh(pool.roundedBox(bodyW, 0.07, mainD, 2, 0.02), walnutMat, 0, 0.13, backZ)
      for (const [lx, lz] of [
        [-bodyW / 2 + 0.1, backZ - mainD / 2 + 0.1],
        [bodyW / 2 - 0.1, backZ - mainD / 2 + 0.1],
        [-bodyW / 2 + 0.1, backZ + mainD / 2 - 0.1],
        [bodyW / 2 - 0.1, backZ + mainD / 2 - 0.1],
      ]) {
        addMesh(pool.cylinder(0.022, 0.014, 0.1, 8), darkMetalMat, lx, 0.05, lz, microDetailGroup, false)
      }

      // 分段圆角座垫与靠垫
      const segCount = key === 'armchair' ? 1 : Math.max(2, Math.round(bodyW / 0.8))
      const segW = (bodyW - 0.28) / segCount
      for (let i = 0; i < segCount; i++) {
        const sx = -bodyW / 2 + 0.14 + segW * (i + 0.5)
        addMesh(pool.roundedBox(segW - 0.02, 0.19, mainD - 0.12, 2, 0.045), sofaMat, sx, 0.26, backZ + 0.04)
        addMesh(pool.roundedBox(segW - 0.03, 0.36, 0.2, 2, 0.05), sofaMat, sx, 0.48, backZ - mainD / 2 + 0.18)
      }
      // 围合外背与两侧圆润扶手
      addMesh(pool.roundedBox(bodyW, 0.56, 0.13, 2, 0.035), sofaMat, 0, 0.44, backZ - mainD / 2 + 0.065)
      addMesh(pool.roundedBox(0.14, 0.44, mainD, 2, 0.04), sofaMat, -bodyW / 2 + 0.07, 0.38, backZ)
      addMesh(pool.roundedBox(0.14, 0.44, mainD, 2, 0.04), sofaMat, bodyW / 2 - 0.07, 0.38, backZ)

      if (isL) {
        const chaiseD = d - mainD + 0.1
        const chaiseZ = d / 2 - chaiseD / 2
        addMesh(pool.roundedBox(0.95, 0.07, chaiseD, 2, 0.02), walnutMat, -bodyW / 2 + 0.48, 0.13, chaiseZ)
        addMesh(pool.roundedBox(0.92, 0.19, chaiseD - 0.04, 2, 0.045), sofaMat, -bodyW / 2 + 0.48, 0.26, chaiseZ)
      }

      // 抱枕点缀
      if (segCount >= 2) {
        addMesh(pool.roundedBox(0.32, 0.26, 0.12, 2, 0.04), accentPillowMat, -bodyW * 0.32, 0.44, backZ - mainD / 2 + 0.3, microDetailGroup)
        addMesh(pool.roundedBox(0.3, 0.24, 0.12, 2, 0.04), slatePillowMat, 0, 0.43, backZ - mainD / 2 + 0.3, microDetailGroup)
        addMesh(pool.roundedBox(0.32, 0.26, 0.12, 2, 0.04), accentPillowMat, bodyW * 0.32, 0.44, backZ - mainD / 2 + 0.3, microDetailGroup)
      }
      break
    }

    case 'coffeeTable':
    case 'roundCoffee': {
      addContactShadow(w, d)
      if (key === 'roundCoffee') {
        const r = Math.min(w, d) * 0.48
        addMesh(pool.cylinder(r, r, 0.04, 26), marbleTopMat, 0, h - 0.02, 0)
        addMesh(pool.cylinder(r * 0.7, r * 0.7, 0.03, 22), walnutMat, 0, 0.14, 0)
        addMesh(pool.cylinder(0.09, 0.14, h - 0.04, 16), darkMetalMat, 0, (h - 0.04) / 2, 0)
      } else {
        addMesh(pool.roundedBox(w, 0.045, d, 2, 0.02), marbleTopMat, 0, h - 0.022, 0)
        addMesh(pool.roundedBox(w * 0.88, 0.03, d * 0.84, 2, 0.012), walnutMat, 0, 0.14, 0)
        for (const [lx, lz] of [
          [-w * 0.4, -d * 0.38],
          [w * 0.4, -d * 0.38],
          [-w * 0.4, d * 0.38],
          [w * 0.4, d * 0.38],
        ]) {
          addMesh(pool.cylinder(0.02, 0.015, h - 0.04, 8), darkMetalMat, lx, (h - 0.04) / 2, lz, group, false)
        }
      }
      // 桌面茶盘与陶瓷摆件进 LOD microDetailGroup
      addMesh(pool.cylinder(0.18, 0.18, 0.018, 18), walnutMat, -0.1, h + 0.01, 0.03, microDetailGroup, false)
      addMesh(pool.cylinder(0.032, 0.028, 0.06, 12), whiteCeramicMat, -0.15, h + 0.05, 0.01, microDetailGroup, false)
      addMesh(pool.lathe('tableVase', makeVaseLathePoints(), 16), whiteCeramicMat, 0.16, h, -0.04, microDetailGroup, false)
      break
    }

    case 'tvCabinet':
    case 'cabTV': {
      addContactShadow(w, d)
      // 胡桃木竖向格栅电视背景墙（InstancedMesh 合批）
      addMesh(pool.roundedBox(w + 0.24, 1.95, 0.035, 2, 0.01), darkWoodMat, 0, 1.06, -d / 2 + 0.018)
      const slatCount = 10
      const slatTransforms: Array<{ pos: [number, number, number] }> = []
      for (let i = -slatCount; i <= slatCount; i++) {
        slatTransforms.push({ pos: [i * ((w + 0.12) / (slatCount * 2 + 2)), 1.06, -d / 2 + 0.042] })
      }
      addInstanced(pool.box(0.026, 1.88, 0.02), oakMat, slatTransforms, microDetailGroup, false, false)
      // 悬空电视柜 + 岩板台面
      addMesh(pool.roundedBox(w, Math.max(0.32, h * 0.72), d, 2, 0.016), walnutMat, 0, 0.34, 0.03)
      addMesh(pool.roundedBox(w + 0.02, 0.032, d + 0.02, 2, 0.01), marbleTopMat, 0, 0.51, 0.03)
      // 若尚未绑定真实 TV 设备实体，则展示静态装饰屏；已绑定时让位于实时联动 TV 屏防止重影
      if (!options?.boundDeviceTypes?.has('TV')) {
        addMesh(pool.roundedBox(Math.min(1.85, w * 0.8), 1.02, 0.035, 2, 0.01), blackGlassMat, 0, 1.24, -d / 2 + 0.08)
      }
      break
    }

    case 'diningTable':
    case 'roundTable': {
      addContactShadow(w, d)
      if (key === 'roundTable') {
        const r = Math.min(w, d) * 0.5
        addMesh(pool.cylinder(r, r, 0.045, 28), oakMat, 0, h - 0.022, 0)
        addMesh(pool.cylinder(0.14, 0.24, h - 0.04, 18), walnutMat, 0, (h - 0.04) / 2, 0)
      } else {
        addMesh(pool.roundedBox(w, 0.05, d, 2, 0.02), oakMat, 0, h - 0.025, 0)
        for (const [lx, lz] of [
          [-w / 2 + 0.14, -d / 2 + 0.14],
          [w / 2 - 0.14, -d / 2 + 0.14],
          [-w / 2 + 0.14, d / 2 - 0.14],
          [w / 2 - 0.14, d / 2 - 0.14],
        ]) {
          addMesh(pool.cylinder(0.028, 0.02, h - 0.04, 10), walnutMat, lx, (h - 0.04) / 2, lz)
        }
      }
      // 餐桌中心花瓶绿植
      addMesh(pool.lathe('diningVase', makeVaseLathePoints(), 16), whiteCeramicMat, 0, h, 0, microDetailGroup, false)
      const leafMat = mats.getSharedStandard('furn:leaf', { color: 0x3f6e44, roughness: 0.65 })
      addMesh(pool.sphere(0.09, 10, 8), leafMat, 0, h + 0.24, 0, microDetailGroup, false)
      break
    }

    case 'chair':
    case 'officeChair':
    case 'gamingChair': {
      addContactShadow(w, d)
      const isOffice = key !== 'chair'
      const seatMat = isOffice
        ? mats.getSharedStandard('furn:officeLeather', { color: 0x2a3342, roughness: 0.55 })
        : oatmealMat
      addMesh(pool.roundedBox(w * 0.92, 0.06, d * 0.86, 2, 0.025), seatMat, 0, 0.45, 0)
      addMesh(pool.roundedBox(w * 0.86, isOffice ? 0.62 : 0.36, 0.065, 2, 0.028), seatMat, 0, isOffice ? 0.78 : 0.66, -d * 0.38)
      if (isOffice) {
        addMesh(pool.cylinder(0.032, 0.032, 0.38, 10), darkMetalMat, 0, 0.23, 0)
        addMesh(pool.cylinder(0.24, 0.26, 0.04, 12), darkMetalMat, 0, 0.04, 0, group, false)
      } else {
        addInstanced(
          pool.cylinder(0.018, 0.013, 0.43, 8),
          walnutMat,
          [
            { pos: [-w * 0.34, 0.215, -d * 0.32] },
            { pos: [w * 0.34, 0.215, -d * 0.32] },
            { pos: [-w * 0.34, 0.215, d * 0.32] },
            { pos: [w * 0.34, 0.215, d * 0.32] },
          ],
          group,
          false,
          true,
        )
      }
      break
    }

    case 'lCounter':
    case 'counter':
    case 'uCounter': {
      const counterDepth = 0.6
      const counterH = Math.min(0.88, h)
      // 主段（靠背墙 -z）
      addMesh(pool.roundedBox(w, counterH, counterDepth, 2, 0.012), walnutMat, 0, counterH / 2, -d / 2 + counterDepth / 2)
      addMesh(pool.roundedBox(w + 0.02, 0.04, counterDepth + 0.03, 2, 0.01), marbleTopMat, 0, counterH + 0.02, -d / 2 + counterDepth / 2)
      // 吊柜与暖色灯带
      addMesh(pool.roundedBox(w * 0.92, 0.68, 0.34, 2, 0.01), matteWhiteMat, 0, 1.92, -d / 2 + 0.17)
      const stripMat = mats.getSharedStandard(`furn:kitStrip:${isDarkMode ? 'd' : 'l'}`, {
        color: 0xffedd5,
        emissive: 0xfdba74,
        emissiveIntensity: isDarkMode ? 1.15 : 0.4,
      })
      addMesh(pool.box(w * 0.85, 0.02, 0.03), stripMat, 0, 1.56, -d / 2 + 0.22, group, false)

      if (key === 'lCounter' || key === 'uCounter') {
        const wingLen = Math.max(0.6, d - counterDepth)
        const cornerLeft = (item.meta?.kit as { corner?: string } | undefined)?.corner !== 'right'
        const wx = cornerLeft ? -w / 2 + counterDepth / 2 : w / 2 - counterDepth / 2
        addMesh(pool.roundedBox(counterDepth, counterH, wingLen, 2, 0.012), walnutMat, wx, counterH / 2, counterDepth / 2)
        addMesh(pool.roundedBox(counterDepth + 0.03, 0.04, wingLen + 0.02, 2, 0.01), marbleTopMat, wx, counterH + 0.02, counterDepth / 2)
        // 灶台 + 油烟机
        addMesh(pool.roundedBox(0.42, 0.025, 0.72, 2, 0.008), blackGlassMat, wx, counterH + 0.048, counterDepth / 2 + 0.1)
        addMesh(pool.roundedBox(0.46, 0.14, 0.82, 2, 0.015), chromeMat, wx, 1.58, counterDepth / 2 + 0.1)
      }
      // 双槽水槽 + 龙头
      addMesh(pool.roundedBox(0.68, 0.025, 0.42, 2, 0.01), darkMetalMat, 0.05, counterH + 0.044, -d / 2 + counterDepth / 2)
      addMesh(pool.cylinder(0.014, 0.014, 0.24, 10), chromeMat, 0.05, counterH + 0.16, -d / 2 + 0.14, microDetailGroup, false)
      break
    }

    case 'kitchenIsland': {
      addContactShadow(w, d)
      addMesh(pool.roundedBox(w, h - 0.04, d * 0.82, 2, 0.02), walnutMat, 0, (h - 0.04) / 2, 0)
      addMesh(pool.roundedBox(w + 0.08, 0.05, d + 0.06, 2, 0.016), marbleTopMat, 0, h - 0.015, 0)
      break
    }

    case 'fridge':
    case 'fridgeDouble': {
      addContactShadow(w, d)
      const steelMat = mats.getSharedStandard('furn:steel', { color: 0xcbd5e1, roughness: 0.25, metalness: 0.58 })
      addMesh(pool.roundedBox(w, h, d, 2, 0.025), steelMat, 0, h / 2, 0)
      addMesh(pool.box(w + 0.01, 0.018, 0.03), darkMetalMat, 0, h * 0.58, d / 2, microDetailGroup, false)
      addMesh(pool.box(0.018, h * 0.88, 0.02), darkMetalMat, 0, h * 0.5, d / 2 + 0.008, microDetailGroup, false)
      break
    }

    case 'shoeCabinet':
    case 'sideboard': {
      addContactShadow(w, d)
      addMesh(pool.roundedBox(w, h - 0.03, d, 2, 0.015), walnutMat, 0, (h - 0.03) / 2, 0)
      addMesh(pool.roundedBox(w + 0.02, 0.035, d + 0.02, 2, 0.01), marbleTopMat, 0, h - 0.015, 0)
      addMesh(pool.box(0.015, h * 0.72, 0.02), brassMat, 0, h * 0.5, d / 2 + 0.006, microDetailGroup, false)
      break
    }

    case 'rug':
    case 'roundRug': {
      const rugMat = mats.createRugMaterial(0xd0c6b6, 0xa89985)
      if (key === 'roundRug') {
        addMesh(pool.cylinder(w / 2, w / 2, 0.016, 32), rugMat, 0, 0.02, 0, group, false, true)
      } else {
        addMesh(pool.roundedBox(w, 0.016, d, 1, 0.006), rugMat, 0, 0.02, 0, group, false, true)
      }
      break
    }

    case 'curtain':
    case 'sheer': {
      const curtainMat = mats.getSharedStandard(
        key === 'sheer' ? 'furn:sheer' : 'furn:curtain',
        key === 'sheer'
          ? { color: 0xf8f6f2, transparent: true, opacity: 0.62, roughness: 0.9 }
          : { color: 0xc9bfb0, roughness: 0.9 },
      )
      // 轨道 + 波浪多褶帘布（InstancedMesh 合批）
      addMesh(pool.box(w, 0.035, 0.045), darkMetalMat, 0, h + 0.04, 0, group, false)
      const folds = Math.max(8, Math.round(w / 0.18))
      const foldW = w / folds
      const foldTransforms: Array<{ pos: [number, number, number] }> = []
      for (let i = 0; i < folds; i++) {
        const fx = -w / 2 + foldW * (i + 0.5)
        const fz = (i % 2 === 0 ? 1 : -1) * 0.024
        foldTransforms.push({ pos: [fx, h / 2 + 0.02, fz] })
      }
      addInstanced(pool.cylinder(foldW * 0.45, foldW * 0.52, h, 8), curtainMat, foldTransforms, group, true, true)
      break
    }

    case 'vanity':
    case 'doubleVanity': {
      addContactShadow(w, d)
      addMesh(pool.roundedBox(w, 0.48, d, 2, 0.018), walnutMat, 0, 0.48, 0)
      addMesh(pool.roundedBox(w + 0.02, 0.04, d + 0.02, 2, 0.012), marbleTopMat, 0, 0.74, 0)
      const basins = key === 'doubleVanity' ? [-w * 0.25, w * 0.25] : [0]
      for (const bx of basins) {
        addMesh(pool.roundedBox(Math.min(0.52, w * 0.44), 0.09, d * 0.64, 2, 0.03), whiteCeramicMat, bx, 0.79, 0.02)
        addMesh(pool.cylinder(0.012, 0.012, 0.12, 8), chromeMat, bx, 0.85, -d * 0.22, microDetailGroup, false)
      }
      // LED 背光镜
      const haloMat = mats.getSharedStandard(`furn:mirrorHalo:${isDarkMode ? 'd' : 'l'}`, {
        color: 0xfff8ed,
        emissive: 0xffe4bc,
        emissiveIntensity: isDarkMode ? 1.1 : 0.45,
      })
      addMesh(pool.roundedBox(w * 0.86, 0.68, 0.025, 2, 0.01), haloMat, 0, 1.32, -d / 2 + 0.02, group, false)
      const mirrorMat = mats.getSharedStandard('furn:mirror', { color: 0xe2e8f0, roughness: 0.08, metalness: 0.85 })
      addMesh(pool.roundedBox(w * 0.8, 0.62, 0.03, 2, 0.01), mirrorMat, 0, 1.32, -d / 2 + 0.03, group, false)
      break
    }

    case 'toilet': {
      addContactShadow(w, d)
      addMesh(pool.lathe('toiletBowl', makeToiletLathePoints(), 18), whiteCeramicMat, 0, 0.02, 0.08)
      addMesh(pool.roundedBox(0.38, 0.42, 0.18, 2, 0.03), whiteCeramicMat, 0, 0.52, -0.22)
      addMesh(pool.roundedBox(0.34, 0.03, 0.38, 2, 0.015), whiteCeramicMat, 0, 0.43, 0.08, microDetailGroup)
      break
    }

    case 'showerSet':
    case 'shower': {
      if (key === 'shower') {
        addMesh(pool.roundedBox(w, 0.05, d, 2, 0.01), marbleTopMat, 0, 0.025, 0)
        addMesh(pool.box(0.025, 1.95, d), glassMat, w / 2 - 0.02, 0.98, 0, group, false)
      }
      addMesh(pool.roundedBox(w, 0.09, 0.14, 2, 0.015), chromeMat, 0, 1.05, -d / 2 + 0.08)
      addMesh(pool.cylinder(0.014, 0.014, 0.95, 8), chromeMat, 0, 1.5, -d / 2 + 0.06, group, false)
      addMesh(pool.cylinder(0.13, 0.13, 0.02, 16), chromeMat, 0, 1.98, -d / 2 + 0.24, group, false)
      break
    }

    case 'bathtub':
    case 'freeTub': {
      addContactShadow(w, d)
      const tubGeo = pool.lathe('bathtub', makeTubLathePoints(), 24)
      const tubMesh = addMesh(tubGeo, whiteCeramicMat, 0, 0.02, 0)
      tubMesh.scale.set(w / 0.78, 1, d / 0.78)
      break
    }

    case 'washer':
    case 'dryer': {
      addContactShadow(w, d)
      addMesh(pool.roundedBox(w, h, d, 2, 0.025), matteWhiteMat, 0, h / 2, 0)
      const ring = addMesh(pool.cylinder(0.21, 0.21, 0.04, 20), darkMetalMat, 0, h * 0.48, d / 2, group, false)
      ring.rotation.x = Math.PI / 2
      const win = addMesh(pool.cylinder(0.16, 0.16, 0.05, 20), glassMat, 0, h * 0.48, d / 2 + 0.01, group, false)
      win.rotation.x = Math.PI / 2
      break
    }

    case 'plant':
    case 'bigPlant':
    case 'smallPlant': {
      addContactShadow(w, d)
      const potR = Math.min(w, d) * 0.34
      const potH = Math.min(0.38, h * 0.32)
      addMesh(pool.cylinder(potR, potR * 0.76, potH, 16), matteWhiteMat, 0, potH / 2, 0)
      const soilMat = mats.getSharedStandard('furn:soil', { color: 0x3b2f26, roughness: 0.95 })
      addMesh(pool.cylinder(potR * 0.88, potR * 0.88, 0.03, 12), soilMat, 0, potH - 0.01, 0, microDetailGroup, false)
      const leafMat = mats.getSharedStandard('furn:leaf', { color: 0x386641, roughness: 0.62 })
      addMesh(pool.cylinder(0.015, 0.022, h * 0.6, 8), walnutMat, 0, potH + h * 0.25, 0, group, false)
      addInstanced(
        pool.sphere(potR * 0.92, 10, 8),
        leafMat,
        [
          { pos: [0, h * 0.68, 0], scale: [1.3, 1.48, 0.95] },
          { pos: [-potR * 0.7, h * 0.56, potR * 0.5], scale: [0.95, 1.1, 0.75] },
          { pos: [potR * 0.72, h * 0.6, -potR * 0.45], scale: [1.0, 1.15, 0.8] },
          { pos: [-potR * 0.45, h * 0.78, -potR * 0.55], scale: [0.9, 1.05, 0.72] },
          { pos: [potR * 0.5, h * 0.82, potR * 0.48], scale: [0.92, 1.08, 0.74] },
        ],
        group,
        true,
        true,
      )
      break
    }

    case 'acWall':
    case 'gasHeater':
    case 'waterHeater': {
      addMesh(pool.roundedBox(w, h, d, 2, 0.03), matteWhiteMat, 0, h / 2, 0)
      addMesh(pool.box(w * 0.78, 0.035, 0.02), darkMetalMat, 0, h * 0.25, d / 2 + 0.005, microDetailGroup, false)
      break
    }

    case 'acFloor': {
      addContactShadow(w, d)
      addMesh(pool.cylinder(w * 0.46, w * 0.5, h, 20), matteWhiteMat, 0, h / 2, 0)
      addMesh(pool.box(w * 0.36, h * 0.48, 0.03), darkMetalMat, 0, h * 0.62, d * 0.42, microDetailGroup, false)
      break
    }

    case 'acOutdoor':
    case 'bathHeater': {
      addMesh(pool.roundedBox(w, h, d, 2, 0.015), matteWhiteMat, 0, h / 2, 0, group, false)
      break
    }

    case 'esports_desk':
    case 'desk':
    case 'lDesk': {
      addContactShadow(w, d)
      const topMat = key === 'esports_desk' ? darkMetalMat : oakMat
      addMesh(pool.roundedBox(w, 0.045, d, 2, 0.015), topMat, 0, h - 0.022, 0)
      addMesh(pool.box(0.055, h - 0.04, d * 0.8), darkMetalMat, -w / 2 + 0.08, (h - 0.04) / 2, 0)
      addMesh(pool.box(0.055, h - 0.04, d * 0.8), darkMetalMat, w / 2 - 0.08, (h - 0.04) / 2, 0)
      break
    }

    case 'bookshelf': {
      addContactShadow(w, d)
      addMesh(pool.box(0.04, h, d), walnutMat, -w / 2 + 0.02, h / 2, 0)
      addMesh(pool.box(0.04, h, d), walnutMat, w / 2 - 0.02, h / 2, 0)
      addMesh(pool.box(w, h, 0.03), oakMat, 0, h / 2, -d / 2 + 0.015)
      for (let row = 0; row < 4; row++) {
        const y = 0.24 + row * (h / 4.4)
        addMesh(pool.box(w - 0.06, 0.03, d - 0.02), walnutMat, 0, y, 0)
      }
      break
    }

    case 'outdoorBench':
    case 'outdoorSet': {
      addContactShadow(w, d)
      addMesh(pool.roundedBox(w, 0.05, d, 2, 0.015), oakMat, 0, 0.44, 0)
      addMesh(pool.roundedBox(w, 0.34, 0.05, 2, 0.015), oakMat, 0, 0.64, -d / 2 + 0.03)
      addMesh(pool.box(0.05, 0.42, d * 0.8), darkMetalMat, -w / 2 + 0.08, 0.21, 0)
      addMesh(pool.box(0.05, 0.42, d * 0.8), darkMetalMat, w / 2 - 0.08, 0.21, 0)
      break
    }

    default: {
      addContactShadow(w, d)
      addMesh(pool.roundedBox(w, h, d, 2, 0.02), oakMat, 0, h / 2, 0)
      break
    }
  }

  return { group, microDetailGroup }
}
