import { useCallback, useEffect, useMemo, useRef } from 'react'
import { Environment, Lightformer, OrbitControls, OrthographicCamera } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { ArchitecturalShell } from './geometry/wallsBuilder'
import { DevicePinsLayer } from './geometry/devicePins'
import { SmartLightingLayer } from './geometry/fixturesBuilder'
import { FurnitureLayer } from './geometry/furnitureBuilder'
import { WeatherFx } from './geometry/weatherFx'
import {
  createArchitecturalGridTexture,
  createBaseContactShadowTexture,
  createCloudMistBackdropTexture,
  createFloorTextureBank,
} from './textures'
import { UNIFIED_THEME } from './themes'
import type {
  AcMap,
  CurtainMap,
  DeviceCategory,
  FloorplanData,
  GenericDeviceMap,
  LightingMap,
  ModalId,
  Model3DSettings,
} from './types'

interface DioramaSceneProps {
  floorplan: FloorplanData
  settings: Model3DSettings
  focusedRoomId: string | null
  activeCategory: DeviceCategory
  lightingMap: LightingMap
  acMap: AcMap
  curtainMap: CurtainMap
  genericMap: GenericDeviceMap
  selectedDeviceId: string | null
  orbitLockedRef: React.MutableRefObject<boolean>
  onLockOrbit: () => void
  onSelectDevice: (id: string | null) => void
  onToggleLight: (lightId: string) => void
  onBrightnessChange: (lightId: string, val: number) => void
  onToggleAc: (devId: string) => void
  onAcTempChange: (devId: string, delta: number) => void
  onCurtainChange: (devId: string, pos: number) => void
  onToggleGeneric: (devId: string) => void
  onOpenModal: (modal: ModalId, hostId?: 'nas' | 'win' | 'mac') => void
  cameraAction: { type: 'reset' | 'zoomIn' | 'zoomOut'; seq: number }
}

function getCameraPos(
  azimuthDeg: number,
  elevationDeg: number,
  radius: number,
  target: THREE.Vector3,
): THREE.Vector3 {
  const az = (azimuthDeg * Math.PI) / 180
  const el = (elevationDeg * Math.PI) / 180
  return new THREE.Vector3(
    target.x + radius * Math.cos(el) * Math.sin(az),
    target.y + radius * Math.sin(el),
    target.z + radius * Math.cos(el) * Math.cos(az),
  )
}

