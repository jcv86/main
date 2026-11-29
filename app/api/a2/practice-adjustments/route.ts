import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { resolveServerUser } from '@/lib/auth/server-user'
import { getJourneyForCurrentUser } from '@/lib/journey/service'
import { checkA2PilotAccess } from '@/lib/a2/api-access'
import { getA2ProgressSnapshot } from '@/lib/a2/server-progress'
import { adjustmentRequestSchema, adjustmentContent, readAdjustmentContent } from '@/lib/a2/practice-adjustment'
import { readDayGoal, canChangePlan, planForAction, firstPlanId, reviewForPlan, storedPlanById, currentReviewItem, pendingGoalReviews, practiceHistory, practiceEvidence, reviewDocumentId, REVIEW_TYPE, PLAN_TYPE, ADJUSTMENT_TYPE as TYPE } from '@/lib/a2/goal-context'
import { conversationRequest, followUpRequest } from '@/lib/a2/conversation-log'
import { conversationLog, prepareConversation, CONVERSATION, FOLLOW_UP } from '@/lib/a2/server-conversations'
import { goalReviewSchema, reviewContent } from '@/lib/a2/goal-review'
import { goalPlanContent, goalPlanSchema, type PlanOrigin } from '@/lib/a2/goal-plan'

const headers = { 'Cache-Control': 'private, no-store', 'CDN-Cache-Control': 'no-store', 'Vercel-CDN-Cache-Control': 'no-store' }
const MAX_BODY_BYTES = 80_000

async function readBoundedJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) throw new Error('too_large')
  const reader = request.body?.getReader()
  if (!reader) throw new Error('invalid_json')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel()
        throw new Error('too_large')
      }
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } finally {
    reader.releaseLock()
  }
}

export async function GET(request: Request) {
  try {
    const user = await resolveServerUser()
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401, headers })
    const pilot = await checkA2PilotAccess(user.id)
    if (pilot !== 'allowed') return NextResponse.json({ error: pilot === 'denied' ? 'Necesitas acceso al piloto.' : 'No pudimos verificar tu acceso al piloto.' }, { status: pilot === 'denied' ? 403 : 503, headers })
    const params = new URL(request.url).searchParams
    const view = params.get('view')
    const day = Number(params.get('day'))
    const overview = view === 'reviews' || view === 'history' || view === 'conversations'
    if (!overview && (!Number.isInteger(day) || day < 1 || day > 90)) return NextResponse.json({ error: 'Día inválido' }, { status: 400, headers })
    const supabase = await createClient()
    if (view === 'goal' || view === 'evidence' || overview) {
      const journey = await getJourneyForCurrentUser()
      if (!journey || journey.user.id !== user.id || !journey.access.a2) return NextResponse.json({ error: 'Tu Ruta aún no está habilitada.' }, { status: 403, headers })
      const snapshot = await getA2ProgressSnapshot(user.id, supabase)
      if (view === 'conversations') return NextResponse.json({ owner: user.id, entries: await conversationLog(supabase, user.id, snapshot.highestUnlockedDay) }, { headers })
      if (view === 'history') return NextResponse.json({ entries: await practiceHistory(supabase, user.id, snapshot.highestUnlockedDay) }, { headers })
      if (view === 'reviews') return NextResponse.json({ items: await pendingGoalReviews(supabase, user.id, snapshot.highestUnlockedDay) }, { headers })
      if (day > snapshot.highestUnlockedDay) return NextResponse.json({ error: 'Este día todavía no está disponible.' }, { status: 409, headers })
      if (view === 'evidence') {
        const source = goalReviewSchema.shape.sourceId.safeParse(params.get('source'))
        if (!source.success) return NextResponse.json({ error: 'Referencia de práctica inválida.' }, { status: 400, headers })
        const entry = await practiceEvidence(supabase, user.id, day, source.data)
        if (!entry) return NextResponse.json({ error: 'La evidencia ya no está disponible para esta acción.' }, { status: 404, headers })
        return NextResponse.json(entry, { headers })
      }
      const from = params.get('fromReview')
      if (from !== null && !goalReviewSchema.shape.sourceId.safeParse(from).success) return NextResponse.json({ error: 'Revisión inválida.' }, { status: 400, headers })
      return NextResponse.json(await readDayGoal(supabase, user.id, day, from ?? undefined), { headers })
    }
    const { data, error } = await supabase.from('dtc_documents')
      .select('id,content,created_at').eq('user_id', user.id).eq('type', TYPE).eq('related_day', day)
      .order('created_at', { ascending: false }).limit(10)
    if (error) return NextResponse.json({ error: 'No pudimos recuperar tus ajustes.' }, { status: 500, headers })
    return NextResponse.json({ adjustments: (data || []).flatMap((row) => {
      const content = readAdjustmentContent(row.content)
      return content ? [{ id: row.id, createdAt: row.created_at, ...content }] : []
    }) }, { headers })
  } catch {
    return NextResponse.json({ error: 'No pudimos recuperar tus ajustes.' }, { status: 500, headers })
  }
}

