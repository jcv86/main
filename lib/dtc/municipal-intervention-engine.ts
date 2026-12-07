import { actionLabels, interventionCatalog, type Intervention, type InterventionAction, type InterventionNeed } from './municipal-interventions'
import type { Office } from './municipal-office'
import { validDate } from './municipal-plan'

export type ActionStats = {
  action: InterventionAction
  total: number
  known: number
  success: number
  unknown: number
  pending: number
  rate: number | null
  low: number | null
  high: number | null
  ready: boolean
}

export type Recommendation = { action: InterventionAction | null; reason: string; stats: ActionStats[] }

type Counts = Pick<ActionStats, 'total' | 'known' | 'success' | 'unknown' | 'pending'>

function summarize(action: InterventionAction, counts: Counts): ActionStats {
  const { total, known, success } = counts
  if (known < 30 || known * 5 < total * 4) {
    return { action, ...counts, ready: false, rate: null, low: null, high: null }
  }
  // Wilson 95% interval for the observed group. Unknown outcomes only affect coverage.
  const z = 1.96
  const p = success / known
  const scale = 1 + z * z / known
  const center = (p + z * z / (2 * known)) / scale
  const margin = z * Math.sqrt((p * (1 - p) + z * z / (4 * known)) / known) / scale
  return {
    action, ...counts, ready: true, rate: Math.round(p * 100),
    low: Math.max(0, Math.floor(100 * (center - margin))),
    high: Math.min(100, Math.ceil(100 * (center + margin))),
  }
}

export function interventionEngine(office: Office, today: string) {
  const day = 86400000
  const since = new Date(Date.parse(today) - 364 * day).toISOString().slice(0, 10)
  const groups = new Map<InterventionNeed, Map<string, Intervention>>()
  const totals = new Map<InterventionNeed, Map<InterventionAction, Counts>>()
  for (const need of Object.keys(interventionCatalog) as InterventionNeed[]) {
    groups.set(need, new Map())
    const actions = new Map<InterventionAction, Counts>()
    for (const action of interventionCatalog[need].actions) {
      actions.set(action, { total: 0, known: 0, success: 0, unknown: 0, pending: 0 })
    }
    totals.set(need, actions)
  }

  // Select across actions first. A person cannot contribute to both alternatives for one goal.
  for (const person of office.people) {
    for (const entry of person.interventions ?? []) {
      const group = groups.get(entry.need)
      if (!group || !totals.get(entry.need)?.has(entry.action)) continue
      if (!validDate(entry.day, since) || !validDate(entry.due, entry.day) ||
        entry.due >= today || Date.parse(entry.due) - Date.parse(entry.day) !== 7 * day) continue
      const prior = group.get(person.code)
      if (!prior || prior.day <= entry.day) group.set(person.code, entry)
    }
  }

  function count(row: Counts, entry: Intervention, delta: 1 | -1) {
    row.total += delta
    const result = entry.result
    if (!result || result.day > today || !validDate(result.day, entry.day)) row.pending += delta
    else if (result.outcome === 'achieved' || result.outcome === 'notAchieved') {
      row.known += delta
      if (result.outcome === 'achieved') row.success += delta
    } else row.unknown += delta
  }

  for (const [need, group] of groups) {
    const actions = totals.get(need)!
    for (const entry of group.values()) count(actions.get(entry.action)!, entry, 1)
  }

  // Subtract at most one observation without rescanning the office for every case.
  function stats(need: InterventionNeed, excludeCode?: string): ActionStats[] {
    const own = excludeCode === undefined ? undefined : groups.get(need)?.get(excludeCode)
    const rows: ActionStats[] = []
    for (const [action, total] of totals.get(need) ?? []) {
      const counts = { ...total }
      if (own?.action === action) count(counts, own, -1)
      rows.push(summarize(action, counts))
    }
    return rows
  }

  function recommend(need: InterventionNeed, code: string): Recommendation {
    const rows = stats(need, code)
    if (rows.length < 2 || rows.some(row => !row.ready)) {
      return { stats: rows, action: null, reason: 'Cada alternativa necesita al menos 30 personas con resultado conocido y un 80 % de cobertura. Acuerda la acción con la persona.' }
    }
    const winner = rows.find(row => rows.every(other => row === other || row.low! > other.high!))
    if (!winner) {
      return { stats: rows, action: null, reason: 'Los intervalos de confianza se superponen. Elige junto con la persona la alternativa que mejor se ajuste a su situación.' }
    }
    return {
      stats: rows, action: winner.action,
      reason: 'Para este objetivo, «' + actionLabels[winner.action] + '» tuvo una mayor proporción de logros en otras fichas de la oficina. La comparación es observacional y requiere revisión con la persona.',
    }
  }
  return { stats, recommend }
}
