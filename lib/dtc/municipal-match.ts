export function normalizeTerm(text: string): string {
  // Keep ñ, C# and C++ distinct while folding accents and irregular spacing.
  return text.toLowerCase().normalize('NFD')
    .replace(/[\u0300\u0301\u0308]/g, '').normalize('NFC')
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim()
}

function sameWord(a: string, b: string) {
  if (a === b) return true
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  if (short.length < 3) return false
  if (short.endsWith('z')) return long === short.slice(0, -1) + 'ces'
  if (/[aeiou]$/.test(short)) return long === short + 's'
  return /[dlnr]$/.test(short) && long === short + 'es'
}

function samePhrase(a: string, b: string) {
  const words = a.split(' ')
  const other = b.split(' ')
  return words.length === other.length && words.every((word, i) => sameWord(word, other[i]))
}

export function parseSkills(text: string): string[] {
  const labels: string[] = []
  const terms: string[] = []
  for (const part of text.split(/[,;\r\n]/)) {
    const label = part.trim().replace(/\s+/g, ' ')
    const term = normalizeTerm(label)
    if (!/[\p{L}\p{N}]/u.test(term) || terms.some(existing => samePhrase(existing, term))) continue
    terms.push(term)
    labels.push(label)
  }
  return labels
}

const genericRoles = [
  'asistente', 'auxiliar', 'ayudante', 'operario', 'operador', 'personal',
  'tecnico', 'profesional', 'trabajo', 'empleo', 'por definir', 'cualquier cargo',
]

function roleTerms(title: string) {
  return normalizeTerm(title).split(' ').filter(word => word !== 'de' && word !== 'del').join(' ')
}

export function compareProfile(
  person: { role: string; skills?: string[] },
  vacancy: { title: string; skills: string[] },
): { shared: string[]; pending: string[]; goal: boolean } {
  const role = roleTerms(person.role)
  const title = roleTerms(vacancy.title)
  const goal = /\p{L}/u.test(role) && samePhrase(role, title) && !genericRoles.some(term => samePhrase(role, term))
  const declared = (person.skills ?? []).map(normalizeTerm)
  const shared: string[] = []
  const pending: string[] = []
  for (const label of parseSkills(vacancy.skills.join('\n'))) {
    const term = normalizeTerm(label)
    if (declared.some(skill => samePhrase(skill, term))) shared.push(label)
    else pending.push(label)
  }
  return { shared, pending, goal }
}
