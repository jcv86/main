import { timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/server'
import { dispatchMunicipalPush } from '@/lib/dtc/municipal-push-dispatch'
import { pushPublicKey } from '@/lib/dtc/municipal-webpush'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const reply = (status: number, data: object) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store' },
})

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  if (process.env.VERCEL_ENV !== 'production' || !secret || secret.length < 16 || !pushPublicKey()) {
    return reply(503, { enabled: false })
  }
  const auth = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from('Bearer ' + secret)
  if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) return reply(401, { authorized: false })
  try {
    return reply(200, await dispatchMunicipalPush(createAdminClient()))
  } catch {
    return reply(503, { available: false })
  }
}
