import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import type { ReactNode } from 'react'
import { fetchReps } from '../api'
import type { Rep } from '../types'

interface RepContextValue {
  repId: string | null
  rep: Rep | null
  reps: Rep[]
  maxVisits: number
  setRepId: (id: string) => void
  setMaxVisits: (n: number) => void
  selectorOpen: boolean
  openSelector: () => void
  closeSelector: () => void
}

const RepContext = createContext<RepContextValue>({
  repId: null,
  rep: null,
  reps: [],
  maxVisits: 8,
  setRepId: () => {},
  setMaxVisits: () => {},
  selectorOpen: false,
  openSelector: () => {},
  closeSelector: () => {},
})

export function RepProvider({ children }: { children: ReactNode }) {
  const [repId, setRepIdState] = useState<string | null>(() => localStorage.getItem('repId'))
  const [maxVisits, setMaxVisitsState] = useState(() => Number.parseInt(localStorage.getItem('maxVisits') ?? '8', 10))
  const [reps, setReps] = useState<Rep[]>([])
  const [selectorOpen, setSelectorOpen] = useState(!localStorage.getItem('repId'))

  useEffect(() => {
    fetchReps().then(setReps).catch(() => {})
  }, [])

  const setRepId = useCallback((id: string) => {
    localStorage.setItem('repId', id)
    setRepIdState(id)
  }, [])

  const setMaxVisits = useCallback((n: number) => {
    localStorage.setItem('maxVisits', String(n))
    setMaxVisitsState(n)
    setSelectorOpen(false)
  }, [])

  const rep = reps.find(r => r.id === repId) ?? null

  return (
    <RepContext.Provider value={{
      repId, rep, reps, maxVisits, setRepId, setMaxVisits,
      selectorOpen,
      openSelector: () => setSelectorOpen(true),
      closeSelector: () => setSelectorOpen(false),
    }}>
      {children}
    </RepContext.Provider>
  )
}

export const useRep = () => useContext(RepContext)
