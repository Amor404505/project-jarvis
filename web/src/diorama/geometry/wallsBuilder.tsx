import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { FloorTextureBank } from '../textures'
import { createRugTexture } from '../textures'
import type {
  FloorplanMeta,
  FloorZoneSpec,
  OpeningSpec,
  RugSpec,
  StructureSpec,
  WallSpec,
} from '../types'

interface ArchitecturalShellProps {
  floors: FloorZoneSpec[]
  walls: WallSpec[]
  structures: StructureSpec[]
  rugs: RugSpec[]
  meta: FloorplanMeta
  textureBank: FloorTextureBank
  isDay: boolean
  wallHeight: number
  wallOpacity: number // 0..85
  wallSideColor: string
  wallCapColor: string
  slabSideColor: string
}

function buildPolygonSlabGeometry(polygon: [number, number][], thickness: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  polygon.forEach(([x, z], idx) => {
    // Rotate -PI/2 around X later: (x, y) -> (x, 0, -y), so pass y = -z
    if (idx === 0) shape.moveTo(x, -z)
    else shape.lineTo(x, -z)
  })
  shape.closePath()

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 4,
  })
  geom.rotateX(-Math.PI / 2)
  geom.computeVertexNormals()
  return geom
}

function FloorSlabMesh({
  zone,
  slabThickness,
  slabSideMat,
  textureBank,
}: {
  zone: FloorZoneSpec
  slabThickness: number
  slabSideMat: THREE.MeshStandardMaterial
  textureBank: FloorTextureBank
}) {
  const elevation = zone.elevation ?? 0
  const { topGeom, baseGeom } = useMemo(() => {
    const base = buildPolygonSlabGeometry(zone.polygon, slabThickness)
    const top = buildPolygonSlabGeometry(zone.polygon, 0.014)
    return { topGeom: top, baseGeom: base }
  }, [zone.polygon, slabThickness])

  useEffect(() => {
    return () => {
      topGeom.dispose()
      baseGeom.dispose()
    }
  }, [topGeom, baseGeom])

  const texSet = textureBank.getFloorSet(zone.material)
  // roughness=1.0 multiplies directly by roughnessMap:
  // oak planks ~0.44-0.58 (soft satin sheen for warm light pools), seams ~0.95 (matte)
  const bumpScale = zone.material === 'wood' || zone.material === 'wood-warm' ? 0.012 : 0.008

  return (
    <group>
      {/* Solid dark architectural base plinth */}
      <mesh
        geometry={baseGeom}
        material={slabSideMat}
        position={[0, elevation - slabThickness - 0.014, 0]}
        receiveShadow
        castShadow
      />
      {/* Top textured PBR floor finish */}
      <mesh
        geometry={topGeom}
        position={[0, elevation - 0.014, 0]}
        receiveShadow
      >
        <meshStandardMaterial
          map={texSet.map}
          roughnessMap={texSet.roughnessMap}
          bumpMap={texSet.bumpMap}
          bumpScale={bumpScale}
          roughness={1.0}
          metalness={zone.material === 'tile' ? 0.04 : 0.02}
        />
      </mesh>
    </group>
  )
}

function RugMesh({ rug }: { rug: RugSpec }) {
  const tex = useMemo(() => createRugTexture(rug.color, rug.borderColor), [rug.color, rug.borderColor])
  useEffect(() => () => tex.dispose(), [tex])

  return (
    <mesh
      position={[rug.center[0], 0.008, rug.center[1]]}
      rotation={[0, -((rug.rotDeg ?? 0) * Math.PI) / 180, 0]}
      receiveShadow
      castShadow
    >
      <boxGeometry args={[rug.width, 0.012, rug.depth]} />
      <meshStandardMaterial map={tex} roughness={0.94} metalness={0} />
    </mesh>
  )
}

