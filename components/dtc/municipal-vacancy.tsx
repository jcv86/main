import { useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { compareProfile, normalizeTerm } from '@/lib/dtc/municipal-match'
import { displayDay, dueDate, historyLabels, type Change, type Office, type Person } from '@/lib/dtc/municipal-office'
import { remaining, transitions, vacancyState, type Referral, type Stage, type Vacancy } from '@/lib/dtc/municipal-vacancies'

import { MunicipalCopilot } from './municipal-copilot'
import { HireDateField } from './municipal-retention'

type Commit = (change: Change) => Promise<boolean>
type Result = Exclude<Stage, 'referred'>
const field = 'mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 text-base font-normal text-slate-950 [color-scheme:light]'
const button = 'min-h-11 rounded-xl bg-teal-800 px-4 py-2 text-sm font-bold text-white hover:bg-teal-900'

function ReferralForm({ person, vacancy, referral, today, commit }: {
  person: Person; vacancy: Vacancy; referral?: Referral; today: string; commit: Commit
}) {
  const [stage, setStage] = useState<Result | ''>('')
  const next = dueDate(person)
  if (!next) return <p className="mt-4 text-sm font-semibold">
    {referral?.stage === 'hired' ? 'Abre la ficha para consultar la permanencia en este empleo.' : 'Ficha cerrada'}
  </p>
  const options = referral && transitions[referral.stage].filter(s => s === 'ended' || remaining(vacancy) > 0)
  if (options && !options.length) return null
  const hiring = stage === 'hired'
  return (
    <form className="mt-5 space-y-4 border-t border-slate-200 pt-4 text-sm" onSubmit={async event => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      const common = { id: vacancy.id, code: person.code, next: String(values.get('next') || '') }
      if (!referral) {
        await commit({ type: 'refer', ...common, agreed: values.has('agreed') })
      } else if (stage) {
        const start = hiring ? { hireDate: String(values.get('hireDate')) } : {}
        await commit({ type: 'progress', ...common, stage, ...start })
      }
    }}>
      {options ? (
        <label className="block font-semibold">Resultado de esta derivación
          <select className={field} required value={stage} onChange={event => setStage(event.target.value as Result | '')}>
            <option value="">Elige un resultado</option>
            {options.map(s => <option key={s} value={s}>{s === 'ended' ? 'Finalizar sin contratación' : historyLabels[s]}</option>)}
          </select>
        </label>
      ) : (
        <>
          <p className="leading-6 text-slate-700">El registro es interno. Coordina el envío de antecedentes por el canal acordado con la persona.</p>
          <label className="flex items-start gap-3 leading-6">
            <input type="checkbox" name="agreed" required className="mt-0.5 h-5 w-5 shrink-0 accent-teal-700" />
            Confirmé el interés de {person.code} y su autorización para esta derivación.
          </label>
        </>
      )}
      {hiring && <HireDateField person={person} earliest={referral?.day} today={today} />}
      {hiring ? <label className="flex items-start gap-3 leading-6">
        <input type="checkbox" required className="mt-0.5 h-5 w-5 shrink-0 accent-teal-700" />
        Confirmo la contratación de {person.code}. Se ocupará un puesto y se iniciará el seguimiento de permanencia en su ficha.
      </label> : <label className="block font-semibold">Próximo seguimiento de {person.code}
        <input type="date" name="next" required min={today} defaultValue={next >= today ? next : ''} className={field} />
        <span className="mt-2 block text-xs font-normal leading-5 text-slate-600">
          La agenda de la persona se actualizará con esta fecha. Seguimiento actual · {displayDay(next)}
        </span>
      </label>}
      <button className={button}>{referral ? 'Guardar resultado' : 'Registrar derivación'}</button>
    </form>
  )
}

