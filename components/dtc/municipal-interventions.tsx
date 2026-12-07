import { useId, useState, type ReactNode } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { displayDay, dueDate, type Change, type Office, type Person } from '@/lib/dtc/municipal-office'
import type { TeamContext } from '@/lib/dtc/municipal-team'
import type { PreventionSignal } from '@/lib/dtc/municipal-prevention'
import type { interventionEngine } from '@/lib/dtc/municipal-intervention-engine'
import {
  actionDetails, actionLabels, interventionCatalog,
  type Intervention, type InterventionAction, type InterventionNeed, type InterventionOutcome,
} from '@/lib/dtc/municipal-interventions'
import { normalizeTerm } from '@/lib/dtc/municipal-match'

type Props = {
  office: Office
  today: string
  team: TeamContext
  signals: PreventionSignal[]
  engine: ReturnType<typeof interventionEngine>
  commit: (change: Change) => Promise<boolean>
  open: (signal: PreventionSignal) => void
  analytics: ReactNode
  demo: boolean
  followUp?: boolean
  initialCode?: string
}
const tabs = { suggested: 'Por realizar', pending: 'Seguimiento', history: 'Historial' }
const destinations = { person: 'Abrir ficha', portal: 'Revisar aviso', vacancy: 'Abrir vacante', workshop: 'Abrir taller' }
const outcomes: Record<InterventionOutcome, string> = {
  achieved: 'Meta lograda dentro del plazo',
  notAchieved: 'Meta no lograda dentro del plazo',
  unknown: 'Sin información suficiente',
}
const priorities = { today: 'Hoy', soon: 'Pronto', watch: 'Observar' }
const card = 'min-w-0 rounded-2xl bg-white p-5 text-slate-950 [overflow-wrap:anywhere] sm:p-6'
const primary = 'min-h-11 rounded-xl bg-teal-800 px-4 py-2 font-bold text-white hover:bg-teal-900 disabled:opacity-50'
const link = 'inline-flex min-h-11 items-center gap-2 font-bold text-teal-800 underline underline-offset-4'
const pageSize = 6