function SceneRig({
  floorplan,
  settings,
  focusedRoomId,
  cameraAction,
  orbitLockedRef,
}: {
  floorplan: FloorplanData
  settings: Model3DSettings
  focusedRoomId: string | null
  cameraAction: { type: 'reset' | 'zoomIn' | 'zoomOut'; seq: number }
  orbitLockedRef: React.MutableRefObject<boolean>
}) {
  const { camera, size, gl } = useThree()
  const controlsRef = useRef<OrbitControlsImpl | null>(null)
  const ambientRef = useRef<THREE.AmbientLight | null>(null)
  const hemiRef = useRef<THREE.HemisphereLight | null>(null)
  const keyRef = useRef<THREE.DirectionalLight | null>(null)

  const flyTargetRef = useRef<THREE.Vector3 | null>(null)
  const flyPosRef = useRef<THREE.Vector3 | null>(null)
  const flyZoomRef = useRef<number | null>(null)

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = UNIFIED_THEME.exposure
    gl.outputColorSpace = THREE.SRGBColorSpace
  }, [gl])

  // Global release safety net: ALWAYS restore OrbitControls on pointerup/touchend/cancel
  useEffect(() => {
    const unlock = () => {
      orbitLockedRef.current = false
      if (controlsRef.current) {
        controlsRef.current.enabled = true
      }
    }
    window.addEventListener('pointerup', unlock)
    window.addEventListener('pointercancel', unlock)
    window.addEventListener('mouseup', unlock)
    window.addEventListener('touchend', unlock)
    window.addEventListener('blur', unlock)
    return () => {
      window.removeEventListener('pointerup', unlock)
      window.removeEventListener('pointercancel', unlock)
      window.removeEventListener('mouseup', unlock)
      window.removeEventListener('touchend', unlock)
      window.removeEventListener('blur', unlock)
    }
  }, [orbitLockedRef])

  const defaultTarget = useMemo(() => {
    const off = floorplan.meta.camera.targetOffset ?? [0, 0.15, 0]
    return new THREE.Vector3(off[0], off[1], off[2])
  }, [floorplan.meta.camera.targetOffset])

  const fitZoom = useMemo(() => {
    const span = Math.max(floorplan.meta.bounds.width, floorplan.meta.bounds.depth)
    const minSide = Math.min(size.width, size.height)
    const mult = size.width >= 1180 ? 1.82 : 1.56
    return Math.max(24, Math.min(62, minSide / (span * mult)))
  }, [floorplan.meta.bounds, size.width, size.height])

  const initPos = useMemo(
    () =>
      getCameraPos(
        floorplan.meta.camera.azimuthDeg,
        floorplan.meta.camera.elevationDeg,
        30,
        defaultTarget,
      ),
    [floorplan.meta.camera.azimuthDeg, floorplan.meta.camera.elevationDeg, defaultTarget],
  )

  // Handle viewMode ('iso' <-> 'top') & room focus fly-to smoothly
  useEffect(() => {
    if (settings.viewMode === 'top') {
      const t = focusedRoomId
        ? new THREE.Vector3(
            ...(floorplan.rooms.find((r) => r.id === focusedRoomId)?.focus?.target ?? [0, 0.15, 0]),
          )
        : defaultTarget.clone()
      flyTargetRef.current = t
      flyPosRef.current = getCameraPos(0, 88, 30, t)
      flyZoomRef.current = focusedRoomId ? Math.min(92, fitZoom * 1.45) : fitZoom * 1.04
      return
    }
    if (!focusedRoomId) {
      flyTargetRef.current = defaultTarget.clone()
      flyPosRef.current = getCameraPos(
        floorplan.meta.camera.azimuthDeg,
        floorplan.meta.camera.elevationDeg,
        30,
        defaultTarget,
      )
      flyZoomRef.current = fitZoom
      return
    }
    const room = floorplan.rooms.find((r) => r.id === focusedRoomId)
    if (room?.focus) {
      const t = new THREE.Vector3(...room.focus.target)
      flyTargetRef.current = t
      flyPosRef.current = getCameraPos(room.focus.azimuthDeg, room.focus.elevationDeg, 26, t)
      const scale = Math.min(size.width, size.height) / 760
      flyZoomRef.current = Math.max(46, Math.min(110, room.focus.zoom * Math.max(0.75, scale)))
    }
  }, [focusedRoomId, settings.viewMode, floorplan.rooms, floorplan.meta.camera, defaultTarget, fitZoom, size.width, size.height])

  useEffect(() => {
    if (cameraAction.seq === 0) return
    if (cameraAction.type === 'reset') {
      flyTargetRef.current = defaultTarget.clone()
      flyPosRef.current = initPos.clone()
      flyZoomRef.current = fitZoom
    } else if (camera instanceof THREE.OrthographicCamera) {
      const factor = cameraAction.type === 'zoomIn' ? 1.24 : 0.8
      flyZoomRef.current = Math.max(20, Math.min(130, camera.zoom * factor))
    }
  }, [cameraAction, camera, defaultTarget, initPos, fitZoom])

  useEffect(() => {
    const ctrl = controlsRef.current
    if (!ctrl) return
    const stopFly = () => {
      flyPosRef.current = null
      flyTargetRef.current = null
      flyZoomRef.current = null
    }
    ctrl.addEventListener('start', stopFly)
    return () => ctrl.removeEventListener('start', stopFly)
  }, [])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = 1 - Math.exp(-dt * 6.0)

    // Hard lock OrbitControls whenever ANY slider drag is active
    if (controlsRef.current) {
      const shouldEnable = !orbitLockedRef.current
      if (controlsRef.current.enabled !== shouldEnable) {
        controlsRef.current.enabled = shouldEnable
      }
    }

    if (controlsRef.current && flyTargetRef.current) {
      controlsRef.current.target.lerp(flyTargetRef.current, t)
      if (controlsRef.current.target.distanceTo(flyTargetRef.current) < 0.02) {
        controlsRef.current.target.copy(flyTargetRef.current)
        flyTargetRef.current = null
      }
      controlsRef.current.update()
    }
    if (flyPosRef.current) {
      camera.position.lerp(flyPosRef.current, t)
      if (camera.position.distanceTo(flyPosRef.current) < 0.04) {
        camera.position.copy(flyPosRef.current)
        flyPosRef.current = null
      }
    }
    if (flyZoomRef.current !== null && camera instanceof THREE.OrthographicCamera) {
      camera.zoom += (flyZoomRef.current - camera.zoom) * t
      camera.updateProjectionMatrix()
      if (Math.abs(camera.zoom - flyZoomRef.current) < 0.15) {
        camera.zoom = flyZoomRef.current
        camera.updateProjectionMatrix()
        flyZoomRef.current = null
      }
    }

    // Subtle weather lighting modulation
    const weatherMult =
      settings.weather === 'sunny' ? 1.25 : settings.weather === 'cloudy' ? 0.94 : settings.weather === 'rain' ? 0.88 : 1.0
    if (ambientRef.current) {
      ambientRef.current.intensity += (UNIFIED_THEME.ambientIntensity * weatherMult - ambientRef.current.intensity) * t
    }
    if (hemiRef.current) {
      hemiRef.current.intensity += (UNIFIED_THEME.hemiIntensity * weatherMult - hemiRef.current.intensity) * t
    }
    if (keyRef.current) {
      keyRef.current.intensity += (UNIFIED_THEME.keyIntensity * weatherMult - keyRef.current.intensity) * t
    }
  })

  return (
    <>
      <OrthographicCamera makeDefault position={[initPos.x, initPos.y, initPos.z]} zoom={fitZoom} near={-60} far={120} />
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.07}
        minZoom={20}
        maxZoom={130}
        minPolarAngle={0.04}
        maxPolarAngle={Math.PI * 0.46}
        target={[defaultTarget.x, defaultTarget.y, defaultTarget.z]}
      />

      <ambientLight ref={ambientRef} intensity={UNIFIED_THEME.ambientIntensity} color={UNIFIED_THEME.ambientColor} />
      <hemisphereLight
        ref={hemiRef}
        args={[UNIFIED_THEME.hemiSky, UNIFIED_THEME.hemiGround, UNIFIED_THEME.hemiIntensity]}
      />
      <directionalLight
        ref={keyRef}
        position={[12, 18, 10]}
        intensity={UNIFIED_THEME.keyIntensity}
        color={UNIFIED_THEME.keyColor}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
        shadow-camera-near={1}
        shadow-camera-far={45}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={4}
      />
      <directionalLight
        position={[-14, 10, -11]}
        intensity={UNIFIED_THEME.fillIntensity}
        color={UNIFIED_THEME.fillColor}
      />
    </>
  )
}

