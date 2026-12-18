import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Camera,
  Clock,
  Cpu,
  Edit3,
  Gamepad2,
  Home,
  Layers,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import { api, subscribeSmartHomeEvents } from '../api'
import { DeviceControlPanel } from '../components/DeviceControlPanel'
import { EnergyDonutCard } from '../components/EnergyDonutCard'
import { ToastStack, type ToastItem } from '../components/ToastStack'
import type {
  CameraDeviceView,
  HaConfigView,
  HaDiscoveredEntityView,
  PendingAction,
  SceneActionSpec,
  ScheduledActionView,
  SmartHomeDeviceView,
  SmartHomeOverviewView,
  SmartHomeSceneView,
} from '../types'
import {
  applyOptimisticDeviceCommand,
  formatCountdown,
  mergeDeviceIntoOverview,
} from '../utils/smartHomeState'

interface SmartHomePageProps {
  userRole: string
  pendingActions: PendingAction[]
  onPendingActionsChanged: () => Promise<void>
  onOpen3D: () => void
}

type SmartHomeTab = 'devices' | 'scenes' | 'energy' | 'cameras'

function defaultCommandForDevice(dev?: SmartHomeDeviceView): Record<string, unknown> {
  if (!dev) return { power: true }
  const t = dev.deviceType.toUpperCase()
  if (t === 'CURTAIN') return { position: 100 }
  if (t === 'AC') return { power: true, mode: 'cool', targetTemp: 25, fanSpeed: 'auto' }
  if (t === 'LIGHT') return { power: true, brightness: 80, colorTemp: 4000 }
  if (t === 'FAN') return { power: true, speed: 2 }
  if (t === 'TV') return { power: true, volume: 28 }
  if (t === 'PC_STATION') return { power: true, monitorPower: true }
  return { power: true }
}

function mapDomainToDeviceType(domain: string): string {
  switch (domain.toLowerCase()) {
    case 'light':
      return 'LIGHT'
    case 'climate':
      return 'AC'
    case 'cover':
      return 'CURTAIN'
    case 'fan':
      return 'FAN'
    case 'media_player':
      return 'TV'
    case 'lock':
      return 'DOOR_LOCK'
    case 'camera':
      return 'CAMERA'
    case 'sensor':
    case 'binary_sensor':
      return 'SENSOR'
    default:
      return 'SWITCH'
  }
}

