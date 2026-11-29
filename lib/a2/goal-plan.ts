import { z } from 'zod'
import { answerText, record } from '../a1/individual-evidence'
import { A2_BARRIERS, readAdjustmentContent } from './practice-adjustment'

export const GOAL_FOCUS = {
  interview: { label: 'Preparar una entrevista', prompt: 'Elige una pregunta del cargo y ensaya tu respuesta con un ejemplo real.', evidence: 'Una respuesta grabada o escrita y una mejora que harías al repetirla.' },
  promotion: { label: 'Crecer en mi organización', prompt: 'Elige una responsabilidad que quieres asumir y prepara una conversación con tu jefatura.', evidence: 'Un logro que puedas respaldar y la pregunta que llevarás a esa conversación.' },
  exploration: { label: 'Explorar un cambio laboral', prompt: 'Compara dos opciones de trabajo usando un criterio que sea importante para ti.', evidence: 'Las dos opciones, tu criterio y una duda que necesitas resolver.' },
  habit: { label: 'Desarrollar un hábito', prompt: 'Elige una situación que se repita esta semana y prueba un cambio pequeño cuando ocurra.', evidence: 'Una nota de lo que intentaste y qué pasó en esa situación.' },
  other: { label: 'Trabajar otro objetivo', prompt: 'Elige un resultado pequeño que dependa de ti y que puedas revisar esta semana.', evidence: 'Algo que puedas volver a mirar para saber qué cambió.' },
} as const
export type GoalFocus = keyof typeof GOAL_FOCUS

// Suggestions are tentative. Mixed goals and negations need the person's choice.
export function suggestFocus(goal: string): GoalFocus {
  const text = goal.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (/\b(no|sin|evitar|dejar de|descartar)\b/.test(text)) return 'other'
  const patterns: [GoalFocus, RegExp][] = [
    ['interview', /\bentrevistas?\b/],
    ['promotion', /\b(ascens[oa]s?|ascender|promocion interna|promocionarme)\b/],
    ['exploration', /\b(cambiar (de )?(trabajo|carrera|rubro)|explorar (roles|cargos)|cambio laboral)\b/],
    ['habit', /\b(habitos?|rutinas?)\b/],
  ]
  const matches = patterns.filter(([, pattern]) => pattern.test(text))
  return matches.length === 1 ? matches[0][0] : 'other'
}

const planFields = z.object({
  dayNumber: z.number().int().min(1).max(90), outcome: z.literal('plan'),
  objective: z.string().trim().min(1).max(500),
  focus: z.enum(['interview', 'promotion', 'exploration', 'habit', 'other']),
  nextAction: z.string().trim().min(1).max(2000), cue: z.string().trim().min(1).max(500),
  evidence: z.string().trim().min(1).max(1000), reviewDate: z.iso.date(),
})
const originFields = z.object({ sourceId: z.uuid(), dayNumber: z.number().int().min(1).max(90), nextStep: z.string().trim().min(1).max(1000) })
export type PlanOrigin = z.infer<typeof originFields>
export type SuggestedStep = PlanOrigin & { objective?: string; focus?: GoalFocus }
const storedPlan = planFields.extend({ origin: originFields.optional() })
export const goalPlanSchema = planFields.extend({
  requestId: z.uuid(), expectedOwner: z.uuid(), fromReview: z.uuid().optional(), editOf: z.uuid().optional(), startEmpty: z.literal(true).optional(),
}).strict().refine(input => [input.fromReview, input.editOf, input.startEmpty].filter(Boolean).length <= 1)
export type GoalPlan = z.infer<typeof storedPlan>
export function goalPlanContent(input: GoalPlan, origin?: PlanOrigin) {
  return { version: 1, ...planFields.parse(input), ...(origin ? { origin: originFields.parse(origin) } : {}) }
}

export type DeclaredGoal = { text: string; source: 'Conozcámonos 1' | 'Conozcámonos 2' }
export function declaredGoal(c1: unknown, c2: unknown): DeclaredGoal | null {
  const second = answerText(record(c2)['1'])
  if (second) return { text: second, source: 'Conozcámonos 2' }
  const first = answerText(record(c1)['4'])
  return first ? { text: first, source: 'Conozcámonos 1' } : null
}

type StoredEntry = { content: unknown; created_at: string }
export type GoalReview = { nextAction: string; reviewDate: string; barrier: string }
export type DayGoal = { declared: DeclaredGoal | null; plan: GoalPlan | null; adjustment: GoalReview | null; result: { evidence: string } | null }
export function readStoredPlan(content: unknown): GoalPlan | null {
  try {
    const raw = typeof content === 'string' ? JSON.parse(content) : content
    const parsed = storedPlan.extend({ version: z.literal(1) }).safeParse(raw)
    return parsed.success ? storedPlan.parse(parsed.data) : null
  } catch { return null }
}
export function dayGoal(declared: DeclaredGoal | null, planRow?: StoredEntry | null, adjustmentRow?: StoredEntry | null, completion?: { submission: unknown; completed_at: string } | null): DayGoal {
  const plan = readStoredPlan(planRow?.content)
  const recentAdjustment = readAdjustmentContent(adjustmentRow?.content)
  const adjustment = recentAdjustment && { nextAction: recentAdjustment.nextAction, reviewDate: recentAdjustment.reviewDate, barrier: A2_BARRIERS[recentAdjustment.barrier].label }
  const evidence = record(completion?.submission).evidence
  const result = completion?.completed_at ? { evidence: typeof evidence === 'string' ? evidence.trim().slice(0, 8000) : '' } : null
  return { declared, plan, adjustment, result }
}

export function planFeedback(input: Pick<GoalPlan, 'nextAction' | 'cue' | 'evidence'>): string[] {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/[.!?]+$/, '')
  const feedback: string[] = []
  if (/^(mejorar|avanzar|practicar|prepararme|aprender)( más| mejor)?$/.test(normalize(input.nextAction))) {
    feedback.push('¿Qué harás exactamente? Por ejemplo, elige la pregunta que ensayarás o la conversación que prepararás.')
  }
  if (/^(cuando pueda|cuando tenga tiempo|algún día|pronto|después)$/.test(normalize(input.cue))) {
    feedback.push('Elige una señal que puedas reconocer, como terminar una reunión o abrir tu agenda el lunes.')
  }
  if (/^(ver cómo me va|sentirme mejor|mejorar|el resultado|no sé)$/.test(normalize(input.evidence))) {
    feedback.push('¿Qué podrías volver a mirar? Una nota, un ensayo o una decisión escrita te permitirán comparar el resultado.')
  }
  return feedback
}

export function reviewLabel(date: string, today: string) {
  const formatted = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z'))
  if (date === today) return 'Hoy toca revisar tu avance'
  return date < today ? 'Revisión pendiente desde el ' + formatted : 'Próxima revisión el ' + formatted
}
