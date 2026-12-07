import { useRef, useState } from 'react'
import { Printer } from 'lucide-react'
import { monthKey, type ImpactMonth } from '@/lib/dtc/municipal-impact'
import { displayDay, type Change } from '@/lib/dtc/municipal-office'

const metrics = [
  { key: 'hires', label: 'Contrataciones', detail: 'Personas contratadas' },
  { key: 'interviews', label: 'Entrevistas', detail: 'Personas entrevistadas' },
  { key: 'participants', label: 'Talleres', detail: 'Participantes en talleres' },
] as const
const monthFormat = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const decimal = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 })
const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base font-normal text-slate-950 [color-scheme:light]'
const card = 'break-inside-avoid rounded-xl border border-slate-200 p-4'
const grid = 'mt-4 grid gap-3 md:grid-cols-3 print:grid-cols-3'

function monthLabel(month: string) {
  return monthFormat.format(new Date(month + '-01T00:00:00Z'))
}

function hasRetention(row: ImpactMonth) {
  return row.retention.some(check => check.checkpoint === 90 && check.eligible > 0)
}

function percent(count: number, total: number) {
  if (!total) return 'Sin base'
  const value = count / total * 100
  if (value > 0 && value < 0.1) return '< 0,1 %'
  if (value > 99.9 && value < 100) return '> 99,9 %'
  return decimal.format(value) + ' %'
}

function Trend({ months, current }: { months: ImpactMonth[]; current: string }) {
  if (!months.length) return null
  const max = Math.max(1, ...months.flatMap(row => metrics.map(({ key }) => row[key])))
  return (
    <section className="mt-7 break-inside-avoid">
      <h3 className="text-lg font-bold">Evolución mensual</h3>
      <p className="mt-1 text-sm text-slate-600">Personas por indicador. Las barras comparten la misma escala.</p>
      <ol className="mt-3 divide-y divide-slate-200">
        {months.map(row => (
          <li key={row.month} className="grid grid-cols-3 items-center gap-3 py-3 text-sm sm:grid-cols-[10rem_1fr_1fr_1fr] print:grid-cols-[10rem_1fr_1fr_1fr]">
            <span className="col-span-3 font-semibold capitalize sm:col-span-1 print:col-span-1">
              {monthLabel(row.month)}
              {row.month === current && <span className="block text-xs font-normal normal-case text-slate-600">Mes en curso</span>}
            </span>
            {metrics.map(({ key, label, detail }) => (
              <div key={key} className="min-w-0">
                <span className="sr-only">{detail} </span>
                <span aria-hidden className="block text-xs text-slate-600 [overflow-wrap:anywhere]">{key === 'participants' ? 'Participantes' : label}</span>
                <span className="font-bold tabular-nums">{row[key]}</span>
                <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-teal-700" style={{ width: row[key] / max * 100 + '%' }} />
                </div>
              </div>
            ))}
          </li>
        ))}
      </ol>
    </section>
  )
}

