import * as THREE from 'three'
import type { FloorMaterialType } from './types'

export interface ProceduralTextureSet {
  map: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
  dispose: () => void
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function configureTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = 8
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)))
}

/**
 * 高清暖橡木 / 浅胡桃木条纹地板 PBR 贴图：
 * - 木板表面微缎光（roughnessMap: 0.44~0.58，暖灯光可晕出柔和镜面光斑）
 * - 拼缝处高粗糙（0.92~0.96）+ 清晰 bumpMap 凹槽层次
 */
export function createWoodFloorTextures(
  variant: 'oak' | 'wood-warm' | 'deck' = 'oak',
): ProceduralTextureSet {
  const size = 1024
  const rng = mulberry32(variant === 'oak' ? 104729 : variant === 'wood-warm' ? 221907 : 334811)

  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = size
  colorCanvas.height = size
  const cCtx = colorCanvas.getContext('2d')!

  const roughCanvas = document.createElement('canvas')
  roughCanvas.width = size
  roughCanvas.height = size
  const rCtx = roughCanvas.getContext('2d')!

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = size
  bumpCanvas.height = size
  const bCtx = bumpCanvas.getContext('2d')!

  // Warm natural honey-oak / light walnut matching reference screenshots
  const baseRgb =
    variant === 'oak'
      ? [194, 156, 114] // warm honey oak
      : variant === 'wood-warm'
        ? [158, 124, 88] // cozy light walnut
        : [122, 114, 108] // muted charcoal-greige exterior terrace deck

  const plankRows = variant === 'deck' ? 10 : 8
  const plankCols = variant === 'deck' ? 2 : 3
  const rowH = size / plankRows
  const colW = size / plankCols

  // Dark matte recessed plank seams
  cCtx.fillStyle = `rgb(${clampByte(baseRgb[0] - 68)}, ${clampByte(baseRgb[1] - 62)}, ${clampByte(baseRgb[2] - 54)})`
  cCtx.fillRect(0, 0, size, size)
  rCtx.fillStyle = 'rgb(242, 242, 242)' // ~0.95 matte seam
  rCtx.fillRect(0, 0, size, size)
  bCtx.fillStyle = 'rgb(28, 28, 28)'
  bCtx.fillRect(0, 0, size, size)

  const seam = variant === 'deck' ? 5 : 3

  for (let row = 0; row < plankRows; row++) {
    const stagger = ((row * 0.37) % 1) * colW
    const y0 = row * rowH
    const h = rowH - seam

    for (let col = -1; col <= plankCols; col++) {
      const x0 = col * colW + stagger
      const w = colW - seam
      const toneShift = (rng() - 0.5) * 24
      const warmShift = (rng() - 0.5) * 11

      const pr = clampByte(baseRgb[0] + toneShift + warmShift)
      const pg = clampByte(baseRgb[1] + toneShift + warmShift * 0.4)
      const pb = clampByte(baseRgb[2] + toneShift - warmShift * 0.35)

      cCtx.save()
      cCtx.beginPath()
      cCtx.rect(x0 + seam / 2, y0 + seam / 2, w, h)
      cCtx.clip()

      // Subtle directional tone gradient along plank
      const grad = cCtx.createLinearGradient(x0, y0, x0 + w, y0)
      grad.addColorStop(0, `rgb(${clampByte(pr - 8)}, ${clampByte(pg - 8)}, ${clampByte(pb - 6)})`)
      grad.addColorStop(0.5, `rgb(${clampByte(pr + 6)}, ${clampByte(pg + 5)}, ${clampByte(pb + 3)})`)
      grad.addColorStop(1, `rgb(${clampByte(pr - 5)}, ${clampByte(pg - 5)}, ${clampByte(pb - 4)})`)
      cCtx.fillStyle = grad
      cCtx.fillRect(x0 + seam / 2, y0 + seam / 2, w, h)

      // Satin wood varnish roughness: interior 0.44~0.58 (112~148), deck matte 0.78~0.88
      const baseRough = variant === 'deck' ? 204 : 114
      const roughVal = clampByte(baseRough + rng() * 34)
      rCtx.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`
      rCtx.fillRect(x0 + seam / 2, y0 + seam / 2, w, h)

      const bumpVal = clampByte(196 + (rng() - 0.5) * 18)
      bCtx.fillStyle = `rgb(${bumpVal}, ${bumpVal}, ${bumpVal})`
      bCtx.fillRect(x0 + seam / 2, y0 + seam / 2, w, h)

      // Rich organic wood grain fibers + synced bump/roughness variation
      const fiberCount = variant === 'deck' ? 32 : 42
      for (let f = 0; f < fiberCount; f++) {
        const fy = y0 + seam / 2 + rng() * h
        const amp = 1.4 + rng() * 3.2
        const freq = 0.008 + rng() * 0.013
        const phase = rng() * Math.PI * 2
        const dark = rng() > 0.34
        const alpha = 0.055 + rng() * 0.11

        cCtx.strokeStyle = dark
          ? `rgba(${clampByte(pr - 54)}, ${clampByte(pg - 48)}, ${clampByte(pb - 42)}, ${alpha.toFixed(3)})`
          : `rgba(${clampByte(pr + 28)}, ${clampByte(pg + 24)}, ${clampByte(pb + 18)}, ${(alpha * 0.6).toFixed(3)})`
        cCtx.lineWidth = 0.8 + rng() * 2.1
        cCtx.beginPath()
        for (let x = x0; x <= x0 + w + 8; x += 22) {
          const dy = Math.sin(x * freq + phase) * amp
          if (x === x0) cCtx.moveTo(x, fy + dy)
          else cCtx.lineTo(x, fy + dy)
        }
        cCtx.stroke()

        if (dark && f % 2 === 0) {
          rCtx.strokeStyle = `rgba(182, 182, 182, ${(alpha * 1.6).toFixed(3)})`
          rCtx.lineWidth = 1.4
          rCtx.beginPath()
          rCtx.moveTo(x0, fy)
          rCtx.lineTo(x0 + w, fy)
          rCtx.stroke()

          bCtx.strokeStyle = `rgba(128, 128, 128, ${(alpha * 1.5).toFixed(3)})`
          bCtx.lineWidth = 1.2
          bCtx.beginPath()
          bCtx.moveTo(x0, fy)
          bCtx.lineTo(x0 + w, fy)
          bCtx.stroke()
        }
      }

      // Occasional warm natural wood knot
      if (rng() > 0.56) {
        const kx = x0 + seam + rng() * (w - 60) + 30
        const ky = y0 + seam + rng() * (h - 24) + 12
        const kr = 4 + rng() * 9
        const kGrad = cCtx.createRadialGradient(kx, ky, 1, kx, ky, kr * 2.4)
        kGrad.addColorStop(0, `rgba(${clampByte(pr - 60)}, ${clampByte(pg - 54)}, ${clampByte(pb - 46)}, 0.34)`)
        kGrad.addColorStop(1, `rgba(${clampByte(pr - 25)}, ${clampByte(pg - 22)}, ${clampByte(pb - 18)}, 0)`)
        cCtx.fillStyle = kGrad
        cCtx.save()
        cCtx.translate(kx, ky)
        cCtx.scale(2.5, 0.72)
        cCtx.beginPath()
        cCtx.arc(0, 0, kr, 0, Math.PI * 2)
        cCtx.fill()
        cCtx.restore()
      }

      cCtx.strokeStyle = `rgba(255, 245, 224, 0.14)`
      cCtx.lineWidth = 1
      cCtx.beginPath()
      cCtx.moveTo(x0 + seam / 2, y0 + seam / 2 + 1)
      cCtx.lineTo(x0 + seam / 2 + w, y0 + seam / 2 + 1)
      cCtx.stroke()

      cCtx.restore()
    }
  }

  const repeat = variant === 'deck' ? 0.42 : 0.38
  const map = configureTexture(colorCanvas, repeat, repeat, true)
  const roughnessMap = configureTexture(roughCanvas, repeat, repeat, false)
  const bumpMap = configureTexture(bumpCanvas, repeat, repeat, false)

  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose()
      roughnessMap.dispose()
      bumpMap.dispose()
    },
  }
}

/**
 * 浅灰哑光瓷砖 / 微水泥 PBR 贴图（厨卫 / 阳台）
 * 降低过亮底色，避免厨房在暖灯下发白过曝
 */
export function createMineralTileTextures(
  variant: 'tile' | 'microcement' = 'tile',
): ProceduralTextureSet {
  const size = 1024
  const rng = mulberry32(variant === 'tile' ? 882377 : 991243)

  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = size
  colorCanvas.height = size
  const cCtx = colorCanvas.getContext('2d')!

  const roughCanvas = document.createElement('canvas')
  roughCanvas.width = size
  roughCanvas.height = size
  const rCtx = roughCanvas.getContext('2d')!

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = size
  bumpCanvas.height = size
  const bCtx = bumpCanvas.getContext('2d')!

  // Deeper low-saturation architectural slate-grey (eliminates stark white kitchen washout)
  const base = variant === 'tile' ? [184, 188, 188] : [170, 174, 176]
  const grout = variant === 'tile' ? [138, 142, 143] : [144, 148, 150]

  cCtx.fillStyle = `rgb(${grout[0]}, ${grout[1]}, ${grout[2]})`
  cCtx.fillRect(0, 0, size, size)
  rCtx.fillStyle = 'rgb(238, 238, 238)'
  rCtx.fillRect(0, 0, size, size)
  bCtx.fillStyle = 'rgb(76, 76, 76)'
  bCtx.fillRect(0, 0, size, size)

  const grid = variant === 'tile' ? 4 : 2
  const cell = size / grid
  const seam = variant === 'tile' ? 4 : 2

  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const x = col * cell + seam / 2
      const y = row * cell + seam / 2
      const w = cell - seam
      const h = cell - seam
      const shift = (rng() - 0.5) * 10

      cCtx.fillStyle = `rgb(${clampByte(base[0] + shift)}, ${clampByte(base[1] + shift)}, ${clampByte(base[2] + shift)})`
      cCtx.fillRect(x, y, w, h)

      // Tile subtle satin glaze (0.56~0.66) vs microcement matte (0.80~0.88)
      const rv = clampByte((variant === 'tile' ? 148 : 206) + rng() * 20)
      rCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`
      rCtx.fillRect(x, y, w, h)

      bCtx.fillStyle = 'rgb(208, 208, 208)'
      bCtx.fillRect(x, y, w, h)

      const cloudCount = variant === 'tile' ? 16 : 30
      for (let i = 0; i < cloudCount; i++) {
        const cx = x + rng() * w
        const cy = y + rng() * h
        const rad = (variant === 'tile' ? 28 : 48) + rng() * 90
        const lighter = rng() > 0.52
        const g = cCtx.createRadialGradient(cx, cy, 2, cx, cy, rad)
        g.addColorStop(0, lighter ? 'rgba(255,255,255,0.08)' : 'rgba(98,104,108,0.09)')
        g.addColorStop(1, 'rgba(180,180,180,0)')
        cCtx.fillStyle = g
        cCtx.beginPath()
        cCtx.arc(cx, cy, rad, 0, Math.PI * 2)
        cCtx.fill()
      }

      const speckCount = variant === 'tile' ? 180 : 380
      for (let s = 0; s < speckCount; s++) {
        const sx = x + rng() * w
        const sy = y + rng() * h
        const sr = 0.6 + rng() * 1.6
        const alpha = 0.05 + rng() * 0.08
        cCtx.fillStyle = rng() > 0.45
          ? `rgba(88,92,96,${alpha.toFixed(3)})`
          : `rgba(255,255,255,${alpha.toFixed(3)})`
        cCtx.fillRect(sx, sy, sr, sr)
        bCtx.fillStyle = `rgba(148,148,148,${(alpha * 1.5).toFixed(3)})`
        bCtx.fillRect(sx, sy, sr, sr)
      }
    }
  }

  const repeat = variant === 'tile' ? 0.52 : 0.35
  const map = configureTexture(colorCanvas, repeat, repeat, true)
  const roughnessMap = configureTexture(roughCanvas, repeat, repeat, false)
  const bumpMap = configureTexture(bumpCanvas, repeat, repeat, false)

  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose()
      roughnessMap.dispose()
      bumpMap.dispose()
    },
  }
}

