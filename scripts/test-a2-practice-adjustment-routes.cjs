// Real route + real Supabase SDK, synthetic HTTP transport. No live RLS claim.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const ts = require('typescript')
const { createClient: sdkClient } = require('@supabase/supabase-js')
const adjustment = require('../lib/a2/practice-adjustment.ts')
const goals = require('../lib/a2/goal-plan.ts')
const goalContext = require('../lib/a2/goal-context.ts')
const USER = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const ID = '00000000-0000-4000-8000-000000000701'
const base = {
  requestId: ID, dayNumber: 3, outcome: 'could_not', barrier: 'time',
  retainedWork: 'Conservo mi primera observación.', nextAction: 'Practicaré diez minutos.', reviewDate: '2026-11-03',
  draft: { summary: 'Observé una reunión.', evidence: 'Esperé antes de responder.', reflection: 'Repetiré la pausa.', metrics: '', artifactUrl: '', completedInstructions: [0] },
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const tests = []
const test = (name, run) => tests.push({ name, run })
function harness(options = {}) {
  const rows = structuredClone(options.rows || []), writes = [], calls = [], pilotCalls = []
  let lost = false
  const transport = async (target, init = {}) => {
    const url = new URL(String(target))
    assert.equal(url.hostname, 'synthetic.invalid')
    if (url.pathname === '/rest/v1/rpc/resolve_pilot_access') {
      const args = JSON.parse(init.body)
      assert.deepEqual(args, { p_user_id: USER, p_claim_id: null })
      pilotCalls.push(args)
      if (options.pilotThrows) throw Error('PRIVATE_PILOT_DETAIL')
      if (options.pilotError) return json({ code: 'XX003', message: 'PRIVATE_PILOT_DETAIL' }, 500)
      return json(Object.hasOwn(options, 'pilotData') ? options.pilotData : [{ allowed: !options.noPilot, access_kind: 'invited', membership_id: ID }])
    }
    const table = url.pathname.slice('/rest/v1/'.length)
    assert.ok(['dtc_documents', 'canon_conozcamonos_1_responses', 'canon_conozcamonos_2_responses', 'a2_user_task_completions'].includes(table))
    calls.push({ method: init.method, params: [...url.searchParams] })
    if (init.method === 'POST') {
      if (options.writeError) return json({ code: 'XX001', message: 'PRIVATE_WRITE_DETAIL' }, 500)
      const row = JSON.parse(init.body)
      assert.equal(table, 'dtc_documents')
      assert.equal(row.user_id, USER)
      if (rows.some(existing => existing.id === row.id)) return json({ code: '23505', message: 'PRIVATE_DUPLICATE_DETAIL' }, 409)
      rows.push({ ...row, created_at: new Date(Date.UTC(2026, 10, 2, 12, 0, rows.length)).toISOString() }); writes.push(row)
      if (options.loseResponse && !lost) { lost = true; throw Error('PRIVATE_NETWORK_DETAIL') }
      return json(null, 201)
    }
    assert.equal(url.searchParams.get('user_id'), 'eq.' + USER)
    if (options.readError) return json({ code: 'XX002', message: 'PRIVATE_READ_DETAIL' }, 500)
    let selected = (table === 'dtc_documents' ? rows : options.tables?.[table] || []).filter(row => row.user_id === USER)
    if (url.searchParams.get('completed_at') === 'not.is.null') selected = selected.filter(row => row.completed_at != null)
    const order = (url.searchParams.get('order') || '').split(',').filter(Boolean)
    selected.sort((a,b) => {
      for (const term of order) {
        const [key,direction] = term.split('.')
        const cmp = typeof a[key] === 'number' ? a[key] - b[key] : String(a[key]).localeCompare(String(b[key]))
        if (cmp) return direction === 'desc' ? -cmp : cmp
      }
      return 0
    })
    for (const [key, value] of url.searchParams) {
      if (value.startsWith('eq.')) selected = selected.filter(row => String(row[key]) === value.slice(3))
      if (value.startsWith('gt.')) selected = selected.filter(row => row[key] > value.slice(3))
      if (value.startsWith('lt.')) selected = selected.filter(row => row[key] < value.slice(3))
      if (value.startsWith('lte.')) selected = selected.filter(row => row[key] <= Number(value.slice(4)))
      if (value.startsWith('in.(')) selected = selected.filter(row => value.slice(4,-1).split(',').includes(String(row[key])))
    }
    if (url.searchParams.has('limit')) selected = selected.slice(0, Number(url.searchParams.get('limit')))
    const columns = url.searchParams.get('select').split(',')
    return json(selected.map(row => Object.fromEntries(columns.map(column => {
      const [alias, field = alias] = column.split(':')
      return [alias, field.split('->').reduce((value, key) => value?.[key], row)]
    }))))
  }
  const client = sdkClient('https://synthetic.invalid', 'synthetic-public-key', { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: transport } })
  const dependencies = {
    'next/server': { NextResponse: { json: (body, init = {}) => new Response(JSON.stringify(body), { status: init.status || 200, headers: { 'Content-Type': 'application/json', ...init.headers } }) } },
    '@/lib/supabase/server': { createClient: async () => client, createAdminClient: () => client },
    '@/lib/auth/server-user': { resolveServerUser: async () => { if (options.authThrows) throw Error('PRIVATE_AUTH_DETAIL'); return options.anonymous ? null : { id: USER } } },
    '@/lib/journey/service': { getJourneyForCurrentUser: async () => ({ user: { id: options.wrongJourneyOwner ? OTHER : USER }, access: { a2: !options.beforeA2 } }) },
    '@/lib/a2/server-progress': { getA2ProgressSnapshot: async userId => { assert.equal(userId, USER); return { highestUnlockedDay: options.highestDay || 3 } } },
    '@/lib/a2/practice-adjustment': adjustment,
    '@/lib/a2/goal-context': goalContext,
    '@/lib/a2/conversation-log': require('../lib/a2/conversation-log.ts'),
    '@/lib/a2/server-conversations': require('../lib/a2/server-conversations.ts'),
    '@/lib/a2/goal-plan': goals,
    '@/lib/a2/goal-review': require('../lib/a2/goal-review.ts'),
    '@/lib/a2-missions-full': {},
    '@/lib/a3-checkpoint-map': {},
    '@/lib/a2/horizon': {},
    '@/lib/a2/practice-path': {},
    '@/lib/a2/server-practice-path': {},
    '@/lib/a2/day-submission': {},
    '@/lib/a2/specialized-day-validation': {},
    '@/lib/a2/day1-scoring': {},
  }
  const load = path => {
    const module = { exports: {} }
    const compiled = ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
    new Function('require', 'module', 'exports', compiled)(key => { assert.ok(Object.hasOwn(dependencies, key), key); return dependencies[key] }, module, module.exports)
    return module.exports
  }
  dependencies['@/lib/a2/api-access'] = load('lib/a2/api-access.ts')
  const route = load('app/api/a2/practice-adjustments/route.ts')
  const completeRoute = load('app/api/a2/complete-day/route.ts')
  const inspect = async response => {
    assert.match(response.headers.get('cache-control'), /private, no-store/)
    assert.equal(response.headers.get('vercel-cdn-cache-control'), 'no-store')
    const body = await response.json()
    assert.doesNotMatch(JSON.stringify(body), /PRIVATE_/)
    return { response, body }
  }
  return { rows, writes, calls, pilotCalls,
    post: async (value = base, headers = {}, raw) => inspect(await route.POST(new Request('https://synthetic.invalid/api/a2/practice-adjustments', { method: 'POST', headers: { origin: 'https://synthetic.invalid', 'content-type': 'application/json', ...headers }, body: raw ?? JSON.stringify(value) }))),
    evidence: async (day, source) => inspect(await route.GET(new Request('https://synthetic.invalid/api/a2/practice-adjustments?view=evidence&day=' + day + '&source=' + source))),
    conversations: async () => inspect(await route.GET(new Request('https://synthetic.invalid/api/a2/practice-adjustments?view=conversations'))),
    history: async () => inspect(await route.GET(new Request('https://synthetic.invalid/api/a2/practice-adjustments?view=history'))),
    agenda: async () => inspect(await route.GET(new Request('https://synthetic.invalid/api/a2/practice-adjustments?view=reviews'))),
    goal: async (day = 3, source = '') => inspect(await route.GET(new Request('https://synthetic.invalid/api/a2/practice-adjustments?view=goal&day=' + day + (source ? '&fromReview=' + source : '')))),
    get: async () => inspect(await route.GET(new Request('https://synthetic.invalid/api/a2/practice-adjustments?day=3'))),
    complete: () => completeRoute.POST(new Request('https://synthetic.invalid/api/a2/complete-day', { method: 'POST', headers: { origin: 'https://synthetic.invalid', 'content-type': 'application/json' }, body: JSON.stringify({ dayNumber: 1, submission: {} }) })),
  }
}
test('actual authorization precedes persistence', async () => {
  for (const [options, status] of [[{ anonymous: true }, 401], [{ beforeA2: true }, 403], [{ wrongJourneyOwner: true }, 403], [{ authThrows: true }, 500]]) {
    const h = harness(options)
    assert.equal((await h.post()).response.status, status)
    assert.equal(h.calls.length, 0)
  }
})
test('pilot is required even with prior A2 evidence; verification failures remain unavailable', async () => {
  for (const [options, status] of [[{ noPilot: true }, 403], [{ pilotError: true }, 503], [{ pilotThrows: true }, 503], [{ pilotData: [] }, 503], [{ pilotData: [{ allowed: 'true' }] }, 503], [{ pilotData: [{ allowed: true }, { allowed: true }] }, 503]]) {
    const h = harness(options)
    assert.equal((await h.post()).response.status, status)
    assert.equal((await h.get()).response.status, status)
    assert.equal(h.pilotCalls.length, 2)
    assert.equal(h.calls.length, 0)
    assert.equal(h.writes.length, 0)
  }
})
test('complete-day cannot bypass pilot or canonical A2 authorization at day one', async () => {
  for (const [options, status] of [[{ anonymous: true }, 401], [{ noPilot: true }, 403], [{ beforeA2: true }, 403], [{ wrongJourneyOwner: true }, 403], [{ pilotError: true }, 503]]) {
    const h = harness(options)
    const response = await h.complete()
    assert.equal(response.status, status)
    assert.doesNotMatch(JSON.stringify(await response.json()), /PRIVATE_/)
    assert.equal(h.calls.length, 0)
    assert.equal(h.writes.length, 0)
  }
})
test('origin, fetch site, MIME and encoding fail before any document call', async () => {
  for (const [headers, raw, status] of [
    [{ origin: '' }, undefined, 403], [{ origin: 'null' }, undefined, 403], [{ origin: 'https://other.invalid' }, undefined, 403],
    [{ 'sec-fetch-site': 'cross-site' }, undefined, 403], [{ 'sec-fetch-site': 'same-site' }, undefined, 403],
    [{ 'content-type': 'application/json-malicious' }, undefined, 415], [{ 'content-type': 'text/plain' }, undefined, 415],
    [{}, '{', 400], [{}, new Uint8Array([0xc3, 0x28]), 400], [{}, 'á'.repeat(40001), 413],
  ]) {
    const h = harness(); assert.equal((await h.post(base, headers, raw)).response.status, status); assert.equal(h.calls.length, 0)
  }
})
test('owner injection and locked days fail closed', async () => {
  const h = harness()
  assert.equal((await h.post({ ...base, user_id: OTHER })).response.status, 400)
  assert.equal((await h.post({ ...base, dayNumber: 4 })).response.status, 409)
  assert.equal(h.calls.length, 0)
})
test('NO PUDE and CAMBIAR keep drafts and return them from owner history', async () => {
  const h = harness()
  assert.equal((await h.post()).response.status, 200)
  assert.equal((await h.post({ ...base, requestId: '00000000-0000-4000-8000-000000000702', outcome: 'change', barrier: 'resources' })).response.status, 200)
  const { body } = await h.get()
  assert.equal(body.adjustments.length, 2)
  assert.deepEqual(body.adjustments[0].draft, base.draft)
  assert.deepEqual(body.adjustments[1].draft, base.draft)
  assert.equal(h.writes.length, 2)
  assert.ok(h.calls.every(call => call.method === 'GET' || call.method === 'POST'))
})
test('identical retry and lost response are idempotent', async () => {
  for (const options of [{}, { loseResponse: true }]) {
    const h = harness(options)
    assert.equal((await h.post()).response.status, options.loseResponse ? 500 : 200)
    assert.equal((await h.post()).response.status, 200)
    assert.equal(h.writes.length, 1)
  }
})
test('another owner collision reveals no content and never updates', async () => {
  const h = harness({ rows: [{ id: ID, user_id: OTHER, type: 'a2_practice_adjustment', related_day: 3, content: 'PRIVATE_FOREIGN_CONTENT' }] })
  assert.equal((await h.post()).response.status, 409)
  assert.equal((await h.get()).body.adjustments.length, 0)
  assert.equal(h.writes.length, 0)
})
test('same ID with changed content does not overwrite earlier work', async () => {
  const h = harness(); await h.post()
  assert.equal((await h.post({ ...base, retainedWork: 'Contenido nuevo.' })).response.status, 409)
  assert.equal(h.writes.length, 1)
  assert.equal(JSON.parse(h.rows[0].content).retainedWork, base.retainedWork)
})
test('persistence and history errors stay errors', async () => {
  const h = harness({ writeError: true, readError: true })
  assert.equal((await h.post()).response.status, 500)
  assert.equal((await h.get()).response.status, 500)
  assert.equal(h.writes.length, 0)
})
const plan = { expectedOwner: USER, requestId: '00000000-0000-4000-8000-000000000710', dayNumber: 3, outcome: 'plan', objective: 'Conseguir un ascenso', focus: 'promotion', nextAction: 'Reuniré dos logros del proyecto.', cue: 'Al terminar mi reunión de equipo.', evidence: 'Lista de logros con sus fuentes.', reviewDate: '2026-11-09' }
test('same progress, different goals and ambiguous language', async () => {
  assert.equal(goals.suggestFocus('Quiero ensayar una entrevista'), 'interview')
  assert.equal(goals.suggestFocus(plan.objective), 'promotion')
  assert.equal(goals.suggestFocus('Preparar entrevistas y lograr un ascenso'), 'other')
  assert.equal(goals.suggestFocus('No quiero cambiar de trabajo'), 'other')
  assert.equal(goals.suggestFocus(''), 'other')
  assert.notEqual(goals.GOAL_FOCUS.interview.evidence, goals.GOAL_FOCUS.promotion.evidence)
  assert.equal(goals.planFeedback({ nextAction:'Mejorar', cue:'Cuando pueda', evidence:'Sentirme mejor' }).length, 3)
  assert.deepEqual(goals.planFeedback(plan), [])
  assert.equal(goals.reviewLabel(plan.reviewDate, plan.reviewDate), 'Hoy toca revisar tu avance')
  assert.match(goals.reviewLabel(plan.reviewDate, '2026-11-10'), /pendiente/)
  assert.match(goals.reviewLabel(plan.reviewDate, '2026-11-08'), /Próxima revisión/)
})
test('only completed answers and real submitted evidence reach the goal workspace', async () => {
  const forms = { canon_conozcamonos_1_responses: [
    { user_id: USER, responses: { 4: 'Mi objetivo inicial' }, completed_at: '2026-11-01' },
    { user_id: OTHER, responses: { 4: 'PRIVATE_OTHER_GOAL' }, completed_at: '2026-11-04' },
  ], canon_conozcamonos_2_responses: [{ user_id: USER, completed_at: null, responses: { 1: 'PRIVATE_DRAFT' } }] }
  const h = harness({ tables: forms })
  assert.deepEqual((await h.goal()).body.declared, { text: 'Mi objetivo inicial', source: 'Conozcámonos 1' })
  forms.canon_conozcamonos_2_responses.push({ user_id: USER, completed_at: '2026-11-08', responses: { 1: 'Mi objetivo actual', 7: 'PRIVATE_BARRIERS' } })
  assert.equal((await h.goal()).body.declared.text, 'Mi objetivo actual')
  assert.equal((await h.goal()).body.result, null)
  forms.a2_user_task_completions = [{ user_id: USER, day: 3, submission: { evidence: 'Grabé un ensayo.', reflection: 'PRIVATE_REFLECTION' }, completed_at: '2026-11-09' }]
  assert.deepEqual((await h.goal()).body.result, { evidence: 'Grabé un ensayo.' })
  assert.equal(h.writes.length, 0)
})
test('plan survives reload and retry; latest adjustment overrides the prior action until revised', async () => {
  const h = harness()
  assert.equal((await h.post(plan)).response.status, 200)
  assert.equal((await h.post(plan)).response.status, 200)
  assert.equal(h.writes.length, 1)
  assert.equal((await h.post({ ...plan, expectedOwner: OTHER })).response.status, 409)
  assert.ok(!Object.hasOwn((await h.goal()).body.plan, 'expectedOwner'))
  assert.equal((await h.goal()).body.plan.cue, plan.cue)
  assert.equal((await h.get()).body.adjustments.length, 0)
  assert.equal((await h.post(base)).response.status, 200)
  const changed = (await h.goal()).body
  assert.deepEqual(changed.adjustment, { nextAction: base.nextAction, reviewDate: base.reviewDate, barrier: adjustment.A2_BARRIERS.time.label })
  assert.equal(changed.plan.objective, plan.objective)
  assert.ok(!JSON.stringify(changed).includes('completedInstructions'))
  assert.equal((await h.post({ ...plan, requestId: '00000000-0000-4000-8000-000000000711', cue: 'Mañana temprano.' })).response.status, 200)
  const revised = (await h.goal()).body
  assert.equal(revised.plan.cue, 'Mañana temprano.')
  assert.equal(revised.adjustment, null)
  assert.equal(revised.result, null)
})
test('a locked day, a private read failure, and incomplete plans never produce fake progress', async () => {
  for (const [options, expected] of [[{ anonymous: true }, 401], [{ noPilot:true },403], [{beforeA2:true},403], [{highestDay:2},409]]) {
    const h = harness(options)
    assert.equal((await h.goal()).response.status, expected)
    assert.equal((await h.post(plan)).response.status, expected)
    assert.equal(h.calls.length, 0)
  }
  const h = harness({ readError: true })
  assert.notEqual((await h.goal()).response.status, 200)
  for (const invalid of [{ evidence: ' ' }, { focus: 'invented' }, { reviewDate:'2026-02-30' }, { user_id: OTHER }]) {
    assert.equal((await h.post({ ...plan, ...invalid })).response.status, 400)
  }
  assert.equal(h.writes.length, 0)
})
const review = { outcome:'review', expectedOwner:USER, dayNumber:3, sourceId:plan.requestId, progress:'partial', observation:'Ensayé una de las dos respuestas.', nextStep:'Mañana grabaré la segunda.' }
test('reviews survive completed missions and disappear from the agenda only for the exact action reviewed', async () => {
  const h = harness({highestDay:7,tables:{a2_user_task_completions:[{user_id:USER,day:3,completed_at:'2026-11-09',submission:{evidence:'Mi ensayo.'}}]}})
  await h.post(plan)
  assert.deepEqual((await h.agenda()).body.items.map(i=>i.day),[3])
  const saved = await h.post(review)
  assert.equal(saved.response.status,200)
  assert.equal(saved.body.review.action, plan.nextAction)
  assert.equal((await h.post(review)).response.status,200)
  assert.equal((await h.post({...review, nextStep:'Otra decisión'})).response.status,409)
  assert.equal((await h.goal()).body.review.observation,review.observation)
  assert.deepEqual((await h.agenda()).body.items,[])
  assert.equal(h.writes.length,2)
  await h.post(base)
  assert.equal((await h.post(review)).response.status,409)
  assert.equal((await h.goal()).body.review,null)
  assert.equal((await h.goal()).body.previous[0].nextStep,review.nextStep)
  assert.deepEqual((await h.agenda()).body.items.map(i=>i.sourceId),[base.requestId])
  const foreign = harness({rows:h.rows.map(row=>({...row,user_id:OTHER}))})
  assert.deepEqual((await foreign.agenda()).body.items,[])
  assert.equal((await foreign.post(review)).response.status,409)
  assert.equal((await h.post({...review,dayNumber:8})).response.status,409)
  assert.equal((await h.post({...review,expectedOwner:OTHER})).response.status,409)
  assert.equal((await h.post({...review,sourceId:base.requestId,observation:' '})).response.status,400)
})
test('a reviewed action becomes an editable plan and keeps its original words after editing and retry', async () => {
  const h = harness({ highestDay: 7 })
  await h.post(plan)
  await h.post(base)
  const reviewed = { ...review, sourceId: base.requestId }
  assert.equal((await h.post(reviewed)).response.status, 200)
  const origin = { sourceId: base.requestId, dayNumber: 3, nextStep: reviewed.nextStep }
  assert.deepEqual((await h.goal(4)).body.suggestedStep, { ...origin, objective: plan.objective, focus: plan.focus })
  assert.equal(h.writes.length, 3)
  const follow = { ...plan, requestId: randomUUID(), dayNumber: 4, fromReview: base.requestId,
    nextAction: 'Grabaré la segunda respuesta y escucharé el resultado.', cue: 'Al terminar el desayuno.',
    reviewDate: '2026-12-01', evidence: 'Una grabación de 90 segundos.' }
  const saved = await h.post(follow)
  assert.equal(saved.response.status, 200)
  assert.deepEqual(saved.body.plan.origin, origin)
  assert.equal((await h.post({ ...follow, requestId: randomUUID() })).body.id, saved.body.id)
  assert.equal((await h.post({ ...follow, cue: 'Otra señal' })).response.status, 409)
  assert.equal((await h.goal(4)).body.plan.nextAction, follow.nextAction)
  assert.deepEqual((await h.agenda()).body.items.map(i => [i.day, i.date]), [[4, follow.reviewDate]])
  assert.equal((await h.goal(5)).body.suggestedStep, null)
  assert.deepEqual((await h.goal(5, base.requestId)).body.suggestedStep, { ...origin, objective: plan.objective, focus: plan.focus })
  const revised = await h.post({ ...plan, requestId: randomUUID(), dayNumber: 4, editOf: saved.body.id })
  assert.equal(revised.response.status, 200)
  assert.deepEqual(revised.body.plan.origin, origin)
  assert.equal(h.writes.length, 5)
  assert.equal((await h.goal(4)).body.result, null)
})
test('continuation requires an earlier own review and an available day', async () => {
  const h = harness({ highestDay: 6 })
  await h.post(plan)
  await h.post(review)
  const follow = { ...plan, requestId: randomUUID(), dayNumber: 4, fromReview: plan.requestId }
  for (const dayNumber of [2, 3, 7]) assert.equal((await h.post({ ...follow, dayNumber })).response.status, 409)
  assert.equal((await h.goal(4, 'invalid')).response.status, 400)
  for (const extra of [{ startEmpty: true }, { editOf: plan.requestId }, { origin: { nextStep: 'Inventado' } }]) {
    assert.equal((await h.post({ ...follow, ...extra })).response.status, 400)
  }
  const foreign = harness({ highestDay: 6, rows: h.rows.map(row => ({ ...row, user_id: OTHER })) })
  assert.equal((await foreign.goal(4, plan.requestId)).body.suggestedStep, null)
  assert.equal((await foreign.post(follow)).response.status, 409)
  const closed = harness({ highestDay: 6, rows: h.rows, tables: { a2_user_task_completions: [{ user_id: USER, day: 4, completed_at: '2026-11-03' }] } })
  assert.equal((await closed.goal(4)).body.suggestedStep, null)
  assert.equal((await closed.post(follow)).response.status, 409)
  assert.equal((await h.post({ ...base, dayNumber: 4 })).response.status, 200)
  assert.equal((await h.post(follow)).response.status, 409)
  assert.equal(h.writes.length, 3)
})
test('concurrent first plans for a day converge to one saved choice', async () => {
  const h = harness({ highestDay: 6 })
  const secondId = randomUUID()
  for (const [dayNumber, requestId] of [[2, plan.requestId], [3, secondId]]) {
    assert.equal((await h.post({ ...plan, dayNumber, requestId })).response.status, 200)
    assert.equal((await h.post({ ...review, dayNumber, sourceId: requestId })).response.status, 200)
  }
  const results = await Promise.all([plan.requestId, secondId].map(fromReview => h.post({
    ...plan, dayNumber: 4, requestId: randomUUID(), fromReview,
  })))
  assert.deepEqual(results.map(result => result.response.status).sort(), [200, 409])
  assert.equal(h.rows.filter(row => row.related_day === 4).length, 1)
})
test('agenda includes older days beyond a full metadata page and skips locked days and other owners',async()=>{
  const row = (i,day,date) => ({id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'), type:'a2_goal_plan',user_id:USER, related_day:day,
    created_at:new Date(Date.UTC(2026,0,1,0,0,i)).toISOString(),content:JSON.stringify(goals.goalPlanContent({...plan,dayNumber:day,reviewDate:date}))})
  const rows = Array.from({length:207},(_,i)=>row(i+1,1,'2026-11-30')).concat(row(209,3,'2026-11-05'),row(210,7,'2026-11-02'))
  const h = harness({highestDay:5,rows})
  const list = (await h.agenda()).body.items
  assert.deepEqual(list.map(i=>i.day),[3,1])
  assert.equal(list[1].sourceId,rows[206].id)
  const history = (await h.history()).body.entries
  assert.deepEqual(history.map(entry => entry.day), [3, 1])
  assert.equal(history[1].sourceId, rows[206].id)
  assert.equal(h.writes.length,0)
})
test('history joins the latest action, its exact review and the latest completed mission evidence', async () => {
  const h = harness({ highestDay: 4, tables: { a2_user_task_completions: [
    { user_id: USER, day: 3, completed_at: '2026-11-03', submission: { evidence: 'old evidence' } },
    { user_id: USER, day: 3, completed_at: '2026-11-09', submission: { evidence: 'Grabé el ensayo.', reflection: 'PRIVATE_REFLECTION' } },
    { user_id: USER, day: 4, completed_at: null, submission: { evidence: 'PRIVATE_DRAFT' } },
    { user_id: OTHER, day: 3, completed_at: '2026-11-12', submission: { evidence: 'PRIVATE_OTHER' } },
  ] } })
  await h.post(plan)
  await h.post(review)
  await h.post({ ...base, retainedWork: 'Borrador conservado de prueba.' })
  const follow = { ...plan, requestId: randomUUID(), dayNumber: 4, objective: 'Preparar mi entrevista', evidence: 'Evidencia que aún no existe.' }
  await h.post(follow)
  const before = (await h.history()).body.entries
  assert.deepEqual(before.map(entry => entry.day), [4, 3])
  assert.doesNotMatch(JSON.stringify(before), /Borrador conservado de prueba|Evidencia que aún no existe|Observé una reunión/)
  assert.equal(before[0].objective, follow.objective)
  assert.equal(before[0].evidence, null)
  assert.equal(before[1].action, base.nextAction)
  assert.equal(before[1].objective, plan.objective)
  assert.equal(before[1].review, null)
  assert.equal(before[1].evidence, 'Grabé el ensayo.')
  await h.post({ ...review, sourceId: base.requestId, progress: 'blocked', nextStep: 'Lo intentaré después de la reunión.' })
  assert.deepEqual((await h.history()).body.entries[1].review, { progress: 'blocked', observation: review.observation, nextStep: 'Lo intentaré después de la reunión.' })
  assert.equal(h.writes.length, 5)
})
test('history handles missing objectives and excludes foreign, locked and inaccessible practices', async () => {
  const h = harness({ highestDay: 6 })
  await h.post(base)
  await h.post({ ...plan, dayNumber: 6 })
  const latest = await h.history()
  assert.equal(latest.response.status, 200)
  assert.equal(latest.body.entries[1].objective, null)
  const narrow = harness({ rows: h.rows, highestDay: 3 })
  assert.deepEqual((await narrow.history()).body.entries.map(entry => entry.day), [3])
  assert.deepEqual((await harness({ rows: h.rows.map(row => ({ ...row, user_id: OTHER })) }).history()).body.entries, [])
  for (const [options, status] of [[{anonymous: true}, 401], [{noPilot:true}, 403], [{beforeA2:true}, 403], [{wrongJourneyOwner:true}, 403]]) {
    const blocked = harness(options)
    assert.equal((await blocked.history()).response.status, status)
    assert.equal(blocked.calls.length, 0)
  }
  assert.equal((await harness({readError:true}).history()).response.status, 500)
  assert.equal(narrow.writes.length, 0)
})
test('rehearsal reads the full submitted evidence for the exact current action and owner', async () => {
  const evidence = 'Observé cómo se tomaba la decisión. '.repeat(12) + 'Conservo el dato de cierre.'
  const tables = { a2_user_task_completions: [
    { user_id: USER, day: 3, completed_at: '2026-11-08', submission: { evidence, reflection: 'PRIVATE_REFLECTION' } },
    { user_id: OTHER, day: 3, completed_at: '2026-11-10', submission: { evidence: 'PRIVATE_FOREIGN' } },
  ] }
  const h = harness({ tables })
  await h.post(plan)
  const row = (await h.history()).body.entries[0]
  assert.ok(row.evidence.length < evidence.length)
  assert.deepEqual((await h.evidence(3, row.sourceId)).body, { owner: USER, day: 3, sourceId: row.sourceId, focus: plan.focus, objective: plan.objective, evidence })
  assert.equal((await h.evidence(4, row.sourceId)).response.status, 409)
  assert.equal((await h.evidence(3, 'bad')).response.status, 400)
  assert.equal((await h.evidence(2, row.sourceId)).response.status, 404)
  await h.post(base)
  assert.equal((await h.evidence(3, row.sourceId)).response.status, 404)
  assert.equal((await h.evidence(3, base.requestId)).body.focus, plan.focus)
  assert.equal((await harness({ tables, rows: h.rows.map(r => ({ ...r, user_id: OTHER })) }).evidence(3, base.requestId)).response.status, 404)
  assert.equal((await harness({ rows: h.rows }).evidence(3, base.requestId)).response.status, 404)
  assert.equal((await harness({ tables, rows:h.rows, beforeA2:true }).evidence(3, base.requestId)).response.status, 403)
  assert.equal(h.writes.length, 2)
})
const encounter = { outcome:'conversation', expectedOwner:USER, requestId:randomUUID(), timeZone:'America/Santiago',
  dayNumber:3, sourceId:plan.requestId, kind:'promotion', happenedOn:'2025-11-01', note:'Acordamos revisar el alcance del cargo.',
  followUp:{action:'Enviar el resumen de responsabilidades.', date:'2025-11-10'} }
