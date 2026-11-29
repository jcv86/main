import { createHash } from 'node:crypto'
import type { createClient } from '@/lib/supabase/server'
import { dayGoal, declaredGoal, readStoredPlan, type PlanOrigin, type SuggestedStep } from './goal-plan'
import { readAdjustmentContent } from './practice-adjustment'
import { readReview, type PracticeHistoryEntry, type ReviewItem } from './goal-review'

export const PLAN_TYPE = 'a2_goal_plan'
export const ADJUSTMENT_TYPE = 'a2_practice_adjustment'
export const REVIEW_TYPE = 'a2_goal_review'
const actions = [PLAN_TYPE, ADJUSTMENT_TYPE]
type Client = Awaited<ReturnType<typeof createClient>>

// Stable document ids let the primary key arbitrate concurrent submissions.
export function derivedDocumentId(kind: string, owner: string, sourceId: string) {
  const hex = createHash('sha256').update([kind, owner, sourceId].join(':')).digest('hex')
  return [hex.slice(0, 8), hex.slice(8, 12), '8' + hex.slice(13, 16), 'a' + hex.slice(17, 20), hex.slice(20, 32)].join('-')
}

export function reviewDocumentId(owner: string, sourceId: string) {
  return derivedDocumentId(REVIEW_TYPE, owner, sourceId)
}

export function firstPlanId(owner: string, day: number) {
  return derivedDocumentId('a2_first_daily_plan', owner, String(day))
}

export async function reviewForPlan(client: Client, owner: string, day: number, sourceId?: string): Promise<PlanOrigin | null> {
  let query = client.from('dtc_documents').select('id,related_day,content').eq('user_id', owner).eq('type', REVIEW_TYPE)
    .gt('related_day', 0).lt('related_day', day)
  if (sourceId) query = query.eq('id', reviewDocumentId(owner, sourceId))
  const { data, error } = await query.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  const review = readReview(data?.content)
  if (!review || data.id !== reviewDocumentId(owner, review.sourceId)) return null
  return { sourceId: review.sourceId, dayNumber: data.related_day, nextStep: review.nextStep }
}

export async function planForAction(client: Client, owner: string, day: number, id: string) {
  const source = await client.from('dtc_documents').select('type,content,created_at').eq('user_id', owner)
    .eq('related_day', day).eq('id', id).maybeSingle()
  if (source.error) throw source.error
  let plan = source.data?.type === PLAN_TYPE ? readStoredPlan(source.data.content) : null
  if (source.data?.type === ADJUSTMENT_TYPE) {
    const before = await client.from('dtc_documents').select('content').eq('user_id', owner).eq('related_day', day)
      .eq('type', PLAN_TYPE).lt('created_at', source.data.created_at).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
    if (before.error) throw before.error
    plan = readStoredPlan(before.data?.content)
  }
  return plan
}

async function suggestFromReview(client: Client, owner: string, origin: PlanOrigin): Promise<SuggestedStep> {
  const plan = await planForAction(client, owner, origin.dayNumber, origin.sourceId)
  return plan ? { ...origin, objective: plan.objective, focus: plan.focus } : origin
}

export async function storedPlanById(client: Client, owner: string, id: string) {
  const { data, error } = await client.from('dtc_documents').select('content,related_day').eq('id', id)
    .eq('user_id', owner).eq('type', PLAN_TYPE).maybeSingle()
  if (error) throw error
  return data
}

export async function canChangePlan(client: Client, owner: string, day: number, editOf?: string) {
  const [action, completion] = await Promise.all([
    latestSource(client, owner, day),
    client.from('a2_user_task_completions').select('day').eq('user_id', owner).eq('day', day)
      .not('completed_at', 'is', null).limit(1).maybeSingle(),
  ])
  if (action.error || completion.error) throw action.error || completion.error
  return !completion.data && (editOf ? action.data?.id === editOf : !action.data)
}

function latestSource(client: Client, owner: string, day: number) {
  return client.from('dtc_documents').select('id,type,related_day,content,created_at').eq('user_id', owner)
    .eq('related_day', day).in('type', actions).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
}
type ActionRow = { id: string; type: string; related_day: number; content: unknown }
function reviewItem(row: ActionRow | null): ReviewItem | null {
  if (!row) return null
  const action = row.type === PLAN_TYPE ? readStoredPlan(row.content) : readAdjustmentContent(row.content)
  if (!action || action.dayNumber !== row.related_day) return null
  return { day: row.related_day, sourceId: row.id, action: action.nextAction, date: action.reviewDate }
}
export async function currentReviewItem(client: Client, owner: string, day: number) {
  const { data, error } = await latestSource(client, owner, day)
  if (error) throw error
  return reviewItem(data)
}

