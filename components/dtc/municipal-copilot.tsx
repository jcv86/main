import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { suggestPractice } from '@/app/municipal/copilot-actions'
import { validPractice, type Practice } from '@/lib/dtc/municipal-copilot'
import { buildGuidance, type GuidanceAction } from '@/lib/dtc/municipal-guidance'
import { displayDay, dueDate, type Change, type Person, type Workshop } from '@/lib/dtc/municipal-office'
import { resources } from '@/lib/dtc/municipal-plan'
import type { Vacancy } from '@/lib/dtc/municipal-vacancies'

type Props = {
  initialSkill?: string
  person: Person
  vacancy: Vacancy
  workshops: Workshop[]
  today: string
  demo: boolean
  commit: (change: Change) => Promise<boolean>
  openPerson: (code: string) => void
}
const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white p-2 text-base font-normal text-slate-950 [color-scheme:light]'
const link = 'inline-flex min-h-11 items-center font-semibold text-teal-800 underline underline-offset-4'
const labels = { practice: 'Práctica sugerida', proof: 'Evidencia para revisar', training: 'Tema de capacitación' }

function AgreementForm({ action, person, vacancy, workshops, today, demo, commit }: Props & { action: GuidanceAction }) {
  const { skill, practice, proof, training } = action
  const workshop = workshops.find(w => w.id === action.workshopId)
  const [draft, setDraft] = useState<Practice>({ practice, proof, training })
  const [source, setSource] = useState<'base' | 'pending' | 'ai' | 'fallback'>('base')
  const [editing, setEditing] = useState(false)
  const [enroll, setEnroll] = useState(false)
  const [error, setError] = useState('')
  const agenda = dueDate(person)
  const [next, setNext] = useState(agenda >= today && agenda <= vacancy.deadline ? agenda : workshop?.date ?? vacancy.deadline)
  const pending = source === 'pending'

  async function adjust() {
    setSource('pending')
    const suggestion = await suggestPractice(vacancy.id, skill).catch(() => null)
    if (suggestion) setDraft(suggestion)
    setSource(suggestion ? 'ai' : 'fallback')
  }

  return (
    <form className="mt-3 space-y-3" onSubmit={async event => {
      event.preventDefault()
      setError('')
      if (!validPractice(draft)) {
        setEditing(true)
        setError('Revisa los tres textos. Usa entre 4 y 400 caracteres, sin enlaces ni datos de contacto.')
        return
      }
      const saved = await commit({ type: 'guidance', id: vacancy.id, code: person.code, next,
        agreement: { ...draft, skill, ...(enroll && workshop ? { workshopId: workshop.id } : {}) } })
      if (!saved) setError('No se guardó el acuerdo. Revisa el aviso del panel.')
    }}>
      <p className="font-medium">{action.question}</p>
      <p className="text-slate-700">Si ya domina esta competencia, actualiza su ficha. Si quiere reforzarla, revisen esta propuesta.</p>
      <div className="space-y-3 rounded-xl bg-white p-3">
        {(Object.keys(labels) as (keyof Practice)[]).map(key => editing
          ? <label key={key} className="block font-bold">{labels[key]}
              <textarea className={field} rows={3} required maxLength={400} value={draft[key]}
                onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
            </label>
          : <div key={key}><h5 className="font-bold text-teal-900">{labels[key]}</h5><p>{draft[key]}</p></div>)}
        <p role="status" className="text-xs leading-5 text-slate-600">
          {source === 'ai' ? 'Propuesta de IA para revisar con la persona.' : source === 'pending' ? 'Preparando una práctica para el cargo…'
            : source === 'fallback' ? 'La IA no pudo responder. Se mantiene la propuesta local.' : 'Propuesta local según la competencia por confirmar.'}
        </p>
        <div className="flex flex-wrap gap-x-4">
          {(!demo || (vacancy.id === 'bodega' && skill === 'Excel')) && !editing && source !== 'ai' &&
            <button type="button" className={link} disabled={pending} onClick={adjust}>Ajustar práctica con IA</button>}
          {source === 'ai' && !editing && <button type="button" className={link} onClick={() => {
            setDraft({ practice, proof, training })
            setSource('base')
          }}>Recuperar propuesta local</button>}
          <button type="button" disabled={pending} className={link} onClick={() => setEditing(!editing)}>{editing ? 'Ver propuesta' : 'Editar propuesta'}</button>
        </div>
      </div>
      {workshop ? <label className="flex items-start gap-3">
        <input type="checkbox" checked={enroll} className="mt-1 h-5 w-5 shrink-0 accent-teal-700" onChange={event => {
          setEnroll(event.target.checked)
          if (event.target.checked && next < workshop.date) setNext(workshop.date)
        }} />
        <span>Inscribir también en <strong>{workshop.title}</strong> · {displayDay(workshop.date)} · {workshop.capacity - workshop.enrolled.length} cupos</span>
      </label> : <p>Sin taller municipal disponible para esta competencia dentro del plazo.{' '}
        <a className={link} href={resources.courses.href} target="_blank" rel="noopener noreferrer">{resources.courses.label} ↗</a>
      </p>}
      <label className="block font-semibold">Revisar el acuerdo el
        <input type="date" required className={field} min={enroll && workshop ? workshop.date : today} max={vacancy.deadline}
          value={next} onChange={event => setNext(event.target.value)} />
      </label>
      <p className="text-xs leading-5 text-slate-600">Al guardar, la agenda de {person.code} cambiará del {displayDay(agenda)} al {next ? displayDay(next) : 'día que elijas'}. Omite datos personales.</p>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <button disabled={pending} className="min-h-11 rounded-xl bg-teal-800 px-4 py-2 font-bold text-white disabled:opacity-50">
        {enroll ? 'Guardar acuerdo e inscribir' : 'Guardar acuerdo'}
      </button>
    </form>
  )
}

