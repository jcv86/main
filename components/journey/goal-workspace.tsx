'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ReviewAgenda, ReviewForm, ReviewReceipt } from './goal-review'
import type { GoalAssessment, ReviewItem } from '@/lib/a2/goal-review'
import { GoalGuidance } from './goal-guidance'
import type { DayGoal, SuggestedStep } from '@/lib/a2/goal-plan'
import { ConversationBook } from './conversation-book'
import type { CaptureSource } from '@/lib/a2/conversation-log'
import { PracticeHistory } from './practice-history'
import { PlanEditor } from './plan-editor'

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

type AccountGoal = DayGoal & { owner: string; sourceId: string | null; review: GoalAssessment | null; previous: GoalAssessment[]; suggestedStep: SuggestedStep | null }
export function GoalWorkspace({ day, inMission = false, completed = false, revision = 0, initialReview = false, focusDay = false, requestedStep, resumeDay, onContinue, onReviewChange }: {
  day: number; inMission?: boolean; completed?: boolean; revision?: number; initialReview?: boolean; focusDay?: boolean; requestedStep?: string; resumeDay?: number; onContinue?: (sourceId: string) => void; onReviewChange?: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (focusDay) heading.current?.focus() }, [focusDay])
  const [context, setContext] = useState<AccountGoal | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [continuation, setContinuation] = useState<SuggestedStep | null>(null)
  const [reviewing, setReviewing] = useState(initialReview)
  const [notice, setNotice] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    setNotice('')
    fetch(api + '?view=goal&day=' + day + (requestedStep ? '&fromReview=' + encodeURIComponent(requestedStep) : ''), { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'No pudimos cargar el plan.')
        if (!controller.signal.aborted) {
          setContext(data)
          if (requestedStep && data.suggestedStep && !retry) { setContinuation(data.suggestedStep); setEditing(true) }
        }
      }).catch(() => { if (!controller.signal.aborted) setError('No pudimos cargar tu plan de este día.') })
    return () => controller.abort()
  }, [day, requestedStep, retry, revision])
  // The review date is a personal calendar day. Use the visitor's local date.
  const today = useCalendarDay()
  const offer = context?.suggestedStep
  const canPrepare = context && !completed && !context.result && !context.sourceId
  function closeEditor() { setEditing(false); setContinuation(null) }
  return <section id="mi-plan" aria-labelledby="mi-plan-titulo" className="scroll-mt-24 space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
    <h2 id="mi-plan-titulo" ref={heading} tabIndex={-1} className="text-xl font-semibold">Mi objetivo para el día {day}</h2>
    {error ? <div role="status"><p>{error}</p><Button variant="outline" onClick={() => setRetry(retry + 1)}>Volver a intentar</Button></div>
      : !context ? <p role="status" className="text-sm text-muted-foreground">Cargando tu objetivo…</p>
      : editing ? <PlanEditor day={day} context={context} continuation={continuation} onClose={closeEditor}
          onReload={() => { closeEditor(); setRetry(value => value + 1); onReviewChange?.() }} onSaved={(plan, id) => {
        const previous = context.review ? [context.review, ...context.previous].slice(0, 5) : context.previous
        setContext({ ...context, plan, sourceId: id, suggestedStep: null, adjustment: null, review: null, previous }); closeEditor(); setNotice('Plan guardado en tu cuenta.'); onReviewChange?.()
      }} /> : <>
        <GoalGuidance context={context} today={today} reviewed={Boolean(context.review)} />
        {offer && canPrepare && <div className="space-y-3 rounded-xl border border-border bg-secondary/40 p-4">
          <h3 className="font-semibold">Tu siguiente paso del día {offer.dayNumber}</h3>
          <blockquote className="border-l-2 border-primary pl-3 [overflow-wrap:anywhere]">{offer.nextStep}</blockquote>
          <Button type="button" variant="outline" onClick={() => { setContinuation(offer); setEditing(true); setNotice('') }}>Usar este paso en mi plan</Button>
        </div>}
        {requestedStep && !offer && context.plan?.origin?.sourceId !== requestedStep && <p className="text-sm text-muted-foreground">{canPrepare ? 'Ese paso ya no está disponible. Puedes preparar una acción propia.' : 'Este día ya tiene actividad guardada. Puedes consultarla aquí.'}</p>}
        {context.review ? <><ReviewReceipt value={context.review} />
          {onContinue && resumeDay && resumeDay > day && <Button type="button" variant="outline" onClick={() => onContinue(context.review!.sourceId)}>Retomar este paso en el día {resumeDay}</Button>}</> : context.sourceId && (reviewing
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

export function JourneyGoals({ resumeDay, completedDays, ownerId }: { ownerId: string; resumeDay: number; completedDays: number[] }) {
  const [capture, setCapture] = useState<CaptureSource | null>(null)
  const [selection, setSelection] = useState<{ day: number; review: boolean; visit: number; step?: string; focusDay?: boolean }>({ day: resumeDay, review: false, visit: 0 })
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
    <GoalWorkspace key={day + '-' + selection.visit} day={day} completed={completedDays.includes(day)} initialReview={selection.review} focusDay={selection.focusDay} onReviewChange={refresh}
      requestedStep={selection.step} resumeDay={completedDays.includes(resumeDay) ? undefined : resumeDay}
      onContinue={step => setSelection({ day: resumeDay, review: false, visit: selection.visit + 1, step })} />
    <PracticeHistory onRecord={next => setCapture(current => current ?? next)} revision={revision} today={today} onSelect={(target, review) =>
      setSelection({ day: target, review, visit: selection.visit + 1, focusDay: !review })} />
    <ConversationBook owner={ownerId} today={today} capture={capture} onClear={() => setCapture(null)} />
  </div>
}