function OpeningDetail({
  op,
  wallT,
  frameMat,
  glassMat,
  doorWoodMat,
  brassMat,
  sillMat,
  isParapet,
  isDay,
}: {
  op: OpeningSpec
  wallT: number
  frameMat: THREE.MeshStandardMaterial
  glassMat: THREE.MeshStandardMaterial
  doorWoodMat: THREE.MeshStandardMaterial
  brassMat: THREE.MeshStandardMaterial
  sillMat: THREE.MeshStandardMaterial
  isParapet?: boolean
  isDay: boolean
}) {
  const w = Math.max(0.05, op.to - op.from)
  const h = Math.max(0.05, op.head - op.sill)
  const midX = (op.from + op.to) / 2
  const midY = (op.sill + op.head) / 2

  if (op.type === 'hole' && isParapet) {
    // Terrace glass balustrade sitting above low parapet wall
    const railH = 0.055
    const posts = Math.max(2, Math.round(w / 1.2) + 1)
    return (
      <group position={[midX, op.sill, 0]}>
        {/* Subtle recessed warm amber LED grazing strip along terrace rail */}
        <mesh position={[0, 0.045, 0]}>
          <boxGeometry args={[w - 0.04, 0.018, 0.024]} />
          <meshStandardMaterial
            color="#FFD7A6"
            emissive="#FFB466"
            emissiveIntensity={isDay ? 0.2 : 1.45}
            toneMapped={false}
          />
        </mesh>
        {/* Top metal handrail */}
        <mesh position={[0, h - railH / 2, 0]} material={frameMat} castShadow receiveShadow>
          <boxGeometry args={[w + 0.04, railH, wallT * 0.45]} />
        </mesh>
        {/* Tempered glass balustrade */}
        <mesh position={[0, (h - railH) / 2, 0]} material={glassMat}>
          <boxGeometry args={[w - 0.02, Math.max(0.1, h - railH), 0.016]} />
        </mesh>
        {/* Slender vertical posts */}
        {Array.from({ length: posts }).map((_, i) => {
          const px = posts === 1 ? 0 : -w / 2 + (i / (posts - 1)) * w
          return (
            <mesh key={i} position={[px, (h - railH) / 2, 0]} material={frameMat} castShadow>
              <boxGeometry args={[0.032, h - railH, 0.038]} />
            </mesh>
          )
        })}
      </group>
    )
  }

  if (op.type === 'window' || op.type === 'highWindow' || op.type === 'floorWindow') {
    const f = 0.048
    const frameDepth = Math.min(wallT * 0.62, 0.13)
    const mullions = w > 2.2 ? 2 : w > 1.25 ? 1 : 0
    return (
      <group position={[midX, midY, 0]}>
        {/* Outer perimeter aluminum frame */}
        <mesh position={[0, h / 2 - f / 2, 0]} material={frameMat} castShadow receiveShadow>
          <boxGeometry args={[w, f, frameDepth]} />
        </mesh>
        <mesh position={[0, -h / 2 + f / 2, 0]} material={frameMat} castShadow receiveShadow>
          <boxGeometry args={[w, f, frameDepth]} />
        </mesh>
        <mesh position={[-w / 2 + f / 2, 0, 0]} material={frameMat} castShadow receiveShadow>
          <boxGeometry args={[f, h - f * 2, frameDepth]} />
        </mesh>
        <mesh position={[w / 2 - f / 2, 0, 0]} material={frameMat} castShadow receiveShadow>
          <boxGeometry args={[f, h - f * 2, frameDepth]} />
        </mesh>
        {/* Vertical mullions */}
        {Array.from({ length: mullions }).map((_, i) => {
          const mx = -w / 2 + ((i + 1) / (mullions + 1)) * w
          return (
            <mesh key={i} position={[mx, 0, 0]} material={frameMat} castShadow>
              <boxGeometry args={[0.034, h - f * 2, frameDepth * 0.85]} />
            </mesh>
          )
        })}
        {/* Subtle stone windowsill ledge for raised windows */}
        {op.sill > 0.2 && (
          <mesh position={[0, -h / 2 + 0.012, 0]} material={sillMat} receiveShadow castShadow>
            <boxGeometry args={[w + 0.08, 0.028, wallT + 0.05]} />
          </mesh>
        )}
        {/* Architectural low-tint glass pane */}
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[w - f * 2, h - f * 2, 0.014]} />
          <meshPhysicalMaterial
            color={isDay ? '#D5E5F0' : '#4E6278'}
            transparent
            opacity={isDay ? 0.30 : 0.24}
            roughness={0.08}
            metalness={0.1}
            depthWrite={false}
          />
        </mesh>
      </group>
    )
  }

  if (op.type === 'sliding') {
    const f = 0.045
    const panelW = w / 2 + 0.02
    const frameDepth = Math.min(wallT * 0.72, 0.14)
    return (
      <group position={[midX, midY, 0]}>
        {/* Outer frame */}
        <mesh position={[0, h / 2 - f / 2, 0]} material={frameMat} castShadow>
          <boxGeometry args={[w, f, frameDepth]} />
        </mesh>
        <mesh position={[0, -h / 2 + f / 2, 0]} material={frameMat}>
          <boxGeometry args={[w, 0.025, frameDepth]} />
        </mesh>
        <mesh position={[-w / 2 + f / 2, 0, 0]} material={frameMat} castShadow>
          <boxGeometry args={[f, h, frameDepth]} />
        </mesh>
        <mesh position={[w / 2 - f / 2, 0, 0]} material={frameMat} castShadow>
          <boxGeometry args={[f, h, frameDepth]} />
        </mesh>
        {/* Two staggered sliding panels */}
        {[-1, 1].map((side, i) => {
          const offsetX = side * (w / 4 - 0.01)
          const offsetZ = side * 0.022
          return (
            <group key={i} position={[offsetX, 0, offsetZ]}>
              <mesh position={[0, h / 2 - f * 1.1, 0]} material={frameMat}>
                <boxGeometry args={[panelW, 0.032, 0.03]} />
              </mesh>
              <mesh position={[0, -h / 2 + f * 1.1, 0]} material={frameMat}>
                <boxGeometry args={[panelW, 0.032, 0.03]} />
              </mesh>
              <mesh position={[-panelW / 2 + 0.018, 0, 0]} material={frameMat}>
                <boxGeometry args={[0.036, h - f * 2, 0.03]} />
              </mesh>
              <mesh position={[panelW / 2 - 0.018, 0, 0]} material={frameMat}>
                <boxGeometry args={[0.036, h - f * 2, 0.03]} />
              </mesh>
              {/* Frosted translucent sliding glass pane (reference screenshots) */}
              <mesh>
                <boxGeometry args={[panelW - 0.06, h - f * 2.4, 0.012]} />
                <meshPhysicalMaterial
                  color="#DCE6EE"
                  transparent
                  opacity={0.34}
                  roughness={0.42}
                  metalness={0.05}
                  depthWrite={false}
                />
              </mesh>
            </group>
          )
        })}
      </group>
    )
  }

  if (op.type === 'door') {
    const casingT = 0.045
    const casingW = wallT + 0.032
    const doorLeafW = Math.max(0.5, w - 0.06)
    const doorLeafH = Math.max(0.45, h - 0.04)
    const hingeFrom = (op.hinge ?? 'from') === 'from'
    const pivotX = hingeFrom ? -doorLeafW / 2 : doorLeafW / 2
    const leafOffsetX = hingeFrom ? doorLeafW / 2 : -doorLeafW / 2
    const rawAngle = op.swingAngleDeg ?? 0
    const swingRad =
      (rawAngle * Math.PI) / 180 * (hingeFrom ? 1 : -1) * (op.swingSign ?? 1)
    const handleX = hingeFrom ? doorLeafW - 0.10 : -doorLeafW + 0.10
    const leafColorMat = op.isEntry ? frameMat : doorWoodMat

    return (
      <group position={[midX, op.sill, 0]}>
        {/* Door casing jambs + lintel */}
        <mesh position={[0, h - casingT / 2, 0]} material={leafColorMat} castShadow receiveShadow>
          <boxGeometry args={[w + 0.06, casingT, casingW]} />
        </mesh>
        <mesh position={[-w / 2 + 0.015, h / 2, 0]} material={leafColorMat} castShadow receiveShadow>
          <boxGeometry args={[0.04, h, casingW]} />
        </mesh>
        <mesh position={[w / 2 - 0.015, h / 2, 0]} material={leafColorMat} castShadow receiveShadow>
          <boxGeometry args={[0.04, h, casingW]} />
        </mesh>

        {/* Hinged wooden door leaf slightly ajar for inviting architectural feel */}
        <group position={[pivotX, 0.015, 0]} rotation={[0, swingRad, 0]}>
          <mesh
            position={[leafOffsetX, doorLeafH / 2, 0]}
            material={leafColorMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[doorLeafW, doorLeafH, 0.044]} />
          </mesh>
          {/* Subtle recessed panel line */}
          <mesh position={[leafOffsetX, doorLeafH * 0.5, 0.024]} castShadow={false}>
            <boxGeometry args={[doorLeafW - 0.22, doorLeafH - 0.36, 0.004]} />
            <meshStandardMaterial
              color={op.isEntry ? '#52575D' : '#BEAA8D'}
              roughness={0.78}
              metalness={op.isEntry ? 0.25 : 0.02}
            />
          </mesh>
          {/* Brass lever handles on both sides */}
          {[-1, 1].map((side) => (
            <group key={side} position={[handleX, 0.96, side * 0.038]}>
              <mesh material={brassMat}>
                <boxGeometry args={[0.035, 0.09, 0.012]} />
              </mesh>
              <mesh position={[hingeFrom ? -0.045 : 0.045, 0.005, side * 0.016]} material={brassMat}>
                <boxGeometry args={[0.10, 0.018, 0.016]} />
              </mesh>
            </group>
          ))}
        </group>
      </group>
    )
  }

  return null
}

