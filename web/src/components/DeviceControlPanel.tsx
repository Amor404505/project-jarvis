import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Blinds,
  Camera,
  Clock,
  Fan,
  Lightbulb,
  Lock,
  Minus,
  Monitor,
  MoreHorizontal,
  Plus,
  Plug,
  Power,
  ShieldAlert,
  Snowflake,
  Thermometer,
  Tv,
  Unlock,
  WashingMachine,
  X,
  Zap,
} from 'lucide-react'
import type { SmartHomeDeviceView } from '../types'

interface DeviceControlPanelProps {
  device: SmartHomeDeviceView
  busy?: boolean
  onControl: (deviceKey: string, command: Record<string, unknown>) => Promise<void>
  onSchedule?: (deviceKey: string, command: Record<string, unknown>, delaySeconds: number, reason: string) => Promise<void>
}

function getTypeIcon(type: string, active: boolean) {
  const size = 20
  switch (type) {
    case 'LIGHT':
      return <Lightbulb size={size} strokeWidth={active ? 2.2 : 1.8} />
    case 'AC':
      return <Snowflake size={size} />
    case 'CURTAIN':
      return <Blinds size={size} />
    case 'FAN':
      return <Fan size={size} />
    case 'TV':
      return <Tv size={size} />
    case 'PC_STATION':
      return <Monitor size={size} />
    case 'WASHER':
      return <WashingMachine size={size} />
    case 'DOOR_LOCK':
      return active ? <Unlock size={size} /> : <Lock size={size} />
    case 'POWER_METER':
      return <Zap size={size} />
    case 'SENSOR':
      return <Thermometer size={size} />
    case 'CAMERA':
      return <Camera size={size} />
    default:
      return <Plug size={size} />
  }
}

/**
 * Apple Home / 高端智能中控屏风格紧凑 Bento 磁贴：
 * - 表面极简：隐藏标识 ID、虚拟 IoT 设备标签与“应用”确认按钮
 * - 滑块防抖实时生效（220ms）
 * - 开启呈柔和暖光/高亮渐变，关闭呈低透明暗色玻璃
 * - 色温、定时、延时开关、功率与实体详情统一收拢至右上角 `...` 悬浮弹窗
 */
