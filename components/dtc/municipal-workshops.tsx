import { useCallback, useState } from 'react'
import { displayDay, type Change, type Office } from '@/lib/dtc/municipal-office'

const inputStyle = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-950 [color-scheme:light]'
const action = 'min-h-11 rounded-lg bg-teal-800 px-4 text-sm font-bold text-white hover:bg-teal-900 disabled:opacity-50'

export function MunicipalWorkshops({ office, today, commit, initialId }: {
  office: Office; today: string; commit: (change: Change) => Promise<boolean>; initialId?: string
}) {
  const [adding, setAdding] = useState(false)
  const focusWorkshop = useCallback((article: HTMLElement | null) => {
    if (!article) return
    article.focus({ preventScroll: true })
    article.scrollIntoView({ block: 'start' })
  }, [])
  const ordered = [...office.workshops].sort((a, b) =>
    Number(b.status === 'open') - Number(a.status === 'open') || a.date.localeCompare(b.date))
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Talleres de la oficina</h2>
        <button className={action} onClick={() => setAdding(!adding)}>{adding ? 'Volver a talleres' : 'Crear taller'}</button>
      </div>
      {adding && <form className="grid items-end gap-4 rounded-2xl bg-white p-5 text-sm font-semibold text-slate-900 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_7rem_auto]"
        onSubmit={async event => {
          event.preventDefault()
          const values = new FormData(event.currentTarget)
          const saved = await commit({ type: 'workshop', title: String(values.get('title')), date: String(values.get('date')), capacity: Number(values.get('capacity')) })
          if (saved) setAdding(false)
        }}>
        <label>Nombre del taller<input className={inputStyle} name="title" maxLength={80} required /></label>
        <label>Fecha del taller<input className={inputStyle} name="date" type="date" min={today} defaultValue={today} required /></label>
        <label>Cupos<input className={inputStyle} name="capacity" type="number" min={1} max={500} defaultValue={15} required /></label>
        <button className={action}>Guardar taller</button>
      </form>}
      {!ordered.length && <p>Crea el primer taller para abrir las inscripciones.</p>}
      {ordered.map(w => {
        const selected = w.id === initialId
        const available = office.people.filter(p => !w.enrolled.includes(p.code))
        const open = w.status === 'open'
        const full = w.enrolled.length >= w.capacity
        const canAttend = w.date <= today && open
        const status = { open: 'Abierto', finished: 'Finalizado', cancelled: 'Cancelado' }[w.status]
        return (
          <article key={w.id} ref={selected ? focusWorkshop : undefined} tabIndex={selected ? -1 : undefined}
            aria-labelledby={'workshop-title-' + w.id}
            className={'scroll-mt-6 rounded-2xl bg-white p-5 text-slate-950 sm:p-6' + (selected ? ' ring-2 ring-teal-400' : '')}>
            <p className="text-sm font-semibold text-teal-800">{displayDay(w.date)} · {status}</p>
            <h3 id={'workshop-title-' + w.id} className="my-2 break-words text-xl font-bold">{w.title}</h3>
            <p className="text-sm text-slate-600">Inscripciones {w.enrolled.length}/{w.capacity} · Asistencias {w.present.length}</p>
            {open && <div className="mt-4">
              {full ? <p>Cupos completos</p> : !available.length ? <p>Sin fichas disponibles para inscribir.</p> : (
                <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
                  event.preventDefault()
                  void commit({ type: 'enroll', id: w.id, code: String(new FormData(event.currentTarget).get('person')) })
                }}>
                  <label className="min-w-0 text-sm font-semibold">Código del beneficiario
                    <select className={inputStyle} name="person" required defaultValue="">
                      <option value="">Seleccionar ficha</option>
                      {available.map(p => <option key={p.code} value={p.code}>{p.code}</option>)}
                    </select>
                  </label>
                  <button className={action}>Inscribir</button>
                </form>
              )}
            </div>}
            {w.enrolled.length > 0 && w.status !== 'cancelled' && (
              <ul className="mt-4 divide-y divide-slate-200 border-t border-slate-200">
                {w.enrolled.map(code => {
                  const present = w.present.includes(code)
                  return (
                    <li key={code} className="flex flex-wrap items-center gap-x-4 py-2 text-sm">
                      <strong className="mr-auto">{code}</strong>
                      {canAttend ? <label className="inline-flex min-h-11 items-center gap-2">
                        <input type="checkbox" aria-label={'Asistencia de ' + code} className="h-5 w-5 accent-teal-700" checked={present}
                          onChange={() => void commit({ type: present ? 'absent' : 'attend', id: w.id, code })} /> Asistió
                      </label> : <span>{open ? 'Inscrito' : present ? 'Asistió' : 'Ausente'}</span>}
                      {open && !present && <button className="min-h-11 text-slate-600 underline" onClick={() => void commit({ type: 'withdraw', id: w.id, code })}>Retirar</button>}
                    </li>
                  )
                })}
              </ul>
            )}
            {open && <div className="mt-4 flex flex-wrap items-center gap-x-5 border-t border-slate-200 pt-3 text-sm">
              {canAttend && <button className="min-h-11 font-bold text-teal-800" onClick={() => {
                if (window.confirm('¿Finalizar el taller? Asistieron ' + w.present.length + ' de ' + w.enrolled.length + '. Se cerrará la lista y se incluirá en el informe.')) void commit({ type: 'finish', id: w.id })
              }}>Finalizar taller</button>}
              {!w.present.length && <button className="min-h-11 text-slate-600 underline" onClick={() => {
                if (window.confirm('¿Cancelar este taller y cerrar las inscripciones?')) void commit({ type: 'cancel', id: w.id })
              }}>Cancelar taller</button>}
            </div>}
          </article>
        )
      })}
    </section>
  )
}
