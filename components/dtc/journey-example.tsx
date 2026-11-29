'use client'

import { useState } from 'react'
import { JourneyNextStep } from '@/components/journey/journey-next-step'
import { buildJourneyFlow, type FlowInput } from '@/lib/journey/flow'

const firstVisit: FlowInput = {
  profile: {}, access: { a1: true, a2: false, a3: false, a4: false },
  currentModule: 'A1', highestA2DayUnlocked: 1,
  completedA2Days: [], completedA3Modules: [], a3RouteClosed: false,
}

const firstWeek: FlowInput = {
  ...firstVisit,
  profile: {
    onboarding_conozcamonos_1_completed: true, a1_cerebral_intro_seen: true, a1_cerebral_completed: true,
    conozcamonos_2_completed: true, a1_report_seen: true, a2_intro_seen: true, camino_foco: 'profesional',
  },
  access: { ...firstVisit.access, a2: true, a3: true },
  currentModule: 'A2', highestA2DayUnlocked: 7, completedA2Days: [1, 2, 3, 4, 5, 6],
}

const examples = [
  { label: 'Primer ingreso', flow: buildJourneyFlow(firstVisit) },
  { label: 'Día 7 · objetivo laboral', flow: buildJourneyFlow(firstWeek) },
  { label: 'Día 7 · objetivo personal', flow: buildJourneyFlow({ ...firstWeek, profile: { ...firstWeek.profile, camino_foco: 'persona' } }) },
]

export function JourneyExample() {
  const [selected, setSelected] = useState(0)
  return (
    <section id="ejemplo-de-recorrido" aria-labelledby="ejemplo-titulo" className="scroll-mt-20 space-y-6">
      <div className="max-w-3xl">
        <h2 id="ejemplo-titulo" className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">Así cambia tu siguiente paso</h2>
        <p className="mt-3 leading-relaxed text-muted-foreground">Explora tres ejemplos ficticios. Compara qué se recomienda a dos personas que llevan seis días de práctica y eligieron objetivos distintos.</p>
      </div>
      <div role="group" aria-label="Elegir ejemplo" className="flex flex-wrap gap-2">
        {examples.map(({ label }, index) => (
          <button key={label} type="button" aria-pressed={selected === index} onClick={() => setSelected(index)}
            className="min-h-11 rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-ring aria-pressed:bg-secondary">
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true"><JourneyNextStep flow={examples[selected].flow} example /></div>
    </section>
  )
}
