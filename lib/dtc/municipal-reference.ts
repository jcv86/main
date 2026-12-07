import type { Office, Person } from './municipal-office'
import type { PreventionSignal } from './municipal-prevention'

type Group = 'contact' | 'short' | 'long'
type Observation = 'adverse' | 'positive' | 'unknown'
const day = 86400000
const elapsed = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / day
const duration = (start: string, due: string) => elapsed(start, due) <= 7 ? 'short' : 'long'
const engagement = new Set(['contacted', 'completed', 'support', 'applied', 'interview', 'hired'])

type Entry = Person['history'][number]
function agreementOutcome(event: Entry, follow?: Entry): Observation {
  if (!follow || follow.day < event.day || elapsed(event.next, follow.day) > 7) return 'unknown'
  if (follow.agreementResult === 'onTime') return 'positive'
  return (follow.agreementResult === 'late' || follow.agreementResult === 'pending') && follow.day > event.next
    ? 'adverse' : 'unknown'
}

function adequate(known: number, total: number) {
  return known >= 30 && known >= total * 0.8
}

// Freeze the group rates before the last 90 days. Evaluate only later agreements
// from different cases. Missing or still-maturing outcomes never become negatives.
export function forecastAudit(office: Office, today: string) {
  const cutoff = new Date(Date.parse(today) - 90 * day).toISOString().slice(0, 10)
  type Episode = { group: 'short' | 'long'; outcome: Observation }
  const train = new Map<string, Episode>()
  const test = new Map<string, Episode>()
  for (const person of office.people) {
    const history = person.history.filter(e => e.day < today).sort((a, b) => a.day.localeCompare(b.day))
    for (let i = 0; i < history.length; i++) {
      const e = history[i]
      if (e.outcome !== 'planned' || !e.agreement || !e.next || e.next < e.day) continue
      const episode = { group: duration(e.day, e.next), outcome: agreementOutcome(e, history[i + 1]) } as const
      const age = elapsed(e.next, cutoff)
      if (age > 7 && age <= 365) train.set(person.code, episode)
      if (e.day >= cutoff && elapsed(e.next, today) > 7 && !train.has(person.code) && !test.has(person.code)) {
        test.set(person.code, episode)
      }
    }
  }
  const summarize = (rows: Map<string, Episode>, group?: Episode['group']) => {
    const selected = [...rows.values()].filter(e => !group || e.group === group)
    const known = selected.filter(e => e.outcome !== 'unknown').length
    const events = selected.filter(e => e.outcome === 'adverse').length
    return { known, events, ready: adequate(known, selected.length), rate: known ? events / known : 0 }
  }
  const base = summarize(train)
  const result = { training: base.known, tested: summarize(test).known }
  let score = 0, baseline = 0, improved = true
  for (const group of ['short', 'long'] as const) {
    const prior = summarize(train, group)
    const actual = summarize(test, group)
    if (!prior.ready || !actual.ready) return { ...result, score: null, baseline: null, improved: false }
    const loss = (p: number) => actual.events * (1 - p) ** 2 + (actual.known - actual.events) * p ** 2
    const modelLoss = loss(prior.rate)
    const referenceLoss = loss(base.rate)
    if (modelLoss >= referenceLoss) improved = false
    score += modelLoss
    baseline += referenceLoss
  }
  return { ...result, score: score / result.tested, baseline: baseline / result.tested, improved: improved && score < baseline }
}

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
      groups[duration(event.day, event.next)].set(person.code, agreementOutcome(event, follow))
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
  const audit = forecastAudit(office, today)
  function estimate(signal: PreventionSignal) {
    const event = current.get(signal.code)?.history.at(-1)
    if (signal.kind === 'opportunity') return null
    if (signal.kind === 'commitment' && (!event?.agreement || event.next < today || event.day > today)) return null
    const group = signal.kind === 'contact' ? 'contact' : duration(event!.day, event!.next)
    const own = groups[group].get(signal.code)
    const total = totals[group].total - Number(!!own)
    const known = totals[group].known - Number(!!own && own !== 'unknown')
    const adverse = totals[group].adverse - Number(own === 'adverse')
    if (!adequate(known, total)) return null
    // Wilson interval for the observed group proportion, not individual certainty.
    const z = 1.96, p = adverse / known, scale = 1 + z * z / known
    const center = (p + z * z / (2 * known)) / scale
    const margin = z * Math.sqrt((p * (1 - p) + z * z / (4 * known)) / known) / scale
    return { group, known, total, adverse, forecast: group !== 'contact' && audit.improved, percent: Math.round(100 * p),
      low: Math.max(0, Math.floor(100 * (center - margin))), high: Math.min(100, Math.ceil(100 * (center + margin))) }
  }
  return { totals, estimate, audit }
}
