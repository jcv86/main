import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

// Invoked exclusively by closure-browser in its disposable, authenticated lab.
export async function verifyCaseHandoff({db,base,alpha,beta,page,other,api,record,check}) {
  const map = base + '/despega/recorrido', studio = '/despega/a3/answer-architecture?caso='
  const old = randomUUID(), current = randomUUID(), foreign = randomUUID()
  const offer = company => ({jobTitle:'Analista',company,jobPosting:'Fuente: https://example.invalid/aviso/' + company,
    mustHaveRequirements:'Requisito ' + company,hiddenSignals:'Hipótesis ' + company,strongMatches:'Evidencia ' + company,
    gapPlan:'Plan ' + company,likelyQuestions:'¿Qué practicarías para ' + company + '?'})
  const insert = async (id,owner,module,data,date) => db.query('insert into public.a3_session_attempts(id,user_id,module_id,deliverable,status,session_completed_at) values ($1,$2,$3,$4,\'completed\',$5)',[id,owner,module,data,date])
  for (const width of [390,1440]) {
    await page.setViewportSize({width,height:width === 390 ? 844 : 1000})
    await page.goto(base + '/despega/a4-documents')
    await page.getByRole('heading', {level:1, name:/^(Mis documentos|Documentos)$/}).waitFor()
    if (width === 390) await page.getByRole('button',{name:'Abrir navegación',exact:true}).click()
    const nav = page.getByRole('navigation',{name:'Navegación principal',exact:true})
    assert.equal(await nav.getByRole('link',{name:'Documentos',exact:true}).getAttribute('aria-current'),'page')
    await nav.getByRole('link',{name:'Mi recorrido',exact:true}).click()
    await page.waitForURL(map)
  }
  record('documents_to_journey_from_desktop_and_mobile_navigation')
  await page.getByText(/Todavía no tienes una oferta analizada/).waitFor()
  await insert(old,alpha.id,'module-4',offer('Primera'),'2025-01-01')
  await insert(current,alpha.id,'job-decoder',offer('Segunda'),'2025-02-01')
  await insert(foreign,beta.id,'job-decoder',offer('Ajena'),'2025-03-01')
  await insert(randomUUID(),alpha.id,'answer-architecture',{applicationCaseId:old,selfIntroduction:'Respuesta del primer caso'},'2025-03-01')
  await insert(randomUUID(),alpha.id,'module-5',{selfIntroduction:'Respuesta anterior sin vínculo'},'2025-04-01')
  await db.query("update public.a3_route_progression set route_completed_at=null where user_id=$1",[alpha.id])
  await db.query("update public.a3_user_progress set completed_module_ids=$2 where user_id=$1",[alpha.id,['career-mirror','value-mining-lab','cv-builder-studio','job-decoder']])
  await db.query("insert into public.a2_user_task_completions(user_id,day,mission_type,validation_status,completed_at) select $1,day,'closure_fixture','legacy',now() from generate_series(31,42) day",[alpha.id])
  await db.query(`update public.despega_journey_state set current_a2_day=43,highest_a2_day_unlocked=43,metadata='{"a2_horizon":60}' where user_id=$1`,[alpha.id])
  await page.goto(map)
  const card = page.getByRole('region',{name:'Tu caso de postulación'})
  await card.waitFor()
  await check(page,'application-case')
  assert.equal(await card.getByRole('link',{name:'Abrir fuente registrada'}).getAttribute('href'),'https://example.invalid/aviso/Segunda')
  for (const [name,entry] of [['Requisitos anotados','Requisito Segunda'],['Hipótesis por confirmar','Hipótesis Segunda'],['Evidencia propia','Evidencia Segunda'],['Brechas y plan','Plan Segunda']]) {
    await card.locator('summary').filter({hasText:name}).click()
    await card.getByText(entry,{exact:true}).waitFor()
  }
  await card.locator('summary').filter({hasText:'Respuestas guardadas para esta oferta · 0'}).waitFor()
  assert.doesNotMatch(await card.textContent(),/Respuesta del primer caso|Respuesta anterior sin vínculo|Ajena/)
  const resume=card.getByRole('link',{name:'Retomar la práctica de esta oferta'})
  assert.equal(await resume.getAttribute('href'),studio+current)
  await resume.click()
  const question=page.getByRole('button',{name:/Qué practicarías para Segunda/})
  const intro=page.getByPlaceholder('Soy... Mi experiencia principal está en... Busco...')
  await question.click()
  await intro.fill('Borrador exclusivo del segundo caso')
  await page.reload()
  await page.locator('fieldset:not([disabled])').waitFor()
  assert.equal(await intro.inputValue(),'Borrador exclusivo del segundo caso')
  await check(page,'a3-architecture')
  assert.equal(await question.getAttribute('aria-pressed'),'true')
  await page.goto(map + '?caso=' + old)
  await card.getByRole('link',{name:'Revisar la práctica guardada'}).click()
  await page.locator('fieldset:not([disabled])').waitFor()
  assert.equal(await intro.inputValue(),'Respuesta del primer caso')
  assert.equal(await page.getByRole('button',{name:/Qué practicarías para Segunda/}).count(),0)
  await other.goto(map + '?caso=' + current)
  await other.getByText('Este análisis no está disponible en tu cuenta.').waitFor()
  const notOwned = await api(page,'GET',undefined,'/api/a3/module-context/answer-architecture?caso='+foreign)
  assert.equal(notOwned.status,404)
  const locked = await api(other,'GET',undefined,'/api/a3/module-context/answer-architecture?caso='+foreign)
  assert.equal(locked.status,403)
  record('case_handoff_two_owners_two_offers_source_provenance_correct_action_open_saved_answers_and_draft_reload')
  for (const [path,name] of [
    ['/despega/a2/dia-34','a2-mission'],
    ['/despega/a3/job-decoder','a3-decoder'],
    ['/despega/a3/cv-builder-studio','a3-cv'],
  ]) {
    await page.goto(base+path)
    if (name === 'a2-mission') await page.locator('#a2-deliverable').waitFor({state:'attached'})
    if (name === 'a3-decoder') await page.getByRole('heading',{name:'Lee la oferta como un mapa de evaluación'}).waitFor()
    if (name === 'a3-cv') await page.locator('fieldset:not([disabled])').waitFor()
    await check(page,name)
  }
}
