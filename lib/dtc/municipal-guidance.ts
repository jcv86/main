import { compareProfile, normalizeTerm } from './municipal-match'
import type { Person, Workshop } from './municipal-office'
import { situations, validDate } from './municipal-plan'
import { vacancyState, type Vacancy } from './municipal-vacancies'

export type GuidanceAction = {
  skill: string
  question: string
  practice: string
  proof: string
  training: string
  workshopId?: string
}

function exercise(skill: string, title: string) {
  const term = normalizeTerm(skill)
  if (/\b(excel|hojas? de calculo|planillas? de calculo)\b/.test(term)) {
    return {
      practice: 'Arma una planilla con cinco pedidos ficticios. Calcula los totales con una fórmula y filtra los pendientes.',
      proof: 'La planilla con la fórmula visible y el total de los pedidos pendientes comprobado a mano.',
      training: 'Planillas de cálculo con fórmulas, filtros y control de datos',
    }
  }
  if (/\b(inventarios?|stock|existencias)\b/.test(term)) {
    return {
      practice: 'Simula la entrada y salida de tres productos. Compara el saldo esperado con un conteo que tenga una diferencia.',
      proof: 'Una tabla de movimientos con el saldo de cada producto y la diferencia identificada.',
      training: 'Control de inventario y conciliación de existencias',
    }
  }
  if (/\b(picking|packing|pedidos|despachos?|logistica|bodega)\b/.test(term)) {
    return {
      practice: 'Compara un pedido ficticio de cinco artículos con una guía de despacho. Incluye un faltante y una cantidad incorrecta.',
      proof: 'Una lista de revisión con las dos diferencias y la acción para corregir cada una.',
      training: 'Preparación de pedidos y verificación de despachos',
    }
  }
  if (/^(caja|cajero|cajera)$|\b(arqueo|punto de venta|manejo de caja|cuadratura de caja)\b/.test(term)) {
    return {
      practice: 'Registra tres ventas ficticias y una devolución. Separa los pagos en efectivo y con tarjeta y calcula el saldo de caja.',
      proof: 'Una hoja de cierre con los movimientos y el saldo de efectivo explicado.',
      training: 'Operación de caja y cuadratura de pagos',
    }
  }
  if (/\b(ventas?|comercial|atencion al (cliente|publico)|servicio al cliente)\b/.test(term)) {
    return {
      practice: 'Ensaya una conversación con un cliente. Haz dos preguntas, resume su necesidad y acuerda un paso concreto.',
      proof: 'Un guion con las preguntas, la necesidad identificada y la respuesta ofrecida.',
      training: 'Atención al cliente y detección de necesidades en ventas',
    }
  }
  return {
    practice: `Elige una tarea de «${title}» que requiera «${skill}». Explica con un caso ficticio cómo la abordarías y cómo comprobarías el resultado.`,
    proof: 'Una ficha breve con la tarea, los pasos y un criterio observable para revisar el resultado.',
    training: `Aplicación de «${skill}» en tareas de «${title}»`,
  }
}

// Reuse the same chronological shortlist across profiles, checking enrollment per person.
export function workshopLookup(workshops: Workshop[], today: string, through: string) {
  const available = workshops
    .filter(w => w.status === 'open' && validDate(w.date, today) && w.date <= through && w.enrolled.length < w.capacity)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(workshop => ({ workshop, title: ' ' + normalizeTerm(workshop.title) + ' ', enrolled: new Set(workshop.enrolled) }))
  const matches = new Map<string, typeof available>()
  return (skill: string) => {
    // Only link a workshop if its title explicitly mentions the complete requirement.
    const phrase = ' ' + normalizeTerm(skill) + ' '
    let options = matches.get(phrase)
    if (!options) {
      options = available.filter(w => {
        const position = w.title.indexOf(phrase)
        if (position < 0) return false
        // In “Excel para inventario”, inventory is the context, not a second course.
        const topic = w.title.replace(/^ (?:curso|taller|capacitacion) (?:de |en )?/, ' ')
        const context = topic.search(/ (?:para|aplicad[oa]s? a) /)
        return context <= 0 || position < w.title.length - topic.length + context
      })
      matches.set(phrase, options)
    }
    return options
  }
}

export function buildGuidance(person: Person, vacancy: Vacancy, workshops: Workshop[], today: string) {
  const comparison = compareProfile(person, vacancy)
  const questions: string[] = []
  if (!comparison.goal) {
    questions.push(person.role.trim()
      ? `¿Cómo se relaciona el cargo de «${vacancy.title}» con tu objetivo de «${person.role}»?`
      : `¿Qué tareas de «${vacancy.title}» te interesa realizar?`)
  }
  if (comparison.shared.length) {
    questions.push(`¿En qué situación usaste «${comparison.shared[0]}» y qué resultado puedes mostrar?`)
  }
  questions.push(`La oferta indica «${vacancy.location}». ¿Te acomoda esa condición o necesitas confirmar algún detalle?`)

  const lookup = vacancyState(vacancy, today) === 'Abierta'
    ? workshopLookup(workshops, today, vacancy.deadline)
    : undefined
  const actions = comparison.pending.map((skill): GuidanceAction => {
    const workshop = lookup?.(skill).find(w => !w.enrolled.has(person.code))?.workshop
    return {
      skill,
      question: `¿Has usado «${skill}» en un trabajo, curso o actividad cotidiana? ¿Qué hiciste y qué te gustaría practicar?`,
      ...exercise(skill, vacancy.title),
      ...(workshop ? { workshopId: workshop.id } : {}),
    }
  })
  const focus = comparison.goal
    ? situations[person.situation].action
    : questions.shift()!
  return { ...comparison, focus, questions, actions }
}
