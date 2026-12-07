import { changeAdaptivePlan, type AdaptiveChange, type PlanReview } from './municipal-adaptive'
import { changeInterventions, type Intervention, type InterventionChange } from './municipal-interventions'
import { validDate, type settings, type situations } from './municipal-plan'
import { assignCases, type TeamContext, type Transfer, type teamLoads } from './municipal-team'
import { monthKey, type Goals, type ImpactMonth } from './municipal-impact'
import { recordRetention, type Checkpoint, type RetentionEntry, type RetentionResult } from './municipal-retention'
import { reviewSignal, type PreventionChange, type PreventionReview } from './municipal-prevention-review'
import type { PortalUpdate } from './municipal-portal'
import { parseSkills } from './municipal-match'
import { buildGuidance } from './municipal-guidance'
import { validPractice, type Agreement } from './municipal-copilot'
import { vacancyState, changeVacancies, summarizeVacancies, type Company, type Vacancy, type VacancyChange } from './municipal-vacancies'
export { vacancyState } from './municipal-vacancies'

export const milestones = {
  missed: 'Sin respuesta',
  contacted: 'Contacto realizado',
  support: 'Requiere apoyo',
  completed: 'Tarea completada',
  applied: 'Postulación realizada',
  interview: 'Entrevista realizada',
  hired: 'Contratación confirmada',
  closed: 'Atención cerrada',
}

export type Outcome = keyof typeof milestones
export const historyLabels = { ...milestones, planned: 'Acción acordada', referred: 'Derivación registrada', ended: 'Proceso de selección finalizado' }
export type Plan = {
  setting: keyof typeof settings
  situation: keyof typeof situations
  role: string
  skills?: string[]
  date: string
}
export type AgreementResult = 'onTime' | 'late' | 'pending'
type FollowUp = { agreementResult?: AgreementResult; day: string; outcome: keyof typeof historyLabels; next: string; vacancy?: string; vacancyId?: string; agreement?: Agreement; hireDate?: string }
export type Person = Plan & {
  code: string
  created: string
  history: FollowUp[]
  profileHistory?: {
    day: string; by?: string; role: string; skills: string[]; previousRole: string; previousSkills: string[]
  }[]
  retention?: RetentionEntry[]
  portalUpdates?: PortalUpdate[]
  planReviews?: PlanReview[]
  interventions?: Intervention[]
  prevention?: PreventionReview[]
  ownerId?: string
  assignments?: { day: string; by: string; from?: string; to?: string }[]
}
export type Workshop = {
  id: string
  title: string
  date: string
  capacity: number
  enrolled: string[]
  present: string[]
  status: 'open' | 'finished' | 'cancelled'
}
export type Office = { goals?: Record<string, Goals>; people: Person[]; workshops: Workshop[]; companies?: Company[]; vacancies?: Vacancy[] }
export type Change =
  | VacancyChange
  | AdaptiveChange
  | InterventionChange
  | PreventionChange
  | { type: 'reviewPortal'; code: string; id: string }
  | { type: 'goals'; month: string; goals: Goals }
  | { type: 'retention'; code: string; checkpoint: Checkpoint; result: RetentionResult }
  | { type: 'assign'; transfers: Transfer[] }
  | { type: 'guidance'; id: string; code: string; next: string; agreement: Agreement }
  | { type: 'profile'; code: string; role: string; skills: string[] }
  | { type: 'person'; code: string; plan: Plan }
  | { type: 'follow'; code: string; outcome: Outcome; next: string; hireDate?: string; agreementResult?: AgreementResult }
  | { type: 'workshop'; title: string; date: string; capacity: number }
  | { type: 'enroll' | 'withdraw' | 'attend' | 'absent'; id: string; code: string }
  | { type: 'finish' | 'cancel'; id: string }

export function chileDay() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago' }).format(new Date())
}

export function displayDay(day: string) {
  return day ? day.split('-').reverse().join('/') : 'Cerrada'
}

export function dueDate(person: Person) {
  return person.history.at(-1)?.next ?? person.date
}

export function endsFollowUp(outcome: Outcome) {
  return outcome === 'hired' || outcome === 'closed'
}

