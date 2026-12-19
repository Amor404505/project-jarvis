import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  Bell,
  Box,
  Camera,
  Film,
  Home,
  LayoutDashboard,
  Lightbulb,
  Lock,
  Mic,
  Minus,
  Moon,
  Plus,
  Power,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Sun,
  Thermometer,
  Unlock,
  UtensilsCrossed,
  BedDouble,
  Sofa,
  Monitor,
  Bath,
  DoorOpen,
  Zap,
  Eye,
  EyeOff,
} from 'lucide-react'
import { api, subscribeSmartHomeEvents } from '../api'
import { PhotorealHouseStage } from '../components/PhotorealHouseStage'
import { ToastStack, type ToastItem } from '../components/ToastStack'
import floorplanRaw from '../data/floorplan.json'
import {
  CONTROL_FILTER_TO_DIORAMA,
  buildDioramaMapsFromBackend,
  findBackendDeviceForDioramaDevice,
  findBackendDeviceForLight,
} from '../diorama/deviceSync'
import { DioramaScene } from '../diorama/DioramaScene'
import '../diorama/diorama.css'
import type { FloorplanData, Model3DSettings } from '../diorama/types'
import { applyOptimisticDeviceCommand, mergeDeviceIntoOverview } from '../utils/smartHomeState'
import type {
  CameraDeviceView,
  EnergyOverviewView,
  FamilyNotificationView,
  PendingAction,
  SmartHomeDeviceView,
  SmartHomeOverviewView,
  SmartHomeSceneView,
} from '../types'

interface ControlPanelPageProps {
  userRole: string
  pendingActions: PendingAction[]
  onPendingActionsChanged: () => Promise<void>
  onOpenVoiceChat: () => void
}

type NavFilter =
  | 'ALL'
  | 'LIGHTS'
  | 'SECURITY'
  | 'living_room'
  | 'dining_room'
  | 'kitchen'
  | 'master_bedroom'
  | 'esports_study'
  | 'other_bedrooms'
  | 'bathrooms'
  | 'entry_terrace'

function isDeviceOn(d: SmartHomeDeviceView): boolean {
  return Boolean(d.state?.power ?? d.state?.on)
}

