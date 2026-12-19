import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Eye,
  Gamepad2,
  History,
  Home,
  Layers,
  Map as MapIcon,
  MapPin,
  Moon,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  UserCheck,
  Video,
  X,
  Zap,
} from 'lucide-react'
import { api, getToken, subscribeSmartHomeEvents } from '../api'
import { DeviceControlPanel } from '../components/DeviceControlPanel'
import { EnergyDonutCard } from '../components/EnergyDonutCard'
import { PhotorealHouseStage } from '../components/PhotorealHouseStage'
import { Home3DEngine } from '../home3d/Home3DEngine'
import {
  parseUploadedHouseJson,
  reconcileDeviceBindings,
  resolveActiveHouseModel,
} from '../home3d/housePlanImporter'
import {
  detectRecommendedQualityTier,
  loadSavedThemeMode,
  QUALITY_TIER_PROFILES,
  resolveAdaptiveTheme,
} from '../home3d/themeSystem'
import type { ProjectedDevicePin } from '../home3d/types'
import type {
  Home3DPerfSnapshot,
  QualityTier,
  ResolvedTheme,
  ThemeMode,
  UnifiedHouseModel,
} from '../home3d/unifiedHouseSchema'
import type {
  HomeFloorPlanVersionSummaryView,
  HomeFloorPlanView,
  PendingAction,
  SmartHomeDeviceView,
  SmartHomeOverviewView,
} from '../types'

interface Home3DPageProps {
  userRole: string
  pendingActions: PendingAction[]
  onPendingActionsChanged: () => Promise<void>
}

const WHOLE_HOME_KEY_DEVICES = new Set([
  'living_main_light',
  'dining_light',
  'kitchen_light',
  'front_door_lock',
  'master_bed_light',
  'study_esports_light',
])

const FLOOR_MATERIAL_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'oak', label: '自然橡木地板' },
  { value: 'walnut', label: '深胡桃木地板' },
  { value: 'herring', label: '人字拼木地板' },
  { value: 'marble', label: '卡拉拉大理石' },
  { value: 'tile', label: '浅灰哑光瓷砖' },
  { value: 'bath', label: '厨卫防滑砖' },
  { value: 'terrazzo', label: '现代水磨石' },
  { value: 'cement', label: '微水泥地坪' },
  { value: 'deck', label: '户外防腐木' },
]

function formatPinBadge(device: SmartHomeDeviceView): { label: string; active: boolean; isMotion: boolean } {
  const st = device.state ?? {}
  const t = device.deviceType.toUpperCase()
  if (t === 'SENSOR') {
    const motion = Boolean(st.motion)
    return { label: motion ? '有人' : `${Number(st.temperature ?? 24)}°C`, active: motion, isMotion: motion }
  }
  if (t === 'LIGHT') {
    const on = Boolean(st.power)
    return { label: on ? `${Number(st.brightness ?? 80)}%` : '关', active: on, isMotion: false }
  }
  if (t === 'AC') {
    const on = Boolean(st.power)
    return { label: on ? `${Number(st.targetTemp ?? 24)}°C` : '关', active: on, isMotion: false }
  }
  if (t === 'CURTAIN') {
    const pos = Number(st.position ?? 0)
    return { label: `${pos}%`, active: pos > 10, isMotion: false }
  }
  if (t === 'DOOR_LOCK') {
    const locked = Boolean(st.locked)
    return { label: locked ? '已锁' : '已开', active: !locked, isMotion: false }
  }
  if (t === 'POWER_METER') {
    return { label: `${Math.round(device.powerWatts)}W`, active: st.breakerClosed !== false, isMotion: false }
  }
  const on = Boolean(st.power)
  return { label: on ? 'ON' : 'OFF', active: on, isMotion: false }
}

