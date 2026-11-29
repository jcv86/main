import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { captureUiJsonResponse } from './closure-response.mjs'

/** HTTP/SQL acceptance only: no live vacancies, external search or scoring services. */
export async function verifySavedObjective({ page, secondPage, api, db, alpha, beta, alphaClient, betaClient, record }) {
  const path = '/api/a4/search-intents'
  const initial = await api(page,'GET',undefined,path)
  assert.equal(initial.status,200)
  assert.deepEqual(initial.body.intents,[])
  assert.ok(initial.cache.includes('private') && initial.cache.includes('no-store'))
  const objective = {
    name:'Objetivo sintético de aceptación',targetRoles:['Analista de datos'],
    functionalAreas:['Tecnología, Datos y Producto'],objectiveStage:'specific',breadth:'related',
    locations:['Metropolitana'],locationPreference:'selected',workModes:['hybrid'],
    industries:['Tecnología'],excludedIndustries:['Minería'],unknownIndustryPolicy:'exclude',
    seniorityMin:'junior',salaryMinClp:900000,employmentTypes:['Jornada completa'],languages:['Español'],
    isPrimary:true,expectedRevision:null,
  }
  const created = await api(page,'POST',objective,path)
  assert.equal(created.status,201,'Real objective writer must confirm creation')
  const original = created.body.intent
  assert.ok(original.id && original.updated_at)
  assert.deepEqual(original.target_roles,objective.targetRoles)
  assert.deepEqual(original.functional_areas,objective.functionalAreas)
  assert.deepEqual(original.industries,objective.industries)
  assert.deepEqual(original.excluded_industries,objective.excludedIndustries)
  assert.equal(original.location_preference,'selected')
  assert.equal(original.unknown_industry_policy,'exclude')

  await page.reload()
  const [firstRead,secondRead] = await Promise.all([
    api(page,'GET',undefined,path),api(secondPage,'GET',undefined,path),
  ])
  for (const result of [firstRead,secondRead]) {
    assert.equal(result.status,200)
    assert.equal(result.body.intents.length,1)
    assert.deepEqual(result.body.intents[0],original,'Both real sessions must recover the saved objective')
  }
  record('objective_actual_api_save_reload_read_across_two_auth_sessions')

  const own = await alphaClient.from('career_search_intents').select('id,user_id').eq('id',original.id)
  assert.equal(own.error,null); assert.equal(own.data.length,1)
  assert.equal(own.data[0].user_id,alpha.id)
  const other = await betaClient.from('career_search_intents').select('id,target_roles').eq('user_id',alpha.id)
  assert.equal(other.error,null); assert.deepEqual(other.data,[])
  const reassignment = await alphaClient.from('career_search_intents').update({user_id:beta.id}).eq('id',original.id)
  assert.equal(reassignment.error?.code,'42501','Owner WITH CHECK must reject reassignment')
  const foreignInsert = await betaClient.from('career_search_intents').insert({
    id:randomUUID(),user_id:alpha.id,target_roles:['Analista sintético'],locations:[],work_modes:[],
    location_preference:'unspecified',is_primary:false,
  })
  assert.equal(foreignInsert.error?.code,'42501','Authenticated user must not write another owner objective')
  record('objective_real_owner_rls_read_and_with_check_boundary')

  const revision = {id:original.id,updatedAt:original.updated_at}
  // Keep advanced preferences omitted to prove that a normal edit retains them.
  const {seniorityMin,salaryMinClp,employmentTypes,languages,...baseEdit} = objective
  const edits = [
    {...baseEdit,targetRoles:['Ingeniero de datos'],expectedRevision:revision},
    {...baseEdit,targetRoles:['Desarrollador de software'],expectedRevision:revision},
  ]
  const concurrent = await Promise.all([
    api(page,'POST',edits[0],path),api(secondPage,'POST',edits[1],path),
  ])
  assert.deepEqual(concurrent.map(result=>result.status).sort(),[200,409], 'One actual concurrent update wins; the stale revision must conflict')
  const winner = concurrent.find(result=>result.status===200).body.intent
  const conflict = concurrent.find(result=>result.status===409)
  assert.equal(conflict.body.code,'search_conflict')
  assert.equal(winner.id,original.id)
  assert.notEqual(winner.updated_at,original.updated_at)
  assert.equal(winner.seniority_min,seniorityMin)
  assert.equal(winner.salary_min_clp,salaryMinClp)
  assert.deepEqual(winner.employment_types,employmentTypes)
  assert.deepEqual(winner.languages,languages)
  const recovered = await api(secondPage,'GET',undefined,path)
  assert.equal(recovered.status,200)
  assert.deepEqual(recovered.body.intents,[winner])
  const stored = await db.query('select id,target_roles,updated_at,is_primary,is_active,user_id from public.career_search_intents where user_id=$1',[alpha.id])
  assert.equal(stored.rowCount,1)
  assert.equal(stored.rows[0].id,original.id)
  assert.deepEqual(stored.rows[0].target_roles,winner.target_roles)
  assert.equal(stored.rows[0].is_primary,true)
  assert.equal(stored.rows[0].is_active,true)
  assert.equal(stored.rows[0].user_id,alpha.id)
  record('objective_actual_concurrent_compare_and_swap_409_single_primary_advanced_fields_retained')
}

