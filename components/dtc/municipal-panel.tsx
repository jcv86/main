'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CalendarDays, Users, Briefcase, GraduationCap } from 'lucide-react'
import { applyChange, chileDay, displayDay, summarize, type Change, type PanelData } from '@/lib/dtc/municipal-office'
import type { AgendaItem } from '@/lib/dtc/municipal-agenda'
import { MunicipalAgenda, allAgenda } from './municipal-agenda'
import { MunicipalPlan } from './municipal-plan'
import { MunicipalPeople } from './municipal-people'
import { MunicipalWorkshops } from './municipal-workshops'
import { MunicipalReport } from './municipal-report'
import { MunicipalCompanies } from './municipal-companies'
import { MunicipalVacancy } from './municipal-vacancy'

const views = { agenda: 'Mi jornada', people: 'Beneficiarios', companies: 'Empresas y vacantes', workshops: 'Talleres', report: 'Informe para dirección' }
type View = keyof typeof views | 'add'
type Save = (
  version: { officeId: string; userId: string; revision: number }, change: Change
) => Promise<{ data: PanelData } | { error: string; reload?: boolean }>

export function MunicipalPanel({ initial, saveAction, showCompanies = false, showCopilot = false }: { initial: PanelData; saveAction?: Save; showCompanies?: boolean; showCopilot?: boolean }) {
  const demo = !saveAction
  const [data, setData] = useState(initial)
  const [view, setView] = useState<View>(initial.role === 'director' ? 'report' : showCompanies || showCopilot ? 'companies' : 'agenda')
  const [agendaFilter, setAgendaFilter] = useState(allAgenda)
  const [origin, setOrigin] = useState<AgendaItem>()
  const [newCode, setNewCode] = useState(showCopilot ? 'OM-101' : '')
  const [vacancyId, setVacancyId] = useState(showCopilot ? 'bodega' : '')
  const vacancy = data.role === 'staff' ? data.office.vacancies?.find(v => v.id === vacancyId) : undefined
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ message: string; error?: boolean; reload?: boolean }>()
  const saving = useRef(false)
  const { today, report } = data
  // Roll an open agenda over at midnight in Santiago, including after a sleeping tab resumes.
  useEffect(() => {
    if (view !== 'agenda' || data.role !== 'staff') return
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
    setOrigin(item)
    setNewCode(code)
    setVacancyId(id)
    setView(next)
    setNotice(undefined)
    document.getElementById('municipal-views')?.scrollIntoView({ block: 'start' })
  }

  function openAction(item: AgendaItem) {
    if (item.kind === 'workshop') navigate('workshops', '', '', item)
    else if (item.vacancyId) navigate('companies', item.code, item.vacancyId, item)
    else navigate('people', item.code, '', item)
    if (item.code && window.innerWidth < 1024) {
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
        const office = applyChange(data.office, change, today)
        if (typeof office === 'string') {
          setNotice({ message: office, error: true })
          return false
        }
        setData({ ...data, office, report: summarize(office, today) })
      }
      if (change.type === 'person') {
        setNewCode(change.code.trim().toUpperCase())
        setView('people')
        window.scrollTo(0, 0)
      }
      const message = change.type === 'person' ? 'Ficha registrada · ' + change.code.toUpperCase() : 'Cambios guardados'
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

  return (
    <main className="min-h-screen bg-[#080e20] text-white print:min-h-0 print:bg-white">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-9 print:p-0">
        <header className="print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <Link href="/para-municipalidades" className="inline-flex min-h-11 items-center gap-2 font-semibold text-teal-300">
              <ArrowLeft size={16} aria-hidden /> Despega Tu Carrera
            </Link>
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
          {data.role === 'staff' && <nav id="municipal-views" aria-label="Secciones del panel" className="my-6 flex scroll-mt-3 flex-wrap gap-x-5 border-b border-white/15">
            {(Object.keys(views) as (keyof typeof views)[]).map(key => (
              <button key={key} disabled={busy || notice?.reload} aria-pressed={view === key}
                onClick={() => navigate(key)} className="min-h-12 border-b-2 border-transparent text-sm font-semibold text-slate-300 aria-pressed:border-teal-300 aria-pressed:text-teal-300">
                {views[key]}
              </button>
            ))}
          </nav>}
        </header>
        {notice && <div role={notice.error ? 'alert' : 'status'}
          className={'sticky top-2 z-10 my-4 flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-slate-950 shadow-md print:hidden ' + (notice.error ? 'bg-amber-100' : 'bg-teal-100')}>
          {notice.message}
          {notice.reload ? <button onClick={() => window.location.reload()} className="underline">Recargar panel</button>
            : <button aria-label="Cerrar aviso" className="px-2 text-lg" onClick={() => setNotice(undefined)}>×</button>}
        </div>}
        {view === 'report' && <div className="mt-6 print:mt-0"><MunicipalReport report={report} name={data.name} today={today} demo={demo} /></div>}
        {data.role === 'staff' && view !== 'report' && (
          <fieldset disabled={busy || notice?.reload} aria-busy={busy} className="min-w-0">
            {origin && <button onClick={() => navigate('agenda')} className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-300 print:hidden">
              <ArrowLeft size={16} aria-hidden /> Volver a mi jornada
            </button>}
            {view === 'agenda' && <div className="print:hidden"><MunicipalAgenda office={data.office} today={today}
              filter={agendaFilter} setFilter={setAgendaFilter} open={openAction} /></div>}
            {view === 'people' && <div className="print:hidden"><MunicipalPeople office={data.office} today={today} initialCode={newCode}
              commit={commit} add={() => navigate('add')} openVacancy={(id, code) => navigate('companies', code, id)} /></div>}
            {view === 'companies' && <div className="print:hidden">
              {vacancy ? <MunicipalVacancy initialSkill={origin?.skill} demo={demo} key={vacancy.id} vacancy={vacancy} office={data.office} today={today}
                initialCode={newCode} commit={commit} goBack={() => navigate('companies')} openPerson={code => navigate('people', code)} />
                : <MunicipalCompanies demo={demo} office={data.office} today={today} commit={commit} openVacancy={id => navigate('companies', '', id)} />}
            </div>}
            {view === 'workshops' && <div className="print:hidden"><MunicipalWorkshops initialId={origin?.workshopId} office={data.office} today={today} commit={commit} /></div>}
            {view === 'add' && <MunicipalPlan busy={busy} officeDay={today} register={(code, plan) => void commit({ type: 'person', code, plan })} />}
          </fieldset>
        )}
      </div>
    </main>
  )
}
