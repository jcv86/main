import type { Office } from './municipal-office'
import type { TeamContext } from './municipal-team'
import { pendingSignals } from './municipal-prevention-review'
import { interventionEngine } from './municipal-intervention-engine'

export const actionLabels = {
  timing: 'Cambiar el horario', channel: 'Probar otro canal acordado',
  steps: 'Dividir la tarea en pasos', practice: 'Practicar con un ejemplo',
  session: 'Coordinar un taller', alternative: 'Ofrecer práctica individual',
  requirements: 'Revisar requisitos', rehearsal: 'Ensayar la entrevista',
  barrier: 'Gestionar un apoyo concreto', checkin: 'Acordar un seguimiento breve',
}
export type InterventionAction = keyof typeof actionLabels
export const actionDetails: Record<InterventionAction, string> = {
  timing: 'Intenta contactar a la persona en otra franja de su disponibilidad.',
  channel: 'Usa otra vía de contacto que la persona haya autorizado.',
  steps: 'Acuerden una secuencia breve con una fecha para entregar la evidencia.',
  practice: 'Resuelvan juntos un ejemplo y definan qué entregará la persona.',
  session: 'Confirmen el cupo y una fecha dentro del plazo para trabajar la competencia.',
  alternative: 'Preparen una actividad que la persona pueda completar por su cuenta.',
  requirements: 'Contrasten los requisitos de la oferta con ejemplos de experiencia.',
  rehearsal: 'Practiquen una respuesta para una pregunta relevante del cargo.',
  barrier: 'Identifiquen el obstáculo y gestionen un recurso que ayude a resolverlo.',
  checkin: 'Acuerden una revisión breve para resolver el obstáculo durante la semana.',
}
export type InterventionNeed = 'contact' | 'commitment' | 'training' | 'vacancy' | 'support'
export const interventionCatalog: Record<InterventionNeed, {
  label: string; goal: string; actions: readonly InterventionAction[]
}> = {
  contact: { label: 'Contacto', goal: 'Retomar la comunicación en ambos sentidos', actions: ['timing', 'channel'] },
  commitment: { label: 'Compromiso', goal: 'Entregar la evidencia acordada', actions: ['steps', 'practice'] },
  training: { label: 'Capacitación', goal: 'Completar una actividad formativa pertinente', actions: ['session', 'alternative'] },
  vacancy: { label: 'Postulación', goal: 'Avanzar una etapa en la postulación', actions: ['requirements', 'rehearsal'] },
  support: { label: 'Apoyo', goal: 'Resolver el obstáculo acordado', actions: ['barrier', 'checkin'] },
}
export type InterventionOutcome = 'achieved' | 'notAchieved' | 'unknown'
export type Intervention = {
  id: string; day: string; due: string; by: string; need: InterventionNeed; action: InterventionAction
  signalId: string; suggested?: InterventionAction
  result?: { day: string; by: string; outcome: InterventionOutcome; historyCount?: number; portalCount?: number }
}
export type InterventionChange =
  | { type: 'intervene'; code: string; signalId: string; action: InterventionAction }
  | { type: 'interventionResult'; code: string; id: string; outcome: InterventionOutcome }

export function newIntervention(day: string, by: string, need: InterventionNeed, action: InterventionAction,
  signalId: string, suggested?: InterventionAction | null): Intervention {
  const due = new Date(Date.parse(day) + 7 * 86400000).toISOString().slice(0, 10)
  return { id: crypto.randomUUID(), day, due, by, need, signalId, action, ...(suggested && { suggested }) }
}

export function interventionCandidates(office: Office, today: string) {
  const histories = new Map(office.people.map(p => [p.code, p.interventions ?? []]))
  return pendingSignals(office, today).filter(s => !histories.get(s.code)?.some(row =>
    row.signalId === s.id || (row.need === s.need && (!row.result || row.due >= today))))
}

export function changeInterventions(office: Office, change: InterventionChange, today: string, team?: TeamContext): Office | string {
  if (!team?.members.some(member => member.id === team.userId)) return 'Revisa tu acceso a la oficina.'
  const person = office.people.find(p => p.code === change.code)
  if (!person) return 'La ficha no está disponible en esta oficina.'
  const history = person.interventions ?? []
  const by = team.userId
  let interventions: Intervention[]
  if (change.type === 'intervene') {
    const signal = interventionCandidates(office, today).find(s => s.code === person.code && s.id === change.signalId)
    if (!signal) return 'Revisa la señal vigente y los seguimientos pendientes de esta ficha.'
    const { need } = signal
    if (!interventionCatalog[need].actions.includes(change.action)) return 'La acción no corresponde a esta necesidad.'
    const suggested = interventionEngine(office, today).recommend(need, person.code).action
    interventions = [...history, newIntervention(today, by, need, change.action, signal.id, suggested)]
  } else {
    const row = history.find(r => r.id === change.id)
    if (!row || row.day > today || (row.result && row.result.outcome !== 'unknown')) return 'Revisa el historial de la intervención.'
    const { outcome } = change
    if (!['achieved', 'notAchieved', 'unknown'].includes(outcome) || row.result?.outcome === outcome) return 'Revisa el resultado.'
    if (outcome !== 'achieved' && today <= row.due) return 'Espera a que termine el plazo para confirmar este resultado.'
    interventions = history.map(r => r === row ? { ...r, result: { outcome, by, day: today,
      historyCount: person.history.length, portalCount: person.portalUpdates?.length ?? 0 } } : r)
  }
  return { ...office, people: office.people.map(p => p === person ? { ...p, interventions } : p) }
}
