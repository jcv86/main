import assert from 'node:assert/strict'
import { parseRubricEvaluation } from '../lib/dtc-agentos/evaluation/rubric-response.ts'

const row = { criterionId: 'claridad', score: 4, feedback: 'Describe una acción propia.' }
const data = { scores: [row], overallFeedback: 'Respuesta específica.', strengths: [], improvements: [], confidence: 0 }
const parse = payload => parseRubricEvaluation(JSON.stringify(payload), ['claridad'])
assert.equal(parse(data).confidence, 0)
for (const scores of [[], [row, row], [{ ...row, criterionId: 'otro' }], [{ ...row, score: 7 }]]) {
  assert.throws(() => parse({ ...data, scores }))
}
assert.throws(() => parseRubricEvaluation('incompleto', ['claridad']))
assert.throws(() => parse({ ...data, confidence: undefined }))
console.log('Rubric feedback: complete explicit scores only; invalid output is not evidence.')
