import Link from 'next/link'
import { redirect } from 'next/navigation'
import { MunicipalPanel } from '@/components/dtc/municipal-panel'
import { readPanel } from '@/lib/dtc/municipal-access'
import { saveMunicipalChange } from './actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Panel municipal', robots: { index: false, follow: false } }

export default async function OfficePage() {
  const panel = await readPanel()
  if (panel === 'signed-out') redirect('/auth/signin?next=%2Fmunicipal')
  if (typeof panel === 'string') {
    return (
      <main className="mx-auto max-w-xl px-6 py-20">
        <h1 className="text-3xl font-bold">Panel municipal</h1>
        <p className="my-5">{panel === 'denied'
          ? 'Para ingresar necesitas una invitación activa y un perfil asignado a tu oficina. Consulta con la coordinación del piloto.'
          : 'El panel de tu oficina aún no está disponible. Intenta nuevamente más tarde.'}</p>
        <Link className="underline" href="/para-municipalidades/panel">Explorar el ejemplo con datos ficticios</Link>
      </main>
    )
  }
  return <MunicipalPanel initial={panel} saveAction={saveMunicipalChange} />
}
