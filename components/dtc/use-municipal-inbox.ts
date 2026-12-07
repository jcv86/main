import { useCallback, useEffect, useRef, useState } from 'react'
import { syncMunicipalNotifications, type InboxTarget } from '@/app/municipal/notification-actions'

type Result = Awaited<ReturnType<typeof syncMunicipalNotifications>>
export type PortalSnapshot = Extract<Result, { status: 'beneficiary' }>['snapshot']
type Update = Extract<Result, { status: 'staff' | 'beneficiary' }>

// One serial queue per mounted inbox. A poll cannot undo a more recent click.
export function useMunicipalInbox(target: InboxTarget | null, onUpdate: (result: Update) => void) {
  const [read, setRead] = useState<string[]>([])
  const [error, setError] = useState('')
  const pending = useRef(new Set<string>())
  const callback = useRef(onUpdate)
  const refresh = useRef<() => void>(() => {})
  const key = JSON.stringify(target)
  useEffect(() => { callback.current = onUpdate }, [onUpdate])

  useEffect(() => {
    const context = JSON.parse(key) as InboxTarget | null
    if (!context) return
    let disposed = false
    let active = false
    async function sync() {
      if (!context || disposed || active || (document.hidden && !pending.current.size)) return
      active = true
      const ids = [...pending.current]
      try {
        const result = await syncMunicipalNotifications(context, ids)
        if (disposed) return
        if (result.status === 'invalid') { window.location.reload(); return }
        if (result.status === 'offline') throw new Error()
        callback.current(result)
        if (!result.read) throw new Error()
        for (const id of ids) pending.current.delete(id)
        setRead([...new Set([...result.read, ...pending.current])])
        setError('')
      } catch {
        if (!disposed) {
          setError('No pudimos sincronizar las notificaciones. Volveremos a intentarlo en un minuto.')
          return
        }
      } finally {
        active = false
      }
      if (pending.current.size) void sync()
    }
    refresh.current = sync
    void sync()
    const timer = window.setInterval(sync, 60000)
    document.addEventListener('visibilitychange', sync)
    return () => {
      disposed = true
      refresh.current = () => {}
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [key])

  const markRead = useCallback((ids: string[]) => {
    for (const id of ids) pending.current.add(id)
    setRead(previous => [...new Set([...previous, ...ids])])
    refresh.current()
  }, [])
  return { read, markRead, error }
}
