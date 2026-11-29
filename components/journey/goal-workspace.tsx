'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { ReviewAgenda, ReviewForm, ReviewReceipt } from './goal-review'
import type { GoalAssessment, ReviewItem } from '@/lib/a2/goal-review'
import { GoalGuidance } from './goal-guidance'
import { GOAL_FOCUS, suggestFocus, planFeedback, type DayGoal, type GoalFocus, type GoalPlan } from '@/lib/a2/goal-plan'

const field = 'block w-full rounded-lg border border-border bg-background p-3 text-base'
const api = '/api/a2/practice-adjustments'
function useCalendarDay() {
  const localDate = () => new Date().toLocaleDateString('sv-SE')
  const [today, setToday] = useState(localDate)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function update() {
      clearTimeout(timer)
      const now = new Date()
      setToday(now.toLocaleDateString('sv-SE'))
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = setTimeout(update, midnight.getTime() - now.getTime() + 50)
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', update) }
  }, [])
  return today
}

type AccountGoal = DayGoal & { owner: string; sourceId: string | null; review: GoalAssessment | null; previous: GoalAssessment[] }
type PlanFields = Omit<GoalPlan, 'dayNumber' | 'outcome'>

function PlanEditor({ day, context, onSaved, onClose }: { day: number; context: AccountGoal; onSaved: (plan: GoalPlan, id: string) => void; onClose: () => void }) {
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
      onSaved(data.plan, data.id)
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

export function GoalWorkspace({ day, inMission = false, completed = false, revision = 0, initialReview = false, onReviewChange }: {
  day: number; inMission?: boolean; completed?: boolean; revision?: number; initialReview?: boolean; onReviewChange?: () => void
}) {
  const [context, setContext] = useState<AccountGoal | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [reviewing, setReviewing] = useState(initialReview)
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
  const today = useCalendarDay()
  return <section id="mi-plan" aria-labelledby="mi-plan-titulo" className="scroll-mt-24 space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
    <h2 id="mi-plan-titulo" className="text-xl font-semibold">Mi objetivo para el día {day}</h2>
    {error ? <div role="status"><p>{error}</p><Button variant="outline" onClick={() => setRetry(retry + 1)}>Volver a intentar</Button></div>
      : !context ? <p role="status" className="text-sm text-muted-foreground">Cargando tu objetivo…</p>
      : editing ? <PlanEditor day={day} context={context} onClose={() => setEditing(false)} onSaved={(plan, id) => {
        const previous = context.review ? [context.review, ...context.previous].slice(0, 5) : context.previous
        setContext({ ...context, plan, sourceId: id, adjustment: null, review: null, previous }); setEditing(false); setNotice('Plan guardado en tu cuenta.')
      }} /> : <>
        <GoalGuidance context={context} today={today} reviewed={Boolean(context.review)} />
        {context.review ? <ReviewReceipt value={context.review} /> : context.sourceId && (reviewing
          ? <ReviewForm key={context.sourceId} open={reviewing} day={day} owner={context.owner} sourceId={context.sourceId}
              onClose={() => setReviewing(false)} onReload={() => { setReviewing(false); setRetry(value => value + 1); onReviewChange?.() }}
              onSaved={review => { setContext({ ...context, review }); setReviewing(false); setNotice('Revisión guardada en tu cuenta.'); onReviewChange?.() }} />
          : <Button type="button" onClick={() => { setReviewing(true); setNotice('') }}>Revisar mi acción</Button>)}
        {context.previous.length > 0 && <details><summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Revisiones anteriores de este día</summary>
          <div className="space-y-2">{context.previous.map(review => <ReviewReceipt key={review.sourceId} value={review} />)}</div></details>}
        {!(completed || context.result || (reviewing && context.sourceId && !context.review)) && (inMission
          ? <div className="flex flex-wrap items-center gap-3"><Button variant="outline" onClick={() => { setNotice(''); setEditing(true) }}>{context.plan || context.adjustment ? 'Editar mi plan' : 'Preparar mi acción'}</Button>
            {(context.plan || context.adjustment) && <a className="inline-flex min-h-11 items-center text-sm font-semibold underline" href="#revisar-practica">Abrir el entregable o ajustar la práctica</a>}</div>
          : <Link className="inline-flex min-h-11 items-center text-sm font-semibold underline" href={`/despega/a2/dia-${day}#mi-plan`}>{context.plan || context.adjustment ? 'Retomar mi plan en la práctica' : 'Preparar mi acción en la práctica'}</Link>)}
        {(completed || context.result) && !inMission && <Link className="inline-flex min-h-11 items-center text-sm font-semibold underline" href={`/despega/a2/dia-${day}#mi-plan`}>Revisar la práctica de ese día</Link>}
      </>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </section>
}

export function JourneyGoals({ resumeDay, completedDays }: { resumeDay: number; completedDays: number[] }) {
  const [selection, setSelection] = useState({ day: resumeDay, review: false, visit: 0 })
  const [items, setItems] = useState<ReviewItem[]>([])
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const today = useCalendarDay()
  const day = selection.day
  const options = [...new Set([resumeDay, ...completedDays.slice().reverse(), day])]
  const refresh = () => setRevision(value => value + 1)
  useEffect(() => {
    const controller = new AbortController()
    setError(false)
    fetch(api + '?view=reviews', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!controller.signal.aborted) setItems(data.items)
      }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [revision])
  return <div className="space-y-3">
    {error ? <div role="status" className="text-sm">No pudimos cargar tus fechas de revisión. <button type="button" className="min-h-11 font-medium underline" onClick={refresh}>Reintentar</button></div>
      : <ReviewAgenda items={items} today={today} onSelect={item => setSelection({ day: item.day, review: true, visit: selection.visit + 1 })} />}
    {options.length > 1 && <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Consultar el objetivo de una práctica
      <select className="min-h-11 rounded-md border border-border bg-background px-3" value={day} onChange={event => setSelection({ day: Number(event.target.value), review: false, visit: selection.visit + 1 })}>
        {options.map(number => <option key={number} value={number}>Día {number} · {completedDays.includes(number) ? 'Completado' : 'En curso'}</option>)}
      </select></label>}
    <GoalWorkspace key={day + '-' + selection.visit} day={day} completed={completedDays.includes(day)} initialReview={selection.review} onReviewChange={refresh} />
  </div>
}