export function MunicipalCopilot(props: Props) {
  const { person, vacancy, workshops, today, openPerson } = props
  const { focus, questions, actions } = buildGuidance(person, vacancy, workshops, today)
  const [selected, setSelected] = useState(props.initialSkill ?? '')
  const action = actions.find(a => a.skill === selected) ?? actions[0]
  const last = person.history.at(-1)
  return (
    <section className="mt-5 space-y-3 rounded-2xl border border-teal-200 bg-teal-50 p-4 text-sm leading-6">
      <h4 className="flex items-center gap-2 text-base font-bold text-teal-950"><Sparkles size={18} aria-hidden />Copiloto de orientación</h4>
      {last?.agreement ? <div role="status">
        <p><strong>Acuerdo vigente · {last.agreement.skill}</strong> · {last.vacancy}</p>
        <p>{last.agreement.practice}</p>
        <button className={link} onClick={() => openPerson(person.code)}>Ver acuerdo y seguimiento del {displayDay(last.next)}</button>
      </div> : <>
        <p className="font-medium">{focus}</p>
        <details open={!action}>
          <summary className="cursor-pointer font-semibold text-teal-900">Preguntas para orientar la conversación</summary>
          <ul className="ml-4 mt-2 list-disc space-y-2">{questions.map(q => <li key={q}>{q}</li>)}</ul>
        </details>
        {actions.length > 1 && <label className="block font-bold">Competencia por explorar
          <select className={field} value={action.skill} onChange={event => setSelected(event.target.value)}>
            {actions.map(a => <option key={a.skill}>{a.skill}</option>)}
          </select>
        </label>}
        {action ? <AgreementForm key={action.skill} {...props} action={action} />
          : <p>Todos los requisitos figuran en la ficha. Revisen un ejemplo concreto antes de decidir la derivación.</p>}
      </>}
    </section>
  )
}
