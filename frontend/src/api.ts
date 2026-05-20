import axios from 'axios'
import type { Outlet, Rep, Alert, AnalyticsData, ForecastData } from './types'

const http = axios.create({ baseURL: '/api' })

export const fetchOutlets = (params?: { type?: string; rep_id?: string; territory_id?: string }) =>
  http.get<Outlet[]>('/outlets', { params }).then(r => r.data)

export const fetchReps = () =>
  http.get<Rep[]>('/reps').then(r => r.data)

export const fetchAlerts = (params?: { territory_id?: string; rep_id?: string; severity?: string }) =>
  http.get<Alert[]>('/alerts', { params }).then(r => r.data)

export const updateAlertStatus = (_id: string, _status: string) =>
  Promise.resolve({} as Alert)

export const fetchAnalytics = (params?: { rep_id?: string; territory_id?: string; weeks?: number }) =>
  http.get<AnalyticsData>('/analytics', { params }).then(r => r.data)

export const fetchForecast = (params?: { rep_id?: string; territory_id?: string; product?: string }) =>
  http.get<ForecastData>('/forecast', { params }).then(r => r.data)

export const fetchRepProfile = (rep_id: string) =>
  http.get(`/rep/${rep_id}/profile`).then(r => r.data)

export const fetchDailyPlan = (rep_id: string, params?: { date?: string; max_visits?: number }) =>
  http.get(`/rep/${rep_id}/daily-plan`, { params }).then(r => r.data)
