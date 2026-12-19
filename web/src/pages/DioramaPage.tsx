import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Blinds,
  Box,
  Camera,
  Cloud,
  CloudRain,
  CloudSnow,
  Cpu,
  Droplets,
  Eye,
  EyeOff,
  Flame,
  Grid2x2,
  Home,
  LayoutGrid,
  Lightbulb,
  Lock,
  LockOpen,
  Map as MapIcon,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  Power,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Speaker,
  Sun,
  SunMedium,
  Thermometer,
  Unlock,
  WashingMachine,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { api, subscribeSmartHomeEvents } from '../api'
import { ToastStack, type ToastItem } from '../components/ToastStack'
import floorplanRaw from '../data/floorplan.json'
import {
  DIORAMA_SCENE_TO_BACKEND_KEY,
  buildDioramaMapsFromBackend,
  findBackendDeviceForDioramaDevice,
  findBackendDeviceForLight,
  getUniqueBackendLightDevices,
  isBackendDeviceOn,
} from '../diorama/deviceSync'
import { DioramaScene } from '../diorama/DioramaScene'
import type { SmartHomeDeviceView, SmartHomeOverviewView } from '../types'
import { applyOptimisticDeviceCommand, mergeDeviceIntoOverview } from '../utils/smartHomeState'
import {
  DEMO_ENERGY,
  DEMO_HOSTS,
  DEMO_NETWORK,
  DEMO_TRACKS,
  DEMO_WEATHER,
  WEATHER_OPTIONS,
} from '../diorama/mockTelemetry'
import { DetailModals, SparkLine } from '../diorama/modals/DetailModals'
import type {
  AcMap,
  CurtainMap,
  DeviceCategory,
  FloorplanData,
  GenericDeviceMap,
  LightingMap,
  ModalId,
  Model3DSettings,
  ScenePresetId,
  WeatherCondition,
} from '../diorama/types'
import '../diorama/diorama.css'

const floorplan = floorplanRaw as unknown as FloorplanData

// Exact 7 category pills aligned with the 4 reference screenshots
const CATEGORY_ITEMS: Array<{ id: DeviceCategory; label: string; icon: typeof LayoutGrid }> = [
  { id: 'all', label: '全屋', icon: Home },
  { id: 'lighting', label: '照明', icon: Lightbulb },
  { id: 'climate', label: '环境', icon: Snowflake },
  { id: 'media', label: '音响', icon: Speaker },
  { id: 'power', label: '算力', icon: Cpu },
  { id: 'security', label: '安防', icon: Shield },
  { id: 'appliance', label: '小家电', icon: WashingMachine },
]

function buildInitialLights(data: FloorplanData): LightingMap {
  const m: LightingMap = {}
  for (const r of data.rooms) {
    for (const l of r.lights) {
      m[l.id] = { on: l.defaultOn, brightness: l.defaultBrightness }
    }
  }
  return m
}

function buildInitialAcs(data: FloorplanData): AcMap {
  const m: AcMap = {}
  for (const d of data.devices ?? []) {
    if (d.kind === 'ac') m[d.id] = { on: Boolean(d.defaultOn), temp: d.defaultTemp ?? 25, mode: 'cool' }
  }
  return m
}

function buildInitialCurtains(data: FloorplanData): CurtainMap {
  const m: CurtainMap = {}
  for (const d of data.devices ?? []) {
    if (d.kind === 'curtain') m[d.id] = { position: d.defaultPosition ?? 40 }
  }
  return m
}

function buildInitialGeneric(data: FloorplanData): GenericDeviceMap {
  const m: GenericDeviceMap = {}
  for (const d of data.devices ?? []) {
    if (d.kind === 'lock') m[d.id] = { on: false, locked: true }
    else if (d.kind === 'appliance' || d.kind === 'speaker' || d.kind === 'camera') {
      m[d.id] = { on: Boolean(d.defaultOn) }
    }
  }
  return m
}

function formatClock(now: Date): { hhmm: string; dateStr: string } {
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()]
  return { hhmm: `${hh}:${mm}`, dateStr: `${now.getMonth() + 1}月${now.getDate()}日 ${week}` }
}

function getMoonPhaseLabel(date: Date): string {
  const knownNew = Date.UTC(2025, 0, 29, 12, 36, 0)
  const synodic = 29.53058867 * 86400 * 1000
  const phase = (((date.getTime() - knownNew) % synodic) + synodic) % synodic / synodic
  if (phase < 0.06 || phase > 0.94) return '新月'
  if (phase < 0.22) return '蛾眉月'
  if (phase < 0.30) return '上弦月'
  if (phase < 0.44) return '盈凸月'
  if (phase < 0.56) return '满月'
  if (phase < 0.70) return '亏凸月'
  if (phase < 0.78) return '下弦月'
  return '残月'
}

function MiniWeatherIcon({ cond, size = 14 }: { cond: string; size?: number }) {
  if (cond === 'snow') return <CloudSnow size={size} />
  if (cond === 'rain') return <CloudRain size={size} />
  if (cond === 'sun' || cond === 'sunny') return <Sun size={size} />
  if (cond === 'moon' || cond === 'clear_night') return <Moon size={size} />
  return <Cloud size={size} />
}

const stopEvent = (e: React.SyntheticEvent) => {
  e.stopPropagation()
}

interface DioramaPageProps {
  standalone?: boolean
  onBack?: () => void
}

