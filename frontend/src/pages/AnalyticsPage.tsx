import { useEffect, useState } from 'react'
import { fetchAnalytics } from '../api'
import type { AnalyticsData } from '../types'
import { useRep } from '../context/RepContext'
import { KPICard } from '../components/KPICard'
import { Button } from '../components/Button'
import { Card, CardHeader, CardTitle, CardContent } from '../components/Card'
import { Download, Activity, BarChart2, Target, Bot } from 'lucide-react'
import {
  Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ComposedChart, Line, BarChart,
  AreaChart, Area,
} from 'recharts'

interface AnalyticsPageProps { viewMode: 'desktop' | 'mobile' }

export function AnalyticsPage({ viewMode }: AnalyticsPageProps) {
  const { repId } = useRep()
  const [data, setData] = useState<AnalyticsData | null>(null)

  useEffect(() => {
    fetchAnalytics(repId ? { rep_id: repId } : undefined).then(setData)
  }, [repId])

  const trendArrow = (v: number) => v > 0 ? '↑' : '↓'
  const trendType = (v: number): 'up' | 'down' => v > 0 ? 'up' : 'down'

  const kpis = data?.kpis

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: 20 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {['Last 7 days', 'Ludhiana East'].map(o => (
          <select key={o} style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '6px 10px' }}>
            <option>{o}</option>
          </select>
        ))}
        <Button variant="outline" size="sm" style={{ marginLeft: 'auto' }}>
          <Download size={14} style={{ marginRight: 4 }} /> Export CSV
        </Button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: viewMode === 'mobile' ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
        <KPICard label="My visits this week" value={kpis?.total_visits ?? 0} delta={`${trendArrow(kpis?.total_visits_delta ?? 0)}${Math.abs(kpis?.total_visits_delta ?? 0)}% vs last week`} deltaType={trendType(kpis?.total_visits_delta ?? 0)} icon={<Activity size={18} />} />
        <KPICard label="My conversion rate" value={`${kpis?.conversion_rate ?? 0}%`} delta={`${trendArrow(kpis?.conversion_rate_delta ?? 0)}${Math.abs(kpis?.conversion_rate_delta ?? 0)}% vs avg`} deltaType={trendType(kpis?.conversion_rate_delta ?? 0)} icon={<Target size={18} />} />
        <KPICard label="Avg order value" value={`₹${(kpis?.avg_order_value ?? 0).toLocaleString('en-IN')}`} delta={`${trendArrow(kpis?.avg_order_value_delta ?? 0)}${Math.abs(kpis?.avg_order_value_delta ?? 0)}% vs avg`} deltaType={trendType(kpis?.avg_order_value_delta ?? 0)} icon={<BarChart2 size={18} />} />
        <KPICard label="AI tool usage" value={`${kpis?.ai_adoption ?? 0}%`} delta={`${trendArrow(kpis?.ai_adoption_delta ?? 0)}${Math.abs(kpis?.ai_adoption_delta ?? 0)}% vs last week`} deltaType={trendType(kpis?.ai_adoption_delta ?? 0)} icon={<Bot size={18} />} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: viewMode === 'mobile' ? '1fr' : '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <Card>
          <CardHeader>
            <CardTitle style={{ fontSize: 13 }}>Visit activity this week</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={200}>
              <ComposedChart data={data?.weekly_visits ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[50, 110]} tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar yAxisId="left" dataKey="visits" fill="#16a34a" radius={[4, 4, 0, 0]} name="Visits" />
                <Line yAxisId="right" type="monotone" dataKey="conversion" stroke="#d97706" strokeWidth={2} dot={{ r: 3 }} name="Conv. %" />
              </ComposedChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle style={{ fontSize: 13 }}>Revenue by product — this month</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={data?.product_revenue ?? []} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" horizontal={false} />
                <XAxis type="number" tickFormatter={(v: number) => `₹${v / 1000}k`} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="product" width={90} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString('en-IN')}`} />
                <Bar dataKey="revenue" fill="#16a34a" radius={[0, 4, 4, 0]} name="Revenue" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: viewMode === 'mobile' ? '1fr' : '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <Card>
          <CardHeader><CardTitle style={{ fontSize: 13 }}>Crop health (NDVI) — last 8 weeks</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <AreaChart data={data?.ndvi_trend ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="week" tick={{ fontSize: 10 }} tickFormatter={(v: string) => v.slice(5)} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => v.toFixed(3)} />
                <Area type="monotone" dataKey="ndvi" stroke="#16a34a" fill="#dcfce7" name="NDVI" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle style={{ fontSize: 13 }}>Pest pressure trend — last 8 weeks</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <AreaChart data={data?.pest_trend ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="week" tick={{ fontSize: 10 }} tickFormatter={(v: string) => v.slice(5)} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => `${v.toFixed(0)}/100`} />
                <Area type="monotone" dataKey="pressure" stroke="#dc2626" fill="#fee2e2" name="Pest Pressure" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {(data?.rep_performance?.length ?? 0) > 0 && (
        <Card style={{ marginBottom: 16 }}>
          <CardHeader><CardTitle>Rep performance</CardTitle></CardHeader>
          <CardContent style={{ padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr>
                  {['Rep', 'Territory', 'Visits', 'Conversion', 'Revenue', 'AI adoption', 'Trend'].map(h => (
                    <th key={h} style={{ textAlign: 'left', padding: '10px 14px', fontSize: 11, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.5px', borderBottom: '1px solid var(--border)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data!.rep_performance.map((r, i) => (
                  <tr key={r.name} style={{ background: i % 2 === 1 ? '#f9fafb' : 'white' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 500 }}>{r.name}</td>
                    <td style={{ padding: '10px 14px', color: '#6b7280' }}>{r.territory}</td>
                    <td style={{ padding: '10px 14px' }}>{r.visits}</td>
                    <td style={{ padding: '10px 14px' }}>{r.conversion_rate}%</td>
                    <td style={{ padding: '10px 14px' }}>₹{r.revenue.toLocaleString('en-IN')}</td>
                    <td style={{ padding: '10px 14px' }}>{r.ai_adoption}%</td>
                    <td style={{ padding: '10px 14px', color: r.trend === 'up' ? '#16a34a' : r.trend === 'down' ? '#dc2626' : '#6b7280' }}>
                      {r.trend === 'up' ? '↑' : r.trend === 'down' ? '↓' : '→'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {(data?.inventory_heatmap?.length ?? 0) > 0 && (
        <Card style={{ marginTop: 16 }}>
          <CardHeader><CardTitle style={{ fontSize: 13 }}>Inventory by tehsil (units)</CardTitle></CardHeader>
          <CardContent style={{ padding: 0, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr>
                  {Object.keys(data!.inventory_heatmap[0]).map(k => (
                    <th key={k} style={{ padding: '8px 12px', textAlign: 'left', fontSize: 11, color: '#6b7280', textTransform: 'uppercase', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data!.inventory_heatmap.map((row, i) => (
                  <tr key={i} style={{ background: i % 2 === 1 ? '#f9fafb' : 'white' }}>
                    {Object.entries(row).map(([k, v]) => (
                      <td key={k} style={{ padding: '8px 12px', color: typeof v === 'number' && v < 10 ? '#dc2626' : '#374151', fontWeight: typeof v === 'number' && v < 10 ? 600 : 400 }}>
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
