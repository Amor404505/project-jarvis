/**
 * 平面图墙体拓扑闭合房间求解器（PSLG Half-Edge Minimal Cycle Extraction）。
 * 从墙中线线段集合自动执行 T 形交点打断、十字交点切分、最小内环多边形提取与点在多边形内判定。
 */

export interface SolverWallInput {
  x1: number
  z1: number
  x2: number
  z2: number
}

export interface SolvedPolygonRegion {
  polygon: Array<[number, number]>
  areaSqm: number
  centroid: { x: number; z: number }
  bounds: { x: number; z: number; w: number; d: number }
}

interface Pt {
  x: number
  z: number
}

const SNAP_EPS = 0.032 // 32mm 端点聚合容差（小于常见 60mm 小错台，避免误合并）
const SPLIT_EPS = 0.045 // 45mm T 型投影打断容差

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

function pointSegDist(p: Pt, a: Pt, b: Pt): { d: number; t: number; proj: Pt } {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lenSq = dx * dx + dz * dz
  if (lenSq < 1e-9) {
    return { d: dist(p, a), t: 0, proj: { x: a.x, z: a.z } }
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lenSq))
  const proj = { x: a.x + dx * t, z: a.z + dz * t }
  return { d: dist(p, proj), t, proj }
}

function segmentIntersection(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const rX = b.x - a.x
  const rZ = b.z - a.z
  const sX = d.x - c.x
  const sZ = d.z - c.z
  const denom = rX * sZ - rZ * sX
  if (Math.abs(denom) < 1e-7) return null
  const qpx = c.x - a.x
  const qpz = c.z - a.z
  const t = (qpx * sZ - qpz * sX) / denom
  const u = (qpx * rZ - qpz * rX) / denom
  if (t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999) {
    return { x: a.x + t * rX, z: a.z + t * rZ }
  }
  return null
}

export function polygonSignedArea(poly: Array<[number, number]>): number {
  let area = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i]
    const [x2, z2] = poly[(i + 1) % poly.length]
    area += x1 * z2 - x2 * z1
  }
  return area * 0.5
}

export function pointInPolygon(x: number, z: number, poly: Array<[number, number]>): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function computeCentroid(poly: Array<[number, number]>): { x: number; z: number } {
  let sx = 0
  let sz = 0
  let a2 = 0
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i]
    const [x1, z1] = poly[(i + 1) % poly.length]
    const cross = x0 * z1 - x1 * z0
    a2 += cross
    sx += (x0 + x1) * cross
    sz += (z0 + z1) * cross
  }
  if (Math.abs(a2) < 1e-6) {
    const avgX = poly.reduce((s, p) => s + p[0], 0) / (poly.length || 1)
    const avgZ = poly.reduce((s, p) => s + p[1], 0) / (poly.length || 1)
    return { x: avgX, z: avgZ }
  }
  return { x: sx / (3 * a2), z: sz / (3 * a2) }
}

function computeBounds(poly: Array<[number, number]>): { x: number; z: number; w: number; d: number } {
  let minX = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxZ = -Infinity
  for (const [px, pz] of poly) {
    if (px < minX) minX = px
    if (pz < minZ) minZ = pz
    if (px > maxX) maxX = px
    if (pz > maxZ) maxZ = pz
  }
  return {
    x: minX,
    z: minZ,
    w: Math.max(0.1, maxX - minX),
    d: Math.max(0.1, maxZ - minZ),
  }
}

