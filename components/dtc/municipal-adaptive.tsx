import { useId, useState } from 'react'
import { ArrowRight, CalendarCheck, Search } from 'lucide-react'
import type { AdaptivePlan, PlanReview, Proposal } from '@/lib/dtc/municipal-adaptive'
import { actionDetails, actionLabels, interventionCatalog, type InterventionAction } from '@/lib/dtc/municipal-interventions'
import { normalizeTerm } from '@/lib/dtc/municipal-match'
import { displayDay, dueDate, type Change } from '@/lib/dtc/municipal-office'
import type { TeamContext } from '@/lib/dtc/municipal-team'

type Props = {
  plans: AdaptivePlan[]
  team: TeamContext
  today: string
  commit: (change: Change) => Promise<boolean>
  open: (code: string) => void
  followUp: (code: string) => void
  demo: boolean
  initialCode?: string
}
type Status = AdaptivePlan['status']
const statuses = {
  review: { label: 'Por revisar', color: 'bg-amber-100 text-amber-950' },
  approved: { label: 'Aprobado', color: 'bg-teal-100 text-teal-950' },
  waiting: { label: 'En seguimiento', color: 'bg-sky-100 text-sky-950' },
  dismissed: { label: 'Propuesta descartada', color: 'bg-slate-100 text-slate-800' },
  idle: { label: 'Sin propuesta', color: 'bg-slate-100 text-slate-800' },
}
const sources = { progress: 'Avance registrado', obstacle: 'Obstáculo registrado', result: 'Resultado de una intervención', signal: 'Señal de seguimiento', initial: 'Plan inicial' }
const decisions = { approve: 'Acción aprobada', dismiss: 'Propuesta descartada', done: 'Acción realizada', cancel: 'Aprobación cancelada' }
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-800 px-4 py-2 font-bold text-white hover:bg-teal-900 disabled:opacity-50'
const link = 'inline-flex min-h-11 items-center gap-2 font-bold text-teal-800 underline underline-offset-4'
const card = 'min-w-0 rounded-2xl bg-white p-5 text-slate-950 [overflow-wrap:anywhere] sm:p-6'
const pageSize = 6

function ReviewForm({ proposal, code, today, replacing, dismissed, commit }: Pick<Props, 'today' | 'commit'> & {
  proposal: Proposal; code: string; replacing: boolean; dismissed: boolean
}) {
  const name = useId()
  const catalog = interventionCatalog[proposal.need]
  const last = new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10)
  const [date, setDate] = useState(proposal.date < today ? today : proposal.date > last ? last : proposal.date)
  const [action, setAction] = useState<InterventionAction>(proposal.action)
  const [discarding, setDiscarding] = useState(false)
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-teal-50 p-4 text-teal-950">
        <p className="text-xs font-bold">{sources[proposal.source]} · {catalog.label}</p>
        <h4 className="mt-1 text-lg font-bold">{dismissed ? 'Propuesta descartada' : 'Propuesta'} · {actionLabels[proposal.action]}</h4>
        <p className="mt-2"><strong>Meta</strong> · {catalog.goal}</p>
        <p className="mt-1"><strong>Por qué se sugiere</strong> · {proposal.reason}</p>
      </div>
      {discarding ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <p className="font-bold">¿Descartar la propuesta para {code}?</p>
          <p>{replacing ? 'La aprobación anterior se conserva. Para registrar la realización tendrás que revisar y aprobar el paso vigente.' :
            'Podrás reconsiderarla desde el filtro de propuestas descartadas.'}</p>
          <div className="mt-3 flex flex-wrap gap-x-4">
            <button type="button" className={primary} onClick={() => void commit({ type: 'planReview', code, key: proposal.key, decision: 'dismiss' })}>Confirmar descarte</button>
            <button type="button" className={link} onClick={() => setDiscarding(false)}>Volver a la propuesta</button>
          </div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={event => {
          event.preventDefault()
          if (date >= today && date <= last) void commit({ type: 'planReview', code, key: proposal.key, decision: 'approve', action, date })
        }}>
          <fieldset>
            <legend className="font-bold">{dismissed ? 'Volver a evaluar la acción' : 'Elige la acción acordada con la persona'}</legend>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {catalog.actions.map(option => (
                <label key={option} className={'flex cursor-pointer items-start gap-3 rounded-xl border p-4 ' +
                  (action === option ? 'border-teal-700 bg-teal-50' : 'border-slate-300 hover:border-teal-600')}>
                  <input type="radio" name={name} value={option} checked={option === action} className="mt-0.5 h-5 w-5 shrink-0 accent-teal-700"
                    onChange={() => setAction(option)} />
                  <span><strong className="block">{actionLabels[option]}</strong><span className="text-slate-700">{actionDetails[option]}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
            <label className="min-w-0 font-bold">Fecha de la acción
              <input type="date" required min={today} max={last} value={date} onChange={event => setDate(event.target.value)}
                className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base font-normal text-slate-950 [color-scheme:light]" />
            </label>
            <button type="submit" className={primary}>{replacing ? 'Aprobar y reemplazar la acción anterior' : 'Aprobar acción'}</button>
            {!dismissed && <button type="button" className={link} onClick={() => setDiscarding(true)}>Descartar propuesta</button>}
          </div>
          <p className="text-xs leading-5 text-slate-600">Elige una fecha entre el {displayDay(today)} y el {displayDay(last)}. La realización se confirma por separado.</p>
        </form>
      )}
    </div>
  )
}

