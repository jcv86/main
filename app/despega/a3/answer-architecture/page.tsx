import { AnswerArchitectureStudio } from '@/components/a3/answer-architecture-studio'
import { A3ModuleAccessGate } from '@/components/a3-module-access-gate'
import Link from 'next/link'
import { parsePracticeLink } from '@/lib/a2/rehearsal'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { listApplicationCases, isApplicationCaseId } from '@/lib/a3/application-cases'

export default async function AnswerArchitecturePage({ searchParams }: { searchParams: Promise<{ caso?: string | string[]; from?: string; dia?: string | string[]; accion?: string | string[]; ensayo?: string | string[] }> }) {
  const { caso, from, dia, accion, ensayo } = await searchParams
  const hasPractice = dia !== undefined || accion !== undefined || ensayo !== undefined
  const practice = hasPractice && caso === 'general' ? parsePracticeLink(dia, accion, ensayo) : null
  if (hasPractice && !practice) return <p role="alert">Esta referencia de práctica no es válida. <Link href="/despega/recorrido">Volver a Mi recorrido</Link></p>
  if (caso === undefined) {
    const db = await createClient()
    const { data: { user } } = await db.auth.getUser()
    if (!user) redirect('/auth/signin?next=/despega/a3/answer-architecture')
    let selected: string
    try { selected = (await listApplicationCases(db, user.id)).cases[0]?.id ?? 'general' }
    catch { return <p role="alert">No pudimos recuperar tu oferta. <Link href="/despega/recorrido">Volver a Mi Recorrido</Link></p> }
    const query = new URLSearchParams({ caso: selected })
    if (typeof from === 'string' && /^\/despega\/a2\/dia-\d{1,2}$/.test(from)) query.set('from', from)
    redirect('/despega/a3/answer-architecture?' + query)
  }
  if (caso !== 'general' && !isApplicationCaseId(caso)) return <p>Este análisis no está disponible. <Link href="/despega/recorrido">Elegir una oferta</Link></p>
  return (
    <A3ModuleAccessGate
      moduleId="answer-architecture"
      moduleNumber={5}
      moduleTitle="Arquitectura de Respuestas"
    >
      <AnswerArchitectureStudio key={caso} caseId={caso} practice={practice} />
    </A3ModuleAccessGate>
  )
}
