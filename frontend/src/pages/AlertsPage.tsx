import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { fetchAlerts } from '../api'
import type { Alert } from '../types'
import { useRep } from '../context/RepContext'
import { KPICard } from '../components/KPICard'
import { Button } from '../components/Button'
import {
  Bug, CloudRain, TrendingUp, AlertCircle, CheckCircle2,
  ChevronDown, ChevronRight, Package, Clock, MapPin, Zap,
} from 'lucide-react'

// ── Alert type helpers ─────────────────────────────────────────────────────

type AlertCategory = 'pest' | 'demand' | 'weather' | 'stock' | 'visit'

function categorise(alert_type: string): AlertCategory {
  if (alert_type === 'pest_outbreak') return 'pest'
  if (alert_type === 'demand_spike') return 'demand'
  if (alert_type === 'ndvi_crash') return 'weather'
  if (alert_type === 'stockout_risk') return 'stock'
  if (alert_type === 'visit_gap') return 'visit'
  return 'demand'
}

const CATEGORY_META: Record<AlertCategory, {
  label: string; icon: ReactNode;
  bg: string; border: string; leftBar: string; titleColor: string; badgeBg: string; badgeColor: string;
}> = {
  pest: {
    label: 'Pest Outbreak', icon: <Bug size={16} />,
    bg: '#fff5f5', border: '#fecaca', leftBar: '#dc2626', titleColor: '#991b1b',
    badgeBg: '#fee2e2', badgeColor: '#dc2626',
  },
  demand: {
    label: 'Demand Spike', icon: <TrendingUp size={16} />,
    bg: '#f0fdf4', border: '#bbf7d0', leftBar: '#16a34a', titleColor: '#166534',
    badgeBg: '#dcfce7', badgeColor: '#16a34a',
  },
  stock: {
    label: 'Stockout Risk', icon: <Package size={16} />,
    bg: '#fff7ed', border: '#fed7aa', leftBar: '#d97706', titleColor: '#92400e',
    badgeBg: '#ffedd5', badgeColor: '#d97706',
  },
  weather: {
    label: 'NDVI / Crop Stress', icon: <CloudRain size={16} />,
    bg: '#fffbeb', border: '#fde68a', leftBar: '#b45309', titleColor: '#78350f',
    badgeBg: '#fef3c7', badgeColor: '#b45309',
  },
  visit: {
    label: 'Visit Gap', icon: <Clock size={16} />,
    bg: '#f0f9ff', border: '#bae6fd', leftBar: '#0284c7', titleColor: '#0c4a6e',
    badgeBg: '#e0f2fe', badgeColor: '#0284c7',
  },
}

const SEVERITY_ORDER: Record<string, number> = { low: 0, medium: 1, high: 2, critical: 3 }

const SEVERITY_STYLE: Record<string, { bg: string; color: string; label: string }> = {
  critical: { bg: '#dc2626', color: 'white', label: 'CRITICAL' },
  high:     { bg: '#d97706', color: 'white', label: 'HIGH' },
  medium:   { bg: '#0284c7', color: 'white', label: 'MEDIUM' },
  low:      { bg: '#64748b', color: 'white', label: 'LOW' },
}

interface AlertsPageProps {
  readonly showToast: (msg: string) => void
  readonly onAlertCountChange: (n: number) => void
  readonly viewMode: 'desktop' | 'mobile'
}