export function ControlPanelPage({
  userRole,
  pendingActions,
  onPendingActionsChanged,
  onOpenVoiceChat,
}: ControlPanelPageProps) {
  const isChild = userRole.toUpperCase() === 'CHILD'
  const [overview, setOverview] = useState<SmartHomeOverviewView | null>(null)
  const [energy, setEnergy] = useState<EnergyOverviewView | null>(null)
  const [energySimulated, setEnergySimulated] = useState<boolean>(true)
  const [cameras, setCameras] = useState<CameraDeviceView[]>([])
  const [notifications, setNotifications] = useState<FamilyNotificationView[]>([])

  const [navFilter, setNavFilter] = useState<NavFilter>('ALL')
  const [focusedRoom, setFocusedRoom] = useState<string>('living_room')
  const [stageMode, setStageMode] = useState<'photoreal' | '3d'>('3d')
  const [stageTheme, setStageTheme] = useState<'dark' | 'light'>('light')
  const [showFloatingCards, setShowFloatingCards] = useState<boolean>(true)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [notifOpen, setNotifOpen] = useState<boolean>(false)
  const [touchLocked, setTouchLocked] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [clockText, setClockText] = useState<string>('')

  const cpOrbitLockRef = useRef(false)
  const overviewRef = useRef<SmartHomeOverviewView | null>(null)
  const sliderTimersRef = useRef<Record<string, number>>({})
  const [cpSelectedDeviceId, setCpSelectedDeviceId] = useState<string | null>(null)
  const [cpLocalGeneric, setCpLocalGeneric] = useState<Record<string, { on: boolean; locked?: boolean }>>({})
  const [cpCameraAction] = useState<{ type: 'reset' | 'zoomIn' | 'zoomOut'; seq: number }>({ type: 'reset', seq: 0 })
  const cpFloorplan = floorplanRaw as unknown as FloorplanData
  overviewRef.current = overview

  useEffect(() => {
    const timers = sliderTimersRef.current
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t))
    }
  }, [])
  const cpDioramaSettings = useMemo<Model3DSettings>(
    () => ({
      cutawayEnabled: true,
      lightsMasterOn: true,
      wallHeight: cpFloorplan.meta.wallHeight || 2.3,
      wallOpacity: 0,
      showLabels: showFloatingCards,
      showGrid: true,
      viewMode: 'iso',
      weather: 'sunny',
    }),
    [cpFloorplan.meta.wallHeight, showFloatingCards],
  )

  useEffect(() => {
    const updateClock = () => {
      const now = new Date()
      const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
      const m = now.getMonth() + 1
      const d = now.getDate()
      const w = weekdays[now.getDay()]
      const hh = String(now.getHours()).padStart(2, '0')
      const mm = String(now.getMinutes()).padStart(2, '0')
      setClockText(`${m}月${d}日 ${w}  |  ${hh}:${mm}`)
    }
    updateClock()
    const timer = window.setInterval(updateClock, 30000)
    return () => window.clearInterval(timer)
  }, [])

  const pushToast = useCallback((text: string, kind: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000)
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id))
    }, 2600)
  }, [])

  const loadAll = useCallback(async () => {
    try {
      const [ov, en, enHist, cams, notifs] = await Promise.all([
        api.smartHomeOverview(),
        api.smartHomeEnergy(),
        api.smartHomeEnergyHistory().catch(() => ({ isSimulated: true })),
        api.smartHomeCameras(),
        api.familyNotifications().catch(() => [] as FamilyNotificationView[]),
      ])
      setOverview(ov)
      setEnergy(en)
      setEnergySimulated(Boolean((enHist as { isSimulated?: boolean }).isSimulated ?? true))
      setCameras(cams)
      setNotifications(notifs)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '中控屏状态加载失败')
    }
  }, [])

  useEffect(() => {
    void loadAll()
    const unsub = subscribeSmartHomeEvents(
      (evt, payload) => {
        if (evt === 'device_updated' && payload && typeof payload === 'object' && 'deviceKey' in payload) {
          setOverview((prev) => mergeDeviceIntoOverview(prev, payload as SmartHomeDeviceView))
        } else if (
          evt === 'scene_activated' ||
          evt === 'scene_updated' ||
          evt === 'ha_synced' ||
          evt === 'floor_plan_activated'
        ) {
          void loadAll()
        }
      },
      () => {}
    )
    return unsub
  }, [loadAll])

  const devices: SmartHomeDeviceView[] = overview?.devices ?? []
  const scenes: SmartHomeSceneView[] = overview?.scenes ?? []

  const {
    lightingMap: cpLightingMap,
    acMap: cpAcMap,
    curtainMap: cpCurtainMap,
    genericMap: cpGenericMap,
  } = useMemo(
    () => buildDioramaMapsFromBackend(cpFloorplan, devices, { genericMap: cpLocalGeneric }),
    [cpFloorplan, devices, cpLocalGeneric],
  )
  const roomNameMap = useMemo(() => {
    const map: Record<string, string> = {}
    for (const r of overview?.rooms ?? []) {
      map[r.code] = r.name
    }
    return map
  }, [overview])

  const onlineCount = devices.filter((d) => d.online).length
  const activeCount = devices.filter((d) => d.online && isDeviceOn(d)).length
  const lightDevices = useMemo(() => devices.filter((d) => d.deviceType === 'LIGHT'), [devices])
  const securityDevices = useMemo(
    () =>
      devices.filter((d) =>
        ['DOOR_LOCK', 'POWER_METER', 'CAMERA', 'SENSOR'].includes(d.deviceType)
      ),
    [devices]
  )

  const envSensor = useMemo(
    () => devices.find((d) => d.deviceType === 'SENSOR') ?? null,
    [devices]
  )
  const indoorTemp = envSensor?.state?.temperature != null ? Number(envSensor.state.temperature) : 24.8
  const indoorHumidity = envSensor?.state?.humidity != null ? Number(envSensor.state.humidity) : 49

  const sendCommand = useCallback(
    async (device: SmartHomeDeviceView, command: Record<string, unknown>, label?: string) => {
      if (touchLocked || isChild) return
      const snapshot = overviewRef.current
      setOverview((prev) => applyOptimisticDeviceCommand(prev, device.deviceKey, command))
      setError(null)
      try {
        const res = await api.controlSmartHomeDevice(device.deviceKey, command, 'CONTROL_PANEL')
        if (res.device) {
          setOverview((prev) => mergeDeviceIntoOverview(prev, res.device))
        }
        if (res.requiresApproval || res.pendingActionId) {
          await onPendingActionsChanged()
        }
        pushToast(
          res.message || label || `${device.name} 已更新`,
          res.requiresApproval ? 'info' : 'success'
        )
      } catch (e) {
        if (snapshot) setOverview(snapshot)
        const msg = e instanceof Error ? e.message : '设备控制失败'
        setError(msg)
        pushToast(msg, 'error')
      }
    },
    [touchLocked, isChild, onPendingActionsChanged, pushToast]
  )

  const sendCommandDebounced = useCallback(
    (device: SmartHomeDeviceView, command: Record<string, unknown>, delayMs = 160) => {
      if (touchLocked || isChild) return
      setOverview((prev) => applyOptimisticDeviceCommand(prev, device.deviceKey, command))
      const prevTimer = sliderTimersRef.current[device.deviceKey]
      if (prevTimer) window.clearTimeout(prevTimer)
      sliderTimersRef.current[device.deviceKey] = window.setTimeout(() => {
        delete sliderTimersRef.current[device.deviceKey]
        void sendCommand(device, command)
      }, delayMs)
    },
    [touchLocked, isChild, sendCommand]
  )

  const toggleDevice = useCallback(
    (device: SmartHomeDeviceView) => {
      if (device.deviceType === 'DOOR_LOCK') {
        void sendCommand(device, { locked: !Boolean(device.state?.locked) })
        return
      }
      if (device.deviceType === 'POWER_METER') {
        void sendCommand(device, { breakerClosed: !Boolean(device.state?.breakerClosed) })
        return
      }
      void sendCommand(device, { power: !isDeviceOn(device) })
    },
    [sendCommand]
  )

  const triggerScene = useCallback(
    async (scene: SmartHomeSceneView) => {
      if (touchLocked || isChild) return
      setBusyKey(scene.sceneKey)
      try {
        const res = await api.activateSmartHomeScene(scene.sceneKey, 'CONTROL_PANEL')
        if (res.pendingApprovalCount > 0) {
          await onPendingActionsChanged()
        }
        if (Array.isArray(res.updatedDevices)) {
          setOverview((prev) => {
            let next = prev
            for (const d of res.updatedDevices) {
              next = mergeDeviceIntoOverview(next, d)
            }
            return next
          })
        }
        pushToast(res.notices?.[0] || `已执行场景：${res.sceneName || scene.name}`, 'success')
      } catch (e) {
        const msg = e instanceof Error ? e.message : '场景执行失败'
        setError(msg)
        pushToast(msg, 'error')
      } finally {
        setBusyKey(null)
      }
    },
    [touchLocked, isChild, onPendingActionsChanged, pushToast]
  )

  // 左侧导航与计数
  const sidebarItems = useMemo(() => {
    const countRooms = (codes: string[]) => devices.filter((d) => codes.includes(d.roomCode)).length
    return [
      { key: 'living_room' as NavFilter, label: '客厅', roomCode: 'living_room', count: countRooms(['living_room']), icon: Sofa },
      { key: 'dining_room' as NavFilter, label: '餐厅', roomCode: 'dining_room', count: countRooms(['dining_room']), icon: UtensilsCrossed },
      { key: 'kitchen' as NavFilter, label: '厨房', roomCode: 'kitchen', count: countRooms(['kitchen']), icon: UtensilsCrossed },
      { key: 'master_bedroom' as NavFilter, label: '南主卧', roomCode: 'master_bedroom', count: countRooms(['master_bedroom']), icon: BedDouble },
      { key: 'esports_study' as NavFilter, label: '电竞书房', roomCode: 'esports_study', count: countRooms(['esports_study']), icon: Monitor },
      {
        key: 'other_bedrooms' as NavFilter,
        label: '北/南次卧',
        roomCode: 'north_mid_bedroom',
        count: countRooms(['north_mid_bedroom', 'south_bedroom']),
        icon: BedDouble,
      },
      {
        key: 'bathrooms' as NavFilter,
        label: '公卫 / 主卫',
        roomCode: 'guest_bathroom',
        count: countRooms(['guest_bathroom', 'master_bathroom']),
        icon: Bath,
      },
      {
        key: 'entry_terrace' as NavFilter,
        label: '玄关 / 露台',
        roomCode: 'entryway',
        count: countRooms(['entryway', 'terrace']),
        icon: DoorOpen,
      },
      { key: 'LIGHTS' as NavFilter, label: '全屋灯光', roomCode: 'living_room', count: lightDevices.length, icon: Lightbulb },
      { key: 'SECURITY' as NavFilter, label: '安防与电表', roomCode: 'entryway', count: securityDevices.length, icon: Shield },
    ]
  }, [devices, lightDevices.length, securityDevices.length])

  // 右侧“房间精控”展示的设备列表
  const controlDevices = useMemo(() => {
    if (navFilter === 'LIGHTS') return lightDevices
    if (navFilter === 'SECURITY') return securityDevices
    if (navFilter === 'other_bedrooms') {
      return devices.filter((d) => ['north_mid_bedroom', 'south_bedroom'].includes(d.roomCode))
    }
    if (navFilter === 'bathrooms') {
      return devices.filter((d) => ['guest_bathroom', 'master_bathroom'].includes(d.roomCode))
    }
    if (navFilter === 'entry_terrace') {
      return devices.filter((d) => ['entryway', 'terrace'].includes(d.roomCode))
    }
    return devices.filter((d) => d.roomCode === focusedRoom)
  }, [navFilter, focusedRoom, devices, lightDevices, securityDevices])

  const controlGroupTitle = useMemo(() => {
    if (navFilter === 'LIGHTS') return '全屋灯光'
    if (navFilter === 'SECURITY') return '安防与电表'
    if (navFilter === 'other_bedrooms') return '北/南次卧'
    if (navFilter === 'bathrooms') return '公卫 / 主卫'
    if (navFilter === 'entry_terrace') return '玄关 / 露台'
    return roomNameMap[focusedRoom] || '客厅'
  }, [navFilter, focusedRoom, roomNameMap])

  const primaryAc = useMemo(
    () => controlDevices.find((d) => d.deviceType === 'AC') ?? null,
    [controlDevices]
  )
  const primaryLight = useMemo(
    () => controlDevices.find((d) => d.deviceType === 'LIGHT') ?? null,
    [controlDevices]
  )
  const otherControlDevices = useMemo(
    () =>
      controlDevices.filter(
        (d) =>
          d.deviceKey !== primaryAc?.deviceKey &&
          d.deviceKey !== primaryLight?.deviceKey
      ),
    [controlDevices, primaryAc, primaryLight]
  )

  // 底部 4 个快捷场景（匹配图 4 QUICK ACTIONS）
  const quickScenes = useMemo(() => {
    const pick = (keywords: string[], fallbackIdx: number) =>
      scenes.find((s) =>
        keywords.some(
          (kw) => s.sceneKey.toLowerCase().includes(kw) || s.name.includes(kw)
        )
      ) ?? scenes[fallbackIdx]
    const chosen: SmartHomeSceneView[] = []
    const candidates = [
      pick(['all_off', '全屋关闭', '关灯'], 6),
      pick(['away', '离家', '安防'], 1),
      pick(['movie', '观影'], 5),
      pick(['sleep', '睡眠', '晚安'], 2),
    ]
    for (const sc of candidates) {
      if (sc && !chosen.some((c) => c.sceneKey === sc.sceneKey)) chosen.push(sc)
    }
    for (const sc of scenes) {
      if (chosen.length >= 4) break
      if (!chosen.some((c) => c.sceneKey === sc.sceneKey)) chosen.push(sc)
    }
    return chosen.slice(0, 4)
  }, [scenes])

  // 右侧“常用场景”（匹配图 4 Active Scenes）
  const activeScenes = useMemo(() => {
    const preferred = scenes.filter((s) =>
      ['回家', '睡眠', '电竞', '起床'].some((kw) => s.name.includes(kw))
    )
    return (preferred.length >= 2 ? preferred : scenes).slice(0, 3)
  }, [scenes])

  // 搜索过滤
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    return devices
      .filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          (roomNameMap[d.roomCode] || '').toLowerCase().includes(q)
      )
      .slice(0, 8)
  }, [searchQuery, devices, roomNameMap])

  const frontLock = useMemo(
    () => devices.find((d) => d.deviceType === 'DOOR_LOCK') ?? null,
    [devices]
  )
  const mainBreaker = useMemo(
    () => devices.find((d) => d.deviceType === 'POWER_METER') ?? null,
    [devices]
  )

  const handleSelectNav = (key: NavFilter, roomCode: string) => {
    setNavFilter(key)
    setFocusedRoom(roomCode)
  }

  const handleSelectHouseRoom = (roomCode: string) => {
    setFocusedRoom(roomCode)
    if (['living_room', 'dining_room', 'kitchen', 'master_bedroom', 'esports_study'].includes(roomCode)) {
      setNavFilter(roomCode as NavFilter)
    } else if (['north_mid_bedroom', 'south_bedroom'].includes(roomCode)) {
      setNavFilter('other_bedrooms')
    } else if (['guest_bathroom', 'master_bathroom'].includes(roomCode)) {
      setNavFilter('bathrooms')
    } else if (['entryway', 'terrace'].includes(roomCode)) {
      setNavFilter('entry_terrace')
    } else {
      setNavFilter('ALL')
    }
  }

  const quickSceneIcon = (name: string) => {
    if (name.includes('关') || name.includes('节')) return <Power size={18} />
    if (name.includes('离家') || name.includes('安防')) return <Shield size={18} />
    if (name.includes('观影') || name.includes('影')) return <Film size={18} />
    return <Moon size={18} />
  }

  return (
    <div
      className={`nx-shell ${stageTheme === 'light' ? 'nx-theme-light' : 'nx-theme-dark'}`}
      data-testid="control-panel-root"
    >
      <ToastStack toasts={toasts} />

      {/* 左侧 NEXUS 导航侧栏 */}
      <aside className="nx-sidebar">
        <div className="nx-brand">
          <div className="nx-brand-mark">
            <Home size={18} />
          </div>
          <div>
            <strong>JARVIS HOME</strong>
            <small>四室两厅 · 130.1㎡</small>
          </div>
        </div>

        <div className="nx-nav-label">空间与设备 · DEVICES</div>

        <nav className="nx-nav-list">
          <button
            type="button"
            className={`nx-nav-item primary ${navFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => handleSelectNav('ALL', 'living_room')}
          >
            <LayoutDashboard size={16} />
            <span className="nx-nav-text">全屋总览</span>
            <span className="nx-pill-online">在线</span>
          </button>

          {sidebarItems.map((item) => {
            const Icon = item.icon
            const active = navFilter === item.key
            return (
              <button
                key={item.key}
                type="button"
                className={`nx-nav-item ${active ? 'active' : ''}`}
                onClick={() => handleSelectNav(item.key, item.roomCode)}
              >
                <Icon size={15} />
                <span className="nx-nav-text">{item.label}</span>
                <span className="nx-count-badge">{item.count}</span>
              </button>
            )
          })}
        </nav>

        <div className="nx-sidebar-foot">
          <button
            type="button"
            className={`nx-foot-btn ${touchLocked ? 'warn' : ''}`}
            onClick={() => setTouchLocked((v) => !v)}
          >
            {touchLocked ? <Lock size={15} /> : <Unlock size={15} />}
            <span>{touchLocked ? '触控已锁定' : '触控保护'}</span>
          </button>
          <button
            type="button"
            className="nx-foot-btn"
            onClick={() => setStageMode((m) => (m === 'photoreal' ? '3d' : 'photoreal'))}
          >
            <Box size={15} />
            <span>{stageMode === 'photoreal' ? '切换 3D 旋转' : '返回写实视图'}</span>
          </button>
        </div>
      </aside>

      {/* 右侧主区域：顶部栏 + 中央写实房屋舞台 + 右侧场景与精控 */}
      <div className="nx-main">
        <header className="nx-topbar">
          <div className="nx-search-wrap">
            <Search size={14} className="nx-search-ic" />
            <input
              type="text"
              className="nx-search-input"
              placeholder="搜索房间或设备..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchResults.length > 0 && (
              <div className="nx-search-dropdown">
                {searchResults.map((dev) => {
                  const on = isDeviceOn(dev)
                  return (
                    <button
                      key={dev.deviceKey}
                      type="button"
                      className="nx-search-row"
                      onClick={() => {
                        handleSelectHouseRoom(dev.roomCode)
                        setSearchQuery('')
                      }}
                    >
                      <span>
                        <b>{dev.name}</b>
                        <small>{roomNameMap[dev.roomCode] || dev.roomCode}</small>
                      </span>
                      <span className={`nx-mini-state ${on ? 'on' : ''}`}>
                        {dev.online ? (on ? '开启' : '待机') : '离线'}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <div className="nx-clock-group">
            <span className="nx-clock-text">{clockText}</span>
            <span className="nx-weather-pill">
              <Thermometer size={14} />
              <span>
                室内 {indoorTemp.toFixed(1)}°C · 湿度 {indoorHumidity}%
              </span>
            </span>
          </div>

          <div className="nx-top-right">
            <button type="button" className="nx-voice-btn" onClick={onOpenVoiceChat}>
              <Mic size={14} />
              <span>AI 语音</span>
            </button>

            <div className="nx-notif-anchor">
              <button
                type="button"
                className="nx-icon-btn"
                title="家庭通知与审批"
                onClick={() => setNotifOpen((v) => !v)}
              >
                <Bell size={16} />
                {notifications.length + pendingActions.length > 0 && (
                  <span className="nx-notif-dot">
                    {notifications.length + pendingActions.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="nx-notif-popover">
                  <div className="nx-popover-head">
                    <strong>家庭通知与审批</strong>
                    <button type="button" onClick={() => setNotifOpen(false)}>
                      关闭
                    </button>
                  </div>
                  {pendingActions.length > 0 && (
                    <div className="nx-popover-alert">
                      有 {pendingActions.length} 项敏感家居控制等待管理员审批
                    </div>
                  )}
                  {notifications.length === 0 ? (
                    <p className="nx-popover-empty">暂无未读家庭通知</p>
                  ) : (
                    notifications.slice(0, 5).map((n) => (
                      <div key={n.id} className="nx-popover-item">
                        <b>{n.title}</b>
                        <small>{n.content}</small>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className="nx-icon-btn"
              title="立即同步设备状态"
              onClick={() => void loadAll()}
            >
              <RefreshCw size={15} />
            </button>

            <span className="nx-role-chip">{userRole.toUpperCase()}</span>
          </div>
        </header>

        {error && <div className="nx-inline-banner err">{error}</div>}
        {isChild && (
          <div className="nx-inline-banner warn">
            当前账号为儿童角色（CHILD）：家居敏感与电源控制已自动只读锁定。
          </div>
        )}

        <div className="nx-workspace">
          {/* 中央绝对视觉主角区 */}
          <section className="nx-hero-col">
            <div className="nx-hero-header">
              <div>
                <h1>Smart Home</h1>
                <small>
                  在线 {onlineCount}/{devices.length} · 开启 {activeCount} 台 · 当前聚焦：
                  {controlGroupTitle}
                </small>
              </div>
              <div className="nx-hero-controls">
                <div className="nx-seg">
                  <button
                    type="button"
                    className={stageMode === 'photoreal' ? 'active' : ''}
                    onClick={() => setStageMode('photoreal')}
                  >
                    写实视图
                  </button>
                  <button
                    type="button"
                    className={stageMode === '3d' ? 'active' : ''}
                    onClick={() => setStageMode('3d')}
                  >
                    3D 旋转
                  </button>
                </div>

                <div className="nx-seg">
                  <button
                    type="button"
                    className={stageTheme === 'dark' ? 'active' : ''}
                    onClick={() => setStageTheme('dark')}
                    title="暗夜中控模式"
                  >
                    <Moon size={13} />
                    <span>暗夜</span>
                  </button>
                  <button
                    type="button"
                    className={stageTheme === 'light' ? 'active' : ''}
                    onClick={() => setStageTheme('light')}
                    title="白天建筑模式"
                  >
                    <Sun size={13} />
                    <span>白天</span>
                  </button>
                </div>

                {stageMode === 'photoreal' && (
                  <button
                    type="button"
                    className={`nx-chip-btn ${showFloatingCards ? 'active' : ''}`}
                    onClick={() => setShowFloatingCards((v) => !v)}
                    title="切换房间悬浮摘要卡"
                  >
                    {showFloatingCards ? <Eye size={13} /> : <EyeOff size={13} />}
                    <span>浮卡</span>
                  </button>
                )}
              </div>
            </div>

            {/* 房屋主体画布：统一使用全新浅灰白摄影棚 3D 沙盘 */}
            <div className="nx-stage-wrap">
              {stageMode === 'photoreal' ? (
                <PhotorealHouseStage
                  theme={stageTheme}
                  devices={devices}
                  selectedRoom={focusedRoom}
                  showCards={showFloatingCards}
                  onSelectRoom={handleSelectHouseRoom}
                  onQuickToggleLight={(lightDev) => toggleDevice(lightDev)}
                />
              ) : (
                <div className="nx-three-host" style={{ width: '100%', height: '100%', background: '#edf0f4', borderRadius: 16, overflow: 'hidden' }}>
                  <DioramaScene
                    floorplan={cpFloorplan}
                    settings={cpDioramaSettings}
                    focusedRoomId={navFilter === 'ALL' || navFilter === 'LIGHTS' || navFilter === 'SECURITY' ? null : (CONTROL_FILTER_TO_DIORAMA[navFilter] ?? null)}
                    activeCategory={navFilter === 'LIGHTS' ? 'lighting' : navFilter === 'SECURITY' ? 'security' : 'all'}
                    lightingMap={cpLightingMap}
                    acMap={cpAcMap}
                    curtainMap={cpCurtainMap}
                    genericMap={cpGenericMap}
                    selectedDeviceId={cpSelectedDeviceId}
                    orbitLockedRef={cpOrbitLockRef}
                    onLockOrbit={() => { cpOrbitLockRef.current = true }}
                    onSelectDevice={setCpSelectedDeviceId}
                    onToggleLight={(lightId) => {
                      const match = findBackendDeviceForLight(lightId, cpFloorplan, devices)
                      if (match) void toggleDevice(match)
                    }}
                    onBrightnessChange={(lightId, val) => {
                      const match = findBackendDeviceForLight(lightId, cpFloorplan, devices)
                      if (match) sendCommandDebounced(match, { power: val > 0, brightness: val })
                    }}
                    onToggleAc={(devId) => {
                      const match = findBackendDeviceForDioramaDevice(devId, cpFloorplan, devices)
                      if (match) void toggleDevice(match)
                    }}
                    onAcTempChange={(devId, delta) => {
                      const match = findBackendDeviceForDioramaDevice(devId, cpFloorplan, devices)
                      if (match) {
                        const nextTemp = Math.max(16, Math.min(30, Number(match.state?.targetTemp ?? 25) + delta))
                        void sendCommand(match, { power: true, targetTemp: nextTemp })
                      }
                    }}
                    onCurtainChange={(devId, pos) => {
                      const match = findBackendDeviceForDioramaDevice(devId, cpFloorplan, devices)
                      if (match) sendCommandDebounced(match, { position: pos })
                    }}
                    onToggleGeneric={(devId) => {
                      const match = findBackendDeviceForDioramaDevice(devId, cpFloorplan, devices)
                      if (match) {
                        void toggleDevice(match)
                        return
                      }
                      const spec = (cpFloorplan.devices ?? []).find((d) => d.id === devId)
                      setCpLocalGeneric((prev) => {
                        const cur = prev[devId] ?? { on: Boolean(spec?.defaultOn) }
                        const nextOn = !cur.on
                        pushToast(`${spec?.name ?? '设备'}已${nextOn ? '开启' : '关闭'}`, 'success')
                        return { ...prev, [devId]: { ...cur, on: nextOn } }
                      })
                    }}
                    onOpenModal={(modal) => {
                      if (modal === 'music') {
                        pushToast('音箱开关已支持直接切换，点歌面板请在「3D 空间」中打开', 'info')
                      }
                    }}
                    cameraAction={cpCameraAction}
                  />
                </div>
              )}
            </div>

            {/* 底部双栏 Dock：QUICK ACTIONS + CURRENT USAGE */}
            <div className="nx-bottom-dock">
              <div className="nx-dock-card nx-quick-actions">
                <div className="nx-dock-label">快捷场景 · QUICK ACTIONS</div>
                <div className="nx-quick-grid">
                  {quickScenes.map((sc) => (
                    <button
                      key={sc.sceneKey}
                      type="button"
                      className="nx-quick-tile"
                      disabled={touchLocked || isChild || busyKey === sc.sceneKey || !sc.enabled}
                      onClick={() => void triggerScene(sc)}
                    >
                      <span className="nx-quick-icon">{quickSceneIcon(sc.name)}</span>
                      <span className="nx-quick-name">{sc.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="nx-dock-card nx-usage-card">
                <div className="nx-dock-label">
                  实时能耗 · CURRENT USAGE
                  {energySimulated && <span className="nx-sim-tag">模拟估算</span>}
                </div>
                <div className="nx-usage-metrics">
                  <div className="nx-usage-item">
                    <span className="nx-usage-ic amber">
                      <Zap size={18} />
                    </span>
                    <div>
                      <small>实时总功率</small>
                      <strong>{energy ? `${Math.round(energy.totalPowerWatts)} W` : '—'}</strong>
                    </div>
                  </div>
                  <div className="nx-usage-item">
                    <span className="nx-usage-ic cyan">
                      <Activity size={18} />
                    </span>
                    <div>
                      <small>今日累计</small>
                      <strong>
                        {energy?.estimatedDailyKwh != null ? `${energy.estimatedDailyKwh} kWh` : '—'}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 右侧玻璃侧栏：SCENES & INSIGHTS */}
          <aside className="nx-right-panel">
            <div className="nx-panel-caption">场景与精控 · SCENES &amp; INSIGHTS</div>

            {/* 1. Active Scenes */}
            <div className="nx-panel-section">
              <h3>常用场景</h3>
              <div className="nx-scene-stack">
                {activeScenes.map((sc, idx) => (
                  <button
                    key={sc.sceneKey}
                    type="button"
                    className={`nx-scene-pill ${idx === 0 ? 'highlight' : ''}`}
                    disabled={touchLocked || isChild || busyKey === sc.sceneKey || !sc.enabled}
                    onClick={() => void triggerScene(sc)}
                  >
                    <span className="nx-scene-ic">
                      <Sparkles size={15} />
                    </span>
                    <span className="nx-scene-meta">
                      <b>{sc.name}</b>
                      <small>{sc.description}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Room Controls */}
            <div className="nx-panel-section">
              <div className="nx-section-head">
                <h3>房间精控 · {controlGroupTitle}</h3>
                <span className="nx-sub-count">{controlDevices.length} 项</span>
              </div>

              <div className="nx-control-stack">
                {primaryAc && (
                  <div className={`nx-ctrl-card ${isDeviceOn(primaryAc) ? 'on' : ''}`}>
                    <div className="nx-ctrl-top">
                      <span className="nx-ctrl-ic cyan">
                        <Snowflake size={16} />
                      </span>
                      <div className="nx-ctrl-info">
                        <b>{primaryAc.name}</b>
                        <small>
                          {isDeviceOn(primaryAc)
                            ? `${String(primaryAc.state?.targetTemp ?? 24)}°C · ${String(primaryAc.state?.mode ?? '制冷')}`
                            : '已关闭'}
                        </small>
                      </div>
                      <button
                        type="button"
                        className={`nx-switch-btn ${isDeviceOn(primaryAc) ? 'on' : ''}`}
                        disabled={touchLocked || isChild || !primaryAc.online}
                        onClick={() => toggleDevice(primaryAc)}
                        title="开关空调"
                      >
                        <Power size={14} />
                      </button>
                    </div>
                    <div className="nx-temp-stepper">
                      <button
                        type="button"
                        disabled={touchLocked || isChild || !primaryAc.online}
                        onClick={() => {
                          const cur = Number(primaryAc.state?.targetTemp ?? 24)
                          void sendCommand(primaryAc, { power: true, targetTemp: Math.max(16, cur - 1) })
                        }}
                      >
                        <Minus size={13} />
                      </button>
                      <span>{Number(primaryAc.state?.targetTemp ?? 24)}°C</span>
                      <button
                        type="button"
                        disabled={touchLocked || isChild || !primaryAc.online}
                        onClick={() => {
                          const cur = Number(primaryAc.state?.targetTemp ?? 24)
                          void sendCommand(primaryAc, { power: true, targetTemp: Math.min(30, cur + 1) })
                        }}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>
                )}

                {primaryLight && (
                  <div className={`nx-ctrl-card ${isDeviceOn(primaryLight) ? 'on' : ''}`}>
                    <div className="nx-ctrl-top">
                      <span className="nx-ctrl-ic amber">
                        <Sun size={16} />
                      </span>
                      <div className="nx-ctrl-info">
                        <b>{primaryLight.name}</b>
                        <small>
                          {isDeviceOn(primaryLight)
                            ? `亮度 ${Number(primaryLight.state?.brightness ?? 80)}%`
                            : '已关闭'}
                        </small>
                      </div>
                      <button
                        type="button"
                        className={`nx-switch-btn ${isDeviceOn(primaryLight) ? 'on' : ''}`}
                        disabled={touchLocked || isChild || !primaryLight.online}
                        onClick={() => toggleDevice(primaryLight)}
                        title="开关灯光"
                      >
                        <Power size={14} />
                      </button>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      step={5}
                      className="nx-bright-slider"
                      style={{ touchAction: 'none' }}
                      disabled={touchLocked || isChild || !primaryLight.online}
                      value={isDeviceOn(primaryLight) ? Number(primaryLight.state?.brightness ?? 80) : 5}
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        cpOrbitLockRef.current = true
                      }}
                      onMouseDown={(e) => {
                        e.stopPropagation()
                        cpOrbitLockRef.current = true
                      }}
                      onTouchStart={(e) => {
                        e.stopPropagation()
                        cpOrbitLockRef.current = true
                      }}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        sendCommandDebounced(primaryLight, { power: true, brightness: val })
                      }}
                    />
                  </div>
                )}

                {otherControlDevices.length > 0 && (
                  <div className="nx-compact-dev-list">
                    {otherControlDevices.slice(0, 6).map((dev) => {
                      const on =
                        dev.deviceType === 'DOOR_LOCK'
                          ? Boolean(dev.state?.locked)
                          : dev.deviceType === 'POWER_METER'
                            ? Boolean(dev.state?.breakerClosed)
                            : isDeviceOn(dev)
                      const readonly = dev.deviceType === 'SENSOR' || dev.deviceType === 'CAMERA'
                      return (
                        <button
                          key={dev.deviceKey}
                          type="button"
                          className={`nx-compact-dev ${on ? 'on' : ''} ${!dev.online ? 'offline' : ''}`}
                          disabled={touchLocked || isChild || !dev.online || readonly}
                          onClick={() => toggleDevice(dev)}
                        >
                          <span className="nx-compact-name">
                            {dev.sensitiveControl && <Lock size={11} className="ic-amber" />}
                            {dev.name}
                          </span>
                          <span className="nx-compact-status">
                            {!dev.online
                              ? '离线'
                              : dev.deviceType === 'SENSOR'
                                ? `${String(dev.state?.temperature ?? '—')}°C`
                                : dev.deviceType === 'CAMERA'
                                  ? '预留'
                                  : dev.deviceType === 'DOOR_LOCK'
                                    ? on
                                      ? '已锁'
                                      : '未锁'
                                    : on
                                      ? '开启'
                                      : '待机'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 3. Security Alerts */}
            <div className="nx-panel-section">
              <h3>安防状态</h3>
              <div className="nx-security-stack">
                {frontLock && (
                  <button
                    type="button"
                    className="nx-sec-row"
                    disabled={touchLocked || isChild || !frontLock.online}
                    onClick={() => toggleDevice(frontLock)}
                    title="敏感控制需管理员审批"
                  >
                    <span className="nx-sec-ic green">
                      <Lock size={14} />
                    </span>
                    <span className="nx-sec-info">
                      <b>入户智能门锁</b>
                      <small>
                        {frontLock.state?.locked ? '已反锁' : '已解锁'} · 电量{' '}
                        {String(frontLock.state?.batteryPct ?? 88)}%
                      </small>
                    </span>
                  </button>
                )}

                {mainBreaker && (
                  <button
                    type="button"
                    className="nx-sec-row"
                    disabled={touchLocked || isChild || !mainBreaker.online}
                    onClick={() => toggleDevice(mainBreaker)}
                    title="敏感控制需管理员审批"
                  >
                    <span className="nx-sec-ic green">
                      <ShieldCheck size={14} />
                    </span>
                    <span className="nx-sec-info">
                      <b>主电箱总闸</b>
                      <small>
                        {mainBreaker.state?.breakerClosed ? '合闸供电正常' : '已断开'} ·{' '}
                        {String(mainBreaker.state?.voltage ?? 220)}V
                      </small>
                    </span>
                  </button>
                )}

                <div className="nx-sec-row static">
                  <span className="nx-sec-ic cyan">
                    <Camera size={14} />
                  </span>
                  <span className="nx-sec-info">
                    <b>安防摄像头（{cameras.length}）</b>
                    <small>接口已预留 · 等待 RTSP 接入</small>
                  </span>
                </div>

                {pendingActions.length > 0 && (
                  <div className="nx-sec-row alert">
                    <span className="nx-sec-ic amber">
                      <ShieldAlert size={14} />
                    </span>
                    <span className="nx-sec-info">
                      <b>待审批敏感操作</b>
                      <small>{pendingActions.length} 项控制等待管理员确认</small>
                    </span>
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
