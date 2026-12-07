import assert from 'node:assert/strict'
import { buildAgenda } from '../lib/dtc/municipal-agenda'
import { applyChange, summarize, type Office, type Person, type Workshop } from '../lib/dtc/municipal-office'
import { buildPortal, portalUpdate, type PortalIntent, type PortalProfile } from '../lib/dtc/municipal-portal'
import type { Vacancy } from '../lib/dtc/municipal-vacancies'

const today = '2026-12-07'
const next = '2026-12-11'
const code = 'OM-101'
const other = 'OM-102'
const agreement = { skill: 'Excel', practice: 'Ordenar cinco pedidos', proof: 'Una planilla', training: 'Uso de filtros' }
const person: Person = {
  code, role: 'Auxiliar de bodega', skills: ['Inventario'], created: today, date: today, setting: 'fair', situation: 'apply',
  ownerId: 'privado-responsable', assignments: [{ day: today, by: 'privado-supervisor' }],
  history: [{ day: today, outcome: 'planned', next, agreement, vacancyId: 'bodega' }],
}
const vacancy: Vacancy = {
  id: 'bodega', companyId: 'empresa', title: person.role, location: 'Presencial', deadline: next,
  capacity: 2, status: 'open', skills: ['Inventario', 'Excel'], referrals: [{ code: other, day: today, stage: 'applied' }],
}
const workshop: Workshop = {
  id: 'planillas', title: 'Excel para bodega', date: today, capacity: 2, status: 'open', enrolled: [other], present: [],
}
const office: Office = {
  people: [person, {
    ...person, code: other, role: 'privado-perfil',
    history: [{ day: today, outcome: 'planned', next, agreement: { ...agreement, practice: 'privado-práctica' } }],
    portalUpdates: [{ kind: 'help', target: 'privado-tarea', label: 'privado-señal', id: 'ajena', day: today }],
  }],
  companies: [{ id: vacancy.companyId, name: 'Ejemplo', sector: 'privado-sector' }],
  vacancies: [
    vacancy, { ...vacancy, id: 'vencida', deadline: '2026-12-06' }, { ...vacancy, id: 'cerrada', status: 'closed' },
    { ...vacancy, id: 'cubierta', capacity: 1, referrals: [{ code: other, day: today, stage: 'hired' }] },
    { ...vacancy, id: 'derivada', title: 'Control de stock', referrals: [{ code, day: today, stage: 'interview' }] },
    { ...vacancy, id: 'excluida', title: 'Auxiliar de prevención de riesgos' },
    { ...vacancy, id: 'otra', title: 'Peluquería', skills: ['Corte'] },
  ],
  workshops: [
    workshop, { ...workshop, id: 'inscrito', date: next, enrolled: [code] }, { ...workshop, id: 'lleno', capacity: 1 },
    { ...workshop, id: 'pasado', date: '2026-12-06' }, { ...workshop, id: 'cancelado', status: 'cancelled' },
    { ...workshop, id: 'tarde', date: '2026-12-12' }, { ...workshop, id: 'ajeno', title: 'Excelencia en ventas' },
  ],
}
const before = structuredClone(office)
const profile: PortalProfile = { role: person.role, skills: ['Inventario'], excluded: ['PREVENCION DE RIESGOS'] }
const data = buildPortal(office, code, profile, today)
assert.ok(data?.task)
assert.deepEqual(Object.keys(data).sort(), ['next', 'profile', 'referrals', 'role', 'skills', 'task', 'updates', 'vacancies', 'workshops'])
assert.deepEqual(Object.keys(data.vacancies[0]).sort(), ['company', 'deadline', 'goal', 'id', 'location', 'pending', 'shared', 'title'])
assert.deepEqual(Object.keys(data.referrals[0]).sort(), ['company', 'stage', 'title'])
assert.deepEqual(Object.keys(data.workshops[0]).sort(), ['date', 'enrolled', 'id', 'reason', 'status', 'title'])
assert.doesNotMatch(JSON.stringify(data), /privado-|OM-102/)
assert.equal(data.next, next)
assert.equal(data.task.practice, agreement.practice)
assert.equal(data.task.origin, 'agreement')
assert.equal(data.task.proof, agreement.proof)
const plan = buildPortal({ ...office, people: [{ ...person, history: [] }] }, code, profile, today)
assert.ok(plan?.task)
assert.equal(plan.task.origin, 'plan')
assert.notEqual(plan.task.target, data.task.target)
assert.equal(typeof portalUpdate(plan, { kind: 'completed', target: data.task.target }, today), 'string')
assert.deepEqual(data.vacancies.map(v => v.id), [vacancy.id])
assert.ok(buildPortal(office, code, { ...profile, excluded: [] }, today)?.vacancies.some(v => v.id === 'excluida'))
assert.deepEqual(buildPortal(office, code, { ...profile, excluded: ['privado-sector'] }, today)?.vacancies, [])
assert.ok(buildPortal(office, code, { ...profile, roles: ['Peluquería'] }, today)?.vacancies.some(v => v.id === 'otra' && v.goal))
assert.deepEqual(data.vacancies[0].shared, ['Inventario'])
assert.deepEqual(data.vacancies[0].pending, ['Excel'])
assert.deepEqual(data.referrals.map(r => r.title), ['Control de stock'])
assert.deepEqual(data.workshops.map(w => w.id).sort(), ['inscrito', 'planillas'])
assert.equal(data.workshops.find(w => w.id === 'inscrito')?.enrolled, true)
assert.equal(buildPortal(office, 'OM-999', profile, today), null)
const closed: Person = { ...person, history: [...person.history, { day: today, outcome: 'closed', next: '' }] }
const archive = buildPortal({ ...office, people: [closed] }, code, profile, today)
assert.ok(archive)
assert.equal(archive.task, null)
assert.deepEqual(archive.vacancies, [])
assert.ok(archive.workshops.every(w => w.enrolled))
assert.equal(typeof portalUpdate(archive, { kind: 'completed', target: data.task.target }, today), 'string')

