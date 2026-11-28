import assert from 'node:assert/strict'
import { join } from 'node:path'

// Only called in the local authenticated closure fixture, after the specific
// content/control is visible. A login screen or a gated placeholder is not a pass.
export async function checkSection(page, name, evidence, record) {
  for (const [width,height] of [[390,844],[1440,1000]]) {
    await page.setViewportSize({width,height})
    await page.evaluate(async()=>{await document.fonts.ready; scrollTo(0,0); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
    const size=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}))
    await page.screenshot({path:join(evidence,'delivery-'+name+'-'+width+'.png'),fullPage:true})
    assert.ok(size.document<=size.viewport+1, name+' exceeds '+width+'px: '+size.document)
  }
  record('delivery_'+name+'_visible_and_no_horizontal_overflow_390_1440')
}
