import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  Compass,
  Eye,
  Gamepad2,
  Home,
  Layers,
  Map as MapIcon,
  MapPin,
  Palette,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
  UserCheck,
  Video,
  X,
  Zap,
} from 'lucide-react'
import { api, getToken, subscribeSmartHomeEvents } from '../api'
import { DeviceControlPanel } from '../components/DeviceControlPanel'
import { EnergyDonutCard } from '../components/EnergyDonutCard'
import { Home3DEngine } from '../home3d/Home3DEngine'
import { SAMPLE_FLOOR_PLAN_LAYOUT } from '../home3d/sampleFloorPlan'
import { VISUAL_STYLE_LIST, VISUAL_STYLE_PRESETS } from '../home3d/stylePresets'
import type { ProjectedDevicePin, VisualStylePresetId } from '../home3d/types'
import type {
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
  'living_ac',
  'living_tv',
  'living_env_sensor',
  'dining_light',
  'kitchen_light',
  'front_door_lock',
  'main_breaker',
  'master_bed_light',
  'master_bed_ac',
  'study_esports_pc',
  'study_esports_light',
  'terrace_washer',
])

const LIGHT_SHOW_SEQUENCE = [
  'entry_light',
  'kitchen_light',
  'dining_light',
  'living_main_light',
  'study_esports_light',
  'master_bed_light',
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
  const styleInitRef = useRef(false)

  const [overview, setOverview] = useState<SmartHomeOverviewView | null>(null)
  const [floorPlans, setFloorPlans] = useState<HomeFloorPlanView[]>([])
  const [activeRoomCode, setActiveRoomCode] = useState<string>('ALL')
  const [selectedDeviceKey, setSelectedDeviceKey] = useState<string | null>(null)
  const [stylePreset, setStylePreset] = useState<VisualStylePresetId>('cinema_dark')
  const [cutawayWalls, setCutawayWalls] = useState(true)
  const [interiorMode, setInteriorMode] = useState(false)
  const [showOverlay, setShowOverlay] = useState(false)
  const [showPins, setShowPins] = useState(true)
  const [energyOpen, setEnergyOpen] = useState(false)
  const [lightShowBusy, setLightShowBusy] = useState(false)
  const [projectedPins, setProjectedPins] = useState<ProjectedDevicePin[]>([])
  const [sseConnected, setSseConnected] = useState(false)
  const [webglError, setWebglError] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // 户型导入与校准弹窗
  const [importOpen, setImportOpen] = useState(false)
  const [uploadName, setUploadName] = useState('')
  const [uploadWidth, setUploadWidth] = useState('13.6')
  const [uploadDepth, setUploadDepth] = useState('13.6')
  const [uploadImageUrl, setUploadImageUrl] = useState('/floorplans/sample-test-floorplan.jpg')
  const [uploading, setUploading] = useState(false)

  const loadData = useCallback(async () => {
    try {
      const [ov, plans] = await Promise.all([api.smartHomeOverview(), api.floorPlans()])
      setOverview(ov)
      setFloorPlans(plans)
      if (!styleInitRef.current && ov.activeFloorPlan && !ov.activeFloorPlan.isSample) {
        const presetId = ov.activeFloorPlan.stylePreset as VisualStylePresetId
        if (VISUAL_STYLE_LIST.some((p) => p.id === presetId)) {
          setStylePreset(presetId)
        }
      }
      styleInitRef.current = true
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载 3D 家庭数据失败')
    }
  }, [])

  useEffect(() => {
    void loadData()
    const unsub = subscribeSmartHomeEvents(
      (evt) => {
        if (
          evt === 'device_updated' ||
          evt === 'scene_activated' ||
          evt === 'floor_plan_activated' ||
          evt === 'ha_synced'
        ) {
          void loadData()
        }
      },
      (ok) => setSseConnected(ok),
    )
    return unsub
  }, [loadData])

  // 初始化 Three.js 引擎（强解耦渲染容器）
  useEffect(() => {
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
      })
      engineRef.current = engine
      setWebglError(null)
      return () => {
        engine.dispose()
        engineRef.current = null
      }
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL 初始化失败')
    }
  }, [])

  useEffect(() => {
    if (!engineRef.current || !overview) return
    engineRef.current.syncDeviceStates(overview.devices)
  }, [overview])

  useEffect(() => {
    engineRef.current?.setSelectedDeviceKey(selectedDeviceKey)
  }, [selectedDeviceKey])

  useEffect(() => {
    engineRef.current?.setStylePreset(stylePreset)
  }, [stylePreset])

  useEffect(() => {
    engineRef.current?.setCutawayWalls(cutawayWalls)
  }, [cutawayWalls])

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
    return devs.filter((d) => d.roomCode === activeRoomCode)
  }, [overview, activeRoomCode])

  const visiblePins = useMemo(() => {
    if (!showPins) return []
    return projectedPins.filter((pin) => {
      if (!pin.visible) return false
      const dev = deviceMap.get(pin.deviceKey)
      if (!dev) return false
      if (activeRoomCode === 'ALL') {
        return WHOLE_HOME_KEY_DEVICES.has(dev.deviceKey) || dev.deviceKey === selectedDeviceKey
      }
      return dev.roomCode === activeRoomCode || dev.deviceKey === selectedDeviceKey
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
      await Promise.all([loadData(), onPendingActionsChanged()])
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
      await Promise.all([loadData(), onPendingActionsChanged()])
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
      for (const key of LIGHT_SHOW_SEQUENCE) {
        await api.controlSmartHomeDevice(
          key,
          { power: true, brightness: 88, colorTemp: 3200 },
          '3D_HOME',
        )
        await loadData()
        await new Promise((r) => setTimeout(r, 260))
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
    engineRef.current?.focusWholeHome(topDown)
  }

  async function handleResolvePending(id: number, approve: boolean) {
    try {
      await api.resolveAction(id, approve)
      setNotice(approve ? `已批准敏感操作 #${id}，3D 状态已同步` : `已取消敏感操作 #${id}`)
      await Promise.all([loadData(), onPendingActionsChanged()])
    } catch (e) {
      setError(e instanceof Error ? e.message : '审批操作失败')
    }
  }

  async function handleFloorPlanUpload(file: File) {
    setUploading(true)
    setError(null)
    try {
      const res = await api.uploadFloorPlanImage(file)
      setUploadImageUrl(res.imageUrl)
      if (!uploadName.trim()) {
        setUploadName(`自定义户型 (${file.name.replace(/\.[^.]+$/, '')})`)
      }
      setNotice(res.note)
    } catch (e) {
      setError(e instanceof Error ? e.message : '上传户型图失败')
    } finally {
      setUploading(false)
    }
  }

  async function handleSaveCalibratedPlan() {
    setUploading(true)
    setError(null)
    try {
      await api.saveFloorPlan({
        name: uploadName.trim() || '自定义校准户型',
        description: '基于上传户型底图人工校准尺度生成（非全自动 CAD 逆向识别）',
        sourceType: 'UPLOADED_IMAGE',
        imageRef: uploadImageUrl,
        isSample: false,
        activate: true,
        widthMeters: Number(uploadWidth) || 13.6,
        depthMeters: Number(uploadDepth) || 13.6,
        stylePreset,
        layout: SAMPLE_FLOOR_PLAN_LAYOUT,
      })
      setImportOpen(false)
      setShowOverlay(true)
      setNotice('新户型版本已保存并激活，可在 3D 场景开启“底图叠加”核对尺寸')
      await loadData()
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存户型版本失败')
    } finally {
      setUploading(false)
    }
  }

  async function handleActivateExistingPlan(planId: number) {
    try {
      await api.activateFloorPlan(planId)
      setNotice('已切换激活户型版本')
      await loadData()
    } catch (e) {
      setError(e instanceof Error ? e.message : '切换户型失败')
    }
  }

  const activePlan = overview?.activeFloorPlan
  const isLightTheme = !VISUAL_STYLE_PRESETS[stylePreset].isDarkBackdrop

  return (
    <div className={`h3d-page ${isLightTheme ? 'h3d-light-theme' : ''}`}>
      {/* 顶部控制栏 */}
      <div className="h3d-toolbar">
        <div className="h3d-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 16 }}>JARVIS Home 3D 家庭数字孪生</strong>
            <span className={`badge ${activePlan?.isSample !== false ? 'badge-warn' : 'badge-success'}`}>
              {activePlan?.isSample !== false
                ? '示例户型（基于 docs/test.jpg）· 非真实房屋'
                : `已校准户型：${activePlan?.name}`}
            </span>
            <span className={`badge ${sseConnected ? 'badge-success' : 'badge-warn'}`}>
              {sseConnected ? 'HA / 虚拟 IoT 实时同步' : '同步重连中'}
            </span>
            <span className="badge">实时总功率 {overview?.energy.totalPowerWatts ?? 0} W</span>
          </div>
        </div>

        <div className="h3d-actions">
          <div className="h3d-preset-group" title="切换 3D 视觉风格（可随参考案例持续调整）">
            <Palette size={14} />
            <select
              aria-label="3D视觉风格"
              value={stylePreset}
              onChange={(e) => setStylePreset(e.target.value as VisualStylePresetId)}
            >
              {VISUAL_STYLE_LIST.map((p) => (
                <option key={p.id} value={p.id}>
                  风格：{p.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className={`btn-xs ${interiorMode ? 'btn-accent' : ''}`}
            onClick={handleEnterInteriorView}
            title="飞入室内低角度第一视角漫游"
          >
            <Video size={13} /> 室内第一视角
          </button>

          <button
            type="button"
            className="btn-xs"
            disabled={lightShowBusy}
            onClick={() => void handleSequentialLightShow()}
            title="模拟“把家一间间点亮”"
          >
            <Sparkles size={13} /> {lightShowBusy ? '点亮中...' : '逐间点亮演示'}
          </button>

          <button
            type="button"
            className={`btn-xs ${energyOpen ? 'btn-accent' : ''}`}
            onClick={() => setEnergyOpen((v) => !v)}
          >
            <Zap size={13} /> 全屋用电
          </button>

          <button
            type="button"
            className={`btn-xs ${showPins ? 'btn-accent' : ''}`}
            onClick={() => setShowPins((v) => !v)}
          >
            <MapPin size={13} /> 设备浮标
          </button>

          <button
            type="button"
            className={`btn-xs ${cutawayWalls ? 'btn-accent' : ''}`}
            onClick={() => setCutawayWalls((v) => !v)}
          >
            <Layers size={13} /> {cutawayWalls ? '半剖墙体' : '全高墙体'}
          </button>

          <button
            type="button"
            className={`btn-xs ${showOverlay ? 'btn-accent' : ''}`}
            onClick={() => setShowOverlay((v) => !v)}
          >
            <MapIcon size={13} /> {showOverlay ? '隐藏底图' : '户型底图叠加'}
          </button>

          <button type="button" className="btn-xs" onClick={() => handleReturnWholeHome(false)}>
            <Compass size={13} /> 全屋鸟瞰
          </button>

          <button type="button" className="btn-xs" onClick={() => handleReturnWholeHome(true)}>
            <Eye size={13} /> 俯视平面
          </button>

          {isAdmin && (
            <button type="button" className="btn-xs" onClick={() => setImportOpen(true)}>
              <Upload size={13} /> 导入/校准户型
            </button>
          )}

          <button type="button" className="btn-xs" onClick={() => void loadData()}>
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {error && <div className="error-banner" style={{ margin: '6px 14px 0' }}>{error}</div>}
      {notice && (
        <div className="notice-banner" style={{ margin: '6px 14px 0' }}>
          <CheckCircle2 size={14} />
          <span>{notice}</span>
        </div>
      )}

      {smartHomePending.length > 0 && (
        <div className="sh-approval-strip" style={{ margin: '6px 14px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <ShieldAlert size={15} color="#f59e0b" />
            <span>3D 敏感设备待审批：{smartHomePending[0].description}</span>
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

      {/* 主体 3D 视口 + 浮层导航 */}
      <div className="h3d-stage">
        <aside className="h3d-left-dock">
          <div className="h3d-dock-card">
            <div className="h3d-dock-title">空间导航（11 区域）</div>
            <div className="h3d-room-list">
              <button
                type="button"
                className={activeRoomCode === 'ALL' ? 'active' : ''}
                onClick={() => handleReturnWholeHome(false)}
              >
                全屋视角
              </button>
              {(overview?.rooms ?? []).map((rm) => (
                <button
                  key={rm.code}
                  type="button"
                  className={activeRoomCode === rm.code ? 'active' : ''}
                  onClick={() => {
                    setActiveRoomCode(rm.code)
                    setInteriorMode(false)
                    setCutawayWalls(true)
                    engineRef.current?.focusRoom(rm.code)
                  }}
                >
                  {rm.name}
                </button>
              ))}
            </div>
          </div>

          <div className="h3d-dock-card">
            <div className="h3d-dock-title">场景一键联动</div>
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

        {/* Three.js WebGL 容器 */}
        <div className="h3d-canvas-wrap">
          {webglError ? (
            <div className="h3d-fallback">
              <h3>WebGL 3D 上下文暂不可用</h3>
              <p>{webglError}</p>
              <p className="muted-xs">您仍可通过下方设备快捷栏或“智能家居”控制台控制全部设备。</p>
            </div>
          ) : (
            <div style={{ position: 'relative', flex: 1, minHeight: 360 }}>
              <div ref={canvasHostRef} className="h3d-canvas-host" style={{ height: '100%' }} />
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

              {/* 视频同款暗色毛玻璃全屋用电浮层 */}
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
              点击 3D 浮标、模型或快捷标签控制设备（左键旋转 · 右键平移 · 滚轮缩放）：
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

        {/* 右侧设备交互抽屉 */}
        {selectedDevice && (
          <aside className="h3d-right-drawer">
            <div className="card-row" style={{ marginBottom: 10 }}>
              <strong>设备实时控制面板</strong>
              <button
                type="button"
                className="icon-btn"
                aria-label="关闭设备面板"
                onClick={() => setSelectedDeviceKey(null)}
              >
                <X size={16} />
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

      {/* 户型导入与校准弹窗 */}
      {importOpen && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: 560 }}>
            <h3 style={{ marginTop: 0 }}>真实户型导入与人工尺寸校准（阶段二底座）</h3>
            <p className="muted-xs" style={{ lineHeight: 1.5 }}>
              支持上传真实房屋 PNG/JPG/PDF 户型图作为 3D 地面叠加参考，并人工录入总长宽米数进行比例校准。
              注：普通图片仅作人工校准参考底图，不虚构 100% 自动建筑 CAD 逆向识别。
            </p>

            <label className="field">
              <span>上传户型图文件（PNG / JPG / PDF）</span>
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.pdf"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handleFloorPlanUpload(file)
                }}
              />
            </label>

            <label className="field">
              <span>户型名称</span>
              <input
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
                placeholder="例如：新房真实户型 v1"
              />
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label className="field">
                <span>校准总宽度（米）</span>
                <input value={uploadWidth} onChange={(e) => setUploadWidth(e.target.value)} />
              </label>
              <label className="field">
                <span>校准总进深（米）</span>
                <input value={uploadDepth} onChange={(e) => setUploadDepth(e.target.value)} />
              </label>
            </div>

            {floorPlans.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>已有户型版本：</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 140, overflowY: 'auto' }}>
                  {floorPlans.map((fp) => (
                    <div key={fp.id} className="card-row sh-log-row">
                      <span>
                        {fp.name} (v{fp.versionNo})
                        {fp.isSample && <span className="badge badge-warn" style={{ marginLeft: 6 }}>示例</span>}
                      </span>
                      {fp.isActive ? (
                        <span className="badge badge-success">当前激活</span>
                      ) : (
                        <button
                          type="button"
                          className="btn-xs"
                          onClick={() => void handleActivateExistingPlan(fp.id)}
                        >
                          切换激活
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn-secondary" onClick={() => setImportOpen(false)}>
                关闭
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ width: 'auto' }}
                disabled={uploading}
                onClick={() => void handleSaveCalibratedPlan()}
              >
                {uploading ? '处理中...' : '保存并激活校准户型'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
