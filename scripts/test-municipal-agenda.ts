import assert from 'node:assert/strict'
import { buildAgenda } from '../lib/dtc/municipal-agenda'
import { applyChange, type Office, type Person, type Workshop } from '../lib/dtc/municipal-office'
import type { Vacancy } from '../lib/dtc/municipal-vacancies'

const today = '2026-12-29'
const last = '2027-01-04'
const later = '2027-01-05'
const overdue = '2026-11-20'
const person: Person = {
  code: 'OM-101', role: 'Auxiliar de bodega', setting: 'fair', situation: 'apply',
  created: overdue, date: overdue, history: [],
}
const legacy: Office = { people: [person], workshops: [] }
assert.deepEqual(buildAgenda(legacy, today).map(i => [i.kind, i.code, i.date]), [['follow', person.code, overdue]])

// Only the latest next date counts, including when the seven-day window crosses New Year.
const moved: Person = { ...person, history: [
  { day: overdue, outcome: 'missed', next: today },
  { day: today, outcome: 'contacted', next: last },
] }
const closed: Person = { ...person, code: 'OM-102', history: [{ day: today, outcome: 'closed', next: '' }] }
const workshop: Workshop = {
  id: 'excel', title: 'Excel para bodega', date: last, status: 'open', capacity: 5, enrolled: [], present: [],
}
const vacancy: Vacancy = {
  id: 'bodega', companyId: 'c1', title: person.role, location: 'Presencial', deadline: last,
  skills: ['Inventario', 'Excel'], capacity: 1, status: 'open', referrals: [],
}
const office: Office = {
  people: [moved, closed, { ...person, code: 'OM-103', date: later, role: 'Cocina' }],
  companies: [{ id: 'c1', name: 'Empresa', sector: 'Logística' }],
  workshops: [
    workshop, { ...workshop, id: 'past', date: overdue }, { ...workshop, id: 'later', date: later },
    { ...workshop, id: 'cancel', status: 'cancelled' }, { ...workshop, id: 'done', status: 'finished' },
  ],
  vacancies: [
    vacancy, { ...vacancy, id: 'now', deadline: today },
    { ...vacancy, id: 'expired', deadline: overdue }, { ...vacancy, id: 'closed', status: 'closed' },
    { ...vacancy, id: 'filled', referrals: [{ code: 'OM-104', stage: 'hired', day: today }] },
  ],
}
const items = buildAgenda(office, today)
const dates = items.map(i => i.date)
assert.deepEqual(dates, [...dates].sort())
assert.deepEqual(items.filter(i => i.kind === 'follow').map(i => [i.code, i.date]), [[moved.code, last]])
assert.deepEqual(items.filter(i => i.kind === 'workshop').map(i => i.workshopId), ['past', 'excel'])
assert.deepEqual(items.filter(i => i.kind === 'vacancy').map(i => i.vacancyId), ['now', vacancy.id])
assert.deepEqual(items.filter(i => i.kind === 'training').map(i => [i.code, i.vacancyId, i.workshopId, i.skill, i.date]),
  [[moved.code, vacancy.id, workshop.id, 'Excel', last]])

function training(profile: Person, course = workshop, opening = vacancy) {
  return buildAgenda({ ...office, people: [profile], workshops: [course], vacancies: [opening] }, today)
    .filter(i => i.kind === 'training')
}
const other = { ...person, role: 'Cocina' }
assert.equal(training({ ...other, skills: ['Inventario'] }).length, 1)
assert.deepEqual(training(other), [])
assert.deepEqual(training({ ...person, skills: vacancy.skills }), [])
assert.deepEqual(training(person, workshop, { ...vacancy, deadline: today }), [])
assert.deepEqual(training(person, { ...workshop, date: later }, { ...vacancy, deadline: later }), [])
assert.deepEqual(training(person, { ...workshop, capacity: 1, enrolled: ['OM-105'] }), [])
assert.deepEqual(training(person, { ...workshop, enrolled: [person.code] }), [])
assert.deepEqual(training(person, workshop, {
  ...vacancy, referrals: [{ code: person.code, stage: 'referred', day: today }],
}), [])
assert.deepEqual(buildAgenda({ people: [], workshops: [], vacancies: [{ ...vacancy, deadline: later }] }, today), [])

const inventoryClass = { ...workshop, title: 'Excel para inventario' }
assert.deepEqual(training({ ...person, skills: ['Excel'] }, inventoryClass), [])
assert.deepEqual(training(person, inventoryClass).map(item => item.skill), ['Excel'])
const assigned = applyChange(office, {
  type: 'guidance', code: moved.code, id: vacancy.id, next: last,
  agreement: { skill: 'Excel', practice: 'Crear una planilla', proof: 'Suma de pedidos', training: 'Fórmulas de Excel', workshopId: workshop.id },
}, today)
if (typeof assigned === 'string') throw new Error(assigned)
const updated = buildAgenda(assigned, today)
assert.equal(updated.some(i => i.kind === 'training'), false)
assert.equal(updated.find(i => i.kind === 'follow')?.detail.includes('Suma de pedidos'), true)
const finished = applyChange(assigned, { type: 'follow', code: moved.code, outcome: 'closed', next: '' }, today)
if (typeof finished === 'string') throw new Error(finished)
assert.equal(buildAgenda(finished, today).some(i => i.kind === 'follow'), false)

console.log('Agenda municipal OK')
