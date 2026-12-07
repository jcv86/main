import assert from 'node:assert/strict'
import type { Office, Person, Workshop } from '../lib/dtc/municipal-office'
import type { PortalUpdate } from '../lib/dtc/municipal-portal'
import { preventionSignals, type PreventionKind } from '../lib/dtc/municipal-prevention'
import type { Vacancy } from '../lib/dtc/municipal-vacancies'

const today = '2027-01-04'
const yesterday = '2027-01-03'
const tomorrow = '2027-01-05'
const code = 'OM-101'
const person: Person = {
  code, role: 'Auxiliar de bodega', skills: ['Inventario'], created: '2026-12-01',
  date: today, situation: 'apply', setting: 'individual', history: [],
}
type Event = Person['history'][number]
const missed = (day: string): Event => ({ day, outcome: 'missed', next: today })
const contact: Event = { day: today, outcome: 'contacted', next: tomorrow }
const help: PortalUpdate = { id: 'u1', kind: 'help', target: 'agreement-0', day: today, label: 'Necesito apoyo' }
function signals(kind: PreventionKind, changes: Partial<Person>, extra: Partial<Office> = {}) {
  return preventionSignals({ workshops: [], ...extra, people: [{ ...person, ...changes }] }, today)
    .filter(s => s.kind === kind)
}

// The 14-day window includes today, even across New Year. Repeated calls on one day count once.
const attempts = [missed('2026-12-22'), missed(yesterday)]
assert.equal(signals('contact', { history: attempts }).length, 1)
assert.deepEqual(signals('contact', { history: [missed('2026-12-21'), missed(yesterday)] }), [])
assert.deepEqual(signals('contact', { history: [missed(today), missed(today)] }), [])
assert.deepEqual(signals('contact', { history: [missed(yesterday), missed(tomorrow)] }), [])
assert.deepEqual(signals('contact', { history: [...attempts, contact] }), [])
assert.deepEqual(signals('contact', { history: [...attempts, contact, missed(today)] }), [])
for (const outcome of ['referred', 'ended', 'planned'] as const) {
  const paperwork = { ...contact, outcome, day: '2026-12-27' }
  assert.equal(signals('contact', { history: [attempts[0], paperwork, attempts[1]] }).length, 1)
}
for (const outcome of ['support', 'completed', 'interview', 'applied'] as const) {
  assert.deepEqual(signals('contact', { history: [...attempts, { ...contact, outcome }] }), [])
}
assert.equal(signals('contact', { history: [...attempts, { ...contact, day: tomorrow }] }).length, 1)
assert.deepEqual(signals('contact', { history: attempts, portalUpdates: [help] }), [])
assert.equal(signals('contact', { history: attempts, portalUpdates: [{ ...help, day: tomorrow }] }).length, 1)

const planned: Event = {
  outcome: 'planned', day: yesterday, next: '2027-01-07',
  agreement: { skill: 'Excel', practice: 'Calcular totales', proof: 'Una planilla', training: 'Filtros', workshopId: 'w1' },
}
const distant = { ...planned, next: '2027-01-08' }
const done: PortalUpdate = { ...help, kind: 'completed' }
assert.equal(signals('commitment', { history: [planned] })[0]?.priority, 'soon')
assert.deepEqual(signals('commitment', { history: [distant] }), [])
assert.deepEqual(signals('commitment', { history: [planned, contact] }), [])
assert.deepEqual(signals('commitment', { history: [planned], portalUpdates: [done] }), [])
assert.deepEqual(signals('commitment', { history: [planned, missed('2026-12-30')], portalUpdates: [done] }), [])
assert.equal(signals('commitment', { history: [missed(yesterday), planned], portalUpdates: [done] }).length, 1)
assert.equal(signals('commitment', { history: [distant], portalUpdates: [help] })[0]?.priority, 'today')
assert.deepEqual(signals('commitment', { history: [distant], portalUpdates: [{ ...help, reviewed: today }] }), [])

