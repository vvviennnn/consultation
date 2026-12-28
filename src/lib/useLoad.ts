import { useCallback, useEffect, useState, type DependencyList } from 'react'

/** Loads data for a page and offers a reload after changes. */
export function useLoad<T>(fn: () => PromiseLike<{ data: unknown; error: { message: string } | null }>, deps: DependencyList = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let on = true
    fn().then((r) => { if (!on) return; if (r.error) setError(r.error.message); else { setError(''); setData(r.data as T) } })
    return () => { on = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps])
  return { data, error, reload: useCallback(() => setTick((t) => t + 1), []) }
}
