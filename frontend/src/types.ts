export interface Outlet {
  id: string
  name: string
  type: 'retailer' | 'farmer'
  lat: number
  lng: number
  tehsil: string
  district: string
  territory_id: string
  priority_score: number
  priority_level: 'HIGH' | 'MEDIUM' | 'LOW'
  last_visit_days_ago: number
  last_order_value: number
  inventory_pct: number
  crop_stage: string | null
  pest_risk: 'HIGH' | 'MEDIUM' | 'LOW'
  ai_recommendation: string
  talking_points: string[]
}

export interface Rep {
  id: string
  name: string
  initials: string
  territory: string
  territory_id: string
  district: string
  state: string
  tehsil_count: number
  status: 'active' | 'idle' | 'offline'
  current_location: string
  visits_today: number
  visits_target: number
  visits_this_month: number
  conversion_rate: number
  mtd_revenue: number
  avg_order_value: number
  ai_adoption: number
  trend: 'up' | 'down' | 'neutral'
}

export interface Alert {
  id?: string
  alert_type: string
  type?: 'pest' | 'weather' | 'competitor' | 'demand'
  severity: string
  status?: 'active' | 'resolved' | 'dismissed'
  entity_id: string
  district: string
  detail: string
  action: string
  title?: string
  time_ago?: string
  description?: string
  recommended_action?: string
}

export interface AnalyticsData {
  kpis: {
    total_visits: number
    total_visits_delta: number
    conversion_rate: number
    conversion_rate_delta: number
    avg_order_value: number
    avg_order_value_delta: number
    ai_adoption: number
    ai_adoption_delta: number
  }
  weekly_visits: { day: string; visits: number; conversion: number }[]
  product_revenue: { product: string; revenue: number }[]
  rep_performance: {
    name: string; territory: string; visits: number
    conversion_rate: number; revenue: number; ai_adoption: number; trend: string
  }[]
  ndvi_trend: { week: string; ndvi: number }[]
  pest_trend: { week: string; pressure: number }[]
  inventory_heatmap: Record<string, string | number>[]
}

export interface ForecastData {
  chart_data: { date: string; predicted: number; baseline: number; low: number; high: number }[]
  district_breakdown: {
    district: string; stock: number; demand: number; gap: number; urgency: string
  }[]
}
