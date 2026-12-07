import assert from 'node:assert/strict'
import { applyChange, summarize, type Change, type Office, type Plan } from '../lib/dtc/municipal-office'
import { buildPortal } from '../lib/dtc/municipal-portal'
import type { TeamContext } from '../lib/dtc/municipal-team'

const code = 'OM-101'
const today = '2026-12-29'
const tomorrow = '2026-12-30'
const team = { members: [{ id: 'private-actor', name: 'A' }], userId: 'private-actor', supervisor: false }
const plan: Plan = {
  role: 'private-initial-role', skills: ['private-skill'], situation: 'apply', setting: 'individual', date: tomorrow,
}
function save(office: Office, intent: Change, day = today, actor?: TeamContext) {
  const result = applyChange(office, intent, day, actor)
  if (typeof result === 'string') throw new Error(result)
  return result
}

// Registration establishes the starting profile. Client-supplied history is never accepted.
const forgedPlan = { ...plan, profileHistory: [{ by: 'forged' }] }
const office = save({ people: [], workshops: [] }, { type: 'person', code, plan: forgedPlan }, today, team)
assert.equal(office.people[0].profileHistory, undefined)
const snapshot = structuredClone(office)
const edit = { type: 'profile', code, role: '  Auxiliar de bodega ', skills: [' Inventario ', 'Excel', 'excel'] } as const
const change = { ...edit, skills: [...edit.skills], by: 'forged', previousSkills: ['forged'], day: tomorrow }
assert.equal(typeof applyChange(office, change, today, { ...team, userId: 'outsider', supervisor: true }), 'string')
const first = save(office, change, today, team)
const expected = {
  day: today, by: team.userId, previousRole: plan.role, previousSkills: ['private-skill'],
  role: 'Auxiliar de bodega', skills: ['Inventario', 'Excel'],
}
assert.deepEqual(first.people[0].profileHistory, [expected])
assert.notEqual(first.people[0].profileHistory?.[0].skills, first.people[0].skills)
assert.notEqual(first.people[0].profileHistory?.[0].previousSkills, office.people[0].skills)
assert.deepEqual(office, snapshot)
assert.deepEqual(save(first, change, tomorrow, team), first)
assert.deepEqual(save(first, { ...change, skills: ['Excel', 'Inventario'] }), first)

// Same-day changes remain distinct. Legacy callers without a team cannot forge the actor.
const second = save(first, { ...change, role: 'Encargado de bodega' })
const third = save(second, { ...change, role: second.people[0].role, skills: [] }, tomorrow, team)
assert.deepEqual(third.people[0].profileHistory, [
  expected,
  { day: today, previousRole: expected.role, previousSkills: expected.skills, role: 'Encargado de bodega', skills: expected.skills },
  { day: tomorrow, by: team.userId, previousRole: 'Encargado de bodega', previousSkills: expected.skills, role: 'Encargado de bodega', skills: [] },
])
assert.deepEqual(first.people[0].profileHistory, [expected])
assert.deepEqual(third.people[0].history, [])
assert.deepEqual(third.people[0].assignments, snapshot.people[0].assignments)
assert.deepEqual(summarize(third, tomorrow), summarize(snapshot, tomorrow))
const portal = buildPortal(third, code, { role: '', skills: [], excluded: [] }, tomorrow)
assert.ok(portal)
assert.equal(portal.role, 'Encargado de bodega')
assert.deepEqual(portal.skills, [])
assert.doesNotMatch(JSON.stringify(portal), /profileHistory|previousRole|previousSkills|private-|forged|Auxiliar de bodega/)

const legacy: Office = { ...office, people: [{ ...office.people[0], skills: undefined }] }
assert.deepEqual(save(legacy, { ...change, role: plan.role, skills: [] }), legacy)
assert.deepEqual(save(legacy, change).people[0].profileHistory?.[0].previousSkills, [])
const closed = save(third, { type: 'follow', code, outcome: 'closed', next: '' }, tomorrow)
assert.equal(typeof applyChange(closed, change, tomorrow, team), 'string')
assert.deepEqual(closed.people[0].profileHistory, third.people[0].profileHistory)
console.log('Historial de perfil municipal · cambios, autoría y privacidad OK')
