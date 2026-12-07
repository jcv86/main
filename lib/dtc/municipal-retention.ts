import type { Office, Person } from './municipal-office'
import { validDate } from './municipal-plan'

export type Checkpoint = 30 | 60 | 90
export type RetentionResult = 'retained' | 'ended' | 'unreachable'
export type RetentionEntry = { checkpoint: Checkpoint; result: RetentionResult; day: string }

type RetentionStatus = {
  checkpoint: Checkpoint
  date: string
  status: RetentionResult | 'future' | 'pending'
  retry: string
  inherited: boolean
}

const checkpoints: Checkpoint[] = [30, 60, 90]

export function hireDate(person: Person): string {
  const hire = person.history.find(event => event.outcome === 'hired')
  return hire?.hireDate ?? hire?.day ?? ''
}

// Input dates are Chilean calendar days. UTC arithmetic avoids shifts at DST boundaries.
function addDays(day: string, days: number) {
  return new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10)
}

export function retentionStatus(person: Person, today: string): RetentionStatus[] {
  const start = hireDate(person)
  if (!validDate(start, start)) return []
  const latest = new Map<Checkpoint, RetentionEntry>()
  for (const attempt of person.retention ?? []) {
    if (attempt.day <= today) latest.set(attempt.checkpoint, attempt)
  }
  let ended = false
  return checkpoints.map((checkpoint): RetentionStatus => {
    const date = addDays(start, checkpoint)
    const row = { checkpoint, date, retry: '', inherited: false }
    if (date > today) return { ...row, status: 'future' }
    const attempt = latest.get(checkpoint)
    if (attempt?.result === 'ended') {
      ended = true
      return { ...row, status: 'ended' }
    }
    // A confirmed departure from the original job only resolves later, mature milestones.
    if (ended) return { ...row, status: 'ended', inherited: true }
    if (attempt?.result === 'unreachable') {
      return { ...row, status: 'unreachable', retry: addDays(attempt.day, 1) }
    }
    return { ...row, status: attempt?.result ?? 'pending' }
  })
}

export function recordRetention(
  office: Office, code: string, checkpoint: Checkpoint, result: RetentionResult, today: string,
): Office | string {
  const person = office.people.find(p => p.code === code)
  if (!person || !validDate(today, today) || !['retained', 'ended', 'unreachable'].includes(result)) {
    return 'Revisa la ficha y el resultado del seguimiento.'
  }
  const milestones = retentionStatus(person, today)
  const row = milestones.find(item => item.checkpoint === checkpoint)
  if (!row || row.status === 'future') return 'Selecciona un hito ya cumplido de una contratación confirmada.'
  if (row.status === 'retained' || row.status === 'ended') return 'Este hito ya tiene un resultado confirmado.'
  if (row.retry > today) return 'Puedes volver a intentar el contacto desde mañana.'
  if (result === 'ended' && milestones.some(item => item.checkpoint > checkpoint && item.status === 'retained')) {
    return 'Ya se confirmó la continuidad en este empleo en un hito posterior.'
  }
  const retention = [...(person.retention ?? []), { checkpoint, result, day: today }]
  return { ...office, people: office.people.map(p => p === person ? { ...p, retention } : p) }
}
