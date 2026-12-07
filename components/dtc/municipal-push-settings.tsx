import { useId, useState } from 'react'
import { ChevronDown, Smartphone } from 'lucide-react'
import { pushSettingsAction } from '@/app/municipal/push-actions'
import type { MunicipalNotification } from '@/lib/dtc/municipal-notifications'
import {
  defaultPushPreferences, digestExplanation, pushPreview, validPushPreferences,
  type PushAudience, type PushPreferences,
} from '@/lib/dtc/municipal-push'

type Props = { audience: PushAudience; scope: string; items: MunicipalNotification[]; demo: boolean }
type Kind = MunicipalNotification['kind']
const labels: Record<Kind, string> = {
  task: 'Mis tareas', vacancy: 'Vacantes', workshop: 'Talleres', follow: 'Seguimientos',
  portal: 'Avisos del portal', retention: 'Permanencia laboral', training: 'Capacitaciones',
}
const times = Array.from({ length: 96 }, (_, i) => String(Math.floor(i / 4)).padStart(2, '0') + ':' + String(i % 4 * 15).padStart(2, '0'))
const checkbox = 'h-5 w-5 shrink-0 accent-teal-300'
const link = 'min-h-11 text-sm font-bold text-teal-200 underline underline-offset-4 disabled:opacity-50'

async function registration() {
  if (!window.isSecureContext || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return
  const worker = await navigator.serviceWorker.getRegistration('/')
  if (worker?.active && new URL(worker.active.scriptURL).pathname === '/sw.js' && worker.pushManager) return worker
}

function applicationKey(key: string) {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), char => char.charCodeAt(0))
}

export function MunicipalPushSettings(props: Props) {
  return <DeviceSettings key={JSON.stringify([props.audience, props.scope, props.demo])} {...props} />
}

