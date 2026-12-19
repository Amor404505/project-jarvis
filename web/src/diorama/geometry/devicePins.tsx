import { Html } from '@react-three/drei'
import {
  Blinds,
  Camera,
  Cpu,
  Lightbulb,
  Lock,
  Minus,
  Plus,
  Snowflake,
  Speaker,
  SunMedium,
  WashingMachine,
  X,
} from 'lucide-react'
import type {
  AcMap,
  CurtainMap,
  DeviceCategory,
  GenericDeviceMap,
  LightingMap,
  ModalId,
  SmartDeviceSpec,
} from '../types'

interface DevicePinsLayerProps {
  devices: SmartDeviceSpec[]
  activeCategory: DeviceCategory
  focusedRoomId: string | null
  showLabels: boolean
  lightingMap: LightingMap
  lightsMasterOn: boolean
  acMap: AcMap
  curtainMap: CurtainMap
  genericMap: GenericDeviceMap
  selectedDeviceId: string | null
  onSelectDevice: (id: string | null) => void
  onToggleLight: (lightId: string) => void
  onBrightnessChange: (lightId: string, val: number) => void
  onToggleAc: (devId: string) => void
  onAcTempChange: (devId: string, delta: number) => void
  onCurtainChange: (devId: string, pos: number) => void
  onToggleGeneric: (devId: string) => void
  onOpenModal: (modal: ModalId, hostId?: 'nas' | 'win' | 'mac') => void
  onLockOrbit: () => void
}

function getDeviceIcon(dev: SmartDeviceSpec, active: boolean) {
  const size = 12
  switch (dev.kind) {
    case 'light':
      return active ? <SunMedium size={size} strokeWidth={2.3} /> : <Lightbulb size={size} />
    case 'ac':
      return <Snowflake size={size} />
    case 'curtain':
      return <Blinds size={size} />
    case 'lock':
      return <Lock size={size} />
    case 'camera':
      return <Camera size={size} />
    case 'speaker':
      return <Speaker size={size} />
    case 'compute':
      return <Cpu size={size} />
    default:
      return <WashingMachine size={size} />
  }
}

const stopAll = (e: React.SyntheticEvent) => {
  e.stopPropagation()
}

