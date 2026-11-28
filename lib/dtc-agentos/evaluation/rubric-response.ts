import { z } from 'zod'

const nonempty = z.string().trim().min(1)
const response = z.object({
  scores: z.array(z.object({ criterionId: nonempty, score: z.number().int().min(1).max(5), feedback: nonempty })),
  overallFeedback: nonempty,
  strengths: z.array(nonempty),
  improvements: z.array(nonempty),
  confidence: z.number().min(0).max(1),
  patternObserved: nonempty.nullish(),
  nextRecommendation: nonempty.nullish(),
})

export function parseRubricEvaluation(text: string, criteria: string[]) {
  const result = response.parse(JSON.parse(text))
  const ids = new Set(result.scores.map(s => s.criterionId))
  if (!criteria.length || result.scores.length !== criteria.length || ids.size !== criteria.length || criteria.some(id => !ids.has(id))) {
    throw new Error('La evaluación no cubre la rúbrica completa.')
  }
  return { ...result, patternObserved: result.patternObserved ?? undefined, nextRecommendation: result.nextRecommendation ?? undefined }
}