function Outcomes({ data }: { data: ImpactMonth }) {
  return (
    <>
      <section className="mt-7">
        <h3 className="text-lg font-bold">Inserción laboral y talleres · {monthLabel(data.month)}</h3>
        <div className={grid}>
          <div className={card}>
            <h4 className="font-semibold">Inserción de nuevos registros</h4>
            <p className="my-2 text-2xl font-bold">{percent(data.inserted, data.registered)}</p>
            <p>{data.registered ? 'Con empleo registrado al corte · ' + data.inserted + ' de ' + data.registered + ' en el grupo inscrito este mes.' : 'No se registraron nuevas fichas en este mes.'}</p>
          </div>
          <div className={card}>
            <h4 className="font-semibold">Tiempo hasta la contratación</h4>
            <p className="my-2 text-2xl font-bold">{data.medianDays === null ? 'Sin datos' : decimal.format(data.medianDays) + (data.medianDays === 1 ? ' día' : ' días')}</p>
            <p>Mediana desde la inscripción para quienes consiguieron empleo en el mes.</p>
            {data.estimatedDates > 0 && <p className="mt-2 text-amber-900">Fechas estimadas con el día de confirmación · {data.estimatedDates}</p>}
          </div>
          <div className={card}>
            <h4 className="font-semibold">Asistencia a talleres</h4>
            <p className="my-2 text-2xl font-bold">{percent(data.attended, data.enrolled)}</p>
            <p>{data.enrolled ? 'Asistencias · ' + data.attended + ' de ' + data.enrolled + '. Talleres finalizados · ' + data.workshops + '. Cada inscripción cuenta por separado.' : 'Sin inscripciones en talleres finalizados este mes.'}</p>
          </div>
        </div>
        <div className="mt-3 break-inside-avoid rounded-xl bg-teal-50 p-4 text-teal-950">
          <h4 className="font-bold">Contratación entre 1 y 90 días después del taller</h4>
          <p className="mt-1 font-semibold">{data.eligibleParticipants
            ? percent(data.afterWorkshop, data.eligibleParticipants) + ' · ' + data.afterWorkshop + ' de ' + data.eligibleParticipants + ' con 90 días de observación'
            : 'Sin participantes que cumplan los criterios de observación al corte.'}</p>
          <p className="mt-2">Se cuenta a cada persona desde su primera asistencia del mes, si aún no tenía empleo registrado ese día y ya transcurrieron 90 días. Esta relación por sí sola no demuestra que el taller causara la contratación.</p>
        </div>
        {!!data.sessions?.length && <details className="mt-3">
          <summary className="cursor-pointer py-2 font-semibold text-teal-800">Comparar talleres del mes</summary>
          <p className="mb-2 text-slate-600">Cada taller se evalúa por separado. Una persona puede asistir a varios, por lo que las filas no se suman.</p>
          <ul className="divide-y divide-slate-200">
            {data.sessions.map((session, index) => <li key={index} className="grid gap-2 py-3 sm:grid-cols-[1.3fr_1fr_1fr]">
              <div className="min-w-0 break-words"><strong>{session.title}</strong><p>{displayDay(session.date)}</p></div>
              <div>Asistencia<p className="font-semibold">{percent(session.attended, session.enrolled)} · {session.attended} de {session.enrolled}</p></div>
              <div>Empleo en 90 días<p className="font-semibold">{session.eligible ? percent(session.hired, session.eligible) + ' · ' + session.hired + ' de ' + session.eligible : 'Sin base elegible'}</p></div>
            </li>)}
          </ul>
        </details>}
      </section>
      <section className="mt-7 break-inside-avoid">
        <h3 className="text-lg font-bold">Permanencia laboral · {monthLabel(data.month)}</h3>
        <p className="mt-1 text-slate-600">Se consideran las contrataciones del mes que ya alcanzaron cada plazo. La permanencia usa solo resultados confirmados. La cobertura muestra cuántos de los seguimientos exigibles tienen un resultado confirmado.</p>
        <div className={grid}>
          {data.retention.map(row => {
            const confirmed = row.retained + row.ended
            return (
              <div key={row.checkpoint} className={card}>
                <h4 className="font-semibold">A los {row.checkpoint} días</h4>
                <p className="mt-2 text-2xl font-bold">{confirmed ? percent(row.retained, confirmed) : row.eligible ? 'Por confirmar' : 'Sin controles'}</p>
                <p className="mb-3 text-slate-600">{confirmed
                  ? 'En el mismo empleo · ' + row.retained + ' de ' + confirmed + ' con resultado confirmado'
                  : row.eligible ? 'Hay controles exigibles, todavía sin resultados confirmados.'
                    : data.hires ? 'Ninguna contratación del mes ha alcanzado este plazo.' : 'Sin contrataciones en el mes seleccionado.'}</p>
                <dl className="space-y-1 border-t border-slate-200 pt-3 tabular-nums">
                  <div className="flex flex-wrap justify-between gap-2"><dt>Cobertura</dt><dd className="font-bold">{row.eligible ? percent(confirmed, row.eligible) + ' (' + confirmed + '/' + row.eligible + ')' : 'No aplica'}</dd></div>
                  <div className="flex justify-between gap-2"><dt>Empleo terminado</dt><dd>{row.ended}</dd></div>
                  <div className="flex justify-between gap-2"><dt>Sin contacto</dt><dd>{row.unreachable}</dd></div>
                  <div className="flex justify-between gap-2"><dt>Pendientes</dt><dd>{row.pending}</dd></div>
                </dl>
              </div>
            )
          })}
        </div>
      </section>
    </>
  )
}

