'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CalendarDays, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { reviewLabel } from '@/lib/a2/goal-plan'
import { REVIEW_OUTCOMES, REVIEW_PROMPTS, type GoalAssessment, type ReviewItem } from '@/lib/a2/goal-review'

const api = '/api/a2/practice-adjustments'
const field = 'block w-full rounded-lg border border-border bg-background p-3 text-base'
type Progress = keyof typeof REVIEW_OUTCOMES

export function ReviewReceipt({ value }: { value: GoalAssessment }) {
  return <div className="min-w-0 space-y-3 rounded-xl border border-border bg-secondary/40 p-4 [overflow-wrap:anywhere]">
    <h3 className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-5 w-5" aria-hidden="true" />Tu revisión · {REVIEW_OUTCOMES[value.progress]}</h3>
    <dl className="grid gap-3 text-sm">
      <div><dt className="font-semibold">La acción que revisaste</dt><dd>{value.action}</dd></div>
      <div><dt className="font-semibold">Lo que observaste</dt><dd className="whitespace-pre-line">{value.observation}</dd></div>
      <div><dt className="font-semibold">Tu siguiente paso</dt><dd className="whitespace-pre-line">{value.nextStep}</dd></div>
    </dl>
  </div>
}

export function ReviewForm({ day, owner, sourceId, open, onClose, onSaved, onReload }: {
  day: number; owner: string; sourceId: string; open: boolean; onClose: () => void
  onSaved: (review: GoalAssessment) => void; onReload: () => void
}) {
  const [progress, setProgress] = useState<Progress | ''>('')
  const [observation, setObservation] = useState('')
  const [nextStep, setNextStep] = useState('')
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (open) heading.current?.focus() }, [open])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy.current || !progress || stale) return
    if (!observation.trim() || !nextStep.trim()) { setError('Escribe qué observaste y qué harás después.'); return }
    busy.current = true
    setSaving(true)
    setError('')
    try {
      const response = await fetch(api, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outcome: 'review', expectedOwner: owner, sourceId, dayNumber: day, progress, observation, nextStep }) })
      const data = await response.json()
      if (response.status === 409) setStale(true)
      if (!response.ok || !data.review) throw new Error(data.error || 'No pudimos guardar tu revisión.')
      onSaved(data.review)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos guardar tu revisión.') }
    finally { busy.current = false; setSaving(false) }
  }
  return <form onSubmit={submit} className="space-y-4 rounded-xl border border-border p-4">
    <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">Revisar mi acción</h3>
    <fieldset disabled={saving || stale} className="space-y-4">
      <fieldset><legend className="mb-2 font-medium">¿Cómo te fue?</legend><div className="flex flex-wrap gap-2">
        {Object.entries(REVIEW_OUTCOMES).map(([key, label]) => <label key={key} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 has-[:checked]:border-primary">
          <input required type="radio" name="resultado" value={key} checked={progress === key} onChange={() => setProgress(key as Progress)} />{label}
        </label>)}
      </div></fieldset>
      <label className="grid gap-1 font-medium">{progress ? REVIEW_PROMPTS[progress] : '¿Qué observaste?'}
        <textarea className={field} rows={2} maxLength={1500} required value={observation} onChange={event => setObservation(event.target.value)} /></label>
      <label className="grid gap-1 font-medium">¿Qué harás después?
        <textarea className={field} rows={2} maxLength={1000} required value={nextStep} onChange={event => setNextStep(event.target.value)} /></label>
      <div className="flex flex-wrap gap-2"><Button type="submit">{saving ? 'Guardando…' : 'Guardar mi revisión'}</Button><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button></div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {stale && <Button type="button" variant="outline" onClick={onReload}>Actualizar el día</Button>}
  </form>
}

export function ReviewAgenda({ items, today, onSelect }: { items: ReviewItem[]; today: string; onSelect: (item: ReviewItem) => void }) {
  if (!items.length) return null
  const due = items.filter(item => item.date <= today)
  const upcoming = items.filter(item => item.date > today)
  const rows = (group: ReviewItem[]) => <ul className="divide-y divide-border">{group.map(item => <li key={item.sourceId} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-3">
    <div className="min-w-0 flex-1 basis-48"><p className="text-xs font-semibold text-muted-foreground">Día {item.day} · <time dateTime={item.date}>{reviewLabel(item.date, today)}</time></p>
      <p className="mt-1 font-medium [overflow-wrap:anywhere]">{item.action}</p></div>
    <Button type="button" variant="outline" aria-label={'Revisar la acción del día ' + item.day} onClick={() => onSelect(item)}>Revisar acción</Button>
  </li>)}</ul>
  return <section aria-label="Mis revisiones" className="space-y-3 rounded-2xl border border-border bg-card p-5 sm:p-6">
    <h2 className="flex items-center gap-2 text-xl font-semibold"><CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />Mis revisiones</h2>
    {due.length > 0 && <div><h3 className="text-sm font-semibold">Para revisar hoy · {due.length}</h3>{rows(due.slice(0, 3))}
      {due.length > 3 && <details><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">Ver las otras {due.length - 3} revisiones</summary>{rows(due.slice(3))}</details>}</div>}
    {upcoming.length > 0 && <details open={!due.length && upcoming.length <= 3}><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">Próximas revisiones · {upcoming.length}</summary>{rows(upcoming)}</details>}
  </section>
}