function InterventionChoice({ signal, engine, today, demo, open, commit, person, owner }: Pick<Props, 'engine' | 'today' | 'demo' | 'open' | 'commit'> & {
  signal: PreventionSignal; person?: Person; owner: string
}) {
  const group = useId()
  const [action, setAction] = useState<InterventionAction>()
  const [confirmed, setConfirmed] = useState(false)
  const catalog = interventionCatalog[signal.need]
  const recommendation = engine.recommend(signal.need, signal.code)
  return (
    <article className={card}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
        <span className="rounded-lg bg-teal-50 px-2.5 py-1 font-bold text-teal-900">{catalog.label}</span>
        <span>{priorities[signal.priority]} · {displayDay(signal.due)}</span>
        <span className="text-slate-600 sm:ml-auto">Responsable · {owner}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3">
        <div className="min-w-0">
          <h3 className="text-lg font-bold">{signal.code} · {signal.title}</h3>
          {person?.role && <p className="text-slate-600">{person.role}</p>}
        </div>
        <button type="button" className={link} onClick={() => open(signal)}>
          {destinations[signal.destination]}<span className="sr-only"> · {signal.code}</span><ArrowRight aria-hidden size={16} />
        </button>
      </div>
      <ul className="mt-2 list-disc pl-5 text-slate-700 marker:text-teal-700">
        {signal.facts.map((fact, index) => <li key={index}>{fact}</li>)}
      </ul>
      <div className="mt-4 rounded-xl bg-slate-50 p-4">
        <p><strong>Meta a siete días</strong> · {catalog.goal}</p>
        <p className="mt-2 font-bold text-teal-900">{recommendation.action
          ? 'Sugerencia para revisar · ' + actionLabels[recommendation.action] : 'Sin una alternativa preferente'}</p>
        <p className="text-slate-700">{recommendation.reason}</p>
        <details className="mt-1">
          <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-teal-800">Ver antecedentes de la comparación</summary>
          <p>Se compara la última intervención de este tipo por persona entre las iniciadas en los últimos 365 días cuyo plazo ya venció. Se excluye la ficha actual. Los datos del grupo no predicen el resultado individual.</p>
          <ul className="mt-2 space-y-2">
            {recommendation.stats.map(row => (
              <li key={row.action}>
                <strong>{actionLabels[row.action]}</strong> · {row.known} de {row.total} con resultado confirmado.
                {row.ready && <span> {row.success} logros. Intervalo de confianza del 95 % para la proporción observada, de {row.low} % a {row.high} %.</span>}
              </li>
            ))}
          </ul>
        </details>
      </div>
      <form className="mt-4" onSubmit={event => {
        event.preventDefault()
        if (confirmed && action) void commit({ type: 'intervene', code: signal.code, signalId: signal.id, action })
      }}>
        <fieldset>
          <legend className="font-bold">¿Qué acción realizaste con esta persona?</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {catalog.actions.map(option => (
              <label key={option} className={'flex cursor-pointer items-start gap-3 rounded-xl border p-4 ' +
                (option === action ? 'border-teal-700 bg-teal-50' : 'border-slate-300 hover:border-teal-600')}>
                <input type="radio" name={group} required checked={action === option} onChange={() => { setAction(option); setConfirmed(false) }}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-teal-700" />
                <span><strong className="block">{actionLabels[option]}</strong><span className="text-slate-700">{actionDetails[option]}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        {action && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
          <label className="flex min-h-11 flex-1 basis-64 items-start gap-3 py-2">
            <input className="mt-0.5 h-5 w-5 shrink-0 accent-teal-700" type="checkbox" required checked={confirmed}
              onChange={event => setConfirmed(event.target.checked)} />
            <span>{demo ? 'Simular que realicé la acción' : 'Confirmo que realicé la acción'} «{actionLabels[action]}» el {displayDay(today)} con {signal.code}.</span>
          </label>
          <button className={primary} disabled={!confirmed}>{demo ? 'Simular registro' : 'Registrar intervención'}</button>
        </div>}
      </form>
    </article>
  )
}

function FollowUp({ entry, person, today, author, commit, demo }: Pick<Props, 'today' | 'commit' | 'demo'> & {
  entry: Intervention; person: Person; author: (id: string) => string
}) {
  const [choice, setChoice] = useState<InterventionOutcome | ''>('')
  const expired = today > entry.due
  const result = entry.result
  const editable = !result || result.outcome === 'unknown'
  const catalog = interventionCatalog[entry.need]
  return (
    <article className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold text-teal-800">{person.code} · {catalog.label}{!dueDate(person) && ' · Ficha cerrada'}</p>
        <span className={'rounded-lg px-3 py-1 text-xs font-bold ' + (editable ? 'bg-amber-50 text-amber-900' : 'bg-slate-100 text-slate-800')}>
          {result ? outcomes[result.outcome] : expired ? 'Plazo cumplido · Revisar resultado' : 'En seguimiento'}
        </span>
      </div>
      <h3 className="mt-3 text-lg font-bold">{actionLabels[entry.action]}</h3>
      {entry.suggested && <p className="mt-1 text-slate-600">Sugerencia al momento del registro · {actionLabels[entry.suggested]}</p>}
      <p className="mt-1 text-slate-600">Realizada por {author(entry.by)} el {displayDay(entry.day)} · Plazo hasta el {displayDay(entry.due)}, inclusive.</p>
      <p className="mt-3 rounded-xl bg-slate-50 px-4 py-3"><strong>Meta</strong> · {catalog.goal}</p>
      {result && <p className="mt-3 text-slate-600">Resultado registrado por {author(result.by)} el {displayDay(result.day)}.</p>}
      {editable && today >= entry.day && (
        <form className="mt-4 space-y-3 border-t border-slate-200 pt-3" onSubmit={event => {
          event.preventDefault()
          if (choice && (expired || choice === 'achieved')) void commit({ type: 'interventionResult', code: person.code, id: entry.id, outcome: choice })
        }}>
          <p>{expired ? 'Registra lo que ocurrió dentro del plazo, aunque hayas recibido la confirmación después.' :
            'Puedes confirmar el logro desde hoy. Las demás opciones se habilitan al día siguiente del vencimiento.'}</p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1 basis-64 font-bold">{result ? 'Actualizar resultado pendiente' : 'Resultado de la intervención'}
              <select required value={choice} onChange={event => setChoice(event.target.value as typeof choice)}
                className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-base font-normal text-slate-950">
                <option value="">Seleccionar resultado</option>
                <option value="achieved">{outcomes.achieved}</option>
                {expired && <option value="notAchieved">{outcomes.notAchieved}</option>}
                {expired && !result && <option value="unknown">{outcomes.unknown}</option>}
              </select>
            </label>
            <button className={primary} disabled={!choice}>{demo ? 'Simular resultado' : 'Guardar resultado'}</button>
          </div>
          {choice && <p className="text-slate-600">{choice === 'unknown' ? 'Podrás actualizar este registro cuando tengas información.' :
            'Verifica la evidencia antes de guardar. El resultado confirmado es definitivo.'}</p>}
        </form>
      )}
    </article>
  )
}

export function MunicipalInterventions({ office, today, team, signals, engine, commit, open, analytics, demo, followUp, initialCode }: Props) {
  const [tab, setTab] = useState<keyof typeof tabs>(followUp ? 'pending' : 'suggested')
  const [need, setNeed] = useState<InterventionNeed | ''>('')
  const [query, setQuery] = useState(initialCode ?? '')
  const [limit, setLimit] = useState(pageSize)
  const [notice, setNotice] = useState('')
  const people = new Map(office.people.map(person => [person.code, person]))
  const members = new Map(team.members.map(member => [member.id, member.name]))
  const author = (id: string) => members.get(id) ?? 'Equipo municipal'
  const owner = (code: string) => members.get(people.get(code)?.ownerId ?? '') ?? 'Sin responsable'
  const term = normalizeTerm(query)
  function matches(code: string, goal: InterventionNeed) {
    return (!need || need === goal) && (!term || normalizeTerm([code, people.get(code)?.role, owner(code)].join(' ')).includes(term))
  }
  const suggested = signals.filter(signal => matches(signal.code, signal.need))
  const history = office.people.flatMap(person => (person.interventions ?? [])
    .filter(entry => matches(person.code, entry.need)).map(entry => ({ person, entry })))
    .sort((a, b) => b.entry.day.localeCompare(a.entry.day))
  const pending = history.filter(({ entry }) => !entry.result || entry.result.outcome === 'unknown')
    .sort((a, b) => Number(!!a.entry.result) - Number(!!b.entry.result) || a.entry.due.localeCompare(b.entry.due))
  const counts = { suggested: suggested.length, pending: pending.length, history: history.length }
  const records = tab === 'pending' ? pending : history

  async function save(change: Change) {
    setNotice('')
    const ok = await commit(change)
    if (ok && change.type === 'intervene') setNotice(change.code + ' · Intervención registrada. Revisa la meta y el plazo en Seguimiento.')
    if (ok && change.type === 'interventionResult') setNotice(change.code + ' · ' + outcomes[change.outcome] + '.')
    return ok
  }

  return (
    <section className="space-y-5 text-sm leading-6 text-white">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Intervenciones y resultados</h2>
        <p className="mt-2 max-w-3xl text-slate-300">Acuerda el apoyo con cada persona. Registra la acción cuando la hayas realizado y comprueba si se alcanzó la meta en los siete días siguientes.</p>
        {demo && <p className="mt-2 text-teal-200">Prueba el flujo con fichas ficticias. Las acciones de esta demostración son simuladas.</p>}
      </div>
      <a href="#resultados-intervenciones" className="inline-flex min-h-11 items-center font-semibold text-teal-200 underline underline-offset-4">Comparar resultados de toda la oficina</a>
      <div role="group" aria-label="Etapa de intervención" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map(key => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setLimit(pageSize); setNotice('') }}
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#131d35] px-4 py-2 font-bold hover:border-teal-200 aria-pressed:border-teal-300 aria-pressed:bg-teal-300 aria-pressed:text-slate-950">
            {tabs[key]}<span className="text-xl tabular-nums">{counts[key]}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="flex min-h-11 min-w-0 flex-1 basis-56 items-center gap-2 rounded-xl border border-white/25 px-3">
          <Search aria-hidden size={17} />
          <input type="search" autoComplete="off" value={query} aria-label="Buscar por código, cargo o responsable"
            placeholder="Código, cargo o responsable" onChange={event => { setQuery(event.target.value); setLimit(pageSize) }}
            className="min-w-0 flex-1 bg-transparent text-base placeholder:text-slate-400" />
        </label>
        <select aria-label="Necesidad de apoyo" value={need} onChange={event => { setNeed(event.target.value as typeof need); setLimit(pageSize) }}
          className="min-h-11 max-w-full rounded-xl border border-white/25 bg-[#131d35] px-3 font-semibold">
          <option value="">Todas las necesidades</option>
          {Object.entries(interventionCatalog).map(([key, item]) => <option value={key} key={key}>{item.label}</option>)}
        </select>
        {(need || query) && <button type="button" className="min-h-11 font-bold text-teal-200 underline" onClick={() => { setNeed(''); setQuery(''); setLimit(pageSize) }}>Limpiar filtros</button>}
      </div>
      {tab === 'pending' && <p className="text-slate-300">Incluye fichas cerradas y resultados aún sin confirmar. Primero se muestran las acciones sin resultado registrado.</p>}
      {tab === 'history' && <p className="text-slate-300">Todas las intervenciones de esta cartera, desde las más recientes.</p>}
      {notice && <p role="status" className="rounded-xl bg-teal-100 px-4 py-3 font-semibold text-teal-950">{notice}</p>}
      {!counts[tab] && <p className={card}>{query || need ? 'No hay coincidencias para estos filtros.' :
        tab === 'suggested' ? 'Por ahora no hay señales pendientes de intervención.' :
          tab === 'pending' ? 'No quedan resultados por confirmar.' : 'Aquí aparecerán las intervenciones realizadas.'}</p>}
      {tab === 'suggested' ? suggested.slice(0, limit).map(signal => (
        <InterventionChoice key={signal.id} signal={signal} engine={engine} today={today} demo={demo} open={open}
          commit={save} owner={owner(signal.code)} person={people.get(signal.code)} />
      )) : records.slice(0, limit).map(({ person, entry }) => (
        <FollowUp key={entry.id + (entry.result?.outcome ?? '')} person={person} entry={entry} today={today} demo={demo} author={author} commit={save} />
      ))}
      {counts[tab] > limit && <button type="button" className="min-h-12 w-full rounded-xl border border-white/20 font-bold text-teal-200"
        onClick={() => setLimit(limit + pageSize)}>Ver más · {counts[tab] - limit} restantes</button>}
      <div id="resultados-intervenciones" className="scroll-mt-4">{analytics}</div>
    </section>
  )
}
