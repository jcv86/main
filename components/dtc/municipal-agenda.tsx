import { useMemo, useState } from 'react'
import { ArrowRight, Briefcase, CalendarCheck, Clock3, GraduationCap, Lightbulb, MessageCircle, Search } from 'lucide-react'
import { agendaDays, buildAgenda, type AgendaItem, type AgendaKind } from '@/lib/dtc/municipal-agenda'
import { normalizeTerm } from '@/lib/dtc/municipal-match'
import { displayDay, type Office } from '@/lib/dtc/municipal-office'

const types = {
  portal: { name: 'Avisos del portal', label: 'Aviso del portal', action: 'Revisar aviso', icon: MessageCircle },
  retention: { name: 'Permanencia laboral', label: 'Permanencia', action: 'Revisar control', icon: Briefcase },
  follow: { name: 'Seguimientos', label: 'Seguimiento', action: 'Abrir ficha', icon: CalendarCheck },
  vacancy: { name: 'Vacantes por cerrar', label: 'Cierre de vacante', action: 'Revisar vacante', icon: Briefcase },
  workshop: { name: 'Talleres', label: 'Taller', action: 'Gestionar taller', icon: GraduationCap },
  training: { name: 'Capacitaciones sugeridas', label: 'Capacitación sugerida', action: 'Revisar con copiloto', icon: Lightbulb },
}
const weekday = new Intl.DateTimeFormat('es-CL', { weekday: 'short', timeZone: 'UTC' })
export type AgendaFilter = { date: string; kind: AgendaKind | ''; query: string }
export const allAgenda: AgendaFilter = { date: '', kind: '', query: '' }

