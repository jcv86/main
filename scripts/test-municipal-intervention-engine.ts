import assert from 'node:assert/strict'
import { interventionEngine } from '../lib/dtc/municipal-intervention-engine'
import type { Person } from '../lib/dtc/municipal-office'

type Entry = NonNullable<Person['interventions']>[number]
type Outcome = NonNullable<Entry['result']>['outcome']
const date = (offset: number) => new Date(Date.UTC(2027, 0, 4 + offset)).toISOString().slice(0, 10)
const today = date(0)
let serial = 0
function entry(action: Entry['action'], outcome?: Outcome, offset = -20): Entry {
  const id = String(++serial)
  return {
    id, action, day: date(offset), due: date(offset + 7), by: 'staff', signalId: 'signal-' + id,
    need: action === 'steps' ? 'commitment' : 'contact',
    ...(outcome && { result: { day: date(offset + 7), by: 'staff', outcome } }),
  }
}
function person(...interventions: Entry[]): Person {
  return { code: 'OM-' + ++serial, role: 'Ventas', created: date(-400), date: today,
    situation: 'apply', setting: 'fair', history: [], interventions }
}
const engine = (people: Person[]) => interventionEngine({ people, workshops: [] }, today)
const sample = (action: 'timing' | 'channel', successes: number, n = 30) =>
  Array.from({ length: n }, (_, i) => person(entry(action, i < successes ? 'achieved' : 'notAchieved')))

// Use the last mature intervention per person and objective, even across actions and out-of-order records.
const latest = person(entry('channel', 'achieved', -8), entry('timing', 'notAchieved', -30),
  entry('steps', 'achieved'), entry('timing', 'achieved', -7))
const windowed = engine([
  latest, person(entry('timing', 'achieved', -364)), person(entry('timing', 'achieved', -365)),
  person(entry('timing', 'achieved', 1)), person({ ...entry('timing', 'achieved'), due: date(-12) }),
])
assert.deepEqual(windowed.stats('contact').map(s => [s.action, s.total, s.success]).sort(),
  [['channel', 1, 1], ['timing', 1, 1]])
assert.equal(windowed.stats('commitment').find(s => s.action === 'steps')?.success, 1)
assert.equal(windowed.stats('contact', latest.code).find(s => s.action === 'channel')?.total, 0)
assert.equal(windowed.recommend('contact', 'new').action, null)

const known = sample('timing', 16, 32)
const pending = Array.from({ length: 3 }, () => person(entry('timing')))
const future = person({ ...entry('timing'), result: { day: date(1), by: 'staff', outcome: 'achieved' } })
const unknown = Array.from({ length: 4 }, () => person(entry('timing', 'unknown')))
const covered = [...known, ...pending, future, ...unknown]
const timing = (people: Person[]) => engine(people).stats('contact').find(s => s.action === 'timing')!
assert.deepEqual(timing(covered), {
  action: 'timing', total: 40, known: 32, success: 16, pending: 4, unknown: 4,
  ready: true, rate: 50, low: 33, high: 67,
})
for (const rows of [known.slice(1, 30), [...covered, person(entry('timing'))]]) {
  const stats = timing(rows)
  assert.deepEqual([stats.ready, stats.rate, stats.low, stats.high], [false, null, null, null])
}
assert.equal(engine(covered).stats('contact', known[0].code).find(s => s.action === 'timing')?.ready, false)
assert.equal(engine(covered).stats('contact', future.code).find(s => s.action === 'timing')?.pending, 3)

const best = sample('timing', 30)
const worst = sample('channel', 0)
const people = [...best, ...worst]
const before = structuredClone(people)
const comparison = engine(people)
const preferred = comparison.recommend('contact', 'new')
assert.equal(preferred.action, 'timing')
assert.deepEqual(preferred.stats.map(s => [s.action, s.low, s.high]).sort(), [['channel', 0, 12], ['timing', 88, 100]])
for (const own of [best[0], worst[0]]) {
  const excluded = comparison.recommend('contact', own.code)
  assert.equal(excluded.action, null)
  assert.equal(excluded.stats.reduce((n, s) => n + s.known, 0), 59)
}
assert.deepEqual(comparison.recommend('contact', 'new'), preferred)
assert.deepEqual(people, before)
assert.equal(engine([...sample('timing', 0), ...sample('channel', 30)]).recommend('contact', 'new').action, 'channel')
assert.equal(engine([...sample('timing', 16), ...sample('channel', 14)]).recommend('contact', 'new').action, null)
// The outward-rounded 95% intervals touch at 30%. A preference needs strict separation.
assert.equal(engine([...sample('timing', 14), ...sample('channel', 4)]).recommend('contact', 'new').action, null)

console.log('Motor de intervenciones municipales OK')
