import 'server-only'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { OBJECTIVE_COLUMNS } from '@/lib/opportunities/labor-objective'
import { parseSavedPrimarySearch } from '@/lib/opportunities/saved-search'
import { chileDay, type Office } from './municipal-office'
import { buildPortal, type PortalProfile } from './municipal-portal'
import { parseSkills } from './municipal-match'

export async function beneficiaryAccount() {
  const client = await createClient()
  const { data: { user }, error } = await client.auth.getUser()
  if (error || !user) return 'signed-out' as const
  const admin = createAdminClient()
  const access = await admin.rpc('resolve_pilot_access', { p_user_id: user.id, p_claim_id: null })
  if (access.error) return 'unavailable' as const
  const pilot = Array.isArray(access.data) ? access.data[0] : access.data
  if (!pilot?.allowed) return 'denied' as const
  return { userId: user.id, client, admin }
}

function strings(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .filter((item): item is string => typeof item === 'string' && !!item.trim() && item.length <= 2000)
    .map(item => item.trim()).slice(0, 25)
}

export async function readMunicipalProfile(client: Pick<Awaited<ReturnType<typeof createClient>>, 'from'>, userId: string) {
  // Interactive views use the account session. The scheduled worker supplies only the verified recipient ID.
  const [objective, identity, cv] = await Promise.all([
    client.from('career_search_intents').select(OBJECTIVE_COLUMNS)
      .eq('user_id', userId).eq('is_primary', true).eq('is_active', true).maybeSingle(),
    client.from('career_identities').select('target_roles').eq('user_id', userId).limit(1).maybeSingle(),
    client.from('a3_module_completion').select('target_role:deliverable->targetRole,skills:deliverable->skills')
      .eq('user_id', userId).in('module_id', ['cv-builder-studio', 'module-3'])
      .not('completed_at', 'is', null).order('completed_at', { ascending: false })
      .order('id', { ascending: false }).limit(1).maybeSingle(),
  ])
  let unavailable = !!objective.error
  let roles: string[] = []
  let excluded: string[] = []
  let excludeUnknown = false
  if (objective.data) {
    try {
      const saved = parseSavedPrimarySearch(objective.data)
      roles = strings(saved.filters.targetRoles)
      excluded = saved.excludedIndustries
      excludeUnknown = excluded.length > 0 && saved.filters.unknownIndustryPolicy !== 'include'
    } catch { unavailable = true }
  } else if (!unavailable) {
    roles = strings(identity.data?.target_roles)
    if (!roles.length) roles = strings(cv.data?.target_role)
  }
  // Drop the entire clause before splitting lists such as “no manejo Word, Excel”.
  const clauses = strings(cv.data?.skills).filter(item =>
    !/\b(no|sin|nunca|desconozco|carezco|excepto)\b|@|https?:|(?:\d[\s-]*){7}/i.test(item))
  const skills = parseSkills(clauses.join('\n')).filter(skill => skill.length <= 60).slice(0, 25)
  const profile: PortalProfile = { role: roles[0] ?? '', roles: roles.slice(1), skills, excluded, excludeUnknown }
  return { profile, unavailable, partial: !!identity.error || !!cv.error }
}

export async function readPortal() {
  const account = await beneficiaryAccount()
  if (typeof account === 'string') return account
  const { userId, client, admin } = account
  const { data: link, error } = await admin.from('municipal_portal_links')
    .select('id, case_code, office_id, municipal_offices!inner(name, revision, records)')
    .eq('user_id', userId).maybeSingle()
  if (error) return 'unavailable' as const
  if (!link) return 'unlinked' as const
  const office = Array.isArray(link.municipal_offices) ? link.municipal_offices[0] : link.municipal_offices
  if (!office) return 'unavailable' as const
  const records: Office = office.records
  const person = records.people.find(p => p.code === link.case_code)
  if (!person) return 'unavailable' as const
  const [personal, advisor] = await Promise.all([
    readMunicipalProfile(client, userId),
    person.ownerId ? admin.from('municipal_members').select('display_name')
      .eq('office_id', link.office_id).eq('user_id', person.ownerId)
      .in('role', ['staff', 'supervisor']).maybeSingle() : null,
  ])
  const today = chileDay()
  const data = buildPortal(records, person.code, personal.profile, today, personal.unavailable)
  if (!data) return 'unavailable' as const
  const warning = personal.unavailable
    ? 'No pudimos verificar tus exclusiones en DTC. Las nuevas recomendaciones de vacantes están en pausa.'
    : personal.partial ? 'Parte de tu perfil DTC no está disponible. Usamos los datos que pudimos verificar.' : ''
  return {
    userId, revision: office.revision,
    snapshot: { linkId: link.id, officeName: office.name, today, data, warning,
      advisor: advisor?.data?.display_name?.trim() || 'Equipo de orientación' },
  }
}