export function DevicePinsLayer({
  devices,
  activeCategory,
  focusedRoomId,
  showLabels,
  lightingMap,
  lightsMasterOn,
  acMap,
  curtainMap,
  genericMap,
  selectedDeviceId,
  onSelectDevice,
  onToggleLight,
  onBrightnessChange,
  onToggleAc,
  onAcTempChange,
  onCurtainChange,
  onToggleGeneric,
  onOpenModal,
  onLockOrbit,
}: DevicePinsLayerProps) {
  const lockSlider = (e: React.SyntheticEvent) => {
    e.stopPropagation()
    onLockOrbit()
  }

  return (
    <group name="device-pins-layer">
      {devices.map((dev) => {
        const matchesCat = activeCategory === 'all' || dev.category === activeCategory
        const matchesRoom = !focusedRoomId || dev.roomId === focusedRoomId
        const isSelected = selectedDeviceId === dev.id
        const visible = showLabels && matchesCat && (matchesRoom || activeCategory !== 'all')

        let active = false
        let readout = ''
        if (dev.kind === 'light' && dev.lightId) {
          const st = lightingMap[dev.lightId]
          active = Boolean(lightsMasterOn && st?.on)
          readout = active ? `${st?.brightness ?? 80}%` : '关'
        } else if (dev.kind === 'ac') {
          const st = acMap[dev.id]
          active = Boolean(st?.on)
          readout = active ? `${st?.temp ?? 25}°C` : '关'
        } else if (dev.kind === 'curtain') {
          const pos = curtainMap[dev.id]?.position ?? 0
          active = pos > 10
          readout = `${pos}%`
        } else if (dev.kind === 'lock') {
          const locked = genericMap[dev.id]?.locked !== false
          active = !locked
          readout = locked ? '已锁' : '已开'
        } else if (dev.kind === 'compute') {
          active = true
          readout = '在线'
        } else if (dev.kind === 'camera') {
          active = true
          readout = '双路'
        } else {
          active = Boolean(genericMap[dev.id]?.on ?? dev.defaultOn)
          readout = active ? (dev.defaultLabel ?? '开') : '待机'
        }

        const handlePinClick = (e: React.MouseEvent) => {
          e.stopPropagation()
          if (dev.kind === 'compute') {
            onOpenModal('compute', dev.hostId)
            return
          }
          if (dev.kind === 'camera') {
            onOpenModal('monitor')
            return
          }
          onSelectDevice(isSelected ? null : dev.id)
        }

        const showText = activeCategory !== 'all' || Boolean(focusedRoomId) || dev.kind === 'compute' || dev.kind === 'lock'

        return (
          <Html
            key={dev.id}
            position={dev.position}
            center
            zIndexRange={isSelected ? [200, 100] : [12, 1]}
            style={{
              pointerEvents: visible || isSelected ? 'auto' : 'none',
              opacity: visible || isSelected ? 1 : 0,
              transition: 'opacity 0.18s ease',
            }}
          >
            <div
              className="dio-pin-anchor"
              onPointerDown={stopAll}
              onMouseDown={stopAll}
              onTouchStart={stopAll}
              onWheel={stopAll}
            >
              <button
                type="button"
                className={`dio-pin kind-${dev.kind} ${active ? 'is-on' : 'is-off'} ${
                  showText ? 'has-text' : 'is-dot'
                }`}
                onClick={handlePinClick}
                title={`${dev.name} · ${readout}`}
                aria-label={`${dev.name} ${readout}`}
              >
                <span className="dio-pin-ico">{getDeviceIcon(dev, active)}</span>
                {showText && (
                  <span className="dio-pin-txt">
                    {dev.shortName}
                    <em>{readout}</em>
                  </span>
                )}
              </button>

              {isSelected && (
                <div
                  className="dio-mini-card"
                  onPointerDown={lockSlider}
                  onMouseDown={lockSlider}
                  onTouchStart={lockSlider}
                  onWheel={stopAll}
                  onClick={stopAll}
                >
                  <div className="dio-mini-head">
                    <span>{dev.name}</span>
                    <button
                      type="button"
                      className="dio-mini-close"
                      onClick={() => onSelectDevice(null)}
                      aria-label="关闭"
                    >
                      <X size={12} />
                    </button>
                  </div>

                  {dev.kind === 'light' && dev.lightId && (
                    <div className="dio-mini-body">
                      <div className="dio-mini-row">
                        <span>状态</span>
                        <button
                          type="button"
                          className={`dio-switch ${lightingMap[dev.lightId]?.on ? 'on' : ''}`}
                          onClick={() => onToggleLight(dev.lightId!)}
                        >
                          <span />
                        </button>
                      </div>
                      <div className="dio-mini-slider">
                        <span>亮度 {lightingMap[dev.lightId]?.brightness ?? 80}%</span>
                        <input
                          type="range"
                          className="dio-warm-range"
                          min={10}
                          max={100}
                          value={lightingMap[dev.lightId]?.brightness ?? 80}
                          onPointerDown={lockSlider}
                          onMouseDown={lockSlider}
                          onTouchStart={lockSlider}
                          onChange={(e) => onBrightnessChange(dev.lightId!, Number(e.target.value))}
                          style={{
                            ['--fill' as string]: `${lightingMap[dev.lightId]?.on ? lightingMap[dev.lightId]?.brightness ?? 80 : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {dev.kind === 'ac' && (
                    <div className="dio-mini-body">
                      <div className="dio-mini-row">
                        <span>{acMap[dev.id]?.on ? '运行中' : '已关机'}</span>
                        <button
                          type="button"
                          className={`dio-switch accent ${acMap[dev.id]?.on ? 'on' : ''}`}
                          onClick={() => onToggleAc(dev.id)}
                        >
                          <span />
                        </button>
                      </div>
                      <div className="dio-mini-stepper">
                        <button type="button" onClick={() => onAcTempChange(dev.id, -1)}>
                          <Minus size={12} />
                        </button>
                        <strong>{acMap[dev.id]?.temp ?? 25}°C</strong>
                        <button type="button" onClick={() => onAcTempChange(dev.id, 1)}>
                          <Plus size={12} />
                        </button>
                      </div>
                    </div>
                  )}

                  {dev.kind === 'curtain' && (
                    <div className="dio-mini-body">
                      <div className="dio-mini-slider">
                        <span>开合度 {curtainMap[dev.id]?.position ?? 0}%</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={curtainMap[dev.id]?.position ?? 0}
                          onPointerDown={lockSlider}
                          onMouseDown={lockSlider}
                          onTouchStart={lockSlider}
                          onChange={(e) => onCurtainChange(dev.id, Number(e.target.value))}
                        />
                      </div>
                    </div>
                  )}

                  {(dev.kind === 'lock' || dev.kind === 'appliance') && (
                    <div className="dio-mini-body">
                      <div className="dio-mini-row">
                        <span>{readout}</span>
                        <button
                          type="button"
                          className={`dio-mini-action ${active ? 'on' : ''}`}
                          onClick={() => onToggleGeneric(dev.id)}
                        >
                          {dev.kind === 'lock' ? (active ? '立即上锁' : '模拟解锁') : active ? '关闭' : '开启'}
                        </button>
                      </div>
                    </div>
                  )}

                  {dev.kind === 'speaker' && (
                    <div className="dio-mini-body">
                      <div className="dio-mini-row">
                        <span>{active ? '播放中' : '已关机'}</span>
                        <button
                          type="button"
                          className={`dio-switch accent ${active ? 'on' : ''}`}
                          onClick={() => onToggleGeneric(dev.id)}
                          aria-label={`开关${dev.name}`}
                        >
                          <span />
                        </button>
                      </div>
                      <button
                        type="button"
                        className="dio-mini-action"
                        style={{ width: '100%', textAlign: 'center' }}
                        onClick={() => onOpenModal('music')}
                      >
                        打开点歌面板
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Html>
        )
      })}
    </group>
  )
}
