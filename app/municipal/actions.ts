'use server'

import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/server'
import { readPanel } from '@/lib/dtc/municipal-access'
import { applyChange, milestones, summarize, type Change, type PanelData } from '@/lib/dtc/municipal-office'
import { settings, situations } from '@/lib/dtc/municipal-plan'

const keys = <T extends object>(obj: T) => z.enum(Object.keys(obj) as [keyof T & string, ...(keyof T & string)[]])
const code = z.string().trim().max(12)
const changeSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('person'), code,
    plan: z.object({ setting: keys(settings), situation: keys(situations), role: z.string().trim().max(80), date: z.iso.date() }),
  }),
  z.object({ type: z.literal('follow'), code, outcome: keys(milestones), next: z.string().max(10) }),
  z.object({ type: z.literal('workshop'), title: z.string().trim().max(80), date: z.iso.date(), capacity: z.number().int() }),
  z.object({ type: z.enum(['enroll', 'withdraw', 'attend', 'absent']), id: z.uuid(), code }),
  z.object({ type: z.enum(['finish', 'cancel']), id: z.uuid() }),
])

export async function saveMunicipalChange(
  version: { userId: string; officeId: string; revision: number },
  change: Change,
): Promise<{ data: PanelData } | { error: string; reload?: boolean }> {
  const current = await readPanel()
  if (typeof current === 'string' || current.role !== 'staff' ||
    current.userId !== version?.userId || current.officeId !== version?.officeId) {
    return { error: 'Tu acceso cambió. Vuelve a ingresar al panel.', reload: true }
  }
  const conflict = { error: 'La oficina tiene cambios más recientes. Recarga el panel antes de continuar.', reload: true }
  if (current.revision !== version.revision) return conflict
  const parsed = changeSchema.safeParse(change)
  if (!parsed.success) return { error: 'Revisa los datos ingresados.' }
  const office = applyChange(current.office, parsed.data, current.today)
  if (typeof office === 'string') return { error: office }
  const { data, error } = await createAdminClient().rpc('save_municipal_revision', {
    p_user: current.userId, p_office: current.officeId, p_revision: current.revision, p_records: office,
  })
  if (error) return { error: 'No se pudo confirmar el cambio. Recarga para revisar el registro.', reload: true }
  if (data !== true) return conflict
  return { data: { ...current, office, revision: current.revision + 1, report: summarize(office, current.today) } }
}
