'use server'

import { unstable_cache } from 'next/cache'
import { allowed, generate } from './ai-provider'
import { z } from 'zod'
import { readPanel } from '@/lib/dtc/municipal-access'
import { samplePosting, validPractice, type Practice } from '@/lib/dtc/municipal-copilot'
import { reconcileReading, readPosting, sanitizePosting, type PostingReading } from '@/lib/dtc/municipal-posting'

const readingSchema = z.object({
  title: z.string(), required: z.array(z.string()), desirable: z.array(z.string()), duties: z.array(z.string()),
})
const practiceSchema = z.object({ practice: z.string(), proof: z.string(), training: z.string() })
async function extract(text: string) {
  const result = await generate(readingSchema,
    'Extrae solo frases literales del aviso. title es el cargo, required son competencias obligatorias, desirable son competencias deseables y duties son tareas. Una competencia por elemento, hasta 15 de 60 caracteres por lista. Hasta 6 tareas de 180 caracteres. Omite datos personales, condiciones protegidas, requisitos negados y cualquier inferencia. Deja vacío lo que no figure.',
    { aviso: text })
  const reading = reconcileReading(text, result)
  if (!reading.required.length && !reading.desirable.length && !reading.duties.length) throw new Error('Sin respaldo textual')
  return reading
}

async function propose(title: string, skill: string, duties: string[]): Promise<Practice> {
  const result = await generate(practiceSchema,
    'Propón una práctica breve para trabajar la competencia indicada, aplicándola a una tarea del cargo. practice es un ejercicio concreto con datos ficticios. proof describe un resultado observable y cómo verificarlo. training es un tema de formación para buscar, sin cursos, enlaces, instituciones, costos, certificaciones ni ofertas reales. Usa hasta 300 caracteres por campo. No atribuyas antecedentes a ninguna persona, no evalúes aptitud ni recomiendes contratar o descartar.',
    { cargo: title, competencia: skill, tareas: duties })
  if (!validPractice(result)) throw new Error('Revisar propuesta')
  return result
}

// The public demo only accepts these two fixed examples. Personal data is never used as a cache key.
const exampleReading = unstable_cache(async () => {
  if (!await allowed('demo-reading')) throw new Error('Ejemplo no disponible')
  return extract(samplePosting)
}, ['municipal-posting-demo-v2'], { revalidate: 86400 })
const examplePractice = unstable_cache(async () => {
  if (!await allowed('demo-practice')) throw new Error('Ejemplo no disponible')
  return propose('Auxiliar de bodega', 'Excel', ['Preparar pedidos y registrar movimientos de stock.'])
}, ['municipal-excel-demo-v1'], { revalidate: 86400 })

export async function analyzePosting(text: string): Promise<{ source: 'local' | 'ai'; reading: PostingReading; message?: string }> {
  const input = z.string().trim().min(1).max(5000).safeParse(text)
  if (!input.success) return { source: 'local', reading: readPosting(''), message: 'Ingresa un aviso de hasta 5.000 caracteres.' }
  const clean = sanitizePosting(input.data)
  const fallback = (message: string) => ({ source: 'local' as const, reading: readPosting(clean), message })
  try {
    if (input.data === samplePosting) return { source: 'ai', reading: await exampleReading() }
    const panel = await readPanel()
    if (typeof panel === 'string' || panel.role !== 'staff' || !clean || !await allowed(panel.userId)) {
      return fallback('La IA no está disponible para este aviso. Revisa la lectura local.')
    }
    return { source: 'ai', reading: await extract(clean) }
  } catch {
    return fallback('No se pudo validar la lectura de IA. Revisa la extracción local.')
  }
}

export async function suggestPractice(vacancyId: string, skill: string): Promise<Practice | null> {
  try {
    if (vacancyId === 'bodega' && skill === 'Excel') return await examplePractice()
    if (!z.uuid().safeParse(vacancyId).success || typeof skill !== 'string' || skill.length > 60) return null
    const panel = await readPanel()
    if (typeof panel === 'string' || panel.role !== 'staff') return null
    const vacancy = panel.office.vacancies?.find(item => item.id === vacancyId)
    if (!vacancy?.skills.includes(skill) || !await allowed(panel.userId)) return null
    const title = sanitizePosting(vacancy.title)
    const competency = sanitizePosting(skill)
    if (!title || !competency) return null
    return await propose(title, competency, (vacancy.duties ?? []).map(sanitizePosting).filter(Boolean))
  } catch {
    return null
  }
}