function WallSegmentGroup({
  wall,
  defaultWallH,
  baseboardH,
  wallBoxMaterials,
  wallSideMat,
  baseboardMat,
  wallBaseAoMat,
  frameMat,
  glassMat,
  doorWoodMat,
  brassMat,
  sillMat,
  isDay,
}: {
  wall: WallSpec
  defaultWallH: number
  baseboardH: number
  wallBoxMaterials: THREE.MeshStandardMaterial[]
  wallSideMat: THREE.MeshStandardMaterial
  baseboardMat: THREE.MeshStandardMaterial
  wallBaseAoMat: THREE.MeshBasicMaterial
  frameMat: THREE.MeshStandardMaterial
  glassMat: THREE.MeshStandardMaterial
  doorWoodMat: THREE.MeshStandardMaterial
  brassMat: THREE.MeshStandardMaterial
  sillMat: THREE.MeshStandardMaterial
  isDay: boolean
}) {
  const [x1, z1] = wall.start
  const [x2, z2] = wall.end
  const dx = x2 - x1
  const dz = z2 - z1
  const len = Math.hypot(dx, dz)
  const angle = -Math.atan2(dz, dx)
  const h = wall.isParapet ? Math.min(defaultWallH, 1.08) : defaultWallH
  const t = wall.thickness
  const extLen = len + t * 0.92
  const extOffset = (extLen - len) / 2

  const ops = useMemo(() => {
    const raw = [...(wall.openings ?? [])].sort((a, b) => a.from - b.from)
    return raw.map((o) => {
      const sill = Math.min(o.sill, Math.max(0, h - 0.18))
      const head = wall.isParapet ? h : Math.min(o.head, Math.max(sill + 0.12, h - 0.08))
      return {
        ...o,
        from: Math.max(0, Math.min(len, o.from)),
        to: Math.max(0, Math.min(len, o.to)),
        sill,
        head,
      }
    })
  }, [wall.openings, len, h, wall.isParapet])

  // Split wall horizontally into solid runs & opening runs
  const runs = useMemo(() => {
    const list: Array<{ start: number; end: number; opening?: OpeningSpec }> = []
    let cursor = -extOffset
    for (const op of ops) {
      if (op.from > cursor + 0.005) {
        list.push({ start: cursor, end: op.from })
      }
      list.push({ start: op.from, end: op.to, opening: op })
      cursor = op.to
    }
    if (cursor < len + extOffset - 0.005) {
      list.push({ start: cursor, end: len + extOffset })
    }
    return list
  }, [ops, len, extOffset])

  return (
    <group position={[x1, 0, z1]} rotation={[0, angle, 0]}>
      {runs.map((run, idx) => {
        const segW = Math.max(0.01, run.end - run.start)
        const midX = (run.start + run.end) / 2

        if (!run.opening) {
          return (
            <group key={idx}>
              {/* Full-height solid wall block with #3F4246 top cap */}
              <mesh
                position={[midX, h / 2, 0]}
                material={wallBoxMaterials}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[segW, h, t]} />
              </mesh>
              {/* Recessed architectural baseboards on both faces */}
              {!wall.isParapet && (
                <>
                  <mesh
                    position={[midX, baseboardH / 2, 0]}
                    material={baseboardMat}
                    receiveShadow
                  >
                    <boxGeometry args={[segW, baseboardH, t + 0.018]} />
                  </mesh>
                  {/* Soft wall-floor ambient occlusion skirt */}
                  <mesh
                    position={[midX, 0.006, 0]}
                    rotation={[-Math.PI / 2, 0, 0]}
                    material={wallBaseAoMat}
                    renderOrder={1}
                  >
                    <planeGeometry args={[segW, t + 0.34]} />
                  </mesh>
                </>
              )}
            </group>
          )
        }

        const op = run.opening
        const sillH = Math.max(0, op.sill)
        const headH = Math.max(0, h - op.head)

        return (
          <group key={idx}>
            {/* Lower wall sill section */}
            {sillH > 0.02 && (
              <group>
                <mesh
                  position={[midX, sillH / 2, 0]}
                  material={wall.isParapet ? wallBoxMaterials : wallSideMat}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[segW, sillH, t]} />
                </mesh>
                {!wall.isParapet && (
                  <mesh position={[midX, baseboardH / 2, 0]} material={baseboardMat} receiveShadow>
                    <boxGeometry args={[segW, baseboardH, t + 0.018]} />
                  </mesh>
                )}
              </group>
            )}
            {/* Upper header section reaching cutaway plane (gets #3F4246 cap!) */}
            {headH > 0.02 && (
              <mesh
                position={[midX, op.head + headH / 2, 0]}
                material={wallBoxMaterials}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[segW, headH, t]} />
              </mesh>
            )}
            {/* Window / sliding door / hinged door / glass balustrade */}
            <OpeningDetail
              op={op}
              wallT={t}
              frameMat={frameMat}
              glassMat={glassMat}
              doorWoodMat={doorWoodMat}
              brassMat={brassMat}
              sillMat={sillMat}
              isParapet={wall.isParapet}
              isDay={isDay}
            />
          </group>
        )
      })}
    </group>
  )
}

