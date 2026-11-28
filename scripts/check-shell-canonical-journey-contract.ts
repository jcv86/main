import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildJourneyFlow, type FlowInput } from '../lib/journey/flow'

function source(path: string): string {
  return readFileSync(join(process.cwd(), path), 'utf8')
}

const profile = {
  onboarding_conozcamonos_1_completed: true,
  a1_cerebral_intro_seen: true,
  a1_cerebral_completed: true,
  conozcamonos_2_completed: true,
  a1_report_seen: true,
  a2_intro_seen: true,
}

function flow(overrides: Partial<FlowInput>) {
  return buildJourneyFlow({
    profile,
    access: { a1: true, a2: true, a3: false, a4: false },
    currentModule: 'A2',
    highestA2DayUnlocked: 1,
    completedA2Days: [],
    completedA3Modules: [],
    a3RouteClosed: false,
    ...overrides,
  })
}

const extensionInput = {
  access: { a1: true, a2: true, a3: true, a4: false },
  currentModule: 'A3',
  completedA3Modules: ['career-mirror', 'value-mining-lab', 'cv-builder-studio', 'job-decoder'],
}
const afterDecoder = flow({ ...extensionInput, highestA2DayUnlocked: 35, completedA2Days: Array.from({ length: 34 }, (_, i) => i + 1) })
assert.equal(afterDecoder.next.href, '/despega/a2/dia-35')
assert.match(afterDecoder.next.label, /Validar checkpoint/)
const beforeArchitecture = flow({ ...extensionInput, highestA2DayUnlocked: 42, completedA2Days: Array.from({ length: 41 }, (_, i) => i + 1) })
assert.equal(beforeArchitecture.next.href, '/despega/a2/dia-42')
const architectureCheckpoint = flow({ ...extensionInput, highestA2DayUnlocked: 43, completedA2Days: Array.from({ length: 42 }, (_, i) => i + 1) })
assert.equal(architectureCheckpoint.next.href, '/despega/a2/dia-43')
assert.equal(architectureCheckpoint.next.title, 'Arquitectura de Respuestas')
assert.equal(architectureCheckpoint.next.pendingPracticeModule, 'answer-architecture')
const alreadyPracticed = flow({ ...extensionInput, highestA2DayUnlocked: 43, completedA2Days: Array.from({ length: 42 }, (_, i) => i + 1), completedA3Modules: [...extensionInput.completedA3Modules, 'module-5'] })
assert.equal(alreadyPracticed.next.pendingPracticeModule, undefined)
assert.match(alreadyPracticed.next.label, /Validar checkpoint/)

const baselinePending = flow({
  profile: {
    ...profile,
    a1_cerebral_completed: false,
    a1_report_seen: false,
    conozcamonos_2_completed: false,
    a2_intro_seen: false,
  },
  access: { a1: true, a2: false, a3: false, a4: false },
  currentModule: 'A1',
  outcomes: { a1BaselineCompleted: false, a1FollowUpCompleted: false },
})
assert.equal(baselinePending.next.href, '/despega/a1-outcome-baseline')

const followUpPending = flow({
  access: { a1: true, a2: true, a3: false, a4: false },
  currentModule: 'A1',
  outcomes: { a1BaselineCompleted: true, a1FollowUpCompleted: false },
})
assert.equal(followUpPending.next.href, '/despega/a1-outcome-follow-up')

const a2FollowUpPending = flow({
  access: { a1: true, a2: true, a3: true, a4: false },
  highestA2DayUnlocked: 30,
  completedA2Days: Array.from({ length: 30 }, (_, index) => index + 1),
  outcomes: { a1BaselineCompleted: true, a1FollowUpCompleted: true, a2BaselineCompleted: true, a2FollowUpCompleted: false, a3BaselineCompleted: false, a3FollowUpCompleted: false },
})
assert.equal(a2FollowUpPending.next.href, '/despega/a2-outcome-follow-up')

const a3FollowUpPending = flow({
  access: { a1: true, a2: true, a3: true, a4: true },
  currentModule: 'A4',
  highestA2DayUnlocked: 30,
  completedA2Days: Array.from({ length: 30 }, (_, index) => index + 1),
  completedA3Modules: ['career-mirror'],
  a3RouteClosed: true,
  outcomes: { a1BaselineCompleted: true, a1FollowUpCompleted: true, a2BaselineCompleted: false, a2FollowUpCompleted: false, a3BaselineCompleted: true, a3FollowUpCompleted: false },
})
assert.equal(a3FollowUpPending.next.href, '/despega/a3-outcome-follow-up')

const day7 = flow({
  access: { a1: true, a2: true, a3: true, a4: false },
  highestA2DayUnlocked: 7,
  completedA2Days: [1, 2, 3, 4, 5, 6],
})
assert.equal(day7.cards.find((card) => card.id === 'A1')?.state, 'completed')
assert.equal(day7.cards.find((card) => card.id === 'A2')?.state, 'available')
assert.equal(day7.cards.find((card) => card.id === 'A3')?.state, 'active')
assert.equal(day7.cards.find((card) => card.id === 'A4')?.state, 'locked')

const day30 = flow({
  access: { a1: true, a2: true, a3: true, a4: false },
  highestA2DayUnlocked: 30,
  completedA2Days: Array.from({ length: 30 }, (_, index) => index + 1),
  completedA3Modules: ['career-mirror'],
})
assert.equal(day30.cards.find((card) => card.id === 'A2')?.state, 'available')
assert.equal(day30.cards.find((card) => card.id === 'A3')?.state, 'active')
assert.equal(day30.cards.find((card) => card.id === 'A4')?.state, 'locked')

