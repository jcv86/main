'use server'

import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/server'
import { readPanel } from '@/lib/dtc/municipal-access'
import { beneficiaryAccount, readPortal } from '@/lib/dtc/municipal-portal-access'
import { portalUpdate, type PortalIntent } from '@/lib/dtc/municipal-portal'

type LinkResult = { status: 'none' | 'linked' | 'pending'; token?: string; error?: string }
const digest = (token: string) => createHash('sha256').update(token).digest('hex')

export async function manageLinkAction(code: string, action: 'status' | 'issue' | 'revoke'): Promise<LinkResult> {
  const failure: LinkResult = { status: 'none', error: 'No se pudo verificar el acceso a esta ficha.' }
  if (!['status', 'issue', 'revoke'].includes(action) || typeof code !== 'string') return failure
  const panel = await readPanel()
  if (typeof panel === 'string' || panel.role !== 'staff' || !panel.office.people.some(p => p.code === code)) return failure
  const token = action === 'issue' ? randomBytes(16).toString('hex') : ''
  const { data: status, error } = await createAdminClient().rpc('manage_municipal_link', {
    p_user: panel.userId, p_office: panel.officeId, p_code: code, p_action: action,
    p_hash: token ? digest(token) : null,
  })
  if (error || !['none', 'linked', 'pending'].includes(status)) return failure
  return token && status === 'pending' ? { status, token } : { status }
}

export async function claimPortalAction(value: string) {
  if (typeof value !== 'string' || value.length > 64) return false
  const token = value.toLowerCase().replace(/[\s-]/g, '')
  if (!/^[0-9a-f]{32}$/.test(token)) return false
  const account = await beneficiaryAccount()
  if (typeof account === 'string') return false
  const result = await account.admin.rpc('claim_municipal_link', { p_user: account.userId, p_hash: digest(token) })
  return !result.error && result.data === true
}

export async function sendPortalAction(linkId: string, intent: PortalIntent) {
  const parsed = z.object({
    kind: z.enum(['vacancy', 'workshop', 'completed', 'help']), target: z.string().min(1).max(80),
  }).strict().safeParse(intent)
  if (!parsed.success) return { error: 'La acción no es válida.' }
  const current = await readPortal()
  if (typeof current === 'string' || current.snapshot.linkId !== linkId) {
    return { error: 'Tu acceso cambió. Actualiza la página antes de continuar.' }
  }
  const update = portalUpdate(current.snapshot.data, parsed.data, current.snapshot.today)
  if (typeof update === 'string') return { error: update }
  const result = await createAdminClient().rpc('append_municipal_portal_update', {
    p_user: current.userId, p_link: linkId, p_revision: current.revision, p_update: update,
  })
  if (result.error || result.data !== true) return { error: 'No se confirmó el aviso. Actualiza la página y revisa tus avisos.' }
  return { update }
}DTCEND