export async function POST(request: Request) {
  try {
    const user = await resolveServerUser()
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401, headers })
    const pilot = await checkA2PilotAccess(user.id)
    if (pilot !== 'allowed') return NextResponse.json({ error: pilot === 'denied' ? 'Necesitas acceso al piloto.' : 'No pudimos verificar tu acceso al piloto.' }, { status: pilot === 'denied' ? 403 : 503, headers })
    const journey = await getJourneyForCurrentUser()
    if (!journey || journey.user.id !== user.id || !journey.access.a2) {
      return NextResponse.json({ error: 'Completa tu punto de partida antes de guardar ajustes de Tu Ruta.' }, { status: 403, headers })
    }
    const origin = request.headers.get('origin')
    const fetchSite = request.headers.get('sec-fetch-site')
    if (origin !== new URL(request.url).origin || (fetchSite !== null && fetchSite !== 'same-origin')) {
      return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403, headers })
    }
    const contentType = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (contentType !== 'application/json') return NextResponse.json({ error: 'Usa JSON para guardar el ajuste.' }, { status: 415, headers })
    let body: unknown
    try {
      body = await readBoundedJson(request)
    } catch (error) {
      const oversized = error instanceof Error && error.message === 'too_large'
      return NextResponse.json({ error: oversized ? 'El ajuste supera el tamaño permitido.' : 'Solicitud JSON inválida.' }, { status: oversized ? 413 : 400, headers })
    }
    const parsed = goalPlanSchema.or(adjustmentRequestSchema).or(goalReviewSchema).or(conversationRequest).or(followUpRequest).safeParse(body)
    if (!parsed.success) return NextResponse.json({ error: 'Completa los campos de la práctica e indica una fecha válida.' }, { status: 400, headers })
    const supabase = await createClient()
    const snapshot = await getA2ProgressSnapshot(user.id, supabase)
    if (parsed.data.dayNumber > snapshot.highestUnlockedDay) return NextResponse.json({ error: 'Este día todavía no está disponible.' }, { status: 409, headers })
    if ('expectedOwner' in parsed.data && parsed.data.expectedOwner !== user.id) {
      return NextResponse.json({ error: 'La cuenta cambió. Vuelve a abrir tu práctica.' }, { status: 409, headers })
    }
    const input = parsed.data
    let documentId: string
    let documentType: string
    let title: string
    let entry
    if (input.outcome === 'conversation' || input.outcome === 'followup') {
      const result = await prepareConversation(supabase, user.id, input)
      if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status, headers })
      documentId = result.id
      documentType = result.type
      title = result.title
      entry = result.content
    } else if (input.outcome === 'review') {
      const current = await currentReviewItem(supabase, user.id, input.dayNumber)
      if (!current || current.sourceId !== input.sourceId) {
        return NextResponse.json({ error: 'La acción cambió. Actualiza el día antes de registrar tu revisión.' }, { status: 409, headers })
      }
      documentId = reviewDocumentId(user.id, current.sourceId)
      documentType = REVIEW_TYPE
      title = 'Revisión de objetivo'
      entry = reviewContent({ ...input, action: current.action })
    } else if (input.outcome === 'plan') {
      documentType = PLAN_TYPE
      title = 'Plan de acción'
      let origin: PlanOrigin | undefined
      documentId = input.fromReview || input.startEmpty ? firstPlanId(user.id, input.dayNumber) : input.requestId
      if (input.fromReview) {
        const source = await reviewForPlan(supabase, user.id, input.dayNumber, input.fromReview)
        if (!source) return NextResponse.json({ error: 'La revisión de origen no está disponible para este día.' }, { status: 409, headers })
        origin = source
      } else if (input.editOf) {
        origin = (await planForAction(supabase, user.id, input.dayNumber, input.editOf))?.origin
      }
      entry = goalPlanContent(input, origin)
      if (input.fromReview || input.editOf || input.startEmpty) {
        const prior = await storedPlanById(supabase, user.id, documentId)
        if (prior) {
          if (prior.content === JSON.stringify(entry)) return NextResponse.json({ success: true, id: documentId, plan: entry }, { headers })
          return NextResponse.json({ error: 'Ya hay un plan guardado para este paso. Actualiza el día para revisarlo.' }, { status: 409, headers })
        }
        const allowed = await canChangePlan(supabase, user.id, input.dayNumber, input.editOf)
        if (!allowed) return NextResponse.json({ error: 'La práctica cambió. Actualiza el día para ver su estado actual.' }, { status: 409, headers })
      }
    } else {
      documentId = input.requestId
      documentType = TYPE
      title = 'Ajuste de práctica'
      entry = adjustmentContent(input)
    }
    const content = JSON.stringify(entry)
    // Append only. Never update completions, XP or an earlier adjustment.
    const { error } = await supabase.from('dtc_documents').insert({
      id: documentId,
      user_id: user.id,
      title: `${title} · Día ${parsed.data.dayNumber}`,
      type: documentType,
      source_module: 'a2',
      related_day: parsed.data.dayNumber,
      source: 'user',
      status: [REVIEW_TYPE, CONVERSATION, FOLLOW_UP].includes(documentType) ? 'completed' : 'draft',
      content,
    })
    if (error) {
      if (error.code !== '23505') throw error
      const { data: prior, error: priorError } = await supabase.from('dtc_documents')
        .select('id,content').eq('id', documentId).eq('user_id', user.id).eq('type', documentType).maybeSingle()
      if (priorError || !prior || prior.content !== content) return NextResponse.json({ error: input.outcome === 'followup' ? 'Este seguimiento ya está cerrado. Actualiza el registro para ver el resultado.' : input.outcome === 'review' ? 'Esta acción ya tiene una revisión. Actualiza el día para leerla.' : 'Este identificador ya fue usado; vuelve a guardar el ajuste.' }, { status: 409, headers })
    }
    return NextResponse.json({ success: true, id: documentId, [documentType === TYPE ? 'adjustment' : input.outcome]: entry }, { headers })
  } catch {
    return NextResponse.json({ error: 'No pudimos guardar el ajuste. Tu avance anterior se conserva.' }, { status: 500, headers })
  }
}
