import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = path => readFileSync(path, 'utf8')
const panel = source('components/journey/journey-flow-panel.tsx')
const next = source('components/journey/journey-next-step.tsx')
const dashboard = source('app/despega/dashboard/page.tsx')
const recorrido = source('app/despega/recorrido/page.tsx')

for (const page of [dashboard, recorrido]) {
  assert.match(page, /getJourneyForCurrentUser\(\)/)
  assert.match(page, /loadJourneyFlow\(journey\)/)
  assert.match(page, /<PageContainer>/)
  assert.match(page, /<JourneyFlowPanel flow=\{flow\}/)
}
for (const required of ['<PageStack', '<PageHeader', '<JourneyNextStep flow={flow}', 'card.state', 'card.href &&',
  'C1_START', '/despega/career-identity', '/despega/reporte-integral']) {
  assert.ok(panel.includes(required), 'Missing shared workspace feature: ' + required)
}
assert.match(next, /href=\{next.href\} data-next-step/)
assert.match(next, /value=\{cycleProgress\}/)
assert.match(next, /Tu siguiente acción/)
assert.equal((panel + next).match(/data-next-step/g)?.length, 1)
for (const page of [dashboard, panel, next]) {
  assert.doesNotMatch(page.replaceAll(/shadow-\[var\(--dtc-shadow-[^)]+\)\]/g, ''), /<main\b|max-w-(?:5xl|6xl|7xl)\b|style=\{\{|bg-black\b|bg-purple-|shadow-(?:sm|md|lg|xl|2xl)\b/)
}
console.log('Dashboard and installed journey share navigation, status, reports and a single primary action.')