/** A pilot user can declare an objective without unlocking or consulting the Radar. */
export async function verifyEarlyObjective({ page, base, api, db, user, visual, record }) {
  const endpoint = '/api/career/objective'
  const profileBefore = await db.query(`select a2_intro_seen,a3_unlocked,a4_unlocked,camino_foco,
    camino_persona_active,camino_profesional_active from public.despega_user_profiles where user_id=$1`,[user.id])
  const stateBefore = await db.query(`select current_module,current_a2_day,highest_a2_day_unlocked,
    a3_unlocked_at,a4_unlocked_at,version from public.despega_journey_state where user_id=$1`,[user.id])
  assert.equal(profileBefore.rows[0].camino_foco,'persona')
  assert.equal(profileBefore.rows[0].a2_intro_seen,false)
  const a2Access = await api(page,'GET',undefined,'/api/journey/module-access?module=A2')
  assert.equal(a2Access.status,200); assert.equal(a2Access.body.canAccess,false)
  const completionBefore = await db.query('select count(*)::int as records from public.a2_user_task_completions where user_id=$1',[user.id])
  const deniedCompletion = await api(page,'POST',{dayNumber:1,submission:{
    summary:'Ejemplo sintético propio.',evidence:'Una observación concreta.',reflection:'Próximo intento.',
    metrics:'',artifactUrl:'',completedInstructions:[0,1,2],
  }},'/api/a2/complete-day')
  const deniedAdjustment = await api(page,'POST',{
    requestId:randomUUID(),dayNumber:1,outcome:'could_not',barrier:'time',
    retainedWork:'Conservo una observación.',nextAction:'Practicaré diez minutos.',reviewDate:'2026-11-03',
  },'/api/a2/practice-adjustments')
  for (const result of [deniedCompletion,deniedAdjustment]) {
    assert.equal(result.status,403,'An authenticated pilot without A2 entry cannot write practice evidence')
    assert.match(result.body.error,/^Completa tu punto de partida antes de guardar/,'The canonical A2 guard must be the rejection reason')
    assert.ok(result.cache?.includes('private') && result.cache?.includes('no-store'))
  }
  assert.deepEqual((await db.query('select count(*)::int as records from public.a2_user_task_completions where user_id=$1',[user.id])).rows,completionBefore.rows)
  record('actual_a2_complete_day_and_adjustment_reject_before_canonical_a2_access')
  const priorAccess = await api(page,'GET',undefined,'/api/journey/module-access?module=A4')
  assert.equal(priorAccess.status,200); assert.equal(priorAccess.body.canAccess,false)
  assert.equal((await api(page,'GET',undefined,'/api/a4/opportunities/catalog')).status,403)
  const requests = []
  let writes = 0
  const observe = request => {
    const url = new URL(request.url())
    if (url.pathname.startsWith('/api/a4/opportunities/')) requests.push(url.pathname)
    if (url.pathname === endpoint && request.method()==='POST') writes += 1
  }
  page.on('request',observe)
  try {
    const read = captureUiJsonResponse(page, request => new URL(request.url()).pathname===endpoint && request.method()==='GET', {afterNavigation:true})
    await page.goto(base+'/despega/objetivo-laboral')
    assert.equal((await read).status,200)
    await page.getByRole('heading',{name:'Tu próximo paso laboral',exact:true}).waitFor()
    await page.getByRole('button',{name:'Guardar mi objetivo',exact:true}).waitFor()
    assert.equal(await page.getByRole('button',{name:'Ver ofertas',exact:true}).count(),0)

    const specific = page.getByRole('radio',{name:'Sé qué trabajo busco',exact:true})
    await specific.focus(); await page.keyboard.press('Space')
    const role = page.getByLabel('¿Qué cargo te gustaría conseguir?',{exact:true})
    await role.fill('Analista de datos'); await role.press('Enter')
    await page.getByRole('button',{name:'Quitar Analista de datos',exact:true}).waitFor()
    const area = page.getByRole('button',{name:'Tecnología, Datos y Producto',exact:true})
    await area.focus(); await page.keyboard.press('Space')
    assert.equal(await area.getAttribute('aria-pressed'),'true')
    await page.getByLabel('Agregar rubro de interés',{exact:true}).selectOption('Tecnología')
    const regions = page.getByText('Elegir regiones',{exact:true})
    await regions.focus(); await page.keyboard.press('Enter')
    const metropolitan = page.getByRole('checkbox',{name:'Metropolitana',exact:true})
    await metropolitan.focus(); await page.keyboard.press('Space')
    const hybrid = page.getByRole('checkbox',{name:'Híbrido',exact:true})
    await hybrid.focus(); await page.keyboard.press('Space')
    // Inspect the actual exclusion checkboxes too, without changing preferences.
    const additional = page.getByText('Preferencias adicionales de rubro',{exact:true})
    await additional.focus(); await page.keyboard.press('Enter')
    await visual(page,'early-objective-form')

    const savedResponse = captureUiJsonResponse(page, request => new URL(request.url()).pathname===endpoint && request.method()==='POST')
    const save = page.getByRole('button',{name:'Guardar mi objetivo',exact:true})
    await save.focus(); await page.keyboard.press('Enter')
    const saved = await savedResponse
    assert.equal(saved.status,201)
    const intent = saved.body.intent
    assert.deepEqual(intent.target_roles,['Analista de datos'])
    assert.deepEqual(intent.functional_areas,['Tecnología, Datos y Producto'])
    assert.deepEqual(intent.industries,['Tecnología'])
    assert.deepEqual(intent.locations,['Metropolitana'])
    assert.deepEqual(intent.work_modes,['hybrid'])
    assert.equal(intent.objective_stage,'specific')
    const summary = page.getByRole('list',{name:'Resumen del objetivo guardado',exact:true})
    await summary.waitFor()
    assert.ok((await summary.innerText()).includes('Cargo: Analista de datos'))
    assert.equal(new URL(page.url()).pathname,'/despega/objetivo-laboral')

    const restored = captureUiJsonResponse(page, request => new URL(request.url()).pathname===endpoint && request.method()==='GET', {afterNavigation:true})
    await page.reload()
    const restoreResponse = await restored
    assert.equal(restoreResponse.status,200)
    const restoredBody = restoreResponse.body
    assert.equal(restoredBody.intents.length,1)
    assert.deepEqual(restoredBody.intents[0],intent)
    await summary.waitFor()
    for (const text of ['Cargo: Analista de datos','Área: Tecnología, Datos y Producto','Rubro: Tecnología','Metropolitana','Híbrido']) {
      assert.equal(await summary.getByText(text,{exact:true}).isVisible(),true)
    }
    await visual(page,'early-objective-restored')
    const continuation = page.getByRole('link',{name:'Continuar mi recorrido',exact:true})
    await continuation.focus(); await page.keyboard.press('Enter')
    await page.waitForURL(url=>url.pathname==='/despega/recorrido')
    await page.getByRole('heading',{name:'Mi recorrido',level:1,exact:true}).waitFor()
    assert.equal(writes,1,'Reload and continuation must not save another objective')
    assert.deepEqual(requests,[],'Early objective UI must not query the A4 catalog or matching endpoints')
  } finally { page.off('request',observe) }

  const currentAccess = await api(page,'GET',undefined,'/api/journey/module-access?module=A4')
  assert.equal(currentAccess.status,200); assert.equal(currentAccess.body.canAccess,false)
  assert.equal((await api(page,'GET',undefined,'/api/a4/opportunities/catalog')).status,403)
  const profileAfter = await db.query(`select a2_intro_seen,a3_unlocked,a4_unlocked,camino_foco,
    camino_persona_active,camino_profesional_active from public.despega_user_profiles where user_id=$1`,[user.id])
  const stateAfter = await db.query(`select current_module,current_a2_day,highest_a2_day_unlocked,
    a3_unlocked_at,a4_unlocked_at,version from public.despega_journey_state where user_id=$1`,[user.id])
  assert.deepEqual(profileAfter.rows,profileBefore.rows)
  assert.deepEqual(stateAfter.rows,stateBefore.rows)
  const persisted = await db.query('select count(*)::int as records from public.career_search_intents where user_id=$1',[user.id])
  assert.equal(persisted.rows[0].records,1)
  record('early_objective_keyboard_save_reload_summary_continue_without_catalog_or_journey_unlock')
}

