import type { CaseEvent } from './municipal-casebook'
import { actionLabels, interventionCatalog } from './municipal-interventions'
import { displayDay, historyLabels, type Office, type Person } from './municipal-office'
import { settings, situations, validDate } from './municipal-plan'
import type { TeamContext } from './municipal-team'

const agreementResults = {
  onTime: 'Compromiso cumplido a tiempo', late: 'Compromiso cumplido fuera de plazo', pending: 'Compromiso pendiente al vencer',
}
const outcomes = { achieved: 'Objetivo logrado', notAchieved: 'Objetivo no logrado', unknown: 'Resultado sin confirmar' }
const decisions = { approve: 'Paso aprobado', dismiss: 'Propuesta descartada', cancel: 'Paso cancelado', done: 'Paso realizado' }
const signals = { contact: 'Contacto', commitment: 'Compromiso', opportunity: 'Oportunidad' }
const retention = { retained: 'Continuaba en el empleo', ended: 'Terminó la relación laboral', unreachable: 'Sin respuesta al intentar el contacto' }
const portal = {
  help: 'Solicitud de apoyo', completed: 'La persona informó un avance',
  vacancy: 'Interés en una vacante', workshop: 'Interés en un taller',
}

export function caseEvents(office: Office, person: Person, today: string, team: TeamContext): CaseEvent[] {
  const visible = (day: string) => day <= today && validDate(day, day)
  if (!visible(person.created)) return []
  const events: CaseEvent[] = []
  const names = new Map(team.members.filter(m => m.name.trim() && m.name.trim() !== m.id).map(m => [m.id, m.name.trim()]))
  function add(id: string, day: string, kind: CaseEvent['kind'], source: string, title: string, details: string[], actor?: string) {
    if (!visible(day)) return
    const by = actor && names.get(actor)
    events.push({ id, day, kind, source, title, details, ...(by ? { by } : {}) })
  }

  // The mutable profile is not a snapshot of the person's goals on admission.
  add('intake', person.created, 'profile', 'Ingreso', 'Ficha registrada', [
    settings[person.setting].label, situations[person.situation].label,
  ])
  person.profileHistory?.forEach((row, i) => {
    add('profile-' + i, row.day, 'profile', 'Perfil laboral', 'Perfil actualizado', [
      'Cargo anterior · ' + (row.previousRole || 'Sin definir'),
      'Cargo actualizado · ' + (row.role || 'Sin definir'),
      'Competencias anteriores · ' + (row.previousSkills.join(', ') || 'Sin registrar'),
      'Competencias actualizadas · ' + (row.skills.join(', ') || 'Sin registrar'),
    ], row.by)
  })

  const companies = new Map(office.companies?.map(c => [c.id, c.name]))
  const vacancies = new Map(office.vacancies?.map(v => [v.id, [companies.get(v.companyId), v.title].filter(Boolean).join(' · ')]))
  const workshops = new Map(office.workshops.map(w => [w.id, w]))
  const referrals = new Set<string>()
  person.history.forEach((row, i) => {
    if (!visible(row.day)) return
    const { agreement, outcome, vacancyId } = row
    const vacancy = row.vacancy || (vacancyId && vacancies.get(vacancyId))
    const details = vacancy ? [vacancy] : []
    if (outcome === 'referred' && vacancyId) referrals.add(vacancyId)
    if (agreement) {
      details.push('Competencia · ' + agreement.skill, 'Práctica · ' + agreement.practice,
        'Formación · ' + agreement.training, 'Evidencia · ' + agreement.proof)
      const workshop = agreement.workshopId && workshops.get(agreement.workshopId)
      if (workshop) details.push('Taller acordado · ' + workshop.title)
    }
    if (row.agreementResult) details.push(agreementResults[row.agreementResult])
    if (row.hireDate && row.hireDate <= row.day) details.push('Inicio del empleo el ' + displayDay(row.hireDate))
    if (row.next) details.push('Seguimiento programado para el ' + displayDay(row.next))
    const kind = agreement || row.agreementResult ? 'agreement'
      : outcome === 'support' || outcome === 'missed' ? 'support' : 'career'
    add('history-' + i, row.day, kind, vacancyId && !agreement ? 'Intermediación laboral' : 'Atención municipal',
      historyLabels[outcome], details)
  })

  // Referral.day is the original referral date. The current stage has no independent timestamp.
  for (const vacancy of office.vacancies ?? []) {
    if (referrals.has(vacancy.id)) continue
    const referral = vacancy.referrals.find(r => r.code === person.code)
    if (referral) add('referral-' + vacancy.id, referral.day, 'career', 'Intermediación laboral',
      historyLabels.referred, [vacancies.get(vacancy.id)!])
  }

  person.assignments?.forEach((row, i) => {
    const details = []
    if (row.from) details.push('Responsable anterior · ' + (names.get(row.from) ?? 'Integrante anterior del equipo'))
    if (row.to) details.push('Nuevo responsable · ' + (names.get(row.to) ?? 'Integrante anterior del equipo'))
    add('assignment-' + i, row.day, 'team', 'Equipo municipal',
      row.to ? (row.from ? 'Cambio de responsable' : 'Responsable asignado') : 'Ficha sin responsable', details, row.by)
  })
  person.prevention?.forEach((row, i) => {
    const details = [signals[row.kind]]
    if (row.decision === 'tomorrow' && row.until) details.push('Revisión prevista para el ' + displayDay(row.until))
    add('prevention-' + i, row.day, 'support', 'Prevención',
      row.decision === 'tomorrow' ? 'Revisión aplazada' : 'Señal revisada', details, row.by)
  })

  for (const update of person.portalUpdates ?? []) {
    if (!visible(update.day)) continue
    const kind = update.kind === 'help' ? 'support' : update.kind === 'completed' ? 'agreement'
      : update.kind === 'workshop' ? 'training' : 'career'
    add('portal-' + update.id, update.day, kind, 'Portal de la persona', portal[update.kind], [update.label])
    if (update.reviewed && update.reviewed >= update.day) {
      add('portal-review-' + update.id, update.reviewed, kind, 'Equipo municipal', 'Aviso del portal revisado', [update.label])
    }
  }

  const recorded = new Set(person.interventions?.filter(row => visible(row.day)).map(row => row.id))
  for (const review of person.planReviews ?? []) {
    if (review.decision === 'done' && review.interventionId && recorded.has(review.interventionId)) continue
    const { proposal } = review
    const details = [interventionCatalog[proposal.need].goal, actionLabels[review.action ?? proposal.action]]
    if (proposal.reason) details.push('Motivo de la propuesta · ' + proposal.reason)
    if (review.action && review.action !== proposal.action) details.push('Alternativa propuesta · ' + actionLabels[proposal.action])
    if (review.date) details.push('Fecha programada · ' + displayDay(review.date))
    add('plan-' + review.id, review.day, 'intervention', 'Plan de acción', decisions[review.decision], details, review.by)
  }
  for (const row of person.interventions ?? []) {
    if (!visible(row.day)) continue
    const goal = interventionCatalog[row.need].goal
    const action = actionLabels[row.action]
    const details = [goal, 'Plazo de revisión · ' + displayDay(row.due)]
    if (row.suggested && row.suggested !== row.action) details.push('Alternativa propuesta · ' + actionLabels[row.suggested])
    add('int-' + row.id, row.day, 'intervention', 'Intervención', action, details, row.by)
    const result = row.result
    if (result && result.day >= row.day) {
      add('result-' + row.id, result.day, 'result', 'Resultado de la intervención', outcomes[result.outcome], [action, goal], result.by)
    }
  }
  for (const workshop of workshops.values()) {
    if (workshop.status !== 'finished' || !workshop.enrolled.includes(person.code)) continue
    const attended = workshop.present.includes(person.code)
    add('workshop-' + workshop.id, workshop.date, 'training', 'Taller municipal', workshop.title,
      [attended ? 'Asistencia registrada' : 'Inasistencia registrada'])
  }
  person.retention?.forEach((row, i) => {
    add('retention-' + i, row.day, 'result', 'Permanencia laboral', 'Control de ' + row.checkpoint + ' días', [retention[row.result]])
  })

  // Later entries in each journal come first on the same calendar day, without inventing times.
  return events.reverse().sort((a, b) => b.day.localeCompare(a.day))
}
