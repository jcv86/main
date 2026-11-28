import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { Resend } from 'resend'
import { NextResponse } from 'next/server'
import { CONTACT_INBOX, processContact } from '@/lib/contact/delivery'

export const dynamic = 'force-dynamic'
const configured = () => Boolean(process.env.RESEND_API_KEY && process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN)
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
export function GET() {
  return json({ mode: configured() ? 'form' : 'draft' })
}

let limiter: Ratelimit | undefined
export async function POST(request: Request) {
  if (!configured()) return json({ message: 'El envío directo no está disponible. Puedes usar tu correo.' }, 503)
  let payload: unknown
  try { payload = await request.json() } catch { return json({ message: 'Revisa los datos del formulario.' }, 400) }
  const result = await processContact(payload, {
    allow: async () => {
      limiter ??= new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(5, '1 h'), timeout: 0, prefix: 'dtc:contact' })
      const ip = (request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-real-ip') || 'unknown').split(',')[0].trim()
      return (await limiter.limit(ip)).success
    },
    send: async form => {
      const result = await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: 'info@despegatucarrera.com', to: CONTACT_INBOX, replyTo: form.email,
        subject: 'Consulta DTC: ' + form.subject,
        text: [form.name, form.email, form.whatsapp && 'WhatsApp: ' + form.whatsapp, '', form.message].filter(v=>v !== undefined).join('\n'),
      })
      return Boolean(!result.error && result.data?.id)
    },
  })
  return json({ message: result.message }, result.status)
}