/** Alpha's existing fixture has a pending day 43 and six weeks of prior evidence. */
export async function verifyPracticeGoal({ page, base, api, betaClient, db, record }) {
  await page.goto(base + '/despega/recorrido')
  const card = page.getByRole('region', { name: 'Mi objetivo para el día 43' })
  await card.getByRole('link', { name: 'Preparar mi acción en la práctica' }).click()
  await page.waitForURL('**/a2/dia-43#mi-plan')
  await card.getByRole('button', { name: 'Preparar mi acción', exact: true }).click()
  await card.getByLabel('¿A qué objetivo quieres dedicar esta práctica?').fill('Pedir un ascenso en mi equipo.')
  await card.getByLabel('¿Qué quieres trabajar hoy?').selectOption('promotion')
  await card.getByLabel('¿Qué harás tú?').fill('Prepararé dos logros para conversar con mi jefatura.')
  await card.getByLabel('¿En qué momento o situación lo harás?').fill('Después de la reunión semanal.')
  await card.getByLabel('¿Qué evidencia mirarás para saber si avanzaste?').fill('Una ficha con dos logros y sus fuentes.')
  await card.getByLabel('¿Qué día revisarás el resultado?').fill('2026-12-10')
  await card.getByRole('button', { name: 'Guardar mi plan' }).click()
  await card.getByText('Plan guardado en tu cuenta.').waitFor()
  await page.goto(base + '/despega/recorrido')
  await card.getByText('Una ficha con dos logros y sus fuentes.', { exact: true }).waitFor()
  const saved = await api(page,'GET',undefined,'/api/a2/practice-adjustments?view=goal&day=43')
  assert.equal(saved.status,200)
  assert.equal(saved.body.plan.focus,'promotion')
  assert.equal(saved.body.result,null)
  const foreign = await betaClient.from('dtc_documents').select('id').eq('user_id',saved.body.owner).eq('type','a2_goal_plan')
  assert.ifError(foreign.error)
  assert.deepEqual(foreign.data,[])
  const change = await api(page,'POST',{
    requestId:randomUUID(),dayNumber:43,outcome:'change',barrier:'time',
    retainedWork:'Ya elegí el proyecto.',nextAction:'Documentaré un solo logro antes del jueves.',reviewDate:'2020-12-11',
  },'/api/a2/practice-adjustments')
  assert.equal(change.status,200)
  await page.reload()
  await card.getByText('Documentaré un solo logro antes del jueves.',{exact:true}).waitFor()
  assert.equal(await card.getByText('Acción que ajustaste',{exact:true}).count(),1)
  record('authored_goal_real_ui_save_reload_adjustment_and_owner_isolation')
  // Advance the disposable journey fixture. The review must remain available across mission boundaries.
  await db.query("insert into public.a2_user_task_completions(user_id,day,mission_type,submission,validation_status,completed_at) values($1,43,'closure_fixture',$2,'legacy',now())",
    [saved.body.owner,{ evidence:'Preparé una ficha del proyecto.' }])
  await db.query('update public.despega_journey_state set current_a2_day=44,highest_a2_day_unlocked=44 where user_id=$1',[saved.body.owner])
  await page.reload()
  await page.getByRole('heading',{name:'Mi objetivo para el día 44'}).waitFor()
  const agenda = page.getByRole('region',{name:'Mis revisiones'})
  const reviewAction = agenda.getByRole('button',{name:'Revisar la acción del día 43'})
  await reviewAction.click()
  await card.getByLabel('Avancé en parte',{exact:true}).check()
  await card.getByLabel('¿Qué parte lograste y qué quedó pendiente?').fill('Documenté el primer logro y me falta contrastar el segundo.')
  await card.getByLabel('¿Qué harás después?').fill('Pediré el dato pendiente el jueves.')
  await card.getByRole('button',{name:'Guardar mi revisión'}).click()
  await card.getByText('Revisión guardada en tu cuenta.').waitFor()
  await reviewAction.waitFor({state:'detached'})
  await page.reload()
  await page.getByLabel('Consultar el objetivo de una práctica').selectOption('43')
  await card.getByText('Pediré el dato pendiente el jueves.',{exact:true}).waitFor()
  await card.getByText('Preparé una ficha del proyecto.',{exact:true}).waitFor()
  const otherReviews = await betaClient.from('dtc_documents').select('id').eq('user_id',saved.body.owner).eq('type','a2_goal_review')
  assert.ifError(otherReviews.error)
  assert.deepEqual(otherReviews.data,[])
  const completions = await db.query('select count(*)::int as records from public.a2_user_task_completions where user_id=$1 and day=43',[saved.body.owner])
  assert.equal(completions.rows[0].records,1)
  record('past_day_review_survives_completion_reload_and_stays_private')
  await card.getByRole('button', { name: 'Retomar este paso en el día 44' }).click()
  const active = page.getByRole('region', { name: 'Mi objetivo para el día 44' })
  const action = active.getByLabel('¿Qué harás tú?')
  await action.waitFor()
  assert.equal(await action.inputValue(), 'Pediré el dato pendiente el jueves.')
  assert.equal(await active.getByLabel('¿A qué objetivo quieres dedicar esta práctica?').inputValue(), 'Pedir un ascenso en mi equipo.')
  assert.equal(await active.getByLabel('¿Qué quieres trabajar hoy?').inputValue(), 'promotion')
  for (const label of ['¿En qué momento o situación lo harás?', '¿Qué evidencia mirarás para saber si avanzaste?', '¿Qué día revisarás el resultado?']) {
    assert.equal(await active.getByLabel(label).inputValue(), '')
  }
  await active.getByRole('button', { name: 'Cancelar' }).click()
  const before = await api(page, 'GET', undefined, '/api/a2/practice-adjustments?view=goal&day=44')
  assert.equal(before.body.plan, null)
  await page.reload()
  await active.getByRole('button', { name: 'Usar este paso en mi plan' }).click()
  const amended = 'El jueves pediré a mi jefatura el dato de cierre.'
  await action.fill(amended)
  await active.getByLabel('¿En qué momento o situación lo harás?').fill('Al comenzar nuestra reunión.')
  await active.getByLabel('¿Qué evidencia mirarás para saber si avanzaste?').fill('El dato y su fuente en mi ficha.')
  await active.getByLabel('¿Qué día revisarás el resultado?').fill('2026-12-12')
  await active.getByRole('button', { name: 'Guardar mi plan' }).click()
  await active.getByText('Plan guardado en tu cuenta.').waitFor()
  await page.reload()
  await active.getByText(amended, { exact: true }).waitFor()
  await active.getByText('Origen del plan · Revisión del día 43', { exact: true }).click()
  await active.getByText('Pediré el dato pendiente el jueves.', { exact: true }).waitFor()
  const after = await api(page, 'GET', undefined, '/api/a2/practice-adjustments?view=goal&day=44')
  assert.equal(after.body.plan.origin.sourceId, change.body.id)
  assert.equal(after.body.plan.reviewDate, '2026-12-12')
  assert.equal(after.body.result, null)
  const secondAccount = await betaClient.from('dtc_documents').select('id').eq('id', after.body.sourceId)
  assert.ifError(secondAccount.error)
  assert.deepEqual(secondAccount.data, [])
  record('review_next_step_becomes_editable_next_day_plan_with_original_source')
  // Two identically worded goals on consecutive days share a filter. A separate goal stays separate.
  const extra = await api(page, 'POST', {
    requestId:randomUUID(), expectedOwner:saved.body.owner, dayNumber:42, outcome:'plan',
    objective:'Explorar otro rubro.', focus:'exploration', nextAction:'Compararé dos cargos.',
    cue:'Después de mi reunión.', evidence:'Una tabla comparativa.', reviewDate:'2026-12-15',
  }, '/api/a2/practice-adjustments')
  assert.equal(extra.status, 200)
  const history = page.getByRole('region', { name: 'Historial de mis objetivos' })
  await history.getByRole('button', { name: 'Historial de mis objetivos' }).click()
  await history.getByLabel('Filtrar por objetivo').selectOption({ label: 'Pedir un ascenso en mi equipo.' })
  await history.getByRole('button', { name: 'Todas (2)' }).waitFor()
  await history.getByText(amended, { exact: true }).waitFor()
  await history.getByRole('button', { name: 'Con evidencia (1)' }).click()
  await history.getByText('Preparé una ficha del proyecto.', { exact: true }).waitFor()
  await history.getByText('Documenté el primer logro y me falta contrastar el segundo.', { exact: true }).waitFor()
  assert.equal(await history.getByText(amended, { exact:true }).count(), 0)
  await history.getByRole('button', { name:'Abrir la práctica del día 43' }).click()
  await card.getByText('Preparé una ficha del proyecto.', { exact:true }).waitFor()
  await history.getByRole('button', { name:'Por revisar (1)' }).click()
  await history.getByRole('button', { name:'Abrir la revisión del día 44' }).click()
  await active.getByLabel('Avancé en parte', { exact:true }).waitFor()
  const completeReview = 'La jefatura confirmó el dato.'
  await active.getByLabel('Lo conseguí', { exact: true }).check()
  await active.getByLabel('¿Qué evidencia te muestra que lo conseguiste?').fill(completeReview)
  await active.getByLabel('¿Qué harás después?').fill('Prepararé mi conversación de ascenso.')
  await active.getByRole('button', { name: 'Guardar mi revisión' }).click()
  await history.getByText('Ya revisaste todas las acciones de esta selección.').waitFor()
  await history.getByRole('button', { name:'Todas (2)' }).click()
  await history.getByText(completeReview, { exact:true }).waitFor()
  record('goal_history_filters_real_evidence_and_refreshes_after_review_without_reload')
}

