import { useState } from 'react'
import {
  ChevronRight,
  Eye,
  EyeOff,
  Lightbulb,
  Moon,
  Power,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  SunMedium,
} from 'lucide-react'
import type { DioramaThemeMode, FloorplanData, LightingMap } from './types'

interface ControlPanelProps {
  floorplan: FloorplanData
  lightingMap: LightingMap
  mode: DioramaThemeMode
  showHotspots: boolean
  onModeChange: (mode: DioramaThemeMode) => void
  onToggleLight: (id: string) => void
  onBrightnessChange: (id: string, value: number) => void
  onAllOn: () => void
  onAllOff: () => void
  onToggleHotspots: () => void
  onResetCamera: () => void
}

export function ControlPanel({
  floorplan,
  lightingMap,
  mode,
  showHotspots,
  onModeChange,
  onToggleLight,
  onBrightnessChange,
  onAllOn,
  onAllOff,
  onToggleHotspots,
  onResetCamera,
}: ControlPanelProps) {
  const [collapsed, setCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false,
  )

  const allLights = floorplan.rooms.flatMap((room) => room.lights)
  const onCount = allLights.filter((l) => lightingMap[l.id]?.on).length
  const totalCount = allLights.length

  if (collapsed) {
    return (
      <button
        type="button"
        className={`diorama-panel-fab ${mode === 'day' ? 'is-day' : 'is-night'}`}
        onClick={() => setCollapsed(false)}
        aria-label="展开智能中控面板"
      >
        <SlidersHorizontal size={16} />
        <span>灯光控制</span>
        <span className="diorama-fab-badge">
          {onCount}/{totalCount}
        </span>
      </button>
    )
  }

  return (
    <aside
      className={`diorama-panel ${mode === 'day' ? 'is-day' : 'is-night'}`}
      aria-label="全屋智能灯光中控面板"
    >
      {/* Header */}
      <div className="diorama-panel-header">
        <div>
          <div className="diorama-panel-title">全屋照明中控</div>
          <div className="diorama-panel-sub">
            {onCount} / {totalCount} 路灯具开启 · 暖光 3000K–4000K
          </div>
        </div>
        <button
          type="button"
          className="diorama-icon-btn"
          onClick={() => setCollapsed(true)}
          title="收起面板"
          aria-label="收起面板"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Day / Night Segmented Switch */}
      <div className="diorama-segmented" role="group" aria-label="昼夜环境模式">
        <button
          type="button"
          className={`diorama-seg-btn ${mode === 'night' ? 'active' : ''}`}
          onClick={() => onModeChange('night')}
        >
          <Moon size={14} />
          <span>夜间暗光</span>
        </button>
        <button
          type="button"
          className={`diorama-seg-btn ${mode === 'day' ? 'active' : ''}`}
          onClick={() => onModeChange('day')}
        >
          <Sun size={14} />
          <span>日间自然光</span>
        </button>
      </div>

      {/* Quick Whole-Home Actions */}
      <div className="diorama-actions-row">
        <button type="button" className="diorama-action-pill is-warm" onClick={onAllOn}>
          <SunMedium size={14} />
          <span>一键全开</span>
        </button>
        <button type="button" className="diorama-action-pill" onClick={onAllOff}>
          <Power size={14} />
          <span>一键全关</span>
        </button>
      </div>

      {/* Utility View Row */}
      <div className="diorama-utils-row">
        <button
          type="button"
          className={`diorama-util-btn ${showHotspots ? 'active' : ''}`}
          onClick={onToggleHotspots}
        >
          {showHotspots ? <Eye size={13} /> : <EyeOff size={13} />}
          <span>{showHotspots ? '隐藏热区' : '显示热区'}</span>
        </button>
        <button type="button" className="diorama-util-btn" onClick={onResetCamera}>
          <RotateCcw size={13} />
          <span>重置视角</span>
        </button>
      </div>

      {/* Room-Grouped Dynamic Light List */}
      <div className="diorama-light-scroll">
        {floorplan.rooms.map((room) => (
          <div key={room.id} className="diorama-room-group">
            {room.lights.map((light) => {
              const st = lightingMap[light.id] ?? {
                on: light.defaultOn,
                brightness: light.defaultBrightness,
              }
              const pct = st.on ? st.brightness : 0
              return (
                <div
                  key={light.id}
                  className={`diorama-light-card ${st.on ? 'is-on' : 'is-off'}`}
                >
                  <div className="diorama-light-row">
                    <button
                      type="button"
                      className={`diorama-light-bulb ${st.on ? 'is-on' : ''}`}
                      onClick={() => onToggleLight(light.id)}
                      aria-label={`开关${light.name}`}
                    >
                      {st.on ? <SunMedium size={15} /> : <Lightbulb size={15} />}
                    </button>

                    <div className="diorama-light-meta" onClick={() => onToggleLight(light.id)}>
                      <div className="diorama-light-name">{light.name}</div>
                      <div className="diorama-light-info">
                        <span>{light.colorTempLabel}</span>
                        <span>·</span>
                        <span>{st.on ? `亮度 ${st.brightness}%` : '已关闭'}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={st.on}
                      aria-label={`${light.name}开关`}
                      className={`diorama-toggle ${st.on ? 'is-on' : ''}`}
                      onClick={() => onToggleLight(light.id)}
                    >
                      <span className="diorama-toggle-thumb" />
                    </button>
                  </div>

                  {/* Brightness Intensity Slider */}
                  <div className="diorama-slider-wrap">
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={1}
                      value={st.brightness}
                      onChange={(e) => onBrightnessChange(light.id, Number(e.target.value))}
                      className="diorama-slider"
                      aria-label={`${light.name}亮度`}
                      style={{
                        background: `linear-gradient(90deg, ${
                          st.on ? '#F5B959' : 'rgba(148,163,184,0.35)'
                        } 0%, ${st.on ? '#FFE0A3' : 'rgba(148,163,184,0.35)'} ${pct}%, ${
                          mode === 'day' ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.12)'
                        } ${pct}%, ${
                          mode === 'day' ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.12)'
                        } 100%)`,
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>

      {/* Data Decoupling Footer */}
      <div className="diorama-panel-footer">
        <span className="diorama-footer-dot" />
        <span>数据驱动 · src/data/floorplan.json ({floorplan.rooms.length} 空间 / {totalCount} 灯)</span>
      </div>
    </aside>
  )
}
