import assert from 'node:assert/strict'
import { adaptivePlans } from '../lib/dtc/municipal-adaptive'
import { interventionCatalog } from '../lib/dtc/municipal-interventions'
import { applyChange, summarize, type Change, type Office, type Person } from '../lib/dtc/municipal-office'
import { buildPortal } from '../lib/dtc/municipal-portal'

const today = '2026-12-29'
const inSeven = '2027-01-05'
const code = 'OM-101'
const team = { userId: 'staff', supervisor: false, members: [{ id: 'staff', name: 'A' }, { id: 'peer', name: 'B' }] }
const outsider = { ...team, userId: 'outsider', supervisor: true }
const person: Person = {
  code, role: 'Ventas', situation: 'apply', setting: 'individual', created: today, date: today, history: [],
}
const office: Office = { people: [person, { ...person, code: 'OM-102', role: 'privado-otro-cargo' }], workshops: [] }
const snapshot = structuredClone(office)
const portal = (data: Office, day = today) => buildPortal(data, code, { role: 'Ventas', skills: [], excluded: [] }, day)
const originalPortal = portal(office)
assert.ok(originalPortal)
const plan = (data: Office, day = today) => {
  const row = adaptivePlans(data, day).find(p => p.person.code === code)
  assert.ok(row)
  return row
}
function save(data: Office, change: Change, day = today, member = team) {
  const result = applyChange(data, change, day, member)
  if (typeof result === 'string') throw new Error(result)
  return result
}
function reject(data: Office, change: Change, day = today, member = team) {
  const before = structuredClone(data)
  assert.equal(typeof applyChange(data, change, day, member), 'string', JSON.stringify(change))
  assert.deepEqual(data, before)
}

const initial = plan(office)
assert.equal(initial.status, 'review')
const { proposal } = initial
assert.ok(proposal?.key && proposal.reason)
assert.equal(proposal.source, 'initial')
assert.deepEqual(plan(office).proposal, proposal)
assert.doesNotMatch(JSON.stringify(proposal), /privado-/)
assert.ok(proposal.date >= today && proposal.date <= inSeven)
const choices = interventionCatalog[proposal.need].actions
assert.ok(choices.includes(proposal.action))
const alternative = choices.find(action => action !== proposal.action)
assert.ok(alternative)
const wrong = proposal.need === 'contact' ? 'practice' : 'channel'
const approve = { type: 'planReview', code, key: proposal.key, decision: 'approve', date: today, action: alternative } as const
const dismiss = { type: 'planReview', code, key: proposal.key, decision: 'dismiss' } as const
assert.equal(typeof applyChange(office, approve, today), 'string')
reject(office, approve, today, outsider)
reject(office, dismiss, today, outsider)
reject(office, { ...approve, code: 'OM-999' })
reject(office, { ...approve, code: 'OM-102' })
reject(office, { ...approve, key: 'obsolete' })
reject(office, { ...dismiss, key: 'obsolete' })
reject(office, { ...approve, action: wrong })
for (const date of ['2026-12-28', '2027-01-06', '2026-12-32', '']) reject(office, { ...approve, date })
assert.equal(plan(save(office, { ...approve, date: inSeven })).active?.date, inSeven)

// Approval stores the operator's choice and the server proposal. It does not perform the action.
const forged = { ...approve, by: 'outsider', proposal: { ...proposal, reason: 'privado-inyectado' }, due: today }
const approved = save(office, forged)
const approval = plan(approved)
assert.equal(approval.status, 'approved')
const active = approval.active
assert.ok(active?.id)
assert.deepEqual(active.proposal, proposal)
assert.deepEqual([active.decision, active.day, active.by, active.action, active.date], ['approve', today, team.userId, alternative, today])
assert.deepEqual(approved.people[0].planReviews, [active])
assert.deepEqual(approved.people[0].interventions ?? [], [])
assert.deepEqual(approved.people[0].history, person.history)
assert.deepEqual(approved.people[1], snapshot.people[1])
reject(approved, approve)
reject(approved, dismiss)

const done = { type: 'planStep', code, id: active.id, decision: 'done' } as const
const cancel = { ...done, decision: 'cancel' } as const
reject(approved, done, today, outsider)
reject(approved, cancel, today, outsider)
reject(approved, { ...done, code: 'OM-102' })
reject(approved, { ...done, id: 'obsolete' })
const cancelled = save(approved, cancel)
assert.equal(plan(cancelled).active, undefined)
assert.deepEqual(cancelled.people[0].interventions ?? [], [])
reject(cancelled, done)
reject(cancelled, cancel)

