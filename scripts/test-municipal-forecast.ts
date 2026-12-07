import assert from 'node:assert/strict'
import type { AgreementResult, Person } from '../lib/dtc/municipal-office'
import { forecastAudit } from '../lib/dtc/municipal-reference'

// Day zero is the frozen training cutoff. The 90-day test interval crosses New Year.
const date = (offset: number) => new Date(Date.UTC(2026, 9, 3 + offset)).toISOString().slice(0, 10)
const today = date(90)
const agreement = { skill: 'Excel', practice: 'Ordenar datos', training: 'Filtros', proof: 'Tabla' }
function episode(start: number, days: number, result?: AgreementResult, delay = 1): Person['history'] {
  const due = start + days
  return [
    { outcome: 'planned', agreement, day: date(start), next: date(due) },
    { outcome: 'contacted', day: date(due + (result === 'onTime' ? 0 : delay)), next: date(due + 10), agreementResult: result },
  ]
}
let serial = 0
function person(history: Person['history']): Person {
  return { code: 'OM-' + ++serial, created: date(-500), date: today, setting: 'fair', situation: 'apply', role: 'Ventas', history }
}
function sample(start: number, days: number, adverse: number, n = 30) {
  return Array.from({ length: n }, (_, i) =>
    person(episode(start, days, i >= adverse ? 'onTime' : i % 2 ? 'pending' : 'late', 7)))
}
const train = [...sample(-80, 7, 6), ...sample(-80, 8, 24)]
const test = [...sample(0, 7, 6), ...sample(0, 8, 24)]
const audit = (people: Person[]) => forecastAudit({ people, workshops: [] }, today)
function near(actual: number | null, expected: number) {
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-9, String(actual) + ' vs ' + expected)
}
function withheld(people: Person[]) {
  const result = audit(people)
  assert.deepEqual([result.score, result.baseline, result.improved], [null, null, false])
}

// Event rates of 20% and 80%. The frozen global prediction is 50%.
const population = [...train, ...test]
const before = structuredClone(population)
const valid = audit(population)
assert.deepEqual([valid.training, valid.tested, valid.improved], [60, 60, true])
near(valid.score, 0.16)
near(valid.baseline, 0.25)
assert.deepEqual(population, before)
assert.deepEqual(audit([...population].reverse()), valid)
const reversed = audit([...train, ...sample(0, 7, 24), ...sample(0, 8, 6)])
near(reversed.score, 0.52)
assert.equal(reversed.improved, false)
// Overall gain alone is insufficient when one duration group deteriorates.
const partial = audit([...train, ...sample(0, 7, 0), ...sample(0, 8, 18)])
near(partial.score, 0.16)
assert.equal(partial.improved, false)
const shifted = audit([...train, ...sample(0, 7, 0), ...sample(0, 8, 0)])
near(shifted.baseline, 0.25)
// Weight the global rate by people, not the number of groups: (6 + 72) / 120 = 0.65.
near(audit([...sample(-80, 7, 6), ...sample(-80, 8, 72, 90), ...test]).baseline, 0.2725)

withheld([])
withheld([...train.slice(1), ...test])
withheld([...train, ...test.slice(1)])
for (const start of [-80, 0]) {
  for (const days of [7, 8]) {
    const missing = Array.from({ length: 8 }, () => person(episode(start, days)))
    assert.equal(audit([...population, ...missing.slice(1)]).improved, true)
    assert.equal(audit([...population, ...missing, ...sample(start, days, 1, 2)]).improved, true)
    withheld([...population, ...missing])
  }
}

// Only the last mature training episode and first mature test episode per distinct person count.
const repeated = train.map(p => ({ ...p, history: [...episode(-150, 8, 'late'), ...p.history, ...episode(5, 7, 'late')] }))
const retested = test.map(p => ({ ...p, history: [...p.history, ...episode(30, 8, 'onTime')] }))
assert.deepEqual(audit([...repeated, ...retested]), valid)
withheld(repeated)

// Strict maturation: due + 7 must be earlier than the boundary. A pre-cutoff start cannot enter validation.
const outside = [
  episode(-400, 7, 'onTime'), episode(-14, 7, 'onTime'), episode(-1, 7, 'onTime'),
  episode(76, 7, 'onTime'), episode(91, 7, 'onTime'),
]
assert.deepEqual(audit([...population, ...outside.map(person)]), valid)
assert.equal(audit([...population, person(episode(-372, 7, 'onTime'))]).training, 61)
assert.deepEqual(audit([...population, person(episode(-373, 7, 'onTime'))]), valid)
assert.equal(audit([...population, person(episode(-15, 7, 'onTime'))]).training, 61)
assert.equal(audit([...population, person(episode(75, 7, 'onTime'))]).tested, 61)
const delayed = episode(0, 7, 'late', 8)
const invalid = episode(0, 7, 'onTime')
delete invalid[0].agreement
const unrelated = episode(0, 7, 'late')
unrelated.splice(1, 0, { day: date(7), outcome: 'contacted', next: date(8) })
for (const history of [delayed, unrelated, invalid]) withheld([...train, ...test.slice(1), person(history)])

console.log('Auditoría temporal municipal OK')
