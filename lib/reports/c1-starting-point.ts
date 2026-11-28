import { CONOZCAMONOS_1_QUESTIONS } from '../canon-conozcamonos-1-questions'

export const C1_START = '/despega/mi-punto-de-partida'
export const OTHER_PREFIX = 'Otro: '
export const OTHER_LIMIT = 500
export const isOther = (value: string) => value === 'Otro' || value.startsWith(OTHER_PREFIX)

// Only declared answers to the seven known questions. No inferred profile, fallbacks
// from C2, generated text or draft data belong in the original C1 record.
export function startingPoint(raw: unknown) {
  const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  return CONOZCAMONOS_1_QUESTIONS.map(({id, question}) => {
    const value = data[String(id)]
    const answers = (Array.isArray(value) ? value : [value])
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    return { id, question, answers }
  })
}
