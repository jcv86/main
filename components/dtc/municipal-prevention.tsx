import { useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Briefcase, CalendarCheck, Check, Clock3, MessageCircle, Search } from 'lucide-react'
import { normalizeTerm } from '@/lib/dtc/municipal-match'
import { displayDay, type Change, type Office } from '@/lib/dtc/municipal-office'
import type { PreventionSignal } from '@/lib/dtc/municipal-prevention'
import type { TeamContext } from '@/lib/dtc/municipal-team'

type Props = {
  signals: PreventionSignal[]
  office: Office
  today: string
  team: TeamContext
  open: (signal: PreventionSignal) => void
  commit: (change: Change) => Promise<boolean>
  estimate: (signal: PreventionSignal) => ReactNode
  metrics: ReactNode
}
const kinds = {
  contact: { label: 'Contacto', icon: MessageCircle },
  commitment: { label: 'Compromiso', icon: CalendarCheck },
  opportunity: { label: 'Oportunidad', icon: Briefcase },
}
const priorities = {
  today: { label: 'Hoy', color: 'bg-amber-100 text-amber-950' },
  soon: { label: 'Pronto', color: 'bg-sky-100 text-sky-950' },
  watch: { label: 'Observar', color: 'bg-slate-100 text-slate-800' },
}
const destinations = { person: 'Abrir ficha', portal: 'Ver aviso del portal', vacancy: 'Abrir vacante', workshop: 'Abrir taller' }
const pageSize = 8
const link = 'inline-flex min-h-11 items-center gap-2 text-sm font-bold text-teal-800 underline underline-offset-4 disabled:opacity-50'

