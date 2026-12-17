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
import { ProceduralMaterialLibrary } from './materials'
import { SAMPLE_FLOOR_PLAN_LAYOUT } from './sampleFloorPlan'
import { VISUAL_STYLE_PRESETS } from './stylePresets'
import type {
  DeviceAnchorDef,
  FloorPlanLayout,
  ProjectedDevicePin,
  VisualStylePreset,
  VisualStylePresetId,
  WallSegmentDef,
} from './types'

export interface Home3DEngineOptions {
  container: HTMLElement
  onSelectDevice?: (deviceKey: string) => void
  onSelectRoom?: (roomCode: string) => void
  onPinsUpdated?: (pins: ProjectedDevicePin[]) => void
}

/**
 * 强解耦 Three.js 3D 家庭数字孪生渲染引擎（RoomEnvironment PBR + Bloom 辉光 + 室内飞入视角）。
 * 仅消费 FloorPlanLayout、VisualStylePreset 与设备状态快照，零网络请求与业务耦合。
 */
export class Home3DEngine {
  private readonly container: HTMLElement
  private readonly onSelectDevice?: (deviceKey: string) => void
  private readonly onSelectRoom?: (roomCode: string) => void
  private readonly onPinsUpdated?: (pins: ProjectedDevicePin[]) => void

  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly renderer: THREE.WebGLRenderer
  private readonly composer: EffectComposer
  private readonly bloomPass: UnrealBloomPass
  private readonly controls: OrbitControls
  private readonly pmremGenerator: THREE.PMREMGenerator
  private envRenderTarget: THREE.WebGLRenderTarget | null = null

  private readonly rootGroup = new THREE.Group()
  private readonly wallGroup = new THREE.Group()
  private readonly floorGroup = new THREE.Group()
  private readonly furnitureGroup = new THREE.Group()
  private readonly deviceGroup = new THREE.Group()
  private studioBackdropMesh: THREE.Mesh | null = null
  private shadowReceiverMesh: THREE.Mesh | null = null
  private overlayMesh: THREE.Mesh | null = null
  private gridHelper: THREE.GridHelper | null = null

  private readonly ambientLight = new THREE.AmbientLight(0xffffff, 0.22)
  private readonly hemiLight = new THREE.HemisphereLight(0x334155, 0x0f172a, 0.3)
  private readonly sunLight = new THREE.DirectionalLight(0x93c5fd, 0.4)
  private readonly fillLight = new THREE.DirectionalLight(0xdbeafe, 0.28)

  private readonly materials = new ProceduralMaterialLibrary()
  private readonly deviceHandles = new Map<string, DeviceVisualHandle>()
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly projVec = new THREE.Vector3()

  private layout: FloorPlanLayout = SAMPLE_FLOOR_PLAN_LAYOUT
  private styleId: VisualStylePresetId = 'cinema_dark'
  private devices: SmartHomeDeviceView[] = []
  private selectedDeviceKey: string | null = null
  private hoveredDeviceKey: string | null = null
  private cutawayWalls = true
  private showOverlay = false
  private overlayTextureUrl: string | null = null

  private cameraTween: {
    targetPos: THREE.Vector3
    targetLook: THREE.Vector3
    progress: number
  } | null = null

  private rafId = 0
  private lastTs = performance.now()
  private lastPinEmitTs = 0
  private lastPinDigest = ''
  private pointerDownPos = { x: 0, y: 0 }
  private disposed = false

