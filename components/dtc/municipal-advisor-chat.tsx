import { useId, useMemo, useRef, useState } from 'react'
import { ArrowRight, MessageCircle, RotateCcw } from 'lucide-react'
import { answerAdvisor, type AdvisorAnswer } from '@/lib/dtc/municipal-advisor'
import type { Casebook, CaseEvent, CaseTarget } from '@/lib/dtc/municipal-casebook'
import { displayDay } from '@/lib/dtc/municipal-office'

type Props = {
  book: Casebook
  today: string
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

function Reply({ question, answer, sources, open, showSource }: Pick<Props, 'open' | 'showSource'> & {
  question: string; answer: AdvisorAnswer; sources: Map<string, CaseEvent>
}) {
  return (
    <article className="min-w-0 space-y-2">
      <p className="ml-auto w-fit max-w-[92%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-teal-200 px-4 py-2 font-semibold text-slate-950">
        <span className="sr-only">Tu pregunta. </span>{question}
      </p>
      <div className="rounded-2xl rounded-tl-sm bg-white px-4 py-4 text-slate-950 sm:px-5">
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
  return <Conversation key={props.book.code} {...props} />
}

function Conversation({ book, today, open, showSource }: Props) {
  const uid = useId()
  const input = useRef<HTMLTextAreaElement>(null)
  const latest = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState('')
  const [questions, setQuestions] = useState<string[]>([])
  const sources = useMemo(() => new Map(book.events.map(event => [event.id, event])), [book.events])
  // Store questions only. Rebuild all turns against one revision so sources and follow-ups stay in sync.
  const turns = useMemo(() => {
    const replies: AdvisorAnswer[] = []
    for (const question of questions) replies.push(answerAdvisor(book, today, question, replies.at(-1)))
    return replies
  }, [book, today, questions])
  const answer = turns.at(-1)
  const suggestions = answer?.followUps.length ? answer.followUps : starters

  function ask(value: string) {
    const question = value.trim()
    if (!question || question.length > maxLength) return
    setQuestions(previous => [...previous, question])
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
        {(questions.length > 0 || draft) && <button type="button" className="inline-flex min-h-11 items-center gap-2 font-semibold text-teal-200 hover:underline"
          onClick={() => { setQuestions([]); setDraft(''); input.current?.focus() }}>
          <RotateCcw aria-hidden size={15} />Borrar conversación
        </button>}
      </div>
      <p className="text-slate-300" id={uid + '-info'}>
        Consulta solo el expediente de <strong className="text-white">{book.code}</strong>. Las respuestas se actualizan con la ficha.
        La conversación se borra al salir y no modifica los registros.
      </p>
      {turns.length > 1 && <details className="min-w-0 rounded-xl border border-white/15 px-3">
        <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-teal-200">
          {turns.length === 2 ? 'Ver la consulta anterior' : 'Ver las ' + (turns.length - 1) + ' consultas anteriores'}
        </summary>
        <div className="space-y-5 pb-3">
          {turns.slice(0, -1).map((turn, i) => <Reply key={i} answer={turn} question={questions[i]} sources={sources} open={open} showSource={showSource} />)}
        </div>
      </details>}
      {answer && <div key={questions.length} ref={latest} tabIndex={-1} role="region" aria-label={'Respuesta · ' + answer.title}
        className="min-w-0 scroll-mt-20 rounded-2xl focus-visible:outline focus-visible:outline-offset-4 focus-visible:outline-teal-200">
        <Reply answer={answer} question={questions[questions.length - 1]} sources={sources} open={open} showSource={showSource} />
      </div>}
      <div role="group" aria-label={answer ? 'Continuar la conversación' : 'Consultas frecuentes'} className="flex flex-wrap gap-2">
        {suggestions.map(question => <button key={question} type="button" className={suggestion} onClick={() => ask(question)}>{question}</button>)}
      </div>
      <form className="min-w-0 space-y-2" onSubmit={event => { event.preventDefault(); ask(draft) }}>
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
    </section>
  )
}
