import * as THREE from 'three'
import type { SmartHomeDeviceView } from '../types'
import type { ProceduralMaterialLibrary } from './materials'
import type { DeviceAnchorDef, FurnitureSpec, VisualStylePreset } from './types'

export interface DeviceVisualHandle {
  deviceKey: string
  group: THREE.Group
  anchorWorldPos: THREE.Vector3
  updateState: (device: SmartHomeDeviceView, lightBoost?: number) => void
  setHighlighted: (highlighted: boolean) => void
  setCutawayMode?: (cutaway: boolean) => void
  tick?: (dt: number) => void
}

/** 物理开尔文色温（2700K 暖金 -> 4000K 柔白 -> 6500K 冷白）转 Three.js 颜色 */
export function kelvinToColor(kelvin: number): THREE.Color {
  const k = Math.max(2500, Math.min(7000, kelvin || 4000))
  const warm = new THREE.Color(0xffb463)
  const neutral = new THREE.Color(0xffe9cc)
  const cool = new THREE.Color(0xdbeafe)
  if (k <= 4200) {
    return warm.clone().lerp(neutral, (k - 2500) / (4200 - 2500))
  }
  return neutral.clone().lerp(cool, (k - 4200) / (7000 - 4200))
}

function tagInteractive(obj: THREE.Object3D, deviceKey: string) {
  obj.traverse((child) => {
    child.userData.deviceKey = deviceKey
  })
}

