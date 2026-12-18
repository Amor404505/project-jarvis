import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, Lock, Power, ShieldAlert, Unlock } from 'lucide-react'
import type { SmartHomeDeviceView } from '../types'

interface DeviceControlPanelProps {
  device: SmartHomeDeviceView
  busy?: boolean
  onControl: (deviceKey: string, command: Record<string, unknown>) => Promise<void>
  onSchedule?: (deviceKey: string, command: Record<string, unknown>, delaySeconds: number, reason: string) => Promise<void>
}

export function DeviceControlPanel({ device, busy = false, onControl, onSchedule }: DeviceControlPanelProps) {
  const st = device.state ?? {}
  const type = device.deviceType.toUpperCase()
  const [localBrightness, setLocalBrightness] = useState<number>(Number(st.brightness ?? 80))
  const [localColorTemp, setLocalColorTemp] = useState<number>(Number(st.colorTemp ?? 4000))
  const [localTemp, setLocalTemp] = useState<number>(Number(st.targetTemp ?? 24))
  const [localCurtain, setLocalCurtain] = useState<number>(Number(st.position ?? 50))
  const [localVolume, setLocalVolume] = useState<number>(Number(st.volume ?? 28))
  const [delayOpen, setDelayOpen] = useState(false)
  const [delayMinutes, setDelayMinutes] = useState<number>(15)
  const [delayPower, setDelayPower] = useState<boolean>(!Boolean(st.power))

  useEffect(() => {
    setLocalBrightness(Number(st.brightness ?? 80))
    setLocalColorTemp(Number(st.colorTemp ?? 4000))
    setLocalTemp(Number(st.targetTemp ?? 24))
    setLocalCurtain(Number(st.position ?? 50))
    setLocalVolume(Number(st.volume ?? 28))
    setDelayPower(!Boolean(st.power))
  }, [device.deviceKey, st.brightness, st.colorTemp, st.targetTemp, st.position, st.volume, st.power])

  const isOn = Boolean(st.power)
  const controlDisabled = busy || !device.online || !device.enabled
  const supportsDelay =
    Boolean(onSchedule) &&
    !device.sensitiveControl &&
    type !== 'SENSOR' &&
    type !== 'CAMERA' &&
    type !== 'DOOR_LOCK' &&
    type !== 'POWER_METER'

  return (
    <div className="sh-control-panel">
      <div className="sh-control-head">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 15 }}>{device.name}</strong>
            <span className={`badge ${device.isVirtual ? 'badge-virtual' : 'badge-ha'}`}>
              {device.isVirtual ? '虚拟 IoT 设备' : 'HA 实体'}
            </span>
            {device.sensitiveControl && (
              <span className="badge badge-warn">
                <ShieldAlert size={11} style={{ marginRight: 3 }} />
                需审批
              </span>
            )}
          </div>
          <div className="sh-meta-line">
            <span>标识：{device.deviceKey}</span>
            <span> · </span>
            <span>实时功率：{device.powerWatts} W</span>
            <span> · </span>
            <span>{device.online ? '在线' : '离线'}</span>
          </div>
        </div>
      </div>

      {(!device.online || !device.enabled) && (
        <div className="sh-notice-inline" style={{ marginBottom: 8 }}>
          <AlertTriangle size={14} />
          <span>{!device.enabled ? '设备已停用，控制已禁用' : '设备当前离线，控制已禁用'}</span>
        </div>
      )}

      {type === 'LIGHT' && (
        <div className="sh-controls-body">
          <div className="sh-row">
            <span>电源状态：{isOn ? '已开启' : '已关闭'}</span>
            <button
              type="button"
              className={`btn-sm ${isOn ? 'btn-accent' : ''}`}
              disabled={controlDisabled}
              onClick={() => void onControl(device.deviceKey, { power: !isOn })}
            >
              <Power size={13} /> {isOn ? '关灯' : '开灯'}
            </button>
          </div>
          <label className="sh-slider-row">
            <span>亮度：{localBrightness}%</span>
            <div className="sh-slider-ctrl">
              <input
                type="range"
                min={1}
                max={100}
                value={localBrightness}
                disabled={controlDisabled}
                onChange={(e) => setLocalBrightness(Number(e.target.value))}
                onMouseUp={() =>
                  void onControl(device.deviceKey, { power: true, brightness: localBrightness })
                }
                onTouchEnd={() =>
                  void onControl(device.deviceKey, { power: true, brightness: localBrightness })
                }
              />
              <button
                type="button"
                className="btn-xs"
                disabled={controlDisabled}
                onClick={() =>
                  void onControl(device.deviceKey, { power: true, brightness: localBrightness })
                }
              >
                应用
              </button>
            </div>
          </label>
          <label className="sh-slider-row">
            <span>色温：{localColorTemp}K</span>
            <div className="sh-slider-ctrl">
              <input
                type="range"
                className="sh-kelvin-slider"
                min={2700}
                max={6500}
                step={100}
                value={localColorTemp}
                disabled={controlDisabled}
                onChange={(e) => setLocalColorTemp(Number(e.target.value))}
                onMouseUp={() =>
                  void onControl(device.deviceKey, { power: true, colorTemp: localColorTemp })
                }
                onTouchEnd={() =>
                  void onControl(device.deviceKey, { power: true, colorTemp: localColorTemp })
                }
              />
              <button
                type="button"
                className="btn-xs"
                disabled={controlDisabled}
                onClick={() =>
                  void onControl(device.deviceKey, { power: true, colorTemp: localColorTemp })
                }
              >
                应用
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
              {[
                [2800, '2800K 暖金'],
                [4000, '4000K 柔白'],
                [5800, '5800K 冷白'],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`btn-xs ${Math.abs(localColorTemp - Number(k)) <= 200 ? 'btn-accent' : ''}`}
                  disabled={controlDisabled}
                  onClick={() => {
                    const nextK = Number(k)
                    setLocalColorTemp(nextK)
                    void onControl(device.deviceKey, { power: true, colorTemp: nextK })
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </label>
          {Boolean(device.capabilities?.rgb) && (
            <div className="sh-row">
              <span>氛围光色</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {['#ffe8c2', '#38bdf8', '#a855f7', '#10b981', '#f97316'].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`颜色 ${hex}`}
                    className="sh-color-dot"
                    style={{ background: hex }}
                    disabled={controlDisabled}
                    onClick={() => void onControl(device.deviceKey, { power: true, rgb: hex })}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {type === 'AC' && (
        <div className="sh-controls-body">
          <div className="sh-row">
            <span>
              空调：{isOn ? '运行中' : '已关闭'} · 室温 {String(st.currentTemp ?? 25)}°C
            </span>
            <button
              type="button"
              className={`btn-sm ${isOn ? 'btn-accent' : ''}`}
              disabled={controlDisabled}
              onClick={() => void onControl(device.deviceKey, { power: !isOn })}
            >
              <Power size={13} /> {isOn ? '关闭' : '开启'}
            </button>
          </div>
          <div className="sh-row">
            <span>设定温度：{localTemp}°C</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn-xs"
                disabled={controlDisabled}
                onClick={() => {
                  const next = Math.max(16, localTemp - 1)
                  setLocalTemp(next)
                  void onControl(device.deviceKey, { power: true, targetTemp: next })
                }}
              >
                -1°C
              </button>
              <button
                type="button"
                className="btn-xs"
                disabled={controlDisabled}
                onClick={() => {
                  const next = Math.min(30, localTemp + 1)
                  setLocalTemp(next)
                  void onControl(device.deviceKey, { power: true, targetTemp: next })
                }}
              >
                +1°C
              </button>
            </div>
          </div>
          <div className="sh-row">
            <span>模式</span>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {[
                ['cool', '制冷'],
                ['heat', '制热'],
                ['fan', '送风'],
                ['dry', '除湿'],
              ].map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  className={`btn-xs ${st.mode === m ? 'btn-accent' : ''}`}
                  disabled={controlDisabled}
                  onClick={() => void onControl(device.deviceKey, { power: true, mode: m })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="sh-row">
            <span>风速</span>
            <div style={{ display: 'flex', gap: 4 }}>
              {['auto', 'low', 'medium', 'high'].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  className={`btn-xs ${st.fanSpeed === spd ? 'btn-accent' : ''}`}
                  disabled={controlDisabled}
                  onClick={() => void onControl(device.deviceKey, { power: true, fanSpeed: spd })}
                >
                  {spd}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {type === 'CURTAIN' && (
        <div className="sh-controls-body">
          <div className="sh-row">
            <span>当前开合度：{Number(st.position ?? 0)}%</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn-xs"
                disabled={controlDisabled}
                onClick={() => {
                  setLocalCurtain(100)
                  void onControl(device.deviceKey, { position: 100 })
                }}
              >
                全开
              </button>
              <button
                type="button"
                className="btn-xs"
                disabled={controlDisabled}
                onClick={() => {
                  setLocalCurtain(0)
                  void onControl(device.deviceKey, { position: 0 })
                }}
              >
                全关
              </button>
            </div>
          </div>
          <label className="sh-slider-row">
            <span>调整位置：{localCurtain}%</span>
            <div className="sh-slider-ctrl">
              <input
                type="range"
                min={0}
                max={100}
                value={localCurtain}
                disabled={controlDisabled}
                onChange={(e) => setLocalCurtain(Number(e.target.value))}
              />
              <button
                type="button"
                className="btn-xs"
                disabled={controlDisabled}
                onClick={() => void onControl(device.deviceKey, { position: localCurtain })}
              >
                设置
              </button>
            </div>
          </label>
        </div>
      )}

      {type === 'FAN' && (
        <div className="sh-controls-body">
          <div className="sh-row">
            <span>风扇：{isOn ? `运转中 (${String(st.speed ?? 2)} 档)` : '已关闭'}</span>
            <button
              type="button"
              className={`btn-sm ${isOn ? 'btn-accent' : ''}`}
              disabled={controlDisabled}
              onClick={() => void onControl(device.deviceKey, { power: !isOn })}
            >
              {isOn ? '关闭' : '开启'}
            </button>
          </div>
          <div className="sh-row">
            <span>风力档位</span>
            <div style={{ display: 'flex', gap: 6 }}>
              {[1, 2, 3].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  className={`btn-xs ${Number(st.speed) === spd && isOn ? 'btn-accent' : ''}`}
                  disabled={controlDisabled}
                  onClick={() => void onControl(device.deviceKey, { power: true, speed: spd })}
                >
                  {spd} 档
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {type === 'TV' && (
        <div className="sh-controls-body">
          <div className="sh-row">
            <span>屏幕：{isOn ? `开启 (${String(st.inputSource ?? 'HDMI1')})` : '待机'}</span>
            <button
              type="button"
              className={`btn-sm ${isOn ? 'btn-accent' : ''}`}
              disabled={controlDisabled}
              onClick={() => void onControl(device.deviceKey, { power: !isOn })}
            >
              {isOn ? '关机' : '开机'}
            </button>
          </div>
          <label className="sh-slider-row">
            <span>音量：{localVolume}</span>
            <div className="sh-slider-ctrl">
              <input
                type="range"
                min={0}
                max={100}
                value={localVolume}
                disabled={controlDisabled}
                onChange={(e) => setLocalVolume(Number(e.target.value))}
              />
              <button
                type="button"
                className="btn-xs"
                disabled={controlDisabled}
                onClick={() => void onControl(device.deviceKey, { power: true, volume: localVolume })}
              >
                应用
              </button>
            </div>
          </label>
        </div>
      )}

      {type === 'PC_STATION' && (
        <div className="sh-controls-body">
          <div className="sh-row">
            <span>电竞主机：{isOn ? '运行中' : '待机'}</span>
            <button
              type="button"
              className={`btn-sm ${isOn ? 'btn-accent' : ''}`}
              disabled={controlDisabled}
              onClick={() =>
                void onControl(device.deviceKey, { power: !isOn, monitorPower: !isOn })
              }
            >
              {isOn ? '关闭主机+双屏' : '启动主机+双屏'}
            </button>
          </div>
        </div>
      )}

      {(type === 'SWITCH' || type === 'PLUG' || type === 'WASHER') && (
        <div className="sh-controls-body">
          <div className="sh-row">
            <span>
              状态：{isOn ? '运行中' : '已关闭'}
              {type === 'WASHER' && st.program ? ` · ${String(st.program)}` : ''}
            </span>
            <button
              type="button"
              className={`btn-sm ${isOn ? 'btn-accent' : ''}`}
              disabled={controlDisabled}
              onClick={() => void onControl(device.deviceKey, { power: !isOn })}
            >
              <Power size={13} /> {isOn ? '关闭' : '开启'}
            </button>
          </div>
        </div>
      )}

      {type === 'DOOR_LOCK' && (
        <div className="sh-controls-body">
          <div className="sh-row">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              {st.locked ? <Lock size={14} color="#10b981" /> : <Unlock size={14} color="#ef4444" />}
              门锁状态：{st.locked ? '已反锁（安全）' : '已解锁'} · 电量 {String(st.batteryPct ?? 88)}%
            </span>
          </div>
          <div className="sh-row">
            <span className="muted-xs">高危设备控制需人工二次审批</span>
            <button
              type="button"
              className="btn-sm btn-warn"
              disabled={controlDisabled}
              onClick={() => void onControl(device.deviceKey, { locked: !Boolean(st.locked) })}
            >
              {st.locked ? '申请远程开锁' : '申请立即上锁'}
            </button>
          </div>
        </div>
      )}

      {type === 'POWER_METER' && (
        <div className="sh-controls-body">
          <div className="sh-row">
            <span>
              总闸：{st.breakerClosed !== false ? '合闸供电中' : '已断闸'} · 电压 {String(st.voltage ?? 220.4)}V
            </span>
            <button
              type="button"
              className="btn-sm btn-warn"
              disabled={controlDisabled}
              onClick={() =>
                void onControl(device.deviceKey, { breakerClosed: !(st.breakerClosed !== false) })
              }
            >
              {st.breakerClosed !== false ? '申请断闸（需审批）' : '申请合闸（需审批）'}
            </button>
          </div>
        </div>
      )}

      {type === 'SENSOR' && (
        <div className="sh-controls-body">
          <div className="sh-meta-grid">
            <span>温度：{String(st.temperature ?? '--')} °C</span>
            <span>湿度：{String(st.humidity ?? '--')} %</span>
            <span>人体感应：{st.motion ? '有人移动' : '无人'}</span>
          </div>
        </div>
      )}

      {type === 'CAMERA' && (
        <div className="sh-controls-body">
          <div className="sh-notice-inline">
            <AlertTriangle size={14} />
            <span>接口预留（{String(st.streamStatus ?? 'PREVIEW_RESERVED')}）：无真实摄像头视频流</span>
          </div>
          <div className="sh-row">
            <span>隐私遮蔽：{st.privacyEnabled ? '已开启遮蔽' : '未遮蔽'}</span>
            <button
              type="button"
              className="btn-xs"
              disabled={controlDisabled}
              onClick={() =>
                void onControl(device.deviceKey, { privacyEnabled: !Boolean(st.privacyEnabled) })
              }
            >
              {st.privacyEnabled ? '取消遮蔽' : '开启隐私遮蔽'}
            </button>
          </div>
        </div>
      )}

      {supportsDelay && onSchedule && (
        <div className="sh-delay-inline">
          <div className="sh-row">
            <span className="muted-xs" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Clock size={12} /> 延时开关
            </span>
            <button
              type="button"
              className="btn-xs"
              disabled={controlDisabled}
              onClick={() => setDelayOpen((v) => !v)}
            >
              {delayOpen ? '收起' : '定时控制'}
            </button>
          </div>
          {delayOpen && (
            <div className="sh-delay-box">
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                {[5, 15, 30, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`btn-xs ${delayMinutes === m ? 'btn-accent' : ''}`}
                    onClick={() => setDelayMinutes(m)}
                  >
                    {m}分
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={delayMinutes}
                  onChange={(e) => setDelayMinutes(Math.max(1, Math.min(1440, Number(e.target.value) || 1)))}
                  style={{ width: 58, padding: '3px 6px', fontSize: 12 }}
                />
                <span className="muted-xs">分钟后</span>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className={`btn-xs ${delayPower ? 'btn-accent' : ''}`}
                    onClick={() => setDelayPower(true)}
                  >
                    {type === 'CURTAIN' ? '拉开' : '开启'}
                  </button>
                  <button
                    type="button"
                    className={`btn-xs ${!delayPower ? 'btn-accent' : ''}`}
                    onClick={() => setDelayPower(false)}
                  >
                    {type === 'CURTAIN' ? '拉合' : '关闭'}
                  </button>
                </div>
                <button
                  type="button"
                  className="btn-xs btn-accent"
                  disabled={controlDisabled}
                  onClick={() => {
                    const cmd: Record<string, unknown> =
                      type === 'CURTAIN'
                        ? { position: delayPower ? 100 : 0 }
                        : type === 'PC_STATION'
                          ? { power: delayPower, monitorPower: delayPower }
                          : { power: delayPower }
                    const actionLabel = type === 'CURTAIN' ? (delayPower ? '拉开' : '拉合') : (delayPower ? '开启' : '关闭')
                    void onSchedule(device.deviceKey, cmd, delayMinutes * 60, `${delayMinutes}分钟后${actionLabel}${device.name}`)
                    setDelayOpen(false)
                  }}
                >
                  预约执行
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {device.haEntityId && (
        <div className="sh-meta-line" style={{ marginTop: 6 }}>
          <CheckCircle2 size={11} style={{ marginRight: 4 }} />
          绑定 HA 实体：<code>{device.haEntityId}</code>
        </div>
      )}
    </div>
  )
}
