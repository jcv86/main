import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createRequire } from 'node:module'
const { default: manifest } = createRequire(import.meta.url)('../app/manifest.ts')

const m = manifest()
assert.deepEqual([m.id, m.scope, m.start_url, m.display], ['/', '/', '/despega/recorrido', 'standalone'])
for (const icon of [...m.icons, {src:'/pwa/dtc-180.png', sizes:'180x180'}]) {
  const bytes = readFileSync(new URL('../public' + icon.src, import.meta.url))
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG')
  assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), icon.sizes)
}
const listeners = new Map()
const origin = 'https://pwa.example'
let failure = false
const handler = { self:{ location:{origin}, addEventListener:(name,fn)=>listeners.set(name,fn) }, URL, Response,
  fetch: async (_request, options) => {
    assert.equal(options.cache,'no-store')
    if (failure) throw new TypeError('offline')
    return new Response('auth required',{status:401})
  } }
runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url),'utf8'),handler)
const request = (path,method='GET',mode='navigate') => {
  let response
  listeners.get('fetch')({request:{url:new URL(path,origin).href,method,mode},respondWith:p=>{response=p}})
  return response
}
for (const path of ['/api/preferences','/auth/callback?code=sample','/api/health/live','https://other.example/despega','/admin']) {
  assert.equal(request(path),undefined)
}
assert.equal(request('/despega/recorrido','POST'),undefined)
assert.equal(request('/despega/recorrido','GET','cors'),undefined)
assert.equal((await request('/despega/recorrido')).status,401)
failure=true
const offline=await request('/despega/a1-report?sample=never-echo-this')
assert.equal(offline.status,503)
assert.equal(offline.headers.get('cache-control'),'no-store')
const html=await offline.text()
assert.match(html,/No pudimos conectar con DTC/)
assert.doesNotMatch(html,/never-echo-this/)
console.log('PASS PWA manifest, icon dimensions, navigation fallback, auth/API bypass, no offline writes.')
