import { useId, useMemo, useRef, useState } from 'react'
import { ArrowRight, MessageCircle, RotateCcw } from 'lucide-react'
import { askGenerativeAdvisor } from '@/app/municipal/advisor-actions'
import { answerAdvisor, type AdvisorAnswer } from '@/lib/dtc/municipal-advisor'
import type { Casebook, CaseEvent, CaseTarget } from '@/lib/dtc/municipal-casebook'
import { displayDay } from '@/lib/dtc/municipal-office'

type Props = {
  book: Casebook
  today: string
  aiScope?: { officeId: string; revision: number; userId: string }
  demoAI?: boolean
  open: (target: CaseTarget) => void
  showSource: (event: CaseEvent, button: HTMLButtonElement) => void
}
const starters = [
  '¿Qué está pendiente?',
  'Prepara la entrevista de seguimiento',
  'Propón un plan de atención',
  '¿Qué avances hay?',
]
const destinations = { people: 'Revisar ficha', plans: 'Revisar plan', interventions: 'Revisar intervenciones' }
const suggestion = 'min-h-11 max-w-full rounded-xl border border-teal-200/30 px-3 py-2 text-left font-semibold text-teal-100 hover:bg-teal-200/10'
const maxLength = 400
const demoQuestion = '¿Cómo abordar la solicitud de apoyo y preparar el próximo seguimiento?'
type Turn = { question: string; generated?: AdvisorAnswer; fallback?: string }

function unchangedSample(book: Casebook) {
  return book.code === 'OM-101' && book.events.length === 15 &&
    book.pending?.some(item => item.kind === 'help' && item.eventId === 'portal-d0000000-0000-4000-8000-000000000101') &&
    book.pending.some(item => item.kind === 'agreement' && item.eventId === 'history-5') &&
    book.pending.some(item => item.kind === 'review' && item.eventId === 'plan-c0000000-0000-4000-8000-000000000101')
}

