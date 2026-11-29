'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { REHEARSAL, rehearsalHref, type Conversation, type PracticeSource } from '@/lib/a2/rehearsal'
import type { CaptureSource } from '@/lib/a2/conversation-log'
import { PracticeTimer } from './practice-timer'

// The public example supplies its own fictional source. Account screens always fetch the full, owner-scoped entry.
export function usePracticeSource(day?: number, sourceId?: string, owner?: string) {
  const [result, setResult] = useState<{ key: string; source?: PracticeSource; error?: string } | null>(null)
  const [attempt, retry] = useState(0)
  const key = JSON.stringify([day, sourceId, owner, attempt])
  useEffect(() => {
    if (!day || !sourceId) return
    const controller = new AbortController()
    const query = new URLSearchParams({ view: 'evidence', day: String(day), source: sourceId })
    fetch('/api/a2/practice-adjustments?' + query, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(response.status === 404 ? 'Esta acción cambió o ya no tiene evidencia disponible.' : 'No pudimos cargar la evidencia de la práctica.')
        if (data.day !== day || data.sourceId !== sourceId || (owner && data.owner !== owner) || typeof data.evidence !== 'string' || !data.evidence.trim()) {
          throw new Error('La referencia de la práctica cambió. Vuelve a abrirla desde tu historial.')
        }
        if (!controller.signal.aborted) setResult({ key, source: data })
      }).catch(cause => { if (!controller.signal.aborted) setResult({ key, error: cause instanceof Error ? cause.message : 'No pudimos cargar la práctica.' }) })
    return () => controller.abort()
  }, [day, sourceId, owner, key])
  return { source: result?.key === key ? result.source : undefined, error: result?.key === key ? result.error : undefined, retry: () => retry(n => n + 1) }
}

export function RehearsalGuide({ source, conversation }: { source: PracticeSource; conversation: Conversation }) {
  const guide = REHEARSAL[conversation]
  return <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
    {source.objective && <div><p className="text-sm font-semibold">Objetivo que elegiste</p><p>{source.objective}</p></div>}
    <div><p className="text-sm font-semibold">Lo que registraste en la misión del día {source.day}</p>
      <blockquote className="mt-1 max-h-56 overflow-y-auto whitespace-pre-line border-l-2 border-primary py-1 pl-3">{source.evidence}</blockquote></div>
    <div><p className="text-sm font-semibold">Pregunta para ensayar</p>
      <p className="mt-1 font-medium">{guide.question}</p><p className="mt-1 text-sm text-muted-foreground">{guide.prompt}</p></div>
  </div>
}

export function SourceState({ error, retry }: { error?: string; retry: () => void }) {
  return error ? <div className="space-y-2"><p role="alert" className="text-sm">{error}</p>
    <Button type="button" variant="outline" onClick={retry}>Volver a cargar la evidencia</Button></div>
    : <p role="status" className="text-sm">Cargando la evidencia del día…</p>
}

export function PracticeRehearsal({ day, sourceId, example, onRecord }: { day: number; sourceId: string; example?: PracticeSource; onRecord?: (capture: CaptureSource) => void }) {
  const loaded = usePracticeSource(example ? undefined : day, example ? undefined : sourceId)
  const source = example ?? loaded.source
  const [choice, setChoice] = useState<Conversation | null>(null)
  const conversation = choice ?? (source?.focus === 'promotion' ? 'promotion' : 'interview')
  const [access, setAccess] = useState<'open' | 'locked' | 'unavailable' | 'loading'>('loading')
  const [attempt, retryAccess] = useState(0)
  useEffect(() => {
    if (example || !source) return
    const controller = new AbortController()
    setAccess('loading')
    fetch('/api/a3/access-check?moduleId=answer-architecture', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!controller.signal.aborted) setAccess(data.canAccess === true ? 'open' : 'locked')
      }).catch(() => { if (!controller.signal.aborted) setAccess('unavailable') })
    return () => controller.abort()
  }, [source, example, attempt])
  return <section aria-label={'Ensayar con la práctica del día ' + day} className="space-y-4 rounded-xl border border-border bg-secondary/30 p-4">
    {source ? <>
      <fieldset><legend className="mb-2 text-sm font-semibold">¿Qué conversación quieres preparar?</legend>
        <div className="flex flex-wrap gap-2">{(Object.keys(REHEARSAL) as Conversation[]).map(mode =>
          <Button type="button" key={mode} variant={mode === conversation ? 'default' : 'outline'} aria-pressed={mode === conversation} onClick={() => setChoice(mode)}>{REHEARSAL[mode].label}</Button>)}</div>
      </fieldset>
      <RehearsalGuide source={source} conversation={conversation} />
      <PracticeTimer key={conversation} />
      {onRecord && <Button type="button" variant="outline" onClick={() => onRecord({ dayNumber: day, sourceId, kind: conversation, objective: source.objective })}>
        Registrar una conversación que ya tuve
      </Button>}
      {!example && (access === 'open' ? <Button asChild variant="outline"><Link prefetch={false} href={rehearsalHref({ day, sourceId, conversation })}>Abrir mi borrador general en A3</Link></Button>
        : access === 'locked' ? <p className="text-sm text-muted-foreground">Puedes ensayar aquí. El borrador escrito estará disponible cuando habilites Arquitectura de Respuestas en A3.</p>
        : access === 'unavailable' ? <Button type="button" variant="outline" onClick={() => retryAccess(n => n + 1)}>Reintentar acceso al borrador de A3</Button>
        : <p role="status" className="text-sm">Comprobando acceso al borrador de A3…</p>)}
    </> : <SourceState error={loaded.error} retry={loaded.retry} />}
  </section>
}
