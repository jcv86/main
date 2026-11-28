import { NextResponse } from 'next/server'
import { resolveServerUser } from '@/lib/auth/server-user'
import { createAdminClient } from '@/lib/supabase/server'
import {
  checkA3ModuleAccess,
  getA3AccessDenialMessage,
} from '@/lib/a3-access-control'
import { extractAnswerArchitectureContext } from '@/lib/a3/answer-architecture'
import { findApplicationCase, readCaseAnswers } from '@/lib/a3/application-cases'

export async function GET(request: Request) {
  const currentUser = await resolveServerUser()
  if (!currentUser) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const supabase = createAdminClient()
  const access = await checkA3ModuleAccess(
    currentUser.id,
    'answer-architecture',
    supabase,
  )
  if (!access.canAccess) {
    return NextResponse.json(
      {
        error: getA3AccessDenialMessage(access),
        access: {
          currentDay: access.currentDay,
          checkpointDay: access.checkpointDay,
          blockReasons: access.blockReasons,
        },
      },
      { status: 403 },
    )
  }

  const caseId = new URL(request.url).searchParams.get('caso')
  if (!caseId) return NextResponse.json({ error: 'Actualiza la página para elegir tu oferta.' }, { status: 409 })
  try {
  const [cvResult, selected] = await Promise.all([
    supabase
      .from('a3_module_completion')
      .select('module_id, deliverable, completed_at')
      .eq('user_id', currentUser.id)
      .in('module_id', ['cv-builder-studio', 'module-3'])
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    caseId === 'general' ? null : findApplicationCase(supabase, currentUser.id, caseId),
  ])
  if (cvResult.error) throw cvResult.error
  if (caseId !== 'general' && !selected) return NextResponse.json({ error: 'Esta oferta no está disponible en tu cuenta. Vuelve a Mi Recorrido.' }, { status: 404 })

  return NextResponse.json({
    success: true,
    caseId,
    savedPractice: await readCaseAnswers(supabase, currentUser.id, caseId),
    context: extractAnswerArchitectureContext(
      cvResult.data?.deliverable,
      selected?.analysis,
    ),
  })
  } catch {
    return NextResponse.json({ error: 'No pudimos cargar la práctica guardada. Vuelve a intentarlo desde Mi Recorrido.' }, { status: 503 })
  }
}
