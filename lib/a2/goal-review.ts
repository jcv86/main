import { z } from 'zod'

export const REVIEW_OUTCOMES = { achieved: 'Lo conseguí', partial: 'Avancé en parte', blocked: 'No pude avanzar' } as const
export const REVIEW_PROMPTS = {
  achieved: '¿Qué evidencia te muestra que lo conseguiste?',
  partial: '¿Qué parte lograste y qué quedó pendiente?',
  blocked: '¿Qué ocurrió al intentar dar ese paso?',
} as const
const reviewFields = z.object({
  sourceId: z.uuid(), progress: z.enum(['achieved', 'partial', 'blocked']),
  observation: z.string().trim().min(1).max(1500), nextStep: z.string().trim().min(1).max(1000),
})
export const goalReviewSchema = reviewFields.extend({
  outcome: z.literal('review'), expectedOwner: z.uuid(), dayNumber: z.number().int().min(1).max(90),
}).strict()
export type GoalAssessment = z.infer<typeof reviewFields> & { action: string }
export type ReviewItem = { day: number; sourceId: string; action: string; date: string }

export type PracticeHistoryEntry = ReviewItem & {
  objective: string | null
  review: Pick<GoalAssessment, 'progress' | 'observation' | 'nextStep'> | null
  evidence: string | null
}

export function reviewContent(input: GoalAssessment) {
  return { version: 1, ...reviewFields.parse(input), action: input.action }
}
export function readReview(raw: unknown): GoalAssessment | null {
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw
    const checked = reviewFields.extend({ version: z.literal(1), action: z.string().min(1).max(2000) }).safeParse(value)
    return checked.success ? { ...reviewFields.parse(checked.data), action: checked.data.action } : null
  } catch { return null }
}