function DioramaWorld(props: DioramaSceneProps) {
  const { floorplan, settings } = props

  const textureBank = useMemo(() => createFloorTextureBank(UNIFIED_THEME.wallSide), [])
  const baseAoTex = useMemo(
    () => createBaseContactShadowTexture(floorplan.meta.bounds, floorplan.floors, 28),
    [floorplan.meta.bounds, floorplan.floors],
  )
  const cloudMistTex = useMemo(() => createCloudMistBackdropTexture(), [])
  const gridTex = useMemo(() => createArchitecturalGridTexture(false), [])
  const gridFadeAlpha = useMemo(() => {
    const size = 256
    const c = document.createElement('canvas')
    c.width = size
    c.height = size
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.5)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.65, 'rgba(255,255,255,0.45)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    const tex = new THREE.CanvasTexture(c)
    tex.needsUpdate = true
    return tex
  }, [])

  useEffect(() => {
    return () => {
      textureBank.dispose()
      baseAoTex.dispose()
      cloudMistTex.dispose()
      gridTex.dispose()
      gridFadeAlpha.dispose()
    }
  }, [textureBank, baseAoTex, cloudMistTex, gridTex, gridFadeAlpha])

  const allLights = useMemo(() => floorplan.rooms.flatMap((r) => r.lights), [floorplan.rooms])
  const shadowY = -(floorplan.meta.slabThickness + 0.036)
  const effectiveWallH = settings.cutawayEnabled ? settings.wallHeight : 2.82

  const handleLock = useCallback(() => {
    props.onLockOrbit()
  }, [props])

  return (
    <>
      <SceneRig
        floorplan={floorplan}
        settings={settings}
        focusedRoomId={props.focusedRoomId}
        cameraAction={props.cameraAction}
        orbitLockedRef={props.orbitLockedRef}
      />

      {/* Base misty slate-blue-grey background + soft cloud-mist floor plane */}
      <color attach="background" args={[UNIFIED_THEME.sceneBg]} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, shadowY - 0.05, 0]} renderOrder={-4}>
        <planeGeometry args={[120, 120]} />
        <meshBasicMaterial map={cloudMistTex} depthWrite={false} />
      </mesh>

      <Environment resolution={256} frames={1} environmentIntensity={UNIFIED_THEME.envIntensity}>
        <Lightformer
          form="rect"
          intensity={1.3}
          position={[0, 12, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[24, 24, 1]}
          color="#BBD2E6"
        />
        <Lightformer
          form="rect"
          intensity={1.1}
          position={[14, 6, 8]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[16, 10, 1]}
          color="#FFEED6"
        />
        <Lightformer
          form="rect"
          intensity={0.7}
          position={[-14, 5, -6]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[16, 10, 1]}
          color="#9FC0DC"
        />
      </Environment>

      <WeatherFx weather={settings.weather === 'snow' || settings.weather === 'rain' ? settings.weather : 'sunny'} />

      <ArchitecturalShell
        floors={floorplan.floors}
        walls={floorplan.walls}
        structures={floorplan.structures}
        rugs={floorplan.rugs}
        meta={floorplan.meta}
        textureBank={textureBank}
        isDay={false}
        wallHeight={effectiveWallH}
        wallOpacity={settings.wallOpacity}
        wallSideColor={UNIFIED_THEME.wallSide}
        wallCapColor={UNIFIED_THEME.wallCap}
        slabSideColor={UNIFIED_THEME.slabSide}
      />

      <FurnitureLayer
        items={floorplan.furniture}
        fabricBump={textureBank.fabricBump}
        contactShadowTex={textureBank.furnitureShadow}
        lightsMasterOn={settings.lightsMasterOn}
      />

      <SmartLightingLayer
        lights={allLights}
        lightingMap={props.lightingMap}
        lightsMasterOn={settings.lightsMasterOn}
        lightScale={UNIFIED_THEME.lightScale}
        floorGlowOpacity={UNIFIED_THEME.floorGlowOpacity}
        onToggleLight={props.onToggleLight}
        mode="night"
      />

      <DevicePinsLayer
        devices={floorplan.devices ?? []}
        activeCategory={props.activeCategory}
        focusedRoomId={props.focusedRoomId}
        showLabels={settings.showLabels}
        lightingMap={props.lightingMap}
        lightsMasterOn={settings.lightsMasterOn}
        acMap={props.acMap}
        curtainMap={props.curtainMap}
        genericMap={props.genericMap}
        selectedDeviceId={props.selectedDeviceId}
        onSelectDevice={props.onSelectDevice}
        onToggleLight={props.onToggleLight}
        onBrightnessChange={props.onBrightnessChange}
        onToggleAc={props.onToggleAc}
        onAcTempChange={props.onAcTempChange}
        onCurtainChange={props.onCurtainChange}
        onToggleGeneric={props.onToggleGeneric}
        onOpenModal={props.onOpenModal}
        onLockOrbit={handleLock}
      />

      {/* Toggleable fine architectural drafting grid fading smoothly into cloud mist */}
      {settings.showGrid && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, shadowY - 0.015, 0]} renderOrder={-2}>
          <planeGeometry args={[52, 52]} />
          <meshBasicMaterial
            map={gridTex}
            alphaMap={gridFadeAlpha}
            transparent
            opacity={0.72}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Subtle soft architectural base shadow on clean #EDF0F4 studio floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, shadowY - 0.002, 0]} renderOrder={-1}>
        <planeGeometry args={[28, 28]} />
        <meshBasicMaterial
          map={baseAoTex}
          color={UNIFIED_THEME.shadowColor}
          transparent
          opacity={UNIFIED_THEME.shadowOpacity}
          depthWrite={false}
        />
      </mesh>

      {/* Crisp bright daylight studio N8AO + restrained Bloom + ACES Filmic ToneMapping */}
      <EffectComposer multisampling={4}>
        <N8AO
          halfRes
          aoRadius={0.52}
          distanceFalloff={0.85}
          intensity={1.15}
          aoSamples={8}
          denoiseSamples={4}
          color="#5C6672"
        />
        <Bloom
          mipmapBlur
          luminanceThreshold={1.32}
          intensity={0.18}
          radius={0.45}
        />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </>
  )
}

export function DioramaScene(props: DioramaSceneProps) {
  return (
    <Canvas
      shadows="soft"
      dpr={[1, 2]}
      onPointerMissed={() => props.onSelectDevice(null)}
      gl={{
        antialias: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: UNIFIED_THEME.exposure,
        outputColorSpace: THREE.SRGBColorSpace,
        powerPreference: 'high-performance',
      }}
      style={{ width: '100%', height: '100%' }}
    >
      <DioramaWorld {...props} />
    </Canvas>
  )
}
