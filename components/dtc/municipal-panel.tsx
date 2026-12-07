'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CalendarDays, Users, Briefcase, GraduationCap } from 'lucide-react'
import { applyChange, chileDay, displayDay, dueDate, summarize, type Change, type PanelData } from '@/lib/dtc/municipal-office'
import { impactMonths } from '@/lib/dtc/municipal-impact'
import { MunicipalCasebook } from './municipal-casebook'
import { buildCasebook, type CaseTarget } from '@/lib/dtc/municipal-casebook'
import { adaptivePlans } from '@/lib/dtc/municipal-adaptive'
import { MunicipalAdaptive } from './municipal-adaptive'
import { interventionCandidates } from '@/lib/dtc/municipal-interventions'
import { interventionEngine } from '@/lib/dtc/municipal-intervention-engine'
import { MunicipalInterventions } from './municipal-interventions'
import { MunicipalInterventionReport } from './municipal-intervention-report'
import { MunicipalPrevention } from './municipal-prevention'
import { ReferenceCoverage, ReferenceEstimate } from './municipal-reference'
import { referenceGroups } from '@/lib/dtc/municipal-reference'
import { pendingSignals } from '@/lib/dtc/municipal-prevention-review'
import type { PreventionSignal } from '@/lib/dtc/municipal-prevention'
import { MunicipalImpact } from './municipal-impact'
import type { AgendaItem } from '@/lib/dtc/municipal-agenda'
import { ownerOf, teamLoads } from '@/lib/dtc/municipal-team'
import { MunicipalTeam, TeamOverview } from './municipal-team'
import { MunicipalAgenda, allAgenda } from './municipal-agenda'
import { MunicipalPlan } from './municipal-plan'
import { buildPortal, type PortalUpdate } from '@/lib/dtc/municipal-portal'
import { staffNotifications } from '@/lib/dtc/municipal-notifications'
import { MunicipalNotifications } from './municipal-notifications'
import { useMunicipalInbox } from './use-municipal-inbox'
import { MunicipalPortalShell } from './municipal-portal-shell'
import { MunicipalPeople } from './municipal-people'
import { MunicipalWorkshops } from './municipal-workshops'
import { MunicipalReport } from './municipal-report'
import { MunicipalCompanies } from './municipal-companies'
import { MunicipalVacancy } from './municipal-vacancy'

const views = { agenda: 'Mi jornada', prevention: 'Prevención', plans: 'Planes adaptativos', interventions: 'Intervenciones', people: 'Beneficiarios', casebook: 'Expediente', team: 'Equipo y carteras', companies: 'Empresas y vacantes', workshops: 'Talleres', impact: 'Impacto', report: 'Informe para dirección' }
type View = keyof typeof views | 'add'
type Save = (
  version: { officeId: string; userId: string; revision: number }, change: Change
) => Promise<{ data: PanelData } | { error: string; reload?: boolean }>

