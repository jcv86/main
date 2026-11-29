import { z } from 'zod'
import type { Conversation } from './rehearsal'

const day = z.number().int().min(1).max(90)
const note = z.string().trim().min(1).max(1500)
export const conversationDetails = z.object({
  dayNumber: day, sourceId: z.uuid(), kind: z.enum(['interview', 'promotion']), happenedOn: z.iso.date(), note,
  followUp: z.object({ action: z.string().trim().min(1).max(500), date: z.iso.date() }).strict().nullable(),
})
export const conversationRequest = conversationDetails.extend({
  outcome: z.literal('conversation'), requestId: z.uuid(), expectedOwner: z.uuid(), timeZone: z.string().min(1).max(80),
}).strict().refine(input => !input.followUp || input.followUp.date >= input.happenedOn)
const followUpFields = z.object({ dayNumber: day, conversationId: z.uuid(), note })
export const followUpRequest = followUpFields.extend({ outcome: z.literal('followup'), expectedOwner: z.uuid() }).strict()
const storedConversation = conversationDetails.extend({ version: z.literal(1), objective: z.string().nullable() })
const storedFollowUp = followUpFields.extend({ version: z.literal(1) })

export type ConversationInput = z.infer<typeof conversationRequest>
export type FollowUpInput = z.infer<typeof followUpRequest>
export type CaptureSource = { dayNumber: number; sourceId: string; kind: Conversation; objective: string | null }
export type ConversationDetails = z.infer<typeof conversationDetails>
export type ConversationEntry = ConversationDetails & {
  id: string; objective: string | null; closed: { note: string; at: string } | null
}

function decode<T>(content: unknown, schema: z.ZodType<T>): T | null {
  try { return schema.parse(typeof content === 'string' ? JSON.parse(content) : content) } catch { return null }
}
export const readConversation = (content: unknown) => decode(content, storedConversation)
export const readFollowUp = (content: unknown) => decode(content, storedFollowUp)
export const conversationContent = (input: ConversationDetails, objective: string | null) =>
  storedConversation.parse({ ...input, version: 1, objective })
export const followUpContent = (input: FollowUpInput) => storedFollowUp.parse({ ...input, version: 1 })

export function calendarDay(timeZone: string) {
  try { return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) }
  catch { return null }
}

export function displayDate(date: string) {
  return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(date.slice(0, 10) + 'T12:00:00Z'))
}
