import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveServerUser } from '@/lib/auth/server-user'
import { extractCvContext } from '@/lib/a3/job-decoder'

export async function GET() {
  try {
    const currentUser = await resolveServerUser()
    if (!currentUser) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    }

    const supabase = createAdminClient()
    const { data, error } = await supabase
      .from('a3_module_completion')
      .select('module_id, deliverable, completed_at')
      .eq('user_id', currentUser.id)
      .in('module_id', ['cv-builder-studio', 'module-3'])
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) {
      console.error('[v0] Job decoder context lookup error:', error)
      return NextResponse.json(
        { error: 'No pudimos cargar el CV aprobado.' },
        { status: 500 },
      )
    }

    const { data: days, error: handoffError } = await supabase
      .from('a2_user_task_completions')
      .select('day, submission, completed_at')
      .eq('user_id', currentUser.id)
      .in('day', [32, 33, 34])
      .not('completed_at', 'is', null)
      .order('completed_at', { ascending: false })
      .limit(12)
    const handoff = [32, 33, 34].flatMap(day => {
      const submission = days?.find(row => row.day === day)?.submission
      if (!submission || typeof submission !== 'object' || Array.isArray(submission)) return []
      const read = (key: string) => typeof submission[key] === 'string' ? submission[key].trim().slice(0, 4000) : ''
      const summary = read('summary')
      const evidence = read('evidence')
      const reflection = read('reflection')
      return summary || evidence || reflection ? [{ day, summary, evidence, reflection }] : []
    })
    return NextResponse.json({
      success: true,
      ownerId: currentUser.id,
      cvBuilder: extractCvContext(data?.deliverable),
      handoff,
      handoffUnavailable: Boolean(handoffError),
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('[v0] Job decoder context error:', error)
    return NextResponse.json(
      { error: 'No pudimos cargar el contexto del módulo.' },
      { status: 500 },
    )
  }
}
