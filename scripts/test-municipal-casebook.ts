import assert from 'node:assert/strict'
import { buildCasebook } from '../lib/dtc/municipal-casebook'
import { applyChange, type Office, type Person } from '../lib/dtc/municipal-office'
import { adaptivePlans } from '../lib/dtc/municipal-adaptive'

const day = '2027-01-15'
const code = 'OM-101'
const team = { userId: 'internal-id', members: [{ id: 'internal-id', name: 'Ana' }], supervisor: false }
const base: Person = { code, created: '2026-10-01', date: day, setting: 'individual', situation: 'apply',
  ownerId: team.userId, role: 'Bodega', skills: ['Inventario'], history: [] }
const load = (person: Person) => ({
  people: [person, { ...base, role: 'Otro perfil privado', code: 'OM-102' }], workshops: [],
})
const show = (o: Office) => {
  const before = structuredClone(o)
  const book = buildCasebook(o, code, day, team)
  assert.ok(book)
  assert.deepEqual(o, before)
  assert.doesNotMatch(JSON.stringify(book), /internal-id|privado|OM-102|secreto/)
  for (const row of book.summary) {
    if (row.eventId) assert.ok(book.events.some(e => e.id === row.eventId))
  }
  return book
}
const first = load(base)
assert.equal(buildCasebook(first, 'OM-999', day, team), null)
assert.equal(buildCasebook(first, code, day, { ...team, members: [] }), null)
assert.equal(buildCasebook(first, code, '2026-09-30', team), null)
assert.equal(show(first).owner, 'Ana')
assert.equal(show(first).events.length, 1)
const plan = adaptivePlans(first, day, code)[0].proposal!
const approved = applyChange(first, { type: 'planReview', code, key: plan.key,
  decision: 'approve', action: plan.action, date: day }, day, team)
if (typeof approved === 'string') throw Error(approved)
assert.ok(show(approved).summary.some(s => s.label === 'Acción aprobada'))
const request: Person = { ...approved.people[0], portalUpdates: [
  { id: 'u', day, kind: 'help', label: 'Ayuda', target: 'task-apply-0' },
  { id: 'secret', day: '2027-01-16', kind: 'completed', label: 'secreto', target: 'task-apply-0' },
] }
const pending = show(load(request))
assert.equal(pending.summary[0].eventId, 'portal-u')
assert.equal(pending.summary[0].priority, true)
assert.ok(pending.summary.some(s => s.label === 'Ajuste por aprobar'))
assert.ok(!pending.summary.some(s => s.label === 'Acción aprobada'))
const agreement: Person = { ...base, history: [
  { day: '2026-12-15', outcome: 'applied', next: day },
  { day: '2027-01-08', outcome: 'planned', next: '2027-01-14', agreement: {
    practice: 'Preparar tabla', skill: 'Excel', proof: 'Mostrar planilla', training: 'Ejercitar fórmulas',
  } },
], portalUpdates: [{ day, kind: 'completed', label: 'Entrega', id: 'd', target: 'agreement-1' }] }
const delivered = show(load(agreement))
assert.ok(delivered.summary.some(s => s.label === 'Entrega informada' && s.text.includes('Mostrar planilla') && !s.priority))
assert.ok(delivered.summary.some(s => s.eventId === 'history-0'))
const waiting: Person = { ...base, history: [{ day, outcome: 'closed', next: '' }], interventions: [{
  id: 'old', signalId: 'hidden', need: 'contact', action: 'timing', by: team.userId, day: '2027-01-01', due: '2027-01-08',
  result: { day: '2027-01-16', by: team.userId, outcome: 'achieved' },
}] }
const closed = show(load(waiting))
assert.equal(closed.state, 'Atención cerrada')
assert.equal(closed.summary[0].eventId, 'int-old')
assert.equal(closed.summary[0].target, 'interventions')
assert.ok(!closed.summary.some(row => row.target === 'plans'))
assert.ok(!closed.events.some(row => row.id === 'result-old'))
const hired: Person = { ...base, history: [{ day: '2026-11-30', outcome: 'hired', next: '' }],
  retention: [{ day, checkpoint: 30, result: 'unreachable' }] }
const retry = show(load(hired))
assert.ok(retry.summary.some(s => s.date === '2027-01-16' && s.eventId === 'retention-0'))
const ended = show(load({ ...hired, retention: [{ day, checkpoint: 30, result: 'ended' }] }))
assert.equal(ended.state, 'Empleo finalizado')
assert.ok(!ended.summary.some(s => s.date || s.target === 'plans'))
const old = show(load({ ...base, role: 'secreto', skills: ['secreto'], profileHistory: [{
  day: '2027-01-16', previousRole: base.role, previousSkills: base.skills!, role: 'secreto', skills: ['secreto'],
}] }))
assert.equal(old.role, base.role)
assert.deepEqual(old.skills, base.skills)
console.log('Expediente municipal · trazabilidad, traspaso, vigencia, permanencia y privacidad OK')
