import assert from 'node:assert/strict'
import { processContact } from '../lib/contact/delivery'

export async function checkContactDelivery() {
  const modal = {name:'Piloto',email:'piloto@example.invalid',message:'Consulta de prueba',whatsapp:'Opcional'}
  let deliveries = 0
  const available = {
    allow: async () => true,
    send: async (f: {subject:string}) => { assert.ok(f.subject); deliveries++; return true },
  }
  assert.equal((await processContact(modal, available)).status, 200)
  assert.equal((await processContact({...modal,subject:'Consulta institucional'}, available)).status, 200)
  assert.equal((await processContact({...modal,email:'inválido'}, available)).status, 400)
  assert.equal((await processContact(modal,{...available,allow:async()=>false})).status,429)
  assert.equal((await processContact(modal,{...available,allow:async()=>{throw Error()}})).status,503)
  assert.equal(deliveries,2)
  assert.equal((await processContact(modal,{...available,send:async()=>false})).status,503)
  assert.equal((await processContact(modal,{...available,send:async()=>{throw Error()}})).status,503)
}
