'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { GoalGuidance } from './goal-guidance'
import { GOAL_FOCUS, suggestFocus, planFeedback, type DayGoal, type GoalFocus, type GoalPlan } from '@/lib/a2/goal-plan'

const field = 'block w-full rounded-lg border border-border bg-background p-3 text-base'
const api = '/api/a2/practice-adjustments'
type AccountGoal = DayGoal & { owner: string }
type PlanFields = Omit<GoalPlan, 'dayNumber' | 'outcome'>

function PlanEditor({ day, context, onSaved, onClose }: { day: number; context: AccountGoal; onSaved: (plan: GoalPlan) => void; onClose: () => void }) {
  const source = context.plan
  const objective = source?.objective ?? context.declared?.text ?? ''
  const [values, setValues] = useState<PlanFields>({
    objective, focus: source?.focus ?? suggestFocus(objective), nextAction: context.adjustment?.nextAction ?? source?.nextAction ?? '',
    cue: source?.cue ?? '', evidence: source?.evidence ?? '', reviewDate: context.adjustment?.reviewDate ?? source?.reviewDate ?? '',
  })
  const [chosenFocus, setChosenFocus] = useState(Boolean(source))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const pending = useRef<{ body: string; id: string } | null>(null)
  const busy = useRef(false)
  const guide = GOAL_FOCUS[values.focus]
  const feedback = planFeedback(values)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy.current) return
    const input = { ...values, expectedOwner: context.owner, dayNumber: day, outcome: 'plan' as const }
    if (Object.values(values).some(value => !value.trim())) { setError('Completa cada campo con tus propias palabras.'); return }
    const body = JSON.stringify(input)
    if (body !== pending.current?.body) pending.current = { body, id: crypto.randomUUID() }
    busy.current = true
    setSaving(true)
    setError('')
    try {
      const response = await fetch(api, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...input, requestId: pending.current!.id }) })
      const data = await response.json()
      if (!response.ok || !data.plan) throw new Error(data.error || 'No pudimos guardar tu plan.')
      onSaved(data.plan)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos guardar tu plan.') }
    finally { busy.current = false; setSaving(false) }
  }

  return <form onSubmit={submit}>
    <fieldset disabled={saving} className="grid gap-4">
      <legend className="mb-3 text-lg font-semibold">Prepara tu acción del día {day}</legend>
      <label className="grid gap-1 font-medium">¿A qué objetivo quieres dedicar esta práctica?
        <textarea required maxLength={500} rows={2} className={field} value={values.objective} onChange={event => {
          const text = event.target.value
          setValues({ ...values, objective: text, focus: chosenFocus ? values.focus : suggestFocus(text) })
        }} /></label>
      <label className="grid gap-1 font-medium">¿Qué quieres trabajar hoy?
        <select className={field} value={values.focus} onChange={event => { setChosenFocus(true); setValues({ ...values, focus: event.target.value as GoalFocus }) }}>
          {Object.entries(GOAL_FOCUS).map(([id, focus]) => <option key={id} value={id}>{focus.label}</option>)}
        </select></label>
      <p className="rounded-lg bg-secondary/60 p-3 text-sm" aria-live="polite">{guide.prompt}</p>
      <label className="grid gap-1 font-medium">¿Qué harás tú?
        <textarea required maxLength={2000} rows={2} className={field} value={values.nextAction} onChange={event => setValues({ ...values, nextAction: event.target.value })} /></label>
      <label className="grid gap-1 font-medium">¿En qué momento o situación lo harás?
        <input required maxLength={500} className={field} placeholder="Por ejemplo, al terminar mi reunión del martes" value={values.cue} onChange={event => setValues({ ...values, cue: event.target.value })} /></label>
      <label className="grid gap-1 font-medium">¿Qué evidencia mirarás para saber si avanzaste?
        <textarea required maxLength={1000} rows={2} className={field} placeholder={guide.evidence} value={values.evidence} onChange={event => setValues({ ...values, evidence: event.target.value })} /></label>
      <label className="grid gap-1 font-medium">¿Qué día revisarás el resultado?
        <input required type="date" className={field} value={values.reviewDate} onChange={event => setValues({ ...values, reviewDate: event.target.value })} /></label>
      {feedback.length > 0 && <ul aria-live="polite" className="list-disc space-y-1 rounded-lg bg-secondary/60 py-3 pl-8 pr-3 text-sm">{feedback.map(message => <li key={message}>{message}</li>)}</ul>}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit">{saving ? 'Guardando…' : 'Guardar mi plan'}</Button><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button></div>
    </fieldset>
  </form>
}

