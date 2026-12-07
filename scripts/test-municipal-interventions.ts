import assert from 'node:assert/strict'
import { applyChange, summarize, type Office, type Change } from '../lib/dtc/municipal-office'
import { buildPortal } from '../lib/dtc/municipal-portal'
import { interventionCandidates } from '../lib/dtc/municipal-interventions'
import { interventionEngine } from '../lib/dtc/municipal-intervention-engine'

const team = { userId: 'staff', supervisor: false, members: [{ id: 'staff', name: 'A' }, { id: 'other', name: 'B' }] }
const code = 'OM-101'
const today = '2026-12-29'
const office: Office = { workshops: [], people: [{ code, role: 'Ventas', created: '2026-12-01',
  situation: 'apply', setting: 'fair', date: today, history: [
    { day: '2026-12-26', outcome: 'missed', next: today }, { day: today, outcome: 'missed', next: '2027-01-01' },
  ] }] }
const signal = interventionCandidates(office, today)[0]
assert.equal(signal.need, 'contact')
const action = { type: 'intervene', code, signalId: signal.id, action: 'channel' } as const
const save = (data: Office, change: Change, day = today, member = team) => {
  const result = applyChange(data, change, day, member)
  if (typeof result === 'string') throw Error(result)
  return result
}
const reject = (data: Office, change: Change, day = today) => assert.equal(typeof applyChange(data, change, day, team), 'string')
assert.equal(typeof applyChange(office, action, today), 'string')
assert.equal(typeof applyChange(office, action, today, { ...team, members: [] }), 'string')
reject(office, { ...action, action: 'steps' })
reject(office, { ...action, signalId: 'fake' })
reject(office, { ...action, code: 'OM-102' })
reject(save(office, { type: 'prevention', code, signalId: signal.id, decision: 'reviewed' }), action)
const forged = { ...action, suggested: 'timing', by: 'other', due: today, need: 'vacancy' }
const started = save(office, forged)
const row = started.people[0].interventions![0]
assert.deepEqual([row.by, row.day, row.need, row.due, row.suggested], ['staff', today, 'contact', '2027-01-05', undefined])
assert.equal(office.people[0].interventions, undefined)
assert.deepEqual(summarize(started, today), summarize(office, today))
const portal = (o: Office) => buildPortal(o, code, { role: 'Ventas', skills: [], excluded: [] }, today)
assert.deepEqual(portal(started), portal(office))
reject(started, action)
assert.deepEqual(interventionCandidates(started, '2027-01-01'), [])
const result = { type: 'interventionResult', code, id: row.id, outcome: 'unknown' } as const
reject(started, result, row.due)
reject(started, { ...result, outcome: 'notAchieved' }, row.due)
reject(started, { ...result, id: 'fake', outcome: 'achieved' })
reject(started, { ...result, outcome: 'forged' } as unknown as Change)
const early = save(started, { ...result, outcome: 'achieved' })
assert.equal(interventionEngine(early, row.due).stats('contact')[1].total, 0)
assert.equal(interventionEngine(early, '2027-01-06').stats('contact')[1].success, 1)
assert.deepEqual(interventionCandidates(early, '2027-01-01'), [])
const closed = save(started, { type: 'follow', code, outcome: 'closed', next: '' })
const later = '2027-01-06'
const unknown = save(closed, result, later)
reject(unknown, result, later)
const confirmed = save(unknown, { ...result, outcome: 'notAchieved' }, later, { ...team, userId: 'other' })
assert.equal(confirmed.people[0].interventions![0].result?.by, 'other')
assert.equal(unknown.people[0].interventions![0].result?.outcome, 'unknown')
reject(confirmed, { ...result, outcome: 'achieved' }, later)
assert.deepEqual(portal(confirmed), portal(closed))
console.log('Intervenciones municipales · registro, seguimiento, privacidad y control de duplicados OK')
