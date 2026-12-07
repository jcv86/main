import assert from 'node:assert/strict'
import { applyChange, summarize, type Office, type Person } from '../lib/dtc/municipal-office'
import { assignCases, ownerOf, proposeTransfers, teamLoads, type TeamContext, type Transfer } from '../lib/dtc/municipal-team'

const today = '2026-12-07'
const past = '2026-12-02'
const future = '2027-01-10'
const members = [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Beto' }]
const staff: TeamContext = { members, userId: 'b', supervisor: false }
const lead: TeamContext = { members, userId: 'a', supervisor: true }

function person(code: string, date: string, ownerId?: string): Person {
  return { code, date, ownerId, role: 'Ventas', created: past, setting: 'fair', situation: 'apply', history: [] }
}

const office: Office = {
  people: [
    person('OM-1', future),
    { ...person('OM-2', past), history: [{ day: past, outcome: 'contacted', next: today }] },
    person('OM-3', past, 'former'),
    person('OM-4', past, 'a'),
    { ...person('OM-5', past, 'b'), history: [{ day: past, outcome: 'closed', next: '' }] },
  ],
  workshops: [],
}
const before = structuredClone(office)
assert.equal(ownerOf(office.people[2], members), undefined)
assert.equal(ownerOf(office.people[3], members), 'a')

function loads(current: Office) {
  return Object.fromEntries(teamLoads(current, members, today).map(row =>
    [row.id, [row.open, row.overdue, row.due, row.upcoming]]))
}
assert.deepEqual(loads(office), { a: [1, 1, 0, 0], b: [0, 0, 0, 0], unassigned: [3, 1, 1, 1] })
assert.deepEqual(proposeTransfers(office, [], today), [])
const proposal = proposeTransfers(office, members, today)
assert.deepEqual(proposal.map(t => t.code), ['OM-3', 'OM-2', 'OM-1'])

function save(current: Office, changes: Transfer[], context: TeamContext) {
  const snapshot = structuredClone(current)
  const result = assignCases(current, changes, context, today)
  if (typeof result === 'string') throw new Error(result)
  assert.deepEqual(current, snapshot)
  assert.deepEqual(result.people.map(p => p.history), current.people.map(p => p.history))
  assert.deepEqual(summarize(result, today), summarize(current, today))
  return result
}

const balanced = save(office, proposal, lead)
assert.equal(loads(balanced).a[0], 2)
assert.equal(loads(balanced).b[0], 2)
assert.deepEqual(proposeTransfers(balanced, members, today), [])

// Equal totals can hide an uneven distribution of urgent follow-ups.
const uneven: Office = {
  people: [person('OM-6', past, 'a'), person('OM-7', today, 'a'),
    person('OM-8', future, 'b'), person('OM-9', future, 'b')],
  workshops: [],
}
const swaps = proposeTransfers(uneven, members, today)
assert.equal(swaps.length, 2)
const even = save(uneven, swaps, lead)
assert.equal(even.people[0].ownerId, 'a')
assert.deepEqual(loads(even), { a: [2, 1, 0, 1], b: [2, 0, 1, 1], unassigned: [0, 0, 0, 0] })

const claim = { code: 'OM-2', ownerId: 'b' }
const claimed = save(office, [claim], staff)
const reassigned = save(claimed, [{ ...claim, ownerId: 'a' }], lead)
const released = save(reassigned, [{ ...claim, ownerId: null }], lead)
assert.equal(ownerOf(released.people[1], members), undefined)
assert.deepEqual(released.people[1].assignments?.map(e => [e.day, e.by, e.from, e.to]), [
  [today, 'b', undefined, 'b'], [today, 'a', 'b', 'a'], [today, 'a', 'a', undefined],
])
assert.equal(ownerOf(save(office, [{ ...claim, code: 'OM-3' }], staff).people[2], members), 'b')

function reject(current: Office, changes: Transfer[], context: TeamContext) {
  const snapshot = structuredClone(current)
  assert.equal(typeof assignCases(current, changes, context, today), 'string', JSON.stringify(changes))
  assert.deepEqual(current, snapshot, 'Un lote rechazado no debe aplicar cambios parciales')
}
reject(office, [{ ...claim, ownerId: 'a' }], staff)
reject(office, [], lead)
reject(office, [claim], { ...lead, userId: 'former' })
reject(claimed, [claim], lead)
reject(office, [{ ...claim, code: 'OM-4' }], staff)
reject(claimed, [{ ...claim, ownerId: null }], staff)
reject(office, [claim, { ...claim, ownerId: 'a' }], lead)
reject(office, [claim, { code: 'OM-1', ownerId: 'former' }], lead)
reject(office, [claim, { ...claim, code: 'OM-5' }], lead)
reject(office, [claim, { ...claim, code: 'OM-999' }], lead)
assert.deepEqual(office, before)

const fresh = applyChange(office, {
  type: 'person', code: 'OM-6', plan: { role: 'Ventas', setting: 'fair', situation: 'apply', date: today },
}, today, staff)
if (typeof fresh === 'string') throw new Error(fresh)
assert.equal(fresh.people.at(-1)?.ownerId, staff.userId)
assert.equal(fresh.people.at(-1)?.assignments?.[0].by, staff.userId)
assert.equal(fresh.people.at(-1)?.history.length, 0)
assert.equal(typeof applyChange(office, { type: 'assign', transfers: [claim] }, today), 'string')
assert.deepEqual(applyChange(office, { type: 'assign', transfers: [claim] }, today, staff), claimed)
console.log('Equipo municipal OK')
