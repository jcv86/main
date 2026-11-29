'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { ChevronDown, MessagesSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { REHEARSAL } from '@/lib/a2/rehearsal'
import { displayDate, type CaptureSource, type ConversationDetails, type ConversationEntry } from '@/lib/a2/conversation-log'

class ConversationConflict extends Error {}
const api = '/api/a2/practice-adjustments'
const field = 'w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-base'
async function post(body: unknown) {
  const response = await fetch(api, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await response.json()
  if (response.status === 409) throw new ConversationConflict(data.error || 'El registro cambió en otra sesión.')
  if (!response.ok) throw new Error(data.error || 'No pudimos guardar el registro.')
  return data
}

async function saveConversation(input: ConversationDetails, requestId: string, owner?: string) {
  const result = await post({ ...input, outcome: 'conversation', expectedOwner: owner, requestId, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
  return result.conversation
}

function ConversationForm({ capture, today, example, onSave, onCancel }: {
  capture: CaptureSource; today: string; example: boolean; onCancel: () => void
  onSave: (input: ConversationDetails, requestId: string) => Promise<void>
}) {
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [next, setNext] = useState(false)
  const [action, setAction] = useState('')
  const [due, setDue] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  const requestId = useRef<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending.current) return
    if (!note.trim() || !date || date > today || (next && (!action.trim() || !due || due < date))) {
      setError('Revisa la fecha, lo que ocurrió y los datos del próximo paso.'); return
    }
    pending.current = true; setSaving(true); setError('')
    try {
      requestId.current ??= crypto.randomUUID()
      await onSave({ dayNumber: capture.dayNumber, sourceId: capture.sourceId, kind: capture.kind, happenedOn: date, note: note.trim(),
        followUp: next ? { action: action.trim(), date: due } : null }, requestId.current)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos guardar la conversación.') }
    finally { pending.current = false; setSaving(false) }
  }
  return <form onSubmit={submit} className="space-y-3 rounded-xl border border-border p-4">
    <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">Registrar una conversación que ya tuve</h3>
    <p className="text-sm">{REHEARSAL[capture.kind].label} · Práctica del día {capture.dayNumber}</p>
    {capture.objective && <p className="text-sm text-muted-foreground">{capture.objective}</p>}
    <fieldset disabled={saving} className="grid gap-3">
      <label className="grid gap-1 font-medium">¿Cuándo conversaron?<input type="date" required max={today} value={date} className={field} onChange={event => setDate(event.target.value)} /></label>
      <label className="grid gap-1 font-medium">¿Qué ocurrió o qué acordaron?<textarea required rows={3} maxLength={1500} value={note} className={field} onChange={event => setNote(event.target.value)} /></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={next} onChange={event => setNext(event.target.checked)} />Tengo un próximo paso</label>
      {next && <>
        <label className="grid gap-1 font-medium">¿Qué harás después?<input required maxLength={500} value={action} className={field} onChange={event => setAction(event.target.value)} /></label>
        <label className="grid gap-1 font-medium">Fecha de seguimiento<input type="date" required min={date} value={due} className={field} onChange={event => setDue(event.target.value)} /></label>
      </>}
      <div className="flex flex-wrap gap-2"><Button type="submit">{saving ? 'Guardando…' : example ? 'Guardar en este ejemplo' : 'Guardar conversación'}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button></div>
    </fieldset>
    {error && <p role="alert" className="text-sm">{error}</p>}
  </form>
}

export function ConversationFromStudio({ capture, owner }: { capture: CaptureSource; owner: string }) {
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  if (editing) return <ConversationForm capture={capture} today={new Date().toLocaleDateString('sv-SE')} example={false}
    onCancel={() => setEditing(false)} onSave={async (input, requestId) => {
      await saveConversation(input, requestId, owner)
      setEditing(false); setSaved(true)
    }} />
  return <div className="space-y-2">
    {saved && <p role="status" className="text-sm">Conversación guardada en tu cuenta. <Link className="font-medium underline" href="/despega/recorrido#mis-conversaciones">Ver mis conversaciones</Link></p>}
    <Button type="button" variant="outline" onClick={() => { setEditing(true); setSaved(false) }}>{saved ? 'Registrar otra conversación' : 'Registrar una conversación que ya tuve'}</Button>
  </div>
}

function FollowUpForm({ onSave, onCancel }: { onSave: (note: string) => Promise<void>; onCancel: () => void }) {
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { input.current?.focus() }, [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending.current) return
    if (!note.trim()) { setError('Escribe qué ocurrió al hacer el seguimiento.'); return }
    pending.current = true; setSaving(true); setError('')
    try { await onSave(note.trim()) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos cerrar el seguimiento.') }
    finally { pending.current = false; setSaving(false) }
  }
  return <form onSubmit={submit} className="space-y-3">
    <fieldset disabled={saving} className="grid gap-3">
      <label className="grid gap-1 text-sm font-medium">¿Qué ocurrió al hacer el seguimiento?<textarea ref={input} className={field} rows={2} required maxLength={1500} value={note} onChange={event => setNote(event.target.value)} /></label>
      <div className="flex flex-wrap gap-2"><Button type="submit">{saving ? 'Guardando…' : 'Guardar resultado'}</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button></div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form>
}

export function ConversationBook({ capture, onClear, owner, today, exampleEntries, initialOpen = false }: {
  capture: CaptureSource | null; onClear: () => void; owner?: string; today: string; exampleEntries?: ConversationEntry[]; initialOpen?: boolean
}) {
  const example = exampleEntries !== undefined
  const [open, setOpen] = useState(initialOpen)
  const expanded = open || !!capture
  const [entries, setEntries] = useState<ConversationEntry[]>(exampleEntries ?? [])
  const [revision, setRevision] = useState(0)
  const [loaded, setLoaded] = useState(example)
  const [error, setError] = useState(false)
  const [notice, setNotice] = useState('')
  const [closing, setClosing] = useState<string | null>(null)
  const [limit, setLimit] = useState(4)
  const id = useId()
  const receipt = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (capture) { setNotice(''); setClosing(null) } }, [capture])
  useEffect(() => { if (notice) receipt.current?.focus({ preventScroll: true }) }, [notice])
  useEffect(() => {
    if (example) return
    const followLink = () => { if (window.location.hash === '#mis-conversaciones') setOpen(true) }
    followLink(); window.addEventListener('hashchange', followLink)
    return () => window.removeEventListener('hashchange', followLink)
  }, [example])
  useEffect(() => {
    if (!expanded || example) return
    const controller = new AbortController()
    setError(false); setLoaded(false)
    fetch(api + '?view=conversations', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (data.owner !== owner || !Array.isArray(data.entries)) throw new Error()
        if (!controller.signal.aborted) { setEntries(data.entries); setLoaded(true) }
      }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [expanded, example, owner, revision])

  async function save(input: ConversationDetails, requestId: string) {
    if (!capture) return
    const record = example ? { ...input, objective: capture.objective }
      : await saveConversation(input, requestId, owner)
    const entry: ConversationEntry = { ...record, id: requestId, closed: null }
    setEntries(current => [entry, ...current.filter(item => item.id !== entry.id)])
    setOpen(true); onClear(); setNotice(example ? 'Conversación guardada en este ejemplo.' : 'Conversación guardada en tu cuenta.')
    if (!example) setRevision(n => n + 1)
  }
  async function finish(entry: ConversationEntry, note: string) {
    if (!example) {
      try { await post({ outcome: 'followup', expectedOwner: owner, conversationId: entry.id, dayNumber: entry.dayNumber, note }) }
      catch (cause) {
        if (!(cause instanceof ConversationConflict)) throw cause
        setNotice(cause.message); setClosing(null); setRevision(n => n + 1); return
      }
    }
    setEntries(current => current.map(item => item.id === entry.id ? { ...item, closed: { note, at: new Date().toISOString() } } : item))
    setClosing(null); setNotice('Seguimiento cerrado.')
    if (!example) setRevision(n => n + 1)
  }

  const pending = entries.filter(item => item.followUp && !item.closed).sort((a, b) => a.followUp!.date.localeCompare(b.followUp!.date))
  const past = entries.filter(item => !item.followUp || item.closed).sort((a,b) => b.happenedOn.localeCompare(a.happenedOn))
  function group(title: string, groupEntries: ConversationEntry[]) {
    return groupEntries.length > 0 && <section aria-label={title} className="space-y-2">
      <h3 className="font-semibold">{title} · {groupEntries.length}</h3>
      <ul className="divide-y divide-border">{groupEntries.slice(0, limit).map(item => <li key={item.id} className="space-y-2 py-3 [overflow-wrap:anywhere]">
        <p className="font-medium">{REHEARSAL[item.kind].label} · <time dateTime={item.happenedOn}>{displayDate(item.happenedOn)}</time></p>
        <p className="text-sm text-muted-foreground">Práctica del día {item.dayNumber}{item.objective ? ' · ' + item.objective : ''}</p>
        <p className="whitespace-pre-line">{item.note}</p>
        {item.followUp && <div className="space-y-1 border-l-2 border-primary pl-3 text-sm">
          <p className="font-semibold">{item.closed ? 'Paso acordado' : item.followUp.date < today ? 'Seguimiento pendiente' : item.followUp.date === today ? 'Seguimiento de hoy' : 'Próximo seguimiento'} · <time dateTime={item.followUp.date}>{displayDate(item.followUp.date)}</time></p>
          <p>{item.followUp.action}</p>
        </div>}
        {item.closed ? <div className="text-sm"><p className="font-semibold">Resultado del seguimiento</p><p className="whitespace-pre-line">{item.closed.note}</p></div>
          : item.followUp && (closing === item.id ? <FollowUpForm onSave={note => finish(item, note)} onCancel={() => setClosing(null)} />
            : <Button type="button" variant="outline" onClick={() => { setClosing(item.id); setNotice('') }}>Registrar seguimiento realizado</Button>)}
      </li>)}</ul>
    </section>
  }
  return <section id={example ? undefined : 'mis-conversaciones'} aria-label="Mis conversaciones" className="scroll-mt-20 min-w-0 space-y-3 rounded-2xl border border-border bg-card p-5 sm:p-6">
    <h2><button type="button" disabled={!!capture || !!closing} aria-expanded={expanded} aria-controls={id} className="flex min-h-11 w-full items-center gap-2 text-left text-xl font-semibold"
      onClick={() => { if (capture) onClear(); setOpen(!expanded); setNotice(''); setClosing(null) }}><MessagesSquare aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />Mis conversaciones
      <ChevronDown aria-hidden="true" className={'ml-auto h-5 w-5 shrink-0 ' + (expanded ? 'rotate-180' : '')} />
    </button></h2>
    <div hidden={!expanded} id={id} className="space-y-4">
      {capture && <ConversationForm key={capture.sourceId + capture.kind} capture={capture} today={today} example={example} onSave={save} onCancel={() => { setOpen(true); onClear() }} />}
      {notice && <p tabIndex={-1} ref={receipt} role="status" className="text-sm">{notice}</p>}
      {error ? <div role="alert">No pudimos cargar tus conversaciones. <Button type="button" variant="outline" onClick={() => setRevision(n => n + 1)}>Actualizar conversaciones</Button></div>
        : !loaded ? <p role="status" className="text-sm">Cargando conversaciones…</p> : <>
          {!entries.length && !capture && <p className="text-sm text-muted-foreground">Cuando tengas una entrevista o conversación de ascenso, abre la práctica que usaste en tu historial para registrar qué ocurrió.</p>}
          {group('Seguimientos por hacer', pending)}{group('Conversaciones sin seguimiento pendiente', past)}
          {Math.max(pending.length, past.length) > limit && <Button type="button" variant="outline" onClick={() => setLimit(n => n + 4)}>Ver más conversaciones</Button>}
        </>}
    </div>
  </section>
}