const course: Workshop = {
  id: 'w1', title: 'Excel para bodega', date: yesterday, status: 'finished', capacity: 5, enrolled: [code], present: [],
}
const issue = (changes: Partial<Workshop>) => signals('commitment', { history: [distant] }, { workshops: [{ ...course, ...changes }] })
assert.equal(issue({})[0]?.priority, 'today')
assert.equal(issue({ status: 'cancelled' })[0]?.priority, 'today')
assert.deepEqual(issue({ present: [code] }), [])
assert.deepEqual(issue({ enrolled: ['OM-102'] }), [])
assert.deepEqual(issue({ date: tomorrow }), [])
assert.deepEqual(issue({ status: 'open' }), [])

const vacancy: Vacancy = {
  id: 'v1', companyId: 'c1', title: person.role, location: 'Presencial', status: 'open', deadline: '2027-01-10',
  capacity: 1, skills: ['Inventario', 'Excel'], referrals: [],
}
const opportunity = (changes: Partial<Vacancy>) => signals('opportunity', {}, { vacancies: [{ ...vacancy, ...changes }] })
assert.equal(opportunity({})[0]?.vacancyId, vacancy.id)
assert.equal(opportunity({})[0]?.priority, 'watch')
assert.equal(opportunity({ deadline: tomorrow })[0]?.priority, 'soon')
assert.equal(opportunity({ deadline: today })[0]?.priority, 'today')
assert.deepEqual(opportunity({ deadline: '2027-01-11' }), [])
assert.deepEqual(opportunity({ deadline: yesterday }), [])
assert.deepEqual(opportunity({ status: 'closed' }), [])
assert.deepEqual(opportunity({ title: 'Cocina', skills: ['Pastelería'] }), [])
assert.deepEqual(opportunity({ referrals: [{ code: 'OM-102', day: today, stage: 'hired' }] }), [])
const interest: PortalUpdate = { ...help, kind: 'vacancy', target: vacancy.id }
const interested = { skills: [], role: 'Cocina', portalUpdates: [interest] }
assert.equal(signals('opportunity', interested, { vacancies: [vacancy] }).length, 1)
assert.deepEqual(signals('opportunity', interested, { vacancies: [{ ...vacancy, status: 'closed' }] }), [])
const request = { ...help, target: 'task-apply-0' }
assert.equal(signals('opportunity', { portalUpdates: [request] })[0]?.destination, 'portal')
assert.deepEqual(signals('opportunity', { portalUpdates: [request, { ...done, target: request.target }] }), [])
const referral: Event = { outcome: 'referred', vacancyId: vacancy.id, day: yesterday, next: tomorrow }
const follow = (stage: 'referred' | 'ended') => signals('opportunity', { history: [referral] }, {
  vacancies: [{ ...vacancy, referrals: [{ code, stage, day: yesterday }] }],
})
assert.equal(follow('referred')[0]?.due, tomorrow)
assert.deepEqual(follow('ended'), [])

const office: Office = {
  people: [
    { ...person, history: attempts },
    { ...person, code: 'OM-102', role: 'Privado', history: [planned], portalUpdates: [help] },
    { ...person, code: 'OM-103', history: [...attempts, { day: today, outcome: 'closed', next: '' }], portalUpdates: [help] },
  ],
  workshops: [{ ...course, date: tomorrow, status: 'open', enrolled: [] }],
  vacancies: [vacancy, { ...vacancy, id: 'v2' }],
}
const before = structuredClone(office)
const all = preventionSignals(office, today)
assert.ok(all.every(s => s.title && s.facts.length && s.action && s.code !== 'OM-103'))
assert.equal(new Set(all.map(s => s.code + ':' + s.kind)).size, all.length)
assert.equal(new Set(all.map(s => s.id)).size, all.length)
for (const s of all) assert.doesNotMatch(JSON.stringify([s.id, s.title, s.action, s.facts]), /OM-10[123]/)
assert.doesNotMatch(JSON.stringify(all.filter(s => s.code === code)), /OM-102|Privado|Necesito apoyo/)
const rank = { today: 0, soon: 1, watch: 2 }
assert.deepEqual(all, [...all].sort((a, b) => rank[a.priority] - rank[b.priority] || a.due.localeCompare(b.due)))
assert.deepEqual(preventionSignals(office, today), all)
assert.deepEqual(office, before)
assert.deepEqual(preventionSignals({ ...office, people: [] }, today), [])

console.log('Prevención municipal OK')