export function solveClosedRoomRegions(walls: SolverWallInput[]): SolvedPolygonRegion[] {
  if (walls.length < 3) return []

  // 1. 收集所有节点并按 SNAP_EPS 聚簇
  const rawPts: Pt[] = []
  for (const w of walls) {
    if (Math.hypot(w.x2 - w.x1, w.z2 - w.z1) < 0.05) continue
    rawPts.push({ x: w.x1, z: w.z1 }, { x: w.x2, z: w.z2 })
  }

  const nodes: Pt[] = []
  const snapPoint = (p: Pt): number => {
    for (let i = 0; i < nodes.length; i++) {
      if (dist(nodes[i], p) <= SNAP_EPS) {
        return i
      }
    }
    nodes.push({ x: p.x, z: p.z })
    return nodes.length - 1
  }

  const rawSegs = walls
    .filter((w) => Math.hypot(w.x2 - w.x1, w.z2 - w.z1) >= 0.05)
    .map((w) => ({
      aIdx: snapPoint({ x: w.x1, z: w.z1 }),
      bIdx: snapPoint({ x: w.x2, z: w.z2 }),
    }))
    .filter((s) => s.aIdx !== s.bIdx)

  // 2. 计算十字交叉点与 T 型投影切分点
  const splitMap = new Map<number, Array<{ t: number; nodeIdx: number }>>()
  for (let i = 0; i < rawSegs.length; i++) {
    splitMap.set(i, [])
  }

  // T-junction: 检查任意 node 是否落在线段内部
  for (let i = 0; i < rawSegs.length; i++) {
    const a = nodes[rawSegs[i].aIdx]
    const b = nodes[rawSegs[i].bIdx]
    for (let ni = 0; ni < nodes.length; ni++) {
      if (ni === rawSegs[i].aIdx || ni === rawSegs[i].bIdx) continue
      const res = pointSegDist(nodes[ni], a, b)
      if (res.d <= SPLIT_EPS && res.t > 0.002 && res.t < 0.998) {
        splitMap.get(i)!.push({ t: res.t, nodeIdx: ni })
      }
    }
  }

  // Cross intersection: 线段交叉点
  for (let i = 0; i < rawSegs.length; i++) {
    const a = nodes[rawSegs[i].aIdx]
    const b = nodes[rawSegs[i].bIdx]
    for (let j = i + 1; j < rawSegs.length; j++) {
      const c = nodes[rawSegs[j].aIdx]
      const d = nodes[rawSegs[j].bIdx]
      const inter = segmentIntersection(a, b, c, d)
      if (!inter) continue
      const ni = snapPoint(inter)
      const ra = pointSegDist(nodes[ni], a, b)
      const rb = pointSegDist(nodes[ni], c, d)
      if (ra.t > 0.002 && ra.t < 0.998) splitMap.get(i)!.push({ t: ra.t, nodeIdx: ni })
      if (rb.t > 0.002 && rb.t < 0.998) splitMap.get(j)!.push({ t: rb.t, nodeIdx: ni })
    }
  }

  // 3. 构建无向平面图边集（去重 + 剥离悬空度<=1节点）
  const edgeSet = new Set<string>()
  const edges: Array<[number, number]> = []
  const addEdge = (u: number, v: number) => {
    if (u === v) return
    const key = u < v ? `${u}:${v}` : `${v}:${u}`
    if (edgeSet.has(key)) return
    edgeSet.add(key)
    edges.push([u, v])
  }

  for (let i = 0; i < rawSegs.length; i++) {
    const s = rawSegs[i]
    const splits = splitMap.get(i) ?? []
    splits.sort((p, q) => p.t - q.t)
    let prev = s.aIdx
    for (const sp of splits) {
      if (sp.nodeIdx !== prev && sp.nodeIdx !== s.bIdx) {
        addEdge(prev, sp.nodeIdx)
        prev = sp.nodeIdx
      }
    }
    addEdge(prev, s.bIdx)
  }

  // 4. 剥离悬空树枝（degree <= 1）
  const activeEdge = new Array<boolean>(edges.length).fill(true)
  let changed = true
  while (changed) {
    changed = false
    const deg = new Map<number, number>()
    for (let i = 0; i < edges.length; i++) {
      if (!activeEdge[i]) continue
      const [u, v] = edges[i]
      deg.set(u, (deg.get(u) ?? 0) + 1)
      deg.set(v, (deg.get(v) ?? 0) + 1)
    }
    for (let i = 0; i < edges.length; i++) {
      if (!activeEdge[i]) continue
      const [u, v] = edges[i]
      if ((deg.get(u) ?? 0) <= 1 || (deg.get(v) ?? 0) <= 1) {
        activeEdge[i] = false
        changed = true
      }
    }
  }

  // 5. 构建有向半边与每个顶点的顺/逆时针邻接排序，提取最小闭合面
  interface HalfEdge {
    id: number
    from: number
    to: number
    angle: number
    twin: number
  }
  const halfEdges: HalfEdge[] = []
  const outgoing = new Map<number, number[]>()

  for (let i = 0; i < edges.length; i++) {
    if (!activeEdge[i]) continue
    const [u, v] = edges[i]
    const nu = nodes[u]
    const nv = nodes[v]
    const id0 = halfEdges.length
    const id1 = id0 + 1
    halfEdges.push({
      id: id0,
      from: u,
      to: v,
      angle: Math.atan2(nv.z - nu.z, nv.x - nu.x),
      twin: id1,
    })
    halfEdges.push({
      id: id1,
      from: v,
      to: u,
      angle: Math.atan2(nu.z - nv.z, nu.x - nv.x),
      twin: id0,
    })
    if (!outgoing.has(u)) outgoing.set(u, [])
    if (!outgoing.has(v)) outgoing.set(v, [])
    outgoing.get(u)!.push(id0)
    outgoing.get(v)!.push(id1)
  }

  for (const list of outgoing.values()) {
    list.sort((a, b) => halfEdges[a].angle - halfEdges[b].angle)
  }

  const nextHalfEdge = new Array<number>(halfEdges.length).fill(-1)
  for (const he of halfEdges) {
    const out = outgoing.get(he.to)
    if (!out || out.length === 0) continue
    const idx = out.indexOf(he.twin)
    if (idx === -1) continue
    // 在右手法则中取 twin 的上一条边，保证沿着最小内环（CCW/CW 一致方向）遍历
    const nextIdx = (idx - 1 + out.length) % out.length
    nextHalfEdge[he.id] = out[nextIdx]
  }

  const visited = new Array<boolean>(halfEdges.length).fill(false)
  const regions: SolvedPolygonRegion[] = []

  for (let i = 0; i < halfEdges.length; i++) {
    if (visited[i]) continue
    const cycleNodes: number[] = []
    let curr = i
    let guard = 0
    let closed = false
    while (curr !== -1 && guard++ < 256) {
      if (visited[curr]) {
        closed = curr === i && cycleNodes.length >= 3
        break
      }
      visited[curr] = true
      cycleNodes.push(halfEdges[curr].from)
      curr = nextHalfEdge[curr]
    }
    if (!closed || cycleNodes.length < 3) continue

    const poly: Array<[number, number]> = cycleNodes.map((ni) => [
      Math.round(nodes[ni].x * 1000) / 1000,
      Math.round(nodes[ni].z * 1000) / 1000,
    ])
    const signed = polygonSignedArea(poly)
    // 正向内环（signed > 0）对应封闭房间，负向大环为整栋建筑外包轮廓，自动过滤
    if (signed <= 0.25) continue
    regions.push({
      polygon: poly,
      areaSqm: Math.round(signed * 100) / 100,
      centroid: computeCentroid(poly),
      bounds: computeBounds(poly),
    })
  }

  regions.sort((a, b) => b.areaSqm - a.areaSqm)
  return regions
}
