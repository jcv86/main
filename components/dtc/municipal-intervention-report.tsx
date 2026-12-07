import { useState } from 'react'
import { actionDetails, actionLabels, interventionCatalog, type InterventionNeed } from '@/lib/dtc/municipal-interventions'
import type { ActionStats, interventionEngine } from '@/lib/dtc/municipal-intervention-engine'

const needs = Object.keys(interventionCatalog) as InterventionNeed[]
const decimal = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 })

function Interval({ row }: { row: ActionStats }) {
  const { rate, low, high, total, known } = row
  if (!row.ready || rate === null || low === null || high === null) {
    const missing = Math.ceil(total * 0.8) - known
    return <div className="rounded-xl bg-slate-50 px-4 py-3 text-slate-700">
      <p className="font-semibold">{total ? 'Base insuficiente' : 'Sin casos con plazo vencido'}</p>
      {total > 0 && <p className="mt-1">{total < 30
        ? 'Se necesitan al menos 30 personas con resultado confirmado.'
        : known < 30 ? 'Hay ' + known + ' resultados confirmados de los 30 necesarios.'
        : (missing === 1 ? 'Falta confirmar 1 resultado' : 'Falta confirmar ' + missing + ' resultados') +
          ' para alcanzar el 80 % de cobertura en este grupo.'}</p>}
    </div>
  }
  return <div>
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 tabular-nums">
      <p><strong className="text-xl text-teal-900">{rate} %</strong> de logro</p>
      <p className="text-xs text-slate-600">IC del 95 % · {low} % a {high} %</p>
    </div>
    <div aria-hidden className="mx-2 mt-3">
      <div className="relative flex h-5 items-center">
        <span className="absolute inset-x-0 h-px bg-slate-300" />
        {[0, 25, 50, 75, 100].map(tick => <span key={tick} className="absolute h-3 border-l border-slate-300" style={{ left: tick + '%' }} />)}
        <span className="absolute h-3 border-x-2 border-teal-700 before:absolute before:inset-x-0 before:top-1 before:border-t-4 before:border-teal-700"
          style={{ left: low + '%', width: (high - low) + '%' }} />
        <span className="absolute h-4 w-4 -translate-x-1/2 rounded-full border-[3px] border-teal-950 bg-white"
          style={{ left: rate + '%' }} />
      </div>
      <div className="mt-1 flex justify-between text-xs tabular-nums text-slate-500">
        <span>0 %</span><span>50 %</span><span>100 %</span>
      </div>
    </div>
  </div>
}

function ActionRow({ row }: { row: ActionStats }) {
  const { action, total, known, success, unknown, pending } = row
  return <li className="grid break-inside-avoid gap-4 py-5 md:grid-cols-2 md:gap-8 print:grid-cols-2">
    <div>
      <h4 className="text-base font-bold">{actionLabels[action]}</h4>
      <p className="mt-1 text-slate-600">{actionDetails[action]}</p>
      <p className="mt-2 font-semibold tabular-nums">
        {known ? 'Meta alcanzada · ' + success + ' de ' + known + (known === 1 ? ' resultado confirmado' : ' resultados confirmados') : 'Sin resultados confirmados'}
      </p>
      <p className="text-slate-600 tabular-nums">Cobertura · {total
        ? decimal.format(Math.floor(1000 * known / total) / 10) + ' % (' + known + ' de ' + total + ')' : 'Sin base'}</p>
      {total > 0 && <p className="text-slate-600 tabular-nums">Resultado desconocido · {unknown} · Sin registrar · {pending}</p>}
    </div>
    <div className="min-w-0 self-center"><Interval row={row} /></div>
  </li>
}

export function MunicipalInterventionReport({ engine, demo }: {
  engine: ReturnType<typeof interventionEngine>; demo: boolean
}) {
  const groups = needs.map(need => {
    const rows = engine.stats(need)
    return { need, rows, total: rows.reduce((sum, row) => sum + row.total, 0) }
  })
  const [selected, setSelected] = useState<InterventionNeed>(() =>
    groups.find(group => group.rows.filter(row => row.ready).length >= 2)?.need ??
    groups.find(group => group.total > 0)?.need ?? needs[0])
  const { rows, total } = groups.find(group => group.need === selected)!
  const { label, goal } = interventionCatalog[selected]
  const ready = rows.filter(row => row.ready).length

  return (
    <section className="rounded-2xl bg-white p-5 text-sm leading-6 text-slate-950 sm:p-7 print:p-0">
      <h2 className="text-2xl font-bold tracking-tight">Resultados por intervención</h2>
      <p className="mt-1 text-slate-600">Toda la oficina · Últimos 365 días · Plazo de 7 días{demo && ' · Datos ficticios'}</p>
      <div role="group" aria-label="Comparar acciones por necesidad" className="my-5 flex flex-wrap gap-2 print:hidden">
        {groups.map(group => (
          <button key={group.need} type="button" aria-pressed={selected === group.need} onClick={() => setSelected(group.need)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-3 text-left font-semibold hover:border-teal-700 aria-pressed:border-teal-900 aria-pressed:bg-teal-900 aria-pressed:text-white">
            {interventionCatalog[group.need].label}
            <span className="rounded-md bg-slate-100 px-1.5 text-xs leading-5 tabular-nums text-slate-800">
              {group.total}<span className="sr-only"> {group.total === 1 ? 'persona' : 'personas'}</span>
            </span>
          </button>
        ))}
      </div>
      <div role="status" className="break-inside-avoid rounded-xl bg-teal-50 p-4 text-teal-950">
        <h3 className="text-lg font-bold">{label}</h3>
        <p className="mt-1"><strong>Meta a 7 días · </strong>{goal}</p>
        <p className="mt-1">{total === 0 ? 'Todavía no hay intervenciones cuyo plazo haya vencido.' :
          (total === 1 ? '1 persona' : total + ' personas') + ' · ' + (ready < 2
            ? 'Aún faltan resultados para comparar las acciones.' : ready + ' acciones con datos suficientes para comparar.')}</p>
      </div>
      {ready > 0 && <p className="mt-4 text-slate-700">
        El punto indica la proporción de personas que alcanzaron la meta entre quienes tienen un resultado confirmado.
        La línea muestra el intervalo de confianza de Wilson al 95 %. Una línea más larga indica mayor incertidumbre.
      </p>}
      <ul className="divide-y divide-slate-200">
        {rows.map(row => <ActionRow row={row} key={row.action} />)}
      </ul>
      <div className="space-y-2 border-t border-slate-200 pt-4 text-slate-700">
        <p><strong>Qué se cuenta · </strong>Por persona y necesidad se toma la última intervención cuyo plazo ya venció.
          Cada acción requiere al menos 30 resultados confirmados y una cobertura del 80 % para mostrar su tasa.
          Los casos pendientes o sin confirmar se excluyen del cálculo de la tasa de logro.</p>
        <p><strong>Cómo interpretar la comparación · </strong>Los datos son observacionales. El equipo puede haber elegido
          una acción para casos con mayores dificultades. Este sesgo de selección puede explicar las diferencias,
          por lo que las tasas no demuestran que una acción haya causado más logros.</p>
      </div>
    </section>
  )
}
