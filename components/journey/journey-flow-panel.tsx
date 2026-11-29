import type { ReactNode } from 'react'
import Link from 'next/link'
import { BookOpen, Brain, CheckCircle2, Circle, Compass, FileText, Fingerprint, Lock, Radar, Target } from 'lucide-react'
import { PageHeader, PageSection, PageStack } from '@/components/layout/page-foundation'
import { Button } from '@/components/ui/button'
import { JourneyGoals } from './goal-workspace'
import { JourneyNextStep } from './journey-next-step'
import { PRODUCT_STAGES } from '@/lib/dtc/product-language'
import { C1_START } from '@/lib/reports/c1-starting-point'
import type { JourneyFlow } from '@/lib/journey/flow'

const stageIcons = { A1: Brain, A2: Compass, A3: Target, A4: Radar }
const stateLabels = { locked: 'Pendiente de habilitación', completed: 'Completado', active: 'En curso', available: 'Disponible' } as const

export function JourneyFlowPanel({ flow, name, children, ownerId }: { flow: JourneyFlow; ownerId: string; name?: string; children?: ReactNode }) {
  const isDashboard = name !== undefined
  return (
    <PageStack data-dtc-flow>
      <PageHeader title={isDashboard ? `Hola, ${name}` : 'Mi recorrido'} eyebrow={isDashboard ? 'Mi espacio profesional' : undefined}
        actions={<>
          {(isDashboard ? flow.practicePath !== 'persona' : Boolean(children)) && <Link href={isDashboard ? '/despega/recorrido#caso-profesional' : '#caso-profesional'}
            className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold underline underline-offset-4">Mi postulación</Link>}
          <a href="#mis-informes" className="inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-sm font-semibold underline underline-offset-4">
          <FileText className="h-4 w-4" aria-hidden="true" />Mis informes
        </a></>} />
      <JourneyNextStep flow={flow} />
      {flow.cards.some(card => card.id === 'A2' && card.href) && (
        <JourneyGoals ownerId={ownerId} key={ownerId + ':' + flow.resumeDay} resumeDay={flow.resumeDay} completedDays={flow.completedDays} />
      )}
      {children}
      <PageSection title="Etapas de mi recorrido" description={`${flow.completedStages} de ${flow.cards.length} etapas completadas`}>
        <ol className="grid gap-3 md:grid-cols-2">
          {flow.cards.map(card => {
            const Icon = stageIcons[card.id]
            const StateIcon = card.state === 'locked' ? Lock : card.state === 'completed' ? CheckCircle2 : Circle
            const stage = PRODUCT_STAGES[card.id]
            const label = card.id === 'A1' && card.href !== stage.href ? 'Continuar mi punto de partida' : stage.actionLabel
            return (
              <li key={card.id} data-stage-id={card.id} className="flex min-w-0 flex-col rounded-[var(--dtc-radius-lg)] border border-border bg-card p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--dtc-indigo-300)]">
                    <Icon className="h-5 w-5" aria-hidden="true" />{card.id}
                  </span>
                  <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <StateIcon className="h-4 w-4" aria-hidden="true" />{stateLabels[card.state]}
                  </span>
                </div>
                <h3 className="mt-4 text-xl font-semibold">{stage.name}</h3>
                <p className="mt-2 leading-relaxed">{card.purpose}</p>
                <p className="mb-2 mt-3 text-sm leading-relaxed text-muted-foreground">{card.detail}</p>
                {!isDashboard && <p className="mb-3 text-sm leading-relaxed text-muted-foreground">{card.carried}</p>}
                {card.href && <div className="mt-auto">
                  <Link href={card.href} className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-foreground underline underline-offset-4">
                    {label}
                  </Link>
                </div>}
              </li>
            )
          })}
        </ol>
      </PageSection>
      <PageSection id="mis-informes" title="Mis informes" className="scroll-mt-24">
        <ul className="divide-y divide-border rounded-[var(--dtc-radius-lg)] border border-border bg-card px-5 sm:px-6">
          {[
            { href: C1_START, icon: BookOpen, title: 'Mi punto de partida', detail: 'Tus respuestas al completar Conozcámonos 1.', label: 'Consultar mi ficha de C1' },
            ...(flow.cards.some(card => card.id === 'A1' && card.href === PRODUCT_STAGES.A1.href)
              ? [{ href: PRODUCT_STAGES.A1.href, icon: Brain, title: 'Despega Cerebral', detail: 'La interpretación de tus preferencias y las situaciones que respondiste.', label: 'Leer mi informe Cerebral' }] : []),
            { href: '/despega/career-identity', icon: Fingerprint, title: 'Mi identidad profesional', detail: 'Tus preferencias, prácticas y decisiones, con sus fuentes.', label: 'Revisar mi identidad' },
            { href: '/despega/reporte-integral', icon: FileText, title: 'Reporte integral', detail: 'El resumen de tus etapas, disponible para consultar o guardar en PDF.', label: 'Ver mi reporte integral' },
          ].map(({ href, icon: Icon, title, detail, label }) => (
            <li key={href} className="grid min-w-0 gap-x-4 gap-y-1 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="flex items-start gap-3">
                <Icon aria-hidden="true" className="mt-1 h-5 w-5 shrink-0 text-muted-foreground" />
                <div><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{detail}</p></div>
              </div>
              <Link href={href} prefetch={false} className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold underline underline-offset-4">{label}</Link>
            </li>
          ))}
        </ul>
      </PageSection>
      <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal">
        <Link href={isDashboard ? '/despega/recorrido' : '/despega/dashboard'}>
          {isDashboard ? 'Ver mi recorrido en detalle' : 'Volver al panel'}
        </Link>
      </Button>
    </PageStack>
  )
}