/** 极度干净平滑的哑光浅暖灰/米白内墙贴图（消除毛坯水泥斑驳感） */
export function createWallPlasterTextures(baseHex = '#DCD4C8'): {
  map: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
  dispose: () => void
} {
  const size = 256
  const rng = mulberry32(445519)

  const cCanvas = document.createElement('canvas')
  cCanvas.width = size
  cCanvas.height = size
  const cCtx = cCanvas.getContext('2d')!

  const bCanvas = document.createElement('canvas')
  bCanvas.width = size
  bCanvas.height = size
  const bCtx = bCanvas.getContext('2d')!

  cCtx.fillStyle = baseHex
  cCtx.fillRect(0, 0, size, size)
  bCtx.fillStyle = 'rgb(128, 128, 128)'
  bCtx.fillRect(0, 0, size, size)

  // Ultra-subtle velvety micro-grain only (zero blotchy concrete spots)
  for (let i = 0; i < 600; i++) {
    const x = rng() * size
    const y = rng() * size
    cCtx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.015)' : 'rgba(130,120,108,0.014)'
    cCtx.fillRect(x, y, 2, 2)
    const v = rng() > 0.5 ? 136 : 120
    bCtx.fillStyle = `rgb(${v},${v},${v})`
    bCtx.fillRect(x, y, 1.5, 1.5)
  }

  const map = configureTexture(cCanvas, 1.0, 1.0, true)
  const bumpMap = configureTexture(bCanvas, 2.0, 2.0, false)
  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose()
      bumpMap.dispose()
    },
  }
}

