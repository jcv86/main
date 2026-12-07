import assert from 'node:assert/strict'
import { compareProfile, parseSkills } from '../lib/dtc/municipal-match'
import { applyChange, dueDate, summarize, vacancyState, type Change, type Office } from '../lib/dtc/municipal-office'

const today = '2026-12-07'
const next = '2026-12-10'
const code = 'OM-101'
const other = 'OM-102'
const title = 'Auxiliar de bodega'
const legacy: Office = {
  people: [code, other].map(id => ({
    code: id, role: title, created: today, setting: 'fair', situation: 'apply', date: today, history: [],
  })),
  workshops: [],
}

function save(office: Office, change: Change, day = today) {
  const before = structuredClone(office)
  const result = applyChange(office, change, day)
  assert.deepEqual(office, before, 'Una operación no debe mutar la revisión anterior')
  if (typeof result === 'string') throw new Error(result)
  return result
}

function reject(office: Office, change: Change, day = today) {
  const before = structuredClone(office)
  assert.equal(typeof applyChange(office, change, day), 'string', JSON.stringify(change))
  assert.deepEqual(office, before)
}

const skills = ['Inventario', 'Preparación de pedidos', 'Excel']
assert.equal(summarize(legacy, today).vacancies, 0)
assert.deepEqual(compareProfile(legacy.people[0], { title, skills }), { goal: true, shared: [], pending: skills })
assert.deepEqual(parseSkills('C; C++\nC#, c++, Excel, ÉXCEL'), ['C', 'C++', 'C#', 'Excel'])
assert.equal(compareProfile({ role: 'Auxiliar' }, { title: 'Auxiliar', skills }).goal, false)
assert.equal(compareProfile({ role: 'Auxiliar de cocina' }, { title, skills }).goal, false)
const profiled = save(legacy, {
  type: 'profile', code, role: 'Auxiliar bodega', skills: ['Inventarios', 'PREPARACION DE PEDIDOS', 'Excel básico'],
})
assert.deepEqual(compareProfile(profiled.people[0], { title, skills }), {
  goal: true, shared: ['Inventario', 'Preparación de pedidos'], pending: ['Excel'],
})
reject(profiled, { type: 'profile', code: 'OM-999', role: title, skills })
reject(profiled, { type: 'profile', code, role: title, skills: Array.from({ length: 16 }, (_, i) => 'Tarea ' + i) })

const company = save(profiled, { type: 'company', name: 'Logística Sur', sector: 'Transporte' })
reject(company, { type: 'company', name: ' LOGISTICA   SUR ', sector: 'Otro' })
const opening = {
  type: 'vacancy' as const, title, companyId: company.companies![0].id, deadline: today,
  skills, capacity: 1, location: 'Presencial',
}
reject(legacy, opening)
reject(company, { ...opening, deadline: '2027-02-29' })
reject(company, { ...opening, capacity: 0 })
reject(company, { ...opening, skills: ['  '] })
const created = save(company, opening)
reject(created, opening)
const vacancy = created.vacancies![0]
const id = vacancy.id
assert.equal(vacancyState(vacancy, today), 'Abierta')
assert.equal(vacancyState(vacancy, next), 'Vencida')
assert.equal(summarize(created, next).positions, 0)
const refer = { type: 'refer' as const, id, code, next, agreed: true }
const applied = { type: 'progress' as const, id, code, next, stage: 'applied' as const }
reject(company, refer)
reject(created, { ...refer, code: 'OM-999' })
reject(created, { ...refer, agreed: false })
reject(created, { ...refer, next: '2026-12-06' })
reject(created, refer, next)
reject(created, applied)
const referred = save(created, refer)
reject(referred, refer)
assert.equal(dueDate(referred.people[0]), next)
assert.equal(referred.people[0].history[0].vacancyId, id)
assert.equal(summarize(referred, today).applied, 0)
assert.equal(summarize(referred, today).contacted, 0)

// A deadline or manual closure only stops new referrals. Existing outcomes can still arrive.
const closed = save(referred, { type: 'closeVacancy', id })
assert.equal(vacancyState(closed.vacancies![0], today), 'Cerrada')
reject(closed, { ...refer, code: other })
assert.equal(summarize(save(closed, applied), today).applied, 1)
const ended = save(referred, { ...applied, stage: 'ended' }, next)
assert.equal(dueDate(ended.people[0]), next)
reject(ended, applied, next)

const second = save(referred, { ...refer, code: other })
assert.equal(summarize(second, today).positions, 1)
const submitted = save(second, applied)
reject(submitted, applied)
const interviewed = save(submitted, { ...applied, stage: 'interview' })
reject(interviewed, applied)
const hire = { ...applied, stage: 'hired' as const, next: '' }
const filled = save(interviewed, hire)
assert.equal(vacancyState(filled.vacancies![0], today), 'Cubierta')
assert.equal(dueDate(filled.people[0]), '')
reject(filled, hire)
reject(filled, { ...hire, code: other })
reject(filled, { type: 'profile', code, role: title, skills })
const report = summarize(filled, today)
assert.equal(report.placements, 1)
assert.equal(report.hired, 1)
assert.equal(report.interviews, 1)
assert.equal(report.openVacancies, 0)
assert.equal(report.positions, 0)
assert.ok(Object.values(report).every(Number.isInteger))

const additional = save(filled, { ...opening, title: 'Operador de bodega' })
const anotherId = additional.vacancies![1].id
reject(additional, { ...refer, id: anotherId })
const finalReport = summarize(save(additional, { ...refer, id: anotherId, code: other }), today)
assert.equal(finalReport.referrals, 3)
assert.equal(finalReport.referredPeople, 2)
assert.equal(finalReport.positions, 1)
console.log('Municipal vacancies: PASS')