export function buildFurnitureMesh(
  spec: FurnitureSpec,
  mats: ProceduralMaterialLibrary,
  preset: VisualStylePreset,
): THREE.Group {
  const group = new THREE.Group()
  group.position.set(spec.x, spec.y ?? 0, spec.z)
  group.rotation.y = spec.rotY

  const woodMat = mats.createStandard({ color: preset.woodTone, roughness: 0.55 })
  const walnutMat = mats.createStandard({ color: 0x5c4433, roughness: 0.52 })
  const creamClothMat = mats.createStandard({ color: 0xe6dfd3, roughness: 0.92 })
  const linenMat = mats.createStandard({ color: 0xd9d0c1, roughness: 0.9 })
  const warmFabricMat = mats.createStandard({ color: 0xc2b29b, roughness: 0.9 })
  const slateClothMat = mats.createStandard({ color: 0x64748b, roughness: 0.88 })
  const whiteLacquerMat = mats.createStandard({ color: 0xf8f6f2, roughness: 0.35 })
  const stoneTopMat = mats.createStandard({ color: 0xeae5dc, roughness: 0.25, metalness: 0.04 })
  const darkMetalMat = mats.createStandard({ color: 0x334155, roughness: 0.32, metalness: 0.72 })
  const chromeMat = mats.createStandard({ color: 0xcbd5e1, roughness: 0.18, metalness: 0.88 })

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    shadow = true,
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    mesh.position.set(x, y, z)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }

  const addContactShadow = (w: number, d: number) => {
    const cs = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.15, d * 1.15), mats.createContactShadowMaterial())
    cs.rotation.x = -Math.PI / 2
    cs.position.set(0, 0.022, 0)
    group.add(cs)
  }

  switch (spec.kind) {
    case 'bed_double':
    case 'bed_single': {
      addContactShadow(spec.w, spec.d)
      // 实木床架 + 床脚
      addBox(spec.w, 0.18, spec.d, 0, 0.15, 0, walnutMat)
      for (const [lx, lz] of [
        [-spec.w / 2 + 0.08, -spec.d / 2 + 0.08],
        [spec.w / 2 - 0.08, -spec.d / 2 + 0.08],
        [-spec.w / 2 + 0.08, spec.d / 2 - 0.08],
        [spec.w / 2 - 0.08, spec.d / 2 - 0.08],
      ]) {
        addBox(0.06, 0.08, 0.06, lx, 0.04, lz, walnutMat)
      }
      // 软包床头板 + 立体框线
      addBox(spec.w + 0.06, spec.h, 0.11, 0, spec.h / 2, -spec.d / 2 + 0.05, walnutMat)
      addBox(spec.w - 0.08, spec.h - 0.2, 0.07, 0, spec.h / 2 + 0.06, -spec.d / 2 + 0.1, linenMat)
      // 床垫
      addBox(spec.w - 0.08, 0.2, spec.d - 0.14, 0, 0.34, 0.04, whiteLacquerMat)
      // 蓬松被褥与床尾搭毯
      addBox(spec.w - 0.06, 0.11, spec.d * 0.62, 0, 0.45, spec.d * 0.15, creamClothMat)
      addBox(spec.w - 0.04, 0.05, spec.d * 0.2, 0, 0.5, spec.d * 0.34, mats.createStandard({ color: 0x9c8266, roughness: 0.92 }))
      // 4 只饱满枕头
      const pw = spec.w * 0.36
      addBox(pw, 0.1, 0.34, -spec.w * 0.22, 0.48, -spec.d * 0.3, whiteLacquerMat)
      addBox(pw, 0.1, 0.34, spec.w * 0.22, 0.48, -spec.d * 0.3, whiteLacquerMat)
      addBox(pw * 0.78, 0.09, 0.22, -spec.w * 0.21, 0.51, -spec.d * 0.22, warmFabricMat)
      addBox(pw * 0.78, 0.09, 0.22, spec.w * 0.21, 0.51, -spec.d * 0.22, warmFabricMat)
      break
    }

    case 'nightstand_lamp': {
      addContactShadow(spec.w, spec.d)
      addBox(spec.w, 0.44, spec.d, 0, 0.24, 0, walnutMat)
      addBox(spec.w - 0.04, 0.17, 0.02, 0, 0.33, spec.d / 2 + 0.01, creamClothMat)
      addBox(spec.w - 0.04, 0.17, 0.02, 0, 0.14, spec.d / 2 + 0.01, creamClothMat)
      addBox(0.1, 0.02, 0.02, 0, 0.33, spec.d / 2 + 0.02, chromeMat, false)
      // 暖光台灯
      const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.04, 14), darkMetalMat)
      lampBase.position.set(0, 0.48, 0)
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 10), chromeMat)
      stem.position.set(0, 0.56, 0)
      const shadeMat = mats.createStandard({
        color: 0xfff3df,
        emissive: 0xffb86c,
        emissiveIntensity: preset.isDarkBackdrop ? 1.1 : 0.45,
        roughness: 0.4,
      })
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.16, 16), shadeMat)
      shade.position.set(0, 0.68, 0)
      group.add(lampBase, stem, shade)
      break
    }

    case 'wardrobe': {
      addContactShadow(spec.w, spec.d)
      addBox(spec.w, spec.h, spec.d, 0, spec.h / 2, 0, woodMat)
      const doors = Math.max(2, Math.round(spec.w / 0.55))
      const dw = (spec.w - 0.06) / doors
      for (let i = 0; i < doors; i++) {
        const dx = -spec.w / 2 + 0.03 + dw * (i + 0.5)
        addBox(dw - 0.02, spec.h - 0.08, 0.025, dx, spec.h / 2, spec.d / 2 + 0.012, whiteLacquerMat)
        addBox(0.018, 0.24, 0.03, dx + (i % 2 === 0 ? dw * 0.32 : -dw * 0.32), 1.05, spec.d / 2 + 0.028, darkMetalMat, false)
      }
      break
    }

    case 'open_closet': {
      addContactShadow(spec.w, spec.d)
      // 开放式衣帽间柜体 + 暖光顶灯条 + 挂衣区
      addBox(spec.w, spec.h, 0.04, 0, spec.h / 2, -spec.d / 2 + 0.02, walnutMat)
      addBox(0.04, spec.h, spec.d, -spec.w / 2 + 0.02, spec.h / 2, 0, walnutMat)
      addBox(0.04, spec.h, spec.d, spec.w / 2 - 0.02, spec.h / 2, 0, walnutMat)
      addBox(spec.w, 0.04, spec.d, 0, spec.h - 0.02, 0, walnutMat)
      addBox(spec.w - 0.08, 0.04, spec.d - 0.05, 0, 0.55, 0, woodMat)
      addBox(spec.w - 0.08, 0.04, spec.d - 0.05, 0, 1.62, 0, woodMat)
      // 挂衣杆与彩色挂衣
      addBox(spec.w - 0.12, 0.02, 0.02, 0, 1.54, 0, chromeMat, false)
      const clothColors = [0x475569, 0xe2e8f0, 0x94a3b8, 0xd4a373, 0x3b82f6, 0x1e293b]
      for (let i = 0; i < 7; i++) {
        const cx = -spec.w * 0.35 + i * (spec.w * 0.115)
        addBox(0.05, 0.72, 0.42, cx, 1.15, 0.02, mats.createStandard({ color: clothColors[i % clothColors.length], roughness: 0.85 }))
      }
      // 柜内暖光灯条
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(spec.w - 0.16, 0.02, 0.04),
        mats.createStandard({ color: 0xffe8c2, emissive: 0xffc078, emissiveIntensity: 1.1 }),
      )
      strip.position.set(0, 1.58, 0.12)
      group.add(strip)
      break
    }

    case 'l_sofa': {
      addContactShadow(spec.w, spec.d)
      const sofaMat = mats.createStandard({ color: 0xd8cfc2, roughness: 0.9 })
      const baseWood = walnutMat
      const pillowWarm = mats.createStandard({ color: 0xc87d55, roughness: 0.88 })
      const pillowSlate = mats.createStandard({ color: 0x6b7280, roughness: 0.88 })
      // 实木底框与细高脚
      addBox(spec.w, 0.06, 0.88, 0, 0.1, -0.25, baseWood)
      addBox(0.95, 0.06, spec.d - 0.82, spec.w / 2 - 0.48, 0.1, 0.42, baseWood)
      // 3 分块座垫 + 贵妃榻垫
      const segW = (spec.w - 0.24) / 3
      for (let i = 0; i < 3; i++) {
        addBox(segW - 0.02, 0.18, 0.8, -spec.w / 2 + 0.12 + segW * (i + 0.5), 0.22, -0.23, sofaMat)
        addBox(segW - 0.03, 0.34, 0.18, -spec.w / 2 + 0.12 + segW * (i + 0.5), 0.45, -0.54, sofaMat)
      }
      addBox(0.92, 0.18, spec.d - 0.82, spec.w / 2 - 0.48, 0.22, 0.42, sofaMat)
      // 外背板与双扶手
      addBox(spec.w, 0.56, 0.12, 0, 0.42, -0.64, sofaMat)
      addBox(0.14, 0.42, 0.88, -spec.w / 2 + 0.07, 0.32, -0.25, sofaMat)
      // 抱枕
      addBox(0.28, 0.24, 0.12, -spec.w * 0.3, 0.4, -0.38, pillowWarm)
      addBox(0.28, 0.24, 0.12, -spec.w * 0.02, 0.4, -0.38, pillowSlate)
      addBox(0.28, 0.24, 0.12, spec.w * 0.28, 0.4, -0.38, pillowWarm)
      break
    }

    case 'coffee_table': {
      addContactShadow(spec.w, spec.d)
      const r = Math.min(spec.w, spec.d) * 0.44
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.04, 28), stoneTopMat)
      top.position.set(0, spec.h, 0)
      top.castShadow = true
      top.receiveShadow = true
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.72, 0.03, 24), walnutMat)
      lower.position.set(0, 0.16, 0)
      lower.castShadow = true
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, spec.h - 0.04, 18), darkMetalMat)
      ped.position.set(0, (spec.h - 0.04) / 2, 0)
      // 茶盘 + 茶杯摆件
      const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 20), walnutMat)
      tray.position.set(-0.08, spec.h + 0.03, 0.04)
      const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.06, 12), whiteLacquerMat)
      cup1.position.set(-0.12, spec.h + 0.07, 0.02)
      const cup2 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.08, 12), creamClothMat)
      cup2.position.set(0.02, spec.h + 0.08, 0.07)
      group.add(top, lower, ped, tray, cup1, cup2)
      break
    }

    case 'tv_console': {
      addContactShadow(spec.w, spec.d)
      // 悬浮胡桃木格栅背景墙 + 电视柜体
      addBox(spec.w + 0.2, 1.9, 0.04, 0, 1.05, -spec.d / 2 + 0.02, walnutMat)
      for (let i = -8; i <= 8; i++) {
        addBox(0.03, 1.85, 0.02, i * 0.13, 1.05, -spec.d / 2 + 0.045, woodMat, false)
      }
      addBox(spec.w, spec.h, spec.d, 0, spec.h / 2, 0.02, walnutMat)
      addBox(spec.w * 0.96, 0.04, spec.d * 0.94, 0, spec.h + 0.02, 0.02, stoneTopMat)
      break
    }

    case 'rug': {
      const rugMat = mats.createRugMaterial(0xcec4b4, 0xa89985)
      addBox(spec.w, 0.018, spec.d, 0, 0.024, 0, rugMat, false)
      break
    }

    case 'rug_round': {
      const rugMat = mats.createRugMaterial(0xc8bfb0, 0x9c8e7a)
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(spec.w / 2, spec.w / 2, 0.018, 32), rugMat)
      mesh.position.set(0, 0.024, 0)
      mesh.receiveShadow = true
      group.add(mesh)
      break
    }

    case 'dining_table': {
      addContactShadow(spec.w, spec.d)
      addBox(spec.w, 0.055, spec.d, 0, spec.h, 0, woodMat)
      for (const [lx, lz] of [
        [-spec.w / 2 + 0.12, -spec.d / 2 + 0.12],
        [spec.w / 2 - 0.12, -spec.d / 2 + 0.12],
        [-spec.w / 2 + 0.12, spec.d / 2 - 0.12],
        [spec.w / 2 - 0.12, spec.d / 2 - 0.12],
      ]) {
        addBox(0.055, spec.h, 0.055, lx, spec.h / 2, lz, walnutMat)
      }
      // 6 把温润木脚软包餐椅（南北各3）
      const chairMat = mats.createStandard({ color: 0x9f8872, roughness: 0.85 })
      for (const cx of [-0.52, 0, 0.52]) {
        for (const dir of [-1, 1]) {
          const cz = dir * (spec.d / 2 + 0.25)
          addBox(0.4, 0.05, 0.4, cx, 0.44, cz, chairMat)
          addBox(0.38, 0.34, 0.05, cx, 0.64, cz + dir * 0.18, chairMat)
          addBox(0.04, 0.42, 0.04, cx - 0.16, 0.21, cz - 0.16, walnutMat)
          addBox(0.04, 0.42, 0.04, cx + 0.16, 0.21, cz - 0.16, walnutMat)
          addBox(0.04, 0.42, 0.04, cx - 0.16, 0.21, cz + 0.16, walnutMat)
          addBox(0.04, 0.42, 0.04, cx + 0.16, 0.21, cz + 0.16, walnutMat)
        }
      }
      // 餐桌中心花瓶与果盘
      const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.16, 14), whiteLacquerMat)
      vase.position.set(0, spec.h + 0.11, 0)
      const flower = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 1), mats.createStandard({ color: 0x4d7c0f, roughness: 0.75 }))
      flower.position.set(0, spec.h + 0.24, 0)
      group.add(vase, flower)
      break
    }

    case 'kitchen_counter': {
      addBox(spec.w, spec.h, 0.62, 0, spec.h / 2, -spec.d / 2 + 0.34, whiteLacquerMat)
      addBox(spec.w + 0.02, 0.04, 0.66, 0, spec.h + 0.02, -spec.d / 2 + 0.34, stoneTopMat)
      addBox(0.62, spec.h, spec.d - 0.62, -spec.w / 2 + 0.32, spec.h / 2, 0.3, whiteLacquerMat)
      addBox(0.66, 0.04, spec.d - 0.62, -spec.w / 2 + 0.32, spec.h + 0.02, 0.3, stoneTopMat)
      // 暖光橱柜灯带
      const underGlow = new THREE.Mesh(
        new THREE.BoxGeometry(spec.w - 0.4, 0.02, 0.04),
        mats.createStandard({ color: 0xffedd5, emissive: 0xfdba74, emissiveIntensity: 1.0 }),
      )
      underGlow.position.set(0, spec.h + 0.56, -spec.d / 2 + 0.22)
      group.add(underGlow)
      // 灶台 + 油烟机
      addBox(0.75, 0.03, 0.44, 0.55, spec.h + 0.05, -spec.d / 2 + 0.34, mats.createStandard({ color: 0x0f172a, roughness: 0.18 }))
      addBox(0.82, 0.12, 0.48, 0.55, 1.56, -spec.d / 2 + 0.32, chromeMat)
      // 双槽水槽 + 高抛龙头
      addBox(0.64, 0.03, 0.42, -spec.w / 2 + 0.32, spec.h + 0.045, 0.45, darkMetalMat)
      addBox(0.03, 0.26, 0.03, -spec.w / 2 + 0.14, spec.h + 0.16, 0.45, chromeMat, false)
      break
    }

    case 'kitchen_island': {
      addContactShadow(spec.w, spec.d)
      addBox(spec.w, spec.h, spec.d * 0.82, 0, spec.h / 2, 0, woodMat)
      addBox(spec.w + 0.08, 0.05, spec.d + 0.08, 0, spec.h + 0.025, 0, stoneTopMat)
      // 2 张吧台高脚凳
      for (const sx of [-0.36, 0.36]) {
        const stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 16), warmFabricMat)
        stoolSeat.position.set(sx, 0.64, spec.d / 2 + 0.24)
        const stoolLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.14, 0.62, 12), darkMetalMat)
        stoolLeg.position.set(sx, 0.31, spec.d / 2 + 0.24)
        group.add(stoolSeat, stoolLeg)
      }
      break
    }

    case 'fridge': {
      addContactShadow(spec.w, spec.d)
      const steel = mats.createStandard({ color: 0xd1d5db, roughness: 0.26, metalness: 0.55 })
      addBox(spec.w, spec.h, spec.d, 0, spec.h / 2, 0, steel)
      addBox(spec.w + 0.01, 0.02, 0.04, 0, spec.h * 0.58, spec.d / 2, darkMetalMat)
      addBox(0.02, 0.55, 0.03, -0.06, spec.h * 0.72, spec.d / 2 + 0.02, chromeMat, false)
      addBox(0.02, 0.55, 0.03, 0.06, spec.h * 0.72, spec.d / 2 + 0.02, chromeMat, false)
      break
    }

    case 'shoe_cabinet':
    case 'sideboard': {
      addContactShadow(spec.w, spec.d)
      addBox(spec.w, spec.h, spec.d, 0, spec.h / 2, 0, woodMat)
      addBox(spec.w + 0.02, 0.04, spec.d + 0.02, 0, spec.h + 0.02, 0, stoneTopMat)
      addBox(0.02, spec.h - 0.1, 0.02, 0, spec.h / 2, spec.d / 2 + 0.01, darkMetalMat, false)
      break
    }

    case 'coat_rack': {
      addBox(spec.w, 0.42, spec.d, 0, 0.21, 0, woodMat)
      addBox(spec.w - 0.06, 0.06, spec.d - 0.04, 0, 0.44, 0, linenMat)
      for (let i = -3; i <= 3; i++) {
        addBox(0.05, spec.h - 0.42, 0.03, i * 0.12, spec.h / 2 + 0.2, -spec.d / 2 + 0.02, walnutMat)
      }
      break
    }

    case 'bookshelf': {
      addContactShadow(spec.w, spec.d)
      addBox(0.04, spec.h, spec.d, -spec.w / 2 + 0.02, spec.h / 2, 0, walnutMat)
      addBox(0.04, spec.h, spec.d, spec.w / 2 - 0.02, spec.h / 2, 0, walnutMat)
      addBox(spec.w, spec.h, 0.03, 0, spec.h / 2, -spec.d / 2 + 0.015, woodMat)
      const bookPal = [0x3b82f6, 0xd97706, 0x0f766e, 0xe2e8f0, 0xbe123c]
      for (let row = 0; row < 4; row++) {
        const y = 0.24 + row * 0.42
        addBox(spec.w - 0.06, 0.03, spec.d - 0.02, 0, y, 0, walnutMat)
        for (let b = 0; b < 5; b++) {
          const bx = -spec.w * 0.34 + b * (spec.w * 0.16)
          addBox(0.055, 0.24, 0.2, bx, y + 0.135, 0.02, mats.createStandard({ color: bookPal[(row + b) % bookPal.length], roughness: 0.7 }))
        }
      }
      break
    }

    case 'esports_desk': {
      addContactShadow(spec.w, spec.d)
      const carbonMat = mats.createStandard({ color: 0x1e293b, roughness: 0.38, metalness: 0.25 })
      addBox(spec.w, 0.05, spec.d, 0, spec.h, 0, carbonMat)
      addBox(0.07, spec.h, spec.d * 0.8, -spec.w / 2 + 0.1, spec.h / 2, 0, darkMetalMat)
      addBox(0.07, spec.h, spec.d * 0.8, spec.w / 2 - 0.1, spec.h / 2, 0, darkMetalMat)
      // 桌垫 + 发光键盘
      addBox(0.75, 0.01, 0.34, -0.1, spec.h + 0.03, 0.12, mats.createStandard({ color: 0x0f172a, roughness: 0.9 }))
      addBox(0.36, 0.018, 0.13, -0.12, spec.h + 0.04, 0.12, mats.createStandard({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.5 }))
      break
    }

    case 'gaming_chair': {
      const chairMat = mats.createStandard({ color: 0x1e293b, roughness: 0.55 })
      const trimMat = mats.createStandard({ color: 0x38bdf8, roughness: 0.45 })
      addBox(0.54, 0.09, 0.52, 0, 0.46, 0, chairMat)
      addBox(0.48, 0.74, 0.09, 0, 0.85, -0.22, chairMat)
      addBox(0.46, 0.08, 0.09, 0, 1.07, -0.2, trimMat)
      addBox(0.1, 0.42, 0.1, 0, 0.22, 0, darkMetalMat)
      break
    }

    case 'wall_art': {
      addBox(spec.w + 0.05, spec.h + 0.05, spec.d, 0, 0, 0, walnutMat)
      const artMat = mats.createWallArtMaterial(spec.variant ?? 0)
      addBox(spec.w - 0.04, spec.h - 0.04, 0.015, 0, 0, spec.d / 2 + 0.006, artMat, false)
      break
    }

    case 'toilet': {
      addBox(0.4, 0.42, 0.52, 0, 0.21, 0.06, whiteLacquerMat)
      addBox(0.44, 0.76, 0.2, 0, 0.38, -0.22, whiteLacquerMat)
      break
    }

    case 'vanity': {
      addContactShadow(spec.w, spec.d)
      addBox(spec.w, 0.52, spec.d, 0, 0.46, 0, woodMat)
      addBox(spec.w + 0.02, 0.04, spec.d + 0.02, 0, 0.74, 0, stoneTopMat)
      addBox(spec.w * 0.48, 0.08, spec.d * 0.65, 0, 0.78, 0.02, whiteLacquerMat)
      // LED 背光椭圆镜
      const mirrorHalo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.03, 24),
        mats.createStandard({ color: 0xfff7ed, emissive: 0xffedd5, emissiveIntensity: 0.7 }),
      )
      mirrorHalo.rotation.x = Math.PI / 2
      mirrorHalo.position.set(0, 1.32, -spec.d / 2 + 0.03)
      const mirrorGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.29, 0.29, 0.04, 24),
        mats.createStandard({ color: 0xe2e8f0, roughness: 0.1, metalness: 0.75 }),
      )
      mirrorGlass.rotation.x = Math.PI / 2
      mirrorGlass.position.set(0, 1.32, -spec.d / 2 + 0.04)
      group.add(mirrorHalo, mirrorGlass)
      break
    }

    case 'shower': {
      const glassMat = mats.createStandard({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.28,
        roughness: 0.08,
      })
      addBox(spec.w, 0.06, spec.d, 0, 0.03, 0, stoneTopMat)
      addBox(0.03, spec.h, spec.d, spec.w / 2, spec.h / 2, 0, glassMat, false)
      addBox(0.04, 1.85, 0.04, -spec.w / 2 + 0.1, 0.96, 0, chromeMat, false)
      addBox(0.22, 0.03, 0.22, -spec.w / 2 + 0.22, 1.88, 0, chromeMat, false)
      break
    }

    case 'plant': {
      addContactShadow(spec.w, spec.d)
      const potMat = mats.createStandard({ color: 0xe7e5e4, roughness: 0.55 })
      const soilMat = mats.createStandard({ color: 0x3b2f26, roughness: 0.95 })
      const leafMat = mats.createStandard({ color: 0x2f6b3c, roughness: 0.65 })
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.34, 16), potMat)
      pot.position.set(0, 0.17, 0)
      pot.castShadow = true
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 14), soilMat)
      soil.position.set(0, 0.33, 0)
      group.add(pot, soil)
      // 7 片分散叶簇形成逼真琴叶榕/龟背竹效果
      const offsets: [number, number, number, number][] = [
        [0, 0.72, 0, 0.24],
        [-0.14, 0.58, 0.12, 0.18],
        [0.15, 0.62, -0.1, 0.19],
        [-0.1, 0.82, -0.12, 0.16],
        [0.12, 0.85, 0.1, 0.17],
      ]
      for (const [lx, ly, lz, rad] of offsets) {
        const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), leafMat)
        leaf.position.set(lx, ly, lz)
        leaf.scale.set(1.1, 1.35, 0.85)
        leaf.castShadow = true
        group.add(leaf)
      }
      break
    }

    case 'outdoor_bench': {
      addContactShadow(spec.w, spec.d)
      addBox(spec.w, 0.06, spec.d, 0, 0.42, 0, woodMat)
      addBox(spec.w, 0.36, 0.06, 0, 0.64, -spec.d / 2 + 0.04, woodMat)
      addBox(spec.w * 0.9, 0.06, spec.d * 0.8, 0, 0.47, 0.02, creamClothMat)
      addBox(0.06, 0.42, spec.d * 0.85, -spec.w / 2 + 0.08, 0.21, 0, darkMetalMat)
      addBox(0.06, 0.42, spec.d * 0.85, spec.w / 2 - 0.08, 0.21, 0, darkMetalMat)
      break
    }
  }

  return group
}