function reject(intent: PortalIntent) {
  assert.equal(typeof portalUpdate(data!, intent, today), 'string', JSON.stringify(intent))
}
for (const target of ['vencida', 'cerrada', 'cubierta', 'derivada', 'ajena', 'excluida', 'otra']) reject({ kind: 'vacancy', target })
for (const target of ['inscrito', 'lleno', 'pasado', 'cancelado', 'ajeno', 'tarde']) reject({ kind: 'workshop', target })
assert.equal(typeof portalUpdate(data, { kind: 'workshop', target: workshop.id }, next), 'string')
assert.equal(typeof portalUpdate(data, { kind: 'vacancy', target: vacancy.id }, '2026-12-12'), 'string')
reject({ kind: 'completed', target: 'privado-tarea' })
reject({ kind: 'help', target: 'privado-tarea' })
reject({ kind: 'hired', target: data.task.target } as unknown as PortalIntent)

const signals: PortalIntent[] = [
  { kind: 'completed', target: data.task.target }, { kind: 'help', target: data.task.target },
  { kind: 'vacancy', target: vacancy.id }, { kind: 'workshop', target: workshop.id },
]
const updates = signals.map(intent => {
  const forged = { ...intent, label: 'privado-texto', reviewed: today, id: 'ajena' }
  const signal = portalUpdate(data, forged, today)
  if (typeof signal === 'string') throw new Error(signal)
  assert.ok(signal.id && signal.label)
  assert.notEqual(signal.id, forged.id)
  assert.notEqual(signal.label, forged.label)
  assert.equal(signal.reviewed, undefined)
  assert.deepEqual([signal.kind, signal.target, signal.day], [intent.kind, intent.target, today])
  assert.equal(typeof portalUpdate({ ...data, updates: [signal] }, intent, today), 'string')
  return signal
})
assert.deepEqual(office, before)
const pending = { ...office, people: [{ ...person, portalUpdates: updates }, office.people[1]] }
const review = { type: 'reviewPortal' as const, code, id: updates[0].id }
assert.equal(typeof applyChange(pending, { ...review, code: other }, today), 'string')
assert.equal(typeof applyChange(pending, { ...review, id: 'ajena' }, today), 'string')
const reviewed = applyChange(pending, review, today)
if (typeof reviewed === 'string') throw new Error(reviewed)
assert.equal(reviewed.people[0].portalUpdates?.[0].reviewed, today)
assert.equal(pending.people[0].portalUpdates?.[0].reviewed, undefined)
assert.deepEqual(reviewed.people[0].history, person.history)
assert.deepEqual(reviewed.people[1], office.people[1])
assert.deepEqual(buildPortal(reviewed, code, profile, today)?.updates, reviewed.people[0].portalUpdates)
assert.deepEqual(summarize(reviewed, today), summarize(office, today))

const alerts = (value: Office) => buildAgenda(value, today).filter(item => item.kind === 'portal' && item.code === code)
assert.equal(alerts(pending).length, 4)
assert.equal(alerts(reviewed).length, 3)
assert.ok(!alerts(reviewed).some(item => item.updateId === updates[0].id))
const paused = buildPortal(office, code, profile, today, true)
assert.deepEqual(paused?.vacancies, [])
assert.deepEqual(paused?.referrals, data.referrals)
assert.deepEqual(paused?.task, data.task)
assert.deepEqual(buildPortal({ ...office, companies: [] }, code, { ...profile, excludeUnknown: true }, today)?.vacancies, [])
console.log('Portal municipal OK')
