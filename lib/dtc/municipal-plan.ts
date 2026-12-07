export const settings = {
  individual: {
    label: 'Atención individual',
    prompt: 'Acuerden una tarea que la persona pueda hacer por su cuenta. Pídele que explique cómo la hará.',
    preparation: 'Anota qué apoyo necesitas para completar la tarea y dónde lo puedes pedir.',
  },
  workshop: {
    label: 'Taller grupal',
    prompt: 'Trabajen en parejas con un ejemplo ficticio. Cada participante adapta la ficha y se lleva su propia copia.',
    preparation: 'Pide a tu pareja de taller una sugerencia concreta y anota qué cambiarás después de practicar.',
  },
  fair: {
    label: 'Feria laboral',
    prompt: 'Elijan un puesto de la feria. Antes de irse, confirmen con la empresa los requisitos y el canal de contacto.',
    preparation: 'Anota la empresa, el cargo y el canal de postulación que te indicaron en el puesto.',
  },
}

export const situations = {
  explore: {
    label: 'Estoy eligiendo un oficio o cargo',
    title: 'Elige un trabajo para explorar',
    action: 'Anota dos tareas que sabes hacer, aunque las hayas aprendido fuera de un empleo. Busca un aviso que pida una de ellas.',
    example: 'Si has organizado pedidos de un negocio familiar, revisa avisos de auxiliar de bodega.',
    question: '¿Qué tarea de este cargo ya has hecho en casa, en un curso o en un trabajo?',
    review: '¿Qué cargo elegiste y qué tarea ya sabes hacer?',
    evidence: 'Un aviso y una tarea que puedas explicar.',
    resource: 'office',
  },
  cv: {
    label: 'Necesito preparar mi CV',
    title: 'Adapta tu CV a una vacante',
    action: 'Elige un requisito del aviso y escribe una línea de tu CV que muestre cómo lo cumpliste. Incluye una tarea y su resultado.',
    example: '“Revisaba los pedidos antes del despacho y avisaba al equipo si faltaba algún producto”.',
    question: '¿Qué tarea del aviso puedes describir con un verbo, una acción concreta y un resultado?',
    review: '¿Qué requisito puedes demostrar ahora con tu CV?',
    evidence: 'El aviso y la nueva versión de tu CV.',
    resource: 'office',
  },
  training: {
    label: 'Me falta una habilidad',
    title: 'Busca formación para una tarea concreta',
    action: 'Identifica una tarea que se repita en los avisos. Compara un curso con esa tarea y revisa requisitos, fechas y modalidad.',
    example: 'Para un cargo administrativo que pide planillas, revisa si el curso enseña filtros y fórmulas.',
    question: '¿Qué te pedirían hacer en tu primer día y qué parte necesitas practicar?',
    review: '¿El curso cubre lo que necesitas y puedes asistir en ese horario?',
    evidence: 'El nombre del curso y sus requisitos, o una duda para la OMIL.',
    resource: 'courses',
  },
  apply: {
    label: 'Quiero postular a una oferta',
    title: 'Confirma cómo postular',
    action: 'Revisa los requisitos, el turno y el lugar de trabajo. Si te acomoda, postula por el canal indicado y guarda la confirmación.',
    example: 'Para un puesto de cocina, pregunta a qué hora termina el último turno y revisa cómo volverías a casa.',
    review: '¿Pudiste postular o quedó algún requisito pendiente?',
    evidence: 'La confirmación de postulación o el requisito que falta.',
    resource: 'jobs',
  },
  interview: {
    label: 'Tengo una entrevista',
    title: 'Ensaya una respuesta breve',
    action: 'Elige una situación parecida a una tarea del cargo. En un minuto cuenta qué ocurrió, qué hiciste tú y cómo terminó.',
    example: '“Un cliente recibió un pedido incompleto. Revisé la guía y coordiné la entrega de lo que faltaba ese día”.',
    review: '¿Qué ejemplo usarías y qué pregunta quieres hacerle a la empresa?',
    evidence: 'Una respuesta ensayada y una pregunta para la entrevista.',
    resource: 'rehearsal',
  },
  followup: {
    label: 'Ya postulé o tuve una entrevista',
    title: 'Retoma el contacto con la empresa',
    action: 'Revisa el plazo que te dieron. Si ya pasó, consulta por el canal acordado y anota la respuesta o que sigues esperando.',
    example: '“Hola, postulé al cargo de recepción la semana pasada. ¿Me podrían indicar cuándo comunicarán los próximos pasos?”',
    review: '¿Hubo respuesta, otra entrevista o una oferta? Si sigues esperando, elige otra vacante para revisar.',
    evidence: 'La fecha de contacto y el estado de la postulación.',
    resource: 'followup',
  },
} as const

export function rolePrompt(role: string, situation: keyof typeof situations) {
  const name = role.trim()
  if (!name) return situations[situation].example
  if (situation === 'followup') {
    return `“Hola, postulé al cargo de ${name}. ¿Me podrían indicar cuándo comunicarán los próximos pasos?”`
  }
  if (situation === 'apply') {
    return `“Me interesa el cargo de ${name}. ¿Qué turnos tienen, dónde se trabaja y cómo les hago llegar mi CV?”`
  }
  if (situation === 'interview') {
    return `“¿Qué experiencia te preparó para trabajar como ${name}? Cuéntame un problema que resolviste y qué resultado obtuviste”.`
  }
  return situations[situation].question
}

export const resources = {
  office: { label: 'Buscar mi OMIL en SENCE', href: 'https://sence.gob.cl/personas/omil' },
  courses: { label: 'Consultar cursos de SENCE', href: 'https://sence.gob.cl/personas/cursos' },
  jobs: { label: 'Abrir la Bolsa Nacional de Empleo', href: 'https://www.bne.cl/' },
  rehearsal: { label: 'Ver un ensayo en DTC', href: '/como-funciona#ensayar-con-evidencia' },
  followup: { label: 'Ver un seguimiento en DTC', href: '/como-funciona#mis-conversaciones' },
}

export function validDate(day: string, today: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= today && Number.isFinite(Date.parse(day))
    && new Date(day).toISOString().slice(0, 10) === day
}

export function localDate(date: Date, days = 0) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
  return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-')
}
