import assert from 'node:assert/strict'
import { createDecipheriv, createECDH, createHmac, createPublicKey, randomBytes, verify } from 'node:crypto'
import { deliverPush, pushPublicKey, validSubscription } from '../lib/dtc/municipal-webpush'

const ua = createECDH('prime256v1')
const point = ua.generateKeys()
const auth = randomBytes(16)
const token = '1234567890abcdefghijklmn'
const fcm = 'https://fcm.googleapis.com/fcm/send/' + token
const edge = 'https://wns2-am3p.notify.windows.com/w/?token=' + token + '%2B%3D'
const subscription = { endpoint: fcm, keys: { p256dh: point.toString('base64url'), auth: auth.toString('base64url') } }
const payload = { audience: 'beneficiary', mode: 'daily', body: 'Tienes una actividad mañana.' } as const

for (const endpoint of [fcm, edge, 'https://fcm.googleapis.com/wp/' + token,
  'https://web.push.apple.com/' + token, 'https://updates.push.services.mozilla.com/wpush/v2/' + token]) {
  assert.ok(validSubscription({ ...subscription, endpoint }), endpoint)
}
for (const endpoint of [
  fcm.replace('https:', 'http:'), fcm.replace('.com/', '.com:443/'), fcm.replace('.com/', '.com:8080/'),
  fcm.replace('https://', 'https://user:pw@'), fcm.replace('googleapis.com', 'googleapis.com.invalid'),
  fcm.replace('fcm.googleapis.com', '127.0.0.1'), fcm.replace('/fcm/', '/other/../fcm/'), fcm + '?next=x',
  fcm + '#x', fcm + '/redirect', 'https://fcm.googleapis.com/', 'https://web.push.apple.com/../../' + token,
  edge.replace('wns2-am3p', 'user'), edge + '&next=x', edge.replace('/w/', '/redirect/'),
]) assert.equal(validSubscription({ ...subscription, endpoint }), false, endpoint)
for (const keys of [{}, { ...subscription.keys, auth: 'bogus' }, { ...subscription.keys, p256dh: 'bad' },
  { ...subscription.keys, p256dh: Buffer.concat([Buffer.of(4), Buffer.alloc(64)]).toString('base64url') },
  { ...subscription.keys, p256dh: ua.getPublicKey(undefined, 'compressed').toString('base64url') },
]) assert.equal(validSubscription({ ...subscription, keys }), false)
assert.equal(validSubscription(null), false)

// An independent receiver uses the RFC 8291 HMAC expansion, not the sender's HKDF implementation.
function decrypt(record: Buffer) {
  const salt = record.subarray(0, 16)
  assert.equal(record.readUInt32BE(16), 4096)
  assert.equal(record[20], 65)
  const server = record.subarray(21, 86)
  assert.equal(server[0], 4)
  assert.notEqual(server.toString('base64url'), pushPublicKey())
  const mac = (key: Buffer, data: Buffer) => createHmac('sha256', key).update(data).digest()
  const secret = mac(auth, ua.computeSecret(server))
  const ikm = mac(secret, Buffer.concat([Buffer.from('WebPush: info\0'), point, server, Buffer.of(1)]))
  const prk = mac(salt, ikm)
  const key = mac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16)
  const nonce = mac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12)
  const cipher = createDecipheriv('aes-128-gcm', key, nonce)
  cipher.setAuthTag(record.subarray(-16))
  const plain = Buffer.concat([cipher.update(record.subarray(86, -16)), cipher.final()])
  assert.equal(plain.at(-1), 2)
  return JSON.parse(plain.subarray(0, -1).toString())
}

async function run() {
  const originalFetch = globalThis.fetch
  const originalEnv = process.env
  const requests: Request[] = []
  let status = 201
  globalThis.fetch = async (url, init) => {
    requests.push(new Request(url, init))
    if (status === 0) throw new Error('Simulated network failure')
    return new Response(null, { status })
  }
  process.env = { NODE_ENV: 'test' }
  try {
    assert.equal(pushPublicKey(), '')
    assert.equal(await deliverPush(subscription, payload, 3600), 'retry')
    const signer = createECDH('prime256v1')
    const publicKey = signer.generateKeys()
    const subject = 'mailto:push@example.org'
    process.env.DTC_VAPID_SUBJECT = subject
    process.env.DTC_VAPID_PRIVATE_KEY = Buffer.alloc(32).toString('base64url')
    assert.equal(pushPublicKey(), '')
    const scalar = signer.getPrivateKey().toString('hex').padStart(64, '0')
    process.env.DTC_VAPID_PRIVATE_KEY = Buffer.from(scalar, 'hex').toString('base64url')
    for (const invalid of ['javascript:alert(1)', 'mailto:', 'http://example.org', 'https://user:pw@example.org']) {
      process.env.DTC_VAPID_SUBJECT = invalid
      assert.equal(pushPublicKey(), '')
    }
    process.env.DTC_VAPID_SUBJECT = subject
    assert.equal(pushPublicKey(), publicKey.toString('base64url'))
    assert.equal(await deliverPush({ ...subscription, endpoint: 'https://example.org' }, payload, 3600), 'gone')
    assert.equal(await deliverPush(subscription, { ...payload, body: 'á'.repeat(2000) }, 3600), 'retry')
    assert.equal(requests.length, 0)

    assert.equal(await deliverPush(subscription, payload, 3600), 'sent')
    const [request] = requests
    assert.equal(request.url, fcm)
    assert.equal(request.method, 'POST')
    assert.equal(request.redirect, 'error')
    assert.equal(request.headers.get('TTL'), '3600')
    assert.equal(request.headers.get('Content-Encoding'), 'aes128gcm')
    const authorization = request.headers.get('Authorization')!
    const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(authorization)
    assert.ok(match)
    const [, header, claims, signature, key] = match
    assert.equal(key, pushPublicKey())
    assert.equal(JSON.parse(Buffer.from(header, 'base64url').toString()).alg, 'ES256')
    const { aud, exp, sub } = JSON.parse(Buffer.from(claims, 'base64url').toString())
    assert.equal(aud, 'https://fcm.googleapis.com')
    assert.equal(sub, subject)
    assert.ok(exp > Date.now() / 1000 && exp <= Date.now() / 1000 + 86400)
    const verifier = createPublicKey({ format: 'jwk', key: {
      kty: 'EC', crv: 'P-256', x: publicKey.subarray(1, 33).toString('base64url'), y: publicKey.subarray(33).toString('base64url'),
    } })
    assert.ok(verify('sha256', Buffer.from(header + '.' + claims), { key: verifier, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')))
    const record = Buffer.from(await request.arrayBuffer())
    assert.deepEqual(decrypt(record), payload)
    const tampered = Buffer.from(record)
    tampered[86] ^= 1
    assert.throws(() => decrypt(tampered))

    process.env.DTC_VAPID_SUBJECT = 'https://example.org/contact'
    assert.equal(await deliverPush({ ...subscription, endpoint: edge }, payload, 3600), 'sent')
    assert.equal(requests[1].headers.get('X-WNS-Type'), 'wns/raw')
    const other = Buffer.from(await requests[1].arrayBuffer())
    assert.notDeepEqual(other.subarray(0, 16), record.subarray(0, 16))
    assert.notDeepEqual(other.subarray(21, 86), record.subarray(21, 86))
    for (status of [404, 410, 302, 403, 429, 503, 0]) {
      assert.equal(await deliverPush(subscription, payload, 3600), [404, 410].includes(status) ? 'gone' : 'retry')
    }
  } finally {
    globalThis.fetch = originalFetch
    process.env = originalEnv
  }
}

void run()
