import type { Office, Person } from './municipal-office'
import type { TeamContext } from './municipal-team'
import type { PreventionSignal } from './municipal-prevention'
import { pendingSignals } from './municipal-prevention-review'
import { validDate } from './municipal-plan'
import { interventionEngine } from './municipal-intervention-engine'
import { interventionCatalog, newIntervention, type Intervention, type InterventionAction, type InterventionNeed } from './municipal-interventions'
import { proposeStep } from './municipal-adaptive-proposal'

export type Proposal = {
  key: string; need: InterventionNeed; action: InterventionAction; reason: string
  source: 'progress' | 'obstacle' | 'result' | 'signal' | 'initial'; date: string
}
export type PlanReview = {
  id: string; by: string; day: string; proposal: Proposal; decision: 'approve' | 'dismiss' | 'done' | 'cancel'
  action?: InterventionAction; date?: string; approvalId?: string; interventionId?: string
}
export type AdaptivePlan = {
  person: Person; proposal?: Proposal; active?: PlanReview; waiting?: Intervention
  status: 'review' | 'approved' | 'waiting' | 'dismissed' | 'idle'
}
export type AdaptiveChange =
  | { type: 'planReview'; code: string; key: string; decision: 'approve'; action: InterventionAction; date: string }
  | { type: 'planReview'; code: string; key: string; decision: 'dismiss' }
  | { type: 'planStep'; code: string; id: string; decision: 'done' | 'cancel' }

// Proposals are derived on read. Only explicit staff decisions enter the case record.
export function adaptivePlans(office: Office, today: string, code?: string): AdaptivePlan[] {
  const engine = interventionEngine(office, today)
  const signals = new Map<string, PreventionSignal[]>()
  for (const signal of pendingSignals(office, today)) {
    const rows = signals.get(signal.code) ?? []
    rows.push(signal)
    signals.set(signal.code, rows)
  }
  const plans: AdaptivePlan[] = []
  for (const person of office.people) {
    if (person.created > today || (code && person.code !== code)) continue
    const reviews = (person.planReviews ?? []).filter(row => row.day <= today)
    const last = person.history.filter(event => event.day <= today).at(-1)
    if (!(last?.next ?? person.date) || last?.outcome === 'hired' || last?.outcome === 'closed') {
      if (reviews.length) plans.push({ person, status: 'idle' })
      continue
    }
    const decision = reviews.at(-1)
    const step = reviews.filter(row => row.decision !== 'dismiss').at(-1)
    const active = step?.decision === 'approve' ? step : undefined
    const pending = (person.interventions ?? []).filter(row => row.day <= today &&
      (!row.result || row.result.day > today || row.result.outcome === 'unknown')).sort((a,b) => a.due.localeCompare(b.due))
    const waiting = pending[0]
    const next = proposeStep(person, today, signals.get(person.code) ?? [], engine)
    // Keep the result check first, unless a different obstacle needs attention now.
    const proposal = !waiting || (next?.source === 'obstacle' && !pending.some(row => row.need === next.need)) ? next : undefined
    const status = !proposal ? waiting ? 'waiting' : 'idle'
      : decision?.decision === 'dismiss' && decision.proposal.key === proposal.key ? 'dismissed'
      : active && decision === active && active.proposal.key === proposal.key ? 'approved' : 'review'
    plans.push({ person, status, active, proposal, waiting })
  }
  return plans
}

export function changeAdaptivePlan(office: Office, change: AdaptiveChange, today: string, team?: TeamContext): Office | string {
  if (!team?.members.some(member => member.id === team.userId)) return 'Revisa tu acceso a la oficina.'
  const plan = adaptivePlans(office, today, change.code).find(p => p.person.code === change.code)
  if (!plan) return 'La ficha no está disponible para orientación.'
  const { person, proposal, active, status } = plan
  const by = team.userId
  const event = { id: crypto.randomUUID(), by, day: today }
  const stale = 'La situación cambió. Revisa el plan actualizado antes de continuar.'
  let review: PlanReview
  let updated = person
  if (change.type === 'planReview') {
    if (!proposal || proposal.key !== change.key || (status !== 'review' && status !== 'dismissed')) return stale
    if (change.decision === 'approve') {
      if (!interventionCatalog[proposal.need].actions.includes(change.action)) return 'Elige una acción para la necesidad actual.'
      if (!validDate(change.date, today) || Date.parse(change.date) > Date.parse(today) + 7 * 86400000) {
        return 'Programa el paso entre hoy y los próximos siete días.'
      }
      review = { ...event, proposal, decision: 'approve', action: change.action, date: change.date }
    } else {
      if (change.decision !== 'dismiss' || status === 'dismissed') return stale
      review = { ...event, proposal, decision: 'dismiss' }
    }
  } else {
    if (!active || active.id !== change.id || !active.action || !active.date) return stale
    const { action, date } = active
    review = { ...event, decision: change.decision, proposal: active.proposal, action, date, approvalId: active.id }
    if (change.decision === 'done') {
      if (status !== 'approved' || !proposal || !interventionCatalog[proposal.need].actions.includes(action)) return stale
      const history = person.interventions ?? []
      if (history.some(row => row.need === proposal.need && (row.due >= today || !row.result))) return stale
      const entry = newIntervention(today, by, proposal.need, action, 'plan-' + active.id, proposal.action)
      review.interventionId = entry.id
      updated = { ...person, interventions: [...history, entry] }
    } else if (change.decision !== 'cancel') return stale
  }
  const planReviews = [...(person.planReviews ?? []), review]
  return { ...office, people: office.people.map(p => p === person ? { ...updated, planReviews } : p) }
}