const a3Closed = flow({
  access: { a1: true, a2: true, a3: true, a4: true },
  currentModule: 'A4',
  highestA2DayUnlocked: 30,
  completedA2Days: Array.from({ length: 30 }, (_, index) => index + 1),
  completedA3Modules: ['career-mirror'],
  a3RouteClosed: true,
})
assert.equal(a3Closed.cards.find((card) => card.id === 'A3')?.state, 'completed')
assert.equal(a3Closed.cards.find((card) => card.id === 'A4')?.state, 'active')

// A declared personal goal must survive legacy A3 timestamps/current_module.
// Access remains unchanged: A3 is optional and A4 still requires its real closure.
for (const day of [7, 16, 27, 30, 60, 90]) {
  const personal = flow({
    profile: { ...profile, camino_foco: 'persona', camino_persona_active: true, camino_profesional_active: false },
    access: { a1: true, a2: true, a3: true, a4: false },
    currentModule: 'A3',
    highestA2DayUnlocked: day,
    horizonMetadata: { a2_horizon: day > 60 ? 90 : day > 30 ? 60 : 30 },
    completedA2Days: Array.from({ length: day - 1 }, (_, index) => index + 1),
    completedA3Modules: ['career-mirror'],
  })
  assert.equal(personal.practicePath, 'persona')
  assert.equal(personal.checkpointPending, false)
  assert.equal(personal.next.href, `/despega/a2/dia-${day}`)
  assert.equal(personal.cards.find((card) => card.id === 'A2')?.state, 'active')
  assert.equal(personal.cards.find((card) => card.id === 'A3')?.state, 'available')
  assert.match(personal.cards.find((card) => card.id === 'A3')!.detail, /Opcional/)
  assert.equal(personal.cards.find((card) => card.id === 'A4')?.state, 'locked')
}
const personalClosed = flow({
  profile: { ...profile, camino_foco: 'persona' },
  access: { a1: true, a2: true, a3: true, a4: true },
  currentModule: 'A4',
  highestA2DayUnlocked: 30,
  horizonMetadata: { a2_horizon: 30 },
  completedA2Days: Array.from({ length: 30 }, (_, index) => index + 1),
  a3RouteClosed: true,
})
assert.equal(personalClosed.next.href, '/despega/a2/resultados')
assert.equal(personalClosed.cards.find((card) => card.id === 'A4')?.state, 'available', 'Past A4 permission stays available without becoming the forced next step.')
const personalNeedsOnboarding = flow({ profile: { camino_foco: 'persona' }, access: { a1: true, a2: false, a3: false, a4: false } })
assert.equal(personalNeedsOnboarding.next.href, '/despega/conozcamonos-1', 'A personal goal never bypasses onboarding.')

const shell = source('components/layout/app-shell.tsx')
assert.match(source('app/despega/a4-base/page.tsx'), /redirect\('\/despega\/a4'\)/)
const oldMission = source('app/despega/a2/mision-90-dias/page.tsx')
assert.ok(oldMission.includes('router.push("/despega/a2")') && !oldMission.includes('/rest/assign-trainings'))
const welcome = source('app/despega/bienvenida/page.tsx')
assert.ok(welcome.includes('href="/despega"') && welcome.includes('href="/despega/a2"'))
assert.doesNotMatch(welcome, /href="\/despega\/(?:conocer|plan)"/)
const layout = source('app/despega/layout.tsx')
const service = source('lib/journey/service.ts')
const flowService = source('lib/journey/flow-service.ts')
const gamificationRoute = source('app/api/gamification/global/route.ts')
const gamificationSummary = source('lib/gamification/server-summary.ts')

assert.ok(shell.includes('flow.cards.find'))
assert.ok(!shell.includes('currentJourneyIndex'))
assert.ok(shell.includes("aria-disabled={currentRestrictedStage ? undefined : 'true'}"))
assert.ok(shell.includes("aria-current={currentRestrictedStage ? 'location' : undefined}"))
assert.ok(shell.includes("state === 'active' ? 'En curso'"))
assert.ok(layout.includes('const flow = await loadJourneyFlow(journey)'))
assert.ok(layout.includes('<AppShell flow={flow}>'))
assert.ok(service.includes('cache(async function getJourneyForCurrentUser()'))
assert.ok(flowService.includes('cache(async function loadJourneyFlow(journey: FlowJourney)'))

assert.ok(!shell.includes("localStorage.getItem('demo_user')"))
assert.ok(!shell.includes('Sesión de demostración'))
assert.ok(!shell.includes('(xpData.total_xp / xpData.xp_to_next_level)'))
assert.ok(shell.includes('xpData?.available === true'))
assert.ok(shell.includes('xpData.xp_progress_percent'))
assert.ok(gamificationRoute.includes('availability_reason'))
assert.ok(gamificationRoute.includes('xp_progress_percent: summary.xpProgressPercent'))
assert.ok(gamificationSummary.includes('const queryErrors = ['))
assert.ok(gamificationSummary.includes('xpProgressPercent'))

console.log(JSON.stringify({
  evidenceLevel: 'runtime_and_source_contract',
  scenarios: ['a1_baseline_pending', 'a1_follow_up_pending', 'a2_follow_up_pending', 'a3_follow_up_pending', 'day_7_checkpoint', 'day_30', 'a3_closed'],
  navigationStates: ['completed', 'active', 'available', 'locked'],
  lockedNavigation: false,
  duplicateJourneyReadWithinRequest: false,
  demoShellFallback: false,
  gamificationAvailabilityExplicit: true,
  gamificationProgressServerCanonical: true,
  gamificationQueryFailuresFailClosed: true,
}))