export function ArchitecturalShell({
  floors,
  walls,
  structures,
  rugs,
  meta,
  textureBank,
  isDay,
  wallHeight,
  wallOpacity,
  wallSideColor,
  wallCapColor,
  slabSideColor,
}: ArchitecturalShellProps) {
  const alpha = Math.max(0.15, Math.min(1, 1 - wallOpacity / 100))
  const isTranslucent = alpha < 0.99

  const materials = useMemo(() => {
    const wallSide = new THREE.MeshStandardMaterial({
      color: wallSideColor,
      map: textureBank.wallPlaster,
      bumpMap: textureBank.wallBump,
      bumpScale: 0.0015, // ultra-smooth matte greige walls (zero raw concrete look)
      roughness: 0.90,
      metalness: 0.0,
      transparent: isTranslucent,
      opacity: alpha,
      depthWrite: !isTranslucent,
    })
    const wallCap = new THREE.MeshStandardMaterial({
      color: wallCapColor,
      roughness: 0.88,
      metalness: 0.01,
      transparent: isTranslucent,
      opacity: alpha,
      depthWrite: !isTranslucent,
    })
    const slabSide = new THREE.MeshStandardMaterial({
      color: slabSideColor,
      roughness: 0.86,
      metalness: 0.04,
    })
    const baseboard = new THREE.MeshStandardMaterial({
      color: meta.colors.baseboard,
      roughness: 0.84,
      metalness: 0.01,
      transparent: isTranslucent,
      opacity: alpha,
    })
    const wallBaseAo = new THREE.MeshBasicMaterial({
      map: textureBank.wallBaseAo,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    })
    const frame = new THREE.MeshStandardMaterial({
      color: meta.colors.windowFrame,
      roughness: 0.45,
      metalness: 0.42,
      transparent: isTranslucent,
      opacity: Math.max(0.35, alpha),
    })
    const doorWood = new THREE.MeshStandardMaterial({
      color: meta.colors.doorWood,
      roughness: 0.78,
      metalness: 0.02,
      transparent: isTranslucent,
      opacity: Math.max(0.35, alpha),
    })
    const brass = new THREE.MeshStandardMaterial({
      color: '#C7A972',
      roughness: 0.32,
      metalness: 0.78,
    })
    const sill = new THREE.MeshStandardMaterial({
      color: '#ECE8DF',
      roughness: 0.76,
      metalness: 0.02,
      transparent: isTranslucent,
      opacity: alpha,
    })
    const glass = new THREE.MeshPhysicalMaterial({
      color: isDay ? '#D0E4F0' : '#6A8FA8',
      transparent: true,
      opacity: isDay ? 0.28 : 0.22,
      roughness: 0.08,
      metalness: 0.12,
      depthWrite: false,
    })

    // BoxGeometry face order: +x, -x, +y (TOP CAP), -y, +z, -z
    const wallBoxArray = [wallSide, wallSide, wallCap, wallSide, wallSide, wallSide]

    return { wallSide, wallCap, wallBoxArray, slabSide, baseboard, wallBaseAo, frame, doorWood, brass, sill, glass }
  }, [meta.colors, textureBank.wallPlaster, textureBank.wallBump, textureBank.wallBaseAo, wallSideColor, wallCapColor, slabSideColor, alpha, isTranslucent, isDay])

  useEffect(() => {
    return () => {
      materials.wallSide.dispose()
      materials.wallCap.dispose()
      materials.slabSide.dispose()
      materials.baseboard.dispose()
      materials.wallBaseAo.dispose()
      materials.frame.dispose()
      materials.doorWood.dispose()
      materials.brass.dispose()
      materials.sill.dispose()
      materials.glass.dispose()
    }
  }, [materials])

  return (
    <group name="architectural-shell">
      {/* Floors & dark base plinth */}
      {floors.map((zone) => (
        <FloorSlabMesh
          key={zone.id}
          zone={zone}
          slabThickness={meta.slabThickness}
          slabSideMat={materials.slabSide}
          textureBank={textureBank}
        />
      ))}

      {/* Woven architectural rugs */}
      {rugs.map((rug) => (
        <RugMesh key={rug.id} rug={rug} />
      ))}

      {/* Walls with openings, dynamic height & transparency, baseboards, windows & doors */}
      {walls.map((wall) => (
        <WallSegmentGroup
          key={wall.id}
          wall={wall}
          defaultWallH={wallHeight}
          baseboardH={meta.baseboardHeight}
          wallBoxMaterials={materials.wallBoxArray}
          wallSideMat={materials.wallSide}
          baseboardMat={materials.baseboard}
          wallBaseAoMat={materials.wallBaseAo}
          frameMat={materials.frame}
          glassMat={materials.glass}
          doorWoodMat={materials.doorWood}
          brassMat={materials.brass}
          sillMat={materials.sill}
          isDay={isDay}
        />
      ))}

      {/* Structural flues / columns */}
      {structures.map((st) => (
        <mesh
          key={st.id}
          position={[st.center[0], Math.min(st.height, wallHeight) / 2, st.center[1]]}
          material={materials.wallBoxArray}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[st.width, Math.min(st.height, wallHeight), st.depth]} />
        </mesh>
      ))}
    </group>
  )
}
