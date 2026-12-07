import { useState } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { normalizeTerm, parseSkills } from '@/lib/dtc/municipal-match'
import { displayDay, vacancyState, type Change, type Office } from '@/lib/dtc/municipal-office'
import type { PostingReading } from '@/lib/dtc/municipal-posting'
import { MunicipalReading } from './municipal-reading'

const inputStyle = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base font-normal text-slate-950 [color-scheme:light]'
const action = 'min-h-11 rounded-xl bg-teal-800 px-4 text-sm font-bold text-white hover:bg-teal-900 disabled:opacity-50'
type Commit = (change: Change) => Promise<boolean>

function VacancyForm({ companyId, today, commit, close, demo }: {
  companyId: string; today: string; commit: Commit; close: (saved: boolean) => void; demo: boolean
}) {
  const [error, setError] = useState('')
  const [draft, setDraft] = useState({ title: '', skills: '', desirable: '', duties: '' })

  function applyReading(reading: PostingReading) {
    const updated = {
      title: reading.title || draft.title,
      skills: reading.required.join(', ') || draft.skills,
      desirable: reading.desirable.join(', ') || draft.desirable,
      duties: reading.duties.join('\n') || draft.duties,
    }
    const replacing = (Object.keys(draft) as (keyof typeof draft)[]).some(key => draft[key].trim() && draft[key] !== updated[key])
    if (replacing && !window.confirm('¿Reemplazar los campos ya completados que difieren de la lectura? El lugar, los cupos y el plazo se conservarán.')) return false
    setDraft(updated)
    setError('')
    return true
  }

  return (
    <form className="mt-4 grid min-w-0 gap-4 rounded-xl bg-slate-100 p-4 text-sm font-semibold sm:grid-cols-2"
      onSubmit={async event => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        const skills = parseSkills(draft.skills)
        const desirable = parseSkills(draft.desirable)
        const duties = draft.duties.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
        if (!skills.length || skills.length > 15 || skills.some(skill => skill.length > 60)) {
          setError('Indica entre 1 y 15 competencias de hasta 60 caracteres cada una.')
          return
        }
        if (desirable.length > 15 || desirable.some(skill => skill.length > 60) || (draft.desirable.trim() && !desirable.length)) {
          setError('Revisa las competencias deseables. Puedes agregar hasta 15 de 60 caracteres cada una.')
          return
        }
        if (duties.length > 6 || duties.some(line => line.length > 180)) {
          setError('Indica hasta 6 funciones de 180 caracteres cada una, una por línea.')
          return
        }
        if (parseSkills([...skills, ...desirable].join(',')).length < skills.length + desirable.length) {
          setError('Cada competencia puede ser requerida o deseable. Quita la que aparece en ambos campos.')
          return
        }
        const saved = await commit({
          type: 'vacancy', companyId, skills, desirable, duties, title: draft.title.trim(),
          location: String(values.get('location')).trim(), capacity: Number(values.get('capacity')),
          deadline: String(values.get('deadline')),
        })
        if (saved) close(true)
      }}>
      <MunicipalReading demo={demo} apply={applyReading} />
      <label className="min-w-0">Cargo
        <input className={inputStyle} name="title" maxLength={80} placeholder="Auxiliar de bodega" required
          value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} />
      </label>
      <label className="min-w-0">Lugar de trabajo
        <input className={inputStyle} name="location" maxLength={100} placeholder="Comuna o modalidad" required />
      </label>
      <label className="min-w-0">Cupos
        <input className={inputStyle} name="capacity" type="number" min={1} max={500} defaultValue={1} required />
      </label>
      <label className="min-w-0">Cierre de postulaciones
        <input className={inputStyle} name="deadline" type="date" min={today} required />
      </label>
      <label className="min-w-0 sm:col-span-2">Competencias requeridas
        <textarea className={inputStyle + ' py-2'} name="skills" rows={2} placeholder="Control de inventario, preparación de pedidos"
          value={draft.skills} onChange={event => { setDraft({ ...draft, skills: event.target.value }); setError('') }} required />
        <span className="mt-1 block text-xs font-normal text-slate-600">Separa las competencias con comas o saltos de línea. Máximo 15.</span>
      </label>
      <label className="min-w-0 sm:col-span-2">Competencias deseables (opcional)
        <textarea className={inputStyle + ' py-2'} name="desirable" rows={2} value={draft.desirable}
          onChange={event => { setDraft({ ...draft, desirable: event.target.value }); setError('') }} />
        <span className="mt-1 block text-xs font-normal text-slate-600">Separa con comas o saltos de línea. Se mostrarán como preferencias de la empresa.</span>
      </label>
      <label className="min-w-0 sm:col-span-2">Funciones del cargo (opcional)
        <textarea className={inputStyle + ' py-2'} name="duties" rows={3} value={draft.duties}
          onChange={event => { setDraft({ ...draft, duties: event.target.value }); setError('') }} />
        <span className="mt-1 block text-xs font-normal text-slate-600">Una función por línea, hasta 6 de 180 caracteres cada una.</span>
      </label>
      {error && <p role="alert" className="text-red-800 sm:col-span-2">{error}</p>}
      <div className="flex flex-wrap items-center gap-x-4 sm:col-span-2">
        <button className={action}>Guardar vacante</button>
        <button type="button" className="min-h-11 underline" onClick={() => close(false)}>Cancelar</button>
      </div>
    </form>
  )
}

