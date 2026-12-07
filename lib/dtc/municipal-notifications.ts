import { agendaDays, buildAgenda, type AgendaItem } from './municipal-agenda'
import { displayDay, type Office } from './municipal-office'
import type { PortalData } from './municipal-portal'

export type MunicipalNotification = {
  id: string
  kind: 'task' | 'vacancy' | 'workshop' | 'follow' | 'portal' | 'retention' | 'training'
  priority: 'urgent' | 'soon' | 'info'
  date: string
  title: string
  detail: string
  action: string
  anchor?: string
  item?: AgendaItem
}

type Notice = Omit<MunicipalNotification, 'id'>
const rank = { urgent: 0, soon: 1, info: 2 }

// Opaque local read-state key, never an authorization token. Wording, list order and
// reloads do not affect it. A changed deadline, stage or urgency resurfaces the notice.
function notification(notice: Notice, ...identity: unknown[]): MunicipalNotification {
  const key = JSON.stringify([notice.kind, notice.date, notice.priority, ...identity])
  let a = 0x811c9dc5
  let b = 0x9e3779b9
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193)
    b = Math.imul(b ^ c, 0x5bd1e995)
  }
  const id = 'mn-' + (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36)
  return { ...notice, id }
}

function urgency(today: string) {
  const soon = agendaDays(today)[2]
  return (date: string): Notice['priority'] => date <= today ? 'urgent' : date <= soon ? 'soon' : 'info'
}

function ordered(notices: MunicipalNotification[]) {
  const unique = new Map(notices.map(n => [n.id, n]))
  return [...unique.values()].sort((a, b) => rank[a.priority] - rank[b.priority] || a.date.localeCompare(b.date))
}

export function beneficiaryNotifications(data: PortalData, today: string): MunicipalNotification[] {
  const notices: MunicipalNotification[] = []
  const priority = urgency(today)
  const { task, next, updates } = data
  const interests = new Map(updates.map(u => [u.kind + ':' + u.target, u]))
  if (task && next && !interests.has('completed:' + task.target)) {
    const help = interests.get('help:' + task.target)
    const waiting = help && !help.reviewed
    const title = waiting ? 'Apoyo solicitado' : task.origin === 'agreement' ? 'Tu compromiso' : 'Tu próximo paso'
    notices.push(notification({
      kind: 'task', date: next, priority: priority(next), title: title + ' · ' + task.title,
      detail: waiting ? 'La oficina recibió tu solicitud. Se mantiene el seguimiento del ' + displayDay(next) + '.'
        : (next < today ? 'El seguimiento estaba previsto para el ' : 'Seguimiento el ') + displayDay(next) + '. ' + task.practice,
      anchor: 'mi-compromiso', action: 'Ver mi tarea',
    }, task.target, next < today, waiting ? 'help' : 'open'))
  }

  for (const vacancy of data.vacancies) {
    const { id, title, deadline, company, shared, goal } = vacancy
    const interest = interests.get('vacancy:' + id)
    if (!next || deadline < today || interest?.reviewed) continue
    const reason = goal ? 'Coincide con tu objetivo laboral.' : 'La oferta pide competencias que declaraste, como ' + shared.join(', ') + '.'
    const closing = deadline === today ? 'Cierra hoy' : 'Cierra el ' + displayDay(deadline)
    notices.push(notification({
      kind: 'vacancy', date: deadline, priority: priority(deadline),
      title: (interest ? 'Interés registrado' : closing) + ' · ' + title,
      detail: company + '. ' + (interest ? closing + '. Aún debes confirmar cómo postular con la oficina.' : reason),
      anchor: 'vacante-' + id, action: 'Ver vacante',
    }, id, interest ? 'interest' : 'suggestion'))
  }

  const enrolled = new Set<string>()
  for (const workshop of data.workshops) {
    const { id, title, date, status, reason } = workshop
    if (workshop.enrolled) enrolled.add(id)
    if (date < today || status === 'Finalizado' || status === 'Asistencia registrada') continue
    const interest = interests.get('workshop:' + id)
    if (!workshop.enrolled && (!next || interest?.reviewed)) continue
    const cancelled = status === 'Cancelado'
    const stage = cancelled ? 'Cancelado' : workshop.enrolled ? 'Inscripción confirmada'
      : interest ? 'Interés registrado' : 'Taller con cupos'
    const detail = cancelled ? 'Se canceló el taller del ' + displayDay(date) + '. Consulta por otra fecha con la oficina.'
      : workshop.enrolled ? 'Tienes un cupo para el ' + displayDay(date) + '. Revisa los datos del taller.'
      : interest ? 'La oficina recibió tu interés. La inscripción está pendiente de confirmación.'
      : reason + '. Puedes avisar a la oficina si te interesa participar.'
    notices.push(notification({
      kind: 'workshop', date, priority: cancelled ? 'urgent' : priority(date),
      title: stage + ' · ' + title, detail, action: 'Ver taller', anchor: 'taller-' + id,
    }, id, cancelled ? 'cancelled' : workshop.enrolled ? 'enrolled' : interest ? 'interest' : 'suggestion'))
  }

  for (const update of updates) {
    const date = update.reviewed
    if (!date || date > today || Date.parse(today) - Date.parse(date) >= 7 * 86400000) continue
    if (update.kind === 'workshop' && enrolled.has(update.target)) continue
    notices.push(notification({
      kind: 'portal', date, priority: 'info', title: 'La oficina revisó tu aviso',
      detail: update.label, action: 'Ver mis avisos', anchor: 'mis-avisos',
    }, update.id))
  }
  return ordered(notices)
}

const actions = {
  portal: 'Revisar aviso', retention: 'Revisar control', follow: 'Abrir ficha',
  vacancy: 'Revisar vacante', workshop: 'Gestionar taller', training: 'Revisar con el copiloto',
}

export function staffNotifications(office: Office, today: string): MunicipalNotification[] {
  const notices: MunicipalNotification[] = []
  const priority = urgency(today)
  const history = new Map(office.people.map(p => [p.code, p.history.length]))
  const suggested = new Set<string>()
  for (const item of buildAgenda(office, today)) {
    const { kind, date, title, detail, code, vacancyId, workshopId, checkpoint, updateId, skill } = item
    // The agenda keeps every option. Surface just the first training opportunity per person here.
    if (kind === 'training' && code) {
      if (suggested.has(code)) continue
      suggested.add(code)
    }
    const action = kind === 'follow' && vacancyId ? 'Ver derivación' : actions[kind]
    notices.push(notification({
      kind, date, title, detail, action, item, priority: kind === 'training' ? 'info' : priority(date),
    }, code, vacancyId, workshopId, checkpoint, updateId, skill, date < today, kind === 'follow' && code ? history.get(code) : undefined))
  }
  return ordered(notices)
}
