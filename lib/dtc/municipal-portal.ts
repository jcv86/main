import { workshopLookup } from './municipal-guidance'
import { compareProfile, normalizeTerm, parseSkills } from './municipal-match'
import { dueDate, historyLabels, type Office, type Person } from './municipal-office'
import { situations, validDate } from './municipal-plan'
import { vacancyState } from './municipal-vacancies'

export type PortalProfile = { role: string; roles?: string[]; skills: string[]; excluded: string[]; excludeUnknown?: boolean }
export type PortalIntent = { kind: 'vacancy' | 'workshop' | 'completed' | 'help'; target: string }
export type PortalUpdate = PortalIntent & { id: string; day: string; label: string; reviewed?: string }
export type PortalData = {
  role: string
  skills: string[]
  profile: PortalProfile
  next: string
  task: { target: string; title: string; practice: string; proof: string; training: string; origin?: 'agreement' | 'plan' } | null
  vacancies: {
    id: string; title: string; company: string; location: string; deadline: string
    shared: string[]; pending: string[]; goal: boolean
  }[]
  referrals: { title: string; company: string; stage: string }[]
  workshops: { id: string; title: string; date: string; status: string; enrolled: boolean; reason: string }[]
  updates: PortalUpdate[]
}

function currentTask(person: Person): PortalData['task'] {
  if (!dueDate(person)) return null
  const index = person.history.length - 1
  const agreement = person.history[index]?.agreement
  if (agreement) {
    const { skill, practice, proof, training } = agreement
    return { origin: 'agreement', target: 'agreement-' + index, title: 'Practica ' + skill, practice, proof, training }
  }
  const { title, action, evidence } = situations[person.situation]
  return {
    origin: 'plan', target: 'task-' + person.situation + '-' + person.history.length,
    title, practice: action, proof: evidence, training: '',
  }
}

// Project individual fields even for nested records. The office roster stays on the server.
export function buildPortal(office: Office, code: string, profile: PortalProfile, today: string, pauseSuggestions = false): PortalData | null {
  const person = office.people.find(p => p.code === code)
  if (!person) return null
  const next = dueDate(person)
  const data: PortalData = {
    role: person.role, skills: [...(person.skills ?? [])], next, task: currentTask(person),
    profile: {
      role: profile.role, ...(profile.roles && { roles: [...profile.roles] }),
      skills: [...profile.skills], excluded: [...profile.excluded],
    },
    vacancies: [], referrals: [], workshops: [],
    updates: (person.portalUpdates ?? []).map(({ id, day, kind, target, label, reviewed }) => ({
      id, day, kind, target, label, ...(reviewed ? { reviewed } : {}),
    })),
  }
  const companies = new Map(office.companies?.map(c => [c.id, c]))
  const roles = [...new Set([profile.role, ...(profile.roles ?? [])].filter(Boolean))]
  const skills = parseSkills([...data.skills, ...profile.skills].join('\n'))
  const excluded = profile.excluded.map(normalizeTerm).filter(Boolean)
  const topics = new Map<string, string>()
  function suggest(skill: string, through: string) {
    if (through > (topics.get(skill) ?? '')) topics.set(skill, through)
  }
  const agreement = person.history.at(-1)?.agreement
  if (next && agreement) suggest(agreement.skill, next)
  for (const vacancy of office.vacancies ?? []) {
    const { id, title, location, deadline } = vacancy
    const employer = companies.get(vacancy.companyId)
    const company = employer?.name ?? 'Empresa por confirmar'
    const referral = vacancy.referrals.find(r => r.code === code)
    if (referral) {
      data.referrals.push({ title, company, stage: historyLabels[referral.stage] })
      continue
    }
    if (pauseSuggestions || (profile.excludeUnknown && !employer?.sector.trim())) continue
    if (!next || vacancyState(vacancy, today) !== 'Abierta' || !validDate(deadline, today)) continue
    const fields = [title, employer?.sector ?? ''].map(field => ' ' + normalizeTerm(field) + ' ')
    if (excluded.some(term => fields.some(field => field.includes(' ' + term + ' ')))) continue
    const match = compareProfile({ role: person.role, skills }, vacancy)
    const goal = match.goal || roles.some(role => compareProfile({ role }, { title, skills: [] }).goal)
    if (!goal && !match.shared.length) continue
    data.vacancies.push({ id, title, company, location, deadline, goal, shared: match.shared, pending: match.pending })
    for (const skill of match.pending) suggest(skill, deadline)
  }
  data.vacancies.sort((a, b) => a.deadline.localeCompare(b.deadline))

  for (const workshop of office.workshops) {
    if (!workshop.enrolled.includes(code)) continue
    const { id, title, date } = workshop
    const status = workshop.status === 'cancelled' ? 'Cancelado'
      : workshop.status === 'finished' ? (workshop.present.includes(code) ? 'Asistencia registrada' : 'Finalizado')
      : 'Inscripción confirmada'
    data.workshops.push({ id, title, date, status, enrolled: true, reason: '' })
  }
  if (topics.size) {
    const through = [...topics.values()].reduce((last, date) => date > last ? date : last)
    const lookup = workshopLookup(office.workshops, today, through)
    const suggested = new Set<string>()
    for (const [skill, deadline] of topics) {
      for (const { workshop, enrolled } of lookup(skill)) {
        const { id, title, date } = workshop
        if (date > deadline) break
        if (enrolled.has(code) || suggested.has(id)) continue
        suggested.add(id)
        data.workshops.push({ id, title, date, status: 'Cupos disponibles', enrolled: false, reason: 'Para practicar ' + skill })
      }
    }
  }
  data.workshops.sort((a, b) => a.date.localeCompare(b.date))
  return data
}

// Validate against a fresh server projection and derive the label from it, never from client text.
export function portalUpdate(data: PortalData, intent: PortalIntent, today: string): PortalUpdate | string {
  if (!data.next || !data.task) return 'La atención ya está cerrada.'
  if (!intent || typeof intent.target !== 'string' || !intent.target || intent.target.length > 80) {
    return 'Revisa la acción seleccionada.'
  }
  const { kind, target } = intent
  if (data.updates.some(u => u.kind === kind && u.target === target)) return 'Ya registraste este aviso.'
  let label: string
  if (kind === 'vacancy') {
    const vacancy = data.vacancies.find(v => v.id === target && v.deadline >= today)
    if (!vacancy) return 'Esta vacante ya no está disponible.'
    label = 'Interés en ' + vacancy.title + ' · ' + vacancy.company
  } else if (kind === 'workshop') {
    const workshop = data.workshops.find(w => w.id === target && !w.enrolled && w.date >= today)
    if (!workshop) return 'Este taller ya no está disponible.'
    label = 'Interés en el taller ' + workshop.title
  } else if ((kind === 'completed' || kind === 'help') && target === data.task.target) {
    if (kind === 'help' && data.updates.some(u => u.kind === 'help' && (!u.reviewed || u.day === today))) {
      return 'Ya registraste una solicitud de apoyo.'
    }
    label = (kind === 'help' ? 'Solicita apoyo · ' : 'Informa tarea realizada · ') + data.task.title
  } else {
    return 'La acción ya no corresponde a tu plan actual.'
  }
  return { id: crypto.randomUUID(), day: today, kind, target, label }
}