export function GoalWorkspace({ day, inMission = false, completed = false, revision = 0 }: { day: number; inMission?: boolean; completed?: boolean; revision?: number }) {
  const [context, setContext] = useState<AccountGoal | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    setNotice('')
    fetch(api + '?view=goal&day=' + day, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'No pudimos cargar el plan.')
        if (!controller.signal.aborted) setContext(data)
      }).catch(() => { if (!controller.signal.aborted) setError('No pudimos cargar tu plan de este día.') })
    return () => controller.abort()
  }, [day, retry, revision])
  // The review date is a personal calendar day. Use the visitor's local date.
  const today = new Date().toLocaleDateString('sv-SE')
  return <section id="mi-plan" aria-labelledby="mi-plan-titulo" className="scroll-mt-24 space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
    <h2 id="mi-plan-titulo" className="text-xl font-semibold">Mi objetivo para el día {day}</h2>
    {error ? <div role="status"><p>{error}</p><Button variant="outline" onClick={() => setRetry(retry + 1)}>Volver a intentar</Button></div>
      : !context ? <p role="status" className="text-sm text-muted-foreground">Cargando tu objetivo…</p>
      : editing ? <PlanEditor day={day} context={context} onClose={() => setEditing(false)} onSaved={plan => {
        setContext({ ...context, plan, adjustment: null }); setEditing(false); setNotice('Plan guardado en tu cuenta.')
      }} /> : <>
        <GoalGuidance context={context} today={today} />
        {!(completed || context.result) && (inMission
          ? <div className="flex flex-wrap items-center gap-3"><Button variant="outline" onClick={() => { setNotice(''); setEditing(true) }}>{context.plan || context.adjustment ? 'Editar mi plan' : 'Preparar mi acción'}</Button>
            {(context.plan || context.adjustment) && <a className="inline-flex min-h-11 items-center text-sm font-semibold underline" href="#revisar-practica">Registrar cómo me fue</a>}</div>
          : <Link className="inline-flex min-h-11 items-center text-sm font-semibold underline" href={`/despega/a2/dia-${day}#mi-plan`}>{context.plan || context.adjustment ? 'Retomar mi plan en la práctica' : 'Preparar mi acción en la práctica'}</Link>)}
        {(completed || context.result) && !inMission && <Link className="inline-flex min-h-11 items-center text-sm font-semibold underline" href={`/despega/a2/dia-${day}#mi-plan`}>Revisar la práctica de ese día</Link>}
      </>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </section>
}

export function JourneyGoals({ resumeDay, completedDays }: { resumeDay: number; completedDays: number[] }) {
  const [day, setDay] = useState(resumeDay)
  const options = [...new Set([resumeDay, ...completedDays.slice().reverse()])]
  return <div className="space-y-3">
    {options.length > 1 && <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Consultar el objetivo de una práctica
      <select className="min-h-11 rounded-md border border-border bg-background px-3" value={day} onChange={event => setDay(Number(event.target.value))}>
        {options.map(number => <option key={number} value={number}>Día {number} · {completedDays.includes(number) ? 'Completado' : 'En curso'}</option>)}
      </select></label>}
    <GoalWorkspace key={day} day={day} completed={completedDays.includes(day)} />
  </div>
}