/** 浅灰白建筑摄影棚渐变背景贴图（严格对齐用户最新上传参考图） */
export function createCloudMistBackdropTexture(): THREE.CanvasTexture {
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!

  const base = ctx.createRadialGradient(size * 0.5, size * 0.48, size * 0.06, size * 0.5, size * 0.5, size * 0.72)
  base.addColorStop(0, '#F6F8FA')
  base.addColorStop(0.55, '#EEF1F5')
  base.addColorStop(1, '#E3E7ED')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/** 织物亚麻纹理（用于床单、被子、抱枕、布艺沙发） */
export function createFabricBumpTexture(): THREE.CanvasTexture {
  const size = 256
  const rng = mulberry32(551237)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'rgb(128, 128, 128)'
  ctx.fillRect(0, 0, size, size)

  for (let i = 0; i < size; i += 3) {
    ctx.fillStyle = i % 6 === 0 ? 'rgba(195,195,195,0.45)' : 'rgba(72,72,72,0.45)'
    ctx.fillRect(0, i, size, 1.2)
    ctx.fillRect(i, 0, 1.2, size)
  }
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(215,215,215,0.18)' : 'rgba(60,60,60,0.18)'
    ctx.fillRect(rng() * size, rng() * size, 2, 1)
  }
  return configureTexture(canvas, 3.0, 3.0, false)
}

