import assert from 'node:assert/strict'
import { buildGuidance } from '../lib/dtc/municipal-guidance'
import { applyChange, dueDate, summarize, type Change, type Office, type Person, type Workshop } from '../lib/dtc/municipal-office'
import type { Vacancy } from '../lib/dtc/municipal-vacancies'

const today = '2026-12-07'
const next = '2026-12-11'
const person: Person = {
  code: 'OM-101', role: 'Auxiliar de bodega', skills: ['Inventario'], situation: 'apply',
  setting: 'individual', created: today, date: today, history: [],
}
const vacancy: Vacancy = {
  id: 'bodega', companyId: 'empresa', title: person.role, location: 'Presencial', deadline: '2026-12-14',
  capacity: 2, status: 'open', skills: ['Inventario', 'Excel'], referrals: [],
}
const workshop: Workshop = {
  id: 'planillas', title: 'Excel para inventario', status: 'open', date: '2026-12-09',
  capacity: 1, enrolled: [], present: [],
}
const office: Office = {
  companies: [{ id: vacancy.companyId, name: 'Empresa de ejemplo', sector: 'Logística' }],
  vacancies: [vacancy], people: [person], workshops: [workshop],
}
const guidance = buildGuidance(person, vacancy, office.workshops, today)
assert.deepEqual(guidance.pending, ['Excel'])
const { skill, practice, training, proof, workshopId } = guidance.actions[0]
assert.equal(workshopId, workshop.id)
const agreement = { skill, practice, training, proof }
const plan = { type: 'guidance' as const, id: vacancy.id, code: person.code, next, agreement }
const enroll = { ...plan, agreement: { ...agreement, workshopId } }

function save(change: Change) {
  const before = structuredClone(office)
  const saved = applyChange(office, change, today)
  assert.deepEqual(office, before)
  if (typeof saved === 'string') throw new Error(saved)
  return saved
}

function reject(state: Office, change: Change) {
  const before = structuredClone(state)
  assert.equal(typeof applyChange(state, change, today), 'string', JSON.stringify(change))
  assert.deepEqual(state, before, 'Un rechazo debe preservar tanto la ficha como los cupos')
}

const saved = save(plan)
const [event] = saved.people[0].history
assert.equal(saved.people[0].history.length, 1)
assert.equal(event.outcome, 'planned')
assert.equal(event.vacancyId, vacancy.id)
assert.equal(event.day, today)
assert.deepEqual(event.agreement, agreement)
assert.equal(dueDate(saved.people[0]), next)
assert.deepEqual(saved.workshops, office.workshops)
assert.deepEqual(saved.people[0].skills, person.skills)
assert.equal(summarize(saved, today).due, 0)
assert.equal(summarize(saved, next).due, 1)
reject(saved, plan)

const enrolled = save(enroll)
assert.deepEqual(enrolled.workshops[0].enrolled, [person.code])
assert.deepEqual(enrolled.workshops[0].present, [])
assert.equal(enrolled.people[0].history[0].agreement?.workshopId, workshop.id)
assert.equal(dueDate(enrolled.people[0]), next)
const totals = summarize(enrolled, today)
assert.equal(totals.planned, 1)
assert.equal(totals.contacted, 0)
assert.equal(totals.tasks, 0)
assert.equal(totals.referrals, 0)
assert.equal(totals.applied, 0)
reject(enrolled, enroll)
reject(office, { ...plan, id: 'otra-vacante' })
reject(office, { ...plan, code: 'OM-999' })
reject(office, { ...plan, next: '2026-12-06' })
reject(office, { ...enroll, next: '2026-12-08' })
reject(office, { ...plan, next: '2026-12-15' })
reject(office, { ...plan, next: '2027-02-30' })
reject(office, { ...plan, agreement: { ...agreement, proof: ' ' } })
reject(office, { ...plan, agreement: { ...agreement, training: 'https://example.org/curso' } })
reject(office, { ...plan, agreement: { ...agreement, skill: 'Caja' } })
reject(office, { ...plan, agreement: { ...agreement, skill: 'Inventario' } })
reject(office, { ...plan, agreement: { ...agreement, workshopId: 'otro-taller' } })
reject({ ...office, vacancies: [{ ...vacancy, status: 'closed' }] }, plan)
reject({ ...office, vacancies: [{ ...vacancy, deadline: '2026-12-06' }] }, plan)
for (const changes of [
  { enrolled: ['OM-102'] }, { enrolled: [person.code], capacity: 2 }, { status: 'cancelled' as const },
  { date: '2026-12-06' }, { date: '2026-12-15' }, { title: 'Atención al cliente' },
]) {
  const workshops = [{ ...workshop, ...changes }]
  assert.equal(buildGuidance(person, vacancy, workshops, today).actions[0].workshopId, undefined)
  reject({ ...office, workshops }, enroll)
}
console.log('Municipal guidance agreements: PASS')
