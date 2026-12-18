import * as THREE from 'three'
import type { VisualStylePreset } from './types'

/**
 * 共享 PBR 程序化材质与纹理池：
 * 相同材质种类与色调严格缓存复用纹理与材质实例，避免逐间房/逐件家具重复分配显存。
 */
export class ProceduralMaterialLibrary {
  private readonly textures = new Map<string, THREE.Texture>()
  private readonly standardMaterials = new Map<string, THREE.MeshStandardMaterial>()
  private readonly physicalMaterials = new Map<string, THREE.MeshPhysicalMaterial>()
  private readonly ownedMaterials: THREE.Material[] = []
  private readonly ownedTextures: THREE.Texture[] = []
  private anisotropy = 4

  setAnisotropy(val: number) {
    this.anisotropy = Math.max(1, val)
    for (const tex of this.textures.values()) {
      tex.anisotropy = this.anisotropy
    }
    for (const tex of this.ownedTextures) {
      tex.anisotropy = this.anisotropy
    }
  }

  private registerTex(key: string | null, canvas: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
    if (key && this.textures.has(key)) {
      return this.textures.get(key) as THREE.CanvasTexture
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = this.anisotropy
    if (key) {
      this.textures.set(key, tex)
    } else {
      this.ownedTextures.push(tex)
    }
    return tex
  }

  private getWoodPair(baseHex: number, herringbone = false): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
    const key = `wood:${herringbone ? 'h' : 'p'}:${baseHex}`
    const mapKey = `${key}:map`
    const bumpKey = `${key}:bump`
    if (this.textures.has(mapKey) && this.textures.has(bumpKey)) {
      return {
        map: this.textures.get(mapKey) as THREE.CanvasTexture,
        bump: this.textures.get(bumpKey) as THREE.CanvasTexture,
      }
    }

    const size = 512
    const cMap = document.createElement('canvas')
    const cBump = document.createElement('canvas')
    cMap.width = cBump.width = size
    cMap.height = cBump.height = size
    const ctx = cMap.getContext('2d')!
    const btx = cBump.getContext('2d')!

    const base = new THREE.Color(baseHex)
    const r = Math.round(base.r * 255)
    const g = Math.round(base.g * 255)
    const b = Math.round(base.b * 255)

    ctx.fillStyle = `rgb(${r},${g},${b})`
    ctx.fillRect(0, 0, size, size)
    btx.fillStyle = 'rgb(165,165,165)'
    btx.fillRect(0, 0, size, size)

    if (herringbone) {
      const cols = 8
      const rows = 16
      const cw = size / cols
      const ch = size / rows
      for (let ry = 0; ry < rows; ry++) {
        for (let cx = 0; cx < cols; cx++) {
          const shade = (((ry * 7 + cx * 13) % 16) - 8)
          ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, r + shade))},${Math.min(255, Math.max(0, g + shade))},${Math.min(255, Math.max(0, b + shade))})`
          ctx.fillRect(cx * cw, ry * ch, cw - 1, ch - 1)
          ctx.strokeStyle = 'rgba(42,24,12,0.22)'
          ctx.lineWidth = 1.5
          ctx.strokeRect(cx * cw, ry * ch, cw, ch)
          btx.strokeStyle = 'rgb(75,75,75)'
          btx.lineWidth = 1.8
          btx.strokeRect(cx * cw, ry * ch, cw, ch)
        }
      }
    } else {
      const planks = 8
      const plankH = size / planks
      for (let i = 0; i < planks; i++) {
        const y = i * plankH
        const shade = ((i * 37) % 18) - 9
        ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, r + shade))},${Math.min(255, Math.max(0, g + shade))},${Math.min(255, Math.max(0, b + shade))})`
        ctx.fillRect(0, y, size, plankH)

        for (let gLine = 0; gLine < 14; gLine++) {
          const gy = y + ((gLine + 0.5) / 14) * plankH
          ctx.strokeStyle = gLine % 2 === 0 ? 'rgba(60,30,10,0.065)' : 'rgba(255,255,255,0.04)'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(0, gy)
          ctx.bezierCurveTo(size * 0.3, gy + ((gLine % 3) - 1) * 2.2, size * 0.7, gy - ((gLine % 2) - 0.5) * 2.2, size, gy)
          ctx.stroke()

          btx.strokeStyle = 'rgba(130,130,130,0.28)'
          btx.beginPath()
          btx.moveTo(0, gy)
          btx.lineTo(size, gy)
          btx.stroke()
        }

