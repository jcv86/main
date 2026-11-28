// Invoke the shipped component and its event handlers with deterministic hooks
// and fake data transport. No browser, external account or production request.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const jsx = (type, props, key) => ({type, props: props || {}, key})
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n, ...nodes(n.props.children)] : []
const find = (n, predicate) => { const hit = nodes(n).find(predicate); assert.ok(hit); return hit }
const state = [], reads = []
let index = 0, owner = 'alpha', pendingEffect, failed = true
const react = {
  useState(value) { const i = index++; if (!(i in state)) state[i] = value; return [state[i], v => { state[i] = v }] },
  useCallback(fn) { return fn },
  useEffect(fn) { pendingEffect = fn },
}
const db = {from(table) { return {
  select() { return this }, eq(key,id) { assert.equal(key,'user_id'); reads.push(id);return this },
  async order() { return failed ? {error: {code:'offline'}} : {data:table === 'dtc_activity_artifacts' ?
    [{id:'1',title:'Práctica A',description:'Ejemplo',artifact_type:'cv',tags:[],completed_at:'2026-01-01'}] : []} },
} }}
const ui = new Proxy({}, {get:(_,key)=>String(key)})
const map = {
  react,'react/jsx-runtime':{jsx,jsxs:jsx},'next/link':{__esModule:true,default:'a'},
  '@/lib/supabase/client':{createClient:()=>db}, '@/hooks/use-auth-redirect':{useAuthRedirect:()=>({user:owner ? {id:owner}:null})},
  '@/lib/constants/pillar-colors':{PILLAR_COLORS:{A4:{}}}, '@/lib/constants/dtc-document-types':require('../lib/constants/dtc-document-types.ts')
}
const code = ts.transpileModule(fs.readFileSync('app/despega/a4-documents/page.tsx','utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText
const mod = {exports:{}}
new Function('require','module','exports',code)(name => map[name] || ui,mod,mod.exports)
const entry = () => mod.exports.default()
const view = () => { index=0; const n=entry(); return n.type(n.props) }
const flush = () => new Promise(setImmediate)
;(async()=>{
  const key = entry().key
  view(); pendingEffect(); await flush()
  const error = view()
  find(error,n=>n.props.role==='alert')
  assert.ok(!nodes(error).some(n=>n.type==='Tabs'))
  failed=false
  find(error,n=>n.props.children==='Reintentar').props.onClick(); await flush()
  let screen=view()
  find(screen,n=>n.type==='Tabs')
  assert.ok(!nodes(screen).some(n=>n.props.role==='alert'))
  const search = () => find(view(),n=>n.type==='Input')
  search().props.onChange({target:{value:'practica'}})
  assert.ok(!nodes(view()).some(n=>n.props.children==='No hay coincidencias con estos filtros.'))
  search().props.onChange({target:{value:'Ausente'}})
  find(view(),n=>n.props.children==='No hay coincidencias con estos filtros.')
  find(view(),n=>n.props.children==='Limpiar filtros').props.onClick()
  find(view(),n=>n.type==='Select').props.onValueChange('cover_letter')
  find(view(),n=>n.props.children==='No hay coincidencias con estos filtros.')
  assert.ok(reads.every(id=>id==='alpha') && reads.length===4)
  owner='beta'; assert.notEqual(entry().key,key); assert.equal(entry().props.ownerId,'beta')
  owner=null; assert.equal(entry().props.role,'status')
  console.log('Documents: owner-keyed mount, load failure, retry, search and type filter passed.')
})().catch(err=>{console.error(err);process.exitCode=1})