export async function practiceEvidence(client: Client, owner: string, day: number, sourceId: string) {
  const active = await latestSource(client, owner, day)
  if (active.error) throw active.error
  const item = reviewItem(active.data)
  if (item?.sourceId !== sourceId) return null
  const { data, error } = await client.from('a2_user_task_completions').select('evidence:submission->evidence')
    .eq('user_id', owner).eq('day', day).not('completed_at', 'is', null)
    .order('completed_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  const evidence = data?.evidence
  if (typeof evidence !== 'string' || !evidence.trim()) return null
  const plan = active.data.type === PLAN_TYPE ? readStoredPlan(active.data.content) : await planForAction(client, owner, day, sourceId)
  return { owner, day, sourceId, objective: plan?.objective ?? null, focus: plan?.focus ?? null, evidence: evidence.trim() }
}

export async function readDayGoal(client: Client, userId: string, day: number, requestedSource?: string) {
  const latestForm = (table: string) => client.from(table).select('responses').eq('user_id', userId)
    .not('completed_at', 'is', null).order('completed_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
  const [c1, c2, plan, active, completion, history] = await Promise.all([
    latestForm('canon_conozcamonos_1_responses'), latestForm('canon_conozcamonos_2_responses'),
    client.from('dtc_documents').select('content,created_at').eq('user_id', userId).eq('related_day', day).eq('type', PLAN_TYPE)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle(),
    latestSource(client, userId, day),
    client.from('a2_user_task_completions').select('submission,completed_at').eq('user_id', userId)
      .eq('day', day).not('completed_at', 'is', null).order('completed_at', { ascending: false }).limit(1).maybeSingle(),
    client.from('dtc_documents').select('content').eq('user_id', userId).eq('related_day', day).eq('type', REVIEW_TYPE)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(6),
  ])
  if ([c1, c2, plan, active, completion, history].some(result => result.error)) throw new Error('No pudimos cargar el objetivo y su seguimiento.')
  const item = reviewItem(active.data)
  const sourcePlan = active.data?.type === PLAN_TYPE ? active.data : plan.data
  const context = dayGoal(declaredGoal(c1.data?.responses, c2.data?.responses), sourcePlan, active.data?.type === ADJUSTMENT_TYPE ? active.data : null, completion.data)
  const saved = item ? await client.from('dtc_documents').select('content').eq('user_id', userId)
    .eq('type', REVIEW_TYPE).eq('id', reviewDocumentId(userId, item.sourceId)).maybeSingle() : null
  if (saved?.error) throw saved.error
  const review = readReview(saved?.data?.content)
  const previous = (history.data || []).map(row => readReview(row.content)).filter(review => review && review.sourceId !== item?.sourceId).slice(0, 5)
  let suggestedStep: SuggestedStep | null = null
  if (day > 1 && !active.data && !completion.data) {
    const origin = await reviewForPlan(client, userId, day, requestedSource)
    if (origin) {
      // An explicit choice may repeat a step. An automatic suggestion is shown only until first used.
      const priorDays = Array.from({ length: day - origin.dayNumber - 1 }, (_, index) => firstPlanId(userId, origin.dayNumber + index + 1))
      const prior = !requestedSource && priorDays.length ? await client.from('dtc_documents').select('content').eq('user_id', userId)
        .eq('type', PLAN_TYPE).in('id', priorDays) : null
      if (prior?.error) throw prior.error
      if (!prior?.data?.some(row => readStoredPlan(row.content)?.origin?.sourceId === origin.sourceId)) suggestedStep = await suggestFromReview(client, userId, origin)
    }
  }
  return { ...context, previous, suggestedStep, owner: userId, sourceId: item?.sourceId ?? null, review: review && review.sourceId === item?.sourceId ? review : null }
}

// A day can have many revisions. Once its first (newest) row is seen, advance past
// that day even when the database page ends partway through its older revisions.
async function latestPerDay<T extends { day: number }>(unlocked: number,
  page: (after: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const heads = new Map<number, T>()
  let after = 0
  while (after < unlocked) {
    const { data, error } = await page(after)
    if (error) throw error
    if (!data?.length) break
    for (const row of data) if (!heads.has(row.day)) heads.set(row.day, row)
    if (data.length < 200) break
    after = data[data.length - 1].day
  }
  return heads
}

function dailyDocuments(client: Client, owner: string, unlocked: number, types: string[]) {
  return latestPerDay(unlocked, after => client.from('dtc_documents').select('id,type,day:related_day')
    .eq('user_id', owner).in('type', types).gt('related_day', after).lte('related_day', unlocked)
    .order('related_day').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(200))
}

async function documentsById(client: Client, owner: string, ids: string[]) {
  const rows = new Map<string, ActionRow & { created_at: string }>()
  const keys = [...new Set(ids)]
  for (let index = 0; index < keys.length; index += 48) {
    const { data, error } = await client.from('dtc_documents').select('id,type,related_day,content,created_at')
      .eq('user_id', owner).in('id', keys.slice(index, index + 48))
    if (error) throw error
    for (const row of data || []) rows.set(row.id, row)
  }
  return rows
}

function reviewOf(owner: string, action: ActionRow, rows: Map<string, ActionRow>) {
  const row = rows.get(reviewDocumentId(owner, action.id))
  if (row?.type !== REVIEW_TYPE || row.related_day !== action.related_day) return null
  const review = readReview(row.content)
  return review?.sourceId === action.id ? review : null
}

export async function pendingGoalReviews(client: Client, owner: string, unlocked: number) {
  const heads = await dailyDocuments(client, owner, unlocked, actions)
  const ids = [...heads.values()].map(row => row.id)
  const rows = await documentsById(client, owner, ids.flatMap(id => [id, reviewDocumentId(owner, id)]))
  const items: ReviewItem[] = []
  for (const id of ids) {
    const row = rows.get(id)
    if (!row || reviewOf(owner, row, rows)) continue
    const item = reviewItem(row)
    if (item) items.push(item)
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.day - b.day)
}

function excerpt(text: string) {
  return text.length > 280 ? text.slice(0, 279).trimEnd() + '…' : text
}

export async function practiceHistory(client: Client, owner: string, unlocked: number): Promise<PracticeHistoryEntry[]> {
  const heads = [...(await dailyDocuments(client, owner, unlocked, actions)).values()]
  if (!heads.length) return []
  const days = heads.map(row => row.day)
  const [plans, completions] = await Promise.all([
    heads.some(row => row.type === ADJUSTMENT_TYPE) ? dailyDocuments(client, owner, unlocked, [PLAN_TYPE]) : null,
    latestPerDay(unlocked, after => client.from('a2_user_task_completions').select('day,evidence:submission->evidence')
      .eq('user_id', owner).in('day', days).not('completed_at', 'is', null).gt('day', after)
      .order('day').order('completed_at', { ascending: false }).order('id', { ascending: false }).limit(200)),
  ])
  const ids = heads.flatMap(row => [row.id, reviewDocumentId(owner, row.id)])
  for (const head of heads) {
    const parent = plans?.get(head.day)
    if (head.type === ADJUSTMENT_TYPE && parent) ids.push(parent.id)
  }
  const rows = await documentsById(client, owner, ids)
  const entries: PracticeHistoryEntry[] = []
  for (const head of heads.reverse()) {
    const action = rows.get(head.id)
    const item = action && reviewItem(action)
    if (!action || !item) continue
    const parent = action.type === PLAN_TYPE ? action : rows.get(plans?.get(head.day)?.id ?? '')
    // If the person created a newer plan between reads, don't attach that goal to an older adjustment.
    const plan = parent && (parent.id === action.id || parent.created_at < action.created_at) ? readStoredPlan(parent.content) : null
    const review = reviewOf(owner, action, rows)
    const evidence = completions.get(head.day)?.evidence
    entries.push({ ...item, action: excerpt(item.action), objective: plan?.objective ?? null,
      review: review && { progress: review.progress, observation: excerpt(review.observation), nextStep: excerpt(review.nextStep) },
      evidence: typeof evidence === 'string' && evidence.trim() ? excerpt(evidence.trim()) : null })
  }
  return entries
}
