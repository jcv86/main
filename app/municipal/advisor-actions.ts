'use server'

import { unstable_cache } from 'next/cache'
import { z } from 'zod'
import { readPanel } from '@/lib/dtc/municipal-access'
import { buildCasebook } from '@/lib/dtc/municipal-casebook'
import { chileDay } from '@/lib/dtc/municipal-office'
import { demoPanel } from '@/lib/dtc/municipal-demo'
import type { AdvisorAnswer } from '@/lib/dtc/municipal-advisor'
import { advisorContext, groundedGeneration, type AdvisorContext } from '@/lib/dtc/municipal-advisor-ai'
import { allowed, generate } from './ai-provider'

const question = z.string().trim().min(1).max(400)
const input = z.union([
  z.strictObject({ demo: z.literal(true) }),
  z.strictObject({
    scope: z.strictObject({ userId: z.uuid(), officeId: z.uuid(), revision: z.number().int().nonnegative() }),
    code: z.string().regex(/^[A-Z]{2,5}-[0-9]{1,6}$/), today: z.iso.date(), question, previousQuestion: question.optional(),
  }),
])
type Result = { source: 'ai'; answer: AdvisorAnswer } | { source: 'local'; reason: string } | { source: 'stale'; reason: string }
const stale: Result = { source: 'stale', reason: 'El acceso, la fecha o la ficha cambiaron. Actualiza el panel antes de continuar.' }
const unavailable: Result = { source: 'local', reason: 'No se pudo obtener una estrategia de IA con fuentes válidas. Se usó la consulta local.' }
const output = z.strictObject({
  steps: z.array(z.strictObject({ ref: z.string(), option: z.string(), question: z.string() })),
})
const instructions = [
  'Diseña una estrategia breve de orientación laboral municipal para revisión humana. No tomes decisiones de empleo ni evalúes personas.',
  'Interpreta la secuencia de conceptos question, sus negaciones y alternativas. Usa previous solo para resolver continuaciones.',
  'Genera entre dos y cinco pasos complementarios en orden de prioridad. Si solo hay una fuente, usa un paso. Nunca repitas una fuente.',
  'Cada paso copia ref de una fuente y elige exactamente un option de esa misma fuente. Incluye siempre help si existe.',
  'Prioriza los obstáculos antes de practicar el acuerdo. Conecta una evidencia y una forma de seguimiento cuando sea pertinente.',
  'help es ayuda solicitada, delivery es entrega informada, waiting requiere comprobar el resultado, review requiere aprobación y approved solo coordinación.',
  'Para cada paso redacta en question una pregunta abierta breve y natural dirigida a la persona. Invita a elegir o explorar cómo avanzar.',
  'Comienza por ¿Qué, ¿Cómo o ¿Cuál. Usa tú. Sin afirmaciones, supuestos, nombres, cifras, datos de contacto ni atributos sensibles.',
  'Si no es pertinente preguntar, deja question vacío. Si nada es pertinente, devuelve steps vacío.',
].join(' ')

async function compose(ctx: AdvisorContext, quotaKey: string) {
  if (!await allowed(quotaKey)) throw new Error('IA no disponible')
  // Do not serialize the private evidence map or the case identifier.
  const generated = await generate(output, instructions, ctx.payload)
  if (!groundedGeneration(ctx, generated)) throw new Error('Estrategia sin respaldo')
  return generated
}

// Anonymous access is restricted to one fixture, one fixed question and one cached generation.
// Caching the plan rather than its rendering keeps calendar dates tied to the current demo.
function example(today: string) {
  const panel = demoPanel('expediente', today)
  const book = buildCasebook(panel.office, 'OM-101', today, panel.team)
  return book && advisorContext(book, today, '¿Cómo abordar la solicitud de apoyo y preparar el próximo seguimiento?')
}
const exampleGeneration = unstable_cache(async () => {
  const ctx = example(chileDay())
  if (!ctx) throw new Error('Ejemplo no disponible')
  return compose(ctx, 'demo-advisor')
}, ['municipal-advisor-sample-v1'], { revalidate: 86400 })

export async function askGenerativeAdvisor(request: z.infer<typeof input>): Promise<Result> {
  const parsed = input.safeParse(request)
  if (!parsed.success) return stale
  const params = parsed.data
  if ('demo' in params) {
    try {
      const ctx = example(chileDay())
      const answer = ctx && groundedGeneration(ctx, await exampleGeneration())
      return answer ? { source: 'ai', answer } : unavailable
    } catch { return unavailable }
  }
  const { code, scope, today } = params
  const current = async () => {
    const panel = await readPanel()
    if (typeof panel === 'string' || panel.role !== 'staff' || panel.userId !== scope.userId ||
      panel.officeId !== scope.officeId || panel.revision !== scope.revision || panel.today !== today) return null
    return buildCasebook(panel.office, code, today, panel.team)
  }
  const book = await current().catch(() => null)
  if (!book) return stale
  const ctx = advisorContext(book, today, params.question, params.previousQuestion)
  if (!ctx) return { source: 'local', reason: 'La consulta se resolvió localmente sin enviar antecedentes a la IA.' }
  const result = await compose(ctx, scope.userId).catch(() => null)
  const refreshed = await current().catch(() => null)
  if (!refreshed) return stale
  if (!result) return unavailable
  const verified = advisorContext(refreshed, today, params.question, params.previousQuestion)
  if (!verified || JSON.stringify(verified.payload) !== JSON.stringify(ctx.payload)) return stale
  const answer = groundedGeneration(verified, result)
  return answer ? { source: 'ai', answer } : unavailable
}
