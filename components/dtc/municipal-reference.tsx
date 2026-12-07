import type { referenceGroups } from '@/lib/dtc/municipal-reference'

type References = ReturnType<typeof referenceGroups>
const labels = { contact: 'Dos intentos sin respuesta', short: 'Acuerdos de hasta 7 días', long: 'Acuerdos de más de 7 días' }

export function ReferenceEstimate({ value, demo }: { demo: boolean; value: ReturnType<References['estimate']> }) {
  if (!value) return null
  return <div className="my-3 rounded-xl bg-slate-100 p-3 text-sm leading-6 text-slate-800">
    <p className="font-semibold">{labels[value.group]} · {demo ? 'Ejemplo ficticio' : value.forecast ? 'Estimación para acuerdos similares' : 'Referencia histórica'}</p>
    <p><strong>{value.percent} %</strong> · {value.adverse} de {value.known} casos comparables {value.group === 'contact'
      ? 'sumaron intentos sin respuesta y no retomaron el contacto registrado en 14 días.'
      : 'registraron un compromiso fuera de plazo o pendiente al vencer.'}</p>
    <p className="text-xs leading-5">Intervalo del 95 % del grupo · {value.low}–{value.high} %. Quedaron {value.total - value.known} casos sin resultado.</p>
  </div>
}

export function ReferenceCoverage({ groups, demo }: { demo: boolean; groups: References }) {
  return <section className="mt-6 rounded-2xl border border-white/15 bg-[#131d35] p-5 text-sm leading-6 text-slate-200">
    <h3 className="text-lg font-bold text-white">¿Hay historial suficiente?</h3>
    <p className="mt-1">{demo && <strong>Datos ficticios de demostración. </strong>}Últimos 365 días de la cartera seleccionada. Cada ficha aporta su último caso con plazo de observación completo en cada grupo.</p>
    <div className="my-4 grid gap-3 sm:grid-cols-3">
      {(['contact', 'short', 'long'] as const).map(key => {
        const group = groups.totals[key]
        return <div key={key} className="rounded-xl bg-white/5 p-4">
          <p className="font-semibold text-teal-200">{labels[key]}</p>
          <p className="mt-1 text-base font-bold">{group.known} de {group.total} con resultado</p>
          <p>{group.known < 30 ? 'Faltan registros confirmados' : group.known < 0.8 * group.total ? 'Falta completar seguimientos' : 'Base para comparar'}</p>
        </div>
      })}
    </div>
    <p>Las tarjetas muestran una frecuencia histórica solo si quedan al menos 30 fichas con resultado y un 80 % de cobertura al excluir la ficha actual. La cifra describe al grupo y no predice el resultado de una persona.</p>
    <div className="mt-4 rounded-xl border border-white/15 p-4">
      <h4 className="font-bold text-white">¿Ayuda conocer la duración del acuerdo?</h4>
      <p>Comparamos las estimaciones de acuerdos cortos y largos con la tasa general. Para probarlas usamos fichas distintas, con acuerdos iniciados en los últimos 90 días.</p>
      <p className="mt-2 font-semibold text-teal-200">{groups.audit.training} resultados anteriores · {groups.audit.tested} posteriores</p>
      {groups.audit.score === null || groups.audit.baseline === null
        ? <p>Faltan datos para validar la estimación. Cada plazo necesita 30 resultados y 80 % de cobertura en ambos períodos.</p>
        : <>
          <p>Error de Brier · Por duración {groups.audit.score.toFixed(3)} · Tasa general {groups.audit.baseline.toFixed(3)}. Un valor menor indica menos error.</p>
          <p>{groups.audit.improved ? 'La estimación redujo el error en los dos grupos de plazo durante esta prueba.' :
            'La comparación no mejoró en ambos plazos. Se mantienen las referencias históricas.'}</p>
        </>}
    </div>
    <details className="mt-2">
      <summary className="cursor-pointer py-2 font-semibold text-teal-200">Cómo se mide cada resultado</summary>
      <p>Contacto · Tras dos intentos sin respuesta en días distintos dentro de 14 días, se observan los 14 días siguientes. Si hubo más intentos sin respuesta y ninguna señal de contacto o actividad en el portal, se cuenta una dificultad de contacto. Sin registro posterior, el resultado queda pendiente.</p>
      <p className="mt-2">Acuerdos · Se toma el resultado confirmado en el primer seguimiento hasta siete días después del plazo. Se cuentan los cumplidos tarde o aún pendientes al vencer. Una respuesta ausente queda fuera del cálculo.</p>
      <p className="mt-2">El intervalo de Wilson refleja la incertidumbre de la proporción observada. Los casos sin registro pueden sesgarla. Las referencias no cambian la prioridad ni las oportunidades disponibles.</p>
    </details>
  </section>
}
