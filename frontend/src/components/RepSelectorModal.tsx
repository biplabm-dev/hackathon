import { useState, useEffect, useRef } from 'react'
import { Search, X, User, MapPin, CheckCircle2, ArrowRight, Calendar, TrendingUp } from 'lucide-react'
import { useRep } from '../context/RepContext'
import { Button } from './Button'
import type { Rep } from '../types'

export function RepSelectorModal() {
  const { reps, repId, setRepId, setMaxVisits, maxVisits, selectorOpen, closeSelector } = useRep()
  const [query, setQuery] = useState('')
  // step 1: highlighted rep; step 2: confirmed rep going into visit picker
  const [highlighted, setHighlighted] = useState<Rep | null>(null)
  const [confirmed, setConfirmed] = useState<Rep | null>(null)
  const [visitCount, setVisitCount] = useState(maxVisits)
  const inputRef = useRef<HTMLInputElement>(null)

  const step = confirmed ? 2 : 1

  useEffect(() => {
    if (selectorOpen) {
      setQuery('')
      setHighlighted(null)
      setConfirmed(null)
      setVisitCount(maxVisits)
      setTimeout(() => inputRef.current?.focus(), 80)
    }
  }, [selectorOpen, maxVisits])

  if (!selectorOpen) return null

  const isFirstTime = !repId

  const filtered = query.trim()
    ? reps.filter(r =>
        r.name.toLowerCase().includes(query.toLowerCase()) ||
        r.id.toLowerCase().includes(query.toLowerCase()) ||
        r.territory.toLowerCase().includes(query.toLowerCase()) ||
        r.district.toLowerCase().includes(query.toLowerCase())
      )
    : reps

  const handleConfirm = () => {
    if (!confirmed) return
    setRepId(confirmed.id)
    setMaxVisits(visitCount)
  }

  return (
    <div
      onClick={isFirstTime ? undefined : closeSelector}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)',
        backdropFilter: 'blur(3px)', zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'white', borderRadius: 14, width: 520,
          maxWidth: '94vw', maxHeight: '88vh',
          display: 'flex', flexDirection: 'column',
          boxShadow: '0 24px 64px rgba(0,0,0,0.28)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{
          padding: '20px 24px 14px', borderBottom: '1px solid #e2e8f0',
          display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 40, height: 40, borderRadius: 10, background: '#f0fdf4',
              border: '1px solid #bbf7d0', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <User size={20} color="#16a34a" />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16, color: '#0f172a' }}>
                {isFirstTime ? 'Welcome — Select Your Profile' : 'Switch Rep'}
              </div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 1 }}>
                Step {step} of 2 · {step === 1 ? 'Choose your rep ID' : "Set today's visit plan"}
              </div>
            </div>
          </div>
          {!isFirstTime && (
            <button onClick={closeSelector} style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: '#94a3b8', padding: 4, borderRadius: 6, display: 'flex',
            }}>
              <X size={18} />
            </button>
          )}
        </div>

        {/* Step pills */}
        <div style={{ display: 'flex', borderBottom: '1px solid #f1f5f9' }}>
          {[{ n: 1, label: 'Select Rep' }, { n: 2, label: 'Plan Visits' }].map(s => (
            <div key={s.n} style={{
              flex: 1, padding: '8px 0', textAlign: 'center',
              fontSize: 11, fontWeight: 600,
              color: step === s.n ? '#16a34a' : step > s.n ? '#64748b' : '#cbd5e1',
              borderBottom: `2px solid ${step === s.n ? '#16a34a' : 'transparent'}`,
              background: step === s.n ? '#f0fdf4' : 'transparent',
            }}>
              {step > s.n ? '✓ ' : `${s.n}. `}{s.label}
            </div>
          ))}
        </div>

        {/* ── Step 1: Rep picker ── */}
        {step === 1 && (
          <>
            <div style={{ padding: '12px 20px', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{
                  position: 'absolute', left: 12, top: '50%',
                  transform: 'translateY(-50%)', color: '#94a3b8',
                }} />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search by name, ID, territory, district..."
                  style={{
                    width: '100%', boxSizing: 'border-box',
                    border: '1px solid #e2e8f0', borderRadius: 8,
                    padding: '9px 12px 9px 34px', fontSize: 13,
                    outline: 'none', background: '#f8fafc',
                  }}
                  onFocus={e => (e.target.style.borderColor = '#16a34a')}
                  onBlur={e => (e.target.style.borderColor = '#e2e8f0')}
                />
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px' }}>
              {reps.length === 0 ? (
                <div style={{ padding: '40px 0', textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
                  Loading reps...
                </div>
              ) : filtered.length === 0 ? (
                <div style={{ padding: '40px 0', textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
                  No reps match "{query}"
                </div>
              ) : (
                filtered.slice(0, 60).map(r => (
                  <RepRow
                    key={r.id}
                    rep={r}
                    selected={r.id === (highlighted?.id ?? repId)}
                    onSelect={() => setHighlighted(r)}
                  />
                ))
              )}
              {filtered.length > 60 && (
                <div style={{ textAlign: 'center', fontSize: 12, color: '#94a3b8', padding: '8px 0 12px' }}>
                  Showing first 60 · refine search to narrow
                </div>
              )}
            </div>

            <div style={{ padding: '12px 20px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                variant="default"
                onClick={() => { if (highlighted) setConfirmed(highlighted) }}
                style={{ gap: 6, opacity: highlighted ? 1 : 0.45, cursor: highlighted ? 'pointer' : 'not-allowed' }}
              >
                {highlighted ? `Continue as ${highlighted.name.split(' ')[0]}` : 'Select a rep to continue'}
                <ArrowRight size={14} />
              </Button>
            </div>
          </>
        )}

        {/* ── Step 2: Visit count ── */}
        {step === 2 && confirmed && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
            {/* Rep summary card */}
            <div style={{
              background: '#f0fdf4', border: '1px solid #bbf7d0',
              borderRadius: 10, padding: '14px 16px', marginBottom: 24,
              display: 'flex', alignItems: 'center', gap: 12,
            }}>
              <div style={{
                width: 42, height: 42, borderRadius: 10, background: '#dcfce7',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontWeight: 700, fontSize: 14, color: '#16a34a', flexShrink: 0,
              }}>
                {confirmed.initials}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#166534' }}>{confirmed.name}</div>
                <div style={{ fontSize: 12, color: '#4ade80', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={11} /> {confirmed.district} · {confirmed.territory}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 12, color: '#15803d', fontWeight: 600 }}>{confirmed.id}</div>
                <div style={{ fontSize: 11, color: '#86efac' }}>{confirmed.state}</div>
              </div>
            </div>

            {/* Stats row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 28 }}>
              {[
                { label: 'Visits today', value: `${confirmed.visits_today}/${confirmed.visits_target}`, icon: <Calendar size={14} color="#3b82f6" /> },
                { label: 'MTD revenue', value: `₹${(confirmed.mtd_revenue / 1000).toFixed(0)}K`, icon: <TrendingUp size={14} color="#16a34a" /> },
                { label: 'Conversion', value: `${(confirmed.conversion_rate * 100).toFixed(0)}%`, icon: <CheckCircle2 size={14} color="#d97706" /> },
              ].map(s => (
                <div key={s.label} style={{
                  background: '#f8fafc', borderRadius: 8, padding: '10px 12px',
                  border: '1px solid #e2e8f0', textAlign: 'center',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 4 }}>{s.icon}</div>
                  <div style={{ fontWeight: 700, fontSize: 15, color: '#0f172a' }}>{s.value}</div>
                  <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>{s.label}</div>
                </div>
              ))}
            </div>

            {/* Visit count picker */}
            <div style={{ marginBottom: 28 }}>
              <div style={{ fontWeight: 600, fontSize: 14, color: '#0f172a', marginBottom: 4 }}>
                How many visits are you planning today?
              </div>
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 16 }}>
                Sets the number of stops in your AI-optimised daily route.
                Your daily target is <strong>{confirmed.visits_target}</strong>.
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
                <span style={{ fontSize: 11, color: '#94a3b8', width: 16, textAlign: 'center' }}>3</span>
                <input
                  type="range" min={3} max={15} value={visitCount}
                  onChange={e => setVisitCount(Number(e.target.value))}
                  style={{ flex: 1, accentColor: '#16a34a' }}
                />
                <span style={{ fontSize: 11, color: '#94a3b8', width: 16, textAlign: 'center' }}>15</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 14 }}>
                <button
                  onClick={() => setVisitCount(v => Math.max(3, v - 1))}
                  style={{
                    width: 32, height: 32, borderRadius: 8, border: '1px solid #e2e8f0',
                    background: '#f8fafc', cursor: 'pointer', fontSize: 20, fontWeight: 400,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#374151',
                  }}
                >−</button>
                <div style={{
                  width: 72, height: 54, borderRadius: 10,
                  background: '#f0fdf4', border: '2px solid #16a34a',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                }}>
                  <div style={{ fontSize: 26, fontWeight: 800, color: '#16a34a', lineHeight: 1 }}>{visitCount}</div>
                  <div style={{ fontSize: 9, color: '#86efac', letterSpacing: '0.5px', marginTop: 2 }}>VISITS</div>
                </div>
                <button
                  onClick={() => setVisitCount(v => Math.min(15, v + 1))}
                  style={{
                    width: 32, height: 32, borderRadius: 8, border: '1px solid #e2e8f0',
                    background: '#f8fafc', cursor: 'pointer', fontSize: 20, fontWeight: 400,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#374151',
                  }}
                >+</button>
              </div>

              {/* Quick presets */}
              <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
                {[...new Set([
                  Math.max(3, confirmed.visits_target - 2),
                  confirmed.visits_target,
                  Math.min(15, confirmed.visits_target + 2),
                  10, 12,
                ]).values()].filter(v => v >= 3 && v <= 15).sort((a, b) => a - b).map(v => (
                  <button
                    key={v}
                    onClick={() => setVisitCount(v)}
                    style={{
                      padding: '4px 12px', borderRadius: 6, fontSize: 12, cursor: 'pointer',
                      background: visitCount === v ? '#16a34a' : '#f8fafc',
                      color: visitCount === v ? 'white' : '#374151',
                      border: `1px solid ${visitCount === v ? '#16a34a' : '#e2e8f0'}`,
                      fontWeight: visitCount === v ? 600 : 400,
                    }}
                  >
                    {v}{v === confirmed.visits_target ? ' (target)' : ''}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <Button variant="outline" onClick={() => setConfirmed(null)} style={{ flexShrink: 0 }}>
                ← Back
              </Button>
              <Button variant="default" onClick={handleConfirm} style={{ flex: 1, gap: 8 }}>
                <CheckCircle2 size={15} />
                Start as {confirmed.name.split(' ')[0]} · {visitCount} visits
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function RepRow({ rep, selected, onSelect }: { rep: Rep; selected: boolean; onSelect: () => void }) {
  const statusColor = rep.status === 'active' ? '#16a34a' : rep.status === 'idle' ? '#d97706' : '#94a3b8'
  return (
    <div
      onClick={onSelect}
      style={{
        display: 'flex', alignItems: 'center', gap: 12,
        padding: '10px 12px', borderRadius: 8, marginBottom: 2, cursor: 'pointer',
        background: selected ? '#f0fdf4' : 'transparent',
        border: `1px solid ${selected ? '#bbf7d0' : 'transparent'}`,
        transition: 'background 0.12s',
      }}
      onMouseEnter={e => { if (!selected) e.currentTarget.style.background = '#f8fafc' }}
      onMouseLeave={e => { if (!selected) e.currentTarget.style.background = 'transparent' }}
    >
      <div style={{
        width: 38, height: 38, borderRadius: 10, flexShrink: 0,
        background: selected ? '#dcfce7' : '#f1f5f9',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontWeight: 700, fontSize: 13, color: selected ? '#16a34a' : '#475569',
      }}>
        {rep.initials}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontWeight: 600, fontSize: 13, color: '#0f172a' }}>{rep.name}</span>
          <span style={{ fontSize: 10, color: '#94a3b8', background: '#f1f5f9', borderRadius: 4, padding: '1px 5px' }}>{rep.id}</span>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: statusColor, flexShrink: 0 }} />
        </div>
        <div style={{ fontSize: 11, color: '#64748b', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
          <MapPin size={10} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {rep.district} · {rep.territory}
          </span>
        </div>
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontSize: 11, color: '#0f172a', fontWeight: 600 }}>{rep.visits_today}/{rep.visits_target}</div>
        <div style={{ fontSize: 10, color: '#94a3b8' }}>visits today</div>
      </div>
      {selected && <CheckCircle2 size={16} color="#16a34a" style={{ flexShrink: 0 }} />}
    </div>
  )
}
