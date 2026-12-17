import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Bell,
  Camera,
  Lock,
  Mic,
  Power,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unlock,
  Zap,
} from 'lucide-react'
import { api, subscribeSmartHomeEvents } from '../api'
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
  const [selectedRoom, setSelectedRoom] = useState<string>('ALL')
  const [touchLocked, setTouchLocked] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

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
      (evt) => {
        if (evt === 'device_updated' || evt === 'scene_activated' || evt === 'ha_synced') {
          void loadAll()
        }
      },
      () => {}
    )
    return unsub
  }, [loadAll])

  const devices: SmartHomeDeviceView[] = overview?.devices ?? []
  const scenes: SmartHomeSceneView[] = overview?.scenes ?? []
  const roomNameMap = useMemo(() => {
    const map: Record<string, string> = {}
    for (const r of overview?.rooms ?? []) {
      map[r.code] = r.name
    }
    return map
  }, [overview])

  const rooms = useMemo(
    () => ['ALL', ...Array.from(new Set(devices.map((d) => d.roomCode || 'OTHER')))],
    [devices]
  )
  const visibleDevices = useMemo(
    () =>
      selectedRoom === 'ALL'
        ? devices
        : devices.filter((d) => (d.roomCode || 'OTHER') === selectedRoom),
    [devices, selectedRoom]
  )

  const isDeviceOn = (d: SmartHomeDeviceView) => Boolean(d.state?.power ?? d.state?.on)
  const onlineCount = devices.filter((d) => d.online).length
  const activeCount = devices.filter((d) => d.online && isDeviceOn(d)).length

  async function toggleDevice(device: SmartHomeDeviceView) {
    if (touchLocked || isChild) return
    setBusyKey(device.deviceKey)
    try {
      const res = await api.controlSmartHomeDevice(
        device.deviceKey,
        { power: !isDeviceOn(device) },
        'CONTROL_PANEL'
      )
      if (res.requiresApproval || res.pendingActionId) {
        await onPendingActionsChanged()
      }
      setNotice(res.message || `${device.name} 已切换`)
      await loadAll()
    } catch (e) {
      setError(e instanceof Error ? e.message : '设备控制失败')
    } finally {
      setBusyKey(null)
    }
  }

  async function triggerScene(scene: SmartHomeSceneView) {
    if (touchLocked || isChild) return
    setBusyKey(scene.sceneKey)
    try {
      const res = await api.activateSmartHomeScene(scene.sceneKey, 'CONTROL_PANEL')
      if (res.pendingApprovalCount > 0) {
        await onPendingActionsChanged()
      }
      setNotice(res.notices?.[0] || `已执行场景：${res.sceneName || scene.name}`)
      await loadAll()
    } catch (e) {
      setError(e instanceof Error ? e.message : '场景执行失败')
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="cp-shell" data-testid="control-panel-root">
      <header className="cp-topbar">
        <div className="cp-brand">
          <Activity size={24} />
          <div>
            <h1>玄关家庭中控屏</h1>
            <small>
              全屋在线 {onlineCount}/{devices.length} · 开启 {activeCount} · 待审批 {pendingActions.length}
            </small>
          </div>
        </div>
        <div className="cp-top-actions">
          <button type="button" className="cp-big-btn accent" onClick={onOpenVoiceChat}>
            <Mic size={20} />
            <span>AI 语音入口</span>
          </button>
          <button
            type="button"
            className={`cp-big-btn ${touchLocked ? 'warn' : ''}`}
            onClick={() => setTouchLocked((v) => !v)}
          >
            {touchLocked ? <Lock size={20} /> : <Unlock size={20} />}
            <span>{touchLocked ? '触控已锁定' : '触控保护'}</span>
          </button>
          <button type="button" className="cp-big-btn" onClick={() => void loadAll()}>
            <RefreshCw size={20} />
            <span>同步</span>
          </button>
        </div>
      </header>

      {notice && <div className="cp-banner ok">{notice}</div>}
      {error && <div className="cp-banner err">{error}</div>}
      {isChild && (
        <div className="cp-banner warn">
          当前账号为儿童角色（CHILD）：家居敏感与电源控制已自动只读锁定。
        </div>
      )}

      <div className="cp-grid-main">
        <aside className="cp-left-rail">
          <h2>房间导航</h2>
          <div className="cp-room-buttons">
            {rooms.map((code) => (
              <button
                key={code}
                type="button"
                className={`cp-room-btn ${selectedRoom === code ? 'active' : ''}`}
                onClick={() => setSelectedRoom(code)}
              >
                {code === 'ALL' ? '全屋总览' : roomNameMap[code] || code}
              </button>
            ))}
          </div>
        </aside>

        <section className="cp-center-stage">
          <div className="cp-section-block">
            <h2>
              <Sparkles size={18} /> 一键家庭场景
            </h2>
            <div className="cp-scene-row">
              {scenes.map((sc) => (
                <button
                  key={sc.sceneKey}
                  type="button"
                  className="cp-scene-tile"
                  disabled={touchLocked || isChild || busyKey === sc.sceneKey || !sc.enabled}
                  onClick={() => void triggerScene(sc)}
                >
                  <strong>{sc.name}</strong>
                  <small>{sc.description}</small>
                </button>
              ))}
            </div>
          </div>

          <div className="cp-section-block">
            <h2>设备触控面板（{visibleDevices.length}）</h2>
            <div className="cp-device-grid">
              {visibleDevices.map((dev) => {
                const powerOn = isDeviceOn(dev)
                const temp = dev.state?.targetTemp ?? dev.state?.temperature
                const bright = dev.state?.brightness
                return (
                  <button
                    key={dev.deviceKey}
                    type="button"
                    className={`cp-device-tile ${powerOn ? 'on' : 'off'} ${!dev.online ? 'offline' : ''}`}
                    disabled={touchLocked || isChild || !dev.online || busyKey === dev.deviceKey}
                    onClick={() => void toggleDevice(dev)}
                  >
                    <div className="cp-tile-head">
                      <span>{roomNameMap[dev.roomCode] || dev.roomCode}</span>
                      <Power size={20} />
                    </div>
                    <strong>{dev.name}</strong>
                    <small>
                      {!dev.online ? '离线' : powerOn ? '运行中' : '待机'}
                      {temp != null ? ` · ${String(temp)}°C` : ''}
                      {bright != null ? ` · ${String(bright)}%` : ''}
                    </small>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        <aside className="cp-right-rail">
          <div className="cp-widget">
            <h3>
              <Zap size={18} /> 全屋能源看板
            </h3>
            <p className="cp-kpi">{energy ? `${Math.round(energy.totalPowerWatts)} W` : '—'}</p>
            <small>
              今日累计 {energy?.estimatedDailyKwh ?? '—'} kWh ·{' '}
              {energySimulated ? '模拟估算数据（未接入真实电表）' : '实时监测'}
            </small>
          </div>

          <div className="cp-widget">
            <h3>
              <Camera size={18} /> 安防摄像头预留（{cameras.length}）
            </h3>
            {cameras.slice(0, 3).map((c) => (
              <div key={c.deviceKey} className="cp-list-item">
                <span>{c.name}</span>
                <span className="badge">{c.streamStatus || 'RESERVED'}</span>
              </div>
            ))}
            {cameras.length === 0 && <small>等待后续接入 RTSP / Frigate 视频流</small>}
          </div>

          <div className="cp-widget">
            <h3>
              <Bell size={18} /> 家庭通知
            </h3>
            {notifications.slice(0, 4).map((n) => (
              <div key={n.id} className="cp-list-item">
                <strong>{n.title}</strong>
                <small>{n.content}</small>
              </div>
            ))}
            {notifications.length === 0 && (
              <small>
                <ShieldCheck size={14} /> 暂无未读家庭通知
              </small>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