export function buildDeviceVisual(
  device: SmartHomeDeviceView,
  anchor: DeviceAnchorDef,
  mats: ProceduralMaterialLibrary,
  allowPointLight = true,
): DeviceVisualHandle {
  const group = new THREE.Group()
  group.position.set(anchor.x, anchor.y, anchor.z)
  group.rotation.y = anchor.rotY

  const bodyMat = mats.createStandard({ color: 0xf8fafc, roughness: 0.3 })
  const darkMat = mats.createStandard({ color: 0x1e293b, roughness: 0.4 })
  const metalMat = mats.createStandard({ color: 0x94a3b8, roughness: 0.25, metalness: 0.75 })
  const type = device.deviceType.toUpperCase()

  const accentMat = mats.createStandard({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  })

  // 选中态微光底座环（默认隐藏，仅悬停或选中时显示，替代此前生硬常驻蓝圈）
  const highlightRingMat = mats.createStandard({
    color: 0x3b82f6,
    emissive: 0x3b82f6,
    emissiveIntensity: 1.2,
    transparent: true,
    opacity: 0,
  })
  const highlightRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.29, 28), highlightRingMat)
  highlightRing.rotation.x = -Math.PI / 2
  highlightRing.position.y = type === 'LIGHT' ? -0.06 : 0.03
  group.add(highlightRing)

  let updateState: (d: SmartHomeDeviceView, lightBoost?: number) => void = () => {}
  let setCutawayMode: ((cutaway: boolean) => void) | undefined
  let tick: ((dt: number) => void) | undefined

  if (type === 'LIGHT') {
    const shadeMat = mats.createStandard({
      color: 0xfff8ed,
      emissive: 0xffd599,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    })
    const fixtureGroup = new THREE.Group()
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.03, 20), metalMat)
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.045, 20), shadeMat)
    shade.position.y = -0.015
    fixtureGroup.add(rim, shade)
    group.add(fixtureGroup)

    // 大空间吊顶灯槽（仅在全高墙体/室内模式展示，半剖 Dollhouse 模式下自动隐藏以免悬浮遮挡家具）
    const isMajorRoomLight = new Set([
      'living_main_light',
      'dining_light',
      'master_bed_light',
      'study_esports_light',
      'kitchen_light',
    ]).has(device.deviceKey)

    let coveMat: THREE.MeshStandardMaterial | null = null
    let coveGroup: THREE.Group | null = null
    if (isMajorRoomLight) {
      coveGroup = new THREE.Group()
      coveMat = mats.createStandard({
        color: 0xffe8c2,
        emissive: 0xffc88a,
        emissiveIntensity: 0.65,
        roughness: 0.25,
      })
      const coveW = device.deviceKey === 'living_main_light' ? 2.4 : 1.6
      const coveD = device.deviceKey === 'living_main_light' ? 2.2 : 1.4
      const t = 0.04
      for (const [bx, bz, bw, bd] of [
        [0, -coveD / 2, coveW, t],
        [0, coveD / 2, coveW, t],
        [-coveW / 2, 0, t, coveD],
        [coveW / 2, 0, t, coveD],
      ]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.025, bd), coveMat)
        bar.position.set(bx, -0.04, bz)
        coveGroup.add(bar)
      }
      group.add(coveGroup)
    }

    const pointLight = allowPointLight ? new THREE.PointLight(0xffe8c2, 1.2, 7.6, 1.6) : null
    if (pointLight) {
      pointLight.position.set(0, -0.45, 0)
      group.add(pointLight)
    }

    setCutawayMode = (cutaway: boolean) => {
      if (coveGroup) coveGroup.visible = !cutaway
      // 半剖俯视时把悬浮灯盘缩到极微弱指示点，不遮挡下方沙发/床品；全高模式完整展示灯具
      fixtureGroup.scale.setScalar(cutaway ? 0.45 : 1.0)
      fixtureGroup.position.y = cutaway ? -0.32 : 0
    }

    updateState = (d, lightBoost = 1.0) => {
      const st = d.state ?? {}
      const on = Boolean(st.power)
      const brightness = Number(st.brightness ?? 80)
      const colorTemp = Number(st.colorTemp ?? 4000)
      const rgbStr = typeof st.rgb === 'string' && st.rgb.startsWith('#') ? st.rgb : null
      const color = rgbStr && !st.colorTemp ? new THREE.Color(rgbStr) : kelvinToColor(colorTemp)
      if (rgbStr && device.deviceKey === 'study_esports_light') {
        color.set(rgbStr)
      }
      if (pointLight) {
        pointLight.color.copy(color)
        pointLight.intensity = on ? (brightness / 100) * 1.45 * lightBoost : 0
      }
      shadeMat.emissive.copy(color)
      shadeMat.emissiveIntensity = on ? 0.5 + (brightness / 100) * 0.95 : 0.04
      if (coveMat) {
        coveMat.color.copy(color)
        coveMat.emissive.copy(color)
        coveMat.emissiveIntensity = on ? 0.4 + (brightness / 100) * 0.85 : 0.02
      }
    }
  } else if (type === 'AC') {
    const isTower = (anchor.assetKey ?? '').includes('tower')
    const box = new THREE.Mesh(
      isTower ? new THREE.CylinderGeometry(0.2, 0.22, 1.72, 20) : new THREE.BoxGeometry(0.94, 0.28, 0.22),
      bodyMat,
    )
    box.castShadow = true
    group.add(box)

    const vent = new THREE.Mesh(
      isTower ? new THREE.BoxGeometry(0.16, 0.72, 0.04) : new THREE.BoxGeometry(0.76, 0.05, 0.04),
      darkMat,
    )
    vent.position.set(0, isTower ? 0.24 : -0.08, isTower ? 0.2 : 0.1)
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.03), accentMat)
    led.position.set(0, isTower ? 0.65 : -0.02, isTower ? 0.21 : 0.12)
    group.add(vent, led)

    updateState = (d) => {
      const on = Boolean(d.state?.power)
      const mode = String(d.state?.mode ?? 'cool')
      const hex = !on ? 0x64748b : mode === 'heat' ? 0xf97316 : 0x38bdf8
      accentMat.color.setHex(hex)
      accentMat.emissive.setHex(hex)
      accentMat.emissiveIntensity = on ? 1.1 : 0.1
    }
  } else if (type === 'CURTAIN') {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.08), metalMat)
    rail.position.set(0, 0.35, 0)
    group.add(rail)

    const clothMat = mats.createStandard({ color: 0xe7e1d8, roughness: 0.92 })
    const leftPanel = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.0, 0.05), clothMat)
    const rightPanel = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.0, 0.05), clothMat)
    leftPanel.position.set(-0.6, -0.68, 0)
    rightPanel.position.set(0.6, -0.68, 0)
    leftPanel.castShadow = rightPanel.castShadow = true
    group.add(leftPanel, rightPanel)

    const windowSunFill = allowPointLight ? new THREE.PointLight(0xdbeafe, 0.4, 5.2, 1.6) : null
    if (windowSunFill) {
      windowSunFill.position.set(0, -0.2, -0.45)
      group.add(windowSunFill)
    }

    let targetOpenRatio = 0.5
    let currentOpenRatio = 0.5

    const applyCurtainRatio = (openRatio: number) => {
      const closedRatio = 1 - openRatio
      const scaleX = 0.16 + closedRatio * 0.92
      leftPanel.scale.x = scaleX
      rightPanel.scale.x = scaleX
      leftPanel.position.x = -1.05 + scaleX * 0.5
      rightPanel.position.x = 1.05 - scaleX * 0.5
      if (windowSunFill) {
        windowSunFill.intensity = openRatio * 1.05
      }
    }

    updateState = (d) => {
      const pos = Math.max(0, Math.min(100, Number(d.state?.position ?? 50)))
      targetOpenRatio = pos / 100
      applyCurtainRatio(currentOpenRatio)
    }

    tick = (dt) => {
      if (Math.abs(targetOpenRatio - currentOpenRatio) > 0.004) {
        currentOpenRatio += (targetOpenRatio - currentOpenRatio) * Math.min(1, dt * 6)
        applyCurtainRatio(currentOpenRatio)
      }
    }
  } else if (type === 'FAN') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.038, 0.9, 14), metalMat)
    pole.position.set(0, -0.1, 0)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.05, 18), bodyMat)
    base.position.set(0, -0.52, 0)
    const blades = new THREE.Group()
    blades.position.set(0, 0.35, 0.06)
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.02), bodyMat)
      b.rotation.z = (i * Math.PI * 2) / 3
      b.position.set(Math.sin(b.rotation.z) * 0.1, Math.cos(b.rotation.z) * 0.1, 0)
      blades.add(b)
    }
    group.add(pole, base, blades)

    let spinning = false
    let speed = 2
    updateState = (d) => {
      spinning = Boolean(d.state?.power)
      speed = Number(d.state?.speed ?? 2)
    }
    tick = (dt) => {
      if (spinning) blades.rotation.z += dt * (4 + speed * 4)
    }
  } else if (type === 'TV') {
    const screenMat = mats.createStandard({ color: 0x0f172a, emissive: 0x1e293b, emissiveIntensity: 0.2, roughness: 0.14 })
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.0, 0.05), darkMat)
    const screen = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.92, 0.02), screenMat)
    screen.position.set(0, 0, 0.025)
    group.add(frame, screen)

    updateState = (d) => {
      const on = Boolean(d.state?.power)
      screenMat.emissive.setHex(on ? 0x2563eb : 0x090d16)
      screenMat.emissiveIntensity = on ? 0.9 : 0.08
    }
  } else if (type === 'PC_STATION') {
    const monMat = mats.createStandard({ color: 0x0f172a, emissive: 0x0ea5e9, emissiveIntensity: 0.2, roughness: 0.15 })
    const leftMon = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.38, 0.03), monMat)
    leftMon.position.set(-0.34, 0.18, -0.05)
    leftMon.rotation.y = 0.16
    const rightMon = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.38, 0.03), monMat)
    rightMon.position.set(0.32, 0.18, -0.05)
    rightMon.rotation.y = -0.16
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, 0.44), darkMat)
    tower.position.set(0.78, 0.15, 0.02)
    const rgbStrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.38, 0.03), accentMat)
    rgbStrip.position.set(0.7, 0.15, 0.24)
    group.add(leftMon, rightMon, tower, rgbStrip)

    updateState = (d) => {
      const on = Boolean(d.state?.power)
      const monOn = Boolean(d.state?.monitorPower ?? on)
      monMat.emissive.setHex(monOn ? 0x38bdf8 : 0x090d16)
      monMat.emissiveIntensity = monOn ? 0.95 : 0.05
      accentMat.emissive.setHex(on ? 0x06b6d4 : 0x334155)
      accentMat.emissiveIntensity = on ? 1.25 : 0.08
    }
  } else if (type === 'WASHER') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.85, 0.6), bodyMat)
    body.castShadow = true
    const drumRing = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 20), darkMat)
    drumRing.rotation.x = Math.PI / 2
    drumRing.position.set(0, -0.04, 0.3)
    const drumGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 0.06, 20),
      mats.createStandard({ color: 0x38bdf8, transparent: true, opacity: 0.45, roughness: 0.1 }),
    )
    drumGlass.rotation.x = Math.PI / 2
    drumGlass.position.set(0, -0.04, 0.31)
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), accentMat)
    led.position.set(0.18, 0.32, 0.31)
    group.add(body, drumRing, drumGlass, led)

    updateState = (d) => {
      const on = Boolean(d.state?.power)
      accentMat.color.setHex(on ? 0x10b981 : 0x64748b)
      accentMat.emissive.setHex(on ? 0x10b981 : 0x334155)
    }
  } else if (type === 'DOOR_LOCK' || type === 'POWER_METER') {
    const box = new THREE.Mesh(
      type === 'DOOR_LOCK' ? new THREE.BoxGeometry(0.1, 0.34, 0.08) : new THREE.BoxGeometry(0.36, 0.46, 0.12),
      darkMat,
    )
    const statusLed = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), accentMat)
    statusLed.position.set(0, 0.1, 0.07)
    group.add(box, statusLed)

    updateState = (d) => {
      const safe = type === 'DOOR_LOCK' ? Boolean(d.state?.locked) : Boolean(d.state?.breakerClosed ?? true)
      const hex = safe ? 0x10b981 : 0xef4444
      accentMat.color.setHex(hex)
      accentMat.emissive.setHex(hex)
      accentMat.emissiveIntensity = 1.15
    }
  } else {
    const body = new THREE.Mesh(
      type === 'CAMERA'
        ? new THREE.ConeGeometry(0.1, 0.22, 14)
        : new THREE.CylinderGeometry(0.12, 0.12, 0.07, 16),
      bodyMat,
    )
    if (type === 'CAMERA') body.rotation.x = Math.PI / 2
    const indicator = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), accentMat)
    indicator.position.set(0, 0.07, 0.07)
    group.add(body, indicator)

    updateState = (d) => {
      const on = Boolean(d.state?.power ?? d.online)
      const hex = on ? 0x10b981 : 0x64748b
      accentMat.color.setHex(hex)
      accentMat.emissive.setHex(hex)
      accentMat.emissiveIntensity = on ? 0.95 : 0.15
    }
  }

  tagInteractive(group, device.deviceKey)
  updateState(device)

  return {
    deviceKey: device.deviceKey,
    group,
    anchorWorldPos: new THREE.Vector3(anchor.x, anchor.y + 0.25, anchor.z),
    updateState,
    setHighlighted: (highlighted: boolean) => {
      highlightRingMat.opacity = highlighted ? 0.95 : 0
    },
    setCutawayMode,
    tick,
  }
}
