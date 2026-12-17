import type { SmartHomeDeviceView } from '../types'

interface EnergyDonutCardProps {
  devices: SmartHomeDeviceView[]
  totalPowerWatts: number
  estimatedDailyKwh: number
  estimatedMonthlyCostRmb: number
}

const CATEGORY_MAP: Record<string, { label: string; color: string }> = {
  AC: { label: '空调暖通', color: '#38bdf8' },
  PC_STATION: { label: '电竞工作站', color: '#a855f7' },
  LIGHT: { label: '全屋照明', color: '#fbbf24' },
  TV: { label: '影音娱乐', color: '#3b82f6' },
  WASHER: { label: '生活家电', color: '#10b981' },
  PLUG: { label: '厨卫插座', color: '#f97316' },
}

export function EnergyDonutCard({
  devices,
  totalPowerWatts,
  estimatedDailyKwh,
  estimatedMonthlyCostRmb,
}: EnergyDonutCardProps) {
  const buckets = new Map<string, { label: string; color: string; watts: number }>()
  for (const d of devices) {
    const t = d.deviceType.toUpperCase()
    if (t === 'POWER_METER') continue
    const cfg = CATEGORY_MAP[t] ?? { label: '其他设备', color: '#64748b' }
    const prev = buckets.get(cfg.label) ?? { ...cfg, watts: 0 }
    prev.watts += Math.max(0, d.powerWatts)
    buckets.set(cfg.label, prev)
  }

  const slices = Array.from(buckets.values())
    .filter((s) => s.watts > 0.1)
    .sort((a, b) => b.watts - a.watts)

  const sumWatts = slices.reduce((acc, s) => acc + s.watts, 0) || 1
  const radius = 42
  const circumference = 2 * Math.PI * radius
  let accOffset = 0

  return (
    <div className="sh-donut-card">
      <div className="sh-donut-kpis">
        <div>
          <span className="muted-xs">实时总功率</span>
          <strong style={{ display: 'block', fontSize: 20 }}>{totalPowerWatts.toFixed(1)} W</strong>
        </div>
        <div>
          <span className="muted-xs">预估日用电</span>
          <strong style={{ display: 'block', fontSize: 20 }}>{estimatedDailyKwh.toFixed(1)} kWh</strong>
        </div>
        <div>
          <span className="muted-xs">预估月电费</span>
          <strong style={{ display: 'block', fontSize: 20 }}>¥{estimatedMonthlyCostRmb.toFixed(0)}</strong>
        </div>
      </div>

      <div className="sh-donut-body">
        <svg width="114" height="114" viewBox="0 0 114 114" aria-label="分品类实时功耗占比">
          <circle cx="57" cy="57" r={radius} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="14" />
          {slices.map((s) => {
            const len = (s.watts / sumWatts) * circumference
            const dashArray = `${len} ${circumference - len}`
            const dashOffset = -accOffset
            accOffset += len
            return (
              <circle
                key={s.label}
                cx="57"
                cy="57"
                r={radius}
                fill="none"
                stroke={s.color}
                strokeWidth="14"
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 57 57)"
              />
            )
          })}
          <text x="57" y="54" textAnchor="middle" fill="currentColor" fontSize="13" fontWeight="700">
            {Math.round(totalPowerWatts)}W
          </text>
          <text x="57" y="70" textAnchor="middle" fill="#94a3b8" fontSize="10">
            虚拟/HA估算
          </text>
        </svg>

        <div className="sh-donut-legend">
          {slices.map((s) => (
            <div key={s.label} className="sh-donut-legend-row">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <i className="sh-legend-dot" style={{ background: s.color }} />
                {s.label}
              </span>
              <span>
                <strong>{Math.round((s.watts / sumWatts) * 100)}%</strong> ({s.watts.toFixed(1)}W)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
