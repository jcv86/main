import { join } from 'node:path'

// Only called in the local authenticated closure fixture, after the specific
// content/control is visible. A login screen or a gated placeholder is not a pass.
export async function checkSection(page, name, evidence, record, diagnostics) {
  let passed = true
  for (const [width,height] of [[390,844],[1440,1000]]) {
    await page.setViewportSize({width,height})
    await page.evaluate(async()=>{await document.fonts.ready; scrollTo(0,0); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
    const size=await page.evaluate(()=>{
      const viewport=innerWidth, documentWidth=document.documentElement.scrollWidth
      const offenders=documentWidth<=viewport+1 ? [] : Array.from(document.querySelectorAll('main *')).filter(el=>el.getBoundingClientRect().right>viewport+1).slice(0,20).map(el=>({tag:el.tagName,id:el.id,right:Math.round(el.getBoundingClientRect().right)}))
      return {viewport,documentWidth,offenders}
    })
    diagnostics.push({screen:name,...size})
    await page.screenshot({path:join(evidence,'delivery-'+name+'-'+width+'.png'),fullPage:true})
    if (size.documentWidth>size.viewport+1) passed = false
  }
  if (passed) record('delivery_'+name+'_visible_and_no_horizontal_overflow_390_1440')
}
