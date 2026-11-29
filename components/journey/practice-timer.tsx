'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'

export function PracticeTimer() {
  const [end, setEnd] = useState<number | null>(null)
  const [remaining, setRemaining] = useState<number | null>(null)
  useEffect(() => {
    if (end === null) return
    const deadline = end
    function tick() {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setRemaining(seconds)
      if (!seconds) setEnd(null)
    }
    const timer = window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [end])
  return <div className="space-y-2">
    <div role="group" aria-label="Temporizador de ensayo" className="flex flex-wrap gap-2">
      {[30, 45, 60].map(seconds => <Button key={seconds} type="button" size="sm" className="min-h-11" variant="outline" aria-label={'Ensayar ' + seconds + ' segundos'}
        onClick={() => { setRemaining(seconds); setEnd(Date.now() + seconds * 1000) }}>{seconds} s</Button>)}
      {end !== null && <Button type="button" size="sm" className="min-h-11" variant="ghost" onClick={() => { setEnd(null); setRemaining(null) }}>Detener</Button>}
    </div>
    {end !== null && <p role="timer" className="text-sm font-medium tabular-nums">Tiempo restante · {remaining} s</p>}
    <p role="status" className={remaining === 0 ? 'text-sm font-medium' : 'sr-only'}>{remaining === 0 ? 'Terminó el tiempo de ensayo.' : ''}</p>
  </div>
}
