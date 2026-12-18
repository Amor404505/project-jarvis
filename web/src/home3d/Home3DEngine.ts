import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import type { SmartHomeDeviceView } from '../types'
import { home3dAssetRegistry } from './assetRegistry'
import type { DeviceVisualHandle } from './furnitureBuilder'
import { buildMergedStaticMesh, GeometryPool, type BatchBucketItem } from './geometryPool'
import { buildHighDetailFurniture } from './highDetailFurniture'
import { importLegacyFloorPlanToUnified } from './housePlanImporter'
import { ProceduralMaterialLibrary } from './materials'
import { Home3DPerformanceMonitor } from './performanceMonitor'
import { SAMPLE_FLOOR_PLAN_LAYOUT } from './sampleFloorPlan'
import {
  detectRecommendedQualityTier,
  loadSavedThemeMode,
  QUALITY_TIER_PROFILES,
  resolveAdaptiveTheme,
  saveQualityTier,
  saveThemeMode,
  THEME_LIGHTING_PROFILES,
} from './themeSystem'
import type { DeviceAnchorDef, FloorPlanLayout, ProjectedDevicePin, VisualStylePresetId } from './types'
import {
  computeHouseSectionHashes,
  type Home3DPerfSnapshot,
  type HouseSectionHashes,
  type QualityTier,
  type ResolvedTheme,
  type ThemeMode,
  type UnifiedHouseModel,
  type UnifiedHouseWall,
} from './unifiedHouseSchema'

export interface Home3DEngineOptions {
  container: HTMLElement
  onSelectDevice?: (deviceKey: string) => void
  onSelectRoom?: (roomCode: string) => void
  onPinsUpdated?: (pins: ProjectedDevicePin[]) => void
  onThemeResolved?: (resolved: ResolvedTheme, mode: ThemeMode) => void
}

const KEY_LIGHT_PRIORITY = new Set([
  'living_main_light',
  'dining_light',
  'master_bed_light',
  'study_esports_light',
  'kitchen_light',
  'entry_light',
  'south_bed_light',
  'north_mid_light',
])

/**
 * JARVIS Home 3D 高精度、高流畅渲染引擎：
 * 1. OrthographicCamera 默认等轴测 Dollhouse + PerspectiveCamera 室内视角切换；
 * 2. 统一消费 UnifiedHouseModel（支持分区哈希增量更新）；
 * 3. Light / Dark / Adaptive 主题解耦（绝不篡改房屋材质本色）；
 * 4. 共享几何体池、静态墙体合批、LOD 微件分层、静态阴影按需烘焙、交互保帧、按需休眠唤醒。
 */
export class Home3DEngine {
  private readonly container: HTMLElement
  private readonly onSelectDevice?: (deviceKey: string) => void
  private readonly onSelectRoom?: (roomCode: string) => void
  private readonly onPinsUpdated?: (pins: ProjectedDevicePin[]) => void
  private readonly onThemeResolved?: (resolved: ResolvedTheme, mode: ThemeMode) => void

  private readonly scene = new THREE.Scene()
  private readonly orthoCamera: THREE.OrthographicCamera
  private readonly perspCamera: THREE.PerspectiveCamera
  private activeCameraMode: 'ortho' | 'persp' = 'ortho'

  private readonly renderer: THREE.WebGLRenderer
  private readonly composer: EffectComposer
  private readonly bloomPass: UnrealBloomPass
  private readonly controls: OrbitControls
  private readonly pmremGenerator: THREE.PMREMGenerator
  private envRenderTarget: THREE.WebGLRenderTarget | null = null

  private readonly rootGroup = new THREE.Group()
  private readonly floorGroup = new THREE.Group()
  private readonly wallGroup = new THREE.Group()
  private readonly furnitureGroup = new THREE.Group()
  private readonly deviceGroup = new THREE.Group()
  private readonly microDetailGroups: THREE.Group[] = []

  private studioBackdropMesh: THREE.Mesh | null = null
  private shadowReceiverMesh: THREE.Mesh | null = null
  private overlayMesh: THREE.Mesh | null = null

  private readonly ambientLight = new THREE.AmbientLight(0xfffaf2, 0.44)
  private readonly hemiLight = new THREE.HemisphereLight(0xfffcf6, 0xc9b9a6, 0.68)
  private readonly sunLight = new THREE.DirectionalLight(0xfff2e0, 1.62)
  private readonly fillLight = new THREE.DirectionalLight(0xe8f0fe, 0.36)

  private readonly geometryPool = new GeometryPool()
  private readonly materials = new ProceduralMaterialLibrary()
  private readonly perfMonitor = new Home3DPerformanceMonitor()
  private readonly deviceHandles = new Map<string, DeviceVisualHandle>()
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly projVec = new THREE.Vector3()
  private readonly resizeObserver: ResizeObserver | null = null

  private houseModel: UnifiedHouseModel
  private sectionHashes: HouseSectionHashes
  private houseCenter = new THREE.Vector3(5.6, 0.35, 6.8)
  private houseDiag = 17.5
  private orthoHalfH = 7.8

  private themeMode: ThemeMode = loadSavedThemeMode()
  private resolvedTheme: ResolvedTheme = resolveAdaptiveTheme(this.themeMode)
  private qualityTier: QualityTier = detectRecommendedQualityTier()
  private devices: SmartHomeDeviceView[] = []
  private selectedDeviceKey: string | null = null
  private hoveredDeviceKey: string | null = null
  private cutawayWalls = true
  private showOverlay = false
  private overlayTextureUrl: string | null = null

  private cameraTween: {
    targetPos: THREE.Vector3
    targetLook: THREE.Vector3
    targetZoom?: number
    progress: number
  } | null = null

  private rafId = 0
  private lastTs = performance.now()
  private lastPinEmitTs = 0
  private lastPinDigest = ''
  private lastMoveRaycastTs = 0
  private pointerDownPos = { x: 0, y: 0 }
  private isInteracting = false
  private isSleeping = false
  private wakeFramesRemaining = 24
  private shadowsDirty = true
  private settleTimer = 0
  private microDetailsVisible = true
  private lastCamPos = new THREE.Vector3()
  private lastCamTarget = new THREE.Vector3()
  private lastCamZoom = 1
  private disposed = false