function Reply({ question, generated, fallback, answer, sources, open, showSource }: Pick<Props, 'open' | 'showSource'> & Turn & {
  answer: AdvisorAnswer; sources: Map<string, CaseEvent>
}) {
  return (
    <article className="min-w-0 space-y-2">
      <p className="ml-auto w-fit max-w-[92%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-teal-200 px-4 py-2 font-semibold text-slate-950">
        <span className="sr-only">Tu pregunta. </span>{question}
      </p>
      <div className="rounded-2xl rounded-tl-sm bg-white px-4 py-4 text-slate-950 sm:px-5">
        <p className="mb-1 text-xs font-bold text-teal-800">{generated ? 'IA generativa · Referencias verificadas en la ficha' : 'Respuesta local'}</p>
        {fallback && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">{fallback}</p>}
        <h4 className="text-lg font-bold leading-6 tracking-tight">{answer.title}</h4>
        <ul className="mt-2 divide-y divide-slate-200">
          {answer.lines.map(({ text, eventId, target, label }, index) => {
            const source = eventId ? sources.get(eventId) : undefined
            return (
              <li key={index} className="py-3 last:pb-0">
                {label && <p className="mb-1 font-bold text-teal-900">{label}</p>}
                <p className="whitespace-pre-wrap text-base leading-6">{text}</p>
                {(source || target) && <div className="mt-1 flex flex-wrap items-center gap-x-5">
                  {source && <button type="button" onClick={e => showSource(source, e.currentTarget)}
                    className="min-h-11 min-w-0 scroll-mt-20 text-left text-sm font-semibold text-teal-800 underline underline-offset-4 hover:text-teal-950">
                    <span className="sr-only">Ver hito · </span>{source.title} · <time dateTime={source.day}>{displayDay(source.day)}</time>
                  </button>}
                  {target && <button type="button" onClick={() => open(target)}
                    className="inline-flex min-h-11 items-center gap-2 font-bold text-slate-800 hover:underline">
                    {destinations[target]}<ArrowRight aria-hidden size={15} />
                  </button>}
                </div>}
              </li>
            )
          })}
        </ul>
      </div>
    </article>
  )
}

export function MunicipalAdvisorChat(props: Props) {
  const { book, today, aiScope, demoAI } = props
  // A response belongs to exactly one staff session, office revision, case and day.
  const key = JSON.stringify([book.code, today, aiScope?.officeId, aiScope?.userId, aiScope?.revision, !!demoAI])
  return <Conversation key={key} {...props} />
}

function Conversation({ book, today, open, showSource, aiScope, demoAI }: Props) {
  const uid = useId()
  const input = useRef<HTMLTextAreaElement>(null)
  const latest = useRef<HTMLDivElement>(null)
  const active = useRef<symbol | null>(null)
  const [draft, setDraft] = useState('')
  const [questions, setQuestions] = useState<Turn[]>([])
  const [ai, setAi] = useState(false)
  const [busy, setBusy] = useState(false)
  const [stale, setStale] = useState('')
  const sources = useMemo(() => new Map(book.events.map(event => [event.id, event])), [book.events])
  const sample = !!demoAI && !aiScope && !!unchangedSample(book)
  const useAI = ai && (!!aiScope || sample)
  const turns = useMemo(() => {
    const replies: AdvisorAnswer[] = []
    for (const turn of questions) {
      replies.push(turn.generated ?? answerAdvisor(book, today, turn.question, replies.at(-1)))
    }
    return replies
  }, [book, today, questions])
  const answer = turns.at(-1)
  const suggestions = answer?.followUps.length ? answer.followUps : starters

  function clear() {
    active.current = null
    setBusy(false)
    setQuestions([])
    setDraft('')
    requestAnimationFrame(() => input.current?.focus())
  }

  async function ask(value: string) {
    const question = value.trim()
    if (active.current || stale || !question || question.length > maxLength) return
    const turn: Turn = { question }
    if (useAI) {
      if (!aiScope && (!sample || question !== demoQuestion)) return
      const request = Symbol()
      active.current = request
      setBusy(true)
      try {
        const previousQuestion = questions.at(-1)?.question
        const result = await askGenerativeAdvisor(aiScope
          ? { scope: aiScope, code: book.code, today, question, ...(previousQuestion && { previousQuestion }) }
          : { demo: true })
        if (active.current !== request) return
        if (result.source === 'stale') {
          clear()
          setStale(result.reason || 'La ficha cambió. Actualiza el panel antes de continuar.')
          return
        }
        if (result.source === 'local') turn.fallback = result.reason
        else if (result.answer.code === book.code && result.answer.lines.length &&
          result.answer.lines.every(line => !!line.eventId && sources.has(line.eventId)) &&
          (aiScope || (demoAI && unchangedSample(book)))) {
          turn.generated = result.answer
        } else turn.fallback = 'No se pudieron comprobar todas las referencias. Se usó la consulta local.'
      } catch {
        if (active.current !== request) return
        turn.fallback = 'No fue posible consultar la IA. Se usó la consulta local.'
      } finally {
        if (active.current === request) {
          active.current = null
          setBusy(false)
        }
      }
    }
    setQuestions(previous => [...previous, turn])
    if (value === draft) setDraft('')
    requestAnimationFrame(() => {
      latest.current?.focus({ preventScroll: true })
      latest.current?.scrollIntoView({ block: 'nearest' })
    })
  }

  return (
    <section aria-labelledby={uid} className="min-w-0 space-y-4 rounded-2xl border border-teal-200/25 bg-[#101e34] p-4 text-sm leading-6 text-white [overflow-wrap:anywhere] sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h3 id={uid} className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
          <MessageCircle aria-hidden size={21} className="shrink-0 text-teal-200" />Asistente del orientador
        </h3>
        {(questions.length > 0 || draft || busy) && <button type="button" className="inline-flex min-h-11 items-center gap-2 font-semibold text-teal-200 hover:underline"
          onClick={clear}>
          <RotateCcw aria-hidden size={15} />Borrar conversación
        </button>}
      </div>
      <p className="text-slate-300" id={uid + '-info'}>
        Consulta solo el expediente de <strong className="text-white">{book.code}</strong>. La conversación se borra al salir o actualizar la ficha. Las consultas no modifican los registros.
      </p>
      {(aiScope || sample) && <div className="space-y-3">
        <div role="group" aria-label="Modo de consulta" className="inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-slate-950/50 p-1">
          {['Consulta local', 'IA generativa'].map((mode, index) => (
            <button key={mode} type="button" disabled={busy || !!stale} aria-pressed={useAI === !!index}
              className="min-h-11 rounded-lg px-3 font-semibold text-slate-200 aria-pressed:bg-teal-200 aria-pressed:text-slate-950 disabled:opacity-60"
              onClick={() => setAi(index === 1)}>{mode}</button>
          ))}
        </div>
        {useAI && <p className="rounded-xl bg-white/5 px-4 py-3 text-sm text-slate-200">
          {sample ? 'La demostración usa una pregunta fija y datos ficticios.' :
            'El servidor procesa la pregunta y comparte con OpenAI solo categorías, términos de orientación permitidos y plazos relativos. El texto libre y los identificadores quedan fuera de ese envío.'}
          {' '}Verifica las sugerencias con la persona antes de decidir.
        </p>}
      </div>}
      {stale && <p role="alert" className="rounded-xl bg-amber-100 p-3 text-amber-950">{stale}</p>}
      {turns.length > 1 && <details className="min-w-0 rounded-xl border border-white/15 px-3">
        <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-teal-200">
          {turns.length === 2 ? 'Ver la consulta anterior' : 'Ver las ' + (turns.length - 1) + ' consultas anteriores'}
        </summary>
        <div className="space-y-5 pb-3">
          {turns.slice(0, -1).map((turn, i) => <Reply key={i} answer={turn} {...questions[i]} sources={sources} open={open} showSource={showSource} />)}
        </div>
      </details>}
      {answer && <div key={questions.length} ref={latest} tabIndex={-1} role="region" aria-label={'Respuesta · ' + answer.title}
        className="min-w-0 scroll-mt-20 rounded-2xl focus-visible:outline focus-visible:outline-offset-4 focus-visible:outline-teal-200">
        <Reply answer={answer} {...questions[questions.length - 1]} sources={sources} open={open} showSource={showSource} />
      </div>}
      {busy && <p role="status" className="font-semibold text-teal-200">Preparando la respuesta y comprobando las fuentes…</p>}
      {useAI && sample ? <button type="button" className={suggestion} disabled={busy || !!stale}
        onClick={() => void ask(demoQuestion)}>{demoQuestion}</button> : <fieldset disabled={busy || !!stale} className="min-w-0 space-y-4">
        <div role="group" aria-label={answer ? 'Continuar la conversación' : 'Consultas frecuentes'} className="flex flex-wrap gap-2">
          {suggestions.map(question => <button key={question} type="button" className={suggestion} onClick={() => void ask(question)}>{question}</button>)}
        </div>
        <form className="min-w-0 space-y-2" onSubmit={event => { event.preventDefault(); void ask(draft) }}>
          <label className="block font-semibold" htmlFor={uid + '-ask'}>{answer ? 'Continúa la conversación' : 'Pregunta sobre esta persona'}</label>
          <div className="flex min-w-0 flex-wrap items-end gap-2 rounded-xl border border-white/25 bg-slate-950/40 p-2 focus-within:border-teal-200">
            <textarea ref={input} id={uid + '-ask'} aria-describedby={uid + '-info'} autoComplete="off" spellCheck={false} rows={2}
              placeholder="¿Qué acordamos en la última atención?" maxLength={maxLength} value={draft}
              className="min-h-14 min-w-0 flex-1 basis-64 resize-y bg-transparent px-2 py-1 text-base leading-6 text-white outline-none placeholder:text-slate-400"
              onChange={event => setDraft(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  if (!event.repeat) event.currentTarget.form?.requestSubmit()
                }
              }} />
            <button type="submit" disabled={!draft.trim()} className="ml-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-teal-200 px-4 font-bold text-slate-950 hover:bg-teal-100 disabled:opacity-50">
              Consultar<ArrowRight size={16} aria-hidden />
            </button>
          </div>
          <div className="flex flex-wrap justify-between gap-x-3 text-xs leading-5 text-slate-300">
            <span>Evita ingresar nombres, RUT o datos de contacto.</span>
            <span className="tabular-nums">{draft.length} / {maxLength}</span>
          </div>
        </form>
      </fieldset>}
    </section>
  )
}
