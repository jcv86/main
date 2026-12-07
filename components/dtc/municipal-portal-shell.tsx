'use client'

import Link from 'next/link'
import { useState } from 'react'
import { sendPortalAction, claimPortalAction } from '@/app/municipal/portal-actions'
import { portalUpdate, type PortalData, type PortalIntent, type PortalUpdate } from '@/lib/dtc/municipal-portal'
import { beneficiaryNotifications } from '@/lib/dtc/municipal-notifications'
import { useMunicipalInbox, type PortalSnapshot } from './use-municipal-inbox'
import { MunicipalNotifications } from './municipal-notifications'
import { MunicipalPortal } from './municipal-portal'

type Props = { data: PortalData; officeName: string; advisor: string; today: string } & (
  | { demoRead: string[]; onDemoRead: (ids: string[]) => void; onBack: () => void; onDemoUpdate: (update: PortalUpdate) => void; linkId?: never; warning?: never }
  | { linkId: string; warning: string; onBack?: never; onDemoUpdate?: never }
)

export function MunicipalPortalShell(props: Props) {
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<PortalUpdate[]>([])
  const [latest, setLatest] = useState<PortalSnapshot>()
  const inbox = useMunicipalInbox(props.onBack ? null : { audience: 'beneficiary', scope: props.linkId }, result => {
    if (result.status === 'beneficiary') setLatest(result.snapshot)
  })
  const { data, today, officeName, advisor, warning } = latest ?? props
  const visible = { ...data, updates: [...data.updates, ...saved.filter(u => !data.updates.some(row => row.id === u.id))] }
  const items = beneficiaryNotifications(visible, today)
  async function submit(intent: PortalIntent) {
    setError('')
    try {
      if (props.onDemoUpdate) {
        const update = portalUpdate(data, intent, today)
        if (typeof update === 'string') { setError(update); return false }
        props.onDemoUpdate(update)
      } else {
        const result = await sendPortalAction(props.linkId, intent)
        if (!result.update) { setError(result.error); return false }
        setSaved(previous => [...previous, result.update])
      }
      return true
    } catch {
      setError('No pudimos confirmar el envío. Actualiza la página para revisar tus avisos.')
      return false
    }
  }
  return (
    <main className="min-h-screen bg-[#080e20] text-white">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-9">
        <nav className="mb-6 flex flex-wrap items-center justify-between gap-3 text-sm font-bold">
          <Link className="inline-flex min-h-11 items-center" href={props.onBack ? '/para-municipalidades' : '/despega/profile'}>← Despega Tu Carrera</Link>
          {props.onBack
            ? <button className="min-h-11 rounded-xl bg-teal-300 px-4 text-slate-950 hover:bg-teal-200" onClick={props.onBack}>Ver como orientador →</button>
            : <button className="min-h-11 text-teal-300" onClick={() => window.location.reload()}>Actualizar mi ruta</button>}
        </nav>
        {props.onBack && <p className="mb-6 rounded-xl border border-teal-300/25 bg-teal-300/10 px-4 py-3 text-sm leading-6 text-teal-100">
          <strong>Demostración con datos ficticios.</strong> Envía un aviso y cambia a la vista del orientador para revisarlo. Al recargar se borran los cambios.
        </p>}
        {warning && <p role="status" className="mb-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">{warning}</p>}
        {error && <div role="alert" className="fixed inset-x-4 bottom-5 z-50 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-xl bg-red-100 p-4 text-sm text-red-950 shadow-lg">
          {error}<button className="min-h-11 font-bold underline" onClick={() => setError('')}>Cerrar</button>
        </div>}
        <MunicipalNotifications audience="beneficiary" scope={props.linkId ?? 'example'} demo={!!props.onBack} items={items} today={today}
          read={'demoRead' in props ? props.demoRead : inbox.read}
          markRead={'onDemoRead' in props ? props.onDemoRead : inbox.markRead}
          error={inbox.error} onOpen={item => {
            const target = item.anchor
            if (!target) return
            requestAnimationFrame(() => {
              const element = document.getElementById(target)
              element?.focus({ preventScroll: true })
              element?.scrollIntoView({ block: 'start' })
            })
          }} />
        <MunicipalPortal data={visible} today={today}
          advisor={advisor} officeName={officeName} submit={submit} demo={!!props.onBack} />
      </div>
    </main>
  )
}

export function LinkPortalForm() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <form className="mt-6 space-y-4" onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      const form = event.currentTarget
      const token = String(new FormData(form).get('code') ?? '')
      setBusy(true)
      setError('')
      try {
        if (await claimPortalAction(token)) { window.location.reload(); return }
        setError('El código no está disponible. Revisa que sea el último que te entregaron o pide uno nuevo.')
      } catch { setError('No se pudo confirmar la vinculación. Actualiza la página e inténtalo otra vez.') }
      setBusy(false)
    }}>
      <label className="block font-semibold">Código de tu orientador
        <input name="code" autoComplete="off" spellCheck={false} required maxLength={64} minLength={32}
          className="mt-2 block min-h-12 w-full rounded-xl border border-slate-400 bg-white px-3 font-mono text-sm text-slate-950" />
      </label>
      <p className="text-sm text-slate-300">Es de un solo uso y vence en 15 minutos. Pídelo directamente en tu oficina municipal.</p>
      <label className="flex items-start gap-3 text-sm leading-6">
        <input type="checkbox" required className="mt-1 size-5 shrink-0" />
        Acepto vincular mi cuenta DTC con mi ficha municipal. La oficina podrá revisar los avisos que confirme. Mi CV y mis preferencias seguirán siendo privados.
      </label>
      {error && <p role="alert" className="text-amber-200">{error}</p>}
      <button disabled={busy} className="min-h-12 rounded-xl bg-teal-300 px-5 font-bold text-slate-950 disabled:opacity-60">
        {busy ? 'Verificando…' : 'Vincular mi cuenta'}
      </button>
    </form>
  )
}
