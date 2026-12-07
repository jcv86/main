import { useRef, useState } from 'react'
import { normalizeTerm } from '@/lib/dtc/municipal-match'
import { displayDay, dueDate, type Change, type Office } from '@/lib/dtc/municipal-office'
import { assignCases, ownerOf, proposeTransfers, teamLoads, type TeamContext, type Transfer } from '@/lib/dtc/municipal-team'

type Loads = ReturnType<typeof teamLoads>
const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base font-normal text-slate-950'
const action = 'min-h-11 rounded-lg bg-teal-800 px-4 text-sm font-bold text-white hover:bg-teal-900 disabled:opacity-50'
const link = 'min-h-11 text-sm font-bold text-teal-800 underline underline-offset-4 disabled:opacity-50'

export function TeamOverview({ loads }: { loads: Loads }) {
  return (
    <section className="rounded-2xl bg-white p-5 text-slate-950 sm:p-6 print:p-0">
      <h2 className="text-xl font-bold">Carga de seguimiento</h2>
      <p className="mt-1 text-sm text-slate-600">Fichas abiertas por responsable y fecha del próximo contacto.</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-2">
        {loads.map(row => (
          <li key={row.id} className={'min-w-0 break-inside-avoid rounded-xl border p-4 ' +
            (row.id === 'unassigned' ? 'border-teal-300 bg-teal-50' : 'border-slate-200 bg-slate-50')}>
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="break-words font-bold">{row.name}</h3>
              <span className="shrink-0 text-xl font-bold tabular-nums">{row.open}<span className="sr-only"> fichas abiertas</span></span>
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-1 text-xs text-slate-600">
              <div className={row.overdue ? 'text-amber-900' : ''}><dt>Vencidas</dt><dd className="text-base font-bold">{row.overdue}</dd></div>
              <div><dt>Hoy</dt><dd className="text-base font-bold">{row.due}</dd></div>
              <div><dt>Futuras</dt><dd className="text-base font-bold">{row.upcoming}</dd></div>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function MunicipalTeam({ office, today, team, commit, openPerson }: {
  office: Office; today: string; team: TeamContext; commit: (change: Change) => Promise<boolean>; openPerson: (code: string) => void
}) {
  const { members, supervisor, userId } = team
  const [owner, setOwner] = useState(supervisor ? '' : userId)
  const [period, setPeriod] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [destination, setDestination] = useState('')
  const [preview, setPreview] = useState<Transfer[]>()
  const [message, setMessage] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const loads = teamLoads(office, members, today)
  const names = new Map(members.map(m => [m.id, m.name]))
  const name = (id?: string | null) => names.get(id ?? '') ?? 'Sin responsable'
  const term = normalizeTerm(query)
  const rows = office.people.filter(p => dueDate(p)).map(p => ({
    code: p.code, role: p.role, day: dueDate(p), ownerId: ownerOf(p, members),
  }))
  const visible = rows.filter(row =>
    (!owner || (row.ownerId ?? 'unassigned') === owner) &&
    (!period || (row.day < today ? 'overdue' : row.day === today ? 'due' : 'upcoming') === period) &&
    (!term || normalizeTerm(row.code + ' ' + row.role).includes(term))
  ).sort((a, b) => a.day.localeCompare(b.day) || a.code.localeCompare(b.code))
  const chosen = new Set(selected)
  const batch = visible.slice(0, 500)
  const allSelected = batch.length > 0 && batch.every(row => chosen.has(row.code))
  const projected = preview && assignCases(office, preview, team, today)
  const after = new Map(projected && typeof projected !== 'string'
    ? teamLoads(projected, members, today).map(row => [row.id, row] as const) : [])
  const owners = new Map(rows.map(row => [row.code, row.ownerId]))

  function clearSelection() {
    setSelected([])
    setMessage('')
  }

  function review(transfers: Transfer[], emptyMessage: string) {
    if (!transfers.length) {
      setMessage(emptyMessage)
      return
    }
    setMessage('')
    setPreview(transfers)
    requestAnimationFrame(() => heading.current?.focus())
  }

  async function save(transfers: Transfer[]) {
    if (await commit({ type: 'assign', transfers })) {
      clearSelection()
      setDestination('')
      setPreview(undefined)
    }
  }

  return (
    <div className="space-y-4">
      <TeamOverview loads={loads} />
      <section className="rounded-2xl bg-white p-5 text-sm text-slate-950 sm:p-6 print:hidden">
        {supervisor && preview ? (
          <>
            <h2 ref={heading} tabIndex={-1} className="scroll-mt-6 text-xl font-bold">Revisar distribución</h2>
            {typeof projected === 'string' ? <p role="alert" className="mt-3 text-amber-900">{projected}</p> : (
              <>
                <p className="mt-1 text-slate-600">Cambios de responsable en este lote · {preview.length}. Los plazos se mantienen.</p>
                {preview.length === 500 && <p className="mt-2 text-amber-900">El límite es de 500 fichas por lote. Revisa la distribución después de guardar.</p>}
                <table className="mt-4 w-full table-fixed text-right tabular-nums">
                  <caption className="pb-2 text-left">Fichas abiertas y urgentes. Las urgentes incluyen las vencidas y las de hoy.</caption>
                  <thead><tr className="border-b border-slate-300"><th scope="col" className="w-2/5 py-2 text-left">Responsable</th><th scope="col">Antes</th><th scope="col">Después</th></tr></thead>
                  <tbody>{loads.map(row => {
                    const next = after.get(row.id)
                    return (
                      <tr key={row.id} className="border-b border-slate-200">
                        <th scope="row" className="break-words py-2 text-left font-medium">{row.name}</th>
                        {[row, next].map((value, index) => value && (
                          <td key={index} className="py-2">
                            <strong>{value.open}</strong>
                            <span className="block text-xs text-slate-600">{value.overdue + value.due} urg.</span>
                          </td>
                        ))}
                      </tr>
                    )
                  })}</tbody>
                </table>
                <ul aria-label="Cambios por ficha" tabIndex={0} className="mt-4 max-h-64 divide-y divide-slate-200 overflow-y-auto rounded-xl bg-slate-50 px-3">
                  {preview.map(({ code, ownerId }) => (
                    <li key={code} className="flex flex-wrap gap-x-3 break-words py-3">
                      <strong>{code}</strong><span>{name(owners.get(code))} → {name(ownerId)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="mt-4 flex flex-wrap gap-4">
              {typeof projected !== 'string' && <button className={action} onClick={() => void save(preview)}>Confirmar distribución</button>}
              <button className={link} onClick={() => setPreview(undefined)}>Volver sin guardar</button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">Fichas abiertas</h2>
              {supervisor ? <button className={link} onClick={() => review(proposeTransfers(office, members, today),
                'No hay cambios sugeridos para el equipo.')}>Sugerir distribución de toda la oficina</button> :
                <button className={link} onClick={() => { clearSelection(); setOwner('unassigned'); setPeriod(''); setQuery('') }}>Ver fichas sin asignar</button>}
            </div>
            {supervisor && <p className="mt-2 leading-6 text-slate-600">
              La propuesta equilibra fichas abiertas y urgentes entre los integrantes de la oficina, incluida la jefatura.
              Puedes revisar cada cambio antes de confirmar.
            </p>}
            <div className="mt-4 grid gap-3 font-semibold md:grid-cols-3">
              <label className="min-w-0">Responsable
                <select className={input} value={owner} onChange={event => { clearSelection(); setOwner(event.target.value) }}>
                  <option value="">Todo el equipo</option>
                  <option value="unassigned">Sin responsable</option>
                  {members.map(m => <option key={m.id} value={m.id}>{m.id === userId ? 'Mi cartera · ' : ''}{m.name}</option>)}
                </select>
              </label>
              <label>Próximo contacto
                <select className={input} value={period} onChange={event => { clearSelection(); setPeriod(event.target.value) }}>
                  <option value="">Todas las fechas</option><option value="overdue">Vencido</option>
                  <option value="due">Hoy</option><option value="upcoming">A futuro</option>
                </select>
              </label>
              <label className="min-w-0">Buscar por código o cargo
                <input type="search" className={input} value={query} onChange={event => { clearSelection(); setQuery(event.target.value) }} />
              </label>
            </div>
            {supervisor && visible.length > 0 && (
              <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-2 rounded-xl bg-slate-100 p-3">
                <label className="inline-flex min-h-11 items-center gap-2 font-semibold">
                  <input type="checkbox" className="h-5 w-5 accent-teal-700" checked={allSelected}
                    onChange={() => { setMessage(''); setSelected(allSelected ? [] : batch.map(row => row.code)) }} />
                  {visible.length > 500 ? 'Primeras 500' : 'Todas las visibles'} · {selected.length} seleccionadas
                </label>
                <label className="min-w-0 flex-1 basis-48 font-semibold">Nuevo responsable
                  <select className={input} value={destination} onChange={event => { setMessage(''); setDestination(event.target.value) }}>
                    <option value="">Seleccionar</option>
                    {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    <option value="unassigned">Dejar sin asignar</option>
                  </select>
                </label>
                <button className={action} disabled={!selected.length || !destination} onClick={() => {
                  const ownerId = destination === 'unassigned' ? null : destination
                  review(selected.filter(code => (owners.get(code) ?? null) !== ownerId).map(code => ({ code, ownerId })),
                    'Las fichas seleccionadas ya tienen esa asignación.')
                }}>Revisar cambios</button>
              </div>
            )}
            <p role="status" className="mt-4 text-slate-600">{message || (visible.length ? 'Fichas visibles · ' + visible.length : 'No hay fichas abiertas con estos filtros.')}</p>
            <ul className="mt-2 divide-y divide-slate-200">
              {visible.map(row => (
                <li key={row.code} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                  {supervisor && <label className="inline-flex min-h-11 min-w-11 items-center justify-center">
                    <input type="checkbox" aria-label={'Seleccionar ' + row.code} className="h-5 w-5 accent-teal-700"
                      checked={chosen.has(row.code)} disabled={selected.length >= 500 && !chosen.has(row.code)}
                      onChange={() => {
                        setMessage('')
                        setSelected(chosen.has(row.code) ? selected.filter(code => code !== row.code) : [...selected, row.code])
                      }} />
                  </label>}
                  <div className="min-w-0 flex-1 basis-40 break-words">
                    <button className={link} onClick={() => openPerson(row.code)}>{row.code}</button>
                    <p>{row.role || 'Cargo por definir'}</p>
                  </div>
                  <div className="min-w-0 flex-1 basis-44 break-words">
                    <p className="font-semibold">{name(row.ownerId)}</p>
                    <p className={row.day < today ? 'text-amber-900' : 'text-slate-600'}>
                      {row.day < today ? 'Vencido' : row.day === today ? 'Hoy' : 'Próximo'} · {displayDay(row.day)}
                    </p>
                  </div>
                  {!supervisor && !row.ownerId && <button className={action} aria-label={'Asignarme ' + row.code}
                    onClick={() => void save([{ code: row.code, ownerId: userId }])}>Asignarme</button>}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  )
}
