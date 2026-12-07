import assert from 'node:assert/strict'
import { beneficiaryNotifications, staffNotifications } from '../lib/dtc/municipal-notifications'
import type { Office, Person, Workshop } from '../lib/dtc/municipal-office'
import { buildPortal, type PortalData, type PortalUpdate } from '../lib/dtc/municipal-portal'
import type { Vacancy } from '../lib/dtc/municipal-vacancies'

const today = '2026-12-30'
const yesterday = '2026-12-29'
const soon = '2027-01-01'
const later = '2027-01-02'
const task = { target: 'task-1', title: 'Practicar', practice: 'Ordenar pedidos', proof: 'Lista', training: 'Bodega' }
const vacancy = { id: 'v1', title: 'Auxiliar de bodega', company: 'Ejemplo', location: 'Presencial', deadline: soon,
  shared: ['Inventario'], pending: ['Excel'], goal: true }
const workshop = { id: 'w1', title: 'Excel', date: later, status: 'Cupos disponibles', enrolled: false, reason: 'Excel' }
const profile = { role: vacancy.title, skills: ['Inventario'], excluded: [] }
const data: PortalData = {
  role: profile.role, skills: profile.skills, profile, next: yesterday, task, updates: [], referrals: [],
  vacancies: [vacancy, vacancy, { ...vacancy, id: 'expired', deadline: yesterday }],
  workshops: [workshop, workshop, { ...workshop, id: 'past', date: yesterday }],
}
const before = structuredClone(data)
const notes = beneficiaryNotifications(data, today)
assert.deepEqual(notes.map(n => [n.kind, n.date, n.priority, n.anchor]), [
  ['task', yesterday, 'urgent', 'mi-compromiso'], ['vacancy', soon, 'soon', 'vacante-v1'],
  ['workshop', later, 'info', 'taller-w1'],
])
assert.ok(notes.every(n => n.id && n.title && n.detail && n.action && !n.item))
assert.equal(new Set(notes.map(n => n.id)).size, notes.length)
assert.deepEqual(beneficiaryNotifications(data, today), notes)
assert.deepEqual(data, before)
const dueToday = beneficiaryNotifications(data, yesterday).find(n => n.kind === 'task')
assert.notEqual(dueToday?.id, notes[0].id)
assert.equal(beneficiaryNotifications(data, '2026-12-31').find(n => n.kind === 'task')?.id, notes[0].id)
const tomorrow = beneficiaryNotifications(data, '2026-12-31')
assert.equal(tomorrow.find(n => n.kind === 'vacancy')?.id, notes[1].id)
assert.notEqual(tomorrow.find(n => n.kind === 'workshop')?.id, notes[2].id)

