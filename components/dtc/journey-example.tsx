'use client'

import { useEffect, useState } from 'react'
import { ReviewAgenda, ReviewReceipt } from '@/components/journey/goal-review'
import { ConversationBook } from '@/components/journey/conversation-book'
import type { CaptureSource, ConversationEntry } from '@/lib/a2/conversation-log'
import { PracticeHistoryList } from '@/components/journey/practice-history'
import type { GoalAssessment, PracticeHistoryEntry } from '@/lib/a2/goal-review'
import { GoalGuidance } from '@/components/journey/goal-guidance'
import { goalPlanContent, type DayGoal, type GoalPlan, type SuggestedStep } from '@/lib/a2/goal-plan'
import { PlanEditor } from '@/components/journey/plan-editor'
import { Button } from '@/components/ui/button'
import { JourneyNextStep } from '@/components/journey/journey-next-step'
import { buildJourneyFlow, type FlowInput } from '@/lib/journey/flow'

const firstVisit: FlowInput = {
  profile: {}, access: { a1: true, a2: false, a3: false, a4: false },
  currentModule: 'A1', highestA2DayUnlocked: 1,
  completedA2Days: [], completedA3Modules: [], a3RouteClosed: false,
}

const firstWeek: FlowInput = {
  ...firstVisit,
  profile: {
    onboarding_conozcamonos_1_completed: true, a1_cerebral_intro_seen: true, a1_cerebral_completed: true,
    conozcamonos_2_completed: true, a1_report_seen: true, a2_intro_seen: true, camino_foco: 'profesional',
  },
  access: { ...firstVisit.access, a2: true, a3: true },
  currentModule: 'A2', highestA2DayUnlocked: 7, completedA2Days: [1, 2, 3, 4, 5, 6],
}

type Example = { label: string; flow: ReturnType<typeof buildJourneyFlow>; goal?: string }
const interviewGoal = 'Quiero preparar mi entrevista para un cargo de analista de proyectos.'
const promotionGoal = 'Quiero pedir un ascenso y conversar con mi jefatura sobre nuevas responsabilidades.'
const professionalFlow = buildJourneyFlow(firstWeek)
const examples: Example[] = [
  { label: 'Primer ingreso', flow: buildJourneyFlow(firstVisit) },
  { label: 'Preparar una entrevista', flow: professionalFlow, goal: interviewGoal },
  { label: 'Buscar un ascenso', flow: professionalFlow, goal: promotionGoal },
  { label: 'Crear un hábito', flow: buildJourneyFlow({ ...firstWeek, profile: { ...firstWeek.profile, camino_foco: 'persona' } }), goal: 'Quiero crear el hábito de reservar tiempo para aprender cada semana.' },
  { label: 'Revisar mi avance', flow: professionalFlow },
  { label: 'Ver mi historial', flow: professionalFlow },
]

const exampleReview: GoalAssessment = {
  sourceId: '00000000-0000-4000-8000-000000000003', progress: 'partial', action: 'Ensayar dos respuestas para mi entrevista de analista.',
  observation: 'Grabé la primera respuesta. Al escucharla, vi que expliqué mi tarea y omití el resultado del proyecto.',
  nextStep: 'El martes volveré a grabarla incorporando el resultado antes de ensayar la segunda.',
}

const exampleStep: SuggestedStep = {
  sourceId: exampleReview.sourceId, dayNumber: 3, nextStep: exampleReview.nextStep,
  objective: interviewGoal, focus: 'interview',
}

const historyExample: PracticeHistoryEntry[] = [
  { day: 7, sourceId: 'example-7', objective: interviewGoal, action: exampleReview.nextStep, date: '2026-12-01', review: null, evidence: null },
  { day: 5, sourceId: 'example-5', objective: promotionGoal, action: 'Preparar dos logros para conversar con mi jefatura.',
    date: '2026-11-28', evidence: null, review: { progress: 'blocked', observation: 'Me faltó el dato de cierre del proyecto.',
      nextStep: 'Pediré el dato al equipo el lunes.' } },
  { day: 3, sourceId: exampleReview.sourceId, objective: interviewGoal, action: exampleReview.action, date: '2026-11-29',
    review: exampleReview, evidence: 'Guardé la primera grabación. Expliqué cómo coordiné al equipo para cerrar el proyecto. Me falta contrastar el resultado con el informe de cierre.' },
]

const exampleConversations: ConversationEntry[] = [{
  id: 'example-conversation', dayNumber: 3, sourceId: exampleReview.sourceId, kind: 'interview',
  objective: interviewGoal, happenedOn: '2026-11-27', note: 'En la entrevista me pidieron un ejemplo más detallado del cierre del proyecto.',
  followUp: { action: 'Enviar la ficha del proyecto que conversamos.', date: '2026-11-29' }, closed: null,
}]

