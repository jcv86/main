import assert from 'node:assert/strict'
import { caseEvents } from '../lib/dtc/municipal-case-events'
import type { Office, Person, Workshop } from '../lib/dtc/municipal-office'
import type { Vacancy } from '../lib/dtc/municipal-vacancies'

const today = '2027-01-29'
const future = '2027-01-30'
const code = 'OM-101'
const other = 'OM-102'
const by = 'internal-staff-id'
const former = 'internal-former-id'
const team = { userId: by, supervisor: false, members: [{ id: by, name: 'Ana' }] }
const proposal = { key: 'internal-key', need: 'contact', action: 'channel', reason: 'Sin respuesta',
  source: 'obstacle', date: '2026-11-06' } as const
const profile = { day: '2026-11-04', by, previousRole: 'Cajero', previousSkills: ['Arqueo'], role: 'Bodeguero', skills: ['Inventario'] }
const person: Person = {
  code, role: 'Objetivo futuro', skills: ['Competencia futura'], created: '2026-11-01',
  date: '2026-11-03', situation: 'apply', setting: 'individual',
  profileHistory: [profile, { day: future, by, previousRole: profile.role, previousSkills: profile.skills,
    role: 'Objetivo futuro', skills: ['Competencia futura'] }],
  history: [
    { day: '2026-11-03', outcome: 'missed', next: '2026-11-05' },
    { day: '2026-11-10', outcome: 'planned', next: '2026-11-20', agreement: {
      skill: 'Excel', practice: 'Ordenar pedidos', proof: 'Tabla comparativa', training: 'Uso de filtros',
    } },
    { day: '2026-11-21', outcome: 'contacted', next: '2026-11-26', agreementResult: 'late' },
    { day: '2026-12-02', outcome: 'hired', hireDate: '2026-12-01', next: '' },
    { day: future, outcome: 'referred', next: future, vacancy: 'Vacante futura' },
  ],
  assignments: [{ day: '2026-11-02', by, from: former, to: by }, { day: future, by, to: former }],
  prevention: [{ day: '2026-11-05', signalId: 'internal-signal', decision: 'reviewed', by: former, kind: 'contact' }],
  portalUpdates: [
    { day: '2026-11-04', id: 'help', target: 'task-apply-1', kind: 'help', label: 'Solicita apoyo', reviewed: '2026-11-05' },
    { day: '2026-11-18', id: 'task', target: 'agreement-1', kind: 'completed', label: 'Tarea terminada', reviewed: future },
    { day: future, id: 'future', target: 'task', kind: 'help', label: 'Aviso futuro' },
  ],
  planReviews: [
    { id: 'approval', day: '2026-11-05', by, decision: 'approve', proposal, date: proposal.date, action: proposal.action },
    { id: 'done', day: proposal.date, by, decision: 'done', proposal, interventionId: 'action', approvalId: 'approval' },
  ],
  interventions: [{ id: 'action', day: proposal.date, due: '2026-11-13', by, need: 'contact', action: 'channel',
    signalId: 'plan-approval', result: { day: '2026-11-09', by: former, outcome: 'achieved' } }],
  retention: [
    { day: '2026-12-31', checkpoint: 30, result: 'unreachable' },
    { day: '2027-01-01', checkpoint: 30, result: 'retained' },
    { day: future, checkpoint: 60, result: 'ended' },
  ],
}
const course: Workshop = { id: 'excel', title: 'Excel', date: '2026-11-17', capacity: 3,
  enrolled: [code, other], present: [code], status: 'finished' }
const office: Office = {
  people: [person, { ...person, code: other, role: 'Ficha privada', history: [] }],
  workshops: [
    course, { ...course, id: 'foreign', title: 'Taller privado', enrolled: [other], present: [other] },
    { ...course, id: 'open', status: 'open' }, { ...course, id: 'cancelled', status: 'cancelled' },
    { ...course, id: 'future', date: future }, { ...course, id: 'absent', title: 'Logística', present: [other] },
  ],
}
const before = structuredClone(office)
const events = caseEvents(office, person, today, team)
const ids = events.map(e => e.id)
assert.deepEqual(ids.slice().sort(), [
  'intake', 'profile-0', 'assignment-0', 'prevention-0', 'history-0', 'history-1', 'history-2', 'history-3',
  'portal-help', 'portal-review-help', 'portal-task', 'plan-approval', 'int-action', 'result-action',
  'workshop-excel', 'workshop-absent', 'retention-0', 'retention-1',
].sort())
assert.ok(events.every(e => e.day <= today && e.title && e.source))
const dates = events.map(e => e.day)
assert.deepEqual(dates, [...dates].sort().reverse())
assert.doesNotMatch(JSON.stringify(events), /internal-|OM-102|privad[ao]|futur[ao]/i)
const event = (id: string) => events.find(e => e.id === id)!
assert.equal(event('int-action').by, 'Ana')
assert.equal(event('result-action').by, undefined)
assert.equal(event('prevention-0').by, undefined)
for (const value of ['Cajero', 'Arqueo', 'Bodeguero', 'Inventario']) assert.ok(JSON.stringify(event('profile-0')).includes(value))
assert.match(JSON.stringify(event('history-1')), /Tabla comparativa/)
assert.match(JSON.stringify(event('history-2')), /fuera de plazo/i)
assert.equal(event('history-3').day, '2026-12-02')
assert.notDeepEqual(event('workshop-excel').details, event('workshop-absent').details)

// An action can be visible before its result. Scheduled reviews are not observations.
const at = (day: string) => caseEvents(office, person, day, team).map(e => e.id)
assert.deepEqual(at('2026-10-31'), [])
assert.ok(at(proposal.date).includes('int-action'))
assert.ok(!at(proposal.date).includes('result-action'))
assert.ok(!at('2026-12-30').some(id => id.startsWith('retention-')))
assert.deepEqual(at('2026-12-31').filter(id => id.startsWith('retention-')), ['retention-0'])
assert.deepEqual(at(future).filter(id => id.startsWith('retention-')), ['retention-2', 'retention-1', 'retention-0'])

// A referral may exist in both journals. Do not infer when its current stage was reached.
const vacancy: Vacancy = {
  id: 'v1', companyId: 'c1', title: 'Bodega', location: 'Presencial', capacity: 1, skills: ['Excel'],
  status: 'closed', deadline: '2026-12-01', referrals: [{ code, day: profile.day, stage: 'hired' }],
}
const legacy: Person = { ...person, history: [], profileHistory: undefined, interventions: [] }
const related = { ...office, vacancies: [vacancy] }
const fallback = caseEvents(related, legacy, today, team)
assert.ok(fallback.some(e => e.id === 'plan-done'))
assert.deepEqual(fallback.filter(e => e.kind === 'career').map(e => e.day), [profile.day])
const referred: Person = { ...legacy, history: [{ day: profile.day, outcome: 'referred', next: today, vacancyId: vacancy.id }] }
assert.deepEqual(caseEvents(related, referred, today, team).filter(e => e.kind === 'career').map(e => e.id), ['history-0'])
assert.deepEqual(caseEvents(related, { ...legacy, code: 'OM-999' }, today, team).filter(e => e.kind === 'career'), [])
assert.deepEqual(caseEvents(office, person, today, team), events)
assert.deepEqual(office, before)

console.log('Cronología municipal OK')
