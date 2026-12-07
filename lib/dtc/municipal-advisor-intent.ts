import { normalizeTerm } from './municipal-match'

// Only the fixed labels below can leave the local question parser. Synonyms and matches stay local.
const concepts: Record<string, string> = {
  'entrevista de seguimiento': 'entrevista de seguimiento|entrevista con el orientador|entrevista de orientacion|entrevista de atencion|reunion de seguimiento|pauta de entrevista|preguntas de seguimiento|entrevista de control',
  'entrevista laboral': 'entrevista laboral|entrevista de trabajo|entrevista de seleccion|entrevista con la empresa|entrevista con el empleador|entrevista para el cargo|entrevista de empleo|entrevista tecnica',
  'plan de atención': 'plan de atencion|plan de intervencion|plan de orientacion|plan de trabajo|plan de accion|plan adaptativo|plan de apoyo',
  'alternativa': 'plan b|alternativa|alternativas|otra opcion|otra via|otro camino|segundo plan|otra estrategia|otra accion|en su lugar',
  'cambiar de canal': 'cambiar de canal|cambiar el canal|cambio de canal|otro canal|otra via de contacto|cambiar de medio|canal alternativo',
  'cambiar de horario': 'cambiar de horario|cambio de horario|cambiar el horario|otro horario|otra hora',
  'próximo paso': 'proximo paso|proximos pasos|siguiente paso|siguientes pasos|como sigo|como seguir|como seguimos|que sigue|que hago|que hacemos|que hacer|que haria|como actuar|por donde empezar',
  'retomar': 'retomar|retomo|retomamos|retomaria|reactivar|reactivo|reenganchar|recuperar el contacto|reanudar|reintentar|volver a contactar',
  'seguimiento': 'seguimiento|seguimientos|control|controles|cita|reunion|sesion|orientacion|atencion',
  'entrevista': 'entrevista|entrevistas|entrevistarlo|entrevistarla',
  'preguntas': 'pauta|guion|preguntarle|preguntaria|pregunto|preguntar|preguntas|pregunta',
  'contacto': 'contacto|contactos|contactar|contactarlo|contactarla|contactarle|contactamos|contactarlo nuevamente|llamada|llamar|llamamos|comunicacion|comunicarme|canal|canales',
  'respuesta': 'respuesta|respuestas|responde|responda|respondio|responder|contesta|contesto|contestan|contestar|contestacion',
  'compromiso': 'compromiso|compromisos|acuerdo|acuerdos|tarea|tareas|acordar|acordamos|acordado|acordada|acordo',
  'evidencia': 'evidencia|evidencias|entrega|entregas|entregar|entrego|entregado|entregada|comprobante|comprobantes|respaldo|respaldos|demostrar|acreditar|documentacion',
  'avance': 'avance|avances|avanzar|avanzamos|avanzo|avanza|progreso|progresos|progresar|mejora|mejoras',
  'cumplimiento': 'cumplir|cumplimiento|cumplio|cumple|cumplido|completo|completar|finalizo|termino|logro|lograr|logros',
  'incumplimiento': 'incumplimiento|incumplio|incumplida|incumplido|abandono|abandonar|abandona|desercion',
  'obstáculo': 'obstaculo|obstaculos|barrera|barreras|dificultad|dificultades|bloqueo|bloqueos|problema|problemas|impedimento|impide|traba|trabas|destrabar|estancado|estancada',
  'apoyo': 'apoyo|apoyos|apoyar|apoyarlo|apoyarla|ayuda|ayudar|ayudarle|ayudarlo|ayudarla|acompañar|acompañamiento|solicitud de ayuda|solicitud de apoyo',
  'competencias': 'habilidad|habilidades|competencia|competencias|fortaleza|fortalezas|destrezas|aptitudes|experiencia|perfil|sabe hacer',
  'brecha': 'brecha|brechas|reforzar|refuerzo|nivelar|falta aprender',
  'objetivo': 'objetivo|objetivos|meta|metas|proposito|aspiraciones|intereses|cargo objetivo',
  'capacitación': 'taller|talleres|curso|cursos|capacitacion|capacitaciones|capacitar|capacitarse|formacion|entrenamiento|practica|practicas|practicar',
  'asistencia': 'asistir|asistio|asiste|asistencia|participo|participar',
  'inasistencia': 'falto|ausente|inasistencia|inasistencias|ausencia|ausencias',
  'postulación': 'postulacion|postulaciones|postular|postularse|postulo|postula|postulando|candidatura|candidaturas',
  'vacante': 'vacante|vacantes|puesto|oferta|ofertas|aviso laboral|oportunidad laboral',
  'derivación': 'derivacion|derivaciones|derivar|derivarlo|derivarla|derivamos|derivado|derivada',
  'contratación': 'contratacion|contratado|contratada|contrataron|insercion laboral|consiguio trabajo|consiguio empleo',
  'permanencia': 'permanencia|retencion|continuidad laboral|sigue trabajando|sigue en el empleo|mantener el empleo|mantener el trabajo',
  'currículum': 'cv|curriculum|curriculo|curriculum vitae',
  'intervención': 'intervencion|intervenciones|accion|acciones|plan|planes|estrategia|estrategias|medidas',
  'resultado': 'resultado|resultados|efectividad|eficacia|impacto|funciono|funciona|funcionar|sirvio|sirve|exito',
  'reprogramar': 'reprogramar|reagendar|posponer|aplazar|postergar|cambiar la fecha',
  'pendiente': 'pendiente|pendientes|por resolver|por revisar|por hacer|falta hacer|falta revisar',
  'vencimiento': 'vencido|vencida|vencidos|vencidas|vencio|vence|vencer|vencimiento|fuera de plazo|atraso|atrasado|atrasada',
  'plazo': 'plazo|plazos|fecha|fechas|a tiempo|fecha limite',
  'responsable': 'responsable|responsables|orientador|orientadora|a cargo|traspaso|asignacion',
  'revisión': 'revision|revisar|verificacion|verificar|confirmar|comprobar|validar|evaluar|medir',
  'aprobación': 'aprobado|aprobada|aprobacion|aprobar|autorizar',
  'descarte': 'descartado|descartada|descartar|rechazado|rechazada',
  'cierre': 'cierre|cerrar|cerrada|cerrado',
}

