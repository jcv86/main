import { useState } from 'react'
import { CalendarDays, Search } from 'lucide-react'
import { settings, situations } from '@/lib/dtc/municipal-plan'
import { compareProfile, parseSkills } from '@/lib/dtc/municipal-match'
import { displayDay, dueDate, endsFollowUp, historyLabels, milestones, vacancyState, type Change, type Office, type Outcome, type Person } from '@/lib/dtc/municipal-office'
import { ownerOf, type TeamContext } from '@/lib/dtc/municipal-team'
import { SkillsField } from './municipal-plan'
import { HireDateField, MunicipalRetention } from './municipal-retention'
import { MunicipalPortalStaff } from './municipal-portal-staff'

const filters = ['Todos', 'Vencidos', 'Para hoy', 'Próximos', 'Cerrados', 'Portal'] as const
const agreementResults = {
  onTime: 'Cumplido a tiempo',
  late: 'Cumplido fuera de plazo',
  pending: 'Pendiente al vencer',
}

function pendingUpdates(person: Person) {
  return person.portalUpdates?.filter(update => !update.reviewed).length ?? 0
}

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
  const [agreementResult, setAgreementResult] = useState<keyof typeof agreementResults | ''>('')
  const last = person.history.at(-1)
  const planned = last?.outcome === 'planned' && last.agreement ? last : undefined
  const closing = outcome && endsFollowUp(outcome)
  return (
    <form className="mt-5 space-y-4 border-t border-slate-200 pt-4" onSubmit={async event => {
      event.preventDefault()
      if (!outcome) return
      const values = new FormData(event.currentTarget)
      const next = String(values.get('next') || '')
      const start = outcome === 'hired' ? { hireDate: String(values.get('hireDate')) } : {}
      const result = planned && agreementResult ? { agreementResult } : {}
      if (closing && !window.confirm('¿Confirmas el resultado y el cierre del seguimiento de ' + person.code + '?')) return
      if (await commit({ type: 'follow', code: person.code, outcome, next, ...start, ...result })) setOutcome('')
    }}>
      <label className="block text-sm font-bold">Resultado de hoy
        <select required value={outcome} onChange={e => setOutcome(e.target.value as Outcome | '')}
          className="mt-2 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-2 text-base font-normal">
          <option value="">Selecciona un resultado</option>
          {Object.entries(milestones).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {planned && <div className="rounded-xl bg-teal-50 p-3 text-sm">
        <label className="block font-bold">Resultado del compromiso (opcional)
          <span className="mt-1 block break-words font-normal">{planned.agreement?.skill} · Plazo hasta el {displayDay(planned.next)}</span>
          <select aria-describedby="agreement-help" value={agreementResult}
            onChange={e => setAgreementResult(e.target.value as typeof agreementResult)}
            className="mt-2 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-2 text-base font-normal">
            <option value="">Sin confirmar</option>
            <option value="onTime">{agreementResults.onTime}</option>
            {today > planned.next && <option value="late">{agreementResults.late}</option>}
            {today > planned.next && <option value="pending">{agreementResults.pending}</option>}
          </select>
        </label>
        <p id="agreement-help" className="mt-2 leading-5 text-slate-700">Confirma el resultado con la persona antes de registrarlo. Si no responde, deja «Sin confirmar».</p>
      </div>}
      {outcome === 'hired' && <HireDateField person={person} today={today} />}
      {closing ? <p className="text-sm">{outcome === 'hired' ? 'Se cerrará la búsqueda y se abrirán los controles de permanencia.' : 'Este resultado cerrará el seguimiento.'}</p> : (
        <label className="block text-sm font-bold">Próximo seguimiento
          <input name="next" type="date" min={today} required className="mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-2 text-base font-normal [color-scheme:light]" />
        </label>
      )}
      <button className="min-h-11 w-full rounded-xl bg-teal-800 px-3 font-bold text-white hover:bg-teal-900">Guardar seguimiento</button>
    </form>
  )
}

