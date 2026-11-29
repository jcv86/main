import type { createClient } from '@/lib/supabase/server'
import { dayGoal, declaredGoal } from './goal-plan'

export const PLAN_TYPE = 'a2_goal_plan'
export const ADJUSTMENT_TYPE = 'a2_practice_adjustment'

export async function readDayGoal(client: Awaited<ReturnType<typeof createClient>>, userId: string, day: number) {
  const latestForm = (table: string) => client.from(table).select('responses').eq('user_id', userId)
    .not('completed_at', 'is', null).order('completed_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
  const latestDocument = (type: string) => client.from('dtc_documents').select('content,created_at').eq('user_id', userId)
    .eq('type', type).eq('related_day', day).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
  const [c1, c2, plan, adjustment, completion] = await Promise.all([
    latestForm('canon_conozcamonos_1_responses'), latestForm('canon_conozcamonos_2_responses'),
    latestDocument(PLAN_TYPE), latestDocument(ADJUSTMENT_TYPE),
    client.from('a2_user_task_completions').select('submission,completed_at').eq('user_id', userId)
      .eq('day', day).not('completed_at', 'is', null).order('completed_at', { ascending: false }).limit(1).maybeSingle(),
  ])
  if ([c1, c2, plan, adjustment, completion].some(result => result.error)) throw new Error('No pudimos cargar el objetivo y su seguimiento.')
  const context = dayGoal(declaredGoal(c1.data?.responses, c2.data?.responses), plan.data, adjustment.data, completion.data)
  return { ...context, owner: userId }
}