export function SmartHomePage({
  userRole,
  pendingActions,
  onPendingActionsChanged,
  onOpen3D,
}: SmartHomePageProps) {
  const isAdmin = userRole.toUpperCase() === 'ADMIN'
  const [tab, setTab] = useState<SmartHomeTab>('devices')
  const [overview, setOverview] = useState<SmartHomeOverviewView | null>(null)
  const [cameras, setCameras] = useState<CameraDeviceView[]>([])
  const [schedules, setSchedules] = useState<ScheduledActionView[]>([])
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [selectedRoom, setSelectedRoom] = useState<string>('ALL')
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [sseConnected, setSseConnected] = useState(false)

  // HA 配置与实体绑定弹窗
  const [haModalOpen, setHaModalOpen] = useState(false)
  const [haConfig, setHaConfig] = useState<HaConfigView | null>(null)
  const [haBaseUrl, setHaBaseUrl] = useState('')
  const [haToken, setHaToken] = useState('')
  const [haEnabled, setHaEnabled] = useState(false)
  const [haBusy, setHaBusy] = useState(false)
  const [haEntities, setHaEntities] = useState<HaDiscoveredEntityView[]>([])
  const [haSearch, setHaSearch] = useState('')
  const [haBindRoomMap, setHaBindRoomMap] = useState<Record<string, string>>({})

  // 新建/编辑多步场景弹窗
  const [sceneModalOpen, setSceneModalOpen] = useState(false)
  const [editingSceneMode, setEditingSceneMode] = useState<'create' | 'edit'>('create')
  const [sceneKeyInput, setSceneKeyInput] = useState('')
  const [sceneNameInput, setSceneNameInput] = useState('')
  const [sceneDescInput, setSceneDescInput] = useState('')
  const [sceneEnabledInput, setSceneEnabledInput] = useState(true)
  const [sceneActionsDraft, setSceneActionsDraft] = useState<SceneActionSpec[]>([])

  const pushToast = useCallback((text: string, kind: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000)
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id))
    }, 2800)
  }, [])

  const loadSchedules = useCallback(async () => {
    try {
      const list = await api.smartHomeSchedules('PENDING')
      setSchedules(list)
    } catch {
      // ignore background schedule poll error
    }
  }, [])

  const loadData = useCallback(async () => {
    try {
      const [ov, cams, scheds] = await Promise.all([
        api.smartHomeOverview(),
        api.smartHomeCameras(),
        api.smartHomeSchedules('PENDING').catch(() => [] as ScheduledActionView[]),
      ])
      setOverview(ov)
      setCameras(cams)
      setSchedules(scheds)
      setHaConfig(ov.haConfig)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载智能家居状态失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
    const unsub = subscribeSmartHomeEvents(
      (evtName, payload) => {
        if (evtName === 'device_updated' && payload && typeof payload === 'object' && 'deviceKey' in payload) {
          setOverview((prev) => mergeDeviceIntoOverview(prev, payload as SmartHomeDeviceView))
        } else if (evtName === 'schedule_updated') {
          void loadSchedules()
        } else if (
          evtName === 'scene_activated' ||
          evtName === 'scene_updated' ||
          evtName === 'ha_synced' ||
          evtName === 'approval_required'
        ) {
          void loadData()
        }
      },
      (connected) => setSseConnected(connected),
    )
    return unsub
  }, [loadData, loadSchedules])

  useEffect(() => {
    if (schedules.length === 0) return
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [schedules.length])

  const smartHomePending = useMemo(
    () => pendingActions.filter((p) => p.actionType === 'SMART_HOME_SENSITIVE_CONTROL'),
    [pendingActions],
  )

  const filteredDevices = useMemo(() => {
    const devs = overview?.devices ?? []
    if (selectedRoom === 'ALL') return devs
    return devs.filter((d) => d.roomCode === selectedRoom)
  }, [overview, selectedRoom])

  const deviceByKey = useMemo(() => {
    const map = new Map<string, SmartHomeDeviceView>()
    for (const d of overview?.devices ?? []) map.set(d.deviceKey, d)
    return map
  }, [overview])

  async function handleControlDevice(deviceKey: string, command: Record<string, unknown>) {
    const snapshot = overview
    setOverview((prev) => applyOptimisticDeviceCommand(prev, deviceKey, command))
    setError(null)
    try {
      const res = await api.controlSmartHomeDevice(deviceKey, command, 'WEB_UI')
      if (res.device) {
        setOverview((prev) => mergeDeviceIntoOverview(prev, res.device))
      }
      if (res.requiresApproval || res.pendingActionId) {
        await onPendingActionsChanged()
        pushToast(res.message, 'info')
      } else {
        pushToast(res.message, 'success')
      }
    } catch (e) {
      setOverview(snapshot)
      const msg = e instanceof Error ? e.message : '设备控制失败'
      setError(msg)
      pushToast(msg, 'error')
    }
  }

  async function handleScheduleDevice(
    deviceKey: string,
    command: Record<string, unknown>,
    delaySeconds: number,
    reason: string,
  ) {
    try {
      const created = await api.createSmartHomeSchedule({
        targetType: 'DEVICE',
        deviceKey,
        command,
        delaySeconds,
        reason,
        source: 'WEB_UI',
      })
      setSchedules((prev) => [...prev, created])
      pushToast(`已预约「${created.targetName}」延时执行`, 'success')
    } catch (e) {
      const msg = e instanceof Error ? e.message : '预约延时任务失败'
      pushToast(msg, 'error')
    }
  }

  async function handleCancelSchedule(id: number) {
    try {
      await api.cancelSmartHomeSchedule(id)
      setSchedules((prev) => prev.filter((item) => item.id !== id))
      pushToast(`已取消延时任务 #${id}`, 'info')
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '取消延时任务失败', 'error')
    }
  }

  async function handleActivateScene(scene: SmartHomeSceneView) {
    setBusyKey(scene.sceneKey)
    setError(null)
    try {
      const res = await api.activateSmartHomeScene(scene.sceneKey, 'WEB_UI')
      if (Array.isArray(res.updatedDevices)) {
        setOverview((prev) => {
          let next = prev
          for (const dev of res.updatedDevices) {
            next = mergeDeviceIntoOverview(next, dev)
          }
          return next
        })
      }
      if (res.pendingApprovalCount > 0) {
        await onPendingActionsChanged()
      }
      await loadSchedules()
      const extra = res.notices.length > 0 ? `（${res.notices.join('；')}）` : ''
      pushToast(`场景「${res.sceneName}」已执行 ${res.executedCount}/${res.totalActions} 项动作${extra}`, 'success')
    } catch (e) {
      const msg = e instanceof Error ? e.message : '场景执行失败'
      setError(msg)
      pushToast(msg, 'error')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleResolvePending(id: number, approve: boolean) {
    setBusyKey(`pending_${id}`)
    try {
      await api.resolveAction(id, approve)
      pushToast(approve ? `已批准敏感家居操作 #${id}，设备已执行` : `已拒绝敏感家居操作 #${id}`, approve ? 'success' : 'info')
      await Promise.all([loadData(), onPendingActionsChanged()])
    } catch (e) {
      const msg = e instanceof Error ? e.message : '审批处理失败'
      setError(msg)
      pushToast(msg, 'error')
    } finally {
      setBusyKey(null)
    }
  }

  function openHaModal() {
    setHaBaseUrl(haConfig?.baseUrl ?? '')
    setHaToken('')
    setHaEnabled(Boolean(haConfig?.enabled))
    setHaModalOpen(true)
  }

  async function handleSaveHa() {
    setHaBusy(true)
    try {
      const updated = await api.updateSmartHomeHaConfig({
        baseUrl: haBaseUrl,
        ...(haToken.trim() ? { accessToken: haToken.trim() } : {}),
        enabled: haEnabled,
      })
      setHaConfig(updated)
      setHaToken('')
      pushToast('Home Assistant 配置已安全加密保存（Token 仅后端托管）', 'success')
      await loadData()
    } catch (e) {
      const msg = e instanceof Error ? e.message : '保存 HA 配置失败'
      setError(msg)
      pushToast(msg, 'error')
    } finally {
      setHaBusy(false)
    }
  }

  async function handleTestHa() {
    setHaBusy(true)
    try {
      const res = await api.testSmartHomeHa()
      pushToast(`HA 探测 [${res.status}]：${res.message}`, res.ok ? 'success' : 'info')
      await loadData()
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '测试 HA 连接失败', 'error')
    } finally {
      setHaBusy(false)
    }
  }

  async function handleSyncHa() {
    setHaBusy(true)
    try {
      const res = await api.syncSmartHomeHa()
      pushToast(res.message, res.ok ? 'success' : 'info')
      await loadData()
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '同步 HA 状态失败', 'error')
    } finally {
      setHaBusy(false)
    }
  }

  async function handleDiscoverHaEntities() {
    setHaBusy(true)
    try {
      const list = await api.haDiscoveredEntities()
      setHaEntities(list)
      const defaultRoom = overview?.rooms?.[0]?.code ?? 'living_room'
      setHaBindRoomMap(
        Object.fromEntries(list.map((item) => [item.entityId, defaultRoom])),
      )
      pushToast(`已从 HA 发现 ${list.length} 个可接入实体`, 'success')
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '发现 HA 实体失败', 'error')
    } finally {
      setHaBusy(false)
    }
  }

  async function handleBindHaEntity(entity: HaDiscoveredEntityView) {
    const roomCode = haBindRoomMap[entity.entityId] || overview?.rooms?.[0]?.code || 'living_room'
    const safeKey = `ha_${entity.entityId.replace(/[^a-zA-Z0-9_]/g, '_')}`.slice(0, 60)
    setHaBusy(true)
    try {
      await api.createSmartHomeDevice({
        deviceKey: safeKey,
        name: entity.friendlyName || entity.entityId,
        deviceType: mapDomainToDeviceType(entity.domain),
        roomCode,
        adapterType: 'HOME_ASSISTANT',
        haEntityId: entity.entityId,
        sensitiveControl: entity.domain === 'lock',
        state: { power: entity.state === 'on' },
      })
      pushToast(`已绑定实体 ${entity.entityId} 到房间 ${roomCode}`, 'success')
      await Promise.all([loadData(), handleDiscoverHaEntities()])
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '绑定 HA 实体失败', 'error')
    } finally {
      setHaBusy(false)
    }
  }

  function openCreateSceneModal() {
    const defaultDev = overview?.devices?.find((d) => !d.sensitiveControl) ?? overview?.devices?.[0]
    setEditingSceneMode('create')
    setSceneKeyInput('')
    setSceneNameInput('')
    setSceneDescInput('')
    setSceneEnabledInput(true)
    setSceneActionsDraft(
      defaultDev ? [{ deviceKey: defaultDev.deviceKey, command: defaultCommandForDevice(defaultDev), delaySeconds: null }] : [],
    )
    setSceneModalOpen(true)
  }

  function openEditSceneModal(sc: SmartHomeSceneView) {
    setEditingSceneMode('edit')
    setSceneKeyInput(sc.sceneKey)
    setSceneNameInput(sc.name)
    setSceneDescInput(sc.description)
    setSceneEnabledInput(sc.enabled)
    setSceneActionsDraft(
      sc.actions.map((a) => ({
        deviceKey: a.deviceKey,
        command: { ...(a.command ?? {}) },
        delaySeconds: a.delaySeconds ?? null,
      })),
    )
    setSceneModalOpen(true)
  }

  function applyHealthSceneTemplate(template: 'eye_care' | 'healthy_sleep') {
    setEditingSceneMode('create')
    if (template === 'eye_care') {
      setSceneKeyInput('health_eye_care')
      setSceneNameInput('健康护眼学习模式')
      setSceneDescInput('调节客厅与书房灯光至 4000K 柔和护眼色温 85% 亮度，空调设为舒适 25°C')
      setSceneEnabledInput(true)
      setSceneActionsDraft([
        { deviceKey: 'living_main_light', command: { power: true, brightness: 85, colorTemp: 4000 }, delaySeconds: null },
        { deviceKey: 'study_esports_light', command: { power: true, brightness: 80, colorTemp: 4000 }, delaySeconds: null },
        { deviceKey: 'living_ac', command: { power: true, mode: 'cool', targetTemp: 25, fanSpeed: 'low' }, delaySeconds: null },
      ])
    } else {
      setSceneKeyInput('health_deep_sleep')
      setSceneNameInput('健康舒睡定时模式')
      setSceneDescInput('关闭公共照明，主卧调至 26°C 静音舒睡并在 30 分钟后自动关闭主卧灯')
      setSceneEnabledInput(true)
      setSceneActionsDraft([
        { deviceKey: 'living_main_light', command: { power: false }, delaySeconds: null },
        { deviceKey: 'master_bed_ac', command: { power: true, mode: 'cool', targetTemp: 26, fanSpeed: 'low' }, delaySeconds: null },
        { deviceKey: 'master_bed_curtain', command: { position: 0 }, delaySeconds: null },
        { deviceKey: 'master_bed_light', command: { power: false }, delaySeconds: 1800 },
      ])
    }
  }

  function addSceneStep() {
    const fallbackDev = overview?.devices?.find((d) => !d.sensitiveControl) ?? overview?.devices?.[0]
    if (!fallbackDev) return
    setSceneActionsDraft((prev) => [
      ...prev,
      { deviceKey: fallbackDev.deviceKey, command: defaultCommandForDevice(fallbackDev), delaySeconds: null },
    ])
  }

  function updateSceneStepDevice(idx: number, nextDeviceKey: string) {
    const dev = deviceByKey.get(nextDeviceKey)
    setSceneActionsDraft((prev) =>
      prev.map((step, i) =>
        i === idx
          ? { deviceKey: nextDeviceKey, command: defaultCommandForDevice(dev), delaySeconds: step.delaySeconds ?? null }
          : step,
      ),
    )
  }

  function updateSceneStepCommand(idx: number, patch: Record<string, unknown>) {
    setSceneActionsDraft((prev) =>
      prev.map((step, i) =>
        i === idx ? { ...step, command: { ...step.command, ...patch } } : step,
      ),
    )
  }

  function updateSceneStepDelay(idx: number, delaySec: number | null) {
    setSceneActionsDraft((prev) =>
      prev.map((step, i) => (i === idx ? { ...step, delaySeconds: delaySec } : step)),
    )
  }

  function removeSceneStep(idx: number) {
    setSceneActionsDraft((prev) => prev.filter((_, i) => i !== idx))
  }

  async function handleSaveScene() {
    if (!sceneKeyInput.trim() || !sceneNameInput.trim()) {
      setError('请填写场景标识与场景名称')
      return
    }
    if (sceneActionsDraft.length === 0) {
      setError('请至少添加 1 步联动设备动作')
      return
    }
    try {
      const saved = await api.saveSmartHomeScene({
        sceneKey: sceneKeyInput.trim(),
        name: sceneNameInput.trim(),
        description: sceneDescInput.trim() || '自定义家庭场景',
        actions: sceneActionsDraft,
        enabled: sceneEnabledInput,
      })
      setOverview((prev) => {
        if (!prev) return prev
        const exists = prev.scenes.some((s) => s.sceneKey === saved.sceneKey)
        const nextScenes = exists
          ? prev.scenes.map((s) => (s.sceneKey === saved.sceneKey ? saved : s))
          : [...prev.scenes, saved]
        return { ...prev, scenes: nextScenes }
      })
      setSceneModalOpen(false)
      pushToast(`场景「${saved.name}」已保存`, 'success')
    } catch (e) {
      const msg = e instanceof Error ? e.message : '保存场景失败'
      setError(msg)
      pushToast(msg, 'error')
    }
  }

  async function handleResetPresetScene(sceneKey: string) {
    try {
      const restored = await api.resetSmartHomeScene(sceneKey)
      setOverview((prev) =>
        prev
          ? { ...prev, scenes: prev.scenes.map((s) => (s.sceneKey === restored.sceneKey ? restored : s)) }
          : prev,
      )
      pushToast(`系统预设「${restored.name}」已恢复默认设置`, 'info')
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '恢复默认失败', 'error')
    }
  }

  async function handleDeleteScene(sceneKey: string) {
    try {
      await api.deleteSmartHomeScene(sceneKey)
      setOverview((prev) =>
        prev ? { ...prev, scenes: prev.scenes.filter((s) => s.sceneKey !== sceneKey) } : prev,
      )
      pushToast(`已删除场景 ${sceneKey}`, 'info')
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '删除场景失败', 'error')
    }
  }

  if (loading && !overview) {
    return <div className="page-loading">正在加载智能家居中枢与虚拟 IoT 沙盒...</div>
  }

  const energy = overview?.energy
  const rooms = overview?.rooms ?? []
  const scenes = overview?.scenes ?? []
  const controllableDevices = (overview?.devices ?? []).filter((d) => !d.sensitiveControl && d.deviceType !== 'SENSOR')
  const filteredHaEntities = haEntities.filter((e) => {
    const q = haSearch.trim().toLowerCase()
    if (!q) return true
    return e.entityId.toLowerCase().includes(q) || e.friendlyName.toLowerCase().includes(q) || e.domain.toLowerCase().includes(q)
  })

  return (
    <div className="sh-page">
      <div className="sh-header-bar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 19 }}>智能家居与虚拟 IoT 控制中枢</h2>
            <span className="badge badge-virtual">
              虚拟 IoT：{energy?.virtualDeviceCount ?? 0} 台 · HA 实体：{energy?.haDeviceCount ?? 0} 台
            </span>
            <span className={`badge ${sseConnected ? 'badge-success' : 'badge-warn'}`}>
              {sseConnected ? 'SSE 实时联动已连接' : 'SSE 连接中'}
            </span>
          </div>
          <p className="page-sub" style={{ marginTop: 4 }}>
            底层遵循统一设备抽象层（虚拟 IoT 沙盒 + Home Assistant 适配器）；点击开关支持无感乐观响应与延时预约。
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={onOpen3D}>
            <Layers size={15} /> 打开 3D 数字孪生
          </button>
          {isAdmin && (
            <button type="button" className="btn-secondary" onClick={openHaModal}>
              <Server size={15} /> Home Assistant 配置 ({haConfig?.lastSyncStatus ?? 'NOT_CONFIGURED'})
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={() => void loadData()}>
            <RefreshCw size={15} /> 刷新状态
          </button>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}
      <ToastStack toasts={toasts} />

      {smartHomePending.length > 0 && (
        <div className="sh-approval-strip">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
            <ShieldAlert size={16} color="#f59e0b" />
            <span>待人工审批的高危设备控制（{smartHomePending.length} 项）</span>
          </div>
          <div className="sh-approval-list">
            {smartHomePending.map((pa) => (
              <div key={pa.id} className="sh-approval-card">
                <div>
                  <div>
                    #{pa.id} · {pa.description}
                  </div>
                  <div className="muted-xs" style={{ marginTop: 2 }}>
                    状态：{pa.status}
                    {pa.expiresAt ? ` · 有效期至 ${new Date(pa.expiresAt).toLocaleTimeString('zh-CN', { hour12: false })}` : ''}
                    {!isAdmin ? ' · 仅管理员可批准执行（成员可撤销）' : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn-xs btn-accent"
                    disabled={!isAdmin || busyKey === `pending_${pa.id}`}
                    title={!isAdmin ? '仅家庭管理员可批准高危设备控制' : '批准执行'}
                    onClick={() => void handleResolvePending(pa.id, true)}
                  >
                    {isAdmin ? '批准执行' : '仅管理员可批准'}
                  </button>
                  <button
                    type="button"
                    className="btn-xs"
                    disabled={busyKey === `pending_${pa.id}`}
                    onClick={() => void handleResolvePending(pa.id, false)}
                  >
                    {isAdmin ? '拒绝' : '撤销'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {schedules.length > 0 && (
        <div className="sh-schedule-strip">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13 }}>
            <Clock size={15} color="#38bdf8" />
            <span>待执行延时控制队列（{schedules.length} 项）</span>
          </div>
          <div className="sh-schedule-pills">
            {schedules.map((sch) => (
              <div key={sch.id} className="sh-schedule-pill">
                <span>
                  <strong>{sch.targetName}</strong> · {formatCountdown(sch.executeAt, nowMs)}后执行
                  {sch.reason ? `（${sch.reason}）` : ''}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  title="取消该延时任务"
                  onClick={() => void handleCancelSchedule(sch.id)}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 顶部关键指标卡 */}
      <div className="sh-kpi-grid">
        <div className="sh-kpi-card">
          <span className="sh-kpi-label">全屋实时总功率</span>
          <strong className="sh-kpi-value">{energy?.totalPowerWatts ?? 0} W</strong>
          <span className="muted-xs">预计日耗电 {energy?.estimatedDailyKwh ?? 0} kWh</span>
        </div>
        <div className="sh-kpi-card">
          <span className="sh-kpi-label">在线受控设备</span>
          <strong className="sh-kpi-value">
            {energy?.onlineDeviceCount ?? 0} / {overview?.devices.length ?? 0}
          </strong>
          <span className="muted-xs">覆盖 {rooms.length} 个独立空间</span>
        </div>
        <div className="sh-kpi-card">
          <span className="sh-kpi-label">HA 网关连接状态</span>
          <strong className="sh-kpi-value" style={{ fontSize: 16 }}>
            {haConfig?.enabled ? haConfig.lastSyncStatus : '未启用（虚拟模式）'}
          </strong>
          <span className="muted-xs">{haConfig?.lastSyncMessage ?? '等待管理员接入 HA'}</span>
        </div>
        <div className="sh-kpi-card">
          <span className="sh-kpi-label">异常高耗电告警</span>
          <strong className="sh-kpi-value" style={{ color: (energy?.anomalies.length ?? 0) > 0 ? '#f59e0b' : '#10b981' }}>
            {energy?.anomalies.length ?? 0} 项
          </strong>
          <span className="muted-xs">功率 ≥ 900W 自动提示</span>
        </div>
      </div>

      {/* 子导航页签 */}
      <div className="sh-subtabs">
        <button type="button" className={tab === 'devices' ? 'active' : ''} onClick={() => setTab('devices')}>
          <Cpu size={15} /> 设备控制 ({overview?.devices.length ?? 0})
        </button>
        <button type="button" className={tab === 'scenes' ? 'active' : ''} onClick={() => setTab('scenes')}>
          <Sparkles size={15} /> 场景自动化 ({scenes.length})
        </button>
        <button type="button" className={tab === 'energy' ? 'active' : ''} onClick={() => setTab('energy')}>
          <Zap size={15} /> 能源监测与日志
        </button>
        <button type="button" className={tab === 'cameras' ? 'active' : ''} onClick={() => setTab('cameras')}>
          <Camera size={15} /> 摄像头接口（预留）
        </button>
      </div>

      {tab === 'devices' && (
        <div className="sh-devices-section">
          <div className="sh-room-pills">
            <button
              type="button"
              className={`sh-room-pill ${selectedRoom === 'ALL' ? 'active' : ''}`}
              onClick={() => setSelectedRoom('ALL')}
            >
              全部房间 ({overview?.devices.length ?? 0})
            </button>
            {rooms.map((r) => (
              <button
                key={r.code}
                type="button"
                className={`sh-room-pill ${selectedRoom === r.code ? 'active' : ''}`}
                onClick={() => setSelectedRoom(r.code)}
              >
                {r.name}
              </button>
            ))}
          </div>

          <div className="sh-device-grid">
            {filteredDevices.map((dev: SmartHomeDeviceView) => (
              <div key={dev.deviceKey} className="sh-device-card">
                <DeviceControlPanel
                  device={dev}
                  busy={busyKey === dev.deviceKey}
                  onControl={handleControlDevice}
                  onSchedule={handleScheduleDevice}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'scenes' && (
        <div className="sh-scenes-section">
          <div className="card-row" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <span className="muted-xs">支持修改任意预设或自定义场景的多设备参数与单步延时；可一键创建健康护眼/舒睡场景</span>
            {isAdmin && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn-secondary" onClick={openCreateSceneModal}>
                  <Plus size={14} /> 新建自定义场景
                </button>
              </div>
            )}
          </div>
          <div className="sh-scene-grid">
            {scenes.map((sc) => (
              <div
                key={sc.sceneKey}
                className={`sh-scene-card ${sc.sceneKey === 'esports_mode' ? 'sh-scene-highlight' : ''}`}
              >
                <div className="card-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {sc.sceneKey === 'esports_mode' ? <Gamepad2 size={18} color="#38bdf8" /> : <Home size={18} color="#60a5fa" />}
                    <strong>{sc.name}</strong>
                    {sc.systemPreset ? (
                      <span className="badge">系统预设</span>
                    ) : (
                      <span className="badge badge-success">自定义</span>
                    )}
                    {!sc.enabled && <span className="badge badge-warn">已停用</span>}
                  </div>
                  {isAdmin && (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        title="编辑场景设置"
                        onClick={() => openEditSceneModal(sc)}
                      >
                        <Edit3 size={14} />
                      </button>
                      {sc.systemPreset ? (
                        <button
                          type="button"
                          className="icon-btn"
                          title="恢复系统预设默认"
                          onClick={() => void handleResetPresetScene(sc.sceneKey)}
                        >
                          <RotateCcw size={14} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn"
                          title="删除场景"
                          onClick={() => void handleDeleteScene(sc.sceneKey)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <p className="muted-xs" style={{ margin: '8px 0 12px', lineHeight: 1.5 }}>
                  {sc.description}
                </p>
                <div className="card-row">
                  <span className="muted-xs">包含 {sc.actions.length} 步设备联动</span>
                  <button
                    type="button"
                    className="btn-sm btn-accent"
                    disabled={!sc.enabled || busyKey === sc.sceneKey}
                    onClick={() => void handleActivateScene(sc)}
                  >
                    {busyKey === sc.sceneKey ? '执行中...' : '立即执行'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'energy' && energy && (
        <div className="sh-energy-grid">
          <div className="sh-panel-card" style={{ gridColumn: '1 / -1' }}>
            <h3 style={{ marginTop: 0, fontSize: 15 }}>全屋用电总览与品类占比</h3>
            <EnergyDonutCard
              devices={overview?.devices ?? []}
              totalPowerWatts={energy.totalPowerWatts}
              estimatedDailyKwh={energy.estimatedDailyKwh}
              estimatedMonthlyCostRmb={energy.estimatedMonthlyCostRmb}
            />
          </div>
          <div className="sh-panel-card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>分房间实时功率分布</h3>
            <div className="sh-bar-list">
              {energy.byRoom.map((rm) => {
                const maxW = Math.max(100, energy.byRoom[0]?.powerWatts || 100)
                const pct = Math.min(100, Math.round((rm.powerWatts / maxW) * 100))
                return (
                  <div key={rm.roomCode} className="sh-bar-item">
                    <div className="card-row">
                      <span>{rm.roomName}</span>
                      <span>
                        <strong>{rm.powerWatts} W</strong> ({rm.activeDevices} 台运行)
                      </span>
                    </div>
                    <div className="sh-bar-track">
                      <div className="sh-bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="sh-panel-card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>异常耗电提醒与设备功耗排行</h3>
            {energy.anomalies.length === 0 ? (
              <div className="muted-xs" style={{ marginBottom: 12 }}>当前无异常高耗电设备。</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {energy.anomalies.map((a) => (
                  <div key={a.deviceKey} className="sh-alert-box">
                    <strong>[{a.level}] {a.deviceName}</strong>：{a.reason}
                  </div>
                ))}
              </div>
            )}
            <div className="sh-log-list">
              {energy.topDevices.map((d) => (
                <div key={d.deviceKey} className="card-row sh-log-row">
                  <span>{d.name}</span>
                  <span>
                    <strong>{d.powerWatts} W</strong>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="sh-panel-card" style={{ gridColumn: '1 / -1' }}>
            <h3 style={{ marginTop: 0, fontSize: 15 }}>
              <Activity size={15} style={{ marginRight: 6 }} />
              近期设备控制与状态变更审计（最近 {energy.recentLogs.length} 条）
            </h3>
            <div className="sh-log-list">
              {energy.recentLogs.length === 0 ? (
                <div className="muted-xs">暂无操作记录，试着在控制台或 3D 场景操作任意设备。</div>
              ) : (
                energy.recentLogs.map((l) => (
                  <div key={l.id} className="card-row sh-log-row">
                    <span>
                      <span className="badge" style={{ marginRight: 6 }}>{l.source}</span>
                      <strong>{l.deviceKey}</strong> · <code>{l.command}</code>
                    </span>
                    <span className="muted-xs">
                      {l.username ?? 'system'} · {l.powerWatts} W · {new Date(l.createdAt).toLocaleString('zh-CN', { hour12: false })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'cameras' && (
        <div className="sh-camera-grid">
          {cameras.map((cam) => (
            <div key={cam.deviceKey} className="sh-panel-card">
              <div className="card-row">
                <strong>{cam.name}</strong>
                <span className="badge badge-warn">{cam.streamStatus}</span>
              </div>
              <div className="sh-camera-placeholder">
                <Camera size={28} color="#64748b" />
                <div>RTSP / go2rtc / Frigate 实时画面接口已预留</div>
                <div className="muted-xs">当前无真实摄像头硬件与视频流（严格遵守不造假原则）</div>
              </div>
              <p className="muted-xs" style={{ margin: '8px 0 0' }}>{cam.integrationHint}</p>
              <p className="muted-xs" style={{ margin: '4px 0 0' }}>{cam.rtspNote}</p>
            </div>
          ))}
        </div>
      )}

      {haModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-card modal-card-wide">
            <h3 style={{ marginTop: 0 }}>Home Assistant 底层中枢与实体家电接入（仅 ADMIN）</h3>
            <p className="muted-xs">
              Long-Lived Access Token 使用后端 AES-GCM 加密托管，永不回显至前端。后期购买新家电后，按下方 4 步即可一键接管：
            </p>
            <div className="ha-guide-box">
              <div>1. 购买支持 Matter / Zigbee / 米家（Xiaomi Home）或 Aqara 的家电并在 Home Assistant 配网；</div>
              <div>2. 在 HA 左下角头像 →「安全」→ 生成「长期访问令牌」，填入下方并保存；</div>
              <div>3. 点击「测试连接」验证连通性；</div>
              <div>4. 点击「发现 HA 实体」拉取新家电，选择所属房间后一键绑定即可。</div>
            </div>
            <label className="field">
              <span>Home Assistant URL（例如 http://192.168.1.50:8123）</span>
              <input value={haBaseUrl} onChange={(e) => setHaBaseUrl(e.target.value)} placeholder="http://192.168.1.50:8123" />
            </label>
            <label className="field">
              <span>
                Long-Lived Access Token {haConfig?.hasToken ? `（已托管：${haConfig.tokenMask}，留空保持不变）` : ''}
              </span>
              <input
                type="password"
                value={haToken}
                onChange={(e) => setHaToken(e.target.value)}
                placeholder="输入新的长效访问令牌"
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 13 }}>
              <input type="checkbox" checked={haEnabled} onChange={(e) => setHaEnabled(e.target.checked)} />
              启用 Home Assistant 真实设备适配器
            </label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap', marginBottom: 12 }}>
              <button type="button" className="btn-secondary" disabled={haBusy} onClick={() => void handleTestHa()}>
                测试连接
              </button>
              <button type="button" className="btn-secondary" disabled={haBusy} onClick={() => void handleSyncHa()}>
                同步实体状态
              </button>
              <button type="button" className="btn-secondary" disabled={haBusy} onClick={() => void handleDiscoverHaEntities()}>
                <Link2 size={14} /> 发现 HA 实体
              </button>
              <button type="button" className="btn-primary" style={{ width: 'auto' }} disabled={haBusy} onClick={() => void handleSaveHa()}>
                保存配置
              </button>
              <button type="button" className="btn-secondary" onClick={() => setHaModalOpen(false)}>
                关闭
              </button>
            </div>

            {haEntities.length > 0 && (
              <div className="ha-entity-discover">
                <div className="card-row" style={{ marginBottom: 8 }}>
                  <strong>发现可接入 HA 实体（{filteredHaEntities.length}）</strong>
                  <input
                    value={haSearch}
                    onChange={(e) => setHaSearch(e.target.value)}
                    placeholder="筛选 entity_id 或名称..."
                    style={{ maxWidth: 220 }}
                  />
                </div>
                <div className="ha-entity-list">
                  {filteredHaEntities.map((ent) => (
                    <div key={ent.entityId} className="ha-entity-row">
                      <div>
                        <div>
                          <strong>{ent.friendlyName}</strong> <span className="badge">{ent.domain}</span>
                        </div>
                        <div className="muted-xs">
                          <code>{ent.entityId}</code> · 当前：{ent.state}
                          {ent.alreadyBound && ` · 已绑定(${ent.boundDeviceKey})`}
                        </div>
                      </div>
                      {!ent.alreadyBound ? (
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <select
                            value={haBindRoomMap[ent.entityId] ?? 'living_room'}
                            onChange={(e) => setHaBindRoomMap((prev) => ({ ...prev, [ent.entityId]: e.target.value }))}
                          >
                            {rooms.map((r) => (
                              <option key={r.code} value={r.code}>{r.name}</option>
                            ))}
                          </select>
                          <button type="button" className="btn-xs btn-accent" disabled={haBusy} onClick={() => void handleBindHaEntity(ent)}>
                            绑定接入
                          </button>
                        </div>
                      ) : (
                        <span className="badge badge-success">已接入</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {sceneModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-card modal-card-wide">
            <div className="card-row" style={{ marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>{editingSceneMode === 'edit' ? `修改场景设置：${sceneNameInput}` : '新建自定义家庭场景'}</h3>
              {editingSceneMode === 'create' && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="btn-xs" onClick={() => applyHealthSceneTemplate('eye_care')}>
                    套用「护眼学习」模板
                  </button>
                  <button type="button" className="btn-xs" onClick={() => applyHealthSceneTemplate('healthy_sleep')}>
                    套用「健康舒睡」模板
                  </button>
                </div>
              )}
            </div>
            <div className="scene-meta-grid">
              <label className="field">
                <span>场景标识（英文/数字/下划线）</span>
                <input
                  value={sceneKeyInput}
                  disabled={editingSceneMode === 'edit'}
                  onChange={(e) => setSceneKeyInput(e.target.value)}
                  placeholder="health_eye_care"
                />
              </label>
              <label className="field">
                <span>场景名称</span>
                <input value={sceneNameInput} onChange={(e) => setSceneNameInput(e.target.value)} placeholder="健康护眼模式" />
              </label>
            </div>
            <label className="field">
              <span>场景描述</span>
              <input value={sceneDescInput} onChange={(e) => setSceneDescInput(e.target.value)} placeholder="调节灯光亮度与空调温度..." />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 13 }}>
              <input type="checkbox" checked={sceneEnabledInput} onChange={(e) => setSceneEnabledInput(e.target.checked)} />
              启用该场景
            </label>

            <div className="card-row" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>联动设备动作序列（{sceneActionsDraft.length} 步）</strong>
              <button type="button" className="btn-xs btn-accent" onClick={addSceneStep}>
                <Plus size={12} /> 添加联动设备
              </button>
            </div>

            <div className="scene-steps-list">
              {sceneActionsDraft.map((step, idx) => {
                const dev = deviceByKey.get(step.deviceKey)
                const dtype = dev?.deviceType.toUpperCase() ?? 'SWITCH'
                const cmd = step.command ?? {}
                return (
                  <div key={`${step.deviceKey}_${idx}`} className="scene-step-row">
                    <select
                      value={step.deviceKey}
                      onChange={(e) => updateSceneStepDevice(idx, e.target.value)}
                    >
                      {controllableDevices.map((d) => (
                        <option key={d.deviceKey} value={d.deviceKey}>
                          {d.name} ({d.deviceKey})
                        </option>
                      ))}
                    </select>

                    <div className="scene-step-params">
                      {dtype === 'CURTAIN' ? (
                        <label className="scene-inline-field">
                          <span>开合 %</span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={Number(cmd.position ?? 100)}
                            onChange={(e) => updateSceneStepCommand(idx, { position: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                            style={{ width: 64 }}
                          />
                        </label>
                      ) : (
                        <label className="scene-inline-field">
                          <input
                            type="checkbox"
                            checked={Boolean(cmd.power ?? true)}
                            onChange={(e) => updateSceneStepCommand(idx, { power: e.target.checked })}
                          />
                          <span>{Boolean(cmd.power ?? true) ? '开启' : '关闭'}</span>
                        </label>
                      )}

                      {dtype === 'LIGHT' && Boolean(cmd.power ?? true) && (
                        <>
                          <label className="scene-inline-field">
                            <span>亮度%</span>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={Number(cmd.brightness ?? 80)}
                              onChange={(e) => updateSceneStepCommand(idx, { brightness: Math.max(1, Math.min(100, Number(e.target.value) || 80)) })}
                              style={{ width: 58 }}
                            />
                          </label>
                          <label className="scene-inline-field">
                            <span>色温K</span>
                            <input
                              type="number"
                              min={2700}
                              max={6500}
                              step={100}
                              value={Number(cmd.colorTemp ?? 4000)}
                              onChange={(e) => updateSceneStepCommand(idx, { colorTemp: Number(e.target.value) || 4000 })}
                              style={{ width: 68 }}
                            />
                          </label>
                        </>
                      )}

                      {dtype === 'AC' && Boolean(cmd.power ?? true) && (
                        <>
                          <select
                            value={String(cmd.mode ?? 'cool')}
                            onChange={(e) => updateSceneStepCommand(idx, { mode: e.target.value })}
                          >
                            <option value="cool">制冷</option>
                            <option value="heat">制热</option>
                            <option value="fan">送风</option>
                            <option value="dry">除湿</option>
                          </select>
                          <label className="scene-inline-field">
                            <span>°C</span>
                            <input
                              type="number"
                              min={16}
                              max={30}
                              value={Number(cmd.targetTemp ?? 25)}
                              onChange={(e) => updateSceneStepCommand(idx, { targetTemp: Math.max(16, Math.min(30, Number(e.target.value) || 25)) })}
                              style={{ width: 54 }}
                            />
                          </label>
                        </>
                      )}

                      <label className="scene-inline-field" title="可选延时秒数（留空或 0 表示立即执行）">
                        <span>延时(秒)</span>
                        <input
                          type="number"
                          min={0}
                          max={86400}
                          value={step.delaySeconds ?? 0}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0
                            updateSceneStepDelay(idx, val > 0 ? val : null)
                          }}
                          style={{ width: 66 }}
                        />
                      </label>
                    </div>

                    <button type="button" className="icon-btn" title="移除该步骤" onClick={() => removeSceneStep(idx)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                )
              })}
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
              <button type="button" className="btn-secondary" onClick={() => setSceneModalOpen(false)}>
                取消
              </button>
              <button type="button" className="btn-primary" style={{ width: 'auto' }} onClick={() => void handleSaveScene()}>
                保存场景设置
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
