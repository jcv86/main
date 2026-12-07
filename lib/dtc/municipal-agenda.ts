import { displayDay, dueDate, type Office, type Person } from './municipal-office'
import { retentionStatus, type Checkpoint } from './municipal-retention'
import { situations } from './municipal-plan'
import { trainingOpportunities } from './municipal-training-agenda'
import { remaining, vacancyState } from './municipal-vacancies'

export type AgendaKind = 'portal' | 'retention' | 'follow' | 'vacancy' | 'workshop' | 'training'
export type AgendaItem = {
  kind: AgendaKind
  date: string
  title: string
  detail: string
  code?: string
  updateId?: string
  vacancyId?: string
  checkpoint?: Checkpoint
  skill?: string
  workshopId?: string
}

// The input is a Santiago calendar date. UTC arithmetic keeps the calendar stable across DST.
export function agendaDays(today: string) {
  return Array.from({ length: 7 }, (_, i) => new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10))
}

function nextAction(person: Person) {
  const event = person.history.at(-1)
  if (event?.agreement) return 'Revisar el acuerdo de ' + event.agreement.skill + '. ' + event.agreement.proof
  switch (event?.outcome) {
    case 'missed': return 'Reintentar el contacto y confirmar el canal preferido.'
    case 'support': return 'Identificar qué impidió avanzar y acordar el apoyo necesario.'
    case 'referred': return 'Confirmar si recibió respuesta de ' + (event.vacancy ?? 'la empresa') + '.'
    case 'applied': return 'Consultar el estado de la postulación y preparar el siguiente paso.'
    case 'interview': return 'Revisar cómo fue la entrevista y cuándo se espera una respuesta.'
    case 'completed': return 'Revisar el resultado de la tarea y acordar el siguiente paso.'
    case 'ended': return 'Revisar otras vacantes según el objetivo de la persona.'
    default: return situations[person.situation].review
  }
}

const priority: Record<AgendaKind, number> = { portal: 0, vacancy: 1, follow: 2, retention: 3, workshop: 4, training: 5 }

export function buildAgenda(office: Office, today: string): AgendaItem[] {
  const through = agendaDays(today)[6]
  const items: AgendaItem[] = []
  const companies = new Map(office.companies?.map(c => [c.id, c.name]))
  const vacancies = new Map(office.vacancies?.map(v => [v.id, v]))
  const workshops = new Map(office.workshops.map(w => [w.id, w]))
  for (const person of office.people) {
    for (const update of person.portalUpdates ?? []) {
      if (update.reviewed || update.day > today) continue
      items.push({
        kind: 'portal', date: update.day, code: person.code, updateId: update.id,
        title: person.code + ' · ' + (person.role || 'Cargo por definir'), detail: update.label,
      })
    }
    const date = dueDate(person)
    if (!date) {
      for (const check of retentionStatus(person, today)) {
        if (check.status === 'ended') break
        const due = check.retry || check.date
        if (check.status === 'retained' || due > through) continue
        items.push({
          kind: 'retention', date: due, code: person.code, checkpoint: check.checkpoint,
          title: person.code + ' · Control de ' + check.checkpoint + ' días',
          detail: (check.retry ? 'Reintentar el contacto. ' : '') + 'Verificar si seguía en el mismo empleo el ' + displayDay(check.date) + '.',
        })
      }
      continue
    }
    if (date > through) continue
    const last = person.history.at(-1)
    const vacancy = last?.vacancyId ? vacancies.get(last.vacancyId) : undefined
    const referral = vacancy?.referrals.find(r => r.code === person.code)
    const active = referral && referral.stage !== 'ended' && referral.stage !== 'hired'
    items.push({
      kind: 'follow', date, code: person.code, title: person.code + ' · ' + (person.role || 'Cargo por definir'),
      detail: nextAction(person), ...(active ? { vacancyId: vacancy?.id } : {}),
    })
  }
  for (const vacancy of vacancies.values()) {
    if (vacancy.deadline > through || vacancyState(vacancy, today) !== 'Abierta') continue
    const places = remaining(vacancy)
    items.push({
      kind: 'vacancy', date: vacancy.deadline, vacancyId: vacancy.id, title: vacancy.title,
      detail: (companies.get(vacancy.companyId) ?? vacancy.location) + ' · ' + places +
        (places === 1 ? ' puesto disponible. ' : ' puestos disponibles. ') + 'Revisar perfiles antes del cierre.',
    })
  }
  for (const w of workshops.values()) {
    if (w.status !== 'open' || w.date > through) continue
    const counts = w.enrolled.length + ' de ' + w.capacity + ' cupos ocupados.'
    items.push({
      kind: 'workshop', date: w.date, workshopId: w.id, title: w.title,
      detail: w.date <= today
        ? 'Revisar asistencia y cerrar el taller. ' + w.present.length + ' de ' + w.enrolled.length + ' asistencias registradas.'
        : 'Preparar el taller y revisar inscripciones. ' + counts,
    })
  }
  for (const suggestion of trainingOpportunities(office, today, through)) {
    const workshop = workshops.get(suggestion.workshopId)!
    const vacancy = vacancies.get(suggestion.vacancyId)!
    items.push({
      ...suggestion, kind: 'training', title: suggestion.code + ' · ' + workshop.title,
      detail: 'Confirmar si quiere reforzar «' + suggestion.skill + '» para ' + vacancy.title +
        ' en ' + (companies.get(vacancy.companyId) ?? vacancy.location) + '. Hay cupo. La vacante cierra el ' + displayDay(vacancy.deadline) + '.',
    })
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || priority[a.kind] - priority[b.kind] ||
    a.title.localeCompare(b.title, 'es'))
}