  constructor(opts: Home3DEngineOptions) {
    this.container = opts.container
    this.onSelectDevice = opts.onSelectDevice
    this.onSelectRoom = opts.onSelectRoom
    this.onPinsUpdated = opts.onPinsUpdated

    const width = Math.max(320, opts.container.clientWidth || 800)
    const height = Math.max(260, opts.container.clientHeight || 560)

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 140)
    this.camera.position.set(14.8, 13.4, 16.8)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(width, height)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.12

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.34, 0.65, 0.8)
    this.composer.addPass(this.bloomPass)
    this.composer.addPass(new OutputPass())

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer)
    const roomEnv = new RoomEnvironment()
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04)
    this.scene.environment = this.envRenderTarget.texture
    this.scene.environmentIntensity = 0.22
    roomEnv.dispose()

    opts.container.innerHTML = ''
    opts.container.appendChild(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04
    this.controls.minDistance = 1.5
    this.controls.maxDistance = 34
    this.controls.target.set(5.8, 0.4, 6.4)

    this.sunLight.position.set(15, 22, 14)
    this.sunLight.castShadow = true
    this.sunLight.shadow.mapSize.set(2048, 2048)
    this.sunLight.shadow.camera.near = 2
    this.sunLight.shadow.camera.far = 60
    this.sunLight.shadow.camera.left = -16
    this.sunLight.shadow.camera.right = 16
    this.sunLight.shadow.camera.top = 16
    this.sunLight.shadow.camera.bottom = -16
    this.sunLight.shadow.bias = -0.0004
    this.sunLight.shadow.normalBias = 0.018

    this.fillLight.position.set(-10, 12, -8)

    this.scene.add(this.ambientLight, this.hemiLight, this.sunLight, this.fillLight)
    this.rootGroup.add(this.floorGroup, this.wallGroup, this.furnitureGroup, this.deviceGroup)
    this.scene.add(this.rootGroup)

    this.bindEvents()
    this.rebuildScene()
    this.animate()
  }

  private bindEvents() {
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown)
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove)
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp)
    window.addEventListener('resize', this.handleResize)
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY }
  }

  private handlePointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const devHits = this.raycaster.intersectObjects(this.deviceGroup.children, true)
    const nextHover = devHits.length > 0 ? ((devHits[0].object.userData.deviceKey as string | undefined) ?? null) : null
    if (nextHover !== this.hoveredDeviceKey) {
      this.hoveredDeviceKey = nextHover
      this.renderer.domElement.style.cursor = nextHover ? 'pointer' : 'grab'
      this.refreshHighlightStates()
    }
  }

  private handlePointerUp = (e: PointerEvent) => {
    const dx = e.clientX - this.pointerDownPos.x
    const dy = e.clientY - this.pointerDownPos.y
    if (Math.hypot(dx, dy) > 6) return

    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)

    const devHits = this.raycaster.intersectObjects(this.deviceGroup.children, true)
    if (devHits.length > 0) {
      const key = devHits[0].object.userData.deviceKey as string | undefined
      if (key) {
        this.onSelectDevice?.(key)
        return
      }
    }

    const floorHits = this.raycaster.intersectObjects(this.floorGroup.children, true)
    if (floorHits.length > 0) {
      const roomCode = floorHits[0].object.userData.roomCode as string | undefined
      if (roomCode) {
        this.onSelectRoom?.(roomCode)
      }
    }
  }

  private handleResize = () => {
    if (this.disposed) return
    const width = Math.max(320, this.container.clientWidth || 800)
    const height = Math.max(260, this.container.clientHeight || 560)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height)
    this.composer.setSize(width, height)
    this.bloomPass.setSize(width, height)
    this.lastPinDigest = ''
  }

  setSelectedDeviceKey(key: string | null) {
    this.selectedDeviceKey = key
    this.refreshHighlightStates()
  }

  private refreshHighlightStates() {
    for (const [key, handle] of this.deviceHandles.entries()) {
      handle.setHighlighted(key === this.selectedDeviceKey || key === this.hoveredDeviceKey)
    }
  }

  setStylePreset(presetId: VisualStylePresetId) {
    if (this.styleId === presetId) return
    this.styleId = presetId
    this.rebuildScene()
  }

  setCutawayWalls(cutaway: boolean) {
    if (this.cutawayWalls === cutaway) return
    this.cutawayWalls = cutaway
    this.rebuildWalls(VISUAL_STYLE_PRESETS[this.styleId])
  }

  setOverlayImage(url: string | null, visible: boolean) {
    this.overlayTextureUrl = url
    this.showOverlay = visible
    this.rebuildOverlay()
  }

  loadFloorPlan(layout: FloorPlanLayout) {
    this.layout = layout
    this.rebuildScene()
  }

  syncDeviceStates(devices: SmartHomeDeviceView[]) {
    this.devices = devices
    const boost = VISUAL_STYLE_PRESETS[this.styleId].roomLightBoost
    if (this.deviceHandles.size === 0 && devices.length > 0) {
      this.rebuildDevices()
      return
    }
    for (const dev of devices) {
      const handle = this.deviceHandles.get(dev.deviceKey)
      if (handle) {
        handle.updateState(dev, boost)
      }
    }
  }

  focusWholeHome(topDown = false) {
    const cx = this.layout.widthMeters * 0.45
    const cz = this.layout.depthMeters * 0.45
    if (topDown) {
      this.tweenCamera(new THREE.Vector3(cx, 19.5, cz + 0.8), new THREE.Vector3(cx, 0, cz))
    } else {
      this.tweenCamera(new THREE.Vector3(cx + 9.2, 13.0, cz + 11.2), new THREE.Vector3(cx, 0.4, cz))
    }
  }

  focusRoom(roomCode: string) {
    const room = this.layout.rooms.find((r) => r.code === roomCode)
    if (!room) return
    const cx = room.x + room.w / 2
    const cz = room.z + room.d / 2
    const [ox, oy, oz] = room.cameraOffset ?? [1.5, 4.2, 4.2]
    this.tweenCamera(new THREE.Vector3(cx + ox, oy, cz + oz), new THREE.Vector3(cx, 0.5, cz))
  }

  /** 室内第一视角飞入漫游（对齐视频 00:07 / 00:29 飞入客厅低视角） */
  focusRoomInterior(roomCode: string) {
    const room = this.layout.rooms.find((r) => r.code === roomCode) ?? this.layout.rooms.find((r) => r.interiorCam)
    if (!room) return
    if (room.interiorCam) {
      const [px, py, pz] = room.interiorCam.pos
      const [lx, ly, lz] = room.interiorCam.look
      this.tweenCamera(new THREE.Vector3(px, py, pz), new THREE.Vector3(lx, ly, lz))
    } else {
      const cx = room.x + room.w / 2
      const cz = room.z + room.d / 2
      this.tweenCamera(new THREE.Vector3(cx + 1.1, 1.48, cz + 1.2), new THREE.Vector3(cx, 0.9, cz))
    }
  }

  private tweenCamera(targetPos: THREE.Vector3, targetLook: THREE.Vector3) {
    this.cameraTween = { targetPos, targetLook, progress: 0 }
  }

  private rebuildScene() {
    const preset = VISUAL_STYLE_PRESETS[this.styleId]
    this.scene.background = new THREE.Color(preset.bgHex)
    this.scene.fog = new THREE.Fog(preset.fogHex, 28, 70)
    this.ambientLight.color.setHex(preset.ambientColor)
    this.ambientLight.intensity = preset.ambientIntensity
    this.hemiLight.color.setHex(preset.hemiSkyColor)
    this.hemiLight.groundColor.setHex(preset.hemiGroundColor)
    this.hemiLight.intensity = preset.hemiIntensity
    this.sunLight.color.setHex(preset.sunColor)
    this.sunLight.intensity = preset.sunIntensity
    this.renderer.toneMappingExposure = preset.exposure
    this.scene.environmentIntensity = preset.isDarkBackdrop ? 0.2 : 0.45
    this.bloomPass.strength = preset.bloomStrength
    this.bloomPass.threshold = preset.bloomThreshold

    if (this.gridHelper) {
      this.scene.remove(this.gridHelper)
      this.gridHelper.dispose()
      this.gridHelper = null
    }
    if (this.studioBackdropMesh) {
      this.scene.remove(this.studioBackdropMesh)
      this.studioBackdropMesh.geometry.dispose()
      this.studioBackdropMesh = null
    }
    if (this.shadowReceiverMesh) {
      this.scene.remove(this.shadowReceiverMesh)
      this.shadowReceiverMesh.geometry.dispose()
      this.shadowReceiverMesh = null
    }

    this.materials.dispose()

    const studioGeo = new THREE.PlaneGeometry(80, 80)
    const studioMat = this.materials.createStandard({
      color: preset.studioFloorHex,
      roughness: 0.92,
      metalness: 0.0,
    })
    const studioMesh = new THREE.Mesh(studioGeo, studioMat)
    studioMesh.rotation.x = -Math.PI / 2
    studioMesh.position.set(6, -0.22, 6)
    studioMesh.receiveShadow = true
    this.studioBackdropMesh = studioMesh
    this.scene.add(studioMesh)

    const shadowGeo = new THREE.PlaneGeometry(80, 80)
    const shadowMat = new THREE.ShadowMaterial({ opacity: preset.isDarkBackdrop ? 0.35 : 0.16 })
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat)
    shadowMesh.rotation.x = -Math.PI / 2
    shadowMesh.position.set(6, -0.215, 6)
    shadowMesh.receiveShadow = true
    this.shadowReceiverMesh = shadowMesh
    this.scene.add(shadowMesh)

    if (preset.showGrid) {
      this.gridHelper = new THREE.GridHelper(36, 36, preset.gridColor, preset.gridColor)
      this.gridHelper.position.set(6, -0.2, 6)
      this.scene.add(this.gridHelper)
    }

    this.rebuildFloors(preset)
    this.rebuildWalls(preset)
    this.rebuildFurniture(preset)
    this.rebuildDevices()
    this.rebuildOverlay()
    this.lastPinDigest = ''
  }

  private rebuildFloors(preset: VisualStylePreset) {
    this.clearGroup(this.floorGroup)
    const slabMat = this.materials.createStandard({
      color: preset.isDarkBackdrop ? 0x1e293b : preset.wallCapColor,
      roughness: 0.72,
    })
    const slab = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.2, 13.8), slabMat)
    slab.position.set(5.7, -0.1, 6.75)
    slab.castShadow = true
    slab.receiveShadow = true
    this.floorGroup.add(slab)

    for (const room of this.layout.rooms) {
      const mat = this.materials.createFloorMaterial(room.floorStyle, preset, room.w, room.d)
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(room.w, 0.04, room.d), mat)
      mesh.position.set(room.x + room.w / 2, 0.005, room.z + room.d / 2)
      mesh.receiveShadow = true
      mesh.userData.roomCode = room.code
      this.floorGroup.add(mesh)
    }

    const railMat = this.materials.createStandard({ color: 0x334155, roughness: 0.35, metalness: 0.75 })
    const glassMat = this.materials.createStandard({
      color: 0xcbe7fb,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
    })
    const terrace = this.layout.rooms.find((r) => r.code === 'terrace')
    if (terrace) {
      const southRail = new THREE.Mesh(new THREE.BoxGeometry(terrace.w, 0.95, 0.04), glassMat)
      southRail.position.set(terrace.x + terrace.w / 2, 0.48, terrace.z + terrace.d)
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(terrace.w + 0.08, 0.04, 0.07), railMat)
      topBar.position.set(terrace.x + terrace.w / 2, 0.97, terrace.z + terrace.d)
      const westRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.95, terrace.d), glassMat)
      westRail.position.set(terrace.x, 0.48, terrace.z + terrace.d / 2)
      const eastRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.95, terrace.d), glassMat)
      eastRail.position.set(terrace.x + terrace.w, 0.48, terrace.z + terrace.d / 2)
      this.floorGroup.add(southRail, topBar, westRail, eastRail)
    }
  }

  private rebuildWalls(preset: VisualStylePreset) {
    this.clearGroup(this.wallGroup)
    const wallHeight = this.cutawayWalls ? Math.min(1.62, this.layout.wallHeight * 0.6) : this.layout.wallHeight
    const wallMat = this.materials.createStandard({
      color: preset.wallColor,
      roughness: preset.glassWall ? 0.18 : 0.85,
      metalness: preset.glassWall ? 0.1 : 0.0,
      transparent: preset.wallOpacity < 1,
      opacity: preset.wallOpacity,
      depthWrite: !preset.glassWall,
    })
    const capMat = this.materials.createStandard({
      color: preset.wallCapColor,
      roughness: 0.4,
    })
    const baseboardMat = this.materials.createStandard({
      color: preset.baseboardColor,
      roughness: 0.55,
    })
    const glassMat = this.materials.createStandard({
      color: 0xbfe3ff,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
    })
    const frameMat = this.materials.createStandard({ color: preset.trimColor, roughness: 0.45 })
    const doorLeafMat = this.materials.createStandard({ color: preset.woodTone, roughness: 0.52 })

    for (const seg of this.layout.walls) {
      this.buildWallSegment(seg, wallHeight, wallMat, capMat, baseboardMat, glassMat, frameMat, doorLeafMat, preset)
    }
  }

  private buildWallSegment(
    seg: WallSegmentDef,
    wallHeight: number,
    wallMat: THREE.Material,
    capMat: THREE.Material,
    baseboardMat: THREE.Material,
    glassMat: THREE.Material,
    frameMat: THREE.Material,
    doorLeafMat: THREE.Material,
    preset: VisualStylePreset,
  ) {
    const dx = seg.x2 - seg.x1
    const dz = seg.z2 - seg.z1
    const totalLen = Math.hypot(dx, dz)
    if (totalLen <= 0.01) return
    const angle = Math.atan2(dz, dx)

    const segGroup = new THREE.Group()
    segGroup.position.set(seg.x1, 0, seg.z1)
    segGroup.rotation.y = -angle

    const addWallSpan = (start: number, len: number, h: number, baseOffset = 0) => {
      if (len <= 0.02) return
      const body = new THREE.Mesh(new THREE.BoxGeometry(len, h, seg.thickness), wallMat)
      body.position.set(start + len / 2, baseOffset + h / 2, 0)
      body.castShadow = !preset.glassWall
      body.receiveShadow = true
      segGroup.add(body)

      if (baseOffset === 0 && h >= wallHeight - 0.05) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.01, 0.03, seg.thickness + 0.01), capMat)
        cap.position.set(start + len / 2, h + 0.012, 0)
        segGroup.add(cap)
      }

      if (baseOffset === 0 && !preset.glassWall) {
        const base = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, seg.thickness + 0.022), baseboardMat)
        base.position.set(start + len / 2, 0.04, 0)
        segGroup.add(base)
      }
    }

    const openings = [...(seg.openings ?? [])].sort((a, b) => a.offset - b.offset)
    let cursor = 0
    for (const op of openings) {
      const start = Math.max(cursor, op.offset)
      const end = Math.min(totalLen, start + op.width)
      if (start > cursor) {
        addWallSpan(cursor, start - cursor, wallHeight, 0)
      }

      const opLen = Math.max(0.1, end - start)
      if (op.type === 'window' || op.type === 'glass_door') {
        const sillH = op.type === 'glass_door' ? 0.06 : Math.min(wallHeight * 0.52, op.sillHeight ?? 0.72)
        if (sillH > 0.04) {
          addWallSpan(start, opLen, sillH, 0)
        }
        const glassH = Math.max(0.2, wallHeight - sillH - 0.05)
        const glass = new THREE.Mesh(new THREE.BoxGeometry(opLen, glassH, 0.035), glassMat)
        glass.position.set(start + opLen / 2, sillH + glassH / 2, 0)
        const sillCap = new THREE.Mesh(new THREE.BoxGeometry(opLen, 0.04, seg.thickness + 0.03), capMat)
        sillCap.position.set(start + opLen / 2, sillH, 0)
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.035, glassH, 0.06), frameMat)
        mullion.position.set(start + opLen / 2, sillH + glassH / 2, 0)
        segGroup.add(glass, sillCap, mullion)
      } else {
        const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.04, wallHeight * 0.96, seg.thickness + 0.03), frameMat)
        jambL.position.set(start + 0.02, (wallHeight * 0.96) / 2, 0)
        const jambR = new THREE.Mesh(new THREE.BoxGeometry(0.04, wallHeight * 0.96, seg.thickness + 0.03), frameMat)
        jambR.position.set(end - 0.02, (wallHeight * 0.96) / 2, 0)
        const doorH = Math.min(wallHeight * 0.94, 2.0)
        const doorPivot = new THREE.Group()
        doorPivot.position.set(start + 0.04, 0, 0)
        doorPivot.rotation.y = 0.65
        const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(opLen - 0.08, doorH, 0.04), doorLeafMat)
        doorLeaf.position.set((opLen - 0.08) / 2, doorH / 2, 0)
        doorLeaf.castShadow = true
        doorPivot.add(doorLeaf)
        segGroup.add(jambL, jambR, doorPivot)
      }
      cursor = end
    }

    if (cursor < totalLen) {
      addWallSpan(cursor, totalLen - cursor, wallHeight, 0)
    }

    this.wallGroup.add(segGroup)
  }

  private rebuildFurniture(preset: VisualStylePreset) {
    this.clearGroup(this.furnitureGroup)
    for (const spec of this.layout.furniture) {
      const mesh = home3dAssetRegistry.createFurniture(spec, this.materials, preset)
      this.furnitureGroup.add(mesh)
    }
  }

  private rebuildDevices() {
    this.clearGroup(this.deviceGroup)
    this.deviceHandles.clear()
    const deviceMap = new Map(this.devices.map((d) => [d.deviceKey, d]))
    const boost = VISUAL_STYLE_PRESETS[this.styleId].roomLightBoost

    for (const anchor of this.layout.deviceAnchors) {
      const dev = deviceMap.get(anchor.deviceKey)
      if (!dev) continue
      const resolvedAnchor: DeviceAnchorDef = {
        ...anchor,
        x: typeof dev.position3d?.x === 'number' ? dev.position3d.x : anchor.x,
        y: typeof dev.position3d?.y === 'number' ? dev.position3d.y : anchor.y,
        z: typeof dev.position3d?.z === 'number' ? dev.position3d.z : anchor.z,
        rotY: typeof dev.position3d?.rotY === 'number' ? dev.position3d.rotY : anchor.rotY,
      }
      const handle = home3dAssetRegistry.createDevice(dev, resolvedAnchor, this.materials)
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
      if (Array.isArray(this.overlayMesh.material)) {
        this.overlayMesh.material.forEach((m) => m.dispose())
      } else {
        this.overlayMesh.material.dispose()
      }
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
        opacity: 0.42,
        depthWrite: false,
      })
      const geo = new THREE.PlaneGeometry(this.layout.widthMeters, this.layout.depthMeters)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(this.layout.widthMeters / 2 - 0.8, 0.035, this.layout.depthMeters / 2)
      this.overlayMesh = mesh
      this.rootGroup.add(mesh)
    })
  }

  private emitProjectedPinsIfNeeded(now: number) {
    if (!this.onPinsUpdated || this.deviceHandles.size === 0) return
    if (now - this.lastPinEmitTs < 55) return
    this.lastPinEmitTs = now

    const width = this.container.clientWidth || 800
    const height = this.container.clientHeight || 560
    const pins: ProjectedDevicePin[] = []
    let digest = ''

    for (const [key, handle] of this.deviceHandles.entries()) {
      this.projVec.copy(handle.anchorWorldPos).project(this.camera)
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
        if ((obj as THREE.Mesh).geometry) {
          ;(obj as THREE.Mesh).geometry.dispose()
        }
      })
      group.remove(child)
    }
  }

  private animate = () => {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this.animate)

    const now = performance.now()
    const dt = Math.min(0.05, (now - this.lastTs) / 1000)
    this.lastTs = now

    if (this.cameraTween) {
      this.cameraTween.progress = Math.min(1, this.cameraTween.progress + dt * 2.2)
      const t = 1 - Math.pow(1 - this.cameraTween.progress, 3)
      this.camera.position.lerp(this.cameraTween.targetPos, Math.min(1, t * 0.25 + 0.04))
      this.controls.target.lerp(this.cameraTween.targetLook, Math.min(1, t * 0.25 + 0.04))
      if (this.cameraTween.progress >= 1) {
        this.cameraTween = null
      }
    }

    for (const handle of this.deviceHandles.values()) {
      handle.tick?.(dt)
    }

    this.controls.update()
    if (VISUAL_STYLE_PRESETS[this.styleId].enableBloom) {
      this.composer.render()
    } else {
      this.renderer.render(this.scene, this.camera)
    }
    this.emitProjectedPinsIfNeeded(now)
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown)
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove)
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp)
    window.removeEventListener('resize', this.handleResize)
    this.clearGroup(this.floorGroup)
    this.clearGroup(this.wallGroup)
    this.clearGroup(this.furnitureGroup)
    this.clearGroup(this.deviceGroup)
    this.materials.dispose()
    if (this.gridHelper) this.gridHelper.dispose()
    if (this.envRenderTarget) this.envRenderTarget.dispose()
    this.pmremGenerator.dispose()
    this.composer.dispose()
    this.controls.dispose()
    this.renderer.dispose()
  }
}
