/** Read-only navigation model. It never grants access or writes completion flags. */
import { inferA2Horizon } from '../a2/server-progress'
import { resolveA2PracticePath, type A2PracticePath } from '../a2/practice-path'
import { A3_MODULES, normalizeA3ModuleId, type A3ModuleId } from '../a3/module-catalog'

export const FLOW_VERSION = 'a1-a4-continuity.v1'
export interface OnboardingFlags {
  camino_foco?: A2PracticePath | null
  camino_persona_active?: boolean | null
  camino_profesional_active?: boolean | null
  onboarding_conozcamonos_1_completed?: boolean | null
  onboarding_completed?: boolean | null
  a1_cerebral_intro_seen?: boolean | null
  a1_cerebral_completed?: boolean | null
  a1_test_completed?: boolean | null
  onboarding_cerebral_completed?: boolean | null
  conozcamonos_2_completed?: boolean | null
  a1_report_seen?: boolean | null
  a1_results_saved?: boolean | null
  a2_intro_seen?: boolean | null
}
export const ONBOARDING_PATHS = [
  '/despega/conozcamonos-1', '/despega/a1-cerebral-intro', '/despega/a1-cerebral',
  '/despega/conozcamonos-2', '/despega/a1-report', '/despega/a2/intro', '/despega/a2',
] as const
export type OnboardingPath = (typeof ONBOARDING_PATHS)[number]

export function canonicalOnboardingPath(profile: OnboardingFlags): OnboardingPath {
  if (!(profile.onboarding_conozcamonos_1_completed || profile.onboarding_completed)) return ONBOARDING_PATHS[0]
  if (!profile.a1_cerebral_intro_seen) return ONBOARDING_PATHS[1]
  if (!(profile.a1_cerebral_completed || profile.a1_test_completed || profile.onboarding_cerebral_completed)) return ONBOARDING_PATHS[2]
  if (!profile.conozcamonos_2_completed) return ONBOARDING_PATHS[3]
  if (!(profile.a1_report_seen || profile.a1_results_saved)) return ONBOARDING_PATHS[4]
  if (!profile.a2_intro_seen) return ONBOARDING_PATHS[5]
  return ONBOARDING_PATHS[6]
}

