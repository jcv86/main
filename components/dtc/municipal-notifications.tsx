import { useEffect, useId, useRef, useState } from 'react'
import { ArrowRight, Bell, Check, ChevronDown } from 'lucide-react'
import type { MunicipalNotification } from '@/lib/dtc/municipal-notifications'
import { MunicipalPushSettings } from './municipal-push-settings'
import type { PushAudience } from '@/lib/dtc/municipal-push'
import { displayDay } from '@/lib/dtc/municipal-office'

type Props = {
  audience: PushAudience
  scope: string
  demo: boolean
  items: MunicipalNotification[]
  today: string
  onOpen: (item: MunicipalNotification) => void
  read: string[]
  markRead: (ids: string[]) => void
  error?: string
}

const priority = {
  urgent: { rank: 0, label: 'Urgente', color: 'text-amber-200' },
  soon: { rank: 1, label: 'Próximo', color: 'text-teal-200' },
  info: { rank: 2, label: 'Información', color: 'text-sky-200' },
}
const categories = {
  task: 'Tarea', vacancy: 'Vacante', workshop: 'Taller', follow: 'Seguimiento',
  portal: 'Portal', retention: 'Permanencia', training: 'Capacitación',
}
const filterStyle = 'min-h-11 rounded-lg px-3 text-sm font-semibold text-slate-300 hover:bg-white/10 aria-pressed:bg-teal-200 aria-pressed:text-slate-950'
const pageSize = 6

function Stamp({ item, today }: { item: MunicipalNotification; today: string }) {
  const level = priority[item.priority]
  return (
    <span className={'text-xs font-semibold leading-5 ' + level.color}>
      {level.label} · {categories[item.kind]}
      {item.date && <> · <time dateTime={item.date}>{item.date === today ? 'Hoy' : displayDay(item.date)}</time></>}
    </span>
  )
}

