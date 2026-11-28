'use client'

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const InstallContext = createContext<{ installed: boolean; promptEvent: InstallPrompt | null; clear(): void }>({
  installed: false, promptEvent: null, clear() {},
})

export function PwaProvider({ children }: { children: ReactNode }) {
  const [installed, setInstalled] = useState(false)
  const [promptEvent, setPromptEvent] = useState<InstallPrompt | null>(null)

  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)')
    const sync = () => setInstalled(media.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
    const available = (e: Event) => { e.preventDefault(); setPromptEvent(e as InstallPrompt) }
    const done = () => { setPromptEvent(null); setInstalled(true) }
    sync()
    media.addEventListener('change', sync)
    window.addEventListener('beforeinstallprompt', available)
    window.addEventListener('appinstalled', done)
    if (process.env.NODE_ENV === 'production' && window.isSecureContext && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
        // Browsing and manual installation do not depend on service-worker support.
      })
    }
    return () => {
      media.removeEventListener('change', sync)
      window.removeEventListener('beforeinstallprompt', available)
      window.removeEventListener('appinstalled', done)
    }
  }, [])

  return <InstallContext.Provider value={{ installed, promptEvent, clear: () => setPromptEvent(null) }}>{children}</InstallContext.Provider>
}

export function InstallAction() {
  const { installed, promptEvent, clear } = useContext(InstallContext)
  const busy = useRef(false)
  const [feedback, setFeedback] = useState('')
  async function install() {
    if (!promptEvent || busy.current) return
    busy.current = true
    clear() // The event is single-use, even when the person dismisses the prompt.
    try {
      await promptEvent.prompt()
      const { outcome } = await promptEvent.userChoice
      setFeedback(outcome === 'accepted' ? 'Solicitud aceptada. Busca DTC entre tus aplicaciones.' : 'Cancelaste la instalación. Puedes seguir usando DTC en el navegador.')
    } catch { setFeedback('No se pudo abrir el instalador. Usa el menú de tu navegador.') }
    finally { busy.current = false }
  }
  if (installed) return <p role="status">DTC ya está instalada o abierta como aplicación en este dispositivo.</p>
  return <div className="space-y-2">
    {promptEvent && <button type="button" onClick={install} className="min-h-11 rounded-lg bg-indigo-700 px-5 py-2 font-semibold text-white hover:bg-indigo-800">Instalar DTC</button>}
    <p role="status">{feedback}</p>
  </div>
}
