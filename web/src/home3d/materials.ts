import * as THREE from 'three'
import type { VisualStylePreset } from './types'

export class ProceduralMaterialLibrary {
  private readonly textures: THREE.Texture[] = []
  private readonly materials: THREE.Material[] = []
  private contactShadowTex: THREE.CanvasTexture | null = null

  private registerTex(canvas: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas)
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    this.textures.push(tex)
    return tex
  }

  private makeWoodPair(baseHex: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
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
    btx.fillStyle = 'rgb(160,160,160)'
    btx.fillRect(0, 0, size, size)

    const planks = 8
    const plankH = size / planks
    for (let i = 0; i < planks; i++) {
      const y = i * plankH
      const shade = ((i * 37) % 18) - 9
      ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, r + shade))},${Math.min(255, Math.max(0, g + shade))},${Math.min(255, Math.max(0, b + shade))})`
      ctx.fillRect(0, y, size, plankH)

      // 木纹纤维细丝
      for (let gLine = 0; gLine < 14; gLine++) {
        const gy = y + ((gLine + 0.5) / 14) * plankH
        ctx.strokeStyle = gLine % 2 === 0 ? 'rgba(60,30,10,0.06)' : 'rgba(255,255,255,0.045)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(0, gy)
        ctx.bezierCurveTo(size * 0.3, gy + ((gLine % 3) - 1) * 2, size * 0.7, gy - ((gLine % 2) - 0.5) * 2, size, gy)
        ctx.stroke()

        btx.strokeStyle = 'rgba(130,130,130,0.3)'
        btx.beginPath()
        btx.moveTo(0, gy)
        btx.lineTo(size, gy)
        btx.stroke()
      }

      // 拼缝凹槽
      ctx.strokeStyle = 'rgba(42, 24, 12, 0.25)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(size, y)
      ctx.stroke()

      btx.strokeStyle = 'rgb(60,60,60)'
      btx.lineWidth = 2.2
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

    return {
      map: this.registerTex(cMap, true),
      bump: this.registerTex(cBump, false),
    }
  }

  private makeMarblePair(baseHex: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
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
    btx.fillStyle = 'rgb(180,180,180)'
    btx.fillRect(0, 0, size, size)

    // 柔和卡拉拉石纹
    for (let i = 0; i < 12; i++) {
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(180, 158, 128, 0.14)' : 'rgba(130, 140, 155, 0.14)'
      ctx.lineWidth = 1.2 + (i % 3) * 0.6
      const y0 = (i * 44) % size
      ctx.beginPath()
      ctx.moveTo(0, y0)
      ctx.bezierCurveTo(size * 0.28, y0 + 24, size * 0.66, y0 - 22, size, (y0 + 18) % size)
      ctx.stroke()
    }

    // 大板砖缝
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)'
    ctx.lineWidth = 1.5
    btx.strokeStyle = 'rgb(95,95,95)'
    btx.lineWidth = 2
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
      map: this.registerTex(cMap, true),
      bump: this.registerTex(cBump, false),
    }
  }

  private makeTilePair(baseHex: number, isDeck = false): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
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
    btx.fillStyle = 'rgb(170,170,170)'
    btx.fillRect(0, 0, size, size)

    if (isDeck) {
      // 露台防腐木条纹
      for (let y = 0; y < size; y += 32) {
        ctx.fillStyle = (y / 32) % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)'
        ctx.fillRect(0, y, size, 30)
        ctx.fillStyle = 'rgba(30,20,12,0.38)'
        ctx.fillRect(0, y + 30, size, 2)
        btx.fillStyle = 'rgb(50,50,50)'
        btx.fillRect(0, y + 30, size, 2)
      }
    } else {
      ctx.strokeStyle = 'rgba(60, 72, 88, 0.16)'
      ctx.lineWidth = 2
      btx.strokeStyle = 'rgb(80,80,80)'
      btx.lineWidth = 2.4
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
      map: this.registerTex(cMap, true),
      bump: this.registerTex(cBump, false),
    }
  }

  createFloorMaterial(
    style: 'wood' | 'marble' | 'tile' | 'terrace' | 'study',
    preset: VisualStylePreset,
    w: number,
    d: number,
  ): THREE.MeshStandardMaterial {
    let pair: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }
    let roughness = 0.55
    let metalness = 0.04
    let bumpScale = 0.008

    if (style === 'wood' || style === 'study') {
      const tone =
        style === 'study'
          ? new THREE.Color(preset.woodTone).offsetHSL(0, -0.04, -0.06).getHex()
          : preset.woodTone
      pair = this.makeWoodPair(tone)
      pair.map.repeat.set(Math.max(1, w * 0.55), Math.max(1, d * 0.55))
      pair.bump.repeat.copy(pair.map.repeat)
      roughness = 0.48
      bumpScale = 0.01
    } else if (style === 'marble') {
      pair = this.makeMarblePair(preset.marbleTone)
      pair.map.repeat.set(Math.max(1, w * 0.42), Math.max(1, d * 0.42))
      pair.bump.repeat.copy(pair.map.repeat)
      roughness = 0.24
      metalness = 0.06
      bumpScale = 0.004
    } else if (style === 'terrace') {
      pair = this.makeTilePair(preset.terraceTone, true)
      pair.map.repeat.set(Math.max(1, w * 0.65), Math.max(1, d * 0.65))
      pair.bump.repeat.copy(pair.map.repeat)
      roughness = 0.72
      bumpScale = 0.014
    } else {
      pair = this.makeTilePair(preset.tileTone, false)
      pair.map.repeat.set(Math.max(1, w * 0.65), Math.max(1, d * 0.65))
      pair.bump.repeat.copy(pair.map.repeat)
      roughness = 0.52
      bumpScale = 0.008
    }

    const mat = new THREE.MeshStandardMaterial({
      map: pair.map,
      bumpMap: pair.bump,
      bumpScale,
      roughness,
      metalness,
    })
    this.materials.push(mat)
    return mat
  }

  createRugMaterial(baseHex: number, borderHex: number): THREE.MeshStandardMaterial {
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    const c1 = new THREE.Color(baseHex)
    const c2 = new THREE.Color(borderHex)
    ctx.fillStyle = `rgb(${Math.round(c1.r * 255)},${Math.round(c1.g * 255)},${Math.round(c1.b * 255)})`
    ctx.fillRect(0, 0, size, size)

    // 编织纹路
    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)'
      ctx.fillRect(0, y, size, 2)
    }
    ctx.strokeStyle = `rgb(${Math.round(c2.r * 255)},${Math.round(c2.g * 255)},${Math.round(c2.b * 255)})`
    ctx.lineWidth = 14
    ctx.strokeRect(14, 14, size - 28, size - 28)

    const tex = this.registerTex(canvas, true)
    tex.wrapS = THREE.ClampToEdgeWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0.0 })
    this.materials.push(mat)
    return mat
  }

  createWallArtMaterial(variant = 0): THREE.MeshStandardMaterial {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 192
    const ctx = canvas.getContext('2d')!
    const palettes = [
      ['#f3ede4', '#d4a373', '#6b705c', '#3d405b'],
      ['#eef2f6', '#7c6cf0', '#38bdf8', '#1e293b'],
      ['#f7efe5', '#c87d55', '#e6ccb2', '#4a3f35'],
    ]
    const p = palettes[variant % palettes.length]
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

    const tex = this.registerTex(canvas, true)
    tex.wrapS = THREE.ClampToEdgeWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })
    this.materials.push(mat)
    return mat
  }

  createContactShadowMaterial(): THREE.MeshBasicMaterial {
    if (!this.contactShadowTex) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 128
      const ctx = canvas.getContext('2d')!
      const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62)
      grad.addColorStop(0, 'rgba(18, 16, 14, 0.32)')
      grad.addColorStop(0.65, 'rgba(18, 16, 14, 0.14)')
      grad.addColorStop(1, 'rgba(18, 16, 14, 0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, 128, 128)
      this.contactShadowTex = this.registerTex(canvas, true)
      this.contactShadowTex.wrapS = THREE.ClampToEdgeWrapping
      this.contactShadowTex.wrapT = THREE.ClampToEdgeWrapping
    }
    const mat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
    })
    this.materials.push(mat)
    return mat
  }

  createStandard(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial(params)
    this.materials.push(mat)
    return mat
  }

  dispose() {
    for (const m of this.materials) m.dispose()
    for (const t of this.textures) t.dispose()
    this.materials.length = 0
    this.textures.length = 0
    this.contactShadowTex = null
  }
}
