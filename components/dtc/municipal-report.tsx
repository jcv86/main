import { Printer } from 'lucide-react'
import { displayDay, type Report } from '@/lib/dtc/municipal-office'

function percent(value: number, total: number) {
  return total ? Math.round(value / total * 100) + '%' : 'Sin base'
}

export function MunicipalReport({ report, name, today, demo }: {
  report: Report; name: string; today: string; demo: boolean
}) {
  const groups: [string, [string, number | string][]][] = [
    ['Atención y seguimiento', [
      ['Personas registradas', report.people], ['Con contacto efectivo', report.contacted],
      ['Con acción acordada para una vacante', report.planned],
      ['Tarea completada', report.tasks], ['Requieren apoyo ahora', report.support],
      ['Seguimientos abiertos', report.open], ['Vencidos', report.overdue], ['Para hoy', report.due],
    ]],
    ['Empleabilidad', [
      ['Con postulación', report.applied], ['Con entrevista realizada', report.interviews],
      ['Con contratación confirmada', report.hired], ['Contrataciones sobre personas registradas', percent(report.hired, report.people)],
    ]],
    ['Empresas y vacantes', [
      ['Empresas registradas', report.companies], ['Ofertas registradas', report.vacancies],
      ['Ofertas abiertas', report.openVacancies], ['Puestos disponibles', report.positions],
      ['Derivaciones', report.referrals], ['Personas derivadas', report.referredPeople],
      ['Contrataciones vinculadas a vacantes', report.placements],
    ]],
    ['Talleres', [
      ['Abiertos', report.scheduled], ['Finalizados', report.finished], ['Inscripciones', report.enrolled],
      ['Asistencias', report.attended], ['Participantes únicos', report.participants],
      ['Asistencia sobre inscripciones', percent(report.attended, report.enrolled)],
    ]],
  ]
  return (
    <section className="rounded-2xl bg-white p-5 text-slate-950 sm:p-8 print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Informe para dirección</h2>
          <p className="mt-1 text-sm text-slate-600">{name} · Acumulado al {displayDay(today)}{demo && ' · Datos ficticios'}</p>
        </div>
        <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white print:hidden" onClick={() => window.print()}>
          <Printer aria-hidden size={17} /> Imprimir o guardar PDF
        </button>
      </div>
      <div className="mt-8 grid gap-7 md:grid-cols-2 print:grid-cols-2">
        {groups.map(([heading, rows]) => (
          <div key={heading} className="break-inside-avoid">
            <h3 className="border-b-2 border-teal-700 pb-3 font-bold">{heading}</h3>
            <dl>{rows.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3 border-b border-slate-200 py-3 text-sm">
                <dt>{label}</dt><dd className="shrink-0 font-bold tabular-nums">{value}</dd>
              </div>
            ))}</dl>
          </div>
        ))}
      </div>
      <p className="mt-7 max-w-3xl text-sm leading-6 text-slate-600">
        Cada persona cuenta una vez por hito, aunque lo repita. Las etapas pueden coincidir y solo incluyen resultados registrados.
        Una derivación vincula una ficha con una oferta. Solo una contratación confirmada ocupa un puesto.
        La asistencia considera los talleres finalizados. Una persona que asiste a dos talleres suma dos asistencias y un participante único.
      </p>
    </section>
  )
}