function ApprovedStep({ active, code, executable, author, today, demo, commit }: Pick<Props, 'today' | 'demo' | 'commit'> & {
  active: PlanReview; code: string; executable: boolean; author: string
}) {
  const [decision, setDecision] = useState<'done' | 'cancel'>()
  const action = active.action ?? active.proposal.action
  const date = active.date ?? active.proposal.date
  return (
    <div className={'rounded-xl border p-4 ' + (executable ? 'border-teal-200 bg-teal-50' : 'border-amber-200 bg-amber-50')}>
      <h4 className="font-bold">{executable ? 'Acción aprobada' : 'Aprobación anterior'} · {actionLabels[action]}</h4>
      <p className="mt-1">{actionDetails[action]}</p>
      <p className="mt-2"><strong>Meta</strong> · {interventionCatalog[active.proposal.need].goal}</p>
      <p className="mt-1"><strong>Motivo de la propuesta</strong> · {active.proposal.reason}</p>
      <p className="mt-2 text-slate-700">Aprobada por {author} el {displayDay(active.day)} · Prevista para el {displayDay(date)}.</p>
      {!executable && <p className="mt-2 font-semibold text-amber-950">Esta aprobación se conserva en la ficha. Para registrar la realización, primero debes revisar y aprobar una propuesta vigente.</p>}
      {decision ? (
        <div className="mt-3 border-t border-black/10 pt-3">
          <p className="font-semibold">{decision === 'done' ?
            (demo ? '¿Simular la realización' : '¿Confirmas que realizaste la acción') + ' «' + actionLabels[action] + '» con ' + code + ' hoy, ' + displayDay(today) + '?' :
            '¿Cancelar la aprobación de «' + actionLabels[action] + '» para ' + code + '?'}</p>
          <p>{decision === 'done' ? 'Se abrirá el seguimiento del resultado durante siete días.' : 'La decisión quedará en el historial sin registrar una intervención.'}</p>
          <div className="mt-3 flex flex-wrap gap-x-4">
            <button type="button" className={primary} disabled={decision === 'done' && !executable}
              onClick={() => void commit({ type: 'planStep', code, id: active.id, decision })}>
              {decision === 'done' ? 'Confirmar realización' : 'Confirmar cancelación'}
            </button>
            <button type="button" className={link} onClick={() => setDecision(undefined)}>Volver</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
          {executable && <button type="button" className={primary} onClick={() => setDecision('done')}>
            <CalendarCheck size={17} aria-hidden />{demo ? 'Simular acción realizada hoy' : 'Realicé la acción hoy'}
          </button>}
          <button type="button" className={link} onClick={() => setDecision('cancel')}>Cancelar aprobación</button>
        </div>
      )}
    </div>
  )
}

