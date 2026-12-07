import assert from 'node:assert/strict'
import { answerAdvisor, type AdvisorAnswer } from '../lib/dtc/municipal-advisor'
import { buildCasebook, type Casebook } from '../lib/dtc/municipal-casebook'
import type { Office, Person } from '../lib/dtc/municipal-office'

const today = '2027-01-15'
const team = { userId: 'private-user-id', members: [{ id: 'private-user-id', name: 'Paula Soto' }], supervisor: false }
const person: Person = {
  code: 'OM-101', created: '2026-12-03', date: '2026-12-09', setting: 'individual', situation: 'apply',
  ownerId: team.userId, role: 'Bodeguero', skills: ['Inventario', 'Preparación de pedidos'],
  assignments: [{ day: '2026-12-03', to: team.userId, by: team.userId }],
  history: [
    { day: '2026-12-09', outcome: 'applied', next: '2027-01-11' },
    { day: '2027-01-11', outcome: 'planned', next: '2027-01-17', agreement: {
      skill: 'Excel', practice: 'Preparar una tabla de existencias', training: 'Practicar fórmulas',
      proof: 'Mostrar la planilla con saldos',
    } },
  ],
  portalUpdates: [
    { day: today, id: 'help', target: 'agreement-1', kind: 'help', label: 'Necesito ayuda con la planilla' },
    { day: '2027-01-16', id: 'secret', target: 'agreement-1', kind: 'completed', label: 'Entrega futura reservada' },
  ],
}
const other: Person = { ...person, code: 'OM-102', role: 'Soldador', skills: ['Soldadura'], history: [], portalUpdates: [] }
const office: Office = { people: [person, other], workshops: [] }
const original = structuredClone(office)
const book = buildCasebook(office, person.code, today, team)!
const text = (answer: AdvisorAnswer) => [answer.title, ...answer.lines.map(line => line.text)].join(' ')

function ask(question: string, previous?: AdvisorAnswer, current: Casebook = book) {
  const before = structuredClone({ current, previous })
  const answer = answerAdvisor(current, today, question, previous)
  assert.deepEqual({ current, previous }, before)
  assert.ok(answer.title && answer.lines.length && answer.lines.every(line => line.text.trim()), question)
  assert.doesNotMatch(JSON.stringify(answer), /private-user-id|Entrega futura reservada|Soldador|Soldadura/i)
  for (const line of answer.lines) {
    if (line.eventId) assert.ok(current.events.some(event => event.id === line.eventId), question)
    if (line.target) assert.ok(['people', 'plans', 'interventions'].includes(line.target))
  }
  return answer
}

const skills = ask('¿Qué competencias tiene?')
assert.match(text(skills), /inventario/i)
assert.match(text(ask('Que competencias tiene')), /inventario/i)
assert.match(text(ask('¿Quién atiende esta ficha?')), /Paula Soto/i)
const pending = ask('¿Qué está pendiente?')
assert.ok(pending.lines.some(line => line.eventId === 'portal-help'))
const agreement = ask('¿Qué compromiso se acordó?')
assert.match(text(agreement), /Excel|planilla/i)
assert.ok(agreement.lines.some(line => line.eventId === 'history-1'))
const when = ask('¿Cuándo?', agreement)
assert.ok(when.lines.some(line => line.eventId === 'history-1'))
assert.match(text(when), /17[/-]01[/-]2027|2027-01-17|17 de enero/i)
const why = ask('¿Por qué?', pending)
assert.ok(why.lines.some(line => line.eventId === 'portal-help'))

const interview = ask('Prepara la entrevista de seguimiento')
assert.match(text(interview), /[¿?]/)
assert.ok(interview.lines.some(line => line.eventId === 'portal-help' || line.eventId === 'history-1'))
const plan = ask('Propón un plan de atención')
assert.ok(plan.lines.length >= 2)
assert.ok(plan.lines.some(line => line.eventId === 'portal-help' || line.eventId === 'history-1'))
assert.notEqual(plan.topic, interview.topic)

const absent = ask('¿Qué talleres realizó?')
assert.ok(absent.lines.every(line => !line.eventId))
assert.doesNotMatch(text(absent), /Inventario|Excel|Paula Soto/i)
for (const question of ['¿Qué competencias tiene OM 102?', '¿Qué competencias tiene OM102?', '¿Qué competencias tiene OM-102?', 'Compara OM-101 y OM-102']) {
  const rejected = ask(question, skills)
  assert.ok(rejected.lines.every(line => !line.eventId && !line.target))
  assert.doesNotMatch(text(rejected), /Inventario|Bodeguero|Excel|Paula Soto/i)
}
// A grouped executive summary must not hide other pending outcome checks.
const unresolved: Person = { ...person, history: [{ day: today, outcome: 'closed', next: '' }], portalUpdates: [],
  interventions: [
    { id: 'contact', day: '2027-01-04', due: '2027-01-11', by: team.userId, need: 'contact', action: 'timing',
      signalId: 'contact-signal', result: { day: '2027-01-13', by: team.userId, outcome: 'unknown' } },
    { id: 'course', day: '2027-01-02', due: '2027-01-09', by: team.userId, need: 'training', action: 'session',
      signalId: 'course-signal' },
  ],
}
const closed = buildCasebook({ people: [unresolved], workshops: [] }, person.code, today, team)!
const checks = ask('¿Qué está pendiente?', undefined, closed)
for (const id of ['result-contact', 'int-course']) assert.ok(checks.lines.some(row => row.eventId === id))
const afterClosure = ask('Propón un plan de atención', undefined, closed)
assert.ok(afterClosure.lines.every(row => row.target !== 'plans'))
const otherBook = buildCasebook(office, other.code, today, team)!
const unrelated = answerAdvisor(otherBook, today, '¿Cuándo?', agreement)
assert.doesNotMatch(JSON.stringify(unrelated), /OM-101|Excel|planilla|history-1/i)
assert.ok(unrelated.lines.every(line => !line.eventId))
const readOnly = ask('Aprueba el plan de atención')
assert.notEqual(readOnly.topic, plan.topic)
assert.ok(readOnly.lines.every(line => !line.eventId && !line.target))
assert.ok(ask('¿Qué pasó el 11/01/2027?').lines.some(line => line.eventId === 'history-1'))
assert.ok(ask('¿Y antes?', agreement).lines.some(line => line.eventId === 'history-0'))
assert.ok(ask('¿Qué pasó con Excel?').lines.some(line => line.eventId === 'history-1'))
assert.equal(ask('Aprueba el plan').topic, 'readonly')
const attendance = buildCasebook({ people: [person], workshops: [{ id: 't', title: 'Taller X', enrolled: [person.code],
  present: [], status: 'finished', date: today, capacity: 10 }] }, person.code, today, team)!
assert.ok(ask('¿A qué talleres asistió?', undefined, attendance).lines.every(row => !row.eventId))
assert.ok(ask('¿A qué taller faltó?', undefined, attendance).lines.some(row => row.eventId === 'workshop-t'))
assert.deepEqual(office, original)
console.log('Asistente municipal · lenguaje natural, contexto, fuentes y privacidad OK')
