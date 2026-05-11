import { useMemo } from 'react'

export function useDebugMode(): boolean {
  return useMemo(() => {
    if (typeof window === 'undefined') return false
    return new URLSearchParams(window.location.search).get('debug') === '1'
  }, [])
}
