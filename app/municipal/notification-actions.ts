'use server'

import { createHash } from 'node:crypto'
import { z } from 'zod'
import { readPanel } from '@/lib/dtc/municipal-access'
import { readPortal } from '@/lib/dtc/municipal-portal-access'
import { beneficiaryNotifications, staffNotifications, type MunicipalNotification } from '@/lib/dtc/municipal-notifications'
import { createAdminClient } from '@/lib/supabase/server'

const target = z.discriminatedUnion('audience', [
  z.object({ audience: z.literal('staff'), scope: z.uuid(), userId: z.uuid(), revision: z.number().int().nonnegative() }),
  z.object({ audience: z.literal('beneficiary'), scope: z.uuid() }),
])
export type InboxTarget = z.infer<typeof target>

async function receipts(userId: string, context: InboxTarget, items: MunicipalNotification[], requested: string[]) {
  // Only current, server-derived events can be acknowledged. Store no case labels or profile fields.
  const wanted = new Set(requested)
  const entries = items.map(({ id }) => ({ id, hash: createHash('sha256').update(id).digest('hex') }))
  const admin = createAdminClient()
  const read: string[] = []
  for (let offset = 0; offset < Math.max(entries.length, 1); offset += 4096) {
    const batch = entries.slice(offset, offset + 4096)
    const result = await admin.rpc('sync_municipal_reads', {
      p_user: userId, p_scope: context.scope, p_audience: context.audience,
      p_active: batch.map(e => e.hash), p_read: batch.filter(e => wanted.has(e.id)).map(e => e.hash),
    })
    if (result.error) return null
    if (!Array.isArray(result.data)) return 'invalid' as const
    const seen = new Set(result.data)
    for (const entry of batch) if (seen.has(entry.hash)) read.push(entry.id)
  }
  return read
}

export async function syncMunicipalNotifications(input: InboxTarget, ids: string[]) {
  const parsed = target.safeParse(input)
  if (!parsed.success || !z.array(z.string().min(1).max(1024)).max(16384).safeParse(ids).success) {
    return { status: 'invalid' } as const
  }
  const context = parsed.data
  if (context.audience === 'beneficiary') {
    const portal = await readPortal()
    if (portal === 'unavailable') return { status: 'offline' } as const
    if (typeof portal === 'string' || portal.snapshot.linkId !== context.scope) return { status: 'invalid' } as const
    const items = beneficiaryNotifications(portal.snapshot.data, portal.snapshot.today)
    const read = await receipts(portal.userId, context, items, ids)
    if (read === 'invalid') return { status: 'invalid' } as const
    return { status: 'beneficiary', read, snapshot: portal.snapshot } as const
  }
  const panel = await readPanel()
  if (panel === 'unavailable') return { status: 'offline' } as const
  if (typeof panel === 'string' || panel.role !== 'staff' || panel.userId !== context.userId ||
      panel.officeId !== context.scope) return { status: 'invalid' } as const
  const items = staffNotifications(panel.office, panel.today)
  const read = await receipts(panel.userId, context, items, ids)
  if (read === 'invalid') return { status: 'invalid' } as const
  return { status: 'staff', read, panel: panel.revision !== context.revision ? panel : null } as const
}
