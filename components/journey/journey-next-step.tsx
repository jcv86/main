import Link from 'next/link'
import { Compass } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import type { JourneyFlow } from '@/lib/journey/flow'

export function JourneyNextStep({ flow, example = false }: { flow: JourneyFlow; example?: boolean }) {
  const { next, cycleCompletedDays, activeHorizon, cycleProgress } = flow
  const routeStarted = cycleCompletedDays > 0 || flow.cards.some(card => card.id === 'A2' && card.href)
  return (
    <section aria-label={example ? 'Siguiente paso del ejemplo' : 'Tu siguiente acción'}
      className="overflow-hidden rounded-[var(--dtc-radius-xl)] border border-border bg-card shadow-[var(--dtc-shadow-md)]">
      <div className="grid md:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="min-w-0 border-t-2 border-primary p-5 sm:p-7">
          <p className="flex items-center gap-2 text-sm font-semibold text-[var(--dtc-indigo-300)]">
            <Compass aria-hidden="true" className="h-5 w-5 shrink-0" />{example ? 'Siguiente paso del ejemplo' : 'Tu siguiente acción'}
          </p>
          <h2 className="mt-4 text-balance text-2xl font-bold tracking-tight sm:text-3xl">{next.title}</h2>
          <p className="mt-3 max-w-prose leading-relaxed text-muted-foreground">{next.description}</p>
          {example ? <p className="mt-5 font-semibold">{next.label}</p> : (
            <Button asChild className="mt-6 h-auto min-h-11 max-w-full whitespace-normal bg-emerald-700 text-center text-white hover:bg-emerald-800">
              <Link href={next.href} data-next-step>{next.label}</Link>
            </Button>
          )}
        </div>
        <div className="flex min-w-0 flex-col justify-center border-t border-border bg-secondary/50 p-5 sm:p-7 md:border-l md:border-t-0">
          <p className="text-sm font-semibold">{routeStarted ? 'Tu Ruta' : 'Punto de partida'}</p>
          {routeStarted ? <>
            <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
              <strong className="text-4xl font-semibold tracking-tight tabular-nums">{cycleCompletedDays}</strong>
              <span className="text-muted-foreground">de {activeHorizon} días completados</span>
            </p>
            <Progress className="mt-4" value={cycleProgress} aria-label="Avance del ciclo activo"
              aria-valuetext={`${cycleCompletedDays} de ${activeHorizon} días completados`} />
          </> : <p className="mt-3 leading-relaxed text-muted-foreground">Tu primer ciclo empieza con 30 días. Aquí verás las misiones que completes.</p>}
        </div>
      </div>
    </section>
  )
}
