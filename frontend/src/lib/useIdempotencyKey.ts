import { useCallback, useRef } from 'react'

/**
 * Returns a key for a mutation. The same action and body get the same key, so retrying after a lost
 * response can't apply it twice; anything different gets a new key.
 */
export function useIdempotencyKey(): (action: string, body: unknown) => string {
  const last = useRef({ request: '', key: '' })
  return useCallback((action, body) => {
    const request = `${action} ${JSON.stringify(body)}`
    if (last.current.request !== request) last.current = { request, key: crypto.randomUUID() }
    return last.current.key
  }, [])
}
