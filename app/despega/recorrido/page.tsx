import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { PageContainer } from '@/components/layout/page-foundation'
import { JourneyFlowPanel } from '@/components/journey/journey-flow-panel'
import { getJourneyForCurrentUser } from '@/lib/journey/service'
import { loadJourneyFlow } from '@/lib/journey/flow-service'
import { createClient } from '@/lib/supabase/server'
import { splitDecoderLines } from '@/lib/a3/job-decoder'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Mi recorrido A1–A4 | DespegaTuCarrera', robots: { index: false, follow: false } }

export default async function RecorridoPage() {
  const journey = await getJourneyForCurrentUser()
  if (!journey) redirect('/auth/signin?next=/despega/recorrido')
  const flow = await loadJourneyFlow(journey)
  const db = await createClient()
  const { data, error } = await db.from('a3_module_completion')
    .select('module_id, deliverable')
    .eq('user_id', journey.user.id)
    .in('module_id', ['job-decoder', 'module-4', 'answer-architecture', 'module-5'])
    .not('completed_at', 'is', null)
    .order('completed_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(20)
  const record = (ids: string[]): Record<string, unknown> => {
    const value = data?.find(row => ids.includes(row.module_id))?.deliverable
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  }
  const decoder = record(['job-decoder', 'module-4'])
  const answer = record(['answer-architecture', 'module-5'])
  const read = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 4000) : ''
  const title = read(decoder.jobTitle)
  const company = read(decoder.company)
  const source = read(decoder.jobPosting).match(/https?:\/\/[^\s<>"']+/i)?.[0]?.replace(/[.,;)]+$/, '')
  const groups = [
    ['Requisitos anotados del aviso', decoder.mustHaveRequirements, decoder.niceToHaveRequirements],
    ['Hipótesis por confirmar', decoder.hiddenSignals],
    ['Evidencia propia y coincidencias parciales', decoder.strongMatches, decoder.partialMatches],
    ['Brechas y plan', decoder.gapPlan],
    ['Preguntas probables de entrevista', decoder.likelyQuestions],
    ['Respuestas registradas en Entrenamiento', answer.selfIntroduction, answer.motivation, answer.strengthEvidence, answer.challengeStar, answer.whyHire],
  ].map(([label, ...values]) => ({ label: String(label), items: values.flatMap(value => splitDecoderLines(read(value))).slice(0, 12) }))

  return (
    <PageContainer className="space-y-6">
      {(error || title) && (
        <section aria-labelledby="caso-profesional" className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6">
          <h2 id="caso-profesional" className="text-xl font-semibold">Tu caso de postulación</h2>
          {error ? <p role="status" className="text-sm text-muted-foreground">No pudimos recuperar tu caso guardado. Puedes seguir usando tu recorrido.</p> : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 break-words">
                  <p className="font-medium">{title}</p>
                  <p className="text-sm text-muted-foreground">{company}</p>
                  {source && <a href={source} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm underline">Abrir fuente registrada</a>}
                </div>
                <Link href={flow.next.href} className="inline-flex min-h-11 max-w-full items-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">{flow.next.label}</Link>
              </div>
              <p className="text-sm text-muted-foreground">Estos registros vienen de tu práctica. Una hipótesis no es un requisito confirmado y un ejemplo personal no equivale a una verificación externa.</p>
              <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                {groups.map(({ label, items }) => (
                  <details key={label} className="min-w-0 rounded-lg border border-border px-3 py-2">
                    <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">{label} · {items.length}</summary>
                    {label === 'Respuestas registradas en Entrenamiento' && items.length > 0 && (
                      <p className="mb-2 text-sm text-muted-foreground">Última práctica guardada. No podemos confirmar que corresponda a esta misma oferta.</p>
                    )}
                    {items.length ? <ul className="space-y-2 pb-2 text-sm text-muted-foreground">{items.map((item, index) => <li key={index} className="break-words">{item}</li>)}</ul>
                      : <p className="pb-2 text-sm text-muted-foreground">No hay registros guardados en esta sección.</p>}
                  </details>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">Si tienes una respuesta sin finalizar, retómala en el mismo navegador donde quedó el borrador.</p>
            </>
          )}
        </section>
      )}
      <JourneyFlowPanel flow={flow} />
    </PageContainer>
  )
}