type ProfileDraft = { role: string; skillsText: string }

function memberName(team: TeamContext, id?: string) {
  if (!id) return 'Sin responsable'
  return team.members.find(member => member.id === id)?.name || 'Integrante anterior'
}

function CaseAssignment({ person, team, commit }: {
  person: Person; team: TeamContext; commit: (change: Change) => Promise<boolean>
}) {
  const owner = ownerOf(person, team.members)
  const [target, setTarget] = useState(owner ?? '')
  const canClaim = !owner && team.members.some(member => member.id === team.userId)
  const assign = (ownerId: string | null) => commit({ type: 'assign', transfers: [{ code: person.code, ownerId }] })
  return (
    <section aria-label="Responsable de la ficha" className="mt-3 rounded-xl bg-slate-50 p-3 text-sm">
      <p className="break-words">{owner && <strong>Responsable · </strong>}{memberName(team, owner)}</p>
      {dueDate(person) && team.supervisor && team.members.length > 0 && (
        <form className="mt-2 flex flex-wrap gap-2" onSubmit={event => {
          event.preventDefault()
          if (target !== (owner ?? '')) void assign(target || null)
        }}>
          <select aria-label="Nuevo responsable" value={target} onChange={event => setTarget(event.target.value)}
            className="min-h-11 min-w-0 flex-1 basis-40 rounded-lg border border-slate-400 bg-white px-2 text-base">
            <option value="">Sin responsable</option>
            {team.members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
          <button disabled={target === (owner ?? '')} className="min-h-11 rounded-lg bg-teal-800 px-3 font-bold text-white disabled:opacity-50">
            {!owner ? 'Asignar' : target ? 'Transferir' : 'Liberar ficha'}
          </button>
        </form>
      )}
      {dueDate(person) && !team.supervisor && canClaim && (
        <button type="button" onClick={() => void assign(team.userId)} className="min-h-11 font-bold text-teal-800 underline underline-offset-4">Asignarme esta ficha</button>
      )}
      {Boolean(person.assignments?.length) && (
        <details>
          <summary className="cursor-pointer py-3 font-semibold text-teal-800">Historial de asignaciones</summary>
          <ol className="max-h-48 space-y-2 overflow-auto text-slate-700">
            {person.assignments?.map(({ day, by, from, to }, index) => (
              <li key={index} className="break-words">
                <strong>{displayDay(day)}</strong> · Registró {memberName(team, by)}
                <p>{memberName(team, from)} → {memberName(team, to)}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  )
}

export function MunicipalPeople({ office, team, today, initialCode, commit, add, openCasebook, openPlan, openVacancy, demo }: {
  office: Office; today: string; initialCode: string; commit: (change: Change) => Promise<boolean>; add: () => void
  team: TeamContext
  demo: boolean
  openCasebook?: (code: string) => void
  openPlan?: (code: string) => void
  openVacancy: (id: string, code: string) => void
}) {
  const { people, companies = [], vacancies = [] } = office
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<typeof filters[number]>('Todos')
  const [selected, setSelected] = useState(initialCode)
  const [drafts, setDrafts] = useState<Record<string, ProfileDraft>>({})
  const visible = people.filter(p =>
    (filter === 'Todos' || filter === bucket(p, today) || (filter === 'Portal' && pendingUpdates(p) > 0)) &&
    (p.code + ' ' + p.role).toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a, b) => (dueDate(a) || 'Z').localeCompare(dueDate(b) || 'Z') || a.code.localeCompare(b.code))
  const current = visible.find(p => p.code === selected) ?? visible[0]
  const draft = current && drafts[current.code]
  const matches = current && dueDate(current) ? vacancies.filter(v => {
    if (vacancyState(v, today) !== 'Abierta' || v.referrals.some(r => r.code === current.code)) return false
    const comparison = compareProfile(current, v)
    return comparison.goal || comparison.shared.length > 0
  }) : []

  function editProfile(profile: ProfileDraft) {
    setDrafts(previous => ({ ...previous, [current.code]: profile }))
  }

  function discardProfile() {
    setDrafts(previous => {
      const remaining = { ...previous }
      delete remaining[current.code]
      return remaining
    })
  }

  async function saveProfile() {
    if (!draft) return
    const role = draft.role.trim()
    const saved = await commit({ type: 'profile', code: current.code, role, skills: parseSkills(draft.skillsText) })
    if (saved) {
      discardProfile()
      setSelected(current.code)
      if (!(current.code + ' ' + role).toLowerCase().includes(query.trim().toLowerCase())) setQuery('')
    }
  }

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
        <h2 className="text-xl font-bold">Fichas de beneficiarios</h2>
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
          {!visible.length && <p className="p-6">{filter === 'Portal' && !query.trim()
            ? 'No hay avisos pendientes del portal.'
            : people.length ? 'No hay fichas para esta búsqueda.' : 'Registra una ficha para comenzar.'}</p>}
          <ul className="max-h-[38rem] divide-y divide-slate-200 overflow-auto">
            {visible.map(p => {
              const last = p.history.at(-1)
              const due = dueDate(p)
              const owner = ownerOf(p, team.members)
              const pending = pendingUpdates(p)
              return (
                <li key={p.code}>
                  <button className="flex w-full items-center justify-between gap-3 whitespace-normal border-l-4 border-transparent px-4 py-4 text-left hover:bg-slate-50 aria-pressed:border-teal-700 aria-pressed:bg-teal-50"
                    aria-pressed={p === current} onClick={() => {
                      setSelected(p.code)
                      if (window.innerWidth < 1024) document.getElementById('detalle-ficha')?.scrollIntoView()
                    }}>
                    <span className="min-w-0">
                      <strong className="block break-words text-sm">{p.code} · {p.role || 'Por definir'}</strong>
                      <span className="mt-1 block break-words text-xs font-medium text-teal-800">{owner && 'Responsable · '}{memberName(team, owner)}</span>
                      <span className="mt-1 block text-xs text-slate-600">{last ? historyLabels[last.outcome] : 'Ficha registrada'}</span>
                      {pending > 0 && <span className="mt-1 inline-block rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">
                        Portal · {pending} {pending === 1 ? 'pendiente' : 'pendientes'}
                      </span>}
                      {drafts[p.code] && <span className="mt-1 block text-xs font-semibold text-teal-800">Perfil en edición</span>}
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
          {openCasebook && <button type="button" onClick={() => openCasebook(current.code)}
            className="mr-5 min-h-11 text-sm font-bold text-teal-800 underline underline-offset-4">Ver expediente completo</button>}
          {openPlan && (dueDate(current) || current.planReviews?.length) ? <button type="button" onClick={() => openPlan(current.code)}
            className="min-h-11 text-sm font-bold text-teal-800 underline underline-offset-4">Ver plan adaptativo</button> : null}
          <CaseAssignment key={current.code + ':' + current.ownerId} person={current} team={team} commit={commit} />
          <MunicipalPortalStaff key={'portal-' + current.code} person={current} demo={demo}
            commit={filter === 'Portal' && pendingUpdates(current) === 1 ? record : commit} />
          <MunicipalRetention key={'retention-' + current.code} person={current} today={today} commit={commit} />
          {draft ? (
            <form key={current.code} className="mt-4 rounded-xl bg-slate-50 p-3" onSubmit={event => {
              event.preventDefault()
              void saveProfile()
            }}>
              <label className="block text-sm font-bold">Cargo objetivo
                <input value={draft.role} onChange={event => editProfile({ ...draft, role: event.target.value })}
                  autoComplete="off" maxLength={80} placeholder="Ej. Auxiliar de bodega"
                  className="mt-2 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base font-normal text-slate-950" />
              </label>
              <SkillsField value={draft.skillsText} onChange={skillsText => editProfile({ ...draft, skillsText })} />
              <div className="flex flex-wrap items-center gap-3">
                <button className="min-h-11 rounded-xl bg-teal-800 px-4 text-sm font-bold text-white hover:bg-teal-900">Guardar perfil</button>
                <button type="button" onClick={discardProfile} className="min-h-11 px-1 text-sm font-semibold underline">Cancelar</button>
              </div>
            </form>
          ) : (
            <div className="mt-3">
              <h4 className="text-sm font-bold">Competencias declaradas</h4>
              {current.skills?.length ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {current.skills.map(skill => <li key={skill} className="max-w-full break-words rounded-lg bg-teal-50 px-2 py-1 text-sm text-teal-900">{skill}</li>)}
                </ul>
              ) : <p className="mt-1 text-sm text-slate-600">Pendientes de registrar.</p>}
              {dueDate(current) && <button type="button" className="min-h-11 text-sm font-bold text-teal-800 underline underline-offset-4"
                onClick={() => editProfile({ role: current.role, skillsText: current.skills?.join(', ') ?? '' })}>Editar perfil</button>}
            </div>
          )}
          {!draft && matches.length > 0 && <div className="mt-3 rounded-xl bg-slate-50 p-3">
            <h4 className="text-sm font-bold">Vacantes con cargo o competencias en común</h4>
            {matches.map(v => <button key={v.id} onClick={() => openVacancy(v.id, current.code)}
              className="block min-h-11 max-w-full whitespace-normal break-words py-2 text-left text-sm font-semibold text-teal-800 underline underline-offset-4">
              {v.title} · {companies.find(c => c.id === v.companyId)?.name}
            </button>)}
          </div>}
          {dueDate(current) && <p className="mt-3 text-sm leading-6">{current.history.at(-1)?.agreement?.practice ?? situations[current.situation].action}</p>}
          <h4 className="mb-2 mt-5 flex items-center gap-2 font-bold"><CalendarDays size={17} aria-hidden /> Historial</h4>
          <ol className="max-h-56 space-y-2 overflow-auto text-sm text-slate-700">
            <li>{displayDay(current.created)} · Ficha registrada · Revisar el {displayDay(current.date)}</li>
            {current.history.map(({ day, outcome, next, vacancy, vacancyId, agreement, agreementResult, hireDate }, i) => <li key={i} className="break-words">
              {displayDay(day)} · {historyLabels[outcome]}{next && ' · Revisar el ' + displayDay(next)}
              {agreementResult && <span className="block font-semibold">Compromiso · {agreementResults[agreementResult]}</span>}
              {hireDate && hireDate !== day && <span className="block">Inicio del empleo · {displayDay(hireDate)}</span>}
              {vacancy && (vacancyId ? (
                <button type="button" className="block min-h-11 max-w-full whitespace-normal break-words text-left font-semibold text-teal-800 underline underline-offset-4"
                  onClick={() => openVacancy(vacancyId, current.code)}>{vacancy}</button>
              ) : <span className="block">{vacancy}</span>)}
              {agreement && <div className="space-y-1 rounded-lg bg-teal-50 p-3 leading-6">
                <p><strong>{agreement.skill} · </strong>{agreement.practice}</p>
                <p><strong>Evidencia · </strong>{agreement.proof}</p>
                <p><strong>Formación · </strong>{agreement.training}</p>
                {agreement.workshopId && <p>Taller acordado · {office.workshops.find(w => w.id === agreement.workshopId)?.title}</p>}
              </div>}
            </li>)}
          </ol>
          {dueDate(current) && <div hidden={Boolean(draft)}>
            <FollowUpForm key={current.code + ':' + current.history.length} person={current} today={today} commit={record} />
          </div>}
        </article>}
      </div>
    </section>
  )
}
