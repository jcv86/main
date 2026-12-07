import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const handlers = new Map()
const shown = [], opened = [], messages = []
const windows = []
const origin = 'https://example.org'
const self = {
  location: { origin }, addEventListener: (name, fn) => handlers.set(name, fn),
  clients: { matchAll: async () => windows, openWindow: async url => opened.push(url) },
  registration: { showNotification: async (title, options) => shown.push({ title, ...options }) },
}
runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL })
async function emit(type, fields) {
  let result
  handlers.get(type)({ ...fields, waitUntil: task => { result = task } })
  await result
}
const push = payload => emit('push', { data: { json: () => payload } })
const click = audience => emit('notificationclick', { notification: { close() {}, data: { audience, url: 'https://other.example/' } } })
const body = 'Resumen diario · 5 avisos sin leer. 2 urgentes · 3 próximos.'
await push({ audience: 'beneficiary', mode: 'daily', body })
await push({ audience: 'staff', mode: 'instant', body: '1 aviso nuevo. 1 urgente.' })
await push({ audience: 'staff', mode: 'daily', body: 'datos privados' })
await push({ audience: 'admin', mode: 'daily', body })
assert.equal(shown.length, 3)
assert.equal(shown[0].body, body)
assert.match(shown[1].body, /1 aviso nuevo/)
assert.doesNotMatch(shown[2].body, /privados/)
await click('beneficiary')
await click('invalid')
windows.push({ url: origin + '/municipal', focus: async () => {}, postMessage: m => messages.push(m) })
await click('staff')
assert.deepEqual(opened, ['/municipal/mi-portal?avisos=1'])
assert.equal(messages[0].type, 'dtc-open-inbox')
assert.equal(messages[0].audience, 'staff')
assert.ok(handlers.has('fetch'))
console.log('PWA municipal OK')
