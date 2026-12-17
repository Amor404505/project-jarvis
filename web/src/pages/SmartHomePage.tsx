import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Camera,
  CheckCircle2,
  Cpu,
  Gamepad2,
  Home,
  Layers,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react'
import { api, subscribeSmartHomeEvents } from '../api'
import { DeviceControlPanel } from '../components/DeviceControlPanel'
import { EnergyDonutCard } from '../components/EnergyDonutCard'
import type {
  CameraDeviceView,
  HaConfigView,
  PendingAction,
  SmartHomeDeviceView,
  SmartHomeOverviewView,
  SmartHomeSceneView,
} from '../types'

interface SmartHomePageProps {
  userRole: string
  pendingActions: PendingAction[]
  onPendingActionsChanged: () => Promise<void>
  onOpen3D: () => void
}

type SmartHomeTab = 'devices' | 'scenes' | 'energy' | 'cameras'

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
  const [selectedRoom, setSelectedRoom] = useState<string>('ALL')
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sseConnected, setSseConnected] = useState(false)

  // HA 配置弹窗
  const [haModalOpen, setHaModalOpen] = useState(false)
  const [haConfig, setHaConfig] = useState<HaConfigView | null>(null)
  const [haBaseUrl, setHaBaseUrl] = useState('')
  const [haToken, setHaToken] = useState('')
  const [haEnabled, setHaEnabled] = useState(false)
  const [haBusy, setHaBusy] = useState(false)

  // 新建自定义场景弹窗
  const [sceneModalOpen, setSceneModalOpen] = useState(false)
  const [newSceneKey, setNewSceneKey] = useState('')
  const [newSceneName, setNewSceneName] = useState('')
  const [newSceneDesc, setNewSceneDesc] = useState('')
  const [newSceneDeviceKey, setNewSceneDeviceKey] = useState('living_main_light')
  const [newScenePower, setNewScenePower] = useState(true)

  const loadData = useCallback(async () => {
    try {
      const [ov, cams] = await Promise.all([api.smartHomeOverview(), api.smartHomeCameras()])
      setOverview(ov)
      setCameras(cams)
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
      (evtName) => {
        if (
          evtName === 'device_updated' ||
          evtName === 'scene_activated' ||
          evtName === 'ha_synced' ||
          evtName === 'approval_required'
        ) {
          void loadData()
        }
      },
      (connected) => setSseConnected(connected),
    )
    return unsub
  }, [loadData])

  const smartHomePending = useMemo(
    () => pendingActions.filter((p) => p.actionType === 'SMART_HOME_SENSITIVE_CONTROL'),
    [pendingActions],
  )

  const filteredDevices = useMemo(() => {
    const devs = overview?.devices ?? []
    if (selectedRoom === 'ALL') return devs
    return devs.filter((d) => d.roomCode === selectedRoom)
  }, [overview, selectedRoom])

  async function handleControlDevice(deviceKey: string, command: Record<string, unknown>) {
    setBusyKey(deviceKey)
    setError(null)
    setNotice(null)
    try {
      const res = await api.controlSmartHomeDevice(deviceKey, command, 'WEB_UI')
      setNotice(res.message)
      await Promise.all([loadData(), onPendingActionsChanged()])
    } catch (e) {
      setError(e instanceof Error ? e.message : '设备控制失败')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleActivateScene(scene: SmartHomeSceneView) {
    setBusyKey(scene.sceneKey)
    setError(null)
    setNotice(null)
    try {
      const res = await api.activateSmartHomeScene(scene.sceneKey, 'WEB_UI')
      const extra = res.notices.length > 0 ? `（${res.notices.join('；')}）` : ''
      setNotice(`场景「${res.sceneName}」已执行 ${res.executedCount}/${res.totalActions} 项动作${extra}`)
      await Promise.all([loadData(), onPendingActionsChanged()])
    } catch (e) {
      setError(e instanceof Error ? e.message : '场景执行失败')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleResolvePending(id: number, approve: boolean) {
    setBusyKey(`pending_${id}`)
    try {
      await api.resolveAction(id, approve)
      setNotice(approve ? `已批准敏感家居操作 #${id}，设备已执行` : `已拒绝敏感家居操作 #${id}`)
      await Promise.all([loadData(), onPendingActionsChanged()])
    } catch (e) {
      setError(e instanceof Error ? e.message : '审批处理失败')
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
      setNotice('Home Assistant 配置已安全加密保存（Token 仅后端托管）')
      await loadData()
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存 HA 配置失败')
    } finally {
      setHaBusy(false)
    }
  }

  async function handleTestHa() {
    setHaBusy(true)
    try {
      const res = await api.testSmartHomeHa()
      setNotice(`HA 探测 [${res.status}]：${res.message}`)
      await loadData()
    } catch (e) {
      setError(e instanceof Error ? e.message : '测试 HA 连接失败')
    } finally {
      setHaBusy(false)
    }
  }

  async function handleSyncHa() {
    setHaBusy(true)
    try {
      const res = await api.syncSmartHomeHa()
      setNotice(res.message)
      await loadData()
    } catch (e) {
      setError(e instanceof Error ? e.message : '同步 HA 状态失败')
    } finally {
      setHaBusy(false)
    }
  }

  async function handleCreateCustomScene() {
    if (!newSceneKey.trim() || !newSceneName.trim()) {
      setError('请填写场景标识与场景名称')
      return
    }
    try {
      await api.saveSmartHomeScene({
        sceneKey: newSceneKey.trim(),
        name: newSceneName.trim(),
        description: newSceneDesc.trim() || '自定义家庭场景',
        actions: [{ deviceKey: newSceneDeviceKey, command: { power: newScenePower } }],
        enabled: true,
      })
      setSceneModalOpen(false)
      setNewSceneKey('')
      setNewSceneName('')
      setNewSceneDesc('')
      setNotice('自定义场景已保存')
      await loadData()
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存场景失败')
    }
  }

  async function handleDeleteScene(sceneKey: string) {
    try {
      await api.deleteSmartHomeScene(sceneKey)
      setNotice(`已删除场景 ${sceneKey}`)
      await loadData()
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除场景失败')
    }
  }

  if (loading && !overview) {
    return <div className="page-loading">正在加载智能家居中枢与虚拟 IoT 沙盒...</div>
  }

  const energy = overview?.energy
  const rooms = overview?.rooms ?? []
  const scenes = overview?.scenes ?? []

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
            底层遵循统一设备抽象层（虚拟 IoT 沙盒 + Home Assistant 适配器）；真实硬件采购就位后可零改上层逻辑无缝切换。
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
      {notice && (
        <div className="notice-banner">
          <CheckCircle2 size={15} />
          <span>{notice}</span>
        </div>
      )}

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
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'scenes' && (
        <div className="sh-scenes-section">
          <div className="card-row" style={{ marginBottom: 12 }}>
            <span className="muted-xs">预设 8 大生活与电竞房联动场景，支持一键批量下发并自动跳过/拦截敏感设备</span>
            {isAdmin && (
              <button type="button" className="btn-secondary" onClick={() => setSceneModalOpen(true)}>
                <Plus size={14} /> 新建自定义场景
              </button>
            )}
          </div>
          <div className="sh-scene-grid">
            {scenes.map((sc) => (
              <div
                key={sc.sceneKey}
                className={`sh-scene-card ${sc.sceneKey === 'esports_mode' ? 'sh-scene-highlight' : ''}`}
              >
                <div className="card-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {sc.sceneKey === 'esports_mode' ? <Gamepad2 size={18} color="#38bdf8" /> : <Home size={18} color="#60a5fa" />}
                    <strong>{sc.name}</strong>
                    {sc.systemPreset ? (
                      <span className="badge">系统预设</span>
                    ) : (
                      <span className="badge badge-success">自定义</span>
                    )}
                  </div>
                  {!sc.systemPreset && isAdmin && (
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
                <p className="muted-xs" style={{ margin: '8px 0 12px', lineHeight: 1.5 }}>
                  {sc.description}
                </p>
                <div className="card-row">
                  <span className="muted-xs">包含 {sc.actions.length} 步设备联动</span>
                  <button
                    type="button"
                    className="btn-sm btn-accent"
                    disabled={busyKey === sc.sceneKey}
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
          <div className="modal-card">
            <h3 style={{ marginTop: 0 }}>Home Assistant 底层中枢接入配置（仅 ADMIN）</h3>
            <p className="muted-xs">
              Long-Lived Access Token 使用后端 AES-GCM 加密托管，永不回显至前端。未启用时默认运行虚拟 IoT 沙盒。
            </p>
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
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, fontSize: 13 }}>
              <input type="checkbox" checked={haEnabled} onChange={(e) => setHaEnabled(e.target.checked)} />
              启用 Home Assistant 真实设备适配器
            </label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" disabled={haBusy} onClick={() => void handleTestHa()}>
                测试连接
              </button>
              <button type="button" className="btn-secondary" disabled={haBusy} onClick={() => void handleSyncHa()}>
                同步实体状态
              </button>
              <button type="button" className="btn-secondary" onClick={() => setHaModalOpen(false)}>
                关闭
              </button>
              <button type="button" className="btn-primary" style={{ width: 'auto' }} disabled={haBusy} onClick={() => void handleSaveHa()}>
                保存配置
              </button>
            </div>
          </div>
        </div>
      )}

      {sceneModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h3 style={{ marginTop: 0 }}>新建自定义场景</h3>
            <label className="field">
              <span>场景标识（英文/数字/下划线）</span>
              <input value={newSceneKey} onChange={(e) => setNewSceneKey(e.target.value)} placeholder="night_reading" />
            </label>
            <label className="field">
              <span>场景名称</span>
              <input value={newSceneName} onChange={(e) => setNewSceneName(e.target.value)} placeholder="夜读模式" />
            </label>
            <label className="field">
              <span>描述</span>
              <input value={newSceneDesc} onChange={(e) => setNewSceneDesc(e.target.value)} placeholder="开启书房氛围灯" />
            </label>
            <label className="field">
              <span>联动设备</span>
              <select value={newSceneDeviceKey} onChange={(e) => setNewSceneDeviceKey(e.target.value)}>
                {(overview?.devices ?? []).map((d) => (
                  <option key={d.deviceKey} value={d.deviceKey}>
                    {d.name} ({d.deviceKey})
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, fontSize: 13 }}>
              <input type="checkbox" checked={newScenePower} onChange={(e) => setNewScenePower(e.target.checked)} />
              目标电源状态：开启
            </label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn-secondary" onClick={() => setSceneModalOpen(false)}>
                取消
              </button>
              <button type="button" className="btn-primary" style={{ width: 'auto' }} onClick={() => void handleCreateCustomScene()}>
                保存场景
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