/** Reopen alpha's completed day in the general A3 draft, retaining both the full source and previous work. */
export async function verifyPracticeRehearsal({ page, other, base, api, alpha, db, record }) {
  const evidence = 'En la reunión identifiqué los datos que faltaban para explicar el resultado. '.repeat(5) + 'Dejé registrada la fuente en la ficha del proyecto.'
  await db.query("update public.a2_user_task_completions set submission=jsonb_set(submission::jsonb,'{evidence}',to_jsonb($2::text)) where user_id=$1 and day=43", [alpha.id, evidence])
  await page.goto(base + '/despega/recorrido')
  const history = page.getByRole('region', {name:'Historial de mis objetivos'})
  await history.getByRole('button', {name:'Historial de mis objetivos'}).click()
  await history.getByLabel('Filtrar por objetivo').selectOption({label:'Pedir un ascenso en mi equipo.'})
  await history.getByRole('button', {name:'Con evidencia (1)'}).click()
  await history.getByRole('button', {name:'Ensayar con esta evidencia'}).click()
  const rehearsal = history.getByRole('region', {name:'Ensayar con la práctica del día 43'})
  await rehearsal.getByText(evidence, {exact:true}).waitFor()
  assert.equal(await rehearsal.getByRole('button', {name:'Ascenso',exact:true}).getAttribute('aria-pressed'), 'true')
  await rehearsal.getByRole('button', {name:'Entrevista',exact:true}).click()
  await rehearsal.getByText(/Cuéntame una situación en la que tu aporte/).waitFor()
  await rehearsal.getByRole('button', {name:'Ensayar 45 segundos'}).click()
  await rehearsal.getByRole('timer').waitFor()
  await rehearsal.getByRole('button', {name:'Detener'}).click()
  await rehearsal.getByRole('timer').waitFor({state:'detached'})
  await rehearsal.getByRole('button', {name:'Ascenso',exact:true}).click()
  const editorLink = rehearsal.getByRole('link', {name:'Abrir mi borrador general en A3'})
  await editorLink.waitFor()
  await rehearsal.getByRole('button', {name:'Registrar una conversación que ya tuve'}).click()
  const book = page.getByRole('region', {name:'Mis conversaciones', exact:true})
  const originalNote = 'Mi jefatura pidió una propuesta con dos responsabilidades.'
  const nextAction = 'Enviar la propuesta de responsabilidades.'
  await book.getByLabel('¿Cuándo conversaron?').fill('2025-11-12')
  await book.getByLabel('¿Qué ocurrió o qué acordaron?').fill(originalNote)
  await book.getByLabel('Tengo un próximo paso').check()
  await book.getByLabel('¿Qué harás después?').fill(nextAction)
  await book.getByLabel('Fecha de seguimiento').fill('2025-11-19')
  await book.getByRole('button', {name:'Guardar conversación'}).click()
  await book.getByText('Conversación guardada en tu cuenta.').waitFor()
  await book.getByRole('region', {name:'Seguimientos por hacer'}).getByText(nextAction, {exact:true}).waitFor()
  const href = new URL(await editorLink.getAttribute('href'), base)
  assert.equal(href.searchParams.get('caso'), 'general')
  assert.equal(href.searchParams.get('ensayo'), 'promotion')
  assert.equal(href.searchParams.get('dia'), '43')
  assert.deepEqual([...href.searchParams.keys()].sort(), ['accion','caso','dia','ensayo'])
  const before = await db.query("select count(*)::int as n from public.a3_session_attempts where user_id=$1", [alpha.id])
  await editorLink.click()
  const source = page.locator('#evidencia-de-mi-practica')
  await source.getByText(evidence, {exact:true}).waitFor()
  await source.getByText(/Qué responsabilidad quieres asumir/).waitFor()
  const answer = page.getByLabel('Historia de desafío STAR', {exact:true})
  const original = 'Un borrador que había preparado para mi conversación.'
  await answer.fill(original)
  const add = source.getByRole('button', {name:'Añadir evidencia a mi historia STAR'})
  assert.equal(await answer.inputValue(), original)
  await add.click()
  const combined = original + '\n\nApunte de mi práctica del día 43\n' + evidence
  assert.equal(await answer.inputValue(), combined)
  assert.ok(await source.getByRole('button', {name:'Evidencia incluida en mi historia'}).isDisabled())
  await page.reload()
  await source.getByText(evidence, {exact:true}).waitFor()
  assert.equal(await answer.inputValue(), combined)
  await source.getByRole('button', {name:'Registrar una conversación que ya tuve'}).click()
  await source.getByLabel('¿Qué ocurrió o qué acordaron?').fill('Hablamos del proyecto. Esta conversación quedó cerrada.')
  await source.getByRole('button', {name:'Guardar conversación'}).click()
  const returnToBook = source.getByRole('link', {name:'Ver mis conversaciones'})
  await returnToBook.waitFor()
  await returnToBook.click()
  await book.getByText('Hablamos del proyecto. Esta conversación quedó cerrada.', {exact:true}).waitFor()
  const after = await db.query("select count(*)::int as n from public.a3_session_attempts where user_id=$1", [alpha.id])
  assert.equal(after.rows[0].n, before.rows[0].n)
  await other.goto(base + '/despega/recorrido')
  const foreign = await api(other, 'GET', undefined, '/api/a2/practice-adjustments?view=evidence&day=43&source=' + href.searchParams.get('accion'))
  assert.ok([403,404,409].includes(foreign.status))
  assert.ok(!JSON.stringify(foreign.body).includes(evidence))
  await page.goto(base + '/despega/a3/answer-architecture?caso=general&dia=43&accion=bad&ensayo=interview')
  await page.getByText(/Esta referencia de práctica no es válida/).waitFor()
  record('practice_rehearsal_full_evidence_authorized_general_draft_append_reload_and_owner_isolation')
  await page.goto(base + '/despega/recorrido')
  await book.getByRole('button',{name:'Mis conversaciones'}).click()
  const pending = book.getByRole('region',{name:'Seguimientos por hacer'})
  await pending.getByText(originalNote,{exact:true}).waitFor()
  await pending.getByRole('button',{name:'Registrar seguimiento realizado'}).click()
  const followUpResult = 'Envié la propuesta y acordamos revisarla en el próximo comité.'
  await pending.getByLabel('¿Qué ocurrió al hacer el seguimiento?').fill(followUpResult)
  await pending.getByRole('button',{name:'Guardar resultado'}).click()
  await book.getByText('Seguimiento cerrado.').waitFor()
  await book.getByText(followUpResult,{exact:true}).waitFor()
  await page.reload()
  await book.getByRole('button',{name:'Mis conversaciones'}).click()
  await book.getByRole('region',{name:'Conversaciones sin seguimiento pendiente'}).getByText(followUpResult,{exact:true}).waitFor()
  assert.equal(await pending.count(),0)
  const ownLog = await api(page,'GET',undefined,'/api/a2/practice-adjustments?view=conversations')
  assert.equal(ownLog.status,200)
  assert.equal(ownLog.body.entries.length,2)
  const foreignLog = await api(other,'GET',undefined,'/api/a2/practice-adjustments?view=conversations')
  assert.ok(foreignLog.status === 403 || (foreignLog.status === 200 && foreignLog.body.entries.length === 0))
  assert.ok(!JSON.stringify(foreignLog.body).includes(originalNote))
  record('real_conversation_followup_owner_only_saved_reopened_closed_without_duplicate')

}
