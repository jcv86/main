import 'server-only'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { impactMonths } from './municipal-impact'
import { teamLoads, type TeamMember } from './municipal-team'
import { chileDay, summarize, type Office, type PanelData } from './municipal-office'

export async function readPanel(): Promise<PanelData | 'signed-out' | 'denied' | 'unavailable'> {
  const client = await createClient()
  const { data: { user }, error } = await client.auth.getUser()
  if (error || !user) return 'signed-out'
  const admin = createAdminClient()
  const access = await admin.rpc('resolve_pilot_access', { p_user_id: user.id, p_claim_id: null })
  if (access.error) return 'unavailable'
  const pilot = Array.isArray(access.data) ? access.data[0] : access.data
  if (!pilot?.allowed) return 'denied'

  const result = await admin.from('municipal_members')
    .select('role, municipal_offices!inner(id, name, revision, records)')
    .eq('user_id', user.id).maybeSingle()
  if (result.error) return 'unavailable'
  const member = result.data
  if (!member || !['staff', 'supervisor', 'director'].includes(member.role)) return 'denied'
  const office = Array.isArray(member.municipal_offices) ? member.municipal_offices[0] : member.municipal_offices
  if (!office) return 'denied'
  const records: Office = office.records
  const today = chileDay()
  const report = summarize(records, today)
  const roster = await admin.from('municipal_members')
    .select('user_id, display_name, role')
    .eq('office_id', office.id).in('role', ['staff', 'supervisor']).order('user_id')
  if (roster.error || !roster.data) return 'unavailable'
  const members: TeamMember[] = roster.data.map((row, index) => ({
    id: row.user_id,
    name: row.display_name?.trim() || 'Funcionario ' + String(index + 1).padStart(2, '0'),
  }))
  if (member.role === 'director') {
    // Only the aggregate rows cross the server boundary. Never include account IDs or case records.
    const loads = teamLoads(records, members, today).map((row, i) =>
      ({ ...row, id: row.id === 'unassigned' ? row.id : 'member-' + i }))
    return { role: 'director', name: office.name, today, report, loads, impact: impactMonths(records, today) }
  }
  if (!roster.data.some(row => row.user_id === user.id && row.role === member.role)) return 'denied'
  return {
    role: 'staff', team: { members, userId: user.id, supervisor: member.role === 'supervisor' }, name: office.name, today, report, office: records,
    revision: office.revision, officeId: office.id, userId: user.id,
  }
}
