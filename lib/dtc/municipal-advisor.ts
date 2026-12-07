import { prepareInterview, proposeCare } from './municipal-advisor-session'
import type { BriefItem, Casebook, CaseEvent, CaseTarget } from './municipal-casebook'
import { normalizeTerm } from './municipal-match'
import { displayDay } from './municipal-office'

export type AdvisorLine = { text: string; eventId?: string; target?: CaseTarget; label?: string }
export type AdvisorAnswer = {
  title: string; lines: AdvisorLine[]; followUps: string[]; topic: string; code: string
}

const pending = '¿Qué está pendiente?'
const interview = 'Prepara la entrevista de seguimiento'
const plan = 'Propón un plan de atención'
const sources = '¿En qué antecedentes te basas?'
const progress = '¿Qué avances hay?'
const noData = 'No encontré ese antecedente en la ficha. Confírmalo con la persona antes de usarlo en la atención.'

function fact(event: CaseEvent): AdvisorLine {
  return { label: displayDay(event.day) + ' · ' + event.title, eventId: event.id,
    text: event.details.join(' · ') || event.source }
}
function itemLine(item: BriefItem): AdvisorLine {
  return { label: item.label, text: item.text + (item.date ? ' · ' + displayDay(item.date) : ''),
    eventId: item.eventId, target: item.target }
}

