'use server'

import { actionLabels } from '@/lib/dtc/municipal-interventions'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/server'
import { readPanel } from '@/lib/dtc/municipal-access'
import { applyChange, milestones, summarize, type Change, type PanelData } from '@/lib/dtc/municipal-office'
import { settings, situations } from '@/lib/dtc/municipal-plan'

const keys = <T extends object>(obj: T) => z.enum(Object.keys(obj) as [keyof T & string, ...(keyof T & string)[]])
const code = z.string().trim().max(12)
const skills = z.array(z.string().trim().min(1).max(60)).max(15)
const guidanceText = z.string().trim().min(4).max(400)
const role = z.string().trim().max(80)
// A release must carry explicit null. An omitted recipient is never a release.
const transfer = z.object({ code, ownerId: z.uuid().nullable() })
  .refine(row => row.ownerId !== undefined)
  .transform(row => ({ code: row.code, ownerId: row.ownerId }))
const target = z.number().int().min(1).max(100000)
const planKey = z.string().min(1).max(120)
const planReview = z.discriminatedUnion('decision', [
    z.strictObject({ type: z.literal('planReview'), code, key: planKey, decision: z.literal('approve'), action: keys(actionLabels), date: z.iso.date() }),
    z.strictObject({ type: z.literal('planReview'), code, key: planKey, decision: z.literal('dismiss') }),
])
const otherChanges = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('planStep'), code, id: z.uuid(), decision: z.enum(['done', 'cancel']) }),
  z.object({
    type: z.literal('goals'), month: z.string().regex(/^\d{4}-\d{2}$/),
    goals: z.object({ hires: target, interviews: target, participants: target }),
  }),
  z.object({
    type: z.literal('retention'), code, checkpoint: z.union([z.literal(30), z.literal(60), z.literal(90)]),
    result: z.enum(['retained', 'ended', 'unreachable']),
  }),
  z.object({
    type: z.literal('assign'),
    transfers: z.array(transfer).min(1).max(500),
  }),
  z.object({
    type: z.literal('person'), code,
    plan: z.object({ setting: keys(settings), situation: keys(situations), role, skills: skills.optional(), date: z.iso.date() }),
  }),
  z.strictObject({ type: z.literal('intervene'), code, signalId: z.string().min(1).max(120), action: keys(actionLabels) }),
  z.strictObject({ type: z.literal('interventionResult'), code, id: z.uuid(), outcome: z.enum(['achieved', 'notAchieved', 'unknown']) }),
  z.object({ type: z.literal('prevention'), code, signalId: z.string().min(1).max(120),
    decision: z.enum(['reviewed', 'tomorrow', 'reopen']) }),
  z.object({ type: z.literal('reviewPortal'), code, id: z.uuid() }),
  z.object({ type: z.literal('profile'), code, role, skills }),
  z.object({ type: z.literal('company'), name: z.string().trim().max(100), sector: z.string().trim().max(80) }),
  z.object({
    type: z.literal('vacancy'), companyId: z.uuid(), title: z.string().trim().max(80), skills: skills.min(1),
    desirable: skills.optional(), duties: z.array(z.string().trim().min(1).max(180)).max(6).optional(),
    location: z.string().trim().max(100), deadline: z.iso.date(), capacity: z.number().int().min(1).max(500),
  }),
  z.object({
    type: z.literal('guidance'), id: z.uuid(), code, next: z.iso.date(),
    agreement: z.object({
      skill: z.string().trim().min(1).max(60), practice: guidanceText, proof: guidanceText,
      training: guidanceText, workshopId: z.uuid().optional(),
    }),
  }),
  z.object({ type: z.literal('refer'), id: z.uuid(), code, next: z.iso.date(), agreed: z.literal(true) }),
  z.object({
    type: z.literal('progress'), id: z.uuid(), code, next: z.string().max(10), hireDate: z.iso.date().optional(),
    stage: z.enum(['applied', 'interview', 'hired', 'ended']),
  }),
  z.object({ type: z.literal('closeVacancy'), id: z.uuid() }),
  z.object({ type: z.literal('follow'), code, outcome: keys(milestones), agreementResult: z.enum(['onTime', 'late', 'pending']).optional(), next: z.string().max(10), hireDate: z.iso.date().optional() }),
  z.object({ type: z.literal('workshop'), title: z.string().trim().max(80), date: z.iso.date(), capacity: z.number().int() }),
  z.object({ type: z.enum(['enroll', 'withdraw', 'attend', 'absent']), id: z.uuid(), code }),
  z.object({ type: z.enum(['finish', 'cancel']), id: z.uuid() }),
])

const changeSchema = z.union([planReview, otherChanges])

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
  const intent = parsed.data.type === 'retention'
    ? { ...parsed.data, checkpoint: parsed.data.checkpoint }
    : parsed.data
  const office = applyChange(current.office, intent, current.today, current.team)
  if (typeof office === 'string') return { error: office }
  const { data, error } = await createAdminClient().rpc('save_municipal_revision', {
    p_user: current.userId, p_office: current.officeId, p_revision: current.revision, p_records: office,
  })
  if (error) return { error: 'No se pudo confirmar el cambio. Recarga para revisar el registro.', reload: true }
  if (data !== true) return conflict
  return { data: { ...current, office, revision: current.revision + 1, report: summarize(office, current.today) } }
}
