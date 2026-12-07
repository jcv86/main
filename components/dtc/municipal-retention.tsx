import { displayDay, type Change, type Person } from '@/lib/dtc/municipal-office'
import { hireDate, retentionStatus, type RetentionResult } from '@/lib/dtc/municipal-retention'

export function HireDateField({ person, today, earliest }: { person: Person; today: string; earliest?: string }) {
  return (
    <label className="block text-sm font-bold">Fecha de inicio del empleo
      <input type="date" name="hireDate" required min={earliest && earliest > person.created ? earliest : person.created} max={today} defaultValue={today}
        className="mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 text-base font-normal text-slate-950 [color-scheme:light]" />
      <span className="mt-1 block text-xs font-normal leading-5 text-slate-600">
        Indica el primer día trabajado. Desde esa fecha se cuentan los 30, 60 y 90 días.
      </span>
    </label>
  )
}

const statusLabels = {
  future: 'Programado',
  pending: 'Por verificar',
  retained: 'Continuaba en el mismo empleo',
  ended: 'Ya había dejado ese empleo',
  unreachable: 'Sin contacto',
}

export function MunicipalRetention({ person, today, commit }: {
  person: Person; today: string; commit: (change: Change) => Promise<boolean>
}) {
  const start = hireDate(person)
  if (!start) return null
  const checkpoints = retentionStatus(person, today)
  const hire = person.history.find(entry => entry.outcome === 'hired')
  return (
    <section id="permanencia" aria-label="Permanencia laboral" className="mt-4 scroll-mt-20 rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm">
      <h4 className="text-base font-bold">Permanencia laboral</h4>
      {hire?.vacancy && <p className="mt-1 break-words font-semibold text-teal-800">{hire.vacancy}</p>}
      <p className="mt-1 text-slate-700">{hire?.hireDate ? 'Inicio del empleo' : 'Fecha de referencia según registro de contratación'} · {displayDay(start)}</p>
      <p className="mt-3 leading-5">Confirma si la persona seguía en el mismo empleo al cumplir cada plazo. Si no logras contactarla, el resultado queda pendiente.</p>
      <ol className="mt-3 divide-y divide-teal-200">
        {checkpoints.map(({ checkpoint, date, status, retry, inherited }) => {
          const endedBefore = checkpoints.some(item => item.checkpoint < checkpoint && item.status === 'ended')
          const retainedLater = checkpoints.some(item => item.checkpoint > checkpoint && item.status === 'retained')
          const canRecord = !endedBefore && (status === 'pending' || (status === 'unreachable' && retry <= today))
          const attempts = person.retention?.filter(item => item.checkpoint === checkpoint) ?? []
          return (
            <li key={checkpoint} className="py-3 last:pb-0">
              <p className="font-bold">{checkpoint} días · {displayDay(date)}</p>
              <p className="mt-1 text-slate-700">{endedBefore && status === 'future' ? 'Seguimiento cerrado por término del empleo' : statusLabels[status]}</p>
              {inherited && <p className="mt-1 text-xs text-slate-600">Según el término registrado en un control anterior.</p>}
              {attempts.length > 0 && <p className="mt-1 text-xs text-slate-600">
                Último registro · {displayDay(attempts[attempts.length - 1].day)}
              </p>}
              {status === 'unreachable' && !endedBefore && <p className="mt-1 font-semibold text-teal-800">
                {canRecord ? 'Puedes volver a intentar el contacto.' : 'Reintentar desde el ' + displayDay(retry)}
              </p>}
              {canRecord && (
                <form className="mt-2 space-y-2" key={attempts.length} onSubmit={event => {
                  event.preventDefault()
                  const result = new FormData(event.currentTarget).get('result') as RetentionResult
                  void commit({ type: 'retention', code: person.code, checkpoint, result })
                }}>
                  {retainedLater && <p className="text-xs leading-5 text-slate-600">Ya se confirmó la continuidad en un control posterior.</p>}
                  <select name="result" aria-label={'Resultado a los ' + checkpoint + ' días'} defaultValue="" required
                    className="min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-2 text-base text-slate-950">
                    <option value="">Elige un resultado</option>
                    <option value="retained">Seguía en el mismo empleo</option>
                    {!retainedLater && <option value="ended">Ya había dejado ese empleo</option>}
                    <option value="unreachable">Sin contacto</option>
                  </select>
                  <button className="min-h-11 w-full rounded-lg bg-teal-800 px-3 font-bold text-white hover:bg-teal-900">
                    Guardar control de {checkpoint} días
                  </button>
                </form>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
