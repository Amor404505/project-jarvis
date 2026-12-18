import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const POOLED_FLAG = '_pooledGeo'

function q(v: number): number {
  return Math.round(v * 1000)
}

/**
 * 共享几何体池与静态建筑合批工具：
 * 相同规格家具部件复用单一 GPU BufferGeometry，静态墙体/帽边/踢脚线按材质合并为少量 DrawCall。
 */
export class GeometryPool {
  private readonly cache = new Map<string, THREE.BufferGeometry>()

  private markPooled<T extends THREE.BufferGeometry>(key: string, factory: () => T): T {
    const existing = this.cache.get(key)
    if (existing) return existing as T
    const geo = factory()
    geo.userData[POOLED_FLAG] = true
    this.cache.set(key, geo)
    return geo
  }

  box(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `box:${q(w)}:${q(h)}:${q(d)}`
    return this.markPooled(key, () => new THREE.BoxGeometry(w, h, d))
  }

  roundedBox(w: number, h: number, d: number, segments = 2, radius = 0.025): THREE.BufferGeometry {
    const r = Math.min(radius, Math.min(w, h, d) * 0.42)
    const key = `rbox:${q(w)}:${q(h)}:${q(d)}:${segments}:${q(r)}`
    return this.markPooled(key, () => new RoundedBoxGeometry(w, h, d, segments, r))
  }

  cylinder(rt: number, rb: number, h: number, radialSegs = 16): THREE.CylinderGeometry {
    const key = `cyl:${q(rt)}:${q(rb)}:${q(h)}:${radialSegs}`
    return this.markPooled(key, () => new THREE.CylinderGeometry(rt, rb, h, radialSegs))
  }

  sphere(r: number, wSeg = 14, hSeg = 10): THREE.SphereGeometry {
    const key = `sph:${q(r)}:${wSeg}:${hSeg}`
    return this.markPooled(key, () => new THREE.SphereGeometry(r, wSeg, hSeg))
  }

  plane(w: number, h: number): THREE.PlaneGeometry {
    const key = `pln:${q(w)}:${q(h)}`
    return this.markPooled(key, () => new THREE.PlaneGeometry(w, h))
  }

  ring(innerR: number, outerR: number, segs = 28): THREE.RingGeometry {
    const key = `rng:${q(innerR)}:${q(outerR)}:${segs}`
    return this.markPooled(key, () => new THREE.RingGeometry(innerR, outerR, segs))
  }

  lathe(tag: string, points: THREE.Vector2[], segments = 20): THREE.LatheGeometry {
    const key = `lathe:${tag}:${segments}`
    return this.markPooled(key, () => new THREE.LatheGeometry(points, segments))
  }

  get size(): number {
    return this.cache.size
  }

  static isPooled(geo: THREE.BufferGeometry): boolean {
    return Boolean(geo.userData?.[POOLED_FLAG])
  }

  dispose() {
    for (const geo of this.cache.values()) {
      geo.dispose()
    }
    this.cache.clear()
  }
}

export interface BatchBucketItem {
  geometry: THREE.BufferGeometry
  matrix: THREE.Matrix4
}

/**
 * 将同材质静态网格几何体预变换后合并为单一 Mesh，显著降低 DrawCalls。
 */
export function buildMergedStaticMesh(
  items: BatchBucketItem[],
  material: THREE.Material,
  castShadow: boolean,
  receiveShadow: boolean,
): THREE.Mesh | null {
  if (items.length === 0) return null
  const prepared: THREE.BufferGeometry[] = []
  for (const item of items) {
    const base = item.geometry.index ? item.geometry.toNonIndexed() : item.geometry.clone()
    if (!base.getAttribute('uv')) {
      const count = base.getAttribute('position').count
      base.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
    }
    base.applyMatrix4(item.matrix)
    prepared.push(base)
  }
  const merged = mergeGeometries(prepared, false)
  for (const g of prepared) g.dispose()
  if (!merged) return null
  const mesh = new THREE.Mesh(merged, material)
  mesh.castShadow = castShadow
  mesh.receiveShadow = receiveShadow
  return mesh
}
