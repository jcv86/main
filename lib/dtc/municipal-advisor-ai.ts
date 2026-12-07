import { answerAdvisor, type AdvisorAnswer, type AdvisorLine } from './municipal-advisor'
import { advisorIntent } from './municipal-advisor-intent'
import type { BriefItem, Casebook, CaseEvent } from './municipal-casebook'
import { displayDay } from './municipal-office'
import { actionDetails, interventionCatalog } from './municipal-interventions'

// Only closed categories and temporary references go to the model. The parallel source map stays on the server.
const techniques = {
  aislar_obstaculo: 'Identifiquen juntos el primer paso que se trabó. Pide un ejemplo y acuerden qué parte resolver en esta sesión.',
  apoyo_gradual: 'Modela un paso con un ejemplo sencillo. Luego invita a la persona a repetirlo sin ayuda y a explicar qué le resultó útil.',
  confirmar_interes: 'Comprueba que la solicitud siga vigente antes de acordar una gestión. Pregunta qué resultado espera la persona.',
  dividir_tarea: 'Dividan el compromiso en dos entregas pequeñas. Acuerden cuál puede mostrar primero y qué apoyo necesita para la segunda.',
  practicar_evidencia: 'Ensayen juntos la tarea con un ejemplo distinto. Pide que explique el procedimiento y muestre el resultado acordado.',
  verificar_entrega: 'Pide ver la entrega y cómo la preparó. Confirma el avance solo después de revisar la evidencia.',
  verificar_resultado: 'Pregunta qué ocurrió dentro del plazo y qué evidencia permite confirmarlo. Mantén el resultado sin confirmar si faltan antecedentes.',
  revisar_alternativa: 'Comparen la alternativa propuesta con lo que la persona ya intentó. El orientador debe aprobar cualquier ajuste.',
  acordar_condiciones: 'Antes de aprobar la propuesta, acuerden una fecha viable, quién prestará apoyo y qué señal mostrará un avance.',
  coordinar_ejecucion: 'Confirmen cuándo realizarán la acción aprobada. Registra su ejecución solo después de llevarla a cabo.',
  revisar_avance: 'Revisa qué cambió desde el último contacto y pide una evidencia concreta. Acuerden el próximo paso y su fecha.',
  acordar_contacto: 'Pregunta qué horario y canal autorizado le acomodan. Acuerden cómo retomar el contacto si el primer intento no resulta.',
  verificar_permanencia: 'Confirma si continuaba en el mismo empleo en el hito indicado. Distingue la falta de respuesta del término del empleo.',
  rescatar_aprendizaje: 'Pregunta qué facilitó o dificultó el resultado y qué conviene ajustar. Evita atribuirlo a una sola causa.',
  conectar_experiencia: 'Pide un ejemplo de una tarea que pueda explicar en una postulación y qué resultado puede mostrar.',
  revisar_trayectoria: 'Revisen lo ocurrido en esta etapa y qué información conviene confirmar antes de tomar otra decisión.',
  reconocer_cierre: 'Respeta el cierre registrado. Revisa únicamente los controles o resultados que sigan pendientes.',
}
type Technique = keyof typeof techniques
const choices: Record<string, Technique[]> = {
  help: ['aislar_obstaculo', 'apoyo_gradual'], portal: ['confirmar_interes'],
  agreement: ['dividir_tarea', 'practicar_evidencia'], delivery: ['verificar_entrega'],
  waiting: ['verificar_resultado'], approved: ['coordinar_ejecucion'],
  review: ['revisar_alternativa', 'acordar_condiciones'], follow: ['revisar_avance', 'acordar_contacto'],
  retention: ['verificar_permanencia'], result: ['rescatar_aprendizaje'], milestone: ['revisar_trayectoria'],
  profile: ['conectar_experiencia'], closed: ['reconocer_cierre'],
}
type Source = { ref: string; kind: string; timing: string; options: string[] }
type Evidence = { item: BriefItem; event: CaseEvent }
type Payload = { question: string[]; previous: string[]; sources: Source[] }
export type AdvisorContext = { payload: Payload; evidence: Map<string, Evidence>; code: string }

function supports(kind: string, e: CaseEvent) {
  switch (kind) {
    case 'help': return e.kind === 'support' && e.id.startsWith('portal-')
    case 'portal': return e.id.startsWith('portal-') && !e.id.startsWith('portal-review-')
    case 'agreement': case 'delivery': return e.kind === 'agreement'
    case 'waiting': return e.id.startsWith('int-') || e.id.startsWith('result-')
    case 'approved': return e.id.startsWith('plan-') && e.title === 'Paso aprobado'
    case 'review': return e.kind !== 'team'
    case 'follow': return e.id === 'intake' || e.id.startsWith('history-')
    case 'retention': return e.id.startsWith('retention-') || e.title === 'Contratación confirmada'
    case 'result': return e.id.startsWith('result-')
    case 'milestone': case 'closed': return e.kind === 'career' || e.kind === 'result' || e.kind === 'agreement'
    case 'profile': return e.kind === 'profile'
    default: return false
  }
}

