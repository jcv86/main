import assert from 'node:assert/strict'
import { applyChange, summarize, type Office, type Person } from '../lib/dtc/municipal-office'
import { buildPortal } from '../lib/dtc/municipal-portal'
import { pendingSignals } from '../lib/dtc/municipal-prevention-review'
import { referenceGroups } from '../lib/dtc/municipal-reference'

const today = '2026-12-31'
const tomorrow = '2027-01-01'
const team = { members: [{ id: 'staff', name: 'Equipo' }], userId: 'staff', supervisor: false }
const agreement = { skill: 'Excel', practice: 'Ordenar datos', training: 'Filtros', proof: 'Tabla' }
const active: Person = { code: 'OM-1', role: 'Asistente', created: '2026-01-05', date: today,
  setting: 'individual', situation: 'apply', history: [
    { day: '2026-12-21', outcome: 'missed', next: '2026-12-24' },
    { day: '2026-12-24', outcome: 'missed', next: today },
    { day: '2026-12-29', outcome: 'planned', agreement, next: tomorrow },
  ] }
const office: Office = { people: [active], workshops: [] }
const signals = pendingSignals(office, today)
const contact = signals.find(s => s.kind === 'contact')!
const task = signals.find(s => s.kind === 'commitment')!
assert.ok(contact && task)
const review = { type: 'prevention' as const, code: active.code, signalId: task.id, decision: 'tomorrow' as const }
assert.equal(typeof applyChange(office, review, today), 'string')
assert.equal(typeof applyChange(office, { ...review, signalId: 'invented' }, today, team), 'string')
assert.equal(typeof applyChange(office, { ...review, code: 'OM-9' }, today, team), 'string')
const later = applyChange(office, review, today, team)
if (typeof later === 'string') throw new Error(later)
assert.equal(later.people[0].prevention?.[0].until, tomorrow)
assert.equal(pendingSignals(later, today).length, 1)
assert.equal(pendingSignals(later, tomorrow).length, 2)
assert.equal(typeof applyChange(later, review, today, team), 'string')
assert.deepEqual(summarize(later, today), summarize(office, today))
assert.deepEqual(later.people[0].history, active.history)
const profile = { role: '', skills: [], excluded: [] }
assert.deepEqual(buildPortal(later, active.code, profile, today), buildPortal(office, active.code, profile, today))
const restored = applyChange(later, { ...review, decision: 'reopen' }, today, team)
if (typeof restored === 'string') throw new Error(restored)
assert.deepEqual(pendingSignals(restored, today), signals)
const reviewed = applyChange(office, { ...review, decision: 'reviewed' }, today, team)
if (typeof reviewed === 'string') throw new Error(reviewed)
assert.equal(pendingSignals(reviewed, today).length, 1)
assert.equal(pendingSignals(reviewed, tomorrow).length, 2)
const follow = { type: 'follow' as const, outcome: 'contacted' as const, code: active.code, next: '2027-01-10' }
assert.equal(typeof applyChange(office, { ...follow, agreementResult: 'late' }, tomorrow, team), 'string')
assert.equal(typeof applyChange(office, { ...follow, agreementResult: 'pending' }, '2027-01-02', team), 'object')
const done = applyChange(office, { ...follow, agreementResult: 'onTime' }, today, team)
if (typeof done === 'string') throw new Error(done)
assert.equal(done.people[0].history.at(-1)?.agreementResult, 'onTime')
assert.equal(typeof applyChange(done, { ...follow, agreementResult: 'late' }, '2027-01-03', team), 'string')
assert.deepEqual(pendingSignals(done, today), [])

function sample(i: number): Person {
  return { ...active, code: 'TEST-' + i, history: [
    { day: '2026-04-01', outcome: 'missed', next: '2026-04-04' },
    { day: '2026-04-04', outcome: 'missed', next: '2026-04-06' },
    { day: '2026-04-06', outcome: i % 3 ? 'contacted' : 'missed', next: '2026-06-01' },
    { day: '2026-06-01', outcome: 'planned', agreement, next: '2026-06-07' },
    { day: '2026-06-09', outcome: 'closed', next: '', agreementResult: i % 5 ? 'onTime' : 'pending' },
  ] }
}
const cases = Array.from({ length: 30 }, (_, i) => sample(i))
const group = (people: Person[]) => referenceGroups({ people: [active, ...people], workshops: [] }, today)
const stats = group(cases)
assert.equal(stats.estimate(task)?.percent, 20)
assert.equal(stats.estimate(contact)?.adverse, 10)
assert.equal(stats.estimate({ ...task, kind: 'opportunity' }), null)
assert.equal(stats.estimate({ ...contact, code: cases[0].code }), null)
assert.equal(group(cases.slice(1)).estimate(task), null)
const unknown = Array.from({ length: 8 }, (_, i) => {
  const person = sample(50 + i)
  person.history[4].agreementResult = undefined
  return person
})
assert.equal(group([...cases, ...unknown]).estimate(task), null)
assert.equal(group([...cases, ...unknown.slice(1)]).estimate(task)?.known, 30)
const future = sample(100)
future.history[4].day = tomorrow
assert.equal(group([future]).totals.short.known, 0)
assert.equal(group([{ ...cases[0], portalUpdates: [{ day: '2026-04-08', kind: 'help', label: 'Ayuda',
  id: 'update', target: 'task' }] }]).totals.contact.adverse, 0)
console.log('Revisión y referencias municipales OK')
