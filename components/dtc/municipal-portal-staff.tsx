import { useEffect, useState } from 'react'
import { manageLinkAction } from '@/app/municipal/portal-actions'
import { displayDay, type Change, type Person } from '@/lib/dtc/municipal-office'

type LinkState = Awaited<ReturnType<typeof manageLinkAction>>
const linkLabels = {
  none: 'Sin cuenta vinculada',
  pending: 'Código pendiente de uso',
  linked: 'Cuenta vinculada',
}

function PortalAccess({ code }: { code: string }) {
  const [link, setLink] = useState<LinkState>()
  const [verified, setVerified] = useState(false)
  const [busy, setBusy] = useState(false)
  const [copyNotice, setCopyNotice] = useState('')

  useEffect(() => {
    let active = true
    manageLinkAction(code, 'status').then(result => {
      if (active) setLink({ status: result.status, error: result.error })
    }).catch(() => {
      if (active) setLink({ status: 'none', error: 'No se pudo consultar la vinculación.' })
    })
    return () => { active = false }
  }, [code])

  useEffect(() => {
    if (!link?.token) return
    const timer = window.setTimeout(() => setLink({ status: 'none', error: 'El plazo de uso terminó.' }), 15 * 60 * 1000)
    return () => window.clearTimeout(timer)
  }, [link?.token])

  if (!link) return <p role="status">Consultando vinculación…</p>
  if (link.error) return <p role="alert" className="text-red-800">{link.error} Cierra y abre esta sección para actualizar.</p>

  async function manage(action: 'issue' | 'revoke') {
    if (busy || !link) return
    const issue = action === 'issue'
    if (issue && (!verified || link.status === 'linked')) return
    const prompt = issue
      ? '¿Generar un código de un solo uso para ' + code + '? El código anterior, si existe, quedará invalidado.'
      : '¿Revocar el acceso al portal de ' + code + '? Se desvinculará la cuenta y se invalidará cualquier código pendiente.'
    if (!window.confirm(prompt)) return
    setBusy(true)
    setCopyNotice('')
    setVerified(false)
    setLink({ status: link.status })
    try {
      const result = await manageLinkAction(code, action)
      setLink(result)
    } catch {
      setLink({ status: 'none', error: 'No se pudo confirmar el cambio.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3 pb-3 leading-5">
      <p role="status" className="font-semibold text-teal-800">{busy ? 'Actualizando acceso…' : linkLabels[link.status]}</p>
      {link.token && <div className="rounded-lg border border-teal-300 bg-white p-3">
        <p>Entrega el código en privado a la persona de la ficha {code}. Se muestra una sola vez y vence en 15 minutos.</p>
        <code className="my-2 block select-all break-all rounded-lg bg-slate-100 p-2 text-base">{link.token}</code>
        <div className="flex flex-wrap gap-x-4">
          <button type="button" className="min-h-11 font-bold text-teal-800 underline" onClick={async () => {
            if (!link.token) return
            try {
              await navigator.clipboard.writeText(link.token)
              setCopyNotice('Código copiado.')
            } catch {
              setCopyNotice('Selecciona el código para copiarlo manualmente.')
            }
          }}>Copiar código</button>
          <button type="button" className="min-h-11 font-semibold underline" onClick={() => setLink({ status: link.status })}>Ocultar código</button>
        </div>
        <p role="status">{copyNotice}</p>
        <p>La persona debe iniciar sesión con su cuenta del piloto DTC e ingresar el código en <strong className="break-all">/municipal/mi-portal</strong>.</p>
      </div>}
      {link.status === 'linked' ? (
        <p>Para vincular una cuenta distinta, revoca primero el acceso actual.</p>
      ) : !link.token && !busy && (
        <>
          <p>El código permite vincular esta ficha con la cuenta DTC de la persona. Entrégalo en privado durante la atención.</p>
          <label className="flex min-h-11 items-start gap-2">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-teal-700"
              checked={verified} onChange={event => setVerified(event.target.checked)} />
            Verifiqué presencialmente la identidad de la persona de la ficha {code}.
          </label>
        </>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {link.status !== 'linked' && !link.token && (
          <button type="button" className="min-h-11 rounded-lg bg-teal-800 px-3 font-bold text-white disabled:opacity-50"
            disabled={busy || !verified} onClick={() => void manage('issue')}>
            {link.status === 'pending' ? 'Reemplazar código' : 'Generar código'}
          </button>
        )}
        {link.status !== 'none' && <button type="button" className="min-h-11 font-semibold text-red-800 underline"
          disabled={busy} onClick={() => void manage('revoke')}>{link.status === 'linked' ? 'Revocar acceso' : 'Anular código'}</button>}
      </div>
    </div>
  )
}

export function MunicipalPortalStaff({ person, demo, commit }: {
  person: Person; demo: boolean; commit: (change: Change) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false)
  const updates = person.portalUpdates ?? []
  const pending = updates.filter(item => !item.reviewed)
  const reviewed = updates.filter(item => item.reviewed).reverse()
  return (
    <section id="portal-avisos" aria-label="Avisos del portal" className="mt-3 scroll-mt-20 rounded-xl border border-slate-200 px-3 pt-3 text-sm print:hidden">
      <h4 className="font-bold">Avisos del portal</h4>
      {pending.length ? (
        <>
          <p className="mt-1 text-xs leading-5 text-slate-600">Marcar un aviso como revisado solo confirma su lectura. Registra los resultados en la sección correspondiente.</p>
          <ul className="max-h-64 divide-y divide-slate-200 overflow-auto">
            {pending.map(item => <li key={item.id} className="pt-3">
              <p className="break-words"><strong>{displayDay(item.day)} · </strong>{item.label}</p>
              <button type="button" className="min-h-11 font-bold text-teal-800 underline underline-offset-4"
                aria-label={'Marcar como revisado · ' + item.label}
                onClick={() => void commit({ type: 'reviewPortal', code: person.code, id: item.id })}>Marcar como revisado</button>
            </li>)}
          </ul>
        </>
      ) : <p className="mt-1 pb-2 text-slate-600">Sin avisos pendientes.</p>}
      {reviewed.length > 0 && <details>
        <summary className="cursor-pointer py-3 font-semibold text-teal-800">Avisos revisados · {reviewed.length}</summary>
        <ul className="max-h-48 space-y-3 overflow-auto pb-3">
          {reviewed.map(item => <li key={item.id} className="break-words">
            <p>{displayDay(item.day)} · {item.label}</p>
            {item.reviewed && <p className="mt-1 text-xs text-slate-600">Revisado el {displayDay(item.reviewed)}</p>}
          </li>)}
        </ul>
      </details>}
      {!demo && <div className="border-t border-slate-200">
        <button type="button" aria-expanded={open} className="min-h-11 font-semibold text-teal-800 underline underline-offset-4"
          onClick={() => setOpen(!open)}>{open ? 'Ocultar gestión de acceso' : 'Gestionar acceso al portal'}</button>
        {open && <PortalAccess code={person.code} />}
      </div>}
    </section>
  )
}
