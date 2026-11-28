import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { PageContainer, PageHeader } from '@/components/layout/page-foundation'
import { Button } from '@/components/ui/button'
import { canonicalOnboardingPath } from '@/lib/journey/flow'
import { createClient } from '@/lib/supabase/server'
import { C1_START, startingPoint } from '@/lib/reports/c1-starting-point'
import { formatReportDate } from '@/lib/reports/report-evidence'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Mi punto de partida · C1', robots: { index: false, follow: false } }

export default async function StartingPointPage() {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) redirect('/auth/signin?next=' + encodeURIComponent(C1_START))
  const [{ data, error }, profile] = await Promise.all([
    db.from('canon_conozcamonos_1_responses').select('responses,completed_at').eq('user_id', user.id)
      .not('completed_at', 'is', null).order('completed_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle(),
    db.from('despega_user_profiles').select('a1_cerebral_intro_seen,a1_cerebral_completed,a1_test_completed,onboarding_cerebral_completed,conozcamonos_2_completed,a1_report_seen,a1_results_saved,a2_intro_seen,a2_route_generated').eq('user_id', user.id).maybeSingle(),
  ])
  const next = profile.error || profile.data?.a2_route_generated || profile.data?.a2_intro_seen
    ? '/despega/recorrido' : canonicalOnboardingPath({ ...profile.data, onboarding_conozcamonos_1_completed: true })
  return <PageContainer className="space-y-6">
    <PageHeader eyebrow="Conozcámonos 1" title="Mi punto de partida"
      description="Así describiste tu situación antes de Despega Cerebral. Son tus palabras y tus selecciones, no una evaluación." />
    {error ? <section role="alert" className="space-y-3">
      <p>No pudimos cargar tus respuestas. No necesitas volver a escribirlas por este error.</p>
      <a className="inline-flex min-h-11 items-center underline" href={C1_START}>Volver a intentar</a>
    </section> : !data ? <section className="space-y-3">
      <h2 className="text-xl font-semibold">Aún no hay una entrega de C1 disponible</h2>
      <p>Esta ficha aparece al guardar la última pregunta. Tu borrador no se presenta como una entrega.</p>
      <Link className="inline-flex min-h-11 items-center underline" href="/despega/recorrido">Ir a Mi recorrido</Link>
    </section> : <>
      <section aria-labelledby="declarado" className="space-y-4">
        <h2 id="declarado" className="text-xl font-semibold">Lo que declaré en C1</h2>
        <p className="text-sm text-muted-foreground">Fuente: tus respuestas a Conozcámonos 1 · {formatReportDate(data.completed_at)}</p>
        <dl className="grid gap-3 md:grid-cols-2">{startingPoint(data.responses).map(({id, question, answers}) =>
          <div key={id} className="min-w-0 space-y-2 rounded-xl border border-border bg-card p-4">
            <dt className="font-medium">{question}</dt>
            <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{answers.length
              ? answers.join('\n') : 'Sin respuesta registrada'}</dd>
          </div>)}</dl>
      </section>
      <section aria-labelledby="para-que" className="space-y-3">
        <h2 id="para-que" className="text-xl font-semibold">¿Para qué me sirve?</h2>
        <p>Cuando leas tu informe A1, podrás comparar estas respuestas con la interpretación de tus preferencias. Si tu objetivo cambia, aquí seguirá lo que declaraste al comenzar.</p>
        <p>Puedes volver a esta ficha desde Mi recorrido o desde el informe A1, sin repetir C1.</p>
        <Button asChild><Link href={next}>Continuar mi recorrido</Link></Button>
      </section>
    </>}
  </PageContainer>
}
