import assert from 'node:assert/strict'
import { buildGuidance } from '../lib/dtc/municipal-guidance'
import type { Person, Workshop } from '../lib/dtc/municipal-office'
import { groundReading, readPosting, reconcileReading, sanitizePosting } from '../lib/dtc/municipal-posting'
import type { Vacancy } from '../lib/dtc/municipal-vacancies'

const posting = `Cargo: Auxiliar de bodega
Funciones: Preparar pedidos y registrar movimientos de stock.
Requisitos: Inventario, Preparación de pedidos, Excel.
Deseable: Manejo de transpaleta.
No se exige SAP.
Edad: 30 años
Contacto: +56 9 9988 1122
cv@example.org
12.345.678-5`
const title = 'Auxiliar de bodega'
const skills = ['Inventario', 'Preparación de pedidos', 'Excel']
const reading = { title, required: skills, desirable: ['Manejo de transpaleta'], duties: ['Preparar pedidos y registrar movimientos de stock'] }
assert.deepEqual(readPosting(posting), reading)
assert.deepEqual(reconcileReading(posting, {
  title: '', required: ['Inventario', 'SQL'], desirable: [], duties: [],
}), reading)
assert.deepEqual(reconcileReading('Requisitos: Excel avanzado, Inglés B2.', {
  title: '', required: ['Excel', 'Inglés'], desirable: [], duties: [],
}).required, ['Excel avanzado', 'Inglés B2'])
assert.doesNotMatch(sanitizePosting(posting), /9988|@|345|Edad/)
assert.deepEqual(groundReading(posting, {
  ...reading, required: [...skills, 'SAP', 'Manejo de transpaleta', 'SQL'], duties: [...reading.duties, '9988'],
}), reading)
assert.deepEqual(groundReading('Requisitos: Excel avanzado, Inglés B2, C++.', {
  title: 'Analista', required: ['Excel', 'Inglés', 'C', 'C++'], desirable: [], duties: [],
}), { title: '', required: ['C++'], desirable: [], duties: [] })
assert.deepEqual(readPosting('Requisitos: Excel\nDeseable: Excel').required, [])

assert.deepEqual(reconcileReading('Requisitos: Excel\nDeseable: Excel', {
  title: '', required: ['Excel'], desirable: [], duties: [],
}).required, [])

const today = '2026-12-07'
const person: Person = {
  code: 'OM-101', role: title, created: today, setting: 'fair', situation: 'apply', date: today,
  skills: ['Inventarios', 'PREPARACION DE PEDIDOS', 'Excel básico'], history: [],
}
const vacancy: Vacancy = {
  id: 'v1', companyId: 'c1', title, skills, location: 'Presencial', deadline: '2026-12-10',
  capacity: 1, status: 'open', referrals: [],
}
const workshop: Workshop = {
  id: 'w1', title: 'Excel para bodega', date: vacancy.deadline, capacity: 1, enrolled: [], present: [], status: 'open',
}
const guide = buildGuidance(person, vacancy, [workshop], today)
assert.deepEqual(guide.shared, skills.slice(0, 2))
assert.deepEqual(guide.pending, ['Excel'])
assert.equal(guide.actions[0].workshopId, workshop.id)
assert.ok(guide.actions[0].practice && guide.actions[0].proof && guide.actions[0].training)

const unavailable: Workshop[] = [
  { ...workshop, date: '2026-12-11' }, { ...workshop, date: '2026-12-06' },
  { ...workshop, enrolled: ['OM-102'] }, { ...workshop, enrolled: [person.code], capacity: 2 },
  { ...workshop, status: 'cancelled' }, { ...workshop, title: 'Excelencia en ventas' },
]
assert.equal(buildGuidance(person, vacancy, unavailable, today).actions[0].workshopId, undefined)
assert.equal(buildGuidance(person, { ...vacancy, status: 'closed' }, [workshop], today).actions[0].workshopId, undefined)
const unknown = buildGuidance({ ...person, skills: undefined, role: 'Cocina' }, vacancy, [], today)
assert.equal(unknown.goal, false)
assert.match(unknown.focus, /Cocina/)
assert.notEqual(guide.focus, buildGuidance({ ...person, situation: 'cv' }, vacancy, [], today).focus)
assert.equal(readPosting('Funciones: A, B\nC\nD\nE\nF\nG\nH').duties.length, 6)
assert.deepEqual(unknown.actions.map(action => action.skill), skills)
assert.deepEqual(buildGuidance({ ...person, skills }, vacancy, [], today).actions, [])

console.log('Copiloto municipal OK')
