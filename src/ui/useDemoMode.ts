import { useMemo } from 'react'

export function useDemoMode(): boolean {
  return useMemo(() => {
    if (typeof window === 'undefined') return false
    return new URLSearchParams(window.location.search).get('demo') === '1'
  }, [])
}