function DeviceSettings({ audience, scope, items, demo }: Props) {
  const region = useId()
  const [expanded, setExpanded] = useState(false)
  const [draft, setDraft] = useState(() => defaultPushPreferences(audience))
  const [saved, setSaved] = useState<PushPreferences | null>(null)
  const [publicKey, setPublicKey] = useState('')
  const [busy, setBusy] = useState<'status' | 'save' | 'disable'>()
  const [blocked, setBlocked] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const role = audience === 'staff' ? 'Equipo municipal' : 'Mi ruta laboral'
  const valid = validPushPreferences(draft, audience)
  const previews = (['instant', 'daily'] as const).flatMap(mode => {
    const body = valid && draft[mode] && pushPreview(items, draft, mode)
    return body ? [{ mode, body }] : []
  })
  const available = demo || (!!publicKey && !blocked)
  const permissionMessage = 'El navegador bloqueó los avisos. Habilita las notificaciones para este sitio en sus ajustes y vuelve a comprobar.'
  const unavailable = 'Los avisos de dispositivo aún no están disponibles. Puedes seguir consultando este centro de notificaciones.'

  function edit(changes: Partial<PushPreferences>) {
    setFeedback('')
    setError('')
    setDraft(previous => ({ ...previous, ...changes }))
  }

  async function check() {
    if (demo || busy) return
    setBusy('status')
    setFeedback('')
    setError('')
    setPublicKey('')
    setBlocked('')
    try {
      const worker = await registration()
      const subscription = await worker?.pushManager.getSubscription()
      const result = await pushSettingsAction(audience, scope, 'status', subscription?.toJSON() ?? null)
      setPublicKey(result.publicKey)
      setSaved(result.preferences)
      setDraft(result.preferences ?? defaultPushPreferences(audience))
      if (result.error) setBlocked(result.error)
      else if (!result.publicKey) setBlocked(unavailable)
      else if (!worker) setBlocked('Este navegador no tiene habilitados los avisos de la aplicación. Prueba a abrirla desde la pantalla de inicio o actualiza la página.')
      else if (Notification.permission === 'denied') setBlocked(permissionMessage)
    } catch {
      setBlocked('No pudimos comprobar los avisos de este dispositivo. Revisa la conexión y vuelve a intentarlo.')
    } finally {
      setBusy(undefined)
    }
  }

  async function update(action: 'save' | 'disable') {
    if (busy || (action === 'save' && (!available || !valid))) return
    const disable = action === 'disable'
    setFeedback('')
    setError('')
    setBusy(action)
    try {
      if (demo) {
        setSaved(disable ? null : draft)
        setFeedback(disable ? 'Simulación desactivada.' : 'Preferencias simuladas en esta vista. No se enviarán avisos.')
        return
      }
      // Permission must be requested directly from the activation gesture, never on load or edit.
      if (!disable && !saved && Notification.permission !== 'granted') {
        const permission = await Notification.requestPermission()
        if (permission !== 'granted') {
          if (permission === 'denied') setBlocked(permissionMessage)
          else setError('No diste permiso. Puedes activar los avisos cuando quieras.')
          return
        }
      }
      const worker = await registration()
      let subscription = await worker?.pushManager.getSubscription()
      if (worker && !subscription && !disable && !saved && Notification.permission === 'granted') {
        subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationKey(publicKey) })
      }
      if (!subscription || (!disable && Notification.permission !== 'granted')) {
        setBlocked('Cambió el acceso a las notificaciones. Vuelve a comprobar este dispositivo.')
        return
      }
      const existingKey = subscription.options?.applicationServerKey
      if (!disable && existingKey) {
        const expected = applicationKey(publicKey)
        const actual = new Uint8Array(existingKey)
        if (actual.length !== expected.length || actual.some((byte, index) => byte !== expected[index])) {
          setBlocked('Este navegador mantiene otra configuración de avisos. Consulta al equipo municipal antes de cambiarla.')
          return
        }
      }
      // Other roles can share the browser subscription. Disable only this server-side scope.
      const result = await pushSettingsAction(audience, scope, action, subscription.toJSON(), disable ? undefined : draft)
      if (result.error) { setError(result.error); return }
      setSaved(result.preferences)
      if (result.preferences) setDraft(result.preferences)
      setFeedback(disable ? 'Avisos desactivados para este perfil en este dispositivo.' : 'Preferencias guardadas para este perfil en este dispositivo.')
    } catch {
      setError('No pudimos confirmar el cambio. Vuelve a comprobar el estado antes de intentarlo otra vez.')
    } finally {
      setBusy(undefined)
    }
  }

  function timeField(key: 'digestAt' | 'quietStart' | 'quietEnd', label: string) {
    return (
      <label className="block min-w-0 text-sm font-medium text-slate-200">{label}
        <select className="mt-1 block min-h-11 w-full rounded-lg border border-white/20 bg-[#080e20] px-2 text-base text-white [color-scheme:dark]"
          value={draft[key]} onChange={event => edit({ [key]: event.target.value })}>
          {times.map(time => <option key={time}>{time}</option>)}
        </select>
      </label>
    )
  }

  return (
    <div className="border-t border-white/10 text-sm leading-5 text-white">
      <button type="button" aria-expanded={expanded} aria-controls={region}
        className="flex min-h-12 w-full items-center gap-2 rounded-b-2xl px-4 py-2 text-left font-semibold text-teal-200 hover:bg-white/5 sm:px-5"
        onClick={() => {
          if (!expanded && !demo) void check()
          setExpanded(!expanded)
        }}>
        <Smartphone aria-hidden size={17} className="shrink-0" />
        <span className="flex flex-1 flex-wrap items-center justify-between gap-x-3">
          <span>Avisos en este dispositivo</span>
          <span className="text-xs font-medium text-slate-300">{demo ? (saved ? 'Simulación activa' : 'Simular') :
            busy === 'status' ? 'Comprobando…' : blocked ? 'Revisar disponibilidad' : saved ? 'Activados' : 'Configurar'}</span>
        </span>
        <ChevronDown aria-hidden size={16} className={expanded ? 'rotate-180' : ''} />
      </button>
      <div id={region} hidden={!expanded}>
        {expanded && <div className="space-y-4 px-4 pb-5 sm:px-5">
          <p className="text-slate-300"><strong className="text-white">{role}</strong> · {demo
            ? 'Prueba estas preferencias sin solicitar permisos ni enviar avisos. Los cambios duran solo en esta vista.'
            : 'Estas preferencias solo se aplican a este perfil en este navegador. Si compartes el dispositivo, desactiva los avisos antes de salir.'}</p>
          {busy === 'status' ? <p role="status">Comprobando los avisos de este dispositivo…</p> : <>
            {blocked && <div className="rounded-xl bg-amber-200/10 px-4 pt-3 text-amber-100">
              <p role="status">{blocked}</p>
              <button className={link} type="button" disabled={!!busy} onClick={() => void check()}>Volver a comprobar</button>
            </div>}
            {available && <fieldset disabled={!!busy} className="grid min-w-0 gap-4 lg:grid-cols-2 lg:gap-7">
              <legend className="sr-only">Preferencias de avisos de {role}</legend>
              <div className="min-w-0">
                <fieldset>
                  <legend className="font-bold">Qué quieres recibir</legend>
                  <div className="mt-1 grid gap-x-3 sm:grid-cols-2">
                    {defaultPushPreferences(audience).kinds.map(kind => (
                      <label key={kind} className="flex min-h-11 items-center gap-2">
                        <input type="checkbox" className={checkbox} checked={draft.kinds.includes(kind)} onChange={event =>
                          edit({ kinds: event.target.checked ? [...draft.kinds, kind] : draft.kinds.filter(value => value !== kind) })} />
                        {labels[kind]}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset className="mt-3 border-t border-white/10">
                  <legend className="pr-3 font-bold">Cómo recibirlos</legend>
                  <div className="flex flex-wrap gap-x-5">
                    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className={checkbox} checked={draft.instant}
                      onChange={event => edit({ instant: event.target.checked })} />Novedades (revisión cada 5 min)</label>
                    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className={checkbox} checked={draft.daily}
                      onChange={event => edit({ daily: event.target.checked })} />Resumen diario</label>
                  </div>
                </fieldset>
              </div>
              <div className="min-w-0 space-y-3">
                <h3 className="font-bold">Hora de Santiago de Chile</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {timeField('quietStart', 'Silencio desde')}
                  {timeField('quietEnd', 'Silencio hasta')}
                  {draft.daily && timeField('digestAt', 'Resumen diario')}
                </div>
                <p className="text-slate-300">{draft.quietStart === draft.quietEnd ? 'Sin horario de silencio.' :
                  'Durante el silencio se pausan los avisos. Usa la misma hora en ambos campos para quitar la pausa.'}</p>
                <div aria-live="polite" className="space-y-2 rounded-xl border border-teal-200/20 bg-teal-300/5 p-4 text-teal-50 [overflow-wrap:anywhere]">
                  <h3 className="font-bold text-teal-200">Vista previa</h3>
                  {!valid ? <p>Elige al menos una categoría y una forma de recibir avisos.</p> : <>
                    {draft.daily && <p>{digestExplanation(draft)}</p>}
                    {previews.length ? previews.map(({ mode, body }) => (
                      <p className="rounded-lg bg-[#080e20] px-3 py-2" key={mode}>{body}</p>
                    )) : <p>Sin avisos para las categorías elegidas.</p>}
                    <p className="text-xs leading-5 text-slate-300">Estimación con los avisos sin leer. En la pantalla de bloqueo solo se muestran cantidades y prioridades.</p>
                  </>}
                </div>
              </div>
            </fieldset>}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {available && <button type="button" disabled={!!busy || !valid}
                className="min-h-11 rounded-xl bg-teal-200 px-4 py-2 font-bold text-slate-950 hover:bg-teal-100 disabled:opacity-50" onClick={() => void update('save')}>
                {busy === 'save' ? 'Guardando…' : demo ? (saved ? 'Actualizar simulación' : 'Activar simulación') : saved ? 'Guardar preferencias' : 'Activar avisos'}
              </button>}
              {saved && <button type="button" className={link} disabled={!!busy} onClick={() => void update('disable')}>
                {busy === 'disable' ? 'Desactivando…' : demo ? 'Desactivar simulación' : 'Desactivar en este dispositivo'}
              </button>}
            </div>
            {available && !saved && !demo && <p className="text-xs leading-5 text-slate-300">Al activar, tu navegador puede pedirte permiso para mostrar notificaciones. Puedes desactivarlas aquí cuando quieras.</p>}
            {error && <p role="alert" className="text-amber-200">{error}</p>}
            {feedback && <p role="status" className="text-teal-200">{feedback}</p>}
          </>}
        </div>}
      </div>
    </div>
  )
}