export function MunicipalVacancy({ demo, initialSkill, office, vacancy, today, initialCode, commit, goBack, openPerson }: {
  demo: boolean; initialSkill?: string; office: Office; vacancy: Vacancy; today: string; initialCode: string; commit: Commit
  goBack: () => void; openPerson: (code: string) => void
}) {
  const company = office.companies?.find(c => c.id === vacancy.companyId)
  const state = vacancyState(vacancy, today)
  const open = state === 'Abierta'
  const [selected, setSelected] = useState(initialCode)
  const [query, setQuery] = useState('')
  const [onlyShared, setOnlyShared] = useState(false)
  const [following, setFollowing] = useState(!open || vacancy.referrals.some(r => r.code === initialCode))
  const referrals = new Map(vacancy.referrals.map(r => [r.code, r]))
  const term = normalizeTerm(query)
  const reviewing = following || !open
  const people = office.people.filter(person => {
    if (term && !normalizeTerm(person.code + ' ' + person.role).includes(term)) return false
    if (reviewing) return referrals.has(person.code)
    if (referrals.has(person.code) || !dueDate(person)) return false
    if (!onlyShared) return true
    const match = compareProfile(person, vacancy)
    return match.goal || match.shared.length > 0
  })
  const current = people.find(p => p.code === selected) ?? people[0]
  const match = current && compareProfile(current, vacancy)
  const referral = current && referrals.get(current.code)

  function switchList(value: boolean) {
    setFollowing(value)
    setSelected('')
    setQuery('')
  }

  async function record(change: Change) {
    const saved = await commit(change)
    if (saved && 'code' in change) {
      setFollowing(true)
      setSelected(change.code)
    }
    return saved
  }

  return (
    <section className="space-y-5">
      <button onClick={goBack} className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-teal-300">
        <ArrowLeft aria-hidden size={16} /> Empresas y vacantes
      </button>
      <div className="rounded-2xl border border-white/15 bg-[#131d35] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 break-words">
            <p className="text-sm font-semibold text-teal-300">{company?.name} · {state}</p>
            <h2 className="my-2 text-2xl font-bold">{vacancy.title}</h2>
            <p className="text-sm leading-6 text-slate-200">{vacancy.location} · Plazo hasta el {displayDay(vacancy.deadline)}</p>
          </div>
          <div className="text-sm text-slate-200">
            <p className="font-bold text-white">Puestos cubiertos · {vacancy.capacity - remaining(vacancy)} de {vacancy.capacity}</p>
            {open && <button className="min-h-11 underline underline-offset-4" onClick={async () => {
              if (window.confirm('¿Cerrar la recepción de nuevas derivaciones? Podrás seguir registrando los resultados de las actuales.')) {
                if (await commit({ type: 'closeVacancy', id: vacancy.id })) switchList(true)
              }
            }}>Cerrar recepción</button>}
          </div>
        </div>
        <p className="mt-3 break-words text-sm leading-6 text-slate-200"><strong>Competencias requeridas · </strong>{vacancy.skills.join(', ')}</p>
        {!!vacancy.desirable?.length && <p className="break-words text-sm leading-6 text-slate-200"><strong>Deseables · </strong>{vacancy.desirable.join(', ')}</p>}
        {!!vacancy.duties?.length && <p className="break-words text-sm leading-6 text-slate-200"><strong>Funciones · </strong>{vacancy.duties.join(' · ')}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {open && <button aria-pressed={!reviewing} className="min-h-11 rounded-full border border-white/25 px-4 text-sm font-bold aria-pressed:bg-teal-300 aria-pressed:text-slate-950" onClick={() => switchList(false)}>Revisar perfiles</button>}
        <button aria-pressed={reviewing} className="min-h-11 rounded-full border border-white/25 px-4 text-sm font-bold aria-pressed:bg-teal-300 aria-pressed:text-slate-950" onClick={() => switchList(true)}>Derivaciones · {vacancy.referrals.length}</button>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.2fr]">
        <div className="min-w-0 rounded-2xl bg-white text-slate-950">
          <div className="p-4">
            <input type="search" className={field} aria-label="Buscar ficha por código o cargo" placeholder="Código o cargo" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} />
            {!reviewing && <label className="mt-3 flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-teal-700" checked={onlyShared} onChange={e => setOnlyShared(e.target.checked)} />
              Solo con cargo o competencias en común
            </label>}
          </div>
          {!people.length && <p className="px-5 pb-6 text-sm">{query || (!reviewing && onlyShared) ? 'Sin resultados para este filtro.' : reviewing ? 'Aún no hay derivaciones.' : 'No quedan fichas abiertas por revisar.'}</p>}
          <ul className="max-h-[32rem] divide-y divide-slate-200 overflow-auto">
            {people.map(person => {
              const prior = referrals.get(person.code)
              const comparison = compareProfile(person, vacancy)
              return (
                <li key={person.code}>
                  <button aria-pressed={current === person} onClick={() => {
                    setSelected(person.code)
                    if (window.innerWidth < 1024) document.getElementById('vacancy-person')?.scrollIntoView()
                  }} className="block w-full whitespace-normal break-words border-l-4 border-transparent px-4 py-4 text-left text-sm hover:bg-slate-50 aria-pressed:border-teal-700 aria-pressed:bg-teal-50">
                    <strong>{person.code} · {person.role || 'Cargo por definir'}</strong>
                    <span className="mt-1 block text-xs leading-5 text-slate-600">{prior ? historyLabels[prior.stage] :
                      (comparison.goal ? 'Objetivo en común · ' : '') + 'Competencias declaradas en común · ' + comparison.shared.length + '/' + vacancy.skills.length}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
        {current && <article id="vacancy-person" className="min-w-0 scroll-mt-20 break-words rounded-2xl bg-white p-5 text-slate-950 sm:p-6">
          <button onClick={() => openPerson(current.code)} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-800">Abrir ficha {current.code}<ArrowRight size={16} aria-hidden /></button>
          <h3 className="text-xl font-bold">{current.role || 'Cargo por definir'}</h3>
          <p className="mt-1 text-sm text-slate-600">{match.goal ? 'El cargo coincide con el objetivo declarado.' : 'Confirma si este cargo se ajusta a su objetivo.'}</p>
          <dl className="mt-4 space-y-3 text-sm leading-6">
            <div><dt className="font-bold text-teal-800">Coinciden con la ficha</dt><dd>{match.shared.join(', ') || 'Sin coincidencias declaradas'}</dd></div>
            <div><dt className="font-bold text-amber-800">Por confirmar con la persona</dt><dd>{match.pending.join(', ') || 'Todas figuran en la ficha'}</dd></div>
          </dl>
          {referral && <p className="mt-4 rounded-lg bg-slate-100 p-3 text-sm">Derivación del {displayDay(referral.day)} · <strong>{historyLabels[referral.stage]}</strong></p>}
          {!reviewing && <MunicipalCopilot initialSkill={current.code === initialCode ? initialSkill : undefined} key={current.code} demo={demo} person={current} vacancy={vacancy}
            workshops={office.workshops} today={today} commit={commit} openPerson={openPerson} />}
          <ReferralForm key={current.code + current.history.length + (referral?.stage ?? '')} person={current} vacancy={vacancy} referral={referral} today={today} commit={record} />
        </article>}
      </div>
    </section>
  )
}
