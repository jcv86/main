import { useId, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, Search } from 'lucide-react'
import { MunicipalAdvisorChat } from './municipal-advisor-chat'
import type { Casebook, CaseTarget } from '@/lib/dtc/municipal-casebook'
import { normalizeTerm } from '@/lib/dtc/municipal-match'
import { displayDay } from '@/lib/dtc/municipal-office'

type Props = { book: Casebook; today: string; open: (target: CaseTarget) => void; demo: boolean; demoAI?: boolean; aiScope?: { officeId: string; revision: number; userId: string } }
type Event = Casebook['events'][number]
type Filters = { kind: Event['kind'] | ''; query: string; from: string; to: string }
const clear: Filters = { kind: '', query: '', from: '', to: '' }
const categories = {
  profile: 'Perfil', career: 'Trayectoria laboral', agreement: 'Acuerdos', support: 'Apoyo',
  intervention: 'Intervenciones', result: 'Resultados', team: 'Equipo', training: 'Capacitación',
}
const destinations = { people: 'Abrir ficha', plans: 'Ver plan', interventions: 'Ver intervenciones' }
const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-white/25 bg-[#131d35] px-3 text-base font-normal text-white [color-scheme:dark]'
const link = 'inline-flex min-h-11 items-center gap-1.5 text-left text-sm font-bold text-teal-800 underline underline-offset-4 hover:text-teal-950'
const pager = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/25 px-3 font-semibold hover:bg-white/10 disabled:opacity-40'
const pageSize = 8

function Source({ event }: { event: Event }) {
  return (
    <p className="text-xs leading-5 text-slate-600">
      Fuente · {event.source} · <time dateTime={event.day}>{displayDay(event.day)}</time>{event.by && ' · ' + event.by}
    </p>
  )
}

export function MunicipalCasebook(props: Props) {
  return <CasebookView key={props.book.code} {...props} />
}

function CasebookView({ book, today, open, demo, demoAI, aiScope }: Props) {
  const uid = useId()
  const [filters, setFilters] = useState(clear)
  const [oldest, setOldest] = useState(false)
  const [page, setPage] = useState(0)
  const [highlight, setHighlight] = useState('')
  const timeline = useRef<HTMLHeadingElement>(null)
  const selected = useRef<HTMLElement>(null)
  const origin = useRef<HTMLButtonElement | null>(null)
  const invalid = !!filters.from && !!filters.to && filters.from > filters.to
  const filtered = !!(filters.kind || filters.query || filters.from || filters.to)
  const term = normalizeTerm(filters.query)
  const ordered = useMemo(() => [...book.events].sort((a, b) =>
    oldest ? a.day.localeCompare(b.day) : b.day.localeCompare(a.day)), [book.events, oldest])
  const byId = useMemo(() => new Map(book.events.map(event => [event.id, event])), [book.events])
  const events = ordered.filter(event =>
    (!filters.kind || event.kind === filters.kind) &&
    (!filters.from || event.day >= filters.from) && (!filters.to || event.day <= filters.to) &&
    (!term || normalizeTerm([event.title, ...event.details, event.source, event.by, categories[event.kind]].join(' ')).includes(term)))
  const pages = Math.ceil(events.length / pageSize)
  const current = Math.min(page, Math.max(0, pages - 1))
  const offset = current * pageSize
  const groups = new Map<string, Event[]>()
  for (const event of events.slice(offset, offset + pageSize)) {
    const group = groups.get(event.day)
    if (group) group.push(event)
    else groups.set(event.day, [event])
  }

  function change(next: Partial<Filters>) {
    setFilters(previous => ({ ...previous, ...next }))
    setPage(0)
    setHighlight('')
  }

  function focus(element: HTMLElement | null) {
    element?.focus({ preventScroll: true })
    element?.scrollIntoView({ block: 'start' })
  }

  function showSource(event: Event, button: HTMLButtonElement) {
    const index = ordered.findIndex(item => item.id === event.id)
    if (index < 0) return
    origin.current = button
    setFilters(clear)
    setHighlight(event.id)
    setPage(Math.floor(index / pageSize))
    requestAnimationFrame(() => focus(selected.current))
  }

  function goTo(pageNumber: number) {
    setHighlight('')
    setPage(pageNumber)
    requestAnimationFrame(() => focus(timeline.current))
  }

  return (
    <section className="min-w-0 space-y-6 text-sm leading-6 text-white [overflow-wrap:anywhere]">
      <header className="rounded-2xl border border-white/15 bg-[#131d35] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-teal-200">Expediente de atención · {book.code}</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">{book.role || 'Cargo por definir'}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-lg bg-teal-300/10 px-3 py-1 font-semibold text-teal-200">{book.state}</span>
            <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-200 px-4 font-bold text-slate-950 hover:bg-teal-100"
              onClick={() => open('people')}>Abrir ficha<ArrowRight size={16} aria-hidden /></button>
          </div>
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-2 border-t border-white/10 pt-4 sm:grid-cols-[2fr_1fr_1fr]">
          <div><dt className="text-xs font-semibold text-slate-300">Objetivo laboral</dt><dd className="mt-1 font-semibold">{book.goal || 'Por definir'}</dd></div>
          <div><dt className="text-xs font-semibold text-slate-300">Responsable</dt><dd className="mt-1">{book.owner || 'Sin responsable'}</dd></div>
          <div><dt className="text-xs font-semibold text-slate-300">Fecha de ingreso</dt><dd className="mt-1"><time dateTime={book.created}>{displayDay(book.created)}</time></dd></div>
        </dl>
        <p className="mt-4 text-xs font-semibold text-slate-300">Competencias declaradas</p>
        {book.skills.length ? <ul className="mt-2 flex flex-wrap gap-2">
          {book.skills.map(skill => <li key={skill} className="min-w-0 rounded-lg bg-white/10 px-3 py-1 text-xs leading-5 text-slate-100">{skill}</li>)}
        </ul> : <p className="mt-1">Sin competencias registradas.</p>}
        {demo && <p className="mt-3 text-xs text-teal-200">Demostración con datos ficticios.</p>}
      </header>

      <MunicipalAdvisorChat aiScope={aiScope} demoAI={demoAI} book={book} today={today} open={open} showSource={showSource} />

      <section className="rounded-2xl bg-white p-5 text-slate-950 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h3 className="text-xl font-bold tracking-tight">Resumen ejecutivo</h3>
          <p className="text-xs font-medium text-slate-600">Al <time dateTime={today}>{displayDay(today)}</time></p>
        </div>
        <p className="mt-1 text-slate-600">Resumen automático de los registros de la ficha. Abre el hito de origen para verificar cada antecedente.</p>
        {!book.summary.length ? <p className="mt-4">Todavía no hay antecedentes para resumir.</p> : (
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {book.summary.map((item, index) => {
              const source = item.eventId ? byId.get(item.eventId) : undefined
              const target = item.target
              return (
                <li key={index} className={'flex min-w-0 flex-col rounded-xl border p-4 ' +
                  (item.priority ? 'border-teal-300 bg-teal-50' : 'border-slate-200 bg-slate-50')}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-teal-900">{item.label}</h4>
                    {item.priority && <span className="rounded-lg bg-teal-900 px-2 py-1 text-xs font-semibold text-white">Prioridad</span>}
                  </div>
                  {item.date && <p className="mt-1 text-xs font-semibold text-slate-600">Fecha de referencia · <time dateTime={item.date}>{displayDay(item.date)}</time></p>}
                  <p className="my-2 text-base leading-6">{item.text}</p>
                  <div className="mt-auto">
                    {source && <Source event={source} />}
                    {(source || target) && <div className="flex flex-wrap items-center gap-x-5">
                      {source && <button type="button" className={link + ' scroll-mt-20'} onClick={event => showSource(source, event.currentTarget)}>
                        Ver hito de origen<span className="sr-only"> · {source.title}</span>
                      </button>}
                      {target && <button type="button" className="inline-flex min-h-11 items-center gap-1.5 font-bold text-slate-800 hover:underline"
                        onClick={() => open(target)}>{destinations[target]}<ArrowRight size={15} aria-hidden /></button>}
                    </div>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="space-y-4" aria-labelledby={uid}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id={uid} ref={timeline} tabIndex={-1} className="scroll-mt-16 text-xl font-bold tracking-tight">Línea de tiempo</h3>
          <select aria-label="Orden de los hitos" className="min-h-11 max-w-full rounded-xl border border-white/25 bg-[#131d35] px-3 font-semibold"
            value={oldest ? 'oldest' : 'recent'} onChange={event => { setOldest(event.target.value === 'oldest'); change({}) }}>
            <option value="recent">Más recientes primero</option>
            <option value="oldest">Más antiguos primero</option>
          </select>
        </div>
        <div className="grid min-w-0 gap-3 font-semibold sm:grid-cols-2 lg:grid-cols-[2fr_1.3fr_1fr_1fr]">
          <label className="min-w-0">Buscar en los hitos
            <span className="mt-1 flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-white/25 bg-[#131d35] px-3">
              <Search size={17} aria-hidden className="shrink-0" />
              <input type="search" autoComplete="off" placeholder="Texto, fuente o responsable" value={filters.query}
                className="min-w-0 flex-1 bg-transparent text-base font-normal placeholder:text-slate-400" onChange={event => change({ query: event.target.value })} />
            </span>
          </label>
          <label className="min-w-0">Categoría
            <select className={input} value={filters.kind} onChange={event => change({ kind: event.target.value as Filters['kind'] })}>
              <option value="">Todas las categorías</option>
              {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="min-w-0">Desde
            <input className={input} type="date" value={filters.from} aria-invalid={invalid}
              onChange={event => change({ from: event.target.value })} />
          </label>
          <label className="min-w-0">Hasta
            <input className={input} type="date" value={filters.to} aria-invalid={invalid}
              onChange={event => change({ to: event.target.value })} />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          {invalid ? <p role="alert" className="text-amber-200">La fecha de inicio debe ser anterior o igual a la fecha final.</p> :
            <p role="status" className="text-slate-300">{events.length
              ? 'Mostrando ' + (offset + 1) + '–' + Math.min(offset + pageSize, events.length) + ' de ' + events.length + (events.length === 1 ? ' hito' : ' hitos')
              : filtered ? 'No hay hitos que coincidan con estos filtros.' : 'La ficha aún no tiene hitos registrados.'}</p>}
          {filtered && <button type="button" className="min-h-11 font-bold text-teal-200 underline underline-offset-4" onClick={() => change(clear)}>Limpiar filtros</button>}
        </div>
        {[...groups].map(([day, entries]) => (
          <section key={day} className="space-y-3">
            <h4 className="flex items-center gap-2 font-semibold text-teal-200"><CalendarDays size={17} aria-hidden />
              <time dateTime={day}>{day === today && 'Hoy · '}{displayDay(day)}</time>
            </h4>
            <ol className="ml-2 space-y-3 border-l border-white/20 pl-4 sm:pl-6">
              {entries.map(event => {
                const active = event.id === highlight
                return (
                  <li key={event.id} className="relative">
                    <span aria-hidden className={'absolute -left-[21px] top-6 h-2.5 w-2.5 rounded-full ring-4 ring-[#080e20] sm:-left-[29px] ' +
                      (active ? 'bg-teal-300' : 'bg-slate-400')} />
                    <article ref={active ? selected : undefined} tabIndex={-1} aria-label={event.title + ' · ' + displayDay(event.day)}
                      className={'scroll-mt-20 rounded-xl bg-white p-4 text-slate-950 sm:p-5 ' + (active ? 'ring-2 ring-teal-300 ring-offset-2 ring-offset-[#080e20]' : '')}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-teal-800">{categories[event.kind]}</p>
                        {active && <span className="rounded-lg bg-teal-100 px-2 py-1 text-xs font-semibold text-teal-950">Hito consultado</span>}
                      </div>
                      <h5 className="mt-1 text-base font-bold">{event.title}</h5>
                      {event.details.length > 0 && <ul className="mt-2 space-y-1 text-slate-700">
                        {event.details.map((detail, index) => <li key={index}>{detail}</li>)}
                      </ul>}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 border-t border-slate-200 pt-3">
                        <Source event={event} />
                        {active && <button type="button" className={link} onClick={() => focus(origin.current)}>
                          <ArrowLeft size={15} aria-hidden />Volver a la consulta
                        </button>}
                      </div>
                    </article>
                  </li>
                )
              })}
            </ol>
          </section>
        ))}
        {pages > 1 && <nav aria-label="Páginas de la línea de tiempo" className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" className={pager} disabled={current === 0} onClick={() => goTo(current - 1)}><ArrowLeft size={16} aria-hidden />Anterior</button>
          <p className="tabular-nums">Página {current + 1} de {pages}</p>
          <button type="button" className={pager} disabled={current + 1 >= pages} onClick={() => goTo(current + 1)}>Siguiente<ArrowRight size={16} aria-hidden /></button>
        </nav>}
      </section>
    </section>
  )
}