export function MunicipalNotifications({ audience, scope, demo, items, today, onOpen, read, markRead, error }: Props) {
  const region = useId()
  const toggle = useRef<HTMLButtonElement>(null)
  const activeFilter = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [unreadOnly, setUnreadOnly] = useState(true)
  const [limit, setLimit] = useState(pageSize)
  useEffect(() => {
    if (demo) return
    const reveal = () => {
      setExpanded(true)
      setUnreadOnly(false)
      requestAnimationFrame(() => {
        toggle.current?.focus({ preventScroll: true })
        toggle.current?.closest('section')?.scrollIntoView({ block: 'start' })
      })
    }
    if (new URLSearchParams(window.location.search).get('avisos') === '1') reveal()
    function openFromPush(event: MessageEvent) {
      if (event.data?.type === 'dtc-open-inbox' && event.data.audience === audience) reveal()
    }
    navigator.serviceWorker?.addEventListener('message', openFromPush)
    return () => navigator.serviceWorker?.removeEventListener('message', openFromPush)
  }, [audience, demo])
  const seen = new Set(read)
  const ordered = [...items].sort((a, b) => priority[a.priority].rank - priority[b.priority].rank || a.date.localeCompare(b.date))
  const unread = ordered.filter(item => !seen.has(item.id))
  const first = unread[0]
  const visible = unreadOnly ? unread : ordered

  function filter(onlyUnread: boolean) {
    setUnreadOnly(onlyUnread)
    setLimit(pageSize)
  }

  function open(item: MunicipalNotification) {
    toggle.current?.focus({ preventScroll: true })
    setExpanded(false)
    markRead([item.id])
    onOpen(item)
  }

  return (
    <section aria-label="Centro de notificaciones" className="my-5 min-w-0 rounded-2xl border border-white/15 bg-[#131d35] text-sm text-white print:hidden">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 p-3 sm:px-5 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-300/10 text-teal-200">
            <Bell aria-hidden size={20} />
            {first && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-teal-300 ring-2 ring-[#131d35]" />}
          </span>
          <div>
            <h2 className="font-bold">Notificaciones</h2>
            <p role="status" aria-atomic="true" className="text-xs font-semibold leading-5 text-teal-200">{unread.length} sin leer</p>
          </div>
        </div>
        <div className="col-span-2 row-start-2 min-w-0 border-t border-white/10 pt-2 md:col-span-1 md:col-start-2 md:row-start-1 md:border-l md:border-t-0 md:pl-5 md:pt-0">
          {!expanded && first ? (
            <button type="button" className="group flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left" onClick={() => open(first)}>
              <span className="min-w-0">
                <Stamp item={first} today={today} />
                <span className="block truncate font-semibold group-hover:underline">{first.title}</span>
              </span>
              <span className="sr-only">{first.action}</span><ArrowRight aria-hidden className="shrink-0 text-teal-200" size={18} />
            </button>
          ) : (
            <p className="text-sm leading-5 text-slate-300">
              {!items.length ? 'No hay notificaciones por ahora.' : !first ? 'Leíste todas las notificaciones.' :
                'Marcar como leída no cambia el estado de la tarea.'}
            </p>
          )}
        </div>
        <button type="button" ref={toggle} aria-expanded={expanded} aria-controls={region}
          className="col-start-2 row-start-1 inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-white/20 px-3 font-semibold hover:bg-white/10 md:col-start-3"
          onClick={() => {
            if (!expanded) filter(unread.length > 0)
            setExpanded(!expanded)
          }}>
          {expanded ? 'Cerrar' : 'Ver'}<span className="sr-only sm:not-sr-only"> notificaciones</span>
          <ChevronDown aria-hidden size={16} className={expanded ? 'rotate-180' : ''} />
        </button>
      </div>
      {error && <p role="alert" className="border-t border-amber-200/20 px-4 py-3 text-sm leading-5 text-amber-200">{error}</p>}
      <div id={region} hidden={!expanded} className="border-t border-white/10">
        {expanded && <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-3 sm:px-5">
            <div role="group" aria-label="Filtrar notificaciones" className="flex flex-wrap gap-1">
              <button type="button" ref={unreadOnly ? activeFilter : undefined} className={filterStyle} aria-pressed={unreadOnly} onClick={() => filter(true)}>Sin leer ({unread.length})</button>
              <button type="button" ref={!unreadOnly ? activeFilter : undefined} className={filterStyle} aria-pressed={!unreadOnly} onClick={() => filter(false)}>Todas ({ordered.length})</button>
            </div>
            {unread.length > 0 && <button type="button" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-teal-200 underline underline-offset-4"
              onClick={() => {
                activeFilter.current?.focus()
                markRead(unread.map(item => item.id))
              }}><Check aria-hidden size={16} />Marcar todas como leídas</button>}
          </div>
          {visible.length === 0 && <p className="border-t border-white/10 px-5 py-4 text-slate-300">
            {items.length ? 'No quedan avisos sin leer. En «Todas» puedes volver a abrirlos.' : 'Los nuevos avisos aparecerán aquí.'}
          </p>}
          <ul>
            {visible.slice(0, limit).map(item => (
              <li key={item.id} className="flex flex-col gap-2 border-t border-white/10 p-4 sm:flex-row sm:items-center sm:gap-6 sm:px-5">
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <Stamp item={item} today={today} />
                  <h3 className="my-1 text-base font-bold">{item.title}</h3>
                  <p className="leading-6 text-slate-300">{item.detail}</p>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:max-w-56 sm:flex-col sm:items-end">
                  <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-200 px-3 py-2 text-left font-bold text-slate-950 hover:bg-teal-100"
                    onClick={() => open(item)}>{item.action}<span className="sr-only"> · {item.title}</span><ArrowRight aria-hidden className="shrink-0" size={16} /></button>
                  {seen.has(item.id) ? <span className="inline-flex items-center gap-1 py-2 text-xs text-slate-300"><Check aria-hidden size={15} />Leída</span> :
                    <button type="button" className="min-h-11 font-semibold text-teal-200 underline underline-offset-4" onClick={event => {
                      const action = event.currentTarget.previousElementSibling
                      if (!unreadOnly && action instanceof HTMLButtonElement) action.focus({ preventScroll: true })
                      else activeFilter.current?.focus()
                      markRead([item.id])
                    }}>Marcar como leída<span className="sr-only"> · {item.title}</span></button>}
                </div>
              </li>
            ))}
          </ul>
          {visible.length > limit && <button type="button" className="min-h-12 w-full border-t border-white/10 font-bold text-teal-200 hover:bg-white/5"
            onClick={() => setLimit(limit + pageSize)}>Ver más · {visible.length - limit} restantes</button>}
        </>}
      </div>
      <MunicipalPushSettings audience={audience} scope={scope} items={unread} demo={demo} />
    </section>
  )
}
