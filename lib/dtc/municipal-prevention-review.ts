import type { Office, Person } from './municipal-office'
import { preventionSignals, type PreventionKind } from './municipal-prevention'
import type { TeamContext } from './municipal-team'

export type PreventionReview = {
  signalId: string; kind: PreventionKind; day: string; by: string
  decision: 'reviewed' | 'tomorrow'; until?: string
}
export type PreventionChange = {
  type: 'prevention'; code: string; signalId: string; decision: 'reviewed' | 'tomorrow' | 'reopen'
}

function activeReview(person: Person, id: string, today: string) {
  return person.prevention?.slice().reverse().find(row => row.signalId === id && row.day <= today &&
    (row.decision === 'reviewed' || (row.until ?? '') > today))
}

export function pendingSignals(office: Office, today: string) {
  const people = new Map(office.people.map(person => [person.code, person]))
  return preventionSignals(office, today).filter(signal => {
    const person = people.get(signal.code)
    return person && !activeReview(person, signal.id, today)
  })
}

export function reviewSignal(office: Office, change: PreventionChange, today: string, team?: TeamContext): Office | string {
  if (!team?.members.some(member => member.id === team.userId)) return 'Revisa tu acceso a la oficina.'
  const person = office.people.find(p => p.code === change.code)
  if (!person) return 'La ficha no está disponible en esta oficina.'
  const previous = activeReview(person, change.signalId, today)
  const history = person.prevention ?? []
  let prevention: PreventionReview[]
  if (change.decision === 'reopen') {
    if (!previous) return 'Esta revisión ya no está activa.'
    prevention = history.filter(record => record !== previous)
  } else {
    if (previous) return 'Esta señal ya se gestionó.'
    const signal = preventionSignals(office, today).find(s => s.code === change.code && s.id === change.signalId)
    if (!signal) return 'La situación cambió. Revisa las señales vigentes.'
    const until = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10)
    prevention = [...history, {
      signalId: signal.id, kind: signal.kind, day: today, by: team.userId, decision: change.decision,
      ...(change.decision === 'tomorrow' && { until }),
    }]
  }
  return { ...office, people: office.people.map(p => p === person ? { ...p, prevention } : p) }
}
