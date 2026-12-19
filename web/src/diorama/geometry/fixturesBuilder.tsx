import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { LightChannelSpec, LightingMap, LightRuntimeState } from '../types'

interface SmartLightingLayerProps {
  lights: LightChannelSpec[]
  lightingMap: LightingMap
  lightsMasterOn: boolean
  lightScale: number
  floorGlowOpacity: number
  onToggleLight: (id: string) => void
  mode: 'night' | 'day'
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255, 228, 178, 0.72)')
  grad.addColorStop(0.32, 'rgba(255, 214, 148, 0.34)')
  grad.addColorStop(0.68, 'rgba(255, 204, 130, 0.08)')
  grad.addColorStop(1, 'rgba(255, 200, 120, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function FixtureMesh({
  spec,
  emissiveMatRef,
}: {
  spec: LightChannelSpec
  emissiveMatRef: React.MutableRefObject<THREE.MeshStandardMaterial | null>
}) {
  const rotY = -((spec.rotDeg ?? 0) * Math.PI) / 180
  const bodyColor = '#464A4F'
  const brassColor = '#C7A972'

  return (
    <group rotation={[0, rotY, 0]}>
      {spec.fixtureType === 'ring_chandelier' && (
        <group>
          {/* Metallic outer architectural ring */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.48, 0.024, 12, 48]} />
            <meshStandardMaterial color={brassColor} metalness={0.78} roughness={0.28} />
          </mesh>
          {/* Emissive inner diffuser ring */}
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.008, 0]}>
            <torusGeometry args={[0.44, 0.022, 12, 48]} />
            <meshStandardMaterial
              ref={emissiveMatRef}
              color="#FFF4DF"
              emissive={spec.color}
              emissiveIntensity={0}
              roughness={0.28}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {spec.fixtureType === 'led_strip' && (
        <group>
          {/* Recessed warm LED cove strip along TV feature wall */}
          <mesh>
            <boxGeometry args={[spec.stripSize?.[0] ?? 2.3, spec.stripSize?.[1] ?? 0.055, spec.stripSize?.[2] ?? 0.055]} />
            <meshStandardMaterial
              ref={emissiveMatRef}
              color="#FFF2D6"
              emissive={spec.color}
              emissiveIntensity={0}
              roughness={0.25}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {spec.fixtureType === 'linear_pendant' && (
        <group>
          {/* Brass horizontal bar suspended above dining table */}
          <mesh position={[0, 0.12, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.013, 0.013, 1.18, 12]} />
            <meshStandardMaterial color={brassColor} metalness={0.82} roughness={0.26} />
          </mesh>
          {/* Center opal glass globe */}
          <mesh position={[0, 0.02, 0]}>
            <sphereGeometry args={[0.09, 20, 20]} />
            <meshStandardMaterial
              ref={emissiveMatRef}
              color="#FFF7E8"
              emissive={spec.color}
              emissiveIntensity={0}
              roughness={0.26}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {(spec.fixtureType === 'halo_dome' || spec.fixtureType === 'vanity_light') && (
        <group>
          {/* Discreet slim recessed warm-brass halo ring (NO harsh solid white ceiling disc!) */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.13, 0.012, 8, 28]} />
            <meshStandardMaterial color={brassColor} roughness={0.38} metalness={0.72} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.105, 0.01, 8, 24]} />
            <meshStandardMaterial
              ref={emissiveMatRef}
              color="#FFE2B8"
              emissive={spec.color}
              emissiveIntensity={0}
              roughness={0.42}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {spec.fixtureType === 'panel_light' && (
        <group>
          {/* Subtle recessed linear strip instead of glaring white square panel! */}
          <mesh>
            <boxGeometry args={[0.42, 0.018, 0.08]} />
            <meshStandardMaterial color="#D8CEBF" roughness={0.62} />
          </mesh>
          <mesh position={[0, -0.005, 0]}>
            <boxGeometry args={[0.38, 0.014, 0.048]} />
            <meshStandardMaterial
              ref={emissiveMatRef}
              color="#FFE8CA"
              emissive={spec.color}
              emissiveIntensity={0}
              roughness={0.38}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {spec.fixtureType === 'entry_spot' && (
        <group>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
            <torusGeometry args={[0.095, 0.014, 10, 24]} />
            <meshStandardMaterial color={brassColor} metalness={0.72} roughness={0.32} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.085, 0.085, 0.038, 20]} />
            <meshStandardMaterial
              ref={emissiveMatRef}
              color="#FFF4DE"
              emissive={spec.color}
              emissiveIntensity={0}
              roughness={0.26}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {spec.fixtureType === 'wall_sconce' && (
        <group>
          <mesh position={[0, 0, -0.05]}>
            <boxGeometry args={[0.12, 0.22, 0.04]} />
            <meshStandardMaterial color={bodyColor} metalness={0.55} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.015]}>
            <cylinderGeometry args={[0.055, 0.055, 0.20, 16]} />
            <meshStandardMaterial
              ref={emissiveMatRef}
              color="#FFF3D8"
              emissive={spec.color}
              emissiveIntensity={0}
              roughness={0.30}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}
    </group>
  )
}

function LinearPendantSideGlobes({
  spec,
  currentLevelRef,
}: {
  spec: LightChannelSpec
  currentLevelRef: React.MutableRefObject<number>
}) {
  const mat1 = useRef<THREE.MeshStandardMaterial | null>(null)
  const mat2 = useRef<THREE.MeshStandardMaterial | null>(null)
  useFrame(() => {
    const val = currentLevelRef.current * 2.6
    if (mat1.current) mat1.current.emissiveIntensity = val
    if (mat2.current) mat2.current.emissiveIntensity = val
  })
  return (
    <>
      <mesh position={[-0.44, 0.02, 0]}>
        <sphereGeometry args={[0.075, 18, 18]} />
        <meshStandardMaterial
          ref={mat1}
          color="#FFF7E8"
          emissive={spec.color}
          emissiveIntensity={0}
          roughness={0.28}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0.44, 0.02, 0]}>
        <sphereGeometry args={[0.075, 18, 18]} />
        <meshStandardMaterial
          ref={mat2}
          color="#FFF7E8"
          emissive={spec.color}
          emissiveIntensity={0}
          roughness={0.28}
          toneMapped={false}
        />
      </mesh>
    </>
  )
}

function SmartLightNode({
  spec,
  state,
  lightsMasterOn,
  lightScale,
  floorGlowOpacity,
  glowTex,
  mode,
}: {
  spec: LightChannelSpec
  state: LightRuntimeState
  lightsMasterOn: boolean
  lightScale: number
  floorGlowOpacity: number
  glowTex: THREE.CanvasTexture
  mode: 'night' | 'day'
}) {
  const pointRef = useRef<THREE.PointLight | null>(null)
  const spotRef = useRef<THREE.SpotLight | null>(null)
  const spotTargetObj = useMemo(() => new THREE.Object3D(), [])
  const emissiveMatRef = useRef<THREE.MeshStandardMaterial | null>(null)
  const floorGlowRef = useRef<THREE.MeshBasicMaterial | null>(null)
  const currentLevelRef = useRef(lightsMasterOn && state.on ? state.brightness / 100 : 0)

  useEffect(() => {
    if (spotRef.current) {
      const [tx, ty, tz] = spec.targetOffset ?? [0, -spec.position[1], 0]
      spotTargetObj.position.set(tx, ty, tz)
      spotRef.current.target = spotTargetObj
    }
  }, [spotTargetObj, spec.targetOffset, spec.position])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const target = lightsMasterOn && state.on ? Math.max(0, Math.min(1, state.brightness / 100)) : 0
    const alpha = 1 - Math.exp(-dt * 11)
    currentLevelRef.current += (target - currentLevelRef.current) * alpha
    if (Math.abs(target - currentLevelRef.current) < 0.002) {
      currentLevelRef.current = target
    }

    const level = currentLevelRef.current
    const lightIntensity = level * spec.intensityMax * lightScale

    if (pointRef.current) {
      pointRef.current.intensity = lightIntensity
      pointRef.current.visible = lightIntensity > 0.01
    }
    if (spotRef.current) {
      spotRef.current.intensity = lightIntensity
      spotRef.current.visible = lightIntensity > 0.01
    }
    if (emissiveMatRef.current) {
      // Soft restrained warm-amber glow (no white glare patches!)
      emissiveMatRef.current.emissiveIntensity = level * 1.45
    }
    if (floorGlowRef.current) {
      floorGlowRef.current.opacity = level * floorGlowOpacity
    }
  })

  const glowW = spec.accentGlowSize?.[0] ?? 2.6
  const glowD = spec.accentGlowSize?.[1] ?? 2.6
  const floorGlowY = spec.fixtureType === 'led_strip' ? 0.025 : 0.022
  const glowOffsetX = spec.fixtureType === 'led_strip' ? -0.45 : 0

  return (
    <group name={`smart-light-${spec.id}`}>
      <group position={spec.position}>
        <FixtureMesh spec={spec} emissiveMatRef={emissiveMatRef} />
        {spec.fixtureType === 'linear_pendant' && (
          <LinearPendantSideGlobes spec={spec} currentLevelRef={currentLevelRef} />
        )}

        {spec.lightKind === 'spot' ? (
          <>
            <primitive object={spotTargetObj} />
            <spotLight
              ref={spotRef}
              color={spec.color}
              intensity={0}
              distance={spec.distance}
              decay={spec.decay}
              angle={0.78}
              penumbra={0.82}
              castShadow={Boolean(spec.castShadow)}
              shadow-mapSize={[512, 512]}
              shadow-bias={-0.0005}
              shadow-normalBias={0.02}
              shadow-radius={4}
            />
          </>
        ) : (
          <pointLight
            ref={pointRef}
            color={spec.color}
            intensity={0}
            distance={spec.distance}
            decay={spec.decay}
            castShadow={Boolean(spec.castShadow)}
            shadow-mapSize={[512, 512]}
            shadow-bias={-0.0006}
            shadow-normalBias={0.03}
            shadow-radius={4}
          />
        )}
      </group>

      {/* Soft diffused warm glow pool on the floor */}
      <mesh
        position={[spec.position[0] + glowOffsetX, floorGlowY, spec.position[2]]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={2}
      >
        <planeGeometry args={[glowW, glowD]} />
        <meshBasicMaterial
          ref={floorGlowRef}
          map={glowTex}
          color={spec.color}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}

export function SmartLightingLayer({
  lights,
  lightingMap,
  lightsMasterOn,
  lightScale,
  floorGlowOpacity,
  mode,
}: SmartLightingLayerProps) {
  const glowTex = useMemo(() => createSoftGlowTexture(), [])
  useEffect(() => () => glowTex.dispose(), [glowTex])

  return (
    <group name="smart-lighting-layer">
      {lights.map((spec) => (
        <SmartLightNode
          key={spec.id}
          spec={spec}
          state={lightingMap[spec.id] ?? { on: spec.defaultOn, brightness: spec.defaultBrightness }}
          lightsMasterOn={lightsMasterOn}
          lightScale={lightScale}
          floorGlowOpacity={floorGlowOpacity}
          glowTex={glowTex}
          mode={mode}
        />
      ))}
    </group>
  )
}
