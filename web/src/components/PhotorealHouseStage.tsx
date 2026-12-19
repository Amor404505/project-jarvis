import { useMemo } from 'react'
import { Flame, Lightbulb, Lock, Snowflake, Sun, Tv, Wind } from 'lucide-react'
import type { SmartHomeDeviceView } from '../types'

export interface PhotorealRoomSpot {
  roomCode: string
  label: string
  shortLabel: string
  /** Dark render (16:9) room center % */
  darkPos: { x: number; y: number; rx: number; ry: number }
  /** Light render (16:9) room center % */
  lightPos: { x: number; y: number; rx: number; ry: number }
  /** Optional NEXUS floating summary card anchor (%) */
  cardAnchor?: {
    dark: { x: number; y: number; align: 'left' | 'right' }
    light: { x: number; y: number; align: 'left' | 'right' }
  }
}

export const REAL_4BR_ROOM_SPOTS: PhotorealRoomSpot[] = [
  {
    roomCode: 'esports_study',
    label: '北次卧 · 电竞书房',
    shortLabel: '电竞书房',
    darkPos: { x: 35, y: 24, rx: 10, ry: 11 },
    lightPos: { x: 26, y: 27, rx: 10, ry: 11 },
    cardAnchor: {
      dark: { x: 2.5, y: 12, align: 'left' },
      light: { x: 2.2, y: 12, align: 'left' },
    },
  },
  {
    roomCode: 'north_mid_bedroom',
    label: '北中次卧',
    shortLabel: '北中卧',
    darkPos: { x: 47, y: 24, rx: 9, ry: 10 },
    lightPos: { x: 40, y: 24, rx: 9, ry: 10 },
  },
  {
    roomCode: 'kitchen',
    label: '厨房',
    shortLabel: '厨房',
    darkPos: { x: 58, y: 24, rx: 10, ry: 10 },
    lightPos: { x: 52, y: 24, rx: 10, ry: 10 },
    cardAnchor: {
      dark: { x: 76.5, y: 8, align: 'right' },
      light: { x: 77, y: 8, align: 'right' },
    },
  },
  {
    roomCode: 'entryway',
    label: '玄关',
    shortLabel: '玄关',
    darkPos: { x: 67, y: 26, rx: 8, ry: 11 },
    lightPos: { x: 64, y: 22, rx: 8, ry: 11 },
  },
  {
    roomCode: 'guest_bathroom',
    label: '公卫',
    shortLabel: '公卫',
    darkPos: { x: 32, y: 35, rx: 7, ry: 7 },
    lightPos: { x: 25, y: 39, rx: 7, ry: 7 },
  },
  {
    roomCode: 'master_bathroom',
    label: '主卫',
    shortLabel: '主卫',
    darkPos: { x: 31, y: 44, rx: 7, ry: 7 },
    lightPos: { x: 27, y: 48, rx: 7, ry: 7 },
  },
  {
    roomCode: 'dining_room',
    label: '餐厅',
    shortLabel: '餐厅',
    darkPos: { x: 58, y: 45, rx: 12, ry: 10 },
    lightPos: { x: 57, y: 40, rx: 12, ry: 10 },
    cardAnchor: {
      dark: { x: 78.5, y: 38, align: 'right' },
      light: { x: 78.5, y: 31, align: 'right' },
    },
  },
  {
    roomCode: 'master_bedroom',
    label: '南主卧',
    shortLabel: '主卧',
    darkPos: { x: 31, y: 61, rx: 11, ry: 14 },
    lightPos: { x: 31, y: 68, rx: 11, ry: 14 },
    cardAnchor: {
      dark: { x: 2.5, y: 58, align: 'left' },
      light: { x: 2.2, y: 62, align: 'left' },
    },
  },
  {
    roomCode: 'south_bedroom',
    label: '南次卧',
    shortLabel: '南次卧',
    darkPos: { x: 47, y: 61, rx: 10, ry: 14 },
    lightPos: { x: 50, y: 64, rx: 10, ry: 14 },
  },
  {
    roomCode: 'living_room',
    label: '客厅',
    shortLabel: '客厅',
    darkPos: { x: 64, y: 60, rx: 13, ry: 15 },
    lightPos: { x: 67, y: 54, rx: 13, ry: 15 },
    cardAnchor: {
      dark: { x: 76.5, y: 66, align: 'right' },
      light: { x: 78.5, y: 55, align: 'right' },
    },
  },
  {
    roomCode: 'terrace',
    label: '南向露台',
    shortLabel: '露台',
    darkPos: { x: 67, y: 81, rx: 13, ry: 10 },
    lightPos: { x: 76, y: 75, rx: 13, ry: 11 },
  },
]

