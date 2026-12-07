import assert from 'node:assert/strict'
import { proposeStep } from '../lib/dtc/municipal-adaptive-proposal'
import { interventionEngine } from '../lib/dtc/municipal-intervention-engine'
import type { Intervention, InterventionOutcome } from '../lib/dtc/municipal-interventions'
import type { Person } from '../lib/dtc/municipal-office'
import type { PortalUpdate } from '../lib/dtc/municipal-portal'
import type { PreventionSignal } from '../lib/dtc/municipal-prevention'

const today = '2027-01-05'
const yesterday = '2027-01-04'
const tomorrow = '2027-01-06'
const base: Person = {
  code: 'OM-101', role: 'Ventas', created: '2026-11-20', situation: 'apply', setting: 'individual',
  date: '2027-01-26', history: [],
}
const signal: PreventionSignal = {
  code: base.code, id: 's1', kind: 'opportunity', priority: 'soon', due: tomorrow, need: 'training',
  destination: 'workshop', workshopId: 'course-1', title: 'Taller', facts: ['Hay cupos'], action: 'Revisar el taller',
}
const help: PortalUpdate = { id: 'u1', kind: 'help', day: today, target: 'task-apply-0', label: 'Ayuda' }
const missed = { day: yesterday, outcome: 'missed', next: tomorrow } as const
function result(outcome: InterventionOutcome, day = yesterday): Intervention {
  return { id: 'i1', day: '2026-12-27', due: '2027-01-03', by: 'staff', signalId: 'previous',
    need: 'contact', action: 'timing', result: { day, by: 'staff', outcome } }
}
function propose(changes: Partial<Person> = {}, signals: PreventionSignal[] = [], day = today) {
  const person = { ...base, ...changes }
  const engine = interventionEngine({ people: [person], workshops: [] }, day)
  const before = structuredClone({ person, signals })
  const proposal = proposeStep(person, day, signals, engine)
  assert.deepEqual({ person, signals }, before)
  return proposal
}

const initial = propose()
assert.ok(initial?.key && initial.reason)
assert.deepEqual([initial.source, initial.need], ['initial', 'vacancy'])
assert.equal(initial.date, '2027-01-12')
assert.equal(propose({ date: yesterday })?.date, today)
assert.equal(propose({ created: tomorrow }), undefined)
assert.equal(propose({ history: [{ day: today, outcome: 'closed', next: '' }] }), undefined)
assert.equal(propose({ ownerId: 'other' }, [], tomorrow)?.key, initial.key)
assert.equal(propose({ situation: 'interview' })?.action, 'rehearsal')
assert.equal(propose({ situation: 'followup' })?.action, 'checkin')
assert.equal(propose({ situation: 'cv' })?.need, 'commitment')
assert.equal(propose({ situation: 'training' })?.need, 'training')
const suggested = propose({}, [signal])
assert.ok(suggested)
assert.deepEqual([suggested.source, suggested.need], ['signal', 'training'])
assert.notEqual(suggested.key, initial.key)
assert.equal(propose({}, [{ ...signal, title: 'Texto actualizado' }])?.key, suggested.key)
assert.equal(suggested.date, tomorrow)
assert.notEqual(propose({}, [{ ...signal, id: 's2', workshopId: 'course-2' }])?.key, suggested.key)
assert.equal(propose({}, [{ ...signal, code: 'OM-999' }])?.key, initial.key)

const support = propose({ portalUpdates: [help] }, [signal])
assert.ok(support)
assert.deepEqual([support.source, support.need, support.date], ['obstacle', 'support', today])
assert.equal(propose({ portalUpdates: [{ ...help, reviewed: today }] })?.key, initial.key)
assert.equal(propose({ portalUpdates: [{ ...help, day: tomorrow }] })?.key, initial.key)
assert.equal(propose({ portalUpdates: [{ ...help, target: 'old' }] })?.key, initial.key)
const completed: PortalUpdate = { ...help, id: 'u2', kind: 'completed' }
const progress = propose({ portalUpdates: [help, completed] })
assert.equal(progress?.source, 'progress')
assert.equal(progress?.need, 'vacancy')
assert.notEqual(progress?.key, support.key)

const contact = propose({ history: [missed] })
assert.equal(contact?.need, 'contact')
assert.equal(propose({ history: [{ ...missed, day: '2026-12-23' }] })?.need, 'contact')
assert.equal(propose({ history: [{ ...missed, day: '2026-12-22' }] })?.source, 'initial')
assert.equal(propose({ history: [{ ...missed, day: tomorrow }] })?.key, initial.key)
assert.notEqual(propose({ history: [missed, { ...missed, day: today }] })?.key, contact?.key)
assert.equal(propose({ history: [missed, { ...missed, day: today, outcome: 'applied' }] })?.action, 'rehearsal')
assert.equal(propose({ history: [{ ...missed, outcome: 'interview' }] })?.action, 'checkin')
assert.equal(propose({ history: [{ ...missed, outcome: 'contacted', agreementResult: 'pending' }] })?.need, 'commitment')
assert.equal(propose({ history: [{ ...missed, outcome: 'contacted', agreementResult: 'late' }] })?.source, 'progress')

// A known outcome on the same day supersedes the old obstacle. A failure rotates the action.
const failed = result('notAchieved')
const retry = propose({ history: [missed], interventions: [failed] })
assert.ok(retry)
assert.deepEqual([retry.source, retry.need, retry.action], ['result', 'contact', 'channel'])
const success = propose({ history: [missed], interventions: [result('achieved')] })
assert.equal(success?.need, 'vacancy')
assert.notEqual(success?.key, retry.key)
assert.equal(propose({ interventions: [result('unknown')] })?.key, initial.key)
assert.equal(propose({ interventions: [result('notAchieved', tomorrow)] })?.key, initial.key)
assert.equal(propose({ interventions: [{ ...failed, action: 'channel' }] })?.action, 'timing')
const open: Intervention = { ...result('achieved'), need: 'vacancy', action: 'requirements', day: '2026-12-29', due: today }
assert.equal(propose({ interventions: [open] })?.action, 'checkin')
assert.equal(propose({ interventions: [open], history: [{ ...missed, day: today, outcome: 'applied' }] }), undefined)
assert.equal(propose({ interventions: [open], history: [{ ...missed, day: today, outcome: 'applied' }] }, [], tomorrow)?.action, 'rehearsal')
assert.equal(propose({ interventions: [{ ...open, day: tomorrow, due: '2027-01-13', result: undefined }] })?.key, initial.key)

// New office evidence can change the preferred action. A known failure still calls for the alternative.
const people: Person[] = Array.from({ length: 60 }, (_, i): Person => ({
  ...base, code: 'OM-' + (200 + i),
  interventions: [{ ...result(i < 30 ? 'achieved' : 'notAchieved'), id: 'case-' + i,
    need: 'vacancy', action: i < 30 ? 'rehearsal' : 'requirements' }],
}))
const informed = interventionEngine({ people, workshops: [] }, today)
const learned = proposeStep(base, today, [], informed)
assert.equal(learned?.action, 'rehearsal')
assert.notEqual(learned?.key, initial.key)
const unsuccessful: Intervention = { ...failed, need: 'vacancy', action: 'rehearsal' }
assert.equal(proposeStep({ ...base, interventions: [unsuccessful] }, today, [], informed)?.action, 'requirements')

console.log('Propuesta adaptativa municipal OK')
