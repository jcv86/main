import Link from 'next/link'
import { redirect } from 'next/navigation'
import { readPortal } from '@/lib/dtc/municipal-portal-access'
import { LinkPortalForm, MunicipalPortalShell } from '@/components/dtc/municipal-portal-shell'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Mi portal municipal', robots: { index: false, follow: false } }

export default async function BeneficiaryPage() {
  const result = await readPortal()
  if (result === 'signed-out') redirect('/auth/signin?next=%2Fmunicipal%2Fmi-portal')
  if (typeof result !== 'string') return <MunicipalPortalShell key={result.snapshot.linkId} {...result.snapshot} />
  return (
    <main className="min-h-screen bg-[#080e20] px-5 py-14 text-white">
      <div className="mx-auto max-w-lg">
        <Link className="text-sm font-bold text-teal-300" href="/despega/profile">← Mi perfil DTC</Link>
        <h1 className="mb-4 mt-10 text-3xl font-bold">Mi portal municipal</h1>
        {result === 'unlinked' ? <>
          <p className="leading-7 text-slate-200">Conecta tu ficha para ver los compromisos con tu orientador, talleres y vacantes según tu objetivo y las competencias que declaraste en DTC.</p>
          <LinkPortalForm />
        </> : <p>{result === 'denied' ? 'Para ingresar necesitas una invitación activa al piloto. Consulta con tu oficina municipal.'
          : 'El portal aún no está disponible. Intenta nuevamente más tarde.'}</p>}
        <Link className="mt-8 inline-flex min-h-11 items-center text-sm font-semibold text-teal-300 underline" href="/para-municipalidades/panel?vista=portal">Explorar el ejemplo con datos ficticios</Link>
      </div>
    </main>
  )
}DTCEND
