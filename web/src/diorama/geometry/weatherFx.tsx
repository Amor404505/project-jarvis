import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { WeatherCondition } from '../types'

interface WeatherFxProps {
  weather: WeatherCondition
}

function createSoftParticleTexture(isSnow: boolean): THREE.CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  if (isSnow) {
    g.addColorStop(0, 'rgba(255, 255, 255, 0.96)')
    g.addColorStop(0.45, 'rgba(235, 244, 255, 0.55)')
    g.addColorStop(1, 'rgba(220, 236, 255, 0)')
  } else {
    g.addColorStop(0, 'rgba(255, 248, 224, 0.98)')
    g.addColorStop(0.32, 'rgba(232, 240, 255, 0.42)')
    g.addColorStop(0.68, 'rgba(180, 206, 238, 0.12)')
    g.addColorStop(1, 'rgba(160, 190, 230, 0)')
  }
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function SnowParticles({ count = 240 }: { count?: number }) {
  const pointsRef = useRef<THREE.Points | null>(null)
  const snowTex = useMemo(() => createSoftParticleTexture(true), [])

  const { positions, speeds, drifts } = useMemo(() => {
    const pos = new Float32Array(count * 3)
    const spd = new Float32Array(count)
    const drf = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      pos[i * 3 + 0] = (Math.random() - 0.5) * 32
      pos[i * 3 + 1] = Math.random() * 14 - 1
      pos[i * 3 + 2] = (Math.random() - 0.5) * 32
      spd[i] = 0.65 + Math.random() * 0.95
      drf[i] = Math.random() * Math.PI * 2
    }
    return { positions: pos, speeds: spd, drifts: drf }
  }, [count])

  useFrame((state, delta) => {
    if (!pointsRef.current) return
    const dt = Math.min(delta, 0.05)
    const attr = pointsRef.current.geometry.attributes.position as THREE.BufferAttribute
    const t = state.clock.elapsedTime
    for (let i = 0; i < count; i++) {
      let x = attr.getX(i)
      let y = attr.getY(i)
      y -= speeds[i] * dt * 1.4
      x += Math.sin(t * 0.9 + drifts[i]) * dt * 0.35
      if (y < -1.5) {
        y = 12.5
        x = (Math.random() - 0.5) * 32
      }
      attr.setX(i, x)
      attr.setY(i, y)
    }
    attr.needsUpdate = true
  })

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        map={snowTex}
        size={0.28}
        transparent
        opacity={0.82}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  )
}

function RainParticles({ count = 200 }: { count?: number }) {
  const meshRef = useRef<THREE.LineSegments | null>(null)
  const { positions, speeds } = useMemo(() => {
    const pos = new Float32Array(count * 6)
    const spd = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 28
      const y = Math.random() * 14 - 1
      const z = (Math.random() - 0.5) * 28
      pos[i * 6 + 0] = x
      pos[i * 6 + 1] = y
      pos[i * 6 + 2] = z
      pos[i * 6 + 3] = x - 0.08
      pos[i * 6 + 4] = y - 0.58
      pos[i * 6 + 5] = z
      spd[i] = 9 + Math.random() * 4
    }
    return { positions: pos, speeds: spd }
  }, [count])

  useFrame((_, delta) => {
    if (!meshRef.current) return
    const dt = Math.min(delta, 0.05)
    const attr = meshRef.current.geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < count; i++) {
      const dy = speeds[i] * dt
      let y1 = attr.getY(i * 2) - dy
      let x1 = attr.getX(i * 2) - dy * 0.14
      const z1 = attr.getZ(i * 2)
      if (y1 < -1.5) {
        y1 = 12.5
        x1 = (Math.random() - 0.5) * 28
      }
      attr.setXYZ(i * 2, x1, y1, z1)
      attr.setXYZ(i * 2 + 1, x1 - 0.08, y1 - 0.58, z1)
    }
    attr.needsUpdate = true
  })

  return (
    <lineSegments ref={meshRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <lineBasicMaterial color="#B8DDF7" transparent opacity={0.45} depthWrite={false} />
    </lineSegments>
  )
}

function GlowingMoon() {
  const glowTex = useMemo(() => createSoftParticleTexture(false), [])
  return (
    <group position={[-11.5, 8.8, -11.5]}>
      {/* Moon outer atmospheric halo billboard */}
      <sprite scale={[7.2, 7.2, 1]}>
        <spriteMaterial map={glowTex} transparent opacity={0.85} depthWrite={false} />
      </sprite>
      {/* Crisp pale glowing moon sphere */}
      <mesh>
        <sphereGeometry args={[0.92, 28, 28]} />
        <meshBasicMaterial color="#F5F3EA" toneMapped={false} />
      </mesh>
    </group>
  )
}

export function WeatherFx({ weather }: WeatherFxProps) {
  return (
    <group name="weather-fx-layer">
      {weather === 'clear_night' && <GlowingMoon />}
      {weather === 'snow' && (
        <>
          <GlowingMoon />
          <SnowParticles count={260} />
        </>
      )}
      {weather === 'rain' && <RainParticles count={210} />}
    </group>
  )
}
