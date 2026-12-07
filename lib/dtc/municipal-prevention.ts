import type { InterventionNeed } from './municipal-interventions'
import { agendaDays, buildAgenda } from './municipal-agenda'
import { compareProfile } from './municipal-match'
import { displayDay, dueDate, type Office, type Person } from './municipal-office'
import { vacancyState } from './municipal-vacancies'

export type PreventionKind = 'contact' | 'commitment' | 'opportunity'
export type PreventionSignal = {
  id: string
  code: string
  need: InterventionNeed
  kind: PreventionKind
  priority: 'today' | 'soon' | 'watch'
  due: string
  title: string
  facts: string[]
  action: string
  destination: 'person' | 'portal' | 'vacancy' | 'workshop'
  vacancyId?: string
  workshopId?: string
}

type Candidate = Omit<PreventionSignal, 'id' | 'priority' | 'need'>
const priorityOrder = { today: 0, soon: 1, watch: 2 }

// Acknowledgments belong to the evidence and urgency, not to the render date or UI wording.
function signalId(s: Candidate, priority: PreventionSignal['priority'], evidence: unknown[]) {
  const key = JSON.stringify([s.code, s.kind, s.due, s.vacancyId, s.workshopId, priority, evidence])
  let a = 0x811c9dc5
  let b = 0x9e3779b9
  for (let i = 0; i < key.length; i++) {
    a = Math.imul(a ^ key.charCodeAt(i), 0x01000193)
    b = Math.imul(b ^ key.charCodeAt(i), 0x5bd1e995)
  }
  return 'mp-' + (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36)
}

function compare(a: PreventionSignal, b: PreventionSignal) {
  return priorityOrder[a.priority] - priorityOrder[b.priority] || a.due.localeCompare(b.due) ||
    a.code.localeCompare(b.code) || a.kind.localeCompare(b.kind)
}

function missedDays(person: Person, since: string) {
  const days = new Set<string>()
  for (const event of person.history) {
    if (event.day < since) continue
    if (event.outcome === 'missed') days.add(event.day)
    else if (!['planned', 'referred', 'ended'].includes(event.outcome)) days.clear()
  }
  // A response through the portal also interrupts the sequence of unanswered attempts.
  const reply = (person.portalUpdates ?? []).reduce((latest, u) => u.day > latest ? u.day : latest, '')
  return [...days].filter(day => day > reply)
}

