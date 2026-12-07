import { useState } from 'react'
import { analyzePosting } from '@/app/municipal/copilot-actions'
import { samplePosting } from '@/lib/dtc/municipal-copilot'
import { readPosting, type PostingReading } from '@/lib/dtc/municipal-posting'

type Analysis = Awaited<ReturnType<typeof analyzePosting>>

export function MunicipalReading({ demo, apply }: {
  demo: boolean
  apply: (reading: PostingReading) => boolean
}) {
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<Analysis>()
  const [applied, setApplied] = useState(false)
  const local = demo && text !== samplePosting

  function edit(value: string) {
    setText(value)
    setResult(undefined)
    setApplied(false)
  }

  async function analyze() {
    setPending(true)
    setApplied(false)
    setResult(undefined)
    try {
      if (local) setResult({ source: 'local', reading: readPosting(text) })
      else setResult(await analyzePosting(text))
    } catch {
      setResult({ source: 'local', reading: readPosting(text), message: 'Se interrumpió la consulta. Revisa la lectura local.' })
    } finally {
      setPending(false)
    }
  }

  const reading = result?.reading
  const fields = reading ? [
    ['Cargo', reading.title],
    ['Competencias requeridas', reading.required.join(', ')],
    ['Competencias deseables', reading.desirable.join(', ')],
    ['Funciones', reading.duties.join(' · ')],
  ].filter(([, value]) => value) : []

  return (
    <div className="min-w-0 rounded-xl border border-teal-200 bg-white p-4 sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h4 className="text-base font-bold text-teal-900">Copiloto de vacantes</h4>
        <button type="button" disabled={pending} className="min-h-11 text-teal-800 underline underline-offset-4" onClick={() => {
          if (!text.trim() || text === samplePosting || window.confirm('¿Reemplazar el texto del aviso por el ejemplo?')) edit(samplePosting)
        }}>Usar ejemplo</button>
      </div>
      <label className="block">Texto del aviso (opcional)
        <textarea value={text} onChange={event => edit(event.target.value)} maxLength={5000} rows={4}
          readOnly={pending} autoComplete="off" placeholder="Pega el cargo, las funciones y los requisitos. Omite datos personales."
          className="mt-2 block w-full min-w-0 resize-y rounded-lg border border-slate-300 bg-white p-3 text-base font-normal text-slate-950" />
      </label>
      <p className="mt-2 text-xs font-normal leading-5 text-slate-600">
        {demo ? 'En la demostración solo el ejemplo puede usar IA. Los demás avisos se analizan en esta pestaña.'
          : 'Al analizar, se enviará el aviso al servicio de IA. Usa solo información pública del cargo.'}
        {' '}El texto original queda fuera de la ficha.
      </p>
      <button type="button" disabled={pending || !text.trim()} onClick={analyze}
        className="mt-3 min-h-11 rounded-xl bg-teal-800 px-4 text-sm font-bold text-white disabled:opacity-50">
        {pending ? 'Analizando…' : 'Analizar aviso'}
      </button>
      <div aria-live="polite" aria-busy={pending}>
        {result && reading && (
          <div className="mt-4 border-t border-slate-200 pt-4">
            <p className="font-bold text-teal-900">{result.source === 'ai' ? 'Lectura con IA y revisión local' : 'Lectura local'}</p>
            {result.message && <p className="mt-1 font-normal text-slate-600">{result.message}</p>}
            {fields.length ? (
              <>
                <dl className="my-3 grid gap-3">
                  {fields.map(([label, value]) => <div key={label}>
                    <dt>{label}</dt>
                    <dd className="break-words font-normal leading-6 text-slate-700">{value}</dd>
                  </div>)}
                </dl>
                {applied ? <p className="text-teal-800">Lectura aplicada. Revisa los campos y completa la vacante antes de guardarla.</p> : (
                  <>
                    <p className="mb-2 font-normal text-slate-600">Contrasta esta lectura con el aviso. Puedes editar los campos después de aplicarla.</p>
                    <button type="button" className="min-h-11 rounded-xl border border-teal-700 px-4 text-sm font-bold text-teal-800 hover:bg-teal-50"
                      onClick={() => setApplied(apply(reading))}>Aplicar a la vacante</button>
                  </>
                )}
              </>
            ) : <p className="mt-2 font-normal">Falta información clara. Prueba con líneas separadas para cargo, requisitos y funciones o completa el formulario manualmente.</p>}
          </div>
        )}
      </div>
    </div>
  )
}
