import { z } from 'zod'

export const REHEARSAL = {
  interview: {
    label: 'Entrevista',
    question: 'Cuéntame una situación en la que tu aporte hizo una diferencia. ¿Qué hiciste tú y qué resultado observaste?',
    prompt: 'Describe el contexto, tu acción y un resultado que puedas respaldar.',
  },
  promotion: {
    label: 'Ascenso',
    question: '¿Qué responsabilidad quieres asumir y qué ejemplo de tu trabajo respalda esa petición?',
    prompt: 'Nombra la responsabilidad, explica tu aporte y termina con una petición concreta a tu jefatura.',
  },
} as const
export type Conversation = keyof typeof REHEARSAL
export type PracticeLink = { day: number; sourceId: string; conversation: Conversation }
export type PracticeSource = { day: number; sourceId: string; objective: string | null; focus: string | null; evidence: string }

export function parsePracticeLink(day: unknown, source: unknown, purpose: unknown): PracticeLink | null {
  if (typeof day !== 'string' || !/^(?:[1-9]|[1-8][0-9]|90)$/.test(day) || typeof source !== 'string' || !z.uuid().safeParse(source).success) return null
  if (purpose !== 'interview' && purpose !== 'promotion') return null
  return { day: Number(day), sourceId: source, conversation: purpose }
}

export function rehearsalHref(link: PracticeLink) {
  const query = new URLSearchParams({ caso: 'general', dia: String(link.day), accion: link.sourceId, ensayo: link.conversation })
  return '/despega/a3/answer-architecture?' + query + '#evidencia-de-mi-practica'
}