export type FlowCardState = 'locked' | 'completed' | 'active' | 'available'
export type FlowStage = 'A1' | 'A2' | 'A3' | 'A4'
export interface FlowAction { href: string; label: string; title: string; description: string; pendingPracticeModule?: A3ModuleId }
export interface FlowInput {
  profile: OnboardingFlags
  access: { a1: boolean; a2: boolean; a3: boolean; a4: boolean }
  a4AccessSource?: 'journey' | 'qa_entitlement' | null
  currentModule: string
  highestA2DayUnlocked: number
  horizonMetadata?: unknown
  completedA2Days: unknown[]
  completedA3Modules: unknown[]
  a3RouteClosed: boolean
  outcomes?: { a1BaselineCompleted: boolean; a1FollowUpCompleted: boolean; a2BaselineCompleted?: boolean; a2FollowUpCompleted?: boolean; a3BaselineCompleted?: boolean; a3FollowUpCompleted?: boolean }
}
const checkpoint = 'career-mirror'
const stages = [
  { id: 'A1', title: 'Despega Cerebral', href: '/despega/a1-report', purpose: 'Reconocer tus preferencias, contexto y matices.', carried: 'Una lectura autodeclarada y trazable; no una lista de capacidades demostradas.' },
  { id: 'A2', title: 'Tu Ruta', href: '/despega/a2', purpose: 'Traducir tu objetivo en acciones y entregables.', carried: 'Progreso y evidencia registrada. Comienza con 30 días y puede ampliarse a 60/90.' },
  { id: 'A3', title: 'Entrenamiento', href: '/despega/a3', purpose: 'Practicar y contrastar las hipótesis con experiencias.', carried: 'El primer checkpoint aparece desde el Día 7 de A2; no exige esperar 30 días.' },
  { id: 'A4', title: 'Radar Estratégico', href: '/despega/a4', purpose: 'Contrastar tu dirección con señales y decisiones.', carried: 'Se habilita con el cierre verificado de la ruta A3, no por contar sesiones.' },
] as const
const onboardingCopy: Record<string, [string,string]> = {
  '/despega/conozcamonos-1': ['Completar mi contexto inicial', 'Cuéntanos qué haces hoy, qué te gustaría cambiar y cuánto tiempo puedes dedicarle.'],
  '/despega/a1-cerebral-intro': ['Conocer Despega Cerebral', 'Revisa cómo responder y qué puede aportar esta evaluación.'],
  '/despega/a1-cerebral': ['Continuar mi evaluación A1', 'Retoma tus respuestas para conocer cómo tiendes a actuar en distintas situaciones.'],
  '/despega/conozcamonos-2': ['Completar mi contexto posterior', 'Tu informe de Despega Cerebral ya está disponible. Añade tu objetivo y tus restricciones para orientar Tu Ruta.'],
  '/despega/a1-report': ['Revisar mi lectura individual', 'Revisa tu informe y sus matices antes de introducir Tu Ruta.'],
  '/despega/a2/intro': ['Conocer mi Ruta de 30 días', 'Revisa el ciclo inicial, sus ampliaciones y los checkpoints de entrenamiento.'],
  '/despega/a2': ['Continuar Tu Ruta', 'Retoma las acciones habilitadas de tu recorrido.'],
  '/despega/a1-outcome-baseline': ['Hacer mi medición inicial', 'Registra una línea base comparable antes de comenzar el análisis cerebral.'],
  '/despega/a1-outcome-follow-up': ['Medir mi cambio después de A1', 'Completa la medición comparable antes de continuar con tu contexto posterior.'],
}