// Apply one intent to a freshly loaded revision. Never accept a replacement roster from the client.
export function applyChange(office: Office, change: Change, today: string, team?: TeamContext): Office | string {
  if (change.type === 'planReview' || change.type === 'planStep') return changeAdaptivePlan(office, change, today, team)
  if (change.type === 'intervene' || change.type === 'interventionResult') return changeInterventions(office, change, today, team)
  if (change.type === 'prevention') return reviewSignal(office, change, today, team)
  if (change.type === 'goals') {
    if (!team?.supervisor || !team.members.some(m => m.id === team.userId)) return 'Solo la jefatura puede establecer metas.'
    if (![monthKey(today), monthKey(today, 1)].includes(change.month)) return 'Elige el mes actual o el siguiente.'
    const { hires, interviews, participants } = change.goals
    if (![hires, interviews, participants].every(n => Number.isInteger(n) && n >= 1 && n <= 100000)) {
      return 'Usa metas enteras entre 1 y 100.000.'
    }
    return { ...office, goals: { ...office.goals, [change.month]: { hires, interviews, participants } } }
  }
  if (change.type === 'retention') return recordRetention(office, change.code, change.checkpoint, change.result, today)
  if (change.type === 'assign') {
    return team ? assignCases(office, change.transfers, team, today) : 'Vuelve a cargar el equipo de tu oficina.'
  }
  const { people, workshops } = office
  if (change.type === 'reviewPortal') {
    const person = people.find(p => p.code === change.code)
    const update = person?.portalUpdates?.find(u => u.id === change.id)
    if (!person || !update || update.reviewed) return 'Este aviso ya fue revisado o no corresponde a la ficha.'
    const portalUpdates = person.portalUpdates!.map(u => u === update ? { ...u, reviewed: today } : u)
    return { ...office, people: people.map(p => p === person ? { ...p, portalUpdates } : p) }
  }
  if (change.type === 'guidance') {
    const { code, id, agreement, next } = change
    const person = people.find(p => p.code === code)
    const vacancy = office.vacancies?.find(v => v.id === id)
    if (!person || !dueDate(person) || !vacancy || vacancyState(vacancy, today) !== 'Abierta' ||
      vacancy.referrals.some(r => r.code === code)) return 'Revisa la ficha y el estado de la vacante.'
    if (person.history.at(-1)?.outcome === 'planned') return 'Registra primero el seguimiento del acuerdo anterior.'
    if (!validDate(next, today) || next > vacancy.deadline) return 'El seguimiento debe quedar dentro del plazo de la oferta.'
    const action = buildGuidance(person, vacancy, workshops, today).actions.find(a => a.skill === agreement.skill)
    if (!action || !validPractice(agreement)) return 'Revisa la competencia, la práctica, la evidencia y la formación.'
    let updated = office
    if (agreement.workshopId) {
      const workshop = workshops.find(w => w.id === agreement.workshopId)
      if (!workshop || workshop.id !== action.workshopId || workshop.date > next) return 'Revisa la fecha y los cupos del taller.'
      const enrolled = applyChange(office, { type: 'enroll', id: workshop.id, code }, today)
      if (typeof enrolled === 'string') return enrolled
      updated = enrolled
    }
    const company = office.companies?.find(c => c.id === vacancy.companyId)
    const event: FollowUp = {
      day: today, outcome: 'planned', next, vacancyId: id, agreement,
      vacancy: [company?.name, vacancy.title].filter(Boolean).join(' · '),
    }
    return { ...updated, people: people.map(p => p === person ? { ...p, history: [...p.history, event] } : p) }
  }
  if (change.type === 'company' || change.type === 'vacancy' || change.type === 'refer' ||
      change.type === 'progress' || change.type === 'closeVacancy') {
    if ('code' in change && !people.some(p => p.code === change.code && dueDate(p))) {
      return 'Selecciona una ficha abierta de esta oficina.'
    }
    return changeVacancies(office, change, today)
  }
  if (change.type === 'person' || change.type === 'profile') {
    const profile = change.type === 'person' ? change.plan : change
    const role = profile.role.trim()
    const skills = parseSkills((profile.skills ?? []).join(','))
    if (role.length > 80 || skills.length > 15 || skills.some(s => s.length > 60)) return 'Revisa el cargo y las competencias.'
    if (change.type === 'profile') {
      const person = people.find(p => p.code === change.code)
      if (!person || !dueDate(person)) return 'Selecciona una ficha abierta de esta oficina.'
      if (team && !team.members.some(m => m.id === team.userId)) return 'Revisa tu acceso a la oficina.'
      const previousSkills = person.skills ?? []
      if (role === person.role && skills.length === previousSkills.length && skills.every(s => previousSkills.includes(s))) {
        return office
      }
      const entry = {
        day: today, ...(team && { by: team.userId }), role, skills: [...skills],
        previousRole: person.role, previousSkills: [...previousSkills],
      }
      const updated = { ...person, role, skills, profileHistory: [...(person.profileHistory ?? []), entry] }
      return { ...office, people: people.map(p => p === person ? updated : p) }
    }
    const code = change.code.trim().toUpperCase()
    if (!/^[A-Z]{2,5}-[0-9]{1,6}$/.test(code)) return 'Usa un código interno como OM-104.'
    if (people.some(p => p.code === code)) return 'Este código ya tiene ficha. Búscalo en Beneficiarios.'
    if (!validDate(change.plan.date, today)) return 'El seguimiento debe ser hoy o más adelante.'
    const { setting, situation, date } = change.plan
    const person = { setting, situation, date, role, skills, code, created: today, history: [] }
    const registered = { ...office, people: [...people, person] }
    return team ? assignCases(registered, [{ code, ownerId: team.userId }], team, today) : registered
  }
  if (change.type === 'follow') {
    const person = people.find(p => p.code === change.code)
    if (!person || !dueDate(person)) return 'La ficha ya está cerrada o no está disponible.'
    const next = endsFollowUp(change.outcome) ? '' : change.next
    if (!endsFollowUp(change.outcome) && !validDate(next, today)) return 'Indica la próxima fecha de seguimiento.'
    if (change.hireDate !== undefined && (change.outcome !== 'hired' ||
      !validDate(change.hireDate, person.created) || change.hireDate > today)) return 'Revisa la fecha de inicio del empleo.'
    const last = person.history.at(-1)
    const result = change.agreementResult
    if (result !== undefined && (last?.outcome !== 'planned' || !last.agreement || last.day > today ||
        !['late', 'pending', 'onTime'].includes(result) || (result !== 'onTime' && today <= last.next))) {
      return 'Comprueba el plazo y el resultado del compromiso vigente.'
    }
    const event = { day: today, outcome: change.outcome, next, ...(change.hireDate ? { hireDate: change.hireDate } : {}),
      ...(result && { agreementResult: result }) }
    const updated = { ...person, history: [...person.history, event] }
    return { ...office, people: people.map(p => p === person ? updated : p) }
  }
  if (change.type === 'workshop') {
    const title = change.title.trim()
    if (!title || title.length > 80 || !validDate(change.date, today)) return 'Revisa el nombre y la fecha del taller.'
    if (!Number.isInteger(change.capacity) || change.capacity < 1 || change.capacity > 500) return 'Indica de 1 a 500 cupos.'
    if (workshops.some(w => w.status !== 'cancelled' && w.date === change.date && w.title.toLowerCase() === title.toLowerCase())) {
      return 'Ya existe un taller con ese nombre en esa fecha.'
    }
    const workshop: Workshop = {
      id: crypto.randomUUID(), title, date: change.date, capacity: change.capacity,
      enrolled: [], present: [], status: 'open',
    }
    return { ...office, workshops: [...workshops, workshop] }
  }
  const original = workshops.find(w => w.id === change.id)
  if (!original || original.status !== 'open') return 'El taller ya no está abierto.'
  const workshop = { ...original }
  if (change.type === 'cancel') {
    if (workshop.present.length) return 'El taller ya tiene asistencia registrada.'
    workshop.status = 'cancelled'
  } else if (change.type === 'finish') {
    if (workshop.date > today) return 'El taller todavía no se ha realizado.'
    workshop.status = 'finished'
  } else if ('code' in change) {
    const code = change.code
    if (!people.some(p => p.code === code)) return 'Selecciona una ficha de esta oficina.'
    if (change.type === 'enroll') {
      if (workshop.enrolled.includes(code)) return 'La persona ya está inscrita.'
      if (workshop.enrolled.length >= workshop.capacity) return 'El taller está completo.'
      workshop.enrolled = [...workshop.enrolled, code]
    } else {
      if (!workshop.enrolled.includes(code)) return 'Primero inscribe a la persona.'
      if (change.type === 'withdraw') {
        if (workshop.present.includes(code)) return 'Quita primero la marca de asistencia.'
        workshop.enrolled = workshop.enrolled.filter(c => c !== code)
      } else {
        if (workshop.date > today) return 'La asistencia se registra desde el día del taller.'
        const present = new Set(workshop.present)
        if (change.type === 'attend') present.add(code)
        else present.delete(code)
        workshop.present = [...present]
      }
    }
  }
  return { ...office, workshops: workshops.map(w => w === original ? workshop : w) }
}