function AgendaGroup({ title, items, today, open }: {
  title: string; items: AgendaItem[]; today: string; open: (item: AgendaItem) => void
}) {
  const [limit, setLimit] = useState(6)
  if (!items.length) return null
  const overdue = items[0].date < today
  return (
    <section className="overflow-hidden rounded-2xl bg-white text-slate-950">
      <h3 className={'flex items-center gap-2 border-b px-5 py-3 font-bold ' +
        (overdue ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-slate-200 bg-slate-50')}>
        {overdue && <Clock3 size={17} aria-hidden />}{title}
        <span className="rounded-lg bg-black/5 px-2 text-sm tabular-nums">{items.length}</span>
      </h3>
      <ul className="divide-y divide-slate-200">
        {items.slice(0, limit).map(item => {
          const { icon: Icon, label, action } = types[item.kind]
          const late = Math.round((Date.parse(today) - Date.parse(item.date)) / 86400000)
          const due = late > 0 ? 'Hace ' + late + (late === 1 ? ' día' : ' días') : displayDay(item.date)
          return (
            <li key={JSON.stringify([item.kind, item.code, item.vacancyId, item.workshopId, item.skill, item.checkpoint, item.updateId])}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-5 sm:px-5">
              <div className="flex min-w-0 flex-1 gap-3">
                <div className={'mt-1 hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex ' +
                  (item.kind === 'training' ? 'bg-indigo-50 text-indigo-800' : 'bg-teal-50 text-teal-800')}>
                  <Icon aria-hidden size={19} />
                </div>
                <div className="min-w-0 break-words">
                  <p className={'text-xs font-bold ' + (overdue ? 'text-amber-800' : 'text-teal-800')}>
                    {label} · <time dateTime={item.date}>{due}</time>{overdue && ' · ' + displayDay(item.date)}
                  </p>
                  <h4 className="my-1 font-bold">{item.title}</h4>
                  <p className="text-sm leading-6 text-slate-700">{item.detail}</p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-x-4 sm:flex-col sm:items-end">
                <button onClick={() => open(item)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-teal-700 px-3 text-sm font-bold text-teal-800 hover:bg-teal-50">
                  {item.kind === 'follow' && item.vacancyId ? 'Ver derivación' : action}
                  <ArrowRight aria-hidden size={16} /><span className="sr-only"> {item.title}</span>
                </button>
                {item.kind === 'follow' && item.vacancyId &&
                  <button className="min-h-11 text-sm font-semibold text-teal-800 underline underline-offset-4"
                    onClick={() => open({ ...item, vacancyId: undefined })}>Abrir ficha {item.code}</button>}
              </div>
            </li>
          )
        })}
      </ul>
      {items.length > limit && <button className="min-h-12 w-full border-t border-slate-200 text-sm font-bold text-teal-800"
        onClick={() => setLimit(limit + 20)}>Ver más · {items.length - limit} restantes</button>}
    </section>
  )
}

export function MunicipalAgenda({ office, today, filter, setFilter, open }: {
  office: Office; today: string; filter: AgendaFilter; setFilter: (value: AgendaFilter) => void
  open: (item: AgendaItem) => void
}) {
  const items = useMemo(() => buildAgenda(office, today), [office, today])
  const days = agendaDays(today)
  const query = normalizeTerm(filter.query)
  const selected = items.filter(item => (!filter.kind || item.kind === filter.kind) &&
    (!query || normalizeTerm(item.title + ' ' + item.detail).includes(query)))
  const groups = ['past', ...days].map((date, index) => {
    const matches = selected.filter(item => date === 'past' ? item.date < today : item.date === date)
    const name = index === 0 ? 'Vencidos' : index === 1 ? 'Hoy' : weekday.format(new Date(date)).replace('.', '')
    const title = index === 0 ? 'Pendientes vencidos' : index === 1 ? 'Hoy' : index === 2 ? 'Mañana' : name + ' · ' + displayDay(date)
    return { date, name, title, matches }
  })
  const visible = groups.filter(group => !filter.date || group.date === filter.date)
  const count = visible.reduce((total, group) => total + group.matches.length, 0)
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">Agenda de la oficina</h2>
          <p className="mt-1 text-sm leading-6 text-slate-300">Del {displayDay(today)} al {displayDay(days[6])} · Hora de Chile</p>
        </div>
        <button aria-pressed={!filter.date} onClick={() => setFilter({ ...filter, date: '' })}
          className="min-h-11 rounded-xl border border-white/25 px-4 text-sm font-semibold aria-pressed:border-teal-300 aria-pressed:text-teal-200">
          Ver los 7 días y vencidos
        </button>
      </div>
      <div role="group" aria-label="Filtrar por día" className="grid grid-cols-4 gap-2 md:grid-cols-8">
        {groups.map(({ date, name, matches }) =>
          <button key={date} aria-pressed={filter.date === date}
            onClick={() => setFilter({ ...filter, date: filter.date === date ? '' : date })}
            className={'min-h-20 rounded-xl border px-1 py-2 text-sm font-semibold aria-pressed:border-teal-300 aria-pressed:bg-teal-300 aria-pressed:text-slate-950 ' +
              (date === 'past' && matches.length ? 'border-amber-300/50 bg-amber-300/10 text-amber-200' : 'border-white/15 bg-[#131d35] hover:border-teal-200')}>
            <span className="block text-xs first-letter:uppercase">{name}{date !== 'past' && ' ' + date.slice(-2)}</span>
            <span className="mt-1 block text-xl font-bold tabular-nums">{matches.length}</span>
          </button>)}
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="flex min-h-11 min-w-0 flex-1 basis-52 items-center gap-2 rounded-xl border border-white/25 px-3">
          <Search size={17} aria-hidden />
          <input aria-label="Buscar en la agenda" type="search" autoComplete="off" value={filter.query}
            onChange={event => setFilter({ ...filter, query: event.target.value })} placeholder="Código, cargo, empresa o taller"
            className="min-w-0 flex-1 bg-transparent text-base placeholder:text-slate-400" />
        </label>
        <select aria-label="Tipo de acción" className="min-h-11 max-w-full rounded-xl border border-white/25 bg-[#131d35] px-3 text-sm font-semibold"
          value={filter.kind} onChange={event => setFilter({ ...filter, kind: event.target.value as AgendaFilter['kind'] })}>
          <option value="">Todas las acciones</option>
          {Object.entries(types).map(([key, value]) => <option key={key} value={key}>{value.name}</option>)}
        </select>
        {(filter.query || filter.kind || filter.date) && <button onClick={() => setFilter(allAgenda)}
          className="min-h-11 text-sm font-semibold text-teal-300 underline underline-offset-4">Limpiar filtros</button>}
      </div>
      <p role="status" className="text-sm leading-6 text-slate-300">
        {count ? count + (count === 1 ? ' acción' : ' acciones') + ' · Las sugerencias de capacitación requieren confirmación.' :
          items.length ? 'No hay acciones para esta selección.' : 'Sin pendientes vencidos ni acciones programadas en los próximos siete días.'}
      </p>
      {visible.map(group => <AgendaGroup key={group.date} title={group.title} items={group.matches} today={today} open={open} />)}
    </section>
  )
}