function days(value: unknown[]): number[] {
  return [...new Set(value.filter((v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 90))].sort((a,b)=>a-b)
}

export function buildJourneyFlow(input: FlowInput) {
  let onboardingPath: string = canonicalOnboardingPath(input.profile)
  if (input.outcomes && input.profile.onboarding_conozcamonos_1_completed) {
    if (!input.outcomes.a1BaselineCompleted && !input.profile.a1_cerebral_completed) onboardingPath = '/despega/a1-outcome-baseline'
    else if (input.outcomes.a1BaselineCompleted && (input.profile.a1_report_seen || input.profile.a1_results_saved) && !input.outcomes.a1FollowUpCompleted) onboardingPath = '/despega/a1-outcome-follow-up'
  }
  const practicePath = resolveA2PracticePath(input.profile)
  const personalPractice = practicePath === 'persona'
  const onboardingComplete = onboardingPath === '/despega/a2'
  const completedDays = days(input.completedA2Days)
  const completed = new Set(completedDays)
  const initialDays = completedDays.filter(day=>day<=30).length
  const modules = [...new Set(input.completedA3Modules.filter((v): v is string=>typeof v==='string' && Boolean(v.trim())).map(v=>v.trim()))]
  const boundedUnlocked = Number.isInteger(input.highestA2DayUnlocked) ? Math.max(1,Math.min(90,input.highestA2DayUnlocked)) : 1
  const activeHorizon = inferA2Horizon(input.horizonMetadata, boundedUnlocked)
  const unlocked = Math.min(activeHorizon, boundedUnlocked)
  const cycleCompletedDays = completedDays.filter(day=>day<=activeHorizon).length
  const cycleComplete = cycleCompletedDays === activeHorizon
  const resumeDay = Array.from({length:unlocked},(_,i)=>i+1).find(day=>!completed.has(day)) ?? unlocked
  const checkpointPending = !personalPractice && input.access.a3 && unlocked>=7 && !modules.includes(checkpoint)
  const resumeCheckpoint = A3_MODULES.find(module => module.checkpointDay === resumeDay)
  const radarJourneyAvailable = onboardingComplete && input.access.a4 && input.a3RouteClosed && input.a4AccessSource !== 'qa_entitlement'
  const a4QaAccess = input.access.a4 && input.a4AccessSource === 'qa_entitlement'
  const radarAvailable = radarJourneyAvailable || a4QaAccess
  let next: FlowAction
  if (!onboardingComplete) {
    const [label,description]=onboardingCopy[onboardingPath]
    next={href:onboardingPath,label,title:'Completa tu punto de partida',description}
  } else if (input.outcomes?.a2BaselineCompleted && initialDays >= 30 && !input.outcomes.a2FollowUpCompleted) {
    next={href:'/despega/a2-outcome-follow-up',label:'Registrar mi seguimiento de ejecución',title:'Conserva evidencia del cierre de 30 días',description:'Tu registro inicial está guardado y completaste 30 días. Conserva un intento de seguimiento para revisar cambios y límites; no genera una nota de capacidad.'}
  } else if (!personalPractice && input.outcomes?.a3BaselineCompleted && input.a3RouteClosed && !input.outcomes.a3FollowUpCompleted) {
    next={href:'/despega/a3-outcome-follow-up',label:'Registrar seguimiento de entrevista',title:'Conserva un intento al cerrar Entrenamiento',description:'Tu registro inicial está guardado y la ruta A3 está cerrada. Conserva el seguimiento para revisar tus respuestas y lo que sigue pendiente.'}
  } else if (!input.access.a2) {
    next={href:'/despega/a2/intro',label:'Revisar acceso a Tu Ruta',title:'Tu acceso requiere comprobación',description:'La navegación no sustituye las comprobaciones del servidor ni habilita etapas por sí sola.'}
  } else if (personalPractice) {
    next = cycleComplete
      ? { href: '/despega/a2/resultados', label: `Revisar mi ciclo personal de ${activeHorizon} días`, title: 'Cierra tu ciclo con tus propias evidencias', description: 'Revisa lo realizado y decide si quieres continuar o ajustar tu objetivo. Entrenamiento profesional es opcional para este camino.' }
      : { href: `/despega/a2/dia-${resumeDay}`, label: `Continuar mi práctica personal · Día ${resumeDay}`, title: 'Retoma una acción de tu objetivo personal', description: 'Continúa desde tu primer día pendiente. Tus entregables y ajustes se conservan; no necesitas buscar una vacante ni completar un CV.' }
  } else if (radarJourneyAvailable) {
    next={href:'/despega/a4',label:'Abrir Radar Estratégico',title:'Conecta tu avance con decisiones',description:'El cierre de A3 está registrado. Revisa señales, decisiones y sus resultados.'}
  } else if (checkpointPending) {
    next={href:'/despega/a3/career-mirror',label:'Realizar el checkpoint del Día 7',title:'Prepara tu primera práctica profesional',description:'En Career Mirror vas a elegir experiencias que muestren cómo trabajas. Después podrás volver a tu misión de Tu Ruta.'}
  } else if (!input.a3RouteClosed && resumeDay > 30 && !completed.has(resumeDay)) {
    const alreadyTrained = resumeCheckpoint && modules.some(id => normalizeA3ModuleId(id) === resumeCheckpoint.id)
    next = {
      href: `/despega/a2/dia-${resumeDay}`,
      ...(resumeCheckpoint && input.access.a3 && !alreadyTrained ? { pendingPracticeModule: resumeCheckpoint.id } : {}),
      label: alreadyTrained ? `Validar checkpoint · Día ${resumeDay}` : `Continuar día ${resumeDay}`,
      title: resumeCheckpoint ? resumeCheckpoint.title : 'Retoma tu siguiente misión',
      description: alreadyTrained
        ? 'La práctica ya está guardada. Valida el checkpoint desde Tu Ruta para seguir sin repetirla.'
        : resumeCheckpoint
          ? 'Abre el checkpoint desde Tu Ruta para revisar los requisitos y continuar en Entrenamiento.'
          : 'Continúa desde el primer día pendiente de la extensión. Tu evidencia y tu práctica quedan guardadas.',
    }
  } else if (input.access.a3 && (input.currentModule==='A3' || modules.length>0 || initialDays===30)) {
    next={href:'/despega/a3',label:'Continuar Entrenamiento',title:'Contrasta tu avance con práctica',description:input.a3RouteClosed?'Tu cierre está registrado; revisa la sincronización del acceso antes de abrir A4.':'Retoma el siguiente módulo habilitado. El número de sesiones no reemplaza el cierre de la ruta.'}
  } else if (cycleComplete) {
    next={href:'/despega/a2/resultados',label:`Revisar mi ciclo de ${activeHorizon} días`,title:'Revisa la evidencia de tu ciclo',description:'La finalización del ciclo no amplía automáticamente tu ruta. Revisa el balance y las opciones habilitadas para continuar.'}
  } else {
    next={href:`/despega/a2/dia-${resumeDay}`,label:`Continuar día ${resumeDay}`,title:'Retoma una acción pendiente',description:'Continúa desde la primera misión que tienes pendiente. Al completarla, su registro se sumará a tu ciclo.'}
  }
  const cards=stages.map(stage=>{
    const allowed=stage.id==='A4'?radarAvailable:stage.id==='A1'?input.access.a1:onboardingComplete&&input.access.a2&&input.access[stage.id.toLowerCase() as keyof FlowInput['access']]
    const done=stage.id==='A1'?onboardingComplete:stage.id==='A2'?completedDays.length===90:stage.id==='A3'?input.a3RouteClosed:false
    const active=allowed&&(stage.id==='A4'?radarJourneyAvailable&&!personalPractice:stage.id==='A1'?!onboardingComplete:next.href.startsWith(`/despega/${stage.id.toLowerCase()}`))
    const state: FlowCardState=!allowed?'locked':done?'completed':active?'active':'available'
    const detail=stage.id==='A1'?(onboardingComplete?'Lectura y contexto revisados':'Informe al terminar la evaluación; C2 añade contexto para Tu Ruta')
      :stage.id==='A2'?`${cycleCompletedDays}/${activeHorizon} días del ciclo activo · ${completedDays.length} días registrados en total`
      :stage.id==='A3'?(personalPractice?'Opcional para tu objetivo personal; no bloquea Tu Ruta':input.a3RouteClosed?'Cierre de ruta registrado':modules.includes(checkpoint)?'Primer checkpoint registrado; continúa los módulos habilitados':'Primer checkpoint desde el Día 7 de A2')
      :a4QaAccess?'Acceso de prueba autorizado':radarAvailable?'Acceso respaldado por el cierre de A3':'Pendiente de cierre verificado de A3 y acceso autorizado'
    const carried=stage.id==='A3'&&personalPractice?'Puedes practicar si te resulta útil. Tu recorrido personal conserva sus propios entregables y no exige estos checkpoints.':stage.id==='A4'&&a4QaAccess?'Puedes revisar A4 durante esta prueba. Tu avance en A1, A2 y A3 conserva su estado real.':stage.carried
    const reportAvailable = input.profile.a1_cerebral_completed || input.profile.a1_test_completed || input.profile.onboarding_cerebral_completed
    return {...stage,state,detail,carried,href:allowed?(stage.id==='A1'&&!onboardingComplete&&!reportAvailable?onboardingPath:stage.href):null}
  })
  return {version:FLOW_VERSION,practicePath,onboardingPath,next,cards,completedDays,initialDays,activeHorizon,cycleCompletedDays,cycleProgress:Math.round(cycleCompletedDays/activeHorizon*100),initialProgress:Math.round(initialDays/30*100),resumeDay,checkpointPending,radarAvailable,a4QaAccess,completedStages:cards.filter(c=>c.state==='completed').length}
}
export type JourneyFlow = ReturnType<typeof buildJourneyFlow>