export function MunicipalPanel({ initial, saveAction, showCompanies = false, showCopilot = false, showTeam = false, showImpact = false, showPortal = false, showCasebook = false, showPlans = false, showInterventions = false, showPrevention = false }: { initial: PanelData; showCasebook?: boolean; showPlans?: boolean; showInterventions?: boolean; showPrevention?: boolean; showPortal?: boolean; saveAction?: Save; showCompanies?: boolean; showCopilot?: boolean; showTeam?: boolean; showImpact?: boolean }) {
  const demo = !saveAction
  const [data, setData] = useState(initial)
  const [portalOpen, setPortalOpen] = useState(showPortal)
  const [view, setView] = useState<View>(initial.role === 'director' || showImpact ? 'impact' : showCasebook ? 'casebook' : showPlans ? 'plans' : showInterventions ? 'interventions' : showPrevention ? 'prevention' : showTeam ? 'team' : showCompanies || showCopilot ? 'companies' : 'agenda')
  const months = useMemo(() => {
    if (view !== 'impact') return []
    return data.role === 'director' ? data.impact : impactMonths(data.office, data.today, true)
  }, [data, view])
  const [portfolio, setPortfolio] = useState(initial.role === 'staff' && !initial.team.supervisor ? initial.userId : '')
  const scoped = useMemo(() => {
    if (data.role !== 'staff') return undefined
    if (!portfolio) return data.office
    const people = data.office.people.filter(p => (ownerOf(p, data.team.members) ?? 'unassigned') === portfolio)
    return { ...data.office, people }
  }, [data, portfolio])
  const signals = useMemo(() => scoped && (view === 'agenda' || view === 'prevention')
    ? pendingSignals(scoped, data.today) : [], [scoped, data.today, view])
  const [planOrigin, setPlanOrigin] = useState('')
  const plans = useMemo(() => {
    if (data.role !== 'staff' || !scoped || (view !== 'plans' && view !== 'agenda')) return []
    const codes = new Set(scoped.people.map(p => p.code))
    return adaptivePlans(data.office, data.today).filter(plan => codes.has(plan.person.code))
  }, [data, scoped, view])
  const adjustments = plans.filter(p => p.status === 'review' && p.active).length
  const dueSteps = plans.filter(p => p.status === 'approved' && p.active?.date && p.active.date <= data.today).length
  const [followUp, setFollowUp] = useState(false)
  const engine = useMemo(() => data.role === 'staff' && view === 'interventions'
    ? interventionEngine(data.office, data.today) : null, [data, view])
  const candidates = useMemo(() => scoped && view === 'interventions'
    ? interventionCandidates(scoped, data.today) : [], [scoped, data.today, view])
  const dueResults = useMemo(() => view === 'agenda' && scoped ? scoped.people.reduce((n, p) =>
    n + (p.interventions ?? []).filter(row => !row.result && row.due < data.today).length, 0) : 0, [scoped, data.today, view])
  const groups = useMemo(() => scoped && view === 'prevention'
    ? referenceGroups(scoped, data.today) : null, [scoped, data.today, view])
  const [fromPrevention, setFromPrevention] = useState<PreventionSignal & { source: 'prevention' | 'interventions' }>()
  const [demoReads, setDemoReads] = useState<Record<string, string[]>>({})
  const remember = (key: string, ids: string[]) => setDemoReads(previous => ({
    ...previous, [key]: [...new Set([...(previous[key] ?? []), ...ids])],
  }))
  const [destination, setDestination] = useState(0)
  const [newRevision, setNewRevision] = useState(0)
  const alerts = useMemo(() => scoped ? staffNotifications(scoped, data.today) : [], [scoped, data.today])
  const openCount = scoped?.people.filter(p => dueDate(p)).length ?? 0
  const [agendaFilter, setAgendaFilter] = useState(allAgenda)
  const [origin, setOrigin] = useState<AgendaItem>()
  const [newCode, setNewCode] = useState(showCopilot || showCasebook ? 'OM-101' : '')
  const [bookOrigin, setBookOrigin] = useState('')
  const roster = useMemo(() => view === 'casebook' && scoped
    ? scoped.people.filter(p => p.created <= data.today).sort((a, b) => a.code.localeCompare(b.code, 'es', { numeric: true }))
    : [], [view, scoped, data.today])
  const book = useMemo(() => {
    const selected = newCode ? roster.find(p => p.code === newCode) : roster[0]
    return data.role === 'staff' && selected ? buildCasebook(data.office, selected.code, data.today, data.team) : null
  }, [data, newCode, roster])
  const [vacancyId, setVacancyId] = useState(showCopilot ? 'bodega' : '')
  const vacancy = data.role === 'staff' ? data.office.vacancies?.find(v => v.id === vacancyId) : undefined
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ message: string; error?: boolean; reload?: boolean }>()
  const saving = useRef(false)
  const { today, report } = data
  const inbox = useMunicipalInbox(!demo && data.role === 'staff'
    ? { audience: 'staff', scope: data.officeId, userId: data.userId, revision: data.revision } : null, result => {
    if (result.status !== 'staff' || !result.panel || data.role !== 'staff' || result.panel.revision <= data.revision) return
    // Do not replace a form the advisor may be editing.
    if ((view === 'agenda' || view === 'prevention' || view === 'interventions' || view === 'plans' || view === 'casebook') && !saving.current && !notice?.reload) setData(result.panel)
    else setNewRevision(result.panel.revision)
  })
  // Roll an open agenda over at midnight in Santiago, including after a sleeping tab resumes.
  useEffect(() => {
    if ((view !== 'agenda' && view !== 'impact' && view !== 'prevention' && view !== 'interventions' && view !== 'plans' && view !== 'casebook') || data.role !== 'staff') return
    function updateDay() {
      if (document.hidden) return
      const day = chileDay()
      if (day <= today) return
      setAgendaFilter(allAgenda)
      setData(previous => previous.role === 'staff' && day > previous.today
        ? { ...previous, today: day, report: summarize(previous.office, day) } : previous)
    }
    updateDay()
    const timer = window.setInterval(updateDay, 60000)
    document.addEventListener('visibilitychange', updateDay)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', updateDay)
    }
  }, [view, data.role, today])

  const stats = [
    { label: 'Personas', number: report.people, detail: report.open + ' con seguimiento abierto', icon: Users },
    { label: 'Para revisar', number: report.overdue + report.due, detail: report.overdue + (report.overdue === 1 ? ' vencido' : ' vencidos') + ' · ' + report.due + ' para hoy', icon: CalendarDays },
    { label: 'Con entrevista', number: report.interviews, detail: report.hired + ' con contratación confirmada', icon: Briefcase },
    { label: 'Talleres abiertos', number: report.scheduled, detail: report.finished + (report.finished === 1 ? ' finalizado' : ' finalizados'), icon: GraduationCap },
  ]

  function navigate(next: View, code = '', id = '', item?: AgendaItem) {
    if (next === 'people' && code && !scoped?.people.some(p => p.code === code)) setPortfolio('')
    setPlanOrigin('')
    setBookOrigin('')
    setFollowUp(false)
    setFromPrevention(undefined)
    setOrigin(item)
    setNewCode(code)
    setVacancyId(id)
    setView(next)
    setNotice(undefined)
    document.getElementById('municipal-views')?.scrollIntoView({ block: 'start' })
  }

  function resumeCase(target: CaseTarget) {
    if (!book) return
    navigate(target, book.code)
    setBookOrigin(book.code)
    if (target === 'interventions') setFollowUp(true)
    if (target === 'people') requestAnimationFrame(() => document.getElementById('detalle-ficha')?.scrollIntoView())
  }

  function openSignal(signal: PreventionSignal) {
    setDestination(previous => previous + 1)
    if (signal.destination === 'workshop') navigate('workshops')
    else if (signal.destination === 'vacancy') navigate('companies', signal.code, signal.vacancyId)
    else navigate('people', signal.code)
    setFromPrevention({ ...signal, source: view === 'interventions' ? 'interventions' : 'prevention' })
    if (signal.destination !== 'workshop') {
      const target = signal.destination === 'portal' ? 'portal-avisos' :
        signal.destination === 'vacancy' ? 'vacancy-person' : 'detalle-ficha'
      requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ block: 'start' }))
    }
  }

  function openAction(item: AgendaItem) {
    if (item.kind === 'workshop') navigate('workshops', '', '', item)
    else if (item.vacancyId) navigate('companies', item.code, item.vacancyId, item)
    else navigate('people', item.code, '', item)
    if (item.kind === 'portal') {
      requestAnimationFrame(() => document.getElementById('portal-avisos')?.scrollIntoView())
    } else if (item.kind === 'retention') {
      requestAnimationFrame(() => document.getElementById('permanencia')?.scrollIntoView())
    } else if (item.code && window.innerWidth < 1024) {
      requestAnimationFrame(() => document.getElementById(item.vacancyId ? 'vacancy-person' : 'detalle-ficha')?.scrollIntoView())
    }
  }

  async function commit(change: Change) {
    if (data.role !== 'staff' || saving.current || notice?.reload) return false
    saving.current = true
    setBusy(true)
    setNotice(undefined)
    try {
      if (saveAction) {
        const { userId, officeId, revision } = data
        const result = await saveAction({ userId, officeId, revision }, change)
        if ('error' in result) {
          setNotice({ message: result.error, error: true, reload: result.reload })
          return false
        }
        setData(result.data)
      } else {
        const office = applyChange(data.office, change, today, data.team)
        if (typeof office === 'string') {
          setNotice({ message: office, error: true })
          return false
        }
        setData({ ...data, office, report: summarize(office, today) })
      }
      if (change.type === 'assign' && view === 'people' && portfolio) {
        setPortfolio(change.transfers[0].ownerId ?? 'unassigned')
      }
      if (change.type === 'person') {
        if (portfolio) setPortfolio(data.userId)
        setNewCode(change.code.trim().toUpperCase())
        setView('people')
        window.scrollTo(0, 0)
      }
      if (change.type === 'prevention' || change.type === 'intervene' || change.type === 'interventionResult') return true
      const message = change.type === 'planReview' ? change.code + (change.decision === 'approve' ? ' · Acción aprobada' : ' · Propuesta descartada') :
        change.type === 'planStep' ? change.code + (change.decision === 'done' ? ' · Se abrió el seguimiento a siete días' : ' · Aprobación cancelada') :
        change.type === 'goals' ? 'Metas mensuales guardadas' :
        change.type === 'reviewPortal' ? 'Aviso marcado como revisado' :
        change.type === 'retention' ? 'Control de ' + change.checkpoint + ' días registrado' :
        change.type === 'person' ? 'Ficha registrada · ' + change.code.toUpperCase() :
        change.type === 'assign' ? (change.transfers.length === 1 ? 'Responsable actualizado' : change.transfers.length + ' asignaciones actualizadas') : 'Cambios guardados'
      setNotice({ message: demo ? message + ' en la demostración' : message })
      return true
    } catch {
      setNotice({ message: 'No se pudo confirmar el cambio. Recarga para consultar la última versión.', error: true, reload: true })
      return false
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  const sample = demo && data.role === 'staff' ? data.office.people.find(p => p.code === 'OM-101') : undefined
  if (portalOpen && sample && data.role === 'staff') {
    const portal = buildPortal(data.office, sample.code, {
      role: 'Auxiliar de bodega', skills: ['Control de stock'], excluded: [],
    }, today)
    const advisor = data.team.members.find(m => m.id === sample.ownerId)?.name ?? 'Equipo municipal'
    function addDemoUpdate(update: PortalUpdate) {
      setData(previous => {
        if (previous.role !== 'staff') return previous
        const people = previous.office.people.map(person => {
          if (person.code !== sample?.code) return person
          const updates = person.portalUpdates ?? []
          if (updates.some(u => u.kind === update.kind && u.target === update.target)) return person
          return { ...person, portalUpdates: [...updates, update] }
        })
        return { ...previous, office: { ...previous.office, people } }
      })
    }
    if (portal) return <MunicipalPortalShell data={portal} officeName={data.name} advisor={advisor} today={today}
      demoRead={demoReads.portal ?? []} onDemoRead={ids => remember('portal', ids)}
      onDemoUpdate={addDemoUpdate} onBack={() => {
        setPortalOpen(false)
        navigate('people', sample.code)
        requestAnimationFrame(() => document.getElementById('portal-avisos')?.scrollIntoView())
      }} />
  }

  return (
    <main className="min-h-screen bg-[#080e20] text-white print:min-h-0 print:bg-white">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-9 print:p-0">
        <header className="print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <Link href="/para-municipalidades" className="inline-flex min-h-11 items-center gap-2 font-semibold text-teal-300">
              <ArrowLeft size={16} aria-hidden /> Despega Tu Carrera
            </Link>
            {sample && <button type="button" disabled={busy}
              className="min-h-11 rounded-xl border border-teal-300/60 px-4 font-semibold text-teal-200 hover:bg-teal-300/10"
              onClick={() => { setPortalOpen(true); window.scrollTo(0, 0) }}>
              {showPortal ? 'Volver al portal' : 'Ver portal del beneficiario'} · {sample.code}
            </button>}
            {demo ? <Link href="/municipal" className="inline-flex min-h-11 items-center underline underline-offset-4">Ingreso de funcionarios</Link>
              : <button className="min-h-11 underline" disabled={busy} onClick={() => window.location.reload()}>Actualizar panel</button>}
          </div>
          <div className="mb-6 mt-5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="mb-2 text-sm font-semibold text-teal-300">{data.name} · {displayDay(today)}</p>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Panel municipal</h1>
            </div>
            {demo && <p className="max-w-sm text-sm leading-6 text-slate-300">Demostración con datos ficticios. Los cambios se reinician al recargar. Usa solo ejemplos.</p>}
          </div>
          {data.role === 'staff' && <fieldset disabled={busy || notice?.reload} className="min-w-0">
            {newRevision > data.revision && <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-950">
              Hay cambios en tu oficina. Al actualizar perderás los datos sin guardar.
              <button type="button" className="min-h-11 font-semibold underline" onClick={() => window.location.reload()}>Actualizar notificaciones y panel</button>
            </div>}
            <MunicipalNotifications audience="staff" scope={data.officeId} demo={demo} key={data.userId} items={alerts} today={today}
              read={demo ? demoReads[data.userId] ?? [] : inbox.read}
              markRead={demo ? ids => remember(data.userId, ids) : inbox.markRead} error={inbox.error}
              onOpen={alert => {
                if (!alert.item) return
                setDestination(previous => previous + 1)
                openAction(alert.item)
                if (alert.item.kind !== 'portal' && alert.item.kind !== 'retention' && alert.item.kind !== 'workshop') {
                  requestAnimationFrame(() => document.getElementById(alert.item?.code
                    ? alert.item.vacancyId ? 'vacancy-person' : 'detalle-ficha' : 'municipal-views')?.scrollIntoView())
                }
              }} />
          </fieldset>}
          {data.role === 'staff' && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <p>Indicadores de la oficina</p>
            {demo ? <label className="flex max-w-full flex-wrap items-center gap-2">Simular perfil
              <select value={data.userId} disabled={busy} className="min-h-11 max-w-full rounded-xl border border-white/25 bg-[#131d35] px-3"
                onChange={event => {
                  const userId = event.target.value
                  const supervisor = userId === 'example'
                  setData({ ...data, userId, team: { ...data.team, userId, supervisor } })
                  setPortfolio(supervisor ? '' : userId)
                  setAgendaFilter(allAgenda)
                  navigate('team')
                }}>
                {data.team.members.map(member => <option key={member.id} value={member.id}>
                  {member.name} · {member.id === 'example' ? 'Jefatura' : 'Atención'}
                </option>)}
              </select>
            </label> : <span>{data.team.members.find(m => m.id === data.userId)?.name} · {data.team.supervisor ? 'Jefatura' : 'Atención'}</span>}
          </div>}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {stats.map(({ label, number, detail, icon: Icon }) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-[#131d35] p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2 text-sm font-medium text-slate-200">
                  {label}<Icon aria-hidden className="hidden text-teal-300 sm:block" size={18} />
                </div>
                <div className="mb-1 mt-3 text-3xl font-bold tabular-nums">{number}</div>
                <p className="text-xs leading-5 text-slate-300">{detail}</p>
              </div>
            ))}
          </div>
          <nav id="municipal-views" aria-label="Secciones del panel" className="my-6 flex scroll-mt-3 flex-wrap gap-x-5 border-b border-white/15">
            {(Object.keys(views) as (keyof typeof views)[]).filter(key =>
              data.role === 'staff' || key === 'impact' || key === 'report').map(key => (
              <button key={key} disabled={busy || notice?.reload} aria-pressed={view === key}
                onClick={() => navigate(key)} className="min-h-12 border-b-2 border-transparent text-sm font-semibold text-slate-300 aria-pressed:border-teal-300 aria-pressed:text-teal-300">
                {views[key]}
              </button>
            ))}
          </nav>
        </header>
        {notice && <div role={notice.error ? 'alert' : 'status'}
          className={'sticky top-2 z-10 my-4 flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-slate-950 shadow-md print:hidden ' + (notice.error ? 'bg-amber-100' : 'bg-teal-100')}>
          {notice.message}
          {notice.reload ? <button onClick={() => window.location.reload()} className="underline">Recargar panel</button>
            : <button aria-label="Cerrar aviso" className="px-2 text-lg" onClick={() => setNotice(undefined)}>×</button>}
        </div>}
        {view === 'impact' && <fieldset className="min-w-0" disabled={busy || notice?.reload} aria-busy={busy}>
          {data.role === 'staff' && <button className="mb-3 min-h-11 text-sm font-semibold text-teal-300 underline underline-offset-4 print:hidden"
            onClick={() => {
              setPortfolio('')
              setAgendaFilter({ ...allAgenda, kind: 'retention' })
              navigate('agenda')
            }}>Ver controles de permanencia en la agenda de la oficina</button>}
          <MunicipalImpact months={months} today={today} commit={data.role === 'staff' && data.team.supervisor ? commit : undefined} />
        </fieldset>}
        {view === 'report' && <div className="mt-6 space-y-5 print:mt-0">
          <TeamOverview loads={data.role === 'director' ? data.loads : teamLoads(data.office, data.team.members, today)} />
          <MunicipalReport report={report} name={data.name} today={today} demo={demo} />
        </div>}
        {data.role === 'staff' && view !== 'report' && view !== 'impact' && (
          <fieldset disabled={busy || notice?.reload} aria-busy={busy} className="min-w-0">
            {bookOrigin && <button type="button" onClick={() => navigate('casebook', bookOrigin)} className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-300 print:hidden">
              <ArrowLeft size={16} aria-hidden /> Volver al expediente de {bookOrigin}
            </button>}
            {planOrigin && <button type="button" onClick={() => navigate('plans', planOrigin)} className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-300 print:hidden">
              <ArrowLeft size={16} aria-hidden /> Volver al plan de {planOrigin}
            </button>}
            {fromPrevention && <button onClick={() => navigate(fromPrevention.source)} className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-300 print:hidden">
              <ArrowLeft size={16} aria-hidden /> Volver a {fromPrevention.source === 'interventions' ? 'intervenciones' : 'prevención'}
            </button>}
            {origin && <button onClick={() => navigate('agenda')} className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-300 print:hidden">
              <ArrowLeft size={16} aria-hidden /> Volver a mi jornada
            </button>}
            {view === 'team' && <div className="print:hidden"><MunicipalTeam key={data.userId} office={data.office} today={today}
              team={data.team} commit={commit} openPerson={code => navigate('people', code)} /></div>}
            {(view === 'people' || view === 'agenda' || view === 'prevention' || view === 'interventions' || view === 'plans' || view === 'casebook') && <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm print:hidden">
              <label className="flex max-w-full flex-wrap items-center gap-2 font-semibold">Cartera
                <select className="min-h-11 max-w-full rounded-xl border border-white/25 bg-[#131d35] px-3" value={portfolio}
                  onChange={event => { setPortfolio(event.target.value); setNewCode(''); setPlanOrigin(''); setBookOrigin(''); setAgendaFilter(allAgenda) }}>
                  <option value="">Toda la oficina</option>
                  <option value={data.userId}>Mi cartera</option>
                  <option value="unassigned">Sin responsable</option>
                  {data.team.members.filter(m => m.id !== data.userId).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </label>
              {view === 'casebook' && roster.length > 0 && <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2 font-semibold">
                Beneficiario
                <select className="min-h-11 min-w-0 max-w-full rounded-xl border border-white/25 bg-[#131d35] px-3 sm:max-w-sm"
                  value={book?.code ?? ''} onChange={event => setNewCode(event.target.value)}>
                  {!book && <option value="" disabled>Selecciona una ficha</option>}
                  {roster.map(p => <option key={p.code} value={p.code}>{p.code} · {p.role || 'Cargo por definir'}{!dueDate(p) ? ' · Cerrada' : ''}</option>)}
                </select>
              </label>}
              <p className="text-slate-300">{openCount} {openCount === 1 ? 'ficha abierta' : 'fichas abiertas'}{view === 'agenda' && ' · Vacantes y talleres compartidos'}</p>
            </div>}
            {view === 'casebook' && <div className="print:hidden">
              {book ? <MunicipalCasebook key={book.code} book={book} today={today} open={resumeCase} demo={demo}
                demoAI={demo && showCasebook && initial.role === 'staff' && initial.office === data.office && initial.today === today}
                aiScope={demo ? undefined : { userId: data.userId, officeId: data.officeId, revision: data.revision }} />
                : <p role="status" className="rounded-2xl bg-white/10 p-6">{roster.length ? 'La ficha seleccionada ya no está en esta cartera. Selecciona otra.' : 'Esta cartera aún no tiene expedientes.'}</p>}
            </div>}
            {view === 'plans' && <div className="print:hidden">
              <MunicipalAdaptive key={portfolio} plans={plans} initialCode={newCode} team={data.team} today={today}
                demo={demo} commit={commit}
                open={code => {
                  navigate('people', code)
                  setPlanOrigin(code)
                  requestAnimationFrame(() => document.getElementById('detalle-ficha')?.scrollIntoView())
                }}
                followUp={code => { navigate('interventions', code); setFollowUp(true); setPlanOrigin(code) }} />
            </div>}
            {view === 'agenda' && (adjustments > 0 || dueSteps > 0) && <button type="button" onClick={() => navigate('plans')}
              className="mb-4 flex min-h-12 w-full flex-wrap justify-between gap-2 rounded-xl border border-sky-300/30 bg-sky-300/10 px-4 py-3 text-left text-sm font-semibold text-sky-100 print:hidden">
              <span>Planes adaptativos · {adjustments} {adjustments === 1 ? 'ajuste por revisar' : 'ajustes por revisar'} · {dueSteps} {dueSteps === 1 ? 'paso para hoy o vencido' : 'pasos para hoy o vencidos'}</span>
              <span className="underline underline-offset-4">Revisar planes</span>
            </button>}
            {view === 'interventions' && engine && <div className="print:hidden">
              <MunicipalInterventions key={portfolio} office={scoped!} team={data.team} today={today} signals={candidates}
                engine={engine} followUp={followUp} initialCode={planOrigin || bookOrigin} open={openSignal} commit={commit} demo={demo}
                analytics={<MunicipalInterventionReport engine={engine} demo={demo} />} />
            </div>}
            {dueResults > 0 && <button type="button" onClick={() => { navigate('interventions'); setFollowUp(true) }}
              className="mb-4 flex min-h-12 w-full flex-wrap justify-between gap-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-3 text-left text-sm font-semibold text-amber-100 print:hidden">
              <span>Intervenciones · {dueResults} {dueResults === 1 ? 'resultado pendiente' : 'resultados pendientes'} tras 7 días</span>
              <span className="underline underline-offset-4">Revisar resultados</span>
            </button>}
            {view === 'prevention' && groups && <div className="print:hidden">
              <button type="button" onClick={() => navigate('interventions')} className="mb-3 min-h-11 text-sm font-semibold text-teal-300 underline underline-offset-4">Comparar acciones y registrar intervenciones</button>
              <MunicipalPrevention key={portfolio} office={scoped!} team={data.team} today={today}
                signals={signals} open={openSignal} commit={commit}
                metrics={<ReferenceCoverage groups={groups} demo={demo} />}
                estimate={signal => <ReferenceEstimate value={groups.estimate(signal)} demo={demo} />} />
            </div>}
            {view === 'agenda' && signals.length > 0 && <button type="button" onClick={() => navigate('prevention')}
              className="mb-5 flex min-h-12 w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-300/30 bg-teal-300/10 px-4 py-3 text-left text-sm font-semibold text-teal-100 print:hidden">
              <span>Seguimiento preventivo · {signals.length} {signals.length === 1 ? 'señal' : 'señales'} · {signals.filter(s => s.priority === 'today').length} para hoy</span>
              <span className="underline underline-offset-4">Revisar señales</span>
            </button>}
            {view === 'agenda' && <div className="print:hidden"><MunicipalAgenda office={scoped!} today={today}
              filter={agendaFilter} setFilter={setAgendaFilter} open={openAction} /></div>}
            {view === 'people' && <div className="print:hidden"><MunicipalPeople key={destination} demo={demo} team={data.team} office={scoped!} today={today} initialCode={newCode}
              commit={commit} openCasebook={code => navigate('casebook', code)} openPlan={code => navigate('plans', code)} add={() => navigate('add')} openVacancy={(id, code) => navigate('companies', code, id)} /></div>}
            {view === 'companies' && <div className="print:hidden">
              {vacancy ? <MunicipalVacancy initialSkill={origin?.skill} demo={demo} key={vacancy.id + '-' + destination} vacancy={vacancy} office={data.office} today={today}
                initialCode={newCode} commit={commit} goBack={() => navigate('companies')} openPerson={code => navigate('people', code)} />
                : <MunicipalCompanies demo={demo} office={data.office} today={today} commit={commit} openVacancy={id => navigate('companies', '', id)} />}
            </div>}
            {view === 'workshops' && <div className="print:hidden"><MunicipalWorkshops key={destination} initialId={fromPrevention?.workshopId ?? origin?.workshopId} office={data.office} today={today} commit={commit} /></div>}
            {view === 'add' && <MunicipalPlan busy={busy} officeDay={today} register={(code, plan) => void commit({ type: 'person', code, plan })} />}
          </fieldset>
        )}
      </div>
    </main>
  )
}