const dismissed = save(office, dismiss)
assert.equal(plan(dismissed).status, 'dismissed')
assert.equal(plan(dismissed).active, undefined)
assert.deepEqual(dismissed.people[0].interventions ?? [], [])
reject(dismissed, dismiss)
const reconsidered = save(dismissed, approve)
assert.equal(plan(reconsidered).status, 'approved')
assert.deepEqual(reconsidered.people[0].planReviews?.map(r => r.decision), ['dismiss', 'approve'])
assert.deepEqual(reconsidered.people[0].interventions ?? [], [])
const changed = { type: 'follow', code, outcome: 'support', next: '2027-01-02' } as const
const refreshed = save(dismissed, changed)
assert.equal(plan(refreshed).status, 'review')
assert.notEqual(plan(refreshed).proposal?.key, proposal.key)
reject(refreshed, approve)
reject(refreshed, dismiss)
const outdated = save(approved, changed)
reject(outdated, done)
const replacement = plan(outdated).proposal
assert.ok(replacement && replacement.key !== proposal.key)
const declined = save(outdated, { ...dismiss, key: replacement.key })
assert.equal(plan(declined).status, 'dismissed')
assert.deepEqual(plan(declined).active, active)
assert.deepEqual(declined.people[0].interventions ?? [], [])
reject(declined, done)
const replaced = save(declined, { ...approve, key: replacement.key, action: replacement.action })
assert.equal(plan(replaced).status, 'approved')
assert.notEqual(plan(replaced).active?.id, active.id)
reject(replaced, done)
const closed = save(approved, { type: 'follow', code, outcome: 'closed', next: '' })
reject(closed, done)
reject(closed, approve)

// A second operator records execution. Seven calendar days start on execution, not approval.
const executedOn = '2026-12-30'
const forgedStep = { ...done, action: wrong, by: 'outsider', due: today }
const executed = save(approved, forgedStep, executedOn, { ...team, userId: 'peer' })
const recorded = executed.people[0].interventions
assert.equal(recorded?.length, 1)
const intervention = recorded![0]
assert.ok(intervention.id)
assert.deepEqual([intervention.need, intervention.action, intervention.by, intervention.day, intervention.due],
  [proposal.need, alternative, 'peer', executedOn, '2027-01-06'])
assert.equal(intervention.result, undefined)
assert.equal(intervention.suggested, proposal.action)
const completion = executed.people[0].planReviews?.at(-1)
assert.deepEqual([completion?.decision, completion?.approvalId, completion?.interventionId], ['done', active.id, intervention.id])
const waiting = plan(executed, executedOn)
assert.equal(waiting.active, undefined)
assert.equal(waiting.status, 'waiting')
assert.equal(waiting.waiting?.id, intervention.id)
reject(executed, done, executedOn)
reject(executed, approve, executedOn)
reject(executed, cancel, executedOn)
assert.deepEqual(executed.people[0].history, person.history)
assert.deepEqual(executed.people[1], snapshot.people[1])

// Unknown results remain pending. A confirmed result should produce a fresh, reviewable proposal.
const later = '2027-01-07'
const outcome = { type: 'interventionResult', code, id: intervention.id, outcome: 'unknown' } as const
reject(executed, outcome, intervention.due)
const unknown = save(executed, outcome, later)
assert.equal(plan(unknown, later).status, 'waiting')
const confirmed = save(unknown, { ...outcome, outcome: 'notAchieved' }, later)
const revised = plan(confirmed, later)
assert.equal(revised.status, 'review')
assert.equal(revised.waiting, undefined)
assert.equal(revised.proposal?.source, 'result')
assert.equal(revised.proposal?.need, intervention.need)
assert.equal(revised.proposal?.action, proposal.action)
assert.notEqual(revised.proposal?.key, proposal.key)
reject(confirmed, done, later)
reject(confirmed, { ...approve, date: later }, later)
assert.deepEqual(portal(confirmed, later), portal(snapshot, later))

// Reviews and staff-only interventions must not leak into the portal or alter outcome metrics.
assert.deepEqual(portal(executed, executedOn), portal(snapshot, executedOn))
assert.deepEqual(summarize(executed, executedOn), summarize(snapshot, executedOn))
for (const data of [approved, cancelled, dismissed, reconsidered, executed]) {
  assert.deepEqual(portal(data), originalPortal)
  assert.deepEqual(summarize(data, today), summarize(snapshot, today))
}
assert.deepEqual(office, snapshot)
assert.deepEqual(approved.people[0].planReviews, [active])
assert.deepEqual(approved.people[0].interventions ?? [], [])
console.log('Plan adaptativo municipal · revisión, ejecución, vigencia y privacidad OK')

// New evidence received later on the very same day takes priority over a confirmed outcome.
const withHelp = save(confirmed, { type: 'follow', code, outcome: 'support', next: later }, later)
assert.equal(plan(withHelp, later).proposal?.need, 'support')
assert.equal(plan(withHelp, later).proposal?.source, 'obstacle')
const withRequest = structuredClone(confirmed)
withRequest.people[0].portalUpdates = [{ kind: 'help', id: 'help-now', day: later, target: 'task-apply-0', label: 'Ayuda' }]
assert.equal(plan(withRequest, later).proposal?.need, 'support')
