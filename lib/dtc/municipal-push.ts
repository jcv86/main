import type { MunicipalNotification } from './municipal-notifications'

export type PushAudience = 'staff' | 'beneficiary'
export type PushPreferences = {
  kinds: MunicipalNotification['kind'][]
  instant: boolean
  daily: boolean
  digestAt: string
  quietStart: string
  quietEnd: string
}

type PushMode = 'daily' | 'instant'
type PushPlan = { mode: PushMode; day: string; ids: string[]; body: string; ttl: number }

const categories: Record<PushAudience, PushPreferences['kinds']> = {
  staff: ['follow', 'portal', 'retention', 'vacancy', 'workshop', 'training'],
  beneficiary: ['task', 'vacancy', 'workshop', 'portal'],
}

export function defaultPushPreferences(audience: PushAudience): PushPreferences {
  return {
    kinds: [...categories[audience]], instant: false, daily: true,
    digestAt: audience === 'staff' ? '08:30' : '09:00', quietStart: '21:00', quietEnd: '08:00',
  }
}

function validTime(value: unknown) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):(00|15|30|45)$/.test(value)
}

export function validPushPreferences(value: unknown, audience: PushAudience): value is PushPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (audience !== 'staff' && audience !== 'beneficiary') return false
  const fields = ['kinds', 'instant', 'daily', 'digestAt', 'quietStart', 'quietEnd']
  if (Object.keys(value).some(key => !fields.includes(key))) return false
  const p = value as Partial<PushPreferences>
  const allowed = categories[audience]
  return Array.isArray(p.kinds) && p.kinds.length > 0 && p.kinds.length <= allowed.length &&
    new Set(p.kinds).size === p.kinds.length && p.kinds.every(kind => allowed.includes(kind)) &&
    typeof p.instant === 'boolean' && typeof p.daily === 'boolean' && (p.instant || p.daily) &&
    validTime(p.digestAt) && validTime(p.quietStart) && validTime(p.quietEnd)
}

function quiet(time: string, { quietStart: start, quietEnd: end }: PushPreferences) {
  if (start === end) return false
  return start < end ? time >= start && time < end : time >= start || time < end
}

export function effectiveDigestAt(prefs: PushPreferences): string {
  return quiet(prefs.digestAt, prefs) ? prefs.quietEnd : prefs.digestAt
}

export function digestExplanation(prefs: PushPreferences): string {
  if (!prefs.daily) return 'El resumen diario está desactivado.'
  const at = effectiveDigestAt(prefs)
  if (at === prefs.digestAt) return 'Si tienes avisos sin leer, recibirás el resumen desde las ' + at + ' (hora de Santiago).'
  const next = at < prefs.digestAt ? ' del día siguiente' : ''
  return 'El horario elegido coincide con el descanso. El resumen se aplaza hasta las ' + at + next + ' (hora de Santiago).'
}

const santiago = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'America/Santiago', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit',
})

function localClock(ms: number) {
  const parts = Object.fromEntries(santiago.formatToParts(ms).map(p => [p.type, p.value]))
  return { day: parts.year + '-' + parts.month + '-' + parts.day, time: parts.hour + ':' + parts.minute }
}

// Check actual minute boundaries, including days when Chile skips or repeats an hour.
function lifetime(now: number, prefs: PushPreferences) {
  const limit = 300
  if (prefs.quietStart === prefs.quietEnd) return limit
  const nextMinute = now - (now % 60000) + 60000
  for (let at = nextMinute; at <= now + limit * 1000; at += 60000) {
    if (quiet(localClock(at).time, prefs)) return Math.floor((at - now) / 1000)
  }
  return limit
}

function selected(items: MunicipalNotification[], prefs: PushPreferences) {
  const unique = new Map<string, MunicipalNotification>()
  for (const item of items) {
    if (prefs.kinds.includes(item.kind)) unique.set(item.id, item)
  }
  return [...unique.values()]
}

// Lock-screen copy is built exclusively from counts and fixed strings.
function message(items: MunicipalNotification[], mode: PushMode) {
  const counts = { urgent: 0, soon: 0, info: 0 }
  for (const item of items) counts[item.priority]++
  const total = items.length === 1 ? '1 aviso' : items.length + ' avisos'
  const headline = mode === 'daily' ? 'Resumen diario · ' + total + ' sin leer'
    : total + (items.length === 1 ? ' nuevo' : ' nuevos')
  const details = [
    counts.urgent && counts.urgent + (counts.urgent === 1 ? ' urgente' : ' urgentes'),
    counts.soon && counts.soon + (counts.soon === 1 ? ' próximo' : ' próximos'),
    counts.info && counts.info + (counts.info === 1 ? ' informativo' : ' informativos'),
  ].filter(Boolean)
  return headline + '. ' + details.join(' · ') + '.'
}

export function pushPreview(items: MunicipalNotification[], prefs: PushPreferences, mode: PushMode): string | null {
  const eligible = selected(items, prefs)
  return eligible.length ? message(eligible, mode) : null
}

// Avoid reading personal data for a sleeping device or after its only digest.
export function pushDue(prefs: PushPreferences, now: Date, lastDigest: string | null) {
  const { day, time } = localClock(now.getTime())
  return !quiet(time, prefs) && (prefs.instant || (prefs.daily && lastDigest !== day && time >= effectiveDigestAt(prefs)))
}

export function planPush(
  items: MunicipalNotification[], prefs: PushPreferences, now: Date, lastDigest: string | null, sent: string[],
): PushPlan | null {
  if (!items.length || (!prefs.instant && !prefs.daily) || !Number.isFinite(now.getTime())) return null
  const { day, time } = localClock(now.getTime())
  if (quiet(time, prefs)) return null
  const daily = prefs.daily && lastDigest !== day && time >= effectiveDigestAt(prefs)
  if (!daily && !prefs.instant) return null
  const delivered = new Set(sent)
  const pending = selected(items, prefs).filter(item => daily || !delivered.has(item.id))
  if (!pending.length) return null
  const ttl = lifetime(now.getTime(), prefs)
  if (ttl < 1) return null
  const mode = daily ? 'daily' : 'instant'
  return { mode, day, ids: pending.map(item => item.id), body: message(pending, mode), ttl }
}
