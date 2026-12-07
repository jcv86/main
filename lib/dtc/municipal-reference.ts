import type { Office, Person } from './municipal-office'
import type { PreventionSignal } from './municipal-prevention'

type Group = 'contact' | 'short' | 'long'
type Observation = 'adverse' | 'positive' | 'unknown'
const day = 86400000
const elapsed = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / day
const duration = (start: string, due: string) => elapsed(start, due) <= 7 ? 'short' : 'long'
const engagement = new Set(['contacted', 'completed', 'support', 'applied', 'interview', 'hired'])

// Keep one mature episode per case per group. The current case never trains its own estimate.
export function referenceGroups(office: Office, today: string) {
  const groups: Record<Group, Map<string, Observation>> = { contact: new Map(), short: new Map(), long: new Map() }
  const current = new Map<string, Person>()
  for (const person of office.people) {
    current.set(person.code, person)
    const history = person.history.filter(entry => entry.day < today).sort((a, b) => a.day.localeCompare(b.day))
    const responses = new Set((person.portalUpdates ?? []).filter(u => u.day < today).map(u => u.day))
    const misses = new Set<string>()
    for (let i = 0; i < history.length; i++) {
      const event = history[i]
      if (engagement.has(event.outcome)) responses.add(event.day)
      if (event.outcome === 'missed') misses.add(event.day)
      if (event.outcome !== 'planned' || !event.agreement || !event.next || event.next < event.day) continue
      const age = elapsed(event.next, today)
      if (age <= 7 || age > 365) continue
      const follow = history[i + 1]
      const result = follow && follow.day >= event.day && elapsed(event.next, follow.day) <= 7
        ? follow.agreementResult : undefined
      groups[duration(event.day, event.next)].set(person.code, result === 'onTime' ? 'positive' :
        (result === 'late' || result === 'pending') && follow.day > event.next ? 'adverse' : 'unknown')
    }

    const dates = [...new Set([...misses, ...responses])].sort()
    let previous = ''
    let episode = ''
    for (const date of dates) {
      if (responses.has(date)) { previous = ''; continue }
      const age = elapsed(date, today)
      // A third missed attempt is an outcome, never a second index event in the same window.
      if (episode && elapsed(episode, date) <= 14) { previous = ''; continue }
      if (previous && elapsed(previous, date) < 14 && age > 14 && age <= 365) episode = date
      previous = date
    }
    if (episode) {
      const after = dates.filter(date => date > episode && elapsed(episode, date) <= 14)
      const outcome = after.some(date => responses.has(date)) ? 'positive' : after.length ? 'adverse' : 'unknown'
      groups.contact.set(person.code, outcome)
    }
  }

  const counts = (group: Group) => {
    const rows = [...groups[group].values()]
    return { total: rows.length, known: rows.filter(row => row !== 'unknown').length, adverse: rows.filter(row => row === 'adverse').length }
  }
  const totals = { contact: counts('contact'), short: counts('short'), long: counts('long') }
  function estimate(signal: PreventionSignal) {
    const event = current.get(signal.code)?.history.at(-1)
    if (signal.kind === 'opportunity') return null
    if (signal.kind === 'commitment' && (!event?.agreement || event.next < today || event.day > today)) return null
    const group = signal.kind === 'contact' ? 'contact' : duration(event!.day, event!.next)
    const own = groups[group].get(signal.code)
    const total = totals[group].total - Number(!!own)
    const known = totals[group].known - Number(!!own && own !== 'unknown')
    const adverse = totals[group].adverse - Number(own === 'adverse')
    if (known < 30 || known < total * 0.8) return null
    // Wilson interval for the observed group proportion, not individual certainty.
    const z = 1.96, p = adverse / known, scale = 1 + z * z / known
    const center = (p + z * z / (2 * known)) / scale
    const margin = z * Math.sqrt((p * (1 - p) + z * z / (4 * known)) / known) / scale
    return { group, known, total, adverse, percent: Math.round(100 * p),
      low: Math.max(0, Math.floor(100 * (center - margin))), high: Math.min(100, Math.ceil(100 * (center + margin))) }
  }
  return { totals, estimate }
}