export interface PhotorealHouseStageProps {
  theme: 'dark' | 'light'
  devices: SmartHomeDeviceView[]
  selectedRoom: string
  showCards?: boolean
  onSelectRoom: (roomCode: string) => void
  onQuickToggleLight?: (device: SmartHomeDeviceView) => void
  onSelectDevice?: (deviceKey: string) => void
}

function isOn(dev: SmartHomeDeviceView): boolean {
  return Boolean(dev.state?.power ?? dev.state?.on)
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim()
  if (clean.length !== 6) return `rgba(255, 206, 128, ${alpha})`
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(255, 206, 128, ${alpha})`
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function PhotorealHouseStage({
  theme,
  devices,
  selectedRoom,
  showCards = true,
  onSelectRoom,
  onQuickToggleLight,
  onSelectDevice,
}: PhotorealHouseStageProps) {
  const isDark = theme === 'dark'
  const imgSrc = isDark
    ? '/floorplans/real-4br-render-dark.jpg'
    : '/floorplans/real-4br-render-light.jpg'

  const byRoom = useMemo(() => {
    const map = new Map<string, SmartHomeDeviceView[]>()
    for (const d of devices) {
      const code = d.roomCode || 'OTHER'
      const list = map.get(code)
      if (list) list.push(d)
      else map.set(code, [d])
    }
    return map
  }, [devices])

  const roomStates = useMemo(() => {
    return REAL_4BR_ROOM_SPOTS.map((spot) => {
      const list = byRoom.get(spot.roomCode) ?? []
      const lights = list.filter((d) => d.deviceType === 'LIGHT')
      const onLights = lights.filter((d) => d.online && isOn(d))
      const primaryLight = onLights[0] ?? lights[0] ?? null
      const avgBrightness =
        onLights.length > 0
          ? Math.round(
              onLights.reduce((acc, d) => acc + Number(d.state?.brightness ?? 80), 0) / onLights.length
            )
          : 0
      const rgbLight = onLights.find((d) => typeof d.state?.rgb === 'string' && String(d.state.rgb).startsWith('#'))
      const ac = list.find((d) => d.deviceType === 'AC') ?? null
      const tv = list.find((d) => d.deviceType === 'TV') ?? null
      const fan = list.find((d) => d.deviceType === 'FAN') ?? null
      const plug = list.find((d) => d.deviceType === 'PLUG') ?? null
      const sensor = list.find((d) => d.deviceType === 'SENSOR') ?? null
      const lock = list.find((d) => d.deviceType === 'DOOR_LOCK') ?? null
      const activeCount = list.filter((d) => d.online && isOn(d)).length

      const tempVal =
        (ac && isOn(ac) ? ac.state?.targetTemp : undefined) ??
        sensor?.state?.temperature ??
        ac?.state?.currentTemp

      return {
        spot,
        devices: list,
        lights,
        primaryLight,
        lightsOn: onLights.length > 0,
        brightness: avgBrightness,
        tintHex: rgbLight ? String(rgbLight.state.rgb) : '#ffcf86',
        ac,
        tv,
        fan,
        plug,
        lock,
        tempVal: tempVal !== undefined && tempVal !== null ? Number(tempVal) : null,
        activeCount,
      }
    })
  }, [byRoom])

  return (
    <div
      className={`pr-stage ${isDark ? 'pr-dark' : 'pr-light'}`}
      data-testid="photoreal-house-stage"
      data-theme={theme}
    >
      <div className="pr-aspect-frame">
        <img
          src={imgSrc}
          alt="四室两厅两卫建筑级写实剖视图"
          className="pr-render-img"
          draggable={false}
        />

        {/* 柔和边缘渐变，使棚拍底色与画布无缝融合 */}
        <div className="pr-vignette" aria-hidden="true" />

        {/* 实时分房间灯光与暗度叠加层 */}
        <div className="pr-lighting-layer" aria-hidden="true">
          {roomStates.map((rs) => {
            const pos = isDark ? rs.spot.darkPos : rs.spot.lightPos
            const isSelected = selectedRoom === rs.spot.roomCode
            const acOn = rs.ac ? isOn(rs.ac) : false
            const acMode = String(rs.ac?.state?.mode ?? 'cool')

            return (
              <div key={`glow-${rs.spot.roomCode}`}>
                {rs.lightsOn ? (
                  <div
                    className="pr-room-glow"
                    style={{
                      left: `${pos.x}%`,
                      top: `${pos.y}%`,
                      width: `${pos.rx * 2.45}%`,
                      height: `${pos.ry * 2.45}%`,
                      background: `radial-gradient(ellipse at center, ${hexToRgba(
                        rs.tintHex,
                        isDark
                          ? 0.18 + (rs.brightness / 100) * 0.34
                          : 0.08 + (rs.brightness / 100) * 0.16
                      )} 0%, ${hexToRgba(rs.tintHex, isDark ? 0.08 : 0.03)} 52%, transparent 76%)`,
                    }}
                  />
                ) : (
                  isDark &&
                  rs.lights.length > 0 && (
                    <div
                      className="pr-room-dim"
                      style={{
                        left: `${pos.x}%`,
                        top: `${pos.y}%`,
                        width: `${pos.rx * 2.1}%`,
                        height: `${pos.ry * 2.1}%`,
                      }}
                    />
                  )
                )}

                {acOn && (
                  <div
                    className="pr-room-ac-aura"
                    style={{
                      left: `${pos.x}%`,
                      top: `${pos.y}%`,
                      width: `${pos.rx * 1.7}%`,
                      height: `${pos.ry * 1.7}%`,
                      background:
                        acMode === 'heat'
                          ? 'radial-gradient(circle, rgba(251,146,60,0.18) 0%, transparent 72%)'
                          : 'radial-gradient(circle, rgba(56,189,248,0.16) 0%, transparent 72%)',
                    }}
                  />
                )}

                {isSelected && (
                  <div
                    className="pr-room-focus-ring"
                    style={{
                      left: `${pos.x}%`,
                      top: `${pos.y}%`,
                      width: `${pos.rx * 2.05}%`,
                      height: `${pos.ry * 2.05}%`,
                    }}
                  />
                )}
              </div>
            )
          })}
        </div>

        {/* SVG 连接引导线：把外围毛玻璃卡片轻柔指向对应房间 */}
        {showCards && (
          <svg className="pr-connector-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {roomStates
              .filter((rs) => Boolean(rs.spot.cardAnchor))
              .map((rs) => {
                const pos = isDark ? rs.spot.darkPos : rs.spot.lightPos
                const anchor = isDark ? rs.spot.cardAnchor!.dark : rs.spot.cardAnchor!.light
                const startX = anchor.align === 'left' ? anchor.x + 19.5 : anchor.x
                const startY = anchor.y + 6.5
                const active = selectedRoom === rs.spot.roomCode || rs.lightsOn
                return (
                  <g key={`line-${rs.spot.roomCode}`}>
                    <line
                      x1={startX}
                      y1={startY}
                      x2={pos.x}
                      y2={pos.y}
                      className={`pr-connector-line ${active ? 'active' : ''}`}
                    />
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={selectedRoom === rs.spot.roomCode ? 0.65 : 0.45}
                      className={`pr-connector-dot ${active ? 'active' : ''}`}
                    />
                  </g>
                )
              })}
          </svg>
        )}

        {/* 可点击房间热区 */}
        {roomStates.map((rs) => {
          const pos = isDark ? rs.spot.darkPos : rs.spot.lightPos
          const isSelected = selectedRoom === rs.spot.roomCode
          return (
            <button
              key={`hot-${rs.spot.roomCode}`}
              type="button"
              className={`pr-hotspot ${isSelected ? 'selected' : ''} ${rs.lightsOn ? 'lit' : ''}`}
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              title={`${rs.spot.label}（开启 ${rs.activeCount}/${rs.devices.length}）`}
              onClick={() => onSelectRoom(rs.spot.roomCode)}
            >
              <span className="pr-hotspot-dot" />
              <span className="pr-hotspot-tip">
                {rs.spot.shortLabel}
                {rs.lightsOn ? ` · ${rs.brightness}%` : ''}
              </span>
            </button>
          )
        })}

        {/* NEXUS HOME 风格毛玻璃房间摘要浮卡（四周干净留白区，零遮挡房屋主体） */}
        {showCards &&
          roomStates
            .filter((rs) => Boolean(rs.spot.cardAnchor))
            .map((rs) => {
              const anchor = isDark ? rs.spot.cardAnchor!.dark : rs.spot.cardAnchor!.light
              const isSelected = selectedRoom === rs.spot.roomCode
              return (
                <div
                  key={`card-${rs.spot.roomCode}`}
                  className={`pr-room-card ${isSelected ? 'selected' : ''} ${rs.lightsOn ? 'lit' : ''}`}
                  style={{ left: `${anchor.x}%`, top: `${anchor.y}%` }}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectRoom(rs.spot.roomCode)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onSelectRoom(rs.spot.roomCode)
                    }
                  }}
                >
                  <div className="pr-card-head">
                    <span className="pr-card-title">{rs.spot.shortLabel}</span>
                    {rs.primaryLight && onQuickToggleLight && (
                      <button
                        type="button"
                        className={`pr-card-light-btn ${rs.lightsOn ? 'on' : ''}`}
                        title={rs.lightsOn ? '点击关灯' : '点击开灯'}
                        onClick={(e) => {
                          e.stopPropagation()
                          onQuickToggleLight(rs.primaryLight!)
                        }}
                      >
                        <Lightbulb size={12} />
                      </button>
                    )}
                  </div>

                  <div className="pr-card-metrics">
                    {rs.primaryLight && (
                      <button
                        type="button"
                        className="pr-metric-pill"
                        onClick={(e) => {
                          e.stopPropagation()
                          if (onSelectDevice) onSelectDevice(rs.primaryLight!.deviceKey)
                          else onSelectRoom(rs.spot.roomCode)
                        }}
                      >
                        <Sun size={11} className={rs.lightsOn ? 'ic-amber' : 'ic-muted'} />
                        <span>
                          <small>灯光</small>
                          <b>{rs.lightsOn ? `${rs.brightness}%` : '关'}</b>
                        </span>
                      </button>
                    )}

                    {rs.tempVal !== null && (
                      <span className="pr-metric-pill static">
                        {rs.ac && String(rs.ac.state?.mode) === 'heat' ? (
                          <Flame size={11} className="ic-amber" />
                        ) : (
                          <Snowflake size={11} className={rs.ac && isOn(rs.ac) ? 'ic-cyan' : 'ic-muted'} />
                        )}
                        <span>
                          <small>温度</small>
                          <b>{Math.round(rs.tempVal)}°C</b>
                        </span>
                      </span>
                    )}

                    {rs.tv && (
                      <button
                        type="button"
                        className="pr-metric-pill"
                        onClick={(e) => {
                          e.stopPropagation()
                          if (onSelectDevice) onSelectDevice(rs.tv!.deviceKey)
                          else onSelectRoom(rs.spot.roomCode)
                        }}
                      >
                        <Tv size={11} className={isOn(rs.tv) ? 'ic-cyan' : 'ic-muted'} />
                        <span>
                          <small>电视</small>
                          <b>{isOn(rs.tv) ? '开' : '关'}</b>
                        </span>
                      </button>
                    )}

                    {!rs.tv && rs.fan && (
                      <span className="pr-metric-pill static">
                        <Wind size={11} className={isOn(rs.fan) ? 'ic-cyan' : 'ic-muted'} />
                        <span>
                          <small>空气扇</small>
                          <b>{isOn(rs.fan) ? '运行' : '关'}</b>
                        </span>
                      </span>
                    )}

                    {!rs.tv && !rs.fan && rs.plug && (
                      <span className="pr-metric-pill static">
                        <Flame size={11} className={isOn(rs.plug) ? 'ic-amber' : 'ic-muted'} />
                        <span>
                          <small>净饮机</small>
                          <b>{isOn(rs.plug) ? '开启' : '关'}</b>
                        </span>
                      </span>
                    )}

                    {rs.lock && (
                      <span className="pr-metric-pill static">
                        <Lock size={11} className="ic-green" />
                        <span>
                          <small>门锁</small>
                          <b>{rs.lock.state?.locked ? '已锁' : '开启'}</b>
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
      </div>
    </div>
  )
}