export function MunicipalImpact({ months, today, commit }: {
  months: ImpactMonth[]; today: string; commit?: (change: Change) => Promise<boolean>
}) {
  const current = monthKey(today)
  const next = monthKey(today, 1)
  const [selected, setSelected] = useState(current)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const outcomes = useRef<HTMLDivElement>(null)
  const options = [...new Set([current, next, ...months.map(row => row.month)])].sort().reverse()
  const data = months.find(row => row.month === selected)
  const future = selected > current
  const editable = commit && (selected === current || selected === next)
  const trend = months.filter(row => row.month <= selected && row.month <= current).slice(0, 6).reverse()
  const earlier = months.filter(row => row.month < selected)
  const both = earlier.find(row => hasRetention(row) && row.eligibleParticipants > 0)
  const retentionMonth = both ?? earlier.find(hasRetention)
  const workshopMonth = both ?? earlier.find(row => row.eligibleParticipants > 0)
  const showRetention = !data || !hasRetention(data)
  const showWorkshops = !data?.eligibleParticipants

  function selectMonth(month: string) {
    setSelected(month)
    setEditing(false)
    setError('')
  }

  function viewResults(month: string) {
    selectMonth(month)
    requestAnimationFrame(() => {
      outcomes.current?.focus({ preventScroll: true })
      outcomes.current?.scrollIntoView({ block: 'start' })
    })
  }

  return (
    <section className="rounded-2xl bg-white p-5 text-sm leading-6 text-slate-950 sm:p-7 print:p-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Metas e impacto</h2>
          <p className="mt-1 text-slate-600">{monthLabel(selected)} · {future ? 'Planificación' : 'Corte al ' + displayDay(today)}</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-end gap-3 print:hidden">
          <label className="min-w-0 font-semibold">Mes del informe
            <select className={input} value={selected} onChange={event => selectMonth(event.target.value)}>
              {options.map(month => <option value={month} key={month}>{monthLabel(month)}{month === current ? ' · actual' : month === next ? ' · próximo' : ''}</option>)}
            </select>
          </label>
          <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-950 px-4 font-semibold text-white" onClick={() => window.print()}>
            <Printer aria-hidden size={17} /> Imprimir o guardar PDF
          </button>
        </div>
      </div>

      {!future && !editing && ((showRetention && retentionMonth) || (showWorkshops && workshopMonth)) && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 rounded-xl bg-teal-50 px-4 py-2 text-teal-950 print:hidden">
          <span>Resultados con 90 días de observación</span>
          {both ? (
            <button className="min-h-11 text-left font-bold underline underline-offset-4" onClick={() => viewResults(both.month)}>
              Ver permanencia y talleres de {monthLabel(both.month)}
            </button>
          ) : (
            <>
              {showRetention && retentionMonth && <button className="min-h-11 text-left font-bold underline underline-offset-4"
                onClick={() => viewResults(retentionMonth.month)}>Ver permanencia de {monthLabel(retentionMonth.month)}</button>}
              {showWorkshops && workshopMonth && <button className="min-h-11 text-left font-bold underline underline-offset-4"
                onClick={() => viewResults(workshopMonth.month)}>Ver talleres de {monthLabel(workshopMonth.month)}</button>}
            </>
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold">{future ? 'Metas del próximo mes' : 'Avance mensual'}</h3>
        {editable && !editing && <button className="min-h-11 font-bold text-teal-800 underline underline-offset-4 print:hidden"
          onClick={() => setEditing(true)}>{data?.goals ? 'Editar metas' : 'Definir metas'}</button>}
      </div>
      {editable && commit && editing && (
        <form className="mt-3 rounded-xl bg-slate-100 p-4 print:hidden" onSubmit={async event => {
          event.preventDefault()
          const values = new FormData(event.currentTarget)
          const goals = { hires: Number(values.get('hires')), interviews: Number(values.get('interviews')), participants: Number(values.get('participants')) }
          if (Object.values(goals).some(value => !Number.isInteger(value) || value < 1 || value > 100000)) {
            setError('Usa un número entero entre 1 y 100.000 para cada meta.')
            return
          }
          setError('')
          if (await commit({ type: 'goals', month: selected, goals })) setEditing(false)
        }}>
          <p>Indica cuántas personas se espera alcanzar en {monthLabel(selected)}. Cada meta admite entre 1 y 100.000 personas.</p>
          <div className={grid}>
            {metrics.map(({ key, detail }) => (
              <label key={key} className="min-w-0 font-semibold">{detail}
                <input className={input} type="number" inputMode="numeric" name={key} min={1} max={100000} step={1} required defaultValue={data?.goals?.[key]} />
              </label>
            ))}
          </div>
          {error && <p role="alert" className="mt-2 text-amber-900">{error}</p>}
          <div className="mt-4 flex flex-wrap gap-4">
            <button className="min-h-11 rounded-lg bg-teal-800 px-4 font-bold text-white">Guardar metas</button>
            <button type="button" className="min-h-11 font-bold text-teal-800 underline" onClick={() => { setEditing(false); setError('') }}>Cancelar</button>
          </div>
        </form>
      )}
      <div aria-live="polite">
        {!data && !future && <p className="mt-2">No hay datos disponibles para este mes.</p>}
        {future && !data?.goals && <p className="mt-2">Aún no se han definido metas para el próximo mes.</p>}
        {data && (!future || data.goals) && (
          <>
            <p className="mt-1 text-slate-600">Cada persona cuenta una vez por indicador en el mes, aunque registre varias actividades del mismo tipo.</p>
            <div className={grid}>
              {metrics.map(({ key, detail }) => {
                const goal = data.goals?.[key]
                const value = data[key]
                return (
                  <div key={key} className="break-inside-avoid rounded-xl bg-slate-950 p-4 text-white print:border print:border-slate-300 print:bg-white print:text-slate-950">
                    <h4 className="font-semibold">{detail}</h4>
                    <p className="my-2 text-3xl font-bold tabular-nums">{future ? goal : value}</p>
                    {future ? <p>Meta prevista</p> : goal ? (
                      <>
                        <div className="flex flex-wrap justify-between gap-2"><span>Meta de {goal}</span><strong>{percent(value, goal)}</strong></div>
                        <progress aria-label={'Avance de ' + detail.toLowerCase()} className="mt-2 block h-2 w-full accent-teal-400" max={goal} value={Math.min(value, goal)} />
                        <p className="mt-2 text-xs text-teal-200 print:text-slate-800">{value >= goal ? 'Meta cumplida' : 'Personas para cumplir la meta · ' + (goal - value)}</p>
                      </>
                    ) : <p>Sin meta definida</p>}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
      <Trend months={trend} current={current} />
      {!future && data && <div ref={outcomes} tabIndex={-1} className="scroll-mt-6"><Outcomes data={data} /></div>}
    </section>
  )
}
