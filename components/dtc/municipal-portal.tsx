import Link from 'next/link'
import { useRef, useState } from 'react'
import { ArrowRight, Briefcase, CalendarDays, CheckCircle2, GraduationCap, MessageSquare, Target } from 'lucide-react'
import { displayDay } from '@/lib/dtc/municipal-office'
import type { PortalData, PortalIntent } from '@/lib/dtc/municipal-portal'

type Props = {
  data: PortalData
  officeName: string
  advisor: string
  today: string
  submit: (intent: PortalIntent) => Promise<boolean>
  demo: boolean
}

const actions = {
  vacancy: { button: 'Me interesa la vacante', sent: 'Interés registrado', explanation: 'La oficina recibirá tu interés en esta vacante. La empresa no recibirá tus datos ni se enviará una postulación.' },
  workshop: { button: 'Me interesa el taller', sent: 'Interés registrado', explanation: 'La oficina recibirá tu interés en este taller. El equipo debe confirmar la inscripción y el cupo.' },
  completed: { button: 'Ya terminé la tarea', sent: 'Avance informado', explanation: 'La oficina recibirá tu aviso de que terminaste. Conserva la evidencia para revisarla con tu orientador.' },
  help: { button: 'Necesito apoyo', sent: 'Apoyo solicitado', explanation: 'La oficina recibirá una solicitud de ayuda con esta tarea. La fecha de seguimiento se mantiene.' },
}
const panel = 'min-w-0 scroll-mt-6 rounded-2xl bg-white p-5 text-slate-950 sm:p-6'
const title = 'flex items-center gap-2 text-xl font-bold tracking-tight'
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-800 px-4 py-2 text-sm font-bold text-white hover:bg-teal-900 disabled:opacity-60'
const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-teal-700 bg-white px-4 py-2 text-sm font-bold text-teal-900 hover:bg-teal-50 disabled:opacity-60'

function Skills({ items }: { items: string[] }) {
  return items.length ? (
    <ul className="mt-2 flex flex-wrap gap-1.5">
      {items.map(item => <li key={item} className="min-w-0 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-medium leading-5 text-slate-100">{item}</li>)}
    </ul>
  ) : <p className="mt-1 text-sm text-slate-300">Sin competencias declaradas.</p>
}

function when(day: string, today: string) {
  return day === today ? 'Hoy · ' + displayDay(day) : displayDay(day)
}