        ctx.strokeStyle = 'rgba(42, 24, 12, 0.24)'
        ctx.lineWidth = 1.8
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(size, y)
        ctx.stroke()

        btx.strokeStyle = 'rgb(65,65,65)'
        btx.lineWidth = 2.0
        btx.beginPath()
        btx.moveTo(0, y)
        btx.lineTo(size, y)
        btx.stroke()

        const jointX = ((i * 173) % (size - 80)) + 40
        ctx.beginPath()
        ctx.moveTo(jointX, y)
        ctx.lineTo(jointX, y + plankH)
        ctx.stroke()
        btx.beginPath()
        btx.moveTo(jointX, y)
        btx.lineTo(jointX, y + plankH)
        btx.stroke()
      }
    }

    return {
      map: this.registerTex(mapKey, cMap, true),
      bump: this.registerTex(bumpKey, cBump, false),
    }
  }

  private getMarblePair(baseHex: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
    const mapKey = `marble:${baseHex}:map`
    const bumpKey = `marble:${baseHex}:bump`
    if (this.textures.has(mapKey) && this.textures.has(bumpKey)) {
      return {
        map: this.textures.get(mapKey) as THREE.CanvasTexture,
        bump: this.textures.get(bumpKey) as THREE.CanvasTexture,
      }
    }

    const size = 512
    const cMap = document.createElement('canvas')
    const cBump = document.createElement('canvas')
    cMap.width = cBump.width = size
    cMap.height = cBump.height = size
    const ctx = cMap.getContext('2d')!
    const btx = cBump.getContext('2d')!

    const base = new THREE.Color(baseHex)
    ctx.fillStyle = `rgb(${Math.round(base.r * 255)},${Math.round(base.g * 255)},${Math.round(base.b * 255)})`
    ctx.fillRect(0, 0, size, size)
    btx.fillStyle = 'rgb(184,184,184)'
    btx.fillRect(0, 0, size, size)

    // 柔和卡拉拉石纹
    for (let i = 0; i < 14; i++) {
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(182, 160, 132, 0.16)' : 'rgba(138, 148, 160, 0.14)'
      ctx.lineWidth = 1.0 + (i % 3) * 0.7
      const y0 = (i * 39) % size
      ctx.beginPath()
      ctx.moveTo(0, y0)
      ctx.bezierCurveTo(size * 0.3, y0 + 26, size * 0.68, y0 - 24, size, (y0 + 16) % size)
      ctx.stroke()
    }

    ctx.strokeStyle = 'rgba(70, 65, 58, 0.11)'
    ctx.lineWidth = 1.4
    btx.strokeStyle = 'rgb(100,100,100)'
    btx.lineWidth = 1.8
    for (let p = 0; p <= size; p += 256) {
      ctx.beginPath()
      ctx.moveTo(p, 0)
      ctx.lineTo(p, size)
      ctx.moveTo(0, p)
      ctx.lineTo(size, p)
      ctx.stroke()

      btx.beginPath()
      btx.moveTo(p, 0)
      btx.lineTo(p, size)
      btx.moveTo(0, p)
      btx.lineTo(size, p)
      btx.stroke()
    }

    return {
      map: this.registerTex(mapKey, cMap, true),
      bump: this.registerTex(bumpKey, cBump, false),
    }
  }

  private getTilePair(baseHex: number, isDeck = false, terrazzo = false): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
    const mode = isDeck ? 'deck' : terrazzo ? 'terrazzo' : 'tile'
    const mapKey = `${mode}:${baseHex}:map`
    const bumpKey = `${mode}:${baseHex}:bump`
    if (this.textures.has(mapKey) && this.textures.has(bumpKey)) {
      return {
        map: this.textures.get(mapKey) as THREE.CanvasTexture,
        bump: this.textures.get(bumpKey) as THREE.CanvasTexture,
      }
    }

    const size = 512
    const cMap = document.createElement('canvas')
    const cBump = document.createElement('canvas')
    cMap.width = cBump.width = size
    cMap.height = cBump.height = size
    const ctx = cMap.getContext('2d')!
    const btx = cBump.getContext('2d')!

    const base = new THREE.Color(baseHex)
    ctx.fillStyle = `rgb(${Math.round(base.r * 255)},${Math.round(base.g * 255)},${Math.round(base.b * 255)})`
    ctx.fillRect(0, 0, size, size)
    btx.fillStyle = 'rgb(172,172,172)'
    btx.fillRect(0, 0, size, size)

    if (isDeck) {
      for (let y = 0; y < size; y += 32) {
        ctx.fillStyle = (y / 32) % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.055)'
        ctx.fillRect(0, y, size, 30)
        ctx.fillStyle = 'rgba(30,20,12,0.34)'
        ctx.fillRect(0, y + 30, size, 2)
        btx.fillStyle = 'rgb(52,52,52)'
        btx.fillRect(0, y + 30, size, 2)
      }
    } else if (terrazzo) {
      const chips = ['#9ca3af', '#cbd5e1', '#d6b89c', '#64748b']
      for (let i = 0; i < 180; i++) {
        const px = (i * 97) % size
        const py = (i * 151) % size
        ctx.fillStyle = chips[i % chips.length]
        ctx.fillRect(px, py, 3 + (i % 4), 3 + ((i * 3) % 4))
      }
    } else {
      ctx.strokeStyle = 'rgba(72, 82, 96, 0.16)'
      ctx.lineWidth = 2
      btx.strokeStyle = 'rgb(84,84,84)'
      btx.lineWidth = 2.2
      for (let i = 0; i <= size; i += 128) {
        ctx.beginPath()
        ctx.moveTo(i, 0)
        ctx.lineTo(i, size)
        ctx.moveTo(0, i)
        ctx.lineTo(size, i)
        ctx.stroke()

        btx.beginPath()
        btx.moveTo(i, 0)
        btx.lineTo(i, size)
        btx.moveTo(0, i)
        btx.lineTo(size, i)
        btx.stroke()
      }
    }

    return {
      map: this.registerTex(mapKey, cMap, true),
      bump: this.registerTex(bumpKey, cBump, false),
    }
  }

  /**
   * 创建按房间世界尺寸精确平铺的材质（支持 wood/oak/walnut/herring/marble/tile/bath/cement/terrazzo/deck）。
   * 重要：材质颜色由装修材料本身决定，不因 Light/Dark 背景模式而变色！
   */
  createFloorMaterialByName(
    matName: string,
    _preset?: VisualStylePreset,
  ): THREE.MeshStandardMaterial {
    const keyName = (matName || 'oak').trim()
    const cacheKey = `floor:${keyName}`
    const cached = this.standardMaterials.get(cacheKey)
    if (cached) return cached

    let pair: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }
    let roughness = 0.5
    let metalness = 0.04
    let bumpScale = 0.009

    if (keyName === 'walnut') {
      pair = this.getWoodPair(0x8d6342, false)
      roughness = 0.46
      bumpScale = 0.011
    } else if (keyName === 'herring') {
      pair = this.getWoodPair(0xb8895b, true)
      roughness = 0.46
      bumpScale = 0.01
    } else if (keyName === 'oak' || keyName === 'wood' || keyName === 'study') {
      pair = this.getWoodPair(0xc59563, false)
      roughness = 0.48
      bumpScale = 0.01
    } else if (keyName === 'marble') {
      pair = this.getMarblePair(0xede9e1)
      roughness = 0.22
      metalness = 0.06
      bumpScale = 0.004
    } else if (keyName === 'deck' || keyName === 'terrace') {
      pair = this.getTilePair(0xa58462, true, false)
      roughness = 0.72
      bumpScale = 0.014
    } else if (keyName === 'terrazzo') {
      pair = this.getTilePair(0xe3e0d8, false, true)
      roughness = 0.42
      bumpScale = 0.006
    } else if (keyName === 'cement') {
      pair = this.getTilePair(0xc9c6be, false, false)
      roughness = 0.78
      bumpScale = 0.004
    } else {
      // bath / tile
      pair = this.getTilePair(0xdcd9d2, false, false)
      roughness = 0.38
      metalness = 0.04
      bumpScale = 0.008
    }

    const mat = new THREE.MeshStandardMaterial({
      map: pair.map,
      bumpMap: pair.bump,
      bumpScale,
      roughness,
      metalness,
    })
    this.standardMaterials.set(cacheKey, mat)
    return mat
  }

  /** 兼容旧版 Home3DEngine 调用签名 */
  createFloorMaterial(
    style: 'wood' | 'marble' | 'tile' | 'terrace' | 'study',
    preset: VisualStylePreset,
    _w: number,
    _d: number,
  ): THREE.MeshStandardMaterial {
    return this.createFloorMaterialByName(style, preset)
  }

  createRugMaterial(baseHex: number, borderHex: number): THREE.MeshStandardMaterial {
    const key = `rug:${baseHex}:${borderHex}`
    const cached = this.standardMaterials.get(key)
    if (cached) return cached

    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    const c1 = new THREE.Color(baseHex)
    const c2 = new THREE.Color(borderHex)
    ctx.fillStyle = `rgb(${Math.round(c1.r * 255)},${Math.round(c1.g * 255)},${Math.round(c1.b * 255)})`
    ctx.fillRect(0, 0, size, size)

    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)'
      ctx.fillRect(0, y, size, 2)
    }
    ctx.strokeStyle = `rgb(${Math.round(c2.r * 255)},${Math.round(c2.g * 255)},${Math.round(c2.b * 255)})`
    ctx.lineWidth = 12
    ctx.strokeRect(12, 12, size - 24, size - 24)

    const tex = this.registerTex(`rugTex:${baseHex}:${borderHex}`, canvas, true)
    tex.wrapS = THREE.ClampToEdgeWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0.0 })
    this.standardMaterials.set(key, mat)
    return mat
  }

  createWallArtMaterial(variant = 0): THREE.MeshStandardMaterial {
    const v = variant % 3
    const key = `wallArt:${v}`
    const cached = this.standardMaterials.get(key)
    if (cached) return cached

    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 192
    const ctx = canvas.getContext('2d')!
    const palettes = [
      ['#f3ede4', '#d4a373', '#6b705c', '#3d405b'],
      ['#eef2f6', '#7c6cf0', '#38bdf8', '#1e293b'],
      ['#f7efe5', '#c87d55', '#e6ccb2', '#4a3f35'],
    ]
    const p = palettes[v]
    ctx.fillStyle = p[0]
    ctx.fillRect(0, 0, 256, 192)
    ctx.fillStyle = p[1]
    ctx.beginPath()
    ctx.arc(92, 92, 52, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = p[2]
    ctx.fillRect(128, 52, 82, 96)
    ctx.strokeStyle = p[3]
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(42, 148)
    ctx.quadraticCurveTo(132, 62, 218, 128)
    ctx.stroke()

    const tex = this.registerTex(`wallArtTex:${v}`, canvas, true)
    tex.wrapS = THREE.ClampToEdgeWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })
    this.standardMaterials.set(key, mat)
    return mat
  }

  createContactShadowMaterial(): THREE.MeshBasicMaterial {
    const texKey = 'contactShadowTex'
    let tex = this.textures.get(texKey) as THREE.CanvasTexture | undefined
    if (!tex) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 128
      const ctx = canvas.getContext('2d')!
      const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 62)
      grad.addColorStop(0, 'rgba(15, 13, 11, 0.28)')
      grad.addColorStop(0.65, 'rgba(15, 13, 11, 0.11)')
      grad.addColorStop(1, 'rgba(15, 13, 11, 0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, 128, 128)
      tex = this.registerTex(texKey, canvas, true)
      tex.wrapS = THREE.ClampToEdgeWrapping
      tex.wrapT = THREE.ClampToEdgeWrapping
    }
    const existing = this.ownedMaterials.find((m) => m.name === 'contactShadowMat') as THREE.MeshBasicMaterial | undefined
    if (existing) return existing
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    })
    mat.name = 'contactShadowMat'
    this.ownedMaterials.push(mat)
    return mat
  }

  /**
   * 缓存复用通用 PBR Standard 材质，显著减少材质对象与着色器编译开销。
   */
  getSharedStandard(key: string, params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const existing = this.standardMaterials.get(key)
    if (existing) return existing
    const mat = new THREE.MeshStandardMaterial(params)
    this.standardMaterials.set(key, mat)
    return mat
  }

  getSharedGlass(key: string, color = 0xc9e8ff, opacity = 0.28): THREE.MeshPhysicalMaterial {
    const existing = this.physicalMaterials.get(key)
    if (existing) return existing
    const mat = new THREE.MeshPhysicalMaterial({
      color,
      transparent: true,
      opacity,
      roughness: 0.08,
      metalness: 0.05,
      reflectivity: 0.85,
      depthWrite: false,
    })
    this.physicalMaterials.set(key, mat)
    return mat
  }

  createStandard(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial(params)
    this.ownedMaterials.push(mat)
    return mat
  }

  dispose() {
    for (const m of this.standardMaterials.values()) m.dispose()
    for (const m of this.physicalMaterials.values()) m.dispose()
    for (const m of this.ownedMaterials) m.dispose()
    for (const t of this.textures.values()) t.dispose()
    for (const t of this.ownedTextures) t.dispose()
    this.standardMaterials.clear()
    this.physicalMaterials.clear()
    this.ownedMaterials.length = 0
    this.textures.clear()
    this.ownedTextures.length = 0
  }
}
