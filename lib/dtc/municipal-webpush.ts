import { createCipheriv, createECDH, createPrivateKey, ECDH, hkdfSync, randomBytes, sign } from 'node:crypto'

export type DeviceSubscription = { endpoint: string; keys: { p256dh: string; auth: string } }
type Payload = { audience: 'staff' | 'beneficiary'; mode: 'instant' | 'daily'; body: string }

const curve = 'prime256v1'
const edgeHost = /^wns2-[a-z]{2,3}[0-9]{1,2}p\.notify\.windows\.com$/

// Reject noncanonical input before URL normalization can hide credentials, :443 or dot segments.
function permittedEndpoint(endpoint: string) {
  if (endpoint.length > 2048 || !endpoint.startsWith('https://')) return false
  const { hostname, origin, pathname, search } = new URL(endpoint)
  if (endpoint !== origin + pathname + search || origin !== 'https://' + hostname) return false
  if (edgeHost.test(hostname)) {
    return pathname === '/w/' && /^\?token=(?:[A-Za-z0-9_+./=-]|%(?:2[bBfF]|3[dD])){16,}$/.test(search)
  }
  if (search) return false
  switch (hostname) {
    case 'fcm.googleapis.com': return /^\/(?:fcm\/send|wp)\/[A-Za-z0-9_:-]{16,}$/.test(pathname)
    case 'updates.push.services.mozilla.com': return /^\/wpush\/v[12]\/[A-Za-z0-9_-]{16,}={0,2}$/.test(pathname)
    case 'web.push.apple.com': return /^\/[A-Za-z0-9_-]{16,}={0,2}$/.test(pathname)
    default: return false
  }
}

function decode(value: unknown, length: number) {
  if (typeof value !== 'string' || value.length !== Math.ceil(length * 4 / 3)) return null
  const bytes = Buffer.from(value, 'base64url')
  return bytes.length === length && bytes.toString('base64url') === value ? bytes : null
}

export function validSubscription(value: unknown): value is DeviceSubscription {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const { endpoint, keys } = value as Partial<DeviceSubscription>
    if (typeof endpoint !== 'string' || !permittedEndpoint(endpoint) || !keys || !decode(keys.auth, 16)) return false
    const point = decode(keys.p256dh, 65)
    if (!point || point[0] !== 4) return false
    const checked = ECDH.convertKey(point, curve)
    return Buffer.isBuffer(checked) && checked.equals(point)
  } catch {
    return false
  }
}

function vapid() {
  const secret = decode(process.env.DTC_VAPID_PRIVATE_KEY, 32)
  const subject = process.env.DTC_VAPID_SUBJECT
  if (!secret || !subject || subject.length > 512 || /[\s\\]/.test(subject) || /[^!-~]/.test(subject)) return null
  try {
    const contact = new URL(subject)
    const email = /^mailto:[\w.+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(subject)
    const website = /^https:\/\/[^/@?#]+(?:[/?#]|$)/.test(subject) && contact.hostname && !contact.username && !contact.password
    if (!email && !website) return null
    const key = createECDH(curve)
    key.setPrivateKey(secret)
    const point = key.getPublicKey()
    const privateKey = createPrivateKey({
      format: 'jwk',
      key: {
        kty: 'EC', crv: 'P-256', d: secret.toString('base64url'),
        x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url'),
      },
    })
    return { privateKey, publicKey: point.toString('base64url'), subject }
  } catch {
    return null
  }
}

export function pushPublicKey(): string {
  return vapid()?.publicKey ?? ''
}

function authorization(config: NonNullable<ReturnType<typeof vapid>>, origin: string) {
  // RFC 8292. The VAPID signing key must be different from the ephemeral encryption key.
  const encode = (json: object) => Buffer.from(JSON.stringify(json)).toString('base64url')
  const header = encode({ typ: 'JWT', alg: 'ES256' })
  const claims = encode({ aud: origin, sub: config.subject, exp: Math.floor(Date.now() / 1000) + 12 * 3600 })
  const token = header + '.' + claims
  const signature = sign('sha256', Buffer.from(token), { key: config.privateKey, dsaEncoding: 'ieee-p1363' })
  return 'vapid t=' + token + '.' + signature.toString('base64url') + ', k=' + config.publicKey
}

// RFC 8291 §3.4 and RFC 8188 §2. One final record, no padding, sequence number zero.
function encrypt(keys: DeviceSubscription['keys'], message: Buffer) {
  const ua = Buffer.from(keys.p256dh, 'base64url')
  const ephemeral = createECDH(curve)
  const server = ephemeral.generateKeys()
  const shared = ephemeral.computeSecret(ua)
  const auth = Buffer.from(keys.auth, 'base64url')
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), ua, server])
  const ikm = Buffer.from(hkdfSync('sha256', shared, auth, info, 32))
  const salt = randomBytes(16)
  const key = hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16)
  const nonce = hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12)
  const cipher = createCipheriv('aes-128-gcm', Buffer.from(key), Buffer.from(nonce))
  const header = Buffer.alloc(5)
  header.writeUInt32BE(4096)
  header[4] = server.length
  return Buffer.concat([salt, header, server, cipher.update(message), cipher.update(Buffer.of(2)), cipher.final(), cipher.getAuthTag()])
}

export async function deliverPush(subscription: DeviceSubscription, payload: Payload, ttl: number): Promise<'sent' | 'gone' | 'retry'> {
  if (!validSubscription(subscription)) return 'gone'
  const config = vapid()
  if (!config || !Number.isSafeInteger(ttl) || ttl < 0 || ttl > 2419200) return 'retry'
  try {
    const { audience, mode, body } = payload
    const message = Buffer.from(JSON.stringify({ audience, mode, body }))
    if (message.length > 3993) return 'retry'
    const url = new URL(subscription.endpoint)
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), cache: 'no-store',
      headers: {
        Authorization: authorization(config, url.origin), TTL: String(ttl),
        'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
        ...(edgeHost.test(url.hostname) && { 'X-WNS-Type': 'wns/raw' }),
      },
      body: new Uint8Array(encrypt(subscription.keys, message)),
    })
    await response.body?.cancel().catch(() => {})
    if (response.status === 404 || response.status === 410) return 'gone'
    return response.ok ? 'sent' : 'retry'
  } catch {
    return 'retry'
  }
}