export function advisorContext(book: Casebook, today: string, question: string, previousQuestion = ''): AdvisorContext | null {
  const terms = advisorIntent(question)
  if (!terms.length) return null
  const local = answerAdvisor(book, today, question)
  if (['scope', 'readonly', 'evidence', 'dates'].includes(local.topic)) return null
  // A simple lookup is already answered exactly by the local engine.
  if (terms.length === 1 && !['plan', 'interview', 'clarify'].includes(local.topic)) return null
  const previous = previousQuestion && answerAdvisor(book, today, previousQuestion).topic !== 'scope'
    ? advisorIntent(previousQuestion) : []
  const payload: Payload = { question: terms, previous, sources: [] }
  const evidence = new Map<string, Evidence>()
  const events = new Map(book.events.filter(e => e.day <= today).map(e => [e.id, e]))
  const seen = new Set<string>()
  const open = book.state === 'En orientación'
  function add(item: BriefItem, kind = item.kind as string) {
    const e = item.eventId && events.get(item.eventId)
    if (!e || seen.has(e.id) || !supports(kind, e) || payload.sources.length >= 12) return
    if (!open && !['waiting', 'retention', 'closed', 'portal'].includes(kind)) return
    const timing = !item.date ? 'sin plazo' : item.date < today ? 'vencido' : item.date === today ? 'hoy' : 'próximo'
    const ref = 'E' + (payload.sources.length + 1)
    payload.sources.push({ ref, kind, timing, options: [...choices[kind]] })
    evidence.set(ref, { item, event: e })
    seen.add(e.id)
  }
  for (const item of book.summary) {
    if (!open && (item.kind === 'milestone' || (item.kind === 'retention' && !item.date))) add(item, 'closed')
    else if (item.kind !== 'dismissed') add(item)
  }
  for (const item of book.pending ?? []) add(item)
  const profile = book.events.find(e => e.day <= today && e.id.startsWith('profile-'))
  if (profile && book.skills.length) add({ label: 'Competencia declarada', text: book.skills[0], eventId: profile.id, target: 'people' }, 'profile')
  if (!payload.sources.length || (book.summary.some(s => s.kind === 'help') && !payload.sources.some(s => s.kind === 'help'))) return null
  return { code: book.code, payload, evidence }
}

function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k => Object.prototype.hasOwnProperty.call(value, k))
}

// Facts, dates, actions and navigation always come from the original record. Never interpolate model prose here.
export function validateStrategy(ctx: AdvisorContext, output: unknown): AdvisorAnswer | null {
  if (!exact(output, ['steps']) || !Array.isArray(output.steps)) return null
  const { sources } = ctx.payload
  if (!sources.length || output.steps.length < Math.min(2, sources.length) || output.steps.length > 5) return null
  const seen = new Set<string>()
  const lines: AdvisorLine[] = []
  for (const step of output.steps) {
    if (!exact(step, ['ref', 'option']) || typeof step.ref !== 'string' || typeof step.option !== 'string') return null
    const source = sources.find(s => s.ref === step.ref)
    const entry = ctx.evidence.get(step.ref)
    if (!entry || !source || seen.has(step.ref) || !supports(source.kind, entry.event) ||
      !source.options.includes(step.option) || !choices[source.kind].includes(step.option as Technique)) return null
    seen.add(step.ref)
    const { item, event } = entry
    const fact = item.text + (item.date ? ' · ' + displayDay(item.date) : '')
    const practice = item.kind === 'review' && item.action && item.need
      ? ' ' + actionDetails[item.action] + ' Si se realiza, revisen en siete días la meta «' + interventionCatalog[item.need].goal + '».' : ''
    lines.push({ label: (lines.length + 1) + ' · ' + item.label, text: fact + '\n' + techniques[step.option as Technique] + practice,
      eventId: event.id, target: item.target })
  }
  if (sources.some(s => s.kind === 'help' && !seen.has(s.ref))) return null
  return { code: ctx.code, topic: 'strategy', title: 'Estrategia sugerida para revisar', lines,
    followUps: ['Prepara la entrevista de seguimiento', '¿Qué está pendiente?', '¿En qué antecedentes te basas?'] }
}

// Model-written questions are optional. Permit only open invitations, never statements about the person.
const questionWords = new Set((
  'qué cómo cuál cuándo dónde de el la los las en tu tus te ti una un para a con por y o al del que si lo se más hoy juntos juntas ' +
  'este esta ese esa otra otro primer primera siguiente próximo próxima paso pasos parte tarea proceso avance avances objetivo meta ' +
  'dificultad obstáculo apoyo ayuda cambio alternativa opción horario canal contacto seguimiento acuerdo compromiso plazo fecha ' +
  'resultado ejemplo experiencia habilidad competencia práctica evidencia entrega empleo trabajo postulación entrevista taller capacitación ' +
  'necesitas necesitarías gustaría prefieres preferirías parece parecería serviría ayudaría facilitaría resulta resultaría útil mejor viable ' +
  'podrías podríamos podemos quieres propones crees sería harías haríamos tienes sientes cómodo cómoda fácil ' +
  'hacer dar empezar comenzar avanzar seguir continuar retomar resolver abordar preparar practicar probar cambiar revisar verificar ' +
  'mostrar presentar compartir explicar demostrar comprobar lograr completar acordar elegir definir mejorar comunicar contactar organizar ' +
  'evaluar comparar realizar intentar identificar aplicar recibir confirmar volver adaptar enfrentar superar aprender primero ahora'
).split(' '))

export function safeCoachingQuestion(value: string) {
  if (value.length > 150 || !/^¿(Qué|Cómo|Cuál|Cuándo|Dónde|En qué|De qué) [a-záéíóúñü ]+\?$/.test(value)) return false
  const words = value.slice(1, -1).toLowerCase().split(' ')
  return words.length >= 4 && words.every(w => questionWords.has(w))
}

export function groundedGeneration(ctx: AdvisorContext, result: { steps: { ref: string; option: string; question: string }[] }) {
  const answer = validateStrategy(ctx, { steps: result.steps.map(({ ref, option }) => ({ ref, option })) })
  if (!answer) return null
  const used = new Set<string>()
  for (const [i, step] of result.steps.entries()) {
    if (step.question && safeCoachingQuestion(step.question) && !used.has(step.question) && step.option !== 'reconocer_cierre') {
      answer.lines[i].text += '\n' + step.question
      used.add(step.question)
    }
  }
  return answer
}
