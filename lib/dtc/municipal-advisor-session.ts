import type { AdvisorLine } from './municipal-advisor'
import type { BriefItem, Casebook } from './municipal-casebook'
import { actionDetails, actionLabels, interventionCatalog } from './municipal-interventions'
import { displayDay, historyLabels } from './municipal-office'
import { situations } from './municipal-plan'

function schedule(date: string | undefined, today: string) {
  if (!date) return 'Acuerden una fecha de revisión.'
  if (date < today) return 'El plazo del ' + displayDay(date) + ' ya pasó. Revisen qué ocurrió y acuerden otra fecha si hace falta.'
  return date === today ? 'La revisión corresponde a hoy.' : 'Fecha de referencia · ' + displayDay(date) + '.'
}

// Present facts and questions separately. No action or commitment is recorded by either guide.
function session(book: Casebook, today: string, interview: boolean): AdvisorLine[] {
  const lines: AdvisorLine[] = []
  const events = book.events.filter(event => event.day <= today)
  const source = (item?: BriefItem) => events.find(event => event.id === item?.eventId)
  const find = (kind: BriefItem['kind']) => book.summary.find(item => item.kind === kind)
  function add(label: string, text: string, item?: BriefItem) {
    lines.push({ label, text, eventId: source(item)?.id, target: item?.target })
  }
  const open = book.state === 'En orientación'
  const help = find('help')
  const portal = find('portal')
  const waiting = find('waiting')
  const agreement = find('delivery') ?? find('agreement')
  const follow = find('follow')
  const step = find('approved') ?? find('review') ?? find('dismissed')
  const retention = find('retention')
  const profile = events.find(event => event.kind === 'profile')
  const skill = book.skills[0]
  const owner = book.owner && book.owner !== 'Sin responsable' ? book.owner : 'Equipo municipal por asignar'
  const goal = Object.values(situations).find(s => s.label === book.goal)
  const role = book.role ? '«' + book.role + '»' : 'el cargo que te interesa'

  if (open) {
    lines.push({
      label: interview ? 'Abrir la conversación' : 'Objetivo de la atención',
      text: interview ? (book.role ? '¿Sigue siendo ' + role + ' tu objetivo? ¿Qué cambió desde que lo elegiste?' :
        '¿Qué cargo te gustaría explorar y qué te ayudaría a decidir?')
        : 'Confirmen el objetivo ' + (book.role ? 'para ' + role : 'laboral') + ' y el avance que quieren comprobar. ' +
          'Responsable de la ficha · ' + owner + '.',
      eventId: profile?.id, target: 'people',
    })
  } else if (retention?.date) {
    add(retention.label, interview
      ? '¿Seguías en el mismo empleo al cumplirse ese plazo? ¿Qué apoyo te serviría ahora? ' + schedule(retention.date, today)
      : owner + ' · ' + retention.text + ' ' + schedule(retention.date, today) + ' Registra la continuidad, el término o la falta de respuesta según lo que se confirme.', retention)
  } else {
    const closed = retention ?? find('milestone') ?? follow
    add(book.state, (closed?.text ?? 'La atención ya se cerró.') +
      ' La ficha no indica una nueva fecha de orientación. Revisa los pendientes antes de proponer otro contacto.', closed)
  }

  if (help) {
    add('Apoyo solicitado', interview
      ? 'Cuando pediste ayuda, ¿en qué paso te quedaste? ¿Qué te gustaría resolver juntos hoy?'
      : 'Revisa la solicitud con la persona. Identifiquen el obstáculo y acuerden una ayuda concreta antes de avanzar.', help)
  } else if (portal && !(agreement?.kind === 'delivery' && source(portal)?.kind === 'agreement')) {
    const notice = source(portal)?.details[0]
    add('Aviso por revisar', interview
      ? (notice ? 'Sobre el aviso «' + notice + '», ¿qué cambió desde entonces y qué falta por resolver?' : '¿Qué necesitas que revisemos del aviso que enviaste?')
      : portal.text + ' Comprueba con la persona si sigue vigente antes de cerrar el aviso.', portal)
  }

  if (waiting) {
    const goalText = waiting.need && interventionCatalog[waiting.need].goal
    const action = waiting.action && actionLabels[waiting.action]
    const due = waiting.date && displayDay(waiting.date)
    add('Resultado pendiente', interview
      ? (action ? 'Tras la acción «' + action + '», ' : '') + '¿qué cambió' + (waiting.date && waiting.date < today ? ' hasta el ' + due : '') +
        '? ¿Qué ejemplo permite comprobarlo?' + (goalText ? ' Meta · ' + goalText + '.' : '')
      : waiting.text + (due ? ' Plazo de la intervención · ' + due + '.' : '') +
        ' Si falta evidencia, conserva el resultado sin confirmar.', waiting)
  }
  if (!open) return lines

  if (agreement) {
    const reported = agreement.kind === 'delivery'
    add(reported ? 'Entrega informada' : 'Compromiso vigente', interview
      ? 'La evidencia acordada fue «' + agreement.text + '». ' + (reported
        ? '¿Puedes mostrarme lo que entregaste y explicar cómo lo hiciste?' : '¿Qué alcanzaste a preparar y qué parte falta?') + ' ' + schedule(agreement.date, today)
      : (reported ? 'Revisen la entrega antes de confirmar el logro. ' : 'Preparen juntos la evidencia acordada. ') +
        agreement.text.trim().replace(/[.]?$/, '.') + ' ' + schedule(agreement.date, today), agreement)
  }
  if (!agreement && skill && !waiting && !help) {
    lines.push({ label: 'Competencia declarada', text: interview
      ? 'Mencionaste «' + skill + '». ¿En qué tarea la usaste y qué resultado podrías mostrar?'
      : 'Pide a la persona un ejemplo de «' + skill + '» y acuerden una forma de comprobarlo antes de presentarlo como evidencia.',
      eventId: profile?.id.startsWith('profile-') ? profile.id : undefined, target: 'people' })
  }
  const result = find('result')
  if (interview && result && !waiting) {
    add('Aprendizaje anterior', result.text + ' ¿Qué parte te sirvió y qué harías de otra manera?', result)
  }
  if (step?.kind === 'dismissed') {
    add('Propuesta descartada', interview ? '¿Qué alternativa te acomodaría más y por qué?' :
      'Deja la propuesta descartada fuera del plan. Consulten qué otra alternativa sería viable.', step)
  } else if (step) {
    const approved = step.kind === 'approved'
    const action = step.action && actionLabels[step.action]
    const details = step.action ? actionDetails[step.action] : step.text
    const review = step.eventId?.startsWith('plan-') ? 'Revisa el ajuste antes de sustituir la acción anterior.' : 'Revisa la propuesta con la persona antes de aprobarla.'
    add(step.label, interview
      ? (action ? 'Sobre «' + action + '», ' : '') + (approved ? '¿qué necesitas para llevarlo a cabo?' :
        '¿te serviría esta opción o prefieres otro apoyo? Falta la revisión del orientador.')
      : (action ? '«' + action + '». ' : '') + (approved ? 'Coordina la acción aprobada y verifica su realización.' : review) + ' ' + details + (step.date ? ' Fecha ' + (approved ? 'prevista' : 'sugerida') + ' · ' + displayDay(step.date) + '.' : ''), step)
    if (!interview && step.need) {
      add('Cómo verificar', 'Si se realiza la intervención, comprueba en los siete días siguientes la meta «' +
        interventionCatalog[step.need].goal + '». Acuerden qué evidencia mostrar y quién la revisará.', step)
    }
  }
  if (follow) {
    const last = source(follow)
    const prompt = last?.title === historyLabels.interview ? '¿Qué respuesta recibiste después de la entrevista y qué plazo te dieron?' :
      last?.title === historyLabels.missed ? '¿Qué horario y vía de contacto te acomodan mejor?' :
      last?.title === historyLabels.applied || last?.title === historyLabels.referred ? '¿Qué respuesta recibiste de la empresa y qué etapa sigue?' :
      goal?.review ?? '¿Qué avance podrías mostrar en el próximo contacto?'
    add('Seguimiento', (interview ? prompt : follow.text) + ' ' + schedule(follow.date, today), follow)
  }
  if (interview) add('Cerrar con un acuerdo', '¿Qué paso eliges, qué harás tú y qué apoyo esperas del equipo? ¿Cuándo lo revisamos?', agreement ?? follow ?? step)
  return lines
}

export function prepareInterview(book: Casebook, today: string) {
  return session(book, today, true)
}

export function proposeCare(book: Casebook, today: string) {
  return session(book, today, false)
}
