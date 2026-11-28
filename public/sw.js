// Offline navigation only. No Cache Storage, request queues or account data.
// Allow the browser to perform OAuth redirects, API reads and all writes normally.
const offline = `<!doctype html><html lang="es-CL"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>DTC · Sin conexión</title>
<style>html{background:#080b14;color:#f7f5f0;font:1rem/1.55 system-ui}main{max-width:32rem;margin:12vh auto;padding:1.5rem}h1{line-height:1.15}a{display:inline-block;padding:.75rem 0;color:#b8c7ff}</style>
<main><p>Despega Tu Carrera</p><h1>No pudimos conectar con DTC</h1><p>Comprueba tu conexión. Para ver informes y guardar respuestas necesitas internet.</p>
<p>Si estabas respondiendo, comprueba qué quedó guardado antes de continuar.</p><a href="/despega/recorrido">Reintentar en Mi Recorrido</a></main></html>`

self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()) })
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET' || req.mode !== 'navigate') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin ||
      !(url.pathname === '/' || url.pathname === '/instalar' || url.pathname === '/despega' || url.pathname.startsWith('/despega/'))) return
  event.respondWith(fetch(req, { cache: 'no-store' }).catch(() => new Response(offline, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" },
  })))
})