export function MunicipalCompanies({ office, today, commit, openVacancy, demo }: {
  office: Office; today: string; commit: Commit; openVacancy: (id: string) => void; demo: boolean
}) {
  const [adding, setAdding] = useState(false)
  const [companyId, setCompanyId] = useState('')
  const [query, setQuery] = useState('')
  const companies = office.companies ?? []
  const vacancies = office.vacancies ?? []
  const term = normalizeTerm(query)
  const grouped = new Map<string, typeof vacancies>()
  for (const vacancy of vacancies) {
    const group = grouped.get(vacancy.companyId)
    if (group) group.push(vacancy)
    else grouped.set(vacancy.companyId, [vacancy])
  }
  const visible = companies.flatMap(company => {
    const offers = grouped.get(company.id) ?? []
    const byName = normalizeTerm(company.name).includes(term)
    const matches = byName ? offers : offers.filter(offer => normalizeTerm(offer.title).includes(term))
    if (!byName && !matches.length) return []
    return [{ company, matches }]
  })

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Empresas y vacantes</h2>
        <button className="min-h-11 rounded-xl bg-teal-300 px-5 text-sm font-bold text-slate-950 hover:bg-teal-200"
          aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Cancelar registro' : 'Nueva empresa'}</button>
      </div>
      {adding && (
        <form className="grid items-end gap-4 rounded-2xl bg-white p-5 text-sm font-semibold text-slate-950 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto]"
          onSubmit={async event => {
            event.preventDefault()
            const values = new FormData(event.currentTarget)
            const saved = await commit({
              type: 'company', name: String(values.get('name')).trim(), sector: String(values.get('sector')).trim(),
            })
            if (saved) {
              setAdding(false)
              setQuery('')
            }
          }}>
          <label className="min-w-0">Nombre de la empresa<input className={inputStyle} name="name" maxLength={100} required /></label>
          <label className="min-w-0">Rubro<input className={inputStyle} name="sector" maxLength={80} required /></label>
          <button className={action}>Guardar empresa</button>
        </form>
      )}
      {companies.length > 0 && (
        <label className="flex min-h-12 min-w-0 items-center gap-3 rounded-xl bg-white px-4 text-slate-950">
          <Search size={18} aria-hidden />
          <input type="search" aria-label="Buscar por empresa o cargo" placeholder="Buscar por empresa o cargo" autoComplete="off"
            className="min-w-0 flex-1 bg-white text-base placeholder:text-slate-500" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
      )}
      {!visible.length && <p>{companies.length ? 'No hay empresas ni cargos para esta búsqueda.' : 'Registra la primera empresa para agregar sus vacantes.'}</p>}
      {visible.map(({ company, matches }) => (
        <article key={company.id} className="min-w-0 rounded-2xl bg-white p-5 text-slate-950 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 break-words">
              <p className="text-sm font-semibold text-teal-800">{company.sector}</p>
              <h3 className="mt-1 text-xl font-bold">{company.name}</h3>
            </div>
            <button className={action} aria-expanded={company.id === companyId} aria-label={'Nueva vacante en ' + company.name}
              onClick={() => setCompanyId(company.id === companyId ? '' : company.id)}>Nueva vacante</button>
          </div>
          {company.id === companyId && <VacancyForm companyId={company.id} today={today} commit={commit} demo={demo}
            close={saved => {
              setCompanyId('')
              if (saved) setQuery('')
            }} />}
          {!matches.length && <p className="mt-4 text-sm text-slate-600">Sin vacantes registradas.</p>}
          <ul className="mt-4">
            {matches.map(offer => (
              <li key={offer.id} className="border-t border-slate-200">
                <button className="flex w-full items-center justify-between gap-3 whitespace-normal py-4 text-left hover:text-teal-800"
                  onClick={() => openVacancy(offer.id)}>
                  <span className="min-w-0 break-words">
                    <span className="block text-xs font-bold text-teal-800">{vacancyState(offer, today)} · Cierre {displayDay(offer.deadline)}</span>
                    <strong className="my-1 block">{offer.title}</strong>
                    <span className="block text-sm text-slate-600">{offer.location} · Cupos {offer.capacity} · Derivaciones {offer.referrals.length}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-sm font-semibold text-teal-800">
                    <span className="sr-only sm:not-sr-only">Ver vacante</span><ArrowRight size={18} aria-hidden />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  )
}