export function preventionSignals(office: Office, today: string): PreventionSignal[] {
  const soon = agendaDays(today)[3]
  const since = new Date(Date.parse(today) - 13 * 86400000).toISOString().slice(0, 10)
  const chosen = new Map<string, PreventionSignal>()
  function offer(candidate: Candidate, evidence: unknown[], immediate = false) {
    const priority = immediate || candidate.due <= today ? 'today' : candidate.due <= soon ? 'soon' : 'watch'
    const key = candidate.code + ':' + candidate.kind
    const need = candidate.workshopId ? 'training' : candidate.vacancyId ? 'vacancy'
      : candidate.destination === 'portal' || candidate.kind === 'opportunity' ? 'support' : candidate.kind
    const signal: PreventionSignal = { ...candidate, need, priority, id: signalId(candidate, priority, evidence) }
    const prior = chosen.get(key)
    if (!prior || compare(signal, prior) < 0) chosen.set(key, signal)
  }

  const workshops = new Map(office.workshops.map(w => [w.id, w]))
  const vacancies = new Map((office.vacancies ?? []).map(v => [
    v.id, { ...v, referrals: v.referrals.filter(r => r.day <= today) },
  ]))
  const active = new Map<string, Person>()
  for (const original of office.people) {
    if (original.created > today) continue
    const { code } = original
    const history = original.history.filter(e => e.day <= today).sort((a, b) => a.day.localeCompare(b.day))
    const last = history.at(-1)
    const portalUpdates = (original.portalUpdates ?? []).filter(u => u.day <= today)
      .map(u => u.reviewed && u.reviewed > today ? { ...u, reviewed: undefined } : u)
    const person = { ...original, history, portalUpdates }
    const due = dueDate(person)
    if (!due || last?.outcome === 'closed' || last?.outcome === 'hired') continue
    active.set(code, person)

    const attempts = missedDays(person, since)
    if (attempts.length >= 2) {
      offer({
        code, kind: 'contact', due, destination: 'person', title: 'Probar otro canal de contacto',
        facts: ['Intentos consecutivos sin respuesta en ' + attempts.length + ' días distintos durante los últimos 14 días.',
          'Últimos intentos el ' + attempts.slice(-2).map(displayDay).join(' y el ') + '.'],
        action: 'Revisa el canal acordado y prueba otro horario. Registra el resultado del nuevo intento.',
      }, attempts)
    }

    if (last?.outcome !== 'planned' || !last.agreement) continue
    // The portal target uses the original array index, even if records arrived out of order.
    const target = 'agreement-' + original.history.lastIndexOf(last)
    const updates = portalUpdates.filter(u => u.target === target && u.day >= last.day)
    if (updates.some(u => u.kind === 'completed')) continue
    const help = updates.find(u => u.kind === 'help' && !u.reviewed)
    const workshop = workshops.get(last.agreement.workshopId ?? '')
    const cancelled = workshop?.status === 'cancelled'
    const absent = workshop?.status === 'finished' && workshop.date <= today && workshop.date >= last.day &&
      workshop.enrolled.includes(code) && !workshop.present.includes(code)
    if (!help && !cancelled && !absent && due > soon) continue
    const facts = ['Seguimiento acordado para el ' + displayDay(due) + '.']
    if (help) facts.push('Se pidió apoyo el ' + displayDay(help.day) + ' y falta revisar la solicitud.')
    if (cancelled) facts.push('Se canceló el taller previsto para el ' + displayDay(workshop.date) + '.')
    if (absent) facts.push('El taller del ' + displayDay(workshop.date) + ' se cerró con inasistencia registrada.')
    if (!help && !cancelled && !absent) facts.push('Aún no se registra la entrega de la tarea acordada.')
    offer({
      code, kind: 'commitment', due, facts,
      title: help ? 'Responder una solicitud de apoyo' : cancelled || absent ? 'Buscar otra opción de taller' : 'Revisar el compromiso',
      destination: help ? 'portal' : cancelled || absent ? 'workshop' : 'person',
      ...(workshop && (cancelled || absent) ? { workshopId: workshop.id } : {}),
      action: help ? 'Revisa el aviso y acuerda qué apoyo dar antes del seguimiento.'
        : cancelled || absent ? 'Consulta si otra fecha o una práctica alternativa serviría para cumplir el acuerdo.'
        : 'Pregunta por el avance, revisa la evidencia disponible y acuerda el siguiente paso.',
    }, [target, last.day, help?.id, cancelled, absent, workshop?.date], Boolean(help || cancelled || absent))
  }

  // Use the same seven-day agenda and eligibility checks as the office. Never copy
  // its free-text details, role, notes or portal labels into the signal.
  const agenda = buildAgenda({ ...office, people: [...active.values()], vacancies: [...vacancies.values()] }, today)
  for (const item of agenda) {
    if (!item.code) continue
    const { code, date: due, vacancyId, workshopId } = item
    const person = active.get(code)!
    const last = person.history.at(-1)
    const base = { code, kind: 'opportunity' as const, due }
    if (item.kind === 'portal') {
      const update = person.portalUpdates?.find(u => u.id === item.updateId)
      if (!update || update.kind === 'completed') continue
      if (update.kind === 'help') {
        if (last?.outcome === 'planned' || update.target !== 'task-' + person.situation + '-' + person.history.length ||
          person.portalUpdates?.some(u => u.target === update.target && u.kind === 'completed')) continue
        offer({ ...base, title: 'Atender una solicitud de apoyo', destination: 'portal',
          facts: ['Hay una solicitud de apoyo sin revisar desde el ' + displayDay(due) + '.'],
          action: 'Revisa el aviso y acuerda una forma concreta de apoyo.' }, [update.id])
      } else {
        const vacancy = update.kind === 'vacancy' ? vacancies.get(update.target) : undefined
        const workshop = update.kind === 'workshop' ? workshops.get(update.target) : undefined
        if (vacancy && (vacancyState(vacancy, today) !== 'Abierta' || vacancy.referrals.some(r => r.code === code))) continue
        if (workshop && (workshop.status !== 'open' || workshop.date < today ||
          workshop.enrolled.includes(code) || workshop.enrolled.length >= workshop.capacity)) continue
        if (!vacancy && !workshop) continue
        offer({ ...base, title: 'Revisar el interés registrado', destination: 'portal',
          ...(vacancy ? { vacancyId: vacancy.id } : { workshopId: workshop!.id }),
          facts: ['Interés informado el ' + displayDay(due) + ' y aún sin revisar.',
            vacancy ? 'La vacante cierra el ' + displayDay(vacancy.deadline) + '.' : 'El taller será el ' + displayDay(workshop!.date) + '.'],
          action: vacancy ? 'Confirma el interés y revisa los requisitos antes de derivar.' : 'Confirma la disponibilidad antes de inscribir.' },
        [update.id, vacancy?.deadline, workshop?.date])
      }
    } else if (item.kind === 'follow' && vacancyId) {
      offer({ ...base, vacancyId, title: 'Retomar una derivación activa', destination: 'vacancy',
        facts: ['La derivación sigue abierta.', 'Seguimiento programado para el ' + displayDay(due) + '.'],
        action: 'Consulta el estado del proceso y acuerda el siguiente contacto.' }, [last?.day, last?.outcome])
    } else if (item.kind === 'follow' && last?.outcome === 'support') {
      offer({ ...base, title: 'Preparar el apoyo acordado', destination: 'person',
        facts: ['Se registró una necesidad de apoyo el ' + displayDay(last.day) + '.', 'Seguimiento el ' + displayDay(due) + '.'],
        action: 'Revisa qué apoyo se puede ofrecer y acuerda cómo verificar el avance.' }, [last.day])
    } else if (item.kind === 'training' && workshopId && vacancyId) {
      offer({ ...base, vacancyId, workshopId, title: 'Revisar capacitación antes del cierre', destination: 'workshop',
        facts: ['Hay cupo el ' + displayDay(due) + ' para practicar una competencia pendiente de confirmar.',
          'La vacante cierra el ' + displayDay(vacancies.get(vacancyId)!.deadline) + '.'],
        action: 'Confirma si necesita practicar esa competencia y si desea asistir al taller.' },
      [item.skill, vacancies.get(vacancyId)!.deadline])
    }
  }

  // When deadlines tie, preserve the more specific action already found above.
  for (const item of agenda) {
    if (item.kind !== 'vacancy' || !item.vacancyId) continue
    const vacancy = vacancies.get(item.vacancyId)!
    const referred = new Set(vacancy.referrals.map(r => r.code))
    for (const person of active.values()) {
      const code = person.code
      const prior = chosen.get(code + ':opportunity')
      if (referred.has(code) || (prior && prior.due <= item.date)) continue
      const last = person.history.at(-1)
      if (last?.outcome === 'planned' && last.vacancyId === vacancy.id) continue
      const { goal, shared } = compareProfile(person, vacancy)
      if (!goal && !shared.length) continue
      offer({ code, kind: 'opportunity', due: item.date, vacancyId: vacancy.id, destination: 'vacancy',
        title: 'Revisar una vacante próxima a cerrar',
        facts: ['La vacante recibe postulaciones hasta el ' + displayDay(item.date) + '.',
          goal ? 'El cargo coincide con el objetivo registrado.' : 'Hay competencias declaradas que coinciden con la oferta.'],
        action: 'Confirma el interés y revisa los requisitos con la persona antes de derivar.' }, [goal, shared])
    }
  }
  return [...chosen.values()].sort(compare)
}