export function createRugTexture(baseHex: string, borderHex: string): THREE.CanvasTexture {
  const size = 512
  const rng = mulberry32(713019)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = baseHex
  ctx.fillRect(0, 0, size, size)

  for (let i = 0; i < size; i += 4) {
    ctx.fillStyle = i % 8 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(65,58,50,0.055)'
    ctx.fillRect(0, i, size, 1.5)
    ctx.fillRect(i, 0, 1.5, size)
  }
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(80,74,66,0.07)'
    ctx.fillRect(rng() * size, rng() * size, 2, 1)
  }

  ctx.strokeStyle = borderHex
  ctx.lineWidth = 14
  ctx.strokeRect(24, 24, size - 48, size - 48)

  const tex = new THREE.CanvasTexture(canvas)
  tex.anisotropy = 4
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/** 单个家具底部径向渐变软接触阴影（fake soft contact shadow，零性能开销告别悬浮感） */
export function createFurnitureContactShadowTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, size, size)

  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.5)
  g.addColorStop(0, 'rgba(18, 14, 10, 0.56)')
  g.addColorStop(0.58, 'rgba(18, 14, 10, 0.28)')
  g.addColorStop(1, 'rgba(18, 14, 10, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/** 墙体底部与地板交界处的微弱 AO 暗部渐变贴图 */
export function createWallBaseAoTexture(): THREE.CanvasTexture {
  const w = 64
  const h = 64
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, w, h)

  const g = ctx.createLinearGradient(0, h / 2, 0, 0)
  g.addColorStop(0, 'rgba(16, 13, 10, 0.34)')
  g.addColorStop(0.35, 'rgba(16, 13, 10, 0.16)')
  g.addColorStop(1, 'rgba(16, 13, 10, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h / 2)

  const g2 = ctx.createLinearGradient(0, h / 2, 0, h)
  g2.addColorStop(0, 'rgba(16, 13, 10, 0.34)')
  g2.addColorStop(0.35, 'rgba(16, 13, 10, 0.16)')
  g2.addColorStop(1, 'rgba(16, 13, 10, 0)')
  ctx.fillStyle = g2
  ctx.fillRect(0, h / 2, w, h / 2)

  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/** 极细浅灰建筑摄影棚参考网格贴图 */
export function createArchitecturalGridTexture(isAzure: boolean): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, size, size)

  const step = 64
  ctx.strokeStyle = isAzure ? 'rgba(200, 236, 255, 0.10)' : 'rgba(128, 140, 156, 0.14)'
  ctx.lineWidth = 1
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath()
    ctx.moveTo(i, 0)
    ctx.lineTo(i, size)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, i)
    ctx.lineTo(size, i)
    ctx.stroke()
  }
  ctx.strokeStyle = isAzure ? 'rgba(220, 244, 255, 0.18)' : 'rgba(108, 122, 138, 0.22)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(0, 0, size, size)

  return configureTexture(canvas, 14, 14, false)
}

