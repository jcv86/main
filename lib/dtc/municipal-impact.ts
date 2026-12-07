import type { Office } from './municipal-office'
import { hireDate, retentionStatus, type Checkpoint } from './municipal-retention'

export type Goals = { hires: number; interviews: number; participants: number }
export type ImpactMonth = {
  month: string
  goals?: Goals
  hires: number
  interviews: number
  participants: number
  registered: number
  inserted: number
  medianDays: number | null
  estimatedDates: number
  workshops: number
  enrolled: number
  attended: number
  afterWorkshop: number
  eligibleParticipants: number
  sessions?: { title: string; date: string; attended: number; enrolled: number; eligible: number; hired: number }[]
  retention: {
    checkpoint: Checkpoint
    eligible: number
    retained: number
    ended: number
    unreachable: number
    pending: number
  }[]
}

export function monthKey(today: string, offset = 0) {
  const date = new Date(today.slice(0, 7) + '-01T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 7)
}

function days(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / 86400000
}

function bucket(office: Office, month: string) {
  const goals = office.goals?.[month]
  const checkpoints: Checkpoint[] = [30, 60, 90]
  const summary: ImpactMonth = {
    month, ...(goals ? { goals: { hires: goals.hires, interviews: goals.interviews, participants: goals.participants } } : {}),
    hires: 0, interviews: 0, participants: 0, registered: 0, inserted: 0, medianDays: null,
    estimatedDates: 0, workshops: 0, enrolled: 0, attended: 0, afterWorkshop: 0, eligibleParticipants: 0,
    retention: checkpoints.map(checkpoint => ({ checkpoint, eligible: 0, retained: 0, ended: 0, unreachable: 0, pending: 0 })),
  }
  return { summary, durations: [] as number[], firstVisit: new Map<string, string>() }
}

// Only the final aggregates are returned. Keep case identifiers and observation dates server-side for directors.
export function impactMonths(office: Office, today: string, includeSessions = false): ImpactMonth[] {
  const months = new Map(Array.from({ length: 13 }, (_, i) => {
    const month = monthKey(today, 1 - i)
    return [month, bucket(office, month)] as const
  }))
  const jobs = new Map<string, string>()
  for (const person of office.people) {
    if (!person.created || person.created > today) continue
    const start = hireDate(person)
    const hired = start && start >= person.created && start <= today
    const cohort = months.get(person.created.slice(0, 7))?.summary
    if (cohort) {
      cohort.registered++
      if (hired) cohort.inserted++
    }
    const interviews = new Set(person.history.filter(e => e.outcome === 'interview' && e.day <= today).map(e => e.day.slice(0, 7)))
    for (const month of interviews) {
      const entry = months.get(month)
      if (entry) entry.summary.interviews++
    }
    if (!hired) continue
    jobs.set(person.code, start)
    const entry = months.get(start.slice(0, 7))
    if (!entry) continue
    entry.summary.hires++
    if (!person.history.find(e => e.outcome === 'hired')?.hireDate) entry.summary.estimatedDates++
    entry.durations.push(days(person.created, start))
    for (const check of retentionStatus(person, today)) {
      if (check.status === 'future') continue
      const row = entry.summary.retention.find(r => r.checkpoint === check.checkpoint)!
      row.eligible++
      row[check.status]++
    }
  }
  for (const workshop of office.workshops) {
    if (workshop.status !== 'finished' || workshop.date > today) continue
    const entry = months.get(workshop.date.slice(0, 7))
    if (!entry) continue
    const enrolled = new Set(workshop.enrolled)
    const attendees = new Set(workshop.present.filter(code => enrolled.has(code)))
    if (includeSessions) {
      const eligible = [...attendees].filter(code => days(workshop.date, today) >= 90 &&
        (!jobs.has(code) || jobs.get(code)! > workshop.date))
      const hired = eligible.filter(code => jobs.has(code) && days(workshop.date, jobs.get(code)!) <= 90)
      entry.summary.sessions ??= []
      entry.summary.sessions.push({
        title: workshop.title, date: workshop.date, attended: attendees.size, enrolled: enrolled.size,
        eligible: eligible.length, hired: hired.length,
      })
    }
    entry.summary.workshops++
    entry.summary.enrolled += enrolled.size
    entry.summary.attended += attendees.size
    for (const code of attendees) {
      const first = entry.firstVisit.get(code)
      if (!first || first > workshop.date) entry.firstVisit.set(code, workshop.date)
    }
  }
  return [...months.values()].map(({ summary, durations, firstVisit }) => {
    durations.sort((a, b) => a - b)
    const n = durations.length
    if (n) summary.medianDays = (durations[Math.floor((n - 1) / 2)] + durations[Math.floor(n / 2)]) / 2
    summary.participants = firstVisit.size
    for (const [code, date] of firstVisit) {
      const start = jobs.get(code)
      if (days(date, today) < 90 || (start && start <= date)) continue
      summary.eligibleParticipants++
      if (start && days(date, start) <= 90) summary.afterWorkshop++
    }
    return summary
  })
}