export function AlertsPage({ showToast, onAlertCountChange, viewMode }: AlertsPageProps) {
  const { repId } = useRep()
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())
  const [resolved, setResolved] = useState<Set<string>>(new Set())
  const [showResolved, setShowResolved] = useState(false)
  const [filter, setFilter] = useState<'all' | AlertCategory>('all')

  useEffect(() => {
    fetchAlerts(repId ? { rep_id: repId } : undefined).then(data => {
      setAlerts(data)
      onAlertCountChange(data.length)
    })
  }, [repId])

  const getKey = (a: Alert, i: number) => a.id ?? `${a.entity_id}-${a.alert_type}-${i}`

  const active = alerts.filter((a, i) => {
    const key = getKey(a, i)
    return !dismissed.has(key) && !resolved.has(key)
  })

  const resolvedList = alerts.filter((a, i) => resolved.has(getKey(a, i)))

  const displayed = filter === 'all'
    ? active
    : active.filter(a => categorise(a.alert_type) === filter)

  const pestCount  = active.filter(a => categorise(a.alert_type) === 'pest').length
  const demandCount = active.filter(a => categorise(a.alert_type) === 'demand').length
  const stockCount = active.filter(a => categorise(a.alert_type) === 'stock').length

  const dismiss = (key: string) => {
    setDismissed(prev => new Set(prev).add(key))
    onAlertCountChange(active.filter((a, i) => getKey(a, i) !== key).length)
  }

  const resolve = (key: string) => {
    setResolved(prev => new Set(prev).add(key))
    onAlertCountChange(active.filter((a, i) => getKey(a, i) !== key).length)
    showToast('✓ Alert marked as actioned')
  }

  const FILTER_OPTIONS: { key: 'all' | AlertCategory; label: string; count: number; icon: ReactNode }[] = [
    { key: 'all',    label: 'All',          count: active.length, icon: <AlertCircle size={12} /> },
    { key: 'pest',   label: 'Pest',         count: pestCount,     icon: <Bug size={12} /> },
    { key: 'demand', label: 'Demand',       count: demandCount,   icon: <TrendingUp size={12} /> },
    { key: 'stock',  label: 'Stockout',     count: stockCount,    icon: <Package size={12} /> },
    { key: 'weather',label: 'Crop Stress',  count: active.filter(a => categorise(a.alert_type) === 'weather').length, icon: <CloudRain size={12} /> },
    { key: 'visit',  label: 'Visit Gap',    count: active.filter(a => categorise(a.alert_type) === 'visit').length, icon: <Clock size={12} /> },
  ]

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: 20 }}>
      {/* KPI row */}
      <div style={{ display: 'grid', gridTemplateColumns: viewMode === 'mobile' ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
        <KPICard label="Active alerts" value={active.length} delta="in your territory" deltaType="down" icon={<AlertCircle size={18} style={{ color: '#dc2626' }} />} />
        <KPICard label="Pest outbreaks" value={pestCount} delta="needs immediate action" icon={<Bug size={18} style={{ color: '#dc2626' }} />} />
        <KPICard label="Demand spikes" value={demandCount} delta="revenue opportunity" deltaType="up" icon={<TrendingUp size={18} style={{ color: '#16a34a' }} />} />
        <KPICard label="Actioned" value={resolvedList.length} delta="this session" deltaType="up" icon={<CheckCircle2 size={18} style={{ color: '#16a34a' }} />} />
      </div>

      {/* Filter bar */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        {FILTER_OPTIONS.map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '5px 12px', borderRadius: 20, fontSize: 12, cursor: 'pointer',
              background: filter === f.key ? '#0f172a' : '#f8fafc',
              color: filter === f.key ? 'white' : '#374151',
              border: `1px solid ${filter === f.key ? '#0f172a' : '#e2e8f0'}`,
              fontWeight: filter === f.key ? 600 : 400,
              transition: 'all 0.15s',
            }}
          >
            {f.icon}
            {f.label}
            {f.count > 0 && (
              <span style={{
                background: filter === f.key ? 'rgba(255,255,255,0.25)' : '#e2e8f0',
                color: filter === f.key ? 'white' : '#64748b',
                borderRadius: 9999, fontSize: 10, padding: '1px 6px', fontWeight: 700,
              }}>{f.count}</span>
            )}
          </button>
        ))}
      </div>

      {/* Empty state */}
      {displayed.length === 0 && (
        <div style={{ textAlign: 'center', padding: '64px 20px', color: '#6b7280' }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>
            {filter === 'pest' ? '🌿' : filter === 'demand' ? '📈' : '✅'}
          </div>
          <div style={{ fontWeight: 600, color: '#374151', marginBottom: 6 }}>
            {filter === 'all' ? 'No active alerts — territory looking healthy' : `No ${filter} alerts right now`}
          </div>
          {filter !== 'all' && (
            <button onClick={() => setFilter('all')} style={{ fontSize: 12, color: '#16a34a', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}>
              View all alerts
            </button>
          )}
        </div>
      )}

      {/* Alert cards */}
      {displayed.map((a, i) => {
        const key = getKey(a, i)
        const cat = categorise(a.alert_type)
        const meta = CATEGORY_META[cat]
        const sev = SEVERITY_STYLE[a.severity] ?? SEVERITY_STYLE.medium
        const isCritical = a.severity === 'critical'

        // Parse detail into bullet-friendly segments
        const actionPoints = a.action.split('. ').filter(Boolean)

        return (
          <div key={key} style={{
            background: meta.bg,
            border: `1px solid ${meta.border}`,
            borderLeft: `4px solid ${meta.leftBar}`,
            borderRadius: 10,
            marginBottom: 14,
            overflow: 'hidden',
            boxShadow: isCritical ? `0 2px 12px ${meta.leftBar}33` : '0 1px 4px rgba(0,0,0,0.06)',
          }}>
            {/* Card header */}
            <div style={{
              padding: '14px 18px 10px',
              display: 'flex', alignItems: 'flex-start', gap: 12,
              borderBottom: `1px solid ${meta.border}`,
            }}>
              {/* Type icon */}
              <div style={{
                width: 36, height: 36, borderRadius: 8, flexShrink: 0,
                background: meta.badgeBg,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: meta.leftBar,
              }}>
                {meta.icon}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                {/* Badges row */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
                  <span style={{
                    background: sev.bg, color: sev.color,
                    fontSize: 10, fontWeight: 700, padding: '2px 8px',
                    borderRadius: 4, letterSpacing: '0.5px',
                    display: 'flex', alignItems: 'center', gap: 4,
                  }}>
                    {isCritical && <Zap size={9} />}
                    {sev.label}
                  </span>
                  <span style={{
                    background: meta.badgeBg, color: meta.titleColor,
                    fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 4,
                    display: 'flex', alignItems: 'center', gap: 4,
                  }}>
                    {meta.icon} {meta.label}
                  </span>
                  <span style={{ fontSize: 10, color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 3 }}>
                    <MapPin size={9} /> {a.district}
                  </span>
                </div>

                {/* Entity + type */}
                <div style={{ fontWeight: 700, fontSize: 14, color: meta.titleColor, marginBottom: 2 }}>
                  {a.entity_id.startsWith('DISTRICT_')
                    ? `${a.district} District — ${a.alert_type.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}`
                    : `${a.entity_id} — ${a.alert_type.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}`
                  }
                </div>
              </div>
            </div>

            {/* Detail body */}
            <div style={{ padding: '14px 18px' }}>
              {/* What happened */}
              <div style={{ fontSize: 13, color: '#374151', marginBottom: 14, lineHeight: 1.6 }}>
                {a.detail}
              </div>

              {/* Recommended actions */}
              <div style={{
                background: 'white', border: `1px solid ${meta.border}`,
                borderRadius: 8, padding: '12px 14px', marginBottom: 14,
              }}>
                <div style={{
                  fontSize: 11, fontWeight: 700, color: meta.titleColor,
                  textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 8,
                  display: 'flex', alignItems: 'center', gap: 6,
                }}>
                  <AlertCircle size={11} /> Recommended Actions
                </div>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {actionPoints.map((pt, pi) => (
                    <li key={pi} style={{ fontSize: 13, color: '#374151', marginBottom: pi < actionPoints.length - 1 ? 6 : 0, lineHeight: 1.5 }}>
                      {pt.endsWith('.') ? pt : `${pt}.`}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Action buttons */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button
                  variant="default"
                  size="sm"
                  style={{ background: meta.leftBar, borderColor: meta.leftBar, gap: 5 }}
                  onClick={() => { showToast('✓ Visit planned and added to route'); resolve(key) }}
                >
                  <CheckCircle2 size={13} /> Plan Visit
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { showToast('✓ Alert marked as actioned'); resolve(key) }}
                  style={{ borderColor: meta.leftBar, color: meta.titleColor }}
                >
                  Mark Actioned ✓
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => dismiss(key)}
                  style={{ color: '#94a3b8', marginLeft: 'auto' }}
                >
                  Dismiss
                </Button>
              </div>
            </div>
          </div>
        )
      })}

      {/* Resolved section */}
      {resolvedList.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <button
            onClick={() => setShowResolved(!showResolved)}
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              background: 'none', border: 'none', cursor: 'pointer',
              color: '#64748b', fontSize: 13, fontWeight: 500, padding: '4px 0',
            }}
          >
            {showResolved ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            Actioned ({resolvedList.length})
          </button>
          {showResolved && resolvedList.map((a, i) => {
            const key = getKey(a, i)
            const meta = CATEGORY_META[categorise(a.alert_type)]
            return (
              <div key={key} style={{
                background: '#f8fafc', border: '1px solid #e2e8f0',
                borderLeft: `3px solid ${meta.leftBar}`,
                borderRadius: 8, padding: '12px 16px', marginTop: 8, opacity: 0.7,
                display: 'flex', alignItems: 'center', gap: 12,
              }}>
                <CheckCircle2 size={16} color="#16a34a" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500, fontSize: 13 }}>
                    {a.entity_id.startsWith('DISTRICT_') ? `${a.district} District` : a.entity_id}
                    {' — '}{a.alert_type.replaceAll('_', ' ')}
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>{a.district}</div>
                </div>
                <span style={{ fontSize: 10, background: '#dcfce7', color: '#16a34a', padding: '2px 8px', borderRadius: 4, fontWeight: 600, flexShrink: 0 }}>Actioned</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
