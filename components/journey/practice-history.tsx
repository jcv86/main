'use client'

import { useEffect, useId, useState } from 'react'
import { ChevronDown, History } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { CaptureSource } from '@/lib/a2/conversation-log'
import { PracticeRehearsal } from './practice-rehearsal'
import { reviewLabel, suggestFocus } from '@/lib/a2/goal-plan'
import { REVIEW_OUTCOMES, type PracticeHistoryEntry } from '@/lib/a2/goal-review'

type Filter = 'all' | 'pending' | 'evidence'
const perPage = 3
const goalValue = (value: string | null) => value === null ? 'unassigned' : 'goal:' + value

export function PracticeHistoryList({ entries, today, onSelect, onRecord, example = false, initialRehearsal }: {
  entries: PracticeHistoryEntry[]; today: string; onRecord?: (capture: CaptureSource) => void; example?: boolean; initialRehearsal?: string; onSelect?: (day: number, review: boolean) => void
}) {
  const [goal, setGoal] = useState('all')
  const [filter, setFilter] = useState<Filter>(initialRehearsal ? 'evidence' : 'all')
  const [rehearsing, setRehearsing] = useState<string | null>(initialRehearsal ?? null)
  const [limit, setLimit] = useState(perPage)
  if (!entries.length) return <p className="text-sm text-muted-foreground">Cuando guardes tu primer plan o ajuste en Tu Ruta, podrás volver a verlo aquí.</p>

  const goals = [...new Set(entries.map(entry => entry.objective))]
  const selection = goals.some(value => goalValue(value) === goal) ? goal : 'all'
  const days = selection === 'all' ? entries : entries.filter(entry => goalValue(entry.objective) === selection)
  const pending = days.filter(entry => !entry.review)
  const withEvidence = days.filter(entry => entry.evidence)
  const filters = [
    { id: 'all', label: 'Todas', rows: days },
    { id: 'pending', label: 'Por revisar', rows: pending },
    { id: 'evidence', label: 'Con evidencia', rows: withEvidence },
  ] as const
  const visible = filters.find(item => item.id === filter)?.rows ?? days
  return <div className="min-w-0 space-y-4">
    <p className="text-sm text-muted-foreground">Cada día muestra la última acción que guardaste y, cuando las hay, tu revisión y la evidencia de la misión.</p>
    {goals.length > 1 && <label className="grid gap-1 text-sm font-semibold">Filtrar por objetivo
      <select className="min-h-11 w-full min-w-0 max-w-full rounded-lg border border-border bg-background px-3" value={selection}
        onChange={event => { setGoal(event.target.value); setLimit(perPage); setRehearsing(null) }}>
        <option value="all">Todos mis objetivos</option>
        {goals.map(value => <option key={goalValue(value)} value={goalValue(value)}>{value ?? 'Sin objetivo registrado'}</option>)}
      </select></label>}
    <div role="group" aria-label="Filtrar prácticas" className="flex flex-wrap gap-2">
      {filters.map(item => <Button key={item.id} type="button" variant={filter === item.id ? 'default' : 'outline'}
        aria-pressed={filter === item.id} onClick={() => { setFilter(item.id); setLimit(perPage); setRehearsing(null) }}>{item.label} ({item.rows.length})</Button>)}
    </div>
    <p role="status" className="sr-only">{visible.length} {visible.length === 1 ? 'práctica' : 'prácticas'} para esta selección.</p>
    {visible.length ? <ol className="divide-y divide-border">
      {visible.slice(0, limit).map(entry => <li key={entry.sourceId} className="min-w-0 space-y-2 py-4 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="font-semibold">Día {entry.day}</h3>
          {entry.review ? <span className="text-sm font-medium">Tu revisión · {REVIEW_OUTCOMES[entry.review.progress]}</span>
            : <time className="text-sm text-muted-foreground" dateTime={entry.date}>{reviewLabel(entry.date, today)}</time>}
        </div>
        {selection === 'all' && <p className="text-sm text-muted-foreground">{entry.objective ?? 'Sin objetivo registrado'}</p>}
        <p className="font-medium">{entry.action}</p>
        {(entry.evidence || entry.review) && <dl className="space-y-2 text-sm">
          {entry.evidence && <div><dt className="font-semibold">Evidencia que dejaste en la misión</dt><dd>{entry.evidence}</dd></div>}
          {entry.review && <><div><dt className="font-semibold">Lo que observaste</dt><dd>{entry.review.observation}</dd></div>
            <div><dt className="font-semibold">Siguiente paso que elegiste</dt><dd>{entry.review.nextStep}</dd></div></>}
        </dl>}
        <div className="flex flex-wrap gap-2">{entry.evidence && <Button type="button" variant="outline" aria-expanded={rehearsing === entry.sourceId}
          onClick={() => setRehearsing(rehearsing === entry.sourceId ? null : entry.sourceId)}>
          {rehearsing === entry.sourceId ? 'Cerrar ensayo' : 'Ensayar con esta evidencia'}
        </Button>}
        {onSelect && <Button type="button" variant="outline" onClick={() => onSelect(entry.day, !entry.review)}>
          {entry.review ? 'Abrir la práctica' : 'Abrir la revisión'} del día {entry.day}
        </Button>}</div>
        {entry.evidence && rehearsing === entry.sourceId && <PracticeRehearsal key={entry.sourceId} day={entry.day} sourceId={entry.sourceId} onRecord={onRecord}
          example={example ? { day: entry.day, sourceId: entry.sourceId, evidence: entry.evidence, objective: entry.objective, focus: suggestFocus(entry.objective ?? '') } : undefined} />}
      </li>)}
    </ol> : <p className="rounded-lg bg-secondary/50 p-4 text-sm">{filter === 'pending' ? 'Ya revisaste todas las acciones de esta selección.' : 'Todavía no hay evidencia guardada en las misiones de esta selección.'}</p>}
    {limit < visible.length && <Button type="button" variant="outline" onClick={() => setLimit(value => value + perPage)}>Ver más prácticas</Button>}
  </div>
}

export function PracticeHistory({ revision, today, onSelect, onRecord }: {
  revision: number; today: string; onRecord: (capture: CaptureSource) => void; onSelect: (day: number, review: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState<PracticeHistoryEntry[] | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const id = useId()
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setError(false)
    fetch('/api/a2/practice-adjustments?view=history', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!controller.signal.aborted) setEntries(data.entries)
      }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [open, revision, attempt])
  return <section aria-label="Historial de mis objetivos" className="min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-6">
    <h2><button type="button" aria-expanded={open} aria-controls={id} className="flex min-h-11 w-full items-center gap-2 text-left text-xl font-semibold"
      onClick={() => { if (!open) { setEntries(null); setError(false) } setOpen(!open) }}>
      <History aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />Historial de mis objetivos
      <ChevronDown aria-hidden="true" className={'ml-auto h-5 w-5 shrink-0 ' + (open ? 'rotate-180' : '')} />
    </button></h2>
    <div id={id} hidden={!open} className="pt-3">{open && (error ? <div role="status" className="text-sm">No pudimos cargar tu historial. <Button type="button" variant="outline" onClick={() => setAttempt(value => value + 1)}>Reintentar</Button></div>
      : entries ? <PracticeHistoryList entries={entries} today={today} onSelect={onSelect} onRecord={onRecord} /> : <p role="status" className="text-sm">Cargando tus prácticas…</p>)}</div>
  </section>
}