function ExampleContinuation() {
  const [editing, setEditing] = useState(false)
  const [plan, setPlan] = useState<GoalPlan | null>(null)
  const context = { owner: exampleReview.sourceId, sourceId: null, plan, adjustment: null, declared: null, result: null }
  if (editing) return <PlanEditor day={7} context={context} continuation={exampleStep} onClose={() => setEditing(false)}
    save={async input => ({ plan: goalPlanContent(input, exampleStep), id: input.requestId })}
    onSaved={value => { setPlan(value); setEditing(false) }} submitLabel="Guardar en este ejemplo" />
  if (plan) return <div className="space-y-4 rounded-xl border border-border bg-card p-5">
    <p role="status" className="font-semibold">Plan del día 7 guardado en este ejemplo.</p>
    <GoalGuidance context={context} today="2026-11-29" />
    <Button type="button" variant="outline" onClick={() => setPlan(null)}>Volver a probar</Button>
  </div>
  return <div className="space-y-3"><ReviewReceipt value={exampleReview} />
    <Button type="button" onClick={() => setEditing(true)}>Preparar el día 7 con este paso</Button>
  </div>
}

export function JourneyExample() {
  const [selected, setSelected] = useState(0)
  const [capture, setCapture] = useState<CaptureSource | null>(null)
  const [showConversations, setShowConversations] = useState(false)
  const [showRehearsal, setShowRehearsal] = useState(false)
  const [showReview, setShowReview] = useState(false)
  useEffect(() => {
    function followLink() {
      const conversations = window.location.hash === '#mis-conversaciones'
      setShowConversations(conversations)
      const rehearsal = window.location.hash === '#ensayar-con-evidencia'
      setShowRehearsal(rehearsal)
      if (window.location.hash === '#continuar-mi-plan') {
        setSelected(examples.findIndex(item => item.label === 'Revisar mi avance'))
        setShowReview(true)
      } else if (window.location.hash === '#historial-de-objetivos' || rehearsal || conversations) {
        setSelected(examples.findIndex(item => item.label === 'Ver mi historial'))
        setShowReview(false)
      }
    }
    followLink()
    window.addEventListener('hashchange', followLink)
    return () => window.removeEventListener('hashchange', followLink)
  }, [])
  const example = examples[selected]
  const context: DayGoal | null = example.goal ? { declared: { source: 'Conozcámonos 2', text: example.goal }, plan: null, adjustment: null, result: null } : null
  return (
    <section id="ejemplo-de-recorrido" aria-labelledby="ejemplo-titulo" className="scroll-mt-20 space-y-6">
      <div className="max-w-3xl">
        <h2 id="ejemplo-titulo" className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">Así cambia tu siguiente paso</h2>
        <p className="mt-3 leading-relaxed text-muted-foreground">Compara dos casos ficticios en el día 7. Quien prepara una entrevista y quien busca un ascenso tienen seis días completados y el mismo acceso. Mira qué práctica se sugiere para cada objetivo.</p>
      </div>
      <div id="historial-de-objetivos" role="group" aria-label="Elegir ejemplo" className="scroll-mt-20 flex flex-wrap gap-2">
        {examples.map(({ label }, index) => (
          <button key={label} type="button" aria-pressed={selected === index} onClick={() => { setSelected(index); setShowReview(false); setShowRehearsal(false); setShowConversations(false); setCapture(null) }}
            className="min-h-11 rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-ring aria-pressed:bg-secondary">
            {label}
          </button>
        ))}
      </div>
      <div id="continuar-mi-plan" className="scroll-mt-20 space-y-4">
        <div id="ensayar-con-evidencia" className="scroll-mt-20">{example.label === 'Ver mi historial' ? <section aria-label="Historial de mis objetivos" className="scroll-mt-20 space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h3 className="text-xl font-semibold">Historial de mis objetivos</h3>
          <PracticeHistoryList key={String(showRehearsal)} entries={historyExample} today="2026-11-29" example onRecord={next => setCapture(current => current ?? next)} initialRehearsal={showRehearsal ? exampleReview.sourceId : undefined} />
        </section> : <JourneyNextStep flow={example.flow} example />}</div>
        <div id="mis-conversaciones" className="scroll-mt-20">{example.label === 'Ver mi historial' && <ConversationBook key={String(showConversations)}
          capture={capture} onClear={() => setCapture(null)} today="2026-11-29" exampleEntries={exampleConversations} initialOpen={showConversations} />}</div>
        {example.label === 'Revisar mi avance' && <div className="space-y-3">
          <p className="text-sm text-muted-foreground">En este ejemplo estás en el día 7. Hoy toca revisar una acción que elegiste el día 3.</p>
          {showReview ? <ExampleContinuation /> :
            <ReviewAgenda items={[{ day: 3, sourceId: exampleReview.sourceId, action: exampleReview.action, date: '2026-11-29' }]} today="2026-11-29" onSelect={() => setShowReview(true)} />}
        </div>}
        {context && <div className="rounded-xl border border-border bg-card p-5 sm:p-6"><GoalGuidance context={context} today="" /></div>}
      </div>
    </section>
  )
}
