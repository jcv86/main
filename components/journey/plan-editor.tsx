'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { GOAL_FOCUS, suggestFocus, planFeedback, type DayGoal, type GoalFocus, type GoalPlan, type SuggestedStep } from '@/lib/a2/goal-plan'

const field = 'block w-full rounded-lg border border-border bg-background p-3 text-base'
type PlanFields = Omit<GoalPlan, 'dayNumber' | 'outcome' | 'origin'>

type EditorContext = Pick<DayGoal, 'plan' | 'adjustment' | 'declared'> & { owner: string; sourceId: string | null }
type PlanRequest = GoalPlan & { requestId: string; expectedOwner: string; fromReview?: string; editOf?: string; startEmpty?: boolean }
type SaveResult = { plan: GoalPlan; id: string }

class ChangedPlan extends Error {}
async function saveToAccount(input: PlanRequest): Promise<SaveResult> {
  const response = await fetch('/api/a2/practice-adjustments', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
  const data = await response.json()
  if (response.status === 409) throw new ChangedPlan(data.error || 'La práctica cambió.')
  if (!response.ok || !data.plan) throw new Error(data.error || 'No pudimos guardar tu plan.')
  return data
}

export function PlanEditor({ day, context, continuation, onSaved, onClose, onReload, save = saveToAccount, submitLabel = 'Guardar mi plan' }: {
  day: number; context: EditorContext; continuation: SuggestedStep | null; onReload?: () => void
  onSaved: (plan: GoalPlan, id: string) => void; onClose: () => void
  save?: (input: PlanRequest) => Promise<SaveResult>; submitLabel?: string
}) {
  const source = context.plan
  const objective = continuation?.objective ?? source?.objective ?? context.declared?.text ?? ''
  const [values, setValues] = useState<PlanFields>({
    objective, focus: continuation?.focus ?? source?.focus ?? suggestFocus(objective), nextAction: continuation?.nextStep ?? context.adjustment?.nextAction ?? source?.nextAction ?? '',
    cue: source?.cue ?? '', evidence: source?.evidence ?? '', reviewDate: context.adjustment?.reviewDate ?? source?.reviewDate ?? '',
  })
  const [conflict, setConflict] = useState(false)
  const legend = useRef<HTMLLegendElement>(null)
  useEffect(() => { legend.current?.focus() }, [])
  const [chosenFocus, setChosenFocus] = useState(Boolean(source || continuation?.focus))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const pending = useRef<{ body: string; id: string } | null>(null)
  const busy = useRef(false)
  const guide = GOAL_FOCUS[values.focus]
  const feedback = planFeedback(values)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy.current) return
    const link = continuation ? { fromReview: continuation.sourceId } : context.sourceId ? { editOf: context.sourceId } : { startEmpty: true }
    const input = { ...values, ...link, expectedOwner: context.owner, dayNumber: day, outcome: 'plan' as const }
    if (Object.values(values).some(value => !value.trim())) { setError('Completa cada campo con tus propias palabras.'); return }
    const body = JSON.stringify(input)
    if (body !== pending.current?.body) pending.current = { body, id: crypto.randomUUID() }
    busy.current = true
    setSaving(true)
    setError('')
    try {
      const result = await save({ ...input, requestId: pending.current!.id })
      onSaved(result.plan, result.id)
    } catch (cause) {
      setConflict(cause instanceof ChangedPlan)
      setError(cause instanceof Error ? cause.message : 'No pudimos guardar tu plan.')
    }
    finally { busy.current = false; setSaving(false) }
  }

  return <form onSubmit={submit}>
    <fieldset disabled={saving || conflict} className="grid gap-4">
      <legend tabIndex={-1} ref={legend} className="mb-3 scroll-mt-24 text-lg font-semibold">Prepara tu acción del día {day}</legend>
      {continuation && <p className="text-sm text-muted-foreground">Trajiste tu siguiente paso desde la revisión del día {continuation.dayNumber}. Puedes adaptarlo antes de guardar.</p>}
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
      <div className="flex flex-wrap gap-2"><Button type="submit">{saving ? 'Guardando…' : submitLabel}</Button><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button></div>
    </fieldset>
    {conflict && <Button type="button" className="mt-3" variant="outline" onClick={onReload}>Actualizar el día</Button>}
  </form>
}
