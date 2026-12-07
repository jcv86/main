import 'server-only'
import { createHash } from 'node:crypto'
import type { createAdminClient } from '@/lib/supabase/server'
import { readMunicipalProfile } from './municipal-portal-access'
import { chileDay, type Office } from './municipal-office'
import { buildPortal } from './municipal-portal'
import { beneficiaryNotifications, staffNotifications, type MunicipalNotification } from './municipal-notifications'
import { planPush, pushDue, validPushPreferences, type PushAudience, type PushPreferences } from './municipal-push'
import { deliverPush, type DeviceSubscription } from './municipal-webpush'

type Admin = ReturnType<typeof createAdminClient>
type Device = {
  id: string; user_id: string; audience: PushAudience; scope_id: string; lease: string
  subscription: DeviceSubscription; preferences: PushPreferences; last_digest: string | null; sent: string[]
}

async function unreadItems(admin: Admin, device: Device): Promise<MunicipalNotification[] | null> {
  const { user_id: user, audience, scope_id: scope } = device
  const access = await admin.rpc('resolve_pilot_access', { p_user_id: user, p_claim_id: null })
  if (access.error) throw new Error('pilot')
  const membership = Array.isArray(access.data) ? access.data[0] : access.data
  if (!membership?.allowed) return null
  const today = chileDay()
  let items: MunicipalNotification[]
  if (audience === 'staff') {
    const { data, error } = await admin.from('municipal_members').select('role, municipal_offices!inner(records)')
      .eq('user_id', user).eq('office_id', scope).in('role', ['staff', 'supervisor']).maybeSingle()
    if (error) throw new Error('office')
    if (!data) return null
    const office = Array.isArray(data.municipal_offices) ? data.municipal_offices[0] : data.municipal_offices
    const records: Office = office.records
    const people = data.role === 'supervisor' ? records.people : records.people.filter(p => p.ownerId === user)
    items = staffNotifications({ ...records, people }, today)
  } else {
    const { data, error } = await admin.from('municipal_portal_links').select('case_code, municipal_offices!inner(records)')
      .eq('user_id', user).eq('id', scope).maybeSingle()
    if (error) throw new Error('link')
    if (!data) return null
    const office = Array.isArray(data.municipal_offices) ? data.municipal_offices[0] : data.municipal_offices
    const personal = await readMunicipalProfile(admin, user)
    const portal = buildPortal(office.records, data.case_code, personal.profile, today, personal.unavailable)
    if (!portal) return null
    items = beneficiaryNotifications(portal, today)
  }
  const { data, error } = await admin.from('municipal_notification_reads').select('read_hashes')
    .eq('user_id', user).eq('scope_id', scope).eq('audience', audience).maybeSingle()
  if (error) throw new Error('receipts')
  const read = new Set(data?.read_hashes ?? [])
  return items.filter(item => !read.has(createHash('sha256').update(item.id).digest('hex')))
}

async function processDevice(admin: Admin, device: Device) {
  const current = () => admin.from('municipal_push_devices')
  async function remove() {
    const result = await current().delete().eq('id', device.id).eq('lease', device.lease)
    return result.error ? 'retry' : 'removed'
  }
  if (!validPushPreferences(device.preferences, device.audience)) return remove()
  if (!pushDue(device.preferences, new Date(), device.last_digest)) {
    const paused = await current().update({ lease: null, next_attempt: new Date(Date.now() + 180000).toISOString() })
      .eq('id', device.id).eq('lease', device.lease)
    return paused.error ? 'retry' : 'skipped'
  }
  const items = await unreadItems(admin, device)
  if (!items) return remove()
  const { data, error } = await current().select('id').eq('id', device.id).eq('lease', device.lease)
    .gt('next_attempt', new Date().toISOString()).maybeSingle()
  if (error) throw new Error('lease')
  if (!data) return 'skipped'
  const plan = planPush(items, device.preferences, new Date(), device.last_digest, device.sent)
  const status = plan ? await deliverPush(device.subscription, {
    audience: device.audience, mode: plan.mode, body: plan.body,
  }, plan.ttl) : 'skipped'
  if (status === 'gone') return remove()
  const next = new Date(Date.now() + (status === 'retry' ? 12 : 3) * 60_000)
  const saved = await current().update({
    lease: null, next_attempt: next.toISOString(),
    ...(plan && status === 'sent' && {
      sent: [...new Set([...device.sent, ...plan.ids])].slice(-16384),
      ...(plan.mode === 'daily' && { last_digest: plan.day }),
    }),
  }).eq('id', device.id).eq('lease', device.lease)
  return saved.error ? 'retry' : status
}

// Each claim is exclusive, expires after a crash and is revoked on a preference change.
export async function dispatchMunicipalPush(admin: Admin) {
  const totals = { sent: 0, skipped: 0, retry: 0, removed: 0 }
  const until = Date.now() + 40_000
  for (let batch = 0; batch < 25 && Date.now() < until; batch++) {
    const { data, error } = await admin.rpc('claim_municipal_push', { p_limit: 8 })
    if (error || !Array.isArray(data)) throw new Error('queue')
    await Promise.all((data as Device[]).map(async device => {
      try { totals[await processDevice(admin, device)]++ }
      catch { totals.retry++ }
    }))
    if (data.length < 8) break
  }
  return totals
}