export function Home3DPage({
  userRole,
  pendingActions,
  onPendingActionsChanged,
}: Home3DPageProps) {
  const isAdmin = userRole.toUpperCase() === 'ADMIN'
  const canvasHostRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<Home3DEngine | null>(null)
  const blobUrlRef = useRef<string | null>(null)

  const [overview, setOverview] = useState<SmartHomeOverviewView | null>(null)
  const [floorPlans, setFloorPlans] = useState<HomeFloorPlanView[]>([])
  const [versions, setVersions] = useState<HomeFloorPlanVersionSummaryView[]>([])
  const [houseModel, setHouseModel] = useState<UnifiedHouseModel | null>(null)
  const [isDirty, setIsDirty] = useState(false)

  const [activeRoomCode, setActiveRoomCode] = useState<string>('ALL')
  const [selectedDeviceKey, setSelectedDeviceKey] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'photoreal' | '3d'>('photoreal')
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadSavedThemeMode())
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() => resolveAdaptiveTheme(loadSavedThemeMode()))
  const [qualityTier, setQualityTier] = useState<QualityTier>(() => detectRecommendedQualityTier())

  const [cutawayWalls, setCutawayWalls] = useState(true)
  const [interiorMode, setInteriorMode] = useState(false)
  const [showOverlay, setShowOverlay] = useState(false)
  const [showPins, setShowPins] = useState(true)
  const [energyOpen, setEnergyOpen] = useState(false)
  const [perfOpen, setPerfOpen] = useState(false)
  const [perfSnapshot, setPerfSnapshot] = useState<Home3DPerfSnapshot | null>(null)
  const [lightShowBusy, setLightShowBusy] = useState(false)
  const [projectedPins, setProjectedPins] = useState<ProjectedDevicePin[]>([])
  const [sseConnected, setSseConnected] = useState(false)
  const [webglError, setWebglError] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // 轻量户型管理与同步抽屉
  const [managerOpen, setManagerOpen] = useState(false)
  const [managerTab, setManagerTab] = useState<'rooms' | 'furniture' | 'bindings' | 'versions' | 'import'>('rooms')
  const [editRoomId, setEditRoomId] = useState<string>('')
  const [editFurnId, setEditFurnId] = useState<string>('')
  const [bindDeviceKey, setBindDeviceKey] = useState<string>('')
  const [changeSummary, setChangeSummary] = useState('')
  const [savingPlan, setSavingPlan] = useState(false)

  const loadVersionsForPlan = useCallback(async (planId: number) => {
    try {
      const vs = await api.floorPlanVersions(planId)
      setVersions(vs)
    } catch {
      setVersions([])
    }
  }, [])

  const loadData = useCallback(
    async (forceSyncDraft = false) => {
      try {
        const [ov, plans] = await Promise.all([api.smartHomeOverview(), api.floorPlans()])
        setOverview(ov)
        setFloorPlans(plans)
        let resolved = resolveActiveHouseModel(ov.activeFloorPlan, ov.devices)
        if (ov.activeFloorPlan?.isSample !== false) {
          try {
            const resp = await fetch('/floorplans/real-4br-spec.json')
            if (resp.ok) {
              const specJson = await resp.json()
              resolved = parseUploadedHouseJson(specJson, ov.devices)
            }
          } catch {
            // 回退保留 resolved
          }
        }
        if (!isDirty || forceSyncDraft) {
          setHouseModel(resolved)
          setIsDirty(false)
          if (resolved.rooms.length > 0 && !resolved.rooms.some((r) => r.roomId === editRoomId)) {
            setEditRoomId(resolved.rooms[0].roomId)
          }
          if (resolved.furniture.length > 0 && !resolved.furniture.some((f) => f.furnitureId === editFurnId)) {
            setEditFurnId(resolved.furniture[0].furnitureId)
          }
          if (ov.devices.length > 0 && !ov.devices.some((d) => d.deviceKey === bindDeviceKey)) {
            setBindDeviceKey(ov.devices[0].deviceKey)
          }
        }
        if (ov.activeFloorPlan?.id) {
          void loadVersionsForPlan(ov.activeFloorPlan.id)
        }
        setError(null)
      } catch (e) {
        setError(e instanceof Error ? e.message : '加载 3D 家庭数据失败')
      }
    },
    [bindDeviceKey, editFurnId, editRoomId, isDirty, loadVersionsForPlan],
  )

  useEffect(() => {
    void loadData(true)
    const unsub = subscribeSmartHomeEvents(
      (evt) => {
        if (evt === 'floor_plan_activated') {
          void loadData(true)
        } else if (evt === 'device_updated' || evt === 'scene_activated' || evt === 'ha_synced') {
          void loadData(false)
        }
      },
      (ok) => setSseConnected(ok),
    )
    return unsub
  }, [loadData])

  // 未保存更改离开提示
  useEffect(() => {
    if (!isDirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [isDirty])

  // 初始化 Three.js 引擎（按需在 3D 自由旋转模式挂载，切回写实视图自动释放 GPU）
  useEffect(() => {
    if (viewMode !== '3d') return
    const host = canvasHostRef.current
    if (!host) return
    try {
      const engine = new Home3DEngine({
        container: host,
        onSelectDevice: (deviceKey) => {
          setSelectedDeviceKey(deviceKey)
        },
        onSelectRoom: (roomCode) => {
          setActiveRoomCode(roomCode)
          setInteriorMode(false)
          engineRef.current?.focusRoom(roomCode)
        },
        onPinsUpdated: (pins) => {
          setProjectedPins(pins)
        },
        onThemeResolved: (resolved, mode) => {
          setResolvedTheme(resolved)
          setThemeMode(mode)
        },
      })
      engineRef.current = engine
      engine.setThemeMode(themeMode)
      engine.setQualityTier(qualityTier)
      engine.setCutawayWalls(cutawayWalls)
      if (houseModel) {
        engine.loadUnifiedHouse(houseModel)
      }
      if (overview) {
        engine.syncDeviceStates(overview.devices)
      }
      setWebglError(null)
      return () => {
        engine.dispose()
        engineRef.current = null
      }
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL 初始化失败')
    }
  }, [viewMode])

  useEffect(() => {
    setResolvedTheme(resolveAdaptiveTheme(themeMode))
  }, [themeMode])

  // 统一户型模型 + 设备状态实时驱动 Home 3D（增量更新，不刷新页面）
  useEffect(() => {
    if (!engineRef.current || !houseModel) return
    engineRef.current.loadUnifiedHouse(houseModel)
  }, [houseModel])

  useEffect(() => {
    if (!engineRef.current || !overview) return
    engineRef.current.syncDeviceStates(overview.devices)
  }, [overview])

  useEffect(() => {
    engineRef.current?.setSelectedDeviceKey(selectedDeviceKey)
  }, [selectedDeviceKey])

  useEffect(() => {
    engineRef.current?.setThemeMode(themeMode)
  }, [themeMode])

  useEffect(() => {
    engineRef.current?.setQualityTier(qualityTier)
  }, [qualityTier])

  useEffect(() => {
    engineRef.current?.setCutawayWalls(cutawayWalls)
  }, [cutawayWalls])

  // 性能指标面板每秒刷新
  useEffect(() => {
    if (!perfOpen) return
    const timer = window.setInterval(() => {
      if (engineRef.current) {
        setPerfSnapshot(engineRef.current.getPerfSnapshot())
      }
    }, 600)
    if (engineRef.current) {
      setPerfSnapshot(engineRef.current.getPerfSnapshot())
    }
    return () => window.clearInterval(timer)
  }, [perfOpen])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    if (!showOverlay) {
      engine.setOverlayImage(null, false)
      return
    }
    const rawRef = overview?.activeFloorPlan?.imageRef || '/floorplans/sample-test-floorplan.jpg'
    if (rawRef.startsWith('/api/')) {
      const token = getToken()
      let cancelled = false
      fetch(rawRef, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('读取户型底图失败'))))
        .then((blob) => {
          if (cancelled) return
          if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current)
          const url = URL.createObjectURL(blob)
          blobUrlRef.current = url
          engine.setOverlayImage(url, true)
        })
        .catch(() => {
          engine.setOverlayImage('/floorplans/sample-test-floorplan.jpg', true)
        })
      return () => {
        cancelled = true
      }
    } else {
      engine.setOverlayImage(rawRef, true)
    }
  }, [showOverlay, overview?.activeFloorPlan?.imageRef])

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current)
    }
  }, [])

  const deviceMap = useMemo(() => {
    const m = new Map<string, SmartHomeDeviceView>()
    for (const d of overview?.devices ?? []) m.set(d.deviceKey, d)
    return m
  }, [overview])

  const selectedDevice: SmartHomeDeviceView | null = useMemo(() => {
    if (!selectedDeviceKey) return null
    return deviceMap.get(selectedDeviceKey) ?? null
  }, [deviceMap, selectedDeviceKey])

  const roomDevices = useMemo(() => {
    const devs = overview?.devices ?? []
    if (activeRoomCode === 'ALL') return devs
    return devs.filter((d) => d.roomCode === activeRoomCode || activeRoomCode.startsWith(d.roomCode))
  }, [overview, activeRoomCode])

  const navRooms = useMemo(() => {
    if (houseModel && houseModel.rooms.length > 0) {
      return houseModel.rooms
    }
    return []
  }, [houseModel])

  const visiblePins = useMemo(() => {
    if (!showPins) return []
    return projectedPins.filter((pin) => {
      if (!pin.visible) return false
      const dev = deviceMap.get(pin.deviceKey)
      if (!dev) return false
      if (activeRoomCode === 'ALL') {
        return WHOLE_HOME_KEY_DEVICES.has(dev.deviceKey) || dev.deviceKey === selectedDeviceKey
      }
      return (
        dev.roomCode === activeRoomCode ||
        activeRoomCode.startsWith(dev.roomCode) ||
        dev.deviceKey === selectedDeviceKey
      )
    })
  }, [showPins, projectedPins, deviceMap, activeRoomCode, selectedDeviceKey])

  const smartHomePending = useMemo(
    () => pendingActions.filter((p) => p.actionType === 'SMART_HOME_SENSITIVE_CONTROL'),
    [pendingActions],
  )

  async function handleControlDevice(deviceKey: string, command: Record<string, unknown>) {
    setBusyKey(deviceKey)
    setError(null)
    try {
      const res = await api.controlSmartHomeDevice(deviceKey, command, '3D_HOME')
      setNotice(res.message)
      await Promise.all([loadData(false), onPendingActionsChanged()])
    } catch (e) {
      setError(e instanceof Error ? e.message : '3D 设备控制失败')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleQuickScene(sceneKey: string) {
    setBusyKey(sceneKey)
    setError(null)
    try {
      const res = await api.activateSmartHomeScene(sceneKey, '3D_HOME')
      setNotice(`已执行「${res.sceneName}」（${res.executedCount}/${res.totalActions} 项同步到 3D 场景）`)
      if (sceneKey === 'esports_mode') {
        setActiveRoomCode('esports_study')
        setInteriorMode(false)
        engineRef.current?.focusRoom('esports_study')
      }
      await Promise.all([loadData(false), onPendingActionsChanged()])
    } catch (e) {
      setError(e instanceof Error ? e.message : '场景切换失败')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleSequentialLightShow() {
    if (lightShowBusy) return
    setLightShowBusy(true)
    setError(null)
    setNotice('正在逐间点亮全屋灯光...')
    try {
      for (const key of ['entry_light', 'kitchen_light', 'dining_light', 'living_main_light', 'study_esports_light', 'master_bed_light']) {
        await api.controlSmartHomeDevice(key, { power: true, brightness: 88, colorTemp: 3200 }, '3D_HOME')
        await loadData(false)
        await new Promise((r) => setTimeout(r, 240))
      }
      setNotice('已完成「逐间点亮」演示：玄关 -> 厨房 -> 餐厅 -> 客厅 -> 电竞书房 -> 主卧')
    } catch (e) {
      setError(e instanceof Error ? e.message : '逐间点亮演示失败')
    } finally {
      setLightShowBusy(false)
    }
  }

  function handleEnterInteriorView() {
    const targetRoom = activeRoomCode === 'ALL' ? 'living_room' : activeRoomCode
    setActiveRoomCode(targetRoom)
    setCutawayWalls(false)
    setInteriorMode(true)
    engineRef.current?.focusRoomInterior(targetRoom)
  }

  function handleReturnWholeHome(topDown = false) {
    setActiveRoomCode('ALL')
    setCutawayWalls(true)
    setInteriorMode(false)
    if (topDown) {
      engineRef.current?.setTopDownView()
    } else {
      engineRef.current?.resetDefaultView()
    }
  }

  function handleCycleSelectedDevice(dir: -1 | 1) {
    if (roomDevices.length === 0) return
    const idx = roomDevices.findIndex((d) => d.deviceKey === selectedDeviceKey)
    const nextIdx = idx === -1 ? 0 : (idx + dir + roomDevices.length) % roomDevices.length
    setSelectedDeviceKey(roomDevices[nextIdx].deviceKey)
  }

  async function handleResolvePending(id: number, approve: boolean) {
    try {
      await api.resolveAction(id, approve)
      setNotice(approve ? `已批准敏感操作 #${id}，3D 状态已同步` : `已取消敏感操作 #${id}`)
      await Promise.all([loadData(false), onPendingActionsChanged()])
    } catch (e) {
      setError(e instanceof Error ? e.message : '审批操作失败')
    }
  }

  // 一键载入昨日生成的真实四室两厅两卫户型并持久化激活
  async function handleLoadReal4BrPreset() {
    if (!isAdmin) return
    setSavingPlan(true)
    setError(null)
    try {
      const resp = await fetch('/floorplans/real-4br-spec.json')
      if (!resp.ok) throw new Error('读取预设真实户型文件失败')
      const specJson = await resp.json()
      const parsed = parseUploadedHouseJson(specJson, overview?.devices ?? [], houseModel?.deviceBindings ?? [])
      const existingReal = floorPlans.find((fp) => fp.planKey === 'real_4br_home')
      const saved = await api.saveFloorPlan({
        planKey: 'real_4br_home',
        name: parsed.house.name || '真实四室两厅两卫户型',
        description: '基于 house-plan-designer 生成的真实四室两厅两卫户型（统一数据模型 jarvis.house.v2）',
        sourceType: 'CUSTOM_JSON',
        isSample: false,
        activate: true,
        widthMeters: parsed.house.dimensions.widthMeters,
        depthMeters: parsed.house.dimensions.depthMeters,
        stylePreset: resolvedTheme === 'dark' ? 'cinema_dark' : 'modern_warm',
        expectedVersion: existingReal?.versionNo,
        changeSummary: '载入真实四室两厅两卫户型方案',
        layout: parsed as unknown as Record<string, unknown>,
      })
      setHouseModel(parsed)
      setIsDirty(false)
      setActiveRoomCode('ALL')
      engineRef.current?.loadUnifiedHouse(parsed)
      engineRef.current?.resetDefaultView()
      setNotice(`已载入并激活真实户型「${saved.name}」（v${saved.versionNo}），Home 3D 已同步更新`)
      await loadData(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : '载入真实户型失败')
    } finally {
      setSavingPlan(false)
    }
  }

  async function handleImportJsonFile(file: File) {
    setError(null)
    try {
      const text = await file.text()
      const json = JSON.parse(text)
      const nextModel = parseUploadedHouseJson(json, overview?.devices ?? [], houseModel?.deviceBindings ?? [])
      setHouseModel(nextModel)
      setIsDirty(true)
      setChangeSummary(`导入户型文件：${file.name}`)
      setNotice(`已解析「${file.name}」（${nextModel.rooms.length} 房间 / ${nextModel.walls.length} 墙 / ${nextModel.furniture.length} 家具），请点击“保存并同步”持久化`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '解析户型 JSON 失败')
    }
  }

  function handleExportUnifiedJson() {
    if (!houseModel) return
    const blob = new Blob([JSON.stringify(houseModel, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${houseModel.house.name || 'jarvis-house'}.v2.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  function applyDraftChange(updater: (prev: UnifiedHouseModel) => UnifiedHouseModel, summaryHint: string) {
    if (!houseModel) return
    const next = updater(houseModel)
    const reconciledBindings = reconcileDeviceBindings(
      next.rooms,
      next.furniture,
      overview?.devices ?? [],
      next.deviceBindings,
    )
    const updated: UnifiedHouseModel = { ...next, deviceBindings: reconciledBindings }
    setHouseModel(updated)
    setIsDirty(true)
    setChangeSummary((cur) => cur || summaryHint)
  }

  async function handleSaveDraftFloorPlan() {
    if (!houseModel || !isAdmin) return
    setSavingPlan(true)
    setError(null)
    try {
      const active = overview?.activeFloorPlan
      const targetKey = active && !active.isSample ? active.planKey : 'real_4br_home'
      const matchingExisting = floorPlans.find((fp) => fp.planKey === targetKey)
      const saved = await api.saveFloorPlan({
        planKey: targetKey,
        name: houseModel.house.name || '自定义户型方案',
        description: 'JARVIS 统一户型数据模型 v2',
        sourceType: 'CUSTOM_JSON',
        isSample: false,
        activate: true,
        widthMeters: houseModel.house.dimensions.widthMeters,
        depthMeters: houseModel.house.dimensions.depthMeters,
        stylePreset: resolvedTheme === 'dark' ? 'cinema_dark' : 'modern_warm',
        expectedVersion: matchingExisting?.versionNo,
        changeSummary: changeSummary.trim() || '在线更新户型布局与装修材质',
        layout: houseModel as unknown as Record<string, unknown>,
      })
      // 同步设备 3D 锚点到服务端
      if (houseModel.deviceBindings.length > 0) {
        await api.updateFloorPlanDeviceBindings(
          saved.id,
          houseModel.deviceBindings.map((b) => ({
            deviceKey: b.deviceKey,
            roomCode: b.roomCode,
            position3d: {
              x: b.position.x,
              y: b.position.y,
              z: b.position.z,
              rotY: b.position.rotY,
              mountType: b.mountType,
              ...(b.assetKey ? { assetKey: b.assetKey } : {}),
            },
          })),
        )
      }
      setIsDirty(false)
      setChangeSummary('')
      setNotice(`已保存并同步户型「${saved.name}」v${saved.versionNo} 到 Home 3D`)
      await loadData(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存户型失败（如提示版本冲突请刷新后重试）')
    } finally {
      setSavingPlan(false)
    }
  }

  async function handleRestoreVersion(versionNo: number) {
    const active = overview?.activeFloorPlan
    if (!active || !isAdmin) return
    setSavingPlan(true)
    setError(null)
    try {
      const restored = await api.restoreFloorPlanVersion(active.id, versionNo)
      const resolved = resolveActiveHouseModel(restored, overview?.devices ?? [])
      setHouseModel(resolved)
      setIsDirty(false)
      engineRef.current?.loadUnifiedHouse(resolved)
      setNotice(`已从历史版本 v${versionNo} 恢复为 v${restored.versionNo}，Home 3D 已同步`)
      await loadData(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : '恢复历史版本失败')
    } finally {
      setSavingPlan(false)
    }
  }

  async function handleActivateExistingPlan(planId: number) {
    try {
      await api.activateFloorPlan(planId)
      setNotice('已切换激活户型版本')
      await loadData(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : '切换户型失败')
    }
  }

  const activePlan = overview?.activeFloorPlan
  const isLightTheme = resolvedTheme === 'light'
  const editingRoom = houseModel?.rooms.find((r) => r.roomId === editRoomId) ?? houseModel?.rooms[0] ?? null
  const editingFurn = houseModel?.furniture.find((f) => f.furnitureId === editFurnId) ?? houseModel?.furniture[0] ?? null
  const editingBinding =
    houseModel?.deviceBindings.find((b) => b.deviceKey === bindDeviceKey) ?? houseModel?.deviceBindings[0] ?? null

  return (
    <div className={`h3d-page ${isLightTheme ? 'h3d-light-theme' : ''}`}>
      {/* 精简顶部控制条：突出房屋主体，避免后台表单感 */}
      <div className="h3d-toolbar">
        <div className="h3d-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 15 }}>JARVIS Home 3D</strong>
            <span className="badge badge-success">
              {activePlan?.isSample !== false
                ? `${houseModel?.house.name || '四室两厅两卫真实户型'} · ${houseModel?.house.totalAreaSqm ?? 130.1}㎡`
                : `${activePlan?.name} · v${activePlan?.versionNo} · ${houseModel?.house.totalAreaSqm ?? '--'}㎡`}
            </span>
            {isDirty && <span className="badge badge-warn">未保存修改</span>}
            <span className={`badge ${sseConnected ? 'badge-success' : 'badge-warn'}`}>
              {sseConnected ? '实时同步' : '重连中'}
            </span>
            <span className="badge">{overview?.energy.totalPowerWatts ?? 0} W</span>
          </div>
        </div>

        <div className="h3d-actions">
          <div className="h3d-view-switch" role="group" aria-label="渲染视图模式">
            <button
              type="button"
              className={`btn-xs ${viewMode === 'photoreal' ? 'btn-accent' : ''}`}
              onClick={() => setViewMode('photoreal')}
            >
              <Sparkles size={13} /> 写实渲染
            </button>
            <button
              type="button"
              className={`btn-xs ${viewMode === '3d' ? 'btn-accent' : ''}`}
              onClick={() => setViewMode('3d')}
            >
              <Compass size={13} /> 3D 自由旋转
            </button>
          </div>

          {isAdmin && activePlan?.isSample !== false && (
            <button
              type="button"
              className="btn-xs btn-accent"
              disabled={savingPlan}
              onClick={() => void handleLoadReal4BrPreset()}
            >
              <Home size={13} /> 载入我的四室两厅两卫真实户型
            </button>
          )}

          {/* 自适应日夜主题 */}
          <div className="h3d-preset-group" title="背景光影模式（不影响房屋装修材质本色）">
            {isLightTheme ? <Sun size={13} /> : <Moon size={13} />}
            <select
              aria-label="背景主题模式"
              value={themeMode}
              onChange={(e) => setThemeMode(e.target.value as ThemeMode)}
            >
              <option value="adaptive">Adaptive（{isLightTheme ? '当前:白天' : '当前:夜间'}）</option>
              <option value="light">Light 白天模式</option>
              <option value="dark">Dark 夜间模式</option>
            </select>
          </div>

          {/* 画质档位（兼顾开发PC与墙面平板） */}
          <div className="h3d-preset-group" title="画质与性能档位">
            <select
              aria-label="渲染画质档位"
              value={qualityTier}
              onChange={(e) => setQualityTier(e.target.value as QualityTier)}
            >
              {(['high', 'balanced', 'tablet'] as QualityTier[]).map((t) => (
                <option key={t} value={t}>
                  {QUALITY_TIER_PROFILES[t].label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className={`btn-xs ${cutawayWalls ? 'btn-accent' : ''}`}
            onClick={() => setCutawayWalls((v) => !v)}
          >
            <Layers size={13} /> {cutawayWalls ? '半剖墙' : '全高墙'}
          </button>

          <button
            type="button"
            className={`btn-xs ${interiorMode ? 'btn-accent' : ''}`}
            onClick={handleEnterInteriorView}
          >
            <Video size={13} /> 室内视角
          </button>

          <button
            type="button"
            className={`btn-xs ${showPins ? 'btn-accent' : ''}`}
            onClick={() => setShowPins((v) => !v)}
          >
            <MapPin size={13} /> 浮标
          </button>

          <button
            type="button"
            className={`btn-xs ${energyOpen ? 'btn-accent' : ''}`}
            onClick={() => setEnergyOpen((v) => !v)}
          >
            <Zap size={13} /> 用电
          </button>

          <button
            type="button"
            className={`btn-xs ${perfOpen ? 'btn-accent' : ''}`}
            onClick={() => setPerfOpen((v) => !v)}
          >
            <Activity size={13} /> 性能
          </button>

          <button
            type="button"
            className="btn-xs"
            disabled={lightShowBusy}
            onClick={() => void handleSequentialLightShow()}
          >
            <Sparkles size={13} /> {lightShowBusy ? '点亮中' : '逐间点亮'}
          </button>

          <button
            type="button"
            className={`btn-xs ${managerOpen ? 'btn-accent' : ''}`}
            onClick={() => setManagerOpen((v) => !v)}
          >
            <SlidersHorizontal size={13} /> 户型与同步
          </button>

          {isDirty && isAdmin && (
            <button
              type="button"
              className="btn-xs btn-accent"
              disabled={savingPlan}
              onClick={() => void handleSaveDraftFloorPlan()}
            >
              <Save size={13} /> {savingPlan ? '同步中...' : '保存同步'}
            </button>
          )}

          <button type="button" className="btn-xs" title="刷新数据" onClick={() => void loadData(true)}>
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {error && <div className="error-banner" style={{ margin: '6px 14px 0' }}>{error}</div>}
      {notice && (
        <div className="notice-banner" style={{ margin: '6px 14px 0', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={14} />
            <span>{notice}</span>
          </div>
          <button type="button" className="icon-btn" aria-label="关闭提示" onClick={() => setNotice(null)}>
            <X size={13} />
          </button>
        </div>
      )}

      {smartHomePending.length > 0 && (
        <div className="sh-approval-strip" style={{ margin: '6px 14px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <ShieldAlert size={15} color="#f59e0b" />
            <span>敏感设备待审批：{smartHomePending[0].description}</span>
            <button
              type="button"
              className="btn-xs btn-accent"
              onClick={() => void handleResolvePending(smartHomePending[0].id, true)}
            >
              批准
            </button>
            <button
              type="button"
              className="btn-xs"
              onClick={() => void handleResolvePending(smartHomePending[0].id, false)}
            >
              拒绝
            </button>
          </div>
        </div>
      )}

      {/* 主体 3D 舞台：房屋模型绝对主角 */}
      <div className="h3d-stage">
        <aside className="h3d-left-dock">
          <div className="h3d-dock-card">
            <div className="h3d-dock-title">空间聚焦（{navRooms.length} 区域）</div>
            <div className="h3d-room-list">
              <button
                type="button"
                className={activeRoomCode === 'ALL' ? 'active' : ''}
                onClick={() => handleReturnWholeHome(false)}
              >
                全屋视角
              </button>
              {navRooms.map((rm) => (
                <button
                  key={rm.roomId}
                  type="button"
                  className={activeRoomCode === rm.roomCode ? 'active' : ''}
                  onClick={() => {
                    setActiveRoomCode(rm.roomCode)
                    setInteriorMode(false)
                    setCutawayWalls(true)
                    engineRef.current?.focusRoom(rm.roomCode)
                  }}
                >
                  <span>{rm.name}</span>
                  <span className="muted-xs" style={{ float: 'right' }}>{rm.areaSqm}㎡</span>
                </button>
              ))}
            </div>
          </div>

          <div className="h3d-dock-card">
            <div className="h3d-dock-title">场景联动</div>
            <div className="h3d-scene-pills">
              {[
                ['home_arrive', '回家模式'],
                ['esports_mode', '电竞房模式'],
                ['cinema_mode', '观影模式'],
                ['sleep_mode', '睡眠模式'],
                ['all_off', '全屋关闭'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="btn-xs"
                  disabled={busyKey === key}
                  onClick={() => void handleQuickScene(key)}
                >
                  {key === 'esports_mode' ? <Gamepad2 size={12} /> : <Home size={12} />} {label}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* 写实照片级渲染 / Three.js WebGL 自由旋转舞台 */}
        <div className="h3d-canvas-wrap">
          {viewMode === 'photoreal' ? (
            <div style={{ position: 'relative', flex: 1, minHeight: 360, display: 'flex' }}>
              <PhotorealHouseStage
                theme={resolvedTheme}
                devices={overview?.devices ?? []}
                selectedRoom={activeRoomCode}
                showCards={showPins}
                onSelectRoom={(roomCode) => {
                  setActiveRoomCode(roomCode)
                  const roomDevs = (overview?.devices ?? []).filter((d) => d.roomCode === roomCode)
                  if (roomDevs.length > 0) setSelectedDeviceKey(roomDevs[0].deviceKey)
                }}
                onQuickToggleLight={(lightDev) => {
                  void handleControlDevice(lightDev.deviceKey, { power: !Boolean(lightDev.state?.power) })
                }}
                onSelectDevice={(devKey) => setSelectedDeviceKey(devKey)}
              />

              {/* 悬浮半透明设备控制卡（不遮挡画面中央房屋主体） */}
              {selectedDevice && (
                <aside className="h3d-floating-device-card">
                  <div className="card-row" style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <strong>设备控制</strong>
                      <button
                        type="button"
                        className="icon-btn"
                        title="上一个设备"
                        onClick={() => handleCycleSelectedDevice(-1)}
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="下一个设备"
                        onClick={() => handleCycleSelectedDevice(1)}
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="关闭设备面板"
                      onClick={() => setSelectedDeviceKey(null)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <DeviceControlPanel
                    device={selectedDevice}
                    busy={busyKey === selectedDevice.deviceKey}
                    onControl={handleControlDevice}
                  />
                </aside>
              )}
            </div>
          ) : webglError ? (
            <div className="h3d-fallback">
              <h3>WebGL 3D 上下文暂不可用</h3>
              <p>{webglError}</p>
              <p className="muted-xs">您仍可通过下方设备快捷栏或“智能家居”控制台控制全部设备。</p>
            </div>
          ) : (
            <div style={{ position: 'relative', flex: 1, minHeight: 360 }}>
              <div ref={canvasHostRef} className="h3d-canvas-host" style={{ height: '100%' }} />

              {/* 左上角轻量视角控制簇（不遮挡房屋） */}
              <div className="h3d-cam-pillbar">
                <button type="button" className="btn-xs" onClick={() => handleReturnWholeHome(false)}>
                  <Compass size={12} /> 默认等轴测
                </button>
                <button type="button" className="btn-xs" onClick={() => handleReturnWholeHome(true)}>
                  <Eye size={12} /> 俯视
                </button>
                <button type="button" className="btn-xs" title="逆时针旋转90°" onClick={() => engineRef.current?.rotateByStep(-90)}>
                  <RotateCcw size={12} />
                </button>
                <button type="button" className="btn-xs" title="顺时针旋转90°" onClick={() => engineRef.current?.rotateByStep(90)}>
                  <RotateCw size={12} />
                </button>
                {activeRoomCode !== 'ALL' && (
                  <button type="button" className="btn-xs btn-accent" onClick={() => handleReturnWholeHome(false)}>
                    退出聚焦
                  </button>
                )}
              </div>

              {/* 实时性能遥测浮卡 */}
              {perfOpen && perfSnapshot && (
                <div className="h3d-perf-badge">
                  <div>
                    <strong>FPS: {perfSnapshot.avgFps}</strong>（1% Low {perfSnapshot.p5Fps}）·{' '}
                    {perfSnapshot.isSleeping ? '静止休眠中' : perfSnapshot.isInteracting ? '拖拽保帧态' : '高清渲染'}
                  </div>
                  <div className="muted-xs">
                    DrawCalls: {perfSnapshot.drawCalls} · Triangles: {perfSnapshot.triangles} · Geo: {perfSnapshot.geometries} · Tex: {perfSnapshot.textures}
                    {perfSnapshot.usedJsHeapMb !== null ? ` · Heap: ${perfSnapshot.usedJsHeapMb}MB` : ''}
                  </div>
                </div>
              )}

              {/* 3D 悬浮设备状态标签 */}
              {visiblePins.length > 0 && (
                <div className="h3d-pins-layer" aria-label="3D设备悬浮状态标签">
                  {visiblePins.map((pin) => {
                    const dev = deviceMap.get(pin.deviceKey)
                    if (!dev) return null
                    const { label, active, isMotion } = formatPinBadge(dev)
                    const shortName = isMotion
                      ? '客厅'
                      : dev.name.replace(/（接口预留）/, '').slice(0, 6)
                    return (
                      <button
                        key={pin.deviceKey}
                        type="button"
                        className={`h3d-pin ${active ? 'active' : ''} ${isMotion ? 'h3d-pin-motion' : ''} ${selectedDeviceKey === pin.deviceKey ? 'selected' : ''}`}
                        style={{ left: `${pin.x}px`, top: `${pin.y}px` }}
                        onClick={() => setSelectedDeviceKey(pin.deviceKey)}
                        title={`${dev.name}（点击控制）`}
                      >
                        {isMotion ? <UserCheck size={12} color="#10b981" /> : <span className="h3d-pin-dot" />}
                        <span>{shortName}</span>
                        <strong>{label}</strong>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* 悬浮半透明设备控制卡（不遮挡画面中央房屋主体） */}
              {selectedDevice && (
                <aside className="h3d-floating-device-card">
                  <div className="card-row" style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <strong>设备控制</strong>
                      <button
                        type="button"
                        className="icon-btn"
                        title="上一个设备"
                        onClick={() => handleCycleSelectedDevice(-1)}
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="下一个设备"
                        onClick={() => handleCycleSelectedDevice(1)}
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="关闭设备面板"
                      onClick={() => setSelectedDeviceKey(null)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <DeviceControlPanel
                    device={selectedDevice}
                    busy={busyKey === selectedDevice.deviceKey}
                    onControl={handleControlDevice}
                  />
                </aside>
              )}

              {/* 全屋用电毛玻璃看板 */}
              {energyOpen && overview && (
                <div className="h3d-energy-overlay">
                  <div className="card-row" style={{ marginBottom: 10 }}>
                    <strong>全屋用电分析（虚拟 / HA 实时估算）</strong>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="关闭用电看板"
                      onClick={() => setEnergyOpen(false)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <EnergyDonutCard
                    devices={overview.devices}
                    totalPowerWatts={overview.energy.totalPowerWatts}
                    estimatedDailyKwh={overview.energy.estimatedDailyKwh}
                    estimatedMonthlyCostRmb={overview.energy.estimatedMonthlyCostRmb}
                  />
                </div>
              )}
            </div>
          )}

          <div className="h3d-bottom-strip">
            <span className="muted-xs" style={{ flexShrink: 0 }}>
              左键旋转 · 右键平移 · 滚轮缩放 · 点击浮标或标签控设备：
            </span>
            <div className="h3d-device-chips">
              {roomDevices.map((d) => {
                const on = Boolean(d.state?.power) || (d.deviceType === 'DOOR_LOCK' && Boolean(d.state?.locked))
                return (
                  <button
                    key={d.deviceKey}
                    type="button"
                    className={`h3d-chip ${selectedDeviceKey === d.deviceKey ? 'selected' : ''} ${on ? 'on' : ''}`}
                    onClick={() => {
                      setSelectedDeviceKey(d.deviceKey)
                      engineRef.current?.focusRoom(d.roomCode)
                    }}
                  >
                    {d.name}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 轻量「户型管理与同步」抽屉（无 iframe，统一数据源 + 增量同步 + 版本历史恢复） */}
      {managerOpen && houseModel && (
        <div className="modal-backdrop" onClick={() => setManagerOpen(false)}>
          <div className="modal-card h3d-manager-modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-row" style={{ marginBottom: 10 }}>
              <div>
                <strong style={{ fontSize: 16 }}>户型管理与同步（{houseModel.house.name}）</strong>
                <div className="muted-xs">
                  {houseModel.rooms.length} 间房 · {houseModel.walls.length} 段墙 · {houseModel.furniture.length} 件家具 ·{' '}
                  {houseModel.deviceBindings.length} 绑定设备
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setManagerOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="tab-switch" style={{ gridTemplateColumns: 'repeat(5, 1fr)', marginBottom: 12 }}>
              {[
                ['rooms', '房间材质'],
                ['furniture', '家具位置'],
                ['bindings', '设备锚点'],
                ['versions', '版本历史'],
                ['import', '导入导出'],
              ].map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  className={managerTab === id ? 'active' : ''}
                  onClick={() => setManagerTab(id as typeof managerTab)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {managerTab === 'rooms' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label className="field">
                  <span>选择房间</span>
                  <select value={editingRoom?.roomId ?? ''} onChange={(e) => setEditRoomId(e.target.value)}>
                    {houseModel.rooms.map((r) => (
                      <option key={r.roomId} value={r.roomId}>
                        {r.name} ({r.areaSqm}㎡)
                      </option>
                    ))}
                  </select>
                </label>
                {editingRoom && (
                  <>
                    <label className="field">
                      <span>房间名称</span>
                      <input
                        disabled={!isAdmin}
                        value={editingRoom.name}
                        onChange={(e) =>
                          applyDraftChange(
                            (prev) => ({
                              ...prev,
                              rooms: prev.rooms.map((r) =>
                                r.roomId === editingRoom.roomId ? { ...r, name: e.target.value } : r,
                              ),
                            }),
                            `重命名房间 ${editingRoom.name}`,
                          )
                        }
                      />
                    </label>
                    <label className="field">
                      <span>地板装修材质（保存后自动同步 Home 3D）</span>
                      <select
                        disabled={!isAdmin}
                        value={editingRoom.floorMaterial}
                        onChange={(e) =>
                          applyDraftChange(
                            (prev) => ({
                              ...prev,
                              rooms: prev.rooms.map((r) =>
                                r.roomId === editingRoom.roomId ? { ...r, floorMaterial: e.target.value } : r,
                              ),
                            }),
                            `更换 ${editingRoom.name} 地板材质为 ${e.target.value}`,
                          )
                        }
                      >
                        {FLOOR_MATERIAL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
              </div>
            )}

            {managerTab === 'furniture' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label className="field">
                  <span>选择家具（共 {houseModel.furniture.length} 件）</span>
                  <select value={editingFurn?.furnitureId ?? ''} onChange={(e) => setEditFurnId(e.target.value)}>
                    {houseModel.furniture.map((f) => (
                      <option key={f.furnitureId} value={f.furnitureId}>
                        {f.modelKey} · ({f.position.x.toFixed(2)}m, {f.position.z.toFixed(2)}m)
                      </option>
                    ))}
                  </select>
                </label>
                {editingFurn && isAdmin && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn-xs"
                        onClick={() =>
                          applyDraftChange(
                            (prev) => ({
                              ...prev,
                              furniture: prev.furniture.map((f) =>
                                f.furnitureId === editingFurn.furnitureId
                                  ? { ...f, position: { ...f.position, x: +(f.position.x - 0.35).toFixed(2) } }
                                  : f,
                              ),
                            }),
                            `移动家具 ${editingFurn.modelKey}`,
                          )
                        }
                      >
                        X -0.35m
                      </button>
                      <button
                        type="button"
                        className="btn-xs"
                        onClick={() =>
                          applyDraftChange(
                            (prev) => ({
                              ...prev,
                              furniture: prev.furniture.map((f) =>
                                f.furnitureId === editingFurn.furnitureId
                                  ? { ...f, position: { ...f.position, x: +(f.position.x + 0.35).toFixed(2) } }
                                  : f,
                              ),
                            }),
                            `移动家具 ${editingFurn.modelKey}`,
                          )
                        }
                      >
                        X +0.35m
                      </button>
                      <button
                        type="button"
                        className="btn-xs"
                        onClick={() =>
                          applyDraftChange(
                            (prev) => ({
                              ...prev,
                              furniture: prev.furniture.map((f) =>
                                f.furnitureId === editingFurn.furnitureId
                                  ? { ...f, position: { ...f.position, z: +(f.position.z - 0.35).toFixed(2) } }
                                  : f,
                              ),
                            }),
                            `移动家具 ${editingFurn.modelKey}`,
                          )
                        }
                      >
                        Z -0.35m
                      </button>
                      <button
                        type="button"
                        className="btn-xs"
                        onClick={() =>
                          applyDraftChange(
                            (prev) => ({
                              ...prev,
                              furniture: prev.furniture.map((f) =>
                                f.furnitureId === editingFurn.furnitureId
                                  ? { ...f, position: { ...f.position, z: +(f.position.z + 0.35).toFixed(2) } }
                                  : f,
                              ),
                            }),
                            `移动家具 ${editingFurn.modelKey}`,
                          )
                        }
                      >
                        Z +0.35m
                      </button>
                      <button
                        type="button"
                        className="btn-xs"
                        onClick={() =>
                          applyDraftChange(
                            (prev) => ({
                              ...prev,
                              furniture: prev.furniture.map((f) =>
                                f.furnitureId === editingFurn.furnitureId
                                  ? { ...f, rotationY: f.rotationY + Math.PI / 2 }
                                  : f,
                              ),
                            }),
                            `旋转家具 ${editingFurn.modelKey}`,
                          )
                        }
                      >
                        旋转 +90°
                      </button>
                      <button
                        type="button"
                        className="btn-xs"
                        style={{ color: '#f87171' }}
                        onClick={() =>
                          applyDraftChange(
                            (prev) => ({
                              ...prev,
                              furniture: prev.furniture.filter((f) => f.furnitureId !== editingFurn.furnitureId),
                            }),
                            `删除家具 ${editingFurn.modelKey}`,
                          )
                        }
                      >
                        <Trash2 size={12} /> 删除家具
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {managerTab === 'bindings' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label className="field">
                  <span>选择真实/虚拟智能设备</span>
                  <select value={editingBinding?.deviceKey ?? ''} onChange={(e) => setBindDeviceKey(e.target.value)}>
                    {houseModel.deviceBindings.map((b) => {
                      const d = deviceMap.get(b.deviceKey)
                      return (
                        <option key={b.deviceKey} value={b.deviceKey}>
                          {d?.name ?? b.deviceKey} ({b.roomCode})
                        </option>
                      )
                    })}
                  </select>
                </label>
                {editingBinding && isAdmin && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                    <label className="field">
                      <span>X (m)</span>
                      <input
                        type="number"
                        step="0.1"
                        value={editingBinding.position.x}
                        onChange={(e) => {
                          const x = Number(e.target.value)
                          applyDraftChange(
                            (prev) => ({
                              ...prev,
                              deviceBindings: prev.deviceBindings.map((b) =>
                                b.deviceKey === editingBinding.deviceKey ? { ...b, position: { ...b.position, x } } : b,
                              ),
                            }),
                            `调整设备 ${editingBinding.deviceKey} 坐标`,
                          )
                        }}
                      />
                    </label>
                    <label className="field">
                      <span>Y (m)</span>
                      <input
                        type="number"
                        step="0.1"
                        value={editingBinding.position.y}
                        onChange={(e) => {
                          const y = Number(e.target.value)
                          applyDraftChange(
                            (prev) => ({
                              ...prev,
                              deviceBindings: prev.deviceBindings.map((b) =>
                                b.deviceKey === editingBinding.deviceKey ? { ...b, position: { ...b.position, y } } : b,
                              ),
                            }),
                            `调整设备 ${editingBinding.deviceKey} 高度`,
                          )
                        }}
                      />
                    </label>
                    <label className="field">
                      <span>Z (m)</span>
                      <input
                        type="number"
                        step="0.1"
                        value={editingBinding.position.z}
                        onChange={(e) => {
                          const z = Number(e.target.value)
                          applyDraftChange(
                            (prev) => ({
                              ...prev,
                              deviceBindings: prev.deviceBindings.map((b) =>
                                b.deviceKey === editingBinding.deviceKey ? { ...b, position: { ...b.position, z } } : b,
                              ),
                            }),
                            `调整设备 ${editingBinding.deviceKey} 坐标`,
                          )
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>
            )}

            {managerTab === 'versions' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="muted-xs">当前户型历史版本（点击恢复将生成新版本并自动同步 Home 3D）：</div>
                <div style={{ maxHeight: 190, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {versions.map((v) => (
                    <div key={v.versionNo} className="card-row sh-log-row">
                      <div>
                        <strong>v{v.versionNo}</strong> · {v.changeSummary || v.name}
                        <div className="muted-xs">{new Date(v.createdAt).toLocaleString()}</div>
                      </div>
                      {isAdmin && v.versionNo !== activePlan?.versionNo && (
                        <button
                          type="button"
                          className="btn-xs"
                          disabled={savingPlan}
                          onClick={() => void handleRestoreVersion(v.versionNo)}
                        >
                          <History size={12} /> 恢复此版本
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="muted-xs" style={{ marginTop: 6 }}>全部已保存户型方案：</div>
                <div style={{ maxHeight: 130, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {floorPlans.map((fp) => (
                    <div key={fp.id} className="card-row sh-log-row">
                      <span>
                        {fp.name} (v{fp.versionNo})
                        {fp.isSample && <span className="badge badge-warn" style={{ marginLeft: 6 }}>示例</span>}
                      </span>
                      {fp.isActive ? (
                        <span className="badge badge-success">当前激活</span>
                      ) : (
                        isAdmin && (
                          <button
                            type="button"
                            className="btn-xs"
                            onClick={() => void handleActivateExistingPlan(fp.id)}
                          >
                            激活切换
                          </button>
                        )
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {managerTab === 'import' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <p className="muted-xs" style={{ margin: 0 }}>
                  支持直接导入 house-plan-designer 的 <code>spec.json</code>、设计器导出的 <code>.json</code> 方案文件，或 JARVIS 统一户型 <code>.v2.json</code>。
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {isAdmin && (
                    <button
                      type="button"
                      className="btn-xs btn-accent"
                      disabled={savingPlan}
                      onClick={() => void handleLoadReal4BrPreset()}
                    >
                      <Home size={13} /> 一键载入真实四室两厅两卫户型
                    </button>
                  )}
                  <button type="button" className="btn-xs" onClick={handleExportUnifiedJson}>
                    <Download size={13} /> 导出统一户型 JSON
                  </button>
                  <button type="button" className="btn-xs" onClick={() => setShowOverlay((v) => !v)}>
                    <MapIcon size={13} /> {showOverlay ? '隐藏底图叠加' : '开启底图叠加'}
                  </button>
                </div>
                {isAdmin && (
                  <label className="field">
                    <span>导入本地户型 JSON（spec.json / 设计器导出 .json）</span>
                    <input
                      type="file"
                      accept=".json"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) void handleImportJsonFile(file)
                      }}
                    />
                  </label>
                )}
              </div>
            )}

            {isAdmin && (
              <div style={{ marginTop: 14, display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                <input
                  style={{ flex: 1, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)' }}
                  value={changeSummary}
                  onChange={(e) => setChangeSummary(e.target.value)}
                  placeholder="本次修改备注（可选，例如：客厅更换橡木地板）"
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn-secondary" onClick={() => setManagerOpen(false)}>
                    关闭
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ width: 'auto', padding: '8px 14px' }}
                    disabled={savingPlan}
                    onClick={() => void handleSaveDraftFloorPlan()}
                  >
                    <Upload size={14} /> {savingPlan ? '保存中...' : '保存并同步到 Home 3D'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
