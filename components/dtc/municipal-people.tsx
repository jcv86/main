import { useState } from 'react'
import { CalendarDays, Search } from 'lucide-react'
import { settings, situations } from '@/lib/dtc/municipal-plan'
import { displayDay, dueDate, endsFollowUp, milestones, type Change, type Outcome, type Person } from '@/lib/dtc/municipal-office'

const filters = ['Todos', 'Vencidos', 'Para hoy', 'Próximos', 'Cerrados'] as const

function bucket(person: Person, today: string) {
  const date = dueDate(person)
  if (!date) return 'Cerrados'
  if (date < today) return 'Vencidos'
  return date === today ? 'Para hoy' : 'Próximos'
}

function FollowUpForm({ person, today, commit }: {
  person: Person; today: string; commit: (change: Change) => Promise<boolean>
}) {
  const [outcome, setOutcome] = useState<Outcome | ''>('')
  const closing = outcome && endsFollowUp(outcome)
  return (
    <form className="mt-5 space-y-4 border-t border-slate-200 pt-4" onSubmit={async event => {
      event.preventDefault()
      if (!outcome) return
      const next = String(new FormData(event.currentTarget).get('next') || '')
      if (closing && !window.confirm('¿Confirmas el resultado y el cierre del seguimiento de ' + person.code + '?')) return
      if (await commit({ type: 'follow', code: person.code, outcome, next })) setOutcome('')
    }}>
      <label className="block text-sm font-bold">Resultado de hoy
        <select required value={outcome} onChange={e => setOutcome(e.target.value as Outcome | '')}
          className="mt-2 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-2 text-base font-normal">
          <option value="">Selecciona un resultado</option>
          {Object.entries(milestones).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {closing ? <p className="text-sm">Este resultado cerrará el seguimiento.</p> : (
        <label className="block text-sm font-bold">Próximo seguimiento
          <input name="next" type="date" min={today} required className="mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-2 text-base font-normal [color-scheme:light]" />
        </label>
      )}
      <button className="min-h-11 w-full rounded-xl bg-teal-800 px-3 font-bold text-white hover:bg-teal-900">Guardar seguimiento</button>
    </form>
  )
}

export function MunicipalPeople({ people, today, initialCode, commit, add }: {
  people: Person[]; today: string; initialCode: string; commit: (change: Change) => Promise<boolean>; add: () => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<typeof filters[number]>('Todos')
  const [selected, setSelected] = useState(initialCode)
  const visible = people.filter(p =>
    (filter === 'Todos' || filter === bucket(p, today)) &&
    (p.code + ' ' + p.role).toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a, b) => (dueDate(a) || 'Z').localeCompare(dueDate(b) || 'Z') || a.code.localeCompare(b.code))
  const current = visible.find(p => p.code === selected) ?? visible[0]

  async function record(change: Change) {
    const saved = await commit(change)
    if (saved) {
      setSelected(current.code)
      setFilter('Todos')
    }
    return saved
  }

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Agenda de seguimiento</h2>
        <button onClick={add} className="min-h-11 rounded-xl bg-teal-300 px-5 text-sm font-bold text-slate-950 hover:bg-teal-200">Nueva ficha</button>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[1.45fr_1fr]">
        <div className="min-w-0 rounded-2xl bg-white text-slate-950">
          <div className="flex flex-wrap gap-3 border-b border-slate-200 p-4">
            <label className="flex min-h-11 min-w-0 flex-1 basis-48 items-center gap-2 rounded-lg border border-slate-300 px-3">
              <Search aria-hidden size={17} />
              <input type="search" aria-label="Buscar por código o cargo" autoComplete="off" placeholder="Código o cargo" value={query}
                onChange={e => setQuery(e.target.value)} className="min-w-0 flex-1 bg-white text-base placeholder:text-slate-500" />
            </label>
            <select aria-label="Filtrar seguimientos" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold">
              {filters.map(key => <option key={key}>{key}</option>)}
            </select>
          </div>
          {!visible.length && <p className="p-6">{people.length ? 'No hay fichas para esta búsqueda.' : 'Registra una ficha para comenzar.'}</p>}
          <ul className="max-h-[38rem] divide-y divide-slate-200 overflow-auto">
            {visible.map(p => {
              const last = p.history.at(-1)
              const due = dueDate(p)
              return (
                <li key={p.code}>
                  <button className="flex w-full items-center justify-between gap-3 whitespace-normal border-l-4 border-transparent px-4 py-4 text-left hover:bg-slate-50 aria-pressed:border-teal-700 aria-pressed:bg-teal-50"
                    aria-pressed={p === current} onClick={() => {
                      setSelected(p.code)
                      if (window.innerWidth < 1024) document.getElementById('detalle-ficha')?.scrollIntoView()
                    }}>
                    <span className="min-w-0">
                      <strong className="block break-words text-sm">{p.code} · {p.role || 'Por definir'}</strong>
                      <span className="mt-1 block text-xs text-slate-600">{last ? milestones[last.outcome] : 'Ficha registrada'}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs">
                      <span className="block font-semibold">{displayDay(due)}</span>
                      {due && <span className={due < today ? 'text-red-700' : 'text-teal-800'}>{due < today ? 'Vencido' : due === today ? 'Hoy' : 'Próximo'}</span>}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
        {current && <article id="detalle-ficha" className="min-w-0 scroll-mt-20 rounded-2xl bg-white p-5 text-slate-950 sm:p-6">
          <p className="text-sm font-semibold text-teal-800">{current.code} · {settings[current.setting].label}</p>
          <h3 className="mt-2 break-words text-xl font-bold">{current.role || 'Cargo por definir'}</h3>
          <p className="mt-3 text-sm leading-6">{situations[current.situation].action}</p>
          <h4 className="mb-2 mt-5 flex items-center gap-2 font-bold"><CalendarDays size={17} aria-hidden /> Historial</h4>
          <ol className="max-h-56 space-y-2 overflow-auto text-sm text-slate-700">
            <li>{displayDay(current.created)} · Ficha registrada · Revisar el {displayDay(current.date)}</li>
            {current.history.map((entry, i) => <li key={i}>
              {displayDay(entry.day)} · {milestones[entry.outcome]}{entry.next && ' · Revisar el ' + displayDay(entry.next)}
            </li>)}
          </ol>
          {dueDate(current) && <FollowUpForm key={current.code + ':' + current.history.length} person={current} today={today} commit={record} />}
        </article>}
      </div>
    </section>
  )
}
