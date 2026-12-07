import assert from 'node:assert/strict'
import type { MunicipalNotification } from '../lib/dtc/municipal-notifications'
import {
  defaultPushPreferences, digestExplanation, effectiveDigestAt, planPush, pushPreview, validPushPreferences,
  type PushPreferences,
} from '../lib/dtc/municipal-push'

const beneficiary = defaultPushPreferences('beneficiary')
const staff = defaultPushPreferences('staff')
assert.ok(validPushPreferences(beneficiary, 'beneficiary'))
assert.ok(validPushPreferences(staff, 'staff'))
assert.ok(!validPushPreferences(staff, 'beneficiary'))
assert.ok(!validPushPreferences(beneficiary, 'staff'))
assert.notEqual(beneficiary.kinds, defaultPushPreferences('beneficiary').kinds)
for (const bad of [
  null, [], {}, 'daily', { ...staff, arbitrary: 'data' }, { ...staff, kinds: [] }, { ...staff, kinds: ['portal', 'portal'] },
  { ...staff, kinds: ['other'] }, { ...staff, kinds: 'portal' }, { ...staff, instant: 1 },
  { ...staff, daily: 'yes' }, { ...staff, daily: false, instant: false },
  { ...staff, digestAt: '7:30' }, { ...staff, digestAt: '12:20' }, { ...staff, quietStart: '24:00' },
  { ...staff, quietEnd: '08:60' }, { ...staff, quietStart: null },
]) assert.equal(validPushPreferences(bad, 'staff'), false)

const first: MunicipalNotification = {
  id: 'secret-1', kind: 'retention', priority: 'urgent', date: '2026-12-07',
  title: 'OM-101 · Permanencia', detail: 'Persona privada', action: 'Revisar ficha',
  item: { kind: 'retention', date: '2026-12-07', title: 'Ficha', detail: 'Empresa', code: 'OM-101' },
}
const items: MunicipalNotification[] = [
  first, first, { ...first, id: 'secret-2', kind: 'portal', priority: 'soon' },
  { ...first, id: 'secret-3', kind: 'follow', priority: 'info' },
  { ...first, id: 'excluded', kind: 'task' },
]
const before = structuredClone(items)
const prefs = { ...staff, instant: true, digestAt: '09:00', quietStart: '21:00', quietEnd: '08:00' }
const day = '2026-12-07'
function at(time: string, changes: Partial<PushPreferences> = {}, digest: string | null = null, sent: string[] = []) {
  return planPush(items, { ...prefs, ...changes }, new Date(time), digest, sent)
}

assert.equal(planPush([], prefs, new Date('2026-12-07T12:00Z'), null, []), null)
assert.equal(at('2026-12-07T12:00Z', { kinds: ['training'] }), null)
assert.equal(pushPreview(items, { ...prefs, kinds: ['training'] }, 'daily'), null)
assert.equal(at('2026-12-07T10:59Z'), null)
assert.equal(at('2026-12-07T11:00Z', { instant: false }), null)
const instant = at('2026-12-07T11:00Z', {}, null, ['secret-1', 'secret-1'])
assert.ok(instant)
assert.equal(instant.mode, 'instant')
assert.deepEqual(instant.ids, ['secret-2', 'secret-3'])
assert.equal(at('2026-12-07T11:59Z', {}, null, ['secret-1', ...instant.ids]), null)
const digest = at('2026-12-07T12:00Z', {}, null, instant.ids)
assert.ok(digest)
assert.equal(digest.mode, 'daily')
assert.equal(digest.day, day)
assert.deepEqual(digest.ids, ['secret-1', 'secret-2', 'secret-3'])
assert.equal(digest.body, pushPreview(items, prefs, 'daily'))
assert.match(digest.body, /3 avisos.*1 urgente.*1 próximo.*1 informativo/)
for (const plan of [instant, digest]) {
  assert.ok(plan.ttl > 0 && plan.ttl <= 300)
  assert.doesNotMatch(plan.body, /secret|OM-101|retention|ficha|permanencia|privada|empresa|portal|follow|2026/i)
}
assert.equal(at('2026-12-07T12:15Z', {}, day, digest.ids), null)
assert.equal(at('2026-12-07T15:00Z', { instant: false }, day), null)
assert.equal(at('2026-12-08T12:00Z', {}, day, digest.ids)?.mode, 'daily')
assert.equal(at('2026-12-07T12:15Z', {}, day, instant.ids)?.mode, 'instant')
assert.equal(at('2026-12-07T23:59:35Z', { daily: false })?.ttl, 25)
assert.equal(at('2026-12-08T00:00Z'), null)
assert.equal(at('2026-12-08T02:00Z'), null)

const night = { ...prefs, digestAt: '22:00' }
assert.equal(effectiveDigestAt(night), '08:00')
assert.match(digestExplanation(night), /08:00.*día siguiente/)
assert.equal(at('2026-12-08T10:59Z', night, day), null)
assert.equal(at('2026-12-08T11:00Z', night, day)?.mode, 'daily')
const noon = { ...prefs, quietStart: '12:00', quietEnd: '14:15', digestAt: '12:00' }
assert.equal(effectiveDigestAt(noon), '14:15')
assert.equal(at('2026-12-07T15:00Z', noon), null)
assert.equal(at('2026-12-07T17:15Z', noon)?.mode, 'daily')
const always = { ...prefs, quietStart: '00:00', quietEnd: '00:00', digestAt: '00:00' }
assert.equal(at('2027-01-01T02:59Z', always)?.day, '2026-12-31')
assert.equal(at('2027-01-01T03:00Z', always)?.day, '2027-01-01')

// Fall back in Santiago. The second occurrence of 23:30 is on the same local day.
const fall = { ...always, digestAt: '23:30', instant: false }
const repeated = at('2026-04-05T02:30Z', fall)
assert.equal(repeated?.day, '2026-04-04')
assert.equal(at('2026-04-05T03:30Z', fall, '2026-04-04'), null)
assert.equal(at('2026-07-01T12:59Z', { instant: false }), null)
assert.equal(at('2026-07-01T13:00Z', { instant: false })?.mode, 'daily')

// Spring forward skips midnight. The first available tick must honor any quiet time.
const spring = { ...always, digestAt: '00:30', instant: false }
assert.equal(at('2026-09-06T04:00Z', spring)?.day, '2026-09-06')
const gap = { ...spring, quietStart: '00:15', quietEnd: '01:30', instant: true }
assert.equal(at('2026-09-06T03:59:30Z', gap)?.ttl, 30)
assert.equal(at('2026-09-06T04:00Z', gap), null)
assert.equal(at('2026-09-06T04:30Z', gap)?.mode, 'daily')
assert.deepEqual(items, before)
console.log('Alertas municipales y resumen diario OK')
