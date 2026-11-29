import Link from 'next/link'
import { KeyRound, Mail, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'

export default function ComenzarPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto w-full max-w-4xl space-y-8 px-5 py-8 sm:px-8 sm:py-14">
        <Link href="/" className="inline-flex min-h-11 items-center gap-3 rounded-lg font-semibold">
          <img src="/pwa/dtc-192.png" width="36" height="36" alt="" className="rounded-lg" />
          Despega Tu Carrera
        </Link>
        <header className="space-y-3">
          <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">Tu espacio profesional</h1>
          <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">Vuelve a tu recorrido o entra al piloto con la invitación que recibiste.</p>
        </header>
        <Card className="border-t-2 border-t-primary">
          <CardContent className="flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
            <div className="space-y-2">
              <User className="h-6 w-6 text-[var(--dtc-indigo-300)]" aria-hidden="true" />
              <h2 className="text-2xl font-semibold">Ya tengo cuenta</h2>
              <p className="max-w-md leading-relaxed text-muted-foreground">Usa la misma cuenta de Google o LinkedIn para retomar tus misiones y consultar tus informes.</p>
            </div>
            <Button asChild className="h-auto min-h-11 shrink-0 whitespace-normal bg-emerald-700 text-white hover:bg-emerald-800">
              <Link href="/despega">Entrar a mi recorrido</Link>
            </Button>
          </CardContent>
        </Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card id="invitacion">
            <CardHeader>
              <KeyRound className="mb-2 h-5 w-5" aria-hidden="true" />
              <h2 className="text-xl font-semibold">Tengo una invitación</h2>
            </CardHeader>
            <CardContent><p className="leading-relaxed text-muted-foreground">Abre el enlace personal que recibiste. Desde ahí podrás validar tu invitación e ingresar con tu cuenta.</p>
              <Link href="/contact" className="mt-3 inline-flex min-h-11 items-center rounded-md font-semibold underline underline-offset-4">Necesito ayuda con mi invitación</Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <Mail className="mb-2 h-5 w-5" aria-hidden="true" />
              <h2 className="text-xl font-semibold">Solicitar acceso</h2>
            </CardHeader>
            <CardContent><p className="leading-relaxed text-muted-foreground">Si quieres participar, cuéntanos qué objetivo profesional te gustaría trabajar durante el piloto.</p>
              <Link href="/contact" className="mt-3 inline-flex min-h-11 items-center rounded-md font-semibold underline underline-offset-4">Contactar al equipo</Link>
            </CardContent>
          </Card>
        </div>
        <Link href="/como-funciona#ejemplo-de-recorrido" className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold underline underline-offset-4">Ver un ejemplo antes de ingresar</Link>
      </div>
    </main>
  )
}
