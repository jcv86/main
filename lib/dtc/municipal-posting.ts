import { normalizeDecoderText, splitDecoderLines } from '../a3/job-decoder'
import { normalizeTerm, parseSkills } from './municipal-match'

export type PostingReading = { title: string; required: string[]; desirable: string[]; duties: string[] }
type Section = keyof PostingReading
type Fragment = { section?: Section; text: string }

const headings: Record<Section, RegExp> = {
  title: /^(?:cargo|puesto|vacante|titulo del cargo|nombre del cargo|oferta laboral|buscamos|se busca|se necesita)$/,
  required: /^(?:requisitos?|competencias?|habilidades?|conocimientos?)(?: obligatorios?| excluyentes?| imprescindibles?| minimos?| requerid[ao]s?| indispensables?| tecnicas?)?$|^(?:se requiere|se exige|excluyentes?|obligatorios?|indispensables?)$/,
  desirable: /^(?:(?:requisitos?|conocimientos?|habilidades?|competencias?) )?(?:deseables?|opcionales?|preferentes?|idealmente|se valora|se valorara)$/,
  duties: /^(?:principales )?(?:funciones|funcion|tareas?|responsabilidades|responsabilidad|actividades)(?: principales| del cargo)?$/,
}
const sections = Object.keys(headings) as Section[]
const contact = /@|https?:|www\.|(?:\d[\s.()+-]*){7}|\b(?:r[. ]?u[. ]?[tn]|whatsapp|fono|telefono|celular|contacto|correo|email|e-mail|domicilio|direccion particular|nombre completo)\b/
const personal = /\b(?:edad|sexo|genero|nacionalidad|religion|etnia|estado civil|raza|orientacion sexual|discapacidad|embarazo|estado de salud|antecedentes medicos|afiliacion politica|hombres?|mujeres?|mujer|masculino|femenino|chilen[oa]s?|extranjer[oa]s?|mayor de edad|menor de edad)\b|\b\d{2,3}\s*anos\b/
const negative = /\b(?:no|sin|tampoco|excepto|ningun[ao]?|exento|prescindible)\b/
const optional = /\b(?:deseables?|opcional(?:es)?|idealmente|preferentemente|se valorara|se valora)\b/
const mandatory = /\b(?:requerid[oa]s?|requisitos?|se requiere|se exige|debe contar|indispensables?|excluyentes?|obligatori[oa]s?)\b/
const conditions = /^(?:jornada|contrato|turno|sueldo|renta|salario|beneficios|horario|modalidad|ubicacion|postula|lugar de trabajo|ofrecemos|disponibilidad|remuneracion)\b/

/** Keep the boundaries between sentences so a deleted line cannot join two unrelated phrases. */
export function sanitizePosting(text: string): string {
  const lines = splitDecoderLines(text.replace(/([.!?])\s+/g, '$1\n'))
  return lines.filter(line => {
    const normalized = normalizeDecoderText(line)
    return !contact.test(normalized) && !personal.test(normalizeTerm(line))
  }).join('\n')
}

function clean(text: string) {
  return text.trim().replace(/^[•*–-]\s*/, '').replace(/[.:,;\s]+$/, '')
}

