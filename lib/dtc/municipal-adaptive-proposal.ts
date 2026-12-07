import type { Proposal } from './municipal-adaptive'
import type { interventionEngine } from './municipal-intervention-engine'
import { interventionCatalog, type InterventionAction, type InterventionNeed } from './municipal-interventions'
import type { Person } from './municipal-office'
import type { PreventionSignal } from './municipal-prevention'

const initial: Record<Person['situation'], InterventionNeed> = {
  explore: 'commitment', cv: 'commitment', training: 'training', apply: 'vacancy', interview: 'vacancy', followup: 'support',
}

// Follow-up dates can roll forward without invalidating a decision on unchanged evidence.
function proposalKey(parts: unknown[]) {
  const value = JSON.stringify(parts)
  let a = 0x811c9dc5
  let b = 0x9e3779b9
  for (let i = 0; i < value.length; i++) {
    a = Math.imul(a ^ value.charCodeAt(i), 0x01000193)
    b = Math.imul(b ^ value.charCodeAt(i), 0x5bd1e995)
  }
  return 'ma-' + (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36)
}

export function proposeStep(
  person: Person, today: string, signals: PreventionSignal[], engine: ReturnType<typeof interventionEngine>,
): Proposal | undefined {
  const history = person.history.filter(e => e.day <= today).sort((a, b) => a.day.localeCompare(b.day))
  const last = history.at(-1)
  const next = last?.next ?? person.date
  if (person.created > today || !next || last?.outcome === 'closed' || last?.outcome === 'hired') return
  const index = last ? person.history.lastIndexOf(last) : -1
  const target = last?.agreement ? 'agreement-' + index : 'task-' + person.situation + '-' + history.length
  const portal = person.portalUpdates ?? []
  const updates = portal.filter(u => u.day <= today).sort((a, b) => a.day.localeCompare(b.day))
  const current = updates.filter(u => u.target === target && u.day >= (last?.day ?? person.created))
  const completed = current.find(u => u.kind === 'completed')
  const help = current.find(u => u.kind === 'help' && (!u.reviewed || u.reviewed > today))
  const interventions = (person.interventions ?? []).filter(row => row.day <= today)
  const active = new Set(interventions.filter(row => row.due >= today).map(row => row.need))
  const results = interventions.flatMap(row => row.result && row.result.day >= row.day &&
    row.result.day <= today && row.result.outcome !== 'unknown' ? [{ row, result: row.result }] : [])
    .sort((a, b) => a.result.day.localeCompare(b.result.day))
  const latest = results.at(-1)
  const resultDay = latest?.result.day ?? ''
  const reply = updates.at(-1)?.day ?? ''
  // A day alone cannot order events within the same visit. The captured lengths
  // identify entries appended after confirmation, even if a prior event was backdated.
  const afterResult = (day: string, position: number, count?: number) =>
    day > resultDay || (day === resultDay && count !== undefined && position >= count)
  const newEvent = !!last && afterResult(last.day, index, latest?.result.historyCount)
  const newUpdate = (update: typeof updates[number]) =>
    afterResult(update.day, portal.lastIndexOf(update), latest?.result.portalCount)
  const newReply = portal.some((u, i) => u.day <= today && afterResult(u.day, i, latest?.result.portalCount))
  const week = new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10)
  const goal = initial[person.situation]
  const goalAction = person.situation === 'interview' ? 'rehearsal' : person.situation === 'followup' ? 'checkin' : undefined
  const event = [index, last?.day, last?.outcome, last?.agreementResult, last?.vacancyId, next]

  function propose(need: InterventionNeed, source: Proposal['source'], reason: string, evidence: unknown[],
    preferred?: InterventionAction, due = next): Proposal | undefined {
    if (active.has(need)) return
    const { actions } = interventionCatalog[need]
    const learned = preferred ? null : engine.recommend(need, person.code).action
    const action = preferred ?? learned ?? actions[0]
    if (!actions.includes(action)) return
    const date = due < today ? today : due > week ? week : due
    const key = proposalKey([person.code, need, action, source, evidence])
    if (learned) reason += ' En otras fichas de la oficina esta alternativa tuvo una mayor proporción de logros para el mismo objetivo.'
    return { key, need, action, source, reason, date }
  }

  const helped = help && results.some(({ row, result }) => row.need === 'support' &&
    (result.day > help.day || (result.day === help.day && portal.lastIndexOf(help) < (result.portalCount ?? Infinity))))
  if (help && !completed && !active.has('support') && !helped) {
    return propose('support', 'obstacle', 'La persona pidió apoyo para la tarea vigente y el aviso sigue pendiente de revisión.',
      [help.id, help.day, target], 'barrier', today)
  }
  const recentMiss = last?.outcome === 'missed' && newEvent && (last.day > reply || (last.day === reply && !newReply)) &&
    Date.parse(today) - Date.parse(last.day) < 14 * 86400000
  if (recentMiss && !active.has('contact')) {
    return propose('contact', 'obstacle', 'El último intento quedó sin respuesta y no se registra otro contacto posterior.',
      event, undefined, today)
  }
  if (last && newEvent && !completed) {
    if (last.outcome === 'support' && !active.has('support')) {
      return propose('support', 'obstacle', 'En la última atención se registró una necesidad de apoyo.', event, undefined, today)
    }
    if (last.agreementResult === 'pending' && !active.has('commitment')) {
      return propose('commitment', 'obstacle', 'La evidencia seguía pendiente al revisar el compromiso. Conviene ajustar la tarea.', event)
    }
  }

  if (latest && !newEvent && !newReply) {
    const { row, result } = latest
    const evidence = [row.id, row.need, row.action, result.day, result.outcome]
    if (result.outcome === 'notAchieved') {
      const other = interventionCatalog[row.need].actions.find(action => action !== row.action)
      return propose(row.need, 'result', 'La acción anterior no alcanzó el objetivo acordado. Prueba otra alternativa para la misma meta.', evidence, other)
    }
    if (row.need === 'vacancy') {
      return propose('support', 'result', 'La postulación avanzó de etapa. Acuerden cómo revisar la respuesta y el próximo paso.', evidence, 'checkin')
    }
    if (row.need === 'commitment' || row.need === 'training') {
      return propose('vacancy', 'result', 'Se logró la meta acordada. Revisen cómo usar ese avance en una postulación.', evidence)
    }
    const resume = goal === row.need ? 'commitment' : goal
    return propose(resume, 'result', 'Se logró el objetivo de la última intervención. Retomen la preparación para la meta laboral.', evidence,
      resume === goal ? goalAction : undefined)
  }

  if (completed && newUpdate(completed)) {
    return propose('vacancy', 'progress', 'La persona informó que terminó la tarea. Revisen la evidencia antes de usarla en una postulación.',
      [completed.id, completed.day, target])
  }
  const interest = updates.slice().reverse().find(u => (u.kind === 'vacancy' || u.kind === 'workshop') && (!u.reviewed || u.reviewed > today))
  if (interest && interest.day >= (last?.day ?? '') && newUpdate(interest)) {
    return propose(interest.kind === 'workshop' ? 'training' : 'vacancy', 'progress',
      'Hay un aviso de interés sin revisar. Confirma la disponibilidad y el interés actual antes de avanzar.',
      [interest.id, interest.kind, interest.target, interest.day], undefined, today)
  }
  if (last && newEvent) {
    if (last.outcome === 'interview') {
      return propose('support', 'progress', 'Ya se registró la entrevista. Acuerden cuándo revisar la respuesta.', event, 'checkin')
    }
    if (last.outcome === 'applied' || last.outcome === 'referred') {
      return propose('vacancy', 'progress', 'El proceso de selección ya comenzó. Preparen una respuesta para una posible entrevista.', event, 'rehearsal')
    }
    if (last.outcome === 'completed' || last.agreementResult === 'onTime' || last.agreementResult === 'late') {
      return propose('vacancy', 'progress', 'La ficha registra una tarea terminada. Revisen cómo presentarla como evidencia en una postulación.', event)
    }
  }

  for (const signal of signals) {
    if (signal.code !== person.code || active.has(signal.need) || interventions.some(i => i.signalId === signal.id)) continue
    if (signal.kind === 'contact' && !recentMiss) continue
    if (signal.kind === 'commitment' && (!last?.agreement || completed)) continue
    if (signal.due < resultDay || (signal.kind === 'opportunity' && signal.due < (last?.day ?? ''))) continue
    if (person.prevention?.some(r => r.signalId === signal.id && r.day <= today &&
      (r.decision === 'reviewed' || (r.until ?? '') > today))) continue
    // Resource IDs survive the agenda's automatic urgency changes as the deadline approaches.
    const evidence = [signal.kind, signal.due, signal.destination, signal.vacancyId, signal.workshopId, ...event]
    return propose(signal.need, 'signal', 'Hay una señal vigente para este objetivo. Confirma con la persona si sigue necesitando la acción.',
      evidence, signal.need === 'training' && signal.kind === 'commitment' && signal.workshopId ? 'alternative' : undefined, signal.due)
  }
  if (last?.agreement && !completed) {
    return propose('commitment', 'progress', 'Hay una práctica acordada. Revisen los pasos para entregar la evidencia.', event)
  }
  return propose(goal, 'initial', 'La propuesta parte del objetivo registrado en la ficha. Confirma que siga vigente antes de acordar la acción.',
    [person.situation, ...event], goalAction)
}