export interface FloorTextureBank {
  wood: ProceduralTextureSet
  'wood-warm': ProceduralTextureSet
  tile: ProceduralTextureSet
  microcement: ProceduralTextureSet
  deck: ProceduralTextureSet
  wallPlaster: THREE.CanvasTexture
  wallBump: THREE.CanvasTexture
  fabricBump: THREE.CanvasTexture
  wallBaseAo: THREE.CanvasTexture
  furnitureShadow: THREE.CanvasTexture
  getFloorSet: (type: FloorMaterialType) => ProceduralTextureSet
  dispose: () => void
}

export function createBaseContactShadowTexture(
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  floors: Array<{ polygon: [number, number][] }>,
  planeSize = 28,
): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, size, size)

  const toPx = (wx: number, wz: number): [number, number] => [
    ((wx + planeSize / 2) / planeSize) * size,
    ((wz + planeSize / 2) / planeSize) * size,
  ]

  const drawPolygons = () => {
    ctx.beginPath()
    for (const f of floors) {
      f.polygon.forEach(([x, z], idx) => {
        const [px, py] = toPx(x, z)
        if (idx === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      })
      ctx.closePath()
    }
    ctx.fill()
  }

  ctx.save()
  ctx.translate(-15, -13)
  ctx.filter = 'blur(30px)'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)'
  drawPolygons()
  ctx.restore()

  ctx.save()
  ctx.translate(-5, -4)
  ctx.filter = 'blur(13px)'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)'
  drawPolygons()
  ctx.restore()

  ctx.save()
  ctx.filter = 'blur(3px)'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.68)'
  drawPolygons()
  ctx.restore()

  void bounds
  const tex = new THREE.CanvasTexture(canvas)
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

export function createInteriorAoTexture(
  furniture: Array<{ position: [number, number]; rotDeg: number; size: [number, number, number]; type: string }>,
  planeSize = 20,
): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, size, size)

  const scale = size / planeSize
  const skip = new Set(['acWall', 'curtain'])

  ctx.save()
  ctx.filter = 'blur(6px)'
  ctx.fillStyle = 'rgba(18, 13, 8, 0.36)'
  for (const item of furniture) {
    if (skip.has(item.type)) continue
    const [wx, wz] = item.position
    const [fw, fd] = item.size
    const px = ((wx + planeSize / 2) / planeSize) * size
    const py = ((wz + planeSize / 2) / planeSize) * size
    ctx.save()
    ctx.translate(px, py)
    ctx.rotate((item.rotDeg * Math.PI) / 180)
    const rw = Math.max(4, fw * scale * 1.02)
    const rd = Math.max(4, fd * scale * 1.02)
    ctx.fillRect(-rw / 2, -rd / 2, rw, rd)
    ctx.restore()
  }
  ctx.restore()

  const tex = new THREE.CanvasTexture(canvas)
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

export function createFloorTextureBank(wallHex: string): FloorTextureBank {
  const wood = createWoodFloorTextures('oak')
  const woodWarm = createWoodFloorTextures('wood-warm')
  const tile = createMineralTileTextures('tile')
  const microcement = createMineralTileTextures('microcement')
  const deck = createWoodFloorTextures('deck')
  const plaster = createWallPlasterTextures(wallHex)
  const fabricBump = createFabricBumpTexture()
  const wallBaseAo = createWallBaseAoTexture()
  const furnitureShadow = createFurnitureContactShadowTexture()

  const sets: Record<FloorMaterialType, ProceduralTextureSet> = {
    wood,
    'wood-warm': woodWarm,
    tile,
    microcement,
    deck,
  }

  return {
    wood,
    'wood-warm': woodWarm,
    tile,
    microcement,
    deck,
    wallPlaster: plaster.map,
    wallBump: plaster.bumpMap,
    fabricBump,
    wallBaseAo,
    furnitureShadow,
    getFloorSet: (type: FloorMaterialType) => sets[type] ?? wood,
    dispose: () => {
      wood.dispose()
      woodWarm.dispose()
      tile.dispose()
      microcement.dispose()
      deck.dispose()
      plaster.dispose()
      fabricBump.dispose()
      wallBaseAo.dispose()
      furnitureShadow.dispose()
    },
  }
}
