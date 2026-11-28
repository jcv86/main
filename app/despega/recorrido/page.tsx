import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { PageContainer } from '@/components/layout/page-foundation'
import { JourneyFlowPanel } from '@/components/journey/journey-flow-panel'
import { getJourneyForCurrentUser } from '@/lib/journey/service'
import { loadJourneyFlow } from '@/lib/journey/flow-service'
import { createClient } from '@/lib/supabase/server'
import { splitDecoderLines } from '@/lib/a3/job-decoder'
import { findApplicationCase, listApplicationCases, readCaseAnswers, type ApplicationCase } from '@/lib/a3/application-cases'
import { checkA3ModuleAccess } from '@/lib/a3-access-control'
import { C1_START } from '@/lib/reports/c1-starting-point'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Mi recorrido A1–A4 | DespegaTuCarrera', robots: { index: false, follow: false } }

export default async function RecorridoPage({ searchParams }: { searchParams: Promise<{ caso?: string | string[]; pagina?: string }> }) {
  const journey = await getJourneyForCurrentUser()
  if (!journey) redirect('/auth/signin?next=/despega/recorrido')
  const flow = await loadJourneyFlow(journey)
  const db = await createClient()
  const { caso, pagina } = await searchParams
  const page = pagina && /^\d{1,5}$/.test(pagina) ? Number(pagina) : 0
  const base = '/despega/recorrido'
  let listing: Awaited<ReturnType<typeof listApplicationCases>> = { cases: [], more: false }
  let selected: ApplicationCase | null = null, saved: Record<string,unknown> | null = null
  let error = false, canPractice = false
  try {
    listing = await listApplicationCases(db, journey.user.id, page)
    selected = caso === undefined ? listing.cases[0] ?? null : typeof caso !== 'string' ? null
      : listing.cases.find(item => item.id === caso) ?? await findApplicationCase(db, journey.user.id, caso)
    if (selected) {
      const [answers, access] = await Promise.all([readCaseAnswers(db, journey.user.id, selected.id),
        journey.access.a3 ? checkA3ModuleAccess(journey.user.id, 'answer-architecture', db) : null])
      saved = answers
      canPractice = access?.canAccess === true
    }
  } catch {
    error = true
  }
  const decoder = selected?.analysis ?? {}, answer = saved ?? {}
  const practiceHref = selected ? '/despega/a3/answer-architecture?caso=' + encodeURIComponent(selected.id) : ''
  const practiceNext = canPractice && !saved && flow.next.pendingPracticeModule === 'answer-architecture'
  const read = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 4000) : ''
  const title = read(decoder.jobTitle)
  const company = read(decoder.company)
  const posting = typeof decoder.jobPosting === 'string' ? decoder.jobPosting : ''
  const source = (posting.match(/fuente(?:\s+(?:del aviso|registrada))?\s*:\s*(https?:\/\/[^\s<>"']+)/i)?.[1]
    ?? posting.match(/https?:\/\/[^\s<>"']+/i)?.[0])?.replace(/[.,;)]+$/, '')
  const groups = [
    ['Requisitos anotados del aviso', decoder.mustHaveRequirements, decoder.niceToHaveRequirements],
    ['Hipótesis por confirmar', decoder.hiddenSignals],
    ['Evidencia propia y coincidencias parciales', decoder.strongMatches, decoder.partialMatches],
    ['Brechas y plan', decoder.gapPlan],
    ['Preguntas probables de entrevista', decoder.likelyQuestions],
    ['Respuestas guardadas para esta oferta', answer.selfIntroduction, answer.motivation, answer.strengthEvidence, answer.challengeStar, answer.whyHire],
  ].map(([label, ...values]) => ({ label: String(label), items: values.flatMap(value => splitDecoderLines(read(value))).slice(0, 12) }))

  return (
    <PageContainer className="space-y-6">
      {(error || title || caso !== undefined || page > 0 || flow.practicePath !== 'persona') && (
        <section aria-labelledby="caso-profesional" className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6">
          <h2 id="caso-profesional" className="text-xl font-semibold">Tu caso de postulación</h2>
          {error ? <p role="status" className="text-sm text-muted-foreground">No pudimos recuperar tu caso guardado. Puedes seguir usando tu recorrido.</p> : <>
            {(listing.cases.length > 1 || page > 0 || listing.more || caso !== undefined) && <nav aria-label="Análisis guardados" className="flex flex-wrap gap-2">
              {listing.cases.map(item => <Link key={item.id} aria-current={item.id === selected?.id ? 'page' : undefined} className="inline-flex min-h-11 items-center rounded-md border px-3 text-sm underline" href={base + '?pagina=' + page + '&caso=' + encodeURIComponent(item.id)}>{item.title} · {item.company || 'Empresa sin registrar'}{item.date && ' · ' + item.date.slice(0,10)}</Link>)}
              {page > 0 && <Link className="inline-flex min-h-11 items-center underline" href={base + '?pagina=' + (page - 1)}>Más recientes</Link>}
              {listing.more && <Link className="inline-flex min-h-11 items-center underline" href={base + '?pagina=' + (page + 1)}>Anteriores</Link>}
            </nav>}
            {!selected ? <p role="status">{caso !== undefined ? 'Este análisis no está disponible en tu cuenta.' : page ? 'No hay más análisis en esta página.' : 'Todavía no tienes una oferta analizada. Cuando guardes tu análisis en el Decodificador, podrás retomarlo aquí.'}</p> : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 break-words">
                  <p className="font-medium">{title}</p>
                  <p className="text-sm text-muted-foreground">{company}</p>
                  {source ? <a href={source} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm underline">Abrir fuente registrada</a> : <p className="text-sm text-muted-foreground">Sin enlace de fuente registrado.</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={practiceNext ? practiceHref : flow.next.href} className="inline-flex min-h-11 max-w-full items-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">{practiceNext ? 'Retomar la práctica de esta oferta' : flow.next.label}</Link>
                  {canPractice && !practiceNext && <Link className="inline-flex min-h-11 items-center px-3 text-sm underline" href={practiceHref}>{saved ? 'Revisar la práctica guardada' : 'Practicar con esta oferta'}</Link>}
                </div>
              </div>
              <p className="text-sm text-muted-foreground">Estos registros vienen de tu práctica. Una hipótesis no es un requisito confirmado y un ejemplo personal no equivale a una verificación externa.</p>
              <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                {groups.map(({ label, items }) => (
                  <details key={label} className="min-w-0 rounded-lg border border-border px-3 py-2">
                    <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">{label} · {items.length}</summary>
                    {items.length ? <ul className="space-y-2 pb-2 text-sm text-muted-foreground">{items.map((item, index) => <li key={index} className="break-words">{item}</li>)}</ul>
                      : <p className="pb-2 text-sm text-muted-foreground">No hay registros guardados en esta sección.</p>}
                  </details>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">Si tienes una respuesta sin finalizar, retómala en el mismo navegador donde quedó el borrador.</p>
              {canPractice && <Link className="inline-flex min-h-11 items-center text-sm underline" href="/despega/a3/answer-architecture?caso=general">Ver mi práctica sin oferta vinculada</Link>}
            </>
          )}</>}
        </section>
      )}
      <JourneyFlowPanel flow={flow} />
      <section aria-labelledby="inicio-c1" className="space-y-1 rounded-xl border border-border bg-card p-4 sm:p-6">
        <h2 id="inicio-c1" className="text-xl font-semibold">Mi punto de partida</h2>
        <p>Vuelve a lo que declaraste en Conozcámonos 1, antes de la interpretación de A1.</p>
        <Link href={C1_START} prefetch={false} className="inline-flex min-h-11 items-center underline">Consultar mi ficha de C1</Link>
      </section>
    </PageContainer>
  )
}
