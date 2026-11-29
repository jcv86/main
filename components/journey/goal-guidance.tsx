import { GOAL_FOCUS, suggestFocus, reviewLabel, type DayGoal } from '@/lib/a2/goal-plan'

export function GoalGuidance({ context, today, reviewed = false }: { context: DayGoal; today: string; reviewed?: boolean }) {
  const { declared, plan, adjustment } = context
  const focus = plan?.focus ?? suggestFocus(declared?.text || '')
  const guide = GOAL_FOCUS[focus]
  const objective = plan?.objective || declared?.text
  const current = adjustment ?? plan
  return <div className="min-w-0 space-y-4 break-words [overflow-wrap:anywhere]">
    {objective && <div><p className="text-xs font-semibold text-muted-foreground">{plan ? 'Objetivo que elegiste para esta práctica' : 'Tu objetivo en ' + declared?.source}</p>
      <blockquote className="mt-1 border-l-2 border-primary pl-3 text-lg font-medium">{objective}</blockquote></div>}
    {current ? <>
      <div><h3 className="text-sm font-semibold">{adjustment ? 'Acción que ajustaste' : 'Acción que elegiste'}</h3><p>{current.nextAction}</p></div>
      {plan?.origin && !adjustment && <details className="text-sm"><summary className="min-h-11 cursor-pointer py-2 font-medium">Origen del plan · Revisión del día {plan.origin.dayNumber}</summary>
        <p className="border-l-2 border-primary pl-3">{plan.origin.nextStep}</p></details>}
      {adjustment ? <p className="text-sm text-muted-foreground">Motivo del ajuste · {adjustment.barrier}</p> : plan && <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="font-semibold">Cuándo la harás</dt><dd>{plan.cue}</dd></div>
        <div><dt className="font-semibold">Qué vas a revisar</dt><dd>{plan.evidence}</dd></div>
      </dl>}
      {!reviewed && <p className="text-sm font-semibold"><time dateTime={current.reviewDate}>{reviewLabel(current.reviewDate, today)}</time></p>}
    </> : !context.result && <div className="rounded-lg bg-secondary/60 p-4"><h3 className="font-semibold">{focus === 'other' ? 'Una pregunta para empezar' : 'Una práctica posible'}</h3>
      <p className="mt-1">{focus === 'other' ? 'Si esta semana dieras un paso hacia tu objetivo, ¿qué podrías mostrar al terminar?' : guide.prompt}</p>
      {focus !== 'other' && <p className="mt-2 text-sm text-muted-foreground">Podrías conservar como evidencia · {guide.evidence}</p>}
    </div>}
    {context.result && <div className="rounded-lg border border-border p-4"><h3 className="text-sm font-semibold">Lo que registraste al completar la misión</h3>
      <p className="mt-1 whitespace-pre-line">{context.result.evidence || 'La misión figura como completada. Puedes consultar su entregable para revisar lo realizado.'}</p>
      {context.result.evidence && current && !reviewed && <p className="mt-2 text-sm text-muted-foreground">Al comparar lo que te propusiste con lo que hiciste, ¿qué repetirías o cambiarías?</p>}
    </div>}
  </div>
}