const evidenceTable = { a2_user_task_completions:[{user_id:USER, day:3, completed_at:'2025-10-29', submission:{ evidence:'Mi ficha de logros.', reflection:'PRIVATE_REFLECTION' }}] }
test('real conversation and follow-up survive retries, source changes and concurrent closure', async () => {
  const h = harness({ tables:evidenceTable })
  await h.post(plan)
  assert.deepEqual((await h.conversations()).body.entries, [])
  assert.equal((await h.post(encounter)).response.status,200)
  await h.post(base)
  assert.equal((await h.post(encounter)).response.status,200)
  assert.equal((await h.post({...encounter, note:'Distinto acuerdo'})).response.status,409)
  assert.equal((await h.post({...encounter, requestId:randomUUID()})).response.status,409)
  const [entry] = (await h.conversations()).body.entries
  assert.equal(entry.id,encounter.requestId)
  assert.equal(entry.objective,plan.objective)
  assert.equal(entry.closed,null)
  const close = {outcome:'followup',expectedOwner:USER,dayNumber:3,conversationId:entry.id,note:'Envié el resumen.'}
  const competing = {...close,note:'Se postergó la entrega.'}
  const responses = await Promise.all([h.post(close), h.post(competing)])
  assert.deepEqual(responses.map(v=>v.response.status).sort(), [200,409])
  const winner = responses[0].response.status === 200 ? close : competing
  assert.equal((await h.post(winner)).response.status,200)
  const final = (await h.conversations()).body.entries
  assert.equal(final.length,1)
  assert.equal(final[0].closed.note,winner.note)
  assert.deepEqual(final[0].followUp,encounter.followUp)
  assert.equal(h.writes.length,4)
})
test('conversations require a past or current date, own evidence and an actual follow-up to close', async () => {
  const h = harness({tables:evidenceTable})
  await h.post(plan)
  for (const change of [{happenedOn:'2999-01-01',followUp:null},{happenedOn:'2025-02-30'},{timeZone:'Invalid/Zone'},{note:' '},
    {followUp:{action:'Llamar',date:'2025-10-30'}},{followUp:{action:'',date:'2025-11-10'}},{objective:'Inventado'}]) {
    assert.equal((await h.post({...encounter,...change})).response.status,400)
  }
  assert.equal((await h.post({...encounter,expectedOwner:OTHER})).response.status,409)
  assert.equal((await h.post({...encounter,dayNumber:4})).response.status,409)
  assert.equal((await harness({rows:h.rows}).post(encounter)).response.status,409)
  assert.equal((await h.post({...encounter,followUp:null})).response.status,200)
  const close = {outcome:'followup',expectedOwner:USER,dayNumber:3,conversationId:encounter.requestId,note:'Cerrado.'}
  assert.equal((await h.post(close)).response.status,409)
  const foreign = harness({rows:h.rows.map(row=>({...row,user_id:OTHER})),tables:evidenceTable})
  assert.deepEqual((await foreign.conversations()).body.entries,[])
  assert.equal((await foreign.post(close)).response.status,409)
  assert.equal((await foreign.post(encounter)).response.status,409)
  assert.equal((await harness({noPilot:true}).conversations()).response.status,403)
  assert.equal((await harness({anonymous:true}).conversations()).response.status,401)
})
test('the conversation register includes later pages while omitting locked days', async () => {
  const model = require('../lib/a2/conversation-log.ts')
  const rows = Array.from({length:112},(_,i)=>({id:randomUUID(), user_id:USER, type:'a2_conversation',
    related_day:i===0 ? 7 : 3, content:JSON.stringify(model.conversationContent({...encounter,dayNumber:i===0 ? 7 : 3},plan.objective))}))
  const h = harness({rows, highestDay:5})
  const result = (await h.conversations()).body
  assert.equal(result.entries.length,111)
  assert.equal(new Set(result.entries.map(i=>i.id)).size,111)
  assert.ok(result.entries.every(i=>i.dayNumber===3))
  assert.equal(h.writes.length,0)
})
;(async () => { for (const { name, run } of tests) { await run() } console.log(JSON.stringify({ evidenceLevel: 'real_route_and_sdk_synthetic_http', tests: tests.length, beforeA2Denied: true, ownerHistoryRestoresDraft: true, idempotentAppendOnly: true, liveAuthOrRls: false })) })().catch(error => { console.error(error); process.exitCode = 1 })
