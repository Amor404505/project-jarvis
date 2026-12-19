import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Cloud,
  CloudRain,
  CloudSnow,
  Cpu,
  Droplets,
  Flame,
  HardDrive,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Volume2,
  Wind,
  X,
  Zap,
} from 'lucide-react'
import {
  DEMO_ENERGY,
  DEMO_HOSTS,
  DEMO_MONITOR,
  DEMO_NETWORK,
  DEMO_TRACKS,
  DEMO_WEATHER,
  type ComputeHostSpec,
  type TrackItem,
} from '../mockTelemetry'
import type { ModalId, WeatherCondition } from '../types'

function WeatherIcon({ icon, size = 18 }: { icon: string; size?: number }) {
  if (icon === 'snow') return <CloudSnow size={size} />
  if (icon === 'rain') return <CloudRain size={size} />
  if (icon === 'sun') return <Sun size={size} />
  if (icon === 'moon') return <Moon size={size} />
  return <Cloud size={size} />
}

export function SparkLine({
  values,
  color = '#28C780',
  secondaryValues,
  secondaryColor = '#38C8FF',
  height = 54,
}: {
  values: number[]
  color?: string
  secondaryValues?: number[]
  secondaryColor?: string
  height?: number
}) {
  const all = secondaryValues ? [...values, ...secondaryValues] : values
  const max = Math.max(1, ...all)
  const min = Math.min(0, ...all)
  const span = Math.max(1, max - min)
  const w = 240

  const toPts = (arr: number[]) =>
    arr
      .map((v, i) => {
        const x = (i / Math.max(1, arr.length - 1)) * w
        const y = height - 4 - ((v - min) / span) * (height - 10)
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')

  const pts = toPts(values)
  const area = `0,${height} ${pts} ${w},${height}`

  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="dio-spark" preserveAspectRatio="none">
      <polygon points={area} fill={color} opacity="0.16" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {secondaryValues && (
        <polyline
          points={toPts(secondaryValues)}
          fill="none"
          stroke={secondaryColor}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.9"
        />
      )}
    </svg>
  )
}

interface DetailModalsProps {
  activeModal: ModalId
  activeHostId: 'nas' | 'win' | 'mac' | null
  onClose: () => void
  onSelectHost: (id: 'nas' | 'win' | 'mac' | null) => void
  onApplyWeather: (w: WeatherCondition) => void
  onLockOrbit: () => void
  musicState: {
    speaker: 'living' | 'master'
    trackIdx: number
    playing: boolean
    progress: number
    volume: number
    shuffle: boolean
  }
  onMusicChange: (patch: Partial<DetailModalsProps['musicState']>) => void
}

export function DetailModals({
  activeModal,
  activeHostId,
  onClose,
  onSelectHost,
  onApplyWeather,
  onLockOrbit,
  musicState,
  onMusicChange,
}: DetailModalsProps) {
  const [energyTab, setEnergyTab] = useState<'month' | 'day' | 'bill' | 'tier'>('month')
  const [warmLightOn, setWarmLightOn] = useState(DEMO_MONITOR.warmLightOn)
  const [ptzStatus, setPtzStatus] = useState('标准巡航位')

  if (!activeModal) return null

  return (
    <div
      className="dio-modal-backdrop"
      onClick={onClose}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="dio-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* 1. 用电与电费详情弹窗（参考 f_17 / f_32） */}
        {activeModal === 'energy' && (
          <>
            <div className="dio-modal-head">
              <div className="dio-modal-title">
                <Zap size={18} />
                <span>国家电网 · 用电与账单详情</span>
                <em className="dio-demo-tag">模拟演示数据</em>
              </div>
              <button type="button" className="dio-icon-btn" onClick={onClose} aria-label="关闭">
                <X size={16} />
              </button>
            </div>

            <div className="dio-tabs">
              {[
                { id: 'month', label: '月度用电' },
                { id: 'day', label: '今日曲线' },
                { id: 'bill', label: '月度账单' },
                { id: 'tier', label: '阶梯电价' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={energyTab === t.id ? 'active' : ''}
                  onClick={() => setEnergyTab(t.id as typeof energyTab)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="dio-modal-grid2">
              <div className="dio-stat-panel">
                <div className="dio-stat-label">12 月累计用电进度</div>
                <div className="dio-stat-big">
                  {DEMO_ENERGY.monthKwh.toFixed(2)} <span>kWh</span>
                </div>
                <div className="dio-progress">
                  <div
                    className="dio-progress-fill warm"
                    style={{ width: `${Math.min(100, (DEMO_ENERGY.monthKwh / DEMO_ENERGY.monthTierLimit) * 100)}%` }}
                  />
                </div>
                <div className="dio-stat-meta">
                  <span>{DEMO_ENERGY.tierLabel}</span>
                  <span>阈值 {DEMO_ENERGY.monthTierLimit} kWh</span>
                </div>
                <div className="dio-mini-kpis">
                  <div>
                    <small>今日用电</small>
                    <strong>{DEMO_ENERGY.todayKwh} kWh</strong>
                  </div>
                  <div>
                    <small>昨日对比</small>
                    <strong>{DEMO_ENERGY.yesterdayKwh} kWh</strong>
                  </div>
                  <div>
                    <small>当前功率</small>
                    <strong>{DEMO_ENERGY.powerWatts} W</strong>
                  </div>
                  <div>
                    <small>预计电费</small>
                    <strong>¥{DEMO_ENERGY.monthCostYuan.toFixed(2)}</strong>
                  </div>
                </div>
                {energyTab === 'day' && (
                  <div style={{ marginTop: 12 }}>
                    <div className="dio-stat-label">今日 24h 用电负荷曲线</div>
                    <SparkLine values={DEMO_ENERGY.hourlySeries} color="#FFB94E" height={78} />
                  </div>
                )}
              </div>

              <div className="dio-stat-panel dio-scroll-panel">
                <div className="dio-stat-label">
                  {energyTab === 'bill' ? '月度电费明细' : '1–12 月用电柱状对比'}
                </div>
                <div className="dio-bar-list">
                  {DEMO_ENERGY.monthly.map((m) => (
                    <div key={m.month} className="dio-bar-row">
                      <span>{m.month}</span>
                      <div className="dio-bar-track">
                        <div className="dio-bar-fill" style={{ width: `${(m.kwh / 360) * 100}%` }} />
                      </div>
                      <strong>{energyTab === 'bill' ? `¥${m.cost.toFixed(1)}` : `${m.kwh} kWh`}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {/* 2. 室外天气 7 日预报弹窗（参考 f_33） */}
        {activeModal === 'weather' && (
          <>
            <div className="dio-modal-head">
              <div className="dio-modal-title">
                <CloudSnow size={18} />
                <span>室外天气与 7 日预报</span>
                <em className="dio-demo-tag">模拟演示数据</em>
              </div>
              <button type="button" className="dio-icon-btn" onClick={onClose} aria-label="关闭">
                <X size={16} />
              </button>
            </div>

            <div className="dio-weather-hero">
              <div>
                <div className="dio-weather-temp">{DEMO_WEATHER.temp}°C</div>
                <div className="dio-weather-sub">
                  {DEMO_WEATHER.summary} · 体感 {DEMO_WEATHER.feelsLike}°C
                </div>
              </div>
              <div className="dio-weather-metrics">
                <div><Droplets size={14} /> 湿度 {DEMO_WEATHER.humidity}%</div>
                <div><Wind size={14} /> {DEMO_WEATHER.windDir} {DEMO_WEATHER.windMs} m/s</div>
                <div><CloudRain size={14} /> 降水 {DEMO_WEATHER.precipMm} mm</div>
                <div><Sunrise size={14} /> 日出 {DEMO_WEATHER.sunrise}</div>
                <div><Sunset size={14} /> 日落 {DEMO_WEATHER.sunset}</div>
                <div><Thermometer size={14} /> AQI {DEMO_WEATHER.aqi} 优</div>
              </div>
            </div>

            <div className="dio-week-strip">
              {DEMO_WEATHER.weekly.map((d) => (
                <button
                  key={d.day}
                  type="button"
                  className="dio-day-card"
                  onClick={() => {
                    if (d.icon === 'snow') onApplyWeather('snow')
                    else if (d.icon === 'rain') onApplyWeather('rain')
                    else if (d.icon === 'sun') onApplyWeather('sunny')
                    else onApplyWeather('cloudy')
                  }}
                  title="点击同步 3D 天气特效"
                >
                  <small>{d.day} · {d.date}</small>
                  <WeatherIcon icon={d.icon} size={22} />
                  <span>{d.cond}</span>
                  <strong>{d.low}° / {d.high}°</strong>
                  <em>降水 {d.pop}%</em>
                </button>
              ))}
            </div>
          </>
        )}

        {/* 3. 家庭算力中心 & 单主机详情弹窗（参考 f_16 / f_18 / f_34 / f_35） */}
        {activeModal === 'compute' && (
          <ComputeModalBody
            activeHostId={activeHostId}
            onSelectHost={onSelectHost}
            onClose={onClose}
          />
        )}

        {/* 4. 音箱与音乐点歌弹窗（参考 f_40） */}
        {activeModal === 'music' && (
          <MusicModalBody musicState={musicState} onMusicChange={onMusicChange} onClose={onClose} onLockOrbit={onLockOrbit} />
        )}

        {/* 5. 智能宠物小屋 / 双路监控弹窗（参考 f_07 / f_37） */}
        {activeModal === 'monitor' && (
          <>
            <div className="dio-modal-head">
              <div className="dio-modal-title">
                <Camera size={18} />
                <span>{DEMO_MONITOR.title}</span>
                <em className="dio-demo-tag">模拟占位 · 预留 RTSP/WebRTC</em>
              </div>
              <button type="button" className="dio-icon-btn" onClick={onClose} aria-label="关闭">
                <X size={16} />
              </button>
            </div>

            <div className="dio-monitor-grid">
              {DEMO_MONITOR.cameras.map((cam, idx) => (
                <div key={cam.id} className="dio-cam-box">
                  <div className="dio-cam-feed">
                    <span className="dio-cam-live">● STANDBY {idx + 1}</span>
                    <Camera size={32} opacity={0.45} />
                    <strong>{cam.name}</strong>
                    <small>{cam.status}</small>
                  </div>
                </div>
              ))}
            </div>

            <div className="dio-monitor-bar">
              <div className="dio-monitor-readings">
                <span><Thermometer size={14} /> 舱内温度 {DEMO_MONITOR.tempC}°C</span>
                <span><Droplets size={14} /> 湿度 {DEMO_MONITOR.humidity}%</span>
                <span>状态：{ptzStatus}</span>
              </div>
              <div className="dio-monitor-btns">
                <button
                  type="button"
                  className={warmLightOn ? 'active' : ''}
                  onClick={() => setWarmLightOn((v) => !v)}
                >
                  <Flame size={14} /> 暖灯 {warmLightOn ? '开启' : '关闭'}
                </button>
                <button type="button" onClick={() => setPtzStatus('云台已上抬')}>
                  <ArrowUp size={14} /> 上升
                </button>
                <button type="button" onClick={() => setPtzStatus('云台已下俯')}>
                  <ArrowDown size={14} /> 下降
                </button>
                <button type="button" onClick={() => setPtzStatus('已回中复位')}>
                  <RotateCcw size={14} /> 复位
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function ComputeModalBody({
  activeHostId,
  onSelectHost,
  onClose,
}: {
  activeHostId: 'nas' | 'win' | 'mac' | null
  onSelectHost: (id: 'nas' | 'win' | 'mac' | null) => void
  onClose: () => void
}) {
  const host: ComputeHostSpec | undefined = DEMO_HOSTS.find((h) => h.id === activeHostId)

  if (host) {
    const memPct = (host.memUsedGb / host.memTotalGb) * 100
    return (
      <>
        <div className="dio-modal-head">
          <div className="dio-modal-title">
            <Cpu size={18} />
            <span>{host.name} · {host.model}</span>
            <em className="dio-demo-tag">模拟演示数据</em>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="dio-pill-sm" onClick={() => onSelectHost(null)}>
              返回 6 宫格总览
            </button>
            <button type="button" className="dio-icon-btn" onClick={onClose} aria-label="关闭">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="dio-host-kpis">
          <div><small>CPU 占用</small><strong>{host.cpuPct.toFixed(1)}%</strong></div>
          <div><small>内存占用</small><strong>{host.memUsedGb} / {host.memTotalGb} GB</strong></div>
          <div><small>温度 / 功耗</small><strong>{host.tempC}°C · {host.powerW} W</strong></div>
          <div><small>网络速率</small><strong>↓{host.downKbs} / ↑{host.upKbs} KB/s</strong></div>
          <div><small>内网 IP</small><strong>{host.ip}</strong></div>
          <div><small>连续运行</small><strong>{host.uptime}</strong></div>
        </div>

        <div className="dio-modal-grid2">
          <div className="dio-stat-panel">
            <div className="dio-stat-label">近 1 小时 CPU / 内存双趋势曲线</div>
            <SparkLine values={host.cpuSeries} secondaryValues={host.memSeries} height={92} />
            <div className="dio-stat-meta" style={{ marginTop: 8 }}>
              <span>● CPU ({host.cpuPct}%)</span>
              <span>● 内存 ({memPct.toFixed(0)}%)</span>
              <span>主频 {host.freqGhz} GHz</span>
            </div>
          </div>

          <div className="dio-stat-panel">
            <div className="dio-stat-label"><HardDrive size={13} /> 磁盘 / 存储空间与温度</div>
            <div className="dio-disk-list">
              {host.disks.map((d) => {
                const pct = (d.usedTb / d.totalTb) * 100
                return (
                  <div key={d.name} className="dio-disk-row">
                    <div className="dio-disk-head">
                      <span>{d.name}</span>
                      <small>{d.tempC}°C · {d.status}</small>
                    </div>
                    <div className="dio-progress">
                      <div className="dio-progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="dio-disk-foot">
                      {d.usedTb} TB / {d.totalTb} TB ({pct.toFixed(0)}%)
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </>
    )
  }

  // 6 宫格总览（参考 f_16 / f_18）
  return (
    <>
      <div className="dio-modal-head">
        <div className="dio-modal-title">
          <Cpu size={18} />
          <span>家庭算力与环境总览</span>
          <em className="dio-demo-tag">模拟演示数据</em>
        </div>
        <button type="button" className="dio-icon-btn" onClick={onClose} aria-label="关闭">
          <X size={16} />
        </button>
      </div>
      <div className="dio-overview-6">
        <div className="dio-ov-card">
          <small>室外天气</small>
          <strong>{DEMO_WEATHER.temp}°C</strong>
          <span>{DEMO_WEATHER.summary}</span>
        </div>
        <div className="dio-ov-card">
          <small>今日用电</small>
          <strong>{DEMO_ENERGY.todayKwh} kWh</strong>
          <span>实时功率 {DEMO_ENERGY.powerWatts} W</span>
        </div>
        <div className="dio-ov-card">
          <small>网络速率</small>
          <strong>↓ {DEMO_NETWORK.downKbs} KB/s</strong>
          <span>↑ {DEMO_NETWORK.upKbs} KB/s · {DEMO_NETWORK.latencyMs}ms</span>
        </div>
        {DEMO_HOSTS.map((h) => (
          <button
            key={h.id}
            type="button"
            className="dio-ov-card clickable"
            onClick={() => onSelectHost(h.id)}
          >
            <small>{h.name}</small>
            <strong>CPU {h.cpuPct.toFixed(1)}%</strong>
            <span>内存 {h.memUsedGb}/{h.memTotalGb}G · {h.tempC}°C</span>
          </button>
        ))}
      </div>
    </>
  )
}

function MusicModalBody({
  musicState,
  onMusicChange,
  onClose,
  onLockOrbit,
}: {
  musicState: DetailModalsProps['musicState']
  onMusicChange: DetailModalsProps['onMusicChange']
  onClose: () => void
  onLockOrbit: () => void
}) {
  const track: TrackItem = DEMO_TRACKS[musicState.trackIdx % DEMO_TRACKS.length]
  const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
  const curSec = (musicState.progress / 100) * track.durationSec

  return (
    <>
      <div className="dio-modal-head">
        <div className="dio-tabs" style={{ margin: 0 }}>
          <button
            type="button"
            className={musicState.speaker === 'living' ? 'active' : ''}
            onClick={() => onMusicChange({ speaker: 'living' })}
          >
            客厅音箱
          </button>
          <button
            type="button"
            className={musicState.speaker === 'master' ? 'active' : ''}
            onClick={() => onMusicChange({ speaker: 'master' })}
          >
            主卧音箱
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <em className="dio-demo-tag">模拟播放器</em>
          <button type="button" className="dio-icon-btn" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="dio-music-grid">
        <div className="dio-music-left">
          <div
            className={`dio-vinyl ${musicState.playing ? 'spinning' : ''}`}
            style={{ background: track.coverGradient }}
          >
            <div className="dio-vinyl-hole" />
          </div>
          <h3>{track.title}</h3>
          <p>{track.artist} · {musicState.speaker === 'living' ? '客厅音箱' : '主卧音箱'}</p>

          <div className="dio-music-progress">
            <small>{fmt(curSec)}</small>
            <input
              type="range"
              min={0}
              max={100}
              value={musicState.progress}
              onPointerDown={(e) => { e.stopPropagation(); onLockOrbit() }}
              onMouseDown={(e) => { e.stopPropagation(); onLockOrbit() }}
              onTouchStart={(e) => { e.stopPropagation(); onLockOrbit() }}
              onChange={(e) => onMusicChange({ progress: Number(e.target.value) })}
            />
            <small>{fmt(track.durationSec)}</small>
          </div>

          <div className="dio-music-controls">
            <button
              type="button"
              className={musicState.shuffle ? 'active' : ''}
              onClick={() => onMusicChange({ shuffle: !musicState.shuffle })}
              aria-label="随机播放"
            >
              <Shuffle size={15} />
            </button>
            <button
              type="button"
              onClick={() => onMusicChange({ trackIdx: (musicState.trackIdx - 1 + DEMO_TRACKS.length) % DEMO_TRACKS.length, progress: 0 })}
              aria-label="上一曲"
            >
              <SkipBack size={18} />
            </button>
            <button
              type="button"
              className="play-main"
              onClick={() => onMusicChange({ playing: !musicState.playing })}
              aria-label={musicState.playing ? '暂停' : '播放'}
            >
              {musicState.playing ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <button
              type="button"
              onClick={() => onMusicChange({ trackIdx: (musicState.trackIdx + 1) % DEMO_TRACKS.length, progress: 0 })}
              aria-label="下一曲"
            >
              <SkipForward size={18} />
            </button>
            <div className="dio-vol-wrap">
              <Volume2 size={14} />
              <input
                type="range"
                min={0}
                max={100}
                value={musicState.volume}
                onPointerDown={(e) => { e.stopPropagation(); onLockOrbit() }}
                onMouseDown={(e) => { e.stopPropagation(); onLockOrbit() }}
                onTouchStart={(e) => { e.stopPropagation(); onLockOrbit() }}
                onChange={(e) => onMusicChange({ volume: Number(e.target.value) })}
              />
            </div>
          </div>
        </div>

        <div className="dio-stat-panel dio-scroll-panel">
          <div className="dio-stat-label">播放队列 · {DEMO_TRACKS.length} 首（点歌即播）</div>
          <div className="dio-track-list">
            {DEMO_TRACKS.map((t, idx) => (
              <button
                key={t.id}
                type="button"
                className={`dio-track-row ${idx === musicState.trackIdx ? 'active' : ''}`}
                onClick={() => onMusicChange({ trackIdx: idx, playing: true, progress: 0 })}
              >
                <span className="dio-track-idx">{idx + 1}</span>
                <div className="dio-track-meta">
                  <strong>{t.title}</strong>
                  <small>{t.artist}</small>
                </div>
                <span>{fmt(t.durationSec)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
