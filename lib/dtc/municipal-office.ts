import type { settings, situations } from './municipal-plan'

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
export type Plan = {
  setting: keyof typeof settings
  situation: keyof typeof situations
  role: string
  date: string
}
type FollowUp = { day: string; outcome: Outcome; next: string }
export type Person = Plan & { code: string; created: string; history: FollowUp[] }
export type Workshop = {
  id: string
  title: string
  date: string
  capacity: number
  enrolled: string[]
  present: string[]
  status: 'open' | 'finished' | 'cancelled'
}
export type Office = { people: Person[]; workshops: Workshop[] }
export type Change =
  | { type: 'person'; code: string; plan: Plan }
  | { type: 'follow'; code: string; outcome: Outcome; next: string }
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

function validDate(day: string, today: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= today && Number.isFinite(Date.parse(day))
    && new Date(day).toISOString().slice(0, 10) === day
}

// Apply one intent to a freshly loaded revision. Never accept a replacement roster from the client.
export function applyChange(office: Office, change: Change, today: string): Office | string {
  const { people, workshops } = office
  if (change.type === 'person') {
    const code = change.code.trim().toUpperCase()
    if (!/^[A-Z]{2,5}-[0-9]{1,6}$/.test(code)) return 'Usa un código interno como OM-104.'
    if (people.some(p => p.code === code)) return 'Este código ya tiene ficha. Búscalo en Beneficiarios.'
    if (!validDate(change.plan.date, today)) return 'El seguimiento debe ser hoy o más adelante.'
    const person = { ...change.plan, role: change.plan.role.trim(), code, created: today, history: [] }
    return { ...office, people: [...people, person] }
  }
  if (change.type === 'follow') {
    const person = people.find(p => p.code === change.code)
    if (!person || !dueDate(person)) return 'La ficha ya está cerrada o no está disponible.'
    const next = endsFollowUp(change.outcome) ? '' : change.next
    if (!endsFollowUp(change.outcome) && !validDate(next, today)) return 'Indica la próxima fecha de seguimiento.'
    const event = { day: today, outcome: change.outcome, next }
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
  const withOutcome = (outcome: Outcome) => people.filter(p => p.history.some(e => e.outcome === outcome)).length
  const completed = workshops.filter(w => w.status === 'finished')
  const pending = people.map(dueDate).filter(Boolean)
  return {
    people: people.length,
    open: pending.length,
    overdue: pending.filter(d => d < today).length,
    due: pending.filter(d => d === today).length,
    contacted: people.filter(p => p.history.some(e => e.outcome !== 'missed' && e.outcome !== 'closed')).length,
    support: people.filter(p => p.history.at(-1)?.outcome === 'support').length,
    tasks: withOutcome('completed'),
    applied: withOutcome('applied'),
    interviews: withOutcome('interview'),
    hired: withOutcome('hired'),
    finished: completed.length,
    enrolled: completed.reduce((n, w) => n + w.enrolled.length, 0),
    attended: completed.reduce((n, w) => n + w.present.length, 0),
    participants: new Set(completed.flatMap(w => w.present)).size,
    scheduled: workshops.filter(w => w.status === 'open').length,
  }
}

export type Report = ReturnType<typeof summarize>
export type PanelData = { name: string; today: string; report: Report } & (
  | { role: 'director' }
  | { role: 'staff'; office: Office; revision: number; officeId: string; userId: string }
)
