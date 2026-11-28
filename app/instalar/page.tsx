import Link from 'next/link'
import { InstallAction } from '@/components/pwa/install'

export const metadata = { title: 'Instalar DTC en mi dispositivo' }

export default function InstallPage() {
  return <main className="mx-auto w-full max-w-2xl space-y-6 px-5 py-10">
    <header className="space-y-3">
      <img src="/pwa/dtc-192.png" width="64" height="64" alt="" className="rounded-xl" />
      <h1 className="text-3xl font-semibold">Instalar Despega Tu Carrera</h1>
      <p>Abre Mi Recorrido desde un ícono en tu pantalla de inicio. Usas la misma cuenta y conservas tus informes y tu avance. Si se te pide iniciar sesión, elige tu cuenta habitual.</p>
    </header>
    <InstallAction />
    <section className="space-y-3" aria-labelledby="manual-install">
      <h2 id="manual-install" className="text-xl font-semibold">Desde el menú de tu navegador</h2>
      <p><strong>Android con Chrome:</strong> abre el menú ⋮ y toca «Instalar aplicación» o «Agregar a la pantalla principal». Confirma la instalación.</p>
      <p><strong>iPhone con Safari:</strong> toca Compartir y «Agregar a inicio». Si aparece «Abrir como app web», déjalo activado y toca «Agregar».</p>
      <p>Si abriste este enlace dentro de otra aplicación, ábrelo primero en Chrome o Safari.</p>
    </section>
    <section aria-labelledby="connection"><h2 id="connection" className="text-xl font-semibold">¿Necesito internet?</h2>
      <p>Sí. Para consultar informes o guardar respuestas necesitas conexión. Instalar DTC no descarga una copia de tus datos.</p></section>
    <Link href="/despega/recorrido" className="inline-flex min-h-11 items-center underline">Ir a Mi Recorrido</Link>
  </main>
}