  constructor(opts: Home3DEngineOptions) {
    this.container = opts.container
    this.onSelectDevice = opts.onSelectDevice
    this.onSelectRoom = opts.onSelectRoom
    this.onPinsUpdated = opts.onPinsUpdated
    this.onThemeResolved = opts.onThemeResolved

    this.houseModel = importLegacyFloorPlanToUnified(SAMPLE_FLOOR_PLAN_LAYOUT, [])
    this.sectionHashes = computeHouseSectionHashes(this.houseModel)

    const width = Math.max(320, opts.container.clientWidth || 800)
    const height = Math.max(260, opts.container.clientHeight || 560)
    const aspect = width / height

    this.orthoCamera = new THREE.OrthographicCamera(
      -this.orthoHalfH * aspect,
      this.orthoHalfH * aspect,
      this.orthoHalfH,
      -this.orthoHalfH,
      0.1,
      160,
    )
    this.perspCamera = new THREE.PerspectiveCamera(42, aspect, 0.1, 140)

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    })
    const tierProfile = QUALITY_TIER_PROFILES[this.qualityTier]
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tierProfile.maxDpr))
    this.renderer.setSize(width, height)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    // 静止阴影按需烘焙，杜绝每帧重绘 shadow map 浪费 40% GPU 算力
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = THEME_LIGHTING_PROFILES[this.resolvedTheme].exposure

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.orthoCamera))
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.24, 0.55, 0.84)
    this.composer.addPass(this.bloomPass)
    this.composer.addPass(new OutputPass())

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer)
    const roomEnv = new RoomEnvironment()
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04)
    this.scene.environment = this.envRenderTarget.texture
    roomEnv.dispose()

    opts.container.innerHTML = ''
    this.renderer.domElement.style.touchAction = 'none'
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    opts.container.appendChild(this.renderer.domElement)

    this.controls = new OrbitControls(this.orthoCamera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.rotateSpeed = 0.78
    this.controls.panSpeed = 0.88
    this.controls.zoomSpeed = 0.92
    this.controls.screenSpacePanning = true
    this.controls.minPolarAngle = 0.08
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05
    this.controls.minZoom = 0.45
    this.controls.maxZoom = 4.2
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    }
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    }

    this.sunLight.castShadow = true
    this.sunLight.shadow.mapSize.set(tierProfile.shadowMapSize, tierProfile.shadowMapSize)
    this.sunLight.shadow.camera.near = 2
    this.sunLight.shadow.camera.far = 65
    this.sunLight.shadow.bias = -0.0004
    this.sunLight.shadow.normalBias = 0.02

    this.scene.add(this.ambientLight, this.hemiLight, this.sunLight, this.sunLight.target, this.fillLight)
    this.rootGroup.add(this.floorGroup, this.wallGroup, this.furnitureGroup, this.deviceGroup)
    this.scene.add(this.rootGroup)

    this.materials.setAnisotropy(tierProfile.anisotropy)
    this.applyThemeLighting()
    this.rebuildAllLayers()
    this.fitCameraToHouse(false, false)
    this.bindEvents()

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize())
      this.resizeObserver.observe(this.container)
    }

    this.installDebugHooks()
    this.onThemeResolved?.(this.resolvedTheme, this.themeMode)
    this.wakeRender(28)
  }

  private get activeCamera(): THREE.Camera {
    return this.activeCameraMode === 'ortho' ? this.orthoCamera : this.perspCamera
  }

  private installDebugHooks() {
    const win = window as unknown as Record<string, unknown>
    win.__JARVIS_HOME3D_DEBUG__ = {
      getPerfSnapshot: () => this.getPerfSnapshot(),
      resetPerfWindow: () => this.perfMonitor.resetWindow(),
      setThemeMode: (m: ThemeMode) => this.setThemeMode(m),
      setQualityTier: (q: QualityTier) => this.setQualityTier(q),
      resetDefaultView: () => this.resetDefaultView(),
      setTopDownView: () => this.setTopDownView(),
      focusRoom: (code: string) => this.focusRoom(code),
      rotateByStep: (deg: number) => this.rotateByStep(deg),
      getCameraState: () => ({
        mode: this.activeCameraMode,
        pos: this.activeCamera.position.toArray().map((n) => Math.round(n * 1000) / 1000),
        target: this.controls.target.toArray().map((n) => Math.round(n * 1000) / 1000),
        zoom: Math.round(this.orthoCamera.zoom * 1000) / 1000,
      }),
      getHouseSummary: () => ({
        name: this.houseModel.house.name,
        rooms: this.houseModel.rooms.length,
        walls: this.houseModel.walls.length,
        furniture: this.houseModel.furniture.length,
        devices: this.deviceHandles.size,
      }),
    }
  }

  private bindEvents() {
    const dom = this.renderer.domElement
    dom.addEventListener('pointerdown', this.handlePointerDown)
    dom.addEventListener('pointermove', this.handlePointerMove)
    dom.addEventListener('pointerup', this.handlePointerUp)
    window.addEventListener('resize', this.handleResize)

    this.controls.addEventListener('start', this.handleControlsStart)
    this.controls.addEventListener('end', this.handleControlsEnd)
    this.controls.addEventListener('change', this.handleControlsChange)
  }

  private handleControlsStart = () => {
    this.cameraTween = null
    this.isInteracting = true
    if (this.settleTimer) {
      window.clearTimeout(this.settleTimer)
      this.settleTimer = 0
    }
    const profile = QUALITY_TIER_PROFILES[this.qualityTier]
    const targetDpr = Math.min(window.devicePixelRatio || 1, profile.interactDpr)
    if (Math.abs(this.renderer.getPixelRatio() - targetDpr) > 0.01) {
      this.renderer.setPixelRatio(targetDpr)
    }
    this.updateMicroDetailVisibility(false)
    this.wakeRender(16)
  }

  private handleControlsEnd = () => {
    this.isInteracting = false
    this.wakeRender(20)
    if (this.settleTimer) window.clearTimeout(this.settleTimer)
    this.settleTimer = window.setTimeout(() => {
      if (this.disposed || this.isInteracting) return
      const profile = QUALITY_TIER_PROFILES[this.qualityTier]
      const targetDpr = Math.min(window.devicePixelRatio || 1, profile.maxDpr)
      if (Math.abs(this.renderer.getPixelRatio() - targetDpr) > 0.01) {
        this.renderer.setPixelRatio(targetDpr)
        this.handleResize()
      }
      this.updateMicroDetailVisibility(this.shouldShowMicroDetails())
      this.wakeRender(12)
    }, 260)
  }

  private handleControlsChange = () => {
    this.updateMicroDetailVisibility(this.shouldShowMicroDetails())
    this.wakeRender(8)
  }

  private shouldShowMicroDetails(): boolean {
    if (this.isInteracting) return false
    const profile = QUALITY_TIER_PROFILES[this.qualityTier]
    if (!profile.enableMicroDetails) return false
    if (this.activeCameraMode === 'persp') return true
    return this.orthoCamera.zoom >= profile.microDetailZoomThreshold
  }

  private updateMicroDetailVisibility(visible: boolean) {
    if (this.microDetailsVisible === visible) return
    this.microDetailsVisible = visible
    for (const grp of this.microDetailGroups) {
      grp.visible = visible
    }
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY }
    this.wakeRender(6)
  }

  private handlePointerMove = (e: PointerEvent) => {
    // 交互拖拽中或鼠标按键按下期间跳过 Raycast，彻底消除拖动卡顿
    if (this.isInteracting || e.buttons !== 0) {
      this.perfMonitor.recordRaycastSkipped()
      return
    }
    const now = performance.now()
    if (now - this.lastMoveRaycastTs < 60) return
    this.lastMoveRaycastTs = now

    const rect = this.renderer.domElement.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.activeCamera)

    const devHits = this.raycaster.intersectObjects(this.deviceGroup.children, true)
    const nextHover = devHits.length > 0 ? ((devHits[0].object.userData.deviceKey as string | undefined) ?? null) : null
    if (nextHover !== this.hoveredDeviceKey) {
      this.hoveredDeviceKey = nextHover
      this.renderer.domElement.style.cursor = nextHover ? 'pointer' : 'grab'
      this.refreshHighlightStates()
      this.wakeRender(6)
    }
  }

  private handlePointerUp = (e: PointerEvent) => {
    const dx = e.clientX - this.pointerDownPos.x
    const dy = e.clientY - this.pointerDownPos.y
    if (Math.hypot(dx, dy) > 6) return

    const rect = this.renderer.domElement.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.activeCamera)

    const devHits = this.raycaster.intersectObjects(this.deviceGroup.children, true)
    if (devHits.length > 0) {
      const key = devHits[0].object.userData.deviceKey as string | undefined
      if (key) {
        this.onSelectDevice?.(key)
        this.wakeRender(6)
        return
      }
    }

    const floorHits = this.raycaster.intersectObjects(this.floorGroup.children, true)
    if (floorHits.length > 0) {
      const roomCode = floorHits[0].object.userData.roomCode as string | undefined
      if (roomCode) {
        this.onSelectRoom?.(roomCode)
        this.wakeRender(16)
      }
    }
  }

  private handleResize = () => {
    if (this.disposed) return
    const width = Math.max(320, this.container.clientWidth || 800)
    const height = Math.max(260, this.container.clientHeight || 560)
    const aspect = width / height

    const halfH = aspect < 1.15 ? (this.orthoHalfH * 1.1) / Math.max(0.6, aspect) : this.orthoHalfH
    this.orthoCamera.left = -halfH * aspect
    this.orthoCamera.right = halfH * aspect
    this.orthoCamera.top = halfH
    this.orthoCamera.bottom = -halfH
    this.orthoCamera.updateProjectionMatrix()

    this.perspCamera.aspect = aspect
    this.perspCamera.updateProjectionMatrix()

    this.renderer.setSize(width, height)
    this.composer.setSize(width, height)
    this.bloomPass.setSize(width, height)
    this.lastPinDigest = ''
    this.wakeRender(8)
  }

  private updateHouseMetrics() {
    const w = Math.max(4, this.houseModel.house.dimensions.widthMeters)
    const d = Math.max(4, this.houseModel.house.dimensions.depthMeters)
    this.houseCenter.set(w * 0.5, 0.35, d * 0.5)
    this.houseDiag = Math.hypot(w, d)
    this.orthoHalfH = Math.max(5.8, this.houseDiag * 0.41)

    const shadowHalf = Math.max(12, this.houseDiag * 0.68)
    this.sunLight.position.set(this.houseCenter.x + 14, 22, this.houseCenter.z + 12)
    this.sunLight.target.position.copy(this.houseCenter)
    this.sunLight.shadow.camera.left = -shadowHalf
    this.sunLight.shadow.camera.right = shadowHalf
    this.sunLight.shadow.camera.top = shadowHalf
    this.sunLight.shadow.camera.bottom = -shadowHalf
    this.sunLight.shadow.camera.updateProjectionMatrix()
    this.fillLight.position.set(this.houseCenter.x - 14, 12, this.houseCenter.z - 12)

    this.handleResize()
  }

  private applyThemeLighting() {
    const lp = THEME_LIGHTING_PROFILES[this.resolvedTheme]
    this.scene.background = new THREE.Color(lp.bgHex)
    this.scene.fog = new THREE.Fog(lp.fogHex, 42, 110)
    this.ambientLight.color.setHex(lp.ambientColor)
    this.ambientLight.intensity = lp.ambientIntensity
    this.hemiLight.color.setHex(lp.hemiSkyColor)
    this.hemiLight.groundColor.setHex(lp.hemiGroundColor)
    this.hemiLight.intensity = lp.hemiIntensity
    this.sunLight.color.setHex(lp.sunColor)
    this.sunLight.intensity = lp.sunIntensity
    this.fillLight.color.setHex(lp.fillColor)
    this.fillLight.intensity = lp.fillIntensity
    this.renderer.toneMappingExposure = lp.exposure
    this.scene.environmentIntensity = lp.envIntensity
    this.bloomPass.strength = lp.bloomStrength
    this.bloomPass.threshold = lp.bloomThreshold

    if (this.studioBackdropMesh) {
      ;(this.studioBackdropMesh.material as THREE.MeshStandardMaterial).color.setHex(lp.studioFloorHex)
    }
    if (this.shadowReceiverMesh) {
      ;(this.shadowReceiverMesh.material as THREE.ShadowMaterial).opacity = lp.shadowOpacity
    }
  }

  setThemeMode(mode: ThemeMode) {
    this.themeMode = mode
    saveThemeMode(mode)
    const nextResolved = resolveAdaptiveTheme(mode)
    const changed = nextResolved !== this.resolvedTheme
    this.resolvedTheme = nextResolved
    this.onThemeResolved?.(this.resolvedTheme, this.themeMode)
    if (changed) {
      this.applyThemeLighting()
      this.rebuildWalls()
      this.rebuildFurniture()
      this.syncDeviceStates(this.devices)
      this.markShadowsDirty()
    }
    this.wakeRender(12)
  }

  getThemeState(): { mode: ThemeMode; resolved: ResolvedTheme } {
    return { mode: this.themeMode, resolved: this.resolvedTheme }
  }

  setQualityTier(tier: QualityTier) {
    if (this.qualityTier === tier) return
    this.qualityTier = tier
    saveQualityTier(tier)
    const profile = QUALITY_TIER_PROFILES[tier]
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.maxDpr))
    this.materials.setAnisotropy(profile.anisotropy)
    if (this.sunLight.shadow.mapSize.width !== profile.shadowMapSize) {
      this.sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize)
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose()
        this.sunLight.shadow.map = null
      }
    }
    this.rebuildDevices()
    this.updateMicroDetailVisibility(this.shouldShowMicroDetails())
    this.markShadowsDirty()
    this.handleResize()
    this.wakeRender(14)
  }

  getQualityTier(): QualityTier {
    return this.qualityTier
  }

  /** 兼容旧接口：将旧视觉风格映射为 Light/Dark 模式 */
  setStylePreset(presetId: VisualStylePresetId) {
    if (presetId === 'cinema_dark' || presetId === 'stylized_3d') {
      this.setThemeMode('dark')
    } else {
      this.setThemeMode('light')
    }
  }

  setCutawayWalls(cutaway: boolean) {
    if (this.cutawayWalls === cutaway) return
    this.cutawayWalls = cutaway
    this.rebuildWalls()
    for (const handle of this.deviceHandles.values()) {
      handle.setCutawayMode?.(cutaway)
    }
    this.markShadowsDirty()
    this.wakeRender(10)
  }

  setOverlayImage(url: string | null, visible: boolean) {
    this.overlayTextureUrl = url
    this.showOverlay = visible
    this.rebuildOverlay()
    this.wakeRender(8)
  }

  setSelectedDeviceKey(key: string | null) {
    this.selectedDeviceKey = key
    this.refreshHighlightStates()
    this.wakeRender(6)
  }

  private refreshHighlightStates() {
    for (const [key, handle] of this.deviceHandles.entries()) {
      handle.setHighlighted(key === this.selectedDeviceKey || key === this.hoveredDeviceKey)
    }
  }

  /** 兼容旧接口 */
  loadFloorPlan(layout: FloorPlanLayout) {
    const unified = importLegacyFloorPlanToUnified(layout, this.devices)
    this.loadUnifiedHouse(unified)
  }

  /**
   * 消费统一户型数据并做分区哈希增量更新（不重置相机视角）。
   */
  loadUnifiedHouse(model: UnifiedHouseModel) {
    const prevDim = this.houseModel.house.dimensions
    const nextDim = model.house.dimensions
    const dimChanged =
      Math.abs(prevDim.widthMeters - nextDim.widthMeters) > 0.05 ||
      Math.abs(prevDim.depthMeters - nextDim.depthMeters) > 0.05

    this.houseModel = model
    const nextHashes = computeHouseSectionHashes(model)

    if (dimChanged) {
      this.rebuildStudioFloor()
      this.updateHouseMetrics()
    }

    let geometryChanged = false
    if (nextHashes.roomsHash !== this.sectionHashes.roomsHash) {
      this.rebuildFloors()
      geometryChanged = true
    }
    if (nextHashes.wallsHash !== this.sectionHashes.wallsHash) {
      this.rebuildWalls()
      geometryChanged = true
    }
    if (nextHashes.furnitureHash !== this.sectionHashes.furnitureHash) {
      this.rebuildFurniture()
      geometryChanged = true
    }
    if (nextHashes.devicesHash !== this.sectionHashes.devicesHash) {
      this.rebuildDevices()
    }

    this.sectionHashes = nextHashes
    if (geometryChanged) {
      this.markShadowsDirty()
    }
    this.lastPinDigest = ''
    this.wakeRender(16)
  }

  syncDeviceStates(devices: SmartHomeDeviceView[]) {
    this.devices = devices
    const boost = THEME_LIGHTING_PROFILES[this.resolvedTheme].roomLightBoost
    if (this.deviceHandles.size === 0 && devices.length > 0) {
      this.rebuildFurniture()
      this.rebuildDevices()
      return
    }
    for (const dev of devices) {
      const handle = this.deviceHandles.get(dev.deviceKey)
      if (handle) {
        handle.updateState(dev, boost)
      }
    }
    this.wakeRender(10)
  }

  private switchCameraMode(mode: 'ortho' | 'persp') {
    if (this.activeCameraMode === mode) return
    this.activeCameraMode = mode
    const cam = this.activeCamera
    this.controls.object = cam
    const renderPass = this.composer.passes[0] as RenderPass | undefined
    if (renderPass) renderPass.camera = cam
    if (mode === 'ortho') {
      this.controls.minZoom = 0.45
      this.controls.maxZoom = 4.2
      this.controls.minDistance = 0
      this.controls.maxDistance = Infinity
    } else {
      this.controls.minDistance = 1.2
      this.controls.maxDistance = 32
    }
    this.controls.update()
  }

  private fitCameraToHouse(topDown: boolean, animate = true) {
    this.switchCameraMode('ortho')
    const cx = this.houseCenter.x
    const cz = this.houseCenter.z
    const dist = Math.max(12, this.houseDiag * 0.9)
    const targetPos = topDown
      ? new THREE.Vector3(cx, 24, cz + 0.55)
      : new THREE.Vector3(cx + dist * 0.68, dist * 0.8, cz + dist * 0.72)
    const targetLook = new THREE.Vector3(cx, 0.35, cz)
    const targetZoom = topDown ? 0.94 : 1.0

    if (!animate) {
      this.orthoCamera.position.copy(targetPos)
      this.controls.target.copy(targetLook)
      this.orthoCamera.zoom = targetZoom
      this.orthoCamera.updateProjectionMatrix()
      this.controls.update()
    } else {
      this.tweenCamera(targetPos, targetLook, targetZoom)
    }
  }

  resetDefaultView() {
    this.fitCameraToHouse(false, true)
  }

  setTopDownView() {
    this.fitCameraToHouse(true, true)
  }

  focusWholeHome(topDown = false) {
    this.fitCameraToHouse(topDown, true)
  }

  rotateByStep(deg: number) {
    this.switchCameraMode('ortho')
    const rad = (deg * Math.PI) / 180
    const offset = this.orthoCamera.position.clone().sub(this.controls.target)
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), rad)
    this.tweenCamera(this.controls.target.clone().add(offset), this.controls.target.clone(), this.orthoCamera.zoom)
  }

  focusRoom(roomCode: string) {
    const room =
      this.houseModel.rooms.find((r) => r.roomCode === roomCode || r.roomId === roomCode) ??
      this.houseModel.rooms.find((r) => r.roomCode.startsWith(roomCode))
    if (!room) return
    this.switchCameraMode('ortho')
    const isSharedOpen = room.roomCode === 'living_room' || room.roomCode === 'dining_room'
    const cx = isSharedOpen ? room.center.x : room.bounds.x + room.bounds.w * 0.5
    const cz = isSharedOpen ? room.center.z : room.bounds.z + room.bounds.d * 0.5
    const span = isSharedOpen ? 5.0 : Math.max(room.bounds.w, room.bounds.d, 2.8)
    const zoom = Math.min(2.35, Math.max(1.55, 8.6 / span))
    const offsetDist = Math.max(9.5, this.houseDiag * 0.55)
    this.tweenCamera(
      new THREE.Vector3(cx + offsetDist * 0.62, offsetDist * 0.84, cz + offsetDist * 0.66),
      new THREE.Vector3(cx, 0.45, cz),
      zoom,
    )
  }

  exitRoomFocus() {
    this.resetDefaultView()
  }

  focusRoomInterior(roomCode: string) {
    const room = this.houseModel.rooms.find((r) => r.roomCode === roomCode || r.roomId === roomCode)
    if (!room) return
    this.switchCameraMode('persp')
    if (room.interiorCam) {
      const [px, py, pz] = room.interiorCam.pos
      const [lx, ly, lz] = room.interiorCam.look
      this.perspCamera.position.set(px + 1.5, py + 0.4, pz + 1.5)
      this.controls.target.set(lx, ly, lz)
      this.tweenCamera(new THREE.Vector3(px, py, pz), new THREE.Vector3(lx, ly, lz))
    } else {
      const cx = room.center.x
      const cz = room.center.z
      this.perspCamera.position.set(cx + 1.8, 1.55, cz + 1.8)
      this.controls.target.set(cx, 0.9, cz)
      this.tweenCamera(new THREE.Vector3(cx + 1.05, 1.48, cz + 1.15), new THREE.Vector3(cx, 0.9, cz))
    }
  }

  private tweenCamera(targetPos: THREE.Vector3, targetLook: THREE.Vector3, targetZoom?: number) {
    this.cameraTween = { targetPos, targetLook, targetZoom, progress: 0 }
    this.wakeRender(30)
  }

  private markShadowsDirty() {
    this.shadowsDirty = true
  }

  private rebuildAllLayers() {
    this.updateHouseMetrics()
    this.rebuildStudioFloor()
    this.rebuildFloors()
    this.rebuildWalls()
    this.rebuildFurniture()
    this.rebuildDevices()
    this.rebuildOverlay()
    this.markShadowsDirty()
  }

  private rebuildStudioFloor() {
    const lp = THEME_LIGHTING_PROFILES[this.resolvedTheme]
    if (this.studioBackdropMesh) {
      this.scene.remove(this.studioBackdropMesh)
      this.studioBackdropMesh.geometry.dispose()
      ;(this.studioBackdropMesh.material as THREE.Material).dispose()
      this.studioBackdropMesh = null
    }
    if (this.shadowReceiverMesh) {
      this.scene.remove(this.shadowReceiverMesh)
      this.shadowReceiverMesh.geometry.dispose()
      ;(this.shadowReceiverMesh.material as THREE.Material).dispose()
      this.shadowReceiverMesh = null
    }

    const studioMat = new THREE.MeshStandardMaterial({
      color: lp.studioFloorHex,
      roughness: 0.94,
      metalness: 0.0,
    })
    const studioMesh = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), studioMat)
    studioMesh.rotation.x = -Math.PI / 2
    studioMesh.position.set(this.houseCenter.x, -0.22, this.houseCenter.z)
    studioMesh.receiveShadow = true
    this.studioBackdropMesh = studioMesh
    this.scene.add(studioMesh)

    const shadowMat = new THREE.ShadowMaterial({ opacity: lp.shadowOpacity })
    const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), shadowMat)
    shadowMesh.rotation.x = -Math.PI / 2
    shadowMesh.position.set(this.houseCenter.x, -0.214, this.houseCenter.z)
    shadowMesh.receiveShadow = true
    this.shadowReceiverMesh = shadowMesh
    this.scene.add(shadowMesh)
  }

  private rebuildFloors() {
    this.clearGroup(this.floorGroup)

    // 按实际房间多边形挤出厚实架构底座（完美贴合 L 形/异形建筑轮廓，绝不出现空角方框）
    const lp = THEME_LIGHTING_PROFILES[this.resolvedTheme]
    const slabMat = this.materials.getSharedStandard('arch:slab', {
      color: lp.wallCapHex,
      roughness: 0.68,
    })

    for (const room of this.houseModel.rooms) {
      if (!room.renderFloor || room.polygon.length < 3) continue
      const shape = new THREE.Shape()
      const pts = room.polygon
      shape.moveTo(pts[0][0], -pts[0][1])
      for (let i = 1; i < pts.length; i++) {
        shape.lineTo(pts[i][0], -pts[i][1])
      }
      shape.closePath()

      // 1. 建筑结构底层实体（向下挤出 0.19m，严格遵循房间多边形边界）
      const subGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false })
      const subMesh = new THREE.Mesh(subGeo, slabMat)
      subMesh.rotation.x = -Math.PI / 2
      subMesh.position.y = -0.18
      subMesh.castShadow = true
      subMesh.receiveShadow = true
      this.floorGroup.add(subMesh)

      // 2. 室内真实地板面层（木地板/大理石/瓷砖/防腐木）
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.032, bevelEnabled: false })
      const uv = geo.getAttribute('uv')
      if (uv) {
        const scale = room.floorMaterial === 'marble' ? 0.42 : 0.62
        for (let i = 0; i < uv.count; i++) {
          uv.setXY(i, uv.getX(i) * scale, uv.getY(i) * scale)
        }
        uv.needsUpdate = true
      }
      const mat = this.materials.createFloorMaterialByName(room.floorMaterial)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.y = 0.002
      mesh.receiveShadow = true
      mesh.userData.roomCode = room.roomCode
      this.floorGroup.add(mesh)
    }
  }

  private rebuildWalls() {
    this.clearGroup(this.wallGroup)
    const lp = THEME_LIGHTING_PROFILES[this.resolvedTheme]
    const defaultH = this.cutawayWalls
      ? Math.min(1.66, this.houseModel.house.dimensions.wallHeightMeters * 0.62)
      : this.houseModel.house.dimensions.wallHeightMeters

    const wallMat = this.materials.getSharedStandard('arch:wallBody', {
      color: lp.wallBodyHex,
      roughness: 0.84,
      metalness: 0.0,
    })
    const capMat = this.materials.getSharedStandard('arch:wallCap', {
      color: lp.wallCapHex,
      roughness: 0.42,
    })
    const baseMat = this.materials.getSharedStandard('arch:baseboard', {
      color: lp.baseboardHex,
      roughness: 0.52,
    })
    const frameMat = this.materials.getSharedStandard('arch:frame', {
      color: lp.trimHex,
      roughness: 0.36,
      metalness: 0.35,
    })
    const doorMat = this.materials.getSharedStandard('arch:doorLeaf', {
      color: 0xa67c52,
      roughness: 0.5,
    })
    const glassMat = this.materials.getSharedGlass('arch:glass', 0xc9e8ff, 0.28)

    const buckets = new Map<THREE.Material, BatchBucketItem[]>()
    const pushBox = (
      mat: THREE.Material,
      bx: number,
      by: number,
      bz: number,
      bw: number,
      bh: number,
      bd: number,
      segOrigin: THREE.Vector3,
      rotY: number,
    ) => {
      if (bw <= 0.01 || bh <= 0.01 || bd <= 0.01) return
      const localPos = new THREE.Vector3(bx, by, bz).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(segOrigin)
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY)
      const m = new THREE.Matrix4().compose(localPos, q, new THREE.Vector3(1, 1, 1))
      if (!buckets.has(mat)) buckets.set(mat, [])
      buckets.get(mat)!.push({ geometry: this.geometryPool.box(bw, bh, bd), matrix: m })
    }

    for (const seg of this.houseModel.walls) {
      this.collectWallBuckets(seg, defaultH, wallMat, capMat, baseMat, frameMat, doorMat, glassMat, pushBox)
    }

    // 静态结构柱/烟道/管井也并入墙体合批
    for (const st of this.houseModel.structs) {
      if (st.kind === 'column' || st.kind === 'flue' || st.kind === 'shaft') {
        const origin = new THREE.Vector3(st.x, 0, st.z)
        pushBox(wallMat, 0, defaultH / 2, 0, st.w, defaultH, st.d, origin, st.rotY)
        pushBox(capMat, 0, defaultH + 0.012, 0, st.w + 0.01, 0.025, st.d + 0.01, origin, st.rotY)
      }
    }

    // 按材质合并 DrawCalls（34+ 面墙体仅产生 ~6 个 DrawCalls！）
    for (const [mat, items] of buckets.entries()) {
      const isGlass = mat === glassMat
      const merged = buildMergedStaticMesh(items, mat, !isGlass, !isGlass)
      if (merged) {
        this.wallGroup.add(merged)
      }
    }
  }

  private collectWallBuckets(
    seg: UnifiedHouseWall,
    defaultH: number,
    wallMat: THREE.Material,
    capMat: THREE.Material,
    baseMat: THREE.Material,
    frameMat: THREE.Material,
    doorMat: THREE.Material,
    glassMat: THREE.Material,
    pushBox: (
      mat: THREE.Material,
      bx: number,
      by: number,
      bz: number,
      bw: number,
      bh: number,
      bd: number,
      segOrigin: THREE.Vector3,
      rotY: number,
    ) => void,
  ) {
    const dx = seg.x2 - seg.x1
    const dz = seg.z2 - seg.z1
    const totalLen = Math.hypot(dx, dz)
    if (totalLen <= 0.02) return

    const rotY = -Math.atan2(dz, dx)
    const origin = new THREE.Vector3(seg.x1, 0, seg.z1)

    // 露台栏板矮墙 + 玻璃护栏
    if (seg.parapetHeight !== undefined) {
      const paraH = Math.min(defaultH, seg.parapetHeight)
      pushBox(wallMat, totalLen / 2, paraH * 0.4, 0, totalLen, paraH * 0.8, seg.thickness, origin, rotY)
      pushBox(capMat, totalLen / 2, paraH * 0.8 + 0.012, 0, totalLen + 0.01, 0.025, seg.thickness + 0.02, origin, rotY)
      pushBox(glassMat, totalLen / 2, paraH * 0.8 + 0.35, 0, totalLen - 0.04, 0.65, 0.025, origin, rotY)
      pushBox(frameMat, totalLen / 2, paraH * 0.8 + 0.68, 0, totalLen + 0.02, 0.035, 0.055, origin, rotY)
      return
    }

    const wallH = defaultH
    const addSpan = (start: number, len: number, h: number, baseOffset = 0) => {
      if (len <= 0.02) return
      pushBox(wallMat, start + len / 2, baseOffset + h / 2, 0, len, h, seg.thickness, origin, rotY)
      if (baseOffset === 0 && h >= wallH - 0.05) {
        pushBox(capMat, start + len / 2, h + 0.012, 0, len + 0.012, 0.026, seg.thickness + 0.012, origin, rotY)
      }
      if (baseOffset === 0) {
        pushBox(baseMat, start + len / 2, 0.038, 0, len, 0.076, seg.thickness + 0.018, origin, rotY)
      }
    }

    const openings = [...(seg.openings ?? [])].sort((a, b) => a.offset - b.offset)
    let cursor = 0
    for (const op of openings) {
      const start = Math.max(cursor, op.offset)
      const end = Math.min(totalLen, start + op.width)
      if (start > cursor) {
        addSpan(cursor, start - cursor, wallH, 0)
      }

      const opLen = Math.max(0.15, end - start)
      const isWindow =
        op.type === 'window' || op.type === 'floor_window' || op.type === 'high_window' || op.type === 'bay_window' || op.type === 'glass_wall'
      if (isWindow || op.type === 'sliding_door') {
        const sillH = op.type === 'floor_window' || op.type === 'sliding_door' || op.type === 'glass_wall'
          ? 0.05
          : Math.min(wallH * 0.56, Math.max(0.06, op.sillHeight))
        if (sillH > 0.05) {
          addSpan(start, opLen, sillH, 0)
        }
        const glassH = Math.max(0.24, wallH - sillH - 0.05)
        pushBox(glassMat, start + opLen / 2, sillH + glassH / 2, 0, opLen, glassH, 0.03, origin, rotY)
        pushBox(capMat, start + opLen / 2, sillH, 0, opLen, 0.036, seg.thickness + 0.028, origin, rotY)
        pushBox(frameMat, start + 0.025, sillH + glassH / 2, 0, 0.04, glassH, seg.thickness + 0.02, origin, rotY)
        pushBox(frameMat, end - 0.025, sillH + glassH / 2, 0, 0.04, glassH, seg.thickness + 0.02, origin, rotY)
        pushBox(frameMat, start + opLen / 2, sillH + glassH / 2, 0, 0.035, glassH, 0.055, origin, rotY)
      } else if (op.type === 'opening') {
        // 门洞/垭口保留框边
        pushBox(frameMat, start + 0.02, wallH * 0.48, 0, 0.04, wallH * 0.96, seg.thickness + 0.025, origin, rotY)
        pushBox(frameMat, end - 0.02, wallH * 0.48, 0, 0.04, wallH * 0.96, seg.thickness + 0.025, origin, rotY)
      } else {
        // 真实门扇（微开 32° 方便空间辨识与写实美感）
        pushBox(frameMat, start + 0.02, wallH * 0.48, 0, 0.04, wallH * 0.96, seg.thickness + 0.025, origin, rotY)
        pushBox(frameMat, end - 0.02, wallH * 0.48, 0, 0.04, wallH * 0.96, seg.thickness + 0.025, origin, rotY)
        const doorH = Math.min(wallH * 0.95, 2.05)
        const leafW = Math.max(0.35, opLen - 0.08)
        const hingeAtEnd = op.hinge === 'to'
        const pivotX = hingeAtEnd ? end - 0.04 : start + 0.04
        const doorAngle = hingeAtEnd ? -0.55 : 0.55
        const localCenterX = hingeAtEnd ? -leafW / 2 : leafW / 2
        const leafCenter = new THREE.Vector3(localCenterX, doorH / 2, 0)
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), doorAngle)
          .add(new THREE.Vector3(pivotX, 0, 0))
        pushBox(doorMat, leafCenter.x, leafCenter.y, leafCenter.z, leafW, doorH, 0.04, origin, rotY + doorAngle)
      }

      cursor = end
    }

    if (cursor < totalLen) {
      addSpan(cursor, totalLen - cursor, wallH, 0)
    }
  }

  private rebuildFurniture() {
    this.clearGroup(this.furnitureGroup)
    this.microDetailGroups.length = 0
    const isDark = this.resolvedTheme === 'dark'

    const activeDeviceKeys = new Set(this.devices.map((d) => d.deviceKey))
    const boundByFurniture = new Map<string, Set<string>>()
    for (const b of this.houseModel.deviceBindings) {
      if (!b.furnitureId) continue
      if (activeDeviceKeys.size > 0 && !activeDeviceKeys.has(b.deviceKey)) continue
      if (!boundByFurniture.has(b.furnitureId)) boundByFurniture.set(b.furnitureId, new Set())
      boundByFurniture.get(b.furnitureId)!.add(b.deviceType.toUpperCase())
    }

    for (const item of this.houseModel.furniture) {
      const boundTypes = boundByFurniture.get(item.furnitureId)
      // 避免与实时交互设备模型（电动窗帘/洗衣机/空调）同坐标重叠 Z-fighting
      if (
        boundTypes &&
        ((boundTypes.has('CURTAIN') && (item.modelKey === 'curtain' || item.modelKey === 'sheer')) ||
          (boundTypes.has('WASHER') && (item.modelKey === 'washer' || item.modelKey === 'dryer')) ||
          (boundTypes.has('AC') && (item.modelKey === 'acWall' || item.modelKey === 'acFloor')))
      ) {
        continue
      }
      const built = buildHighDetailFurniture(item, this.geometryPool, this.materials, isDark, {
        boundDeviceTypes: boundTypes,
      })
      this.microDetailGroups.push(built.microDetailGroup)
      this.furnitureGroup.add(built.group)
    }
    this.microDetailsVisible = this.shouldShowMicroDetails()
    for (const grp of this.microDetailGroups) {
      grp.visible = this.microDetailsVisible
    }
  }

  private rebuildDevices() {
    this.clearGroup(this.deviceGroup)
    this.deviceHandles.clear()
    const deviceMap = new Map(this.devices.map((d) => [d.deviceKey, d]))
    const boost = THEME_LIGHTING_PROFILES[this.resolvedTheme].roomLightBoost
    const maxPointLights = QUALITY_TIER_PROFILES[this.qualityTier].maxActivePointLights
    let pointLightCount = 0

    // 先处理绑定位置，优先给主要房间主灯分配真实 PointLight，控制动态光源预算
    const sortedBindings = [...this.houseModel.deviceBindings].sort((a, b) => {
      const pa = KEY_LIGHT_PRIORITY.has(a.deviceKey) ? 0 : 1
      const pb = KEY_LIGHT_PRIORITY.has(b.deviceKey) ? 0 : 1
      return pa - pb
    })

    for (const binding of sortedBindings) {
      const dev = deviceMap.get(binding.deviceKey)
      if (!dev) continue
      const isLightOrCurtain = dev.deviceType === 'LIGHT' || dev.deviceType === 'CURTAIN'
      const allowPointLight = isLightOrCurtain && pointLightCount < maxPointLights
      if (allowPointLight) pointLightCount += 1

      const resolvedAnchor: DeviceAnchorDef = {
        deviceKey: binding.deviceKey,
        roomCode: binding.roomCode,
        x: binding.position.x,
        y: binding.position.y,
        z: binding.position.z,
        rotY: binding.position.rotY,
        mountType: binding.mountType,
        assetKey: binding.assetKey,
      }
      const handle = home3dAssetRegistry.createDevice(dev, resolvedAnchor, this.materials, allowPointLight)
      handle.setCutawayMode?.(this.cutawayWalls)
      handle.updateState(dev, boost)
      this.deviceHandles.set(dev.deviceKey, handle)
      this.deviceGroup.add(handle.group)
    }
    this.refreshHighlightStates()
  }

  private rebuildOverlay() {
    if (this.overlayMesh) {
      this.rootGroup.remove(this.overlayMesh)
      this.overlayMesh.geometry.dispose()
      ;(this.overlayMesh.material as THREE.Material).dispose()
      this.overlayMesh = null
    }
    if (!this.showOverlay || !this.overlayTextureUrl) return

    const loader = new THREE.TextureLoader()
    loader.load(this.overlayTextureUrl, (tex) => {
      if (this.disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      })
      const w = this.houseModel.house.dimensions.widthMeters
      const d = this.houseModel.house.dimensions.depthMeters
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(w * 0.5, 0.036, d * 0.5)
      this.overlayMesh = mesh
      this.rootGroup.add(mesh)
      this.wakeRender(6)
    })
  }

  private emitProjectedPinsIfNeeded(now: number) {
    if (!this.onPinsUpdated || this.deviceHandles.size === 0) return
    if (now - this.lastPinEmitTs < 55) return
    this.lastPinEmitTs = now

    const width = this.container.clientWidth || 800
    const height = this.container.clientHeight || 560
    const cam = this.activeCamera
    const pins: ProjectedDevicePin[] = []
    let digest = ''

    for (const [key, handle] of this.deviceHandles.entries()) {
      this.projVec.copy(handle.anchorWorldPos).project(cam)
      const visible = this.projVec.z >= -1 && this.projVec.z <= 1
      const x = Math.round(((this.projVec.x + 1) * 0.5) * width)
      const y = Math.round(((-this.projVec.y + 1) * 0.5) * height)
      const inBounds = visible && x > 24 && x < width - 24 && y > 24 && y < height - 54
      pins.push({ deviceKey: key, x, y, visible: inBounds })
      digest += `${key}:${x},${y},${inBounds ? 1 : 0};`
    }

    if (digest !== this.lastPinDigest) {
      this.lastPinDigest = digest
      this.onPinsUpdated(pins)
    }
  }

  private clearGroup(group: THREE.Group) {
    for (const child of [...group.children]) {
      child.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.geometry && !GeometryPool.isPooled(mesh.geometry)) {
          mesh.geometry.dispose()
        }
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose()
        }
      })
      group.remove(child)
    }
  }

  private wakeRender(frames = 12) {
    if (this.disposed) return
    this.wakeFramesRemaining = Math.max(this.wakeFramesRemaining, frames)
    if (this.isSleeping || !this.rafId) {
      this.isSleeping = false
      this.lastTs = performance.now()
      this.rafId = requestAnimationFrame(this.animate)
    }
  }

  private hasActiveDeviceMotion(): boolean {
    for (const dev of this.devices) {
      if (dev.deviceType === 'FAN' && Boolean(dev.state?.power)) return true
    }
    return false
  }

  private animate = () => {
    if (this.disposed) return

    const now = performance.now()
    const rawDtMs = now - this.lastTs
    const dt = Math.min(0.05, Math.max(0.001, rawDtMs / 1000))
    this.lastTs = now
    this.perfMonitor.recordFrame(rawDtMs)

    if (this.cameraTween) {
      this.cameraTween.progress = Math.min(1, this.cameraTween.progress + dt * 2.4)
      const t = 1 - Math.pow(1 - this.cameraTween.progress, 3)
      const cam = this.activeCamera
      cam.position.lerp(this.cameraTween.targetPos, Math.min(1, t * 0.28 + 0.05))
      this.controls.target.lerp(this.cameraTween.targetLook, Math.min(1, t * 0.28 + 0.05))
      if (this.activeCameraMode === 'ortho' && this.cameraTween.targetZoom !== undefined) {
        this.orthoCamera.zoom = THREE.MathUtils.lerp(
          this.orthoCamera.zoom,
          this.cameraTween.targetZoom,
          Math.min(1, t * 0.28 + 0.05),
        )
        this.orthoCamera.updateProjectionMatrix()
      }
      if (this.cameraTween.progress >= 1) {
        if (this.cameraTween.targetZoom !== undefined && this.activeCameraMode === 'ortho') {
          this.orthoCamera.zoom = this.cameraTween.targetZoom
          this.orthoCamera.updateProjectionMatrix()
        }
        this.cameraTween = null
      }
    }

    for (const handle of this.deviceHandles.values()) {
      handle.tick?.(dt)
    }

    this.controls.update()
    this.updateMicroDetailVisibility(this.shouldShowMicroDetails())

    if (this.shadowsDirty) {
      const t0 = performance.now()
      this.renderer.shadowMap.needsUpdate = true
      this.renderFrame()
      this.shadowsDirty = false
      this.perfMonitor.recordShadowBake(performance.now() - t0)
    } else {
      this.renderFrame()
    }

    this.emitProjectedPinsIfNeeded(now)

    const cam = this.activeCamera
    const moved =
      cam.position.distanceToSquared(this.lastCamPos) > 1e-7 ||
      this.controls.target.distanceToSquared(this.lastCamTarget) > 1e-7 ||
      Math.abs(this.orthoCamera.zoom - this.lastCamZoom) > 1e-5
    this.lastCamPos.copy(cam.position)
    this.lastCamTarget.copy(this.controls.target)
    this.lastCamZoom = this.orthoCamera.zoom

    if (this.wakeFramesRemaining > 0) this.wakeFramesRemaining -= 1

    const keepRunning =
      this.isInteracting ||
      this.cameraTween !== null ||
      moved ||
      this.wakeFramesRemaining > 0 ||
      this.hasActiveDeviceMotion()

    if (keepRunning) {
      this.rafId = requestAnimationFrame(this.animate)
    } else {
      this.isSleeping = true
      this.rafId = 0
    }
  }

  private renderFrame() {
    const profile = QUALITY_TIER_PROFILES[this.qualityTier]
    const lp = THEME_LIGHTING_PROFILES[this.resolvedTheme]
    const useComposer = !this.isInteracting && profile.enablePostProcess && lp.enableIdleBloom
    if (useComposer) {
      this.composer.render()
    } else {
      this.renderer.render(this.scene, this.activeCamera)
    }
  }

  getPerfSnapshot(): Home3DPerfSnapshot {
    return this.perfMonitor.getSnapshot(
      this.renderer,
      this.qualityTier,
      this.resolvedTheme,
      this.isInteracting,
      this.isSleeping,
    )
  }

  dispose() {
    this.disposed = true
    if (this.rafId) cancelAnimationFrame(this.rafId)
    if (this.settleTimer) window.clearTimeout(this.settleTimer)
    this.resizeObserver?.disconnect()

    const dom = this.renderer.domElement
    dom.removeEventListener('pointerdown', this.handlePointerDown)
    dom.removeEventListener('pointermove', this.handlePointerMove)
    dom.removeEventListener('pointerup', this.handlePointerUp)
    window.removeEventListener('resize', this.handleResize)

    this.controls.removeEventListener('start', this.handleControlsStart)
    this.controls.removeEventListener('end', this.handleControlsEnd)
    this.controls.removeEventListener('change', this.handleControlsChange)

    this.clearGroup(this.floorGroup)
    this.clearGroup(this.wallGroup)
    this.clearGroup(this.furnitureGroup)
    this.clearGroup(this.deviceGroup)
    this.microDetailGroups.length = 0

    if (this.studioBackdropMesh) {
      this.studioBackdropMesh.geometry.dispose()
      ;(this.studioBackdropMesh.material as THREE.Material).dispose()
    }
    if (this.shadowReceiverMesh) {
      this.shadowReceiverMesh.geometry.dispose()
      ;(this.shadowReceiverMesh.material as THREE.Material).dispose()
    }
    if (this.overlayMesh) {
      this.overlayMesh.geometry.dispose()
      ;(this.overlayMesh.material as THREE.Material).dispose()
    }

    this.geometryPool.dispose()
    this.materials.dispose()
    if (this.envRenderTarget) this.envRenderTarget.dispose()
    this.pmremGenerator.dispose()
    this.composer.dispose()
    this.controls.dispose()
    this.renderer.dispose()

    const win = window as unknown as Record<string, unknown>
    delete win.__JARVIS_HOME3D_DEBUG__
  }
}