export function MunicipalPrevention({ signals, office, today, team, open, commit, estimate, metrics }: Props) {
  const [priority, setPriority] = useState<PreventionSignal['priority'] | ''>('')
  const [kind, setKind] = useState<PreventionSignal['kind'] | ''>('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(pageSize)
  const [recentLimit, setRecentLimit] = useState(pageSize)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState(false)
  const status = useRef<HTMLParagraphElement>(null)
  const names = new Map(team.members.map(member => [member.id, member.name]))
  const people = new Map(office.people.map(person => [person.code, person]))
  const owner = (code: string) => names.get(people.get(code)?.ownerId ?? '') ?? 'Sin responsable'
  const term = normalizeTerm(query)
  const matches = signals.filter(signal => (!kind || signal.kind === kind) && (!term ||
    normalizeTerm([signal.code, people.get(signal.code)?.role, owner(signal.code), signal.title].join(' ')).includes(term)))
  const visible = matches.filter(signal => !priority || priority === signal.priority)
  const count = new Set(visible.map(signal => signal.code)).size
  const history = office.people.flatMap(person => {
    const seen = new Set<string>()
    return [...(person.prevention ?? [])].reverse().map(entry => {
      const active = entry.day <= today && (entry.decision === 'reviewed' || (entry.until ?? '') > today)
      const canReopen = active && !seen.has(entry.signalId)
      if (active) seen.add(entry.signalId)
      return { ...entry, code: person.code, canReopen }
    })
  }).sort((a, b) => b.day.localeCompare(a.day))

  async function decide(code: string, signalId: string, decision: 'reviewed' | 'tomorrow' | 'reopen') {
    if (saving) return
    setSaving(true)
    setNotice('')
    try {
      const saved = await commit({ type: 'prevention', code, signalId, decision })
      setFailed(!saved)
      setNotice(!saved ? 'No se pudo guardar la revisión de ' + code + '. Revisa el aviso del panel.' :
        code + ' · ' + (decision === 'reopen' ? 'Revisión retirada. La señal volverá a aparecer si sigue vigente.' :
          decision === 'tomorrow' ? 'Señal aplazada hasta mañana.' : 'Señal revisada. El seguimiento de la ficha se mantiene.'))
      if (saved && decision === 'reopen') {
        setPriority('')
        setKind('')
        setQuery('')
      }
      requestAnimationFrame(() => status.current?.focus({ preventScroll: true }))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="space-y-5 text-sm leading-6 text-white">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Seguimiento preventivo</h2>
        <p className="mt-2 max-w-3xl text-slate-300">Revisa los hechos registrados y acuerda con cada persona qué apoyo necesita. La prioridad orienta el momento de la revisión sin cambiar el acceso a vacantes o talleres.</p>
        <details className="mt-1 max-w-3xl text-slate-300">
          <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-teal-200">Cómo interpretar y gestionar las señales</summary>
          <p>Una ficha puede tener varias señales. «Hoy» reúne plazos cumplidos y asuntos que requieren atención inmediata. «Pronto» cubre los tres días siguientes y «Observar» indica una fecha posterior.</p>
          <p className="mt-2">Contrasta los antecedentes con la persona antes de actuar. Una respuesta pendiente puede tener distintos motivos.</p>
          <p className="mt-2">Marcar una señal como revisada la retira de esta lista. Aplazarla permite volver a verla mañana si sigue vigente. Ambas acciones conservan los plazos y el estado de la ficha. Puedes deshacer una revisión desde el historial.</p>
        </details>
      </div>

      <div role="group" aria-label="Filtrar por prioridad" className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {(['', 'today', 'soon', 'watch'] as const).map(key => (
          <button type="button" key={key} aria-pressed={priority === key}
            onClick={() => { setPriority(key); setLimit(pageSize) }}
            className="flex min-h-16 flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#131d35] px-4 py-3 text-left font-semibold hover:border-teal-200 aria-pressed:border-teal-300 aria-pressed:bg-teal-300 aria-pressed:text-slate-950">
            <span>{key ? priorities[key].label : 'Todas'}</span>
            <span className="text-2xl font-bold tabular-nums">{key ? matches.filter(signal => signal.priority === key).length : matches.length}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="flex min-h-11 min-w-0 flex-1 basis-60 items-center gap-2 rounded-xl border border-white/25 px-3">
          <Search size={17} aria-hidden className="shrink-0" />
          <input type="search" aria-label="Buscar por código, cargo, responsable o señal" placeholder="Código, cargo o responsable"
            value={query} autoComplete="off" onChange={event => { setQuery(event.target.value); setLimit(pageSize) }}
            className="min-w-0 flex-1 bg-transparent text-base placeholder:text-slate-400" />
        </label>
        <select aria-label="Tipo de señal" value={kind} className="min-h-11 max-w-full rounded-xl border border-white/25 bg-[#131d35] px-3 font-semibold"
          onChange={event => { setKind(event.target.value as typeof kind); setLimit(pageSize) }}>
          <option value="">Todos los tipos</option>
          {Object.entries(kinds).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
        </select>
        {(priority || kind || query) && <button type="button" className="min-h-11 font-semibold text-teal-200 underline underline-offset-4"
          onClick={() => { setPriority(''); setKind(''); setQuery(''); setLimit(pageSize) }}>Limpiar filtros</button>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <p role="status" className="text-slate-300">{visible.length} {visible.length === 1 ? 'señal' : 'señales'} · {count} {count === 1 ? 'ficha' : 'fichas'} · {displayDay(today)}</p>
        <a href="#revisiones-preventivas" className="inline-flex min-h-11 items-center font-semibold text-teal-200 underline underline-offset-4">Ver revisiones recientes ({history.length})</a>
      </div>
      <p ref={status} tabIndex={-1} role={failed ? 'alert' : 'status'} className={notice ? 'rounded-xl px-4 py-3 font-semibold ' +
        (failed ? 'bg-amber-100 text-amber-950' : 'bg-teal-100 text-teal-950') : 'sr-only'}>{notice}</p>

      {!visible.length && <div className="rounded-2xl bg-white p-6 text-slate-950">
        <h3 className="text-lg font-bold">{signals.length ? 'No hay coincidencias' : 'Sin señales pendientes en esta cartera'}</h3>
        <p className="mt-1 text-slate-600">{signals.length ? 'Cambia la prioridad, el tipo o la búsqueda para ver otras señales.' : 'Los seguimientos programados se mantienen en Mi jornada.'}</p>
      </div>}
      <ul className="space-y-4">
        {visible.slice(0, limit).map(signal => {
          const level = priorities[signal.priority]
          const { label, icon: Icon } = kinds[signal.kind]
          const role = people.get(signal.code)?.role
          return (
            <li key={signal.id} className="min-w-0 rounded-2xl bg-white p-5 text-slate-950 [overflow-wrap:anywhere] sm:p-6">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-bold">
                <span className={'rounded-lg px-2.5 py-1 ' + level.color}>{level.label}</span>
                <span className="inline-flex items-center gap-1.5 text-teal-800"><Icon aria-hidden size={16} />{label}</span>
                {signal.due && <time className="font-semibold text-slate-600" dateTime={signal.due}>{displayDay(signal.due)}</time>}
                <span className="font-medium text-slate-600 sm:ml-auto">Responsable · <strong>{owner(signal.code)}</strong></span>
              </div>
              <h3 className="mt-3 text-lg font-bold leading-6">{signal.title}</h3>
              <p className="mt-1 font-semibold text-slate-600">{signal.code}{role && ' · ' + role}</p>
              <div className="my-4 grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
                <div>
                  <h4 className="font-bold">Antecedentes registrados</h4>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700 marker:text-teal-700">
                    {signal.facts.map((fact, index) => <li key={index}>{fact}</li>)}
                  </ul>
                </div>
                <div className="rounded-xl bg-teal-50 p-4 text-teal-950">
                  <h4 className="font-bold">Acción sugerida</h4>
                  <p className="mt-1">{signal.action}</p>
                </div>
              </div>
              {estimate(signal)}
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-200 pt-3">
                <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-800 px-4 font-bold text-white hover:bg-teal-900"
                  onClick={() => open(signal)}>{destinations[signal.destination]}<span className="sr-only"> · {signal.code} · {signal.title}</span><ArrowRight aria-hidden size={16} /></button>
                <button type="button" disabled={saving} className={link} onClick={() => void decide(signal.code, signal.id, 'reviewed')}>
                  <Check aria-hidden size={16} />Marcar como revisada<span className="sr-only"> · {signal.code} · {signal.title}</span>
                </button>
                <button type="button" disabled={saving} className={link} onClick={() => void decide(signal.code, signal.id, 'tomorrow')}>
                  <Clock3 aria-hidden size={16} />Aplazar hasta mañana<span className="sr-only"> · {signal.code} · {signal.title}</span>
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      {visible.length > limit && <button type="button" className="min-h-12 w-full rounded-xl border border-white/20 font-bold text-teal-200"
        onClick={() => setLimit(limit + pageSize)}>Ver más señales · {visible.length - limit} restantes</button>}

      <section id="revisiones-preventivas" tabIndex={-1} className="scroll-mt-5 rounded-2xl bg-white p-5 text-slate-950 sm:p-6">
        <h3 className="text-xl font-bold">Revisiones recientes</h3>
        <p className="mt-1 text-slate-600">{history.length ? 'Reactivar retira la última marca de la señal. Volverás a verla si los antecedentes siguen vigentes.' : 'Aquí aparecerán las señales revisadas o aplazadas de esta cartera.'}</p>
        <ul className="mt-3 divide-y divide-slate-200">
          {history.slice(0, recentLimit).map((entry, index) => (
            <li key={entry.signalId + '-' + index} className="flex flex-wrap items-center justify-between gap-x-4 py-3 [overflow-wrap:anywhere]">
              <div className="min-w-0">
                <p className="font-bold">{entry.code} · {kinds[entry.kind].label} · {entry.decision === 'reviewed' ? 'Revisada' :
                  entry.until ? 'Aplazada hasta el ' + displayDay(entry.until) : 'Aplazada'}</p>
                <p className="text-slate-600">{displayDay(entry.day)} · {names.get(entry.by) ?? 'Equipo municipal'}</p>
              </div>
              {entry.canReopen && <button type="button" disabled={saving} className={link} onClick={() => void decide(entry.code, entry.signalId, 'reopen')}>
                Reactivar señal<span className="sr-only"> · {entry.code} · {kinds[entry.kind].label}</span>
              </button>}
            </li>
          ))}
        </ul>
        {history.length > recentLimit && <button type="button" className={link} onClick={() => setRecentLimit(recentLimit + pageSize)}>Ver más revisiones · {history.length - recentLimit} restantes</button>}
      </section>
      {metrics}
    </section>
  )
}