export function MunicipalAdaptive({ plans, team, today, commit, open, followUp, demo, initialCode }: Props) {
  const [status, setStatus] = useState<Status | ''>('')
  const [query, setQuery] = useState(initialCode ?? '')
  const [limit, setLimit] = useState(pageSize)
  const names = new Map(team.members.map(member => [member.id, member.name]))
  const author = (id: string) => names.get(id) ?? 'Equipo municipal'
  const term = normalizeTerm(query)
  const matches = plans.filter(({ person }) => !term || normalizeTerm([person.code, person.role, names.get(person.ownerId ?? '')].join(' ')).includes(term))
  const visible = matches.filter(plan => !status || plan.status === status)

  return (
    <section className="space-y-5 text-sm leading-6 text-white">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Planes adaptativos</h2>
        <p className="mt-2 max-w-3xl text-slate-300">Revisa cómo cambia el próximo paso con cada avance, obstáculo o resultado. Acuerda la acción con la persona antes de aprobarla.</p>
        {demo && <p className="mt-2 text-teal-200">Demostración con fichas ficticias. Las decisiones se simulan en esta vista.</p>}
      </div>
      <div role="group" aria-label="Filtrar por estado del plan" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {(['', ...Object.keys(statuses)] as (Status | '')[]).map(key => (
          <button key={key} type="button" aria-pressed={status === key} onClick={() => { setStatus(key); setLimit(pageSize) }}
            className="flex min-h-20 flex-col items-start justify-between rounded-xl border border-white/15 bg-[#131d35] px-3 py-3 text-left font-semibold leading-5 hover:border-teal-200 aria-pressed:border-teal-300 aria-pressed:bg-teal-300 aria-pressed:text-slate-950">
            <span>{key ? statuses[key].label : 'Todos'}</span>
            <span className="mt-2 text-2xl font-bold tabular-nums">{key ? matches.filter(plan => plan.status === key).length : matches.length}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 min-w-0 flex-1 basis-56 items-center gap-2 rounded-xl border border-white/25 px-3">
          <Search size={17} aria-hidden />
          <input type="search" autoComplete="off" aria-label="Buscar por código, cargo o responsable" placeholder="Código, cargo o responsable"
            className="min-w-0 flex-1 bg-transparent text-base placeholder:text-slate-400"
            value={query} onChange={event => { setQuery(event.target.value); setLimit(pageSize) }} />
        </label>
        {(status || query) && <button type="button" className="min-h-11 font-bold text-teal-200 underline underline-offset-4"
          onClick={() => { setQuery(''); setStatus(''); setLimit(pageSize) }}>Limpiar filtros</button>}
        <p role="status" className="text-slate-300">{visible.length} {visible.length === 1 ? 'ficha' : 'fichas'}</p>
      </div>
      {!visible.length && <p className={card}>{plans.length ? 'No hay fichas que coincidan con los filtros.' : 'Esta cartera aún no tiene planes para revisar.'}</p>}
      {visible.slice(0, limit).map(({ person, status: state, active, proposal, waiting }) => {
        const { code } = person
        const executable = state === 'approved' && !!proposal && proposal.key === active?.proposal.key
        const reviews = (person.planReviews ?? []).filter(review => review.day <= today)
        return (
          <article key={JSON.stringify([code, state, active?.id, proposal?.key, today])} className={card + ' space-y-4'}>
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
              <div className="min-w-0">
                <span className={'inline-block rounded-lg px-2.5 py-1 text-xs font-bold ' + statuses[state].color}>{statuses[state].label}</span>
                <h3 className="mt-2 text-lg font-bold">{code} · {person.role || 'Cargo por definir'}</h3>
                <p className="text-slate-600">Responsable · {names.get(person.ownerId ?? '') ?? 'Sin responsable'}</p>
              </div>
              <button type="button" className={link} onClick={() => open(code)}>Abrir ficha <span className="sr-only">{code}</span><ArrowRight size={16} aria-hidden /></button>
            </div>
            {active && <ApprovedStep active={active} code={code} executable={executable} author={author(active.by)} today={today} demo={demo} commit={commit} />}
            {proposal && (state === 'review' || state === 'dismissed') && <ReviewForm proposal={proposal} code={code}
              today={today} replacing={!!active} dismissed={state === 'dismissed'} commit={commit} />}
            {waiting && <div className="rounded-xl bg-sky-50 p-4 text-sky-950">
              <h4 className="font-bold">Resultado pendiente · {actionLabels[waiting.action]}</h4>
              <p className="mt-1"><strong>Meta</strong> · {interventionCatalog[waiting.need].goal}</p>
              <p className="mt-2">Acción realizada por {author(waiting.by)} el {displayDay(waiting.day)} · Plazo hasta el {displayDay(waiting.due)}.</p>
              <button type="button" className={primary + ' mt-3'} onClick={() => followUp(code)}>Verificar resultado <span className="sr-only">de {code}</span><ArrowRight size={16} aria-hidden /></button>
            </div>}
            {state === 'idle' && <p className="text-slate-600">{dueDate(person) ? 'Sin una nueva acción sugerida. Revisa los antecedentes y acuerdos en la ficha.' :
              'Ficha cerrada. Puedes consultar el historial de decisiones.'}</p>}
            {reviews.length > 0 && <details className="border-t border-slate-200 pt-1">
              <summary className="min-h-11 cursor-pointer py-2.5 font-bold text-teal-800">Historial de decisiones ({reviews.length})</summary>
              <ol className="divide-y divide-slate-200">
                {[...reviews].reverse().map(review => (
                  <li key={review.id} className="py-3">
                    <p className="font-bold">{decisions[review.decision]} · {actionLabels[review.action ?? review.proposal.action]}</p>
                    <p className="text-slate-600">{displayDay(review.day)} · {author(review.by)}{review.date && ' · Fecha prevista ' + displayDay(review.date)}</p>
                    <p>{review.proposal.reason}</p>
                  </li>
                ))}
              </ol>
            </details>}
          </article>
        )
      })}
      {visible.length > limit && <button type="button" className="min-h-12 w-full rounded-xl border border-white/20 font-bold text-teal-200"
        onClick={() => setLimit(limit + pageSize)}>Ver más planes · {visible.length - limit} restantes</button>}
    </section>
  )
}
