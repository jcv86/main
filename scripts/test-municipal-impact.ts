import assert from 'node:assert/strict'
import { buildAgenda } from '../lib/dtc/municipal-agenda'
import { impactMonths } from '../lib/dtc/municipal-impact'
import { applyChange, type Change, type Office, type Person, type Workshop } from '../lib/dtc/municipal-office'

const today = '2026-12-31'
const lead = { userId: 'a', members: [{ id: 'a', name: 'Ana' }], supervisor: true }
const empty: Office = { people: [], workshops: [] }
const months = impactMonths(empty, today)
assert.deepEqual(months.map(m => m.month), ['2027-01', ...Array.from({ length: 12 }, (_, n) => '2026-' + String(12 - n).padStart(2, '0'))])
assert.equal(months[1].medianDays, null)

function month(office: Office, key: string, day = today) {
  const row = impactMonths(office, day).find(m => m.month === key)
  assert.ok(row, key)
  return row
}

function save(office: Office, change: Change, day = today) {
  const before = structuredClone(office)
  const result = applyChange(office, change, day, lead)
  assert.deepEqual(office, before)
  if (typeof result === 'string') throw new Error(result)
  return result
}

function reject(office: Office, change: Change, day = today) {
  const before = structuredClone(office)
  assert.equal(typeof applyChange(office, change, day, lead), 'string', JSON.stringify(change))
  assert.deepEqual(office, before)
}

const goals = { hires: 1, interviews: 12, participants: 100000 }
const target = { type: 'goals' as const, month: '2026-12', goals }
assert.equal(typeof applyChange(empty, target, today), 'string')
assert.equal(typeof applyChange(empty, target, today, { ...lead, supervisor: false }), 'string')
for (const key of ['2026-11', '2027-02', '2026-13']) reject(empty, { ...target, month: key })
for (const value of [0, 1.5, 100001]) {
  for (const field of Object.keys(goals)) reject(empty, { ...target, goals: { ...goals, [field]: value } })
}
const planned = save(save(empty, target), { ...target, month: '2027-01', goals: { ...goals, hires: 3 } })
assert.deepEqual(month(planned, '2026-12').goals, goals)
assert.equal(month(planned, '2027-01').goals?.hires, 3)

function person(code: string, created: string, hired?: string, confirmed = hired): Person {
  return {
    code, created, date: created, setting: 'fair', situation: 'apply', role: 'Ventas',
    history: confirmed ? [{ outcome: 'hired', day: confirmed, hireDate: hired, next: '' }] : [],
  }
}

// A delayed confirmation belongs to the actual hire month. Legacy confirmations are estimates.
const first = person('OM-1', '2026-10-28', '2026-11-01', '2026-12-01')
first.history.unshift(
  { outcome: 'interview', day: '2026-10-29', next: '2026-10-30' },
  { outcome: 'interview', day: '2026-10-30', next: '2026-11-01' },
)
const cohort: Office = { people: [
  first, person('OM-2', '2026-11-01', undefined, '2026-11-09'), person('OM-3', '2026-10-15'),
], workshops: [] }
const october = month(cohort, '2026-10')
assert.deepEqual([october.registered, october.inserted, october.interviews, october.hires], [2, 1, 1, 0])
const november = month(cohort, '2026-11')
assert.deepEqual([november.hires, november.medianDays, november.estimatedDates], [2, 6, 1])
assert.deepEqual(november.retention.map(row => row.pending), [2, 1, 0])
assert.equal(month(cohort, '2026-12').hires, 0)
assert.doesNotMatch(JSON.stringify(impactMonths(cohort, today)), /OM-\d/)
const hire = { type: 'follow', code: 'OM-3', outcome: 'hired', next: '', hireDate: '2026-11-02' } as const
reject(cohort, { ...hire, hireDate: '2026-10-14' })
reject(cohort, { ...hire, hireDate: '2027-01-01' })
reject(cohort, { ...hire, outcome: 'closed' })
assert.equal(month(save(cohort, hire), '2026-11').medianDays, 8)

function workshop(date: string, present: string[]): Workshop {
  return { id: date, date, title: 'Ventas', capacity: 12, enrolled: [...present, 'OM-8'], present, status: 'finished' }
}
const training: Office = {
  people: ['2026-11-30', '2026-12-01', '2026-09-02', '2026-09-01', '2026-08-31', '', '', '']
    .map((hire, i) => person('OM-' + (i + 1), '2026-08-01', hire || undefined)),
  workshops: [
    workshop('2026-09-03', ['OM-1', 'OM-2']),
    workshop('2026-09-01', ['OM-1', 'OM-2', 'OM-3', 'OM-4', 'OM-5', 'OM-6']),
    { ...workshop('2026-09-04', ['OM-7']), status: 'cancelled' },
    workshop('2026-10-02', ['OM-6']), workshop('2026-10-03', ['OM-7']),
  ],
}
const september = month(training, '2026-09')
assert.equal(september.sessions, undefined)
const details = impactMonths(training, today, true).find(m => m.month === '2026-09')!
assert.deepEqual(details.sessions?.map(s => [s.eligible, s.hired]), [[2, 2], [4, 2]])
assert.deepEqual([september.workshops, september.enrolled, september.attended, september.participants], [2, 10, 8, 6])
// Days 1 and 90 count, days 0 and 91 do not. Repeated attendance cannot reset the clock.
assert.deepEqual([september.eligibleParticipants, september.afterWorkshop], [4, 2])
assert.equal(month(training, '2026-10').eligibleParticipants, 1)

const hired: Office = { people: [person('OM-1', '2026-08-01', '2026-09-01')], workshops: [] }
const retry = { type: 'retention', code: 'OM-1', checkpoint: 30, result: 'unreachable' } as const
assert.equal(month(hired, '2026-09').medianDays, 31)
reject(hired, retry, '2026-09-30')
reject(cohort, { ...retry, code: 'OM-3' })
const missed = save(hired, retry, '2026-10-01')
reject(missed, { ...retry, result: 'retained' }, '2026-10-01')
assert.equal(month(missed, '2026-09', '2026-10-01').retention[0].unreachable, 1)
const reached = save(missed, { ...retry, result: 'retained' }, '2026-10-02')
assert.equal(reached.people[0].retention?.length, 2)
reject(reached, retry)
const ended = save(reached, { ...retry, checkpoint: 60, result: 'ended' }, '2026-10-31')
assert.equal(month(ended, '2026-09', '2026-11-29').retention[2].eligible, 0)
assert.deepEqual(month(ended, '2026-09', '2026-11-30').retention.map(r =>
  [r.checkpoint, r.eligible, r.retained, r.ended, r.unreachable, r.pending]),
  [[30, 1, 1, 0, 0, 0], [60, 1, 0, 1, 0, 0], [90, 1, 0, 1, 0, 0]])
reject(ended, { ...retry, checkpoint: 90, result: 'retained' })

assert.deepEqual(buildAgenda(hired, '2026-10-01').map(i => [i.kind, i.checkpoint]), [['retention', 30]])
assert.equal(buildAgenda(missed, '2026-10-01')[0].date, '2026-10-02')
assert.deepEqual(buildAgenda(ended, '2026-11-29'), [])
assert.deepEqual(buildAgenda(ended, today), [])
console.log('Impacto municipal OK')
