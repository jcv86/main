import { adaptivePlans } from './municipal-adaptive'
import { caseEvents } from './municipal-case-events'
import { actionLabels, interventionCatalog, type InterventionAction, type InterventionNeed } from './municipal-interventions'
import { historyLabels, type Office } from './municipal-office'
import { situations } from './municipal-plan'
import { retentionStatus } from './municipal-retention'
import type { TeamContext } from './municipal-team'

export type CaseEvent = {
  id: string; day: string
  kind: 'profile' | 'career' | 'agreement' | 'support' | 'intervention' | 'result' | 'team' | 'training'
  title: string; details: string[]; source: string; by?: string
}
export type CaseTarget = 'people' | 'plans' | 'interventions'
export type BriefItem = {
  kind?: 'help' | 'portal' | 'waiting' | 'retention' | 'approved' | 'review' | 'dismissed' | 'agreement' | 'delivery' | 'follow' | 'milestone' | 'result'
  action?: InterventionAction
  need?: InterventionNeed
  label: string; text: string; eventId?: string; target?: CaseTarget; date?: string; priority?: boolean
}
export type Casebook = {
  code: string; owner: string; role: string; skills: string[]; goal: string; state: string
  created: string; events: CaseEvent[]; summary: BriefItem[]; pending?: BriefItem[]
}

