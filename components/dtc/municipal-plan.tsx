'use client'

import { useEffect, useId, useState } from 'react'
import { ArrowUpRight, CalendarDays, Check, Printer, RotateCcw } from 'lucide-react'
import { localDate, resources, rolePrompt, settings, situations } from '@/lib/dtc/municipal-plan'
import { parseSkills } from '@/lib/dtc/municipal-match'
import { Button } from '@/components/ui/button'
import type { Plan } from '@/lib/dtc/municipal-office'

type Setting = keyof typeof settings
type Situation = keyof typeof situations

export function SkillsField({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const id = useId()
  const skills = parseSkills(value)
  let error = ''
  if (skills.length > 15) error = 'Deja hasta 15 competencias distintas.'
  else if (value.split(/[,;\n]/).some(item => item.trim().length > 60)) error = 'Cada competencia admite hasta 60 caracteres.'
  else if (value.trim() && !skills.length) error = 'Escribe una competencia o deja el campo en blanco.'
  return (
    <div className="my-4">
      <label htmlFor={id} className="block text-sm font-bold">Competencias declaradas</label>
      <textarea id={id} rows={3} autoComplete="off" value={value} onChange={event => onChange(event.target.value)}
        placeholder="Ej. Control de inventario, Excel, preparación de pedidos"
        ref={node => { node?.setCustomValidity(error) }}
        aria-invalid={Boolean(error)} aria-describedby={id + '-hint'}
        className="mt-2 block w-full resize-y rounded-lg border border-slate-400 bg-white p-3 text-base text-slate-950 placeholder:text-slate-500 aria-invalid:border-red-700" />
      <p id={id + '-hint'} className="mt-1 text-xs leading-5 text-slate-600">
        Separa cada competencia con una coma o un salto de línea. {skills.length} de 15.
      </p>
      {error && <p role="alert" className="mt-1 text-sm text-red-800">{error}</p>}
    </div>
  )
}

export function MunicipalPlan({ register, busy, officeDay }: {
  register?: (code: string, plan: Plan) => void
  busy?: boolean
  officeDay?: string
} = {}) {
  const [setting, setSetting] = useState<Setting>('individual')
  const [situation, setSituation] = useState<Situation>('explore')
  const [role, setRole] = useState('')
  const [code, setCode] = useState('')
  const [skillsText, setSkillsText] = useState('')
  const [today, setToday] = useState('')
  const [date, setDate] = useState('')
  const plan = situations[situation]
  const resource = resources[plan.resource]

  function resetDates() {
    const now = officeDay ? new Date(officeDay + 'T12:00:00') : new Date()
    setToday(localDate(now))
    setDate(localDate(now, 7))
  }

  useEffect(() => {
    resetDates()
    const refresh = () => setToday(officeDay || localDate(new Date()))
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [officeDay])

  function clearPlan() {
    setRole('')
    setCode('')
    setSkillsText('')
    setSituation('explore')
    resetDates()
    document.getElementById('municipal-role')?.focus()
  }

  const dateLabel = date.length === 10 && date >= today
    ? new Date(date + 'T12:00:00').toLocaleDateString('es-CL', { dateStyle: 'long' })
    : ''

  return (
    <section id="ficha" aria-label="Ficha de orientación laboral" className="scroll-mt-6">
      <div className="mb-6 flex flex-wrap gap-2 print:hidden" role="group" aria-label="Tipo de atención">
        {(Object.keys(settings) as Setting[]).map(key => (
          <button key={key} type="button" aria-pressed={setting === key} onClick={() => setSetting(key)}
            className="min-h-11 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-slate-200 hover:border-teal-300 aria-pressed:border-teal-300 aria-pressed:bg-teal-300 aria-pressed:text-slate-950">
            {settings[key].label}
          </button>
        ))}
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.12fr] print:block">
        <div className="min-w-0 print:hidden">
          <p className="mb-5 text-sm leading-6 text-slate-300" aria-live="polite">
            <strong className="text-teal-300">Para quien orienta · </strong>{settings[setting].prompt}
          </p>
          <label htmlFor="municipal-role" className="block text-sm font-semibold">Oficio o cargo de interés (opcional)</label>
          <input id="municipal-role" value={role} onChange={e => setRole(e.target.value)} maxLength={80}
            placeholder="Ej. auxiliar de bodega" autoComplete="off"
            className="mt-2 min-h-12 w-full rounded-xl border border-white/20 bg-white/5 px-4 text-base text-white placeholder:text-slate-400" />
          <fieldset className="mt-6 space-y-2">
            <legend className="mb-3 text-lg font-bold">¿En qué punto estás?</legend>
            {(Object.keys(situations) as Situation[]).map(key => (
              <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-200 hover:border-teal-300 has-[:checked]:border-teal-300 has-[:checked]:bg-teal-300/10">
                <input type="radio" name="situation" checked={situation === key} onChange={() => setSituation(key)}
                  className="h-4 w-4 shrink-0 accent-teal-300" />
                {situations[key].label}
              </label>
            ))}
          </fieldset>
          <a className="mt-3 inline-flex min-h-11 items-center gap-2 font-semibold text-teal-300 lg:hidden" href="#mi-plan">Ver mi ficha ↓</a>
        </div>
        <article id="mi-plan" className="min-w-0 scroll-mt-4 rounded-3xl bg-slate-50 p-5 text-slate-950 sm:p-8 print:bg-white print:p-0">
          <p className="text-xs font-bold uppercase tracking-widest text-teal-800">Despega Tu Carrera · {settings[setting].label}</p>
          <div aria-live="polite" aria-atomic="true">
            <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">{plan.title}</h2>
            {role.trim() && <p className="mt-2 break-words font-semibold text-teal-800">Mi objetivo · {role.trim()}</p>}
            <p className="mt-4 leading-7">{plan.action}</p>
            <p className="mt-4 break-words border-l-2 border-teal-600 pl-4 text-sm leading-6 text-slate-700">
              <strong>{role.trim() ? 'Para tu objetivo' : 'Ejemplo'} · </strong>{rolePrompt(role, situation)}
            </p>
            <p className="mt-5 text-sm leading-6">{settings[setting].preparation}</p>
            <div aria-hidden className="hidden h-16 border-b border-slate-400 print:block" />
            <h3 className="mt-6 flex items-center gap-2 font-bold"><Check aria-hidden className="h-5 w-5 text-teal-700" /> Qué llevar al seguimiento</h3>
            <p className="mt-1 leading-6">{plan.evidence}</p>
            <p className="mt-3 text-sm leading-6 text-slate-700">{plan.review}</p>
          </div>
          <form onSubmit={event => {
            event.preventDefault()
            if (dateLabel) window.print()
          }}>
            <div className="mt-6 border-t border-slate-300 pt-5">
              <label htmlFor="review-date" className="flex items-center gap-2 font-bold">
                <CalendarDays aria-hidden className="h-5 w-5 text-teal-700" /> Fecha de seguimiento
              </label>
              <input id="review-date" type="date" min={today} max="9999-12-31" value={date}
                onInput={e => setDate(e.currentTarget.value)} onChange={e => setDate(e.target.value)}
                required className="mt-2 block min-h-12 w-full min-w-0 rounded-xl border border-slate-400 bg-white px-3 text-base text-slate-950 [color-scheme:light] print:hidden" />
              {today && !dateLabel && <p role="alert" className="mt-2 text-sm text-red-800">Elige hoy o una fecha posterior.</p>}
              <p className="hidden print:block">{dateLabel || 'Por acordar'}</p>
              <a href={resource.href} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-teal-800 underline underline-offset-4">
                {resource.label}<ArrowUpRight className="h-4 w-4 shrink-0 print:hidden" aria-hidden />
                <span className="sr-only"> (abre otra pestaña)</span>
              </a>
              <p className="hidden break-words text-sm print:block">{resource.href.startsWith('/') ? 'https://www.despegatucarrera.com' : ''}{resource.href}</p>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2 print:hidden">
              <Button type="submit" disabled={!dateLabel} className="min-h-12 rounded-xl bg-slate-950 px-5 text-white hover:bg-slate-800">
                <Printer className="mr-2 h-4 w-4" aria-hidden /> Imprimir o guardar PDF
              </Button>
              <button type="button" onClick={clearPlan} className="inline-flex min-h-11 items-center gap-2 px-2 text-sm font-semibold text-slate-700">
                <RotateCcw className="h-4 w-4" aria-hidden /> {register ? 'Limpiar ficha' : 'Nueva ficha'}
              </button>
            </div>
          </form>
          {register ? (
            <form className="mt-5 border-t border-slate-300 pt-5 print:hidden" onSubmit={event => {
              event.preventDefault()
              register(code, { role, date, situation, setting, skills: parseSkills(skillsText) })
            }}>
              <label className="block text-sm font-semibold">Código interno de la oficina
                <input className="mt-2 block min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 uppercase" name="code" value={code} onChange={event => setCode(event.target.value)} placeholder="OM-107" maxLength={12} autoComplete="off" required />
              </label>
              <p className="my-2 text-xs text-slate-600">Usa de 2 a 5 letras, un guion y hasta 6 números. Omite nombres, RUT y teléfonos.</p>
              <SkillsField value={skillsText} onChange={setSkillsText} />
              <Button type="submit" disabled={busy || !dateLabel} className="min-h-11 bg-teal-800 text-white hover:bg-teal-900">Registrar beneficiario</Button>
            </form>
          ) : <p className="mt-3 text-xs leading-5 text-slate-600 print:hidden">Esta ficha se prepara en esta pestaña. Guarda tu copia antes de salir. En un equipo compartido, pulsa «Nueva ficha» al terminar.</p>}
        </article>
      </div>
    </section>
  )
}