const help: PortalUpdate = { id: 'help', kind: 'help', day: yesterday, target: task.target, label: 'Ayuda' }
const interest: PortalUpdate = { ...help, id: 'interest', kind: 'workshop', target: workshop.id }
const enrolled = { ...workshop, enrolled: true, status: 'Inscripción confirmada' }
function personal(updates: PortalUpdate[], workshops: PortalData['workshops'] = [workshop]) {
  return beneficiaryNotifications({ ...data, updates, workshops, vacancies: [] }, today)
}
assert.equal(personal([help]).filter(n => n.kind === 'task').length, 1)
assert.notEqual(personal([help])[0].id, notes[0].id)
assert.deepEqual(personal([{ ...help, kind: 'completed' }], []), [])
assert.equal(personal([{ ...help, kind: 'completed', target: 'old' }], [])[0].kind, 'task')
assert.equal(personal([interest]).filter(n => n.kind === 'workshop').length, 1)
const confirmed = personal([{ ...interest, reviewed: today }], [enrolled])
assert.deepEqual(confirmed.map(n => n.kind).sort(), ['task', 'workshop'])
const cancelled = personal([interest], [{ ...enrolled, status: 'Cancelado' }]).find(n => n.kind === 'workshop')
assert.equal(cancelled?.priority, 'urgent')
assert.notEqual(cancelled?.id, confirmed.find(n => n.kind === 'workshop')?.id)
const reviewed = personal([{ ...interest, day: '2026-12-24', reviewed: '2026-12-24' }])
assert.equal(reviewed.filter(n => n.anchor === 'mis-avisos').length, 1)
assert.ok(!reviewed.some(n => n.kind === 'workshop'))
assert.ok(!personal([{ ...interest, day: '2026-12-23', reviewed: '2026-12-23' }]).some(n => n.kind === 'portal'))
const applied: PortalUpdate = { ...help, id: 'interest-v1', kind: 'vacancy', target: vacancy.id }
const waiting = beneficiaryNotifications({ ...data, updates: [applied] }, today).filter(n => n.kind === 'vacancy')
assert.equal(waiting.length, 1)
assert.notEqual(waiting[0].id, notes[1].id)
assert.ok(!beneficiaryNotifications({ ...data, updates: [{ ...applied, reviewed: today }] }, today).some(n => n.kind === 'vacancy'))
assert.deepEqual(beneficiaryNotifications({ ...data, task: null, next: '', vacancies: [], workshops: [] }, today), [])

const person: Person = {
  code: 'OM-101', role: profile.role, skills: profile.skills, date: today, created: yesterday,
  setting: 'fair', situation: 'apply', history: [], portalUpdates: [help, { ...interest, reviewed: today }],
}
const course: Workshop = { id: 'w1', title: 'Excel', date: soon, status: 'open', capacity: 3, enrolled: [], present: [] }
const opening: Vacancy = { id: 'v1', title: vacancy.title, deadline: later, companyId: 'c1',
  location: vacancy.location, skills: ['Inventario', 'Excel'], referrals: [], status: 'open', capacity: 1 }
const office: Office = {
  people: [
    person, { ...person, code: 'OM-102', role: 'Privado', portalUpdates: [], history: [{ day: today, outcome: 'closed', next: '' }] },
    { ...person, code: 'OM-103', created: '2026-11-30', portalUpdates: [], history: [{ day: '2026-11-30', outcome: 'hired', next: '' }] },
  ],
  workshops: [course, { ...course, status: 'cancelled', id: 'cancelled' }, { ...course, date: '2027-01-06', id: 'late' }],
  vacancies: [opening, { ...opening, id: 'closed', status: 'closed' }],
}
const staff = staffNotifications(office, today)
assert.deepEqual(staff.map(n => n.kind).sort(), ['follow', 'portal', 'retention', 'training', 'vacancy', 'workshop'])
assert.ok(staff.every(n => n.item?.kind === n.kind && !n.anchor))
assert.equal(staff.find(n => n.kind === 'portal')?.item?.updateId, help.id)
assert.equal(staff.find(n => n.kind === 'retention')?.item?.checkpoint, 30)
assert.equal(staff.find(n => n.kind === 'training')?.priority, 'info')
const options = staffNotifications({
  ...office, workshops: [course, { ...course, id: 'w2', title: 'Ventas', date: later }],
  vacancies: [{ ...opening, skills: ['Excel', 'Ventas'] }],
}, today)
assert.deepEqual(options.filter(n => n.kind === 'training').map(n => n.item?.workshopId), ['w1'])
assert.equal(staff.find(n => n.kind === 'follow')?.priority, 'urgent')
assert.ok(!staff.some(n => n.item?.code === 'OM-102'))
assert.deepEqual(staffNotifications({ people: [], workshops: [] }, today), [])
const own = buildPortal(office, person.code, profile, today)
assert.ok(own)
assert.doesNotMatch(JSON.stringify(beneficiaryNotifications(own, today)), /OM-10[123]|Privado/)
assert.deepEqual(staffNotifications(office, today), staff)

console.log('Notificaciones municipales OK')