export function MunicipalPortal({ data, officeName, advisor, today, submit, demo }: Props) {
  const { profile, task, next, vacancies, workshops, referrals, updates } = data
  const [confirm, setConfirm] = useState<PortalIntent>()
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState<PortalIntent[]>([])
  const saving = useRef(false)
  const goals = [...new Set([profile.role, ...(profile.roles ?? [])].filter(Boolean))]
  const pending = updates.filter(update => !update.reviewed).length
  const enrolled = workshops.filter(workshop => workshop.enrolled)
  const suggested = workshops.filter(workshop => !workshop.enrolled)

  function alreadySent(kind: PortalIntent['kind'], target: string) {
    return updates.some(update => update.kind === kind && update.target === target) ||
      sent.some(intent => intent.kind === kind && intent.target === target)
  }

  async function send(intent: PortalIntent) {
    if (saving.current || alreadySent(intent.kind, intent.target)) return
    saving.current = true
    setBusy(true)
    try {
      if (await submit(intent)) {
        setSent(previous => [...previous, intent])
        setConfirm(undefined)
      }
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  function action(kind: PortalIntent['kind'], target: string, label: string) {
    const copy = actions[kind]
    const previous = updates.find(update => update.kind === kind && update.target === target)
    if (kind === 'help' && !previous && updates.some(update => update.kind === 'help' && (!update.reviewed || update.day === today))) {
      return <a className="inline-flex min-h-11 items-center font-bold text-teal-800 underline" href="#mis-avisos">Ver mi solicitud de apoyo</a>
    }
    if (alreadySent(kind, target)) {
      return (
        <p role="status" className="inline-flex items-start gap-2 py-2 text-sm font-semibold text-teal-800">
          <CheckCircle2 aria-hidden size={18} className="mt-0.5 shrink-0" />
          {copy.sent} · {previous?.reviewed ? 'Revisado por la oficina' : 'Pendiente de revisión'}
        </p>
      )
    }
    if (confirm?.kind === kind && confirm.target === target) {
      return (
        <div role="group" aria-label={copy.button + ' · ' + label} className="w-full rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm leading-6 text-teal-950">
          <p className="font-bold">{copy.button} · {label}</p>
          <p className="mt-1">{demo ? 'Esta es una simulación. Nadie recibirá el aviso.' : copy.explanation}</p>
          {demo && <p>En el portal real, solo el equipo municipal recibe el aviso. Las postulaciones e inscripciones requieren otro paso.</p>}
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" disabled={busy} className={primary} onClick={() => void send({ kind, target })}>
              {busy ? 'Guardando…' : demo ? 'Confirmar simulación' : 'Confirmar envío'}
            </button>
            <button type="button" disabled={busy} className="min-h-11 px-2 font-bold underline underline-offset-4" onClick={() => setConfirm(undefined)}>Cancelar</button>
          </div>
        </div>
      )
    }
    return (
      <button type="button" disabled={busy} className={kind === 'completed' ? primary : secondary}
        onClick={() => setConfirm({ kind, target })}>
        {copy.button}<span className="sr-only"> · {label}</span><ArrowRight aria-hidden size={16} />
      </button>
    )
  }

  return (
    <div className="space-y-5 text-sm leading-6 text-white [overflow-wrap:anywhere]">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1 font-semibold text-teal-300">{officeName}</p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Mi ruta laboral</h1>
        </div>
        <p className="text-slate-300">{advisor ? 'Te acompaña ' + advisor : 'Te acompaña el equipo municipal'}</p>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section tabIndex={-1} id="mi-compromiso" className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold text-teal-800">{task?.origin === 'agreement' ? 'Mi compromiso con la oficina' :
              task?.origin === 'plan' ? 'Próximo paso sugerido' : 'Mi próximo paso'}</h2>
            {next && <p className={'inline-flex items-center gap-2 rounded-lg px-3 py-1.5 font-semibold ' +
              (next < today ? 'bg-amber-50 text-amber-900' : 'bg-teal-50 text-teal-900')}>
              <CalendarDays size={16} aria-hidden />{next < today ? 'Seguimiento pendiente' : 'Seguimiento'} · <time dateTime={next}>{when(next, today)}</time>
            </p>}
          </div>
          {task ? (
            <>
              <h3 className="mt-4 text-2xl font-bold leading-tight tracking-tight">{task.title}</h3>
              <p className="mt-3 text-base leading-7 text-slate-800">{task.practice}</p>
              <dl className="my-5 space-y-3 rounded-xl bg-slate-50 p-4">
                <div><dt className="font-bold">Qué mostrar en el seguimiento</dt><dd className="text-slate-700">{task.proof}</dd></div>
                {task.training && <div><dt className="font-bold">Qué puedes reforzar</dt><dd className="text-slate-700">{task.training}</dd></div>}
              </dl>
              <p className="mb-3 text-slate-600">{demo ? 'Prueba cómo informar tu avance. Los avisos se simulan.' : 'Cuenta tu avance al equipo municipal. Solo la oficina recibe el aviso.'}</p>
              <div className="flex flex-wrap items-center gap-3">
                {action('completed', task.target, task.title)}
                {!alreadySent('completed', task.target) && action('help', task.target, task.title)}
              </div>
            </>
          ) : (
            <>
              <h3 className="mt-4 text-2xl font-bold leading-tight">{next ? 'Prepara tu próximo seguimiento' : 'Revisa tu ruta con la oficina'}</h3>
              <p className="mt-3 text-base leading-7 text-slate-700">
                {next ? 'Elige una experiencia que muestre tus habilidades y anota qué apoyo necesitas para avanzar hacia tu objetivo.' :
                  'No hay un seguimiento programado. Si necesitas orientación, contacta al equipo municipal para acordar el próximo paso.'}
              </p>
              {enrolled.length > 0 && <a className="mt-3 inline-flex min-h-11 items-center gap-2 font-bold text-teal-800 underline underline-offset-4" href="#mis-talleres">
                Ver mis talleres <ArrowRight aria-hidden size={16} />
              </a>}
            </>
          )}
        </section>
        <section className="min-w-0 rounded-2xl border border-white/15 bg-[#131d35] p-5 sm:p-6">
          <h2 className={title}><Target size={20} className="text-teal-300" aria-hidden />Mis objetivos</h2>
          <div className="mt-5">
            <h3 className="font-semibold text-teal-300">Ficha municipal</h3>
            <p className="mt-1 text-lg font-bold">{data.role || 'Cargo por definir'}</p>
            <Skills items={data.skills} />
          </div>
          <div className="mt-5 border-t border-white/15 pt-4">
            <h3 className="font-semibold text-teal-300">Perfil de Despega Tu Carrera</h3>
            <p className="mt-1 text-lg font-bold">{goals.join(' · ') || 'Cargo por definir'}</p>
            <Skills items={profile.skills} />
            {profile.excluded.length > 0 && <p className="mt-3 text-slate-300">Prefiero evitar cargos o sectores que incluyan «{profile.excluded.join('», «')}».</p>}
            {!demo && <div className="mt-3 flex flex-wrap gap-x-4 font-semibold text-teal-200 underline-offset-4">
              <Link className="inline-flex min-h-11 items-center underline" href="/despega/objetivo-laboral">Editar objetivo</Link>
              <Link className="inline-flex min-h-11 items-center underline" href="/despega/a3/cv-builder-studio">Editar competencias del CV</Link>
              <Link className="inline-flex min-h-11 items-center underline" href="/despega/profile">Ver mi perfil</Link>
            </div>}
          </div>
        </section>
      </div>

      <nav aria-label="Secciones de mi ruta" className="flex flex-wrap gap-x-5 border-b border-white/15 font-semibold text-teal-200">
        <a className="inline-flex min-h-11 items-center" href="#mis-vacantes">Vacantes · {vacancies.length}</a>
        <a className="inline-flex min-h-11 items-center" href="#mis-talleres">Talleres · {workshops.length}</a>
        <a className="inline-flex min-h-11 items-center" href="#mis-derivaciones">Derivaciones · {referrals.length}</a>
        <a className="inline-flex min-h-11 items-center" href="#mis-avisos">Mis avisos · {updates.length}</a>
      </nav>
      <p className="max-w-3xl text-slate-300">Al indicar tu interés, solo avisas a la oficina municipal. Para postular a una vacante o inscribirte en un taller, el equipo debe revisar contigo los siguientes pasos.</p>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <section id="mis-vacantes" className={panel}>
            <h2 className={title}><Briefcase size={20} className="text-teal-800" aria-hidden />Vacantes sugeridas</h2>
            {!vacancies.length && <p className="mt-3 text-slate-600">Por ahora no hay vacantes sugeridas. Revisa con la oficina qué cargos y competencias incluir en tu ficha.</p>}
            <ul className="mt-2 divide-y divide-slate-200">
              {vacancies.map(job => (
                <li key={job.id} tabIndex={-1} id={'vacante-' + job.id} className="scroll-mt-6 py-5 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-lg font-bold">{job.title}</h3>
                      <p className="text-slate-600">{[job.company, job.location].filter(Boolean).join(' · ')}</p>
                    </div>
                    <span className={'rounded-lg px-2.5 py-1 text-xs font-bold ' + (job.deadline === today ? 'bg-amber-50 text-amber-900' : 'bg-slate-100 text-slate-700')}>
                      Cierre · <time dateTime={job.deadline}>{when(job.deadline, today)}</time>
                    </span>
                  </div>
                  <div className="my-4 space-y-2">
                    {job.goal && <p className="flex items-start gap-2 font-semibold text-teal-800"><CheckCircle2 aria-hidden size={16} className="mt-1 shrink-0" />El cargo coincide con tu objetivo.</p>}
                    {job.shared.length > 0 && <p><strong>Competencias en común</strong> · {job.shared.join(', ')}</p>}
                    {job.pending.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-950"><strong>Por confirmar</strong> · {job.pending.join(', ')}. Si ya tienes experiencia, prepara un ejemplo para la oficina.</p>}
                  </div>
                  {action('vacancy', job.id, job.title)}
                </li>
              ))}
            </ul>
          </section>

          <section id="mis-talleres" className={panel}>
            <h2 className={title}><GraduationCap size={22} className="text-teal-800" aria-hidden />Mis talleres</h2>
            {!workshops.length && <p className="mt-3 text-slate-600">Sin inscripciones ni talleres sugeridos por ahora.</p>}
            {[enrolled, suggested].map((group, index) => group.length > 0 && (
              <div key={index} className="mt-5">
                <h3 className="border-b border-slate-200 pb-2 font-bold text-teal-800">{index === 0 ? 'Mis inscripciones' : 'Talleres sugeridos'}</h3>
                <ul className="divide-y divide-slate-200">
                  {group.map(workshop => (
                    <li key={workshop.id} tabIndex={-1} id={'taller-' + workshop.id} className="scroll-mt-6 space-y-2 py-4 last:pb-0">
                      <p className="font-semibold text-slate-600"><time dateTime={workshop.date}>{when(workshop.date, today)}</time> · {workshop.status}</p>
                      <h4 className="text-lg font-bold">{workshop.title}</h4>
                      {workshop.reason && <p className="text-slate-700">{workshop.reason}</p>}
                      {!workshop.enrolled && action('workshop', workshop.id, workshop.title)}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </div>

        <div className="min-w-0 space-y-5">
          <section id="mis-derivaciones" className={panel}>
            <h2 className={title}>Mis derivaciones</h2>
            {!referrals.length && <p className="mt-3 text-slate-600">La oficina aún no registra derivaciones a empresas.</p>}
            <ul className="mt-2 divide-y divide-slate-200">
              {referrals.map((referral, index) => (
                <li key={index} className="py-4 last:pb-0">
                  <h3 className="font-bold">{referral.title}</h3>
                  <p className="text-slate-600">{referral.company}</p>
                  <p className="mt-2 inline-block rounded-lg bg-teal-50 px-2.5 py-1 font-semibold text-teal-900">{referral.stage}</p>
                </li>
              ))}
            </ul>
          </section>
          <section tabIndex={-1} id="mis-avisos" className={panel}>
            <h2 className={title}><MessageSquare size={19} className="text-teal-800" aria-hidden />Mis avisos</h2>
            <p className="mt-2 text-slate-600">{updates.length ? 'Pendientes de revisión · ' + pending : 'Aquí verás los avisos que compartas con la oficina.'}</p>
            <ul className="mt-2 divide-y divide-slate-200">
              {[...updates].sort((a, b) => b.day.localeCompare(a.day)).map(update => (
                <li key={update.id} className="py-4 last:pb-0">
                  <p className="text-xs font-semibold text-slate-600">{actions[update.kind].sent} · <time dateTime={update.day}>{when(update.day, today)}</time></p>
                  <h3 className="my-1 font-bold">{update.label}</h3>
                  <p className={update.reviewed ? 'font-semibold text-teal-800' : 'font-semibold text-amber-800'}>
                    {update.reviewed ? 'Revisado el ' + displayDay(update.reviewed) : 'Pendiente de revisión'}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}
