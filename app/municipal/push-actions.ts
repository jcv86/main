'use server'

import { z } from 'zod'
import { beneficiaryAccount } from '@/lib/dtc/municipal-portal-access'
import { pushPublicKey, validSubscription } from '@/lib/dtc/municipal-webpush'
import { validPushPreferences, type PushAudience, type PushPreferences } from '@/lib/dtc/municipal-push'

type Settings = { publicKey: string; preferences: PushPreferences | null; error?: string }

export async function pushSettingsAction(
  audience: PushAudience, scope: string, action: 'status' | 'save' | 'disable',
  subscription: PushSubscriptionJSON | null, prefs?: PushPreferences,
): Promise<Settings> {
  const fail = (error: string): Settings => ({ publicKey: '', preferences: null, error })
  if (!['beneficiary', 'staff'].includes(audience) || !z.uuid().safeParse(scope).success ||
      !['status', 'save', 'disable'].includes(action)) return fail('Revisa la configuración del dispositivo.')
  const account = await beneficiaryAccount()
  if (typeof account === 'string') return fail('Actualiza la página para verificar tu acceso.')
  const { userId, admin } = account
  const secret = process.env.CRON_SECRET?.trim()
  const publicKey = process.env.VERCEL_ENV === 'production' && secret && secret.length >= 16 &&
    secret !== process.env.NEXT_PUBLIC_CRON_SECRET?.trim()
    ? pushPublicKey() : ''
  if (!subscription && action === 'status') {
    const check = audience === 'staff'
      ? admin.from('municipal_members').select('user_id').eq('office_id', scope).in('role', ['staff', 'supervisor'])
      : admin.from('municipal_portal_links').select('user_id').eq('id', scope)
    const access = await check.eq('user_id', userId).maybeSingle()
    if (!access.data) return fail('Actualiza la página para verificar tu acceso.')
    const ready = await admin.from('municipal_push_devices').select('id').eq('user_id', userId).limit(1)
    if (ready.error) return fail('Los avisos push aún no están disponibles en esta oficina.')
    return { publicKey, preferences: null }
  }
  if (!subscription?.endpoint || typeof subscription.endpoint !== 'string' || subscription.endpoint.length > 2048) {
    return fail('No se pudo reconocer el dispositivo.')
  }
  let preferences: PushPreferences | null = null
  if (action === 'save') {
    if (!publicKey || !validSubscription(subscription)) return fail('Esta suscripción no es compatible. Comprueba el navegador.')
    if (!validPushPreferences(prefs, audience)) return fail('Revisa los temas y horarios seleccionados.')
    const { kinds, daily, instant, digestAt, quietStart, quietEnd } = prefs
    preferences = { kinds, daily, instant, digestAt, quietStart, quietEnd }
  }
  const { data, error } = await admin.rpc('manage_municipal_push', {
    p_user: userId, p_scope: scope, p_audience: audience, p_action: action,
    p_subscription: { endpoint: subscription.endpoint, ...(action === 'save' && {
      keys: { p256dh: subscription.keys?.p256dh, auth: subscription.keys?.auth },
    }) }, p_preferences: preferences,
  })
  if (error || !data?.ok) return fail('No se pudo confirmar el cambio. Verifica tu cuenta y el permiso del dispositivo.')
  return { publicKey, preferences: validPushPreferences(data.preferences, audience) ? data.preferences : null }
}
