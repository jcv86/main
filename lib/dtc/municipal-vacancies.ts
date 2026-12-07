import { normalizeTerm, parseSkills } from './municipal-match'
import type { Office, Person } from './municipal-office'
import { validDate } from './municipal-plan'

export type Company = { id: string; name: string; sector: string }
export type Stage = 'referred' | 'applied' | 'interview' | 'hired' | 'ended'
export type Referral = { code: string; day: string; stage: Stage }
export type Vacancy = {
  id: string
  companyId: string
  title: string
  location: string
  deadline: string
  capacity: number
  skills: string[]
  desirable?: string[]
  duties?: string[]
  status: 'open' | 'closed'
  referrals: Referral[]
}

export type VacancyChange =
  | { type: 'company'; name: string; sector: string }
  | ({ type: 'vacancy' } & Omit<Vacancy, 'id' | 'status' | 'referrals'>)
  | { type: 'closeVacancy'; id: string }
  | { type: 'refer'; id: string; code: string; next: string; agreed: boolean }
  | { type: 'progress'; id: string; code: string; next: string; stage: Exclude<Stage, 'referred'>; hireDate?: string }

export const transitions: Record<Stage, Exclude<Stage, 'referred'>[]> = {
  referred: ['applied', 'interview', 'hired', 'ended'],
  applied: ['interview', 'hired', 'ended'],
  interview: ['hired', 'ended'],
  hired: [],
  ended: [],
}

export function remaining(vacancy: Vacancy) {
  return vacancy.capacity - vacancy.referrals.filter(r => r.stage === 'hired').length
}

export function vacancyState(vacancy: Vacancy, today: string) {
  if (remaining(vacancy) <= 0) return 'Cubierta'
  if (vacancy.status === 'closed') return 'Cerrada'
  if (vacancy.deadline < today) return 'Vencida'
  return 'Abierta'
}

function validLabel(label: string, limit: number) {
  return label.trim().length <= limit && /[\p{L}\p{N}]/u.test(label)
}

export function changeVacancies(office: Office, change: VacancyChange, today: string): Office | string {
  const { companies = [], vacancies = [] } = office
  if (change.type === 'company') {
    const name = change.name.trim()
    const sector = change.sector.trim()
    if (!validLabel(name, 100) || !validLabel(sector, 80)) return 'Revisa el nombre de la empresa y su rubro.'
    if (companies.some(c => normalizeTerm(c.name) === normalizeTerm(name))) return 'Esta empresa ya está registrada en tu oficina.'
    return { ...office, companies: [...companies, { id: crypto.randomUUID(), name, sector }] }
  }
  if (change.type === 'vacancy') {
    const { companyId, deadline, capacity } = change
    if (!companies.some(c => c.id === companyId)) return 'Selecciona una empresa de esta oficina.'
    const title = change.title.trim()
    const location = change.location.trim()
    if (!validLabel(title, 80) || !validLabel(location, 100)) return 'Revisa el cargo y el lugar de trabajo.'
    if (!validDate(deadline, today)) return 'El plazo de postulación debe terminar hoy o más adelante.'
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) return 'Indica entre 1 y 500 puestos.'
    const skills = parseSkills(change.skills.join(','))
    if (!skills.length || skills.length > 15 || skills.some(s => s.length > 60)) return 'Indica de 1 a 15 competencias de hasta 60 caracteres cada una.'
    const desirable = parseSkills((change.desirable ?? []).join(','))
    const duties = (change.duties ?? []).map(line => line.trim()).filter(Boolean)
    if (desirable.length > 15 || desirable.some(s => s.length > 60) ||
      parseSkills([...skills, ...desirable].join(',')).length !== skills.length + desirable.length) {
      return 'Revisa las competencias deseables y evita repetir las obligatorias.'
    }
    if (duties.length > 6 || duties.some(line => !validLabel(line, 180))) return 'Revisa las funciones del cargo.'
    if (vacancies.some(v => v.companyId === companyId && vacancyState(v, today) === 'Abierta'
      && normalizeTerm(v.title) === normalizeTerm(title) && normalizeTerm(v.location) === normalizeTerm(location)
      && v.deadline === deadline)) return 'Ya hay una vacante abierta para este cargo, lugar y plazo.'
    const vacancy: Vacancy = { id: crypto.randomUUID(), companyId, title, location, deadline, capacity, skills, desirable, duties, status: 'open', referrals: [] }
    return { ...office, vacancies: [...vacancies, vacancy] }
  }

  const vacancy = vacancies.find(v => v.id === change.id)
  if (!vacancy) return 'La vacante no está disponible en esta oficina.'
  const replace = (updated: Vacancy) => vacancies.map(v => v === vacancy ? updated : v)
  const open = vacancyState(vacancy, today) === 'Abierta'
  if (change.type === 'closeVacancy') {
    if (!open) return 'La recepción de postulaciones ya terminó.'
    return { ...office, vacancies: replace({ ...vacancy, status: 'closed' }) }
  }

  const person = office.people.find(p => p.code === change.code)
  const company = companies.find(c => c.id === vacancy.companyId)
  if (!person || !company) return 'Revisa la ficha y la empresa de esta oficina.'
  const prior = vacancy.referrals.find(r => r.code === person.code)
  const stage = change.type === 'refer' ? 'referred' : change.stage
  if (change.type === 'refer') {
    if (!open) return 'La vacante ya no recibe derivaciones.'
    if (prior) return 'Esta ficha ya fue derivada a la vacante.'
    if (!change.agreed) return 'Confirma el interés de la persona antes de registrar la derivación.'
  } else {
    // Closing intake still allows recording results for people already referred.
    if (!prior || !transitions[prior.stage].includes(change.stage)) return 'Revisa el último resultado de esta derivación.'
    if (remaining(vacancy) <= 0 && stage !== 'ended') return 'Ya se cubrieron todos los puestos.'
  }
  const hireDate = change.type === 'progress' ? change.hireDate : undefined
  if (hireDate !== undefined && (stage !== 'hired' || !validDate(hireDate, person.created) ||
    hireDate > today || (prior && hireDate < prior.day))) return 'El inicio del empleo debe estar entre la derivación y hoy.'
  const next = stage === 'hired' ? '' : change.next
  if (stage !== 'hired' && !validDate(next, today)) return 'Indica la fecha del próximo seguimiento.'
  const referral: Referral = { code: person.code, day: prior?.day ?? today, stage }
  const referrals = prior ? vacancy.referrals.map(r => r === prior ? referral : r) : [...vacancy.referrals, referral]
  const event: Person['history'][number] = {
    day: today, outcome: stage, next, ...(hireDate ? { hireDate } : {}), vacancyId: vacancy.id, vacancy: company.name + ' · ' + vacancy.title,
  }
  const updated = { ...person, history: [...person.history, event] }
  return { ...office, vacancies: replace({ ...vacancy, referrals }), people: office.people.map(p => p === person ? updated : p) }
}

export function summarizeVacancies({ companies = [], vacancies = [] }: Office, today: string) {
  const active = vacancies.filter(v => vacancyState(v, today) === 'Abierta')
  const referrals = vacancies.flatMap(v => v.referrals)
  return {
    companies: companies.length,
    vacancies: vacancies.length,
    openVacancies: active.length,
    positions: active.reduce((total, v) => total + remaining(v), 0),
    referrals: referrals.length,
    referredPeople: new Set(referrals.map(r => r.code)).size,
    placements: referrals.filter(r => r.stage === 'hired').length,
  }
}
