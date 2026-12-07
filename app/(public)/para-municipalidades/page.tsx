import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { MunicipalPlan } from '@/components/dtc/municipal-plan'

export const metadata: Metadata = {
  title: 'Municipalidades y OMIL',
  description: 'Prepara una ficha de orientación laboral para una atención individual, un taller o una feria de empleo. Define una acción y cuándo revisarla.',
  alternates: { canonical: 'https://www.despegatucarrera.com/para-municipalidades' },
}

const pilot = [
  ['Al terminar la atención', 'Cuenten cuántas personas se llevan una ficha con una tarea y una fecha acordada.'],
  ['En el seguimiento', 'De quienes recibieron una ficha, distingan a quiénes contactaron, quiénes completaron la tarea y quiénes necesitan apoyo.'],
  ['Al evaluar el piloto', 'Registren por separado postulaciones, entrevistas y contrataciones confirmadas. Una persona puede pasar por varias etapas.'],
]

export default function MunicipalitiesPage() {
  return (
    <main className="min-h-screen bg-[#080a16] text-white print:min-h-0 print:bg-white">
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12 print:p-0">
        <header className="mb-9 print:hidden">
          <nav className="flex flex-wrap items-center justify-between gap-3 text-sm font-semibold">
            <Link href="/" className="inline-flex min-h-11 items-center">← Despega Tu Carrera</Link>
            <Link href="/municipal/mi-portal" className="inline-flex min-h-11 items-center text-teal-300">Mi portal municipal</Link>
            <Link href="/municipal" className="inline-flex min-h-11 items-center gap-2 text-teal-300">Ingreso de funcionarios <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </nav>
          <p className="mb-3 mt-10 text-sm font-semibold uppercase tracking-widest text-teal-300">Municipalidades y OMIL</p>
          <h1 className="max-w-4xl text-balance text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
            Una ficha para salir de la atención con un próximo paso
          </h1>
          <p className="mt-5 max-w-3xl text-lg leading-8 text-slate-300">
            Úsala por tu cuenta o junto al equipo de la Oficina Municipal de Información Laboral (OMIL).
            Elige tu situación, acuerda cuándo revisar el avance y llévate una copia.
          </p>
          <Link href="/para-municipalidades/panel?vista=agenda#municipal-views" className="mt-4 inline-flex min-h-11 items-center gap-2 font-semibold text-teal-300">
            Probar el panel municipal y su agenda <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </header>
        <MunicipalPlan />
        <section id="piloto" aria-labelledby="pilot-title" className="mt-16 scroll-mt-8 border-t border-white/15 py-12 print:hidden">
          <p className="text-sm font-semibold uppercase tracking-widest text-teal-300">Para equipos municipales</p>
          <h2 id="pilot-title" className="mt-3 text-3xl font-bold tracking-tight">¿Qué cambió después de la atención?</h2>
          <p className="mt-4 max-w-3xl leading-7 text-slate-300">
            Prueben la ficha con un grupo y acuerden quién hará el seguimiento. Para evaluar el piloto, usen totales del grupo y mantengan los datos de contacto en el sistema de la oficina.
          </p>
          <dl className="my-8 grid gap-6 md:grid-cols-3">
            {pilot.map(([title, detail]) => (
              <div key={title} className="border-l-2 border-teal-300/60 pl-4">
                <dt className="font-bold">{title}</dt>
                <dd className="mt-2 text-sm leading-6 text-slate-300">{detail}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/contact?piloto=municipal#formulario" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-teal-300 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-teal-200">
              Consultar por un piloto municipal <ArrowRight className="h-4 w-4" aria-hidden />
              <span className="sr-only"> (abre otra pestaña)</span>
            </Link>
            <Link href="/para-municipalidades/panel?vista=prevencion#municipal-views" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-300 underline underline-offset-4">Explorar el seguimiento preventivo</Link>
            <Link href="/para-municipalidades/panel?vista=intervenciones#municipal-views" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-300 underline underline-offset-4">Comparar intervenciones y medir resultados</Link>
            <Link href="/para-municipalidades/panel?vista=planes#municipal-views" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-300 underline underline-offset-4">Probar los planes adaptativos</Link>
            <Link href="/para-municipalidades/panel?vista=expediente#municipal-views" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-300 underline underline-offset-4">Probar el asistente del expediente</Link>
            <Link href="/para-municipalidades/panel?vista=portal" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-300 underline underline-offset-4">Probar el portal del beneficiario</Link>
            <Link href="/para-municipalidades/panel?vista=impacto#municipal-views" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-300 underline underline-offset-4">Explorar el tablero de impacto</Link>
            <Link href="/para-municipalidades/panel?vista=equipo#municipal-views" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-300 underline underline-offset-4">Probar la gestión de equipos y carteras</Link>
            <Link href="/para-municipalidades/panel?vista=vacantes" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-300 underline underline-offset-4">Probar empresas, vacantes y derivaciones</Link>
            <Link href="/para-municipalidades/panel?vista=copiloto#vacancy-person" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-300 underline underline-offset-4">Probar el copiloto de orientación</Link>
          </div>
        </section>
      </div>
    </main>
  )
}
