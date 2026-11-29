import type { createClient } from '@/lib/supabase/server'
import { derivedDocumentId, practiceEvidence } from './goal-context'
import { calendarDay, conversationContent, conversationDetails, followUpContent, readConversation, readFollowUp,
  type ConversationEntry, type ConversationInput, type FollowUpInput } from './conversation-log'

type Client = Awaited<ReturnType<typeof createClient>>
export const CONVERSATION = 'a2_conversation'
export const FOLLOW_UP = 'a2_conversation_followup'
const closeId = (owner: string, id: string) => derivedDocumentId(FOLLOW_UP, owner, id)

async function findConversation(client: Client, owner: string, id: string, day: number) {
  const { data, error } = await client.from('dtc_documents').select('content').eq('user_id', owner)
    .eq('type', CONVERSATION).eq('id', id).eq('related_day', day).maybeSingle()
  if (error) throw error
  const record = readConversation(data?.content)
  return record?.dayNumber === day ? record : null
}

export async function prepareConversation(client: Client, owner: string, input: ConversationInput | FollowUpInput) {
  if (input.outcome === 'followup') {
    const parent = await findConversation(client, owner, input.conversationId, input.dayNumber)
    if (!parent?.followUp) return { error: 'Este seguimiento no está disponible en tu cuenta.', status: 409 } as const
    return { id: closeId(owner, input.conversationId), type: FOLLOW_UP, title: 'Seguimiento realizado', content: followUpContent(input) } as const
  }
  const prior = await findConversation(client, owner, input.requestId, input.dayNumber)
  if (prior) {
    if (JSON.stringify(conversationDetails.parse(prior)) !== JSON.stringify(conversationDetails.parse(input))) {
      return { error: 'Esta conversación ya se guardó con otros datos. Vuelve a abrir el registro.', status: 409 } as const
    }
    return { id: input.requestId, type: CONVERSATION, title: 'Conversación registrada', content: prior } as const
  }
  const today = calendarDay(input.timeZone)
  if (!today || input.happenedOn > today) return { error: 'Indica una fecha en la que la conversación ya haya ocurrido.', status: 400 } as const
  const source = await practiceEvidence(client, owner, input.dayNumber, input.sourceId)
  if (!source) return { error: 'Esta acción cambió o ya no tiene evidencia disponible. Vuelve a abrir tu historial.', status: 409 } as const
  return { id: input.requestId, type: CONVERSATION, title: 'Conversación registrada', content: conversationContent(input, source.objective) } as const
}

export async function conversationLog(client: Client, owner: string, unlocked: number): Promise<ConversationEntry[]> {
  const entries: ConversationEntry[] = []
  const closures = new Map<string, { day: number; note: string; at: string }>()
  let cursor: string | undefined
  for (;;) {
    let query = client.from('dtc_documents').select('id,type,related_day,content,created_at').eq('user_id', owner)
      .in('type', [CONVERSATION, FOLLOW_UP]).gt('related_day', 0).lte('related_day', unlocked)
    if (cursor) query = query.gt('id', cursor)
    const { data, error } = await query.order('id').limit(100)
    if (error) throw error
    for (const row of data || []) {
      if (row.type === CONVERSATION) {
        const saved = readConversation(row.content)
        if (saved && saved.dayNumber === row.related_day) entries.push({ ...saved, objective: saved.objective ?? null, id: row.id, closed: null })
      } else {
        const saved = readFollowUp(row.content)
        if (saved && saved.dayNumber === row.related_day && row.id === closeId(owner, saved.conversationId)) {
          closures.set(saved.conversationId, { day: saved.dayNumber, note: saved.note, at: row.created_at })
        }
      }
    }
    if (!data || data.length < 100) break
    cursor = data[data.length - 1].id
  }
  for (const entry of entries) {
    const closed = closures.get(entry.id)
    if (entry.followUp && closed?.day === entry.dayNumber) entry.closed = { note: closed.note, at: closed.at }
  }
  return entries.sort((a, b) => b.happenedOn.localeCompare(a.happenedOn) || a.id.localeCompare(b.id))
}