// Staff-only read model. Each summary is rebuilt from the current revision, never persisted as an assessment.
export function buildCasebook(office: Office, code: string, today: string, team: TeamContext): Casebook | null {
  if (!team.members.some(member => member.id === team.userId)) return null
  const person = office.people.find(p => p.code === code && p.created <= today)
  if (!person) return null
  const events = caseEvents(office, person, today, team)
  const sources = new Set(events.map(e => e.id))
  const summary: BriefItem[] = []
  const add = (item: BriefItem) => {
    if (item.eventId && !sources.has(item.eventId)) delete item.eventId
    summary.push(item)
  }
  const history = person.history.filter(h => h.day <= today).sort((a, b) => a.day.localeCompare(b.day))
  const last = history.at(-1)
  const index = last ? person.history.lastIndexOf(last) : -1
  const origin = last ? 'history-' + index : 'intake'
  const hired = last?.outcome === 'hired'
  const next = last?.next ?? person.date
  const closed = !next || hired || last?.outcome === 'closed'
  const updates = (person.portalUpdates ?? []).filter(u => u.day <= today)
  const pending = updates.filter(u => !u.reviewed || u.reviewed > today)
  const target = last?.agreement ? 'agreement-' + index : 'task-' + person.situation + '-' + history.length
  const delivery = updates.find(u => u.kind === 'completed' && u.target === target)
  const help = !closed && !delivery && pending.find(u => u.kind === 'help' && u.target === target)
  if (help) {
    add({ kind: 'help', label: 'Solicitud de apoyo', text: 'La persona pidió ayuda con la tarea vigente. Revisa el aviso y acuerden cómo resolver la dificultad.',
      eventId: 'portal-' + help.id, target: 'people', priority: true })
  } else if (pending.length) {
    const update = pending.at(-1)!
    const text = update.kind === 'completed' ? 'La persona informó que completó la tarea. Falta revisar la evidencia.'
      : update.kind === 'help' ? 'Hay una solicitud de ayuda sin revisar. Confirma si todavía necesita apoyo.'
      : 'La persona manifestó interés en ' + (update.kind === 'vacancy' ? 'una vacante.' : 'un taller.')
    add({ kind: 'portal', label: 'Portal · ' + pending.length + (pending.length === 1 ? ' aviso pendiente' : ' avisos pendientes'),
      text, eventId: 'portal-' + update.id, target: 'people' })
  }

  const actions = (person.interventions ?? []).filter(row => row.day <= today)
  const waiting = actions.filter(row => !row.result || row.result.day > today || row.result.outcome === 'unknown')
    .sort((a, b) => a.due.localeCompare(b.due))
  if (waiting.length) {
    const row = waiting[0]
    const unknown = row.result?.outcome === 'unknown' && row.result.day <= today
    add({ kind: 'waiting', action: row.action, need: row.need, label: unknown ? 'Resultado sin confirmar' : row.due < today ? 'Verificación vencida' : 'Intervención en seguimiento',
      text: '«' + actionLabels[row.action] + '». Verifica la meta «' + interventionCatalog[row.need].goal + '».' +
        (waiting.length > 1 ? ' Hay ' + (waiting.length - 1) + ' más por revisar.' : ''),
      date: row.due, priority: row.due < today, target: 'interventions', eventId: (unknown ? 'result-' : 'int-') + row.id })
  }
  const retention = hired ? retentionStatus({ ...person, history }, today) : []
  const ended = retention.some(row => row.status === 'ended')
  if (hired) {
    const check = !ended && retention.find(row => row.status !== 'retained')
    const latest = events.find(e => e.id.startsWith('retention-'))
    if (check) {
      const date = check.retry || check.date
      add({ kind: 'retention', label: 'Permanencia · ' + check.checkpoint + ' días', date, priority: date <= today,
        text: check.retry ? 'No hubo respuesta. Reintenta el contacto para confirmar la continuidad laboral.'
          : 'Verifica si la persona continúa en el mismo empleo al cumplir este plazo.',
        target: 'people', eventId: latest?.id ?? origin })
    } else if (latest) {
      add({ kind: 'retention', label: 'Permanencia', text: ended ? 'Se confirmó el término de la relación laboral.' : 'Continuidad confirmada a 30, 60 y 90 días.',
        eventId: latest.id })
    }
  }

  if (!closed) {
    const plan = adaptivePlans(office, today, code)[0]
    if (plan?.status === 'approved' && plan.active?.action) {
      add({ kind: 'approved', action: plan.active.action, need: plan.active.proposal.need, label: 'Acción aprobada', text: actionLabels[plan.active.action] + '. Falta confirmar su realización.',
        date: plan.active.date, priority: !!plan.active.date && plan.active.date <= today,
        eventId: 'plan-' + plan.active.id, target: 'plans' })
    } else if (plan?.status === 'review' && plan.proposal) {
      const proposal = plan.proposal
      const reference = plan.active ? 'plan-' + plan.active.id : help ? 'portal-' + help.id
        : proposal.source === 'result' ? events.find(e => e.id.startsWith('result-'))?.id
        : delivery ? 'portal-' + delivery.id : proposal.source === 'signal' ? undefined : origin
      add({ kind: 'review', action: proposal.action, need: proposal.need, label: plan.active ? 'Ajuste por aprobar' : 'Propuesta para revisar',
        text: actionLabels[proposal.action] + '. ' + (plan.active ? 'Hay nuevos antecedentes desde la aprobación anterior.' : proposal.reason),
        date: proposal.date, target: 'plans', eventId: reference })
    } else if (plan?.status === 'dismissed') {
      const review = person.planReviews?.filter(r => r.day <= today).at(-1)
      add({ kind: 'dismissed', label: 'Propuesta descartada', text: 'El orientador puede reconsiderar la propuesta con la persona.',
        target: 'plans', eventId: review && 'plan-' + review.id })
    }
  }
  if (!closed && last?.agreement) {
    add({ kind: delivery ? 'delivery' : 'agreement', label: delivery ? 'Entrega informada' : 'Compromiso vigente',
      text: last.agreement.skill + ' · ' + last.agreement.proof, date: next, priority: !delivery && next <= today,
      eventId: origin, target: 'people' })
  } else {
    const description = last ? historyLabels[last.outcome] + (last.vacancy ? ' · ' + last.vacancy : '') : 'Primera atención pendiente'
    add({ kind: closed ? 'milestone' : 'follow', label: closed ? 'Último hito laboral' : next < today ? 'Seguimiento vencido' : 'Próximo seguimiento',
      text: description + (closed ? '.' : '. ' + (last?.outcome === 'missed' ? 'Confirma la vía de contacto.' :
        last?.outcome === 'support' ? 'Revisa el apoyo solicitado.' : 'Revisa el avance con la persona.')),
      eventId: origin, target: 'people', ...(closed ? {} : { date: next, priority: next <= today }) })
  }

  const milestone = history.slice().reverse().find(h => ['applied', 'interview', 'referred', 'ended'].includes(h.outcome))
  if (!closed && milestone && milestone !== last) {
    add({ kind: 'milestone', label: 'Último hito laboral', text: historyLabels[milestone.outcome] + (milestone.vacancy ? ' · ' + milestone.vacancy : ''),
      eventId: 'history-' + person.history.lastIndexOf(milestone) })
  }
  const resolved = actions.flatMap(row => row.result && row.result.day <= today && row.result.outcome !== 'unknown'
    ? [{ row, result: row.result }] : []).sort((a, b) => a.result.day.localeCompare(b.result.day)).at(-1)
  if (resolved) {
    add({ kind: 'result', label: 'Última intervención evaluada', text: actionLabels[resolved.row.action] + ' · ' +
      (resolved.result.outcome === 'achieved' ? 'Meta lograda dentro del plazo.' : 'Meta no lograda dentro del plazo.'),
      eventId: 'result-' + resolved.row.id })
  }
  // The executive view groups notices and outcome checks. Keep every individual source available for queries.
  const tasks: BriefItem[] = summary.filter(item => item.target && item.kind !== 'dismissed' &&
    item.kind !== 'milestone' && item.kind !== 'waiting' && item.kind !== 'portal' && item.kind !== 'help')
  for (const update of pending) {
    const urgent = help && update.id === help.id
    tasks.push({ kind: urgent ? 'help' : 'portal', label: urgent ? 'Solicitud de apoyo' : 'Aviso sin revisar',
      text: update.label, target: 'people', eventId: 'portal-' + update.id, priority: !!urgent })
  }
  for (const row of waiting) {
    const unknown = row.result?.outcome === 'unknown' && row.result.day <= today
    tasks.push({ kind: 'waiting', action: row.action, need: row.need, date: row.due, priority: row.due < today,
      label: unknown ? 'Resultado sin confirmar' : row.due < today ? 'Verificación vencida' : 'En seguimiento',
      text: actionLabels[row.action] + '. Verifica la meta «' + interventionCatalog[row.need].goal + '».',
      target: 'interventions', eventId: (unknown ? 'result-' : 'int-') + row.id })
  }
  const firstFuture = person.profileHistory?.find(row => row.day > today)
  const transfer = person.assignments?.find(row => row.day > today)
  const owner = team.members.find(m => m.name.trim() && m.name.trim() !== m.id && m.id === (transfer ? transfer.from : person.ownerId))
  return {
    code, owner: owner?.name ?? 'Sin responsable', created: person.created,
    role: firstFuture?.previousRole ?? person.role, skills: [...(firstFuture?.previousSkills ?? person.skills ?? [])],
    goal: situations[person.situation].label, state: ended ? 'Empleo finalizado' : hired ? 'Contratación registrada'
      : closed ? 'Atención cerrada' : 'En orientación',
    pending: tasks.sort((a, b) => Number(!!b.priority) - Number(!!a.priority) || (a.date ?? '').localeCompare(b.date ?? '')),
    events, summary: summary.sort((a, b) => Number(!!b.priority) - Number(!!a.priority)),
  }
}
