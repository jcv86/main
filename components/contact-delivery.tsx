'use client'
import { useEffect, useState } from 'react'

export function useContactMode(active = true) {
  const [direct, setDirect] = useState(false)
  useEffect(() => {
    if (!active) return
    let current = true
    const controller = new AbortController()
    fetch('/api/contact', { cache:'no-store', signal:controller.signal })
      .then(r => r.ok ? r.json() : null).then(d => { if (current) setDirect(d?.mode === 'form') })
      .catch(() => { if (current) setDirect(false) })
    return () => { current = false; controller.abort() }
  }, [active])
  return direct
}

export function ContactDraft({ form }: { form: {name:string; email:string; message:string; subject?:string; whatsapp?:string} }) {
  const body = [form.name, form.email, form.whatsapp, '', form.message].filter(v=>v !== undefined).join('\n')
  const href = 'mailto:soporte@despegatucarrera.com?subject=' + encodeURIComponent(form.subject || 'Consulta desde DespegaTuCarrera') + '&body=' + encodeURIComponent(body)
  return <div className="space-y-2 text-sm" role="status">
    <p>Abre el borrador y pulsa enviar en tu aplicación de correo. También puedes escribir a soporte@despegatucarrera.com.</p>
    <a className="inline-flex min-h-11 items-center font-semibold underline" href={href}>Abrir borrador en mi correo</a>
  </div>
}