export function DioramaPage({ standalone = false, onBack }: DioramaPageProps) {
  const [focusedRoomId, setFocusedRoomId] = useState<string | null>(null)
  const [activeCategory, setActiveCategory] = useState<DeviceCategory>('all')
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<'3d' | 'weather'>('3d')
  const [activeModal, setActiveModal] = useState<ModalId>(null)
  const [activeHostId, setActiveHostId] = useState<'nas' | 'win' | 'mac' | null>(null)
  const [activeScene, setActiveScene] = useState<ScenePresetId | null>(null)
  const [cameraAction, setCameraAction] = useState<{ type: 'reset' | 'zoomIn' | 'zoomOut'; seq: number }>({
    type: 'reset',
    seq: 0,
  })
  const [now, setNow] = useState(() => new Date())

  // Double-lock OrbitControls ref shared with SceneRig (prevents ANY slider drag rotating 3D scene!)
  const orbitLockedRef = useRef(false)
  const lockOrbit = useCallback(() => {
    orbitLockedRef.current = true
  }, [])

  const sliderBind = useMemo(
    () => ({
      onPointerDown: (e: React.PointerEvent) => {
        e.stopPropagation()
        orbitLockedRef.current = true
      },
      onMouseDown: (e: React.MouseEvent) => {
        e.stopPropagation()
        orbitLockedRef.current = true
      },
      onTouchStart: (e: React.TouchEvent) => {
        e.stopPropagation()
        orbitLockedRef.current = true
      },
      onWheel: (e: React.WheelEvent) => e.stopPropagation(),
    }),
    [],
  )

  const [settings, setSettings] = useState<Model3DSettings>({
    cutawayEnabled: true,
    lightsMasterOn: true,
    wallHeight: floorplan.meta.wallHeight || 2.3,
    wallOpacity: 0,
    showLabels: true,
    showGrid: true,
    viewMode: 'iso',
    weather: 'clear_night',
  })

  const [localLights, setLocalLights] = useState<LightingMap>(() => buildInitialLights(floorplan))
  const [localAcs, setLocalAcs] = useState<AcMap>(() => buildInitialAcs(floorplan))
  const [localCurtains, setLocalCurtains] = useState<CurtainMap>(() => buildInitialCurtains(floorplan))
  const [localGeneric, setLocalGeneric] = useState<GenericDeviceMap>(() => buildInitialGeneric(floorplan))

  const [overview, setOverview] = useState<SmartHomeOverviewView | null>(null)
  const [sseConnected, setSseConnected] = useState(false)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const overviewRef = useRef<SmartHomeOverviewView | null>(null)
  const sliderTimersRef = useRef<Record<string, number>>({})
  overviewRef.current = overview

  const pushToast = useCallback((text: string, kind: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000)
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id))
    }, 2600)
  }, [])

  const loadSmartHomeOverview = useCallback(async () => {
    if (standalone) return
    try {
      const ov = await api.smartHomeOverview()
      setOverview(ov)
    } catch {
      // 未登录或后端不可用时回退到本地演示态
    }
  }, [standalone])

  useEffect(() => {
    if (standalone) return
    void loadSmartHomeOverview()
    const timers = sliderTimersRef.current
    const unsub = subscribeSmartHomeEvents(
      (evt, payload) => {
        if (evt === 'device_updated' && payload && typeof payload === 'object' && 'deviceKey' in payload) {
          const updated = payload as SmartHomeDeviceView
          setOverview((prev) => mergeDeviceIntoOverview(prev, updated))
          if (
            (updated.deviceType === 'LIGHT' || updated.deviceType === 'SWITCH') &&
            isBackendDeviceOn(updated)
          ) {
            setSettings((s) => (s.lightsMasterOn ? s : { ...s, lightsMasterOn: true }))
          }
        } else if (
          evt === 'scene_activated' ||
          evt === 'scene_updated' ||
          evt === 'ha_synced' ||
          evt === 'floor_plan_activated'
        ) {
          setSettings((s) => (s.lightsMasterOn ? s : { ...s, lightsMasterOn: true }))
          void loadSmartHomeOverview()
        }
      },
      (connected) => setSseConnected(connected),
    )
    return () => {
      unsub()
      Object.values(timers).forEach((t) => window.clearTimeout(t))
    }
  }, [standalone, loadSmartHomeOverview])

  const backendDevices = overview?.devices ?? []
  const backendSynced = !standalone && backendDevices.length > 0

  const { lightingMap, acMap, curtainMap, genericMap } = useMemo(
    () =>
      backendSynced
        ? buildDioramaMapsFromBackend(floorplan, backendDevices, {
            lightingMap: localLights,
            acMap: localAcs,
            curtainMap: localCurtains,
            genericMap: localGeneric,
          })
        : {
            lightingMap: localLights,
            acMap: localAcs,
            curtainMap: localCurtains,
            genericMap: localGeneric,
          },
    [backendSynced, backendDevices, localLights, localAcs, localCurtains, localGeneric],
  )

  const envSensor = useMemo(
    () => backendDevices.find((d) => d.deviceType === 'SENSOR') ?? null,
    [backendDevices],
  )

  const sendBackendCommand = useCallback(
    async (device: SmartHomeDeviceView, command: Record<string, unknown>, label?: string) => {
      const snapshot = overviewRef.current
      setOverview((prev) => applyOptimisticDeviceCommand(prev, device.deviceKey, command))
      try {
        const res = await api.controlSmartHomeDevice(device.deviceKey, command, 'CONTROL_PANEL')
        if (res.device) {
          setOverview((prev) => mergeDeviceIntoOverview(prev, res.device))
        }
        if (res.requiresApproval || res.message) {
          pushToast(
            res.message || label || `${device.name} 已更新`,
            res.requiresApproval ? 'info' : 'success',
          )
        }
      } catch (e) {
        if (snapshot) setOverview(snapshot)
        pushToast(e instanceof Error ? e.message : '设备控制失败', 'error')
      }
    },
    [pushToast],
  )

  const sendBackendCommandDebounced = useCallback(
    (device: SmartHomeDeviceView, command: Record<string, unknown>, delayMs = 180) => {
      setOverview((prev) => applyOptimisticDeviceCommand(prev, device.deviceKey, command))
      const prevTimer = sliderTimersRef.current[device.deviceKey]
      if (prevTimer) window.clearTimeout(prevTimer)
      sliderTimersRef.current[device.deviceKey] = window.setTimeout(() => {
        delete sliderTimersRef.current[device.deviceKey]
        void sendBackendCommand(device, command)
      }, delayMs)
    },
    [sendBackendCommand],
  )

  const [musicState, setMusicState] = useState({
    speaker: 'living' as 'living' | 'master',
    trackIdx: 0,
    playing: true,
    progress: 34,
    volume: 62,
    shuffle: false,
  })

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (!musicState.playing) return
    const id = window.setInterval(() => {
      setMusicState((prev) => {
        const next = prev.progress + 0.5
        if (next >= 100) {
          return { ...prev, progress: 0, trackIdx: (prev.trackIdx + 1) % DEMO_TRACKS.length }
        }
        return { ...prev, progress: next }
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [musicState.playing])

  const allLights = useMemo(() => floorplan.rooms.flatMap((r) => r.lights), [])
  const onLightCount = allLights.filter((l) => settings.lightsMasterOn && lightingMap[l.id]?.on).length
  const avgBrightness = useMemo(() => {
    const lit = allLights.filter((l) => settings.lightsMasterOn && lightingMap[l.id]?.on)
    if (!lit.length) return 0
    return Math.round(lit.reduce((s, l) => s + (lightingMap[l.id]?.brightness ?? 80), 0) / lit.length)
  }, [allLights, lightingMap, settings.lightsMasterOn])

  const focusedRoom = useMemo(
    () => floorplan.rooms.find((r) => r.id === focusedRoomId) ?? null,
    [focusedRoomId],
  )

  const handleToggleLight = useCallback(
    (id: string) => {
      setActiveScene(null)
      setSettings((s) => (s.lightsMasterOn ? s : { ...s, lightsMasterOn: true }))
      if (backendSynced) {
        const dev = findBackendDeviceForLight(id, floorplan, overviewRef.current?.devices ?? [])
        if (dev) {
          const nextOn = !isBackendDeviceOn(dev)
          const curBright = Number(dev.state?.brightness ?? 80)
          const cmd =
            dev.deviceType === 'SWITCH'
              ? { power: nextOn }
              : { power: nextOn, ...(nextOn && curBright < 15 ? { brightness: 78 } : {}) }
          void sendBackendCommand(dev, cmd)
          return
        }
      }
      setLocalLights((prev) => {
        const cur = prev[id] ?? { on: false, brightness: 80 }
        return { ...prev, [id]: { ...cur, on: !cur.on, brightness: !cur.on && cur.brightness < 15 ? 78 : cur.brightness } }
      })
    },
    [backendSynced, sendBackendCommand],
  )

  const handleBrightnessChange = useCallback(
    (id: string, val: number) => {
      setActiveScene(null)
      if (val > 0) setSettings((s) => (s.lightsMasterOn ? s : { ...s, lightsMasterOn: true }))
      if (backendSynced) {
        const dev = findBackendDeviceForLight(id, floorplan, overviewRef.current?.devices ?? [])
        if (dev) {
          if (dev.deviceType === 'SWITCH') {
            sendBackendCommandDebounced(dev, { power: val > 0 })
          } else {
            sendBackendCommandDebounced(dev, { power: val > 0, brightness: val })
          }
          return
        }
      }
      setLocalLights((prev) => ({ ...prev, [id]: { on: val > 0, brightness: val } }))
    },
    [backendSynced, sendBackendCommandDebounced],
  )

  const handleMasterBrightness = useCallback(
    (val: number) => {
      setActiveScene(null)
      setSettings((s) => ({ ...s, lightsMasterOn: val > 0 }))
      if (backendSynced) {
        const devs = getUniqueBackendLightDevices(floorplan, overviewRef.current?.devices ?? [])
        for (const dev of devs) {
          if (isBackendDeviceOn(dev) && dev.deviceType === 'LIGHT') {
            sendBackendCommandDebounced(dev, { power: val > 0, brightness: val })
          }
        }
      }
      setLocalLights((prev) => {
        const next: LightingMap = { ...prev }
        for (const l of allLights) {
          if (next[l.id]?.on) next[l.id] = { on: val > 0, brightness: val }
        }
        return next
      })
    },
    [allLights, backendSynced, sendBackendCommandDebounced],
  )

  const handleToggleAc = useCallback(
    (devId: string) => {
      if (backendSynced) {
        const dev = findBackendDeviceForDioramaDevice(devId, floorplan, overviewRef.current?.devices ?? [])
        if (dev) {
          void sendBackendCommand(dev, { power: !isBackendDeviceOn(dev) })
          return
        }
      }
      setLocalAcs((prev) => {
        const cur = prev[devId] ?? { on: false, temp: 25, mode: 'cool' }
        return { ...prev, [devId]: { ...cur, on: !cur.on } }
      })
    },
    [backendSynced, sendBackendCommand],
  )

  const handleAcTempChange = useCallback(
    (devId: string, delta: number) => {
      if (backendSynced) {
        const dev = findBackendDeviceForDioramaDevice(devId, floorplan, overviewRef.current?.devices ?? [])
        if (dev) {
          const nextTemp = Math.max(16, Math.min(30, Number(dev.state?.targetTemp ?? 25) + delta))
          void sendBackendCommand(dev, { power: true, targetTemp: nextTemp })
          return
        }
      }
      setLocalAcs((prev) => {
        const cur = prev[devId] ?? { on: true, temp: 25, mode: 'cool' }
        return { ...prev, [devId]: { ...cur, temp: Math.max(16, Math.min(30, cur.temp + delta)) } }
      })
    },
    [backendSynced, sendBackendCommand],
  )

  const handleCurtainChange = useCallback(
    (devId: string, pos: number) => {
      if (backendSynced) {
        const dev = findBackendDeviceForDioramaDevice(devId, floorplan, overviewRef.current?.devices ?? [])
        if (dev) {
          sendBackendCommandDebounced(dev, { position: pos })
          return
        }
      }
      setLocalCurtains((prev) => ({ ...prev, [devId]: { position: pos } }))
    },
    [backendSynced, sendBackendCommandDebounced],
  )

  const handleToggleGeneric = useCallback(
    (devId: string) => {
      if (backendSynced) {
        const dev = findBackendDeviceForDioramaDevice(devId, floorplan, overviewRef.current?.devices ?? [])
        if (dev) {
          if (dev.deviceType === 'DOOR_LOCK') {
            void sendBackendCommand(dev, { locked: !Boolean(dev.state?.locked) })
          } else {
            void sendBackendCommand(dev, { power: !isBackendDeviceOn(dev) })
          }
          return
        }
      }
      setLocalGeneric((prev) => {
        const cur = prev[devId] ?? { on: false, locked: true }
        if (devId.startsWith('lock_')) {
          return { ...prev, [devId]: { ...cur, locked: !(cur.locked !== false) } }
        }
        return { ...prev, [devId]: { ...cur, on: !cur.on } }
      })
    },
    [backendSynced, sendBackendCommand],
  )

  const applyScene = useCallback(
    async (scene: ScenePresetId) => {
      setActiveScene(scene)
      setSettings((s) => ({ ...s, lightsMasterOn: true }))

      setLocalLights((prev) => {
        const next: LightingMap = { ...prev }
        for (const l of allLights) {
          if (scene === 'all_on') next[l.id] = { on: true, brightness: 86 }
          else if (scene === 'all_off') next[l.id] = { ...(next[l.id] ?? { brightness: 75 }), on: false }
          else if (scene === 'home') {
            next[l.id] = {
              on: ['living_main', 'living_strip', 'dining_pendant', 'entry', 'kitchen'].includes(l.id),
              brightness: l.id === 'entry' ? 75 : 80,
            }
          } else if (scene === 'cinema') {
            next[l.id] = {
              on: l.id === 'living_strip' || l.id === 'entry',
              brightness: l.id === 'living_strip' ? 42 : 25,
            }
          } else if (scene === 'sleep') {
            next[l.id] = {
              on: l.id === 'master_bed' || l.id === 'entry',
              brightness: l.id === 'master_bed' ? 22 : 18,
            }
          }
        }
        return next
      })

      if (!backendSynced) return

      const backendSceneKey = DIORAMA_SCENE_TO_BACKEND_KEY[scene]
      if (backendSceneKey) {
        try {
          const res = await api.activateSmartHomeScene(backendSceneKey, 'CONTROL_PANEL')
          if (Array.isArray(res.updatedDevices)) {
            setOverview((prev) => {
              let next = prev
              for (const d of res.updatedDevices) {
                next = mergeDeviceIntoOverview(next, d)
              }
              return next
            })
          }
          pushToast(res.notices?.[0] || `已执行场景：${res.sceneName || backendSceneKey}`, 'success')
        } catch (e) {
          pushToast(e instanceof Error ? e.message : '场景执行失败', 'error')
        }
        return
      }

      if (scene === 'all_on') {
        const devs = getUniqueBackendLightDevices(floorplan, overviewRef.current?.devices ?? [])
        await Promise.all(
          devs.map((dev) =>
            sendBackendCommand(
              dev,
              dev.deviceType === 'SWITCH' ? { power: true } : { power: true, brightness: 86 },
            ),
          ),
        )
      }
    },
    [allLights, backendSynced, pushToast, sendBackendCommand],
  )

  const handleOpenModal = useCallback((modal: ModalId, hostId?: 'nas' | 'win' | 'mac' | null) => {
    if (modal === 'compute') setActiveHostId(hostId ?? null)
    setActiveModal(modal)
  }, [])

  const handleResetAll = useCallback(() => {
    setFocusedRoomId(null)
    setActiveCategory('all')
    setSelectedDeviceId(null)
    setSettings({
      cutawayEnabled: true,
      lightsMasterOn: true,
      wallHeight: floorplan.meta.wallHeight || 2.3,
      wallOpacity: 0,
      showLabels: true,
      showGrid: true,
      viewMode: 'iso',
      weather: 'clear_night',
    })
    setCameraAction((prev) => ({ type: 'reset', seq: prev.seq + 1 }))
  }, [])

  const { hhmm, dateStr } = formatClock(now)
  const moonLabel = getMoonPhaseLabel(now)
  const curTrack = DEMO_TRACKS[musicState.trackIdx % DEMO_TRACKS.length]
  const lockDev = (floorplan.devices ?? []).find((d) => d.kind === 'lock')
  const isLocked = lockDev ? genericMap[lockDev.id]?.locked !== false : true

  const panelLights = focusedRoom ? focusedRoom.lights : allLights
  const panelAcs = (floorplan.devices ?? []).filter(
    (d) => d.kind === 'ac' && (!focusedRoomId || d.roomId === focusedRoomId),
  )
  const panelCurtains = (floorplan.devices ?? []).filter(
    (d) => d.kind === 'curtain' && (!focusedRoomId || d.roomId === focusedRoomId),
  )

  return (
    <div className={`dio-root ${standalone ? 'is-standalone' : ''}`}>
      <ToastStack toasts={toasts} />
      {/* Full-viewport 3D Isometric Digital Twin */}
      <div className="dio-canvas-wrap">
        <DioramaScene
          floorplan={floorplan}
          settings={settings}
          focusedRoomId={focusedRoomId}
          activeCategory={activeCategory}
          lightingMap={lightingMap}
          acMap={acMap}
          curtainMap={curtainMap}
          genericMap={genericMap}
          selectedDeviceId={selectedDeviceId}
          orbitLockedRef={orbitLockedRef}
          onLockOrbit={lockOrbit}
          onSelectDevice={setSelectedDeviceId}
          onToggleLight={handleToggleLight}
          onBrightnessChange={handleBrightnessChange}
          onToggleAc={handleToggleAc}
          onAcTempChange={handleAcTempChange}
          onCurtainChange={handleCurtainChange}
          onToggleGeneric={handleToggleGeneric}
          onOpenModal={handleOpenModal}
          cameraAction={cameraAction}
        />
      </div>

      {/* Unified Deep Cyan-Black Glass Dashboard Overlay */}
      <div className="dio-hud-shell">
        {/* Top Bar: 我的家 pill + Room Focus Strip + Utility Actions (NO blue theme toggle!) */}
        <header
          className="dio-topbar"
          onPointerDown={stopEvent}
          onMouseDown={stopEvent}
          onTouchStart={stopEvent}
          onWheel={stopEvent}
        >
          <div className="dio-top-left">
            <div className="dio-brand-pill dio-glass">
              {standalone && onBack && (
                <button type="button" className="dio-icon-btn" onClick={onBack} title="返回工作台" aria-label="返回工作台">
                  <ArrowLeft size={15} />
                </button>
              )}
              <span className="dio-home-pill" title={backendSynced ? (sseConnected ? '已与中控屏实时同步' : '同步重连中') : '本地演示模式'}>
                <Home size={13} />
                我的家
                {backendSynced && (
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: sseConnected ? '#4ed6a5' : '#f3ba54',
                      display: 'inline-block',
                      marginLeft: 2,
                      boxShadow: sseConnected ? '0 0 6px #4ed6a5' : 'none',
                    }}
                  />
                )}
              </span>
            </div>
          </div>

          <nav className="dio-room-strip dio-glass" aria-label="房间视角切换">
            <button
              type="button"
              className={`dio-room-pill ${focusedRoomId === null ? 'active' : ''}`}
              onClick={() => setFocusedRoomId(null)}
            >
              全屋
            </button>
            {floorplan.rooms.map((room) => (
              <button
                key={room.id}
                type="button"
                className={`dio-room-pill ${focusedRoomId === room.id ? 'active' : ''}`}
                onClick={() => setFocusedRoomId(room.id)}
              >
                {room.name}
              </button>
            ))}
          </nav>

          <div className="dio-top-right">
            <button
              type="button"
              className="dio-top-badge dio-glass"
              onClick={() => handleOpenModal('compute', null)}
              title="算力概览"
            >
              <Cpu size={14} />
              <span>算力概览</span>
            </button>
            <button
              type="button"
              className="dio-top-badge dio-glass"
              onClick={() => handleOpenModal('monitor')}
              title="打开双路监控"
            >
              <Camera size={14} />
              <span>监控</span>
              <em>模拟</em>
            </button>
            <button
              type="button"
              className={`dio-top-badge dio-glass ${settingsOpen ? 'active' : ''}`}
              onClick={() => setSettingsOpen((v) => !v)}
              title="3D 参数与天气设置"
            >
              <SlidersHorizontal size={14} />
              <span>3D 参数</span>
            </button>
          </div>
        </header>

        {/* Left Telemetry Column */}
        <aside
          className="dio-left-col"
          aria-label="环境与算力概览"
          onPointerDown={stopEvent}
          onMouseDown={stopEvent}
          onTouchStart={stopEvent}
          onWheel={stopEvent}
        >
          <div className="dio-card dio-glass clickable" onClick={() => handleOpenModal('weather')}>
            <div className="dio-clock-row">
              <div>
                <div className="dio-clock-time">{hhmm}</div>
                <div className="dio-clock-date">{dateStr} · {DEMO_WEATHER.city}</div>
              </div>
              <div className="dio-weather-mini">
                <MiniWeatherIcon cond={settings.weather} size={22} />
                <span>{DEMO_WEATHER.temp.toFixed(0)}°</span>
              </div>
            </div>
            <div className="dio-hourly-row">
              {DEMO_WEATHER.hourly.map((h) => (
                <div key={h.time} className="dio-hourly-cell">
                  <span>{h.time}</span>
                  <MiniWeatherIcon cond={h.icon} size={13} />
                  <strong>{h.temp}°</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="dio-card dio-glass clickable" onClick={() => handleOpenModal('energy')}>
            <div className="dio-card-head">
              <span>用电趋势（模拟）</span>
              <strong>{DEMO_ENERGY.todayKwh} kWh</strong>
            </div>
            <SparkLine values={DEMO_ENERGY.hourlySeries} color="#2BB686" height={48} />
            <div className="dio-stat-meta">
              <span>12月累计 {DEMO_ENERGY.monthKwh} kWh</span>
              <span>¥{DEMO_ENERGY.monthCostYuan.toFixed(2)}</span>
            </div>
          </div>

          <div className="dio-card dio-glass clickable" onClick={() => handleOpenModal('compute')}>
            <div className="dio-card-head">
              <span>路由器 / 网络（模拟）</span>
              <strong>↓{DEMO_NETWORK.downKbs} KB/s</strong>
            </div>
            <SparkLine
              values={DEMO_NETWORK.downSeries}
              secondaryValues={DEMO_NETWORK.upSeries}
              color="#4ED6A5"
              secondaryColor="#60A5FA"
              height={42}
            />
          </div>

          <div className="dio-card dio-glass">
            <div className="dio-card-head">
              <span>群晖 NAS / 算力（模拟）</span>
              <button
                type="button"
                className="dio-pill-sm"
                style={{ height: 22, padding: '0 8px', fontSize: 10 }}
                onClick={() => handleOpenModal('compute', null)}
              >
                总览
              </button>
            </div>
            <div className="dio-host-list">
              {DEMO_HOSTS.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className="dio-host-item"
                  onClick={() => handleOpenModal('compute', h.id)}
                >
                  <div className="dio-host-top">
                    <strong>{h.name}</strong>
                    <span>CPU {h.cpuPct.toFixed(1)}%</span>
                  </div>
                  <div className="dio-progress">
                    <div className="dio-progress-fill" style={{ width: `${Math.min(100, h.cpuPct * 3)}%` }} />
                  </div>
                  <div className="dio-stat-meta">
                    <span>内存 {h.memUsedGb}/{h.memTotalGb}G</span>
                    <span>{h.tempC}°C</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="dio-mini-music dio-glass" onClick={() => handleOpenModal('music')}>
            <div
              className={`dio-mini-cover ${musicState.playing ? 'spinning' : ''}`}
              style={{ background: curTrack.coverGradient }}
            />
            <div className="dio-mini-info">
              <strong>{curTrack.title}</strong>
              <small>{curTrack.artist} · {musicState.speaker === 'living' ? '客厅音箱' : '主卧音箱'}</small>
            </div>
            <button
              type="button"
              className="dio-icon-btn"
              onClick={(e) => {
                e.stopPropagation()
                setMusicState((p) => ({ ...p, playing: !p.playing }))
              }}
              aria-label={musicState.playing ? '暂停' : '播放'}
            >
              {musicState.playing ? <Pause size={14} /> : <Play size={14} />}
            </button>
          </div>
        </aside>

        {/* Center 3D Viewport — 4 Exact Reference Screenshot Corner Controls */}
        <section className="dio-center-col" aria-label="3D 视口悬浮控制">
          {/* Top-Left: 「立体 / 俯视」 View Toggle */}
          <div
            className="dio-view-toggle dio-glass"
            onPointerDown={stopEvent}
            onMouseDown={stopEvent}
            onTouchStart={stopEvent}
          >
            <button
              type="button"
              className={`dio-view-btn ${settings.viewMode === 'iso' ? 'active' : ''}`}
              onClick={() => setSettings((s) => ({ ...s, viewMode: 'iso' }))}
            >
              <Box size={13} />
              <span>立体</span>
            </button>
            <button
              type="button"
              className={`dio-view-btn ${settings.viewMode === 'top' ? 'active' : ''}`}
              onClick={() => setSettings((s) => ({ ...s, viewMode: 'top' }))}
            >
              <MapIcon size={13} />
              <span>俯视</span>
            </button>
          </div>

          {/* Top-Right: 「家里温湿度」 + Real-time Moon Phase Icon */}
          <div
            className="dio-center-status dio-glass"
            onPointerDown={stopEvent}
            onMouseDown={stopEvent}
            onTouchStart={stopEvent}
          >
            <span style={{ opacity: 0.72 }}>{focusedRoom ? focusedRoom.name : '家里'}</span>
            <span>
              <Thermometer size={13} color="#F3BA54" />{' '}
              {focusedRoom
                ? focusedRoom.temperature ?? 24.1
                : envSensor?.state?.temperature != null
                  ? Number(envSensor.state.temperature).toFixed(1)
                  : 24.1}
              °C
            </span>
            <span>
              <Droplets size={13} color="#69C4EB" />{' '}
              {focusedRoom
                ? focusedRoom.humidity ?? 48
                : envSensor?.state?.humidity != null
                  ? Number(envSensor.state.humidity)
                  : 48}
              %
            </span>
            <span className="dio-moon-badge" title={`当前月相：${moonLabel}`}>
              <Moon size={12} />
            </span>
          </div>

          {/* 3D Parameters & Weather Popover */}
          {settingsOpen && (
            <div
              className="dio-settings-pop"
              onPointerDown={stopEvent}
              onMouseDown={stopEvent}
              onTouchStart={stopEvent}
              onWheel={stopEvent}
            >
              <div className="dio-tabs">
                <button type="button" className={settingsTab === '3d' ? 'active' : ''} onClick={() => setSettingsTab('3d')}>
                  3D 参数
                </button>
                <button type="button" className={settingsTab === 'weather' ? 'active' : ''} onClick={() => setSettingsTab('weather')}>
                  天气特效
                </button>
              </div>

              {settingsTab === '3d' ? (
                <>
                  <div className="dio-set-row">
                    <span>剖面图模式</span>
                    <button
                      type="button"
                      className={`dio-switch accent ${settings.cutawayEnabled ? 'on' : ''}`}
                      onClick={() => setSettings((s) => ({ ...s, cutawayEnabled: !s.cutawayEnabled }))}
                    >
                      <span />
                    </button>
                  </div>
                  <div className="dio-set-row">
                    <span>灯光效果</span>
                    <button
                      type="button"
                      className={`dio-switch ${settings.lightsMasterOn ? 'on' : ''}`}
                      onClick={() => setSettings((s) => ({ ...s, lightsMasterOn: !s.lightsMasterOn }))}
                    >
                      <span />
                    </button>
                  </div>
                  <div className="dio-set-row">
                    <span>设备气泡</span>
                    <button
                      type="button"
                      className={`dio-switch accent ${settings.showLabels ? 'on' : ''}`}
                      onClick={() => setSettings((s) => ({ ...s, showLabels: !s.showLabels }))}
                    >
                      <span />
                    </button>
                  </div>
                  <div className="dio-set-slider">
                    <div>
                      <span>墙体高度</span>
                      <strong>{settings.wallHeight.toFixed(2)} 米</strong>
                    </div>
                    <input
                      type="range"
                      className="dio-warm-range"
                      min={1.0}
                      max={2.75}
                      step={0.05}
                      value={settings.wallHeight}
                      {...sliderBind}
                      onChange={(e) => setSettings((s) => ({ ...s, wallHeight: Number(e.target.value) }))}
                      style={{ ['--fill' as string]: `${((settings.wallHeight - 1) / 1.75) * 100}%` }}
                    />
                  </div>
                  <div className="dio-set-slider">
                    <div>
                      <span>墙体透明度</span>
                      <strong>{settings.wallOpacity}%</strong>
                    </div>
                    <input
                      type="range"
                      className="dio-warm-range"
                      min={0}
                      max={80}
                      step={5}
                      value={settings.wallOpacity}
                      {...sliderBind}
                      onChange={(e) => setSettings((s) => ({ ...s, wallOpacity: Number(e.target.value) }))}
                      style={{ ['--fill' as string]: `${(settings.wallOpacity / 80) * 100}%` }}
                    />
                  </div>
                </>
              ) : (
                <div className="dio-weather-grid">
                  {WEATHER_OPTIONS.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      className={`dio-weather-btn ${settings.weather === w.id ? 'active' : ''}`}
                      onClick={() => setSettings((s) => ({ ...s, weather: w.id as WeatherCondition }))}
                    >
                      <MiniWeatherIcon cond={w.id} size={18} />
                      <span>{w.label}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="dio-set-actions" style={{ gridTemplateColumns: '1fr' }}>
                <button type="button" className="dio-btn-soft" onClick={handleResetAll}>
                  重置视角与参数
                </button>
              </div>
            </div>
          )}

          {/* Bottom-Right: Vertical 4-Button Minimal Tool Strip (网格 / 复位 / 放大 / 缩小) */}
          <div
            className="dio-center-tools dio-glass"
            onPointerDown={stopEvent}
            onMouseDown={stopEvent}
            onTouchStart={stopEvent}
          >
            <button
              type="button"
              className={`dio-icon-btn ${settings.showGrid ? 'active' : ''}`}
              onClick={() => setSettings((s) => ({ ...s, showGrid: !s.showGrid }))}
              title={settings.showGrid ? '隐藏参考网格' : '显示参考网格'}
            >
              <Grid2x2 size={15} />
            </button>
            <button
              type="button"
              className="dio-icon-btn"
              onClick={() => {
                setSettings((s) => ({ ...s, viewMode: 'iso' }))
                setCameraAction((p) => ({ type: 'reset', seq: p.seq + 1 }))
              }}
              title="视角复位"
            >
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              className="dio-icon-btn"
              onClick={() => setCameraAction((p) => ({ type: 'zoomIn', seq: p.seq + 1 }))}
              title="放大"
            >
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              className="dio-icon-btn"
              onClick={() => setCameraAction((p) => ({ type: 'zoomOut', seq: p.seq + 1 }))}
              title="缩小"
            >
              <ZoomOut size={15} />
            </button>
          </div>

          {/* Bottom-Center: Exact 7-Category Filter Pill Bar */}
          <nav
            className="dio-cat-bar dio-glass"
            aria-label="设备分类过滤"
            onPointerDown={stopEvent}
            onMouseDown={stopEvent}
            onTouchStart={stopEvent}
          >
            {CATEGORY_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`dio-cat-pill ${activeCategory === id ? 'active' : ''}`}
                onClick={() => setActiveCategory(id)}
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </section>

        {/* Right Control Drawer: 全屋设备 / Focused Room Controls */}
        <aside
          className="dio-right-col dio-glass"
          aria-label="设备控制面板"
          onPointerDown={stopEvent}
          onMouseDown={stopEvent}
          onTouchStart={stopEvent}
          onWheel={stopEvent}
        >
          <div className="dio-panel-head">
            <div>
              <h2>{focusedRoom ? focusedRoom.name : '全屋设备'}</h2>
              <small>
                {onLightCount}/{allLights.length} 盏在线开启
              </small>
            </div>
            <button
              type="button"
              className="dio-icon-btn"
              onClick={() => setSettings((s) => ({ ...s, showLabels: !s.showLabels }))}
              title={settings.showLabels ? '隐藏气泡' : '显示气泡'}
            >
              {settings.showLabels ? <Eye size={14} /> : <EyeOff size={14} />}
            </button>
          </div>

          {/* 4-Scene Shortcuts matching reference screenshots + Master Warm Yellow Slider */}
          <div className="dio-scenes-4">
            <button type="button" className={`dio-scene-btn ${activeScene === 'all_on' ? 'active' : ''}`} onClick={() => applyScene('all_on')}>
              <SunMedium size={14} /> 全开
            </button>
            <button type="button" className={`dio-scene-btn ${activeScene === 'home' ? 'active' : ''}`} onClick={() => applyScene('home')}>
              <Home size={14} /> 归家
            </button>
            <button type="button" className={`dio-scene-btn ${activeScene === 'cinema' ? 'active' : ''}`} onClick={() => applyScene('cinema')}>
              <Sparkles size={14} /> 观影
            </button>
            <button type="button" className={`dio-scene-btn ${activeScene === 'all_off' ? 'active' : ''}`} onClick={() => applyScene('all_off')}>
              <Power size={14} /> 全关
            </button>
          </div>

          <div className="dio-dev-card" style={{ padding: '8px 10px' }}>
            <div className="dio-set-row" style={{ fontSize: 11.5 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, opacity: 0.85 }}>
                <SunMedium size={13} color="#F3BA54" />
                总亮度调节
              </span>
              <strong>{avgBrightness}%</strong>
            </div>
            <input
              type="range"
              className="dio-warm-range"
              min={10}
              max={100}
              value={avgBrightness || 10}
              {...sliderBind}
              onChange={(e) => handleMasterBrightness(Number(e.target.value))}
              style={{ ['--fill' as string]: `${avgBrightness}%` }}
            />
          </div>

          {/* Scrollable Device Cards */}
          <div className="dio-dev-scroll">
            {(activeCategory === 'all' || activeCategory === 'lighting') &&
              panelLights.map((light) => {
                const st = lightingMap[light.id] ?? { on: light.defaultOn, brightness: light.defaultBrightness }
                const isOn = settings.lightsMasterOn && st.on
                return (
                  <div key={light.id} className={`dio-dev-card ${isOn ? 'on' : ''}`}>
                    <div className="dio-dev-row">
                      {isOn ? <SunMedium size={15} color="#f3ba54" /> : <Lightbulb size={15} opacity={0.62} />}
                      <div className="dio-dev-meta">
                        <strong>{light.name}</strong>
                        <small>{light.colorTempLabel} · {isOn ? `亮度 ${st.brightness}%` : '已关闭'}</small>
                      </div>
                      <button
                        type="button"
                        className={`dio-switch ${isOn ? 'on' : ''}`}
                        onClick={() => handleToggleLight(light.id)}
                        aria-label={`开关${light.name}`}
                      >
                        <span />
                      </button>
                    </div>
                    <input
                      type="range"
                      className="dio-warm-range"
                      min={10}
                      max={100}
                      value={st.brightness}
                      {...sliderBind}
                      onChange={(e) => handleBrightnessChange(light.id, Number(e.target.value))}
                      style={{ ['--fill' as string]: `${isOn ? st.brightness : 0}%` }}
                    />
                  </div>
                )
              })}

            {(activeCategory === 'all' || activeCategory === 'climate') &&
              panelAcs.map((ac) => {
                const st = acMap[ac.id] ?? { on: false, temp: 25, mode: 'cool' }
                return (
                  <div key={ac.id} className={`dio-dev-card ${st.on ? 'ac-on' : ''}`}>
                    <div className="dio-dev-row">
                      <Snowflake size={15} color={st.on ? '#4ed6a5' : undefined} />
                      <div className="dio-dev-meta">
                        <strong>{ac.name}</strong>
                        <small>{st.on ? `设定 ${st.temp}°C` : '已关机'}</small>
                      </div>
                      <button
                        type="button"
                        className={`dio-switch accent ${st.on ? 'on' : ''}`}
                        onClick={() => handleToggleAc(ac.id)}
                      >
                        <span />
                      </button>
                    </div>
                    <div className="dio-mini-stepper">
                      <button type="button" onClick={() => handleAcTempChange(ac.id, -1)}><Minus size={12} /></button>
                      <strong>{st.temp}°C</strong>
                      <button type="button" onClick={() => handleAcTempChange(ac.id, 1)}><Plus size={12} /></button>
                    </div>
                  </div>
                )
              })}

            {(activeCategory === 'all' || activeCategory === 'curtain') &&
              panelCurtains.map((c) => {
                const pos = curtainMap[c.id]?.position ?? 0
                return (
                  <div key={c.id} className="dio-dev-card">
                    <div className="dio-dev-row">
                      <Blinds size={15} />
                      <div className="dio-dev-meta">
                        <strong>{c.name}</strong>
                        <small>开合度 {pos}%</small>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={pos}
                      {...sliderBind}
                      onChange={(e) => handleCurtainChange(c.id, Number(e.target.value))}
                    />
                  </div>
                )
              })}

            {activeCategory === 'power' && (
              <button type="button" className="dio-btn-soft primary" onClick={() => handleOpenModal('compute', null)}>
                <Cpu size={14} /> 打开家庭算力中心
              </button>
            )}
            {activeCategory === 'media' && (
              <button type="button" className="dio-btn-soft primary" onClick={() => handleOpenModal('music')}>
                <Flame size={14} /> 打开音箱点歌面板
              </button>
            )}
          </div>

          {/* Pinned Entry Door Lock Card */}
          {lockDev && (
            <button
              type="button"
              className={`dio-lock-card ${isLocked ? '' : 'unlocked'}`}
              onClick={() => handleToggleGeneric(lockDev.id)}
            >
              {isLocked ? <Lock size={17} color="#4ed6a5" /> : <LockOpen size={17} color="#f87171" />}
              <div className="dio-dev-meta" style={{ textAlign: 'left' }}>
                <strong>{lockDev.name}</strong>
                <small>
                  {backendSynced
                    ? isLocked
                      ? '已关闭 · 已上锁（实时同步）'
                      : '已解锁 · 点击上锁'
                    : isLocked
                      ? '已关闭 · 已上锁（模拟）'
                      : '已模拟解锁 · 点击上锁'}
                </small>
              </div>
              {!isLocked && <Unlock size={14} color="#f87171" />}
            </button>
          )}
        </aside>
      </div>

      {/* 5 Detail Modals */}
      <DetailModals
        activeModal={activeModal}
        activeHostId={activeHostId}
        onClose={() => setActiveModal(null)}
        onSelectHost={setActiveHostId}
        onApplyWeather={(w) => setSettings((s) => ({ ...s, weather: w }))}
        onLockOrbit={lockOrbit}
        musicState={musicState}
        onMusicChange={(patch) => setMusicState((prev) => ({ ...prev, ...patch }))}
      />
    </div>
  )
}
