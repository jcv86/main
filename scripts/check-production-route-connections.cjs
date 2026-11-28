// After next build: validate literal internal navigation/data destinations in
// the private journey against the routes actually shipped. This is not an
// auth, data, visual or external-service check.
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const exact = new Set(Object.values(require('../.next/app-path-routes-manifest.json')))
const { dynamicRoutes, redirects } = require('../.next/routes-manifest.json')
const patterns = [...dynamicRoutes, ...redirects].map(r => new RegExp(r.regex))
const roots = ['app/despega','components/a3','components/a4','components/journey','components/layout','components/reports','lib/journey']
const refs = new Map()
let files = 0
function scan(dir) {
  for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    const file = path.join(dir,entry.name)
    if (entry.isDirectory()) { scan(file); continue }
    if (!entry.isFile() || !/\.tsx?$/.test(file)) continue
    files++
    const source = ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
    function visit(n) {
      let arg
      if (ts.isJsxAttribute(n) && n.name.getText() === 'href') {
        arg = n.initializer && ts.isJsxExpression(n.initializer) ? n.initializer.expression : n.initializer
      } else if (ts.isPropertyAssignment(n) && n.name.getText() === 'href') arg = n.initializer
      else if (ts.isCallExpression(n) && /^(fetch|redirect|router\.(push|replace))$/.test(n.expression.getText())) arg = n.arguments[0]
      if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) && /^\/(?!\/)/.test(arg.text)) {
        const dest = arg.text.split(/[?#]/)[0]
        if (!refs.has(dest)) refs.set(dest,new Set())
        refs.get(dest).add(file)
      }
      ts.forEachChild(n,visit)
    }
    visit(source)
  }
}
roots.forEach(scan)
const missing = [...refs].filter(([d]) => !exact.has(d) && !patterns.some(r => r.test(d)) && !fs.existsSync(path.join('public',d)))
console.log(JSON.stringify({check:'literal-journey-destinations',files,destinations:refs.size,unresolved:missing.length}))
if (missing.length) {
  for (const [dest,files] of missing) console.error(dest, [...files].join(', '))
  process.exitCode = 1
}