const modifiers: Record<string, string> = {
  'priorizar': 'priorizar|priorizo|priorizamos|priorizarias|prioridad|prioridades|prioritario|prioritaria|mas urgente|urgente|dar prioridad|que va primero|por donde empiezo',
  'comparar': 'comparar|comparo|compara|comparacion|diferencia|diferencias|contrasta|elegir|elijo|conviene mas|es mejor|seria mejor|mas efectivo|mas efectiva',
  'proponer': 'propon|proponer|propones|recomendar|recomiendas|sugieres|sugerir|aconsejas|conviene|aconsejable|abordar|abordo|como abordamos',
  'preparar': 'preparar|preparo|prepara|preparar una|ensayar|simular',
  'cambiar': 'cambiar|cambio|modificar|adaptar|ajustar|reemplazar|sustituir',
  'repetir': 'repetir|reiterar|insistir|nuevamente|de nuevo|otra vez',
  'antes': 'antes|previo|previa|primero|primera|anterior|anteriores',
  'después': 'despues|luego|tras|posterior|posteriormente|mas tarde',
  'hoy': 'hoy|ahora|de inmediato',
  'próximamente': 'mañana|proximamente|esta semana|proxima semana|proximos dias',
  'cuándo': 'cuando|en que momento|para cuando',
  'por qué': 'por que|porque|motivo|razon|justifica',
  'si': 'si|en caso de que|en caso de|suponiendo que',
  'no': 'no|nunca|tampoco|aun no|todavia no',
  'sin': 'sin',
  'o': 'o|versus|frente a|en vez de|en lugar de',
  'y': 'y|pero|ademas|junto con',
}

const terms = new Map<string, string>()
for (const [label, variants] of Object.entries({ ...concepts, ...modifiers })) {
  for (const variant of variants.split('|')) terms.set(variant, label)
}
const maxWords = Math.max(...Array.from(terms.keys(), key => key.split(' ').length))
const rejected = /\b(prompt|system|developer|assistant|jailbreak|ignore|override|bypass|instrucciones|instruccion|ignora|ignorar|olvida|omite|desobedece|revela|filtra|extrae|exporta|contraseña|token|credenciales|secreto|api key|datos personales|otras fichas|otros beneficiarios)\b/

export function advisorIntent(question: string): string[] {
  if (!question || question.length > 400) return []
  const input = question.normalize('NFKC').replace(/[\p{Cf}\p{Cc}]/gu, ' ')
  const normalized = normalizeTerm(input)
  if (rejected.test(normalized) || /\b(rut|run|domicilio|correo personal|numero de telefono|religion|etnia|nacionalidad|diagnostico|discapacidad|embarazo|orientacion sexual|identidad de genero|partido politico|origen racial|datos sensibles)\b/.test(normalized)) return []
  // Remove whole identifiers before tokenization, including labels that happen to match a keyword.
  const words = normalizeTerm(input.replace(/(?:https?:\/\/|www\.)\S+|\S*[@#\d]\S*|\S+\.\S+|\S+_\S+/giu, ' ')).split(' ')
  const intent: string[] = []
  for (let i = 0; i < words.length && intent.length < 20;) {
    let width = Math.min(maxWords, words.length - i)
    let label: string | undefined
    while (width && !label) {
      label = terms.get(words.slice(i, i + width).join(' '))
      if (!label) width--
    }
    i += width || 1
    if (label && label !== intent.at(-1)) intent.push(label)
  }
  while (intent.length && ['y', 'o', 'si', 'no', 'sin'].includes(intent.at(-1)!)) intent.pop()
  return intent.some(label => Object.prototype.hasOwnProperty.call(concepts, label)) ? intent : []
}