export function DeviceControlPanel({ device, busy = false, onControl, onSchedule }: DeviceControlPanelProps) {
  const st = device.state ?? {}
  const type = device.deviceType.toUpperCase()
  const [localBrightness, setLocalBrightness] = useState<number>(Number(st.brightness ?? 80))
  const [localColorTemp, setLocalColorTemp] = useState<number>(Number(st.colorTemp ?? 4000))
  const [localTemp, setLocalTemp] = useState<number>(Number(st.targetTemp ?? 24))
  const [localCurtain, setLocalCurtain] = useState<number>(Number(st.position ?? 50))
  const [localVolume, setLocalVolume] = useState<number>(Number(st.volume ?? 28))
  const [menuOpen, setMenuOpen] = useState(false)
  const [delayMinutes, setDelayMinutes] = useState<number>(15)
  const [delayPower, setDelayPower] = useState<boolean>(!Boolean(st.power))

  const debounceRef = useRef<number | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setLocalBrightness(Number(st.brightness ?? 80))
    setLocalColorTemp(Number(st.colorTemp ?? 4000))
    setLocalTemp(Number(st.targetTemp ?? 24))
    setLocalCurtain(Number(st.position ?? 50))
    setLocalVolume(Number(st.volume ?? 28))
    setDelayPower(!Boolean(st.power))
  }, [device.deviceKey, st.brightness, st.colorTemp, st.targetTemp, st.position, st.volume, st.power])

  useEffect(() => {
    if (!menuOpen) return
    const onDocDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDocDown)
    return () => document.removeEventListener('mousedown', onDocDown)
  }, [menuOpen])

  useEffect(() => {
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current)
    }
  }, [])

  const debouncedControl = (cmd: Record<string, unknown>) => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    debounceRef.current = window.setTimeout(() => {
      void onControl(device.deviceKey, cmd)
    }, 220)
  }

  const isPowerType = ['LIGHT', 'AC', 'FAN', 'TV', 'PC_STATION', 'SWITCH', 'PLUG', 'WASHER'].includes(type)
  const isOn =
    type === 'CURTAIN'
      ? Number(st.position ?? 0) > 10
      : type === 'DOOR_LOCK'
        ? !Boolean(st.locked)
        : type === 'POWER_METER'
          ? st.breakerClosed !== false
          : type === 'SENSOR'
            ? Boolean(st.motion)
            : Boolean(st.power)

  const controlDisabled = busy || !device.online || !device.enabled
  const supportsDelay =
    Boolean(onSchedule) &&
    !device.sensitiveControl &&
    type !== 'SENSOR' &&
    type !== 'CAMERA' &&
    type !== 'DOOR_LOCK' &&
    type !== 'POWER_METER'

  const toneClass = !device.online || !device.enabled
    ? 'is-offline'
    : !isOn
      ? 'is-off'
      : type === 'LIGHT'
        ? 'is-on-warm'
        : type === 'DOOR_LOCK'
          ? 'is-on-alert'
          : 'is-on-cool'

  let subtitle = '已关闭'
  if (!device.enabled) subtitle = '已停用'
  else if (!device.online) subtitle = '离线'
  else if (type === 'LIGHT') subtitle = isOn ? `${localBrightness}%` : '关'
  else if (type === 'AC') subtitle = isOn ? `${localTemp}°C · 室温 ${String(st.currentTemp ?? 25)}°` : '关机'
  else if (type === 'CURTAIN') subtitle = `${localCurtain}% 开合`
  else if (type === 'FAN') subtitle = isOn ? `${String(st.speed ?? 2)} 档` : '关'
  else if (type === 'TV') subtitle = isOn ? `音量 ${localVolume}` : '待机'
  else if (type === 'DOOR_LOCK') subtitle = st.locked ? '已上锁' : '已解锁'
  else if (type === 'POWER_METER') subtitle = st.breakerClosed !== false ? '合闸供电' : '已断闸'
  else if (type === 'SENSOR') subtitle = `${String(st.temperature ?? '--')}°C · ${String(st.humidity ?? '--')}%`
  else if (type === 'CAMERA') subtitle = st.privacyEnabled ? '已隐私遮蔽' : '监控预留'
  else subtitle = isOn ? '运行中' : '关'

  const handlePrimaryToggle = () => {
    if (controlDisabled || type === 'SENSOR') return
    if (type === 'CURTAIN') {
      const next = localCurtain > 10 ? 0 : 100
      setLocalCurtain(next)
      void onControl(device.deviceKey, { position: next })
      return
    }
    if (type === 'DOOR_LOCK') {
      void onControl(device.deviceKey, { locked: !Boolean(st.locked) })
      return
    }
    if (type === 'POWER_METER') {
      void onControl(device.deviceKey, { breakerClosed: !(st.breakerClosed !== false) })
      return
    }
    if (type === 'PC_STATION') {
      void onControl(device.deviceKey, { power: !isOn, monitorPower: !isOn })
      return
    }
    if (type === 'CAMERA') {
      void onControl(device.deviceKey, { privacyEnabled: !Boolean(st.privacyEnabled) })
      return
    }
    void onControl(device.deviceKey, { power: !isOn })
  }

  return (
    <div className={`sh-bento-tile ${toneClass}`} ref={menuRef}>
      {/* Top Row: Icon Toggle + More (`...`) button */}
      <div className="sh-bento-top">
        <button
          type="button"
          className="sh-bento-icon-btn"
          disabled={controlDisabled || type === 'SENSOR'}
          onClick={handlePrimaryToggle}
          title={isOn ? '点击关闭' : '点击开启'}
          aria-label={`${device.name}电源切换`}
        >
          {getTypeIcon(type, isOn)}
        </button>

        <div className="sh-bento-top-right">
          {device.sensitiveControl && (
            <span className="sh-bento-shield" title="高危控制需人工审批">
              <ShieldAlert size={13} />
            </span>
          )}
          <button
            type="button"
            className="sh-bento-more"
            onClick={() => setMenuOpen((v) => !v)}
            title="更多设置"
            aria-label={`${device.name}更多设置`}
          >
            <MoreHorizontal size={16} />
          </button>
        </div>
      </div>

      {/* Main Title & Live Status */}
      <div className="sh-bento-title-block" onClick={isPowerType ? handlePrimaryToggle : undefined}>
        <strong className="sh-bento-name">{device.name}</strong>
        <span className="sh-bento-sub">{subtitle}</span>
      </div>

      {/* Compact Real-time Controls (NO Apply button!) */}
      <div className="sh-bento-controls">
        {type === 'LIGHT' && (
          <input
            type="range"
            className="sh-bento-slider warm"
            min={1}
            max={100}
            value={localBrightness}
            disabled={controlDisabled}
            onChange={(e) => {
              const v = Number(e.target.value)
              setLocalBrightness(v)
              debouncedControl({ power: true, brightness: v })
            }}
            style={{ ['--fill' as string]: `${isOn ? localBrightness : 0}%` }}
            aria-label={`${device.name}亮度`}
          />
        )}

        {type === 'CURTAIN' && (
          <input
            type="range"
            className="sh-bento-slider cool"
            min={0}
            max={100}
            value={localCurtain}
            disabled={controlDisabled}
            onChange={(e) => {
              const v = Number(e.target.value)
              setLocalCurtain(v)
              debouncedControl({ position: v })
            }}
            style={{ ['--fill' as string]: `${localCurtain}%` }}
            aria-label={`${device.name}开合度`}
          />
        )}

        {type === 'TV' && (
          <input
            type="range"
            className="sh-bento-slider cool"
            min={0}
            max={100}
            value={localVolume}
            disabled={controlDisabled}
            onChange={(e) => {
              const v = Number(e.target.value)
              setLocalVolume(v)
              debouncedControl({ power: true, volume: v })
            }}
            style={{ ['--fill' as string]: `${isOn ? localVolume : 0}%` }}
            aria-label={`${device.name}音量`}
          />
        )}

        {type === 'AC' && (
          <div className="sh-bento-stepper">
            <button
              type="button"
              disabled={controlDisabled}
              onClick={() => {
                const next = Math.max(16, localTemp - 1)
                setLocalTemp(next)
                void onControl(device.deviceKey, { power: true, targetTemp: next })
              }}
            >
              <Minus size={13} />
            </button>
            <span>{localTemp}°C</span>
            <button
              type="button"
              disabled={controlDisabled}
              onClick={() => {
                const next = Math.min(30, localTemp + 1)
                setLocalTemp(next)
                void onControl(device.deviceKey, { power: true, targetTemp: next })
              }}
            >
              <Plus size={13} />
            </button>
          </div>
        )}

        {type === 'FAN' && (
          <div className="sh-bento-seg">
            {[1, 2, 3].map((spd) => (
              <button
                key={spd}
                type="button"
                className={Number(st.speed) === spd && isOn ? 'active' : ''}
                disabled={controlDisabled}
                onClick={() => void onControl(device.deviceKey, { power: true, speed: spd })}
              >
                {spd}档
              </button>
            ))}
          </div>
        )}

        {(type === 'SWITCH' || type === 'PLUG' || type === 'WASHER' || type === 'PC_STATION') && (
          <button
            type="button"
            className="sh-bento-pill-btn"
            disabled={controlDisabled}
            onClick={handlePrimaryToggle}
          >
            <Power size={13} /> {isOn ? '关闭' : '开启'}
          </button>
        )}

        {(type === 'DOOR_LOCK' || type === 'POWER_METER') && (
          <button
            type="button"
            className="sh-bento-pill-btn warn"
            disabled={controlDisabled}
            onClick={handlePrimaryToggle}
          >
            {type === 'DOOR_LOCK'
              ? st.locked ? '申请开锁' : '申请上锁'
              : st.breakerClosed !== false ? '申请断闸' : '申请合闸'}
          </button>
        )}
      </div>

      {/* Low-frequency controls tucked cleanly into `...` floating popover */}
      {menuOpen && (
        <div className="sh-bento-popover">
          <div className="sh-pop-head">
            <strong>{device.name} · 更多控制</strong>
            <button type="button" onClick={() => setMenuOpen(false)} aria-label="关闭">
              <X size={13} />
            </button>
          </div>

          {(!device.online || !device.enabled) && (
            <div className="sh-pop-warn">
              <AlertTriangle size={12} /> {!device.enabled ? '设备已停用' : '设备离线'}
            </div>
          )}

          {/* Color temp & RGB for lights */}
          {type === 'LIGHT' && (
            <div className="sh-pop-sec">
              <small>色温：{localColorTemp}K</small>
              <input
                type="range"
                className="sh-kelvin-slider"
                min={2700}
                max={6500}
                step={100}
                value={localColorTemp}
                disabled={controlDisabled}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  setLocalColorTemp(v)
                  debouncedControl({ power: true, colorTemp: v })
                }}
              />
              <div className="sh-pop-chips">
                {[
                  [2800, '暖金'],
                  [4000, '柔白'],
                  [5800, '冷白'],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    className={Math.abs(localColorTemp - Number(k)) <= 200 ? 'active' : ''}
                    disabled={controlDisabled}
                    onClick={() => {
                      setLocalColorTemp(Number(k))
                      void onControl(device.deviceKey, { power: true, colorTemp: Number(k) })
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {Boolean(device.capabilities?.rgb) && (
                <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                  {['#ffe8c2', '#38bdf8', '#a855f7', '#10b981', '#f97316'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className="sh-color-dot"
                      style={{ background: hex }}
                      disabled={controlDisabled}
                      onClick={() => void onControl(device.deviceKey, { power: true, rgb: hex })}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* AC Mode & Fan speed */}
          {type === 'AC' && (
            <div className="sh-pop-sec">
              <small>运行模式</small>
              <div className="sh-pop-chips">
                {[
                  ['cool', '制冷'],
                  ['heat', '制热'],
                  ['fan', '送风'],
                  ['dry', '除湿'],
                ].map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    className={st.mode === m ? 'active' : ''}
                    disabled={controlDisabled}
                    onClick={() => void onControl(device.deviceKey, { power: true, mode: m })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Delay / Schedule Timer */}
          {supportsDelay && onSchedule && (
            <div className="sh-pop-sec">
              <small style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Clock size={11} /> 定时 / 延时开关
              </small>
              <div className="sh-pop-chips">
                {[5, 15, 30, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={delayMinutes === m ? 'active' : ''}
                    onClick={() => setDelayMinutes(m)}
                  >
                    {m}分
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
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
                <button
                  type="button"
                  className="btn-xs btn-accent"
                  style={{ marginLeft: 'auto' }}
                  disabled={controlDisabled}
                  onClick={() => {
                    const cmd: Record<string, unknown> =
                      type === 'CURTAIN'
                        ? { position: delayPower ? 100 : 0 }
                        : type === 'PC_STATION'
                          ? { power: delayPower, monitorPower: delayPower }
                          : { power: delayPower }
                    const label = type === 'CURTAIN' ? (delayPower ? '拉开' : '拉合') : (delayPower ? '开启' : '关闭')
                    void onSchedule(device.deviceKey, cmd, delayMinutes * 60, `${delayMinutes}分钟后${label}${device.name}`)
                    setMenuOpen(false)
                  }}
                >
                  预约执行
                </button>
              </div>
            </div>
          )}

          <div className="sh-pop-meta">
            <span>功率 {device.powerWatts} W</span>
            <span>·</span>
            <span>{device.isVirtual ? '虚拟设备' : 'HA 实体'}</span>
            {device.haEntityId && <code>{device.haEntityId}</code>}
          </div>
        </div>
      )}
    </div>
  )
}