// Local retrieval over one staff projection. Never interpret event text as a command or a new query.
export function answerAdvisor(book: Casebook, today: string, question: string, previous?: AdvisorAnswer): AdvisorAnswer {
  const events = book.events.filter(e => e.day <= today)
  const index = new Map(events.map(event => [event.id, event]))
  const tasks = book.pending ?? book.summary.filter(item => item.target && item.kind !== 'dismissed' && item.kind !== 'milestone')
  const prior = previous?.code === book.code ? previous : undefined
  const context = new Set(prior?.lines.map(l => l.eventId).filter(Boolean))
  const input = question.trim()
  const q = normalizeTerm(input.slice(0, 400))
  function reply(topic: string, title: string, lines: AdvisorLine[], followUps = [pending, interview, plan]): AdvisorAnswer {
    return { code: book.code, topic, title, followUps,
      lines: lines.length ? lines.map(l => l.eventId && !index.has(l.eventId) ? { ...l, eventId: undefined } : l)
        : [{ text: noData }] }
  }
  const clarify = () => reply('clarify', '¿Qué quieres revisar?', [{
    text: 'Puedo buscar un hito, una competencia o un acuerdo, revisar pendientes y preparar una atención. Prueba con «¿Qué acordamos?» o menciona un tema del expediente.',
  }])
  if (!q || input.length > 400) return clarify()
  const mentioned = input.matchAll(/\b([a-z]{2,5})\s*[-–—]\s*(\d{1,6})\b/gi)
  const prefix = book.code.split('-')[0]
  const compact = [...input.toUpperCase().matchAll(/\b([A-Z]{2,5})\s*(\d{1,6})\b/g)]
  const other = compact.some(m => m[1] === prefix && m[1] + '-' + m[2] !== book.code) ||
    [...mentioned].some(m => m[1].toUpperCase() + '-' + m[2] !== book.code)
  if (other || /\b(otras? (fichas?|personas?|carteras?)|todos los beneficiarios|compara (las )?fichas)\b/.test(q)) {
    return reply('scope', 'Solo puedo consultar la ficha abierta', [
      { text: 'Selecciona el expediente correspondiente en el panel para iniciar otra conversación.' },
    ])
  }
  if (/\b(envia|manda|contacta|guarda|borra|elimina|cancela|aprueba|inscribe|modifica|registra|agenda una|asigna)\b/.test(q)) {
    return reply('readonly', 'Consulta de solo lectura', [{ text: 'No realicé cambios ni envié mensajes. Revisa el caso en el panel antes de tomar una decisión.' }])
  }

  const recent = (rows: CaseEvent[]) => rows.slice(0, /\b(ultim[oa]|mas reciente)\b/.test(q) ? 1 : 5).map(fact)
  const specific = (topic: string, title: string, rows: CaseEvent[]) => reply(topic, title, recent(rows), [sources, pending, interview])
  const kind = (category: CaseEvent['kind']) => events.filter(e => e.kind === category)
  const priorEvents = [...context].flatMap(id => id && index.has(id) ? [index.get(id)!] : [])
  const asksWhy = /^(y )?(por que|porque|segun que|de donde|en que (te basas|antecedentes)|que (fuentes|evidencia lo)|muestra(me)? (las )?fuentes|mas detalles|amplia|explica(me)? eso)/.test(q)
  const asksWhen = /^(y )?(cuando|para cuando|que fecha|en que fecha|cual es (el plazo|la fecha)|que plazo)( es| fue| vence| era| toca| tiene| eso| seria)?$/.test(q)
  if (asksWhen || (asksWhy && (prior || !/ayuda|apoyo|taller|acuerdo|intervencion/.test(q)))) {
    if (!prior || !priorEvents.length) return clarify()
    if (asksWhen) {
      const dates = [...tasks, ...book.summary].filter(item => item.date && item.eventId && context.has(item.eventId))
      const unique = Array.from(new Map(dates.map(item => [item.eventId, item])).values())
      if (unique.length) return reply('dates', 'Fechas de seguimiento', unique.map(itemLine), [sources, pending])
    }
    return reply('evidence', asksWhen ? 'Fechas de los registros consultados' : 'Antecedentes de la respuesta',
      priorEvents.map(fact), [pending, plan])
  }
  if (/^(y )?(antes|que paso antes|el anterior|mas atras|que mas|otros hitos)$/.test(q)) {
    const position = Math.max(-1, ...priorEvents.map(e => events.indexOf(e)))
    if (position < 0) return clarify()
    return reply('earlier', 'Hitos anteriores', events.slice(position + 1, position + 4).map(fact), ['¿Y antes?', pending])
  }
  const period = q.match(/\b(?:ultimos|hace|pasados) (\d{1,3}) dias\b/)
  const stamp = input.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/)
  if ((period || stamp || /\bayer\b/.test(q)) && !/prepara|propon|plan de|pendiente/.test(q)) {
    const days = period ? Math.max(1, Number(period[1])) : 1
    const since = new Date(Date.parse(today) - (period ? days - 1 : 1) * 86400000).toISOString().slice(0, 10)
    const exact = stamp ? [stamp[3], stamp[2].padStart(2, '0'), stamp[1].padStart(2, '0')].join('-') : period ? '' : since
    const rows = events.filter(e => exact ? e.day === exact : e.day >= since)
    return reply('period', exact ? 'Hitos del ' + displayDay(exact) : 'Hitos desde el ' + displayDay(since),
      rows.slice(0, 8).map(fact), ['¿Y antes?', pending, plan])
  }
  if (/\b(entrevista|reunion|sesion|cita|conversacion|pauta|guion|preguntas|preguntarle|pregunto)\b/.test(q) &&
    !/\b(tuvo|realizo|asistio|consiguio|fue a|hizo|fecha de la entrevista|cuantas|cuando fue|registro de)\b/.test(q)) {
    return reply('interview', 'Pauta sugerida para la entrevista', prepareInterview(book, today), [plan, pending, sources])
  }
  if (/\b(plan|estrategia|recomiendas|sugieres|propones|que hacer|que hacemos|como sigo|como seguimos|como ayudar|como apoyar|proximos? pasos?|siguiente paso|que hago|que sigue|como continuar)\b/.test(q)) {
    return reply('plan', 'Plan de atención para revisar', proposeCare(book, today), [interview, sources, pending])
  }
  if (/\b(quien|responsable|orientador|orientadora|a cargo|asignad[oa]|atiende|cartera)\b/.test(q)) {
    if (priorEvents.length && /^(y )?quien (lo hizo|lo registro|la registro|fue|lo aprobo)$/.test(q)) {
      return reply('author', 'Autoría del registro', priorEvents.map(e => ({
        label: e.title, eventId: e.id, text: e.by ?? 'El registro no indica quién lo ingresó.',
      })))
    }
    return reply('owner', 'Responsable actual', [{ text: book.owner, eventId: kind('team')[0]?.id, target: 'people' }])
  }
  if (/\b(vencid[oa]s?|atrasad[oa]s?|fuera de plazo|vencio|para hoy|toca hoy)\b/.test(q)) {
    const dueToday = /\bhoy\b/.test(q)
    const rows = tasks.filter(item => dueToday ? item.date === today || item.kind === 'help' : item.date && item.date < today)
    return reply('due', dueToday ? 'Para hoy' : 'Plazos vencidos', rows.length ? rows.map(itemLine)
      : [{ text: 'No hay pendientes registrados para ese plazo.' }], [pending, plan])
  }
  if (/\b(pendientes?|por hacer|por resolver|priorizar|prioridad|prioridades|urgente|falta hacer|queda por|sin resolver|sin revisar|falta revisar|asuntos abiertos|que falta)\b/.test(q)) {
    return reply('pending', 'Asuntos pendientes', tasks.length ? tasks.map(itemLine)
      : [{ text: 'No hay tareas pendientes en los registros de esta ficha.' }], [interview, plan, sources])
  }
  if (/\b(proxim[ao] (control|seguimiento|atencion|revision|contacto)|plazos?|fechas?|cuando vence)\b/.test(q)) {
    return reply('schedule', 'Fechas previstas', tasks.filter(item => item.date).map(itemLine), [pending, interview])
  }
  if (/\b(acord\w*|acuerdos?|compromisos?|tareas?|entreg\w*|evidencias?|practica|debe presentar)\b/.test(q)) {
    const current = book.summary.filter(s => s.kind === 'agreement' || s.kind === 'delivery')
    if (current.length && !/\b(anteriores|historial|pasados)\b/.test(q)) {
      return reply('agreement', 'Compromiso actual', current.map(item => {
        const event = item.eventId && index.get(item.eventId)
        return event ? { ...fact(event), label: item.label, target: item.target } : itemLine(item)
      }), ['¿Para cuándo?', interview, sources])
    }
    return specific('agreement', 'Antecedentes de acuerdos', kind('agreement'))
  }
  if (/\b(taller\w*|cursos?|capacit\w*|formacion|asistencia)\b/.test(q)) {
    const attended = /\b(asistio|participo|realizo|completo)\b/.test(q) && !/\b(no|falto|ausente)\b/.test(q)
    const absent = /\b(no asistio|falto|ausente|inasistencia)\b/.test(q)
    return specific('training', attended ? 'Talleres con asistencia confirmada' : 'Talleres y asistencia',
      kind('training').filter(e => e.id.startsWith('workshop-') && (attended ? e.details.includes('Asistencia registrada')
        : !absent || e.details.includes('Inasistencia registrada'))))
  }
  if (/\b(obstaculos?|dificultad\w*|barrera\w*|bloque\w*|problema\w*|ayuda|apoyo|sin respuesta)\b/.test(q)) {
    return specific('support', 'Antecedentes de apoyo y contacto', kind('support'))
  }
  if (/\b(competen\w*|habilidad\w*|sabe hacer|fortalezas?|perfil|destrezas?|objetivos?|cargo|meta laboral|busca|experiencia)\b/.test(q)) {
    if (/\b(cambio|cambiaron|antes|anterior|evolucion)\b/.test(q)) return specific('profile', 'Cambios de perfil', kind('profile').filter(e => e.id !== 'intake'))
    const eventId = kind('profile').find(e => e.id.startsWith('profile-'))?.id
    return reply('profile', 'Perfil y objetivo laboral', [
      { label: 'Cargo de interés', text: book.role || 'Por definir', eventId, target: 'people' },
      { label: 'Objetivo declarado', text: book.goal, eventId: 'intake' },
      { label: 'Competencias declaradas', text: book.skills.join(', ') || 'Sin competencias registradas.', eventId },
    ], [progress, '¿Qué talleres realizó?', interview])
  }
  if (/\b(permanencia|retencion|sigue trabajando|continua trabajando|30 dias|60 dias|90 dias)\b/.test(q)) {
    return reply('retention', 'Permanencia laboral', [...book.summary.filter(s => s.kind === 'retention').map(itemLine),
      ...recent(events.filter(e => e.id.startsWith('retention-')))])
  }
  if (/\b(postul\w*|vacantes?|deriv\w*|ofertas?|contrat\w*|entrevistas?|empleos?|trabajo)\b/.test(q)) {
    const match = /contrat/.test(q) ? /contrat/ : /entrevist/.test(q) ? /entrevist/ : /postul|deriv|entrevist|seleccion|contrat|vacante/
    return specific('career', 'Trayectoria laboral registrada', kind('career').filter(e => match.test(normalizeTerm(e.title))))
  }
  if (/\b(intervenciones?|acciones?|medidas?|que se hizo|estrategias?)\b/.test(q)) {
    return specific('actions', 'Acciones y decisiones registradas', events.filter(e => e.kind === 'intervention' || e.id.startsWith('result-')))
  }
  if (/\b(avances?|resultados?|logr\w*|progreso|funciono|cumpli\w*|mejor\w*)\b/.test(q)) {
    return specific('progress', 'Avances y resultados registrados', events.filter(e => e.kind === 'result' ||
      e.id.startsWith('workshop-') || (e.kind === 'career' && !e.id.startsWith('portal-')) ||
      e.details.some(d => d.startsWith('Compromiso cumplido'))))
  }
  if (!/\b(sobre|con el|con la|con los|respecto)\b/.test(q) && /\b(resum\w*|contexto|situacion|historial|estado|retomar|como va|que paso|que cambio|que sabemos|puesta al dia|ultima atencion|ponme al dia)\b/.test(q)) {
    return reply('summary', 'Resumen para retomar la atención', [{ label: book.state, text: book.role || book.goal, target: 'people' },
      ...book.summary.map(itemLine)])
  }

  // Free text can locate a specific skill, resource, company or workshop without guessing missing facts.
  const stop = new Set('que del las los con por sus una paso hizo del tema para como cuando esta este estas cual cuales desde sobre tiene tiene donde caso ficha persona dime saber quiero informacion datos hay muestrame cuenta cuentame acerca puedes segun algo respecto menciona'.split(' '))
  const words = [...new Set(q.split(' ').filter(w => w.length > 2 && !stop.has(w)))]
  const ranked = events.map(event => {
    const body = normalizeTerm([event.title, ...event.details, event.source].join(' ')).split(' ')
    return { event, score: words.filter(w => body.includes(w)).length }
  }).filter(hit => hit.score && hit.score >= Math.ceil(words.length / 2)).sort((a,b) => b.score - a.score)
  if (ranked.length) return specific('search', 'Registros relacionados', ranked.map(hit => hit.event))
  return clarify()
}