function fragments(text: string) {
  const result: Fragment[] = []
  let active: Section | undefined
  for (const line of splitDecoderLines(sanitizePosting(text))) {
    const label = line.match(/^([^:]{1,55}):\s*(.*)$/)
      ?? line.match(/^(se requiere|se exige|idealmente|deseable|se valora)\s+(.+)$/i)
    const heading = normalizeTerm(label ? label[1] : line)
    const section = sections.find(key => headings[key].test(heading))
    let content = line
    if (section) {
      active = section
      content = label?.[2] ?? ''
    } else if (label || conditions.test(heading)) {
      active = undefined
      continue
    } else if (active === 'title' && result.some(item => item.section === 'title')) {
      active = undefined
    }
    if (!content || negative.test(normalizeTerm(content.split(',')[0]))) continue
    const parts = active === 'required' || active === 'desirable' ? content.split(',') : [content]
    for (const part of parts) {
      const words = normalizeTerm(part)
      if (!/\p{L}/u.test(words) || negative.test(words) || conditions.test(words)) continue
      let group = active
      if (optional.test(words)) group = 'desirable'
      else if (mandatory.test(words) && group !== 'desirable') group = 'required'
      const value = clean(part.trim().replace(/^(?:se requiere|se exige|deseable|idealmente|se valora)\s+/i, '')
        .replace(/\s+\(?(?:deseable|opcional|excluyente|obligatorio|indispensable)\)?[.]?$/i, ''))
      if (value) result.push({ section: group, text: value })
    }
  }
  return result
}

function collect(parts: Fragment[]): PostingReading {
  const select = (section: Section, limit: number) => parts
    .filter(item => item.section === section && item.text.length <= limit).map(item => item.text)
  const titles = [...new Set(select('title', 80))]
  const required = parseSkills(select('required', 60).join('\n'))
  const desirable = parseSkills(select('desirable', 60).join('\n'))
  // Conflicting labels require a person to clarify the requirement with the employer.
  const optionalTerms = new Set(desirable.map(normalizeTerm))
  const ambiguous = new Set(required.map(normalizeTerm).filter(key => optionalTerms.has(key)))
  return {
    title: titles.length === 1 ? titles[0] : '',
    required: required.filter(item => !ambiguous.has(normalizeTerm(item))).slice(0, 15),
    desirable: desirable.filter(item => !ambiguous.has(normalizeTerm(item))).slice(0, 15),
    duties: [...new Set(select('duties', 180))].slice(0, 6),
  }
}

export function readPosting(text: string): PostingReading {
  return collect(fragments(text))
}

/** A model may extract a phrase from prose, but cannot override an explicit section or invent text. */
export function groundReading(text: string, proposed: PostingReading): PostingReading {
  const source = fragments(text)
  const grounded: Fragment[] = []
  for (const section of sections) {
    const values = section === 'title' ? [proposed.title] : proposed[section]
    for (const value of values) {
      const phrase = clean(value)
      if (!/\p{L}/u.test(phrase) || phrase.length > 180 || (section !== 'duties' && /[,;\n]/.test(phrase))) continue
      const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const literal = new RegExp('(?:^|[^\\p{L}\\p{N}+#])(' + escaped + ')(?![\\p{L}\\p{N}+#])', 'iu')
      for (const item of source) {
        if (item.section && item.section !== section) continue
        if (section === 'desirable' && !item.section) continue
        const match = literal.exec(item.text)
        if (!match) continue
        // Do not convert “Excel avanzado” to “Excel” or throw away a language level.
        const tail = normalizeTerm(item.text.slice(match.index + match[0].length))
        if (/^(?:nivel )?(?:avanzad[oa]|basic[oa]|intermedi[oa]|expert[oa]|[abc][12])\b/.test(tail)) continue
        grounded.push({ section, text: match[1] })
        break
      }
    }
  }
  return collect(grounded)
}

// Preserve explicit requirements even when the provider returns an incomplete list.
// Grounded suggestions may add details from prose, never shorten an explicit skill.
export function reconcileReading(text: string, proposed: PostingReading): PostingReading {
  const source = fragments(text)
  const explicit = collect(source)
  const grounded = groundReading(text, proposed)
  const combined = source.filter(item => item.section && item.section !== 'title')
  for (const section of ['required', 'desirable', 'duties'] as const) {
    const known = explicit[section]
    for (const value of grounded[section]) {
      const term = ' ' + normalizeTerm(value) + ' '
      if (known.some(label => (' ' + normalizeTerm(label) + ' ').includes(term))) continue
      combined.push({ section, text: value })
    }
  }
  return { ...collect(combined), title: explicit.title || grounded.title }
}