export function summarize(office: Office, today: string) {
  const { people, workshops } = office
  const withOutcome = (outcome: keyof typeof historyLabels) => people.filter(p => p.history.some(e => e.outcome === outcome)).length
  const completed = workshops.filter(w => w.status === 'finished')
  const pending = people.map(dueDate).filter(Boolean)
  return {
    people: people.length,
    open: pending.length,
    overdue: pending.filter(d => d < today).length,
    due: pending.filter(d => d === today).length,
    contacted: people.filter(p => p.history.some(e => !['missed', 'closed', 'ended', 'referred', 'planned'].includes(e.outcome))).length,
    support: people.filter(p => p.history.at(-1)?.outcome === 'support').length,
    planned: withOutcome('planned'),
    tasks: withOutcome('completed'),
    applied: withOutcome('applied'),
    interviews: withOutcome('interview'),
    hired: withOutcome('hired'),
    finished: completed.length,
    enrolled: completed.reduce((n, w) => n + w.enrolled.length, 0),
    attended: completed.reduce((n, w) => n + w.present.length, 0),
    participants: new Set(completed.flatMap(w => w.present)).size,
    scheduled: workshops.filter(w => w.status === 'open').length,
    ...summarizeVacancies(office, today),
  }
}

export type Report = ReturnType<typeof summarize>
export type PanelData = { name: string; today: string; report: Report } & (
  | { role: 'director'; impact: ImpactMonth[]; loads: ReturnType<typeof teamLoads> }
  | { role: 'staff'; team: TeamContext; office: Office; revision: number; officeId: string; userId: string }
)
