import { createHash } from 'node:crypto'
import type { createClient } from '@/lib/supabase/server'

type Db = Pick<Awaited<ReturnType<typeof createClient>>, 'from'>
type Row = { id: string; deliverable: unknown; module_id: string; completed_at?: string; session_completed_at?: string }
export type ApplicationCase = { id: string; title: string; company: string; date: string; analysis: Record<string, unknown> }
const decoders = ['job-decoder', 'module-4']
const interviews = ['answer-architecture', 'module-5']
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const caseIdPattern = new RegExp('^(?:' + uuid + '|legacy:' + uuid + ':[0-9a-f]{64})$')
export const isApplicationCaseId = (v: unknown): v is string => typeof v === 'string' && caseIdPattern.test(v)
export const CASES_PER_PAGE = 12
const object = (x: unknown): Record<string, unknown> => x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {}
const read = (x: unknown) => typeof x === 'string' ? x.trim() : ''

function toCase(row: Row, legacy = false): ApplicationCase | null {
  const analysis = object(row.deliverable), title = read(analysis.jobTitle)
  if (!title) return null
  // A completion is upserted on replay; its UUID alone must not identify an old offer.
  const fingerprint = legacy && createHash('sha256').update(JSON.stringify(Object.keys(analysis).sort().map(k => [k, analysis[k]]))).digest('hex')
  return { id: legacy ? 'legacy:' + row.id + ':' + fingerprint : row.id, title, company: read(analysis.company),
    date: row.session_completed_at || row.completed_at || '', analysis }
}

function history(db: Db, owner: string, modules: string[]) {
  return db.from('a3_session_attempts').select('id,module_id,session_completed_at,deliverable')
    .eq('user_id', owner).eq('status', 'completed').not('session_completed_at','is',null).in('module_id', modules)
}
function completions(db: Db, owner: string, modules: string[]) {
  return db.from('a3_module_completion').select('id,module_id,completed_at,deliverable')
    .eq('user_id', owner).not('completed_at','is',null).in('module_id', modules)
}
function unwrap<T>({ data, error }: { data: T; error: unknown }) {
  if (error) throw new Error('No se pudo leer el historial de postulación.')
  return data
}

export async function listApplicationCases(db: Db, owner: string, page = 0) {
  const offset = page * CASES_PER_PAGE
  const rows = unwrap(await history(db, owner, decoders).not('deliverable->>jobTitle','is',null)
    .order('session_completed_at',{ascending:false}).order('id',{ascending:false}).range(offset, offset + CASES_PER_PAGE)) || []
  const cases = rows.slice(0, CASES_PER_PAGE).flatMap(r => toCase(r) ?? [])
  if (!page) {
    // Older installations can have completion rows without a corresponding attempt.
    const old = unwrap(await completions(db, owner, decoders).order('completed_at',{ascending:false}).order('id',{ascending:false})) || []
    for (const row of old) {
      if (rows.some(r => r.module_id === row.module_id)) continue
      if (rows.length > CASES_PER_PAGE && unwrap(await history(db, owner,[row.module_id]).limit(1).maybeSingle())) continue
      const item = toCase(row,true)
      if (item) cases.push(item)
    }
    cases.sort((a,b)=>b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
  }
  return { cases, more: rows.length > CASES_PER_PAGE }
}

export async function findApplicationCase(db: Db, owner: string, id: string) {
  if (!isApplicationCaseId(id)) return null
  const legacy = id.startsWith('legacy:')
  const row = legacy
    ? unwrap(await completions(db,owner,decoders).eq('id',id.split(':')[1]).maybeSingle())
    : unwrap(await history(db,owner,decoders).eq('id',id).maybeSingle())
  const item = row && toCase(row,legacy)
  return item?.id === id ? item : null
}

export async function readCaseAnswers(db: Db, owner: string, id: string) {
  if (id !== 'general' && !isApplicationCaseId(id)) return null
  const attempts = history(db,owner,interviews)
  const result = unwrap(await (id === 'general' ? attempts.is('deliverable->>applicationCaseId',null) : attempts.eq('deliverable->>applicationCaseId',id))
    .order('session_completed_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle())
  if (result) return object(result.deliverable)
  const latest = completions(db,owner,interviews)
  const old = unwrap(await (id === 'general' ? latest.is('deliverable->>applicationCaseId',null) : latest.eq('deliverable->>applicationCaseId',id))
    .order('completed_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle())
  return old ? object(old.deliverable) : null
}
